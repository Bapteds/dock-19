/**
 * Ponts et échangeurs : un étage de circulation au-dessus du sol. Propriétaire : architecte.
 * La grille de la carte reste celle du sol. Une rampe y est un mur dès qu'on ne passe plus dessous ; sous le tablier, on passe. Un véhicule
 * porte son niveau dans sa place (`pos.level`) et le change tout seul : il monte en prenant la rampe par son pied, jamais autrement.
 * Personne ne marche là-haut : on descend au sol, à côté du pont, et on y remonte de même (`boarding.ts`).
 */
import type { GroundKind, Lane, LaidStreet, MapDef, Vec2 } from '../types';
import { INSIDE } from '../query';

type Level = 0 | 1 | 2;

/** Hauteur du tablier, celle sous laquelle rien ne passe plus, et celle où une rampe devient un obstacle, en mètres. */
export const DECK = 5.2, CLEAR = 3.9, STEP_UP = 0.45;
/** Sol plat devant une rampe, déjà compté dans le pont : une voiture à cheval n'y accroche rien. En mètres. */
const APRON = 9;
/** Bord : la barrière. */
const RAIL = 0.6;

/** Tronçons d'une rue, comptés une fois : longueur, distance du début, et cadre de chaque groupe de `GROUP` tronçons (x0, z0, x1, z1). */
interface Measures { len: Float64Array; at: Float64Array; boxes: Float64Array; last: number }
const GROUP = 8;
const measured = new WeakMap<LaidStreet, Measures>();
function measuresOf(s: LaidStreet): Measures {
  let m = measured.get(s);
  if (!m) {
    const { path } = s, n = path.length, boxes = new Float64Array(Math.ceil(Math.max(0, n - 1) / GROUP) * 4);
    m = { len: new Float64Array(n), at: new Float64Array(n + 1), boxes, last: 1 };
    for (let i = 1; i < n; i++) { m.len[i] = Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z); m.at[i + 1] = m.at[i] + m.len[i]; }
    for (let g = 0; g < boxes.length / 4; g++) {
      const part = path.slice(g * GROUP, (g + 1) * GROUP + 1), xs = part.map((p) => p.x), zs = part.map((p) => p.z);
      boxes.set([Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)], g * 4);
    }
    measured.set(s, m);
  }
  return m;
}
/** Carré de la distance à un tronçon, sans rien d'autre. */
function gapTo(a: Vec2, b: Vec2, p: Vec2): number {
  const dx = b.x - a.x, dz = b.z - a.z, k = ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz), t = k > 0 ? (k < 1 ? k : 1) : 0, u = p.x - a.x - dx * t, v = p.z - a.z - dz * t;
  return u * u + v * v;
}
/** Où est ce point sur la rue, au plus près : distance le long, et écart à droite. */
function onStreet(s: LaidStreet, p: Vec2): { at: number; off: number } | null {
  const { path } = s;
  if (path.length < 2) return null;
  // Le tronçon trouvé au point d'avant donne une borne : tout ce qui est plus loin, avec un peu de marge, n'est pas mesuré.
  const m = measuresOf(s), { boxes, len: lens } = m;
  let near = gapTo(path[m.last - 1], path[m.last], p) + 1e-3, best = 0, gap = Infinity, along = 0, off = 0;
  for (let g = 0, first = 1; first < path.length; g += 4, first += GROUP) {
    const ex = Math.max(boxes[g] - p.x, 0, p.x - boxes[g + 2]), ez = Math.max(boxes[g + 1] - p.z, 0, p.z - boxes[g + 3]);
    if (ex * ex + ez * ez > near) continue;
    for (let i = first; i < Math.min(path.length, first + GROUP); i++) {
      const a = path[i - 1], b = path[i], rough = gapTo(a, b, p);
      if (rough > near) continue;
      const dx = b.x - a.x, dz = b.z - a.z, len = lens[i], t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (len * len)));
      const d = Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t);
      if (d < gap) { gap = d; best = i; near = Math.min(near, d * d + 1e-3); along = m.at[i] + t * len; off = Math.sign((p.z - a.z) * dx - (p.x - a.x) * dz) * d; }
    }
  }
  if (!best) return null;
  m.last = best;
  return { at: along, off };
}
/** Profil d'un pont à `at` mètres du début : une rampe adoucie en bas et en haut. null : hors du pont. */
export function profileOf(pont: NonNullable<LaidStreet['pont']>, at: number): number | null {
  const [up, deck, end, down] = pont;
  if (at < up - APRON || at > down + APRON) return null;
  const t = at < deck ? (at - up) / (deck - up) : at > end ? (down - at) / (down - end) : 1;
  if (t <= 0) return 0;
  // Moitié droite, moitié arrondie : la pente reste douce, sans cassure sous les roues.
  return DECK * (0.55 * t + 0.45 * t * t * (3 - 2 * t));
}
/** Où l'on passe dessous, en mètres depuis le début de la rue : là, le sol appartient à ce qui passe en bas. */
export function clearSpan(pont: NonNullable<LaidStreet['pont']>): [number, number] {
  let from = pont[1], to = pont[2];
  while (from > pont[0] && profileOf(pont, from - 0.5)! >= CLEAR) from -= 0.5;
  while (to < pont[3] && profileOf(pont, to + 0.5)! >= CLEAR) to += 0.5;
  return [from, to];
}
function boxOf(s: LaidStreet) {
  const half = Math.max(-s.curb[0], s.curb[1]) + 1, xs = s.path.map((p) => p.x), zs = s.path.map((p) => p.z);
  return { s, x0: Math.min(...xs) - half, z0: Math.min(...zs) - half, x1: Math.max(...xs) + half, z1: Math.max(...zs) + half };
}
const bridges = new WeakMap<MapDef, { s: LaidStreet; x0: number; z0: number; x1: number; z1: number }[]>();
function bridgesOf(map: MapDef) {
  let list = bridges.get(map);
  if (!list) {
    list = map.laid.streets.filter((s) => s.pont).map(boxOf);
    bridges.set(map, list);
  }
  return list;
}
/** Hauteur du pont en ce point, ou null s'il n'y en a pas. */
export function deckHeight(map: MapDef, p: Vec2): number | null {
  for (const { s, x0, z0, x1, z1 } of bridgesOf(map)) {
    if (p.x < x0 || p.z < z0 || p.x > x1 || p.z > z1) continue;
    const q = onStreet(s, p);
    if (!q || q.off < s.curb[0] - RAIL || q.off > s.curb[1] + RAIL) continue;
    const h = profileOf(s.pont!, q.at);
    if (h !== null) return h;
  }
  return null;
}
/** Hauteur d'une chose au-dessus du sol : 0 partout, sauf sur un pont. */
export const heightOf = (map: MapDef, p: Vec2): number => (p.level && p.level < INSIDE ? deckHeight(map, p) ?? 0 : 0);
/**
 * Niveau en `p` pour qui était au niveau `now` : 0 au sol, 1 sur une rampe, 2 sur le tablier, là où l'on passe aussi dessous. On ne quitte
 * le sol que par le pied d'une rampe : c'est toute la règle, et elle ne regarde qu'une case.
 */
