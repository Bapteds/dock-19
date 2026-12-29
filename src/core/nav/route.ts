/** Itinéraires : à pied le plus court, en voiture le plus rapide. Propriétaire : dev-carte. Purs : mêmes entrées, même chemin. */
import { NAV } from '../../data';
import { angleDelta, distance, headingTo, onPlacement } from '../query';
import type { Lane, MapDef, NavGraph, Route, RouteMode, Vec2 } from '../types';
import { lanesAround, nearestLane, walkAccess } from '../world';
import { exitName } from './exits';
import { clearWalk, footNet, paceOf, roadNet, shortest, trailNear, waitOf, type Entry } from './net';

const { uTurn, walk: WALK, laneSlack, curb } = NAV.drive;

/** Le graphe d'un mode. À appeler pendant le chargement : il se construit, et quelques trajets à blanc font que le premier du joueur est aussi rapide que les autres. */
export function graphOf(map: MapDef, mode: RouteMode): NavGraph {
  const { graph } = mode === 'pied' ? footNet(map) : roadNet(map), doors = map.entrances, step = Math.ceil(doors.length / 8);
  if (!warm.has(map)) {
    warm.add(map);
    for (let i = 0; i < doors.length; i += step) for (const m of ['pied', 'voiture'] as const) findRoute(map, doors[i]!.pos, doors[doors.length - 1 - i]!.pos, m);
  }
  return graph;
}
const warm = new WeakSet<MapDef>();

/**
 * null s'il n'y a pas de chemin. En voiture, la fin se fait à pied (`walkFrom`). `heading` : sens de la voiture, pour ne
 * proposer un demi-tour que s'il en vaut la peine.
 */
