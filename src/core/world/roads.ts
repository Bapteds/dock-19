/**
 * Voies, croisements, coins de rue et passages piétons, tous tirés des bandes de `plan.ts`. Propriétaire : dev-monde.
 * Changer une bande suffit, sauf pour les mâts des feux et l'éclairage : ils sont dans `objets.json`.
 *
 * Mots : une « bande » va de façade à façade. Le « bord » est la limite entre la chaussée et le trottoir. La « pointe » d'un coin est le
 * point où deux bords se couperaient à angle droit : le coin arrondi commence `r` mètres après elle, sur chaque rue.
 */
import { TRAFFIC } from '../../data';
import type { CellRect, Crosswalk, GroundKind, Junction, Lane, RoadNetwork, Vec2, WalkGraph } from '../types';
import {
  CITY_SIZE, CLOSED_ROADS, CORNER_RADIUS, LANE_SPEED, LIGHTS, MID_CROSSINGS, ROADS, SHORTEST_LANE, SIDEWALK, WALK_LINE, roadwayOf, type RoadPlan,
} from './plan';
import { BUILDINGS } from './town';

/** Passage piéton : largeur, et son retrait dans l'arrondi du coin (le bord n'y a bougé que de quelques centimètres). */
const WALK = 3, TUCK = 2;
/** Ligne d'arrêt sans passage piéton : à cette distance de la chaussée croisée. */
const BARE = 1;
/** Deux rues aussi proches ne font qu'un croisement : aucune voiture ne tiendrait entre les deux. */
const MERGE = 8;
/** Rayon d'un virage, au plus : au-delà, on roule tout droit avant de tourner. Le bus en demande 10. */
const WIDE = 12;
/** Une voiture qui tourne à droite : rayon du coin, plus ceci. */
const PAST_KERB = 4;
type Side = 'n' | 's' | 'w' | 'e';

/** Coin de trottoir. `at` : la pointe. `u`, `v` : vers le pâté de maisons, le long de x et de z. */
export interface Corner { at: Vec2; u: 1 | -1; v: 1 | -1; r: number; junction: number; roads: [z: string, x: string] }

/** Une rue qui part d'un croisement. */
interface Arm {
  side: Side; road: RoadPlan;
  /** Ligne d'arrêt, en x ou en z de la carte. */
  stop: number;
  walk: CellRect | null;
}
/** Une rue nord-sud et celles qu'elle croise au même endroit : une seule d'habitude, plusieurs quand elles se font face ou presque. */
interface Crossing {
  z: RoadPlan; xs: RoadPlan[];
  /** Chaussée nord-sud, puis chaussées est-ouest d'un bout à l'autre du groupe. */
  x0: number; x1: number; z0: number; z1: number;
  arms: Arm[];
  corners: Corner[];
}

const start = (r: RoadPlan) => (r.axis === 'x' ? r.band.cx : r.band.cz);
const end = (r: RoadPlan) => (r.axis === 'x' ? r.band.cx + r.band.w : r.band.cz + r.band.d);
const side = (r: RoadPlan) => (r.axis === 'x' ? r.band.cz : r.band.cx);
/** Bords de la chaussée, sur la carte. */
const kerbs = (r: RoadPlan): [number, number] => { const [a, b] = roadwayOf(r); return [side(r) + a, side(r) + b]; };
const closed = (r: RoadPlan) => CLOSED_ROADS.includes(r.id);

const X_ROADS = ROADS.filter((r) => r.axis === 'x');
const Z_ROADS = ROADS.filter((r) => r.axis === 'z');

