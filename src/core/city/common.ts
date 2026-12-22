/** Outils communs aux événements et à la guerre : équipe, cachettes, camps, départs. */
import { COMBAT, ENEMIES, STREETS } from '../../data';
import { giveOrder } from '../combat';
import { distance, isActive, unitById } from '../query';
import type { AiRole, EnemyId, EntityId, GameState, GangId, Memo, MissionState, SimContext, StreetId, Unit, Vec2 } from '../types';
import { lineOfSight, roomFor, spawnEnemy } from '../world';

/** Pas entre deux contrôles : une demi-seconde suffit. */
export const PERIOD = 10;
/** Règles de `docs/V2-CONSIGNES.md` sans clé dans `city.json` : nouvel essai (s), équipe « sur place » (m). */
export const RETRY = 30;
export const ON_SITE = 25;
/** En dessous, ce n'est pas un camp. */
export const MIN_CAMP = 2;
/** Mètres entre deux hommes d'un même groupe. */
const SPACING = 1.5;

/** La sortie en cours. null en planque, en mission du menu, et dès que le retour est décidé. */
export function townMission(state: GameState): MissionState | null {
  const { mission } = state;
  return mission?.sortie && !mission.outcome ? mission : null;
}
export function teamDistance(mission: MissionState, p: Vec2): number {
  let best = Infinity;
  for (const u of mission.units) if (u.faction === 'equipe' && isActive(u)) best = Math.min(best, distance(u.pos, p));
  return best;
}
/** Aucun homme debout ne voit ce point. */
export function isHidden(ctx: SimContext, mission: MissionState, p: Vec2): boolean {
  return !mission.units.some((u) => u.faction === 'equipe' && isActive(u)
    && distance(u.pos, p) <= COMBAT.vision.range && lineOfSight(ctx.state, ctx.map, u.pos, p));
}

// --- Listes d'identifiants dans un `Memo` : '12,13' --------------------------------

export function readIds(memo: Memo, key: string): EntityId[] {
  const text = memo[key];
  return typeof text === 'string' && text ? text.split(',').map(Number) : [];
}
export function writeIds(memo: Memo, key: string, ids: readonly EntityId[]): void {
  if (ids.length) memo[key] = ids.join(',');
  else delete memo[key];
}

// --- Arrivées ------------------------------------------------------------------------

/** `count` hommes simples de ce gang, jamais son chef : ceux de sa rue la plus facile sur cette carte. */
export function gangSquad(ctx: SimContext, gang: GangId, count: number): EnemyId[] {
  const { map, rng } = ctx;
  const home = map.districts.find((d) => d.gang === gang)?.streetIds.find((id) => map.streetIds.includes(id));
  if (!home) return [];
  const weights = Object.fromEntries(
    Object.entries(STREETS[home].gang).filter(([id]) => !ENEMIES[id as EnemyId].boss),
  ) as Record<EnemyId, number>;
  return Array.from({ length: count }, () => rng.weighted(weights));
}

/** Places accordées par `world`, 0 s'il ne répond pas. */
export function room(ctx: SimContext, mission: MissionState, wanted: number): number {
  const free: number | null = roomFor(ctx, mission, wanted);
  return Math.max(0, free ?? 0);
}

/** Pose un groupe autour de ces points, hors de vue. Rend ceux qui ont vraiment pu entrer. */
export function spawnCamp(
  ctx: SimContext, mission: MissionState, squad: readonly EnemyId[], role: AiRole, points: readonly Vec2[], lookAt: Vec2,
  streetId: StreetId, gang?: GangId,
): EntityId[] {
  const ids: EntityId[] = [];
  squad.forEach((enemy, i) => {
    const base = points[i % points.length];
    const rank = Math.floor(i / points.length);
    const side = Math.ceil(rank / 2) * SPACING * (rank % 2 ? 1 : -1);
    const beside = { x: base.x + side, z: base.z + side };
    const wanted = isHidden(ctx, mission, beside) ? beside : base;
    const unit: Unit | null = spawnEnemy(ctx, mission, enemy, role, wanted, null, lookAt, streetId, gang);
    if (unit) ids.push(unit.id);
  });
  return ids;
}

// --- Camps -----------------------------------------------------------------------------

export function isStanding(u: Unit | null): u is Unit {
  return u !== null && isActive(u) && u.ai?.mode !== 'fuite' && u.order?.type !== 'fuir';
}
/** `standing` : encore là et décidés. `beaten` : plus personne, et au moins un est tombé ou a fui. */
export interface CampState { standing: number; beaten: boolean }

/** `memo[key]` retient qu'un homme est tombé ou a fui : `world` retire les corps fouillés. */
export function campState(state: GameState, ids: readonly EntityId[], memo: Memo, key: string): CampState {
  let standing = 0;
  for (const id of ids) {
    const u = unitById(state, id);
    if (isStanding(u)) standing++;
    else if (u) memo[key] = true;
  }
  return { standing, beaten: standing === 0 && memo[key] === true };
}

// --- Départs ---------------------------------------------------------------------------

/** Ils n'ont plus rien à faire là : ils partiront dès que personne ne les regarde. */
export function dismiss(ctx: SimContext, ids: readonly EntityId[]): void {
  const { memo } = ctx.state.city;
  writeIds(memo, 'partants', [...readIds(memo, 'partants'), ...ids]);
}
/** `fuir` sur place : `world` les compte comme sortis au pas suivant. */
export function stepDismissed(ctx: SimContext, mission: MissionState): void {
  const { memo } = ctx.state.city;
  const ids = readIds(memo, 'partants');
  if (!ids.length) return;
  writeIds(memo, 'partants', ids.filter((id) => {
    const u = unitById(ctx.state, id);
    if (!u || !isActive(u)) return false;
    if (isHidden(ctx, mission, u.pos)) giveOrder(ctx, id, { type: 'fuir', to: { ...u.pos } });
    return true;
  }));
}
