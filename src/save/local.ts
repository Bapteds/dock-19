/**
 * `SaveStore` dans le navigateur. La partie elle-même est dans `localStorage` : l'écriture est synchrone, donc terminée quand la page se
 * ferme. Ses copies de sécurité sont dans le coffre (`vault.ts`, IndexedDB), et elle aussi si `localStorage` est plein : au chargement, la
 * plus récente gagne.
 */
import type { Backup, SaveFile, SaveHistory, SaveInfo, SaveStore } from './index';
import { decode, encode, NewerVersionError, type Decoded } from './migrations';
import { isLocal, openVault, type Vault } from './vault';
import { clockOf } from '../core/city/clock';
import { SAVE_VERSION } from '../core/types';

const MAIN = 'clan.sauvegarde.';
/** Écriture d'avant, reprise si la principale est illisible. */
const PREVIOUS = 'clan.precedente.';
/** Dernière partie remplacée par une nouvelle sans passer par `remove`. */
const REPLACED = 'clan.ancienne.';
/** Contenus illisibles, numérotés, jamais effacés par le jeu. */
const UNREADABLE = 'clan.illisible.';
/**
 * Parties gardées à part, `clan.avant-<raison>.<emplacement>.<date>` : `v7` avant de passer à cette version, `ville` avant que la ville change
 * sous elle, `retour` avant un retour en arrière, `coffre` trouvée dans le coffre à côté d'une autre. Jamais effacées ni écrasées par le jeu.
 */
const BEFORE = 'clan.avant-';
/** Date de la partie écrite dans le coffre faute de place ici. Sans lui, on ne saurait pas qu'il manque quelque chose quand il ne s'ouvre pas. */
const ELSEWHERE = 'clan.coffre.';

const MESSAGES = {
  plein: 'Sauvegarde impossible : le stockage du navigateur est plein.',
  interdit: 'Sauvegarde impossible : le navigateur interdit le stockage.',
  conflit: 'Cette partie a été reprise ou effacée dans un autre onglet. Rechargez la page pour continuer.',
  copie: 'Sauvegarde en attente : il n\'y a plus de place pour garder ton ancienne partie à côté. Libère de la place dans le navigateur, puis continue.',
};
/** Phrases pour le joueur quand la partie s'ouvre quand même. */
const NOTICES = {
  copie: 'Ton ancienne partie n\'a pas pu être copiée. Elle reste intacte tant que la copie n\'est pas faite.',
  ailleurs: 'Une partie plus récente existe, mais le navigateur ne la donne pas pour l\'instant. Ferme les autres onglets du jeu et recharge la page.',
  prive: 'Le navigateur limite le stockage (navigation privée ?). La partie s\'enregistre, mais elle peut disparaître quand tu fermes la fenêtre.',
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

/** Date d'une partie sans la lire en entier ni la convertir. */
const dateOf = (raw: string): number => { try { return Number(JSON.parse(raw).savedAt) || 0; } catch { return 0; } };
/** Range `raw` sous `key`, ou sous `key.2`, `key.3`... si la place est prise par autre chose, puis relit. Rien n'est jamais remplacé. */
async function keep(vault: Vault, key: string, raw: string): Promise<void> {
  let name = key, there = await vault.get(name);
  for (let n = 2; there !== null && there !== raw; n++) there = await vault.get(name = `${key}.${n}`);
  if (there === raw) return;
  await vault.set(name, raw);
  if (await vault.get(name) !== raw) throw new Error('Copie relue différente');
}

/** La même partie, au caractère près. La date de l'en-tête ne compte pas : `restore` la change. */
function isSame(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 20) return false;
  const bare = (raw: string) => JSON.stringify({ ...JSON.parse(raw), savedAt: 0 });
  try { return bare(a) === bare(b); } catch { return false; }
}
/** Garde une partie à part, sauf si la même y est déjà. */
async function keepOnce(vault: Vault, why: string, slot: string, raw: string): Promise<void> {
  for (const id of await vault.keys()) {
    if (backupOf(id)?.slot !== slot) continue;
    const there = await vault.get(id);
    if (there !== null && isSame(there, raw)) return;
  }
  await keep(vault, `${BEFORE}${why}.${slot}.${dateOf(raw)}`, raw);
}
const backupOf = (id: string): { why: string; slot: string } | null => {
  const [, why, slot] = /^clan\.avant-([a-z0-9]+)\.(.+?)\.\d+(?:\.\d+)?$/.exec(id) ?? [];
  return slot === undefined ? null : { why, slot };
};

