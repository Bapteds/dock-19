/** Les deux graphes de l'itinéraire, à pied et en voiture, et la recherche du meilleur chemin. Propriétaire : dev-carte. Purs. */
import { NAV } from '../../data';
import { cellAt, cellIndex, distance, inMap, inRect, rectDistance } from '../query';
import { CELL_KINDS, GROUND_KINDS, type Lane, type MapDef, type NavGraph, type Vec2, type WayId } from '../types';
import { lineOf, pointOn, walkLinks } from '../world';

const { pace, light, yield: give } = NAV.drive;
const { every, everyLine, extra, extraClosed, links: LINKS } = NAV.crossing;
/** Milieu du trottoir, depuis le bord de la bande. */
const SIDEWALK = 1.5;

/** Allure du joueur sur une voie, en m/s, et secondes d'attente au bout. */
export const paceOf = (l: Lane): number => l.speed * pace[l.fast ? 1 : 0];
export const waitOf = (map: MapDef, l: Lane): number => (l.stopAt === null ? 0 : map.roads.junctions[l.stopAt]!.control === 'feux' ? light : l.yields ? give : 0);

/** Un graphe à plat, pour chercher vite. `top` : le coût d'un mètre à vol d'oiseau, au mieux. */
export interface Net {
  x: Float64Array; z: Float64Array; first: Int32Array; to: Int32Array; cost: Float64Array; top: number;
  /** Brouillon de la recherche en cours : `seen` et `done` portent son numéro, `turn`. */
  best: Float64Array; before: Int32Array; seen: Int32Array; done: Int32Array; turn: number;
  /** Le même graphe à l'envers, et les coûts entre chaque nœud et quatre coins du réseau (`corners`). */
  posts: { from: Float64Array; to: Float64Array }[];
}
interface Own { graph: NavGraph; net: Net; /** Nœuds des chemins de terre, que `walkAccess` ne connaît pas. */ trail: number[] }
function flat(graph: NavGraph, top: number, price: (from: number, cost: number) => number): Net {
  const n = graph.nodes.length, first = new Int32Array(n + 1);
  graph.links.forEach((l, i) => { first[i + 1] = first[i]! + l.length; });
  const to = new Int32Array(first[n]!), cost = new Float64Array(first[n]!);
  graph.links.forEach((l, i) => l.forEach((k, j) => { to[first[i]! + j] = k.to; cost[first[i]! + j] = price(i, k.cost); }));
  const net: Net = {
    x: Float64Array.from(graph.nodes, (p) => p.x), z: Float64Array.from(graph.nodes, (p) => p.z), first, to, cost, top,
    best: new Float64Array(n), before: new Int32Array(n), seen: new Int32Array(n), done: new Int32Array(n), turn: 0, posts: [],
  };
  net.posts = corners(net);
  return net;
}

const roads = new WeakMap<MapDef, Own>(), feet = new WeakMap<MapDef, Own>();
/**
 * À pied : trottoirs, passages, ruelles et cours (`world.walkLinks`), plus la traversée d'une petite rue hors des passages, qui
 * coûte `crossing.extra` mètres de plus : elle ne sert que si le détour serait absurde. Jamais sur une avenue, jamais l'autoroute.
 * En voiture : un nœud par voie de `map.roads`, à son début, et un lien vers chaque voie qui la suit.
 * Construit une fois par carte. Coûts en mètres ; la recherche compte la voiture en secondes.
 */
export function roadNet(map: MapDef): Own {
  let own = roads.get(map);
  if (own) return own;
  const { lanes } = map.roads, laid = streetWays(map);
  const wayOf = ({ points: [a], junction, street }: Lane): WayId | null =>
    junction === null ? (street ? laid.get(street) : map.ways.find((w) => !w.lines && rectDistance(a!, w.band) === 0)?.id) ?? null : null;
  const graph: NavGraph = {
    nodes: lanes.map((l) => ({ ...l.points[0]! })),
    links: lanes.map((l) => { const wayId = wayOf(l); return l.next.map((to) => ({ to, cost: l.length, wayId })); }),
  };
  own = { graph, net: flat(graph, 1 / lanes.reduce((n, l) => Math.max(n, paceOf(l)), 1), (i, cost) => cost / paceOf(lanes[i]!) + waitOf(map, lanes[i]!)), trail: [] };
  roads.set(map, own);
  return own;
}
const streetWays = (map: MapDef) => new Map(map.ways.flatMap((w) => w.lines?.map((l) => [l.street, w.id] as const) ?? []));

