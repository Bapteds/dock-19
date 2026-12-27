/**
 * Circulation civile, sur les voies de la carte. `lane.at` = avant du véhicule. L'arrière suit, comme une remorque.
 * Une voie de croisement ne se prend qu'avec un accord : jamais deux véhicules sur des voies qui se coupent.
 */
import { DISTRICTS, TRAFFIC, VEHICLES, ROAD_KINDS } from '../../data';
import { trafficDensity, weatherMult } from '../city';
import { angleDelta, clamp, distance, districtAt, onPlacement, rectCenter } from '../query';
import type { Crosswalk, EntityId, Lane, MapDef, MissionState, SimContext, Vec2, Vehicle, VehicleId } from '../types';
import { hurried, makeWay } from '../ai/yield';
import { lanesAround, lineOfSight, WIDE_TURNS } from '../world';
import { emptyVehicle, makeVehicle, park, spotNear } from './boarding';
import { arrive, clearWay, detour, halt, keepRoute, leadsOn, stuck, swerve, watchDistance, type Urgent } from './calls';
import { slide } from './bump';
import { honk, nudge } from './damage';
import {
  addDiscs, discsAround, groundAt, hasCrew, isCalled, isLong, isParked, isPushed, shapeOf, solid, spillTrunk, specOf, teamDistance, toLocal, turnFor, unitIn, vm, type Cause, type Disc,
} from './common';
import { startManoeuvre, stepManoeuvre, stopDistance } from './drive';
import { lightAt } from './lights';
import { manoeuvre, type Target } from './plan';
import { apart, levelOn, settleLevel } from '../world/deck';

const T = TRAFFIC, K = TRAFFIC.car;
// Réglages techniques, sans effet sur l'équilibrage.
const FAR_STEPS = 4;
/** Deux voies d'un croisement se gênent si elles passent à moins de cette distance. */
const CLASH = 2.75;
/** Part de l'accélération et du freinage en conduite tranquille. */
const EASY_GAS = 0.6, EASY_BRAKE = 0.42;
const AXLES = 0.8;
/** Attente avant de doubler un obstacle, de faire demi-tour, puis de disparaître hors de vue. */
const PASS_AFTER = 3, TURN_AFTER = 7, GONE_AFTER = 15;
const REROUTE = 8;
const QUEUE_CLAIM = 3, PATIENCE = 30, WALK_PATIENCE = 9;
const SIDE_SPEED = 1.6;
/** Allure pour frôler quelqu'un en déboîtant, en m/s : sous `runOver.minSpeed`, personne n'est renversé. */
const CREEP = 2;
/** Ni place pour contourner ni pour faire demi-tour : attente avant d'avancer au pas, et durée, en secondes. */
const PUSH_AFTER = 15, PUSH_FOR = 6;
/** Écarts essayés pour laisser passer le joueur, et longueur de rue à vérifier, en mètres. */
const ROOMS = [1.1, 0.8, 0.5, 0.3], ROOM_AHEAD = 18;
/** Place gardée devant un obstacle fixe, pour pouvoir le contourner. */
const SWERVE = 3.6;
/** V4. Sirène : allure en plus, vitesse pour passer un feu rouge, vitesse de celui qui se range. */
const SIREN_SPEED = 1.35, SIREN_RED = 4.5, YIELD_SPEED = 2.5;
/** V4. Rue dessinée après le bord de la carte, en mètres. */
const BEYOND = 44;
/** V4. Véhicule appelé : patience à un passage piéton (sirène, sinon), puis temps pour le franchir ; avant de contourner, puis de pousser quelqu'un. */
const CALLED = { walk: 2, walkCalm: 5, cross: 6, around: 1.5, push: 6 };
/** Une voiture abandonnée hors de vue finit par être enlevée. */
const TOWED_AFTER = 40;
/** Patrouille à l'arrêt sans raison, en secondes. */
const POLICE_IDLE = 8;
/** Deux voies de même sens se touchent si leurs bouts sont à moins de cette distance ; place libre derrière et devant pour passer de l'une à l'autre. */
const BESIDE = 5, SLIP_BACK = 10, SLIP_AHEAD = 12;
/** Demi-tours : nombre de poses essayées, délai entre deux essais. */
const TURN_NODES = 700, TURN_RETRY = 6;
/**
 * V4. Véhicule appelé bloqué : attente avant de manœuvrer, délai entre deux essais, poses essayées, puis distances visées, en mètres :
 * devant l'obstacle, et derrière lui quand il recule pour se donner de la place.
 */
const FREE = { after: 9, retry: 4, nodes: 1600, ahead: [7, 26], back: [5, 13] };
/** Conducteur sans danger : une seule recherche par essai, courte, pour ne pas alourdir le pas. `turn` : demi-tour, une fois les trois manœuvres ratées. */
const LIGHT = { nodes: 1200, turn: 2400 };
/** V4. Vitesse à laquelle un blocage est oublié. */
const ROLLING = 3;
/** V4. Un civil coincé dans la file, devant une sirène, fait demi-tour après cette attente. */
const FILE_TURN = 10;
/**
 * Se dégager sans danger. `lightNext` : délai avant la manœuvre suivante. `jamTurn` : attente dans une file derrière un obstacle avant le demi-tour.
 * `regainEvery`, `regainReach` : arrêté de travers, délai entre deux essais pour rejoindre une voie, et distance où on la cherche, en mètres.
 */
const U = T.unblock;

// --- Réseau, calculé une fois ---------------------------------------------------------------

interface Net {
  map: MapDef;
  /** Voies de croisement qui coupent celle-ci. */
  clash: number[][];
  /** `voie * nombre de voies + autre` -> distance sur l'autre voie après laquelle elle ne gêne plus celle-ci. */
  past: Map<number, number>;
  walks: { walk: Crosswalk; at: number }[][];
  /** Un camion long n'aime que les voies droites. */
  bend: number[];
  /** Mène directement hors de la carte. */
  exit: boolean[];
  /** Voies qui partent du bout de celle-ci, virages larges des longs véhicules compris. */
  turns: number[][];
  /** Voie voisine de même sens, sur une avenue à quatre voies : on y passe pour doubler. */
  beside: (number | null)[];
  ends: number[][];
}
let net: Net | null = null;
function netOf(map: MapDef): Net {
  if (net && net.map === map) return net;
  const { lanes, crosswalks } = map.roads;
  const samples = lanes.map((l) => (l.junction === null ? [] : Array.from({ length: Math.ceil(l.length * 2) + 1 }, (_, i) => pointAt(l, Math.min(l.length, i / 2)))));
  // Voies de chaque croisement : seules celles-là peuvent se couper.
  const groups = new Map<number, Lane[]>();
  for (const l of lanes) if (l.junction !== null) { const g = groups.get(l.junction); if (g) g.push(l); else groups.set(l.junction, [l]); }
  const past = new Map<number, number>(), clash: number[][] = lanes.map(() => []), ends: number[][] = lanes.map(() => []), old = lanes.filter((l) => l.junction === null && l.beside === undefined);
  const touch = (p: Vec2, q: Vec2) => Math.abs(p.x - q.x) < CLASH && Math.abs(p.z - q.z) < CLASH && distance(p, q) < CLASH;
  for (const group of groups.values()) for (const a of group) for (const b of group) {
    // Un pont passe au-dessus : il ne coupe rien.
    if (b === a || a.level !== b.level) continue;
    const end = samples[b.id].findLastIndex((q) => samples[a.id].some((p) => touch(p, q)));
    if (end < 0) continue;
    past.set(a.id * lanes.length + b.id, end / 2);
    if (!sameStart(a, b)) clash[a.id].push(b.id);
  }
  for (const l of lanes) for (const id of l.next) ends[id].push(l.id);
  const n: Net = {
    map, past, clash, ends,
    walks: lanes.map(() => []),
    bend: lanes.map((l) => Math.abs(angleDelta(headingAt(l, 0), headingAt(l, l.length)))),
    exit: lanes.map((l) => l.next.length === 0),
    turns: lanes.map((l) => l.next.flatMap((id) => (WIDE_TURNS.has(id) ? [id, WIDE_TURNS.get(id)!] : [id]))),
    beside: lanes.map((l) => (l.junction !== null ? null : l.beside !== undefined ? l.beside : old.find((o) => o !== l && Math.abs(o.length - l.length) < 0.5
      && distance(o.points[0], l.points[0]) < BESIDE && distance(o.points[o.points.length - 1], l.points[l.points.length - 1]) < BESIDE)?.id ?? null)),
  };
  for (const c of crosswalks) for (const { lane, at } of c.lanes) n.walks[lane].push({ walk: c, at });
  for (const w of n.walks) w.sort((a, b) => a.at - b.at);
  net = n;
  return n;
}
/** Voies hors croisement à portée d'un point, et leur longueur totale. Refait quand le point change de carré. */
let near: { map: MapDef; key: string; list: Lane[]; weight: number } | null = null;
function lanesNear(map: MapDef, p: Vec2, reach: number): { list: Lane[]; weight: number } {
  const key = `${Math.floor(p.x / 20)},${Math.floor(p.z / 20)}:${reach}`;
  if (near?.map === map && near.key === key) return near;
  const list = lanesAround(map, p, reach + 20).filter((l) => l.junction === null);
  near = { map, key, list, weight: list.reduce((s, l) => s + l.length, 0) };
  return near;
}
const sameStart = (a: Lane, b: Lane) => Math.hypot(a.points[0].x - b.points[0].x, a.points[0].z - b.points[0].z) < 0.1;

