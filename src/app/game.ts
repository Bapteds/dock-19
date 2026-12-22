/** Relie simulation, rendu, interface, son et sauvegarde. Propriétaire : integrateur. */
import { createAudio } from '../audio';
import { applyOffline } from '../core/economy';
import { createNewGame, createSim, type Sim } from '../core/sim';
import { getMap } from '../core/world';
import { createRenderer } from '../render';
import { AUTOSAVE_SLOT, createAutosave, createSaveStore } from '../save';
import { createUi } from '../ui';
import type { Frame, GameApi, Settings, ViewState } from './api';

const SETTINGS_KEY = 'clan.reglages';
const DEFAULT_SETTINGS: Settings = {
  masterVolume: 0.8, sfxVolume: 1, musicVolume: 0.6, quality: 'haute', screenShake: true,
};

function loadSettings(): Settings {
  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export async function startGame(canvas: HTMLCanvasElement, uiRoot: HTMLElement): Promise<void> {
  const map = getMap();
  const store = createSaveStore();
  const renderer = createRenderer(canvas);
  const audio = createAudio();
  const settings = loadSettings();
  const view: ViewState = {
    selectedUnitIds: [], hoveredUnitId: null, hoveredCell: null, pendingOrder: null, selectionBox: null,
  };
  let sim: Sim | null = null;
  const resetView = () => {
    Object.assign(view, {
      selectedUnitIds: [], hoveredUnitId: null, hoveredCell: null, pendingOrder: null, selectionBox: null,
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
      resetView();
      sim = createSim(createNewGame(Math.floor(Math.random() * 2 ** 31)));
    },
    async continueGame() {
      const loaded = await store.load(AUTOSAVE_SLOT);
      if (loaded.status !== 'ok') return loaded;
      const away = Math.max(0, (Date.now() - loaded.file.savedAt) / 1000);
      const offline = applyOffline(loaded.file.state, away);
      resetView();
      sim = createSim(loaded.file.state);
      return { status: 'ok', offline: offline.seconds > 0 ? offline : null };
    },
    async saveNow() {
      if (sim) await store.save(AUTOSAVE_SLOT, sim.state);
    },
    async quitToMenu() {
      await api.saveNow();
      sim = null;
      resetView();
      ui.showMenu();
    },
    listSaves: () => store.list(),
  };

  const ui = createUi(uiRoot, api);
  const autosave = createAutosave(store, () => sim?.state ?? null, (error) => {
    console.warn(error);
    ui.notify('Sauvegarde impossible.');
  });

  const resize = () => renderer.resize(innerWidth, innerHeight, Math.min(devicePixelRatio, 2));
  addEventListener('resize', resize);
  resize();
  const unlock = () => audio.unlock();
  addEventListener('pointerdown', unlock);
  addEventListener('keydown', unlock);

  await renderer.load((ratio) => ui.setLoading(ratio));
  ui.showMenu();

  let last = performance.now();
  const loop = (now: number) => {
    const realDt = Math.min((now - last) / 1000, 0.25);
    last = now;
    let frame: Frame | null = null;
    if (sim) {
      const events = sim.update(realDt);
      frame = { state: sim.state, map, alpha: sim.alpha, realDt, events, view, settings };
      if (events.some((e) => e.type === 'mission_ended')) void autosave.flush();
    }
    renderer.render(frame, realDt);
    ui.update(frame);
    audio.update(frame, renderer.cameraTarget(), settings);
    autosave.tick();
    // `scripts/smoke.mjs` attend ce repère.
    document.documentElement.dataset.ready = '1';
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
