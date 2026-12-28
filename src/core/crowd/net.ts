/**
 * Réseau piéton : trottoirs, passages, place et lieux d'arrêt, reliés par des lignes déjà libres de tout décor.
 * Calculé une fois par carte. Suivre une arête ne demande donc ni chemin ni ligne de vue ; seuls les obstacles ajoutés
 * en cours de partie (barrages, voitures abandonnées) restent à tester.
 */
import { cellAt, cellIndex, groundAt, inMap, onPlacement } from '../query';
import { CELL_KINDS, GROUND_KINDS, type CellRect, type Crosswalk, type Junction, type MapDef, type Vec2 } from '../types';

export interface Crossing {
  /** null : passage sans feu. */
  junction: Junction | null;
  /** Tour de feu des voitures que l'on coupe. */
  phase: number;
  lanes: { lane: number; at: number }[];
}
export interface Edge { a: number; b: number; pts: Vec2[]; length: number; crossing: Crossing | null }
/** Point du réseau où un passant peut apparaître : sur l'arête `edge`, entre ses points `at` et `at + 1`. */
export interface Sample { pos: Vec2; edge: number; at: number }
/** Vers une destination : arête à prendre depuis chaque nœud (-1 : aucune), et distance restante. `todo` : ce qui reste à étendre, null si tout est su. */
export interface Route { edge: Int32Array; left: Float64Array; todo: Heap | null }
/** Les arêtes de `out` à la file, pour les parcourir vite : celles du nœud `n` vont de `first[n]` à `first[n + 1]`. `extra` : prix d'une traversée. */
interface Arcs { first: Int32Array; to: Int32Array; by: Int32Array; length: Float64Array; extra: Float64Array }
export interface Net {
  map: MapDef;
  /** 1 = case où un passant a le droit d'être. */
  ok: Uint8Array;
  nodes: Vec2[];
  /** Arêtes de chaque nœud. */
  out: number[][];
  edges: Edge[];
  arcs: Arcs;
  /** Nœud d'accès de chaque `map.walkSpots`, -1 si on ne peut pas y aller. */
  spotNode: Int32Array;
  /** L'inverse : lieu de ce nœud, ou -1. */
  nodeSpot: Int32Array;
  samples: Sample[];
  /** Rangs de `samples`, `nodes` et `map.walkSpots`, par carré de `BLOCK` mètres. */
  blocks: Record<'samples' | 'nodes' | 'spots', Map<number, number[]>>;
  /** Trajets complets, puis ceux qui ne sont sûrs que près de leur but. Rien ici ne se sauvegarde : tout se recalcule à l'identique. */
  routes: Map<number, Route>;
  partial: Map<number, Route>;
}

/** Trajets gardés en mémoire, et ceux qu'on prépare d'avance. */
const MAX_ROUTES = 420;
export const WARM_ROUTES = 300;
/** Trajets partiels gardés : ceux des passants présents, à peu près. */
const MAX_PARTIAL = 120;
/** Nœuds d'un réseau qui mérite des passants. */
const LARGE = 14;
/** Réglages du tracé, en mètres. */
const BODY = 0.22, PLACE_STEP = 5, MAX_STEP = 14, SNAP = 3, SPOT_REACH = 26, SAMPLE_STEP = 3, CROSSING_COST = 8;

let cached: Net | null = null;
export function netOf(map: MapDef): Net {
  if (cached?.map !== map) cached = build(map);
  return cached;
}

