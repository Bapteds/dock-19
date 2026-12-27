/** Couleurs et fond des cartes, tiré de `MapDef`. Le fond est dessiné par morceaux de 100 m et par niveau de détail, puis gardé. */
import { NAV, GANGS } from '../../data';
import { boundsOf, cellIndex, rectCenter, rectDistance } from '../../core/query';
import { beside, behind, lineOf, pointOn } from '../../core/world';
import { GROUND_KINDS, type CellRect, type DistrictId, type GangId, type GroundKind, type MapDef, type Vec2, type WayDef } from '../../core/types';

/**
 * Une couleur, un sens. L'or n'est qu'à lui : ni un lieu, ni un bien, ni un trait. Tout ce qui est neutre est ivoire ou gris,
 * et se reconnaît à sa forme.
 */
export const C = {
  vide: '#0c0e13', fond: '#151922', bati: '#2b313d', arete: '#475061', trottoir: '#2f3541', route: '#4b5362', eau: '#12333b', bord: '#3f6a74',
  herbe: '#1a2420', terre: '#2b2822', sable: '#3a3527',
  toi: '#f2be4e', contour: '#fff8e8', equipe: '#4fdc85', police: '#69b0ff', danger: '#ff6a62', gang: '#ff8a4f',
  texte: '#f1ebdd', doux: '#aaa598', gris: '#8f97a5', noir: '#0b0d12',
} as const;
/** Une teinte par gang, loin l'une de l'autre et loin du vert, du bleu et de l'or. L'emblème et les hachures disent la même chose. */
export const GANG_COLORS: Record<GangId, string> = { frappes: '#f0703c', dockers: '#3fc3d6', famille: '#c274e8', ...Object.fromEntries(Object.entries(GANGS).flatMap(([id, g]) => (g.color ? [[id, g.color]] : []))) };

/** Mètres où l'équipe remarque une voiture de police, un barrage ou le fourgon blindé. */
export const NOTICE = 60;

/** Pixels par mètre à l'écran où commence chaque niveau : ville, quartier, rue. */
export const LEVELS = NAV.zoom.levels;
export type Level = 0 | 1 | 2;
export const levelOf = (scale: number): Level => (scale < Math.sqrt(LEVELS[0]! * LEVELS[1]!) ? 0 : scale < Math.sqrt(LEVELS[1]! * LEVELS[2]!) ? 1 : 2);

/** Pixels par mètre du fond, par niveau : nets sur un écran Retina. Le premier sert quand la ville entière tient à l'écran. */
const DENSITY = [2, 5, 9, 16] as const;
type Detail = 0 | 1 | 2 | 3;
const TINT: Partial<Record<GroundKind, string>> = { route: C.route, trottoir: C.trottoir, place: C.trottoir, quai: C.trottoir, herbe: C.herbe, terre: C.terre, sable: C.sable };
const GROUND = GROUND_KINDS.map((k) => TINT[k] ?? null);
/** Côté d'un morceau, en mètres, et ce que chacun déborde sur ses voisins : deux morceaux tournés se touchent sans fente. */
const SIDE = 100, BLEED = 1;
/** Mémoire gardée pour les morceaux déjà dessinés, en pixels : les plus anciens partent. Autour de 160 Mo. */
const KEPT = 40e6;
/** Plus loin que cela de tout quartier, en mètres, c'est la campagne : on la connaît toujours. */
const NEAR = 14;
/** Une grande rue : ce qu'on connaît d'un quartier où l'on n'est jamais allé. */
export const isMain = (w: WayDef): boolean => w.kind === 'avenue' || w.kind === 'autoroute' || w.kind === 'quai' || (w.streetId === null && w.kind === 'rue');

export interface Chunk { image: HTMLCanvasElement; x: number; z: number; w: number; d: number }
const chunks = new Map<string, Chunk>();
let kept = 0;

