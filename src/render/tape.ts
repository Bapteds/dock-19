/**
 * Tracé du ruban de police : un carré aux coins coupés, parallèle aux rues, arrêté par les façades où il s'accroche.
 * Chaque côté avance ou recule pour passer entre les voitures. Aucun piquet dans un mur, une voiture ou du mobilier. Image seule.
 */
import type { Vec2 } from '../core/types';
import type { Skyline } from './skyline';

/** Emprise au sol d'une voiture ou d'un objet : centre, taille et cap. */
export interface Block { x: number; z: number; w: number; d: number; turn: number; car: boolean }
export interface TapeLine { posts: Vec2[]; pieces: { a: Vec2; b: Vec2 }[] }

/** Part du rayon : côté voulu, plus près, plus loin. Un corps à l'intérieur : seul le devant est gardé. */
const SIDE = 0.92, NEAR = 0.66, FAR = 1.25, DOORWAY = 4;
/** Coin coupé, écart entre deux piquets, longueur d'un tronçon, pas du tracé et de la recherche au sol, en mètres. */
const CORNER = 1.6, SPAN = 2.6, DS = 0.1, GRID = 0.5;
/** Un piquet glisse au plus de tant pour trouver sa place ; le ruban entre de tant dans le mur qui le tient. */
const SLIDE = 1, HOOK = 0.15;
/** Écart minimal entre deux piquets. */
const GAP = 1.3;

/** Un point est-il dans l'emprise, à `pad` près ? */
export function within(b: Block, x: number, z: number, pad = 0): boolean {
  const dx = x - b.x, dz = z - b.z, c = Math.cos(b.turn), s = Math.sin(b.turn);
  return Math.abs(dx * c - dz * s) < b.w / 2 + pad && Math.abs(dx * s + dz * c) < b.d / 2 + pad;
}
/** Le ruban passe-t-il dans cette emprise ? */
export function crosses(b: Block, p: Vec2, q: Vec2): boolean {
  const n = Math.ceil(Math.hypot(q.x - p.x, q.z - p.z) / 0.3) + 1;
  for (let i = 0; i <= n; i++) if (within(b, p.x + ((q.x - p.x) * i) / n, p.z + ((q.z - p.z) * i) / n)) return true;
  return false;
}

