/**
 * Chemins de voiture. `streetPath` : grand trajet, sur les points entiers de la carte (coins de cases), qui préfère les
 * voies dans leur sens. `manoeuvre` : quelques mètres au volant près, marche arrière comprise. Rien n'est gardé d'utile
 * au résultat : les tableaux ne sont que des caches.
 */
import { GROUND_KINDS, type Lane, type MapDef, type SimContext, type Vec2, type Vehicle } from '../types';
import { angleDelta, cellIndex, distance, inMap } from '../query';
import { homeWindow } from '../world/window';
import { pointAt, project, sidesOf } from './flow';
import { movePose, shapeOf, solid, specOf, touch, SKIN, type Disc, type Pose3, type Shape, poseOf, solidFrom } from './common';
import { lanesAround, nearestLane } from '../world';
import { apart, levelOn, nearBridge } from '../world/deck';

// Coût d'un mètre selon le sol. Réglages de tracé, sans effet sur l'équilibrage.
const COST = { lane: 1, junction: 1, wrongWay: 2.4, oneWay: 6, motorway: 40, road: 1.5, sidewalk: 3.2, other: 4, tight: 8, squeeze: 10, vehicle: 12 };
/** Autoroute ou bretelle : jamais à contresens. */
const expressway = (l: Lane): boolean => l.fast === true || (l.junction === null && l.street !== undefined && l.opposite === null && l.beside == null);
const DX = [1, -1, 0, 0, 1, 1, -1, -1], DZ = [0, 0, 1, -1, 1, -1, 1, -1];

interface Field {
  map: MapDef;
  /** Fenêtre de simulation : un point entier de la fenêtre, coin compris, a le rang `z * w + x` depuis (`x0` ; `z0`). */
  x0: number; z0: number; w: number; d: number;
  /** Coût du sol, et sens de la voie qui passe là. */
  cost: Float32Array; fx: Int8Array; fz: Int8Array;
  /** Coût d'un mètre à contresens, là où une voie passe. */
  wrong: Float32Array;
  g: Float32Array; from: Int32Array; open: Int32Array; closed: Int32Array;
  busy: Int32Array;
  /** Cases déjà lues dans cette version de la grille : `version * 2 + pleine`. */
  cell: Int32Array; version: number; key: string;
  /** Place déjà calculée autour d'un point, dans cette version : `version * 4 + place`. */
  space: Int32Array;
  /** Voies à écrire, et combien le sont déjà. */
  lanes: readonly Lane[]; laid: number;
}
let field: Field | null = null;
let stamp = 0;
let heapN = new Int32Array(1 << 16), heapF = new Float32Array(1 << 16), heapSize = 0;

