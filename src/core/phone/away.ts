/**
 * Un homme en route loin du joueur. Les chemins et les obstacles n'existent que dans la fenêtre de simulation (`mission.area`, `world/window.ts`) :
 * dehors, un ordre ne mène nulle part. On l'avance donc sur son vrai trajet, à sa vraie allure, jusqu'à ce qu'il y entre ; là, il redevient comme tout
 * le monde. Dans l'autre sens, il va à pied ou au volant jusqu'au bord. Personne ne le voit : la fenêtre s'arrête bien plus loin que le regard.
 */
import { COMBAT, PHONE } from '../../data';
import { giveOrder } from '../combat';
import { findRoute } from '../nav';
import { distance, headingTo, inRect, toCell, vehicleById } from '../query';
import type { CellRect, GameState, SimContext, Trip, Unit, Vec2 } from '../types';
import { isWalkable } from '../world';
import { bossOf } from './people';

/**
 * Marges depuis le bord : au-delà de `out` il est dehors, et il y reste jusqu'à `back`, sinon une rue qui longe le bord le ferait hésiter à chaque
 * seconde. `aim` est l'endroit où il en sort. À moins de `near` du joueur, jamais.
 */
const EDGE = { out: 24, back: 40, aim: 10, near: 60 };
/** Le but a bougé de plus que ça : nouveau trajet. Jamais une recherche par pas. */
const STRAY = 60;

/** `i` : prochain point. `at` : où il en était. Se refait d'après la partie : rien à garder dans la sauvegarde. */
interface Leg { car: boolean; end: Vec2; points: Vec2[]; i: number; at: Vec2 }
const legs = new WeakMap<Trip, Leg>();

const inner = (r: CellRect, m: number): CellRect => ({ cx: r.cx + m, cz: r.cz + m, w: r.w - 2 * m, d: r.d - 2 * m });
const isInside = ({ mission }: GameState, p: Vec2, margin: number): boolean => !mission || inRect(p, inner(mission.area, margin));
/** Hors de la fenêtre, et hors de vue. Au bord de la carte, elle ne va pas plus loin : c'est l'écart au joueur qui compte. */
export function isBeyond(state: GameState, p: Vec2, margin = EDGE.out): boolean {
  const boss = bossOf(state);
  return !isInside(state, p, margin) && (!boss || distance(boss.pos, p) > EDGE.near);
}

function legOf(ctx: SimContext, t: Trip, unit: Unit): Leg {
  const car = vehicleById(ctx.state, unit.vehicleId), at = car?.pos ?? unit.pos, old = legs.get(t);
  if (old && old.car === (car !== null) && distance(old.end, t.to) <= STRAY) {
    // Il a marché de lui-même entre-temps : on le retrouve sur son trajet.
    if (distance(old.at, at) > 1) { old.i = nextOn(old.points, at); old.at = { ...at }; }
    return old;
  }
  const route = findRoute(ctx.map, at, t.to, car ? 'voiture' : 'pied', car?.heading), points = route ? (route.walkFrom === null ? route.points : route.points.slice(0, route.walkFrom + 1)) : [at, t.to];
  const leg: Leg = { car: car !== null, end: { ...t.to }, points: points.map((p) => ({ x: p.x, z: p.z })), i: 1, at: { ...at } };
  // À pied, le trajet finit au but, pas au trottoir d'en face.
  if (!car) leg.points.push({ x: t.to.x, z: t.to.z });
  legs.set(t, leg);
  return leg;
}
/** Bout du morceau de trajet le plus proche de `p`. */
function nextOn(points: readonly Vec2[], p: Vec2): number {
  let best = 1, gap = Infinity;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], dx = b.x - a.x, dz = b.z - a.z, len = dx * dx + dz * dz, s = len ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / len)) : 0;
    const d = Math.hypot(a.x + dx * s - p.x, a.z + dz * s - p.z);
    if (d < gap) { gap = d; best = i; }
  }
  return best;
}
const speedOf = (unit: Unit, car: boolean): number => (car ? PHONE.trips.driveSpeed : unit.stats.speed * COMBAT.move.runMult);
/** Secondes qui restent, par les rues. */
export function legTime(ctx: SimContext, t: Trip, unit: Unit): number {
  const { points, i, at, car } = legOf(ctx, t, unit);
  let length = 0, p = at;
  for (const q of points.slice(i)) { length += distance(p, q); p = q; }
  return length / speedOf(unit, car);
}
/** Où aller maintenant : le but, ou le bord de la fenêtre sur le chemin s'il est au-delà. */
export function aimOf(ctx: SimContext, t: Trip, unit: Unit): Vec2 {
  if (isInside(ctx.state, t.to, 1)) return t.to;
  const { points, i, at } = legOf(ctx, t, unit);
  let p = at;
  for (const q of points.slice(i)) {
    const n = Math.max(1, Math.ceil(distance(p, q) / 2)), a = p;
    for (let k = 1; k <= n; k++) {
      const next = { x: a.x + ((q.x - a.x) * k) / n, z: a.z + ((q.z - a.z) * k) / n };
      if (!isInside(ctx.state, next, EDGE.aim)) return p;
      p = next;
    }
  }
  return p;
}
/** Un pas de trajet hors de la fenêtre. Faux : il est dedans, à lui de marcher ou de conduire. */
export function roam(ctx: SimContext, t: Trip, unit: Unit): boolean {
  const { state } = ctx, car = vehicleById(state, unit.vehicleId), body = car ?? unit;
  const out = t.memo.dehors === true;
  // Il ne rentre que là où il peut marcher : son trajet coupe parfois un muret ou une voiture garée.
  if (!isBeyond(state, body.pos, out ? EDGE.back : EDGE.out) && !(out && !car && !isWalkable(state, ctx.map, toCell(body.pos)))) { delete t.memo.dehors; return false; }
  t.memo.dehors = true;
  if (unit.order?.type !== 'attendre' || unit.path.length) giveOrder(ctx, unit.id, { type: 'attendre' });
  const leg = legOf(ctx, t, unit);
  let left = speedOf(unit, leg.car) * ctx.dt, { x, z } = body.pos;
  while (left > 0 && leg.i < leg.points.length) {
    const q = leg.points[leg.i], gap = Math.hypot(q.x - x, q.z - z);
    if (gap > 0.01) body.heading = headingTo({ x, z }, q);
    if (gap > left) { x += ((q.x - x) * left) / gap; z += ((q.z - z) * left) / gap; left = 0; } else { ({ x, z } = q); left -= gap; leg.i++; }
  }
  leg.at = { x, z };
  for (const o of car ? [car, unit] : [unit]) { o.pos.x = x; o.pos.z = z; o.heading = body.heading; delete o.pos.level; }
  if (car) car.speed = 0;
  return true;
}