export function isPath(net: Net, x: number, z: number): boolean {
  return inMap(net.map, x, z) && net.ok[cellIndex(net.map, Math.floor(x), Math.floor(z))] === 1;
}
/** Côté d'un carré, en mètres. */
const BLOCK = 32;
const blockKey = (net: Pick<Net, 'map'>, x: number, z: number) => Math.floor((z - net.map.z0) / BLOCK) * 1000 + Math.floor((x - net.map.x0) / BLOCK);
/** Rangs de ce qui est à moins de `reach` mètres environ : le hasard ne cherche que là, pas dans toute la ville. */
export function nearIn(net: Net, what: keyof Net['blocks'], p: Vec2, reach: number): number[] {
  const out: number[] = [], blocks = net.blocks[what], { x0, z0 } = net.map;
  for (let j = Math.floor((p.z - reach - z0) / BLOCK); j <= (p.z + reach - z0) / BLOCK; j++) {
    for (let i = Math.floor((p.x - reach - x0) / BLOCK); i <= (p.x + reach - x0) / BLOCK; i++) out.push(...blocks.get(j * 1000 + i) ?? []);
  }
  return out;
}
function block(net: Net, what: keyof Net['blocks'], points: readonly Vec2[]): void {
  points.forEach((p, i) => {
    const key = blockKey(net, p.x, p.z), list = net.blocks[what].get(key);
    if (list) list.push(i); else net.blocks[what].set(key, [i]);
  });
}
/** Un corps passe tout droit de `a` à `b`. */
export function isClear(net: Net, a: Vec2, b: Vec2): boolean {
  const dx = b.x - a.x, dz = b.z - a.z;
  const length = Math.hypot(dx, dz);
  const sx = length ? (-dz / length) * BODY : BODY, sz = length ? (dx / length) * BODY : 0;
  const steps = Math.max(1, Math.ceil(length / 0.2));
  for (let k = 0; k <= steps; k++) {
    const x = a.x + (dx * k) / steps, z = a.z + (dz * k) / steps;
    if (!isPath(net, x, z) || !isPath(net, x + sx, z + sz) || !isPath(net, x - sx, z - sz)) return false;
  }
  return true;
}

/** Trajet vide vers `target`, prêt à s'étendre. */
function open(net: Net, target: number): Route {
  const n = net.nodes.length, route: Route = { edge: new Int32Array(n).fill(-1), left: new Float64Array(n).fill(Infinity), todo: new Heap() };
  route.left[target] = 0;
  route.todo!.push(target, 0);
  return route;
}
/**
 * Étend un trajet depuis sa destination, jusqu'à être sûr du nœud `from` ou avoir dépassé `most` mètres. Repris plus tard, il suit
 * exactement le même ordre : la réponse ne dépend ni de ce qui a déjà été demandé, ni de ce qui reste en mémoire.
 */
function extend(net: Net, { edge, left, todo }: Route, from: number, most: number): void {
  if (!todo) return;
  const { first, to, by, length, extra } = net.arcs;
  while (todo.size) {
    const cost = todo.topCost;
    if (cost > most || (from >= 0 && left[from] <= cost)) return;
    const node = todo.pop();
    if (cost > left[node]) continue;
    for (let k = first[node]; k < first[node + 1]; k++) {
      const other = to[k], next = cost + length[k] + extra[k];
      if (next >= left[other]) continue;
      left[other] = next;
      edge[other] = by[k];
      todo.push(other, next);
    }
  }
}
/** Range un trajet. Le plus ancien laisse sa place : dans une grande ville, on ne les garde pas tous. */
function keep(list: Map<number, Route>, most: number, target: number, route: Route): void {
  if (list.size >= most) list.delete(list.keys().next().value!);
  list.set(target, route);
}

/** Chemin le plus court de tous les nœuds vers `target`. Parcourt toute la ville : pour un seul passant, prendre `routeFrom`. */
export function routeTo(net: Net, target: number): Route {
  const known = net.routes.get(target);
  if (known) return known;
  const route = net.partial.get(target) ?? open(net, target);
  net.partial.delete(target);
  extend(net, route, -1, Infinity);
  route.todo = null;
  keep(net.routes, MAX_ROUTES, target, route);
  return route;
}
/**
 * Le même trajet, sûr seulement au nœud `from` : on ne parcourt que ce qu'il y a entre les deux. Au-delà de `most` mètres on cesse de
 * chercher, et `left[from]` dépasse alors `most`.
 */
