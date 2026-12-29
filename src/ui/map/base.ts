/** Couleurs et fond des cartes, tiré de `MapDef`. Le fond est dessiné par morceaux de 100 m et par niveau de détail, puis gardé. */
import { NAV, GANGS } from '../../data';
import { boundsOf, cellIndex, inContour, rectCenter, rectDistance } from '../../core/query';
import { beside, behind, lineOf, pointOn } from '../../core/world';
import { landOf } from './land';
import { GROUND_KINDS, type CellRect, type DistrictId, type GangId, type GroundKind, type MapDef, type Vec2, type WayDef } from '../../core/types';

/**
 * Une couleur, un sens. L'or n'est qu'à lui : ni un lieu, ni un bien, ni un trait. Tout ce qui est neutre est ivoire ou gris,
 * et se reconnaît à sa forme.
 */
export const C = {
  vide: '#0c0e13', fond: '#1d222c', bati: '#343b49', arete: '#505a6d', trottoir: '#2f3643', route: '#4f5868', eau: '#143f4e', bord: '#3f7684',
  avenue: '#646f82', autoroute: '#8f8670', autoroutePres: '#7f7867', lisere: '#0f1218', campagne: '#20271e', inconnu: '#171a21', limite: 'rgb(200 210 225 / .16)',
  herbe: '#22352a', terre: '#332f27', sable: '#4b442f',
  toi: '#f2be4e', contour: '#fff8e8', equipe: '#4fdc85', police: '#69b0ff', danger: '#ff6a62', gang: '#ff8a4f',
  texte: '#f1ebdd', doux: '#aaa598', gris: '#8f97a5', noir: '#0b0d12',
} as const;
/** Une teinte par gang, loin l'une de l'autre et loin du vert, du bleu et de l'or. L'emblème et les hachures disent la même chose. */
export const GANG_COLORS: Record<GangId, string> = { frappes: '#f0703c', dockers: '#3fc3d6', famille: '#c274e8', ...Object.fromEntries(Object.entries(GANGS).flatMap(([id, g]) => (g.color ? [[id, g.color]] : []))) };

/** La même teinte, éclaircie s'il le faut : un trait fin ou un nom se lit sur le fond sombre. */
const light = (hex: string): string => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)), shine = (c[0]! * 0.3 + c[1]! * 0.59 + c[2]! * 0.11) / 255, k = Math.max(0, Math.min(0.5, (0.6 - shine) * 1.5));
  return `#${c.map((v) => Math.round(v + (255 - v) * k).toString(16).padStart(2, '0')).join('')}`;
};
export const GANG_INKS = Object.fromEntries(Object.entries(GANG_COLORS).map(([id, c]) => [id, light(c)])) as Record<GangId, string>;

/** Sol de chaque quartier : voisins, ils se distinguent sans qu'aucun ne crie. */
const SOILS = ['#212732', '#2a2631', '#1f2a31', '#2c2829', '#24282d', '#272433'];
/** Le reste du pays. */
const LANDS: Record<string, string> = {
  parc: '#25402f', jardin: '#243829', sport: '#2b4a37', bois: '#172d20', champ: '#33341f', colline: '#26311f', friche: '#2d2c22', marais: '#1c3530',
  plage: C.sable, place: '#363d4a', quai: '#303642', parking: '#2d333e', carriere: '#3d382e',
};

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
/** Millisecondes de dessin de morceaux neufs par image. */
const AT_ONCE = 14;
/** Mémoire gardée pour les morceaux déjà dessinés, en pixels : les plus anciens partent. Autour de 160 Mo. */
const KEPT = 40e6;
/** Plus loin que cela de tout quartier, en mètres, c'est la campagne : on la connaît toujours. */
const NEAR = 14;
/** Rues en ligne qu'on connaît sans y être allé. */
const BIG = new Set(['principale', 'avenue', 'autoroute', 'bretelle']);
const mains = new WeakMap<MapDef, ReadonlySet<string>>();
/** Une grande rue : ce qu'on connaît d'un quartier où l'on n'est jamais allé. */
export function isMain(map: MapDef, w: WayDef): boolean {
  let set = mains.get(map);
  if (!set) {
    const big = new Set(map.laid.streets.filter((s) => BIG.has(s.kind)).map((s) => s.id));
    mains.set(map, (set = new Set(map.ways.filter((o) => (o.lines ? o.lines.some((l) => big.has(l.street)) : o.kind === 'avenue' || o.kind === 'quai' || (o.streetId === null && o.kind === 'rue'))).map((o) => o.id))));
  }
  return set.has(w.id);
}