/** Pentes d'une voie courbe à chacun de ses points, en mètres par mètre : elle passe par ses points sans angle. null : tout droit. */
const slopes = new WeakMap<Lane, Vec2[] | null>();
function slopesOf(l: Lane): Vec2[] | null {
  let list = slopes.get(l);
  if (list !== undefined) return list;
  const { points: p } = l, n = p.length;
  list = null;
  if (n > 2) {
    const chord = (i: number): Vec2 => { const d = distance(p[i], p[i + 1]) || 1; return { x: (p[i + 1].x - p[i].x) / d, z: (p[i + 1].z - p[i].z) / d }; };
    const inner = p.map((_, i) => { const a = chord(Math.max(0, Math.min(n - 2, i - 1))), b = chord(Math.min(n - 2, i)); return { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }; });
    // Aux bouts, la pente prolonge le virage : elle rejoint l'axe de la rue.
    const c0 = chord(0), c1 = chord(n - 2);
    inner[0] = { x: 1.5 * c0.x - 0.5 * inner[1].x, z: 1.5 * c0.z - 0.5 * inner[1].z };
    inner[n - 1] = { x: 1.5 * c1.x - 0.5 * inner[n - 2].x, z: 1.5 * c1.z - 0.5 * inner[n - 2].z };
    list = inner;
  }
  slopes.set(l, list);
  return list;
}
/** Morceau de la voie où tombe `at`, longueur de ce morceau, et part déjà faite, 0 à 1 (plus au-delà du bout). */
function pieceAt(l: Lane, at: number): { i: number; len: number; t: number } {
  let left = at;
  for (let i = 1; ; i++) {
    const a = l.points[i - 1], b = l.points[i], len = Math.hypot(b.x - a.x, b.z - a.z);
    if (left <= len || i === l.points.length - 1) return { i, len, t: left / len };
    left -= len;
  }
}
export function pointAt(l: Lane, at: number): Vec2 {
  const { i, len, t } = pieceAt(l, at), a = l.points[i - 1], b = l.points[i], s = slopesOf(l);
  if (!s || t > 1) return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
  const t2 = t * t, t3 = t2 * t, h1 = 2 * t3 - 3 * t2 + 1, h2 = (t3 - 2 * t2 + t) * len, h3 = 3 * t2 - 2 * t3, h4 = (t3 - t2) * len, m = s[i - 1], n = s[i];
  return { x: h1 * a.x + h2 * m.x + h3 * b.x + h4 * n.x, z: h1 * a.z + h2 * m.z + h3 * b.z + h4 * n.z };
}
export function headingAt(l: Lane, at: number): number {
  const { i, len, t } = pieceAt(l, at), a = l.points[i - 1], b = l.points[i], s = slopesOf(l);
  if (!s || t > 1) return Math.atan2(b.x - a.x, b.z - a.z);
  const d1 = (6 * t * t - 6 * t) / len, d2 = 3 * t * t - 4 * t + 1, d4 = 3 * t * t - 2 * t, m = s[i - 1], n = s[i];
  return Math.atan2(d1 * (a.x - b.x) + d2 * m.x + d4 * n.x, d1 * (a.z - b.z) + d2 * m.z + d4 * n.z);
}
/** Distance depuis le début du point de la voie le plus proche. */
export function project(l: Lane, p: Vec2): { at: number; side: number; gap: number } {
  let best = { at: 0, side: 0, gap: Infinity }, done = 0;
  for (let i = 1; i < l.points.length; i++) {
    const a = l.points[i - 1], b = l.points[i], len = Math.hypot(b.x - a.x, b.z - a.z);
    const ux = (b.x - a.x) / len, uz = (b.z - a.z) / len, dx = p.x - a.x, dz = p.z - a.z;
    const t = clamp(dx * ux + dz * uz, 0, len), gap = Math.hypot(dx - ux * t, dz - uz * t);
    if (gap < best.gap) best = { at: done + t, side: dx * uz - dz * ux, gap };
    done += len;
  }
  return best;
}

// --- Un pas -----------------------------------------------------------------------------------

/** Tableau de bord du pas : qui est sur quelle voie, et ce qui traîne sur la chaussée. */
interface Flow {
  ctx: SimContext; m: MissionState; net: Net; lanes: Lane[];
  on: Vehicle[][];
  /** Véhicules engagés dans une voie de croisement, ou qui l'ont réservée, ou dont l'arrière y est encore. */
  inside: Vehicle[][];
  /** Arrêtés à la ligne de chaque croisement. */
  waiting: Vehicle[][];
  things: Disc[];
  people: Disc[];
  walks: Map<Crosswalk, boolean>;
  /** Voies empruntées à contresens par quelqu'un qui double. */
  taken: Set<number>;
  grip: number;
  /** V4. Croisements dont une sirène approche. */
  urgent: Urgent[];
  /** La voiture du joueur, si elle roule ou klaxonne. */
  boss: Vehicle | null;
}
const pool: { on: Vehicle[][]; inside: Vehicle[][]; waiting: Vehicle[][] } = { on: [], inside: [], waiting: [] };
function lists(which: keyof typeof pool, n: number): Vehicle[][] {
  const list = pool[which];
  while (list.length < n) list.push([]);
  for (const l of list) l.length = 0;
  return list;
}
export const onRails = (v: Vehicle): boolean => (v.mode === 'circule' || v.mode === 'fuite') && v.lane !== null;

export function stepFlow(ctx: SimContext, m: MissionState): void {
  const { state, map } = ctx, { vehicles } = state.traffic, { lanes, junctions } = map.roads;
  const f: Flow = {
    ctx, m, net: netOf(map), lanes, on: lists('on', lanes.length), inside: lists('inside', lanes.length),
    waiting: lists('waiting', junctions.length), things: [], people: [], walks: new Map(), taken: new Set(), grip: weatherMult(state, 'gripMult'), urgent: [], boss: hurried(state),
  };
  for (const v of vehicles) {
    // De travers, ses coins dépassent des cercles.
    if (vm(v).remorque !== undefined && !isPushed(v)) continue;
    if (!onRails(v)) { addDiscs(f.things, v, Math.abs(Math.sin(2 * v.heading)) * 0.3); continue; }
    const mem = vm(v);
    if (Math.abs(mem.ecart ?? 0) > 0.8) addDiscs(f.things, v);
    // Serré à droite devant une sirène, ou en quittant le bord, il ne gêne pas la voie d'en face.
    const aside = (mem.range !== undefined || mem.appel !== undefined || mem.serre !== undefined) && (mem.ecart ?? 0) < 0.8;
    if (!aside && (mem.depasse !== undefined || Math.abs(mem.ecart ?? 0) > 0.8)) f.taken.add(lanes[v.lane!.id].opposite ?? -1);
    insert(f.on[v.lane!.id], v);
    if (lanes[v.lane!.id].junction !== null) f.inside[v.lane!.id].push(v);
    if (mem.accord !== undefined) f.inside[mem.accord].push(v);
    if (mem.depuis !== undefined) f.inside[mem.depuis].push(v);
    if (mem.ligne !== undefined && mem.accord === undefined && lanes[v.lane!.id].stopAt !== null) f.waiting[lanes[v.lane!.id].stopAt!].push(v);
  }
  f.urgent = clearWay(ctx, f.on);
  if (f.urgent.length || vehicles.some((v) => v.siren && isCalled(v))) {
    for (const v of vehicles) if (onRails(v) && vm(v).range !== undefined && Math.abs(vm(v).ecart ?? 0) <= 0.8) addDiscs(f.things, v);
  }
  for (const p of m.props) {
    const { cx, cz, w, d } = p.rect, r = Math.min(w, d) / 2, n = Math.max(1, Math.round(Math.max(w, d) / (2 * r)));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      f.things.push({ x: cx + (w > d ? w * t : w / 2), z: cz + (w > d ? d / 2 : d * t), r, vx: 0, vz: 0, soft: false, id: p.id });
    }
  }
  const onRoad = (p: Vec2) => {
    const g = groundAt(map, p.x, p.z);
    return g === 'route' || g === 'trottoir';
  };
  const add = (p: Vec2, id: EntityId) => { if (onRoad(p)) f.people.push({ x: p.x, z: p.z, r: 0.35, vx: 0, vz: 0, soft: true, id }); };
  for (const u of m.units) if (u.vehicleId === null && (u.life === 'actif' || u.life === 'a_terre')) add(u.pos, u.id);
  for (const w of state.crowd.walkers) add(w.pos, w.id);

  for (const v of [...vehicles]) {
    if (v.mode !== 'circule' && v.mode !== 'fuite') continue;
    if (!v.lane) { offRails(f, v); continue; }
    const { id } = v.lane;
    ride(f, v);
    if (v.lane && isCalled(v) && atStop(v)) arrive(ctx, v);
    // Parti en manœuvre ou abandonné : les suivants ne doivent plus le compter ici.
    if (!v.lane) for (const list of [f.on[id], ...f.inside]) { const i = list.indexOf(v); if (i >= 0) list.splice(i, 1); }
  }
}
/** V4. Au bout de son trajet, arrêté. */
function atStop(v: Vehicle): boolean {
  const mem = vm(v), left = v.lane!.id === mem.voie ? mem.halte! - v.lane!.at : Infinity;
  return mem.appel === 'route' && left > -3 && v.speed < 0.25 && (left < 0.4 || (left < 3 && (mem.attente ?? 0) > 1));
}
/** Du plus avancé au dernier. */
function insert(list: Vehicle[], v: Vehicle): void {
  let i = list.length;
  while (i > 0 && nose(list[i - 1]) < nose(v)) i--;
  list.splice(i, 0, v);
}