export function routeFrom(net: Net, target: number, from: number, most = Infinity): Route {
  const known = net.routes.get(target);
  if (known) return known;
  let route = net.partial.get(target);
  // Redemandé : il redevient le plus récent.
  if (route) { net.partial.delete(target); net.partial.set(target, route); }
  else keep(net.partial, MAX_PARTIAL, target, (route = open(net, target)));
  extend(net, route, from, most);
  return route;
}

/** Prépare un trajet de plus. À appeler en planque : la première minute dehors n'a alors rien à calculer. */
export function warm(net: Net): void {
  if (net.routes.size >= WARM_ROUTES) return;
  for (const node of net.spotNode) {
    if (node < 0 || net.routes.has(node)) continue;
    routeTo(net, node);
    return;
  }
}

class Heap {
  private items = new Int32Array(1024);
  private costs = new Float64Array(1024);
  size = 0;
  get topCost(): number { return this.costs[0]; }
  push(item: number, cost: number): void {
    if (this.size === this.items.length) {
      const { items, costs } = this;
      this.items = new Int32Array(items.length * 2); this.items.set(items);
      this.costs = new Float64Array(costs.length * 2); this.costs.set(costs);
    }
    const { items, costs } = this;
    let i = this.size++;
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (costs[up] <= cost) break;
      items[i] = items[up];
      costs[i] = costs[up];
      i = up;
    }
    items[i] = item;
    costs[i] = cost;
  }
  pop(): number {
    const { items, costs } = this, top = items[0], n = --this.size;
    if (!n) return top;
    const item = items[n], cost = costs[n];
    let i = 0;
    for (;;) {
      let child = 2 * i + 1;
      if (child >= n) break;
      if (child + 1 < n && costs[child + 1] < costs[child]) child++;
      if (costs[child] >= cost) break;
      items[i] = items[child];
      costs[i] = costs[child];
      i = child;
    }
    items[i] = item;
    costs[i] = cost;
    return top;
  }
}

// ---------------------------------------------------------------------------
// Construction
// ---------------------------------------------------------------------------

const inside = (r: CellRect, x: number, z: number) => x > r.cx && z > r.cz && x < r.cx + r.w && z < r.cz + r.d;
const lengthOf = (pts: readonly Vec2[]) => pts.reduce((sum, p, i) => (i ? sum + Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z) : 0), 0);

