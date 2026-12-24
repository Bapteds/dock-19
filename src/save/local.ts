/**
 * `SaveStore` dans le navigateur.
 * localStorage plutôt qu'IndexedDB : l'écriture est synchrone, donc terminée quand la page se ferme.
 */
import { SAVE_VERSION } from '../core/types';
import type { SaveFile, SaveStore } from './index';
import { decode, NewerVersionError, toSaved } from './migrations';

const MAIN = 'clan.sauvegarde.';
/** Écriture d'avant, reprise si la principale est illisible. */
const PREVIOUS = 'clan.precedente.';
/** Dernière partie remplacée par une nouvelle sans passer par `remove`. */
const REPLACED = 'clan.ancienne.';
/** Contenus illisibles, numérotés, jamais effacés par le jeu. */
const UNREADABLE = 'clan.illisible.';

const MESSAGES = {
  plein: 'Sauvegarde impossible : le stockage du navigateur est plein.',
  interdit: 'Sauvegarde impossible : le navigateur interdit le stockage.',
  conflit: 'Cette partie a été reprise ou effacée dans un autre onglet. Rechargez la page pour continuer.',
};
/** `message` peut être montré tel quel au joueur. */
export class SaveError extends Error {
  constructor(readonly code: keyof typeof MESSAGES, cause?: unknown) {
    super(MESSAGES[code], { cause });
  }
}

/** Traduit les exceptions du navigateur. L'accès à `localStorage` peut lui-même échouer. */
function access<T>(action: (storage: Storage) => T): T {
  try {
    return action(localStorage);
  } catch (error) {
    const full = error instanceof DOMException && /quota/i.test(error.name);
    throw new SaveError(full ? 'plein' : 'interdit', error);
  }
}
const get = (key: string) => access((s) => s.getItem(key));
const set = (key: string, value: string) => access((s) => s.setItem(key, value));
const drop = (key: string) => access((s) => s.removeItem(key));

interface Reading {
  /** Contenu principal tel quel, null si l'emplacement est vide. */
  raw: string | null;
  /** Meilleure version lisible : la principale, sinon la précédente. */
  good: { raw: string; file: SaveFile; migratedFrom: number | null; recovered: boolean } | null;
  /** Pourquoi la principale est illisible. */
  error: string | null;
}

function read(slot: string): Reading {
  const raw = get(MAIN + slot);
  if (raw === null) return { raw, good: null, error: null };
  try {
    return { raw, good: { raw, ...decode(raw), recovered: false }, error: null };
  } catch (cause) {
    const error = cause instanceof Error ? cause.message : String(cause);
    // Version plus récente : revenir à la copie ferait perdre des progrès intacts.
    const previous = cause instanceof NewerVersionError ? null : get(PREVIOUS + slot);
    if (previous !== null) {
      try {
        return { raw, good: { raw: previous, ...decode(previous), recovered: true }, error };
      } catch { /* les deux sont illisibles */ }
    }
    return { raw, good: null, error };
  }
}

/** Copie à part ce qui est illisible. Sans effet si c'est déjà fait. */
function setAsideUnreadable(slot: string): void {
  for (const raw of [get(MAIN + slot), get(PREVIOUS + slot)]) {
    if (raw === null) continue;
    try {
      decode(raw);
    } catch {
      let n = 1;
      let kept = get(`${UNREADABLE}${slot}.${n}`);
      while (kept !== null && kept !== raw) kept = get(`${UNREADABLE}${slot}.${++n}`);
      if (kept === null) set(`${UNREADABLE}${slot}.${n}`, raw);
    }
  }
}

