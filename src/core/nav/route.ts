/** Graphes et itinéraires. Propriétaire : dev-carte. Purs : mêmes entrées, même chemin. Résultats gardés hors de l'état. */
import { NAV } from '../../data';
import { angleDelta, cellAt, distance, headingTo, inRect, rectDistance, onPlacement } from '../query';
import type { Lane, MapDef, NavGraph, Route, RouteMode, Vec2, WayId } from '../types';
import { lanesAround, lineOf, nearestLane, pointOn, walkAccess, walkLinks } from '../world';

const { uTurn, walkWeight, laneSlack, curb } = NAV.drive;
const { every, extra, extraClosed, links: LINKS } = NAV.crossing;
/** Milieu du trottoir, depuis le bord de la bande. */
const SIDEWALK = 1.5;

const roads = new WeakMap<MapDef, NavGraph>(), feet = new WeakMap<MapDef, NavGraph>();
/**
 * À pied : trottoirs, passages, ruelles et cours (`world.walkLinks`), plus la traversée d'une petite rue hors des passages, qui
 * coûte `crossing.extra` mètres de plus : elle ne sert que si le détour serait absurde. Jamais sur une avenue.
 * En voiture : un nœud par voie de `map.roads`, à son début, et un lien vers chaque voie qui la suit.
 * Construit une fois par carte, environ 100 ms à pied : à appeler pendant le chargement.
 */
export function graphOf(map: MapDef, mode: RouteMode): NavGraph {
  if (mode === 'pied') return footGraph(map);
  let graph = roads.get(map);
  if (!graph) {
    const { lanes } = map.roads;
    const laid = new Map(map.ways.flatMap((w) => w.lines?.map((l) => [l.street, w.id] as const) ?? []));
    const wayOf = ({ points: [a], junction, street }: Lane): WayId | null =>
      junction === null ? (street ? laid.get(street) : map.ways.find((w) => !w.lines && rectDistance(a!, w.band) === 0)?.id) ?? null : null;
    graph = {
      nodes: lanes.map((l) => ({ ...l.points[0]! })),
      links: lanes.map((l) => l.next.map((to) => ({ to, cost: l.length, wayId: wayOf(l) }))),
    };
    roads.set(map, graph);
  }
  return graph;
}

function footGraph(map: MapDef): NavGraph {
  let graph = feet.get(map);
  if (graph) return graph;
  const base = walkLinks(map);
  graph = { nodes: [...base.nodes], links: base.links.map((l) => [...l]) };
  const free = (p: Vec2) => cellAt(map, p.x, p.z) === 'libre';
  const join = (a: number, b: number, cost: number, wayId: WayId) => {
    graph!.links[a]!.push({ to: b, cost, wayId });
    graph!.links[b]!.push({ to: a, cost, wayId });
  };
  for (const way of map.ways) {
    if (way.kind !== 'rue' || way.lines) continue;
    const { cx, cz, w, d } = way.band, [from, size, side, wide] = way.axis === 'x' ? [cx, w, cz, d] : [cz, d, cx, w];
    for (let v = from + every / 2; v < from + size; v += every) {
      const at = (across: number): Vec2 => (way.axis === 'x' ? { x: Math.floor(v) + 0.5, z: across } : { x: across, z: Math.floor(v) + 0.5 });
      const pair = [at(side + SIDEWALK), at(side + wide - SIDEWALK)];
      // Ni sur un croisement, ni à travers une voiture garée.
      if (map.ways.some((o) => o !== way && !o.lines && pair.some((p) => inRect(p, o.band)))) continue;
      const clear = Array.from({ length: Math.floor(wide - 2 * SIDEWALK) + 1 }, (_, i) => at(side + SIDEWALK + i)).every(free);
      if (!clear) continue;
      const ids = pair.map((p) => { graph!.links.push([]); return graph!.nodes.push(p) - 1; });
      join(ids[0]!, ids[1]!, distance(pair[0]!, pair[1]!) + (way.closed ? extraClosed : extra), way.id);
      pair.forEach((p, i) => { for (const n of walkAccess(map, p).nodes.slice(0, LINKS)) join(ids[i]!, n.to, n.cost, way.id); });
    }
  }
  // Rues en ligne à deux voies : même traversée, d'un trottoir à l'autre.
  for (const s of map.laid.streets) {
    if (s.lanes.length > 2 || s.kind === 'bretelle' || s.kind === 'chemin' || s.pont) continue;
    const line = lineOf(s.path), way = map.ways.find((w) => w.lines?.some((l) => l.street === s.id))!;
    for (let v = s.stops[0] + every / 2; v < s.stops[1]; v += every) {
      const pair = [pointOn(line, v, s.curb[0] - 1), pointOn(line, v, s.curb[1] + 1)];
      if (!Array.from({ length: 13 }, (_, i) => pointOn(line, v, s.curb[0] - 1 + ((s.curb[1] - s.curb[0] + 2) * i) / 12)).every(free)) continue;
      const ids = pair.map((p) => { graph!.links.push([]); return graph!.nodes.push(p) - 1; });
      join(ids[0]!, ids[1]!, distance(pair[0]!, pair[1]!) + extra, way.id);
      pair.forEach((p, i) => { for (const n of walkAccess(map, p).nodes.slice(0, LINKS)) join(ids[i]!, n.to, n.cost, way.id); });
    }
  }
  feet.set(map, graph);
  return graph;
}