function build(map: MapDef): Net {
  // Passages : ceux des voies, puis ceux des rues fermées aux voitures, connus par leur seule dalle.
  /** `turned` : passage de biais. Il est déjà dans les lignes des trottoirs (`WalkGraph.links[].passage`), rien à chercher. */
  const crossings: { rect: CellRect; crossing: Crossing; used: boolean; turned: Crosswalk | null; axis: 'x' | 'z' }[] = [];
  const known = new Set<string>();
  const addCrossing = (rect: CellRect, lanes: Crossing['lanes'], from: Crosswalk | null) => {
    const key = `${rect.cx},${rect.cz}`;
    if (known.has(key)) return;
    known.add(key);
    const junction = map.roads.junctions.find((j) => inside(j.rect, rect.cx + rect.w / 2, rect.cz + rect.d / 2)) ?? null, axis = rect.w > rect.d ? 'z' as const : 'x' as const;
    crossings.push({
      rect, used: from?.angle !== undefined, turned: from?.angle === undefined ? null : from, axis,
      crossing: { junction: junction?.control === 'feux' && lanes.length ? junction : null, phase: from?.phase ?? (axis === 'z' ? 1 : 0), lanes },
    });
  };
  for (const c of map.roads.crosswalks) addCrossing(c.rect, c.lanes, c);
  for (const t of map.tiles) if (t.asset === 'route_passage' || t.asset === 'avenue_passage') addCrossing(t.rect, [], null);

  const ok = new Uint8Array(map.width * map.depth);
  const free = CELL_KINDS.indexOf('libre'), walkable = Uint8Array.from(GROUND_KINDS, (g) => (g !== 'route' && g !== 'interieur' && g !== 'eau' ? 1 : 0));
  for (let i = 0; i < ok.length; i++) ok[i] = map.cells[i] === free ? walkable[map.ground[i]] : 0;
  for (const { rect: r, turned } of crossings) {
    if (turned) {
      const reach = Math.hypot(r.w, r.d) / 2 + 1, x = r.cx + r.w / 2, z = r.cz + r.d / 2, body = { rect: r, rot: 0 as const, angle: turned.angle };
      for (let j = Math.floor(z - reach); j <= z + reach; j++) for (let i = Math.floor(x - reach); i <= x + reach; i++) {
        if (inMap(map, i, j) && onPlacement(body, { x: i + 0.5, z: j + 0.5 }, 0.5) && cellAt(map, i, j) === 'libre') ok[cellIndex(map, i, j)] = 1;
      }
      continue;
    }
    for (let z = r.cz; z < r.cz + r.d; z++) for (let x = r.cx; x < r.cx + r.w; x++) if (cellAt(map, x, z) === 'libre') ok[cellIndex(map, x, z)] = 1;
  }

  const net: Net = {
    map, ok, nodes: [], out: [], edges: [], spotNode: new Int32Array(map.walkSpots.length).fill(-1),
    nodeSpot: new Int32Array(0), samples: [], routes: new Map(), partial: new Map(), arcs: arcsOf([], []), blocks: { samples: new Map(), nodes: new Map(), spots: new Map() },
  };
  const byKey = new Map<string, number>();
  const node = (p: Vec2): number => {
    const key = `${Math.round(p.x * 4)},${Math.round(p.z * 4)}`;
    let id = byKey.get(key);
    if (id === undefined) {
      id = net.nodes.push({ x: p.x, z: p.z }) - 1;
      net.out.push([]);
      byKey.set(key, id);
    }
    return id;
  };
  const link = (a: number, b: number, crossing: Crossing | null): boolean => {
    if (a === b) return true;
    if (net.out[a].some((id) => net.edges[id].a === b || net.edges[id].b === b)) return true;
    const pts = trace(net, net.nodes[a], net.nodes[b], crossing !== null);
    if (!pts) return false;
    const id = net.edges.push({ a, b, pts, length: lengthOf(pts), crossing }) - 1;
    net.out[a].push(id);
    net.out[b].push(id);
    return true;
  };

  // Trottoirs : chaque tronçon reçoit les points où l'on tourne vers un lieu, puis il est découpé.
  const graph = map.walk;
  const walks: { a: Vec2; b: Vec2; stops: number[]; passage: Crossing | null }[] = [];
  const turned = new Map(crossings.filter((c) => c.turned).map((c) => [c.turned!, c.crossing]));
  graph.links.forEach((links, from) => {
    for (const { to, passage } of links) if (to > from) {
      walks.push({ a: graph.nodes[from], b: graph.nodes[to], stops: [], passage: passage === undefined ? null : turned.get(map.roads.crosswalks[passage]) ?? null });
    }
  });
  // Boîte de chaque trottoir, à la file : des milliers de lieux la lisent.
  const boxes = new Float64Array(walks.length * 4);
  walks.forEach(({ a, b }, i) => boxes.set([Math.min(a.x, b.x), Math.max(a.x, b.x), Math.min(a.z, b.z), Math.max(a.z, b.z)], i * 4));
  /** Point du trottoir le plus proche, noté comme arrêt. */
  const join = (p: Vec2, reach: number): Vec2 | null => {
    let best: { walk: (typeof walks)[number]; t: number; at: Vec2 } | null = null;
    let gap = reach;
    for (let i = 0; i < walks.length; i++) {
      // Trop loin même de sa boîte : inutile de chercher plus près. La marge couvre les arrondis.
      const o = i * 4, most = gap + 1e-6;
      if (boxes[o] - p.x > most || p.x - boxes[o + 1] > most || boxes[o + 2] - p.z > most || p.z - boxes[o + 3] > most) continue;
      const walk = walks[i];
      if (walk.passage) continue;
      const dx = walk.b.x - walk.a.x, dz = walk.b.z - walk.a.z, len2 = dx * dx + dz * dz;
      const t = Math.min(1, Math.max(0, ((p.x - walk.a.x) * dx + (p.z - walk.a.z) * dz) / len2));
      const at = { x: walk.a.x + dx * t, z: walk.a.z + dz * t };
      const far = Math.hypot(at.x - p.x, at.z - p.z);
      if (far >= gap || crossings.some((c) => inside(c.rect, at.x, at.z)) || !snap(net, at)) continue;
      best = { walk, t, at };
      gap = far;
    }
    if (!best) return null;
    best.walk.stops.push(best.t);
    return best.at;
  };

  const later: { from: Vec2; to: Vec2 | number; crossing: Crossing | null; spot: number }[] = [];
  // La place : une trame de points dégagés.
  const square: number[] = [];
  const grid = new Map<string, number>();
  const first = (from: number) => from + ((((2 - from) % PLACE_STEP) + PLACE_STEP) % PLACE_STEP);
  for (let z = first(map.z0); z < map.z0 + map.depth; z += PLACE_STEP) {
    for (let x = first(map.x0); x < map.x0 + map.width; x += PLACE_STEP) {
      if (groundAt(map, x, z) !== 'place') continue;
      const p = { x: x + 0.5, z: z + 0.5 };
      if (!isClear(net, { x: x - 0.4, z: z + 0.5 }, { x: x + 1.4, z: z + 0.5 })) continue;
      const id = node(p);
      square.push(id);
      grid.set(`${x},${z}`, id);
    }
  }
  for (const [key, id] of grid) {
    const [x, z] = key.split(',').map(Number);
    for (const [dx, dz] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
      const next = grid.get(`${x + dx * PLACE_STEP},${z + dz * PLACE_STEP}`);
      if (next !== undefined) link(id, next, null);
    }
    const p = net.nodes[id];
    const at = join(p, PLACE_STEP + 2);
    if (at) later.push({ from: at, to: id, crossing: null, spot: -1 });
  }
  map.walkSpots.forEach((spot, i) => {
    const access = accessOf(net, spot.pos, spot.heading, spot.seat);
    if (!access) return;
    const id = node(access);
    if (net.nodes[id].x !== access.x || net.nodes[id].z !== access.z) return; // deux lieux au même endroit
    net.spotNode[i] = id;
    if (groundAt(map, access.x, access.z) === 'place') {
      // Les trois plus proches, à égalité le premier posé.
      const near: number[] = [], gaps: number[] = [];
      for (const n of square) {
        const gap = gapOf(net.nodes[n], access), at = gaps.findIndex((g) => gap < g), k = at < 0 ? gaps.length : at;
        if (k < 3) { near.splice(k, 0, n); gaps.splice(k, 0, gap); near.length = gaps.length = Math.min(3, gaps.length); }
      }
      if (near.filter((n) => link(n, id, null)).length) return;
    }
    const at = join(access, SPOT_REACH);
    if (at) later.push({ from: at, to: id, crossing: null, spot: i });
  });

  const straight = crossings.filter((c) => !c.turned), midX = Float64Array.from(straight, (c) => c.rect.cx + c.rect.w / 2), midZ = Float64Array.from(straight, (c) => c.rect.cz + c.rect.d / 2);
  const along = walks.map((walk, i) => {
    const length = Math.hypot(walk.b.x - walk.a.x, walk.b.z - walk.a.z);
    const dir = { x: (walk.b.x - walk.a.x) / length, z: (walk.b.z - walk.a.z) / length };
    const cuts: { from: number; to: number; crossing: Crossing }[] = [];
    if (walk.passage) cuts.push({ from: 0, to: length, crossing: walk.passage });
    // À plus d'un mètre du trottoir, un passage ne le coupe pas.
    const x0 = boxes[i * 4] - 1.1, x1 = boxes[i * 4 + 1] + 1.1, z0 = boxes[i * 4 + 2] - 1.1, z1 = boxes[i * 4 + 3] + 1.1;
    for (let k = 0; k < straight.length; k++) {
      const x = midX[k], z = midZ[k];
      if (x < x0 || x > x1 || z < z0 || z > z1) continue;
      const c = straight[k], r = c.rect;
      const mid = { x, z };
      const t = (mid.x - walk.a.x) * dir.x + (mid.z - walk.a.z) * dir.z;
      const off = Math.abs((mid.x - walk.a.x) * dir.z - (mid.z - walk.a.z) * dir.x);
      const half = (Math.abs(dir.x) > 0.5 ? r.w : r.d) / 2;
      // Coupé dans sa longueur, d'un trottoir à l'autre.
      if (off > 1 || (c.axis === 'z') !== Math.abs(dir.x) > 0.5 || t < 0 || t > length) continue;
      cuts.push({ from: t - half - 0.5, to: t + half + 0.5, crossing: c.crossing });
      c.used = true;
    }
    return { walk, length, dir, cuts };
  });
  // Passages au milieu d'une rue : reliés aux deux trottoirs.
  for (const c of crossings) {
    if (c.used) continue;
    const r = c.rect, mid = { x: r.cx + r.w / 2, z: r.cz + r.d / 2 };
    const ends = c.axis === 'x'
      ? [{ x: mid.x, z: r.cz - 0.5 }, { x: mid.x, z: r.cz + r.d + 0.5 }] : [{ x: r.cx - 0.5, z: mid.z }, { x: r.cx + r.w + 0.5, z: mid.z }];
    if (!ends.every((p) => isPath(net, p.x, p.z))) continue;
    const [a, b] = ends.map(node);
    if (!link(a, b, c.crossing)) continue;
    for (const id of [a, b]) {
      const at = join(net.nodes[id], 4);
      if (at) later.push({ from: at, to: id, crossing: null, spot: -1 });
    }
  }
  for (const { walk, length, dir, cuts } of along) {
    const at = (s: number) => ({ x: walk.a.x + dir.x * s, z: walk.a.z + dir.z * s });
    const marks = [0, length, ...walk.stops.map((t) => t * length), ...cuts.flatMap((c) => [Math.max(0, c.from), Math.min(length, c.to)])]
      .sort((p, q) => p - q);
    const full: number[] = [];
    for (const m of marks) {
      const last = full[full.length - 1];
      if (last !== undefined && m - last > MAX_STEP) {
        const parts = Math.ceil((m - last) / MAX_STEP);
        for (let k = 1; k < parts; k++) full.push(last + ((m - last) * k) / parts);
      }
      if (last === undefined || m - last > 0.3) full.push(m);
    }
    let before: { s: number; id: number } | null = null;
    for (const s of full) {
      const p = snap(net, at(s));
      if (!p) continue;
      const id = node(p);
      if (before) {
        const mid = (before.s + s) / 2;
        const cut = cuts.find((c) => mid > c.from && mid < c.to);
        link(before.id, id, cut?.crossing ?? null);
      }
      before = { s, id };
    }
  }
  for (const { from, to, crossing } of later) {
    const p = snap(net, from);
    if (p && typeof to === 'number') link(nearestNode(net, p, node), to, crossing);
  }

  keepLarge(net);
  net.arcs = arcsOf(net.out, net.edges);
  net.nodeSpot = new Int32Array(net.nodes.length).fill(-1);
  net.spotNode.forEach((id, i) => { if (id >= 0) net.nodeSpot[id] = i; });
  net.edges.forEach((e, edge) => {
    if (e.crossing || !net.out[e.a].includes(edge)) return;
    for (let at = 0; at + 1 < e.pts.length; at++) {
      const a = e.pts[at], b = e.pts[at + 1];
      const n = Math.floor(Math.hypot(b.x - a.x, b.z - a.z) / SAMPLE_STEP);
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n;
        net.samples.push({ pos: { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }, edge, at });
      }
    }
  });
  block(net, 'samples', net.samples.map((s) => s.pos));
  block(net, 'nodes', net.nodes);
  block(net, 'spots', map.walkSpots.map((s) => s.pos));
  return net;
}

