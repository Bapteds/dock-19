/**
 * Chemins de voiture. `streetPath` : grand trajet, sur les points entiers de la carte (coins de cases), qui préfère les
 * voies dans leur sens. `manoeuvre` : quelques mètres au volant près, marche arrière comprise. Rien n'est gardé d'utile
 * au résultat : les tableaux ne sont que des caches.
 */
import { GROUND_KINDS, type Lane, type MapDef, type SimContext, type Vec2, type Vehicle } from '../types';
import { angleDelta, cellIndex, distance } from '../query';
import { homeWindow } from '../world/window';
import { pointAt, project, sidesOf } from './flow';
import { shapeOf, solid, specOf, touch, SKIN, type Disc, type Pose3, type Shape, poseOf, solidFrom } from './common';
import { lanesAround, nearestLane } from '../world';
import { apart, levelOn, nearBridge } from '../world/deck';
import { isGateUp } from './gate';

// Coût d'un mètre selon le sol. Réglages de tracé, sans effet sur l'équilibrage.
const COST = { lane: 1, junction: 1, wrongWay: 2.4, oneWay: 6, motorway: 40, road: 1.5, sidewalk: 3.2, other: 4, tight: 8, squeeze: 10, vehicle: 12 };
/** Autoroute ou bretelle : jamais à contresens. */
const expressway = (l: Lane): boolean => l.fast === true || (l.junction === null && l.street !== undefined && l.opposite === null && l.beside == null);
const DX = [1, -1, 0, 0, 1, 1, -1, -1], DZ = [0, 0, 1, -1, 1, -1, 1, -1];

/**
 * Sol et voies de toute la carte, un octet par point entier, fait une fois au chargement : prix du sol, sens de la voie qui passe là, prix à
 * contresens. Le refaire à chaque fenêtre coûtait dix pas d'un coup.
 */
interface Ground { map: MapDef; w: number; of: Uint8Array }
/** Deux bits par renseignement, dans cet ordre. */
const PRICES = [COST.lane, COST.road, COST.sidewalk, COST.other], WRONGS = [0, COST.wrongWay, COST.oneWay, COST.motorway];
/** Par octet : prix du sol, puis prix d'un mètre dans chacune des huit directions. */
const costOf = new Float32Array(256), priceOf = new Float32Array(256 * 8);
for (let i = 0; i < 256; i++) {
  costOf[i] = PRICES[i & 3];
  for (let k = 0; k < 8; k++) priceOf[i * 8 + k] = (((i >> 4) & 3) - 1) * DX[k] + ((i >> 6) - 1) * DZ[k] < 0 ? WRONGS[(i >> 2) & 3] : costOf[i];
}
const NOWHERE = (1 << 4) | (1 << 6);
let ground: Ground | null = null;
function groundOf(map: MapDef): Ground {
  if (ground?.map === map) return ground;
  const w = map.width + 1, d = map.depth + 1, of = new Uint8Array(w * d), OTHER = 3;
  const kinds = GROUND_KINDS.map((g) => (g === 'route' ? 1 : g === 'trottoir' ? 2 : OTHER));
  // Le pire des quatre sols autour du point : chaque case n'est lue qu'une fois, la rangée d'avant est gardée.
  let above = new Uint8Array(w).fill(OTHER), row = new Uint8Array(w);
  for (let z = 0; z < d; z++) {
    if (z === d - 1) row.fill(OTHER);
    else {
      const at = cellIndex(map, map.x0, map.z0 + z);
      let left = OTHER;
      for (let x = 0; x < w; x++) {
        const here = x < w - 1 ? kinds[map.ground[at + x]] : OTHER;
        row[x] = left > here ? left : here;
        left = here;
      }
    }
    for (let x = 0; x < w; x++) of[z * w + x] = NOWHERE | (above[x] > row[x] ? above[x] : row[x]);
    [above, row] = [row, above];
  }
  for (const lane of map.roads.lanes) {
    const wrong = expressway(lane) ? 3 : lane.street !== undefined && lane.opposite === null ? 2 : 1;
    for (let i = 1; i < lane.points.length; i++) {
      const a = lane.points[i - 1], b = lane.points[i], len = Math.hypot(b.x - a.x, b.z - a.z);
      const way = (wrong << 2) | ((Math.round((b.x - a.x) / len) + 1) << 4) | ((Math.round((b.z - a.z) / len) + 1) << 6);
      for (let s = 0; s <= len; s += 0.5) {
        const px = a.x + ((b.x - a.x) * s) / len - map.x0, pz = a.z + ((b.z - a.z) * s) / len - map.z0;
        for (let z = Math.max(0, Math.ceil(pz - 0.9)); z <= pz + 0.9 && z < d; z++) {
          for (let x = Math.max(0, Math.ceil(px - 0.9)); x <= px + 0.9 && x < w; x++) {
            // Un croisement garde le sens de la voie qui le touche.
            if (lane.junction !== null) of[z * w + x] &= ~3; else of[z * w + x] = way;
          }
        }
      }
    }
  }
  return (ground = { map, w, of });
}