/**
 * null s'il n'y a pas de chemin. En voiture, la fin se fait à pied (`walkFrom`). `heading` : sens de la voiture, pour ne
 * proposer un demi-tour que s'il en vaut la peine.
 */
export function findRoute(map: MapDef, from: Vec2, to: Vec2, mode: RouteMode, heading?: number): Route | null {
  return (mode === 'voiture' ? drive(map, from, to, heading) : null) ?? walk(map, from, to);
}

interface Entry { to: number; cost: number }
/** Plus court chemin d'une des entrées à une des sorties. Rend les nœuds, dans l'ordre, ou null. */
function shortest(graph: NavGraph, starts: readonly Entry[], ends: readonly Entry[]): number[] | null {
  const size = graph.nodes.length;
  const cost = new Float64Array(size).fill(Infinity), before = new Int32Array(size).fill(-1), done = new Uint8Array(size);
  const leave = new Map(ends.map((e) => [e.to, e.cost]));
  // Tas binaire de paires (coût, nœud).
  const heap: [number, number][] = [];
  const push = (value: number, node: number) => {
    let i = heap.push([value, node]) - 1;
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (heap[up]![0] <= heap[i]![0]) break;
      [heap[up], heap[i]] = [heap[i]!, heap[up]!];
      i = up;
    }
  };
  const pop = (): [number, number] => {
    const top = heap[0]!, last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      for (let i = 0; ;) {
        let low = i;
        for (const k of [2 * i + 1, 2 * i + 2]) if (k < heap.length && heap[k]![0] < heap[low]![0]) low = k;
        if (low === i) break;
        [heap[low], heap[i]] = [heap[i]!, heap[low]!];
        i = low;
      }
    }
    return top;
  };
  for (const s of starts) if (s.cost < cost[s.to]!) { cost[s.to] = s.cost; push(s.cost, s.to); }
  let best = Infinity, last = -1;
  while (heap.length) {
    const [value, node] = pop();
    if (value >= best) break;
    if (done[node]) continue;
    done[node] = 1;
    const out = leave.get(node);
    if (out !== undefined && value + out < best) { best = value + out; last = node; }
    for (const link of graph.links[node]!) {
      const next = value + link.cost;
      if (next >= cost[link.to]!) continue;
      cost[link.to] = next;
      before[link.to] = node;
      push(next, link.to);
    }
  }
  if (last < 0) return null;
  const path: number[] = [];
  for (let n = last; n >= 0; n = before[n]!) path.push(n);
  return path.reverse();
}

const lengthOf = (points: readonly Vec2[]): number => points.reduce((sum, p, i) => (i ? sum + distance(points[i - 1]!, p) : 0), 0);
/** Sans points confondus. */
function clean(points: readonly Vec2[]): Vec2[] {
  const out: Vec2[] = [];
  for (const p of points) if (!out.length || distance(out[out.length - 1]!, p) > 0.2) out.push({ x: p.x, z: p.z });
  if (out.length < 2) out.push({ ...points[points.length - 1]! });
  return out;
}
const housed = (map: MapDef, p: Vec2): boolean => map.buildings.some((b) => onPlacement(b, p));

function walk(map: MapDef, from: Vec2, to: Vec2): Route | null {
  const start = walkAccess(map, from, to);
  let points: Vec2[];
  if (start.direct) points = [from, to];
  else {
    const graph = footGraph(map), path = shortest(graph, start.nodes, walkAccess(map, to, from).nodes);
    if (!path) return null;
    // Une adresse mène à la porte : le trait ne traverse pas le mur.
    points = [from, ...path.map((i) => graph.nodes[i]!), ...(housed(map, to) ? [] : [to])];
  }
  points = clean(points);
  return { mode: 'pied', points, length: lengthOf(points), walkFrom: null };
}

/** Point d'une voie le plus proche de `p`. `at` : distance depuis son début. */
function onLane(lane: Lane, p: Vec2): { at: number; gap: number; heading: number } {
  let best = { at: 0, gap: Infinity, heading: 0 }, done = 0;
  for (let i = 1; i < lane.points.length; i++) {
    const a = lane.points[i - 1]!, b = lane.points[i]!, len = distance(a, b);
    const t = len ? Math.min(1, Math.max(0, ((p.x - a.x) * (b.x - a.x) + (p.z - a.z) * (b.z - a.z)) / (len * len))) : 0;
    const gap = Math.hypot(a.x + (b.x - a.x) * t - p.x, a.z + (b.z - a.z) * t - p.z);
    if (gap < best.gap) best = { at: done + len * t, gap, heading: headingTo(a, b) };
    done += len;
  }
  return best;
}
/** Morceau d'une voie entre deux distances. */
function piece(lane: Lane, from: number, to: number): Vec2[] {
  const out: Vec2[] = [];
  let done = 0;
  for (let i = 1; i < lane.points.length; i++) {
    const a = lane.points[i - 1]!, b = lane.points[i]!, len = distance(a, b);
    const s = Math.max(0, from - done), e = Math.min(len, to - done);
    if (len && s <= e) for (const v of [s, e]) out.push({ x: a.x + ((b.x - a.x) * v) / len, z: a.z + ((b.z - a.z) * v) / len });
    done += len;
  }
  return out;
}