/** `share` : part des voies à écrire maintenant, le reste viendra au prochain appel. */
function fieldOf(ctx: SimContext, share = 1): Field {
  const { map, state } = ctx, area = state.mission?.sortie ? state.mission.area : homeWindow(map);
  if (!field || field.map !== map || field.x0 !== area.cx || field.z0 !== area.cz || field.w !== area.w + 1 || field.d !== area.d + 1) {
    const w = area.w + 1, d = area.d + 1, n = w * d, x0 = area.cx, z0 = area.cz, old = field && field.w === w && field.d === d ? field : null;
    const f: Field = field = {
      map, x0, z0, w, d, cost: old?.cost ?? new Float32Array(n), fx: old?.fx.fill(0) ?? new Int8Array(n), fz: old?.fz.fill(0) ?? new Int8Array(n), wrong: old?.wrong ?? new Float32Array(n), g: old?.g ?? new Float32Array(n),
      from: old?.from ?? new Int32Array(n), open: old?.open ?? new Int32Array(n), closed: old?.closed ?? new Int32Array(n), busy: old?.busy ?? new Int32Array(n),
      cell: old?.cell.fill(0) ?? new Int32Array(area.w * area.d), space: old?.space.fill(0) ?? new Int32Array(n), version: 0, key: '', laid: 0,
      lanes: lanesAround(map, { x: x0 + w / 2, z: z0 + d / 2 }, Math.max(w, d) / 2),
    };
    if (!old) stamp = 0;
    const costs = GROUND_KINDS.map((g) => (g === 'route' ? COST.road : g === 'trottoir' ? COST.sidewalk : COST.other));
    const soil = (x: number, z: number) => (inMap(map, x, z) ? costs[map.ground[cellIndex(map, x, z)]] : COST.other);
    // Le pire des quatre sols autour du point : chaque case n'est lue qu'une fois, la rangée d'avant est gardée.
    let above = new Float32Array(w), row = new Float32Array(w);
    for (let z = -1; z < d; z++) {
      let left = soil(x0 - 1, z + z0);
      for (let x = 0; x < w; x++) {
        const here = soil(x + x0, z + z0), worst = left > here ? left : here;
        row[x] = worst;
        if (z >= 0) f.cost[z * w + x] = above[x] > worst ? above[x] : worst;
        left = here;
      }
      [above, row] = [row, above];
    }
  }
  if (field.laid < field.lanes.length) {
    const f = field, { x0, z0, w, d } = f, until = Math.ceil(f.lanes.length * share);
    for (; f.laid < until; f.laid++) {
      const lane = f.lanes[f.laid];
      const wrong = expressway(lane) ? COST.motorway : lane.street !== undefined && lane.opposite === null ? COST.oneWay : COST.wrongWay;
      for (let i = 1; i < lane.points.length; i++) {
        const a = lane.points[i - 1], b = lane.points[i], len = Math.hypot(b.x - a.x, b.z - a.z);
        if (Math.max(a.x, b.x) < x0 || Math.max(a.z, b.z) < z0 || Math.min(a.x, b.x) > x0 + w || Math.min(a.z, b.z) > z0 + d) continue;
        for (let s = 0; s <= len; s += 0.5) {
          const px = a.x + ((b.x - a.x) * s) / len - x0, pz = a.z + ((b.z - a.z) * s) / len - z0;
          for (let z = Math.ceil(pz - 0.9); z <= pz + 0.9; z++) {
            for (let x = Math.ceil(px - 0.9); x <= px + 0.9; x++) {
              if (x < 0 || z < 0 || x >= w || z >= d) continue;
              const k = z * w + x;
              if (lane.junction !== null) { f.cost[k] = Math.min(f.cost[k], COST.junction); continue; }
              f.cost[k] = COST.lane;
              f.wrong[k] = wrong;
              f.fx[k] = Math.round((b.x - a.x) / len);
              f.fz[k] = Math.round((b.z - a.z) / len);
            }
          }
        }
      }
    }
  }
  const m = state.mission;
  const key = `${state.seed}/${m?.id}/${state.traffic.gridVersion}/${state.traffic.takenObjects.length}/${m?.props.length}/${m?.containers.length}/${m?.memo.grille}`;
  if (field.key !== key) { field.key = key; field.version++; }
  return field;
}
function full(ctx: SimContext, f: Field, x: number, z: number): boolean {
  if (x < 0 || z < 0 || x >= f.w - 1 || z >= f.d - 1) return true;
  const i = z * (f.w - 1) + x, base = f.version * 2;
  if (f.cell[i] < base) f.cell[i] = base + (solid(ctx, x + f.x0, z + f.z0) ? 1 : 0);
  return f.cell[i] > base;
}
/** Place autour d'un point entier : 0 bouché, 1 pour une voiture, 2 pour un camion. Une recherche la relit une dizaine de fois par point. */
function room(ctx: SimContext, f: Field, x: number, z: number): number {
  const k = z * f.w + x, base = f.version * 4;
  if (f.space[k] < base) f.space[k] = base + measure(ctx, f, x, z);
  return f.space[k] - base;
}
function measure(ctx: SimContext, f: Field, x: number, z: number): number {
  if (full(ctx, f, x, z) || full(ctx, f, x - 1, z) || full(ctx, f, x, z - 1) || full(ctx, f, x - 1, z - 1)) return 0;
  for (let i = -2; i < 2; i++) if (full(ctx, f, x + i, z - 2) || full(ctx, f, x + i, z + 1) || full(ctx, f, x - 2, z + i) || full(ctx, f, x + 1, z + i)) return 1;
  return 2;
}

