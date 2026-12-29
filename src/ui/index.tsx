/**
 * Propriétaire : dev-ui. Écoute souris et clavier sur `api.canvas` et `window`,
 * écrit `api.view`, envoie des commandes, pilote la caméra par `api.renderer`.
 */
import { render } from 'preact';
import './typo';
import type { GameApi, Ui } from '../app/api';
import type { GameState } from '../core/types';
import type { SaveHistory } from '../save';
import { forgetNews } from './affairs';
import { forgetCases, watchCases } from './cases';
import { Combat } from './combat';
import { VengeanceAlert } from './contracts';
import { PHONE_OPEN, V4_OPEN } from '../core/query';
import { handleEvents } from './events';
import { AttackAlert, Hideout } from './hideout';
import { closeGuide, watchGuides } from './guide';
import { hero } from './direct';
import { watchStatus } from './hospital';
import { createInput, togglePause } from './input';
import { keyLabel, moveLabel } from './keyboard';
import { BigMap, DistrictBanner, frameMaps, watchDistrict } from './map';
import { Loading, Menu, SaveNotice, SaveWarning, showOffline } from './menu';
import { createOverlay } from './overlay';
import { Modals } from './parts';
import { Phone } from './phone';
import { TeamAlert } from './remote';
import { Report } from './report';
import { applyScale } from './scale';
import { store, useGame, useLocal } from './store';
import { watchPolice } from './events-tower';
import { closeLift, watchLift } from './tower';
import { closeCar, watchCar } from './dealers';
import { Safe, guard } from './safe';
import { closeCounter, watchCounter } from './venues';
import { closeTaxi, watchTaxi } from './taxi';
import './style.css';

function App() {
  const { screen } = useLocal((l) => l.screen);
  return (
    <div class="ui">
      {screen === 'chargement' && <Loading />}
      {screen === 'menu' && <Menu />}
      {screen === 'jeu' && <Game />}
      <Safe name="fenêtres"><Modals /></Safe>
    </div>
  );
}
function Game() {
  const { phase } = useGame((s) => s.phase);
  return (
    <>
      <Paused />
      <Safe name="quartier"><DistrictBanner /></Safe>
      {phase !== 'bilan' && <Safe name="grande carte"><BigMap /></Safe>}
      {PHONE_OPEN && phase !== 'bilan' && <Safe name="téléphone"><Phone /></Safe>}
      {phase === 'mission' ? <Combat /> : phase === 'planque' ? <Hideout /> : <Report />}
    </>
  );
}
function Paused() {
  const s = useGame((x) => `${x.time.paused}${x.phase}${store.autoPaused}${x.player.status.kind}`);
  if (!s.time.paused || s.phase === 'bilan' || store.autoPaused || s.player.status.kind === 'arrete') return null;
  return <div class="cadre-pause" aria-hidden="true" />;
}
function PausePlate() {
  const s = useGame((x) => `${x.time.paused}${x.phase}${store.autoPaused}${x.player.status.kind}`);
  if (!s.time.paused || s.phase === 'bilan' || store.autoPaused || s.player.status.kind === 'arrete') return null;
  return (
    <button type="button" class="pause" onClick={togglePause}>
      <b>Pause</b>
      {hero() ? <span>Tu donnes les ordres <small><kbd>Clic droit</kbd> y aller, tirer, fouiller <kbd>{moveLabel()}</kbd> déplacer la vue</small></span>
        : <span>{s.phase === 'mission' ? 'Donne tes ordres, ils partiront à la reprise' : 'Le temps est arrêté'}</span>}
      <kbd>{keyLabel('pause')}</kbd>
    </button>
  );
}
/** Une somme dans une phrase : « +1 200 $ ». Les espaces sont ceux de `money`. */
const SUM = /([+−]?\d[\d\s]*\$)/;
/** Tout ce qui s'annonce en haut de l'écran, dans une seule pile pour ne jamais se chevaucher. */
function TopStack() {
  const { announce, toasts, screen } = useLocal((l) => `${l.announce?.id}|${l.toasts.map((t) => t.id).join()}|${l.screen}|${store.api.getState()?.phase}`);
  const managing = screen === 'jeu' && store.api.getState()?.phase === 'planque';
  return (
    <div class={`haut ${managing ? 'gestion' : ''}`}>
      <SaveWarning />
      <SaveNotice />
      {screen === 'jeu' && <PausePlate />}
      {screen === 'jeu' && <Safe name="alertes"><TeamAlert /><AttackAlert /><VengeanceAlert /></Safe>}
      <div aria-live="polite" class="annonces">
        {announce && <div key={announce.id} class={`annonce ${announce.tone}`}><b>{announce.title}</b>{announce.detail && <span>{announce.detail}</span>}</div>}
        {toasts.slice(announce ? -1 : -3).map((t) => (
          <p key={t.id} class={`message ${t.tone}`}>{t.purse ? t.text.split(SUM).map((x, i) => (i % 2 ? <b class={t.purse}>{x}</b> : x)) : t.text}</p>
        ))}
      </div>
    </div>
  );
}

