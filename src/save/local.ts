/**
 * `SaveStore` dans le navigateur. La partie elle-même est dans `localStorage` : l'écriture est synchrone, donc terminée quand la page se
 * ferme. Ses copies de sécurité sont dans le coffre (`vault.ts`, IndexedDB), et elle aussi si `localStorage` est plein : au chargement, la
 * plus récente gagne.
 */
import type { SaveFile, SaveInfo, SaveStore } from './index';
import { decode, encode, NewerVersionError } from './migrations';
import { isLocal, openVault, type Vault } from './vault';

const MAIN = 'clan.sauvegarde.';
/** Écriture d'avant, reprise si la principale est illisible. */
const PREVIOUS = 'clan.precedente.';
/** Dernière partie remplacée par une nouvelle sans passer par `remove`. */
const REPLACED = 'clan.ancienne.';
/** Contenus illisibles, numérotés, jamais effacés par le jeu. */
const UNREADABLE = 'clan.illisible.';
/** Partie telle qu'elle était avant de changer de version : `clan.avant-v7.auto.<date>`. Jamais effacée par le jeu. */
const BEFORE = 'clan.avant-v';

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
function told(error: unknown): SaveError {
  if (error instanceof SaveError) return error;
  return new SaveError(error instanceof DOMException && /quota/i.test(error.name) ? 'plein' : 'interdit', error);
}
function access<T>(action: (storage: Storage) => T): T {
  try {
    return action(localStorage);
  } catch (error) {
    throw told(error);
  }
}
const get = (key: string) => access((s) => s.getItem(key));
const set = (key: string, value: string) => access((s) => s.setItem(key, value));
const drop = (key: string) => access((s) => s.removeItem(key));

/** Le coffre, une fois les copies des versions d'avant sorties de `localStorage`. Chacune n'en est effacée qu'après relecture. */
let ready: Promise<Vault> | null = null;
const vaultOf = (): Promise<Vault> => (ready ??= openVault().then(async (vault) => {
  if (isLocal(vault)) return vault;
  try {
    for (const key of access((s) => Object.keys(s)).filter((k) => [PREVIOUS, REPLACED, UNREADABLE].some((p) => k.startsWith(p)))) {
      const raw = get(key);
      if (raw === null) continue;
      if (await vault.get(key) === null) await vault.set(key, raw);
      if (await vault.get(key) !== null) drop(key);
    }
  } catch (error) { console.warn('Copies laissées en place', error); }
  return vault;
}));

interface Good { raw: string; file: SaveFile; migratedFrom: number | null; recovered: boolean }
interface Reading {
  /** Contenu principal tel quel, null si l'emplacement est vide. */
  raw: string | null;
  /** Il vient du coffre, plus récent : `localStorage` était plein. */
  vaulted: boolean;
  /** Meilleure version lisible : la principale, sinon la précédente. */
  good: Good | null;
  /** Pourquoi la principale est illisible. */
  error: string | null;
}
const tryRead = (raw: string, recovered = false): Good | string => {
  try { return { raw, ...decode(raw), recovered }; } catch (cause) {
    if (cause instanceof NewerVersionError) throw cause;
    return cause instanceof Error ? cause.message : String(cause);
  }
};
async function read(slot: string): Promise<Reading> {
  const vault = await vaultOf(), here = get(MAIN + slot), there = isLocal(vault) ? null : await vault.get(MAIN + slot);
  let raw = here ?? there, error: string | null = null;
  if (raw === null) return { raw, vaulted: false, good: null, error };
  try {
    const tries = [here, there].filter((r) => r !== null).map((r) => tryRead(r)), good = tries.filter((t): t is Good => typeof t !== 'string').sort((a, b) => b.file.savedAt - a.file.savedAt)[0];
    if (good) return { raw: good.raw, vaulted: good.raw === there && good.raw !== here, good, error: null };
    error = tries[0] as string;
    const previous = await vault.get(PREVIOUS + slot), old = previous === null ? '' : tryRead(previous, true);
    return { raw, vaulted: here === null, good: typeof old === 'string' ? null : old, error };
  } catch (cause) {
    // Version plus récente : revenir à la copie ferait perdre des progrès intacts.
    return { raw, vaulted: here === null, good: null, error: cause instanceof Error ? cause.message : String(cause) };
  }
}

/** Copie à part ce qui est illisible. Sans effet si c'est déjà fait. */
async function setAside(slot: string, contents: readonly (string | null)[]): Promise<void> {
  const vault = await vaultOf();
  for (const raw of contents) {
    if (raw === null) continue;
    try {
      decode(raw);
    } catch {
      let n = 1, kept = await vault.get(`${UNREADABLE}${slot}.${n}`);
      while (kept !== null && kept !== raw) kept = await vault.get(`${UNREADABLE}${slot}.${++n}`);
      if (kept === null) await vault.set(`${UNREADABLE}${slot}.${n}`, raw);
    }
  }
}

