/**
 * Monter à un étage et en redescendre, pour ceux que l'enquête fait venir : secours, visiteur. Le trajet est celui de tous, `world.startTrip`.
 * Un étage n'existe que si le joueur est dans l'immeuble. Sinon ils passent la porte et on ne les voit plus (`memo.dedansX`, comme `ai/scene.ts`).
 */
import { HOMES } from '../../data';
import { type AiUnit, getPoint, setPoint } from '../ai/common';
import { giveOrder } from '../combat';
import { isActive, isUpstairs } from '../query';
import type { EntityId, FloorTrip, FloorWay, GameState, SimContext, Unit, Vec2 } from '../types';
import { floorOf, passageOf, sheetOf, startTrip } from '../world';
import { sendAway, walkTo } from './actors';
import { towerAt } from './place';

export const tripOf = (state: GameState, id: EntityId): FloorTrip | null => state.homes.trips?.find((t) => t.unit.id === id) ?? null;
const hasMind = (u: Unit): u is AiUnit => u.ai !== null;

/** Passé la porte, il n'est plus dans la rue. */
export const isTucked = (u: Unit): boolean => hasMind(u) && getPoint(u, 'dedans') !== null;
function tuck(ctx: SimContext, u: AiUnit, to: Vec2): void {
  giveOrder(ctx, u.id, { type: 'attendre' });
  setPoint(u, 'dedans', u.pos);
  u.path = [];
  u.pos = { x: to.x, z: to.z };
  u.prevPos = { ...u.pos };
}
/** Il ressort par où il est entré. */
export function untuck(u: Unit): void {
  const at = hasMind(u) ? getPoint(u, 'dedans') : null;
  if (!at || !hasMind(u)) return;
  setPoint(u, 'dedans', null);
  u.pos = at;
  u.prevPos = { ...at };
}

/** Au rez-de-chaussée, on passe la porte de la rue ; plus haut, on prend l'ascenseur. */
const wayOf = (floor: number | null): FloorWay => (floor === 0 ? 'porte' : 'ascenseur');
/** Le mène à l'étage de `to`. Vrai quand il y est, ou qu'il est dans un immeuble où le joueur n'est pas. */
export function goUp(ctx: SimContext, u: Unit, to: Vec2): boolean {
  const { state, map } = ctx, tower = towerAt(map, to), floor = floorOf(to);
  if (!tower || floor === null || !hasMind(u)) return true;
  if (state.homes.sheet?.towerId !== tower.id) {
    if (isTucked(u)) return true;
    if (!isUpstairs(u.pos) && walkTo(ctx, u, tower.door, tower.center)) tuck(ctx, u, tower.center);
    return isTucked(u);
  }
  untuck(u);
  if (floorOf(u.pos) === floor) return true;
  if (isUpstairs(u.pos) || walkTo(ctx, u, tower.door, tower.center)) {
    // D'un étage au hall, il redescend en ascenseur. La porte prend le même temps : l'heure d'arrivée ne change pas.
    const by = isUpstairs(u.pos) ? 'ascenseur' : wayOf(floor);
    if (startTrip(ctx, u, floor, by, 'appel') && by === 'porte') tripOf(state, u.id)!.arrivesAt += HOMES.tower.lift.wait;
  }
  return false;
}
/** Le ramène dans la rue. Vrai quand il y est. */
export function goDown(ctx: SimContext, id: EntityId): boolean {
  const { state, map } = ctx, trip = tripOf(state, id);
  if (trip) { if (trip.to !== null && trip.arrivesAt <= state.time.now) startTrip(ctx, trip.unit, null, wayOf(trip.to), 'appel'); return false; }
  const u = state.mission?.units.find((o) => o.id === id);
  if (!u || !isActive(u)) return true;
  untuck(u);
  const open = isUpstairs(u.pos) ? sheetOf(state, map) : null, by = wayOf(floorOf(u.pos)), out = open && passageOf(open.tower, open.plan, by);
  if (!out) return true;
  if (walkTo(ctx, u, out, out)) startTrip(ctx, u, null, by, 'appel');
  return false;
}

/** Il s'en va, d'où qu'il soit : d'un étage, il redescend d'abord (`stepLeavers`). */
export function leaveScene(ctx: SimContext, id: EntityId): void {
  const u = tripOf(ctx.state, id)?.unit ?? ctx.state.mission?.units.find((o) => o.id === id);
  if (!u?.ai) return;
  if (tripOf(ctx.state, id) || isUpstairs(u.pos)) { u.ai.memo.redescend = true; return; }
  untuck(u);
  sendAway(ctx, id);
}
export function stepLeavers(ctx: SimContext): void {
  const { homes, mission } = ctx.state;
  for (const u of [...(mission?.units ?? []), ...(homes.trips ?? []).map((t) => t.unit)]) {
    if (u.ai?.memo.redescend !== true || !goDown(ctx, u.id)) continue;
    delete u.ai.memo.redescend;
    sendAway(ctx, u.id);
  }
}
