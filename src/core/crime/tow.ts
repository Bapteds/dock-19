/**
 * L'épave que la dépanneuse vient chercher. Garée trop loin pour son treuil (rue bouchée), elle avance dès que la voie se libère. Rien n'y fait,
 * ou personne n'a pu venir : l'épave disparaît hors de vue, passé un délai. `memo.retrait_<véhicule>` : l'heure de ce délai (`time.now`).
 */
import { vehicleById, distance } from '../query';
import { clearBehind, drive, follow, laneBeside, moveTo, stopsNear, straighten, tripTo, unseen } from '../traffic/calls';
import { gone, pointAt, project, roomAt } from '../traffic/flow';
import { shapeOf, vm } from '../traffic/common';
import type { EmergencyCall, EntityId, SimContext, Vehicle } from '../types';
import { num, outing } from './common';

/** Portée du treuil, celle de `traffic/calls.ts` (`TOW.reach`), et celle qu'il vise pour se garer, en mètres. */
const REACH = 25.5, AIM = 22;
/** Écart au plus entre l'endroit de l'appel et l'épave, en mètres : une voiture pousse parfois l'épave. */
const NEAR = 12;
/** Après l'appel, l'épave peut disparaître hors de vue. En secondes. */
const LEFT_FOR = 240;
/** Un essai pour avancer toutes les tant de secondes ; en route, il est avancé hors de vue puis s'arrête après ces durées. */
const RETRY = 2, HOP_AFTER = 8, PARK_AFTER = 30;
/** Posé hors de vue, il finit d'arriver sur ces mètres. */
const RUN_UP = 8;

export const noteWreck = ({ state }: SimContext, id: EntityId): void => { state.crime.memo[`retrait_${id}`] = Math.round(state.time.now + LEFT_FOR); };

const isWreck = (v: Vehicle | null): v is Vehicle => v !== null && v.mode === 'epave' && vm(v).remorque === undefined;
/** Celle de cet appel, encore à terre et pas abandonnée. */
function wreckOf({ state }: SimContext, call: EmergencyCall): Vehicle | null {
  let best: Vehicle | null = null;
  for (const v of state.traffic.vehicles) if (isWreck(v) && distance(v.pos, call.pos) <= (best ? distance(best.pos, call.pos) : NEAR) && state.time.now < num(state.crime.memo, `retrait_${v.id}`)) best = v;
  return best;
}
/** La dépanneuse est arrêtée hors de portée, ou roule encore : elle ne descend pas, elle avance. Vrai : son travail ne commence pas. */
export function comeCloser(ctx: SimContext, call: EmergencyCall): boolean {
  const { state } = ctx, { now } = state.time, truck = vehicleById(state, call.vehicleId), wreck = truck && wreckOf(ctx, call);
  if (!truck || !wreck) return false;
  const mem = vm(truck);
  if (mem.appel === 'route') return true;
  if (mem.appel !== 'sur_place' || distance(truck.pos, wreck.pos) <= REACH) return false;
  if (now < (mem.prochainPlan ?? 0)) return true;
  mem.prochainPlan = now + RETRY;
  const { l } = shapeOf(truck.model), lane = laneBeside(ctx, truck), { lanes } = ctx.map.roads, m = outing(state);
  const go = (): void => { Object.assign(mem, { appel: 'route', limite: now + HOP_AFTER, butoir: now + PARK_AFTER }); };
  const stops = stopsNear(ctx, truck.model, wreck.pos, truck).filter((s) => distance(pointAt(lanes[s.lane], s.at - l / 2), wreck.pos) <= AIM);
  const trip = lane && stops.length ? tripTo(ctx, truck.model, lane.id, project(lane, truck.pos).at + l / 2, stops) : null;
  if (trip && clearBehind(ctx, truck, lane!) && drive(ctx, truck, lane!)) { go(); follow(truck, trip); return true; }
  // Personne ne le voit, ni là où il est ni là-bas : il y est déjà.
  if (m && unseen(ctx, m, truck.pos)) for (const s of stops) {
    const at = Math.max(l + 1, s.at - RUN_UP), p = pointAt(lanes[s.lane], at - l / 2), on = unseen(ctx, m, p) && roomAt(ctx, m, truck.model, p, 1) ? tripTo(ctx, truck.model, s.lane, at, stops) : null;
    if (on) { moveTo(ctx, truck, lanes[s.lane], at); go(); follow(truck, on); return true; }
  }
  // De travers, aucune voie dans son sens : il manœuvre pour en reprendre une.
  if (!lane && straighten(ctx, truck)) go();
  return true;
}
/** Une fois par demi-seconde : les épaves que personne n'a pu prendre s'en vont hors de vue. */
export function stepWrecks(ctx: SimContext): void {
  const { state } = ctx, { crime: { memo, calls }, time } = state, m = outing(state);
  for (const key of Object.keys(memo)) if (key.startsWith('retrait_')) {
    const v = vehicleById(state, Number(key.slice(8)));
    if (v?.mode !== 'epave') { delete memo[key]; continue; }
    if (!m || !isWreck(v) || time.now < num(memo, key) || !unseen(ctx, m, v.pos)) continue;
    // Une dépanneuse déjà tout près la prend elle-même.
    if (calls.some((c) => c.kind === 'depanneuse' && c.status !== 'route' && distance(vehicleById(state, c.vehicleId)?.pos ?? { x: Infinity, z: 0 }, v.pos) <= REACH)) continue;
    gone(ctx, m, v);
    delete memo[key];
  }
}
