/**
 * Ponts et échangeurs : un étage de circulation au-dessus du sol. Propriétaire : architecte.
 * La grille de la carte reste celle du sol. Une rampe y est un mur dès qu'on ne passe plus dessous ; sous le tablier, on passe. Un véhicule
 * porte son niveau dans sa place (`pos.level`) et le change tout seul : il monte en prenant la rampe par son pied, jamais autrement.
 * Personne ne marche là-haut : on descend au sol, à côté du pont, et on y remonte de même (`boarding.ts`).
 */
import type { Lane, LaidStreet, MapDef, Vec2 } from '../types';
import { INSIDE } from '../query';

type Level = 0 | 1 | 2;

/** Hauteur du tablier, celle sous laquelle rien ne passe plus, et celle où une rampe devient un obstacle, en mètres. */
export const DECK = 5.2, CLEAR = 3.9, STEP_UP = 0.45;
/** Sol plat devant une rampe, déjà compté dans le pont : une voiture à cheval n'y accroche rien. En mètres. */
const APRON = 9;
/** Bord : la barrière. */
const RAIL = 0.6;

/** Où est ce point sur la rue, au plus près : distance le long, et écart à droite. */
function onStreet(s: LaidStreet, p: Vec2): { at: number; off: number } | null {
  let best: { at: number; off: number } | null = null, gap = Infinity, at = 0;
  for (let i = 1; i < s.path.length; i++) {
    const a = s.path[i - 1], b = s.path[i], dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz), t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (len * len)));
    const d = Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t);
    if (d < gap) { gap = d; best = { at: at + t * len, off: Math.sign((p.z - a.z) * dx - (p.x - a.x) * dz) * d }; }
    at += len;
  }
  return best;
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
    const half = Math.max(-s.curb[0], s.curb[1]) + 2, xs = s.path.map((p) => p.x), zs = s.path.map((p) => p.z);
    for (let z = Math.floor(Math.min(...zs) - half); z <= Math.max(...zs) + half; z++) for (let x = Math.floor(Math.min(...xs) - half); x <= Math.max(...xs) + half; x++) {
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
/** Glissières : le milieu d'une autoroute, au sol, est un mur bas, échangeurs compris : on n'y fait pas demi-tour. */
export function buildRails(streets: readonly LaidStreet[], wall: (cx: number, cz: number) => void): void {
  for (const s of streets) {
    if (s.median?.kind !== 'glissiere' || s.pont) continue;
    const mid = (s.median.edges[0] + s.median.edges[1]) / 2;
    let at = 0;
    for (let i = 1; i < s.path.length; i++) {
      const a = s.path[i - 1], b = s.path[i], len = Math.hypot(b.x - a.x, b.z - a.z), dx = (b.x - a.x) / len, dz = (b.z - a.z) / len;
      for (let t = 0; t < len; t += 0.4) if (at + t >= s.through[0] && at + t <= s.through[1]) wall(Math.floor(a.x + dx * t - dz * mid), Math.floor(a.z + dz * t + dx * mid));
      at += len;
    }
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