function push(n: number, v: number): void {
  if (heapSize === heapN.length) {
    const a = new Int32Array(heapSize * 2), b = new Float32Array(heapSize * 2);
    a.set(heapN); b.set(heapF);
    heapN = a; heapF = b;
  }
  let i = heapSize++;
  while (i > 0) {
    const up = (i - 1) >> 1;
    if (heapF[up] <= v) break;
    heapF[i] = heapF[up]; heapN[i] = heapN[up];
    i = up;
  }
  heapF[i] = v; heapN[i] = n;
}
function pop(): number {
  const top = heapN[0], v = heapF[--heapSize], n = heapN[heapSize];
  let i = 0;
  for (;;) {
    let c = 2 * i + 1;
    if (c >= heapSize) break;
    if (c + 1 < heapSize && heapF[c + 1] < heapF[c]) c++;
    if (heapF[c] >= v) break;
    heapF[i] = heapF[c]; heapN[i] = heapN[c];
    i = c;
  }
  heapF[i] = v; heapN[i] = n;
  return top;
}

/** Point entier praticable le plus proche, sur la rue ou le trottoir si `street`. */
function nearestNode(ctx: SimContext, f: Field, p: Vec2, need: number, street: boolean, reach: number): number {
  const px = p.x - f.x0, pz = p.z - f.z0, ox = Math.round(px), oz = Math.round(pz);
  let best = -1, bestD = Infinity;
  for (let r = 0; r <= reach && (best < 0 || (r - 1) ** 2 <= bestD); r++) {
    for (let z = oz - r; z <= oz + r; z++) {
      const step = z === oz - r || z === oz + r ? 1 : Math.max(1, 2 * r);
      for (let x = ox - r; x <= ox + r; x += step) {
        if (x < 1 || z < 1 || x >= f.w - 1 || z >= f.d - 1) continue;
        const k = z * f.w + x, dist = (x - px) ** 2 + (z - pz) ** 2;
        if (dist >= bestD || (street && f.cost[k] > COST.sidewalk) || room(ctx, f, x, z) < need) continue;
        best = k; bestD = dist;
      }
    }
  }
  return best;
}

/** Une destination hors de la rue s'arrête au bord. */
const GOAL_REACH = 40;
/** Un peu pressé : bien moins de points explorés, pour un trajet à peine plus long. */
const GREED = 1.35, HARD_LIMIT = 5000;
/** Prépare la carte des coûts au début de la sortie, pas au premier clic. */
export function warmPaths(ctx: SimContext, share = 1): void {
  fieldOf(ctx, share);
}
/** Marge au bord de la fenêtre : au-delà, le trajet suit les voies. */
const EDGE = 12;
/** Un point tous les tant de mètres sur la partie lointaine. */
const FAR_STEP = 2;
/** Demi-tour au départ, en secondes. */
const BACKWARDS = 8;
/** Changer de voie sur l'autoroute, en secondes ; part de la voie roulée avant, puis après. */
const ASIDE = { cost: 3, before: 0.3, after: 0.7, room: 30 };
/** Autoroute à moins de tant de mètres : le trajet la suit dans son sens. */
const BY_ROAD = 12;
/** Point d'un trajet par les voies. `swift` : sur une autoroute ou une bretelle. */
type TripPoint = Vec2 & { swift?: boolean };
/**
 * Trajet par les voies vers un but hors de la fenêtre : un premier point encore dedans, puis la suite des voies jusqu'au but. null si
 * aucune voie ne relie les deux. Le détail se retrace quand la voiture y arrive.
 */