export function createLocalStore(): SaveStore {
  /** Partie suivie par cet onglet, et contenu du disque à sa dernière lecture ou écriture. `ours` : écrit d'ici, donc lisible et de cette partie. */
  const tracked = new Map<string, { seed: number; raw: string | null; ours: boolean }>();
  /** Parties effacées depuis cet onglet : la sauvegarde automatique ne doit pas les réécrire. */
  const erased = new Set<number>();

  return {
    async list() {
      try {
        const slots = access((s) => Object.keys(s)).filter((k) => k.startsWith(MAIN)).map((k) => k.slice(MAIN.length));
        return slots.map((slot) => {
          const file = read(slot).good?.file;
          if (!file) return { slot, savedAt: 0, phase: 'planque' as const, money: 0, dirty: 0, men: 0, unreadable: true };
          const { phase, resources, men, finance, player } = file.state;
          return { slot, savedAt: file.savedAt, phase, money: resources.money, dirty: finance.dirty + player.cash, men: men.length };
        }).sort((a, b) => b.savedAt - a.savedAt);
      } catch {
        return []; // Stockage interdit : le jeu démarre, `save` le signalera.
      }
    },

    async load(slot) {
      let reading: Reading;
      try {
        reading = read(slot);
      } catch {
        return { status: 'vide' };
      }
      const { raw, good, error } = reading;
      if (raw === null) return { status: 'vide' };
      if (error !== null) {
        console.warn('Sauvegarde illisible', error);
        try {
          setAsideUnreadable(slot);
        } catch (failure) {
          console.warn('Mise de côté impossible, contenu laissé en place', failure);
        }
      }
      if (!good) return { status: 'illisible', raw, error: error ?? '' };
      const { file, migratedFrom, recovered } = good;
      tracked.set(slot, { seed: file.state.seed, raw, ours: false });
      // Horloge reculée : jamais de date dans le futur, donc jamais d'absence négative.
      file.savedAt = Math.min(file.savedAt, Date.now());
      return { status: 'ok', file, migratedFrom, recovered };
    },

    // Aucun `await` ici : tout doit être écrit avant que la page disparaisse.
    async save(slot, state) {
      if (erased.has(state.seed)) return;
      const { seed } = state;
      let mine = tracked.get(slot), backup: string | null = null;
      if (mine?.seed === seed && mine.ours && get(MAIN + slot) === mine.raw) {
        // Cas de presque toutes les sauvegardes automatiques : rien à relire, une grosse partie coûterait une image.
        backup = mine.raw;
      } else {
        const { raw, good, error } = read(slot);
        if (mine?.seed !== seed) {
          // Nouvelle partie commencée dans cet onglet, ou nouvelle ville (V4) : l'ancienne est gardée à part.
          mine = { seed, raw, ours: false };
          tracked.set(slot, mine);
        }
        if (mine.raw !== raw) throw new SaveError('conflit');
        if (error !== null) setAsideUnreadable(slot);
        if (good && good.file.state.seed !== seed) {
          set(REPLACED + slot, good.raw);
          drop(PREVIOUS + slot);
        } else if (good && !good.recovered) backup = good.raw;
      }
      const file: SaveFile = { version: SAVE_VERSION, savedAt: Date.now(), state: toSaved(state) };
      const next = JSON.stringify(file);
      try {
        if (backup !== null) set(PREVIOUS + slot, backup);
        set(MAIN + slot, next);
      } catch (error) {
        // Plus de place pour deux copies : la partie d'abord. Tant que la nouvelle n'est pas écrite, la principale reste intacte.
        if (!(error instanceof SaveError && error.code === 'plein') || backup === null) throw error;
        drop(PREVIOUS + slot);
        set(MAIN + slot, next);
      }
      mine.raw = next;
      mine.ours = true;
    },

    async remove(slot) {
      const mine = tracked.get(slot);
      if (mine) erased.add(mine.seed);
      const { good } = read(slot);
      if (good) erased.add(good.file.state.seed);
      setAsideUnreadable(slot);
      for (const prefix of [REPLACED, PREVIOUS, MAIN]) drop(prefix + slot);
      tracked.delete(slot);
    },
  };
}
