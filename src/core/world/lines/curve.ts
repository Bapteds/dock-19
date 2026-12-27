/**
 * Géométrie des rues en ligne : un milieu lissé, coupé tous les 2 m au plus dans les courbes, lu à la distance voulue.
 * Propriétaire : dev-monde. Sens : `dir` est la marche, la droite de qui marche est `(-dir.z, dir.x)`, comme sur la route.
 */
import type { Vec2 } from '../../types';

/** Pas dans une courbe, et longueur d'un bout droit gardé au ras d'elle : la voie y reste droite. */
const STEP = 2;
/** Point écrit : x, z, puis rayon de la courbe. Sans rayon, le plus grand qui tient, `WIDEST` au plus. */
export type Knee = readonly [x: number, z: number, radius?: number];
const WIDEST = 90;

export interface Line { points: Vec2[]; at: number[]; length: number }

export const sub = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, z: a.z - b.z });
export const plus = (a: Vec2, b: Vec2, k = 1): Vec2 => ({ x: a.x + b.x * k, z: a.z + b.z * k });
export const unit = (a: Vec2): Vec2 => { const n = Math.hypot(a.x, a.z) || 1; return { x: a.x / n, z: a.z / n }; };
export const right = (d: Vec2): Vec2 => ({ x: -d.z, z: d.x });
export const dot = (a: Vec2, b: Vec2): number => a.x * b.x + a.z * b.z;
/** Positif : `b` part à droite de `a`. */
export const cross = (a: Vec2, b: Vec2): number => a.x * b.z - a.z * b.x;
export const gapOf = (a: Vec2, b: Vec2): number => Math.hypot(a.x - b.x, a.z - b.z);

export function lineOf(points: Vec2[]): Line {
  const at = [0];
  for (let i = 1; i < points.length; i++) at.push(at[i - 1] + gapOf(points[i], points[i - 1]));
  return { points, at, length: at[at.length - 1] };
}

/** Arc qui arrondit le coin `k`, de `k + u * t` à `k + v * t`. `u`, `v` : vers l'extérieur du coin. `step` : corde la plus longue. */
export function fillet(k: Vec2, u: Vec2, v: Vec2, t: number, step = STEP): Vec2[] {
  const a = plus(k, u, t), b = plus(k, v, t), half = Math.acos(Math.max(-1, Math.min(1, dot(u, v)))) / 2, turn = Math.PI - 2 * half;
  if (t < 0.01 || turn < 0.01 || half < 0.01) return [a, b];
  const r = t * Math.tan(half), o = plus(k, unit(plus(u, v)), t / Math.cos(half)), n = Math.max(2, Math.ceil((r * turn) / step), Math.ceil(turn / 0.2));
  const p = sub(a, o), q = sub(b, o), s = Math.sin(turn);
  return Array.from({ length: n + 1 }, (_, i) => {
    const f = i / n, wa = Math.sin((1 - f) * turn) / s, wb = Math.sin(f * turn) / s;
    return i === 0 ? a : i === n ? b : { x: o.x + p.x * wa + q.x * wb, z: o.z + p.z * wa + q.z * wb };
  });
}
/** Longueur de tangente d'un arc de rayon `r` entre ces deux directions. */
export const tangent = (u: Vec2, v: Vec2, r: number): number => {
  const half = Math.acos(Math.max(-1, Math.min(1, dot(u, v)))) / 2;
  return r / Math.max(1e-3, Math.tan(half));
};

/** Le milieu d'une rue, d'après ses points écrits. */
export function smooth(knees: readonly Knee[]): Line {
  const p = knees.map(([x, z]) => ({ x, z })), out: Vec2[] = [p[0]];
  const add = (q: Vec2) => { if (gapOf(q, out[out.length - 1]) > 0.05) out.push(q); };
  /** Bout droit : un point près de chaque extrémité, pour que la courbe voisine ne le fasse pas onduler. */
  const run = (b: Vec2) => {
    const a = out[out.length - 1], d = unit(sub(b, a)), len = gapOf(a, b);
    if (len > 3 * STEP) { add(plus(a, d, STEP)); add(plus(b, d, -STEP)); }
    add(b);
  };
  const lens = p.slice(1).map((q, i) => gapOf(q, p[i]));
  for (let i = 1; i < p.length - 1; i++) {
    const u = unit(sub(p[i - 1], p[i])), v = unit(sub(p[i + 1], p[i])), most = Math.min(lens[i - 1] * (i === 1 ? 1 : 0.5), lens[i] * (i === p.length - 2 ? 1 : 0.5));
    const want = tangent(u, v, knees[i][2] ?? WIDEST), arc = fillet(p[i], u, v, Math.min(want, most));
    run(arc[0]);
    for (const q of arc.slice(1)) add(q);
  }
  run(p[p.length - 1]);
  return lineOf(out);
}