export function findRoute(map: MapDef, from: Vec2, to: Vec2, mode: RouteMode, heading?: number): Route | null {
  return (mode === 'voiture' ? drive(map, from, to, heading) : null) ?? walk(map, from, to);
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

/** Un sentier à portée remplace les trottoirs que l'on ne rejoindrait qu'à travers l'eau ou un mur. */
function reach(map: MapDef, p: Vec2, nodes: Entry[]): Entry[] {
  const trail = trailNear(map, p);
  return trail.length ? [...nodes.filter((n) => clearWalk(map, p, footNet(map).graph.nodes[n.to]!)), ...trail] : nodes;
}

function walk(map: MapDef, from: Vec2, to: Vec2): Route | null {
  const start = walkAccess(map, from, to);
  let points: Vec2[];
  if (start.direct) points = [from, to];
  else {
    const { graph, net } = footNet(map), path = shortest(net, reach(map, from, start.nodes), reach(map, to, walkAccess(map, to, from).nodes), to);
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

/** Ce que le trajet en voiture sait de plus que son trait : le temps, mètre après mètre, et les sorties d'autoroute à prendre. */
interface Notes { /** Longueur de la partie en voiture. */ road: number; /** Bout de chaque voie : mètres, puis secondes, depuis le départ. */ marks: [number, number][]; exits: { at: number; name: string }[] }
const notes = new WeakMap<Route, Notes>();
/** Un trajet refait à partir d'un autre, sur sa partie à pied seulement. */
export function keepNotes(from: Route, to: Route): Route {
  const own = notes.get(from);
  if (own) notes.set(to, own);
  return to;
}

function drive(map: MapDef, from: Vec2, to: Vec2, heading?: number): Route | null {
  const { lanes } = map.roads, { net } = roadNet(map);
  const around = (p: Vec2) => lanesAround(map, p, (nearestLane(map, p)?.gap ?? 0) + laneSlack);
  const near = around(from).map((lane) => ({ lane, ...onLane(lane, from) }));
  if (!near.length) return null;
  const reach = Math.min(...near.map((n) => n.gap)) + laneSlack;
  const enter = new Map(near.filter((n) => n.gap <= reach).map((n) => [n.lane.id, n]));
  /** Secondes pour rejoindre la voie, demi-tour compris. */
  const enterCost = (n: { lane: Lane; gap: number; heading: number }) => n.gap / paceOf(n.lane) + (heading !== undefined && Math.abs(angleDelta(heading, n.heading)) > Math.PI * 0.6 ? uTurn : 0);

  // On s'arrête au bord, jamais au milieu d'un croisement.
  const stops = around(to).filter((l) => l.junction === null).map((lane) => ({ lane, ...onLane(lane, to) }));
  const close = Math.min(...stops.map((n) => n.gap)) + laneSlack;
  const exit = new Map(stops.filter((n) => n.gap <= close).map((n) => [n.lane.id, n]));

  let best: { lanes: number[]; cost: number } | null = null;
  // Départ et arrivée sur la même voie, dans le bon sens : tout droit.
  for (const [id, a] of enter) {
    const b = exit.get(id);
    if (!b || b.at < a.at) continue;
    const cost = enterCost(a) + (b.at - a.at) / paceOf(a.lane) + b.gap / WALK;
    if (!best || cost < best.cost) best = { lanes: [id], cost };
  }
  // Le lien d'une voie coûte toute sa longueur : ce qui est déjà derrière lui est retiré à l'entrée.
  const starts = new Map<number, number>(), first = new Map<number, number>();
  for (const [id, a] of enter) {
    const cost = enterCost(a) + (a.lane.length - a.at) / paceOf(a.lane) + waitOf(map, a.lane);
    for (const next of a.lane.next) if (cost < (starts.get(next) ?? Infinity)) { starts.set(next, cost); first.set(next, id); }
  }
  const list = (m: Map<number, number>): Entry[] => [...m].map(([id, cost]) => ({ to: id, cost }));
  const ends = new Map([...exit].map(([id, b]) => [id, b.at / paceOf(b.lane) + b.gap / WALK]));
  const path = starts.size && ends.size ? shortest(net, list(starts), list(ends), to) : null;
  if (path) {
    const cost = path.slice(0, -1).reduce((n, id) => n + lanes[id]!.length / paceOf(lanes[id]!) + waitOf(map, lanes[id]!), starts.get(path[0]!)!) + ends.get(path[path.length - 1]!)!;
    if (!best || cost < best.cost) best = { lanes: [first.get(path[0]!)!, ...path], cost };
  }
  if (!best) return null;
  const ids = best.lanes, a = enter.get(ids[0]!)!, b = exit.get(ids[ids.length - 1]!)!;
  const own: Notes = { road: a.gap, marks: [], exits: [] }, line: Vec2[] = [from];
  let time = a.gap / paceOf(a.lane), last: Lane | null = null;
  ids.forEach((id, i) => {
    const lane = lanes[id]!, start = i ? 0 : a.at, end = i === ids.length - 1 ? b.at : lane.length, name = last?.fast ? exitName(map, lane) : null;
    if (name) own.exits.push({ at: own.road, name });
    if (lane.junction === null) last = lane;
    own.road += Math.max(0, end - start);
    time += Math.max(0, end - start) / paceOf(lane) + (i === ids.length - 1 ? 0 : waitOf(map, lane));
    own.marks.push([own.road, time]);
    line.push(...piece(lane, start, end));
  });
  const road = clean(line), done = (route: Route): Route => { notes.set(route, own); return route; };
  // La destination est sur la chaussée : rien à finir à pied.
  if (b.gap <= curb) { const points = clean([...road, to]); return done({ mode: 'voiture', points, length: lengthOf(points), walkFrom: null }); }
  const rest = walk(map, road[road.length - 1]!, to), points = clean([...road, ...(rest?.points.slice(1) ?? [to])]);
  return done({ mode: 'voiture', points, length: lengthOf(points), walkFrom: road.length - 1 });
}

/** Secondes qui restent, quand il en est à `at` mètres du départ (`alongRoute`). */
export function timeLeft(route: Route, at: number): number {
  const own = notes.get(route);
  if (!own) return Math.max(0, route.length - at) / WALK;
  const foot = Math.max(0, route.length - Math.max(at, own.road)) / WALK, total = own.marks[own.marks.length - 1]![1];
  let metres = 0, secs = 0;
  for (const [m, t] of own.marks) {
    if (at < m) return foot + total - secs - ((t - secs) * Math.max(0, at - metres)) / (m - metres);
    metres = m;
    secs = t;
  }
  return foot;
}
/** Secondes en voiture par les rues, la fin à pied comprise. Infinity : aucune route. Un trajet entier est cherché à chaque appel : à garder en mémoire. */
export function driveTime(map: MapDef, from: Vec2, to: Vec2): number {
  const route = findRoute(map, from, to, 'voiture');
  return route?.mode === 'voiture' ? timeLeft(route, 0) : Infinity;
}
/** La prochaine sortie d'autoroute à prendre, et les mètres qui en séparent. null : aucune sur le reste du trajet. */
export function nextExit(route: Route, at: number): { name: string; left: number } | null {
  const e = notes.get(route)?.exits.find((x) => x.at > at - 12);
  return e ? { name: e.name, left: Math.max(0, e.at - at) } : null;
}

/** Longueurs cumulées d'un trajet, calculées une fois : on s'y repère à chaque image. */
const runs = new WeakMap<Route, Float64Array>();
function runOf(route: Route): Float64Array {
  let run = runs.get(route);
  if (run?.length !== route.points.length) {
    run = new Float64Array(route.points.length);
    for (let i = 1; i < run.length; i++) run[i] = run[i - 1]! + distance(route.points[i - 1]!, route.points[i]!);
    runs.set(route, run);
  }
  return run;
}
/**
 * Où il en est : `index` = segment suivi, `at` = mètres depuis le départ, `point` = sur le trait, `gap` = écart, `left` = mètres qui
 * restent, retour sur le trait compris.
 */
export function alongRoute(route: Route, p: Vec2): { index: number; at: number; point: Vec2; gap: number; left: number } {
  const { points } = route, run = runOf(route);
  let index = 0, x = points[0]!.x, z = points[0]!.z, gap = Infinity, at = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!, b = points[i]!, len = run[i]! - run[i - 1]!, dx = b.x - a.x, dz = b.z - a.z;
    const t = len ? Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (len * len))) : 0, qx = a.x + dx * t, qz = a.z + dz * t;
    const d = Math.sqrt((qx - p.x) * (qx - p.x) + (qz - p.z) * (qz - p.z));
    // À égalité, le plus avancé : un trajet qui revient sur ses pas ne repart pas en arrière.
    if (d <= gap + 1e-3) { index = i - 1; x = qx; z = qz; gap = d; at = run[i - 1]! + len * t; }
  }
  return { index, at, point: { x, z }, gap, left: Math.max(0, route.length - at) + gap };
}
