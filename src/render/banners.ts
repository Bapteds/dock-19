/** Où pendent les étendards des rues tenues (`turf.ts`) : quels lampadaires, quels mâts, et ce qui les cache. Sans écran : se vérifie hors du jeu. */
import { cellAt, groundAt, inRect, rectCenter } from '../core/query';
import type { MapDef, StreetId, Vec2 } from '../core/types';
import { ASSETS } from '../data';

/** Taille de l'étoffe et hauteur où elle est pendue. */
export const WIDE = 1.15, TALL = 2.15, TOP = 4.5;
/** Étendards par rue, et rayon où l'on cherche ses lampadaires. */
const PER_STREET = 9;
export const REACH = 62;
/** Pente de la caméra à pied (43 degrés). */
const RISE = 0.93;
/** `spin` : léger écart de pose, pour que tous ne soient pas au cordeau. `sides` : côté du mât où il pend, par quart de caméra ; 0 = pas encore cherché. */
export interface Post { x: number; z: number; spin: number; mast: boolean; sides: number[] }
export interface Block { x: number; z: number; w: number; d: number; angle: number; h: number }
export interface Placed { id: StreetId; center: Vec2; posts: Post[]; paint: Vec2[] }

/** Un arbre compte plus large que lui : la moitié d'un étendard caché ne se lit pas. `arbre` peut être dessiné en grand le long d'une avenue. */
export const blocksOf = (map: MapDef): Block[] => [
  ...map.buildings.map((b): Block => ({ ...rectCenter(b.rect), w: b.rect.w - 1, d: b.rect.d - 1, angle: b.angle ?? 0, h: ASSETS[b.asset].size[1] })),
  ...map.objects.filter((o) => /^(arbre|cypres)|palmier/.test(o.asset)).map((o): Block => { const [w, h, d] = ASSETS[o.asset].size; return { ...rectCenter(o.rect), w: w + WIDE, d: d + WIDE, angle: 0, h: o.asset === 'arbre' ? ASSETS.arbre_avenue.size[1] : h }; }),
];

/** Du point, le regard vers la caméra bute-t-il sur un mur ou un arbre ? `rise` : hauteur gagnée par mètre au sol. */
function hidden(blocks: readonly Block[], x: number, y: number, z: number, yaw: number, rise: number): boolean {
  for (const b of blocks) {
    const reach = (b.h - y) / rise, far = Math.hypot(b.x - x, b.z - z) - Math.hypot(b.w, b.d) / 2;
    if (far > reach) continue;
    const c = Math.cos(b.angle), s = Math.sin(b.angle);
    for (let k = 0.6; k < reach; k += 0.6) {
      const dx = x + Math.sin(yaw) * k - b.x, dz = z + Math.cos(yaw) * k - b.z;
      if (Math.abs(dx * c - dz * s) < b.w / 2 && Math.abs(dx * s + dz * c) < b.d / 2) return true;
    }
  }
  return false;
}

/** Le côté du mât d'où il se voit : à droite d'abord, sinon à gauche. 0 : caché des deux côtés. */
export function sideOf(blocks: readonly Block[], p: Vec2, yaw: number, rise: number): number {
  const near = blocks.filter((b) => Math.hypot(b.x - p.x, b.z - p.z) < 60), c = Math.cos(yaw) * (WIDE / 2 + 0.12), s = -Math.sin(yaw) * (WIDE / 2 + 0.12), y = TOP - TALL / 2;
  return [1, -1].find((k) => !hidden(near, p.x + c * k, y, p.z + s * k, yaw, rise)) ?? 0;
}

/**
 * Chaque lampadaire va à la rue la plus proche : ceux que `seen` voit depuis la caméra d'abord, neuf au plus.
 * Une rue où l'on en verrait moins de trois plante ses propres mâts, là où passent les gens. Et par où qu'on arrive, on en voit un.
 */