function ride(f: Flow, v: Vehicle): void {
  const { ctx, m } = f, mem = vm(v), { dt } = ctx, now = ctx.state.time.now;
  const far = teamDistance(m, v.pos) > T.simpleBeyond;
  if (!far || mem.vise === undefined || (ctx.state.time.tick + v.id) % FAR_STEPS === 0) think(f, v, far ? FAR_STEPS * dt : dt);
  // Il a pu partir en demi-tour ou être abandonné pendant sa réflexion.
  if (!v.lane || (v.mode !== 'circule' && v.mode !== 'fuite')) return;
  if (mem.peur !== undefined && mem.peur < now) {
    delete mem.peur;
    if (v.mode === 'fuite') v.mode = 'circule';
  }
  // Vitesse
  const spec = specOf(v).civil, want = mem.vise ?? 0;
  const down = want < v.speed;
  const rate = (down ? spec.braking * f.grip : spec.acceleration * (v.mode === 'fuite' || v.siren ? 1 : EASY_GAS)) * dt;
  v.speed = Math.max(0, v.speed + clamp(want - v.speed, -rate, rate));
  v.braking = down || want < 0.1;
  if (mem.abandon && v.speed < 0.1) { flee(ctx, m, v); return; }
  advance(f, v, v.speed * dt);
  if (mem.pousse !== undefined) nudge(ctx, v);
}

/** Avance sur la voie et les suivantes. L'arrière suit le point avant : dans un virage il coupe un peu, comme un vrai. */
function advance(f: Flow, v: Vehicle, ds: number): void {
  const mem = vm(v), { l } = shapeOf(v.model), base = l * AXLES;
  const target = mem.ecartVoulu ?? 0, side = mem.ecart ?? 0;
  if (ds <= 0) return;
  if (side !== target) mem.ecart = side + clamp(target - side, -SIDE_SPEED * ds / Math.max(2, v.speed) * 1.5, SIDE_SPEED * ds / Math.max(2, v.speed) * 1.5);
  const lane = v.lane!;
  lane.at += ds;
  if (mem.depasse !== undefined && lane.at > mem.depasse) { delete mem.depasse; mem.ecartVoulu = 0; }
  while (lane.at >= f.lanes[lane.id].length) {
    const cur = f.lanes[lane.id];
    if (cur.stopAt !== null && mem.accord === undefined && v.route.length) {
      // Jamais dans un croisement sans accord.
      lane.at = cur.length - 0.01;
      v.speed = 0;
      break;
    }
    const next = v.route.shift();
    if (next === undefined) {
      // V4. Un véhicule appelé sort de la ville par la rue dessinée au-delà du bord, tant qu'on peut le voir.
      if (isCalled(v) && lane.at < cur.length + BEYOND && watchDistance(f.m, v.pos) < T.spawnMin + 10) break;
      gone(f.ctx, f.m, v);
      return;
    }
    lane.at -= cur.length;
    lane.id = next;
    if (cur.junction !== null) mem.depuis = cur.id;
    else { delete mem.accord; delete mem.ligne; }
    delete mem.depasse;
    mem.ecartVoulu = 0;
    route(f, v);
  }
  if (mem.depuis !== undefined && (lane.at > l + 0.5 || f.lanes[lane.id].junction !== null)) delete mem.depuis;
  const here = f.lanes[lane.id], p = pointAt(here, lane.at), h = headingAt(here, lane.at), off = mem.ecart ?? 0;
  const fx = p.x + Math.cos(h) * off, fz = p.z - Math.sin(h) * off;
  // Point arrière d'avant, tiré vers l'avant.
  const back = base - l / 2;
  const rx = v.pos.x - Math.sin(v.heading) * back, rz = v.pos.z - Math.cos(v.heading) * back;
  const nh = Math.atan2(fx - rx, fz - rz);
  v.steer = clamp(angleDelta(nh, h) * 1.5, -1, 1);
  v.heading = v.heading + angleDelta(v.heading, nh);
  v.pos.x = fx - (Math.sin(nh) * l) / 2;
  v.pos.z = fz - (Math.cos(nh) * l) / 2;
  if (f.ctx.map.deck.size) settleLevel(f.ctx.map, v.pos);
}

/** Toujours deux voies d'avance. */
function route(f: Flow, v: Vehicle): void {
  if (isCalled(v)) { keepRoute(f.ctx, v); return; }
  const heavy = VEHICLES[v.model].heavy, long = isLong(v.model);
  while (v.route.length < 2) {
    const last = f.lanes[v.route[v.route.length - 1] ?? v.lane!.id];
    let next = last.next.filter((id) => !heavy || f.lanes[id].heavy);
    if (!next.length) return;
    if (last.stopAt !== null) {
      const straight = next.filter((id) => f.net.bend[id] < 0.3);
      if (long && straight.length) next = straight;
      if (v.role === 'fourgon_blinde') {
        // Il reste en ville : on doit pouvoir l'attraper.
        const stays = next.filter((id) => !f.net.exit[f.lanes[id].next[0]]);
        if (stays.length && f.ctx.rng.chance(0.85)) next = stays;
      }
    }
    v.route.push(turnFor(v.model, f.ctx.rng.pick(next)));
  }
}

/** Un véhicule des listes a pu perdre sa voie pendant ce pas (volé, vidé, en demi-tour) : il est alors infiniment loin. */
const nose = (v: Vehicle) => v.lane?.at ?? Infinity;
const rear = (v: Vehicle) => nose(v) - shapeOf(v.model).l - (vm(v).traine ?? 0);