function arcsOf(out: readonly number[][], edges: readonly Edge[]): Arcs {
  const first = new Int32Array(out.length + 1), all = out.flat();
  out.forEach((ids, n) => { first[n + 1] = first[n] + ids.length; });
  const from = out.flatMap((ids, n) => ids.map(() => n));
  return {
    first, by: Int32Array.from(all), to: Int32Array.from(all, (id, k) => (edges[id].a === from[k] ? edges[id].b : edges[id].a)),
    length: Float64Array.from(all, (id) => edges[id].length), extra: Float64Array.from(all, (id) => (edges[id].crossing ? CROSSING_COST : 0)),
  };
}

const gapOf = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.z - b.z);

/** Le nœud posé là, ou le plus proche à moins d'un pas : deux arrêts voisins ont pu être fondus en un. */
function nearestNode(net: Net, p: Vec2, make: (p: Vec2) => number): number {
  let best = -1, gap = 0.6;
  for (let i = 0; i < net.nodes.length; i++) {
    const n = net.nodes[i];
    if (Math.abs(n.x - p.x) >= gap || Math.abs(n.z - p.z) >= gap) continue;
    const g = gapOf(n, p);
    if (g < gap && net.out[i].length) { best = i; gap = g; }
  }
  return best >= 0 ? best : make(p);
}