function laneTrip(ctx: SimContext, v: Vehicle, to: Vec2): TripPoint[] | null {
  const { lanes } = ctx.map.roads;
  /** Voies d'où partir ou arriver, la meilleure d'abord : la plus proche, et celle d'en face au prix d'un demi-tour. */
  const around = (p: Vec2, h: number | null) => {
    const list: { lane: Lane; at: number; cost: number }[] = [], barred: typeof list = [];
    // Un peu plus loin que la plus proche : celle d'en face est à une largeur de rue.
    for (const lane of lanesAround(ctx.map, p, (nearestLane(ctx.map, p)?.gap ?? 0) + BACKWARDS)) {
      if (lane.junction !== null) continue;
      const q = project(lane, p);
      // Un point cliqué n'a pas d'étage : sur le pont ou dessous, c'est la voie la plus proche.
      const above = apart({ x: 0, z: 0, level: levelOn(ctx.map, lane, pointAt(lane, q.at)) }, p);
      if (above && (h !== null || p.level)) continue;
      const a = pointAt(lane, q.at), b = pointAt(lane, q.at + 1), wrong = h !== null && Math.sin(h) * (b.x - a.x) + Math.cos(h) * (b.z - a.z) < 0;
      // De l'autre côté de la glissière, ou à contresens sur la bretelle : on ne part pas de là.
      (wrong && expressway(lane) ? barred : list).push({ lane, at: q.at, cost: q.gap + (wrong ? BACKWARDS : above ? 1 : 0) });
    }
    // En travers ou à l'envers au milieu de l'autoroute : il faut bien se remettre dans le sens.
    return (list.length ? list : barred).sort((a, b) => a.cost - b.cost);
  };
  const starts = around(v.pos, v.heading), goals = around(to, null);
  if (!starts.length || !goals.length) return null;
  // Un but tout au début de sa voie : on doit y être déjà avant, sinon le trajet reviendrait en arrière.
  const early = new Set(goals.filter((g) => g.at < ASIDE.room).map((g) => g.lane.id));
  const time = new Map<number, number>(), parent = new Map<number, number>(), done = new Set<number>();
  heapSize = 0;
  for (const s of starts) if (!time.has(s.lane.id)) { time.set(s.lane.id, s.cost); push(s.lane.id, s.cost); }
  const startOf = (id: number) => starts.find((s) => s.lane.id === id);
  const reached = (g: (typeof goals)[number]) => done.has(g.lane.id) && (parent.has(g.lane.id) || g.at >= startOf(g.lane.id)!.at);
  while (heapSize) {
    const id = pop(), lane = lanes[id];
    if (done.has(id)) continue;
    done.add(id);
    if (id === goals[0].lane.id && reached(goals[0])) break;
    for (const next of [...lane.next, ...sidesOf(ctx.map, id).filter((o) => !early.has(o))]) {
      const cost = time.get(id)! + (lane.next.includes(next) ? lane.length / lane.speed : ASIDE.cost);
      if (cost >= (time.get(next) ?? Infinity)) continue;
      time.set(next, cost); parent.set(next, id);
      push(next, cost + distance(lanes[next].points[0], to) / 40);
    }
  }
  // Un point de l'autre côté d'une glissière, où aucune rue ne mène : sa voisine la plus proche.
  const goal = goals.find(reached);
  if (!goal) return null;
  const trip = [goal.lane.id];
  while (parent.has(trip[0])) trip.unshift(parent.get(trip[0])!);
  const first = startOf(trip[0])!.at;
  const points: TripPoint[] = [], leveled = (lane: Lane, s: number): TripPoint => {
    const p: TripPoint = pointAt(lane, s), level = levelOn(ctx.map, lane, p);
    if (level) p.level = level;
    if (expressway(lane) || (lane.junction !== null && expressway(lanes[lane.next[0]]))) p.swift = true;
    return p;
  };
  const aside = (i: number) => i > 0 && i < trip.length && !lanes[trip[i - 1]].next.includes(trip[i]);
  trip.forEach((id, i) => {
    const lane = lanes[id], last = i === trip.length - 1;
    // Changements de voie d'affilée : répartis sur la longueur de la rue, sans jamais revenir en arrière.
    let g0 = i, g1 = i;
    while (aside(g0)) g0--;
    while (aside(g1 + 1)) g1++;
    const n = g1 - g0, b = g1 === trip.length - 1 ? goal.at : lane.length * ASIDE.after, a = Math.min(b, g0 ? Math.min(lane.length * ASIDE.before, Math.max(0, b - ASIDE.room * n)) : first);
    const spot = n ? a + ((b - a) * (i - g0)) / n : 0, from = i > g0 ? spot : i ? 0 : first, end = i < g1 ? spot : last ? goal.at : lane.length, tail = points[points.length - 1];
    // D'une voie à l'autre en biais, sans trou dans le trajet.
    if (i > g0 && tail) {
      const q = leveled(lane, from), k = Math.ceil(distance(tail, q) / FAR_STEP);
      for (let j = 1; j < k; j++) points.push({ ...tail, x: tail.x + ((q.x - tail.x) * j) / k, z: tail.z + ((q.z - tail.z) * j) / k });
    }
    for (let s = from; s < end || s === from; s += FAR_STEP) points.push(leveled(lane, s));
  });
  points.push(leveled(goal.lane, goal.at));
  return points;
}
/** La suite d'un trajet par les voies, à partir du dernier point encore dans la fenêtre. */
function beyond(f: Field, points: Vec2[]): Vec2[] | null {
  const inside = (p: Vec2) => p.x >= f.x0 + 2 * EDGE && p.z >= f.z0 + 2 * EDGE && p.x <= f.x0 + f.w - 2 * EDGE && p.z <= f.z0 + f.d - 2 * EDGE;
  const out = points.findIndex((p) => !inside(p));
  return out > 0 ? points.slice(out - 1) : null;
}