/** Quartier de chaque carré de 4 m, -1 : aucun. Refait si la carte change. */
const STEP = 4;
let areas: { map: MapDef; w: number; ids: Int8Array } | null = null;
function areaAt(map: MapDef, x: number, z: number): number {
  if (areas?.map !== map) {
    const w = Math.ceil(map.width / STEP), d = Math.ceil(map.depth / STEP), ids = new Int8Array(w * d).fill(-1);
    for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) {
      let gap = NEAR;
      const p = { x: map.x0 + (i + 0.5) * STEP, z: map.z0 + (j + 0.5) * STEP };
      map.districts.forEach((q, n) => { for (const r of q.rects) { const far = rectDistance(p, r); if (far < gap) { gap = far; ids[j * w + i] = n; } } });
    }
    areas = { map, w, ids };
  }
  return areas.ids[Math.floor((z - map.z0) / STEP) * areas.w + Math.floor((x - map.x0) / STEP)];
}

/** Morceaux du fond qui touchent la vue. `scale` : pixels par mètre à l'écran. */
export function chunksIn(map: MapDef, level: Level, scale: number, known: (id: DistrictId) => boolean, seen: (r: { x: number; z: number; w: number; d: number }) => boolean): Chunk[] {
  const detail = (level === 0 && scale * devicePixelRatio < 2.6 ? 0 : level + 1) as Detail, out: Chunk[] = [];
  for (let j = 0; j * SIDE < map.depth; j++) for (let i = 0; i * SIDE < map.width; i++) {
    if (seen({ x: map.x0 + i * SIDE - BLEED, z: map.z0 + j * SIDE - BLEED, w: SIDE + 2 * BLEED, d: SIDE + 2 * BLEED })) out.push(chunk(map, i, j, detail, known));
  }
  return out;
}
/** Quartiers inconnus sous un morceau. */
function hidden(map: MapDef, r: CellRect, known: (id: DistrictId) => boolean): Set<number> {
  const out = new Set<number>();
  for (let z = r.cz; z < r.cz + r.d; z += STEP) for (let x = r.cx; x < r.cx + r.w; x += STEP) { const a = areaAt(map, x, z); if (a >= 0 && !out.has(a) && !known(map.districts[a].id)) out.add(a); }
  return out;
}
function chunk(map: MapDef, i: number, j: number, detail: Detail, known: (id: DistrictId) => boolean): Chunk {
  const x = map.x0 + i * SIDE, z = map.z0 + j * SIDE, rect = { cx: x, cz: z, w: Math.min(SIDE, map.x0 + map.width - x), d: Math.min(SIDE, map.z0 + map.depth - z) };
  const name = `${i},${j},${detail}`, dark = hidden(map, rect, known), key = `${name}:${[...dark].sort()}`;
  let c = chunks.get(key);
  // Le plus récent à la fin.
  if (c) { chunks.delete(key); chunks.set(key, c); return c; }
  c = paint(map, rect, detail, dark);
  chunks.set(key, c);
  kept += c.image.width * c.image.height;
  for (const [k, old] of chunks) { if (kept < KEPT || k === key) break; chunks.delete(k); kept -= old.image.width * old.image.height; old.image.width = old.image.height = 0; }
  return c;
}
/** Quelques morceaux par appel, vrai quand tout est prêt : à faire au calme, pour que la carte s'ouvre d'un coup. La ville entière en petit, et les abords de `at` en grand. */
export function warmUp(map: MapDef, at: { x: number; z: number }, known: (id: DistrictId) => boolean): boolean {
  const start = performance.now();
  for (const [detail, reach] of [[1, 260], [0, Infinity], [2, 120]] as const) for (let j = 0; j * SIDE < map.depth; j++) for (let i = 0; i * SIDE < map.width; i++) {
    const x = map.x0 + (i + 0.5) * SIDE, z = map.z0 + (j + 0.5) * SIDE;
    if (Math.abs(x - at.x) > reach || Math.abs(z - at.z) > reach) continue;
    if (performance.now() - start > 4) return false;
    chunk(map, i, j, detail, known);
  }
  return true;
}

