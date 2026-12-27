/**
 * Le toit d'un modèle, détaché de ses murs pour descendre avec la coupe (`lower.ts`) : surface, acrotère, cheminées, blocs d'aération.
 * Un modèle à plusieurs hauteurs donne plusieurs toits, chacun avec son niveau.
 */
import type { Part } from './assets';

/** Cases par mètre du plan des toits. */
const RES = 4;
/** Marche entre deux cases voisines au-delà de laquelle on change de surface, en mètres : un toit en pente passe, un acrotère non. */
const STEP = 0.42;
/** Un toit : au moins cette surface en m², et cette part de l'emprise. Plus bas que `LOW`, c'est un perron ou un pont. */
const AREA = 8, SHARE = 0.08, LOW = 2.5;
/** Plus haut que cela au-dessus d'une surface, une case n'est plus posée dessus. */
const TALL = 3.4;

export interface Roof {
  pos: number[]; nor: number[]; uv: number[];
  /** Par sommet : niveau du toit, hauteur de ce qui en dépasse, 1 s'il éclaire. */
  level: number[]; over: number[]; glow: number[];
  /** Niveaux du plus bas au plus haut. Vide : rien qui ressemble à un toit. */
  levels: number[];
  /** Couleur de palette du plus grand. */
  tint: [number, number];
}

type V = [x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number];