export function placeBanners(map: MapDef, blocks: readonly Block[]): Placed[] {
  const seen = (p: Vec2) => sideOf(blocks, p, Math.PI / 4, RISE) !== 0;
  const list = map.streetIds.map((id): Placed => {
    const d = map.streets[id];
    return { id, center: rectCenter(d.captureZone), posts: [], paint: [rectCenter(d.captureZone), ...d.patrol.filter((_, i) => i % 2 === 0)] };
  });
  const lamps: Vec2[] = [];
  const found = new Map<Placed, { post: Post; d: number }[]>(list.map((s) => [s, []]));
  for (const o of map.objects) {
    if (o.asset !== 'lampadaire' && o.asset !== 'candelabre_parvis') continue;
    const p = rectCenter(o.rect);
    lamps.push(p);
    let best: { s: Placed; d: number } | null = null;
    for (const s of list) {
      const d = inRect(p, map.streets[s.id].band) ? 0 : Math.hypot(p.x - s.center.x, p.z - s.center.z);
      if (d < REACH && d < (best?.d ?? Infinity) && (d === 0 || inRect(p, map.streets[s.id].area))) best = { s, d };
    }
    if (best) found.get(best.s)!.push({ post: lampPost(p), d: Math.hypot(p.x - best.s.center.x, p.z - best.s.center.z) });
  }
  for (const [s, posts] of found) {
    for (const p of posts) if (!seen(p.post)) p.d += REACH * 2;
    s.posts = posts.sort((a, b) => a.d - b.d).slice(0, PER_STREET).map((p) => p.post);
    const clear = posts.filter((p) => p.d < REACH * 2).length, { civilianSpawns } = map.streets[s.id];
    if (clear < 3) s.posts.push(...civilianSpawns.filter(seen).slice(0, 5 - clear).map(mastPost));
  }
  for (const s of list) {
    const own = new Set(found.get(s)!.map((p) => key(p.post))), others = new Set([...found].filter(([o]) => o !== s).flatMap(([, posts]) => posts.map((p) => key(p.post))));
    welcome(map, blocks, s, lamps.filter((p) => own.has(key(p)) || !others.has(key(p))));
  }
  return list;
}
const key = (p: Vec2) => `${p.x},${p.z}`;
const lampPost = ({ x, z }: Vec2): Post => ({ x, z, spin: ((Math.abs(x * 7.3 + z * 3.1) % 1) - 0.5) * 0.3, mast: false, sides: [0, 0, 0, 0] });
const mastPost = ({ x, z }: Vec2): Post => ({ x, z, spin: 0, mast: true, sides: [0, 0, 0, 0] });

/**
 * Chaque arrivée d'où l'on ne voit aucun étendard en reçoit un : à un lampadaire de la rue s'il y en a un à l'image, sinon à un mât planté
 * au bord du trottoir. Celui qui sert le plus d'arrivées d'abord, puis celui qui se voit aussi quand on tourne la caméra.
 */
function welcome(map: MapDef, blocks: readonly Block[], s: Placed, lamps: readonly Vec2[]): void {
  const yaws = [0, 1, 2, 3].map((q) => Math.PI / 4 + (q * Math.PI) / 2), local = blocks.filter((b) => Math.hypot(b.x - s.center.x, b.z - s.center.z) < REACH + 60), sides = new Map<string, boolean>();
  const clear = (p: Vec2, yaw: number) => { const k = `${key(p)},${yaw}`; let v = sides.get(k); if (v === undefined) sides.set(k, (v = sideOf(local, p, yaw, RISE) !== 0)); return v; };
  const shows = (p: Vec2, eye: Vec2, yaw: number) => inFrame(p, eye, yaw) && clear(p, yaw);
  let blind = arrivalsOf(map, s.id).filter((eye) => !s.posts.some((p) => shows(p, eye, yaws[0])));
  if (!blind.length) return;
  const near = (p: Vec2) => Math.hypot(p.x - s.center.x, p.z - s.center.z) < COMING + 6;
  let masts: Vec2[] | null = null;
  while (blind.length) {
    let best: { p: Vec2; mast: boolean; score: number } | null = null;
    for (const mast of [false, true]) {
      for (const p of mast ? (masts ??= kerbs(map, s.center)) : lamps) {
        const away = Math.hypot(p.x - s.center.x, p.z - s.center.z) * 0.3, hope = blind.filter((eye) => inFrame(p, eye, yaws[0])).length * 100 + 40 - away;
        // Trop peu d'arrivées en vue pour faire mieux : rien à chercher.
        if (!near(p) || hope <= (best?.score ?? 0) || s.posts.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < 5)) continue;
        const eyes = blind.filter((eye) => shows(p, eye, yaws[0]));
        if (!eyes.length) continue;
        const score = eyes.length * 100 + 10 * yaws.filter((yaw) => shows(p, eyes[0], yaw)).length - away;
        if (score > (best?.score ?? -Infinity)) best = { p, mast, score };
      }
      if (best) break;
    }
    if (!best) return;
    s.posts.push(best.mast ? mastPost(best.p) : lampPost(best.p));
    const { p } = best;
    blind = blind.filter((eye) => !shows(p, eye, yaws[0]));
  }
}
/** Où planter un mât : à un mètre de la chaussée, sur un sol libre, loin des portes, des passages et des objets. */
function kerbs(map: MapDef, mid: Vec2): Vec2[] {
  const out: Vec2[] = [], far = COMING + 6, close = (p: Vec2) => Math.hypot(p.x - mid.x, p.z - mid.z) < far + 6;
  const things = map.objects.map((o) => rectCenter(o.rect)).filter(close), doors = [...map.entrances.map((e) => e.pos), ...map.homes.map((h) => h.doorOutside)].filter(close), walks = map.roads.crosswalks.map((c) => c.rect);
  const road = (x: number, z: number) => groundAt(map, x, z) === 'route';
  for (let cz = Math.floor(mid.z - far); cz <= mid.z + far; cz++) for (let cx = Math.floor(mid.x - far); cx <= mid.x + far; cx++) {
    // Un point sur deux suffit.
    if ((cx + cz) % 2) continue;
    const p = { x: cx + 0.5, z: cz + 0.5 }, ground = groundAt(map, p.x, p.z), at = (o: Vec2, by: number) => Math.hypot(o.x - p.x, o.z - p.z) < by;
    if (ground === 'route' || ground === 'eau' || ground === 'interieur' || cellAt(map, p.x, p.z) !== 'libre') continue;
    if (road(p.x + 1, p.z) || road(p.x - 1, p.z) || road(p.x, p.z + 1) || road(p.x, p.z - 1) || ![2, -2].some((k) => road(p.x + k, p.z) || road(p.x, p.z + k))) continue;
    if (things.some((o) => at(o, 1.6)) || doors.some((o) => at(o, 3)) || walks.some((w) => inRect(p, { cx: w.cx - 1, cz: w.cz - 1, w: w.w + 2, d: w.d + 2 }))) continue;
    out.push(p);
  }
  return out;
}

