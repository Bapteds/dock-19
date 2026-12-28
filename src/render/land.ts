/**
 * Le pays, vu de loin : bord de l'eau, bois, champs, plages, ville ou campagne. Lu une fois au départ dans les tracés de la carte
 * (`SHORES`, `TERRAINS`), écrit dans trois petites textures qui couvrent toute la carte. `soil.ts` et `water.ts` y lisent le même bord :
 * ce que l'un découpe, l'autre le remplit.
 */
import { DataTexture, DataUtils, HalfFloatType, LinearFilter, NearestFilter, RedFormat, RGBAFormat, UnsignedByteType, Vector4, type IUniform } from 'three';
import * as World from '../core/world';
import type { CellRect, MapDef, Vec2 } from '../core/types';
import { MARGIN, seeded } from './shared';

export type TerrainKind = 'parc' | 'place' | 'quai' | 'plage' | 'parking' | 'sport' | 'jardin' | 'champ' | 'bois' | 'friche' | 'marais' | 'colline' | 'carriere';
export interface Terrain { id: string; name: string; kind: TerrainKind; quarter?: string; points: Vec2[] }
export interface Shore { id: string; name: string; points: Vec2[] }

type Dot = Vec2 | readonly [number, number];
const vec = (p: Dot): Vec2 => ('x' in p ? { x: p.x, z: p.z } : { x: p[0], z: p[1] });
/** Une liste absente de la carte est vide : le rendu ne dépend pas de l'ordre où les données arrivent. */
function listOf<T extends { points: Vec2[] }>(name: string): T[] {
  const list = (World as unknown as Record<string, unknown>)[name];
  return Array.isArray(list) ? (list as T[]).filter((t) => t.points?.length > 2).map((t) => ({ ...t, points: (t.points as Dot[]).map(vec) })) : [];
}

export interface Box { x0: number; z0: number; x1: number; z1: number }
export function boxOf(points: readonly Vec2[], by = 0): Box {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const p of points) { x0 = Math.min(x0, p.x); z0 = Math.min(z0, p.z); x1 = Math.max(x1, p.x); z1 = Math.max(z1, p.z); }
  return { x0: x0 - by, z0: z0 - by, x1: x1 + by, z1: z1 + by };
}
export const overlaps = (a: Box, b: Box): boolean => a.x0 < b.x1 && b.x0 < a.x1 && a.z0 < b.z1 && b.z0 < a.z1;

export const overlapsRect = (a: CellRect, b: CellRect): boolean => a.cx < b.cx + b.w && b.cx < a.cx + a.w && a.cz < b.cz + b.d && b.cz < a.cz + a.d;

