/** Chargement, menu principal, réglages, aide, pause. */
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Settings } from '../app/api';
import type { OfflineReport } from '../core/types';
import { SaveError, type SaveInfo } from '../save';
import { Icon } from './icons';
import { Amounts, Button, confirmModal } from './parts';
import { keyNames } from './input';
import { ORDERS } from './orders';
import { store, useLocal } from './store';
import { clock, int, money } from './text';

export function Loading() {
  const { loading } = useLocal((l) => Math.round(l.loading * 100));
  return (
    <div class="chargement" role="status">
      <h1 class="enseigne eteinte">Clan</h1>
      <span class="barre"><i style={{ transform: `scaleX(${loading})` }} /></span>
      <p>La ville s'allume. <b class="chiffre">{Math.round(loading * 100)} %</b></p>
    </div>
  );
}

function ago(at: number): string {
  const min = Math.floor((Date.now() - at) / 60000);
  if (min < 1) return 'à l\'instant';
  if (min < 60) return `il y a ${min} min`;
  if (min < 1440) return `il y a ${Math.floor(min / 60)} h`;
  return new Date(at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
}

export function showOffline({ seconds, gained }: OfflineReport): void {
  if (!Object.values(gained).some((v) => v >= 1)) return;
  store.openModal({
    title: 'Pendant ton absence',
    body: () => (
      <>
        <p>Les affaires ont tourné pendant <b class="chiffre">{clock(seconds)}</b>, au ralenti.</p>
        <p class="gros"><Amounts value={gained} sign="+" /></p>
        <div class="actions"><Button kind="plein" autoFocus onClick={() => store.closeModal()}>Reprendre les affaires</Button></div>
      </>
    ),
  });
}

const latestSave = (): Promise<SaveInfo | null> => store.api.listSaves()
  .then((all) => [...all].sort((a, b) => b.savedAt - a.savedAt)[0] ?? null)
  .catch(() => null);

export function Menu() {
  const [save, setSave] = useState<SaveInfo | null | 'attente'>('attente');
  const [busy, setBusy] = useState(false);
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    latestSave().then(setSave);
  }, []);
  useEffect(() => { if (save !== 'attente') nav.current?.querySelector<HTMLElement>('button:not([aria-disabled])')?.focus(); }, [save]);

  const run = async (job: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try { await job(); } catch (error) {
      console.warn(error);
      store.toast('Impossible de lancer la partie. Recharge la page et réessaie.', 'mauvais');
    }
    setBusy(false);
  };
  const start = () => run(() => store.api.newGame());
  const resume = () => run(async () => {
    const result = await store.api.continueGame();
    if (result.status === 'vide') setSave(null);
    if (result.status === 'illisible') unreadable(result.raw, start);
    if (result.status === 'ok' && result.recovered) {
      store.toast('Dernière sauvegarde illisible : partie reprise depuis la copie précédente.', 'mauvais');
    }
    if (result.status === 'ok' && result.offline) showOffline(result.offline);
  });
  const fresh = async () => {
    // Relu au clic : la partie a pu naître dans un autre onglet.
    const save = await latestSave();
    if (!save) { start(); return; }
    confirmModal({
      title: 'Recommencer à zéro ?',
      text: save.unreadable ? 'Ta partie est abîmée. « Continuer » permet d\'en garder une copie avant de la remplacer.'
        : `Ta partie actuelle (${save.men} homme${save.men > 1 ? 's' : ''}, ${money(save.money)}) sera remplacée.`,
      yes: 'Effacer et recommencer', no: 'Garder ma partie', onYes: start,
    });
  };
  const move = (e: KeyboardEvent) => {
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const all = [...nav.current!.querySelectorAll('button')];
    all[(all.indexOf(document.activeElement as HTMLButtonElement) + step + all.length) % all.length]?.focus();
  };

  return (
    <main class="menu">
      <h1 class="enseigne">Clan</h1>
      <p class="accroche">Un garage, trois hommes, une ville à prendre.</p>
      <nav ref={nav} onKeyDown={move}>
        <Button kind="nu" onClick={resume} why={save === null ? 'Aucune partie enregistrée' : null}>
          Continuer
          {save && save !== 'attente' && save.unreadable && <small>Sauvegarde abîmée, voir quoi faire</small>}
          {save && save !== 'attente' && !save.unreadable && <small>{int(save.men)} homme{save.men > 1 ? 's' : ''}, {money(save.money)}, {ago(save.savedAt)}</small>}
        </Button>
        <Button kind="nu" onClick={fresh}>Nouvelle partie</Button>
        <Button kind="nu" onClick={openSettings}>Réglages</Button>
        <Button kind="nu" onClick={openHelp}>Commandes</Button>
      </nav>
    </main>
  );
}

function unreadable(raw: string, restart: () => void): void {
  store.openModal({
    title: 'Sauvegarde illisible',
    body: () => (
      <>
        <p>Ta partie est abîmée et ne peut pas être ouverte. Tu peux en garder une copie, puis recommencer.</p>
        <div class="actions">
          <Button onClick={() => {
            const url = URL.createObjectURL(new Blob([raw], { type: 'application/json' }));
            const link = Object.assign(document.createElement('a'), { href: url, download: 'clan-sauvegarde.json' });
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
          }}>Télécharger la copie</Button>
          <Button kind="plein" onClick={() => { store.closeModal(true); restart(); }}>Nouvelle partie</Button>
        </div>
      </>
    ),
  });
}