export function levelAt(map: MapDef, p: Vec2, now: number): Level {
  if (!map.deck.size) return 0;
  const h = map.deck.get((Math.floor(p.z) - map.z0) * map.width + Math.floor(p.x) - map.x0);
  if (h === undefined) return 0;
  if (h === RAILING) return now as Level;
  return now ? (h < CLEAR ? 1 : 2) : h < STEP_UP ? 1 : 0;
}
/** Range le niveau d'une chose qui vient de bouger. Au sol, le champ n'existe pas : les parties restent petites. */
export function settleLevel(map: MapDef, p: Vec2): void {
  const level = levelAt(map, p, p.level ?? 0);
  if (level) p.level = level; else delete p.level;
}
/** L'un est sur un pont, l'autre dessous, ou ils ne sont pas au même étage : ils ne se voient pas et ne se touchent pas. */
export function apart(a: Vec2, b: Vec2): boolean {
  const p = a.level ?? 0, q = b.level ?? 0;
  return Math.max(p, q) >= INSIDE ? p !== q : Math.abs(p - q) === 2;
}
/** Niveau d'un point d'une voie : une voie de pont n'est en l'air que sur le tablier. */
export function levelOn(map: MapDef, lane: Lane, p: Vec2): Level {
  return lane.level === 1 ? levelAt(map, p, 1) : 0;
}

/** Un pont touche-t-il ce rectangle ? */
export const nearBridge = (map: MapDef, x: number, z: number, w: number, d: number): boolean => bridgesOf(map).some((b) => b.x1 > x && b.z1 > z && b.x0 < x + w && b.z0 < z + d);

