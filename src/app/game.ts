/** Relie simulation, rendu, interface, son et sauvegarde. Propriétaire : integrateur. */
import { connectCamera, createAudio } from '../audio';
import { applyOffline } from '../core/economy';
import { graphOf } from '../core/nav';
import { warmPeople } from '../core/npc';
import { createNewGame, createSim, createWarmUp, type Sim } from '../core/sim';
import { getMap } from '../core/world';
import { createRenderer } from '../render';
import { AUTOSAVE_SLOT, SaveError, createAutosave, createSaveStore } from '../save';
import { createUi } from '../ui';
import type { GameState } from '../core/types';
import { DEFAULT_MAP, UI_SCALES, type Frame, type GameApi, type MapSettings, type Settings, type UiScale, type ViewState } from './api';
import { controlOf } from './control';
import { DEFAULT_KEYS, readKeys } from './keys';

const SETTINGS_KEY = 'clan.reglages';
const DEFAULT_SETTINGS: Settings = {
  masterVolume: 0.8, sfxVolume: 1, musicVolume: 0.6, quality: 'haute', screenShake: true, uiScale: 'petite', keys: DEFAULT_KEYS,
  map: DEFAULT_MAP,
};
/** Réglages d'avant la V4, ou d'une version où un filtre n'existait pas : le reste prend sa valeur de départ. */
const readMap = (saved: Partial<MapSettings> | undefined): MapSettings => ({
  ...DEFAULT_MAP, ...saved, size: UI_SCALES.find((s) => s === saved?.size) ?? DEFAULT_MAP.size,
  filters: { ...DEFAULT_MAP.filters, ...saved?.filters },
});

/** Personne ni aucune voiture à une place invalide : la partie peut s'écrire. */
const isSane = (state: GameState): boolean =>
  [...(state.mission?.units ?? []), ...state.traffic.vehicles].every(({ pos }) => Number.isFinite(pos.x + pos.z));

/** Trou entre deux images, en secondes : onglet caché ou ordinateur en veille. Au-delà, le jeu s'était arrêté. */
const GAP_PAUSE = 2;
const GAP_OFFLINE = 60;

const saveMessage = (error: unknown): string =>
  error instanceof SaveError ? error.message : 'Sauvegarde impossible : le navigateur refuse d\'écrire.';

