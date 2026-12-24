/** Outils communs des contrats : réglages, mémoire, routine de la cible, scène en ville, argent et relation. */
import { CONTRACTS } from '../../data';
import data from '../../data/contracts.json';
import { clockOf } from '../city';
import { giveOrder } from '../combat';
import { addDirty, influenceGain } from '../economy';
import { gain } from '../economy/resources';
import { clamp, distance, isActive, noCost, unitById, toCell } from '../query';
import {
  PLAYER_ID,
  type ApproachId, type AssetId, type CharacterModelId, type ClientId, type Contract, type ContractGoal, type ContractTarget, type EnemyId,
  type EntityId, type GameState, type GangId, type GoodId, type LinkKind, type MapDef, type Memo, type MissionState, type SimContext,
  type TargetFact, type TargetKind, type TemperId, type Unit, type Vec2, type VehicleId, type VengeanceAnswer, type VengeanceKind,
  type WeaknessId,
} from '../types';
import { isWalkable, lineOfSight } from '../world';

type Range = readonly [number, number];
export type PlaceId = 'travail' | 'repaire' | 'domicile';
/** Clés de `contracts.json` absentes de `ContractsData`. */
interface More {
  /** Délai avant l'offre suivante : la toute première, puis après un contrat réussi. */
  offers: { first: number; after: Range };
  relation: { driftPerMinute: number; betrayalSilence: number; allyMoney: number };
  observe: { range: number; placeRange: number; placeMult: number; facts: Record<TargetFact, number> };
  act: Record<'range' | 'leverRange' | 'cacheTime' | 'time' | 'leverTimeMult' | 'watchRange' | 'aloneRange' | 'guardRange' | 'deliverRange' | 'downTime' | 'reportGrace', number>;
  scene: Record<'spawnRange' | 'despawnRange' | 'guardRing' | 'noticeRange' | 'aimRange' | 'hearRange' | 'chaseRange' | 'calmRange' | 'followGap' | 'followLost' | 'keepEnded', number>;
  /** Part de la prime touchée en trahissant. */
  betrayal: { cible: number; voler: number; enlever_preuve: number; ramener: number };
  routines: Record<TargetKind, { from: number; to: number; place: PlaceId; alone: boolean }[]>;
  /** Son travail est à cette distance de ses deux autres lieux : assez loin pour ne pas le voir de là-bas. */
  placeRange: Range;
  homes: AssetId[];
  /** Bâtiment où chaque commanditaire attend. */
  contacts: Record<ClientId, string>;
  /** Distance du lieu où l'on amène quelqu'un à pied. */
  handover: Range;
  levers: Record<WeaknessId, { place: PlaceId | 'cible'; cost: number; label: string }>;
  items: Record<string, GoodId>;
  itemPool: GoodId[];
  labels: {
    act: Record<ContractGoal, string>; deliver: Record<ContractGoal, string>;
    cache: string; warn: string; around: string; lever: string; report: string; taken: string;
  };
  generator: {
    guards: Record<string, number>; spread: number; kinds: Record<ContractGoal, TargetKind[]>;
    firstNames: Record<'h' | 'f', string[]>; lastNames: string[];
    models: { h: CharacterModelId[]; f: CharacterModelId[]; gang: Record<GangId, CharacterModelId[]> };
    titles: Record<ContractGoal, string[]>; kindBriefs: Record<TargetKind, string>; goalBriefs: Record<ContractGoal, string>;
  };
  vengeance: {
    failBonus: number; retry: number; attackTime: number; attackRange: Range; lookTime: number; clueStrength: number; reputation: number;
    linkWeights: Record<LinkKind, number>; boldMult: Record<TemperId, number>; outcomes: string[];
    /** Un commanditaire trahi envoie parfois du monde. Prévenu, comme toujours. */
    client: { chance: number; kinds: VengeanceKind[]; answers: VengeanceAnswer[] };
    squads: Partial<Record<VengeanceKind, EnemyId[]>>; rivals: Record<GangId, EnemyId[]>; car: VehicleId; clue: string; news: string;
  };
  history: number;
}
export const MORE = data as unknown as More;

