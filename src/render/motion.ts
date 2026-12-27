/**
 * Place affichée des véhicules entre deux pas de simulation : une courbe qui garde vitesse et rotation d'un pas à l'autre, au lieu
 * d'une droite dont la vitesse change par marches de 20 Hz. Rien n'est prédit : seuls des pas déjà faits sont montrés.
 */
import type { GameState, Unit, Vec2, Vehicle } from '../core/types';
import { TICK_DT } from '../core/types';
import { angleDelta } from '../core/query';

/** Déplacements par pas, en mètres et en radians. `from` et `to` : allure au début et à la fin du pas. */
interface Curve {
  start: Vec2; end: Vec2; d: Vec2; from: Vec2; to: Vec2;
  turn: number; turnFrom: number; turnTo: number;
  /** Accélération sentie à bord, en m/s² : vers l'avant, puis vers la gauche. */
  push: number; side: number;
}
const curves = new WeakMap<object, Curve>();
let seen: { state: GameState | null; tick: number } = { state: null, tick: -1 };

/** Au-delà, ce n'est plus une conduite mais un choc ou un saut : la courbe ne le prolonge pas. En mètres et en radians par pas. */
const JERK = 0.1, SPIN_JERK = 0.09;
/** Un véhicule qui avance de plus que sa vitesse ne l'explique a été déplacé. En mètres. */
const LEAP = 1.6;
const still = (v: Vec2): Vec2 => ({ x: v.x, z: v.z });
const fade = (gap: number, limit: number) => Math.min(1, Math.max(0, 2 - gap / limit));

/** À chaque image, avant de placer quoi que ce soit. Ne calcule qu'après un nouveau pas. */
export function follow(state: GameState | null): void {
  if (!state || (seen.state === state && seen.tick === state.time.tick)) { if (!state) seen = { state: null, tick: -1 }; return; }
  // Plusieurs pas dans une image (saccade) : l'allure d'avant n'est plus celle du début de ce pas.
  const joined = seen.state === state && state.time.tick === seen.tick + 1;
  seen = { state, tick: state.time.tick };
  for (const v of state.traffic.vehicles) {
    const d = { x: v.pos.x - v.prevPos.x, z: v.pos.z - v.prevPos.z }, turn = angleDelta(v.prevHeading, v.heading);
    const old = joined ? curves.get(v) : undefined, step = Math.hypot(d.x, d.z);
    if (step > LEAP + Math.abs(v.speed) * TICK_DT * 1.5) { curves.delete(v); continue; }
    const ex = old ? d.x - old.d.x : 0, ez = old ? d.z - old.d.z : 0, et = old ? turn - old.turn : 0;
    // Allure à la fin du pas : la moitié du changement en plus. Sous une accélération constante, la vitesse affichée est une droite parfaite.
    const k = 0.5 * fade(Math.hypot(ex, ez), JERK), kt = 0.5 * fade(Math.abs(et), SPIN_JERK);
    const from = old ? still(old.to) : still(d), pace = Math.hypot(from.x, from.z);
    // Arrêtée net : la courbe ne dépasse pas le point d'arrêt.
    if (pace > step * 3) { const s = (step * 3) / pace; from.x *= s; from.z *= s; }
    const s = Math.sin(v.heading), c = Math.cos(v.heading), g = 1 / (TICK_DT * TICK_DT);
    curves.set(v, {
      start: still(v.prevPos), end: still(v.pos), d, from, to: { x: d.x + ex * k, z: d.z + ez * k }, turn, turnFrom: old ? old.turnTo : turn, turnTo: turn + et * kt,
      push: (ex * s + ez * c) * g, side: (ex * c - ez * s) * g,
    });
  }
}

const cubic = (d: number, from: number, to: number, t: number) => t * (from + t * (3 * d - 2 * from - to + t * (from + to - 2 * d)));
const slope = (d: number, from: number, to: number, t: number) => from + t * (2 * (3 * d - 2 * from - to) + 3 * t * (from + to - 2 * d));

export interface Shown { x: number; z: number; heading: number; speed: number }
/** Position affichée d'une unité, d'un véhicule ou d'un passant, entre deux pas. */
export function shown(u: Pick<Unit, 'pos' | 'prevPos' | 'heading' | 'prevHeading'>, alpha: number): Shown {
  const c = curves.get(u);
  if (c && c.end.x === u.pos.x && c.end.z === u.pos.z && c.start.x === u.prevPos.x && c.start.z === u.prevPos.z) {
    return {
      x: c.start.x + cubic(c.d.x, c.from.x, c.to.x, alpha), z: c.start.z + cubic(c.d.z, c.from.z, c.to.z, alpha),
      heading: u.prevHeading + cubic(c.turn, c.turnFrom, c.turnTo, alpha),
      speed: Math.hypot(slope(c.d.x, c.from.x, c.to.x, alpha), slope(c.d.z, c.from.z, c.to.z, alpha)) / TICK_DT,
    };
  }
  const dx = u.pos.x - u.prevPos.x, dz = u.pos.z - u.prevPos.z;
  const step = Math.hypot(dx, dz);
  // Une téléportation ne s'interpole pas. À bord, on avance bien plus vite qu'à pied.
  const far = step > ('vehicleId' in u && u.vehicleId === null ? 2 : 4), k = far ? 1 : alpha;
  return {
    x: u.prevPos.x + dx * k, z: u.prevPos.z + dz * k,
    heading: u.prevHeading + angleDelta(u.prevHeading, u.heading) * alpha, speed: far ? 0 : step / TICK_DT,
  };
}

/** Vitesse affichée au sol, en m/s, et rotation, en rad/s. */
export function motionOf(v: Vehicle, alpha: number): { vx: number; vz: number; spin: number; push: number; side: number } {
  const c = curves.get(v);
  if (!c) return { vx: 0, vz: 0, spin: 0, push: 0, side: 0 };
  return {
    vx: slope(c.d.x, c.from.x, c.to.x, alpha) / TICK_DT, vz: slope(c.d.z, c.from.z, c.to.z, alpha) / TICK_DT,
    spin: slope(c.turn, c.turnFrom, c.turnTo, alpha) / TICK_DT, push: c.push, side: c.side,
  };
}