function loadSettings(): Settings {
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}');
    const uiScale: UiScale = UI_SCALES.find((s) => s === saved?.uiScale) ?? DEFAULT_SETTINGS.uiScale;
    return { ...DEFAULT_SETTINGS, ...saved, uiScale, keys: readKeys(saved?.keys), map: readMap(saved?.map) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export async function startGame(canvas: HTMLCanvasElement, uiRoot: HTMLElement): Promise<void> {
  const map = getMap();
  let sim: Sim | null = null;
  // Piste d'essai, développement seulement : avant tout ce qui lit la carte, et sans jamais toucher à la vraie partie.
  const track = import.meta.env.DEV && new URLSearchParams(location.search).has('piste') ? (await import('./piste')).openTrack(map, () => sim) : null;
  const real = createSaveStore();
  const store = track?.store ?? real;
  const renderer = createRenderer(canvas);
  connectCamera(renderer.project);
  const audio = createAudio();
  const settings = loadSettings();
  const view: ViewState = {
    control: 'ordres', selectedUnitIds: [], hoveredUnitId: null, hoveredCell: null, pendingOrder: null, selectionBox: null,
  };
  const resetView = () => {
    Object.assign(view, {
      control: 'ordres', selectedUnitIds: [], hoveredUnitId: null, hoveredCell: null, pendingOrder: null, selectionBox: null,
    });
  };

  const api: GameApi = {
    getState: () => sim?.state ?? null,
    map, view, settings, renderer, audio, canvas,
    dispatch: (command) => sim?.dispatch(command),
    updateSettings(patch) {
      Object.assign(settings, patch);
      try {
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
      } catch (error) {
        console.warn('Réglages non enregistrés', error);
      }
    },
    async newGame() {
      // L'interface a déjà demandé confirmation. Un stockage refusé n'empêche pas de jouer.
      try {
        await store.remove(AUTOSAVE_SLOT);
      } catch (error) {
        console.warn(error);
      }
      resetView();
      const state = createNewGame(Math.floor(Math.random() * 2 ** 31));
      warmPeople(state);
      sim = createSim(state, () => performance.now());
      track?.started();
    },
    async continueGame() {
      const loaded = await store.load(AUTOSAVE_SLOT);
      if (loaded.status !== 'ok') return loaded;
      const away = Math.max(0, (Date.now() - loaded.file.savedAt) / 1000);
      const offline = applyOffline(loaded.file.state, away);
      resetView();
      // Pendant le chargement, et non au premier pas en ville.
      warmPeople(loaded.file.state);
      sim = createSim(loaded.file.state, () => performance.now());
      if (loaded.notice) ui.notice(loaded.notice);
      return { status: 'ok', offline: offline.seconds >= GAP_OFFLINE ? offline : null, recovered: loaded.recovered ?? false };
    },
    async saveNow() {
      if (sim) await store.save(AUTOSAVE_SLOT, sim.state);
    },
    async quitToMenu() {
      let failure: unknown = null;
      try {
        await api.saveNow();
      } catch (error) {
        console.warn(error);
        failure = error;
      }
      sim = null;
      resetView();
      ui.showMenu();
      if (failure) ui.notify(saveMessage(failure));
    },
    listSaves: () => store.list(),
  };

  // Ce magasin-là, jamais un second. La piste n'y a pas accès.
  const ui = createUi(uiRoot, api, track ? null : real);
  if (!track) void real.warning().then((message) => { if (message) ui.notice(message); });
  const autosave = createAutosave(store, () => sim?.state ?? null, (error) => {
    console.warn(error);
    ui.notify(saveMessage(error));
  });

  const resize = () => renderer.resize(innerWidth, innerHeight, Math.min(devicePixelRatio, 2));
  addEventListener('resize', resize);
  resize();
  const unlock = () => audio.unlock();
  addEventListener('pointerdown', unlock);
  addEventListener('keydown', unlock);

  // Pendant que les modèles arrivent, la partie à blanc : elle remplit l'attente du réseau.
  await Promise.all([renderer.load((ratio) => ui.setLoading(ratio * 0.96)), (async () => { const warm = createWarmUp(); while (!warm()) await new Promise((resolve) => setTimeout(resolve)); })()]);
  // Réseau à pied de la ville, plus de 100 ms : ici, et non au premier itinéraire.
  graphOf(map, 'pied');
  ui.setLoading(1);
  ui.showMenu();

  /** Retour après une absence. La sauvegarde faite au départ date de l'absence : rien n'est compté deux fois. */
  const onReturn = (seconds: number) => {
    if (!sim) return;
    if (sim.state.phase === 'mission') {
      if (!sim.state.time.paused) sim.dispatch({ type: 'set_paused', paused: true });
    } else if (sim.state.phase === 'planque' && seconds >= GAP_OFFLINE) {
      const report = applyOffline(sim.state, seconds);
      void autosave.flush();
      ui.showOffline(report);
    }
  };

  // Pour jouer et mesurer depuis la console, en développement seulement.
  if (import.meta.env.DEV) Object.assign(window, { clan: { api, renderer, store, sim: () => sim } });

  /**
   * Seule garde du jeu : une valeur invalide n'arrête ni l'image ni le son. La faute s'écrit dans la console, une fois par
   * faute différente, et l'image suivante a lieu. La simulation reste en dehors.
   */
  const told = new Set<string>();
  let faulty = false;
  const guard = (part: string, work: () => void) => {
    try {
      work();
    } catch (error) {
      faulty = true;
      const fault = `${part} : ${error}`;
      if (told.has(fault)) return;
      told.add(fault);
      console.error(`Image fautive, le jeu continue (${part})`, error);
    }
  };

  let last = performance.now();
  // `performance.now()` peut s'arrêter pendant la veille : l'absence se mesure à l'horloge.
  let lastWall = Date.now();
  /** Fin de sortie ou départ de ville à écrire dès que le pas suivant est passé. */
  let due: { sim: Sim; tick: number } | null = null;
  const loop = (now: number) => {
    // Jamais négative : une horloge qui recule rendait `alpha` négatif, et la place du personnage invalide.
    const realDt = now > last ? Math.min((now - last) / 1000, 0.25) : 0;
    last = now;
    const wall = Date.now();
    const gap = (wall - lastWall) / 1000;
    lastWall = wall;
    if (gap >= GAP_PAUSE) onReturn(gap);
    let frame: Frame | null = null;
    if (sim) {
      const events = sim.update(realDt);
      view.control = controlOf(sim.state);
      frame = { state: sim.state, map, alpha: sim.alpha, realDt, events, view, settings };
      // Changer de ville efface l'ancienne : écrit aussitôt, comme une fin de sortie. Mais un pas plus tard : la rancune d'un témoin ou la
      // réputation se règlent au pas d'après, et une sauvegarde ne garde pas les événements. Arrêté là (bilan, poste), on écrit aussi tout de suite.
      const { state } = sim;
      if (events.some((e) => e.type === 'mission_ended' || e.type === 'city_left')) {
        due = { sim, tick: state.time.tick };
        if (state.time.paused || state.phase === 'bilan' || state.player.status.kind === 'arrete') void autosave.flush();
      } else if (due && (due.sim !== sim || state.time.tick !== due.tick)) {
        if (due.sim === sim) void autosave.flush();
        due = null;
      }
    }
    faulty = false;
    guard('rendu', () => {
      renderer.render(frame, realDt);
      if (renderer.recover()) throw new Error('caméra invalide, remise à sa dernière place');
    });
    guard('interface', () => ui.update(frame));
    guard('son', () => audio.update(frame, renderer.cameraTarget(), settings));
    if (!faulty || !sim || isSane(sim.state)) autosave.tick();
    // `scripts/smoke.mjs` attend ce repère.
    document.documentElement.dataset.ready = '1';
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