/** Pas entre deux regards : une demi-seconde. */
export const PERIOD = 10;

// --- Mémoire. Contrat : vu, commence, agitA, fait, suit, mort, aTerre, parJoueur, levier, grille, hostile, rend, trahit, tombes, absentA, finiA.

export function num(memo: Memo, key: string, fallback = 0): number {
  const v = memo[key];
  return typeof v === 'number' ? v : fallback;
}
export function readIds(memo: Memo, key: string): EntityId[] {
  const text = memo[key];
  return typeof text === 'string' && text ? text.split(',').map(Number) : [];
}
export function writeIds(memo: Memo, key: string, ids: readonly EntityId[]): void {
  if (ids.length) memo[key] = ids.join(',');
  else delete memo[key];
}
export const fill = (text: string, words: Record<string, string>): string => text.replace(/\{(\w+)\}/g, (all, key: string) => words[key] ?? all);

// --- Routine -------------------------------------------------------------------

export type Slot = ContractTarget['routine'][number];
export function slotAt(target: ContractTarget, hour: number): Slot {
  // `to` avant `from` : la nuit, il passe minuit.
  return target.routine.find((s) => (s.from <= s.to ? hour >= s.from && hour < s.to : hour >= s.from || hour < s.to)) ?? target.routine[0];
}
export const slotNow = (state: GameState, c: Contract): Slot => slotAt(c.target, clockOf(state.time.now).hour);
const planOf = (c: Contract, slot: Slot) => MORE.routines[c.target.kind].find((s) => s.from === slot.from);
/** Ce qu'il fait à cette heure, et s'il y est sans ses gardes. Pour l'interface. */
export const habitOf = (c: Contract, slot: Slot): { place: PlaceId; alone: boolean } | null => planOf(c, slot) ?? null;
/** À cette heure, personne ne l'accompagne. */
export const isAlone = (c: Contract, slot: Slot): boolean => planOf(c, slot)?.alone === true;
export function placeOf(c: Contract, place: PlaceId): Vec2 {
  const plan = MORE.routines[c.target.kind].find((s) => s.place === place);
  return (c.target.routine.find((s) => s.from === plan?.from) ?? c.target.routine[0]).pos;
}
/** La façon dont les choses se passent vraiment : repéré, on ne peut plus être discret. */
export function wayOf(c: Contract): ApproachId | null {
  return c.memo.grille === true ? 'frontale' : c.approach;
}
/** Gardes attendus maintenant, sans compter ceux déjà tombés. Prévenu qu'on vient de front, il ne sort plus seul. */
export function guardsWanted(state: GameState, c: Contract): number {
  const { memo, approach, target } = c;
  if (memo.levier === true && memo.grille !== true) return 0;
  if (approach !== 'frontale' && isAlone(c, slotNow(state, c))) return 0;
  const mult = approach && memo.grille !== true ? CONTRACTS.approaches[approach].guards : 1;
  return Math.max(0, Math.round(target.guards * mult) - num(memo, 'tombes'));
}

// --- Scène -----------------------------------------------------------------------