/** Une grille de points : coin, pas, colonnes, lignes. */
export interface Grid { x: number; z: number; step: number; w: number; h: number }
/** Chaque point de la grille dans le polygone. */
export function fill(points: readonly Vec2[], g: Grid, put: (o: number) => void): void {
  const n = points.length, b = boxOf(points), xs: number[] = [];
  for (let j = Math.max(0, Math.ceil((b.z0 - g.z) / g.step)); j <= Math.min(g.h - 1, Math.floor((b.z1 - g.z) / g.step)); j++) {
    const z = g.z + j * g.step;
    xs.length = 0;
    for (let i = 0; i < n; i++) {
      const p = points[i], q = points[(i + 1) % n];
      if (p.z > z !== q.z > z) xs.push(p.x + ((q.x - p.x) * (z - p.z)) / (q.z - p.z));
    }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) for (let i = Math.max(0, Math.ceil((xs[k] - g.x) / g.step)); i <= Math.min(g.w - 1, Math.floor((xs[k + 1] - g.x) / g.step)); i++) put(j * g.w + i);
  }
}
/** Distance au trait `points`, pour les points de la grille à moins de `reach` mètres. `closed` : le dernier rejoint le premier. */
export function near(points: readonly Vec2[], closed: boolean, g: Grid, reach: number, put: (o: number, gap: number) => void): void {
  for (let k = closed ? 0 : 1; k < points.length; k++) {
    const a = points[(k + points.length - 1) % points.length], b = points[k], dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1e-9;
    const i0 = Math.max(0, Math.ceil((Math.min(a.x, b.x) - reach - g.x) / g.step)), i1 = Math.min(g.w - 1, Math.floor((Math.max(a.x, b.x) + reach - g.x) / g.step));
    const j0 = Math.max(0, Math.ceil((Math.min(a.z, b.z) - reach - g.z) / g.step)), j1 = Math.min(g.h - 1, Math.floor((Math.max(a.z, b.z) + reach - g.z) / g.step));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const px = g.x + i * g.step - a.x, pz = g.z + j * g.step - a.z, k = (px * dx + pz * dz) / l2, t = k < 0 ? 0 : k > 1 ? 1 : k, u = px - dx * t, v = pz - dz * t, d2 = u * u + v * v;
      if (d2 < reach * reach) put(j * g.w + i, Math.sqrt(d2));
    }
  }
}
/** Comme `near` sur un contour fermé, pour un grand rayon : la plus courte distance au carré est gardée dans `out`. */
function nearest(points: readonly Vec2[], g: Grid, reach: number, out: Float32Array): void {
  for (let k = 0; k < points.length; k++) {
    const a = points[(k + points.length - 1) % points.length], b = points[k], dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1e-9, ux = (dx * g.step) / l2;
    const i0 = Math.max(0, Math.ceil((Math.min(a.x, b.x) - reach - g.x) / g.step)), i1 = Math.min(g.w - 1, Math.floor((Math.max(a.x, b.x) + reach - g.x) / g.step));
    const j0 = Math.max(0, Math.ceil((Math.min(a.z, b.z) - reach - g.z) / g.step)), j1 = Math.min(g.h - 1, Math.floor((Math.max(a.z, b.z) + reach - g.z) / g.step)), x0 = g.x + i0 * g.step - a.x;
    for (let j = j0; j <= j1; j++) {
      const pz = g.z + j * g.step - a.z;
      for (let i = i0, o = j * g.w + i0, px = x0, k = (x0 * dx + pz * dz) / l2; i <= i1; i++, o++, px += g.step, k += ux) {
        const t = k < 0 ? 0 : k > 1 ? 1 : k, u = px - dx * t, v = pz - dz * t, d2 = u * u + v * v;
        if (d2 < out[o]) out[o] = d2;
      }
    }
  }
}
/** Coins adoucis : la nature n'a pas d'angle. */
export function rounded(points: readonly Vec2[], times = 2, cut = 0.25): Vec2[] {
  let list = [...points];
  for (let n = 0; n < times; n++) list = list.flatMap((p, i) => {
    const q = list[(i + 1) % list.length], mix = (k: number): Vec2 => ({ x: p.x + (q.x - p.x) * k, z: p.z + (q.z - p.z) * k });
    return [mix(cut), mix(1 - cut)];
  });
  return list;
}

/** Le bord de ce terrain est-il tracé au cordeau ? */
const RULED = new Set<TerrainKind>(['place', 'quai', 'parking', 'sport']);
/** À quatre coins, c'est le sol d'une parcelle : il suit ses clôtures. */
const PLOT = new Set<TerrainKind>(['jardin', 'friche']);

/** Pas des textures, et distance à l'eau gardée au plus, en mètres. */
const FINE = 2, COARSE = 4, FAR = 120;
/** Un sol dur plus près de l'eau que cela est un quai, en mètres. */
const QUAY = 5;
/** Le pays continue hors de la carte : tout ce que la caméra peut voir depuis le bord. */
const PAD = MARGIN + 6;
/** À l'est de cette abscisse, une côte sans plage ni quai est une falaise : la côte sauvage (docs/GDD-GRANDE-CARTE.md, partie 0). */
const WILD_COAST = 640;

export class Land {
  readonly shores: Shore[];
  /** `size` : deux fois l'aire. Là où plusieurs se recouvrent, le plus petit l'emporte. */
  readonly terrains: (Terrain & { box: Box; /** Contour dessiné. */ edge: Vec2[]; size: number })[];
  /** Distance à la rive, en mètres : positive dans l'eau. */
  readonly shore: DataTexture;
  /** r : campagne, g : bois, b : 0 falaise, 0,5 berge, 0,62 étang, 1 plage, a : rive bâtie. */
  readonly look: DataTexture;
  /** r : 0 terre nue, 0,5 prairie, 1 lande ; g : tondu ; b et a : deux grands hasards, sans répétition sur toute la carte. */
  readonly biome: DataTexture;
  /** Champs : r : sens des rangs, g : culture, b : 1 dans un champ. */
  readonly plots: DataTexture;
  readonly rect = new Vector4();
  /** Pour `LAND_GLSL` et `soil.ts`. */
  readonly uniforms: Record<string, IUniform>;
  /** Étangs et bassins : une eau fermée, loin des bords de la carte. */
  readonly ponds: { points: readonly Vec2[]; box: Box }[];
  private gap: Float32Array;
  private grid: Grid;
  private coarse: Grid;
  private wide: Float32Array[];
  private crops: Uint8Array;