const FREE = CELL_KINDS.indexOf('libre'), ROAD = GROUND_KINDS.indexOf('route'), INDOORS = GROUND_KINDS.indexOf('interieur');
/** Un homme va tout droit de `a` à `b` sans quitter le trottoir. */
export function clearWalk(map: MapDef, a: Vec2, b: Vec2): boolean {
  const len = distance(a, b), n = Math.max(1, Math.ceil(len / 0.4)), sx = len ? (-(b.z - a.z) / len) * 0.3 : 0, sz = len ? ((b.x - a.x) / len) * 0.3 : 0;
  for (let k = 0; k <= n; k++) {
    const x = a.x + ((b.x - a.x) * k) / n, z = a.z + ((b.z - a.z) * k) / n;
    for (let side = -1; side <= 1; side++) {
      const px = Math.floor(x + sx * side), pz = Math.floor(z + sz * side);
      if (!inMap(map, px, pz)) return false;
      const i = cellIndex(map, px, pz);
      if (map.cells[i] !== FREE || map.ground[i] === ROAD || map.ground[i] === INDOORS) return false;
    }
  }
  return true;
}

/** Cases autour d'un lien où l'on cherche à contourner, de près puis de plus loin ; part de lien coupée que l'on tolère, et recul d'un nœud pris dans un obstacle, en mètres. */
const MARGINS = [14, 40], GRAZE = 0.15, STEP_ASIDE = 5;
const solid = (map: MapDef, x: number, z: number): boolean => {
  if (!inMap(map, x, z)) return true;
  const i = cellIndex(map, Math.floor(x), Math.floor(z));
  return map.cells[i] !== FREE || map.ground[i] === INDOORS;
};
/** Mètres de la ligne droite qui passent dans un mur, un muret ou l'eau. */
function blocked(map: MapDef, a: Vec2, b: Vec2): number {
  const len = distance(a, b), n = Math.max(1, Math.ceil(len / 0.1));
  let hit = 0;
  for (let k = 1; k < n; k++) if (solid(map, a.x + ((b.x - a.x) * k) / n, a.z + ((b.z - a.z) * k) / n)) hit++;
  return (hit * len) / n;
}
/** La place libre la plus proche, sur le trottoir s'il y en a. */
function aside(map: MapDef, p: Vec2): Vec2 {
  let best = p, least = Infinity;
  for (let dz = -STEP_ASIDE; dz <= STEP_ASIDE; dz++) for (let dx = -STEP_ASIDE; dx <= STEP_ASIDE; dx++) {
    const q = { x: Math.floor(p.x) + dx + 0.5, z: Math.floor(p.z) + dz + 0.5 };
    if (solid(map, q.x, q.z)) continue;
    const far = distance(p, q) + (map.ground[cellIndex(map, Math.floor(q.x), Math.floor(q.z))] === ROAD ? STEP_ASIDE * 2 : 0);
    if (far < least) { least = far; best = q; }
  }
  return best;
}
/** Le lien marche déjà sur la chaussée : son détour le peut aussi. */
function onRoad(map: MapDef, a: Vec2, b: Vec2): boolean {
  const n = Math.max(1, Math.ceil(distance(a, b) / 0.5));
  for (let k = 0; k <= n; k++) {
    const x = Math.floor(a.x + ((b.x - a.x) * k) / n), z = Math.floor(a.z + ((b.z - a.z) * k) / n);
    if (inMap(map, x, z) && map.ground[cellIndex(map, x, z)] === ROAD) return true;
  }
  return false;
}
/** Les coins à prendre pour aller de `a` à `b` sans rien traverser, sans marcher sur la chaussée si le lien ne le fait pas. null : pas de détour court. */
function bypass(map: MapDef, a: Vec2, b: Vec2, margin: number, road: boolean): Vec2[] | null {
  const x0 = Math.floor(Math.min(a.x, b.x)) - margin, z0 = Math.floor(Math.min(a.z, b.z)) - margin;
  const w = Math.floor(Math.max(a.x, b.x)) + margin - x0 + 1, h = Math.floor(Math.max(a.z, b.z)) + margin - z0 + 1;
  const start = (Math.floor(a.z) - z0) * w + Math.floor(a.x) - x0, goal = (Math.floor(b.z) - z0) * w + Math.floor(b.x) - x0;
  const open = (i: number): boolean => {
    if (i === start || i === goal) return true;
    const x = x0 + (i % w) + 0.5, z = z0 + Math.floor(i / w) + 0.5;
    return !solid(map, x, z) && (road || map.ground[cellIndex(map, Math.floor(x), Math.floor(z))] !== ROAD);
  };
  const best = new Float64Array(w * h).fill(Infinity), before = new Int32Array(w * h).fill(-1), done = new Uint8Array(w * h);
  heaped = 0;
  best[start] = 0;
  push(0, start);
  while (heaped && !done[goal]) {
    const i = pop(), x = i % w, z = Math.floor(i / w);
    if (done[i]) continue;
    done[i] = 1;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if ((!dx && !dz) || x + dx < 0 || z + dz < 0 || x + dx >= w || z + dz >= h) continue;
      const next = i + dz * w + dx, value = best[i]! + (dx && dz ? Math.SQRT2 : 1);
      if (value >= best[next]! || !open(next) || (dx && dz && (!open(i + dx) || !open(i + dz * w)))) continue;
      best[next] = value;
      before[next] = i;
      push(value, next);
    }
  }
  if (!done[goal]) return null;
  const cells: Vec2[] = [b];
  for (let i = before[goal]!; i >= 0 && i !== start; i = before[i]!) cells.push({ x: x0 + (i % w) + 0.5, z: z0 + Math.floor(i / w) + 0.5 });
  cells.push(a);
  cells.reverse();
  // Tendu : on ne garde que les coins.
  const out: Vec2[] = [];
  for (let i = 0; i < cells.length - 1; ) {
    let k = cells.length - 1;
    while (k > i + 1 && blocked(map, cells[i]!, cells[k]!) > 0) k--;
    if (k < cells.length - 1) out.push(cells[k]!);
    i = k;
  }
  return out;
}