/** Sortie du personnage en ville, ni finie, ni dans un lieu public. */
export function town(state: GameState): MissionState | null {
  const { mission } = state;
  return mission?.sortie?.player && !mission.outcome && mission.sortie.civic === null ? mission : null;
}
export function chief(state: GameState): Unit | null {
  return town(state)?.units.find((u) => u.manId === PLAYER_ID && isActive(u)) ?? null;
}
export const targetUnit = (state: GameState, c: Contract): Unit | null => unitById(state, num(c.memo, 'cible', -1));
/** Gardes debout. */
export function guardUnits(state: GameState, c: Contract): Unit[] {
  return c.unitIds.filter((id) => id !== c.memo.cible).map((id) => unitById(state, id)).filter((u): u is Unit => u !== null && isActive(u));
}
export function isHidden({ state, map }: Pick<SimContext, 'state' | 'map'>, mission: MissionState, p: Vec2, range: number): boolean {
  return !mission.units.some((u) => u.faction === 'equipe' && isActive(u) && distance(u.pos, p) <= range && lineOfSight(state, map, u.pos, p));
}
const RINGS = [0, 3, 6, 10, 15, 22, 30], TURNS = 8;
/** Case libre et cachée la plus proche de `around`, à `min` mètres au moins. */
export function hiddenNear(ctx: SimContext, mission: MissionState, around: Vec2, range: number, min = 0): Vec2 | null {
  for (const r of RINGS) {
    if (r < min) continue;
    for (let i = 0; i < (r ? TURNS : 1); i++) {
      const a = (i / TURNS) * 2 * Math.PI, p = { x: around.x + Math.sin(a) * r, z: around.z + Math.cos(a) * r };
      if (isWalkable(ctx.state, ctx.map, toCell(p)) && isHidden(ctx, mission, p, range)) return p;
    }
  }
  return null;
}
/** Il est là-bas : y aller, ou y rester. */
export function post(ctx: SimContext, u: Unit, at: Vec2, run = false, near = 1.6): void {
  if (distance(u.pos, at) <= near || (giveOrder(ctx, u.id, { type: 'aller', to: at, run }) && !u.path.length)) stay(ctx, u);
}
export function stay(ctx: SimContext, u: Unit): void {
  if (u.order?.type !== 'attendre') giveOrder(ctx, u.id, { type: 'attendre' });
}
/** Point sur le trottoir, à côté d'une porte, pour ne pas la boucher. */
export function beside(state: GameState, map: MapDef, door: { pos: Vec2; heading: number }): Vec2 {
  for (const d of [1.5, -1.5, 2.5, -2.5]) {
    const p = { x: door.pos.x + Math.cos(door.heading) * d, z: door.pos.z - Math.sin(door.heading) * d };
    if (isWalkable(state, map, toCell(p))) return p;
  }
  return { ...door.pos };
}

/** Ils n'ont plus rien à faire là : ils s'éloignent, et sortent de la ville dès que personne ne les voit. */
export function dismiss(ctx: SimContext, ids: readonly EntityId[]): void {
  const { memo } = ctx.state.contracts;
  const all = [...new Set([...readIds(memo, 'partants'), ...ids])].filter((id) => { const u = unitById(ctx.state, id); return u && isActive(u); });
  writeIds(memo, 'partants', all);
}
export function stepDismissed(ctx: SimContext, mission: MissionState | null, range: number): void {
  const { state, map } = ctx, { memo } = state.contracts, ids = readIds(memo, 'partants');
  if (!ids.length) return;
  writeIds(memo, 'partants', !mission ? [] : ids.filter((id) => {
    const u = unitById(state, id);
    if (!u || !isActive(u)) return false;
    if (isHidden(ctx, mission, u.pos, range)) giveOrder(ctx, id, { type: 'fuir', to: { ...u.pos } });
    else if (u.ai?.role === 'cible' && u.order?.type !== 'aller') {
      u.ai.mode = 'calme';
      const exits = map.streets[u.ai.streetId].reinforcementSpawns, me = chief(state)?.pos ?? u.pos;
      const to = [...exits].sort((a, b) => distance(b, me) - distance(a, me))[0];
      if (to) giveOrder(ctx, id, { type: 'aller', to, run: false });
    }
    return true;
  }));
}

// --- Argent et relation -----------------------------------------------------------

export function changeRelation(ctx: SimContext, clientId: ClientId, delta: number): void {
  const client = ctx.state.contracts.clients[clientId], before = client.relation;
  client.relation = clamp(before + delta, -100, 100);
  if (delta) ctx.emit({ type: 'client_changed', clientId, relation: client.relation, delta: client.relation - before });
}
export function reward(ctx: SimContext, money: number, influence: number): void {
  addDirty(ctx, Math.round(money), 'coup');
  gain(ctx, { ...noCost(), influence: influenceGain(ctx.state, influence) }, 'contrat');
}
export function record({ contracts, time }: GameState, title: string, outcome: 'reussi' | 'echoue' | 'refuse' | 'trahi', money: number): void {
  contracts.history.push({ title, outcome, endedAt: time.now, money: Math.round(money) });
  if (contracts.history.length > MORE.history) contracts.history.splice(0, contracts.history.length - MORE.history);
}