/** Décide de la vitesse voulue. */
function think(f: Flow, v: Vehicle, dt: number): void {
  const { ctx, m, lanes } = f, mem = vm(v), spec = specOf(v).civil, now = ctx.state.time.now;
  route(f, v);
  const lane = v.lane!, here = lanes[lane.id], { l } = shapeOf(v.model);
  const called = isCalled(v), siren = called && v.siren, scared = v.mode === 'fuite';
  // Une sirène derrière lui : il dégage le croisement, même au rouge.
  const pressed = mem.presse !== undefined && now < mem.presse, runsRed = scared || siren || pressed;
  const hurry = scared ? T.panic.speedMult : siren ? SIREN_SPEED : 1;
  const brake = spec.braking * f.grip * (scared || siren ? 0.7 : EASY_BRAKE);
  const top = Math.min(spec.maxSpeed * (here.fast ? ROAD_KINDS.motorway : 1), here.speed * hurry, mem.allure ?? Infinity);
  let want = top;
  let cause: Cause = null;
  /** S'arrêter avant `gap` mètres, derrière quelqu'un qui roule à `speed`. */
  const hold = (gap: number, speed: number, why: Cause) => {
    const v2 = gap <= 0 ? 0 : Math.sqrt(speed * speed + 2 * brake * gap);
    if (v2 < want) { want = v2; cause = why; }
  };
  const look = stopDistance(v.speed, brake) + 8;
  if (mem.abandon) want = 0;

  // Celui de devant, sur sa voie puis sur les suivantes.
  const leader = (o: Vehicle, gap: number) => {
    const safe = gap - T.follow.gap - (o.speed > 1 ? v.speed * (T.follow.headway - 0.7) : 0);
    hold(safe, o.speed, vm(o).cause === 'feu' ? 'feu' : 'file');
  };
  const mates = f.on[lane.id], mine = mates.indexOf(v);
  // Ceux qui se rangent devant une sirène ne la retiennent plus : elle les contourne.
  const holds = (o: Vehicle) => !siren || vm(o).range === undefined;
  for (let i = mine - 1; i >= 0; i--) if (holds(mates[i])) { leader(mates[i], rear(mates[i]) - lane.at); break; }
  let done = here.length - lane.at, speedNext = 0;
  for (let i = 0; i < v.route.length && done < look + 10; i++) {
    const next = lanes[v.route[i]];
    speedNext = next.speed * hurry;
    if (done > 0) want = Math.min(want, Math.sqrt(speedNext ** 2 + 2 * brake * done));
    if (called && mem.appel === 'route' && next.id === mem.voie && !v.route.slice(0, i).includes(next.id)) hold(Math.max(0, done + mem.halte!), 0, null);
    const list = siren ? f.on[next.id].filter(holds) : f.on[next.id];
    if (list.length) { leader(list[list.length - 1], done + rear(list[list.length - 1])); break; }
    done += next.length;
  }

  if (called && mem.appel === 'route' && lane.id === mem.voie && mem.halte! > lane.at - 1.5) hold(Math.max(0, mem.halte! - lane.at), 0, null);

  // Celui qui vient de partir vers une autre rue a encore l'arrière ici.
  for (const id of f.net.turns[here.id]) {
    if (id !== v.route[0]) for (const o of f.on[id]) if (rear(o) < 4) leader(o, here.length - lane.at + rear(o));
  }

  // Croisement.
  const left = here.length - lane.at;
  if (here.stopAt !== null && v.route.length) {
    const line = left - T.follow.stopLine;
    // Un accord se perd si le feu passe au rouge et qu'on peut encore s'arrêter.
    if (mem.accord !== undefined && left > stopDistance(v.speed, brake) + 0.4
      && (isRed(f, here, now, runsRed) || (v.speed < 0.3 && !mayGo(f, v, here, now)))) delete mem.accord;
    if (mem.accord === undefined && left < stopDistance(v.speed, brake) + T.follow.stopLine + 2) {
      if (v.speed < 0.5 && mem.ligne === undefined && line < 2) mem.ligne = now;
      if (mayGo(f, v, here, now)) {
        mem.accord = v.route[0];
        f.inside[v.route[0]].push(v);
      }
    }
    // La rue choisie reste bouchée : il en prend une autre.
    if (!called && mem.accord === undefined && mem.ligne !== undefined && now - mem.ligne > REROUTE && now >= (mem.prochainPlan ?? 0) && !exitFree(f, v, v.route[0])) {
      mem.prochainPlan = now + REROUTE;
      v.route = [];
      route(f, v);
    }
    // V4. Un véhicule appelé aussi, sans perdre son but.
    if (called && mem.accord === undefined && mem.ligne !== undefined && now - mem.ligne > REROUTE && now >= (mem.prochainPlan ?? 0) && !exitFree(f, v, v.route[0])) {
      mem.prochainPlan = now + REROUTE / 2;
      const kept = v.route;
      detour(ctx, v, (turn, exit) => { v.route = [turn, exit]; const free = exitFree(f, v, turn); v.route = kept; return free; });
    }
    // Feu rouge grillé, mais au ralenti : on regarde avant de passer.
    if (siren && isRed(f, here, now, false)) want = Math.min(want, Math.sqrt(SIREN_RED ** 2 + 2 * brake * Math.max(0, line)));
    if (mem.accord === undefined) {
      const red = isRed(f, here, now, runsRed);
      hold(Math.max(0, line), 0, red ? 'feu' : 'croisement');
    }
  }

  // Passages piétons.
  let base = -lane.at;
  for (let i = -1; i < Math.min(2, v.route.length) && !scared; i++) {
    const id = i < 0 ? lane.id : v.route[i];
    for (const w of f.net.walks[id]) {
      const gap = base + w.at;
      if (gap < -0.5 || gap > Math.max(T.crosswalk.lookAhead, look)) continue;
      // Trop tard pour s'arrêter sans planter.
      if (stopDistance(v.speed, spec.braking * f.grip) > gap + 0.5) continue;
      if ((called || pressed) && (mem.attente ?? 0) > (called && !siren ? CALLED.walkCalm : CALLED.walk)) mem.franchit = now + CALLED.cross;
      if ((called || pressed) && now < (mem.franchit ?? 0)) { want = Math.min(want, CREEP * 1.5); continue; }
      if (crossing(f, w.walk) && ((mem.attente ?? 0) < WALK_PATIENCE)) hold(Math.max(0, gap - T.crosswalk.stopBefore), 0, 'pieton');
    }
    base += lanes[id].length;
    if (base > look) break;
  }

  // V4. Il se range pour une sirène, puis reprend sa place.
  if (mem.range !== undefined) {
    if (now < mem.range) {
      mem.ecartVoulu = mem.cote ?? 0;
      want = Math.min(want, Math.abs((mem.ecart ?? 0) - mem.ecartVoulu) > 0.1 ? YIELD_SPEED : 0);
      if (want < 0.15) mem.attente = 0;
    } else { delete mem.range; delete mem.cote; mem.ecartVoulu = 0; }
  }
  // Le joueur arrive vite derrière, ou klaxonne : on se serre à droite et on ralentit, sans mordre le trottoir.
  const free = !called && !scared && mem.range === undefined && mem.depasse === undefined;
  const way = f.boss && free && here.junction === null ? makeWay(ctx.state, v, f.boss) : null;
  if (way) {
    mem.serre = Math.max(way.side, -roomRight(f, v, here, lane.at));
    mem.ecartVoulu = mem.serre;
    want = Math.min(want, top * way.pace);
  } else if (mem.serre !== undefined) {
    delete mem.serre;
    if (free) mem.ecartVoulu = 0;
  }
  // Quelqu'un reste planté devant : il se contourne comme le reste, puis on le pousse au pas.
  if (called && (mem.attente ?? 0) > CALLED.around) mem.contourne = now + CALLED.cross;
  if ((called || pressed) && cause === null && (mem.attente ?? 0) > CALLED.push) mem.pousse = now + PUSH_FOR;
  if (called) want = Math.min(want, swerve(ctx, v, here, now < (mem.contourne ?? 0) || (mem.appel === 'route' && here.id === mem.voie && mem.halte! - lane.at < 20) ? [...f.things, ...f.people] : f.things, here.opposite === null ? [] : f.on[here.opposite], look));

  // Quelqu'un ou quelque chose sur la voie.
  const block = obstacle(f, v, look, mem.ecartVoulu ?? 0);
  const pushing = mem.pousse !== undefined && now < mem.pousse;
  if (!pushing) delete mem.pousse;
  // Un homme à terre ne peut pas s'écarter : on ne lui roule pas dessus.
  if (block && !(pushing && block.soft && unitIn(m, block.id)?.life !== 'a_terre')) hold(block.gap - (block.soft ? 1.2 : block.speed > 1 ? T.follow.gap * 0.6 : SWERVE), block.speed, block.soft ? 'pieton' : 'obstacle');

  // Il déboîte ou se rabat : `obstacle` regarde la voie visée, il reste à ménager celui que l'aile va frôler.
  if (want > CREEP && (called || pushing || Math.abs((mem.ecart ?? 0) - (mem.ecartVoulu ?? 0)) > 0.05) && brushes(f, v, stopDistance(v.speed, brake) + 1)) want = CREEP;

  // V4. Filature : demi-tour, dès qu'il est arrêté.
  if (mem.demiA !== undefined && here.junction === null) {
    if (now > mem.demiA) delete mem.demiA;
    else {
      want = 0;
      if (v.speed < 0.5 && now >= (mem.prochainPlan ?? 0)) {
        mem.prochainPlan = now + TURN_RETRY / 3;
        if (turnBack(f, v)) { delete mem.demiA; return; }
      }
    }
  }

  // V4. L'ambulance reste à l'écart des tirs, moteur tournant, une fois hors du croisement.
  if (mem.patiente && here.junction === null) want = 0;

  mem.vise = want < 0.15 ? 0 : want;
  mem.cause = cause;
  if (mem.patiente) { mem.attente = 0; return; }
  if (v.speed > ROLLING) delete mem.degagements;
  if (v.speed > 0.5 || cause === 'feu') { mem.attente = 0; return; }
  if (want > 0.5) return;
  mem.attente = (mem.attente ?? 0) + dt;
  blocked(f, v, m, cause, l);
}