interface Field {
  map: MapDef;
  /** Fenêtre de simulation : un point entier de la fenêtre, coin compris, a le rang `z * w + x` depuis (`x0` ; `z0`). */
  x0: number; z0: number; w: number; d: number;
  /** Le sol de cette fenêtre, recopié de `groundOf`. */
  soil: Uint8Array;
  /** Cases déjà lues dans cette version de la grille : `version * 2 + pleine`. */
  cell: Int32Array; version: number; key: string;
  /** Place déjà calculée autour d'un point, dans cette version : `version * 4 + place`. */
  space: Int32Array;
}
let field: Field | null = null;
let heapN = new Int32Array(1 << 16), heapF = new Float32Array(1 << 16), heapSize = 0;

const areaOf = ({ map, state }: SimContext) => (state.mission?.sortie ? state.mission.area : homeWindow(map));
function fieldOf(ctx: SimContext): Field {
  const { map, state } = ctx, area = areaOf(ctx);
  if (!field || field.map !== map || field.x0 !== area.cx || field.z0 !== area.cz || field.w !== area.w + 1 || field.d !== area.d + 1) {
    const w = area.w + 1, d = area.d + 1, n = w * d, x0 = area.cx, z0 = area.cz, old = field && field.w === w && field.d === d ? field : null, all = groundOf(map);
    field = {
      map, x0, z0, w, d, soil: old?.soil ?? new Uint8Array(n),
      cell: old?.cell.fill(0) ?? new Int32Array(area.w * area.d), space: old?.space.fill(0) ?? new Int32Array(n), version: 0, key: '',
    };
    for (let z = 0; z < d; z++) {
      const from = (z + z0 - map.z0) * all.w + x0 - map.x0;
      field.soil.set(all.of.subarray(from, from + w), z * w);
    }
  }
  const m = state.mission;
  const key = `${state.seed}/${m?.id}/${state.traffic.gridVersion}/${state.traffic.takenObjects.length}/${m?.props.length}/${m?.containers.length}/${m?.memo.grille}/${isGateUp(state)}`;
  if (field.key !== key) { field.key = key; field.version++; }
  return field;
}
function full(ctx: SimContext, f: Field, x: number, z: number): boolean {
  if (x < 0 || z < 0 || x >= f.w - 1 || z >= f.d - 1) return true;
  const i = z * (f.w - 1) + x, base = f.version * 2;
  if (f.cell[i] < base) f.cell[i] = base + (solid(ctx, x + f.x0, z + f.z0) ? 1 : 0);
  return f.cell[i] > base;
}
let look = 0;
/** Cases de la fenêtre lues pendant l'appel en cours : `look * 2 + pleine`. */
let seen = new Int32Array(0);
/**
 * `solid` qui ne lit chaque case qu'une fois. À prendre au début d'un calcul et à jeter à la fin : entre les deux rien ne bouge, la
 * réponse est donc exactement la même.
 */
