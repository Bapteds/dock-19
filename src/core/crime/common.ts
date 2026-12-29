/** Outils communs des dossiers : mémoire, lieux, habitants, étapes et indices. Rien ici ne tire au sort. */
import { CRIME, ENEMIES, PLAYER } from '../../data';
import extra from '../../data/crime.json';
import { linksOf, personOf, personOfUnit, whereIs } from '../npc';
import { playerUnit } from '../player/move';
import { distance, isUpstairs, newId, placeOf } from '../query';
import type {
  CaseFile, CaseStep, Clue, EnemyId, EntityId, GameState, LinkKind, MapDef, Memo, MissionState, Person, SimContext, Unit, Vec2,
} from '../types';
import { homeById } from '../world';
import { gap, lodgingOf, streetSide, towerAt } from './place';

/** Clés ajoutées à `crime.json` que `CrimeData` ne décrit pas encore. */
export const FIND = extra.discovery;
export const LATE = extra.aftermath;
export const SEARCH = extra.inquiry.search;
export const LINE = extra.phone;
/** Vol de voiture et cambriolage (`cases.minor`) : part des indices, plafond, ce qu'ajoute chaque affaire liée, lenteur, durée en secondes. */
export const SMALL = extra.inquiry.minor;
export const SHOT_SIGHT = extra.cases.shotSight;
export const HEARD = extra.heardShots;
/** Ce que chaque genre d'affaire fait venir. `bruit` : on a seulement entendu quelque chose. */
export const RESPONSE = extra.response;
/** Du plus grave au moins grave. */
export const GRAVITY: readonly CaseFile['kind'][] = ['meurtre', 'enlevement', 'braquage', 'agression', 'incendie', 'cambriolage', 'vol_voiture'];
export const REACH = PLAYER.interactDistance;

export const num = (memo: Memo, key: string, fallback = 0): number => {
  const v = memo[key];
  return typeof v === 'number' ? v : fallback;
};
/** Place gardée dans des notes : `<clé>X`, `<clé>Z`, et `<clé>N` pour un étage. */
export function placeIn(memo: Memo, key: string): Vec2 {
  const level = memo[`${key}N`], p: Vec2 = { x: num(memo, `${key}X`), z: num(memo, `${key}Z`) };
  return typeof level === 'number' ? { ...p, level } : p;
}
export const range = (ctx: SimContext, r: readonly number[]): number => ctx.rng.range(r[0], r[1]);

/** Sortie du personnage en ville : là seulement, des unités peuvent jouer une étape. */
export function outing(state: GameState): MissionState | null {
  const { mission } = state;
  return mission?.sortie?.player && !mission.sortie.civic && !mission.outcome ? mission : null;
}
/** Le personnage est à moins de `gap` mètres. */
export function isNear(state: GameState, pos: Vec2, reach: number): boolean {
  const u = outing(state) && playerUnit(state);
  return !!u && distance(u.pos, pos) <= reach;
}
/** Assez près pour le voir, et au même étage. */
export function inSight(state: GameState, pos: Vec2): boolean {
  const u = outing(state) && playerUnit(state);
  return !!u && gap(u.pos, pos) <= CRIME.cases.sightRange;
}

// --- Lieux -------------------------------------------------------------------------

/** Où l'on se tient pour cette affaire : devant la porte, celle du palier pour un appartement, ou sur place. `memo.devant` : volé dedans, sorti dans la rue (voiture d'un salon). */
export function sceneOf(map: MapDef, file: Pick<CaseFile, 'buildingId' | 'homeId' | 'pos'> & { memo?: Memo }): Vec2 {
  if (file.buildingId === null) return file.pos;
  if (file.memo?.devant === true) return streetSide(map, file.pos);
  const home = homeById(map, lodgingOf(file));
  if (home || isUpstairs(file.pos)) return home?.doorOutside ?? file.pos;
  return map.entrances.find((e) => e.buildingId === file.buildingId)?.pos ?? file.pos;
}
/** Sa rue, sinon la voie la plus proche, son quartier, ou la campagne. */
export function streetName(map: MapDef, file: CaseFile): string {
  // Un gros coup : la voie devant sa porte, telle qu'écrite à l'écran (`heist.ts`).
  if (typeof file.memo.voie === 'string') return file.memo.voie;
  const tower = towerAt(map, file.pos);
  // Au fond d'une maison, une autre voie peut être plus proche : l'adresse est celle de sa porte.
  return placeOf(map, tower?.house ? { ...file, pos: tower.door } : file);
}