function isRed(f: Flow, here: Lane, now: number, scared: boolean): boolean {
  const j = f.ctx.map.roads.junctions[here.stopAt!];
  return j.control === 'feux' && !scared && lightAt(j, here.phase, now) !== 'vert';
}
/** Feu, voies qui se coupent, place à la sortie, et tour de passage. */
function mayGo(f: Flow, v: Vehicle, here: Lane, now: number): boolean {
  const mem = vm(v), turn = v.route[0], siren = v.siren && isCalled(v);
  // Celui qui tourne ou qui n'est pas le premier de la file attend.
  if (f.on[here.id][0] !== v || isRed(f, here, now, v.mode === 'fuite' || siren || (mem.presse ?? 0) > now)) return false;
  if (!canEnter(f, v, turn)) return false;
  // Celui qui bouche le passage d'une sirène ne cède plus son tour, sinon tout le monde s'attend.
  if (siren || (mem.presse ?? 0) > now) return true;
  // Une sirène arrive d'une autre rue : elle passe d'abord.
  // Route secondaire, bretelle : elle laisse passer qui arrive sur la principale.
  if (here.yields && approaching(f, here, turn)) return false;
  if (f.urgent.some((o) => o.junction === here.stopAt && o.lane !== here.id && (o.turn === turn || f.net.clash[turn].includes(o.turn)))) return false;
  const waited = mem.ligne === undefined ? 0 : now - mem.ligne;
  return !f.waiting[here.stopAt!].some((o) => {
    if (o === v || !o.lane || !o.route.length || !f.net.clash[turn].includes(o.route[0])) return false;
    const lane = f.lanes[o.lane.id];
    return now - vm(o).ligne! > waited + QUEUE_CLAIM && f.on[lane.id][0] === o && !isRed(f, lane, now, false) && (now - vm(o).ligne! > PATIENCE || exitFree(f, o, o.route[0]));
  });
}
/** Secondes d'avance qu'il faut pour couper ou rejoindre une voie prioritaire. */
const GAP = 2.6;
/** Quelqu'un arrive sur une voie prioritaire de ce croisement, et son chemin coupe celui-ci. */
function approaching(f: Flow, here: Lane, turn: number): boolean {
  return f.net.clash[turn].some((id) => f.net.ends[id].some((from) => {
    const lane = f.lanes[from], first = lane.yields ? undefined : f.on[from][0];
    return first !== undefined && first.lane !== null && from !== here.id && first.speed > 1 && first.route[0] === id && lane.length - first.lane.at < first.speed * GAP + 4;
  }));
}
function canEnter(f: Flow, v: Vehicle, turn: number): boolean {
  // Celui qui a déjà passé l'endroit où les deux voies se coupent ne gêne plus.
  for (const id of f.net.clash[turn]) if (f.inside[id].some((o) => o !== v && tailOn(f, o, id) < f.net.past.get(turn * f.lanes.length + id)!)) return false;
  // Du même départ : celui d'avant doit avoir dégagé, même s'il tourne ailleurs.
  for (const id of f.net.turns[v.lane!.id]) {
    if (id !== turn && f.on[id].some((o) => rear(o) < 6)) return false;
  }
  return exitFree(f, v, turn);
}
/** Où en est l'arrière de `o` sur la voie de croisement `id` : avant elle s'il attend encore son tour, au-delà de son bout s'il en sort. */
function tailOn(f: Flow, o: Vehicle, id: number): number {
  if (!o.lane) return Infinity;
  return o.lane.id === id ? rear(o) : vm(o).depuis === id ? f.lanes[id].length + rear(o) : -Infinity;
}
/** Assez de place après le croisement pour ne pas s'y arrêter. */
function exitFree(f: Flow, v: Vehicle, turn: number): boolean {
  const exit = v.route[1], { l } = shapeOf(v.model);
  if (exit === undefined) return true;
  if (f.taken.has(exit)) return false;
  const siren = v.siren && isCalled(v), list = siren ? f.on[exit].filter((o) => vm(o).range === undefined) : f.on[exit], last = list[list.length - 1];
  let need = l + T.follow.gap + 0.5;
  for (const o of f.inside[turn]) if (o !== v && o.lane && o.lane.id !== exit) need += shapeOf(o.model).l + T.follow.gap;
  if (last && rear(last) + last.speed * 1.5 < need) return false;
  // Un obstacle posé à la sortie bloquerait le croisement.
  const lane = f.lanes[exit];
  for (const s of [2, 5]) {
    const p = pointAt(lane, Math.min(s, lane.length));
    if (f.things.some((o) => o.id !== v.id && Math.hypot(o.x - p.x, o.z - p.z) < o.r + 1)) return false;
  }
  return true;
}

function crossing(f: Flow, walk: Crosswalk): boolean {
  const known = f.walks.get(walk), r = walk.rect, p = { x: 0, z: 0 };
  if (known !== undefined) return known;
  const inside = walk.angle ? (x: number, z: number, e: number) => { p.x = x; p.z = z; return onPlacement(walk, p, e); } : (x: number, z: number, e: number) => x > r.cx - e && z > r.cz - e && x < r.cx + r.w + e && z < r.cz + r.d + e;
  let busy = f.m.units.some((u) => u.life === 'actif' && u.vehicleId === null && inside(u.pos.x, u.pos.z, 0));
  const range = T.crosswalk.pedestrianRange;
  for (const w of f.ctx.state.crowd.walkers) {
    if (busy) break;
    if (inside(w.pos.x, w.pos.z, 0)) busy = true;
    else if (w.to && w.speed > 0.1 && inside(w.pos.x, w.pos.z, range)) {
      const d = Math.hypot(w.to.x - w.pos.x, w.to.z - w.pos.z) || 1;
      busy = inside(w.pos.x + ((w.to.x - w.pos.x) / d) * (range + 0.5), w.pos.z + ((w.to.z - w.pos.z) / d) * (range + 0.5), 0);
    }
  }
  f.walks.set(walk, busy);
  return busy;
}

/** De combien `v` peut se serrer à droite, en mètres : entière sur la chaussée, sans rien ni personne devant elle, jusqu'à `ROOM_AHEAD` mètres. */
function roomRight(f: Flow, v: Vehicle, lane: Lane, at: number): number {
  // Un pont a juste la place de ses voies.
  if (v.pos.level) return 0;
  const { w, l } = shapeOf(v.model), { ctx } = f, end = Math.min(lane.length, at + ROOM_AHEAD);
  const around = (o: Disc) => o.id !== v.id && Math.abs(o.x - v.pos.x) < ROOM_AHEAD + l && Math.abs(o.z - v.pos.z) < ROOM_AHEAD + l;
  const near = [...f.things.filter(around), ...f.people.filter(around)];
  return ROOMS.find((pull) => {
    for (let d = Math.max(0, at - l); d <= end; d += 1.5) {
      const p = pointAt(lane, d), h = headingAt(lane, d), rx = -Math.cos(h), rz = Math.sin(h), out = pull + w / 2 + 0.1;
      const x = p.x + rx * out, z = p.z + rz * out;
      if (groundAt(ctx.map, x, z) !== 'route' || solid(ctx, Math.floor(x), Math.floor(z))) return false;
      if (near.some((o) => Math.hypot(o.x - p.x - rx * pull, o.z - p.z - rz * pull) < o.r + w / 2 + (o.soft ? 0.8 : 0.15))) return false;
    }
    return true;
  }) ?? 0;
}
/** Quelqu'un tout près devant la carrosserie, dans l'axe où elle est vraiment. */
function brushes(f: Flow, v: Vehicle, reach: number): boolean {
  if (v.pos.level) return false;
  const { w, l } = shapeOf(v.model);
  return f.people.some((p) => {
    if (Math.abs(p.x - v.pos.x) > l + reach || Math.abs(p.z - v.pos.z) > l + reach) return false;
    const q = toLocal(v, p);
    return q.along > 0 && q.along < l / 2 + reach && Math.abs(q.side) < w / 2 + p.r + 0.4;
  });
}

interface Block { gap: number; speed: number; soft: boolean; id: EntityId }
/** Premier obstacle devant, en suivant la route, décalé de `side`. */
function obstacle(f: Flow, v: Vehicle, look: number, side: number): Block | null {
  const { w } = shapeOf(v.model), reach = Math.min(26, look);
  const near: Disc[] = [];
  const nose = { x: v.pos.x, z: v.pos.z };
  for (const list of [f.things, f.people]) {
    for (const o of list) if (o.id !== v.id && Math.abs(o.x - nose.x) < reach + 6 && Math.abs(o.z - nose.z) < reach + 6 && !apart(o, v.pos)) near.push(o);
  }
  if (!near.length) return null;
  let id = v.lane!.id, at = v.lane!.at, k = 0;
  for (let s = 0.2; s <= reach; s += 0.8) {
    let d = at + s;
    while (d > f.lanes[id].length) {
      if (k >= v.route.length) return null;
      at -= f.lanes[id].length; d = at + s;
      id = v.route[k++];
      side = 0;
    }
    const lane = f.lanes[id], p = pointAt(lane, d), h = headingAt(lane, d), level = levelOn(f.ctx.map, lane, p);
    const x = p.x + Math.cos(h) * side, z = p.z - Math.sin(h) * side;
    for (const o of near) {
      if (Math.abs(level - (o.level ?? 0)) === 2) continue;
      const dx = o.x - x, dz = o.z - z;
      const along = dx * Math.sin(h) + dz * Math.cos(h), across = Math.abs(dx * Math.cos(h) - dz * Math.sin(h));
      if (across > w / 2 + o.r + (o.soft ? 0.25 : 0.09) || Math.abs(along) > 0.8 + (o.soft ? 0 : o.r)) continue;
      const speed = Math.max(0, o.vx * Math.sin(h) + o.vz * Math.cos(h));
      return { gap: Math.max(0, s + along - o.r), speed, soft: o.soft, id: o.id };
    }
  }
  return null;
}

