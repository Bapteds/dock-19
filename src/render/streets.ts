/**
 * Chaussées, trottoirs et signalisation au sol, tracés d'après les largeurs et les voies de la carte. Aucune dalle, aucune largeur ici.
 * Une rue est un milieu (`path`) et des décalages : rien ne suppose qu'elle suive x ou z, ni que deux rues se croisent à angle droit.
 */
import { BufferAttribute, BufferGeometry } from 'three';
import { inContour } from '../core/query';
import { behind } from '../core/world';
import { onPlacement } from '../core/query';
import type { CellRect, Crosswalk, LaidJunction, Lane, Vec2 } from '../core/types';
import { chunkKey, type Piece } from './chunks';
import { SECTOR } from './sectors';
import { seeded } from './shared';

/** Décalages en mètres depuis `path`, positifs à droite de celui qui le suit. */
export interface StreetShape {
  id: string;
  /** Milieu de la bande, du début à la fin, prolongé hors de la carte s'il le faut. */
  path: Vec2[];
  /** Bords de la chaussée, stationnement compris : gauche, droite. */
  curb: [number, number];
  /** Largeur des trottoirs, gauche et droite. */
  walk: [number, number];
  /** Trottoir déjà posé par un modèle (bord du quai) : rien à tracer de ce côté. */
  bare: [boolean, boolean];
  lanes: { at: number; width: number; dir: 1 | -1 }[];
  parking: [number, number][];
  /** Tronçons entre deux lignes d'arrêt, en mètres depuis le début de `path` : là où l'on peint. */
  spans: [number, number][];
  /** Terre-plein, et ses morceaux, déjà coupés aux croisements et aux passages. */
  median: { edges: [number, number]; parts: [number, number][]; /** Séparateur en béton d'une autoroute, à la place de la bande plantée. */ rail?: boolean } | null;
  /** Voie du milieu, pour tourner. */
  turn: [number, number] | null;
  /** Autoroute : ses lignes traversent les échangeurs. */
  through?: [number, number];
  /** Rue en ligne : part de `path` où sa chaussée est à elle seule. Ses croisements sont dans `StreetPlan.knots`, rien à deviner. */
  laid?: [from: number, to: number];
  /** Autoroute : largeur des bandes d'arrêt, hors des voies. */
  shoulder?: [left: number, right: number];
}
/** Rencontre de deux rues : rayon du coin de trottoir, tiré de la carte. */
export type CornerRadius = (apex: Vec2, u: Vec2, v: Vec2) => number;
export interface StreetPlan {
  streets: StreetShape[];
  lanes: Lane[];
  crosswalks: Crosswalk[];
  /** Croisements à feux : ligne d'arrêt pleine. Les autres ont une ligne de priorité. */
  lights: ReadonlySet<number>;
  radius: CornerRadius;
  /** Croisements des rues en ligne : leur tour, leurs coins et leur îlot sont déjà calculés. */
  knots: readonly LaidJunction[];
  /** Voies prioritaires : aucune ligne à leur bout. */
  calm: ReadonlySet<number>;
  /** Places de parking hors chaussée. `d` : sens de la voiture ; `lead` : accès jusqu'au trottoir. `paved` : déjà sur du béton. */
  bays: { at: Vec2; d: Vec2; long: number; wide: number; paved: boolean; lead: { to: Vec2; wide: number } | null }[];
  /** Trottoirs ouverts par un chantier : bande rebouchée en enrobé, cernée de jaune. */
  works: { from: Vec2; to: Vec2; wide: number }[];
  /** Croisements. `medal` : un rond de pavés à plat au milieu, réservé aux plus grands. */
  crossings: { junction: number; rect: CellRect; medal: boolean; /** Échangeur d'autoroute : aucune ligne de guidage. */ plain?: boolean }[];
  /** Chaussée, et rien d'autre. */
  asphalt: (p: Vec2) => boolean;
}

/** Rangs dans tools/blender/lib/palette.json. */
export const INK = {
  gris_nuit: 1, bitume: 2, gris_fonce: 3, gris: 4, beton: 8, beton_clair: 9, trottoir: 10, bordure: 11, marquage: 12, metal_fonce: 25, jaune: 35, vert: 36, vert_fonce: 37, feuillage: 38,
} as const;
type Ink = keyof typeof INK;

/** Hauteurs. Chaque couche passe au-dessus de la précédente : aucune surface confondue. */
const Y = { road: 0, stain: 0.004, patch: 0.0055, gutter: 0.007, medal: 0.0085, paint: 0.01, walk: 0.05, tactile: 0.054, curb: 0.13, plant: 0.05 };
const CURB = 0.2, GUTTER = 0.26, LINE = 0.14;
/** Longueur d'un morceau de bande : assez court pour le tri par blocs. */
const STEP = 16;

interface Bucket { pos: number[]; uv: number[]; obj: number[]; index: number[] }

const sub = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, z: a.z - b.z });
const add = (a: Vec2, b: Vec2, k = 1): Vec2 => ({ x: a.x + b.x * k, z: a.z + b.z * k });
const unit = (a: Vec2): Vec2 => { const n = Math.hypot(a.x, a.z) || 1; return { x: a.x / n, z: a.z / n }; };
const right = (d: Vec2): Vec2 => ({ x: -d.z, z: d.x });
const dot = (a: Vec2, b: Vec2): number => a.x * b.x + a.z * b.z;
const cross = (a: Vec2, b: Vec2): number => a.x * b.z - a.z * b.x;

/** Milieu d'une rue, lu à la distance voulue. */
class Path {
  readonly at: number[] = [0];
  readonly length: number;
  constructor(readonly points: Vec2[]) {
    for (let i = 1; i < points.length; i++) this.at.push(this.at[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z));
    this.length = this.at[this.at.length - 1];
  }
  private piece(s: number): number {
    let a = 1, b = this.points.length - 1;
    while (a < b) { const m = (a + b) >> 1; if (s > this.at[m]) a = m + 1; else b = m; }
    return a;
  }
  /** Part utile d'une longue rue pour le morceau dessiné : `cuts` saute le reste. */
  near: Span = [-Infinity, Infinity];
  dir(s: number): Vec2 {
    const i = this.piece(s);
    return unit(sub(this.points[i], this.points[i - 1]));
  }
  /** Point à la distance `s`, décalé de `off` vers la droite. */
  point(s: number, off = 0): Vec2 {
    const i = this.piece(s), d = unit(sub(this.points[i], this.points[i - 1]));
    return add(add(this.points[i - 1], d, s - this.at[i - 1]), right(d), off);
  }
  /** Distances où couper un morceau : ses bouts, ses coudes, et un point tous les `STEP`. */
  cuts(from: number, to: number): number[] {
    let list = [from, ...this.at.filter((a) => a > from + 0.01 && a < to - 0.01), to];
    // Les coupes restent les mêmes d'un morceau à l'autre : on n'enlève que des bouts entiers.
    const first = list.findLastIndex((a) => a <= this.near[0]), last = list.findIndex((a) => a >= this.near[1]);
    list = list.slice(Math.max(0, first), last < 0 ? undefined : last + 1);
    if (list.length < 2) return [];
    return list.flatMap((a, i) => {
      if (!i) return [a];
      const p = list[i - 1], n = Math.max(1, Math.ceil((a - p) / STEP));
      return Array.from({ length: n }, (_, k) => p + ((a - p) * (k + 1)) / n);
    });
  }
  /** Distance le long de la rue et écart sur le côté d'un point. */
  locate(p: Vec2): { s: number; off: number; gap: number } {
    let best = { s: 0, off: 0, gap: Infinity };
    for (let i = 1; i < this.points.length; i++) {
      const a = this.points[i - 1], d = unit(sub(this.points[i], a)), v = sub(p, a), len = this.at[i] - this.at[i - 1];
      const t = dot(v, d), k = Math.min(len, Math.max(0, t)), gap = Math.hypot(p.x - a.x - d.x * k, p.z - a.z - d.z * k);
      if (gap < best.gap) best = { s: this.at[i - 1] + t, off: dot(v, right(d)), gap };
    }
    return best;
  }
}

