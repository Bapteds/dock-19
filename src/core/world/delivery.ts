/** Livraison : une camionnette à conduire d'une zone de retour à une autre, ou chez un commerçant. */
import { ACTIONS, MISSIONS, TRAFFIC, VEHICLES } from '../../data';
import { distance, inRect, isActive, rectCenter, streetAt, vehicleById } from '../query';
import { spawnVehicle } from '../traffic';
import type { CellRect, GameState, MissionOutcome, MissionState, RejectReason, SimContext, Vec2, Vehicle } from '../types';
import { CITY } from './city';
import { setObjective } from './missions';
import { startAction } from './sortie';
import { currentBase, openBases, teamGap } from './turf';

export function checkDelivery(state: GameState): RejectReason | null {
  const { mission } = state;
  if (!mission?.sortie || mission.outcome) return 'mauvaise_phase';
  if (!state.unlocks.includes('livraison')) return 'verrouille';
  if (state.time.now < state.jobs.deliveryAt) return 'pas_encore_disponible';
  if (teamGap(mission, currentBase(state, mission).homeZone) > MISSIONS.sortie.interactDistance) return 'hors_de_portee';
  return mission.kind === 'sortie' && mission.stage === 'approche' ? null : 'pas_au_calme';
}

/** Point de chaussée le plus proche : une voiture ne monte pas jusqu'à la porte. */
function roadside(p: Vec2): Vec2 {
  let best = p, gap = Infinity;
  for (const lane of CITY.roads.lanes) {
    if (lane.junction !== null) continue;
    for (let i = 1; i < lane.points.length; i++) {
      const a = lane.points[i - 1], b = lane.points[i];
      const len2 = (b.x - a.x) ** 2 + (b.z - a.z) ** 2;
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.z - a.z) * (b.z - a.z)) / len2));
      const q = { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
      const d = distance(p, q);
      if (d < gap) { best = q; gap = d; }
    }
  }
  return best;
}

function pickDropoff(ctx: SimContext, from: Vec2): CellRect {
  const r = ACTIONS.livraison.stopRadius;
  const zones = [
    ...openBases(ctx.state).map((b) => b.homeZone),
    ...ctx.map.shops.map(({ door }): CellRect => {
      const p = roadside(door);
      return { cx: Math.round(p.x - r), cz: Math.round(p.z - r), w: 2 * r, d: 2 * r };
    }),
  ];
  const far = zones.filter((z) => distance(rectCenter(z), from) >= ACTIONS.livraison.minDistance);
  return { ...(far.length ? ctx.rng.pick(far)
    : zones.reduce((a, b) => (distance(rectCenter(b), from) > distance(rectCenter(a), from) ? b : a))) };
}

/** Refus si la place est prise ou si la circulation ne répond pas : rien n'a commencé. */
export function startDelivery(ctx: SimContext): RejectReason | null {
  const { state } = ctx;
  const mission = state.mission!;
  const { pos, heading } = currentBase(state, mission).vehicleSpawn;
  let van: Vehicle | null = null;
  // Place prise par la voiture de l'équipe : juste devant, ou juste derrière.
  for (const shift of [0, 6, -6]) {
    van ??= spawnVehicle(ctx, {
      model: ACTIONS.livraison.vehicle, role: 'livraison', mode: 'gare', heading,
      pos: { x: pos.x + Math.sin(heading) * shift, z: pos.z + Math.cos(heading) * shift },
    });
  }
  if (!van) return 'pas_encore_disponible';
  const dropoff = pickDropoff(ctx, van.pos);
  startAction(ctx, mission, 'livraison', streetAt(ctx.map, rectCenter(dropoff)), rectCenter(dropoff));
  Object.assign(mission.sortie!, { vehicleId: van.id, dropoff });
  return null;
}

export function stepLivraison(ctx: SimContext, mission: MissionState): void {
  const { vehicleId, dropoff } = mission.sortie!;
  const van = vehicleById(ctx.state, vehicleId);
  const there = !!van && !!dropoff && van.mode !== 'epave' && inRect(van.pos, dropoff)
    && Math.abs(van.speed) <= TRAFFIC.drive.exitMaxSpeed / 4
    // Poussée jusque-là par une autre voiture, elle ne compte pas : quelqu'un de l'équipe est tout près.
    && mission.units.some((u) => u.faction === 'equipe' && isActive(u) && (u.vehicleId === van.id || distance(u.pos, van.pos) <= MISSIONS.sortie.interactDistance));
  setObjective(ctx, mission, 'livrer', there ? 1 : 0, 1, there);
}

export function deliveryOver(ctx: SimContext, mission: MissionState): MissionOutcome | null {
  const { vehicleId, actionStartedAt } = mission.sortie!;
  const van = vehicleById(ctx.state, vehicleId);
  if (!van || van.mode === 'epave') return 'repli';
  if (mission.elapsed - (actionStartedAt ?? 0) >= ACTIONS.livraison.timeLimit) return 'repli';
  const near = mission.units.some((u) => u.faction === 'equipe' && isActive(u) && distance(u.pos, van.pos) <= MISSIONS.sortie.actionRange);
  return near ? null : 'repli';
}

/** Argent gagné, versé par `economy` au règlement. */
export function endDelivery(ctx: SimContext, mission: MissionState, outcome: MissionOutcome): number {
  const { livraison } = ACTIONS;
  ctx.state.jobs.deliveryAt = ctx.state.time.now + livraison.cooldown;
  const van = vehicleById(ctx.state, mission.sortie!.vehicleId);
  if (outcome !== 'victoire' || !van) return 0;
  return livraison.pay + (van.hp / VEHICLES[van.model].hp >= livraison.intactHpFraction ? livraison.intactBonus : 0);
}