// --- Bloqué -------------------------------------------------------------------------------------

function blocked(f: Flow, v: Vehicle, m: MissionState, cause: Cause, length: number): void {
  const { ctx } = f, mem = vm(v), now = ctx.state.time.now, wait = mem.attente ?? 0;
  if ((cause === 'pieton' || cause === 'obstacle') && wait > T.horn.after && now >= (mem.klaxon ?? 0) && teamDistance(m, v.pos) <= T.simpleBeyond) {
    mem.klaxon = now + T.horn.every;
    honk(ctx, v);
  }
  if (isCalled(v)) {
    if (cause !== null && wait > CALLED.around && slip(f, v, length)) return;
    if (wait > FREE.after && now >= (mem.demiTour ?? 0) && f.lanes[v.lane!.id].junction === null) {
      mem.demiTour = now + FREE.retry;
      if (free(f, v)) return;
    }
    stuck(ctx, m, v, wait);
    return;
  }
  if (wait > GONE_AFTER && v.role === 'ambiant' && outOfSight(ctx, m, v.pos)) { gone(ctx, m, v); return; }
  if (hasCrew(v)) return;
  if (cause === 'pieton') {
    // Quelqu'un reste planté là : on le contourne.
    if (wait > PASS_AFTER * 2 && mem.depasse === undefined && pass(f, v, length)) return;
    // Pas la place : il finit par faire demi-tour.
    if (v.mode === 'circule' && wait > TURN_AFTER * 2 && now >= (mem.prochainPlan ?? 0)) {
      mem.prochainPlan = now + TURN_RETRY;
      if (turnBack(f, v)) return;
    }
    if (wait > PUSH_AFTER) mem.pousse = now + PUSH_FOR;
    return;
  }
  // V4. Devant une sirène qui n'avance plus, ou derrière une épave, la file se défait : chacun fait demi-tour quand il le peut.
  const pressed = mem.presse !== undefined && now < mem.presse;
  if (cause === 'file' && wait > (pressed ? FILE_TURN : U.jamTurn) && now >= (mem.prochainPlan ?? 0) && (pressed || jammed(f, v))) {
    mem.prochainPlan = now + TURN_RETRY;
    turnBack(f, v);
    return;
  }
  if (cause !== 'obstacle') return;
  if (v.mode === 'fuite' && wait > PASS_AFTER) { mem.abandon = true; return; }
  if (wait > PASS_AFTER && mem.depasse === undefined && pass(f, v, length)) return;
  if (wait > TURN_AFTER && now >= (mem.prochainPlan ?? 0)) {
    const step = (mem.degagements ?? 0) % 3;
    mem.prochainPlan = now + (step < 2 ? U.lightNext : TURN_RETRY / 2);
    if (f.lanes[v.lane!.id].junction === null) free(f, v, step);
  }
}
/** Quelqu'un devant lui, sur sa voie, est arrêté par un obstacle : la file n'avancera pas. */
function jammed(f: Flow, v: Vehicle): boolean {
  return f.on[v.lane!.id].some((o) => o !== v && nose(o) > nose(v) && o.speed < 0.5 && vm(o).cause === 'obstacle');
}
export function outOfSight(ctx: SimContext, m: MissionState, p: Vec2): boolean {
  const d = teamDistance(m, p);
  return d > T.spawnMin || (d > 30 && !m.units.some((u) => u.faction === 'equipe' && u.life === 'actif' && lineOfSight(ctx.state, ctx.map, u.pos, p)));
}

/** Double par la voie d'en face si elle est libre assez longtemps. */
function pass(f: Flow, v: Vehicle, length: number): boolean {
  const mem = vm(v), here = f.lanes[v.lane!.id];
  if (here.opposite === null) return slip(f, v, length);
  const other = f.lanes[here.opposite], a = pointAt(here, here.length / 2), b = pointAt(other, other.length / 2);
  const side = Math.hypot(a.x - b.x, a.z - b.z);
  const at = v.lane!.at;
  // Fin de l'obstacle : premier endroit où la voiture entière tient à nouveau sur sa voie. Si la voie sort de la carte, il peut sortir en doublant.
  const leaves = here.next.length === 0;
  let end = -1, clear = 0;
  for (let s = 0; s < 30; s += 1) {
    if (at + s > here.length) { if (!leaves) return false; end = here.length; break; }
    const p = pointAt(here, at + s);
    const hit = [...f.things, ...f.people].some((o) => o.id !== v.id && !apart(o, v.pos) && Math.hypot(o.x - p.x, o.z - p.z) < o.r + shapeOf(v.model).w / 2 + 0.1);
    clear = hit ? 0 : clear + 1;
    if (s > 3 && clear >= length + 2) { end = at + s; break; }
  }
  if (end < 0 || (!leaves && end > here.length - 1)) return false;
  // Personne en face, ni sur le point d'arriver, et un seul qui double à la fois.
  const to = other.length - at + length;
  if (f.on[other.id].some((o) => rear(o) < to) || f.net.ends[other.id].some((id) => f.inside[id].length)) return false;
  if (f.taken.has(other.id) || f.on[here.id].some((o) => o !== v && Math.abs(vm(o).ecart ?? 0) > 0.8)) return false;
  f.taken.add(other.id);
  for (let s = 0; at + s < end; s += 1.5) {
    const p = pointAt(here, at + s), h = headingAt(here, at + s), x = p.x + Math.cos(h) * side, z = p.z - Math.sin(h) * side;
    if (f.things.some((o) => o.id !== v.id && !apart(o, v.pos) && Math.hypot(o.x - x, o.z - z) < o.r + shapeOf(v.model).w / 2)) return false;
    if (f.people.some((o) => !apart(o, v.pos) && Math.hypot(o.x - x, o.z - z) < 1.5)) return false;
  }
  // Trop près pour déboîter sans toucher.
  if (f.things.some((o) => o.id !== v.id && !apart(o, v.pos) && Math.hypot(o.x - v.pos.x, o.z - v.pos.z) < length / 2 + o.r + 1.8 && Math.abs(angleDelta(v.heading, Math.atan2(o.x - v.pos.x, o.z - v.pos.z))) < 0.5)) return false;
  mem.ecartVoulu = side;
  mem.depasse = end - 1;
  mem.attente = 0;
  return true;
}

/** Avenue à quatre voies : il passe sur la voie voisine et y reste, si elle est libre autour de lui. */
function slip(f: Flow, v: Vehicle, length: number): boolean {
  const mem = vm(v), here = f.lanes[v.lane!.id], beside = f.net.beside[here.id];
  if (beside === null || mem.accord !== undefined) return false;
  const to = f.lanes[beside], { w } = shapeOf(v.model), q = project(to, pointAt(here, v.lane!.at));
  // Trop près du croisement : il attend.
  if (q.at > to.length - length - 2) return false;
  if (isCalled(v) && !leadsOn(f.ctx, v, to, q.at)) return false;
  if (f.on[to.id].some((o) => o.lane && nose(o) > q.at - length - Math.max(SLIP_BACK, o.speed * 2) && rear(o) < q.at + SLIP_AHEAD)) return false;
  for (let d = Math.max(0, q.at - length); d < Math.min(to.length, q.at + SLIP_AHEAD); d += 1) {
    const p = pointAt(to, d);
    if ([...f.things, ...f.people].some((o) => o.id !== v.id && !apart(o, v.pos) && Math.hypot(o.x - p.x, o.z - p.z) < o.r + w / 2 + (o.soft ? 0.6 : 0.1))) return false;
  }
  f.on[here.id].splice(f.on[here.id].indexOf(v), 1);
  v.lane = { id: to.id, at: q.at };
  v.route = [];
  delete mem.ligne; delete mem.depuis;
  // Il y est déjà, décalé d'une voie : `advance` le rabat au milieu de la nouvelle.
  mem.ecart = (mem.ecart ?? 0) + q.side;
  mem.ecartVoulu = 0;
  mem.attente = 0;
  insert(f.on[to.id], v);
  route(f, v);
  return true;
}

