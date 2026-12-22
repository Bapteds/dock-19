/**
 * Réseau piéton : trottoirs, passages, place et lieux d'arrêt, reliés par des lignes déjà libres de tout décor.
 * Calculé une fois par carte. Suivre une arête ne demande donc ni chemin ni ligne de vue ; seuls les obstacles ajoutés
 * en cours de partie (barrages, voitures abandonnées) restent à tester.
 */
import type { CellRect, Junction, MapDef, Vec2 } from '../types';
import { buildWalkGraph } from '../world/roads';

export interface Crossing {
  /** null : passage sans feu. */
  junction: Junction | null;
  /** Axe des voitures que l'on coupe. */
  axis: 'x' | 'z';
  lanes: { lane: number; at: number }[];
}
export interface Edge { a: number; b: number; pts: Vec2[]; length: number; crossing: Crossing | null }
/** Point du réseau où un passant peut apparaître : sur l'arête `edge`, entre ses points `at` et `at + 1`. */
export interface Sample { pos: Vec2; edge: number; at: number }
/** Vers une destination : arête à prendre depuis chaque nœud (-1 : aucune), et distance restante. */
export interface Route { edge: Int32Array; left: Float64Array }
export interface Net {
  map: MapDef;
  /** 1 = case où un passant a le droit d'être. */
  ok: Uint8Array;
  nodes: Vec2[];
  /** Arêtes de chaque nœud. */
  out: number[][];
  edges: Edge[];
  /** Nœud d'accès de chaque `map.walkSpots`, -1 si on ne peut pas y aller. */
  spotNode: Int32Array;
  /** L'inverse : lieu de ce nœud, ou -1. */
  nodeSpot: Int32Array;
  samples: Sample[];
  routes: Map<number, Route>;
}

/** Réglages du tracé, en mètres. */
const BODY = 0.22, PLACE_STEP = 5, MAX_STEP = 14, SNAP = 3, SPOT_REACH = 26, SAMPLE_STEP = 3, CROSSING_COST = 8;

let cached: Net | null = null;
export function netOf(map: MapDef): Net {
  if (cached?.map !== map) cached = build(map);
  return cached;
}