/** Accumule des surfaces à plat, réparties par blocs. */
export class Pen {
  private buckets = new Map<string, Bucket>();
  private readonly lost: Bucket = { pos: [], uv: [], obj: [], index: [] };
  /** `only` : ce qui a son milieu ailleurs n'est pas gardé, le morceau voisin le dessine. */
  constructor(private only: CellRect | null = null) {}
  private bucket(p: Vec2): Bucket {
    const { only: r, lost } = this;
    if (r && (p.x < r.cx || p.z < r.cz || p.x >= r.cx + r.w || p.z >= r.cz + r.d)) { lost.pos.length = lost.uv.length = lost.obj.length = lost.index.length = 0; return lost; }
    const key = chunkKey(p.x, p.z);
    let b = this.buckets.get(key);
    if (!b) this.buckets.set(key, (b = { pos: [], uv: [], obj: [], index: [] }));
    return b;
  }
  private push(b: Bucket, p: Vec2, y: number, ink: number, slab: number): number {
    b.pos.push(p.x, y, p.z); b.uv.push(((ink % 8) + 0.5) / 8, (Math.floor(ink / 8) + 0.5) / 8); b.obj.push(slab);
    return b.pos.length / 3 - 1;
  }
  /** Éventail depuis le premier point, face vers le haut quel que soit le sens des points. */
  fan(points: Vec2[], y: number, ink: Ink, slab = 0): void {
    if (points.length < 3) return;
    const mid = points.reduce((a, p) => add(a, p, 1 / points.length), { x: 0, z: 0 }), b = this.bucket(mid);
    let area = 0;
    for (let i = 1; i < points.length - 1; i++) area += cross(sub(points[i], points[0]), sub(points[i + 1], points[0]));
    const ids = points.map((p) => this.push(b, p, y, INK[ink], slab));
    for (let i = 1; i < ids.length - 1; i++) b.index.push(ids[0], ...(area > 0 ? [ids[i + 1], ids[i]] : [ids[i], ids[i + 1]]));
  }
  /** Bande entre deux lignes de même longueur. `y1` : hauteur de la seconde, pour une bordure. */
  ribbon(a: Vec2[], b: Vec2[], y: number, ink: Ink, slab = 0, y1 = y): void {
    for (let i = 1; i < a.length; i++) {
      const q = [a[i - 1], a[i], b[i], b[i - 1]], ys = [y, y, y1, y1];
      const k = this.bucket({ x: (q[0].x + q[2].x) / 2, z: (q[0].z + q[2].z) / 2 });
      const ids = q.map((p, n) => this.push(k, p, ys[n], INK[ink], slab));
      const up = cross(sub(q[1], q[0]), sub(q[2], q[0])) + cross(sub(q[2], q[0]), sub(q[3], q[0])) < 0;
      k.index.push(...(up ? [ids[0], ids[1], ids[2], ids[0], ids[2], ids[3]] : [ids[0], ids[2], ids[1], ids[0], ids[3], ids[2]]));
    }
  }
  /** Rectangle tourné : `at` au milieu, `d` son grand axe. */
  bar(at: Vec2, d: Vec2, long: number, wide: number, y: number, ink: Ink): void {
    const n = right(d), c = (i: number, j: number) => add(add(at, d, (i * long) / 2), n, (j * wide) / 2);
    this.fan([c(-1, -1), c(1, -1), c(1, 1), c(-1, 1)], y, ink);
  }
  pieces(): Piece[] {
    return [...this.buckets.values()].map((b) => {
      const g = new BufferGeometry(), nor = new Float32Array(b.pos.length);
      for (let i = 1; i < nor.length; i += 3) nor[i] = 1;
      g.setAttribute('position', new BufferAttribute(new Float32Array(b.pos), 3));
      g.setAttribute('normal', new BufferAttribute(nor, 3));
      g.setAttribute('uv', new BufferAttribute(new Float32Array(b.uv), 2));
      g.setAttribute('aObj', new BufferAttribute(new Float32Array(b.obj), 1));
      g.setIndex(b.index);
      return { geometry: g, shadow: false };
    });
  }
}

interface Meeting { s: number; q: Street; qs: number; /** La rue croisée part-elle à gauche, à droite ? */ arms: [boolean, boolean] }
interface Street { shape: StreetShape; path: Path; meets: Meeting[] }
type Span = [from: number, to: number];

/** Bord d'un coin sans le petit crochet de ses bouts, là où il rejoint une rue courbe : il retournerait le trottoir sur la chaussée. */
function unhook(kerb: readonly Vec2[]): Vec2[] {
  const out = [...kerb], turned = (a: Vec2, b: Vec2, c: Vec2) => dot(unit(sub(b, a)), unit(sub(c, b))) < 0.3;
  while (out.length > 3 && turned(out[0], out[1], out[2])) out.splice(1, 1);
  while (out.length > 3 && turned(out[out.length - 3], out[out.length - 2], out[out.length - 1])) out.splice(-2, 1);
  return out;
}
/** Ce qui reste de `[from, to]` une fois les coupes retirées. */
function minus(from: number, to: number, cuts: Span[]): Span[] {
  const out: Span[] = [];
  let at = from;
  for (const [a, b] of [...cuts].sort((p, q) => p[0] - q[0])) {
    if (a > at) out.push([at, Math.min(a, to)]);
    at = Math.max(at, b);
    if (at >= to) break;
  }
  if (at < to) out.push([at, to]);
  return out.filter(([a, b]) => b - a > 0.05);
}

/** Bord extérieur d'une rue, trottoir compris. */
const outer = (s: StreetShape, side: 0 | 1): number => s.curb[side] + (side ? 1 : -1) * s.walk[side];

/** Où deux rues se croisent, prolongées d'une demi-bande pour celles qui s'arrêtent au bord de l'autre. */
function meetings(list: Street[]): void {
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const a = list[i], b = list[j];
    for (let m = 1; m < a.path.points.length; m++) for (let n = 1; n < b.path.points.length; n++) {
      const p = a.path.points[m - 1], r = sub(a.path.points[m], p), q = b.path.points[n - 1], t = sub(b.path.points[n], q), den = cross(r, t);
      if (Math.abs(den) < 1e-6) continue;
      const k = cross(sub(q, p), t) / den, l = cross(sub(q, p), r) / den, ra = Math.hypot(r.x, r.z), rb = Math.hypot(t.x, t.z);
      const reachA = Math.max(...b.shape.curb.map((_, side) => Math.abs(outer(b.shape, side as 0 | 1)))) + 0.6;
      const reachB = Math.max(...a.shape.curb.map((_, side) => Math.abs(outer(a.shape, side as 0 | 1)))) + 0.6;
      const slackA = [m === 1 ? reachA : 0, m === a.path.points.length - 1 ? reachA : 0], slackB = [n === 1 ? reachB : 0, n === b.path.points.length - 1 ? reachB : 0];
      if (k * ra < -slackA[0] || k * ra > ra + slackA[1] || l * rb < -slackB[0] || l * rb > rb + slackB[1]) continue;
      const sa = a.path.at[m - 1] + k * ra, sb = b.path.at[n - 1] + l * rb;
      const side = (own: Path, s: number, reach: number, flip: boolean): [boolean, boolean] => {
        const back = s > reach + 0.5, front = own.length - s > reach + 0.5;
        return flip ? [front, back] : [back, front];
      };
      // `cross > 0` : b part vers la droite de a.
      a.meets.push({ s: sa, q: b, qs: sb, arms: side(b.path, sb, reachB, den < 0) });
      b.meets.push({ s: sb, q: a, qs: sa, arms: side(a.path, sa, reachA, den > 0) });
    }
  }
}