  constructor(private map: MapDef) {
    const x0 = map.x0 - PAD, z0 = map.z0 - PAD, width = map.width + PAD * 2, depth = map.depth + PAD * 2, X1 = map.x0 + map.width, Z1 = map.z0 + map.depth;
    /** Un tracé qui touche le bord de la carte continue dehors. */
    const beyond = (list: readonly Vec2[], by: number, slack = 3): Vec2[] => list.map((p) => ({ x: p.x <= map.x0 + slack ? map.x0 - by : p.x >= X1 - slack ? X1 + by : p.x, z: p.z <= map.z0 + slack ? map.z0 - by : p.z >= Z1 - slack ? Z1 + by : p.z }));
    this.shores = listOf<Shore>('SHORES');
    if (!this.shores.length) this.shores = map.water.map((r, i) => {
      const x1 = r.cx + r.w, z1 = r.cz + r.d;
      return { id: `eau_${i}`, name: '', points: [{ x: r.cx, z: r.cz }, { x: x1, z: r.cz }, { x: x1, z: z1 }, { x: r.cx, z: z1 }] };
    });
    this.terrains = listOf<Terrain>('TERRAINS').map((t) => { const edge = RULED.has(t.kind) || (PLOT.has(t.kind) && t.points.length <= 4) ? t.points : t.kind === 'champ' ? rounded(beyond(t.points, 90), 2, 0.1) : rounded(beyond(t.points, 90)); return { ...t, edge, box: boxOf(edge), size: Math.abs(t.points.reduce((n, a, i) => { const b = t.points[(i + 1) % t.points.length]; return n + a.x * b.z - b.x * a.z; }, 0)) }; });
    this.rect.set(x0, z0, 1 / width, 1 / depth);

    // --- Rive ---
    const W = Math.round(width / FINE), D = Math.round(depth / FINE), g: Grid = (this.grid = { x: x0 + FINE / 2, z: z0 + FINE / 2, step: FINE, w: W, h: D }), gap = (this.gap = new Float32Array(W * D).fill(FAR)), wet = new Uint8Array(W * D);
    const own = new Float32Array(W * D), into = new Uint8Array(W * D);
    for (const s of this.shores) {
      // Le bord de la carte n'est pas une rive : l'eau continue dehors.
      const points = beyond(s.points, PAD + FAR + 40, 1);
      // Plus loin que `FAR`, cette rive ne change rien : une mare ne lit que ses environs.
      const b = boxOf(points), i0 = Math.max(0, Math.floor((b.x0 - FAR - g.x) / FINE)), i1 = Math.min(W - 1, Math.ceil((b.x1 + FAR - g.x) / FINE)), j0 = Math.max(0, Math.floor((b.z0 - FAR - g.z) / FINE)), j1 = Math.min(D - 1, Math.ceil((b.z1 + FAR - g.z) / FINE));
      for (let j = j0; j <= j1; j++) { own.fill(FAR * FAR, j * W + i0, j * W + i1 + 1); into.fill(0, j * W + i0, j * W + i1 + 1); }
      nearest(points, g, FAR, own);
      fill(points, g, (o) => { into[o] = 1; });
      // Deux eaux qui se rejoignent n'ont pas de rive entre elles. Hors de portée de celle-ci, rien ne change.
      for (let j = j0; j <= j1; j++) for (let o = j * W + i0; o <= j * W + i1; o++) {
        if (own[o] === FAR * FAR && !into[o]) continue;
        const d = Math.sqrt(own[o]), a = wet[o] ? gap[o] : -gap[o], b = into[o] ? d : -d, m = a > b ? a : b;
        wet[o] = m > 0 ? 1 : 0; gap[o] = m < 0 ? -m : m;
      }
    }
    for (let o = 0; o < gap.length; o++) if (!wet[o]) gap[o] = -gap[o];
    // Une chaussée au-dessus de l'eau : l'eau s'arrête à ses bords, et sa rive est un mur.
    const built = new Float32Array(W * D);
    for (const s of map.laid.streets) {
      if (s.pont) continue;
      const half = Math.max(-s.curb[0] + s.walk[0] + s.verge[0], s.curb[1] + s.walk[1] + s.verge[1]) + 0.7;
      if (!s.path.some((p) => this.depthAt(p.x, p.z) > -14)) continue;
      near(s.path, false, g, half + 12, (o, d) => { gap[o] = Math.min(gap[o], d - half); built[o] = Math.max(built[o], 1 - Math.max(0, d - half - 2) / 10); });
    }
    this.shore = texture(half(gap), W, D, RedFormat, HalfFloatType, true);

    // --- Ville, bois, plages ---
    const w = Math.round(width / COARSE), d = Math.round(depth / COARSE), c: Grid = (this.coarse = { x: x0 + COARSE / 2, z: z0 + COARSE / 2, step: COARSE, w, h: d }), n = w * d;
    const town = new Float32Array(n), wood = new Float32Array(n), beach = new Float32Array(n), wall = new Float32Array(n), pond = new Float32Array(n);
    this.ponds = this.shores.map(({ points }) => ({ points, box: boxOf(points) })).filter(({ box: b }) => b.x0 > map.x0 && b.z0 > map.z0 && b.x1 < X1 && b.z1 < Z1 && Math.max(b.x1 - b.x0, b.z1 - b.z0) < 150);
    for (const p of this.ponds) { fill(p.points, c, (o) => { pond[o] = 1; }); near(p.points, true, c, 13, (o) => { pond[o] = 1; }); }
    for (const q of map.districts) fill(q.contour ?? q.rects.flatMap((r) => [{ x: r.cx, z: r.cz }, { x: r.cx + r.w, z: r.cz }, { x: r.cx + r.w, z: r.cz + r.d }, { x: r.cx, z: r.cz + r.d }]), c, (o) => { town[o] = 1; });
    const { origin: old } = map;
    fill([{ x: old.cx, z: old.cz }, { x: old.cx + old.w, z: old.cz }, { x: old.cx + old.w, z: old.cz + old.d }, { x: old.cx, z: old.cz + old.d }], { ...c }, (o) => { town[o] = 1; });
    for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) {
      const x = c.x + i * COARSE, z = c.z + j * COARSE, o = j * w + i;
      wall[o] = built[Math.min(D - 1, j * 2) * W + Math.min(W - 1, i * 2)];
      if (x > old.cx - 6 && x < old.cx + old.w + 6 && z > old.cz && z < old.cz + old.d + 40) wall[o] = 1;
    }
    for (const t of this.terrains) {
      if (t.kind === 'bois') fill(t.edge, c, (o) => { wood[o] = 1; });
      else if (t.kind === 'plage') { fill(t.edge, c, (o) => { beach[o] = 1; }); near(t.edge, true, c, 22, (o) => { beach[o] = 1; }); }
      else if (t.kind === 'quai' || t.kind === 'place') {
        const touch = this.touch(t.edge);
        // En haut d'une falaise, une cour reste une cour : un mur de quai y remonterait l'eau de 5 m, et percerait un trou dans la roche.
        if (t.box.x1 > WILD_COAST && t.box.z1 > -400 && (t.kind === 'place' || touch < 1 / 3)) continue;
        fill(t.edge, c, (o) => { wall[o] = 1; });
        // Une cour en retrait laisse à la rive sa berge ou son sable : seul un sol dur au bord de l'eau y fait un mur.
        if (!touch) continue;
        // Un ponton d'étang n'a de mur que sous lui.
        const jetty = t.kind === 'quai' && this.ponds.some((p) => overlaps(p.box, t.box)) && Math.max(t.box.x1 - t.box.x0, t.box.z1 - t.box.z0) < 30;
        near(t.edge, true, c, jetty ? 5 : t.kind === 'quai' ? 26 : 10, (o) => { wall[o] = 1; });
      }
      if (t.kind === 'parc' || t.kind === 'jardin' || t.kind === 'sport') fill(t.edge, c, (o) => { town[o] = 1; });
    }
    // Dehors, la forêt se referme (`wild.ts`) : sous-bois.
    for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) { const x = c.x + i * COARSE, z = c.z + j * COARSE; if (Math.max(map.x0 - x, x - X1, map.z0 - z, z - Z1) > 6) wood[j * w + i] = 1; }
    soften(town, w, d, 5); soften(wood, w, d, 1); soften(beach, w, d, 2); soften(wall, w, d, 1); soften(pond, w, d, 1);
    const look = new Uint8Array(n * 4);
    for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) {
      const o = j * w + i, x = c.x + i * COARSE, cliff = Math.max(0, Math.min(1, (x - WILD_COAST) / 60)) * (1 - Math.min(1, beach[o] * 2)) * (1 - wall[o]) * (c.z + j * COARSE > -400 ? 1 : 0);
      look[o * 4] = 255 * (1 - town[o]); look[o * 4 + 1] = 255 * wood[o]; look[o * 4 + 2] = 255 * (0.5 + Math.max(0.5 * Math.min(1, beach[o] * 1.4), 0.12 * pond[o]) - 0.5 * cliff); look[o * 4 + 3] = 255 * wall[o];
    }
    this.look = texture(look, w, d, RGBAFormat, UnsignedByteType, true);
    this.wide = [town, wood, wall];

    // --- Matières du paysage ---
    const mix = new Uint8Array(n * 4), base = new Float32Array(n).fill(0.5), mown = new Float32Array(n), hazard = [octaves(31), octaves(77)];
    for (const t of this.terrains) {
      const v = t.kind === 'colline' ? 1 : t.kind === 'marais' ? 0.8 : t.kind === 'friche' || t.kind === 'carriere' ? 0 : null;
      if (v !== null) fill(t.edge, c, (o) => { base[o] = v; });
      if (t.kind === 'parc' || t.kind === 'jardin' || t.kind === 'sport') fill(t.edge, c, (o) => { mown[o] = 1; });
      // Autour d'un parking, d'une friche ou d'un dépôt : l'herbe est usée.
      if (t.kind === 'parking' || t.kind === 'friche') near(t.edge, true, c, 16, (o, g) => { base[o] = Math.min(base[o], 0.12 + (g / 16) * 0.38); });
    }
    // La côte sauvage : lande rase, en montant vers le phare.
    for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) { const o = j * w + i, x = c.x + i * COARSE, z = c.z + j * COARSE; if (z > -420 && x > WILD_COAST) base[o] = Math.max(base[o], 0.5 + 0.5 * Math.min(1, (x - WILD_COAST) / 120) * Math.min(1, (z + 420) / 90) * (1 - town[o])); }
    soften(base, w, d, 3); soften(mown, w, d, 1);
    for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) { const o = j * w + i, x = c.x + i * COARSE, z = c.z + j * COARSE; mix.set([base[o] * 255, mown[o] * 255, hazard[0](x, z) * 255, hazard[1](x, z) * 255], o * 4); }
    this.biome = texture(mix, w, d, RGBAFormat, UnsignedByteType, true);

    // --- Champs ---
    const plots = (this.crops = new Uint8Array(W * D * 4));
    this.terrains.forEach((t, k) => {
      if (t.kind !== 'champ') return;
      const rand = seeded(k * 131 + 17), a = ruling(t.points), crop = Math.floor(rand() * 250) + 2;
      const put = (o: number) => { plots[o * 4] = Math.round((((a % Math.PI) + Math.PI) % Math.PI) / Math.PI * 255) % 255; plots[o * 4 + 1] = crop; plots[o * 4 + 2] = 255; };
      near(t.edge, true, g, 5, (o) => { if (!plots[o * 4 + 2]) put(o); });
      fill(t.edge, g, put);
    });
    this.plots = texture(plots, W, D, RGBAFormat, UnsignedByteType, false);
    this.uniforms = { uShore: { value: this.shore }, uLook: { value: this.look }, uPlots: { value: this.plots }, uBiome: { value: this.biome }, uLand: { value: this.rect } };
  }

  /** Part de ce contour à moins de `QUAY` mètres de l'eau, de 0 à 1. */
  private touch(edge: readonly Vec2[]): number {
    let near = 0, all = 0;
    edge.forEach((a, i) => {
      const b = edge[(i + 1) % edge.length], n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 2));
      for (let k = 0; k < n; k++, all++) if (this.depthAt(a.x + ((b.x - a.x) * k) / n, a.z + ((b.z - a.z) * k) / n) > -QUAY) near++;
    });
    return near / all;
  }
  /** Profondeur dans l'eau, négative à terre, plafonnée à 40 m. */
  depthAt(x: number, z: number): number {
    const { grid: g, gap } = this, u = Math.max(0, Math.min(g.w - 1.001, (x - g.x) / g.step)), v = Math.max(0, Math.min(g.h - 1.001, (z - g.z) / g.step)), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, o = j * g.w + i;
    return (gap[o] * (1 - a) + gap[o + 1] * a) * (1 - b) + (gap[o + g.w] * (1 - a) + gap[o + g.w + 1] * a) * b;
  }
  field(x: number, z: number): boolean {
    const { grid: g } = this, i = Math.round((x - g.x) / g.step), j = Math.round((z - g.z) / g.step);
    return i >= 0 && j >= 0 && i < g.w && j < g.h && this.crops[(j * g.w + i) * 4 + 2] > 0;
  }
  /** Ville, bois, rive bâtie, de 0 à 1. */
  lookAt(x: number, z: number): { town: number; wood: number; wall: number } {
    const { coarse: g, wide } = this, o = Math.max(0, Math.min(g.h - 1, Math.round((z - g.z) / g.step))) * g.w + Math.max(0, Math.min(g.w - 1, Math.round((x - g.x) / g.step)));
    return { town: wide[0][o], wood: wide[1][o], wall: wide[2][o] };
  }
  /** De l'eau à moins de `rx` et `rz` mètres de ce point ? */
  waterNear(x: number, z: number, reach: number): boolean {
    for (let v = -reach; v <= reach; v += 12) for (let u = -reach; u <= reach; u += 12) if (this.depthAt(x + u, z + v) > -8) return true;
    return false;
  }
  /** `whole` en carreaux : à sec, au bord de l'eau, ou couvert d'eau. Un carreau du bord est dans `edge` et dans `wet`. */
  tiles(whole: CellRect): { dry: CellRect[]; edge: CellRect[]; wet: CellRect[] } {
    const T = 20, out = { dry: [] as CellRect[], edge: [] as CellRect[], wet: [] as CellRect[] }, open: Record<string, CellRect | null> = { dry: null, edge: null, wet: null };
    const put = (k: 'dry' | 'edge' | 'wet', r: CellRect | null) => {
      const last = open[k];
      if (r && last) last.w = r.cx + r.w - last.cx; else if (r) out[k].push((open[k] = r)); else open[k] = null;
    };
    for (let cz = whole.cz; cz < whole.cz + whole.d; cz += T) {
      const d = Math.min(T, whole.cz + whole.d - cz);
      for (const k of ['dry', 'edge', 'wet'] as const) put(k, null);
      for (let cx = whole.cx; cx < whole.cx + whole.w; cx += T) {
        const w = Math.min(T, whole.cx + whole.w - cx);
        let lo = FAR, hi = -FAR;
        for (let v = 0; v <= 4; v++) for (let u = 0; u <= 4; u++) { const g = this.depthAt(cx + (u * w) / 4, cz + (v * d) / 4); lo = Math.min(lo, g); hi = Math.max(hi, g); }
        const rect = () => ({ cx, cz, w, d });
        put('dry', hi < -8 ? rect() : null); put('edge', hi >= -8 && lo < 8 ? rect() : null); put('wet', hi >= -8 ? rect() : null);
      }
    }
    return out;
  }
  dispose(): void { this.shore.dispose(); this.look.dispose(); this.plots.dispose(); this.biome.dispose(); }
}

