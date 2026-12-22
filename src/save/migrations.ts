/** Lecture d'une sauvegarde brute, et passage des anciennes versions à la version courante. */
import { SAVE_VERSION } from '../core/types';
import type { SaveFile } from './index';

/**
 * Clé = version de départ : `MIGRATIONS[1]` transforme un état v1 en état v2. Elles s'enchaînent.
 * L'ancien état n'a plus de type, d'où le `any`.
 */
const MIGRATIONS: Record<number, (state: any) => any> = {};

/** Sauvegarde écrite par une version plus récente du jeu : intacte, mais pas lisible ici. */
export class NewerVersionError extends Error {}

/** Lève une erreur si le contenu n'est pas une sauvegarde utilisable. */
export function decode(raw: string): { file: SaveFile; migratedFrom: number | null } {
  const file = JSON.parse(raw);
  const from = file?.version;
  if (!Number.isInteger(from) || !Number.isFinite(file.savedAt)) throw new Error('En-tête de sauvegarde invalide');
  if (from > SAVE_VERSION) {
    throw new NewerVersionError('Sauvegarde créée par une version plus récente du jeu : rechargez la page');
  }
  let state = file.state;
  for (let v = from; v < SAVE_VERSION; v++) {
    const migrate = MIGRATIONS[v];
    if (!migrate) throw new Error(`Migration absente depuis la version ${v}`);
    state = migrate(state);
  }
  const usable = Number.isFinite(state?.seed) && Number.isFinite(state.time?.tick)
    && typeof state.phase === 'string' && Array.isArray(state.men) && state.resources && state.rng;
  if (!usable) throw new Error('Contenu de sauvegarde incomplet');
  return {
    file: { version: SAVE_VERSION, savedAt: file.savedAt, state },
    migratedFrom: from < SAVE_VERSION ? from : null,
  };
}