/** Demi-tour en trois temps vers la voie d'en face. */
function turnBack(f: Flow, v: Vehicle, nodes = TURN_NODES): boolean {
  const here = f.lanes[v.lane!.id];
  if (here.opposite === null || (shapeOf(v.model).l > 6 && nodes === TURN_NODES)) return false;
  const other = f.lanes[here.opposite], { l } = shapeOf(v.model);
  const mid = project(other, v.pos).at;
  // À l'arrêt, il ne vient pas sur nous : la manœuvre passe à côté de lui, sinon deux files se bloqueraient l'une l'autre.
  if (f.on[other.id].some((o) => o.lane && o.speed > 0.5 && o.lane.at > mid - 16 && rear(o) < mid + 14)) return false;
  // Dans l'autre sens, un véhicule appelé doit encore pouvoir aller où on l'attend.
  if (isCalled(v) && !leadsOn(f.ctx, v, other, mid)) return false;
  const targets: Target[] = [];
  for (let at = mid - 3; at < mid + 12; at += 1.5) {
    if (at > l / 2 && at < other.length - l / 2 - 1) targets.push({ ...pointAt(other, at), h: headingAt(other, at) });
  }
  if (steerTo(f, v, targets, other.id, nodes)) return true;
  // Tout juste sorti du croisement, l'obstacle au ras du nez : il reste la place du bout de la voie d'en face, le nez à la ligne.
  const last = other.length - l / 2 - 0.1;
  return last > mid - 3 && last < mid + 3 && steerTo(f, v, [{ ...pointAt(other, last), h: headingAt(other, last) }], other.id, nodes);
}
/**
 * V4. Bloqué sous les yeux du joueur, il manœuvre pour de vrai. Dans l'ordre, à chaque essai : passer à côté, au mètre près ;
 * faire demi-tour ; reculer pour se donner la place du prochain essai. `only` : une seule de ces manœuvres, la recherche courte.
 */
function free(f: Flow, v: Vehicle, only?: number): boolean {
  const mem = vm(v), here = f.lanes[v.lane!.id], { l } = shapeOf(v.model), centre = v.lane!.at - l / 2, tries = mem.degagements ?? 0;
  mem.degagements = tries + 1;
  const along = (from: number, to: number): Target[] => {
    const out: Target[] = [], step = Math.sign(to - from) * 1.5;
    for (let d = from; Math.abs(d) <= Math.abs(to); d += step) {
      const at = centre + d;
      // Jamais dans le croisement : on n'y entre qu'avec un accord.
      if (at > l / 2 + 0.5 && at < here.length - l / 2 - 1) out.push({ ...pointAt(here, at), h: headingAt(here, at) });
    }
    return out;
  };
  if (only === 1) return turnBack(f, v, tries < 3 ? LIGHT.nodes : LIGHT.turn);
  if (only === 2) return steerTo(f, v, along(-FREE.back[0], -FREE.back[1]), here.id, TURN_NODES);
  if (steerTo(f, v, along(FREE.ahead[0], FREE.ahead[1]), here.id, only === 0 ? LIGHT.nodes : FREE.nodes)) return true;
  if (only === 0) return false;
  if (turnBack(f, v, FREE.nodes)) return true;
  return tries % 2 === 0 && steerTo(f, v, along(-FREE.back[0], -FREE.back[1]), here.id, TURN_NODES);
}
/** Quitte sa voie pour une manœuvre lente jusqu'à l'une de ces poses, puis rejoint la voie `lane`. */
function steerTo(f: Flow, v: Vehicle, targets: readonly Target[], lane: number, nodes: number): boolean {
  const arcs = manoeuvre(f.ctx, v, targets, 0.4, [...discsAround(f.ctx, v, 16), ...f.people.filter((p) => distance(p, v.pos) < 12 && !apart(p, v.pos))], nodes);
  if (!arcs) return false;
  v.lane = null;
  v.route = [];
  v.speed = 0;
  const mem = vm(v);
  mem.rejoint = lane;
  delete mem.accord; delete mem.ligne; delete mem.depuis; delete mem.depasse; delete mem.ecart; delete mem.ecartVoulu;
  startManoeuvre(v, arcs);
  return true;
}
/** En pleine manœuvre, puis retour sur la voie. */
function offRails(f: Flow, v: Vehicle): void {
  const { ctx, m } = f, mem = vm(v);
  if (mem.heurt !== undefined && bumped(f, v)) return;
  const state = mem.manoeuvre ? stepManoeuvre(ctx, v, f.people.filter((p) => !v.pos.level && Math.abs(p.x - v.pos.x) < 8 && Math.abs(p.z - v.pos.z) < 8)) : 'bloque';
  if (state === 'suit') return;
  if (state === 'fini' && mem.rejoint !== undefined && joinLane(f.ctx, v, f.lanes[mem.rejoint])) return;
  if (isCalled(v)) { halt(ctx, v); return; }
  if (mem.peur !== undefined && mem.peur >= ctx.state.time.now) { flee(ctx, m, v); return; }
  // Rien ne lui fait peur : il reste au volant et cherche à rejoindre une voie.
  v.mode = 'circule';
  v.speed = 0;
  delete mem.peur; delete mem.abandon;
  mem.attente = (mem.attente ?? 0) + ctx.dt;
  if (mem.attente > GONE_AFTER && v.role === 'ambiant' && !hasCrew(v) && outOfSight(ctx, m, v.pos)) { gone(ctx, m, v); return; }
  if (ctx.state.time.now < (mem.prochainPlan ?? 0)) return;
  mem.prochainPlan = ctx.state.time.now + U.regainEvery;
  regain(ctx, v);
}
/** Poussé hors de sa voie : il glisse, reprend ses esprits, puis se remet dedans, ou manœuvre s'il est de travers. Vrai tant que rien d'autre n'est à faire. */
function bumped(f: Flow, v: Vehicle): boolean {
  const { ctx, m } = f, mem = vm(v), { now } = ctx.state.time;
  if (v.speed || v.slip || v.spin || now - mem.heurt! < 0.1) { slide(ctx, v); return true; }
  v.braking = true;
  if (now - mem.heurt! < K.regainAfter) return true;
  delete mem.heurt;
  if (mem.abandon) { flee(ctx, m, v); return true; }
  const lane = mem.rejoint === undefined ? undefined : f.lanes[mem.rejoint], { l } = shapeOf(v.model);
  if (lane) {
    // Presque dans l'axe, le nez encore le long de sa voie : il repart d'où il est et s'y rabat en roulant.
    const q = project(lane, { x: v.pos.x + (Math.sin(v.heading) * l) / 2, z: v.pos.z + (Math.cos(v.heading) * l) / 2 });
    if (q.gap < 2.5 && q.gap - Math.abs(q.side) < 0.2 && Math.abs(angleDelta(v.heading, headingAt(lane, q.at))) < 0.6 && joinLane(ctx, v, lane)) return true;
  }
  if (regain(ctx, v)) return true;
  // Un véhicule appelé s'arrête là ; les autres essaient encore, voir la suite de `offRails`.
  mem.prochainPlan = now + U.regainEvery;
  return !isCalled(v);
}
/** De travers, hors de sa voie : manœuvre jusqu'à la voie prévue, sinon la plus proche. Vrai s'il s'y met. */
export function regain(ctx: SimContext, v: Vehicle): boolean {
  const { l } = shapeOf(v.model), { heavy } = VEHICLES[v.model], first = vm(v).rejoint;
  const people: Disc[] = [], add = (p: Vec2, id: EntityId) => { if (distance(p, v.pos) < 12) people.push({ x: p.x, z: p.z, r: 0.35, vx: 0, vz: 0, soft: true, id }); };
  for (const u of ctx.state.mission?.units ?? []) if (u.vehicleId === null && (u.life === 'actif' || u.life === 'a_terre')) add(u.pos, u.id);
  for (const w of ctx.state.crowd.walkers) add(w.pos, w.id);
  const f = { ctx, people } as unknown as Flow;
  const near = lanesAround(ctx.map, v.pos, U.regainReach).filter((o) => o.junction === null && (isCalled(v) || !heavy || o.heavy)).map((o) => ({ o, q: project(o, v.pos) }))
    .filter(({ o, q }) => q.gap < U.regainReach && !apart({ x: 0, z: 0, level: levelOn(ctx.map, o, pointAt(o, q.at)) }, v.pos)).sort((a, b) => Number(b.o.id === first) - Number(a.o.id === first) || a.q.gap - b.q.gap);
  // Une voie par essai, chacune son tour.
  const open = near.slice(0, 2).filter(({ o, q }) => !isCalled(v) || leadsOn(ctx, v, o, q.at));
  if (!open.length) return false;
  const { o, q } = open[Math.floor(ctx.state.time.now / U.regainEvery) % open.length], targets: Target[] = [];
  for (let at = q.at - 6; at < q.at + 14; at += 1.5) if (at > l / 2 && at < o.length - l / 2 - 1) targets.push({ ...pointAt(o, at), h: headingAt(o, at) });
  return steerTo(f, v, targets, o.id, LIGHT.nodes);
}
/** Pose le véhicule sur la voie là où il est, écart compris. */
export function joinLane(ctx: SimContext, v: Vehicle, lane: Lane): boolean {
  const { l } = shapeOf(v.model);
  const nose = { x: v.pos.x + (Math.sin(v.heading) * l) / 2, z: v.pos.z + (Math.cos(v.heading) * l) / 2 };
  const q = project(lane, nose);
  if (q.gap > 6 || Math.abs(angleDelta(v.heading, headingAt(lane, q.at))) > 1) return false;
  v.slip = v.spin = v.hold = 0;
  v.lane = { id: lane.id, at: Math.min(q.at, lane.length - 0.01) };
  v.route = [];
  const mem = vm(v);
  mem.ecart = q.side;
  mem.ecartVoulu = 0;
  delete mem.rejoint; delete mem.vise; delete mem.accord; delete mem.ligne; delete mem.depuis; delete mem.depasse;
  mem.attente = 0;
  const f = { ctx, net: netOf(ctx.map), lanes: ctx.map.roads.lanes } as Flow;
  route(f, v);
  return true;
}