/** Hasard lisse de 0 à 1, à quatre tailles : 230, 95, 41 et 18 m. */
function octaves(seed: number): (x: number, z: number) => number {
  const N = 128, layers = [[230, 1], [95, 0.7], [41, 0.45], [18, 0.3]].map(([size, gain], k) => ({ size, gain, grid: Float32Array.from({ length: N * N }, seeded(seed * 13 + k)) }));
  return (x, z) => {
    let sum = 0, all = 0;
    for (const { size, gain, grid } of layers) {
      const u = x / size + 40.3, v = z / size + 40.7, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, s = a * a * (3 - 2 * a), t = b * b * (3 - 2 * b), g = (p: number, q: number) => grid[((j + q) & 127) * N + ((i + p) & 127)];
      sum += gain * ((g(0, 0) * (1 - s) + g(1, 0) * s) * (1 - t) + (g(0, 1) * (1 - s) + g(1, 1) * s) * t); all += gain;
    }
    return Math.max(0, Math.min(1, (sum / all - 0.5) * 1.8 + 0.5));
  };
}
/** Sens du plus long côté : les rangs d'un champ le suivent. */
export function ruling(points: readonly Vec2[]): number {
  let best = 0, angle = 0;
  points.forEach((p, i) => { const q = points[(i + 1) % points.length], l = Math.hypot(q.x - p.x, q.z - p.z); if (l > best) { best = l; angle = Math.atan2(q.z - p.z, q.x - p.x); } });
  return angle;
}
/** Moyennes de proche en proche, `times` fois dans chaque sens. */
function soften(f: Float32Array, w: number, h: number, times: number): void {
  const temp = new Float32Array(f.length);
  for (let n = 0; n < times; n++) for (const step of [1, w]) {
    for (let j = 0, o = 0; j < h; j++) for (let i = 0; i < w; i++, o++) {
      const k = step === 1 ? i : j, m = step === 1 ? w : h;
      temp[o] = f[o] * 0.5 + ((k ? f[o - step] : f[o]) + (k < m - 1 ? f[o + step] : f[o])) * 0.25;
    }
    f.set(temp);
  }
}
function half(f: Float32Array): Uint16Array {
  const out = new Uint16Array(f.length);
  for (let o = 0; o < f.length; o++) out[o] = o && f[o] === f[o - 1] ? out[o - 1] : DataUtils.toHalfFloat(f[o]);
  return out;
}
function texture(data: Uint8Array | Uint16Array, w: number, h: number, format: ConstructorParameters<typeof DataTexture>[3], type: ConstructorParameters<typeof DataTexture>[4], smooth: boolean): DataTexture {
  const t = new DataTexture(data as Uint8Array<ArrayBuffer>, w, h, format, type);
  t.magFilter = t.minFilter = smooth ? LinearFilter : NearestFilter;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}