/**
 * Chemin jusqu'au point, ou au plus près qu'une voiture puisse aller. Un point par mètre environ. null si elle ne peut
 * pas bouger. `hard` : les véhicules arrêtés sont des murs, sinon seulement un détour à éviter.
 */
export function streetPath(ctx: SimContext, v: Vehicle, to: Vec2, discs: readonly Disc[], hard: boolean, bridges = true): Vec2[] | null {
  const f = fieldOf(ctx), { x0, z0, w, d } = f;
  const swift = (p: Vec2) => { const near = nearestLane(ctx.map, p); return near !== null && near.gap < BY_ROAD && expressway(near.lane); };
  if (v.pos.level || (bridges && (nearBridge(ctx.map, x0, z0, w, d) || swift(v.pos) || swift(to)))) {
    // La grille ne connaît que le sol : un trajet qui prend un pont suit les voies jusqu'à l'autre côté, puis reprend le détail. Sur
    // l'autoroute aussi : on y passe par la sortie suivante, jamais à contresens.
    const trip = laneTrip(ctx, v, to), special = (p: TripPoint) => p.level !== undefined || p.swift === true;
    if (trip?.some(special)) {
      const out: Vec2[] = special(trip[0]) ? [{ x: v.pos.x, z: v.pos.z }] : [], held = (p: Vec2) => p.x > x0 + EDGE && p.z > z0 + EDGE && p.x < x0 + w - EDGE && p.z < z0 + d - EDGE;
      for (let i = 0, j = 0; i < trip.length; i = j) {
        const kind = special(trip[i]);
        while (j < trip.length && special(trip[j]) === kind) j++;
        const a = i ? trip[i] : v.pos, b = j < trip.length ? trip[j - 1] : to, ahead = trip[Math.min(j - 1, i + 1)];
        // Entre deux morceaux d'autoroute, ou trop loin pour la grille : les voies suffisent.
        const part = kind || (i && j < trip.length && j - i < 6) || !held(a) ? null
          : streetPath(ctx, i ? { ...v, pos: { x: a.x, z: a.z }, heading: Math.atan2(ahead.x - a.x, ahead.z - a.z) } : v, b, i ? [] : discs, i ? false : hard, false);
        if (!part && !i && !kind) return null;
        for (const p of part ?? trip.slice(i, j)) out.push(p);
      }
      return out;
    }
  }
  if (to.x < x0 + EDGE || to.z < z0 + EDGE || to.x > x0 + w - EDGE || to.z > z0 + d - EDGE) {
    const trip = laneTrip(ctx, v, to), far = trip && beyond(f, trip);
    if (far) {
      const near = streetPath(ctx, v, far[0], discs, hard, false);
      return near && [...near, ...far.slice(1)];
    }
  }
  const shape = shapeOf(v.model);
  // Un camion passe aussi où c'est étroit, mais il fait un long détour pour l'éviter.
  const need = 1, big = shape.r > 1;
  const start = nearestNode(ctx, f, v.pos, need, false, 6);
  let goal = nearestNode(ctx, f, to, need, true, GOAL_REACH);
  if (goal < 0) goal = nearestNode(ctx, f, to, need, false, GOAL_REACH);
  if (start < 0 || goal < 0) return null;
  stamp++;
  for (const c of discs) {
    if (Math.hypot(c.vx, c.vz) > 1) continue;
    const reach = c.r + shape.r;
    const px = c.x - x0, pz = c.z - z0;
    for (let z = Math.ceil(pz - reach); z <= pz + reach; z++) {
      for (let x = Math.ceil(px - reach); x <= px + reach; x++) {
        if (x >= 0 && z >= 0 && x < w && z < d && Math.hypot(x - px, z - pz) < reach) f.busy[z * w + x] = stamp;
      }
    }
  }
  const gx = goal % w, gz = Math.floor(goal / w);
  const guess = (x: number, z: number) => {
    const a = Math.abs(x - gx), b = Math.abs(z - gz);
    return (Math.max(a, b) + (Math.SQRT2 - 1) * Math.min(a, b)) * GREED;
  };
  heapSize = 0;
  f.g[start] = 0; f.from[start] = -1; f.open[start] = stamp;
  push(start, guess(start % w, Math.floor(start / w)));
  let end = start, endH = Infinity;
  let seen = 0;
  while (heapSize) {
    const cur = pop();
    if (f.closed[cur] === stamp) continue;
    f.closed[cur] = stamp;
    // Rue barrée par des véhicules : inutile de fouiller toute la ville.
    if (hard && ++seen > HARD_LIMIT) return null;
    const x = cur % w, z = (cur - x) / w, h = guess(x, z);
    if (h < endH) { end = cur; endH = h; }
    if (cur === goal) break;
    for (let k = 0; k < 8; k++) {
      const nx = x + DX[k], nz = z + DZ[k];
      if (nx < 1 || nz < 1 || nx >= w - 1 || nz >= d - 1) continue;
      const n = nz * w + nx;
      if (f.closed[n] === stamp) continue;
      const space = room(ctx, f, nx, nz);
      if (space < need) continue;
      if (k > 3 && (room(ctx, f, nx, z) < need || room(ctx, f, x, nz) < need)) continue;
      let c = f.cost[n];
      if (f.fx[n] * DX[k] + f.fz[n] * DZ[k] < 0) c = f.wrong[n];
      if (space === 1) c += big ? COST.squeeze : COST.tight;
      if (f.busy[n] === stamp) {
        if (hard) continue;
        c += COST.vehicle;
      }
      const g = f.g[cur] + c * (k < 4 ? 1 : Math.SQRT2);
      if (f.open[n] === stamp && g >= f.g[n]) continue;
      f.open[n] = stamp; f.g[n] = g; f.from[n] = cur;
      push(n, g + guess(nx, nz));
    }
  }
  const path: Vec2[] = [];
  for (let n = end; n >= 0; n = f.from[n]) path.push({ x: (n % w) + x0, z: Math.floor(n / w) + z0 });
  path.reverse();
  // Le point exact, si une voiture y tient et qu'il n'est pas hors de la rue.
  if (end === goal && Math.hypot(to.x - x0 - gx, to.z - z0 - gz) < 1 && f.cost[goal] <= COST.sidewalk && clear(ctx, to, shape.r)) path.push({ x: to.x, z: to.z });
  smooth(ctx, path, shape.r);
  return path;
}

