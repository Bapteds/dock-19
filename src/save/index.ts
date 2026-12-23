/** Propriétaire : dev-sauvegarde. Signatures fixées par docs/ARCHITECTURE.md. */
import type { GameState, Phase } from '../core/types';
import { createLocalStore } from './local';

export { SaveError } from './local';

export const AUTOSAVE_SLOT = 'auto';

export interface SaveFile {
  /** `SAVE_VERSION` au moment de l'écriture. */
  version: number;
  /** Horloge réelle, en millisecondes (Date.now()). Sert à la production hors ligne. */
  savedAt: number;
  state: GameState;
}
export interface SaveInfo {
  slot: string;
  savedAt: number;
  phase: Phase;
  /** Argent propre. */
  money: number;
  /** Argent sale, à la planque et sur le personnage. */
  dirty: number;
  men: number;
  /** Présente mais illisible : les autres champs sont vides, `load` donnera le détail. */
  unreadable?: boolean;
}
export type LoadResult =
  /** `recovered` : la dernière sauvegarde était illisible, ceci est la copie précédente. */
  | { status: 'ok'; file: SaveFile; migratedFrom: number | null; recovered?: boolean }
  | { status: 'vide' }
  /** Le contenu brut est conservé à part ; l'interface propose de l'exporter ou de recommencer. */
  | { status: 'illisible'; raw: string; error: string };

/** Asynchrone pour pouvoir devenir un stockage côté serveur. */
export interface SaveStore {
  list(): Promise<SaveInfo[]>;
  load(slot: string): Promise<LoadResult>;
  /**
   * Copie l'état au moment de l'appel. Rejette avec `SaveError` : stockage plein ou interdit,
   * ou partie reprise dans un autre onglet. Sans effet pour une partie effacée par `remove`.
   */
  save(slot: string, state: GameState): Promise<void>;
  /** Efface pour de bon. À appeler seulement sur demande explicite du joueur. */
  remove(slot: string): Promise<void>;
}

export function createSaveStore(): SaveStore {
  return createLocalStore();
}

/** Temps réel entre deux sauvegardes automatiques, en millisecondes. */
const AUTOSAVE_INTERVAL = 10_000;

export interface Autosave {
  /** À appeler à chaque image : décide s'il est temps d'écrire. */
  tick(): void;
  /** Écrit tout de suite (fin de mission, page cachée). */
  flush(): Promise<void>;
  stop(): void;
}

/** Sauvegarde régulière et à la fermeture de la page. `getState` rend null dans le menu. */
export function createAutosave(
  store: SaveStore, getState: () => GameState | null, onError: (error: unknown) => void,
): Autosave {
  let lastState: GameState | null = null;
  let lastAttempt = 0;
  /** Le jeu a tourné depuis la dernière écriture. */
  let dirty = false;
  let lastError: string | null = null;

  const flush = async () => {
    const state = getState();
    if (!state) return;
    lastState = state;
    lastAttempt = performance.now();
    dirty = false;
    try {
      await store.save(AUTOSAVE_SLOT, state);
      lastError = null;
    } catch (error) {
      dirty = true;
      // Une panne qui dure n'est signalée qu'une fois.
      const message = String(error);
      if (message !== lastError) onError(error);
      lastError = message;
    }
  };
  // Un onglet caché ne tourne plus. Le réécrire à sa fermeture avancerait `savedAt`
  // et ferait perdre la production hors ligne du temps passé caché.
  const onLeave = () => {
    if (dirty) void flush();
  };
  const onVisibility = () => {
    if (document.visibilityState === 'hidden') onLeave();
  };
  addEventListener('pagehide', onLeave);
  document.addEventListener('visibilitychange', onVisibility);

  return {
    tick() {
      const state = getState();
      if (!state) return;
      dirty = true;
      // Une partie qui vient de commencer ou de reprendre est écrite tout de suite.
      if (state !== lastState || performance.now() - lastAttempt >= AUTOSAVE_INTERVAL) void flush();
    },
    flush,
    stop() {
      removeEventListener('pagehide', onLeave);
      document.removeEventListener('visibilitychange', onVisibility);
    },
  };
}
