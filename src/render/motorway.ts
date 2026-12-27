/**
 * Bord des autoroutes : glissières, panneaux de sortie, tunnels et péages fermés aux bouts des routes. Tout vient du tracé.
 * Les panneaux se tournent vers la caméra et gardent une taille lisible : à 145 km/h, vue de haut, un vrai panneau ne se lirait pas.
 */
import { BufferAttribute, CanvasTexture, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, Mesh, ShaderMaterial, SRGBColorSpace } from 'three';
import * as World from '../core/world';
import { groundAt, inContour } from '../core/query';
import type { CellRect, Lane, LaidStreet, MapDef, Vec2 } from '../core/types';
import { Boxes } from './boxes';
import type { Piece } from './chunks';
import { exitsOf } from '../core/nav';
import { profileOf } from '../core/world/deck';
import { ruling, type Land } from './land';
import { COMMON_GLSL, U } from './shared';

const INK = { nuit: 1, gris: 4, beton: 8, beton_clair: 9, metal: 24, metal_fonce: 25, rouge: 32, jaune: 35, herbe: 37, blanc: 12 } as const;
const NEON_RED = 52;
/** Panneaux annoncés à ces distances avant la sortie, en mètres. */
const WARN = [150, 60] as const;

interface Sign { x: number; z: number; y: number; title: string; note: string; tone: 'route' | 'ferme' }
interface RoadEnd { street: string; kind: 'tunnel' | 'peage'; name: string }

/** Point à `s` mètres du début, et direction. */
export function along(path: readonly Vec2[], s: number): { p: Vec2; d: Vec2 } {
  let left = Math.max(0, s);
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], l = Math.hypot(b.x - a.x, b.z - a.z);
    if (left > l && i < path.length - 1) { left -= l; continue; }
    const d = { x: (b.x - a.x) / (l || 1), z: (b.z - a.z) / (l || 1) };
    return { p: { x: a.x + d.x * left, z: a.z + d.z * left }, d };
  }
  return { p: path[0], d: { x: 1, z: 0 } };
}
const inside = (r: CellRect, p: Vec2) => p.x >= r.cx && p.z >= r.cz && p.x < r.cx + r.w && p.z < r.cz + r.d;
const gap = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.z - b.z);
const side = (p: Vec2, d: Vec2, off: number, ahead = 0): Vec2 => ({ x: p.x - d.z * off + d.x * ahead, z: p.z + d.x * off + d.z * ahead });

export class Motorway {
  readonly signs: Sign[] = [];
  readonly mesh: Mesh | null;
  private ways: LaidStreet[];
  /** Ce que la forêt du dehors laisse libre. */
  readonly shut: { p: Vec2; d: Vec2; half: number; long: number }[];
  private ends: { end: RoadEnd; street: LaidStreet; p: Vec2; d: Vec2 }[];

  constructor(private map: MapDef, private land: Land) {
    const { streets } = map.laid;
    this.ways = streets.filter((s) => s.kind === 'autoroute' && !s.pont);
    const listed = (World as unknown as { ROAD_ENDS?: readonly RoadEnd[] }).ROAD_ENDS ?? [];
    this.ends = listed.flatMap((end) => {
      const street = streets.find((s) => s.id === end.street);
      if (!street) return [];
      const n = street.path.length, b = street.path[n - 1], { d } = along(street.path, street.length);
      return [{ end, street, p: b, d }];
    });
    this.shut = this.ends.map(({ end, street, p, d }) => ({ p, d, half: Math.max(-street.curb[0], street.curb[1]) + (end.kind === 'tunnel' ? 5 : 6), long: end.kind === 'tunnel' ? 2 : 1000 }));
    this.exits();
    for (const { end, street, p, d } of this.ends) this.signs.push({ ...side(p, d, street.curb[1] + 3, -26), y: 6, title: end.name, note: end.kind === 'tunnel' ? 'Accès réservé' : 'Fermé', tone: 'ferme' });
    this.mesh = this.signs.length ? panels(this.signs) : null;
  }