function clear(ctx: SimContext, p: Vec2, r: number): boolean {
  for (let z = Math.floor(p.z - r); z <= p.z + r; z++) {
    for (let x = Math.floor(p.x - r); x <= p.x + r; x++) {
      const dx = p.x - Math.max(x, Math.min(x + 1, p.x)), dz = p.z - Math.max(z, Math.min(z + 1, p.z));
      if (dx * dx + dz * dz < r * r - 1e-6 && solid(ctx, x, z)) return false;
    }
  }
  return true;
}
/** Arrondit les coins sans jamais frôler un obstacle. */
function smooth(ctx: SimContext, path: Vec2[], r: number): void {
  const q = { x: 0, z: 0 };
  for (let pass = 0; pass < 9; pass++) {
    for (let i = 1; i < path.length - 1; i++) {
      const a = path[i - 1], b = path[i + 1], p = path[i];
      q.x = p.x * 0.4 + (a.x + b.x) * 0.3;
      q.z = p.z * 0.4 + (a.z + b.z) * 0.3;
      if (Math.abs(q.x - p.x) + Math.abs(q.z - p.z) < 0.01 || !clear(ctx, q, r + 0.05)) continue;
      p.x = q.x; p.z = q.z;
    }
  }
}

// --- Manœuvres -------------------------------------------------------------------------