const CROSSINGS: Crossing[] = [];
for (const z of Z_ROADS) {
  const [x0, x1] = kerbs(z), w0 = z.band.cx, w1 = w0 + z.band.w;
  let group: Crossing | null = null;
  for (const x of X_ROADS.filter((r) => start(r) <= w1 && end(r) >= w0).sort((a, b) => kerbs(a)[0] - kerbs(b)[0])) {
    const [z0, z1] = kerbs(x);
    if (!group || z0 - group.z1 >= MERGE) CROSSINGS.push((group = { z, xs: [], x0, x1, z0, z1, arms: [], corners: [] }));
    group.xs.push(x);
    group.z1 = Math.max(group.z1, z1);
    for (const [s, there] of [['w', start(x) < w0], ['e', end(x) > w1]] as const) if (there) group.arms.push({ side: s, road: x, stop: 0, walk: null });
  }
}
for (const c of CROSSINGS) {
  if (start(c.z) < c.z0 - SIDEWALK) c.arms.push({ side: 'n', road: c.z, stop: 0, walk: null });
  if (end(c.z) > c.z1 + SIDEWALK + 1) c.arms.push({ side: 's', road: c.z, stop: 0, walk: null });
}
const armsOf = (c: Crossing, s: Side) => c.arms.filter((a) => a.side === s);

/** Croisement suivant de la même rue de ce côté, et mètres de chaussée entre les deux. */
function nextOf(c: Crossing, { side: s, road }: Arm): { gap: number; near: number } | null {
  const up = s === 'n' || s === 'w', from = s === 'n' ? c.z0 : s === 's' ? c.z1 : s === 'w' ? c.x0 : c.x1;
  let best: { gap: number; near: number } | null = null;
  for (const o of CROSSINGS) {
    if (o === c || (o.z !== road && !o.xs.includes(road))) continue;
    const near = road.axis === 'z' ? (up ? o.z1 : o.z0) : up ? o.x1 : o.x0, gap = up ? from - near : near - from;
    if (gap >= 0 && (!best || gap < best.gap)) best = { gap, near };
  }
  return best;
}
/** Trop courte pour deux passages et une voiture : un seul passage, au milieu, pour les deux croisements. */
const isShort = (gap: number) => gap < 2 * (BARE + WALK) + SHORTEST_LANE;

/** Le plus grand rayon, `most` au plus, qui laisse 1 m de trottoir devant chaque bâtiment. */
function radiusAt(at: Vec2, u: number, v: number, most: number): number {
  for (let r = most; r > 2; r--) {
    const tight = BUILDINGS.some(({ rect: b }) => {
      const x = u > 0 ? b.cx - at.x : at.x - b.cx - b.w, z = v > 0 ? b.cz - at.z : at.z - b.cz - b.d;
      const far = u > 0 ? b.cx + b.w - at.x : at.x - b.cx, deep = v > 0 ? b.cz + b.d - at.z : at.z - b.cz;
      if (far <= 0 || deep <= 0) return false;
      const a = r - Math.max(0, x), c = r - Math.max(0, z);
      return a > 0 && c > 0 && Math.hypot(a, c) > r - 1 + 1e-6;
    });
    if (!tight) return r;
  }
  return 2;
}
for (const c of CROSSINGS) {
  for (const arm of c.arms) {
    if (arm.side !== 'w' && arm.side !== 'e') continue;
    const u = arm.side === 'e' ? 1 : -1, [z0, z1] = kerbs(arm.road), same = armsOf(c, arm.side).map((a) => kerbs(a.road));
    for (const v of [-1, 1] as const) {
      const at = { x: u > 0 ? c.x1 : c.x0, z: v > 0 ? z1 : z0 };
      // La rue nord-sud s'arrête là : le trottoir d'en face file tout droit.
      if (v > 0 ? end(c.z) <= z1 + SIDEWALK + 1 : start(c.z) >= z0 - SIDEWALK) continue;
      let most = CORNER_RADIUS;
      const beside = same.map(([a, b]) => (v > 0 ? a - z1 : z0 - b)).filter((g) => g > 0);
      if (beside.length) most = Math.min(most, Math.floor(Math.min(...beside) / 2));
      else {
        const far = armsOf(c, v > 0 ? 's' : 'n')[0], next = far && nextOf(c, far), extra = v > 0 ? c.z1 - z1 : z0 - c.z0;
        if (next && isShort(next.gap)) most = Math.min(most, Math.floor(extra + (next.gap - WALK) / 2) + TUCK);
        else if (next) most = Math.min(most, Math.floor(extra + (next.gap - SHORTEST_LANE) / 2) - WALK + TUCK);
      }
      c.corners.push({ at, u, v, r: radiusAt(at, u, v, Math.max(2, most)), junction: -1, roads: [c.z.id, arm.road.id] });
    }
  }
  for (const arm of c.arms) {
    const up = arm.side === 'n' || arm.side === 'w', sign = up ? -1 : 1, long = arm.road.axis === 'z';
    const edge = arm.side === 'n' ? c.z0 : arm.side === 's' ? c.z1 : arm.side === 'w' ? c.x0 : c.x1, next = nextOf(c, arm);
    const [a, b] = kerbs(arm.road), rect = (v: number): CellRect => (long ? { cx: a, cz: v, w: b - a, d: WALK } : { cx: v, cz: a, w: WALK, d: b - a });
    if (next && isShort(next.gap)) {
      arm.stop = edge + sign * BARE;
      // Écrit une fois, par le croisement du nord ou de l'ouest.
      if (!up) arm.walk = rect(Math.round((edge + next.near - WALK) / 2));
      continue;
    }
    // Assez loin de chaque coin qui touche cette rue.
    const line = Math.max(BARE, ...c.corners.filter((k) => (long ? k.v === sign : k.u === sign && k.roads[1] === arm.road.id))
      .map((k) => ((long ? k.at.z : k.at.x) - edge) * sign + k.r - TUCK));
    arm.walk = rect(up ? edge - line - WALK : edge + line);
    arm.stop = edge + sign * (line + WALK);
  }
}
/** Le croisement d'une ligne d'arrêt à l'autre, passages compris. */
function zoneOf(c: Crossing): CellRect {
  const stops = (s: Side) => armsOf(c, s).map((a) => a.stop);
  const x0 = Math.min(c.z.band.cx, ...stops('w')), x1 = Math.max(c.z.band.cx + c.z.band.w, ...stops('e'));
  const z0 = Math.min(...stops('n'), ...(armsOf(c, 'n').length ? [] : [c.xs[0].band.cz]));
  const z1 = Math.max(...stops('s'), ...(armsOf(c, 's').length ? [] : c.xs.map((x) => end(x) && x.band.cz + x.band.d)));
  return { cx: x0, cz: z0, w: x1 - x0, d: z1 - z0 };
}