/** Le coffre, une fois les copies restées dans `localStorage` rangées dedans. Chacune n'en est effacée qu'après relecture. */
let ready: Promise<Vault> | null = null;
const vaultOf = (): Promise<Vault> => (ready ??= openVault().then(async (vault) => {
  if (isLocal(vault)) return vault;
  try {
    for (const key of access((s) => Object.keys(s)).filter((k) => [PREVIOUS, REPLACED, UNREADABLE, BEFORE].some((p) => k.startsWith(p)))) {
      const raw = get(key);
      if (raw === null) continue;
      const there = await vault.get(key);
      // Écrites un jour où le coffre ne s'ouvrait pas : la copie d'usage la plus récente gagne, les autres se gardent toutes.
      if (key.startsWith(PREVIOUS)) { if (there === null || dateOf(there) < dateOf(raw)) await vault.set(key, raw); } else await keep(vault, key, raw);
      drop(key);
    }
  } catch (error) { console.warn('Copies laissées en place', error); }
  return vault;
}));

interface Good extends Decoded { raw: string; recovered: boolean }
interface Reading {
  /** Contenu principal tel quel, null si l'emplacement est vide. */
  raw: string | null;
  /** Il vient du coffre, plus récent : `localStorage` était plein. */
  vaulted: boolean;
  /** Meilleure version lisible : la principale, sinon la précédente. */
  good: Good | null;
  /** Pourquoi la principale est illisible. */
  error: string | null;
  /** Une partie plus récente est dans le coffre, qui ne répond pas. */
  elsewhere: boolean;
}
const tryRead = (raw: string, recovered = false): Good | string => {
  try { return { raw, ...decode(raw), recovered }; } catch (cause) {
    if (cause instanceof NewerVersionError) throw cause;
    return cause instanceof Error ? cause.message : String(cause);
  }
};
async function read(slot: string): Promise<Reading> {
  const vault = await vaultOf(), here = get(MAIN + slot);
  let there: string | null = null, shut = isLocal(vault);
  // Un coffre qui lâche en route ne doit pas faire croire qu'il n'y a pas de partie.
  if (!shut) try { there = await vault.get(MAIN + slot); } catch (error) { console.warn('Coffre illisible', error); shut = true; }
  const elsewhere = shut && Number(get(ELSEWHERE + slot) ?? 0) > (here === null ? 0 : dateOf(here));
  const raw = here ?? there;
  if (raw === null) return { raw, vaulted: false, good: null, error: null, elsewhere };
  try {
    const tries = [here, there].filter((r) => r !== null).map((r) => tryRead(r)), good = tries.filter((t): t is Good => typeof t !== 'string').sort((a, b) => b.file.savedAt - a.file.savedAt)[0];
    if (good) {
      // Chrome ne range `localStorage` sur le disque qu'après quelques secondes, parfois des minutes. S'il plante, on y retrouve une vieille
      // partie, alors que la copie du coffre, rangée aussitôt, n'a qu'une sauvegarde de retard : la plus récente gagne.
      const spare = shut ? null : await vault.get(PREVIOUS + slot).catch(() => null), late = spare !== null && dateOf(spare) > good.file.savedAt ? tryRead(spare) : '';
      if (typeof late !== 'string') return { raw: late.raw, vaulted: false, good: late, error: null, elsewhere };
    }
    if (good) return { raw: good.raw, vaulted: good.raw === there && good.raw !== here, good, error: null, elsewhere };
    const error = tries[0] as string, previous = await vault.get(PREVIOUS + slot).catch(() => null), old = previous === null ? '' : tryRead(previous, true);
    return { raw, vaulted: here === null, good: typeof old === 'string' ? null : old, error, elsewhere };
  } catch (cause) {
    // Version plus récente : revenir à la copie ferait perdre des progrès intacts.
    return { raw, vaulted: here === null, good: null, error: cause instanceof Error ? cause.message : String(cause), elsewhere };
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

export function createLocalStore(): SaveStore & SaveHistory {
  /**
   * Partie suivie par cet onglet, et contenu de `localStorage` à sa dernière lecture ou écriture. `ours` : écrit d'ici, donc lisible et de
   * cette partie.
   */
  const tracked = new Map<string, { seed: number; raw: string | null; ours: boolean; /** Contenu du coffre connu d'ici : le retirer ne perd rien. */ vaulted?: string | null }>();
  /** Copies d'avant conversion pas encore faites : rien ne remplace la partie d'ici là. */
  const owed = new Map<string, { why: string; raw: string }>();
  /** Parties effacées depuis cet onglet : la sauvegarde automatique ne doit pas les réécrire. */
  const erased = new Set<number>();
  /** Copies à écrire dans le coffre, l'une après l'autre. */
  let queue: Promise<unknown> = Promise.resolve();
  const later = (job: (vault: Vault) => Promise<void>): Promise<void> => {
    const done = queue.then(vaultOf).then(job);
    queue = done.catch(() => undefined);
    return done;
  };

  /** Fait la copie due. Dans un navigateur plein et sans coffre, la copie d'usage, plus vieille, lui laisse sa place. */
  const settleDebt = async (slot: string): Promise<void> => {
    const debt = owed.get(slot);
    if (!debt) return;
    const vault = await vaultOf();
    try { await keepOnce(vault, debt.why, slot, debt.raw); } catch (error) {
      if (!isLocal(vault) || told(error).code !== 'plein') throw error;
      await vault.drop(PREVIOUS + slot);
      await keepOnce(vault, debt.why, slot, debt.raw);
    }
    owed.delete(slot);
  };

  /** Une autre partie attend dans le coffre, écrite un jour où celle-ci n'avait pas pu l'être : elle se garde. */
  const spareOther = async (vault: Vault, slot: string, known: string | null | undefined): Promise<void> => {
    const left = await vault.get(MAIN + slot);
    if (left !== null && left !== known) await keepOnce(vault, 'coffre', slot, left);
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
      let notice = reading.elsewhere ? NOTICES.ailleurs : undefined;
      if (raw === null) return reading.elsewhere ? { status: 'illisible', raw: '', error: NOTICES.ailleurs } : { status: 'vide' };
      if (error !== null) {
        console.warn('Sauvegarde illisible', error);
        try {
          await setAside(slot, [raw, await (await vaultOf()).get(PREVIOUS + slot)]);
        } catch (failure) {
          console.warn('Mise de côté impossible, contenu laissé en place', failure);
        }
      }
      if (!good) return { status: 'illisible', raw, error: error ?? '' };
      const { file, migratedFrom, recovered, moved } = good;
      owed.delete(slot);
      if (migratedFrom !== null || moved) {
        // La partie d'avant est gardée telle quelle avant que la première écriture la remplace. Coupé avant, tout recommence au prochain chargement.
        owed.set(slot, { why: migratedFrom !== null ? `v${SAVE_VERSION}` : 'ville', raw: good.raw });
        try { await settleDebt(slot); } catch (failure) { console.warn("Copie d'avant conversion impossible", failure); notice ??= NOTICES.copie; }
      }
      let mine: string | null = null;
      try { mine = get(MAIN + slot); } catch { /* `save` le signalera */ }
      tracked.set(slot, { seed: file.state.seed, raw: mine, ours: false, vaulted: reading.vaulted ? good.raw : undefined });
      // Horloge reculée : jamais de date dans le futur, donc jamais d'absence négative.
      file.savedAt = Math.min(file.savedAt, Date.now());
      return { status: 'ok', file, migratedFrom, recovered, ...(notice ? { notice } : {}) };
    },

    // Aucun `await` avant l'écriture dans `localStorage` : elle doit être finie avant que la page disparaisse.
    async save(slot, state) {
      if (erased.has(state.seed)) return;
      // Seul cas où l'on attend : l'ancienne partie est encore la seule, elle passe avant la nouvelle.
      if (owed.has(slot) && tracked.get(slot)?.seed === state.seed) await settleDebt(slot).catch((error) => { throw new SaveError('copie', error); });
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
        const { vaulted } = mine;
        if (vaulted !== null) copies.push(async (vault) => {
          if (isLocal(vault)) return;
          await spareOther(vault, slot, vaulted);
          await vault.drop(MAIN + slot);
          drop(ELSEWHERE + slot);
          mine.vaulted = null;
        });
      } catch (error) {
        if (told(error).code !== 'plein') throw error;
        vital = async (vault) => {
          if (!isLocal(vault)) {
            await spareOther(vault, slot, mine.vaulted);
            await vault.set(MAIN + slot, next);
            mine.vaulted = next;
            try { set(ELSEWHERE + slot, String(dateOf(next))); } catch { /* Plus une seule place : on s'en passe. */ }
            return;
          }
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
      owed.delete(slot);
      for (const prefix of [REPLACED, PREVIOUS, MAIN, ELSEWHERE]) { drop(prefix + slot); await vault.drop(prefix + slot); }
      tracked.delete(slot);
    },

    async warning() {
      try { return isLocal(await vaultOf()) ? NOTICES.prive : null; } catch { return MESSAGES.interdit; }
    },

    async backups(slot) {
      const out: Backup[] = [];
      try {
        const vault = await vaultOf();
        for (const id of await vault.keys()) {
          const of = backupOf(id);
          if (of?.slot !== slot) continue;
          const raw = await vault.get(id);
          try {
            const { savedAt, version, state } = JSON.parse(raw!);
            out.push({ id, why: of.why, savedAt, version, day: clockOf(state.time.now).day, money: state.resources.money, dirty: (state.finance?.dirty ?? 0) + (state.player?.cash ?? 0), men: state.men.length });
          } catch { /* Illisible : elle reste là, mais on ne propose pas d'y revenir. */ }
        }
      } catch (error) { console.warn('Copies introuvables', error); }
      return out.sort((a, b) => b.savedAt - a.savedAt);
    },

    async backup(id) { return (await vaultOf()).get(id); },

    async restore(slot, id) {
      await queue;
      const vault = await vaultOf(), raw = id.startsWith(BEFORE) ? await vault.get(id) : null;
      if (raw === null) throw new Error('Copie introuvable');
      const { file } = decode(raw), { good } = await read(slot), here = get(MAIN + slot);
      try {
        // Ce qu'on quitte se garde d'abord : la dernière partie lisible, pour revenir du retour, et à part tout ce qui est abîmé.
        const all = [here, ...isLocal(vault) ? [] : [await vault.get(MAIN + slot)], await vault.get(PREVIOUS + slot)];
        await setAside(slot, all);
        if (good) await keepOnce(vault, 'retour', slot, good.raw);
        if (!isLocal(vault)) await spareOther(vault, slot, good?.raw);
      } catch (error) { throw new SaveError('copie', error); }
      // Datée de maintenant : la plus récente gagne au chargement, et le temps passé depuis ne rapporte rien.
      const back = JSON.stringify({ ...JSON.parse(raw), savedAt: Date.now() });
      let vaulted = false;
      try { set(MAIN + slot, back); } catch (error) {
        if (told(error).code !== 'plein' || isLocal(vault)) throw error;
        vaulted = true;
        await vault.set(MAIN + slot, back);
      }
      if ((vaulted ? await vault.get(MAIN + slot) : get(MAIN + slot)) !== back) {
        if (!vaulted && here !== null) set(MAIN + slot, here);
        throw new SaveError('interdit');
      }
      // Écrite et relue : le reste peut partir. Sa copie d'usage la suit aussitôt, sur le disque même si le navigateur plante.
      try {
        if (!isLocal(vault)) await vault.set(PREVIOUS + slot, back);
        else await vault.drop(PREVIOUS + slot);
        if (vaulted) set(ELSEWHERE + slot, String(dateOf(back)));
        else { if (!isLocal(vault)) await vault.drop(MAIN + slot); drop(ELSEWHERE + slot); }
      } catch (error) { console.warn('Copies pas encore rangées', error); }
      owed.delete(slot);
      // Un nouvel essai après « Nouvelle partie » : celle-ci a de nouveau le droit de s'écrire.
      erased.delete(file.state.seed);
    },
  };
}