export const ARC = 1.2;
/** Marge de braquage gardée par rapport au plus serré. */
export const TIGHT = 0.96;
/** Place gardée autour de la voiture : ce qui est prévu doit passer pour de vrai. */
const SPARE = SKIN - 0.07;
/** Frottement toléré pour se dégager. */
export const RUB = 0.05;
const HEADINGS = 24, GRID = 0.6, MAX_NODES = 1900;
const HURRY = 1.25;
const REVERSE_COST = 1.7, SWITCH_COST = 2.5;
export interface Target { x: number; z: number; /** Direction voulue, null = peu importe. */ h: number | null }

/** Cases autour du départ, recopiées une fois : la recherche les relit des milliers de fois. */
const SPAN = 72;
interface Local { x0: number; z0: number; cells: Uint8Array }
const local0: Local = { x0: 0, z0: 0, cells: new Uint8Array(SPAN * SPAN) };
function near(ctx: SimContext, x: number, z: number, level: Pose3['level']): Local {
  const l = local0;
  l.x0 = Math.floor(x) - SPAN / 2;
  l.z0 = Math.floor(z) - SPAN / 2;
  // 2 : pas encore lue.
  l.cells.fill(2);
  spots.fill(0);
  source = ctx; blocked = solidFrom(level);
  return l;
}
let source: SimContext | null = null, blocked = solid;
/** Pour un cercle de voiture centré là, au décimètre : 0 pas encore vu, 1 libre, 2 bouché. */
const FINE = 10, WIDE = SPAN * FINE;
const spots = new Uint8Array(WIDE * WIDE);
function hits(l: Local, p: Pose3, shape: Shape, discs: readonly Disc[], allowed: number): boolean {
  if (allowed > SPARE) return hitsAt(l, p, shape, discs, allowed);
  const sin = Math.sin(p.h), cos = Math.cos(p.h);
  for (const o of shape.offsets) {
    const ix = Math.round((p.x + sin * o - l.x0) * FINE), iz = Math.round((p.z + cos * o - l.z0) * FINE);
    if (ix < 0 || iz < 0 || ix >= WIDE || iz >= WIDE) return true;
    const i = iz * WIDE + ix;
    if (!spots[i]) {
      one.x = l.x0 + ix / FINE; one.z = l.z0 + iz / FINE;
      spots[i] = hitsAt(l, one, { ...shape, offsets: ZERO }, discs, allowed) ? 2 : 1;
    }
    if (spots[i] === 2) return true;
  }
  return false;
}
const one: Pose3 = { x: 0, z: 0, h: 0 }, ZERO = [0];
/** Comme `touch`, mais seulement oui ou non. */
function hitsAt(l: Local, p: Pose3, shape: Shape, discs: readonly Disc[], allowed: number): boolean {
  const sin = Math.sin(p.h), cos = Math.cos(p.h), r = shape.r - allowed, r2 = r * r;
  for (const o of shape.offsets) {
    const x = p.x + sin * o, z = p.z + cos * o;
    for (const c of discs) if ((x - c.x) ** 2 + (z - c.z) ** 2 < (r + c.r) ** 2) return true;
    const x1 = Math.floor(x + r), z1 = Math.floor(z + r);
    for (let cz = Math.floor(z - r); cz <= z1; cz++) {
      for (let cx = Math.floor(x - r); cx <= x1; cx++) {
        const lx = cx - l.x0, lz = cz - l.z0;
        if (lx < 0 || lz < 0 || lx >= SPAN || lz >= SPAN) return true;
        const i = lz * SPAN + lx;
        let c = l.cells[i];
        if (c === 2) c = l.cells[i] = blocked(source!, cx, cz) ? 1 : 0;
        if (!c) continue;
        const dx = x - Math.max(cx, Math.min(cx + 1, x)), dz = z - Math.max(cz, Math.min(cz + 1, z));
        if (dx * dx + dz * dz < r2) return true;
      }
    }
  }
  return false;
}

