/** Outils communs aux événements et à la guerre : équipe, cachettes, camps, départs. */
import { CITY, COMBAT, ENEMIES, STREETS, TRAFFIC } from '../../data';
import { giveOrder } from '../combat';
import { distance, isActive, rectDistance, toCell, unitById } from '../query';
import type { AiRole, CellRect, EnemyId, EntityId, GameState, GangId, Memo, MissionState, SimContext, StreetId, Unit, Vec2 } from '../types';
import { isWalkable, lineOfSight, roomFor, spawnEnemy } from '../world';

/** Pas entre deux contrôles : une demi-seconde suffit. */
export const PERIOD = 10;
export const { retryDelay: RETRY, onSite: ON_SITE, minCamp: MIN_CAMP } = CITY.events;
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
/** Une bagarre annoncée éclate quand l'équipe est assez près pour s'en mêler, sinon à la moitié du temps. */
export function isFightTime(state: GameState, mission: MissionState, zone: CellRect, { startedAt, endsAt }: { startedAt: number; endsAt: number }): boolean {
  // Depuis le bord de la zone : dans une longue rue, la prise commencerait avant.
  return state.time.now >= (startedAt + endsAt) / 2
    || mission.units.some((u) => u.faction === 'equipe' && isActive(u) && rectDistance(u.pos, zone) <= CITY.events.spawnMin);
}
/** Aucun homme debout ne voit ce point. */
export function isHidden(ctx: SimContext, mission: MissionState, p: Vec2): boolean {
  return !mission.units.some((u) => u.faction === 'equipe' && isActive(u)
    && distance(u.pos, p) <= COMBAT.vision.range && lineOfSight(ctx.state, ctx.map, u.pos, p));
}

/** Une annonce vient de passer : la suivante, événement ou guerre, attend un peu. */
export function spaceOut({ city, time }: GameState): void {
  city.nextEventAt = Math.max(city.nextEventAt, time.now + RETRY);
  city.nextClashAt = Math.max(city.nextClashAt, time.now + RETRY);
  // Une guerre tirée de loin attend aussi pour donner son issue. Jouée de près, elle finit quand elle finit.
  if (city.clash && !city.clash.live) city.clash.endsAt = Math.max(city.clash.endsAt, time.now + RETRY);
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

/**
 * `count` hommes simples de ce gang, jamais son chef : ceux de la rue la plus facile du quartier de `streetId` s'il est à lui, sinon de son premier
 * quartier. Même règle que `world/turf.ts`.
 */
export function gangSquad(ctx: SimContext, gang: GangId, count: number, streetId?: StreetId): EnemyId[] {
  const { map, rng } = ctx, here = streetId && map.streets[streetId].districtId;
  const own = map.districts.filter((d) => d.gang === gang), district = own.find((d) => d.id === here) ?? own[0];
  const home = district?.streetIds.find((id) => map.streetIds.includes(id));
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

/** Une voiture roule tout près de ce point. */
function carNear(state: GameState, p: Vec2): boolean {
  return state.traffic.vehicles.some((v) => Math.abs(v.speed) > TRAFFIC.drive.exitMaxSpeed && distance(v.pos, p) < TRAFFIC.crosswalk.lookAhead);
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
    // Ni sous les yeux de l'équipe, ni sous les roues d'une voiture qui arrive.
    const around = [{ x: base.x + side, z: base.z + side }, { x: base.x - side, z: base.z + side }, base,
      ...[2, 4, 6].flatMap((n) => [{ x: base.x, z: base.z - n * SPACING }, { x: base.x, z: base.z + n * SPACING },
        { x: base.x - n * SPACING, z: base.z }, { x: base.x + n * SPACING, z: base.z }])]
      // Case déjà libre : `world` n'aura pas à en choisir une autre, peut-être en vue.
      .filter((p) => isWalkable(ctx.state, ctx.map, toCell(p)) && isHidden(ctx, mission, p)
        && !mission.units.some((u) => isActive(u) && distance(u.pos, p) < 1));
    const wanted = around.find((p) => !carNear(ctx.state, p)) ?? around[0] ?? base;
    const unit: Unit | null = spawnEnemy(ctx, mission, enemy, role, wanted, null, lookAt, streetId, gang);
    if (unit) ids.push(unit.id);
  });
  return ids;
}

// --- Camps -----------------------------------------------------------------------------

export function isStanding(u: Unit | null): u is Unit {
  return u !== null && isActive(u) && u.ai?.mode !== 'fuite' && u.order?.type !== 'fuir';
}
/** Hommes de ce gang déjà debout autour de ce point, dans leur rue : ils sont de la bagarre. */
export function locals(mission: MissionState, streetId: StreetId, gang: GangId, at: Vec2): EntityId[] {
  return mission.units.filter((u) => u.gang === gang && u.ai?.streetId === streetId && isStanding(u) && distance(u.pos, at) <= ON_SITE)
    .map((u) => u.id);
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