/** Autour d'une traversée, jusqu'où l'on cherche le trottoir, en mètres. */
const NEAR = 48;
/** Entre deux nœuds d'un chemin de terre, en mètres. */
const STRIDE = 20;
/** Les nœuds de chemin où l'on va tout droit depuis `p`. */
export function trailNear(map: MapDef, p: Vec2): Entry[] {
  const { graph, trail } = footNet(map);
  return trail.map((to) => ({ to, cost: distance(p, graph.nodes[to]!) })).filter((n) => n.cost <= NEAR && clearWalk(map, p, graph.nodes[n.to]!));
}
export function footNet(map: MapDef): Own {
  let own = feet.get(map);
  if (own) return own;
  const base = walkLinks(map), graph: NavGraph = { nodes: [...base.nodes], links: base.links.map((l) => [...l]) };
  // Un nœud posé dans un obstacle fait un pas de côté. Les portes ne bougent pas.
  const nodes = graph.nodes.slice(), moved = new Set<number>();
  for (let i = map.entrances.length; i < nodes.length; i++) {
    const p = nodes[i]!, free = solid(map, p.x, p.z) ? aside(map, p) : p;
    if (free !== p) { nodes[i] = graph.nodes[i] = free; moved.add(i); }
  }
  if (moved.size) graph.links = graph.links.map((l, i) => l.map((k) => (moved.has(i) || moved.has(k.to) ? { ...k, cost: distance(nodes[i]!, nodes[k.to]!) } : k)));
  // Les coins de trottoir, rangés par carrés : on ne regarde que ceux d'à côté.
  const tiles = new Map<number, number[]>(), key = (x: number, z: number) => (Math.floor(x / NEAR) + 512) * 1024 + Math.floor(z / NEAR) + 512;
  nodes.forEach((p, i) => { const k = key(p.x, p.z), l = tiles.get(k); if (l) l.push(i); else tiles.set(k, [i]); });
  /** Du plus près au plus loin. */
  const around = (p: Vec2): Entry[] => {
    const near: Entry[] = [];
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const to of tiles.get(key(p.x + i * NEAR, p.z + j * NEAR)) ?? []) {
      const cost = distance(p, nodes[to]!);
      if (cost <= NEAR) near.push({ to, cost });
    }
    return near.sort((a, b) => a.cost - b.cost || a.to - b.to);
  };
  const access = (p: Vec2): Entry[] => {
    const out: Entry[] = [];
    for (const n of around(p)) if (clearWalk(map, p, nodes[n.to]!) && out.push(n) >= LINKS) break;
    return out;
  };
  const free = (p: Vec2) => cellAt(map, p.x, p.z) === 'libre';
  const join = (a: number, b: number, cost: number, wayId: WayId | null) => {
    graph.links[a]!.push({ to: b, cost, wayId });
    graph.links[b]!.push({ to: a, cost, wayId });
  };
  const cross = (pair: readonly [Vec2, Vec2], more: number, wayId: WayId) => {
    const ends = pair.map(access);
    if (ends.some((l) => !l.length)) return;
    const ids = pair.map((p) => { graph.links.push([]); return graph.nodes.push(p) - 1; });
    join(ids[0]!, ids[1]!, distance(...pair) + more, wayId);
    ends.forEach((list, i) => { for (const n of list) join(ids[i]!, n.to, n.cost, wayId); });
  };
  for (const way of map.ways) {
    if (way.kind !== 'rue' || way.lines) continue;
    const { cx, cz, w, d } = way.band, [from, size, side, wide] = way.axis === 'x' ? [cx, w, cz, d] : [cz, d, cx, w];
    for (let v = from + every / 2; v < from + size; v += every) {
      const at = (across: number): Vec2 => (way.axis === 'x' ? { x: Math.floor(v) + 0.5, z: across } : { x: across, z: Math.floor(v) + 0.5 });
      const pair = [at(side + SIDEWALK), at(side + wide - SIDEWALK)] as const;
      // Ni sur un croisement, ni à travers une voiture garée.
      if (map.ways.some((o) => o !== way && !o.lines && pair.some((p) => inRect(p, o.band)))) continue;
      if (Array.from({ length: Math.floor(wide - 2 * SIDEWALK) + 1 }, (_, i) => at(side + SIDEWALK + i)).every(free)) cross(pair, way.closed ? extraClosed : extra, way.id);
    }
  }
  // Rues en ligne à deux voies : même traversée, d'un trottoir à l'autre.
  const laid = streetWays(map);
  for (const s of map.laid.streets) {
    if (s.lanes.length > 2 || s.kind === 'bretelle' || s.kind === 'autoroute' || s.kind === 'chemin' || s.pont) continue;
    const line = lineOf(s.path);
    for (let v = s.stops[0] + everyLine / 2; v < s.stops[1]; v += everyLine) {
      const at = (across: number) => pointOn(line, v, across), [l, r] = [s.curb[0] - 1, s.curb[1] + 1];
      if (Array.from({ length: 13 }, (_, i) => at(l + ((r - l) * i) / 12)).every(free)) cross([at(l), at(r)], extra, laid.get(s.id)!);
    }
  }
  // Chemins de terre : ni trottoir ni passage, on marche dessus. Chaque bout rejoint la rue où il débouche, ou un autre chemin.
  const trail: number[] = [], tips: number[] = [];
  for (const s of map.laid.streets) {
    if (s.kind !== 'chemin') continue;
    const line = lineOf(s.path), [a, b] = [s.mouth[0] + 1, s.mouth[1] - 1], n = Math.max(1, Math.ceil((b - a) / STRIDE)), wayId = laid.get(s.id)!;
    for (let i = 0; i <= n; i++) {
      graph.links.push([]);
      const id = graph.nodes.push(pointOn(line, a + ((b - a) * i) / n, 0)) - 1;
      trail.push(id);
      if (i) join(id - 1, id, distance(graph.nodes[id - 1]!, graph.nodes[id]!), wayId);
      if (i === 0 || i === n) tips.push(id);
    }
  }
  // Là où l'on marche loin de tout trottoir (le Grand Môle) : un sentier donné point par point.
  for (const path of NAV.paths) path.forEach(([x, z], i) => {
    graph.links.push([]);
    const id = graph.nodes.push({ x, z }) - 1;
    trail.push(id);
    if (i) join(id - 1, id, distance(graph.nodes[id - 1]!, graph.nodes[id]!), map.ways[0]!.id);
    else tips.push(id);
  });
  for (const i of tips) {
    const p = graph.nodes[i]!, clear = access(p), near = clear.length ? clear : around(p).slice(0, 2);
    for (const { to, cost } of near) join(i, to, cost, map.ways[0]!.id);
    for (const o of tips) if (o > i && distance(p, graph.nodes[o]!) < STRIDE) join(i, o, distance(p, graph.nodes[o]!), map.ways[0]!.id);
  }
  // À la fin, sur tous les liens : celui qui coupe un muret, une caisse ou un mur le contourne. Sans détour court, il reste : mieux vaut un trait qui frôle qu'aucun trajet.
  graph.links.slice().forEach((list, i) => {
    for (const link of list) {
      const a = graph.nodes[i]!, b = graph.nodes[link.to]!;
      if (link.to < i || blocked(map, a, b) <= GRAZE) continue;
      const road = onRoad(map, a, b);
      let turns: Vec2[] | null = null;
      for (const margin of MARGINS) turns ??= bypass(map, a, b, margin, road);
      turns ??= bypass(map, a, b, MARGINS[0]!, true);
      if (!turns?.length) continue;
      graph.links[i] = graph.links[i]!.filter((l) => l.to !== link.to);
      graph.links[link.to] = graph.links[link.to]!.filter((l) => l.to !== i);
      let last = i;
      for (const p of [...turns, null]) {
        const next = p ? (graph.links.push([]), graph.nodes.push(p) - 1) : link.to;
        join(last, next, distance(graph.nodes[last]!, graph.nodes[next]!), link.wayId);
        last = next;
      }
    }
  });
  own = { graph, net: flat(graph, 1, (_, cost) => cost), trail };
  feet.set(map, own);
  return own;
}