function drive(map: MapDef, from: Vec2, to: Vec2, heading?: number): Route | null {
  const { lanes } = map.roads, graph = graphOf(map, 'voiture');
  const around = (p: Vec2) => lanesAround(map, p, (nearestLane(map, p)?.gap ?? 0) + laneSlack);
  const near = around(from).map((lane) => ({ lane, ...onLane(lane, from) }));
  if (!near.length) return null;
  const reach = Math.min(...near.map((n) => n.gap)) + laneSlack;
  const enter = new Map(near.filter((n) => n.gap <= reach).map((n) => [n.lane.id, n]));
  const back = (h: number) => (heading !== undefined && Math.abs(angleDelta(heading, h)) > Math.PI * 0.6 ? uTurn : 0);

  // On s'arrête au bord, jamais au milieu d'un croisement.
  const stops = around(to).filter((l) => l.junction === null).map((lane) => ({ lane, ...onLane(lane, to) }));
  const close = Math.min(...stops.map((n) => n.gap)) + laneSlack;
  const exit = new Map(stops.filter((n) => n.gap <= close).map((n) => [n.lane.id, n]));

  let best: { lanes: number[]; cost: number } | null = null;
  // Départ et arrivée sur la même voie, dans le bon sens : tout droit.
  for (const [id, a] of enter) {
    const b = exit.get(id);
    if (!b || b.at < a.at) continue;
    const cost = a.gap + back(a.heading) + b.at - a.at + b.gap * walkWeight;
    if (!best || cost < best.cost) best = { lanes: [id], cost };
  }
  // Le lien d'une voie coûte toute sa longueur : ce qui est déjà derrière lui est retiré à l'entrée.
  const starts: Entry[] = [], first = new Map<number, number>();
  for (const [id, a] of enter) {
    for (const to of lanes[id]!.next) {
      const cost = a.gap + back(a.heading) + lanes[id]!.length - a.at, old = starts.find((s) => s.to === to);
      if (old && old.cost <= cost) continue;
      if (old) old.cost = cost; else starts.push({ to, cost });
      first.set(to, id);
    }
  }
  const ends: Entry[] = [...exit].map(([id, b]) => ({ to: id, cost: b.at + b.gap * walkWeight }));
  const path = starts.length && ends.length ? shortest(graph, starts, ends) : null;
  if (path) {
    const cost = starts.find((s) => s.to === path[0])!.cost + path.slice(0, -1).reduce((n, id) => n + lanes[id]!.length, 0)
      + ends.find((e) => e.to === path[path.length - 1])!.cost;
    if (!best || cost < best.cost) best = { lanes: [first.get(path[0]!)!, ...path], cost };
  }
  if (!best) return null;
  const ids = best.lanes, a = enter.get(ids[0]!)!, b = exit.get(ids[ids.length - 1]!)!;
  const road = clean([from, ...ids.flatMap((id, i) => piece(lanes[id]!, i ? 0 : a.at, i === ids.length - 1 ? b.at : lanes[id]!.length))]);
  // La destination est sur la chaussée : rien à finir à pied.
  if (b.gap <= curb) return { mode: 'voiture', points: clean([...road, to]), length: lengthOf([...road, to]), walkFrom: null };
  const rest = walk(map, road[road.length - 1]!, to);
  const points = clean([...road, ...(rest?.points.slice(1) ?? [to])]);
  return { mode: 'voiture', points, length: lengthOf(points), walkFrom: road.length - 1 };
}

/** Où il en est : `index` = segment suivi, `point` = sur le trait, `gap` = écart, `left` = mètres qui restent, retour sur le trait compris. */
export function alongRoute(route: Route, p: Vec2): { index: number; point: Vec2; gap: number; left: number } {
  let index = 0, point = route.points[0]!, gap = Infinity, done = 0, at = 0;
  for (let i = 1; i < route.points.length; i++) {
    const a = route.points[i - 1]!, b = route.points[i]!, len = distance(a, b);
    const t = len ? Math.min(1, Math.max(0, ((p.x - a.x) * (b.x - a.x) + (p.z - a.z) * (b.z - a.z)) / (len * len))) : 0;
    const q = { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }, d = distance(p, q);
    // À égalité, le plus avancé : un trajet qui revient sur ses pas ne repart pas en arrière.
    if (d <= gap + 1e-3) { index = i - 1; point = q; gap = d; at = done + len * t; }
    done += len;
  }
  return { index, point, gap, left: Math.max(0, route.length - at) + gap };
}