  /** Chaque sortie, nommée comme sur la carte (`exitsOf`) : deux panneaux sur l'accotement de droite, en remontant les voies. */
  private exits(): void {
    const { lanes } = this.map.roads, heading = ({ points: q }: Lane) => { const a = q[q.length - 2], b = q[q.length - 1]; return Math.atan2(b.x - a.x, b.z - a.z); };
    const before = new Map<number, Lane>();
    for (const l of lanes) if (l.fast) for (const n of l.next) if (lanes[n].fast && !before.has(n)) before.set(n, l);
    for (const e of exitsOf(this.map)) {
      const last = lanes.find((l) => l.fast && l.junction === null && l.street === e.from.street && Math.cos(heading(l) - e.from.heading) > 0.5);
      if (!last) continue;
      const start = gap(last.points[last.points.length - 1], e.at), done = new Set<string>();
      for (const warn of WARN) {
        let lane: Lane | undefined = last, left = Math.max(2, warn - start), far = start;
        // Jamais au milieu d'un croisement : au bout de la rue d'avant, et le panneau dit la vraie distance.
        for (let hop = 0; hop < 12 && lane && (left > lane.length || lane.junction !== null); hop++) { left = Math.max(2, left - lane.length); far += lane.length; lane = before.get(lane.id); }
        const s = lane && this.ways.find((w) => w.id === lane!.street);
        if (!lane || !s) continue;
        const spot = along(lane.points, lane.length - left).p, { p, d, at } = project(s.path, spot), way = d.x * Math.sin(heading(lane)) + d.z * Math.cos(heading(lane)) > 0 ? 1 : -1, off = way > 0 ? s.curb[1] + 2.2 : s.curb[0] - 2.2, real = Math.round((far + left) / 10) * 10, key = `${s.id}:${Math.round(at / 25)}`;
        // Deux annonces au même endroit : une seule suffit.
        if (done.has(key)) continue;
        done.add(key);
        this.signs.push({ ...side(p, d, off), y: 5.2 + (s.pont ? profileOf(s.pont, at) ?? 0 : 0), title: e.name, note: `Sortie à ${real} m`, tone: 'route' });
      }
    }
  }

  /** Hauteur du sol au-dessus de zéro : la butte d'un tunnel. */
  rise = (x: number, z: number): number => {
    for (const { end, street, p, d } of this.ends) if (end.kind === 'tunnel') {
      const u = (x - p.x) * d.x + (z - p.z) * d.z, off = Math.abs((z - p.z) * d.x - (x - p.x) * d.z - (street.curb[0] + street.curb[1]) / 2);
      if (u > -14 && u < HILL.deep && off < 60) return Math.max(0, moundOf(street)(off, u + HILL.back));
    }
    return 0;
  };