/** Morceaux d'une route entre les croisements donnés, du plus petit au plus grand. */
function stretches(r: RoadPlan, crossings: readonly Crossing[]): { from: number; to: number; before: Crossing | null; after: Crossing | null }[] {
  const [low, high]: [Side, Side] = r.axis === 'x' ? ['w', 'e'] : ['n', 's'];
  const along = crossings.filter((c) => c.z === r || c.xs.includes(r)).map((c) => {
    const at = (s: Side) => c.arms.find((a) => a.side === s && a.road === r)?.stop;
    // Rue qui finit contre l'autre : rien au-delà.
    return { c, a: at(low) ?? -Infinity, b: at(high) ?? Infinity };
  }).sort((p, q) => Math.max(p.a, -1) - Math.max(q.a, -1));
  const list = [];
  let from = start(r);
  let before: Crossing | null = null;
  for (const { c, a, b } of along) {
    if (a > from) list.push({ from, to: a, before, after: c });
    from = b;
    before = c;
  }
  if (end(r) > from) list.push({ from, to: end(r), before, after: null });
  return list;
}

// ---------------------------------------------------------------------------
// Voies
// ---------------------------------------------------------------------------

function lengthOf(points: readonly Vec2[]): number {
  let n = 0;
  for (let i = 1; i < points.length; i++) n += Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z);
  return n;
}