const ROAD = GROUND_KINDS.indexOf('route'), WALK = GROUND_KINDS.indexOf('trottoir');
/** Une rue ou un croisement en ligne, prêt à remplir : trottoirs compris, chaussée, puis ce qui est planté au milieu. */
interface Form { /** Tablier d'un pont, tracé après toutes les rues : il passe au-dessus. */ over?: { edge: Path2D; road: Path2D }; x0: number; z0: number; x1: number; z1: number; at: Vec2; main: boolean; walk: Path2D; road: Path2D; grass: Path2D }
let laid: { map: MapDef; list: Form[] } | null = null;
function formsOf(map: MapDef): Form[] {
  if (laid?.map === map) return laid.list;
  const list: Form[] = [], ring = (p: Path2D, points: readonly Vec2[]) => { points.forEach((q, i) => (i ? p.lineTo(q.x, q.z) : p.moveTo(q.x, q.z))); p.closePath(); };
  const form = (points: readonly Vec2[], by: number, at: Vec2, main: boolean): Form => {
    const xs = points.map((p) => p.x), zs = points.map((p) => p.z);
    const f = { x0: Math.min(...xs) - by, z0: Math.min(...zs) - by, x1: Math.max(...xs) + by, z1: Math.max(...zs) + by, at, main, walk: new Path2D(), road: new Path2D(), grass: new Path2D() };
    list.push(f);
    return f;
  };
  const isBig = (kind: string) => kind !== 'petite' && kind !== 'chemin';
  for (const s of map.laid.streets) {
    const line = lineOf(s.path), [a, b] = s.mouth, f = form(s.path, 16, pointOn(line, s.length / 2), isBig(s.kind)), strip = (l: number, r: number) => [...beside(line, l, a, b), ...beside(line, r, a, b).reverse()];
    if (s.kind === 'chemin') { ring(f.grass, []); continue; }
    if (s.walk[0] || s.walk[1]) ring(f.walk, strip(s.curb[0] - s.walk[0], s.curb[1] + s.walk[1]));
    ring(f.road, strip(...s.curb));
    if (s.pont) {
      const [from, to] = [s.pont[0] + 6, s.pont[3] - 6], piece = (by: number) => { const p = new Path2D(); ring(p, [...beside(line, s.curb[0] - by, from, to), ...beside(line, s.curb[1] + by, from, to).reverse()]); return p; };
      f.over = { edge: piece(1.3), road: piece(0) };
    }
    if (s.median && s.median.kind !== 'peint') {
      const [from, to] = s.median.kind === 'glissiere' ? s.through : [a + 2, b - 2];
      ring(f.grass, [...beside(line, s.median.edges[0], from, to), ...beside(line, s.median.edges[1], from, to).reverse()]);
    }
  }
  for (const j of map.laid.junctions) {
    const f = form(j.outline, 6, j.center, true);
    for (const { kerb, walk: [a, b] } of j.corners) if (a && b) ring(f.walk, [...kerb, ...behind(kerb, a, b).reverse()]);
    ring(f.road, j.outline);
    if (j.island) f.grass.arc(j.center.x, j.center.z, j.island, 0, 2 * Math.PI);
  }
  laid = { map, list };
  return list;
}

