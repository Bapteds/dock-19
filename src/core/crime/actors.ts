/**
 * Les gens qui jouent une étape près du joueur : visiteur, équipage de secours, proches à un enterrement. Conduits d'ici, rôle `secours`.
 * Une unité disparue, menacée ou tuée ne bloque jamais la suite : celui qui l'a fait venir a toujours une heure prévue.
 */
import { giveOrder } from '../combat';
import { linkUnit } from '../npc';
import { distance, headingTo, isActive, unitById, nearestStreet } from '../query';
import type { EnemyId, EntityId, MissionState, Person, SimContext, Unit, Vec2 } from '../types';
import { roomFor, spawnEnemy } from '../world';
import { hiddenSpot, otherEntries } from '../world/spawn';

/** À cette distance de sa place, il est arrivé. */
const THERE = 1.6;

/** Un agent de scène n'est l'ennemi de personne tant qu'on ne l'attaque pas : les hommes du joueur ne lui tirent pas dessus. */
function tame(u: Unit): Unit {
  if (u.faction === 'police') { u.faction = 'civil'; u.dropItem = null; }
  return u;
}
/** Crée une unité hors de vue, au plus près de `from`. null s'il n'y a ni place ni entrée cachée. */
export function spawnActor(ctx: SimContext, mission: MissionState, enemy: EnemyId, from: Vec2, lookAt: Vec2, who: Person | null = null): Unit | null {
  if (roomFor(ctx, mission, 1) < 1) return null;
  const spot = hiddenSpot(ctx, mission, [from, ...otherEntries(ctx, from).slice(0, 24)]);
  if (!spot) return null;
  const u = spawnEnemy(ctx, mission, enemy, 'secours', spot, null, lookAt, nearestStreet(ctx.map, spot));
  tame(u);
  if (who) {
    u.name = who.name;
    u.model = who.model;
    linkUnit(ctx.state, u.id, who.id);
    if (u.ai) u.ai.memo.personId = who.id;
  }
  return u;
}
/** Crée une unité à bord d'un véhicule qui naît là, hors de vue : aucune cachette à chercher. */
export function spawnAboard(ctx: SimContext, mission: MissionState, enemy: EnemyId, at: Vec2, lookAt: Vec2): Unit | null {
  if (roomFor(ctx, mission, 1) < 1) return null;
  return tame(spawnEnemy(ctx, mission, enemy, 'secours', at, null, lookAt, nearestStreet(ctx.map, at)));
}
/** Encore à nous : debout, et pas pris en main par un autre module (menacé, il devient `habitant`). */
export function actorOf(ctx: SimContext, id: EntityId | null): Unit | null {
  const u = unitById(ctx.state, id);
  return u && isActive(u) && u.ai?.role === 'secours' ? u : null;
}
/** Le mène à sa place. Vrai quand il y est. */
export function walkTo(ctx: SimContext, u: Unit, to: Vec2, lookAt: Vec2, run = false): boolean {
  if (u.vehicleId !== null) { giveOrder(ctx, u.id, { type: 'descendre' }); return false; }
  if (distance(u.pos, to) <= THERE) {
    if (u.order?.type === 'aller') giveOrder(ctx, u.id, { type: 'attendre' });
    if (u.order?.type !== 'soigner' && !u.path.length) u.heading = headingTo(u.pos, lookAt);
    return true;
  }
  if (u.order?.type !== 'aller') giveOrder(ctx, u.id, { type: 'aller', to, run });
  return false;
}
/** Il quitte la carte à pied. */
export function sendAway(ctx: SimContext, id: EntityId): void {
  const u = unitById(ctx.state, id);
  if (u && isActive(u) && u.order?.type !== 'fuir') giveOrder(ctx, u.id, { type: 'fuir', to: null });
}
export function dropUnits(mission: MissionState, ids: readonly EntityId[]): void {
  mission.units = mission.units.filter((u) => !ids.includes(u.id));
}