const VOLUMES: { id: 'masterVolume' | 'sfxVolume' | 'musicVolume'; name: string }[] = [
  { id: 'masterVolume', name: 'Volume général' }, { id: 'sfxVolume', name: 'Effets' }, { id: 'musicVolume', name: 'Musique' },
];
function SettingsBody() {
  const [, redraw] = useState(0);
  const { settings } = store.api;
  const set = (patch: Partial<Settings>) => { store.api.updateSettings(patch); redraw((n) => n + 1); };
  return (
    <div class="reglages">
      {VOLUMES.map((v) => (
        <label key={v.id}>
          <span>{v.name}</span>
          <input
            type="range" min="0" max="100" step="5" value={Math.round(settings[v.id] * 100)}
            style={{ '--part': `${Math.round(settings[v.id] * 100)}%` }}
            onInput={(e) => set({ [v.id]: Number(e.currentTarget.value) / 100 })}
            onChange={() => store.sound('clic')}
          />
          <b class="chiffre">{Math.round(settings[v.id] * 100)}</b>
        </label>
      ))}
      <div class="choix"><span>Qualité d'image</span>
        <Button pressed={settings.quality === 'basse'} onClick={() => set({ quality: 'basse' })}>Basse</Button>
        <Button pressed={settings.quality === 'haute'} onClick={() => set({ quality: 'haute' })}>Haute</Button>
      </div>
      <div class="choix"><span>Tremblement de l'écran</span>
        <Button pressed={!settings.screenShake} onClick={() => set({ screenShake: false })}>Non</Button>
        <Button pressed={settings.screenShake} onClick={() => set({ screenShake: true })}>Oui</Button>
      </div>
      <div class="actions"><Button kind="plein" onClick={() => store.closeModal()}>C'est bon</Button></div>
    </div>
  );
}
export const openSettings = (): void => store.openModal({ title: 'Réglages', body: () => <SettingsBody /> });

export function openHelp(): void {
  const k = keyNames;
  const rows: [string, string][] = [
    ['Espace', 'Pause active : les ordres passent quand même'],
    ['Clic, cadre', 'Sélectionner ; Majuscule pour ajouter'],
    ['1 à 6, 0', 'Un homme, toute l\'équipe ; deux fois pour le voir'],
    ['M', 'La carte de la ville'],
    ['Clic droit', 'Aller, monter en voiture, tirer, fouiller ou soigner selon la cible. En ville, sur un lieu : y envoyer l\'équipe'],
    ['Entrée', 'En ville : première action du lieu où tu es'],
    ['Maj + clic droit', 'Y aller en courant'],
    [`${k.KeyW} ${k.KeyA} ${k.KeyS} ${k.KeyD}, flèches`, 'Déplacer la caméra'],
    ['Les mêmes, au volant', 'Conduire ; Majuscule pour freiner. Au clic droit, la voiture y va seule'],
    [`${k.KeyQ} et ${k.KeyE}, molette`, 'Tourner, zoomer'],
    [k.KeyL!, 'Recentrer la vue sur l\'équipe et la suivre'],
    ['Échap', 'Annuler, fermer, menu'],
  ];
  store.openModal({
    title: 'Commandes', wide: true,
    body: () => (
      <div class="aide">
        <dl>{rows.map(([key, what]) => <div key={key}><dt><kbd>{key}</kbd></dt><dd>{what}</dd></div>)}</dl>
        <dl>{ORDERS.map((o) => <div key={o.id}><dt><kbd>{o.key}</kbd></dt><dd><b>{o.name}</b> <span class="doux">{o.help}</span></dd></div>)}</dl>
      </div>
    ),
  });
}

export function openPauseMenu(): void {
  store.openModal({
    title: 'Pause',
    body: () => (
      <div class="pile">
        <Button kind="plein" autoFocus onClick={() => store.closeModal()}>Reprendre</Button>
        <Button onClick={openSettings}>Réglages</Button>
        <Button onClick={openHelp}>Commandes</Button>
        <Button onClick={() => {
          store.api.saveNow().then(() => store.toast('Partie enregistrée', 'bon'), saveFailed).then(() => store.closeModal(true));
        }}>Enregistrer</Button>
        <Button onClick={() => {
          store.api.quitToMenu().catch((error) => { store.closeModal(true); saveFailed(error); });
        }}>Enregistrer et quitter</Button>
      </div>
    ),
  });
}
/** Le message de `SaveError` est écrit pour le joueur. */
const saveMessage = (error: unknown): string =>
  error instanceof SaveError ? error.message : 'Sauvegarde impossible : le navigateur refuse d\'écrire.';
const saveFailed = (error: unknown): void => {
  console.warn(error);
  store.set({ saveError: saveMessage(error) });
};
/** Reste affiché tant que le joueur n'a pas répondu : sa partie est en danger. */
export function SaveWarning() {
  const { saveError, screen } = useLocal((l) => `${l.saveError}|${l.screen}`);
  if (!saveError) return null;
  return (
    <div class="alerte" role="alert">
      <Icon id="alerte" />
      <div><b>{saveError}</b><p>{screen === 'jeu' ? 'Garde cette page ouverte : la fermer ferait perdre tes derniers progrès.' : 'Tes derniers progrès n\'ont pas été enregistrés.'}</p></div>
      {screen === 'jeu' && <Button onClick={() => {
        store.set({ saveError: null });
        store.api.saveNow().then(() => store.toast('Partie enregistrée', 'bon'), saveFailed);
      }}>Réessayer</Button>}
      <button type="button" class="rond" aria-label="Masquer" onClick={() => store.set({ saveError: null })}><Icon id="fermer" /></button>
    </div>
  );
}