/** `dark` : quartiers inconnus. */
function paint(map: MapDef, rect: CellRect, detail: Detail, dark: ReadonlySet<number>): Chunk {
  const k = DENSITY[detail], x0 = rect.cx - BLEED, z0 = rect.cz - BLEED, w = rect.w + 2 * BLEED, d = rect.d + 2 * BLEED;
  const image = document.createElement('canvas');
  image.width = w * k;
  image.height = d * k;
  const g = image.getContext('2d')!;
  g.setTransform(k, 0, 0, k, -x0 * k, -z0 * k);
  const box = (r: CellRect, color: string, inset = 0) => { g.fillStyle = color; g.fillRect(r.cx + inset, r.cz + inset, r.w - 2 * inset, r.d - 2 * inset); };
  box({ cx: map.x0, cz: map.z0, w: map.width, d: map.depth }, C.fond);
  for (const r of map.water) {
    box(r, C.eau);
    box({ ...r, d: 0.5 }, C.bord);
  }
  // Quartier inconnu : ses grandes rues seulement, à leur vraie largeur.
  const main = map.ways.filter((q) => isMain(q) && !q.lines).map((q) => q.band);
  const shown = (x: number, z: number) => !dark.size || !dark.has(areaAt(map, x, z)) || main.some((r) => x >= r.cx && x < r.cx + r.w && z >= r.cz && z < r.cz + r.d);
  // Hors de la vieille ville, chaussées et trottoirs sont des lignes nettes, tracées plus bas : leurs cases en escalier restent du sol.
  const o = map.origin, old = (x: number, z: number) => x >= o.cx && z >= o.cz && x < o.cx + o.w && z < o.cz + o.d;
  const colorAt = (x: number, z: number): string | null => {
    const code = map.ground[cellIndex(map, x, z)], color = GROUND[code];
    return color && shown(x, z) ? ((code === ROAD || code === WALK) && !old(x, z) ? C.herbe : color) : null;
  };
  // Les cases voisines de même sol en une seule bande.
  for (let z = Math.max(map.z0, z0), low = Math.min(map.z0 + map.depth, z0 + d); z < low; z++) {
    for (let x = Math.max(map.x0, x0), end = Math.min(map.x0 + map.width, x0 + w); x < end;) {
      const color = colorAt(x, z);
      let to = x + 1;
      while (to < end && colorAt(to, z) === color) to++;
      if (color) { g.fillStyle = color; g.fillRect(x, z, to - x, 1.04); }
      x = to;
    }
  }
  const forms = formsOf(map).filter((f) => f.x1 > x0 && f.x0 < x0 + w && f.z1 > z0 && f.z0 < z0 + d && (f.main || !dark.size || !dark.has(areaAt(map, f.at.x, f.at.z))));
  for (const [part, color] of [['walk', C.trottoir], ['road', C.route], ['grass', C.herbe]] as const) {
    g.fillStyle = color;
    for (const f of forms) g.fill(f[part]);
  }
  for (const { over } of forms) if (over) { g.fillStyle = C.fond; g.fill(over.edge); g.fillStyle = C.route; g.fill(over.road); }
  const near = (r: CellRect) => r.cx < x0 + w && r.cx + r.w > x0 && r.cz < z0 + d && r.cz + r.d > z0;
  if (detail > 1) {
    // Passages piétons : là où l'itinéraire traverse.
    g.fillStyle = 'rgb(241 235 221 / .34)';
    for (const { asset, rect: r, angle } of map.tiles) {
      if (!asset.endsWith('_passage') || !near(r) || !shown(r.cx, r.cz)) continue;
      const along = r.w < r.d, mid = rectCenter(r);
      g.save();
      if (angle) { g.translate(mid.x, mid.z); g.rotate(-angle); g.translate(-mid.x, -mid.z); }
      for (let v = 0.5; v < (along ? r.d : r.w) - 0.4; v += 1.2) {
        if (along) g.fillRect(r.cx + 0.4, r.cz + v, r.w - 0.8, 0.55); else g.fillRect(r.cx + v, r.cz + 0.4, 0.55, r.d - 0.8);
      }
      g.restore();
    }
  }
  for (const b of map.buildings) {
    const e = boundsOf(b);
    if (!near({ cx: e.x0, cz: e.z0, w: e.x1 - e.x0, d: e.z1 - e.z0 }) || !shown(b.rect.cx + b.rect.w / 2, b.rect.cz + b.rect.d / 2)) continue;
    g.save();
    if (b.angle) { const c = rectCenter(b.rect); g.translate(c.x, c.z); g.rotate(-b.angle); g.translate(-c.x, -c.z); }
    box(b.rect, C.arete, 0.15);
    box(b.rect, C.bati, detail === 3 ? 0.4 : 0.5);
    g.restore();
  }
  return { image, x: x0, z: z0, w, d };
}