export interface Entry { to: number; cost: number }
/** Tas binaire, partagé par toutes les recherches : la note et le nœud. */
let heapAt = new Float64Array(4096), heapOf = new Int32Array(4096), heaped = 0;
function push(value: number, node: number): void {
  if (heaped === heapAt.length) {
    const at = new Float64Array(heaped * 2), of = new Int32Array(heaped * 2);
    at.set(heapAt); of.set(heapOf);
    heapAt = at; heapOf = of;
  }
  let i = heaped++;
  while (i > 0) {
    const up = (i - 1) >> 1;
    if (heapAt[up]! <= value) break;
    heapAt[i] = heapAt[up]!; heapOf[i] = heapOf[up]!;
    i = up;
  }
  heapAt[i] = value; heapOf[i] = node;
}
function pop(): number {
  const top = heapOf[0]!, value = heapAt[--heaped]!, node = heapOf[heaped]!;
  let i = 0;
  for (;;) {
    let low = 2 * i + 1;
    if (low >= heaped) break;
    if (low + 1 < heaped && heapAt[low + 1]! < heapAt[low]!) low++;
    if (heapAt[low]! >= value) break;
    heapAt[i] = heapAt[low]!; heapOf[i] = heapOf[low]!;
    i = low;
  }
  heapAt[i] = value; heapOf[i] = node;
  return top;
}
/** Coût depuis un nœud vers tous les autres. Infinity : on n'y va pas. */
function spread({ x, first, to, cost }: Pick<Net, 'x' | 'first' | 'to' | 'cost'>, start: number): Float64Array {
  const best = new Float64Array(x.length).fill(Infinity), done = new Uint8Array(x.length);
  heaped = 0;
  best[start] = 0;
  push(0, start);
  while (heaped) {
    const node = pop();
    if (done[node]) continue;
    done[node] = 1;
    for (let k = first[node]!; k < first[node + 1]!; k++) {
      const value = best[node]! + cost[k]!;
      if (value < best[to[k]!]!) { best[to[k]!] = value; push(value, to[k]!); }
    }
  }
  return best;
}
/**
 * Quatre coins du réseau, et ce que coûte d'y aller ou d'en venir. Si ce coin est à 900 m de l'arrivée et à 200 m d'ici, il reste au moins
 * 700 m : bien plus sûr que le vol d'oiseau. La recherche ne visite alors que le bon couloir, même d'un bout à l'autre de la ville.
 */