/** `notice` : phrase de la sauvegarde qui n'empêche pas de jouer (`loaded.notice`, `store.warning()`). `notify` reste pour les échecs d'écriture. */
export type SaveAwareUi = Ui & { notice(message: string): void };
/** `history` : le magasin de sauvegardes du jeu lui-même, jamais un second. Sans lui, pas de retour à une ancienne partie. */
export function createUi(root: HTMLElement, api: GameApi, history: SaveHistory | null = null): SaveAwareUi {
  store.reset(api, history);
  applyScale(api.settings.uiScale);
  const overlay = createOverlay(root);
  const mount = document.createElement('div');
  const top = document.createElement('div');
  root.append(mount, top);
  const input = createInput();
  let current: GameState | null = null;
  render(<App />, mount);
  render(<TopStack />, top);

  // En jeu, la souris ne donne pas le focus aux boutons : Espace reste la pause.
  const keepFocus = (e: MouseEvent) => {
    if (store.local.screen !== 'jeu' || store.local.modals.length || (e.target as Element).closest('dialog, input')) return;
    e.preventDefault();
    (document.activeElement as HTMLElement | null)?.blur?.();
  };
  // Une réglette lâchée rend le clavier au jeu.
  const freeKeys = (e: Event) => { if (!store.local.modals.length) (e.target as HTMLElement).blur?.(); };
  const noMenu = (e: Event) => e.preventDefault();
  root.addEventListener('mousedown', keepFocus);
  root.addEventListener('contextmenu', noMenu);
  root.addEventListener('change', freeKeys);

  /** Nouvelle partie ou partie chargée. */
  function enter(state: GameState): void {
    current = state;
    overlay.clear();
    // La fenêtre des gains hors ligne peut déjà être ouverte : sa pause doit se lever à sa fermeture.
    if (!store.local.modals.length) store.forgetAutoPause();
    store.hush();
    closeGuide();
    closeLift(true);
    closeCar(true);
    closeCounter(true);
    closeTaxi(true);
    store.set({ screen: 'jeu', mapOpen: false, panel: null, prep: null, squad: [], manId: null, itemId: null, propertyId: null, announce: null, won: [], reroll: null, caseId: null, contractId: null });
    if (V4_OPEN) { forgetNews(state); forgetCases(); }
    if (state.phase === 'mission') {
      // On reprend un combat à froid : le joueur relance quand il est prêt.
      api.dispatch({ type: 'set_paused', paused: true });
      const team = hero(state) ? [] : state.mission?.units.filter((u) => u.faction === 'equipe' && u.life === 'actif') ?? [];
      api.view.selectedUnitIds = team.map((u) => u.id);
    } else if (state.time.paused && !store.local.modals.length) api.dispatch({ type: 'set_paused', paused: false });
  }

  return {
    setLoading(ratio) { store.set({ loading: ratio }); },
    showMenu() {
      current = null;
      store.frame = null;
      overlay.clear();
      store.forgetAutoPause();
      api.canvas.style.cursor = 'default';
      store.hush();
      closeGuide();
      closeLift(true);
      closeCar(true);
      closeCounter(true);
      closeTaxi(true);
      store.set({ screen: 'menu', modals: [], mapOpen: false, panel: null, prep: null });
    },
    update(frame) {
      input.frame(frame, frame?.realDt ?? 0);
      if (!frame) return;
      // Changer de ville garde le même objet d'état : tout ce qui montrait l'ancienne se referme.
      if (frame.state !== current || frame.events.some((e) => e.type === 'city_left')) enter(frame.state);
      const { state } = frame;
      // Chaque travail à part : la carte ou les étiquettes en panne laissent les invites et la touche « Agir ».
      if (V4_OPEN) guard('dossiers', () => watchCases(state));
      guard('police', () => watchPolice(state));
      if (frame.events.length) guard('événements', () => handleEvents(frame.events, state, overlay));
      guard('aide', () => watchGuides(state));
      guard('ascenseur', () => watchLift(state));
      guard('vendeur', () => watchCar(state));
      guard('comptoir', () => watchCounter(state));
      guard('taxi', () => watchTaxi(state));
      guard('statut', () => watchStatus(state));
      store.tick(frame);
      guard('étiquettes', () => overlay.frame(frame));
      guard('quartier', () => watchDistrict(state));
      // En dernier : la ville vient d'être dessinée, l'angle de la caméra est celui de cette image.
      guard('cartes', () => frameMaps(frame));
    },
    notify(message) { store.set({ saveError: message, notices: store.local.notices.filter((n) => n !== message) }); },
    notice(message) { if (!store.local.notices.includes(message)) store.set({ notices: [...store.local.notices, message] }); },
    showOffline,
    dispose() {
      input.dispose();
      overlay.dispose();
      root.removeEventListener('mousedown', keepFocus);
      root.removeEventListener('contextmenu', noMenu);
      root.removeEventListener('change', freeKeys);
      render(null, mount);
      render(null, top);
      root.replaceChildren();
    },
  };
}