export function roofOf(parts: readonly Part[]): Roof {
  const tris: { v: [V, V, V]; n: [number, number, number]; area: number; neon: boolean }[] = [];
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const { pos, nor, uv, index, neon, pivot: { elements: e } } of parts) for (let i = 0; i < index.length; i += 3) {
    const v = [0, 1, 2].map((k): V => { const o = index[i + k]; return [pos[o * 3] + e[12], pos[o * 3 + 1] + e[13], pos[o * 3 + 2] + e[14], nor[o * 3], nor[o * 3 + 1], nor[o * 3 + 2], uv[o * 2], uv[o * 2 + 1]]; }) as [V, V, V];
    const [a, b, c] = v, p = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], q = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n: [number, number, number] = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]], l = Math.hypot(...n);
    if (l < 1e-7) continue;
    tris.push({ v, n: [n[0] / l, n[1] / l, n[2] / l], area: l / 2, neon });
    for (const s of v) { x0 = Math.min(x0, s[0]); x1 = Math.max(x1, s[0]); z0 = Math.min(z0, s[2]); z1 = Math.max(z1, s[2]); }
  }
  const w = Math.max(1, Math.ceil((x1 - x0) * RES)), d = Math.max(1, Math.ceil((z1 - z0) * RES)), top = new Float32Array(w * d);

  // Vu de dessus : la surface la plus haute de chaque case.
  for (const { v: [a, b, c], n } of tris) {
    if (n[1] < 0.3) continue;
    const [ax, az, bx, bz, cx, cz] = [a[0] - x0, a[2] - z0, b[0] - x0, b[2] - z0, c[0] - x0, c[2] - z0].map((k) => k * RES), det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(det) < 1e-9) continue;
    for (let j = Math.max(0, Math.floor(Math.min(az, bz, cz))); j <= Math.min(d - 1, Math.max(az, bz, cz)); j++) for (let i = Math.max(0, Math.floor(Math.min(ax, bx, cx))); i <= Math.min(w - 1, Math.max(ax, bx, cx)); i++) {
      const s = ((bz - cz) * (i + 0.5 - cx) + (cx - bx) * (j + 0.5 - cz)) / det, t = ((cz - az) * (i + 0.5 - cx) + (ax - cx) * (j + 0.5 - cz)) / det;
      if (s < -1e-3 || t < -1e-3 || s + t > 1.001) continue;
      top[j * w + i] = Math.max(top[j * w + i], s * a[1] + t * b[1] + (1 - s - t) * c[1]);
    }
  }
  const near = (o: number, visit: (q: number) => void) => { const i = o % w, j = (o - i) / w; if (i) visit(o - 1); if (i < w - 1) visit(o + 1); if (j) visit(o - w); if (j < d - 1) visit(o + w); };

  // Surfaces d'un seul tenant, de la plus grande à la plus petite.
  const piece = new Int32Array(w * d).fill(-1), pieces: { cells: number[]; level: number; root: boolean }[] = [];
  let foot = 0;
  for (let o = 0; o < top.length; o++) {
    if (top[o] > 0.3) foot++;
    if (top[o] < LOW || piece[o] >= 0) continue;
    const id = pieces.length, cells = [o];
    piece[o] = id;
    for (let k = 0; k < cells.length; k++) near(cells[k], (q) => { if (piece[q] < 0 && top[q] >= LOW && Math.abs(top[q] - top[cells[k]]) < STEP) { piece[q] = id; cells.push(q); } });
    // Plat : sa hauteur la plus fréquente. En pente : le bas de la pente.
    const count = new Map<number, number>();
    for (const q of cells) { const y = Math.round(top[q] * 20) / 20; count.set(y, (count.get(y) ?? 0) + 1); }
    const [mode, share] = [...count].reduce((b, c) => (c[1] > b[1] ? c : b)), sorted = cells.map((q) => top[q]).sort((a, b) => a - b);
    pieces.push({ cells, level: share > cells.length * 0.35 ? mode : sorted[Math.floor(sorted.length * 0.02)], root: false });
  }
  const least = Math.max(AREA * RES * RES, foot * SHARE), level = new Float32Array(w * d);
  let queue: number[] = [];
  for (const p of [...pieces].sort((a, b) => b.cells.length - a.cells.length)) {
    if (p.cells.length < least) break;
    // Un édicule posé sur un plus grand toit descend avec lui.
    let under = false;
    for (const o of p.cells) near(o, (q) => { const e = piece[q] >= 0 ? pieces[piece[q]] : null; if (e?.root && e !== p && e.level <= p.level && p.level - e.level < TALL && e.cells.length > p.cells.length * 1.5) under = true; });
    if (under) continue;
    p.root = true;
    for (const o of p.cells) { level[o] = p.level; queue.push(o); }
  }
  // Le reste prend le niveau du toit sur lequel il est posé.
  while (queue.length) {
    const next: number[] = [];
    for (const o of queue) near(o, (q) => { if (!level[q] && top[q] > level[o] - 0.3 && top[q] < level[o] + TALL) { level[q] = level[o]; next.push(q); } });
    queue = next;
  }

  const roof: Roof = { pos: [], nor: [], uv: [], level: [], over: [], glow: [], levels: [...new Set(pieces.filter((p) => p.root).map((p) => p.level))].sort((a, b) => a - b), tint: [0, 0] };
  const most = new Map<number, number>();
  for (let o = 0; o < level.length; o++) if (level[o]) most.set(level[o], Math.max(most.get(level[o]) ?? 0, top[o] - level[o]));
  const at = (x: number, z: number) => { const i = Math.floor((x - x0) * RES), j = Math.floor((z - z0) * RES); return i < 0 || j < 0 || i >= w || j >= d ? 0 : level[j * w + i]; };
  const tints = new Map<string, number>();
  for (const { v, n, area, neon } of tris) {
    if (n[1] < -0.5) continue;
    const x = (v[0][0] + v[1][0] + v[2][0]) / 3, z = (v[0][2] + v[1][2] + v[2][2]) / 3, high = Math.max(v[0][1], v[1][1], v[2][1]);
    // Un mur appartient au toit qui est derrière lui.
    let y = 0;
    for (const k of [0.3, 0.12]) y ||= at(x - n[0] * k, z - n[2] * k);
    // Un grand pan plat peut passer sous une autre partie : il garde son propre niveau.
    if (n[1] > 0.95) y = roof.levels.find((l) => Math.abs(l - high) < 0.03) ?? y;
    if (!y || high < y - 0.02 || high > y + TALL + 0.5) continue;
    const kept: V[] = [], floor = y - 0.02;
    for (let i = 0; i < 3; i++) {
      const a = v[i], b = v[(i + 1) % 3];
      if (a[1] >= floor) kept.push(a);
      if (a[1] >= floor !== b[1] >= floor) { const k = (floor - a[1]) / (b[1] - a[1]); kept.push(a.map((s, q) => s + (b[q] - s) * k) as V); }
    }
    for (let i = 2; i < kept.length; i++) for (const s of [kept[0], kept[i - 1], kept[i]]) {
      roof.pos.push(s[0], s[1], s[2]); roof.nor.push(s[3], s[4], s[5]); roof.uv.push(s[6], s[7]);
      roof.level.push(y); roof.over.push(most.get(y) ?? 0); roof.glow.push(neon ? 1 : 0);
    }
    if (n[1] > 0.5 && !neon) { const k = `${v[0][6]},${v[0][7]}`, sum = (tints.get(k) ?? 0) + area; tints.set(k, sum); if (sum >= Math.max(...tints.values())) roof.tint = [v[0][6], v[0][7]]; }
  }
  return roof;
}
