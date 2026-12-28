/** Outils communs des habitants : vue du pas en cours, mémoire, changements d'état. */
import { NPC } from '../../data';
import { giveOrder } from '../combat';
import { distance, inRect, isActive, isUpstairs } from '../query';
import {
  PLAYER_ID, TICK_DT,
  type ActiveHome, type AiRole, type EntityId, type HomeDef, type Memo, type Mind, type MindMode, type MissionState, type NoticeCause, type NpcState,
  type Reaction, type SimContext, type StreetId, type TemperId, type Unit, type Vec2,
} from '../types';
import { floorOf, fromHome, homeById, lineOfSight, spawnEnemy, toHome } from '../world';
import { freeSpot } from '../world/geometry';
import { TEMPERS } from './residents';

/** Le soupçon tient un moment après la dernière chose vue ou entendue. */
export const HOLD_SUSPICION = 2;
/** Pas entre deux pensées. */
export const THINK_TICKS = Math.max(1, Math.round(NPC.thinkInterval / TICK_DT));

/** Refait à chaque pas : rien ne survit hors de l'état. */
export interface Scene {
  ctx: SimContext;
  mission: MissionState;
  npc: NpcState;
  now: number;
  byId: ReadonlyMap<EntityId, Unit>;
  /** L'équipe debout. */
  team: Unit[];
  player: Unit | null;
  /** Intérieur ouvert, sinon null. */
  home: ActiveHome | null;
  def: HomeDef | null;
}

/** Sortie du personnage en cours. Sinon, rien de ce module ne bouge : missions du menu et balades V2 gardent leurs chiffres. */
export function outing(ctx: SimContext): MissionState | null {
  const { mission } = ctx.state;
  return mission?.sortie?.player && !mission.outcome ? mission : null;
}
export function openScene(ctx: SimContext, mission: MissionState): Scene {
  const { state, map } = ctx, { active } = state.homes;
  const team = mission.units.filter((u) => u.faction === 'equipe' && isActive(u));
  return {
    ctx, mission, npc: state.npc, now: state.time.now, team, byId: new Map(mission.units.map((u) => [u.id, u])),
    player: team.find((u) => u.manId === PLAYER_ID) ?? null,
    home: active?.enteredBy ? active : null, def: active?.enteredBy ? homeById(map, active.homeId) : null,
  };
}

// --- Mémoire -----------------------------------------------------------------

export function num(memo: Memo, key: string, fallback = 0): number {
  const v = memo[key];
  return typeof v === 'number' ? v : fallback;
}
export function getPoint(memo: Memo, key: string): Vec2 | null {
  const x = memo[`${key}X`], z = memo[`${key}Z`];
  if (typeof x !== 'number' || typeof z !== 'number') return null;
  const level = memo[`${key}L`];
  return typeof level === 'number' ? { x, z, level: level as Vec2['level'] } : { x, z };
}
export function setPoint(memo: Memo, key: string, p: Vec2 | null): void {
  if (p) { memo[`${key}X`] = p.x; memo[`${key}Z`] = p.z; } else { delete memo[`${key}X`]; delete memo[`${key}Z`]; }
  if (p?.level) memo[`${key}L`] = p.level; else delete memo[`${key}L`];
}

// --- Lieu ----------------------------------------------------------------------