/** Morceau où tombe `s`. */
function pieceOf(l: Line, s: number): number {
  let a = 1, b = l.points.length - 1;
  while (a < b) { const m = (a + b) >> 1; if (l.at[m] < s) a = m + 1; else b = m; }
  return a;
}
export function dirAt(l: Line, s: number): Vec2 {
  const i = pieceOf(l, s);
  return unit(sub(l.points[i], l.points[i - 1]));
}
/** Point à la distance `s`, décalé de `off` vers la droite. Au-delà des bouts, tout droit. */
export function pointOn(l: Line, s: number, off = 0): Vec2 {
  const i = pieceOf(l, s), d = unit(sub(l.points[i], l.points[i - 1]));
  return plus(plus(l.points[i - 1], d, s - l.at[i - 1]), right(d), off);
}
/** Direction d'un point de la ligne, moyenne de ses deux côtés : un décalage reste lisse. */
function slope(l: Line, i: number): Vec2 {
  const a = l.points[Math.max(0, i - 1)], b = l.points[i], c = l.points[Math.min(l.points.length - 1, i + 1)];
  return unit(plus(unit(sub(b, a)), unit(sub(c, b))));
}
/** La ligne parallèle, à `off` mètres à droite, de `from` à `to`. */
export function beside(l: Line, off: number, from = 0, to = l.length): Vec2[] {
  const out = [pointOn(l, from, off)];
  l.at.forEach((s, i) => { if (s > from + 0.05 && s < to - 0.05) out.push(plus(l.points[i], right(slope(l, i)), off)); });
  out.push(pointOn(l, to, off));
  return out;
}
/** Le point de la ligne le plus proche : distance depuis le début, écart à droite, éloignement. */
export function nearest(l: Line, p: Vec2): { s: number; off: number; gap: number } {
  let best = { s: 0, off: 0, gap: Infinity };
  for (let i = 1; i < l.points.length; i++) {
    const a = l.points[i - 1], b = l.points[i], len = l.at[i] - l.at[i - 1], dx = (b.x - a.x) / len, dz = (b.z - a.z) / len;
    const t = Math.max(0, Math.min(len, (p.x - a.x) * dx + (p.z - a.z) * dz)), gap = Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t);
    if (gap < best.gap) best = { s: l.at[i - 1] + t, off: (p.z - a.z) * dx - (p.x - a.x) * dz, gap };
  }
  return best;
}
export { lineGap as reach } from '../../query';
/** Courbe douce entre deux points et leurs directions de marche. */
export function ease(a: Vec2, u: Vec2, b: Vec2, v: Vec2, push = 0.4, parts = 10): Vec2[] {
  const far = gapOf(a, b) * push, p = plus(a, u, far), q = plus(b, v, -far);
  return Array.from({ length: parts + 1 }, (_, i) => {
    const t = i / parts, o = 1 - t, w = [o * o * o, 3 * o * o * t, 3 * o * t * t, t * t * t];
    return { x: w[0] * a.x + w[1] * p.x + w[2] * q.x + w[3] * b.x, z: w[0] * a.z + w[1] * p.z + w[2] * q.z + w[3] * b.z };
  });
}
/** Où deux droites se coupent : distances depuis `a` le long de `u`, depuis `b` le long de `v`. null : presque parallèles. */
export function meet(a: Vec2, u: Vec2, b: Vec2, v: Vec2): { s: number; t: number; at: Vec2 } | null {
  const den = cross(u, v);
  if (Math.abs(den) < 0.05) return null;
  const w = sub(b, a), s = cross(w, v) / den;
  return { s, t: cross(w, u) / den, at: plus(a, u, s) };
}
export function inPolygon(poly: readonly Vec2[], x: number, z: number): boolean {
  let odd = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) odd = !odd;
  }
  return odd;
}
