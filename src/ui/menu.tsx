/** Chargement, menu principal, réglages, aide, pause. */
import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { UI_SCALES, type Settings } from '../app/api';
import { KEY_ACTION_IDS, KEY_LABELS, readKeys, rebind, type KeyAction } from '../app/keys';
import { shopIncome } from '../core/economy';
import { PHONE_OPEN, V4_OPEN } from '../core/query';
import { SHOP_IDS, type OfflineReport } from '../core/types';
import { ECONOMY } from '../data';
import { AUTOSAVE_SLOT, SaveError, type Backup, type SaveInfo } from '../save';
import { Icon } from './icons';
import { Amounts, Button, Purses, confirmModal } from './parts';
import { hero } from './direct';
import { DriveOptions } from './driving';
import { MapOptions } from './map';
import { actionFor, keyLabel, keyLabels, keyName, keyNames, learnKey, moveLabel } from './keyboard';
import { download, oldGames, openOldGames } from './old-saves';
import { ORDERS } from './orders';
import { SCALE_NAMES, applyScale } from './scale';
import { store, useLocal } from './store';
import { clock, int, money, v3Open } from './text';

export function Loading() {
  const { loading } = useLocal((l) => Math.round(l.loading * 100));
  return (
    <div class="chargement" role="status">
      <h1 class="enseigne eteinte">Dock 19</h1>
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
  // Le total mêle les deux bourses : seuls les commerçants paient en argent sale (`payDirectIncome`).
  const s = store.api.getState(), minutes = (seconds / 60) * ECONOMY.offline.rate;
  const dirty = s ? Math.min(gained.money, SHOP_IDS.reduce((n, id) => n + shopIncome(s, id), 0) * minutes) : 0;
  const clean = gained.money - dirty;
  store.openModal({
    title: 'Pendant ton absence',
    body: () => (
      <>
        <p>Les affaires ont tourné pendant <b class="chiffre">{clock(seconds)}</b>, au ralenti.</p>
        <p class="gros"><Amounts value={{ ...gained, money: clean >= 1 ? clean : 0 }} dirty={dirty >= 1 ? dirty : 0} sign="+" /></p>
        {v3Open(store.api.map) && <p class="pied-note">Tes équipes dehors et tes loyers t'ont attendu.</p>}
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
  const [old, setOld] = useState<Backup[]>([]);
  const [busy, setBusy] = useState(false);
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    latestSave().then(setSave);
    seekOld();
  }, []);
  useEffect(() => { if (save !== 'attente') nav.current?.querySelector<HTMLElement>('button:not([aria-disabled])')?.focus(); }, [save]);

  const { history } = store;
  const seekOld = () => { if (history) oldGames(history).then(setOld, (error) => console.warn('Copies introuvables', error)); };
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
  const reopen = async () => {
    const result = await store.api.continueGame();
    if (result.status === 'vide') setSave(null);
    if (result.status === 'illisible') unreadable(result.raw, start);
    if (result.status === 'ok' && result.recovered) {
      store.toast('Dernière sauvegarde illisible : partie reprise depuis la copie précédente.', 'mauvais');
    }
    if (result.status === 'ok' && result.offline) showOffline(result.offline);
  };
  const resume = () => run(reopen);
  const goBack = (b: Backup) => run(async () => {
    try { await history!.restore(AUTOSAVE_SLOT, b.id); } catch (error) {
      console.warn(error);
      store.toast(error instanceof SaveError ? error.message : 'Le retour n\'a pas pu se faire. Recharge la page et réessaie.', 'mauvais');
      return;
    }
    latestSave().then(setSave);
    seekOld();
    await reopen();
  });
  // Relu au clic, comme pour une nouvelle partie.
  const showOld = async () => { if (history) openOldGames(history, old, await latestSave(), goBack); };
  const fresh = async () => {
    // Relu au clic : la partie a pu naître dans un autre onglet.
    const save = await latestSave();
    if (!save) { start(); return; }
    confirmModal({
      title: 'Recommencer à zéro ?',
      text: save.unreadable ? 'Ta partie est abîmée. « Continuer » permet d\'en garder une copie avant de la remplacer.'
        : `Ta partie actuelle (${save.men} homme${save.men > 1 ? 's' : ''}, ${money(save.money)} propres${save.dirty >= 1 ? ` et ${money(save.dirty)} sales` : ''}) sera remplacée.`,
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
      <h1 class="enseigne">Dock 19</h1>
      <p class="accroche">Un garage, trois hommes, une ville à prendre.</p>
      <nav ref={nav} onKeyDown={move}>
        <Button kind="nu" onClick={resume} why={save === null ? 'Aucune partie enregistrée' : null}>
          Continuer
          {save && save !== 'attente' && save.unreadable && <small>Sauvegarde abîmée, voir quoi faire</small>}
          {save && save !== 'attente' && !save.unreadable && <small>{int(save.men)} homme{save.men > 1 ? 's' : ''}, {ago(save.savedAt)}{' '}<Purses dirty={save.dirty >= 1 ? save.dirty : null} clean={save.money} /></small>}
        </Button>
        <Button kind="nu" onClick={fresh}>Nouvelle partie</Button>
        <Button kind="nu" onClick={openSettings}>Réglages</Button>
        <Button kind="nu" onClick={openHelp}>Commandes</Button>
        {old.length > 0 && <Button kind="nu" class="discret" onClick={showOld}>Revenir à une ancienne partie</Button>}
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
          <Button onClick={() => download(raw, 'clan-sauvegarde.json')}>Télécharger la copie</Button>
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
      <div class="choix"><span>Taille de l'interface</span>
        {UI_SCALES.map((x) => <Button key={x} pressed={settings.uiScale === x} onClick={() => { applyScale(x); set({ uiScale: x }); }}>{SCALE_NAMES[x]}</Button>)}
      </div>
      <MapOptions />
      <DriveOptions />
      <div class="choix"><span>Qualité d'image</span>
        <Button pressed={settings.quality === 'basse'} onClick={() => set({ quality: 'basse' })}>Basse</Button>
        <Button pressed={settings.quality === 'haute'} onClick={() => set({ quality: 'haute' })}>Haute</Button>
      </div>
      <div class="choix"><span>Tremblement de l'écran</span>
        <Button pressed={!settings.screenShake} onClick={() => set({ screenShake: false })}>Non</Button>
        <Button pressed={settings.screenShake} onClick={() => set({ screenShake: true })}>Oui</Button>
      </div>
      <div class="choix"><span>Touches du personnage</span><Button onClick={openKeys}>Changer</Button></div>
      <div class="actions"><Button kind="plein" onClick={() => store.closeModal()}>C'est bon</Button></div>
    </div>
  );
}
export const openSettings = (): void => store.openModal({ title: 'Réglages', body: () => <SettingsBody /> });

type Row = [keys: string[], what: ComponentChildren];
const Rows = ({ rows }: { rows: Row[] }) => (
  <dl>{rows.map(([keys, what]) => <div key={keys.join()}><dt>{keys.map((k) => <kbd key={k}>{k}</kbd>)}</dt><dd>{what}</dd></div>)}</dl>
);
/** Avec le personnage : les touches viennent des réglages. */
function HeroHelp() {
  const k = keyLabel;
  return (
    <div class="aide">
      <Rows rows={[
        [[moveLabel()], 'Bouger, ou conduire en voiture'],
        [[k('courir')], 'Courir ; en voiture, frein à main'],
        [[k('accroupi')], 'Se baisser, sans bruit'],
        [[k('klaxon')], 'En voiture : klaxonner'],
        [(['diriger', 'camera_voiture', 'reglage_voiture'] as const).map(k), 'En voiture : façon de diriger, caméra, réglage'],
        [['Souris'], 'Regarder et viser'],
        [['Clic'], 'Tirer ou frapper'],
        [['Clic droit'], 'Tenir l\'arme levée : tu marches moins vite'],
        [[k('agir')], 'Agir : l\'action s\'affiche à côté de toi'],
        [[k('autre')], 'Choisir une autre action ; en rouge et seul, un délit fait tout de suite'],
        [[k('recharger')], 'Recharger'],
      ]} />
      <Rows rows={[
        [(['arme_1', 'arme_2', 'arme_3', 'arme_4'] as const).map(k), 'Changer d\'arme'],
        [[k('accessoire')], 'Lancer ou utiliser l\'accessoire'],
        [[k('soin')], 'Se soigner, arrêter un saignement'],
        [[k('camera_gauche'), k('camera_droite')], 'Tourner la vue ; molette pour zoomer'],
        [(['suivre', 'tenir', 'attaquer', 'repli'] as const).map(k), 'Tes hommes : suivre, tenir, attaquer, se replier'],
        [[k('sac')], 'Ton sac et ta tenue'],
        [[k('masque')], 'Mettre ou ôter la cagoule'],
        [[k('rendre')], 'Te rendre à la police'],
        [keyLabels('carte'), 'La carte : clic droit pour un itinéraire, clic pour le détail'],
        [[k('mini_carte')], 'Montrer ou cacher la mini-carte'],
        ...(V4_OPEN ? [[[k('affaires')], 'Tes contrats, tes dossiers et le journal'] as Row] : []),
        ...(PHONE_OPEN ? [[[k('telephone')], 'Sortir ou ranger ton téléphone'] as Row] : []),
        [[k('pause')], 'Pause : les ordres reviennent, avec leurs touches'],
        [['Échap'], 'Menu'],
      ]} />
    </div>
  );
}
function OrdersHelp() {
  const k = keyNames;
  return (
    <div class="aide">
      <Rows rows={[
        [[keyLabel('pause')], 'Pause active : les ordres passent quand même'],
        [['Clic, cadre'], 'Sélectionner ; Majuscule pour ajouter'],
        [['1 à 9, 0'], 'Un homme, toute l\'équipe ; deux fois pour le voir'],
        [[keyLabel('carte')], 'La carte de la ville'],
        [['Clic droit'], 'Aller, monter en voiture, tirer, fouiller ou soigner selon la cible. En ville, sur un lieu : y envoyer l\'équipe'],
        [['Entrée'], 'En ville : première action du lieu où tu es'],
        [['Maj + clic droit'], 'Y aller en courant'],
        [[`${k.KeyW} ${k.KeyA} ${k.KeyS} ${k.KeyD}, flèches`], 'Déplacer la caméra'],
        [['Les mêmes, au volant'], 'Conduire, avec tes hommes seuls ; Majuscule : frein à main. Au clic droit, la voiture y va seule'],
        [[`${k.KeyQ} et ${k.KeyE}, molette`], 'Tourner, zoomer'],
        [[k.KeyL!], 'Recentrer la vue sur l\'équipe et la suivre'],
        [['Échap'], 'Annuler, fermer, menu'],
      ]} />
      <Rows rows={ORDERS.map((o): Row => [[o.key], <><b>{o.name}</b> <span class="doux">{o.help}</span></>])} />
    </div>
  );
}
function HelpBody({ first }: { first: 'perso' | 'ordres' }) {
  const [tab, setTab] = useState(first);
  useLocal(() => null);
  const pick = (id: typeof tab, name: string, note: string) => (
    <button type="button" aria-pressed={tab === id} onClick={() => { store.sound('clic'); setTab(id); }}><b>{name}</b><small>{note}</small></button>
  );
  return (
    <>
      <nav class="quartiers" aria-label="Commandes">
        {pick('perso', 'Ton personnage', 'En ville, quand le jeu tourne')}
        {pick('ordres', 'Les ordres', 'En pause, et avec tes hommes seuls')}
      </nav>
      {tab === 'perso' ? <HeroHelp /> : <OrdersHelp />}
      <div class="actions">{tab === 'perso' && <Button onClick={openKeys}>Changer les touches</Button>}<Button kind="plein" onClick={() => store.closeModal()}>C'est bon</Button></div>
    </>
  );
}
export function openHelp(): void {
  const s = store.api.getState();
  const first = s?.phase === 'mission' && (!hero(s) || (s.time.paused && !store.autoPaused)) ? 'ordres' : 'perso';
  store.openModal({ title: 'Commandes', wide: true, body: () => <HelpBody first={first} /> });
}

// --- Touches ------------------------------------------------------------------------------

const GROUPS: { name: string; ids: KeyAction[] }[] = [
  { name: 'Bouger', ids: ['haut', 'bas', 'gauche', 'droite', 'courir', 'accroupi'] },
  { name: 'Agir', ids: ['agir', 'autre', 'recharger', 'accessoire', 'soin', 'arme_1', 'arme_2', 'arme_3', 'arme_4'] },
  { name: 'Au volant', ids: ['diriger', 'camera_voiture', 'reglage_voiture', 'klaxon'] },
  { name: 'Toi', ids: ['sac', 'masque', 'rendre'] },
  { name: 'Tes hommes', ids: ['suivre', 'tenir', 'attaquer', 'repli'] },
  { name: 'Vue et jeu', ids: ['camera_gauche', 'camera_droite', 'carte', 'mini_carte', 'affaires', 'telephone', 'pause'] },
];
/** V4 ou téléphone fermés : leurs touches ne s'annoncent pas. */
const shownKeys = (ids: KeyAction[]): KeyAction[] => ids.filter((id) => (id !== 'affaires' || V4_OPEN) && (id !== 'telephone' || PHONE_OPEN));
/** Touches du système, du navigateur, ou du menu : jamais à nous. */
const FORBIDDEN = /^(Escape|Meta|Alt|CapsLock|ContextMenu|Fn|F\d+|OS|Unidentified|NumLock|ScrollLock|Pause|PrintScreen)/;
/** Pause et carte marchent aussi avec les ordres : elles ne peuvent pas y prendre une touche. */
const inOrders = (code: string): boolean => ORDERS.some((o) => o.code === code) || /^(Arrow|Digit|Numpad|Shift|Enter|Key[WASDQEL]$)/.test(code);

function KeysBody() {
  const [waiting, setWaiting] = useState<KeyAction | null>(null);
  const [note, setNote] = useState('');
  useLocal(() => null);
  const { keys } = store.api.settings;
  useLayoutEffect(() => {
    if (!waiting) return;
    const listen = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.repeat) return;
      learnKey(e);
      if (e.code === 'Escape') { setWaiting(null); setNote(''); return; }
      if (!e.code || FORBIDDEN.test(e.code)) { store.sound('refus'); setNote('Cette touche est réservée. Essaie une autre.'); return; }
      if ((waiting === 'pause' || waiting === 'carte' || waiting === 'mini_carte' || waiting === 'affaires' || waiting === 'telephone') && inOrders(e.code)) { store.sound('refus'); setNote(`${keyName(e.code)} sert déjà aux ordres. Essaie une autre.`); return; }
      const old = store.api.settings.keys, next = rebind(old, waiting, e.code);
      const before = KEY_ACTION_IDS.find((id) => id !== waiting && next[id].length < old[id].length);
      store.api.updateSettings({ keys: next });
      store.sound('valide');
      setNote(before ? `${keyName(e.code)} servait à : ${KEY_LABELS[before].toLowerCase()}.${next[before].length ? '' : ' Donne-lui une autre touche.'}` : '');
      setWaiting(null);
      store.relabel();
    };
    addEventListener('keydown', listen, true);
    return () => removeEventListener('keydown', listen, true);
  }, [waiting]);
  return (
    <>
      <p class="doux">Clique sur une ligne, puis appuie sur la nouvelle touche. Échap annule. Les touches des ordres, en pause, ne changent pas.</p>
      <div class="touches">
        {GROUPS.map((g) => (
          <section key={g.name}>
            <h3>{g.name}</h3>
            {shownKeys(g.ids).map((id) => (
              <button type="button" key={id} class={waiting === id ? 'attend' : ''} aria-pressed={waiting === id} onClick={() => { store.sound('clic'); setNote(''); setWaiting(waiting === id ? null : id); }}>
                <span>{KEY_LABELS[id]}</span>
                {waiting === id ? <b>Appuie sur une touche</b> : keys[id].length ? <span>{keyLabels(id).map((k) => <kbd key={k}>{k}</kbd>)}</span> : <b class="moins">Aucune touche</b>}
              </button>
            ))}
          </section>
        ))}
      </div>
      <p class="touches-note" role="status">{note}</p>
      <div class="actions">
        <Button onClick={() => { store.api.updateSettings({ keys: readKeys(null) }); setWaiting(null); setNote('Touches de départ remises.'); store.relabel(); }}>Touches de départ</Button>
        <Button kind="plein" onClick={() => store.closeModal()}>C'est bon</Button>
      </div>
    </>
  );
}
export const openKeys = (): void => store.openModal({ title: 'Touches du personnage', wide: true, body: () => <KeysBody /> });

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
/** Avertissement sans gravité immédiate : la partie est ouverte et s'enregistre. Reste jusqu'à ce qu'on le ferme, un seul à la fois. */
export function SaveNotice() {
  const { saveError, notices } = useLocal((l) => `${l.saveError}|${l.notices.join('|')}`);
  if (saveError || !notices.length) return null;
  return (
    <div class="alerte avis" role="status">
      <p>{notices[0]}</p>
      <button type="button" class="rond" aria-label="Masquer" onClick={() => store.set({ notices: notices.slice(1) })}><Icon id="fermer" /></button>
    </div>
  );
}