/** L'eau d'un étang est à tant de mètres sous le sol. */
export const POND_DROP = 0.5;
/** À placer après COMMON_GLSL. Lectures communes au sol et à l'eau. */
export const LAND_GLSL = /* glsl */ `
uniform sampler2D uShore, uLook, uBiome; uniform vec4 uLand;
vec2 landUv(vec2 p) { return clamp((p - uLand.xy) * uLand.zw, .0004, .9996); }
vec4 biomeAt(vec2 p) { return texture2D(uBiome, landUv(p)); }
vec4 lookAt(vec2 p) { return texture2D(uLook, landUv(p)); }
/** Bord d'étang ou de bassin : berge basse et douce. */
float pondAt(vec4 look) { return smoothstep(.53, .59, look.b) * smoothstep(.74, .66, look.b) * (1. - smoothstep(.3, .6, look.a)); }
/** Distance à la rive, positive dans l'eau. Une rive naturelle ondule, un étang à peine, un quai pas du tout. */
float depthAt(vec2 p, vec4 look) {
  float d = texture2D(uShore, landUv(p)).r;
  if (d < -4. || d > 4.) return d;
  float pond = pondAt(look);
  return d + (1. - smoothstep(.2, .6, look.a)) * ((texture2D(uNoise, p * .047).r - .5) * mix(3.2, 1.5, pond) + (texture2D(uNoise, p * .19).a - .5) * mix(1.1, .3, pond));
}
/** Niveau de l'eau sous le sol : 1,2 m, davantage au pied d'une falaise, presque à fleur dans un étang. */
float dropAt(vec4 look) { return mix(mix(6.5, 1.2, smoothstep(.12, .4, look.b)), ${POND_DROP}, pondAt(look)); }
`;