function corners(net: Net): Net['posts'] {
  const n = net.x.length;
  if (!n) return [];
  // Le gros du réseau, pas un bout de trottoir isolé.
  let main = spread(net, 0);
  for (let i = 1; i < 12 && main.reduce((k, v) => k + (v < Infinity ? 1 : 0), 0) < n / 2; i++) main = spread(net, Math.floor((i * n) / 12));
  const first = new Int32Array(n + 1), to = new Int32Array(net.to.length), cost = new Float64Array(net.to.length);
  for (const t of net.to) first[t + 1]!++;
  for (let i = 0; i < n; i++) first[i + 1]! += first[i]!;
  const next = first.slice();
  for (let i = 0; i < n; i++) for (let k = net.first[i]!; k < net.first[i + 1]!; k++) { const at = next[net.to[k]!]!++; to[at] = i; cost[at] = net.cost[k]!; }
  const back = { x: net.x, first, to, cost };
  return [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => {
    let far = -1, most = -Infinity;
    for (let i = 0; i < n; i++) { const v = net.x[i]! * a! + net.z[i]! * b!; if (main[i]! < Infinity && v > most) { most = v; far = i; } }
    return { from: spread(net, far), to: spread(back, far) };
  });
}

/** Meilleur chemin d'une des entrées à une des sorties, en regardant d'abord vers `goal`. Rend les nœuds, dans l'ordre, ou null. */
export function shortest(net: Net, starts: readonly Entry[], ends: readonly Entry[], goal: Vec2): number[] | null {
  const { x, z, first, to, cost, top, best, before, seen, done } = net, turn = ++net.turn, leave = new Map(ends.map((e) => [e.to, e.cost]));
  const posts = net.posts.map((p) => ({ ...p, near: Math.min(...ends.map((e) => p.from[e.to]!)), far: Math.max(...ends.map((e) => p.to[e.to]!)) }));
  /** Ce qu'il reste au moins. Infinity : aucune arrivée n'est accessible d'ici. */
  const ahead = (n: number) => {
    let least = Math.sqrt((x[n]! - goal.x) * (x[n]! - goal.x) + (z[n]! - goal.z) * (z[n]! - goal.z)) * top;
    for (const p of posts) {
      const a = p.near - p.from[n]!, b = p.to[n]! - p.far;
      if (a > least) least = a;
      if (b > least) least = b;
    }
    return least;
  };
  heaped = 0;
  for (const s of starts) if (seen[s.to] !== turn || s.cost < best[s.to]!) { seen[s.to] = turn; best[s.to] = s.cost; before[s.to] = -1; push(s.cost + ahead(s.to), s.to); }
  let least = Infinity, last = -1;
  while (heaped && heapAt[0]! < least) {
    const node = pop();
    if (done[node] === turn) continue;
    done[node] = turn;
    const here = best[node]!, out = leave.get(node);
    if (out !== undefined && here + out < least) { least = here + out; last = node; }
    for (let k = first[node]!; k < first[node + 1]!; k++) {
      const next = to[k]!, value = here + cost[k]!;
      if (done[next] === turn || (seen[next] === turn && value >= best[next]!)) continue;
      seen[next] = turn;
      best[next] = value;
      before[next] = node;
      const rest = ahead(next);
      if (rest < Infinity) push(value + rest, next);
    }
  }
  if (last < 0) return null;
  const path: number[] = [];
  for (let n = last; n >= 0; n = before[n]!) path.push(n);
  return path.reverse();
}