  /** Ce qui se pose sur ce morceau : `walls` avec la palette, `lamps` avec le néon. */
  *pieces(rect: CellRect): Generator<void, { walls: Piece[]; lamps: Piece[]; slabs: Piece[] }> {
    const { map } = this, solid = new Boxes(), glow = new Boxes(), flats = new Boxes(), hills = new Boxes(2), near = (p: Vec2) => p.x > rect.cx - 30 && p.z > rect.cz - 30 && p.x < rect.cx + rect.w + 30 && p.z < rect.cz + rect.d + 30;
    for (const s of this.ways) {
      if (!s.path.some(near) && !near(along(s.path, s.length / 2).p)) continue;
      const [from, to] = s.mouth, n = Math.max(1, Math.round((to - from) / 4)), step = (to - from) / n;
      for (const k of [0, 1] as const) {
        const off = s.curb[k] + (k ? 1 : -1) * Math.max(0.9, s.verge[k] - 0.4);
        for (let i = 0; i < n; i++) {
          const a = along(s.path, from + i * step), p = side(a.p, a.d, off);
          if (!inside(rect, p)) continue;
          const b = along(s.path, from + (i + 1) * step), q = side(b.p, b.d, off), mid = { x: (p.x + q.x) / 2, z: (p.z + q.z) / 2 };
          // Une bretelle passe là, ou de l'eau : la glissière s'ouvre.
          if ([p, mid, q].some((v) => ['route', 'trottoir'].includes(groundAt(map, v.x, v.z)))) continue;
          const long = gap(p, q), d = { x: (q.x - p.x) / long, z: (q.z - p.z) / long };
          solid.box(p, d, 0.12, 0.12, 0, 0.72, INK.metal_fonce);
          solid.box(mid, d, long + 0.02, 0.09, 0.42, 0.34, INK.metal, INK.beton_clair);
        }
      }
      yield;
    }
    for (const g of this.signs) if (inside(rect, g)) {
      for (const k of [-1.6, 1.6]) solid.box({ x: g.x + k, z: g.z }, { x: 1, z: 0 }, 0.16, 0.16, 0, g.y - 0.6, INK.metal_fonce);
    }
    for (const e of this.ends) if (inside(rect, { x: Math.max(map.x0, Math.min(map.x0 + map.width - 0.1, e.p.x)), z: Math.max(map.z0, Math.min(map.z0 + map.depth - 0.1, e.p.z)) })) {
      if (e.end.kind === 'tunnel') { tunnel(solid, glow, e.street, e.p, e.d); hill(hills, e.street, e.p, e.d); } else { toll(solid, glow, e.street, e.p, e.d); beyond(flats, e.street, e.p, e.d); }
    }
    for (const t of this.land.terrains) if (t.kind === 'parking' && t.box.x0 < rect.cx + rect.w && t.box.x1 > rect.cx && t.box.z0 < rect.cz + rect.d && t.box.z1 > rect.cz) bays(flats, t.points, (p) => inside(rect, p) && groundAt(map, p.x, p.z) === 'cour');
    return { walls: solid.pieces(), lamps: glow.pieces(), slabs: [...flats.pieces(false), ...hills.pieces(false)] };
  }
  dispose(): void {
    if (!this.mesh) return;
    this.mesh.geometry.dispose();
    const m = this.mesh.material as ShaderMaterial;
    (m.uniforms.uSheet.value as CanvasTexture).dispose();
    m.dispose();
  }
}