export function onceSolid(ctx: SimContext): typeof solid {
  const { cx: x0, cz: z0, w: width, d: depth } = areaOf(ctx), base = ++look * 2;
  if (seen.length < width * depth) seen = new Int32Array(width * depth);
  const known = seen;
  return (_, cx, cz) => {
    const x = cx - x0, z = cz - z0;
    if (x < 0 || z < 0 || x >= width || z >= depth) return solid(ctx, cx, cz);
    const i = z * width + x;
    if (known[i] < base) known[i] = base + (solid(ctx, cx, cz) ? 1 : 0);
    return known[i] > base;
  };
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
        if (dist >= bestD || (street && costOf[f.soil[k]] > COST.sidewalk) || room(ctx, f, x, z) < need) continue;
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
export function warmPaths(ctx: SimContext): void {
  fieldOf(ctx);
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
  const { map } = ctx, { pos: { x, z, level }, heading } = v, k = lastTrip;
  // Un même tracé le demande jusqu'à quatre fois : dur puis souple, pour les ponts puis pour le bord de la fenêtre.
  if (k && k.map === map && k.x === x && k.z === z && k.level === level && k.heading === heading && k.tx === to.x && k.tz === to.z && k.tl === to.level) return k.trip;
  const trip = findTrip(ctx, v, to);
  lastTrip = { map, x, z, level, heading, tx: to.x, tz: to.z, tl: to.level, trip };
  return trip;
}
let lastTrip: { map: MapDef; x: number; z: number; level: Vec2['level']; heading: number; tx: number; tz: number; tl: Vec2['level']; trip: TripPoint[] | null } | null = null;
/** Voies voisines de même sens, de chaque voie. */
let sides: { map: MapDef; of: number[][] } | null = null;
/** Recherche en cours, par numéro de voie. */
let time = new Float64Array(0), parent = new Int32Array(0), done = new Uint8Array(0);
function findTrip(ctx: SimContext, v: Vehicle, to: Vec2): TripPoint[] | null {
  const { lanes } = ctx.map.roads;
  if (sides?.map !== ctx.map) sides = { map: ctx.map, of: lanes.map((l) => sidesOf(ctx.map, l.id)) };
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
  if (time.length < lanes.length) { time = new Float64Array(lanes.length); parent = new Int32Array(lanes.length); done = new Uint8Array(lanes.length); }
  time.fill(Infinity); parent.fill(-1); done.fill(0);
  heapSize = 0;
  for (const s of starts) if (time[s.lane.id] === Infinity) { time[s.lane.id] = s.cost; push(s.lane.id, s.cost); }
  const startOf = (id: number) => starts.find((s) => s.lane.id === id);
  const reached = (g: (typeof goals)[number]) => done[g.lane.id] === 1 && (parent[g.lane.id] >= 0 || g.at >= startOf(g.lane.id)!.at);
  while (heapSize) {
    const id = pop(), lane = lanes[id];
    if (done[id]) continue;
    done[id] = 1;
    if (id === goals[0].lane.id && reached(goals[0])) break;
    const beside = sides.of[id], n = lane.next.length;
    for (let i = 0; i < n + beside.length; i++) {
      const next = i < n ? lane.next[i] : beside[i - n];
      if (i >= n && early.has(next)) continue;
      const cost = time[id] + (i < n || lane.next.includes(next) ? lane.length / lane.speed : ASIDE.cost);
      if (cost >= time[next]) continue;
      time[next] = cost; parent[next] = id;
      push(next, cost + distance(lanes[next].points[0], to) / 40);
    }
  }
  // Un point de l'autre côté d'une glissière, où aucune rue ne mène : sa voisine la plus proche.
  const goal = goals.find(reached);
  if (!goal) return null;
  const trip = [goal.lane.id];
  while (parent[trip[0]] >= 0) trip.unshift(parent[trip[0]]);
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

/** Ce qui décide d'une recherche sur la grille, avec la version de celle-ci. */
interface Ask { start: number; goal: number; big: boolean; hard: boolean; r: number; discs: readonly Disc[] }
/** Une recherche, en cours ou finie. `g`, `from`, `open`, `closed`, `busy` : ses tableaux, à la taille de la fenêtre. Les trois derniers valent `now` là où ils comptent. */
interface Search extends Ask {
  field: Field | null; version: number;
  now: number; g: Float32Array; from: Int32Array; open: Int32Array; closed: Int32Array; busy: Int32Array;
  heapN: Int32Array; heapF: Float32Array; size: number;
  end: number; endH: number; seen: number; state: 'cherche' | 'fini' | 'barre';
}
const newSearch = (): Search => ({
  start: -1, goal: -1, big: false, hard: false, r: 0, discs: [], field: null, version: -1, now: 0,
  g: new Float32Array(0), from: new Int32Array(0), open: new Int32Array(0), closed: new Int32Array(0), busy: new Int32Array(0),
  heapN: new Int32Array(1 << 14), heapF: new Float32Array(1 << 14), size: 0, end: -1, endH: Infinity, seen: 0, state: 'fini',
});
/** Celle du moment, et deux commencées d'avance (`draftPath`), pour deux voitures qui partent ensemble : rien d'autre ne touche à leurs tableaux. */
const current = newSearch(), drafts = [newSearch(), newSearch()];
/** Points visités d'avance, par pas. */
const DRAFT = 6000;
/** Pendant `draftPath` : la première recherche s'arrête en route. */
let draftOnly = false;
const LATER = new Error('brouillon');

const sameDiscs = (a: readonly Disc[], b: readonly Disc[]) => a.length === b.length && a.every((c, i) => c.x === b[i].x && c.z === b[i].z && c.r === b[i].r);
/** La recherche commencée d'avance si c'est exactement la même question, sinon une neuve. */
function searchFor(f: Field, ask: Ask): Search {
  for (const d of drafts) {
    if (d.field !== f || d.version !== f.version || d.start !== ask.start || d.goal !== ask.goal || d.big !== ask.big || d.hard !== ask.hard || d.r !== ask.r || !sameDiscs(d.discs, ask.discs)) continue;
    // L'autre servira la première à la prochaine voiture.
    if (d !== drafts[1]) drafts.reverse();
    return d;
  }
  if (draftOnly) drafts.reverse();
  const q = draftOnly ? drafts[1] : current, { w, d: depth, x0, z0 } = f, n = w * depth;
  Object.assign(q, ask, { field: f, version: f.version, size: 0, end: ask.start, endH: Infinity, seen: 0, state: 'cherche' });
  if (q.g.length < n) {
    q.g = new Float32Array(n); q.from = new Int32Array(n); q.open = new Int32Array(n); q.closed = new Int32Array(n); q.busy = new Int32Array(n);
    q.now = 0;
  }
  const now = ++q.now;
  for (const c of ask.discs) {
    const reach = c.r + ask.r, px = c.x - x0, pz = c.z - z0;
    for (let z = Math.ceil(pz - reach); z <= pz + reach; z++) {
      for (let x = Math.ceil(px - reach); x <= px + reach; x++) {
        if (x >= 0 && z >= 0 && x < w && z < depth && Math.hypot(x - px, z - pz) < reach) q.busy[z * w + x] = now;
      }
    }
  }
  q.g[ask.start] = 0; q.from[ask.start] = -1; q.open[ask.start] = now;
  q.heapN[0] = ask.start; q.heapF[0] = 0; q.size = 1;
  return q;
}
/** Poursuit la recherche sur `budget` points. Faux : la rue est barrée. */
function explore(ctx: SimContext, f: Field, q: Search, budget: number): boolean {
  if (q.state !== 'cherche') return q.state === 'fini';
  const { w, d, soil, space: spaces } = f, base = f.version * 4, { goal, big, hard, now, g: gs, from, open, closed, busy } = q, gx = goal % w, gz = (goal - gx) / w;
  let { size, end, endH, seen, heapN, heapF } = q, state: Search['state'] = 'fini';
  while (size) {
    if (budget-- <= 0) { state = 'cherche'; break; }
    // Le meilleur du tas.
    const cur = heapN[0], last = heapF[--size], tail = heapN[size];
    for (let i = 0; ;) {
      let c = 2 * i + 1;
      if (c >= size) { heapF[i] = last; heapN[i] = tail; break; }
      if (c + 1 < size && heapF[c + 1] < heapF[c]) c++;
      if (heapF[c] >= last) { heapF[i] = last; heapN[i] = tail; break; }
      heapF[i] = heapF[c]; heapN[i] = heapN[c];
      i = c;
    }
    if (closed[cur] === now) continue;
    closed[cur] = now;
    // Rue barrée par des véhicules : inutile de fouiller toute la ville.
    if (hard && ++seen > HARD_LIMIT) { state = 'barre'; break; }
    const x = cur % w, z = (cur - x) / w, a = Math.abs(x - gx), b = Math.abs(z - gz), h = ((a > b ? a : b) + (Math.SQRT2 - 1) * (a > b ? b : a)) * GREED;
    if (h < endH) { end = cur; endH = h; }
    if (cur === goal) break;
    const mine = gs[cur];
    for (let k = 0; k < 8; k++) {
      const dx = DX[k], dz = DZ[k], nx = x + dx, nz = z + dz;
      if (nx < 1 || nz < 1 || nx >= w - 1 || nz >= d - 1) continue;
      const n = nz * w + nx;
      if (closed[n] === now) continue;
      const space = spaces[n] < base ? room(ctx, f, nx, nz) : spaces[n] - base;
      if (space < 1) continue;
      if (k > 3 && ((spaces[cur + dx] < base ? room(ctx, f, nx, z) : spaces[cur + dx] - base) < 1 || (spaces[n - dx] < base ? room(ctx, f, x, nz) : spaces[n - dx] - base) < 1)) continue;
      let c = priceOf[(soil[n] << 3) + k];
      if (space === 1) c += big ? COST.squeeze : COST.tight;
      if (busy[n] === now) {
        if (hard) continue;
        c += COST.vehicle;
      }
      const g = mine + c * (k < 4 ? 1 : Math.SQRT2);
      if (open[n] === now && g >= gs[n]) continue;
      open[n] = now; gs[n] = g; from[n] = cur;
      const da = Math.abs(nx - gx), db = Math.abs(nz - gz), v = g + ((da > db ? da : db) + (Math.SQRT2 - 1) * (da > db ? db : da)) * GREED;
      if (size === heapN.length) {
        const more = new Int32Array(size * 2), keys = new Float32Array(size * 2);
        more.set(heapN); keys.set(heapF);
        q.heapN = heapN = more; q.heapF = heapF = keys;
      }
      let i = size++;
      while (i > 0) {
        const up = (i - 1) >> 1;
        if (heapF[up] <= v) break;
        heapF[i] = heapF[up]; heapN[i] = heapN[up];
        i = up;
      }
      heapF[i] = v; heapN[i] = n;
    }
  }
  q.size = size; q.end = end; q.endH = endH; q.seen = seen; q.state = state;
  return state !== 'barre';
}
/**
 * Commence d'avance la recherche que `streetPath` fera bientôt depuis là : un long trajet coûterait trop d'un coup. Ce n'est qu'une avance, le
 * résultat n'en dépend jamais : si la question a changé entre-temps, `streetPath` refait tout.
 */
export function draftPath(ctx: SimContext, v: Vehicle, to: Vec2, discs: readonly Disc[]): void {
  draftOnly = true;
  try { streetPath(ctx, v, to, discs, false); } catch (e) { if (e !== LATER) throw e; } finally { draftOnly = false; }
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
  const q = searchFor(f, { start, goal, big, hard, r: shape.r, discs: discs.filter((c) => Math.hypot(c.vx, c.vz) <= 1) });
  if (draftOnly) { explore(ctx, f, q, DRAFT); throw LATER; }
  if (!explore(ctx, f, q, Infinity)) return null;
  const { end, from } = q;
  const path: Vec2[] = [], filled = onceSolid(ctx);
  for (let n = end; n >= 0; n = from[n]) path.push({ x: (n % w) + x0, z: Math.floor(n / w) + z0 });
  path.reverse();
  // Le point exact, si une voiture y tient et qu'il n'est pas hors de la rue.
  if (end === goal && Math.hypot(to.x - x0 - (goal % w), to.z - z0 - Math.floor(goal / w)) < 1 && costOf[f.soil[goal]] <= COST.sidewalk && clear(ctx, filled, to, shape.r)) path.push({ x: to.x, z: to.z });
  smooth(ctx, filled, path, shape.r);
  return path;
}

function clear(ctx: SimContext, filled: typeof solid, p: Vec2, r: number): boolean {
  for (let z = Math.floor(p.z - r); z <= p.z + r; z++) {
    for (let x = Math.floor(p.x - r); x <= p.x + r; x++) {
      const dx = p.x - Math.max(x, Math.min(x + 1, p.x)), dz = p.z - Math.max(z, Math.min(z + 1, p.z));
      if (dx * dx + dz * dz < r * r - 1e-6 && filled(ctx, x, z)) return false;
    }
  }
  return true;
}
/** Arrondit les coins sans jamais frôler un obstacle. */
function smooth(ctx: SimContext, filled: typeof solid, path: Vec2[], r: number): void {
  const q = { x: 0, z: 0 };
  for (let pass = 0; pass < 9; pass++) {
    for (let i = 1; i < path.length - 1; i++) {
      const a = path[i - 1], b = path[i + 1], p = path[i];
      q.x = p.x * 0.4 + (a.x + b.x) * 0.3;
      q.z = p.z * 0.4 + (a.z + b.z) * 0.3;
      if (Math.abs(q.x - p.x) + Math.abs(q.z - p.z) < 0.01 || !clear(ctx, filled, q, r + 0.05)) continue;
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
interface Local { x0: number; z0: number; cells: Uint8Array; /** Rien autour de cette case, à portée d'un cercle de la voiture : 0 pas encore vu, 1 vrai, 2 faux. */ bare: Uint8Array }
const local0: Local = { x0: 0, z0: 0, cells: new Uint8Array(SPAN * SPAN), bare: new Uint8Array(SPAN * SPAN) };
function near(ctx: SimContext, x: number, z: number, level: Pose3['level']): Local {
  const l = local0;
  l.x0 = Math.floor(x) - SPAN / 2;
  l.z0 = Math.floor(z) - SPAN / 2;
  // 2 : pas encore lue.
  l.cells.fill(2);
  l.bare.fill(0);
  spots.fill(0);
  source = ctx; blocked = solidFrom(level);
  return l;
}
let source: SimContext | null = null, blocked = solid;
/** Pour un cercle de voiture centré là, au décimètre : 0 pas encore vu, 1 libre, 2 bouché. */
const FINE = 10, WIDE = SPAN * FINE;
const spots = new Uint8Array(WIDE * WIDE);
/** Une voiture centrée en `x`, `z` touche quelque chose. `sin`, `cos` : de son cap. */
function hits(l: Local, x: number, z: number, sin: number, cos: number, shape: Shape, discs: readonly Disc[], allowed: number): boolean {
  const { offsets } = shape;
  if (allowed > SPARE) {
    for (let k = 0; k < offsets.length; k++) if (blockedSpot(l, x + sin * offsets[k], z + cos * offsets[k], shape.r - allowed, discs)) return true;
    return false;
  }
  for (let k = 0; k < offsets.length; k++) {
    const o = offsets[k], ix = Math.round((x + sin * o - l.x0) * FINE), iz = Math.round((z + cos * o - l.z0) * FINE);
    if (ix < 0 || iz < 0 || ix >= WIDE || iz >= WIDE) return true;
    const i = iz * WIDE + ix;
    let seen = spots[i];
    if (!seen) {
      one.x = l.x0 + ix / FINE; one.z = l.z0 + iz / FINE;
      seen = spots[i] = blockedSpot(l, one.x, one.z, shape.r - allowed, discs) ? 2 : 1;
    }
    if (seen === 2) return true;
  }
  return false;
}
const one = { x: 0, z: 0 };
const isFull = (l: Local, i: number, cx: number, cz: number): boolean => {
  if (l.cells[i] === 2) l.cells[i] = blocked(source!, cx, cz) ? 1 : 0;
  return l.cells[i] === 1;
};
/** Aucune case pleine à `reach` cases autour de celle-ci. */
function isBare(l: Local, mx: number, mz: number, reach: number): boolean {
  const x = mx - l.x0, z = mz - l.z0;
  if (x < reach || z < reach || x >= SPAN - reach || z >= SPAN - reach) return false;
  const i = z * SPAN + x;
  if (!l.bare[i]) {
    l.bare[i] = 1;
    for (let dz = -reach; dz <= reach && l.bare[i] === 1; dz++) for (let dx = -reach; dx <= reach; dx++) if (isFull(l, i + dz * SPAN + dx, mx + dx, mz + dz)) { l.bare[i] = 2; break; }
  }
  return l.bare[i] === 1;
}
/** Un cercle de rayon `r`, centré là, touche quelque chose. */
function blockedSpot(l: Local, x: number, z: number, r: number, discs: readonly Disc[]): boolean {
  for (let k = 0; k < discs.length; k++) { const c = discs[k]; if ((x - c.x) ** 2 + (z - c.z) ** 2 < (r + c.r) ** 2) return true; }
  if (isBare(l, Math.floor(x), Math.floor(z), Math.ceil(r))) return false;
  const x1 = Math.floor(x + r), z1 = Math.floor(z + r), r2 = r * r;
  for (let cz = Math.floor(z - r); cz <= z1; cz++) {
    for (let cx = Math.floor(x - r); cx <= x1; cx++) {
      const lx = cx - l.x0, lz = cz - l.z0;
      if (lx < 0 || lz < 0 || lx >= SPAN || lz >= SPAN) return true;
      if (!isFull(l, lz * SPAN + lx, cx, cz)) continue;
      const dx = x - Math.max(cx, Math.min(cx + 1, x)), dz = z - Math.max(cz, Math.min(cz + 1, z));
      if (dx * dx + dz * dz < r2) return true;
    }
  }
  return false;
}
/** Poses essayées, une par rang : place, cap, prix du trajet, reste à faire estimé, enfoncement permis (il ne fait que diminuer), d'où elle vient. */
const poses = { size: 0, x: new Float64Array(0), z: new Float64Array(0), h: new Float64Array(0), g: new Float64Array(0), left: new Float64Array(0), slack: new Float64Array(0), from: new Int32Array(0), dir: new Int8Array(0), steer: new Int8Array(0) };
function holdPoses(n: number): typeof poses {
  if (poses.size < n) {
    poses.size = n;
    for (const k of ['x', 'z', 'h', 'g', 'left', 'slack'] as const) poses[k] = new Float64Array(n);
    poses.from = new Int32Array(n); poses.dir = new Int8Array(n); poses.steer = new Int8Array(n);
  }
  return poses;
}
/** Poses déjà vues, par `keyOf` : table à cases, vidée en changeant de numéro. Bien plus vite lue qu'une `Map`. */
const TABLE = 1 << 15;
const knownKey = new Int32Array(TABLE), knownIn = new Int32Array(TABLE), knownG = new Float64Array(TABLE), knownDone = new Uint8Array(TABLE);
let turnStamp = 0;
/** Case de cette pose, ou -1 si elle est nouvelle. */
function findSlot(key: number): number {
  let i = (Math.imul(key, 0x9e3779b1) >>> 17) & (TABLE - 1);
  while (knownIn[i] === turnStamp && knownKey[i] !== key) i = (i + 1) & (TABLE - 1);
  return knownIn[i] === turnStamp ? i : -1;
}
/** Case de cette pose. Nouvelle : prix infini, pas encore faite. */
function slotOf(key: number): number {
  let i = (Math.imul(key, 0x9e3779b1) >>> 17) & (TABLE - 1);
  while (knownIn[i] === turnStamp && knownKey[i] !== key) i = (i + 1) & (TABLE - 1);
  if (knownIn[i] !== turnStamp) { knownIn[i] = turnStamp; knownKey[i] = key; knownG[i] = Infinity; knownDone[i] = 0; }
  return i;
}

/** Suite d'arcs `sens,braquage` qui amène la voiture à l'un des points, sans rien toucher. null si rien de court. */
export function manoeuvre(ctx: SimContext, v: Vehicle, targets: readonly Target[], tolerance: number, discs: readonly Disc[], limit = MAX_NODES): string | null {
  if (!targets.length) return null;
  const shape = shapeOf(v.model), k = TIGHT / specOf(v).turnRadius, { pivot } = shape;
  const turn = 0.5 / k, tx = Float64Array.from(targets, (t) => t.x), tz = Float64Array.from(targets, (t) => t.z);
  const th = Float64Array.from(targets, (t) => t.h ?? NaN);
  const guess = (p: Pose3): number => {
    let best = Infinity, far = Infinity, first = 0;
    for (let i = 0; i < targets.length; i++) {
      const dx = p.x - tx[i], dz = p.z - tz[i], d = dx * dx + dz * dz;
      if (d < far) { far = d; first = i; }
    }
    // Le plus proche d'abord : presque tous les autres sont alors bien trop loin pour faire mieux, inutile de les mesurer au plus juste.
    far = Infinity;
    for (let k = -1; k < targets.length; k++) {
      const i = k < 0 ? first : k, dx = p.x - tx[i], dz = p.z - tz[i];
      if (dx * dx + dz * dz > far) continue;
      const h = th[i];
      const dist = Math.max(0, Math.hypot(dx, dz) - tolerance);
      if (dist >= best) continue;
      const c = dist + (h !== h ? 0 : Math.max(0, Math.abs(angleDelta(p.h, h)) - 0.35) * turn);
      if (c < best) { best = c; far = (c + tolerance + 0.01) ** 2; }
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
  // Une longue caisse coûte plus cher à vérifier : elle essaie moins de poses.
  const most = limit * Math.min(1, 6 / shape.offsets.length);
  // Six arcs par pose, au plus.
  const n = holdPoses(6 * Math.ceil(most) + 7);
  turnStamp++;
  let size = 1;
  n.x[0] = p.x; n.z[0] = p.z; n.h[0] = p.h; n.g[0] = 0; n.left[0] = guess(p); n.slack[0] = slack; n.from[0] = -1; n.dir[0] = 1; n.steer[0] = 0;
  knownG[slotOf(keyOf(p))] = 0;
  heapSize = 0;
  push(0, n.left[0]);
  for (let count = 0; heapSize && count < most;) {
    const i = pop(), x = n.x[i], z = n.z[i], h = n.h[i];
    p.x = x; p.z = z; p.h = h;
    const mine = slotOf(keyOf(p));
    if (knownDone[mine]) continue;
    knownDone[mine] = 1;
    count++;
    if (n.left[i] <= 0 && i > 0) {
      const arcs: string[] = [];
      for (let j = i; n.from[j] >= 0; j = n.from[j]) arcs.push(`${n.dir[j]},${n.steer[j]}`);
      return arcs.reverse().join(';');
    }
    // Parti serré contre quelque chose : chaque arc doit en sortir un peu plus.
    const allowed = n.slack[i], sin = Math.sin(h), cos = Math.cos(h);
    for (let dir = 1; dir >= -1; dir -= 2) {
      const ds = (dir * ARC) / 2, price = n.g[i] + ARC * (dir < 0 ? REVERSE_COST : 1) + (n.from[i] >= 0 && dir !== n.dir[i] ? SWITCH_COST : 0);
      for (let turned = 0; turned < 3; turned++) {
        const steer = turned === 2 ? -1 : turned, bend = steer * k;
        // `movePose`, deux fois la moitié d'un arc, sans recalculer deux fois le même sinus.
        let x1: number, z1: number, s1 = sin, c1 = cos, s2 = sin, c2 = cos;
        const bx = x - sin * pivot, bz = z - cos * pivot;
        if (turned === 0) {
          x1 = bx + sin * (ds + pivot); z1 = bz + cos * (ds + pivot);
          p.x = x1 - sin * pivot + sin * (ds + pivot); p.z = z1 - cos * pivot + cos * (ds + pivot); p.h = h;
        } else {
          const h1 = h + bend * ds, h2 = h1 + bend * ds;
          s1 = Math.sin(h1); c1 = Math.cos(h1); s2 = Math.sin(h2); c2 = Math.cos(h2);
          x1 = bx + (cos - c1) / bend + s1 * pivot; z1 = bz + (s1 - sin) / bend + c1 * pivot;
          p.x = x1 - s1 * pivot + (c1 - c2) / bend + s2 * pivot; p.z = z1 - c1 * pivot + (s2 - s1) / bend + c2 * pivot; p.h = h2;
        }
        // Déjà fait, ou atteint à moindre prix : inutile de vérifier la place.
        const g = price + (steer !== n.steer[i] ? 0.15 : 0), key = keyOf(p), old = findSlot(key);
        if (old >= 0 && (knownDone[old] || knownG[old] <= g)) continue;
        if (hits(local, x1, z1, s1, c1, shape, discs, allowed) || hits(local, p.x, p.z, s2, c2, shape, discs, allowed)) continue;
        const left = allowed <= SPARE || !hits(local, p.x, p.z, s2, c2, shape, discs, SPARE) ? SPARE : Math.min(allowed, touch(ctx, p, shape, discs).depth + RUB / 2);
        knownG[old >= 0 ? old : slotOf(key)] = g;
        const rest = guess(p);
        n.x[size] = p.x; n.z[size] = p.z; n.h[size] = p.h; n.g[size] = g; n.left[size] = rest; n.slack[size] = left; n.from[size] = i; n.dir[size] = dir; n.steer[size] = steer;
        push(size++, g + rest * HURRY);
      }
    }
  }
  return null;
}