/** Case d'un pont : sa hauteur, ou `RAILING` pour la barrière qui le borde. */
export const RAILING = -1;
/**
 * Les cases de tous les ponts, et par `wall` celles que leurs rampes bouchent au sol. Les piles sont à écrire comme du mobilier
 * (`objects` du quartier) : elles doivent éviter la rue du dessous.
 */
export function buildDeck(streets: readonly LaidStreet[], index: (cx: number, cz: number) => number | null, wall: (cx: number, cz: number, height: number) => void): Map<number, number> {
  const deck = new Map<number, number>();
  for (const s of streets) {
    if (!s.pont) continue;
    const half = Math.max(-s.curb[0], s.curb[1]) + 2, zs = s.path.map((p) => p.z), top = Math.floor(Math.min(...zs) - half), end = Math.max(...zs) + half;
    // Rangée par rangée, seulement la bande autour de la rue : une rue en biais laisse sinon des dizaines de milliers de cases pour rien.
    const rows = Array.from({ length: Math.floor(end) - top + 1 }, () => [Infinity, -Infinity] as [number, number]);
    for (let k = 1; k < s.path.length; k++) {
      const a = s.path[k - 1], b = s.path[k], x0 = Math.min(a.x, b.x) - half, x1 = Math.max(a.x, b.x) + half;
      for (let r = Math.max(0, Math.floor(Math.min(a.z, b.z) - half) - top); r < rows.length && r + top <= Math.max(a.z, b.z) + half; r++) { rows[r][0] = Math.min(rows[r][0], x0); rows[r][1] = Math.max(rows[r][1], x1); }
    }
    for (let z = top; z <= end; z++) for (let x = Math.floor(rows[z - top][0]); x <= rows[z - top][1]; x++) {
      const i = index(x, z), q = i === null ? null : onStreet(s, { x: x + 0.5, z: z + 0.5 }), h = q && profileOf(s.pont, q.at);
      if (i === null || !q || h === null) continue;
      const out = Math.max(s.curb[0] - q.off, q.off - s.curb[1]);
      if (out > RAIL + 1.2) continue;
      if (out <= 0) deck.set(i, h);
      else if (h > STEP_UP && !deck.has(i)) deck.set(i, RAILING);
      if (h > STEP_UP && h < CLEAR && out <= RAIL) wall(x, z, h);
    }
  }
  return deck;
}
/** Point d'une rue à `at` mètres du début, décalé de `off` vers la droite, et direction. */
function spotOn(s: LaidStreet, at: number, off: number): { p: Vec2; d: Vec2 } {
  let left = Math.max(0, at);
  for (let i = 1; ; i++) {
    const a = s.path[i - 1], b = s.path[i], len = Math.hypot(b.x - a.x, b.z - a.z);
    if (left > len && i < s.path.length - 1) { left -= len; continue; }
    const d = { x: (b.x - a.x) / len, z: (b.z - a.z) / len };
    return { p: { x: a.x + d.x * left - d.z * off, z: a.z + d.z * left + d.x * off }, d };
  }
}
/** Ce que les glissières, les piles, les tunnels et les péages lisent et écrivent sur la carte. Une case hors carte ne fait rien. */
export interface Works {
  wall: (cx: number, cz: number, kind: 'basse' | 'haute') => void;
  ground: (x: number, z: number) => GroundKind | null;
  index: (cx: number, cz: number) => number | null;
  deck: Map<number, number>;
}
const PAVED: readonly (GroundKind | null)[] = ['route', 'trottoir'], WET: readonly (GroundKind | null)[] = [...PAVED, 'eau'];
/**
 * Glissières. Celle du milieu est un mur bas, échangeurs et ponts compris : on n'y fait pas demi-tour. Celles des bords s'ouvrent où passe
 * une bretelle, comme leur image (`render/motorway.ts`, mêmes nombres).
 */
