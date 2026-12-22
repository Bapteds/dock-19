/** Propriétaire : dev-sauvegarde. Signatures fixées par docs/ARCHITECTURE.md. */
import type { GameState, Phase } from '../core/types';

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
  money: number;
  men: number;
}
export type LoadResult =
  | { status: 'ok'; file: SaveFile; migratedFrom: number | null }
  | { status: 'vide' }
  /** Le contenu brut est conservé à part ; l'interface propose de l'exporter ou de recommencer. */
  | { status: 'illisible'; raw: string; error: string };

/** Asynchrone pour pouvoir devenir un stockage côté serveur. */
export interface SaveStore {
  list(): Promise<SaveInfo[]>;
  load(slot: string): Promise<LoadResult>;
  /** Copie l'état au moment de l'appel. Rejette si l'écriture échoue (stockage plein). */
  save(slot: string, state: GameState): Promise<void>;
  remove(slot: string): Promise<void>;
}

export function createSaveStore(): SaveStore {
  return {
    list: async () => [],
    load: async () => ({ status: 'vide' }),
    save: async () => {},
    remove: async () => {},
  };
}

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
  return { tick() {}, flush: async () => {}, stop() {} };
}