const PARTS = 8;
/** Virage : tout droit, un quart de cercle, tout droit. `fromX` : on arrive le long de x. */
function arc(a: Vec2, b: Vec2, fromX: boolean, most = WIDE): Vec2[] {
  const k = fromX ? { x: b.x, z: a.z } : { x: a.x, z: b.z };
  const la = Math.hypot(k.x - a.x, k.z - a.z), lb = Math.hypot(b.x - k.x, b.z - k.z), r = Math.min(la, lb, most);
  const p = { x: k.x + ((a.x - k.x) * r) / la, z: k.z + ((a.z - k.z) * r) / la }, q = { x: k.x + ((b.x - k.x) * r) / lb, z: k.z + ((b.z - k.z) * r) / lb };
  const o = { x: p.x + q.x - k.x, z: p.z + q.z - k.z };
  const out = Array.from({ length: PARTS + 1 }, (_, i) => {
    const t = (Math.PI / 2) * (i / PARTS), s = Math.sin(t), c = Math.cos(t);
    return { x: o.x + (p.x - o.x) * c + (q.x - o.x) * s, z: o.z + (p.z - o.z) * c + (q.z - o.z) * s };
  });
  if (la > r + 0.01) out.unshift({ ...a }); else out[0] = { ...a };
  if (lb > r + 0.01) out.push({ ...b }); else out[out.length - 1] = { ...b };
  return out;
}
/** Au plus loin, un long véhicule commence à tourner à cette distance du coin des deux voies ; et poussée de sa courbe, avant puis après. */
const LONG_TURN = { from: 10.5, push: 14, land: 2 };
/** Virage à droite d'un bus ou d'un camion : il avance dans le croisement, se déporte, puis se rabat. Ses roues arrière évitent le coin. */
export function wideTurn(a: Vec2, b: Vec2, fromX: boolean): Vec2[] {
  const k = fromX ? { x: b.x, z: a.z } : { x: a.x, z: b.z }, la = Math.hypot(k.x - a.x, k.z - a.z), lb = Math.hypot(b.x - k.x, b.z - k.z);
  const u = { x: (k.x - a.x) / la, z: (k.z - a.z) / la }, v = { x: (b.x - k.x) / lb, z: (b.z - k.z) / lb }, near = Math.min(la, LONG_TURN.from), after = Math.min(lb, LONG_TURN.from);
  const p = { x: k.x - u.x * near, z: k.z - u.z * near }, q = { x: k.x + v.x * after, z: k.z + v.z * after };
  const c = { x: k.x + u.x * LONG_TURN.push, z: k.z + u.z * LONG_TURN.push }, d = { x: q.x - v.x * LONG_TURN.land, z: q.z - v.z * LONG_TURN.land };
  const out = Array.from({ length: PARTS * 2 + 1 }, (_, i) => {
    const t = i / (PARTS * 2), o = 1 - t, w = [o * o * o, 3 * o * o * t, 3 * o * t * t, t * t * t];
    return { x: w[0] * p.x + w[1] * c.x + w[2] * d.x + w[3] * q.x, z: w[0] * p.z + w[1] * c.z + w[2] * d.z + w[3] * q.z };
  });
  if (la > near + 0.01) out.unshift({ ...a });
  if (lb > after + 0.01) out.push({ ...b });
  return out;
}
/** D'une rue à celle d'en face, décalée : deux arcs égaux, l'un dans un sens puis l'autre. */
function jog(a: Vec2, b: Vec2): Vec2[] {
  const far = Math.abs(b.x - a.x), off = Math.abs(b.z - a.z), dx = Math.sign(b.x - a.x), dz = Math.sign(b.z - a.z);
  if (off < 0.1) return [{ ...a }, { ...b }];
  const r = (far * far + off * off) / (4 * off), top = Math.atan2(off, far) * 2;
  const half = Array.from({ length: PARTS / 2 + 1 }, (_, i) => { const t = (top * i) / (PARTS / 2); return { x: r * Math.sin(t), z: r * (1 - Math.cos(t)) }; });
  return [...half.map((p) => ({ x: a.x + dx * p.x, z: a.z + dz * p.z })), ...half.slice(0, -1).reverse().map((p) => ({ x: b.x - dx * p.x, z: b.z - dz * p.z }))];
}

/**
 * Virage à droite -> le même pour un véhicule de plus de 7 m. Ces voies sont à la fin de `lanes` et dans le `next` de personne :
 * une voiture ne les prend jamais. Un long véhicule remplace la voie du virage par celle-ci.
 */
export const WIDE_TURNS: ReadonlyMap<number, number> = new Map();