/** Le point s'il est dégagé, sinon le centre de la case permise la plus proche. */
function snap(net: Net, p: Vec2, reach = SNAP): Vec2 | null {
  const roomy = (q: Vec2) => isPath(net, q.x - BODY, q.z - BODY) && isPath(net, q.x + BODY, q.z - BODY)
    && isPath(net, q.x - BODY, q.z + BODY) && isPath(net, q.x + BODY, q.z + BODY);
  if (roomy(p)) return p;
  let best: Vec2 | null = null, gap = reach;
  for (let z = Math.floor(p.z - reach); z <= p.z + reach; z++) {
    for (let x = Math.floor(p.x - reach); x <= p.x + reach; x++) {
      const q = { x: x + 0.5, z: z + 0.5 };
      const g = gapOf(p, q);
      if (g < gap && isPath(net, q.x, q.z)) { best = q; gap = g; }
    }
  }
  return best;
}
/** Où se tenir avant de s'asseoir : devant le siège si possible. */
function accessOf(net: Net, pos: Vec2, heading: number, seat: boolean): Vec2 | null {
  if (!seat) return snap(net, pos, 1.2);
  const front = { x: pos.x + Math.sin(heading), z: pos.z + Math.cos(heading) };
  return isPath(net, front.x, front.z) ? snap(net, front) : snap(net, pos);
}

