/**
 * Poursuite en voiture : ce qui se compte en secondes de route, et où mener une voiture de police. Les mètres de `police.json` sont le plancher,
 * les secondes prennent le relais quand on roule vite. `blockRange` : pour les barrages, posés par `world`.
 */
import { POLICE } from '../../data';
import { angleDelta, clamp, distance, vehicleById } from '../query';
import type { GameState, Lane, MapDef, Unit, Vec2, Vehicle } from '../types';
import { lanesAround } from '../world';

const { pursuit } = POLICE;
/** Voie d'une voiture : écart de côté et de cap acceptés, en mètres et en radians. */
const LANE_SIDE = 5, LANE_ANGLE = 0.9;

/** Allure de ce qu'il conduit ou de ce qui le porte. 0 à pied. */
export const paceOf = (state: GameState, u: Unit | null): number => Math.abs(vehicleById(state, u?.vehicleId ?? null)?.speed ?? 0);
/** Jusqu'où un policier au volant voit une cible lancée à cette vitesse. */
export const sightOf = (pace: number): number => clamp(pace * pursuit.sightTime, pursuit.sightRange, pursuit.sightMax);
/** Distance où elle est perdue dès qu'on ne la voit plus. */
export const loseOf = (pace: number): number => Math.max(pursuit.loseDistance, pace * pursuit.loseTime);
/** Barrages devant une voiture lancée : au plus près, au plus loin, puis distance où on les retire. Toujours le temps de freiner ou de tourner. */
export function blockRange(pace: number): { min: number; max: number; keep: number } {
  const { near, far, nearTime, farTime, keep } = pursuit.block, max = Math.max(far, pace * farTime);
  return { min: Math.max(near, pace * nearTime), max, keep: max + keep };
}

interface OnLane { lane: Lane; at: number }
function laneOf(map: MapDef, v: Vehicle): OnLane | null {
  let best: OnLane | null = null, gap = LANE_SIDE;
  for (const lane of lanesAround(map, v.pos, LANE_SIDE)) {
    let done = 0;
    for (let i = 1; i < lane.points.length; i++) {
      const a = lane.points[i - 1], c = lane.points[i], len = distance(a, c) || 1, ux = (c.x - a.x) / len, uz = (c.z - a.z) / len;
      const dx = v.pos.x - a.x, dz = v.pos.z - a.z, k = clamp(dx * ux + dz * uz, 0, len), d = Math.hypot(dx - ux * k, dz - uz * k);
      if (d < gap && Math.abs(angleDelta(v.heading, Math.atan2(ux, uz))) < LANE_ANGLE) { gap = d; best = { lane, at: done + k }; }
      done += len;
    }
  }
  return best;
}
/**
 * Un point de la route devant elle, là où elle sera dans `pursuit.leadTime` secondes. Viser sa place actuelle ferait freiner la poursuite sur un
 * endroit déjà quitté, et couper les virages. null : elle n'est pas sur une voie.
 */
export function roadAhead(map: MapDef, prey: Vehicle): Vec2 | null {
  const on = prey.speed > 0 ? laneOf(map, prey) : null;
  if (!on) return null;
  let { lane } = on, left = on.at + prey.speed * pursuit.leadTime;
  while (left > lane.length && lane.next.length) {
    left -= lane.length;
    // Au croisement, la suite la plus droite. Une erreur se corrige au tracé suivant, bien avant d'y arriver.
    const nexts = lane.next.map((id) => map.roads.lanes[id]);
    lane = nexts.reduce((a, b) => (bend(b) < bend(a) ? b : a));
  }
  for (let i = 1; i < lane.points.length; i++) {
    const a = lane.points[i - 1], c = lane.points[i], len = distance(a, c) || 1;
    if (left <= len || i === lane.points.length - 1) { const k = Math.min(1, left / len); return { x: a.x + (c.x - a.x) * k, z: a.z + (c.z - a.z) * k }; }
    left -= len;
  }
  return null;
}
function bend(l: Lane): number {
  const p = l.points, n = p.length, h = (a: Vec2, c: Vec2) => Math.atan2(c.x - a.x, c.z - a.z);
  return Math.abs(angleDelta(h(p[0], p[1]), h(p[n - 2], p[n - 1])));
}