export function buildRoads(): RoadNetwork {
  const wide = WIDE_TURNS as Map<number, number>, rights: { turn: Lane; fromX: boolean }[] = [];
  wide.clear();
  const lanes: Lane[] = [];
  /** Une rue fermée ne fait pas un croisement : l'avenue passe tout droit. */
  const real = CROSSINGS.filter((c) => !c.xs.every(closed));
  const cycle = 2 * (TRAFFIC.lights.green + TRAFFIC.lights.orange + TRAFFIC.lights.allRed);
  const junctions: Junction[] = [];
  real.forEach((c, id) => {
    const above = real.findIndex((o) => o.z === c.z && c.z0 - o.z1 > 0 && isShort(c.z0 - o.z1));
    junctions.push({
      id, rect: zoneOf(c), phases: 2,
      control: LIGHTS.some(([x, z]) => z === c.z.id && c.xs.some((r) => r.id === x)) ? 'feux' : 'priorite',
      // Deux feux très proches passent au vert ensemble : personne n'attend entre les deux.
      offset: above >= 0 ? junctions[above].offset : (id * 11) % cycle,
    });
  });
  const add = (lane: Omit<Lane, 'id' | 'length' | 'next'>): Lane => {
    const full: Lane = { ...lane, id: lanes.length, length: lengthOf(lane.points), next: [] };
    lanes.push(full);
    return full;
  };

  /** `file` : 0 le long du trottoir de droite, puis vers le milieu. `last` : la plus proche du milieu. */
  interface Seat { road: RoadPlan; dir: 1 | -1; file: number; last: boolean }
  const arriving: Lane[][] = real.map(() => []);
  const leaving: Lane[][] = real.map(() => []);
  const seats = new Map<Lane, Seat>();
  for (const r of ROADS) {
    if (closed(r)) continue;
    // Le bord droit d'une voie est du côté de la façade : on range chaque sens du bord vers le milieu.
    const mid = (r.axis === 'x' ? r.band.d : r.band.w) / 2;
    const files = r.lanes.map((l) => {
      const same = r.lanes.filter((o) => o.dir === l.dir).sort((a, b) => Math.abs(b.at - mid) - Math.abs(a.at - mid));
      return { file: same.indexOf(l), last: same.indexOf(l) === same.length - 1 };
    });
    for (const s of stretches(r, real)) {
      const group = r.lanes.map(({ at, dir }, i) => {
        const across = side(r) + at;
        const point = (v: number): Vec2 => (r.axis === 'x' ? { x: v, z: across } : { x: across, z: v });
        const [origin, target] = dir > 0 ? [s.before, s.after] : [s.after, s.before];
        const lane = add({
          points: dir > 0 ? [point(s.from), point(s.to)] : [point(s.to), point(s.from)],
          speed: LANE_SPEED[r.kind], heavy: r.heavy, opposite: null, junction: null,
          stopAt: target ? real.indexOf(target) : null, entry: !origin, phase: target && r.axis === 'z' ? 1 : 0,
        });
        seats.set(lane, { road: r, dir, ...files[i] });
        if (target) arriving[real.indexOf(target)].push(lane);
        if (origin) leaving[real.indexOf(origin)].push(lane);
        return lane;
      });
      // Un terre-plein ne se traverse pas : ni demi-tour, ni dépassement par en face.
      if (r.median || group.length !== 2 || r.lanes[0].dir === r.lanes[1].dir) continue;
      group[0].opposite = group[1].id;
      group[1].opposite = group[0].id;
    }
  }
  real.forEach((_, j) => {
    for (const from of arriving[j]) {
      const f = seats.get(from)!;
      for (const to of leaving[j]) {
        const t = seats.get(to)!, straight = f.road.axis === t.road.axis;
        if (straight ? f.dir !== t.dir : false) continue;
        // Demi-tour vers la rue voisine du même côté : non. Il se fait par la rue suivante.
        if (straight && f.road !== t.road && armOf(real[j], f.road) === armOf(real[j], t.road)) continue;
        // Tout droit dans sa file. À droite depuis celle du trottoir, à gauche depuis celle du milieu, vers n'importe quelle file.
        if (straight && Math.min(f.file, laneCount(t) - 1) !== t.file) continue;
        const right = f.road.axis === 'x' ? f.dir === t.dir : f.dir !== t.dir;
        if (!straight && !(right ? f.file === 0 : f.last)) continue;
        const a = from.points[from.points.length - 1], b = to.points[0];
        // À droite, au plus près du coin sans le mordre.
        const k = f.road.axis === 'x' ? { x: b.x, z: a.z } : { x: a.x, z: b.z };
        const corner = right ? real[j].corners.reduce((p, c) => (Math.hypot(c.at.x - k.x, c.at.z - k.z) < Math.hypot(p.at.x - k.x, p.at.z - k.z) ? c : p)) : null;
        const turn = add({
          points: straight ? jog(a, b) : arc(a, b, f.road.axis === 'x', corner ? Math.min(WIDE, corner.r + PAST_KERB) : WIDE),
          speed: straight ? Math.min(from.speed, to.speed) : LANE_SPEED.virage, heavy: from.heavy && to.heavy,
          opposite: null, junction: j, stopAt: null, entry: false, phase: 0,
        });
        if (!straight && right) rights.push({ turn, fromX: f.road.axis === 'x' });
        turn.next.push(to.id);
        from.next.push(turn.id);
      }
    }
  });

  for (const { turn, fromX } of rights) {
    const { points, speed, heavy, junction } = turn;
    const own = add({ points: wideTurn(points[0], points[points.length - 1], fromX), speed, heavy, opposite: null, junction, stopAt: null, entry: false, phase: 0 });
    own.next.push(...turn.next);
    wide.set(turn.id, own.id);
  }

  const crosswalks: Crosswalk[] = [];
  for (const rect of WALKS) {
    const crossed = lanes.flatMap((lane) => {
      const at = reaches(lane, rect);
      return at === null ? [] : [{ lane: lane.id, at }];
    });
    if (crossed.length) crosswalks.push({ rect: { ...rect }, phase: rect.w > rect.d ? 1 : 0, lanes: crossed });
  }
  return { lanes, junctions, crosswalks, gates: lanes.filter((l) => l.entry).map((l) => ({ id: `bord:${l.id}`, kind: 'bord' as const, lane: l.id, at: 0 })) };
}
/** Côté d'où part une rue est-ouest qui finit là. */
const armOf = (c: Crossing, r: RoadPlan): Side | undefined => c.arms.find((a) => a.road === r)?.side;
const laneCount = ({ road, dir }: { road: RoadPlan; dir: 1 | -1 }) => road.lanes.filter((l) => l.dir === dir).length;