// --- Habitants ---------------------------------------------------------------------

export const person = (state: GameState, id: string | null): Person | null => (id === null ? null : personOf(state, id));
export const nameOf = (state: GameState, id: string | null, fallback: string): string => person(state, id)?.name ?? fallback;
const isWoman = (model: string): boolean => model.startsWith('passante');
/** Accord avec cet habitant : son modèle dit si c'est une femme, comme pour son prénom. */
export const agree = (who: Person, man: string, woman: string): string => (isWoman(who.model) ? woman : man);
/** Sans fiche d'habitant : ce que les gens disent de lui. Celui qui a un vrai nom, comme la cible d'un contrat, le garde. */
const UNNAMED: Partial<Record<EnemyId, readonly [string, string]>> = {
  passant: ['Un passant', 'Une passante'], habitant: ['Un habitant', 'Une habitante'], commercant: ['Un commerçant', 'Une commerçante'],
};
export function victimName(u: Unit, known: boolean): string {
  if (u.name === 'Vigile') return 'Un vigile';
  if (known || !u.enemy || u.name !== ENEMIES[u.enemy].name) return u.name;
  const own = UNNAMED[u.enemy];
  if (own) return own[isWoman(u.model) ? 1 : 0];
  return u.faction === 'police' && u.enemy !== 'convoyeur' ? 'Un policier' : `Un ${u.name[0].toLowerCase()}${u.name.slice(1)}`;
}
/** « Une passante » devient « une passante » au milieu d'une phrase. Un nom propre ne bouge pas. */
export const inline = (name: string): string => (/^(Une? |Le gardien|Le vigile|Quelqu'un sur place)/.test(name) ? name[0].toLowerCase() + name.slice(1) : name);
/** « de Paul », « d'Alice », « d'une passante ». */
export const de = (name: string): string => (/^(hél|[aeiouàâéèêëîïôöùûü])/i.test(name) ? `d'${inline(name)}` : `de ${name}`);
/** « Jeanne Conti est morte ». Sexe inconnu : une tournure qui va à tous. */
export function isDead(state: GameState, victim: { name: string; personId: string | null }): string {
  const who = person(state, victim.personId), { name } = victim;
  return `${name} ${who ? agree(who, 'est mort', 'est morte') : name.startsWith('Une ') ? 'est morte' : name.startsWith('Un ') ? 'est mort' : 'a perdu la vie'}`;
}

/** Encore là, et libre de ses mouvements : ni mort, ni disparu, ni remplacé, ni à l'hôpital. `linksOf` garde les morts. */
export function isAround(state: GameState, id: string): boolean {
  const where = whereIs(state, id, state.time.now);
  return where !== null && where.activity !== 'absent';
}
export function linkBetween(state: GameState, aId: string | null, bId: string): LinkKind | null {
  if (aId === null) return null;
  const link = linksOf(state, aId).find((l) => l.personId === bId);
  if (link) return link.kind;
  const a = person(state, aId), b = person(state, bId);
  return a && b && a.dwelling === b.dwelling ? 'famille' : null;
}
/** L'habitant que joue cette unité, ou null pour un inconnu. */
export function personIdOf(state: GameState, u: Unit | null): string | null {
  return u ? personOfUnit(state, u.id) : null;
}

// --- Dossier -----------------------------------------------------------------------

/** Dossier de ce corps, ou null. */
export function caseOfBody(state: GameState, bodyId: EntityId): CaseFile | null {
  const { cases } = state.crime;
  if (!cases.length) return null;
  const own = cases.find((c) => c.bodyId === bodyId || c.memo[`corps_${bodyId}`] === true);
  if (own) return own;
  // Le corps vient d'être posé, un pas après la mort : on le reconnaît à son unité.
  const unitId = state.npc.bodies.find((b) => b.id === bodyId)?.unitId ?? null;
  return unitId === null ? null : (cases.find((c) => c.memo[`unite_${unitId}`] === true) ?? null);
}
export const isOpen = (c: CaseFile): boolean => c.status !== 'juge' && c.status !== 'classe';
/** Une étape de plus dans la chaîne. Le joueur la voit s'il suit le dossier, ou s'il est sur place. */
export function addStep(ctx: SimContext, file: CaseFile, what: CaseStep['what'], personId: string | null, text: string, known?: boolean): void {
  const { state, map } = ctx;
  file.steps.push({ at: state.time.now, what, personId, text, known: known ?? (file.known || inSight(state, sceneOf(map, file))) });
  // Le début de la chaîne (l'acte, puis qui a appelé) reste toujours lisible.
  while (file.steps.length > CRIME.cases.stepsMax) {
    const i = file.steps.findIndex((s) => s.what === 'indice' || s.what === 'collegue' || s.what === 'proche' || s.what === 'voisins');
    file.steps.splice(i > 0 ? i : 1, 1);
  }
}
export function makeKnown(ctx: SimContext, file: CaseFile): void {
  if (file.known) return;
  file.known = true;
  for (const s of file.steps) s.known = true;
  // Un témoin qui n'a pas encore parlé se sait aussi : c'est le moment d'aller le voir.
  for (const c of file.clues) if (c.collected || c.kind === 'temoin') c.known = true;
  ctx.emit({ type: 'case_known', caseId: file.id });
}
/** Dernier acte de ce crime : une fusillade reste une seule affaire tant qu'elle dure. */
export const lastAct = (c: CaseFile): number => num(c.memo, 'dernier', c.at);

/**
 * `link` : ce qui relie cet indice au joueur, en quelques mots. Sans lui, l'indice fait avancer l'affaire sans jamais le nommer.
 * Le mot est gardé dans `memo.lien_<indice>`.
 */
export function putClue(
  ctx: SimContext, file: CaseFile, clue: Pick<Clue, 'kind' | 'ref' | 'label'> & { strength?: number; known?: boolean; link?: string | null },
): Clue | null {
  const { state } = ctx, { now } = state.time;
  // Un témoin acheté ou intimidé ne revient pas sur sa parole.
  if (!isOpen(file) || (clue.kind === 'temoin' && clue.ref !== null && file.memo[`muet_${clue.ref}`] === true)) return null;
  const old = file.clues.find((c) => c.kind === clue.kind && c.ref === clue.ref);
  if (old && clue.link) linkClue(file, old, clue.link);
  // Le même indice deux fois n'en fait qu'un. Une trace de plus ne pèse plus rien au-delà de quelques-unes.
  if (old || (clue.kind === 'trace' && file.clues.filter((c) => c.kind === 'trace').length >= CRIME.traces.clueMax)) return old ?? null;
  const life = CRIME.clues.life[clue.kind], share = file.memo.guerre === true ? CRIME.cases.gangMult : 1;
  const made: Clue = {
    id: newId(state), kind: clue.kind, at: now, strength: Math.round((clue.strength ?? CRIME.clues.strength[clue.kind]) * share),
    until: life === null ? null : now + life, collected: false, known: clue.known ?? (clue.kind === 'temoin' && file.known), ref: clue.ref, label: clue.label, action: null,
  };
  file.clues.push(made);
  if (clue.link) linkClue(file, made, clue.link);
  return made;
}

// --- Le nom du joueur --------------------------------------------------------------

export const isNamed = (file: CaseFile): boolean => file.suspects.some((s) => s.isPlayer);
/** Ce qui relie cet indice au joueur, ou null. La première raison reste. */
export const linkOf = (file: CaseFile, clue: Pick<Clue, 'id'>): string | null => { const why = file.memo[`lien_${clue.id}`]; return typeof why === 'string' ? why : null; };
export function linkClue(file: CaseFile, clue: Pick<Clue, 'id'>, why: string): void {
  if (file.byPlayer) file.memo[`lien_${clue.id}`] ??= why;
}
/** Le nom du joueur entre au dossier, une fois, avec sa raison. */
export function nameHim(ctx: SimContext, file: CaseFile, why: string): void {
  if (isNamed(file) || !isOpen(file)) return;
  file.suspects.push({ name: ctx.state.player.man.name, gang: null, isPlayer: true, weight: file.progress });
  file.memo.nomme = why;
  addStep(ctx, file, 'suspect', null, `Ton nom est apparu : ${why}.`);
}
/** Pourquoi son nom est au dossier. null : il n'y est pas. */
export const whyNamed = (file: CaseFile): string | null => (!isNamed(file) ? null : typeof file.memo.nomme === 'string' ? file.memo.nomme : 'un indice menait à toi');
/** On y a pris des objets : revendus ou retrouvés chez lui, ils mènent à lui. */
export const isTheft = (c: CaseFile): boolean => c.kind === 'cambriolage' || c.memo.vol === true;
/** Affaire ouverte depuis que seul son propre visage peut nommer le joueur. Les autres continuent comme elles ont commencé. */
export const isNewRule = (c: CaseFile): boolean => num(c.memo, 'regle') >= RULE;
export const RULE = 2;
/** Petite affaire : vol de voiture ou cambriolage. */
export const isMinor = (file: CaseFile): boolean => CRIME.cases.minor.includes(file.kind);
/** Combien d'autres dossiers ouverts portent le nom du joueur. */
export const linkedCases = ({ crime }: GameState, file: CaseFile): number => crime.cases.filter((c) => c !== file && c.byPlayer && isOpen(c) && isNamed(c)).length;
/** Petite affaire : ses indices pèsent moins et elle plafonne loin du mandat. Chaque autre dossier au nom du joueur relève les deux. */
export function shareOf(state: GameState, file: CaseFile): number {
  return isMinor(file) ? Math.min(1, SMALL.share + SMALL.step * linkedCases(state, file)) : 1;
}
function weighed(state: GameState, file: CaseFile, sum: number): number {
  return Math.min(100, sum * shareOf(state, file), isMinor(file) ? SMALL.max + 100 * SMALL.step * linkedCases(state, file) : 100);
}
/** Avancement affiché pour cette somme d'indices : arrondi, jamais sous zéro. */
const progressAt = (state: GameState, file: CaseFile, sum: number): number => Math.round(Math.max(0, weighed(state, file, sum)));
const collected = (file: CaseFile): number => file.clues.reduce((n, c) => n + (c.collected ? c.strength : 0), num(file.memo, 'ecart'));
/** Ce que `delta` change vraiment à l'avancement, si `clue` compte (relevé ou non). Pour l'interface. */
export function realEffect(state: GameState, file: CaseFile, clue: Clue | null, delta: number): number {
  const sum = collected(file) + (clue && !clue.collected ? clue.strength : 0);
  return progressAt(state, file, sum + (clue && delta < 0 ? Math.max(delta, -clue.strength) : delta)) - progressAt(state, file, sum);
}
/** Ce que `delta` retire sous zéro : rien ne baisse plus, mais les prochains indices en seront diminués. Pour l'interface. */
export const spareEffect = (state: GameState, file: CaseFile, delta: number): number => Math.round(Math.min(0, weighed(state, file, collected(file) + delta)));
/** Force des indices relevés, plus ce que les actions du joueur ont ajouté ou retiré. */
export function refresh(ctx: SimContext, file: CaseFile, clueId: EntityId | null): void {
  const progress = progressAt(ctx.state, file, collected(file));
  const me = file.suspects.find((s) => s.isPlayer);
  if (me) me.weight = progress;
  if (progress === file.progress && clueId === null) return;
  file.progress = progress;
  ctx.emit({ type: 'case_progress', caseId: file.id, progress, clueId });
}