export function buildRails(streets: readonly LaidStreet[], { wall, ground, index, deck }: Works): void {
  for (const s of streets) {
    if (s.median?.kind === 'glissiere') {
      const mid = (s.median.edges[0] + s.median.edges[1]) / 2;
      for (let at = s.through[0]; at <= s.through[1]; at += 0.4) {
        const { p } = spotOn(s, at, mid), cx = Math.floor(p.x), cz = Math.floor(p.z), h = s.pont ? profileOf(s.pont, at) ?? 0 : 0;
        if (h <= STEP_UP) wall(cx, cz, 'basse');
        else { const i = index(cx, cz); if (i !== null) deck.set(i, RAILING); }
      }
    }
    if (s.kind !== 'autoroute' || s.pont) continue;
    const [from, to] = s.mouth, n = Math.max(1, Math.round((to - from) / 4)), step = (to - from) / n;
    for (const k of [0, 1] as const) {
      const off = s.curb[k] + (k ? 1 : -1) * Math.max(0.9, s.verge[k] - 0.4);
      for (let i = 0; i < n; i++) {
        const a = spotOn(s, from + i * step, off).p, b = spotOn(s, from + (i + 1) * step, off).p, at = (t: number) => ({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
        if ([0, 0.5, 1].some((t) => { const q = at(t); return PAVED.includes(ground(q.x, q.z)); })) continue;
        for (let t = 0; t < 1; t += 0.1) { const q = at(t); if (!PAVED.includes(ground(q.x, q.z))) wall(Math.floor(q.x), Math.floor(q.z), 'basse'); }
      }
    }
  }
}
/** Piles : deux colonnes sous le tablier, jamais sur une chaussée ni dans l'eau. Mêmes places que leur image (`render/bridge.ts`). */
export function buildPiers(streets: readonly LaidStreet[], { wall, ground }: Works): void {
  for (const s of streets) {
    if (!s.pont) continue;
    const [open, shut] = clearSpan(s.pont);
    let last = -Infinity;
    for (let at = open + 4; at < shut - 4; at += 1) {
      if (at - last < 11) continue;
      const row = [s.curb[0] + 1.3, s.curb[1] - 1.3].map((off) => spotOn(s, at, off).p);
      if (row.some((p) => [[0, 0], [1.3, 0], [-1.3, 0], [0, 1.3], [0, -1.3]].some(([x, z]) => WET.includes(ground(p.x + x, p.z + z))))) continue;
      for (const p of row) wall(Math.floor(p.x), Math.floor(p.z), 'haute');
      last = at;
    }
  }
}
/**
 * Bouts de route fermés, mêmes nombres que `render/motorway.ts`. Un péage barre toute la chaussée : cabines, puis barrières. Un tunnel n'a
 * que ses murs : la circulation en sort.
 */
export function buildEnds(streets: readonly LaidStreet[], ends: readonly { street: string; kind: 'tunnel' | 'peage' }[], { wall }: Works): void {
  for (const e of ends) {
    const s = streets.find((o) => o.id === e.street);
    if (!s) continue;
    const box = (off: number, ahead: number, wide: number, long: number, kind: 'basse' | 'haute') => {
      for (let u = -wide / 2 + 0.25; u < wide / 2; u += 0.5) for (let v = -long / 2 + 0.25; v < long / 2; v += 0.5) { const { p } = spotOn(s, s.length + ahead + v, off + u); wall(Math.floor(p.x), Math.floor(p.z), kind); }
    };
    if (e.kind === 'tunnel') { for (const off of [s.curb[0] - 1.7, s.curb[1] + 1.7]) box(off, -4.5, 1.4, 9, 'haute'); continue; }
    const lanes = [...s.lanes].sort((a, b) => a.at - b.at);
    for (const l of lanes) box(l.at, -12.5, l.width, 0.5, 'basse');
    for (const off of [s.curb[0] - 1.6, ...lanes.slice(1).map((l, i) => (lanes[i].at + lanes[i].width / 2 + l.at - l.width / 2) / 2), s.curb[1] + 1.6]) box(off, -11, 1, 9, 'haute');
  }
}

/** Sur la chaussée d'une autoroute, pas sur le pont qui la franchit. */
const motorways = new WeakMap<MapDef, { s: LaidStreet; x0: number; z0: number; x1: number; z1: number }[]>();
export function onMotorway(map: MapDef, p: Vec2): boolean {
  let list = motorways.get(map);
  if (!list) motorways.set(map, (list = map.laid.streets.filter((s) => s.kind === 'autoroute').map(boxOf)));
  return list.some(({ s, x0, z0, x1, z1 }) => {
    if (p.x < x0 || p.z < z0 || p.x > x1 || p.z > z1 || (p.level === 2 && !s.pont)) return false;
    const q = onStreet(s, p);
    return !!q && q.off >= s.curb[0] && q.off <= s.curb[1];
  });
}