function midWalk({ road, cx }: { road: string; cx: number }): CellRect {
  const r = ROADS.find((p) => p.id === road)!, [from, to] = roadwayOf(r);
  return { cx, cz: r.band.cz + from, w: WALK, d: to - from };
}
/** Tous les passages piétons, y compris devant une rue barrée. */
export const WALKS: CellRect[] = [
  ...CROSSINGS.flatMap((c) => c.arms.flatMap((a) => (a.walk ? [a.walk] : []))), ...MID_CROSSINGS.map(midWalk),
];

/**
 * Distance où la voie atteint le passage. Une voie qui part du passage n'y figure pas : c'est la voie d'avant, qui
 * s'arrête à son bord, qui attend.
 */
function reaches(lane: Lane, r: CellRect): number | null {
  let done = 0;
  for (let i = 1; i < lane.points.length; i++) {
    const a = lane.points[i - 1], b = lane.points[i];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const steps = Math.ceil(len * 4);
    for (let k = 0; k <= steps; k++) {
      const x = a.x + ((b.x - a.x) * k) / steps, z = a.z + ((b.z - a.z) * k) / steps;
      if (x < r.cx || z < r.cz || x > r.cx + r.w || z > r.cz + r.d) continue;
      const at = done + (len * k) / steps;
      return at > 0 ? at : null;
    }
    done += len;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Forme des rues : pour le sol de la carte, et pour le rendu
// ---------------------------------------------------------------------------

/** Une rue telle qu'elle est tracée. Décalages comptés depuis le bord nord ou ouest de `band`. */
export interface RoadShape {
  id: string;
  axis: 'x' | 'z';
  band: CellRect;
  /** Bords de la chaussée. */
  roadway: [from: number, to: number];
  walk: [number, number];
  lanes: { at: number; width: number; dir: 1 | -1 }[];
  median: { from: number; to: number; /** Morceaux plantés, en x ou en z de la carte : coupés aux croisements et aux passages. */ parts: [number, number][] } | null;
  turn: [from: number, to: number] | null;
}
export const ROAD_SHAPES: RoadShape[] = ROADS.map((r) => {
  const [a, b] = roadwayOf(r), size = r.axis === 'x' ? r.band.d : r.band.w, even = (b - a) / r.lanes.length;
  let parts: [number, number][] = [];
  if (r.median) {
    parts = stretches(r, CROSSINGS).map((s): [number, number] => [s.before ? s.from + 1 : s.from, s.after ? s.to - 1 : s.to]);
    for (const m of MID_CROSSINGS) {
      if (m.road === r.id) parts = parts.flatMap(([p, q]): [number, number][] => (m.cx > p && m.cx < q ? [[p, m.cx - 1], [m.cx + WALK + 1, q]] : [[p, q]]));
    }
  }
  return {
    id: r.id, axis: r.axis, band: { ...r.band }, roadway: [a, b], walk: [a, size - b],
    lanes: r.lanes.map(({ at, dir, width }) => ({ at, dir, width: width ?? even })),
    median: r.median ? { from: r.median[0], to: r.median[1], parts } : null, turn: r.turn ? [...r.turn] : null,
  };
});
const REAL = CROSSINGS.filter((c) => !c.xs.every(closed));
/** Chaque coin de trottoir, son rayon compris. */
export const ROAD_CORNERS: Corner[] = CROSSINGS.flatMap((c) => c.corners.map((k) => ({ ...k, junction: REAL.indexOf(c) })));

/** Peint chaussées, trottoirs, coins arrondis et terre-pleins sur le sol. Les bâtiments passent après. */
export function layRoads(put: (r: CellRect, kind: GroundKind) => void, at: (cx: number, cz: number) => GroundKind): void {
  const strip = (s: RoadShape, from: number, to: number, a: number, b: number): CellRect => (s.axis === 'x'
    ? { cx: from, cz: s.band.cz + a, w: to - from, d: b - a } : { cx: s.band.cx + a, cz: from, w: b - a, d: to - from });
  for (const s of ROAD_SHAPES) put(s.band, 'trottoir');
  // Une rue qui finit contre une autre traverse son trottoir.
  for (const r of ROADS) {
    const s = ROAD_SHAPES[ROADS.indexOf(r)], ends = CROSSINGS.filter((c) => c.z === r || c.xs.includes(r)).flatMap((c) => (r.axis === 'x' ? [c.x0, c.x1] : [c.z0, c.z1]));
    put(strip(s, Math.min(start(r), ...ends), Math.max(end(r) === s.band.cz + s.band.d && r.axis === 'z' ? Math.max(...ends) : end(r), ...ends), ...s.roadway), 'route');
  }
  for (const s of ROAD_SHAPES) if (s.median) for (const [a, b] of s.median.parts) put(strip(s, Math.ceil(a), Math.floor(b), s.median.from, s.median.to), 'trottoir');
  for (const { at: k, u, v, r } of ROAD_CORNERS) {
    const o = { x: k.x + u * r, z: k.z + v * r };
    for (let i = 0; i < r; i++) for (let j = 0; j < r; j++) {
      const cx = u > 0 ? k.x + i : k.x - i - 1, cz = v > 0 ? k.z + j : k.z - j - 1, gap = Math.hypot(cx + 0.5 - o.x, cz + 0.5 - o.z);
      if (gap > r) put({ cx, cz, w: 1, d: 1 }, 'route');
      else if (gap > r - SIDEWALK && at(cx, cz) !== 'route') put({ cx, cz, w: 1, d: 1 }, 'trottoir');
    }
  }
}

// ---------------------------------------------------------------------------
// Trottoirs, pour les longs trajets à pied
// ---------------------------------------------------------------------------

/**
 * La case du bord de chaque trottoir, à `WALK_LINE` de la chaussée : des points à chaque passage piéton, autour de chaque coin et à chaque
 * bout de rue, reliés aux suivants du même trottoir et à celui d'en face par les passages.
 */
export function buildWalkGraph(): WalkGraph {
  const nodes: Vec2[] = [];
  const links: WalkGraph['links'] = [];
  const node = (p: Vec2): number => {
    const known = nodes.findIndex((n) => Math.abs(n.x - p.x) < 0.1 && Math.abs(n.z - p.z) < 0.1);
    if (known >= 0) return known;
    links.push([]);
    return nodes.push({ x: p.x, z: p.z }) - 1;
  };
  const link = (a: number, b: number) => {
    if (a === b || links[a].some((l) => l.to === b)) return;
    const cost = Math.hypot(nodes[a].x - nodes[b].x, nodes[a].z - nodes[b].z);
    links[a].push({ to: b, cost });
    links[b].push({ to: a, cost });
  };
  /** Trottoir `k` (0 : nord ou ouest) d'une rue, à la distance `v` de la carte. */
  const kerb = (r: RoadPlan, k: 0 | 1, v: number): Vec2 => {
    const off = kerbs(r)[k] + (k ? WALK_LINE : -WALK_LINE);
    return r.axis === 'x' ? { x: v, z: off } : { x: off, z: v };
  };
  /** Début de l'arrondi, sur l'une ou l'autre rue. */
  const bendStart = (c: Corner, axis: 'x' | 'z') => (axis === 'x' ? c.at.x + c.u * (c.r - WALK_LINE) : c.at.z + c.v * (c.r - WALK_LINE));
  for (const r of ROADS) {
    const own = CROSSINGS.filter((c) => c.z === r || c.xs.includes(r)), long = r.axis === 'x', [low, high]: [Side, Side] = long ? ['n', 's'] : ['w', 'e'];
    const walks = [...own.flatMap((c) => c.arms.filter((a) => a.road === r && a.walk).map((a) => a.walk!)), ...MID_CROSSINGS.filter((m) => m.road === r.id).map(midWalk)]
      .map((w) => (long ? w.cx : w.cz) + WALK / 2);
    for (const k of [0, 1] as const) {
      const marks = [...walks], holes: [number, number][] = [];
      if (start(r) === 0) marks.push(1.5);
      if (end(r) === (long ? CITY_SIZE.width : CITY_SIZE.depth)) marks.push(end(r) - 1.5);
      for (const c of own) for (const arm of armsOf(c, k ? high : low)) {
        // Entre les deux coins de la rue qui part de ce côté, il n'y a pas de trottoir.
        const pair = c.corners.filter((q) => (long ? q.v === (k ? 1 : -1) && q.roads[1] === r.id : q.u === (k ? 1 : -1) && q.roads[1] === arm.road.id)).map((q) => bendStart(q, r.axis));
        marks.push(...pair);
        const middle = long ? (c.x0 + c.x1) / 2 : (kerbs(arm.road)[0] + kerbs(arm.road)[1]) / 2;
        holes.push([Math.min(middle, ...pair) - 0.1, Math.max(middle, ...pair) + 0.1]);
      }
      const ids = [...new Set(marks)].sort((p, q) => p - q);
      for (let i = 1; i < ids.length; i++) {
        if (!holes.some(([a, b]) => ids[i - 1] >= a && ids[i] <= b)) link(node(kerb(r, k, ids[i - 1])), node(kerb(r, k, ids[i])));
      }
    }
    // D'un trottoir à l'autre, par le milieu du passage.
    for (const v of walks) link(node(kerb(r, 0, v)), node(kerb(r, 1, v)));
  }
  for (const c of CROSSINGS) for (const q of c.corners) {
    const road = c.xs.find((x) => x.id === q.roads[1])!, reach = q.r - WALK_LINE, o = { x: q.at.x + q.u * q.r, z: q.at.z + q.v * q.r };
    const bend = [0.25, 0.5, 0.75].map((t) => { const g = (Math.PI / 2) * t; return { x: o.x - q.u * Math.cos(g) * reach, z: o.z - q.v * Math.sin(g) * reach }; });
    const path = [kerb(c.z, q.u > 0 ? 1 : 0, bendStart(q, 'z')), ...bend, kerb(road, q.v > 0 ? 1 : 0, bendStart(q, 'x'))].map(node);
    for (let i = 1; i < path.length; i++) link(path[i - 1], path[i]);
  }
  return { nodes, links };
}