export function createLocalStore(): SaveStore {
  /**
   * Partie suivie par cet onglet, et contenu de `localStorage` à sa dernière lecture ou écriture. `ours` : écrit d'ici, donc lisible et de
   * cette partie.
   */
  const tracked = new Map<string, { seed: number; raw: string | null; ours: boolean }>();
  /** Parties effacées depuis cet onglet : la sauvegarde automatique ne doit pas les réécrire. */
  const erased = new Set<number>();
  /** Copies à écrire dans le coffre, l'une après l'autre. */
  let queue: Promise<unknown> = Promise.resolve();
  const later = (job: (vault: Vault) => Promise<void>): Promise<void> => {
    const done = queue.then(vaultOf).then(job);
    queue = done.catch(() => undefined);
    return done;
  };

  return {
    async list() {
      try {
        const vault = await vaultOf(), keys = [...access((s) => Object.keys(s)), ...await vault.keys()];
        const slots = [...new Set(keys.filter((k) => k.startsWith(MAIN)).map((k) => k.slice(MAIN.length)))], out: SaveInfo[] = [];
        for (const slot of slots) {
          const file = (await read(slot)).good?.file;
          if (!file) { out.push({ slot, savedAt: 0, phase: 'planque', money: 0, dirty: 0, men: 0, unreadable: true }); continue; }
          const { phase, resources, men, finance, player } = file.state;
          out.push({ slot, savedAt: file.savedAt, phase, money: resources.money, dirty: finance.dirty + player.cash, men: men.length });
        }
        return out.sort((a, b) => b.savedAt - a.savedAt);
      } catch {
        return []; // Stockage interdit : le jeu démarre, `save` le signalera.
      }
    },

    async load(slot) {
      let reading: Reading;
      try {
        await queue;
        reading = await read(slot);
      } catch {
        return { status: 'vide' };
      }
      const { raw, good, error } = reading;
      if (raw === null) return { status: 'vide' };
      if (error !== null) {
        console.warn('Sauvegarde illisible', error);
        try {
          await setAside(slot, [raw, await (await vaultOf()).get(PREVIOUS + slot)]);
        } catch (failure) {
          console.warn('Mise de côté impossible, contenu laissé en place', failure);
        }
      }
      if (!good) return { status: 'illisible', raw, error: error ?? '' };
      const { file, migratedFrom, recovered } = good;
      if (migratedFrom !== null) {
        // La partie d'avant est gardée telle quelle, une fois pour toutes, avant que la première écriture la remplace.
        const vault = await vaultOf(), key = `${BEFORE}${migratedFrom + 1}.${slot}.${file.savedAt}`;
        try {
          if (await vault.get(key) === null) await vault.set(key, good.raw);
        } catch (failure) { console.warn("Copie d'avant conversion impossible", failure); }
      }
      let mine: string | null = null;
      try { mine = get(MAIN + slot); } catch { /* `save` le signalera */ }
      tracked.set(slot, { seed: file.state.seed, raw: mine, ours: false });
      // Horloge reculée : jamais de date dans le futur, donc jamais d'absence négative.
      file.savedAt = Math.min(file.savedAt, Date.now());
      return { status: 'ok', file, migratedFrom, recovered };
    },

    // Aucun `await` avant l'écriture dans `localStorage` : elle doit être finie avant que la page disparaisse.
    async save(slot, state) {
      if (erased.has(state.seed)) return;
      const { seed } = state, now = get(MAIN + slot), copies: ((vault: Vault) => Promise<void>)[] = [];
      let mine = tracked.get(slot), backup: string | null = null;
      if (mine?.seed === seed && mine.ours && now === mine.raw) {
        // Cas de presque toutes les sauvegardes automatiques : rien à relire, une grosse partie coûterait une image.
        backup = mine.raw;
      } else {
        if (mine?.seed !== seed) {
          // Nouvelle partie commencée dans cet onglet, ou nouvelle ville (V4) : l'ancienne est gardée à part.
          mine = { seed, raw: now, ours: false };
          tracked.set(slot, mine);
        }
        if (mine.raw !== now) throw new SaveError('conflit');
        if (now !== null) {
          let old: Good | string;
          try { old = tryRead(now); } catch { old = ''; }
          if (typeof old === 'string') copies.push(() => setAside(slot, [now]));
          else if (old.file.state.seed !== seed) copies.push(async (vault) => { await vault.set(REPLACED + slot, now); await vault.drop(PREVIOUS + slot); });
          else backup = now;
        }
      }
      if (backup !== null) { const before = backup; copies.push((vault) => vault.set(PREVIOUS + slot, before)); }
      const next = encode(state);
      let vital: ((vault: Vault) => Promise<void>) | null = null;
      const put = () => { set(MAIN + slot, next); mine.raw = next; mine.ours = true; };
      try {
        put();
        copies.push(async (vault) => { if (!isLocal(vault)) await vault.drop(MAIN + slot); });
      } catch (error) {
        if (told(error).code !== 'plein') throw error;
        vital = async (vault) => {
          if (!isLocal(vault)) return vault.set(MAIN + slot, next);
          // Pas de coffre et plus de place pour deux copies : la partie d'abord. Tant que la nouvelle n'est pas écrite, l'ancienne reste intacte.
          await vault.drop(PREVIOUS + slot);
          put();
        };
      }
      // Une copie de sécurité qui échoue n'empêche pas de jouer ; la partie elle-même, si.
      const spare = copies.map((copy) => later(copy).catch((error) => { console.warn('Copie de sécurité impossible', error); }));
      if (vital) await later(vital).catch((error) => { throw told(error); });
      await Promise.all(spare);
    },

    async remove(slot) {
      await queue;
      const mine = tracked.get(slot), vault = await vaultOf();
      if (mine) erased.add(mine.seed);
      const { good, raw } = await read(slot);
      if (good) erased.add(good.file.state.seed);
      await setAside(slot, [raw, await vault.get(PREVIOUS + slot)]);
      for (const prefix of [REPLACED, PREVIOUS, MAIN]) { drop(prefix + slot); await vault.drop(prefix + slot); }
      tracked.delete(slot);
    },
  };
}