export interface Chunk { image: HTMLCanvasElement; x: number; z: number; w: number; d: number }
const chunks = new Map<string, Chunk>();
let kept = 0;

/** Quartier de chaque carré de 4 m, -1 : aucun. Refait si la carte change. */
const STEP = 4;
let areas: { map: MapDef; w: number; ids: Int8Array } | null = null;
function areaAt(map: MapDef, x: number, z: number): number {
  if (areas?.map !== map) {
    const w = Math.ceil(map.width / STEP), d = Math.ceil(map.depth / STEP), ids = new Int8Array(w * d).fill(-1), at = (i: number, j: number) => ({ x: map.x0 + (i + 0.5) * STEP, z: map.z0 + (j + 0.5) * STEP });
    // Les contours d'abord, puis la vieille ville, puis leurs bords : ce qui borde un quartier se découvre avec lui.
    landOf(map).districts.forEach((q, n) => {
      const { contour, rects } = map.districts[n]!;
      for (let j = Math.max(0, Math.floor((q.z0 - map.z0) / STEP)); j <= Math.min(d - 1, (q.z1 - map.z0) / STEP); j++) for (let i = Math.max(0, Math.floor((q.x0 - map.x0) / STEP)); i <= Math.min(w - 1, (q.x1 - map.x0) / STEP); i++) {
        if (ids[j * w + i] < 0 && (contour ? inContour(q.points, at(i, j)) : rects.some((r) => rectDistance(at(i, j), r) === 0))) ids[j * w + i] = n;
      }
    });
    for (let far = 0; far < NEAR; far += STEP) {
      const old = ids.slice();
      for (let j = 1; j < d - 1; j++) for (let i = 1; i < w - 1; i++) { const o = j * w + i; if (old[o] < 0) ids[o] = Math.max(old[o - 1], old[o + 1], old[o - w], old[o + w]); }
    }
    areas = { map, w, ids };
  }
  return areas.ids[Math.floor((z - map.z0) / STEP) * areas.w + Math.floor((x - map.x0) / STEP)];
}

/** Morceaux du fond qui touchent la vue. `scale` : pixels par mètre à l'écran. */
export function chunksIn(map: MapDef, level: Level, scale: number, known: (id: DistrictId) => boolean, seen: (r: { x: number; z: number; w: number; d: number }) => boolean): Chunk[] {
  const detail = (level === 0 && scale * devicePixelRatio < 2.6 ? 0 : level + 1) as Detail, out: Chunk[] = [], start = performance.now();
  for (let j = 0; j * SIDE < map.depth; j++) for (let i = 0; i * SIDE < map.width; i++) {
    if (seen({ x: map.x0 + i * SIDE - BLEED, z: map.z0 + j * SIDE - BLEED, w: SIDE + 2 * BLEED, d: SIDE + 2 * BLEED })) {
      // Trop à dessiner d'un coup : la suite à l'image d'après, sauf ce qui est déjà prêt en moins fin.
      const c = chunk(map, i, j, detail, known, performance.now() - start < AT_ONCE);
      if (c) out.push(c);
    }
  }
  return out;
}
/** Quartiers sous un morceau, cherchés une fois. */
const under = new Map<number, readonly number[]>();
let underFor: MapDef | null = null;
function areasIn(map: MapDef, i: number, j: number, r: CellRect): readonly number[] {
  if (underFor !== map) { underFor = map; under.clear(); }
  let list = under.get(j * 1000 + i);
  if (!list) {
    const out = new Set<number>();
    for (let z = r.cz; z < r.cz + r.d; z += STEP) for (let x = r.cx; x < r.cx + r.w; x += STEP) out.add(areaAt(map, x, z));
    out.delete(-1);
    under.set(j * 1000 + i, (list = [...out].sort((a, b) => a - b)));
  }
  return list;
}
function chunk(map: MapDef, i: number, j: number, detail: Detail, known: (id: DistrictId) => boolean, now = true): Chunk | null {
  const x = map.x0 + i * SIDE, z = map.z0 + j * SIDE, rect = { cx: x, cz: z, w: Math.min(SIDE, map.x0 + map.width - x), d: Math.min(SIDE, map.z0 + map.depth - z) };
  const dark = areasIn(map, i, j, rect).filter((n) => !known(map.districts[n]!.id)), veil = dark.join(), key = `${i},${j},${detail}:${veil}`;
  let c = chunks.get(key);
  // Le plus récent à la fin.
  if (c) { chunks.delete(key); chunks.set(key, c); return c; }
  if (!now) { for (const other of [1, 0, 2, 3]) if ((c = chunks.get(`${i},${j},${other}:${veil}`))) return c; return null; }
  c = paint(map, rect, detail, new Set(dark));
  chunks.set(key, c);
  kept += c.image.width * c.image.height;
  for (const [k, old] of chunks) { if (kept < KEPT || k === key) break; chunks.delete(k); kept -= old.image.width * old.image.height; old.image.width = old.image.height = 0; }
  return c;
}
/** Quelques morceaux par appel, vrai quand tout est prêt : à faire au calme, pour que la carte s'ouvre d'un coup. La ville entière en petit, et les abords de `at` en grand. */
export function warmUp(map: MapDef, at: { x: number; z: number }, known: (id: DistrictId) => boolean): boolean {
  const start = performance.now();
  for (const [detail, reach] of [[0, 260], [1, 160], [0, Infinity], [2, 120]] as const) for (let j = 0; j * SIDE < map.depth; j++) for (let i = 0; i * SIDE < map.width; i++) {
    const x = map.x0 + (i + 0.5) * SIDE, z = map.z0 + (j + 0.5) * SIDE;
    if (Math.abs(x - at.x) > reach || Math.abs(z - at.z) > reach) continue;
    if (performance.now() - start > 4) return false;
    chunk(map, i, j, detail, known);
  }
  return true;
}