export function sees(s: Scene, from: Vec2, to: Vec2): boolean {
  return lineOfSight(s.ctx.state, s.ctx.map, from, to);
}
/** Dans la maison ouverte, seuil de la porte compris. */
export function isInside(s: Scene, p: Vec2): boolean {
  if (!s.def || floorOf(p) !== (s.def.floor ?? null)) return false;
  const { cx, cz, w, d } = s.def.interior;
  return inRect(toHome(s.ctx.map, s.def, p), { cx: cx - 1, cz: cz - 1, w: w + 2, d: d + 2 });
}
/** Une place du plan de la maison ouverte, sur la carte. Rien ne change pour une maison ; un appartement est décrit dans le repère de son immeuble. */
export const onMap = (s: Scene, p: Vec2): Vec2 => (s.def ? fromHome(s.ctx.map, s.def, p) : p);
/** Quelqu'un apparaît ici, conduit par `npc`. À l'étage, `spawnEnemy` ne connaît que la rue : on le pose ensuite à sa vraie place. */
export function bring(s: Scene, role: AiRole, pos: Vec2, look: Vec2, streetId: StreetId): Unit {
  const { ctx } = s, u = spawnEnemy(ctx, s.mission, 'habitant', role, pos, null, look, streetId);
  if (!isUpstairs(pos)) return u;
  u.pos = { x: -1e4, z: -1e4 };
  u.pos = { ...freeSpot(ctx.state, ctx.map, pos, pos) };
  u.prevPos = { ...u.pos };
  u.heading = Math.atan2(look.x - u.pos.x, look.z - u.pos.z);
  if (u.ai) u.ai.home = { ...u.pos };
  for (const e of ctx.events) if (e.type === 'unit_spawned' && e.unitId === u.id) e.pos = { ...u.pos };
  return u;
}
/** Chez lui en ce moment : habitant de la maison ouverte, et dedans. */
export const isHome = (s: Scene, mind: Mind, u: Unit): boolean => mind.residentId !== null && s.def !== null
  && mind.residentId.startsWith(`${s.def.id}:`) && isInside(s, u.pos);

export function nearestTeam(s: Scene, p: Vec2): number {
  let gap = Infinity;
  for (const u of s.team) gap = Math.min(gap, distance(u.pos, p));
  return gap;
}

// --- État d'une tête -----------------------------------------------------------------

export function createMind(s: Scene, u: Unit, temper: TemperId, residentId: string | null, asleep: boolean): Mind {
  const { ctx, npc } = s;
  const mind: Mind = {
    unitId: u.id, residentId, temper, mode: 'calme', suspicion: 0, reaction: null, cause: null, look: null, asleep, call: null, demand: null,
    nextThinkTick: ctx.state.time.tick + 1 + (u.id % THINK_TICKS), memo: {},
  };
  npc.minds[u.id] = mind;
  if (u.ai) {
    // `ai` ne conduit plus cette unité ; un appel qu'elle préparait devient le nôtre.
    u.ai.role = 'habitant';
    u.ai.reportIn = null;
    u.ai.mode = 'calme';
  }
  return mind;
}
/** Caractère d'un inconnu : tiré la première fois, puis gardé par l'unité. */
export function temperOf({ ctx }: Scene, u: Unit): TemperId {
  const known = u.ai?.memo.caractere as TemperId | undefined;
  const temper = known ?? ctx.rng.weighted(TEMPERS);
  if (u.ai) u.ai.memo.caractere = temper;
  return temper;
}
/** Répliques de `barks` qui ne sont pas une cause d'alerte. */
export type Saying = 'renonce' | 'sommation';
/**
 * Seule porte de sortie vers le joueur : chaque changement dit ce qu'il fait et pourquoi. `saying` remplace la réplique de la
 * cause dans l'événement seulement : `mind.cause` garde la vraie raison.
 */
export function setMode(
  s: Scene, mind: Mind, u: Unit, mode: MindMode, reaction: Reaction | null, cause: NoticeCause | null, saying: Saying | null = null,
): void {
  if (mind.mode === mode && mind.reaction === reaction) return;
  // La surprise passée, il a déjà dit ce qui l'inquiétait.
  const said = mind.mode === 'alerte' && mode === 'alerte' && mind.reaction === null && cause === null;
  mind.mode = mode;
  mind.reaction = reaction;
  mind.cause = mode === 'calme' ? null : cause ?? mind.cause ?? 'vue';
  if (mode !== 'calme') mind.asleep = false; else delete mind.memo.cede;
  mind.memo.depuis = s.now;
  if (u.ai) u.ai.mode = mode === 'calme' ? 'calme' : mode === 'mefiant' ? 'mefiant' : reaction === 'se_battre' ? 'combat' : 'panique';
  s.ctx.emit({ type: 'mind_changed', unitId: u.id, pos: { ...u.pos }, mode, reaction, cause: saying ?? (said ? null : mind.cause) });
}

/** Vrai si l'ordre est accepté. */
export function go(s: Scene, u: Unit, to: Vec2, run: boolean): boolean {
  return giveOrder(s.ctx, u.id, { type: 'aller', to, run }) === null;
}
export function hold(s: Scene, u: Unit): void {
  if (u.order?.type !== 'attendre') giveOrder(s.ctx, u.id, { type: 'attendre' });
}