/** Matière `aObj` des pavés, dessinés par le shader du sol. */
const PAVED = 3;
/** Rayon du rond de pavés des grands croisements. */
const MEDAL = 3.1;

const rectMid = (r: CellRect): Vec2 => ({ x: r.cx + r.w / 2, z: r.cz + r.d / 2 });
const inside = (p: Vec2, r: CellRect, by: number): boolean => p.x > r.cx - by && p.x < r.cx + r.w + by && p.z > r.cz - by && p.z < r.cz + r.d + by;

const circle = (at: Vec2, r: number): Vec2[] => Array.from({ length: 33 }, (_, i) => ({ x: at.x + Math.cos((i * Math.PI) / 16) * r, z: at.z + Math.sin((i * Math.PI) / 16) * r }));

/** Longueur de rue prise par un passage piéton, null s'il n'est pas sur sa chaussée. */
function spanOf({ path, shape }: Street, { rect: r, angle }: Pick<Crosswalk, 'rect' | 'angle'>): Span | null {
  if (angle !== undefined) {
    if (!shape.laid) return null;
    const at = path.locate({ x: r.cx + r.w / 2, z: r.cz + r.d / 2 }), d = path.dir(at.s);
    return at.gap > 1 + Math.abs(shape.curb[0] + shape.curb[1]) / 2 || Math.abs(d.x * Math.sin(angle) + d.z * Math.cos(angle)) < 0.99 ? null : [at.s - r.d / 2, at.s + r.d / 2];
  }
  if (shape.laid) return null;
  const mid = path.locate({ x: r.cx + r.w / 2, z: r.cz + r.d / 2 }), d = path.dir(mid.s), n = right(d);
  const along = (Math.abs(d.x) * r.w + Math.abs(d.z) * r.d) / 2, wide = (Math.abs(n.x) * r.w + Math.abs(n.z) * r.d) / 2;
  if (mid.s < -1 || mid.s > path.length + 1 || mid.off < shape.curb[0] || mid.off > shape.curb[1] || wide < 2 || wide * 2 < (shape.curb[1] - shape.curb[0]) * 0.6) return null;
  return [mid.s - along, mid.s + along];
}

/** Bout arrondi : points d'un demi-cercle aplati, du bord gauche au bord droit. */
function cap(path: Path, s: number, a: number, b: number, ahead: 1 | -1): Vec2[] {
  const mid = (a + b) / 2, half = (b - a) / 2;
  return Array.from({ length: 7 }, (_, i) => { const t = Math.PI * (i / 6); return path.point(s + ahead * Math.sin(t) * half, mid - Math.cos(t) * half); });
}

/** Autour d'un morceau, ce qu'il faut connaître pour le dessiner : un carrefour entier et ses coins. */
const REACH = 60;
interface Known { streets: Street[]; lanes: Lane[]; crosswalks: Crosswalk[]; crossings: StreetPlan['crossings'] }
/** Rues, voies et passages rangés une fois pour toutes par morceaux : `drawStreets` ne lit que ses voisins. */
export class StreetIndex {
  private cells = new Map<string, { streets: Set<number>; lanes: Set<number>; walks: Set<number>; crossings: Set<number> }>();
  constructor(readonly plan: StreetPlan) {
    const put = (kind: 'streets' | 'lanes' | 'walks' | 'crossings', i: number, points: readonly Vec2[], by: number) => {
      for (let k = 0; k < points.length; k++) {
        const a = points[Math.max(0, k - 1)], b = points[k];
        for (let x = Math.floor((Math.min(a.x, b.x) - by) / SECTOR); x <= Math.floor((Math.max(a.x, b.x) + by) / SECTOR); x++) for (let z = Math.floor((Math.min(a.z, b.z) - by) / SECTOR); z <= Math.floor((Math.max(a.z, b.z) + by) / SECTOR); z++) {
          const key = `${x},${z}`;
          let c = this.cells.get(key);
          if (!c) this.cells.set(key, (c = { streets: new Set(), lanes: new Set(), walks: new Set(), crossings: new Set() }));
          c[kind].add(i);
        }
      }
    };
    plan.streets.forEach((s, i) => put('streets', i, s.path, 0));
    plan.lanes.forEach((l, i) => put('lanes', i, l.points, 0));
    plan.crosswalks.forEach(({ rect: r }, i) => put('walks', i, [{ x: r.cx + r.w / 2, z: r.cz + r.d / 2 }], 0));
    plan.crossings.forEach(({ rect: r }, i) => put('crossings', i, [{ x: r.cx + r.w / 2, z: r.cz + r.d / 2 }], 0));
  }
  near(r: CellRect): Known {
    const got = { streets: new Set<number>(), lanes: new Set<number>(), walks: new Set<number>(), crossings: new Set<number>() }, { plan } = this;
    for (let x = Math.floor((r.cx - REACH) / SECTOR); x <= Math.floor((r.cx + r.w + REACH) / SECTOR); x++) for (let z = Math.floor((r.cz - REACH) / SECTOR); z <= Math.floor((r.cz + r.d + REACH) / SECTOR); z++) {
      const c = this.cells.get(`${x},${z}`);
      if (c) for (const k of ['streets', 'lanes', 'walks', 'crossings'] as const) for (const i of c[k]) got[k].add(i);
    }
    const list = <T>(from: readonly T[], ids: Set<number>) => [...ids].sort((a, b) => a - b).map((i) => from[i]);
    return {
      streets: list(plan.streets, got.streets).map((shape) => ({ shape, path: new Path(shape.path), meets: [] })), lanes: list(plan.lanes, got.lanes),
      crosswalks: list(plan.crosswalks, got.walks), crossings: list(plan.crossings, got.crossings),
    };
  }
}