const ROAD = GROUND_KINDS.indexOf('route');
type Rank = 'chemin' | 'rue' | 'avenue' | 'autoroute';
/** Du plus petit au plus grand : c'est l'ordre du dessin. L'autoroute passe devant tout, dans sa teinte à elle. */
const RANKS: readonly Rank[] = ['chemin', 'rue', 'avenue', 'autoroute'];
const PAVED: Record<Rank, string> = { chemin: '#4d4637', rue: C.route, avenue: C.avenue, autoroute: C.autoroute };
const rankOf = (kind: string): Rank => (kind === 'autoroute' || kind === 'bretelle' ? 'autoroute' : kind === 'avenue' || kind === 'principale' ? 'avenue' : kind === 'chemin' ? 'chemin' : 'rue');
/** Une rue ou un croisement en ligne, prêt à remplir : trottoirs compris, chaussée, puis ce qui est planté au milieu. */
interface Form { /** Tablier d'un pont, tracé après toutes les rues : il passe au-dessus. */ over?: { edge: Path2D; road: Path2D }; x0: number; z0: number; x1: number; z1: number; at: Vec2; main: boolean; rank: Rank; walk: Path2D; road: Path2D; grass: Path2D }
let laid: { map: MapDef; list: Form[] } | null = null;
function formsOf(map: MapDef): Form[] {
  if (laid?.map === map) return laid.list;
  const list: Form[] = [], ring = (p: Path2D, points: readonly Vec2[]) => { points.forEach((q, i) => (i ? p.lineTo(q.x, q.z) : p.moveTo(q.x, q.z))); p.closePath(); };
  const form = (points: readonly Vec2[], by: number, at: Vec2, main: boolean, rank: Rank): Form => {
    const xs = points.map((p) => p.x), zs = points.map((p) => p.z);
    const f = { x0: Math.min(...xs) - by, z0: Math.min(...zs) - by, x1: Math.max(...xs) + by, z1: Math.max(...zs) + by, at, main, rank, walk: new Path2D(), road: new Path2D(), grass: new Path2D() };
    list.push(f);
    return f;
  };
  for (const s of map.laid.streets) {
    const line = lineOf(s.path), [a, b] = s.mouth, f = form(s.path, 24, pointOn(line, s.length / 2), BIG.has(s.kind), rankOf(s.kind)), strip = (l: number, r: number) => [...beside(line, l, a, b), ...beside(line, r, a, b).reverse()];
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
    // Le croisement prend le rang de sa plus grande rue.
    const arms = map.laid.streets.filter((s) => [s.path[0]!, s.path[s.path.length - 1]!].some((p) => Math.hypot(p.x - j.center.x, p.z - j.center.z) < 4)), rank = arms.reduce<Rank>((best, s) => (RANKS.indexOf(rankOf(s.kind)) > RANKS.indexOf(best) ? rankOf(s.kind) : best), 'chemin');
    const f = form(j.outline, 6, j.center, arms.some((s) => BIG.has(s.kind)), rank);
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
  const here = (s: { x0: number; z0: number; x1: number; z1: number }) => s.x1 > x0 && s.x0 < x0 + w && s.z1 > z0 && s.z0 < z0 + d;
  const { water, terrains, districts } = landOf(map);
  // Du plus loin au plus près : la campagne, les quartiers, les parcs et les bois, puis l'eau.
  box({ cx: map.x0, cz: map.z0, w: map.width, d: map.depth }, C.campagne);
  districts.forEach((q, n) => {
    if (!here(q)) return;
    g.fillStyle = dark.has(n) ? C.inconnu : SOILS[n % SOILS.length]!;
    g.fill(q.path);
    if (!q.points.length || !map.districts[n]!.contour) return;
    g.strokeStyle = C.limite;
    g.lineWidth = 1.6;
    g.stroke(q.path);
  });
  for (const t of terrains) {
    if (!here(t) || dark.has(areaAt(map, t.mid.x, t.mid.z)) || !LANDS[t.kind]) continue;
    g.fillStyle = LANDS[t.kind]!;
    g.fill(t.path);
  }
  // Le bassin de la vieille ville, au ras du quai, puis la mer et la rivière.
  if (map.water[0]) box(map.water[0], C.eau);
  for (const s of water) {
    if (!here(s)) continue;
    g.fillStyle = C.eau;
    g.fill(s.path);
    g.strokeStyle = C.bord;
    g.lineWidth = detail ? 1 : 1.8;
    g.stroke(s.path);
  }
  // Quartier inconnu : ses grandes rues seulement, à leur vraie largeur.
  const main = map.ways.filter((q) => !q.lines && isMain(map, q)).map((q) => q.band), wide = map.ways.filter((q) => !q.lines && q.kind === 'avenue').map((q) => q.band), within = (r: CellRect, x: number, z: number) => x >= r.cx && x < r.cx + r.w && z >= r.cz && z < r.cz + r.d;
  const shown = (x: number, z: number) => !dark.size || !dark.has(areaAt(map, x, z)) || main.some((r) => within(r, x, z));
  // La vieille ville est en cases. Celles de même sol font une seule bande. Le reste est en lignes nettes, plus bas.
  const o = map.origin, colorAt = (x: number, z: number): string | null => {
    const code = map.ground[cellIndex(map, x, z)]!, color = GROUND[code];
    return color && shown(x, z) ? (code === ROAD && wide.some((r) => within(r, x, z)) ? C.avenue : color) : null;
  };
  for (let z = Math.max(o.cz, z0), low = Math.min(o.cz + o.d, z0 + d); z < low; z++) {
    for (let x = Math.max(o.cx, x0), end = Math.min(o.cx + o.w, x0 + w); x < end;) {
      const color = colorAt(x, z);
      let to = x + 1;
      while (to < end && colorAt(to, z) === color) to++;
      if (color) { g.fillStyle = color; g.fillRect(x, z, to - x, 1.04); }
      x = to;
    }
  }
  const forms = formsOf(map).filter((f) => here(f) && (f.main || !dark.size || !dark.has(areaAt(map, f.at.x, f.at.z))));
  g.fillStyle = C.trottoir;
  for (const f of forms) g.fill(f.walk);
  for (const rank of RANKS) {
    const own = forms.filter((f) => f.rank === rank);
    // Un bord sombre détache l'autoroute de tout ce qu'elle croise.
    if (rank === 'autoroute') { g.strokeStyle = C.lisere; g.lineWidth = detail ? 2.4 : 5; for (const f of own) g.stroke(f.road); }
    // De près, elle est large : sa teinte se calme.
    g.fillStyle = rank === 'autoroute' && detail ? C.autoroutePres : PAVED[rank];
    for (const f of own) g.fill(f.road);
  }
  for (const f of forms) { g.fillStyle = f.rank === 'autoroute' ? C.lisere : C.herbe; g.fill(f.grass); }
  for (const { over, rank } of forms) if (over) { g.fillStyle = C.lisere; g.fill(over.edge); g.fillStyle = rank === 'autoroute' && detail ? C.autoroutePres : PAVED[rank]; g.fill(over.road); }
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
    // De loin, une masse claire : on voit où la ville est dense.
    box(b.rect, C.arete, 0.15);
    if (detail) box(b.rect, C.bati, detail === 3 ? 0.4 : 0.5);
    g.restore();
  }
  return { image, x: x0, z: z0, w, d };
}
