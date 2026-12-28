/** Peint les rues en ligne sur les cases de la carte. Une case prend la matière de son centre. Propriétaire : dev-monde. */
import type { CellRect, GroundKind, Vec2 } from '../../types';
import { reach } from './curve';
import type { Knot, Road } from './knots';
import { clearSpan } from '../deck';

/** La chaussée passe sur le trottoir, qui passe sur l'accotement : l'ordre des rues ne compte pas. */
const RANK: Partial<Record<GroundKind, number>> = { terre: 1, trottoir: 2, route: 3 };

/** `put` et `at` : une case. `keep` : la vieille ville, jamais touchée. */
export function layLines(roads: readonly Road[], knots: readonly Knot[], keep: CellRect, put: (cx: number, cz: number, kind: GroundKind) => void, at: (cx: number, cz: number) => GroundKind | null): void {
  const mark = (x: number, z: number, kind: GroundKind) => {
    if (x >= keep.cx && z >= keep.cz && x < keep.cx + keep.w && z < keep.cz + keep.d) return;
    const now = at(x, z);
    if (now !== null && now !== 'eau' && (RANK[now] ?? 0) < RANK[kind]!) put(x, z, kind);
  };
  const islands: (() => void)[] = [];
  for (const { line, shape } of roads) {
    const { curb, walk, verge, median, mouth, through, pont } = shape, dirt: GroundKind = shape.kind === 'chemin' ? 'terre' : 'route';
    const most = Math.max(-curb[0] + walk[0] + verge[0], curb[1] + walk[1] + verge[1]);
    const under = pont && clearSpan(pont);
    for (let i = 1; i < line.points.length; i++) {
      const a = line.points[i - 1], b = line.points[i], len = line.at[i] - line.at[i - 1], dx = (b.x - a.x) / len, dz = (b.z - a.z) / len;
      const x0 = Math.floor(Math.min(a.x, b.x) - most), x1 = Math.max(a.x, b.x) + most;
      for (let z = Math.floor(Math.min(a.z, b.z) - most); z <= Math.max(a.z, b.z) + most; z++) for (let [x, end] = span(z + 0.5 - a.z, a.x - 0.5, dx, dz, most, len, x0, x1); x <= end; x++) {
        const px = x + 0.5 - a.x, pz = z + 0.5 - a.z, t = px * dx + pz * dz, off = pz * dx - px * dz, s = line.at[i - 1] + t;
        // Un peu avant et après : dans une courbe, deux morceaux voisins laissent un coin vide.
        if (t < -1 || t > len + 1 || s < mouth[0] - 0.5 || s > mouth[1] + 0.5) continue;
        // Sous le tablier, le sol appartient à la rue du dessous.
        if (under && s > under[0] && s < under[1]) continue;
        const k = off < 0 ? 0 : 1, out = Math.abs(off) - Math.abs(curb[k]);
        if (out <= 0) mark(x, z, dirt);
        else if (out <= walk[k]) mark(x, z, 'trottoir');
        else if (out <= walk[k] + verge[k]) mark(x, z, 'terre');
      }
    }
    if (median && median.kind !== 'peint') islands.push(() => {
      const [from, to] = median.kind === 'glissiere' ? through : [mouth[0] + 1.5, mouth[1] - 1.5], [l, r] = median.edges;
      for (let i = 1; i < line.points.length; i++) {
        const a = line.points[i - 1], b = line.points[i], len = line.at[i] - line.at[i - 1], dx = (b.x - a.x) / len, dz = (b.z - a.z) / len;
        for (let z = Math.floor(Math.min(a.z, b.z) - 4); z <= Math.max(a.z, b.z) + 4; z++) for (let x = Math.floor(Math.min(a.x, b.x) - 4); x <= Math.max(a.x, b.x) + 4; x++) {
          const px = x + 0.5 - a.x, pz = z + 0.5 - a.z, t = px * dx + pz * dz, off = pz * dx - px * dz, s = line.at[i - 1] + t;
          if (t >= -0.5 && t <= len + 0.5 && off > l && off < r && s > from && s < to && !(under && s > under[0] && s < under[1]) && at(x, z) === 'route') put(x, z, 'trottoir');
        }
      }
    });
  }
  for (const k of knots) {
    const box = boxOf(k.outline, 4), dirt: GroundKind = k.arms.every((a) => a.road.shape.kind === 'chemin') ? 'terre' : 'route';
    const strips = k.rims.map((r) => ({ kerb: r.kerb, a: r.from.walkR, b: r.to.walkL, box: boxOf(r.kerb, 5) }));
    for (let z = box.z0; z <= box.z1; z++) for (let x = box.x0, cuts = cutsOf(k.outline, z + 0.5); x <= box.x1; x++) {
      if (cuts.reduce((odd, c) => (x + 0.5 < c ? !odd : odd), false)) { mark(x, z, dirt); continue; }
      const p = { x: x + 0.5, z: z + 0.5 };
      if (strips.some((s) => Math.min(s.a, s.b) > 0 && x >= s.box.x0 && x <= s.box.x1 && z >= s.box.z0 && z <= s.box.z1 && reach(s.kerb, p) <= Math.max(s.a, s.b))) mark(x, z, 'trottoir');
    }
    if (k.island) islands.push(() => {
      for (let z = Math.floor(k.center.z - k.island); z <= k.center.z + k.island; z++) for (let x = Math.floor(k.center.x - k.island); x <= k.center.x + k.island; x++) {
        if (Math.hypot(x + 0.5 - k.center.x, z + 0.5 - k.center.z) < k.island) put(x, z, 'herbe');
      }
    });
  }
  for (const run of islands) run();
}
/** Part d'une rangée, à `pz` du départ, qui peut toucher un morceau de rue : à `most` mètres de côté, 1 m avant et après. Large d'une case de chaque côté : la boucle garde ses tests. */
function span(pz: number, ox: number, dx: number, dz: number, most: number, len: number, x0: number, x1: number): [number, number] {
  let from = -Infinity, to = Infinity;
  if (Math.abs(dz) > 1e-6) { const u = (pz * dx - most) / dz, v = (pz * dx + most) / dz; from = Math.min(u, v); to = Math.max(u, v); }
  if (Math.abs(dx) > 1e-6) { const u = (-1 - pz * dz) / dx, v = (len + 1 - pz * dz) / dx; from = Math.max(from, Math.min(u, v)); to = Math.min(to, Math.max(u, v)); }
  return [Math.max(x0, Math.floor(from + ox) - 1), Math.min(x1, to + ox + 1)];
}
/** Où la rangée `z` coupe ce contour : un point est dedans s'il a un nombre impair de coupes à sa droite, comme `inPolygon`. */
function cutsOf(poly: readonly Vec2[], z: number): number[] {
  const cuts: number[] = [];
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if (a.z > z !== b.z > z) cuts.push(((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x);
  }
  return cuts;
}
function boxOf(points: readonly Vec2[], by: number): { x0: number; z0: number; x1: number; z1: number } {
  const xs = points.map((p) => p.x), zs = points.map((p) => p.z);
  return { x0: Math.floor(Math.min(...xs) - by), z0: Math.floor(Math.min(...zs) - by), x1: Math.ceil(Math.max(...xs) + by), z1: Math.ceil(Math.max(...zs) + by) };
}