/** Dessine ce morceau de la ville, rue par rue : une pause après chacune, à reprendre quand on a le temps. */
export function* drawStreets(index: StreetIndex, only: CellRect): Generator<void, Piece[]> {
  const { plan } = index, pen = new Pen(only), { streets, lanes: ways, crosswalks, crossings } = index.near(only);
  let rand = seeded(31);
  const seedOf = (id: string) => [...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 31);
  const beside = (p: Vec2, by: number) => p.x > only.cx - by && p.z > only.cz - by && p.x < only.cx + only.w + by && p.z < only.cz + only.d + by;
  meetings(streets.filter((s) => !s.shape.laid));
  for (const { path, shape } of streets) {
    if (!shape.laid) continue;
    let lo = Infinity, hi = -Infinity;
    path.points.forEach((p, i) => {
      if (!i) return;
      const q = path.points[i - 1];
      if (Math.max(p.x, q.x) < only.cx - 24 || Math.min(p.x, q.x) > only.cx + only.w + 24 || Math.max(p.z, q.z) < only.cz - 24 || Math.min(p.z, q.z) > only.cz + only.d + 24) return;
      lo = Math.min(lo, path.at[i - 1]); hi = Math.max(hi, path.at[i]);
    });
    path.near = [lo, hi];
  }
  if (streets.length) yield;

  const line = (p: Path, s: Span, off: number, wide: number, y: number, ink: Ink, slab = 0) => {
    const cuts = p.cuts(...s);
    if (cuts.length > 1) pen.ribbon(cuts.map((v) => p.point(v, off - wide / 2)), cuts.map((v) => p.point(v, off + wide / 2)), y, ink, slab);
  };
  /** Trace de pneu, effilée aux deux bouts. */
  const fade = (p: Path, [from, to]: Span, off: number, wide: number) => {
    const n = Math.max(4, Math.ceil((to - from) / 1.2)), at = Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
    const half = at.map((s) => (wide / 2) * Math.min(1, 0.15 + Math.min(s - from, to - s) / 2.5));
    pen.ribbon(at.map((s, i) => p.point(s, off - half[i])), at.map((s, i) => p.point(s, off + half[i])), Y.stain, 'gris_nuit');
  };
  const dashes = (p: Path, [from, to]: Span, off: number, wide: number, long: number, gap: number, ink: Ink = 'marquage') => {
    const n = Math.floor((to - from + gap) / (long + gap));
    if (n < 1) return;
    // Le motif est centré : jamais un tiret coupé au bout.
    const start = from + (to - from - n * long - (n - 1) * gap) / 2;
    for (let i = 0; i < n; i++) { const s = start + i * (long + gap) + long / 2; pen.bar(p.point(s, off), p.dir(s), long, wide, Y.paint, ink); }
  };

  for (const street of streets) {
    const { shape, path } = street, [left, side] = shape.curb;
    if (path.near[0] > path.near[1]) continue;
    // Le hasard ne dépend que de la rue : deux morceaux voisins dessinent la même.
    rand = seeded(seedOf(shape.id));
    // --- Chaussée, d'un bout à l'autre, croisements compris -------------------------------------
    const near = (end: number) => street.meets.filter((m) => Math.abs(m.s - end) < 0.1 + Math.max(Math.abs(outer(m.q.shape, 0)), Math.abs(outer(m.q.shape, 1))));
    // Une rue qui finit contre une autre va jusqu'à son milieu, jamais au-delà.
    const tail = near(0)[0], head = near(path.length)[0], from = shape.laid ? shape.laid[0] : tail ? tail.s : 0, to = shape.laid ? shape.laid[1] : head ? head.s : path.length;
    // Rue courbe : son bout n'est pas parallèle à celui du croisement. Les deux se recouvrent un peu, sinon le sol se voit entre eux.
    const lap = shape.laid ? 1.6 : 0;
    line(path, [Math.max(0, from - lap), Math.min(path.length, to + lap)], (left + side) / 2, side - left, Y.road, 'bitume');

    const walks = crosswalks.map((c) => spanOf(street, c)).filter((c): c is Span => !!c).map(([a, b]): Span => [a - 0.9, b + 0.9]);
    for (const s of shape.spans.flatMap(([a, b]) => minus(a, b, walks.filter((w) => w[1] > a + 1 && w[0] < b - 1)))) {
      if (s[1] - s[0] < 2) continue;
      // Traces de roues, une par passage de pneu.
      for (const l of shape.lanes) for (const k of [-1, 1]) line(path, s, l.at + k * 0.78, 0.5, Y.stain, 'gris_nuit');
      for (const [a, b] of shape.parking) {
        const kerb = Math.abs(a - left) < Math.abs(b - side) ? a : b, open = kerb === a ? b : a;
        line(path, s, (a + b) / 2, b - a, Y.stain, 'gris_nuit');
        line(path, s, open, LINE, Y.paint, 'marquage');
        const n = Math.max(1, Math.round((s[1] - s[0]) / 5.6)), step = (s[1] - s[0]) / n;
        for (let i = 0; i <= n; i++) { const at = Math.min(s[1] - 0.06, Math.max(s[0] + 0.06, s[0] + i * step)); pen.bar(path.point(at, (a + b) / 2), right(path.dir(at)), b - a, 0.1, Y.paint, 'marquage'); }
      }
      // Rive : une ligne fine le long du caniveau, sauf devant les places.
      for (const [edge, k] of [[left, 1], [side, -1]] as const) {
        if (shape.shoulder) { line(path, s, edge + k * 0.14, 0.26, Y.paint, 'marquage'); continue; }
        if (!shape.parking.some(([a, b]) => Math.abs(a - edge) < 0.3 || Math.abs(b - edge) < 0.3)) line(path, s, edge + k * (GUTTER + 0.16), 0.1, Y.paint, 'beton');
      }
      drawLines(shape, path, shape.through ?? s);
      // Reprises de bitume et plaques d'égout : jamais au même endroit d'une rue à l'autre.
      for (let at = s[0] + 5 + rand() * 14; at < s[1] - 4; at += 13 + rand() * 26) {
        const off = left + 1 + rand() * (side - left - 2), d = path.dir(at);
        if (shape.median && off > shape.median.edges[0] - 1 && off < shape.median.edges[1] + 1) continue;
        if (rand() < 0.45) disc(path.point(at, off), 0.4);
        else pen.bar(path.point(at, off), d, 1.4 + rand() * 3.4, 0.8 + rand() * 1.1, Y.stain + 0.002, rand() < 0.6 ? 'gris_nuit' : 'gris_fonce');
      }
    }
    for (const part of shape.median?.parts ?? []) (shape.median!.rail ? barrier : median)(path, part, shape.median!.edges);

    // --- Trottoirs, caniveaux et bordures, ouverts là où une rue part de ce côté ------------------
    for (const k of [0, 1] as const) {
      const sign = k ? 1 : -1, edge = shape.curb[k], wide = shape.walk[k];
      const holes: Span[] = [];
      for (const m of street.meets) {
        if (!m.arms[k]) continue;
        const corner = (which: 0 | 1) => cornerOf(plan, street, m, k, which);
        holes.push([m.s - corner(0).back, m.s + corner(1).back]);
      }
      const wing = shape.shoulder?.[k] ?? 0;
      for (const s of minus(Math.max(0, from - lap / 2), Math.min(path.length, to + lap / 2), holes)) {
        if (wing) { line(path, s, edge + (sign * wing) / 2, wing, Y.road, 'gris_fonce'); continue; }
        line(path, s, edge - (sign * GUTTER) / 2, GUTTER, Y.gutter, 'gris_fonce');
        if (wide && !shape.bare[k] && path.cuts(...s).length > 1) walkway(path.cuts(...s).map((v) => path.point(v, edge)), path.cuts(...s).map((v) => path.point(v, edge + sign * CURB)), path.cuts(...s).map((v) => path.point(v, edge + sign * wide)));
      }
    }
    yield;
  }

  // --- Croisements en ligne ---------------------------------------------------------------------
  for (const k of plan.knots) {
    if (!beside(k.center, 60)) continue;
    k.outline.forEach((p, i) => pen.fan([k.center, p, k.outline[(i + 1) % k.outline.length]], Y.road, 'bitume'));
    const corners = k.corners.map(({ kerb, walk }) => ({ kerb: unhook(kerb), walk }));
    for (const { kerb, walk: [a, b] } of corners) {
      pen.ribbon(kerb, behind(kerb, -GUTTER, -GUTTER), Y.gutter, 'gris_fonce');
      if (a && b) walkway(kerb, behind(kerb, CURB, CURB), behind(kerb, a, b));
    }
    for (const { kerb, walk: [a, b] } of corners) if (!a && !b) gore(kerb, k.outline);
    if (k.island) {
      const at = (r: number) => circle(k.center, r), r = k.island;
      pen.ribbon(at(r + GUTTER), at(r), Y.gutter, 'gris_fonce');
      pen.ribbon(at(r), at(r - 0.04), Y.road, 'bordure', 0, Y.curb);
      pen.ribbon(at(r - 0.04), at(r - 0.28), Y.curb, 'bordure');
      // Couronne de pavés que les longs véhicules peuvent mordre, puis la pelouse.
      pen.ribbon(at(r - 0.28), at(r - 1.7), Y.curb - 0.02, 'gris', PAVED);
      pen.fan(at(r - 1.7).slice(0, -1), Y.plant, 'vert_fonce', 2);
    }
    yield;
  }

  // --- Coins ------------------------------------------------------------------------------------
  const done = new Set<string>();
  for (const street of streets) for (const m of street.meets) for (const k of [0, 1] as const) for (const which of [0, 1] as const) {
    if (!m.arms[k]) continue;
    const c = cornerOf(plan, street, m, k, which), key = `${Math.round(c.apex.x * 4)},${Math.round(c.apex.z * 4)}`;
    if (!c.open || done.has(key)) continue;
    done.add(key);
    const arc = (r: number) => c.angles.map((a) => ({ x: c.center.x + Math.cos(a) * r, z: c.center.z + Math.sin(a) * r }));
    const edge = arc(c.r);
    pen.fan([c.apex, ...edge], Y.road, 'bitume');
    // Bouts droits jusqu'à la fin du carré du coin, quand l'arrondi est plus court que les trottoirs.
    const ends = (inset: number, body: Vec2[]) => [...(c.more > 0 ? [add(add(c.apex, c.u, c.reach), c.v, inset)] : []), ...body, ...(c.more > 0 ? [add(add(c.apex, c.v, c.reach), c.u, inset)] : [])];
    pen.ribbon(edge, arc(c.r + GUTTER), Y.gutter, 'gris_fonce');
    if (!c.wideU || !c.wideV) continue;
    if (c.r > Math.max(c.wideU, c.wideV) + 0.3) walkway(edge, arc(c.r - CURB), arc(c.r - (c.wideU + c.wideV) / 2));
    else {
      pen.fan([c.out, c.tipU, ...ends(0, edge), c.tipV], Y.walk, 'trottoir', 1);
      curb(ends(0, edge), ends(CURB, arc(c.r - Math.min(CURB, c.r * 0.6))));
    }
  }

  yield;
  for (const c of crossings) if (!c.plain && beside({ x: c.rect.cx + c.rect.w / 2, z: c.rect.cz + c.rect.d / 2 }, 40)) { heart(c); yield; }

  for (const { at, d, long, wide, paved, lead } of plan.bays) {
    if (!beside(at, 14)) continue;
    if (!paved) pen.bar(at, d, long + 0.3, wide + 0.3, Y.road, 'bitume');
    if (lead && !paved) { const v = sub(lead.to, at); pen.bar(add(at, v, 0.5), unit(v), Math.hypot(v.x, v.z), lead.wide, Y.road, 'bitume'); }
    for (const k of [-1, 1]) pen.bar(add(at, right(d), (k * wide) / 2), d, long, 0.1, Y.paint, paved ? 'jaune' : 'marquage');
    pen.bar(add(at, d, -long / 2), right(d), wide, 0.1, Y.paint, paved ? 'jaune' : 'marquage');
  }

  for (const { from, to, wide } of plan.works) {
    if (!beside(from, 80)) continue;
    const v = sub(to, from), long = Math.hypot(v.x, v.z), d = unit(v), at = add(from, v, 0.5);
    pen.bar(at, d, long, wide, Y.walk + 0.003, 'jaune');
    pen.bar(at, d, long - 0.24, wide - 0.24, Y.walk + 0.006, 'gris_nuit');
    for (let s = 1.6; s < long - 1; s += 3.4) pen.bar(add(from, d, s), d, 1.7, wide - 0.5, Y.walk + 0.009, 'gris_fonce');
  }

  for (const c of crosswalks) if (beside(rectMid(c.rect), 14)) zebra(c);
  yield;
  for (const lane of ways) if (beside(lane.points[lane.points.length - 1], 12)) if (lane.junction === null && lane.stopAt !== null && !plan.calm.has(lane.id)) stop(lane);
  return pen.pieces();

  /** Milieu d'un croisement : de la chaussée, avec ses traces, ses reprises et ses lignes de guidage. Rien ne dépasse du sol. */
  function heart({ junction, rect, medal }: StreetPlan['crossings'][number]): void {
    rand = seeded(junction * 131 + 7);
    const paths = ways.filter((l) => l.junction === junction && l.length > 4).map((l) => new Path(l.points));
    const turn = (p: Path) => cross(p.dir(0), p.dir(p.length));
    const clear = (p: Vec2, by: number) => plan.asphalt(p) && !crosswalks.some((c) => onPlacement(c, p, by));
    const mid = { x: rect.cx + rect.w / 2, z: rect.cz + rect.d / 2 };
    const hubs = streets.flatMap((s, i) => s.meets.filter((m) => streets.indexOf(m.q) > i).map((m) => ({ a: s, b: m.q, m, at: s.path.point(m.s) }))).filter(({ at }) => inside(at, rect, 0));
    const gap = (p: Vec2) => Math.hypot(p.x - mid.x, p.z - mid.z), center = medal ? hubs.map((h) => h.at).sort((p, q) => gap(p) - gap(q))[0] : null;
    const paint = (at: Vec2, d: Vec2, long: number, wide: number) => { if (clear(at, 0.7) && !(center && Math.hypot(at.x - center.x, at.z - center.z) < MEDAL + 0.9)) pen.bar(at, d, long, wide, Y.paint, 'marquage'); };

    // Pneus : quelques passages tirés au sort, jamais les mêmes d'un croisement à l'autre. Les traces du joueur restent les plus visibles.
    const luck = seeded(junction * 977 + 13), used = paths.filter((p) => turn(p) > -0.3);
    let left = used.reduce((n, p) => n + p.length, 0) * (0.2 + luck() * 0.26);
    while (left > 0 && used.length) {
      const [p] = used.splice(Math.floor(luck() * used.length), 1), long = p.length * (0.45 + luck() * 0.5), from = luck() * (p.length - long);
      const shift = (luck() - 0.5) * 0.7, wide = turn(p) > 0.3 ? 0.2 + luck() * 0.12 : 0.26 + luck() * 0.22, lone = luck() < 0.3;
      for (const k of lone ? [0.78] : [-0.78, 0.78]) fade(p, [from, from + long], k + shift, wide);
      left -= long;
    }

    // Reprises de bitume, dans le sens d'une des rues, puis plaques d'égout.
    const axes = [...new Set(hubs.flatMap((h) => [h.a, h.b]))].map((s) => s.path.dir(Math.max(0, Math.min(s.path.length, s.path.locate(mid).s)))), area = rect.w * rect.d;
    const fits = (at: Vec2, d: Vec2, long: number, wide: number) => [-1, 0, 1].every((i) => [-1, 1].every((j) => clear(add(add(at, d, (i * long) / 2), right(d), (j * wide) / 2), 0.4)));
    const spot = () => ({ x: rect.cx + rand() * rect.w, z: rect.cz + rand() * rect.d }), laid: { at: Vec2; r: number }[] = [];
    for (const k of plan.knots) if (k.junction === junction) axes.push(...k.arms);
    if (!axes.length) return;
    for (let n = Math.round(area / 120), tries = 0; n > 0 && tries < 90; tries++) {
      const at = spot(), d = axes[Math.floor(rand() * axes.length)], trench = rand() < 0.35, long = trench ? 5 + rand() * 5 : 2 + rand() * 3, wide = trench ? 0.7 : 1.3 + rand() * 1.5, r = long / 2;
      if (!fits(at, d, long, wide) || laid.some((o) => Math.hypot(o.at.x - at.x, o.at.z - at.z) < o.r + r)) continue;
      // Un liseré de goudron autour, comme un vrai raccord.
      pen.bar(at, d, long + 0.16, wide + 0.16, Y.patch, 'gris_nuit');
      pen.bar(at, d, long, wide, Y.patch + 0.0008, rand() < 0.7 ? 'gris_fonce' : 'bitume');
      laid.push({ at, r }); n--;
    }
    for (let n = Math.max(1, Math.round(area / 260)), tries = 0; n > 0 && tries < 40; tries++) {
      const at = spot();
      if (!clear(at, 1) || laid.some((o) => Math.hypot(o.at.x - at.x, o.at.z - at.z) < o.r + 0.6)) continue;
      disc(at, 0.4); laid.push({ at, r: 3 }); n--;
    }

    if (center) {
      pen.ribbon(circle(center, MEDAL), circle(center, MEDAL - 0.45), Y.medal, 'beton', PAVED);
      pen.ribbon(circle(center, MEDAL - 0.45), circle(center, 1.3), Y.medal, 'gris', PAVED);
      pen.fan(circle(center, 1.3).slice(0, -1), Y.medal, 'beton', PAVED);
    }

    // Un seul guidage par croisement. Rue qui passe devant celles qui y débouchent : sa ligne du milieu continue.
    let through = false;
    for (const s of new Set(hubs.flatMap((h) => [h.a, h.b]))) {
      if (!hubs.filter((h) => h.a === s || h.b === s).every((h) => { const m = s.meets.find((n) => n.q === (h.a === s ? h.b : h.a)); return !!m && m.arms[0] !== m.arms[1]; })) continue;
      through = true;
      for (let at = 0.8; at < s.path.length; at += 5.6) { const p = s.path.point(at, (s.shape.curb[0] + s.shape.curb[1]) / 2); if (inside(p, rect, -0.5)) paint(p, s.path.dir(at), 2.4, LINE); }
    }
    // Aux feux : virages à gauche depuis la rue la plus chargée. Les deux sens se font face, leurs tracés ne se coupent pas.
    if (through || !plan.lights.has(junction)) return;
    const load = (d: Vec2) => paths.filter((p) => Math.abs(dot(p.dir(0), d)) > 0.7).length;
    const main = [...axes].sort((a, b) => load(b) - load(a))[0], lefts = paths.filter((p) => turn(p) < -0.3 && Math.abs(dot(p.dir(0), main)) > 0.7).sort((a, b) => a.length - b.length);
    for (const way of [1, -1]) {
      const p = lefts.find((q) => dot(q.dir(0), main) * way > 0);
      if (p) for (let s = 0.6; s < p.length - 0.4; s += 1.9) paint(p.point(s, -1.9), p.dir(s), 1.05, 0.14);
    }
  }

  /** Bordure claire et son petit mur du côté de la chaussée. */
  function curb(edge: Vec2[], inside: Vec2[]): void {
    pen.ribbon(edge, edge.map((p, i) => add(p, unit(sub(inside[i], p)), 0.03)), Y.road, 'bordure', 0, Y.walk + 0.012);
    pen.ribbon(edge.map((p, i) => add(p, unit(sub(inside[i], p)), 0.03)), inside, Y.walk + 0.012, 'bordure');
  }
  function walkway(edge: Vec2[], inside: Vec2[], back: Vec2[]): void {
    pen.ribbon(inside, back, Y.walk, 'trottoir', 1);
    curb(edge, inside);
  }
  function disc(at: Vec2, r: number): void {
    pen.fan(Array.from({ length: 10 }, (_, i) => ({ x: at.x + Math.cos(i * 0.6283) * r, z: at.z + Math.sin(i * 0.6283) * r })), Y.stain + 0.003, 'metal_fonce');
    for (const k of [-0.16, 0, 0.16]) pen.bar({ x: at.x, z: at.z + k }, { x: 1, z: 0 }, r * 1.1, 0.05, Y.paint, 'gris_nuit');
  }

  /** Lignes entre les voies, d'après ce qui les sépare. */
  function drawLines(shape: StreetShape, path: Path, s: Span): void {
    const lanes = [...shape.lanes].sort((a, b) => a.at - b.at);
    const calm: Span = [s[0] + 0.4, s[1] - 0.4], far = s[1] - s[0] > 34;
    for (let i = 1; i < lanes.length; i++) {
      const a = lanes[i - 1], b = lanes[i], x = a.at + a.width / 2, y = b.at - b.width / 2;
      if (a.dir === b.dir) {
        // Tirets, pleins à l'approche des croisements.
        const mid = (x + y) / 2;
        if (far) { dashes(path, [s[0] + 11, s[1] - 11], mid, LINE, 3, 4.5); line(path, [s[0] + 0.4, s[0] + 10], mid, LINE, Y.paint, 'marquage'); line(path, [s[1] - 10, s[1] - 0.4], mid, LINE, Y.paint, 'marquage'); }
        else line(path, calm, mid, LINE, Y.paint, 'marquage');
        continue;
      }
      if (shape.median && shape.median.edges[0] > a.at && shape.median.edges[1] < b.at) {
        for (const [edge, k] of [[shape.median.edges[0], -1], [shape.median.edges[1], 1]]) line(path, calm, edge + k * 0.24, 0.1, Y.paint, 'marquage');
        continue;
      }
      if (shape.turn) { center(path, s, shape.turn); continue; }
      const mid = (x + y) / 2;
      if (lanes.length > 2) for (const k of [-0.16, 0.16]) line(path, calm, mid + k, 0.12, Y.paint, 'marquage');
      else if (far) { dashes(path, [s[0] + 9, s[1] - 9], mid, LINE, 2.4, 3.2); line(path, [s[0] + 0.4, s[0] + 8], mid, LINE, Y.paint, 'marquage'); line(path, [s[1] - 8, s[1] - 0.4], mid, LINE, Y.paint, 'marquage'); }
      else line(path, calm, mid, LINE, Y.paint, 'marquage');
    }
  }

  /** Voie du milieu : flèches pour tourner près des croisements, hachures entre les deux. */
  function center(path: Path, s: Span, [a, b]: [number, number]): void {
    const mid = (a + b) / 2, length = s[1] - s[0], pocket = Math.min(15, length * 0.4);
    for (const [edge, k] of [[a, 1], [b, -1]]) {
      line(path, [s[0] + 0.4, s[1] - 0.4], edge, LINE, Y.paint, 'marquage');
      dashes(path, [s[0] + 0.6, s[1] - 0.6], edge + k * 0.3, 0.12, 1.6, 1.6);
    }
    for (const [end, k] of [[s[0], 1], [s[1], -1]] as const) if (length > 12) {
      // On y vient pour tourner à gauche, de chaque côté du croisement.
      const d = path.dir(end), go = k > 0 ? { x: -d.x, z: -d.z } : d;
      arrow(path.point(end + k * 4.2, mid), go, ['gauche']);
    }
    const from = s[0] + pocket, to = s[1] - pocket;
    if (to - from < 4) return;
    const half = (b - a) / 2 - 0.62;
    for (let at = from + 0.6; at < to - 0.4; at += 2.2) {
      const d = path.dir(at), n = right(d), tip = path.point(at + (at < (from + to) / 2 ? 0.7 : -0.7), mid);
      for (const k of [-1, 1]) {
        const foot = path.point(at, mid + k * half), v = sub(foot, tip);
        pen.bar(add(tip, v, 0.5), unit(v), Math.hypot(v.x, v.z), 0.26, Y.paint, 'marquage');
      }
      void n;
    }
  }

  /** Terre-plein planté : bordure, terre et herbe, bouts ronds. */
  function median(path: Path, s: Span, [a, b]: [number, number]): void {
    const half = (b - a) / 2, from = s[0] + half, to = s[1] - half;
    if (to - from < 1) return;
    const ring = (inset: number): Vec2[] => {
      const c = path.cuts(from, to), l = a + inset, r = b - inset;
      return [...c.map((v) => path.point(v, l)), ...cap(path, to, l, r, 1).slice(1, -1), ...[...c].reverse().map((v) => path.point(v, r)), ...cap(path, from, l, r, -1).reverse().slice(1, -1), path.point(from, l)];
    };
    const out = ring(0), top = ring(0.04), lip = ring(0.24);
    pen.ribbon(out, top, Y.road, 'bordure', 0, Y.curb);
    pen.ribbon(top, lip, Y.curb, 'bordure');
    const cuts = path.cuts(from, to);
    pen.ribbon(cuts.map((v) => path.point(v, a + 0.24)), cuts.map((v) => path.point(v, b - 0.24)), Y.plant, 'vert_fonce', 2);
    pen.fan(cap(path, to, a + 0.24, b - 0.24, 1), Y.plant, 'vert_fonce', 2);
    pen.fan(cap(path, from, a + 0.24, b - 0.24, -1), Y.plant, 'vert_fonce', 2);
  }

  /** Pointe entre une chaussée et sa bretelle : zébras jusqu'à l'endroit où les deux bords se rejoignent. */
  function gore(kerb: readonly Vec2[], road: readonly Vec2[]): void {
    const n = kerb.length;
    if (n < 4) return;
    // Les deux bouts du coin filent chacun le long de sa rue.
    const a = kerb[0], b = kerb[n - 1], u = unit(sub(a, kerb[1])), v = unit(sub(b, kerb[n - 2]));
    if (dot(u, v) < 0.8) return;
    const out = unit(add(u, v)), across = right(out), tip = kerb.reduce((p, q) => (dot(q, out) < dot(p, out) ? q : p)), side = (p: Vec2) => dot(sub(p, tip), across);
    // Bords prolongés vers l'amont, à la distance `s` de la pointe.
    const edge = (p: Vec2, d: Vec2, s: number) => side(p) + ((-s - dot(sub(p, tip), out)) / dot(d, out)) * dot(d, across), flip = side(a) < side(b) ? 1 : -1;
    const first = (edge(b, v, 0) - edge(a, u, 0)) * flip;
    if (first < 0.5 || first > 9) return;
    let long = 0;
    while (long < 34 && (edge(b, v, long) - edge(a, u, long)) * flip > 0.7) long += 0.5;
    if (long < 5) return;
    // Jamais dans l'herbe : la pointe reste sur la chaussée du croisement.
    const middle = (s: number) => add(add(tip, out, -s), across, (edge(a, u, s) + edge(b, v, s)) / 2);
    if (![2, 4, long * 0.6].every((s) => inContour(road, middle(s)))) return;
    const at = (s: number, off: number): Vec2 => add(add(tip, out, -s), across, off), rows = Array.from({ length: Math.ceil(long) + 1 }, (_, i) => Math.min(long, i));
    for (const [p, d, k] of [[a, u, flip], [b, v, -flip]] as const) pen.ribbon(rows.map((s) => at(s, edge(p, d, s))), rows.map((s) => at(s, edge(p, d, s) + k * 0.24)), Y.paint, 'marquage');
    for (let s = 1.6; s < long - 1.5; s += 2.3) {
      const l = edge(a, u, s) + flip * 0.3, r = edge(b, v, s) - flip * 0.3, mid = (l + r) / 2, lean = Math.min(1.6, Math.abs(r - l) * 0.35);
      // Chevron pointé vers les voitures qui arrivent.
      for (const e of [l, r]) pen.ribbon([at(s + lean, mid), at(s, e)], [at(s + lean - 0.7, mid), at(s - 0.7, e)], Y.paint, 'marquage');
    }
  }

  /** Séparateur en béton : large au pied, étroit en haut. Un large terre-plein est planté de part et d'autre. */
  function barrier(path: Path, s: Span, [a, b]: [number, number]): void {
    const cuts = path.cuts(...s), mid = (a + b) / 2, at = (off: number) => cuts.map((v) => path.point(v, mid + off));
    if (cuts.length < 2) return;
    if (b - a > 2) {
      const row = (off: number) => cuts.map((v) => path.point(v, off));
      for (const [edge, k] of [[a, 1], [b, -1]] as const) { pen.ribbon(row(edge), row(edge + k * 0.04), Y.road, 'bordure', 0, Y.curb); pen.ribbon(row(edge + k * 0.04), row(edge + k * 0.26), Y.curb, 'bordure'); }
      pen.ribbon(row(a + 0.26), row(b - 0.26), Y.plant, 'vert_fonce', 2);
    } else pen.ribbon(cuts.map((v) => path.point(v, a)), cuts.map((v) => path.point(v, b)), Y.stain, 'gris_fonce');
    for (const k of [-1, 1]) {
      pen.ribbon(at(k * 0.38), at(k * 0.2), 0.01, 'beton', 0, 0.35);
      pen.ribbon(at(k * 0.2), at(k * 0.12), 0.35, 'beton', 0, 0.85);
    }
    pen.ribbon(at(-0.12), at(0.12), 0.85, 'beton_clair');
  }

  /** Bandes parallèles à la marche des voitures, dalles claires au bord des deux trottoirs. */
  function zebra(c: Crosswalk): void {
    const { rect: r, lanes } = c;
    const host = streets.map((s) => ({ s, span: spanOf(s, c) })).filter((h) => h.span).sort((p, q) => fit(q.s, r) - fit(p.s, r))[0];
    if (!host || !lanes.length) return;
    const { path, shape } = host.s, [from, to] = host.span!, mid = (from + to) / 2, d = path.dir(mid), long = to - from - 0.5;
    const a = shape.curb[0] + 0.45, b = shape.curb[1] - 0.45, n = Math.round((b - a + 0.55) / 1.1), gap = (b - a - n * 0.52) / Math.max(1, n - 1);
    for (let i = 0; i < n; i++) {
      const off = a + 0.26 + i * (0.52 + gap);
      // Refuge : le terre-plein s'arrête avant, le passage reste d'une traite.
      const worn = shape.lanes.some((l) => Math.abs(Math.abs(off - l.at) - 0.78) < 0.3);
      if (!worn) { pen.bar(path.point(mid, off), d, long, 0.52, Y.paint, 'marquage'); continue; }
      const cut = long * (0.18 + rand() * 0.12), k = rand() < 0.5 ? 1 : -1;
      pen.bar(path.point(mid - (k * cut) / 2, off), d, long - cut, 0.52, Y.paint, 'marquage');
      pen.bar(path.point(mid + (k * (long - cut)) / 2, off), d, cut, 0.52, Y.paint, 'beton');
    }
    for (const [edge, k, wide] of [[shape.curb[0], -1, shape.bare[0] ? 0 : 1], [shape.curb[1], 1, shape.bare[1] ? 0 : 1]]) {
      if (wide) pen.bar(path.point(mid, edge + k * (CURB + 0.32)), d, long, 0.5, Y.tactile, 'beton_clair');
    }
  }
  /** Part de la chaussée que ce passage traverse : le choix entre deux rues qui se croisent dessus. */
  function fit({ path, shape }: Street, r: CellRect): number {
    const at = path.locate({ x: r.cx + r.w / 2, z: r.cz + r.d / 2 }), n = right(path.dir(at.s));
    return -Math.abs(Math.abs(n.x) * r.w + Math.abs(n.z) * r.d - (shape.curb[1] - shape.curb[0]));
  }

  /** Ligne d'arrêt et flèches au bout d'une voie. */
  function stop(lane: Lane): void {
    const p = lane.points, end = p[p.length - 1], d = unit(sub(end, p[p.length - 2]));
    const home = streets.map((s) => ({ s, at: s.path.locate(end) })).filter(({ s, at }) => at.gap < 14 && Math.abs(dot(s.path.dir(at.s), d)) > 0.9)
      .map((h) => ({ ...h, own: h.s.shape.lanes.map((l) => ({ l, off: Math.abs(l.at - h.at.off) })).sort((x, y) => x.off - y.off)[0] }))
      .filter((h) => h.own && h.own.off < 0.8 && h.at.s > -1 && h.at.s < h.s.path.length + 1).sort((x, y) => x.at.gap - y.at.gap)[0];
    if (!home) return;
    // Un passage posé avant le bout de la voie repousse la ligne.
    let back = 0;
    for (const c of crosswalks) {
      const span = spanOf(home.s, c);
      if (!span) continue;
      const ahead = dot(home.s.path.dir(home.at.s), d) > 0, near = ahead ? home.at.s - span[0] : span[1] - home.at.s;
      if (near > 0 && near < 8 && lane.length < 14) back = Math.max(back, near);
    }
    const width = home.own.l.width, at = add(end, d, -back - 0.7), n = right(d);
    if (plan.lights.has(lane.stopAt!)) pen.bar(at, n, width - 0.3, 0.42, Y.paint, 'marquage');
    else for (let k = -width / 2 + 0.45; k <= width / 2 - 0.4; k += 0.95) pen.bar(add(at, n, k), n, 0.5, 0.34, Y.paint, 'marquage');
    if (lane.length < 16) return;
    const turns = new Set<Turn>();
    for (const id of lane.next) {
      const t = plan.lanes[id].points, out = unit(sub(t[t.length - 1], t[t.length - 2])), c = cross(d, out);
      turns.add(dot(d, out) > 0.8 ? 'droit' : c > 0 ? 'droite' : 'gauche');
    }
    // Rue simple sans feu : pas de flèche, comme en vrai.
    if (turns.size && (plan.lights.has(lane.stopAt!) || home.s.shape.lanes.length > 2)) arrow(add(at, d, -4), d, [...turns]);
  }

  /** Flèche peinte, tige de 3 m. `at` : milieu de la tige. */
  function arrow(at: Vec2, d: Vec2, turns: Turn[]): void {
    const n = right(d), at2 = (f: number, r: number) => add(add(at, d, f), n, r);
    pen.fan([at2(-1.6, -0.08), at2(-1.6, 0.08), at2(turns.includes('droit') ? 0.9 : 0.35, 0.08), at2(turns.includes('droit') ? 0.9 : 0.35, -0.08)], Y.paint, 'marquage');
    if (turns.includes('droit')) pen.fan([at2(1.9, 0), at2(0.85, -0.34), at2(0.85, 0.34)], Y.paint, 'marquage');
    for (const [t, k] of [['droite', 1], ['gauche', -1]] as const) if (turns.includes(t)) {
      const low = turns.includes('droit') ? -0.75 : 0;
      pen.fan([at2(low - 0.1, k * 0.06), at2(low + 0.12, k * 0.06), at2(low + 0.5, k * 0.5), at2(low + 0.28, k * 0.6)], Y.paint, 'marquage');
      pen.fan([at2(low + 0.72, k * 1.05), at2(low + 0.72, k * 0.3), at2(low + 0.02, k * 0.72)], Y.paint, 'marquage');
    }
  }
}
type Turn = 'droit' | 'droite' | 'gauche';