/** Ligne brisée libre de `a` à `b`, ou null si le détour est trop long. Recherche dans une petite fenêtre. */
function trace(net: Net, a: Vec2, b: Vec2, crossing: boolean): Vec2[] | null {
  if (isClear(net, a, b) && (crossing || !touchesRoad(net, a, b))) return [{ ...a }, { ...b }];
  const { map } = net;
  const margin = 5;
  const x0 = Math.max(map.x0, Math.floor(Math.min(a.x, b.x)) - margin), z0 = Math.max(map.z0, Math.floor(Math.min(a.z, b.z)) - margin);
  const x1 = Math.min(map.x0 + map.width - 1, Math.floor(Math.max(a.x, b.x)) + margin), z1 = Math.min(map.z0 + map.depth - 1, Math.floor(Math.max(a.z, b.z)) + margin);
  const w = x1 - x0 + 1, size = w * (z1 - z0 + 1);
  const cell = (p: Vec2) => (Math.floor(p.z) - z0) * w + Math.floor(p.x) - x0;
  const free = (x: number, z: number) => x >= x0 && z >= z0 && x <= x1 && z <= z1 && net.ok[cellIndex(map, x, z)] === 1;
  const cost = new Float64Array(size).fill(Infinity), parent = new Int32Array(size).fill(-1);
  const start = cell(a), goal = cell(b);
  const heap = new Heap();
  cost[start] = 0;
  heap.push(start, 0);
  while (heap.size) {
    const i = heap.pop();
    if (i === goal) break;
    const x = (i % w) + x0, z = Math.floor(i / w) + z0;
    for (let k = 0; k < 8; k++) {
      const dx = [1, -1, 0, 0, 1, 1, -1, -1][k], dz = [0, 0, 1, -1, 1, -1, 1, -1][k];
      if (!free(x + dx, z + dz) || (dx && dz && (!free(x + dx, z) || !free(x, z + dz)))) continue;
      const road = !crossing && groundAt(map, x + dx, z + dz) === 'route';
      const next = cost[i] + (dx && dz ? Math.SQRT2 : 1) * (road ? 6 : 1);
      const j = (z + dz - z0) * w + x + dx - x0;
      if (next >= cost[j] - 1e-9) continue;
      cost[j] = next;
      parent[j] = i;
      heap.push(j, next + Math.hypot(x + dx + 0.5 - b.x, z + dz + 0.5 - b.z));
    }
  }
  if (cost[goal] === Infinity || cost[goal] > gapOf(a, b) * 1.7 + 6) return null;
  const cells: Vec2[] = [];
  for (let i = goal; i >= 0; i = parent[i]) cells.push({ x: (i % w) + x0 + 0.5, z: Math.floor(i / w) + z0 + 0.5 });
  const raw = [{ ...a }, ...cells.reverse(), { ...b }];
  const pts = [raw[0]];
  for (let i = 0; i < raw.length - 1;) {
    let next = i + 1;
    for (let j = raw.length - 1; j > next; j--) {
      if (isClear(net, raw[i], raw[j]) && (crossing || !touchesRoad(net, raw[i], raw[j]))) { next = j; break; }
    }
    if (gapOf(raw[next], pts[pts.length - 1]) > 0.05 || next === raw.length - 1) pts.push(raw[next]);
    i = next;
  }
  return pts;
}
function touchesRoad(net: Net, a: Vec2, b: Vec2): boolean {
  const steps = Math.max(1, Math.ceil(gapOf(a, b) / 0.4));
  for (let k = 0; k <= steps; k++) {
    const x = Math.floor(a.x + ((b.x - a.x) * k) / steps), z = Math.floor(a.z + ((b.z - a.z) * k) / steps);
    if (groundAt(net.map, x, z) === 'route') return true;
  }
  return false;
}

/** On ne garde que ce qui communique : aucun passant enfermé dans une cour. */
/**
 * Un bout de trottoir relié à rien ne sert pas. Mais deux quartiers séparés par une route sans trottoir sont deux réseaux : chacun garde
 * ses passants, qui n'en sortent pas à pied.
 */
function keepLarge(net: Net): void {
  const group = new Int32Array(net.nodes.length).fill(-1), large = new Set<number>();
  for (let i = 0, n = 0; i < net.nodes.length; i++) {
    if (group[i] >= 0) continue;
    const queue = [i];
    group[i] = n;
    for (let head = 0; head < queue.length; head++) {
      for (const id of net.out[queue[head]]) {
        const e = net.edges[id], other = e.a === queue[head] ? e.b : e.a;
        if (group[other] < 0) { group[other] = n; queue.push(other); }
      }
    }
    if (queue.length >= LARGE) large.add(n);
    n++;
  }
  net.nodes.forEach((_, i) => { if (!large.has(group[i])) net.out[i] = []; });
  net.spotNode.forEach((id, i) => { if (id >= 0 && !large.has(group[id])) net.spotNode[i] = -1; });
}