export function tapeAround(at: Vec2, radius: number, sky: Skyline, blocks: readonly Block[], size: { width: number; depth: number }): TapeLine {
  const shut = (x: number, z: number) => x < 0 || z < 0 || x >= size.width || z >= size.depth || sky.inside(x, z);
  const car = (x: number, z: number, pad: number) => blocks.some((b) => b.car && within(b, x, z, pad));
  let { x: cx, z: cz } = at, r = radius;
  if (shut(cx, cz)) {
    // Le corps est dedans : on garde le pas de la porte, au point libre le plus proche.
    let best = Infinity;
    for (let dx = -9; dx <= 9; dx += GRID) for (let dz = -9; dz <= 9; dz += GRID) {
      const d = Math.hypot(dx, dz);
      if (d < best && !shut(at.x + dx, at.z + dz)) { best = d; cx = at.x + dx; cz = at.z + dz; }
    }
    if (best === Infinity) return { posts: [], pieces: [] };
    r = DOORWAY;
  }

  // Chaque côté : la distance qui coupe le moins de voitures et d'objets, au plus près de celle voulue.
  const side = (nx: number, nz: number): number => {
    let best = r * SIDE, least = Infinity;
    for (let d = r * NEAR; d <= r * FAR; d += 0.25) {
      let cost = Math.abs(d - r * SIDE) * 1.5;
      for (let k = -r * SIDE; k <= r * SIDE; k += 0.25) {
        const x = cx + nx * d - nz * k, z = cz + nz * d + nx * k;
        if (shut(x, z)) continue;
        if (car(x, z, 0.35)) cost += 1; else if (blocks.some((b) => within(b, x, z, 0.2))) cost += 0.6;
        // Un ruban au ras d'une façade, dehors, n'a pas de sens.
        if (shut(x + nx * 0.9, z + nz * 0.9)) cost += 0.25;
      }
      if (cost < least) { least = cost; best = d; }
    }
    return best;
  };
  const east = side(1, 0), west = side(-1, 0), south = side(0, 1), north = side(0, -1);
  const x0 = cx - west, x1 = cx + east, z0 = cz - north, z1 = cz + south, k = Math.min(CORNER, r * 0.3);
  const ring: Vec2[] = [
    { x: x0 + k, z: z0 }, { x: x1 - k, z: z0 }, { x: x1, z: z0 + k }, { x: x1, z: z1 - k }, { x: x1 - k, z: z1 }, { x: x0 + k, z: z1 }, { x: x0, z: z1 - k }, { x: x0, z: z0 + k },
  ];

  // Sol gardé : ce qu'on atteint depuis le corps sans traverser un mur.
  const W = Math.ceil((x1 - x0) / GRID) + 1, D = Math.ceil((z1 - z0) / GRID) + 1, seen = new Uint8Array(W * D), queue: number[] = [];
  const visit = (i: number, j: number) => {
    const o = j * W + i;
    if (i < 0 || j < 0 || i >= W || j >= D || seen[o] || shut(x0 + i * GRID, z0 + j * GRID)) return;
    seen[o] = 1; queue.push(o);
  };
  const ci = Math.round((cx - x0) / GRID), cj = Math.round((cz - z0) / GRID);
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) visit(ci + i, cj + j);
  for (let o = queue.pop(); o !== undefined; o = queue.pop()) { const i = o % W, j = (o - i) / W; visit(i + 1, j); visit(i - 1, j); visit(i, j + 1); visit(i, j - 1); }
  const kept = (x: number, z: number) => {
    const i = Math.round((x - x0) / GRID), j = Math.round((z - z0) / GRID);
    for (let b = j - 1; b <= j + 1; b++) for (let a = i - 1; a <= i + 1; a++) if (a >= 0 && b >= 0 && a < W && b < D && seen[b * W + a]) return true;
    return false;
  };

  // Le tour, point par point : libre, ou fermé par un mur ou une voiture.
  const points: (Vec2 & { corner: boolean; free: boolean })[] = [];
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length], n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.z - a.z) / DS));
    for (let q = 0; q < n; q++) {
      const x = a.x + ((b.x - a.x) * q) / n, z = a.z + ((b.z - a.z) * q) / n;
      points.push({ x, z, corner: q === 0, free: !shut(x, z) && kept(x, z) && !car(x, z, 0.25) });
    }
  });
  const N = points.length, get = (i: number) => points[((i % N) + N) % N];
  const clear = (p: Vec2) => {
    if (shut(p.x, p.z) || blocks.some((b) => within(b, p.x, p.z, b.car ? 0.3 : 0.2))) return false;
    for (const [dx, dz] of [[0, 0], [0.2, 0], [-0.2, 0], [0, 0.2], [0, -0.2]]) if (sky.top(p.x + dx, p.z + dz) > 0.35) return false;
    return true;
  };
  const line: TapeLine = { posts: [], pieces: [] };
  const run = (from: number, to: number, whole: boolean) => {
    if (to - from < 5) return;
    /** Accroché au mur juste après ce bout, ou null : il lui faut un piquet. */
    const hook = (end: number, step: 1 | -1): Vec2 | null => {
      const p = get(end), q = get(end - step), n = Math.hypot(p.x - q.x, p.z - q.z) || 1, ux = (p.x - q.x) / n, uz = (p.z - q.z) / n;
      for (let d = 0; d < 0.7; d += 0.05) if (sky.wall(p.x + ux * d, p.z + uz * d)) return { x: p.x + ux * (d + HOOK), z: p.z + uz * (d + HOOK) };
      return null;
    };
    const stops = [from];
    for (let i = from + 1; i < to; i++) if (get(i).corner) stops.push(i);
    stops.push(to);
    const spots: number[] = [];
    stops.forEach((s, i) => {
      const next = stops[i + 1];
      if (next === undefined) return;
      const n = Math.max(1, Math.round(((next - s) * DS) / SPAN));
      for (let q = 0; q < n; q++) spots.push(s + ((next - s) * q) / n);
    });
    if (!whole) spots.push(to);
    const first = whole ? null : hook(from, -1), last = whole ? null : hook(to, 1), knots: Vec2[] = [];
    if (first) knots.push(first);
    const placed = line.posts.length;
    let done = from - GAP / DS - 1;
    spots.forEach((s, i) => {
      if ((i === 0 && first) || (i === spots.length - 1 && last)) return;
      for (let d = 0; d <= SLIDE / DS; d++) for (const sign of d ? [1, -1] : [1]) {
        const o = Math.round(s) + d * sign;
        const end = !whole && i === spots.length - 1;
        if (o <= done + (end ? 3 : GAP / DS) || (!whole && (o < from || o > to)) || !get(o).free || !clear(get(o))) continue;
        // Le bout ferme le ruban : c'est le piquet d'avant, trop proche, qui cède.
        if (end && o < done + GAP / DS && line.posts.length > placed + 1) { knots.pop(); line.posts.pop(); }
        done = o;
        const { x, z } = get(o);
        knots.push({ x, z }); line.posts.push({ x, z });
        return;
      }
    });
    if (last) knots.push(last);
    if (whole && knots.length > 2) knots.push(knots[0]);
    for (let i = 0; i + 1 < knots.length; i++) {
      const a = knots[i], b = knots[i + 1], n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.z - a.z) / SPAN));
      const at = (q: number) => ({ x: a.x + ((b.x - a.x) * q) / n, z: a.z + ((b.z - a.z) * q) / n });
      for (let q = 0; q < n; q++) line.pieces.push({ a: at(q), b: at(q + 1) });
    }
  };
  const start = points.findIndex((p, i) => p.free && !get(i - 1).free);
  if (start < 0) { if (points[0].free) run(0, N, true); return line; }
  for (let i = start; i < start + N; i++) {
    if (!get(i).free) continue;
    let to = i;
    while (to + 1 < start + N && get(to + 1).free) to++;
    run(i, to, false);
    i = to;
  }
  return line;
}