// --- Peur ------------------------------------------------------------------------------------------

/** Coup de feu ou choc : demi-tour, voiture abandonnée, ou fuite tout droit. Une fois par frayeur. */
export function startle(ctx: SimContext, v: Vehicle): void {
  if ((v.mode !== 'circule' && v.mode !== 'fuite') || hasCrew(v) || isCalled(v)) return;
  const mem = vm(v), now = ctx.state.time.now;
  const again = mem.peur !== undefined;
  mem.peur = now + T.panic.duration;
  if (again || !v.lane) return;
  v.mode = 'fuite';
  const roll = ctx.rng.next();
  if (roll < T.panic.abandonChance) mem.abandon = true;
  else if (roll < T.panic.abandonChance + T.panic.turnBackChance && v.speed < 9 && mem.depuis === undefined) {
    const { lanes, junctions } = ctx.map.roads;
    const f: Flow = {
      ctx, m: ctx.state.mission!, net: netOf(ctx.map), lanes, on: lanes.map(() => []), inside: [], waiting: junctions.map(() => []),
      things: [], people: [], walks: new Map(), taken: new Set(), grip: 1, urgent: [], boss: null,
    };
    for (const o of ctx.state.traffic.vehicles) if (onRails(o)) f.on[o.lane!.id].push(o);
    if (turnBack(f, v)) ctx.emit({ type: 'skid', vehicleId: v.id, pos: { ...v.pos }, force: 0.7 });
  }
}
/** Le conducteur part à pied, portière ouverte. */
function flee(ctx: SimContext, m: MissionState, v: Vehicle): void {
  if (hasCrew(v)) { emptyVehicle(ctx, v); return; }
  ctx.emit({ type: 'driver_fled', vehicleId: v.id, pos: spotNear(ctx, m, v, 0) ?? { ...v.pos } });
  v.memo = { ouvert: true, attente: ctx.state.time.now };
  park(ctx, v, 'abandonne');
}
/** Sorti de la carte : le véhicule et ceux qu'il emmène. */
export function gone(ctx: SimContext, m: MissionState, v: Vehicle): void {
  for (const id of v.seats) {
    const u = unitIn(m, id);
    if (!u) continue;
    u.vehicleId = null;
    if (u.faction !== 'equipe') u.life = 'parti';
  }
  spillTrunk(ctx, v);
  const list = ctx.state.traffic.vehicles, i = list.indexOf(v);
  if (i >= 0) list.splice(i, 1);
  if (isParked(v)) ctx.state.traffic.gridVersion++;
}

// --- Apparition ---------------------------------------------------------------------------------------

/** Plus personne n'est recherché et la patrouille reste assise à l'arrêt : elle disparaît dès qu'on ne la voit plus. */
function idlePolice(ctx: SimContext, m: MissionState, v: Vehicle): boolean {
  const mem = vm(v), { state } = ctx;
  const idle = state.police.level === 0 && Math.abs(v.speed) < 0.1 && hasCrew(v) && v.id !== m.sortie!.vehicleId
    && v.seats.every((id) => id === null || unitIn(m, id)?.faction === 'police') && !state.city.events.some((e) => e.vehicleId === v.id);
  if (!idle) { delete mem.arret; return false; }
  mem.arret ??= state.time.now;
  return state.time.now - mem.arret > POLICE_IDLE && (state.time.tick + v.id) % 20 === 0 && outOfSight(ctx, m, v.pos);
}
/** Tient le nombre de véhicules visé dans le quartier, et retire ceux qui sont loin. */
export function stepPopulation(ctx: SimContext, m: MissionState): void {
  const { state, map, rng } = ctx, { traffic, time } = state;
  const events = state.city.events;
  let count = 0;
  for (const v of [...traffic.vehicles]) {
    // Un corps dans le coffre : la voiture attend là où il l'a laissée.
    const used = hasCrew(v) || isCalled(v) || vm(v).remorque !== undefined || v.id === m.sortie!.vehicleId || events.some((e) => e.vehicleId === v.id) || state.npc.bodies.some((b) => b.vehicleId === v.id);
    if (v.role === 'police' && idlePolice(ctx, m, v)) { gone(ctx, m, v); continue; }
    const far = !used && (time.tick + v.id) % FAR_STEPS === 0 && teamDistance(m, v.pos) > T.despawnDistance;
    if (far && (v.role === 'ambiant' ? !(v.mode === 'gare' && v.stolen) : v.role !== 'equipe' || v.mode === 'epave')) { gone(ctx, m, v); continue; }
    if (!used && v.role === 'ambiant' && v.mode === 'abandonne' && (time.tick + v.id) % 20 === 0
      && time.now - (vm(v).attente ?? 0) > TOWED_AFTER && outOfSight(ctx, m, v.pos)) { gone(ctx, m, v); continue; }
    if (v.role === 'ambiant' && !isParked(v)) count++;
  }
  const centre = m.units.find((u) => u.faction === 'equipe' && u.life === 'actif');
  if (!centre) return;
  const id = districtAt(map, centre.pos), target = Math.round(T.maxVehicles * (id === null ? T.outside : DISTRICTS[id].traffic) * trafficDensity(state));
  // D'un coup au départ, puis un tous les quarts de seconde.
  const first = traffic.memo.peuple !== m.id;
  if (!first && time.tick % 5) return;
  traffic.memo.peuple = m.id;
  const heavyWeights = Object.fromEntries(Object.entries(VEHICLES).filter(([, d]) => d.trafficWeight > 0).map(([id, d]) => [id, d.trafficWeight])) as Record<VehicleId, number>;
  const lightWeights = Object.fromEntries(Object.entries(heavyWeights).filter(([id]) => !VEHICLES[id as VehicleId].heavy)) as Record<VehicleId, number>;
  for (let tries = first ? target * 8 : 6; tries > 0 && count < target; tries--) {
    // Seulement les rues d'ici : dans une grande ville, un tirage sur la carte entière ne tombe presque jamais assez près.
    const { list, weight } = lanesNear(map, centre.pos, T.spawnMax);
    let pick = rng.range(0, weight);
    const lane = list.find((l) => (pick -= l.length) < 0);
    if (!lane) continue;
    const at = rng.range(0, lane.length), p = pointAt(lane, at), d = teamDistance(m, p);
    if (d < T.spawnMin || d > T.spawnMax) continue;
    const model = rng.weighted(lane.heavy ? heavyWeights : lightWeights), { l } = shapeOf(model);
    if (at < l || at > lane.length - 3) continue;
    // Quelqu'un double sur cette voie : il compte sur la place.
    if (traffic.vehicles.some((o) => o.lane?.id === lane.opposite && Math.max(Math.abs(vm(o).ecartVoulu ?? 0), Math.abs(vm(o).ecart ?? 0)) > 0.8)) continue;
    const h = headingAt(lane, at);
    const pos: Vec2 = { x: p.x - (Math.sin(h) * l) / 2, z: p.z - (Math.cos(h) * l) / 2 }, level = levelOn(map, lane, pos);
    if (level) pos.level = level;
    if (!roomAt(ctx, m, model, pos, 5)) continue;
    const v = makeVehicle(ctx, model, pos, h, 'ambiant', 'circule');
    v.lane = { id: lane.id, at };
    v.speed = lane.speed * 0.7;
    traffic.vehicles.push(v);
    count++;
    if (!first) break;
  }
}
/** Personne ni aucun véhicule sur cette place. `margin` : distance en plus entre deux véhicules. */
export function roomAt(ctx: SimContext, m: MissionState | null, model: VehicleId, pos: Vec2, margin: number): boolean {
  const { l } = shapeOf(model);
  for (const o of ctx.state.traffic.vehicles) if (!apart(o.pos, pos) && distance(o.pos, pos) < (l + shapeOf(o.model).l) / 2 + margin) return false;
  for (const p of m?.props ?? []) if (distance(rectCenter(p.rect), pos) < l / 2 + Math.max(p.rect.w, p.rect.d) / 2) return false;
  return !m?.units.some((u) => u.vehicleId === null && (u.life === 'actif' || u.life === 'a_terre') && distance(u.pos, pos) < l / 2 + 0.5);
}