/** Barrière rouge et blanche, baissée. */
function gate(solid: Boxes, glow: Boxes, p: Vec2, d: Vec2, wide: number): void {
  const n = { x: -d.z, z: d.x }, bars = Math.max(2, Math.round(wide / 1.1)), step = wide / bars;
  for (let i = 0; i < bars; i++) solid.box(side(p, d, -wide / 2 + (i + 0.5) * step), n, step, 0.12, 0.92, 0.2, i % 2 ? INK.blanc : INK.rouge);
  solid.box(side(p, d, -wide / 2 - 0.25), n, 0.4, 0.4, 0, 1.25, INK.jaune);
  glow.box(side(p, d, 0), n, 0.3, 0.16, 1.14, 0.18, NEON_RED);
}
/** La même, levée : un bras à chaque bord de la chaussée, debout contre le portail. La circulation passe dessous. */
function openGate(solid: Boxes, glow: Boxes, p: Vec2, d: Vec2, wide: number): void {
  const n = { x: -d.z, z: d.x };
  for (const k of [-1, 1]) {
    const q = side(p, d, k * (wide / 2 + 0.25));
    solid.box(q, n, 0.4, 0.4, 0, 1.25, INK.jaune);
    for (let i = 0; i < 4; i++) solid.box(q, n, 0.2, 0.12, 1.25 + i * 0.9, 0.9, i % 2 ? INK.blanc : INK.rouge);
    glow.box(q, n, 0.3, 0.16, 4.85, 0.18, NEON_RED);
  }
}
/** Bouche de tunnel murée par le noir, sous une butte, barrières levées : des voitures en sortent. `d` : vers la sortie. */
function tunnel(solid: Boxes, glow: Boxes, s: LaidStreet, end: Vec2, d: Vec2): void {
  const back = -9, l = s.curb[0] - 1, r = s.curb[1] + 1, mid = (l + r) / 2, wide = r - l, n = { x: -d.z, z: d.x }, H = 6.4, at = (off: number, ahead: number) => side(end, d, off, ahead + back);
  for (const off of [l - 0.7, r + 0.7]) solid.box(at(off, 5), d, 10, 1.4, 0, H + 1.4, INK.beton, INK.beton_clair);
  solid.box(at(mid, 5), d, 10, wide, H, 1.4, INK.beton, INK.beton_clair);
  solid.box(at(mid, 3.2), n, wide, 0.2, 0, H, INK.nuit);
  glow.box(at(mid, 0.1), n, wide * 0.9, 0.1, H + 0.55, 0.14, NEON_RED);
  for (const [a, b] of s.median ? [[s.curb[0], s.median.edges[0]], [s.median.edges[1], s.curb[1]]] : [[s.curb[0], s.curb[1]]]) openGate(solid, glow, at((a + b) / 2, -3), d, b - a);
}
/** Point d'une rue le plus proche de `q` : place, direction, et mètres depuis le début. */
function project(path: readonly Vec2[], q: Vec2): { p: Vec2; d: Vec2; at: number } {
  let best = { p: path[0], d: { x: 1, z: 0 }, at: 0 }, least = Infinity, sum = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], len = Math.hypot(b.x - a.x, b.z - a.z), d = { x: (b.x - a.x) / len, z: (b.z - a.z) / len }, t = Math.max(0, Math.min(len, (q.x - a.x) * d.x + (q.z - a.z) * d.z)), p = { x: a.x + d.x * t, z: a.z + d.z * t }, far = gap(p, q);
    if (far < least) { least = far; best = { p, d, at: sum + t }; }
    sum += len;
  }
  return best;
}
const HILL = { high: 6.4, side: 38, deep: 100, back: 9 };
/** Hauteur de la butte d'un tunnel, à `u` de l'axe et `v` du portail. */
function moundOf(s: LaidStreet): (u: number, v: number) => number {
  const half = (s.curb[1] - s.curb[0]) / 2 + 2.6, reach = half + HILL.side, bump = (t: number) => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); };
  return (u, v) => (HILL.high + 5) * bump((reach - Math.abs(u)) / 36) * bump((HILL.deep - v) / 46) * (Math.abs(u) < half ? 0.52 + 0.48 * bump(v / 14) + 0.17 * (1 - bump(v / 6)) : bump((v + 3) / 17)) - 0.12;
}
/** Butte au-dessus du tunnel, dans la matière de l'herbe autour : elle sort du sol sans arête. */
function hill(out: Boxes, s: LaidStreet, end: Vec2, d: Vec2): void {
  const high = moundOf(s), half = (s.curb[1] - s.curb[0]) / 2 + 2.6, mid = (s.curb[0] + s.curb[1]) / 2, N = 16, M = 12, REACH = half + HILL.side, DEEP = HILL.deep;
  const at = (i: number, j: number): [number, number, number] => { const u = REACH * Math.sign(i - N / 2) * Math.abs((i - N / 2) / (N / 2)) ** 1.35, v = -2 + (DEEP + 2) * (j / M) ** 1.4, w = Math.abs(u) < half ? Math.max(v, 1.6) : v, p = side(end, d, mid + u, w - HILL.back); return [p.x, high(u, w), p.z]; };
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) {
    const q = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)], a = q[2].map((x, k) => x - q[0][k]), b = q[3].map((x, k) => x - q[1][k]);
    const n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], up = n[1] < 0 ? -1 : 1;
    out.face(q, [n[0] * up, n[1] * up, n[2] * up], INK.herbe);
  }
}
/** Derrière un péage fermé, la route continue et se perd dans la forêt. */
function beyond(out: Boxes, s: LaidStreet, end: Vec2, d: Vec2): void {
  const strip = (from: number, to: number, a: number, b: number, y: number, ink: number) => out.face([[from, a], [to, a], [to, b], [from, b]].map(([u, off]) => { const p = side(end, d, off, u); return [p.x, y, p.z] as const; }), [0, 1, 0], ink);
  for (let u = 0; u < 160; u += 16) {
    strip(u, u + 16, s.curb[0], s.curb[1], 0, 2);
    for (const e of [s.curb[0] + 0.4, s.curb[1] - 0.4]) strip(u, u + 16, e - 0.06, e + 0.06, 0.01, INK.beton);
    for (let k = 2; k < 16; k += 5.6) strip(u + k, u + k + 2.4, -0.07, 0.07, 0.01, INK.blanc);
  }
}
/** Places peintes d'un parking, en rangées dos à dos le long de son grand côté. */
function bays(out: Boxes, points: readonly Vec2[], keep: (p: Vec2) => boolean): void {
  const a = ruling(points), d = { x: Math.cos(a), z: Math.sin(a) }, n = { x: -d.z, z: d.x }, c = points.reduce((s, p) => ({ x: s.x + p.x / points.length, z: s.z + p.z / points.length }), { x: 0, z: 0 });
  const at = (u: number, v: number): Vec2 => ({ x: c.x + d.x * u + n.x * v, z: c.z + d.z * u + n.z * v }), ok = (u: number, v: number) => [[-1.2, 0], [1.2, 0], [0, -6], [0, 6], [0, 0]].every(([x, z]) => inContour(points, at(u + x, v + z)));
  const bar = (u0: number, u1: number, v0: number, v1: number) => out.face([at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)].map((p) => [p.x, 0.01, p.z] as const), [0, 1, 0], INK.blanc);
  for (let v = -8.5 * 9; v <= 8.5 * 9; v += 17) for (let u = -80; u <= 80; u += 2.7) {
    if (!ok(u, v) || !keep(at(u, v))) continue;
    bar(u - 0.06, u + 0.06, v - 5, v + 5);
    if (ok(u + 2.7, v)) bar(u, u + 2.7, v - 0.06, v + 0.06);
  }
}
/** Péage : auvent, cabines entre les voies, barrières baissées. */
function toll(solid: Boxes, glow: Boxes, s: LaidStreet, end: Vec2, d: Vec2): void {
  const n = { x: -d.z, z: d.x }, at = (off: number, ahead: number) => side(end, d, off, ahead - 11), mid = (s.curb[0] + s.curb[1]) / 2, wide = s.curb[1] - s.curb[0] + 6;
  solid.box(at(mid, 0), n, wide, 7, 5.6, 0.7, INK.beton, INK.gris);
  for (const k of [-3.52, 3.52]) glow.box(at(mid, k), n, wide * 0.94, 0.06, 5.84, 0.2, NEON_RED);
  const lanes = [...s.lanes].sort((a, b) => a.at - b.at), edges = [s.curb[0] - 1.6, ...lanes.slice(1).map((l, i) => (lanes[i].at + lanes[i].width / 2 + l.at - l.width / 2) / 2), s.curb[1] + 1.6];
  edges.forEach((off, i) => {
    const slim = i > 0 && i < edges.length - 1;
    solid.box(at(off, 0), d, 9, slim ? 0.9 : 1.6, 0, 0.18, INK.beton_clair);
    solid.box(at(off, 0), d, 2.2, slim ? 0.8 : 1.4, 0.18, 2.5, INK.gris, INK.metal_fonce);
    for (const k of [-3, 3]) solid.box(at(off, k), d, 0.4, 0.4, 0, 5.6, INK.metal_fonce);
  });
  for (const l of lanes) gate(solid, glow, at(l.at, -1.5), d, l.width - 1);
}