interface Corner {
  apex: Vec2; u: Vec2; v: Vec2; center: Vec2; r: number; angles: number[];
  /** Côté du carré du coin, et ce qu'il ajoute à l'arrondi. */
  reach: number; more: number;
  /** Distance, le long de la rue lue, entre son croisement et le début de l'arc. */
  back: number;
  /** La rue lue continue-t-elle de ce côté-là ? Sinon, pas de coin. */
  open: boolean;
  /** Coin extérieur des trottoirs, puis leurs bouts au niveau des tangentes. */
  out: Vec2; tipU: Vec2; tipV: Vec2; wideU: number; wideV: number;
}

/** Coin entre `street` et la rue croisée `m.q`, du côté `k`, avant (0) ou après (1) le croisement. */
function cornerOf(plan: StreetPlan, street: Street, m: Meeting, k: 0 | 1, which: 0 | 1): Corner {
  const { path, shape } = street, q = m.q, at = Math.min(path.length, Math.max(0, m.s)), da = path.dir(at), db = q.path.dir(Math.min(q.path.length, Math.max(0, m.qs)));
  const o = path.point(m.s), rightward = cross(da, db) > 0;
  // Vers dehors le long de chaque rue.
  const u = which ? da : { x: -da.x, z: -da.z }, v = (k === 1) === rightward ? db : { x: -db.x, z: -db.z };
  const na = right(da), nb = right(db);
  // Bord de la rue croisée qui regarde ce coin.
  const sideB = (dot(u, nb) > 0 ? 1 : 0) as 0 | 1, offA = shape.curb[k], offB = q.shape.curb[sideB];
  // Intersection des deux bords : o + da·x + na·offA = o + db·y + nb·offB.
  const w = { x: nb.x * offB - na.x * offA, z: nb.z * offB - na.z * offA }, x = cross(w, db) / cross(da, db);
  const apex = add(add(o, da, x), na, offA);
  const cos = Math.min(0.999, Math.max(-0.999, dot(u, v))), half = Math.acos(cos) / 2, r = Math.max(0.3, plan.radius(apex, u, v)), t = r / Math.tan(half);
  const bis = unit(add(u, v)), center = add(apex, bis, r / Math.sin(half));
  const a = add(apex, u, t), b = add(apex, v, t), from = Math.atan2(a.z - center.z, a.x - center.x);
  let sweep = Math.atan2(b.z - center.z, b.x - center.x) - from;
  while (sweep > Math.PI) sweep -= 2 * Math.PI;
  while (sweep < -Math.PI) sweep += 2 * Math.PI;
  const steps = Math.max(3, Math.ceil(r * 1.6) + 2), angles = Array.from({ length: steps + 1 }, (_, i) => from + (sweep * i) / steps);
  const wideU = shape.walk[k], wideV = q.shape.walk[sideB], outward = na.x * v.x + na.z * v.z > 0 ? na : { x: -na.x, z: -na.z }, outB = dot(nb, u) > 0 ? nb : { x: -nb.x, z: -nb.z };
  // Trottoir plus large que l'arrondi : le coin prend tout le carré.
  const sin = Math.sin(half * 2), ring = r > Math.max(wideU, wideV) + 0.3, reach = ring ? t : Math.max(t, wideU / sin, wideV / sin);
  return {
    apex, u, v, center, r, angles, reach, more: reach - t, back: Math.abs(x) * (Math.sign(x) === (which ? 1 : -1) ? 1 : -1) + reach,
    open: (which ? path.length - m.s : m.s) > Math.abs(outer(q.shape, sideB)) + 0.6,
    out: add(add(apex, u, wideV / sin), v, wideU / sin), tipU: add(add(apex, u, reach), outward, wideU), tipV: add(add(apex, v, reach), outB, wideV), wideU, wideV,
  };
}