export function isPath(net: Net, x: number, z: number): boolean {
  const cx = Math.floor(x), cz = Math.floor(z);
  return cx >= 0 && cz >= 0 && cx < net.map.width && cz < net.map.depth && net.ok[cz * net.map.width + cx] === 1;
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

/** Chemin le plus court de tous les nœuds vers `target`. */
export function routeTo(net: Net, target: number): Route {
  const known = net.routes.get(target);
  if (known) return known;
  const n = net.nodes.length;
  const edge = new Int32Array(n).fill(-1), left = new Float64Array(n).fill(Infinity);
  const heap = new Heap();
  left[target] = 0;
  heap.push(target, 0);
  while (heap.size) {
    const cost = heap.topCost, node = heap.pop();
    if (cost > left[node]) continue;
    for (const id of net.out[node]) {
      const e = net.edges[id];
      const other = e.a === node ? e.b : e.a;
      const next = cost + e.length + (e.crossing ? CROSSING_COST : 0);
      if (next >= left[other]) continue;
      left[other] = next;
      edge[other] = id;
      heap.push(other, next);
    }
  }
  const route = { edge, left };
  net.routes.set(target, route);
  return route;
}

/** Prépare un trajet de plus. À appeler en planque : la première minute dehors n'a alors rien à calculer. */
export function warm(net: Net): void {
  for (const node of net.spotNode) {
    if (node < 0 || net.routes.has(node)) continue;
    routeTo(net, node);
    return;
  }
}

class Heap {
  private items: number[] = [];
  private costs: number[] = [];
  get size(): number { return this.items.length; }
  get topCost(): number { return this.costs[0]; }
  push(item: number, cost: number): void {
    const { items, costs } = this;
    let i = items.length;
    items.push(item);
    costs.push(cost);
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
    const { items, costs } = this;
    const top = items[0];
    const item = items.pop()!, cost = costs.pop()!;
    const n = items.length;
    if (!n) return top;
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
  const { width: w, depth: d } = map;
  // Passages : ceux des voies, puis ceux des rues fermées aux voitures, connus par leur seule dalle.
  const crossings: { rect: CellRect; crossing: Crossing; used: boolean }[] = [];
  const addCrossing = (rect: CellRect, lanes: Crossing['lanes']) => {
    if (crossings.some((c) => c.rect.cx === rect.cx && c.rect.cz === rect.cz)) return;
    const junction = map.roads.junctions.find((j) => inside(j.rect, rect.cx + rect.w / 2, rect.cz + rect.d / 2)) ?? null;
    crossings.push({
      rect, used: false,
      crossing: { junction: junction?.control === 'feux' && lanes.length ? junction : null, axis: rect.w > rect.d ? 'z' : 'x', lanes },
    });
  };
  for (const c of map.roads.crosswalks) addCrossing(c.rect, c.lanes);
  for (const t of map.tiles) if (t.asset === 'route_passage' || t.asset === 'avenue_passage') addCrossing(t.rect, []);

  const ok = new Uint8Array(w * d);
  for (let i = 0; i < ok.length; i++) {
    const ground = map.ground[i];
    ok[i] = map.cells[i] === 'libre' && ground !== 'route' && ground !== 'interieur' && ground !== 'eau' ? 1 : 0;
  }
  for (const { rect: r } of crossings) {
    for (let z = r.cz; z < r.cz + r.d; z++) for (let x = r.cx; x < r.cx + r.w; x++) if (map.cells[z * w + x] === 'libre') ok[z * w + x] = 1;
  }

  const net: Net = {
    map, ok, nodes: [], out: [], edges: [], spotNode: new Int32Array(map.walkSpots.length).fill(-1),
    nodeSpot: new Int32Array(0), samples: [], routes: new Map(),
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
  const graph = buildWalkGraph();
  const walks: { a: Vec2; b: Vec2; stops: number[] }[] = [];
  graph.links.forEach((links, from) => {
    for (const { to } of links) if (to > from) walks.push({ a: graph.nodes[from], b: graph.nodes[to], stops: [] });
  });
  /** Point du trottoir le plus proche, noté comme arrêt. */
  const join = (p: Vec2, reach: number): Vec2 | null => {
    let best: { walk: (typeof walks)[number]; t: number; at: Vec2 } | null = null;
    let gap = reach;
    for (const walk of walks) {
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
  for (let z = 2; z < d; z += PLACE_STEP) {
    for (let x = 2; x < w; x += PLACE_STEP) {
      if (map.ground[z * w + x] !== 'place') continue;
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
    if (map.ground[Math.floor(access.z) * w + Math.floor(access.x)] === 'place') {
      const near = [...square].sort((a, b) => gapOf(net.nodes[a], access) - gapOf(net.nodes[b], access)).slice(0, 3);
      if (near.filter((n) => link(n, id, null)).length) return;
    }
    const at = join(access, SPOT_REACH);
    if (at) later.push({ from: at, to: id, crossing: null, spot: i });
  });

  const along = walks.map((walk) => {
    const length = Math.hypot(walk.b.x - walk.a.x, walk.b.z - walk.a.z);
    const dir = { x: (walk.b.x - walk.a.x) / length, z: (walk.b.z - walk.a.z) / length };
    const cuts: { from: number; to: number; crossing: Crossing }[] = [];
    for (const c of crossings) {
      const r = c.rect;
      const mid = { x: r.cx + r.w / 2, z: r.cz + r.d / 2 };
      const t = (mid.x - walk.a.x) * dir.x + (mid.z - walk.a.z) * dir.z;
      const off = Math.abs((mid.x - walk.a.x) * dir.z - (mid.z - walk.a.z) * dir.x);
      const half = (Math.abs(dir.x) > 0.5 ? r.w : r.d) / 2;
      // Coupé dans sa longueur, d'un trottoir à l'autre.
      if (off > 1 || (c.crossing.axis === 'z') !== Math.abs(dir.x) > 0.5 || t < 0 || t > length) continue;
      cuts.push({ from: t - half - 0.5, to: t + half + 0.5, crossing: c.crossing });
      c.used = true;
    }
    return { walk, length, dir, cuts };
  });
  // Passages au milieu d'une rue : reliés aux deux trottoirs.
  for (const c of crossings) {
    if (c.used) continue;
    const r = c.rect, mid = { x: r.cx + r.w / 2, z: r.cz + r.d / 2 };
    const ends = c.crossing.axis === 'x'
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

  keepLargest(net);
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
  return net;
}

const gapOf = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.z - b.z);

/** Le nœud posé là, ou le plus proche à moins d'un pas : deux arrêts voisins ont pu être fondus en un. */
function nearestNode(net: Net, p: Vec2, make: (p: Vec2) => number): number {
  let best = -1, gap = 0.6;
  net.nodes.forEach((n, i) => {
    const g = gapOf(n, p);
    if (g < gap && net.out[i].length) { best = i; gap = g; }
  });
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
  const { width, depth } = net.map;
  const margin = 5;
  const x0 = Math.max(0, Math.floor(Math.min(a.x, b.x)) - margin), z0 = Math.max(0, Math.floor(Math.min(a.z, b.z)) - margin);
  const x1 = Math.min(width - 1, Math.floor(Math.max(a.x, b.x)) + margin), z1 = Math.min(depth - 1, Math.floor(Math.max(a.z, b.z)) + margin);
  const w = x1 - x0 + 1, size = w * (z1 - z0 + 1);
  const cell = (p: Vec2) => (Math.floor(p.z) - z0) * w + Math.floor(p.x) - x0;
  const free = (x: number, z: number) => x >= x0 && z >= z0 && x <= x1 && z <= z1 && net.ok[z * width + x] === 1;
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
      const road = !crossing && net.map.ground[(z + dz) * width + x + dx] === 'route';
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
    if (net.map.ground[z * net.map.width + x] === 'route') return true;
  }
  return false;
}

/** On ne garde que ce qui communique : aucun passant enfermé dans une cour. */
function keepLargest(net: Net): void {
  const group = new Int32Array(net.nodes.length).fill(-1);
  let best = -1, most = 0;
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
    if (queue.length > most) { most = queue.length; best = n; }
    n++;
  }
  net.nodes.forEach((_, i) => { if (group[i] !== best) net.out[i] = []; });
  net.spotNode.forEach((id, i) => { if (id >= 0 && group[id] !== best) net.spotNode[i] = -1; });
}