// --- Panneaux ---------------------------------------------------------------------------------------

const CELL_W = 512, CELL_H = 160;
/** Tous les panneaux de la ville : un seul appel. Une planche de textes dessinée une fois. */
function panels(signs: readonly Sign[]): Mesh {
  const keys = [...new Set(signs.map((s) => `${s.tone}|${s.title}|${s.note}`))], cols = keys.length > 12 ? 4 : 2, rows = Math.ceil(keys.length / cols);
  const canvas = document.createElement('canvas');
  canvas.width = cols * CELL_W; canvas.height = rows * CELL_H;
  const c = canvas.getContext('2d')!;
  keys.forEach((key, i) => {
    const [tone, title, note] = key.split('|'), x = (i % cols) * CELL_W, y = Math.floor(i / cols) * CELL_H;
    c.fillStyle = '#e8edf2'; c.beginPath(); c.roundRect(x + 3, y + 3, CELL_W - 6, CELL_H - 6, 18); c.fill();
    c.fillStyle = tone === 'route' ? '#1d4f9c' : '#9c2a24'; c.beginPath(); c.roundRect(x + 10, y + 10, CELL_W - 20, CELL_H - 20, 13); c.fill();
    c.fillStyle = '#ffffff'; c.textAlign = 'center'; c.textBaseline = 'middle';
    let size = 66;
    do c.font = `700 ${size}px "Helvetica Neue", Arial, sans-serif`; while (c.measureText(title).width > CELL_W - 48 && (size -= 3) > 26);
    c.fillText(title, x + CELL_W / 2, y + 60);
    c.font = '600 42px "Helvetica Neue", Arial, sans-serif';
    c.fillText(tone === 'route' ? `${note}  ↗` : note, x + CELL_W / 2, y + 118);
  });
  const sheet = new CanvasTexture(canvas);
  sheet.colorSpace = SRGBColorSpace; sheet.generateMipmaps = true; sheet.anisotropy = 4; sheet.magFilter = LinearFilter;
  const g = new InstancedBufferGeometry(), at = new Float32Array(signs.length * 3), cell = new Float32Array(signs.length * 2);
  g.setAttribute('position', new BufferAttribute(new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  signs.forEach((s, i) => { const k = keys.indexOf(`${s.tone}|${s.title}|${s.note}`); at.set([s.x, s.y - 0.8, s.z], i * 3); cell.set([k % cols, rows - 1 - Math.floor(k / cols)], i * 2); });
  g.setAttribute('aAt', new InstancedBufferAttribute(at, 3));
  g.setAttribute('aCell', new InstancedBufferAttribute(cell, 2));
  g.instanceCount = signs.length;
  const mesh = new Mesh(g, new ShaderMaterial({
    uniforms: { ...U, uSheet: { value: sheet } }, transparent: true, depthWrite: false,
    // 1,9 m de haut, et jamais moins de 46 pixels.
    vertexShader: `attribute vec3 aAt; attribute vec2 aCell; uniform float uPx; varying vec2 vUv; varying vec3 vW;
      void main() {
        float high = max(1.9, uPx * 46.);
        vec3 r = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), u = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vUv = (aCell + position.xy + vec2(.5, 0.)) / vec2(${cols}., ${rows}.); vW = aAt;
        gl_Position = projectionMatrix * viewMatrix * vec4(aAt + (r * position.x * ${(CELL_W / CELL_H).toFixed(2)} + u * position.y) * high, 1.);
      }`,
    fragmentShader: `${COMMON_GLSL} uniform sampler2D uSheet; varying vec2 vUv; varying vec3 vW;
      void main() { vec4 t = texture2D(uSheet, vUv); if (t.a < .05) discard; gl_FragColor = vec4(fogged(t.rgb * mix(.62, .8, uDay), vW), t.a); }`,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  return mesh;
}