interface Node { x: number; z: number; h: number; g: number; f: number; from: number; dir: 1 | -1; steer: number; /** Enfoncement permis : ne fait que diminuer. */ slack: number }

/** Suite d'arcs `sens,braquage` qui amène la voiture à l'un des points, sans rien toucher. null si rien de court. */
export function manoeuvre(ctx: SimContext, v: Vehicle, targets: readonly Target[], tolerance: number, discs: readonly Disc[], limit = MAX_NODES): string | null {
  if (!targets.length) return null;
  const shape = shapeOf(v.model), k = TIGHT / specOf(v).turnRadius;
  const turn = 0.5 / k;
  const guess = (p: Pose3): number => {
    let best = Infinity;
    for (const t of targets) {
      const dist = Math.max(0, Math.hypot(p.x - t.x, p.z - t.z) - tolerance);
      if (dist >= best) continue;
      const c = dist + (t.h === null ? 0 : Math.max(0, Math.abs(angleDelta(p.h, t.h)) - 0.35) * turn);
      if (c < best) best = c;
    }
    return best;
  };
  const keyOf = (p: Pose3) => {
    const h = Math.round((p.h / (2 * Math.PI)) * HEADINGS);
    return (Math.round(p.x / GRID) * 1024 + Math.round(p.z / GRID)) * HEADINGS + (((h % HEADINGS) + HEADINGS) % HEADINGS);
  };
  // Départ serré : on ne demande pas mieux que la situation actuelle.
  const p = poseOf(v);
  const depth = touch(ctx, p, shape, discs).depth, slack = Math.max(SKIN, depth + RUB);
  const local = near(ctx, p.x, p.z, p.level);
  const nodes: Node[] = [{ ...p, g: 0, f: guess(p), from: -1, dir: 1, steer: 0, slack }];
  const best = new Map<number, number>([[keyOf(p), 0]]);
  const done = new Set<number>();
  heapSize = 0;
  push(0, nodes[0].f);
  // Une longue caisse coûte plus cher à vérifier : elle essaie moins de poses.
  const most = limit * Math.min(1, 6 / shape.offsets.length);
  for (let count = 0; heapSize && count < most;) {
    const i = pop(), n = nodes[i], key = keyOf(n);
    if (done.has(key)) continue;
    done.add(key);
    count++;
    if (guess(n) <= 0 && i > 0) {
      const arcs: string[] = [];
      for (let j = i; nodes[j].from >= 0; j = nodes[j].from) arcs.push(`${nodes[j].dir},${nodes[j].steer}`);
      return arcs.reverse().join(';');
    }
    for (const dir of [1, -1] as const) {
      for (const steer of [0, 1, -1]) {
        p.x = n.x; p.z = n.z; p.h = n.h;
        // Parti serré contre quelque chose : chaque arc doit en sortir un peu plus.
        const allowed = n.slack;
        movePose(p, (dir * ARC) / 2, steer * k, shape.pivot);
        if (hits(local, p, shape, discs, allowed)) continue;
        movePose(p, (dir * ARC) / 2, steer * k, shape.pivot);
        if (hits(local, p, shape, discs, allowed)) continue;
        const left = allowed <= SPARE || !hits(local, p, shape, discs, SPARE) ? SPARE : Math.min(allowed, touch(ctx, p, shape, discs).depth + RUB / 2);
        const next = keyOf(p);
        if (done.has(next)) continue;
        const g = n.g + ARC * (dir < 0 ? REVERSE_COST : 1) + (n.from >= 0 && dir !== n.dir ? SWITCH_COST : 0) + (steer !== n.steer ? 0.15 : 0);
        const known = best.get(next);
        if (known !== undefined && known <= g) continue;
        best.set(next, g);
        const f = g + guess(p) * HURRY;
        nodes.push({ x: p.x, z: p.z, h: p.h, g, f, from: i, dir, steer, slack: left });
        push(nodes.length - 1, f);
      }
    }
  }
  return null;
}