/** On arrive dans une rue quand on est à cette distance de sa zone, en mètres. Deux voies plus proches que `SAME` font la même arrivée. */
const COMING = 30, SAME = 9;
/** Les voies de la carte, point par point, et celles qui mènent à chacune. Lues une fois pour toutes les rues. */
interface Ways { dense: Vec2[][]; before: Map<number, number[]> }
const ways = new WeakMap<MapDef, Ways>();
function waysOf(map: MapDef): Ways {
  let w = ways.get(map);
  if (!w) {
    const before = new Map<number, number[]>();
    for (const l of map.roads.lanes) for (const n of l.next) { const list = before.get(n); if (list) list.push(l.id); else before.set(n, [l.id]); }
    ways.set(map, (w = { dense: map.roads.lanes.map((l) => steps(l.points)), before }));
  }
  return w;
}
/** Là où l'on entre dans cette rue, par toutes les voies qui mènent à sa zone, dans un sens ou dans l'autre. */
export function arrivalsOf(map: MapDef, id: StreetId): Vec2[] {
  const { captureZone: z } = map.streets[id], mid = rectCenter(z), { lanes } = map.roads, out: Vec2[] = [];
  const far = (p: Vec2) => Math.hypot(p.x - mid.x, p.z - mid.z), near = { cx: z.cx - 3, cz: z.cz - 3, w: z.w + 6, d: z.d + 6 };
  const { dense, before } = waysOf(map), along = (lane: number, way: number) => (way > 0 ? dense[lane] : [...dense[lane]].reverse());
  for (const way of [1, -1]) {
    // Depuis la zone, on suit chaque voie jusqu'à en être sorti.
    const queue: { lane: number; from: number }[] = [], met = new Set<number>();
    for (const l of lanes) if (dense[l.id].some((p) => inRect(p, near))) queue.push({ lane: l.id, from: along(l.id, way).findIndex((p) => inRect(p, near)) });
    for (const { lane, from } of queue) {
      if (met.has(lane)) continue;
      met.add(lane);
      const l = lanes[lane], gone = along(lane, way).slice(from).find((p) => far(p) >= COMING);
      if (!gone) queue.push(...(way > 0 ? l.next : before.get(lane) ?? []).map((n) => ({ lane: n, from: 0 })));
      else if (!out.some((o) => Math.hypot(o.x - gone.x, o.z - gone.z) < SAME)) out.push(gone);
    }
  }
  // Une place sans chaussée : on y vient de partout, à pied.
  if (!out.length) for (let k = 0; k < 8; k++) { const a = (k * Math.PI) / 4, p = { x: mid.x + Math.sin(a) * COMING, z: mid.z + Math.cos(a) * COMING }; if (cellAt(map, p.x, p.z) === 'libre' && groundAt(map, p.x, p.z) !== 'interieur') out.push(p); }
  return out;
}
/** Une ligne, point par point, tous les mètres. */
function steps(points: readonly Vec2[]): Vec2[] {
  const out: Vec2[] = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z)));
    for (let k = 0; k < n; k++) out.push({ x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n });
  }
  return [...out, points[points.length - 1]];
}

/** Demi-image à pied, en mètres : 26 de haut, un peu rognée pour que l'étendard soit entier, même sur un écran étroit. */
const HALF = { w: 17.5, h: 11.5 };
/** Un étendard pendu là est-il à l'image quand on est en `eye` ? Le coin du plan de la ville et de la fiche du joueur ne compte pas. */
export function inFrame(p: Vec2, eye: Vec2, yaw: number): boolean {
  const dx = p.x - eye.x, dz = p.z - eye.z, u = dx * Math.cos(yaw) - dz * Math.sin(yaw), slope = Math.atan(RISE), ground = -(dx * Math.sin(yaw) + dz * Math.cos(yaw)) * Math.sin(slope);
  const low = ground + (TOP - TALL) * Math.cos(slope), high = ground + TOP * Math.cos(slope);
  return Math.abs(u) < HALF.w && low > -HALF.h && high < HALF.h && !(u < -12.5 && low < -4.5) && !(u < -4 && low < -8);
}
