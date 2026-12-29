/**
 * Circulation civile, sur les voies de la carte. `lane.at` = avant du véhicule. L'arrière suit, comme une remorque.
 * Une voie de croisement ne se prend qu'avec un accord : jamais deux véhicules sur des voies qui se coupent.
 */
import { DISTRICTS, TRAFFIC, VEHICLES, ROAD_KINDS } from '../../data';
import { trafficDensity, weatherMult } from '../city';
import { angleDelta, clamp, distance, districtAt, isUpstairs, onPlacement, rectCenter } from '../query';
import type { Crosswalk, EntityId, Lane, MapDef, MissionState, SimContext, Vec2, Vehicle, VehicleId } from '../types';
import { hurried, makeWay } from '../ai/yield';
import { lanesAround, lineOfSight, ROAD_ENDS, WIDE_TURNS } from '../world';
import { emptyVehicle, makeVehicle, park, spotNear } from './boarding';
import { arrive, clearWay, detour, halt, keepRoute, leadsOn, stuck, swerve, watchDistance, type Urgent, sendHome } from './calls';
import { isLeft, plow, slide } from './bump';
import { honk, nudge } from './damage';
import { loseCargo } from './cargo';
import {
  addDiscs, discsAround, groundAt, hasCrew, hasWay, isCalled, isKept, isLong, isParked, isPushed, shapeOf, solid, spillTrunk, specOf, teamDistance, toLocal, turnFor, unitIn, vm, type Cause, type Disc,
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
/** Un taxi patiente devant une rue pleine avant de passer par une autre, feu rouge non compté, en secondes. */
const { fareWaits: FARE_WAITS, fareTurns: FARE_TURNS } = T.taxi;
const QUEUE_CLAIM = 3, PATIENCE = 15, WALK_PATIENCE = 9;
const SIDE_SPEED = 1.6;
/** Allure pour frôler quelqu'un en déboîtant, en m/s : sous `runOver.minSpeed`, personne n'est renversé. */
const CREEP = 2;
/** Ni place pour contourner ni pour faire demi-tour : attente avant d'avancer au pas, et durée, en secondes. */
const PUSH_AFTER = 15, PUSH_FOR = 6;
/** Écarts essayés pour laisser passer le joueur, et longueur de rue à vérifier, en mètres. */
const ROOMS = [1.1, 0.8, 0.5, 0.3], ROOM_AHEAD = 18;
/** Voiture abandonnée en travers du chemin d'un renfort : attente avant de la pousser, allure, temps où il continue, et distance où il n'essaie plus de la contourner. */
const PLOW = T.plow;
const plows = (v: Vehicle, now: number): boolean => (vm(v).bouscule ?? 0) > now;
/** Place gardée devant un obstacle fixe, pour pouvoir le contourner. */
const SWERVE = 3.6;
/** V4. Sirène : allure en plus, vitesse pour passer un feu rouge, vitesse de celui qui se range. */
const SIREN_SPEED = 1.35, SIREN_RED = 4.5, YIELD_SPEED = 2.5;
/** Place gardée devant la barrière d'un péage fermé, en mètres. */
const TOLL_STOP = 12;
/** V4. Rue dessinée après le bord de la carte, en mètres. */
const BEYOND = 44;
/** V4. Véhicule appelé : patience à un passage piéton (sirène, sinon), puis temps pour le franchir ; avant de contourner, puis de pousser quelqu'un. */
const CALLED = { walk: 2, walkCalm: 5, cross: 6, around: 1.5, push: 6 };
/** Quelqu'un qui court, en m/s, et les secondes d'avance où on regarde s'il se jette sur la chaussée. */
const RUNS = 2, SOON = [0.5, 1];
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

type Cut = [from: number, to: number, otherFrom: number, otherTo: number];
interface Net {
  map: MapDef;
  /** Voies de croisement qui coupent celle-ci. */
  clash: number[][];
  /** `voie * nombre de voies + autre` -> où elles se gênent : début et fin sur la voie, puis sur l'autre. */
  cut: Map<number, Cut>;
  /** Allure permise, en m/s : celle de la voie, ou mieux dans un croisement assez large pour ça. */
  pace: number[];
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
  /** Autoroute : voie voisine de même sens, à droite et à gauche. Dans un échangeur, ceux d'une voie finissent au même endroit : `joins`. */
  right: (number | null)[]; left: (number | null)[];
  joins: number[][];
  /** Par croisement : on le traverse sans s'arrêter, chacun son tour comme une fermeture éclair. */
  glides: boolean[];
  /** Mène à un péage fermé, ou en vient, sans croisement avant : personne ne s'y engage ni n'y naît. */
  shut: boolean[];
  /** Même chose pour un camion ou un bus, qui ne prend pas les chemins étroits. */
  trap: boolean[];
  /** Petite route de campagne : moins de monde, plus vite, et on y double. */
  country: boolean[];
}
/** Premier et dernier point de chaque voie qui touche l'autre, en mètres depuis son début. Null : elles ne se touchent pas. `box` : celle de `a`. */
function contact(a: readonly Vec2[], b: readonly Vec2[], [x0, z0, x1, z1]: readonly number[]): Cut | null {
  let a0 = a.length, a1 = -1, b0 = -1, b1 = -1;
  for (let j = 0; j < b.length; j++) {
    const { x, z } = b[j];
    if (x0 - x >= CLASH || x - x1 >= CLASH || z0 - z >= CLASH || z - z1 >= CLASH) continue;
    for (let i = 0; i < a.length; i++) {
      const p = a[i], dx = p.x - x, dz = p.z - z;
      if (dx >= CLASH || dx <= -CLASH || dz >= CLASH || dz <= -CLASH || distance(p, b[j]) >= CLASH) continue;
      if (b0 < 0) b0 = j;
      b1 = j;
      if (i < a0) a0 = i;
      if (i > a1) a1 = i;
    }
  }
  return b1 < 0 ? null : [a0 / 2, a1 / 2, b0 / 2, b1 / 2];
}
let net: Net | null = null;
function netOf(map: MapDef): Net {
  if (net && net.map === map) return net;
  const { lanes, crosswalks } = map.roads;
  const samples = lanes.map((l) => (l.junction === null ? [] : Array.from({ length: Math.ceil(l.length * 2) + 1 }, (_, i) => pointAt(l, Math.min(l.length, i / 2)))));
  // Voies de chaque croisement : seules celles-là peuvent se couper.
  const groups = new Map<number, Lane[]>();
  for (const l of lanes) if (l.junction !== null) { const g = groups.get(l.junction); if (g) g.push(l); else groups.set(l.junction, [l]); }
  const cut = new Map<number, Cut>(), clash: number[][] = lanes.map(() => []), ends: number[][] = lanes.map(() => []), old = lanes.filter((l) => l.junction === null && l.beside === undefined);
  // Boîte de chaque voie de croisement : deux boîtes plus écartées que `CLASH` ne se touchent nulle part.
  const boxes = samples.map((_, id) => { const b = [Infinity, Infinity, -Infinity, -Infinity]; for (const p of samples[id]) { b[0] = Math.min(b[0], p.x); b[1] = Math.min(b[1], p.z); b[2] = Math.max(b[2], p.x); b[3] = Math.max(b[3], p.z); } return b; });
  const apart = (a: number[], b: number[]) => a[0] - b[2] >= CLASH || b[0] - a[2] >= CLASH || a[1] - b[3] >= CLASH || b[1] - a[3] >= CLASH;
  for (const group of groups.values()) for (const a of group) for (const b of group) {
    // Un pont passe au-dessus : il ne coupe rien.
    if (b === a || a.level !== b.level || apart(boxes[a.id], boxes[b.id])) continue;
    // Déjà lu dans l'autre sens : les mêmes contacts, les deux voies échangées.
    const other = cut.get(b.id * lanes.length + a.id), c: Cut | null = other ? [other[2], other[3], other[0], other[1]] : contact(samples[a.id], samples[b.id], boxes[a.id]);
    if (!c) continue;
    cut.set(a.id * lanes.length + b.id, c);
    if (!sameStart(a, b)) clash[a.id].push(b.id);
  }
  for (const l of lanes) for (const id of l.next) ends[id].push(l.id);
  const country = lanes.map((l) => l.junction === null && l.street !== undefined && !l.fast && l.opposite !== null && l.speed <= T.country.under && districtAt(map, pointAt(l, l.length / 2)) === null);
  // Échangeur, ou jonction où l'on ne fait que se rejoindre et se séparer : personne n'y coupe la route de personne.
  const glides = map.roads.junctions.map((j) => j.control === 'insertion' || (j.control === 'priorite' && (groups.get(j.id) ?? []).every((l) => clash[l.id].every((id) => lanes[id].next[0] === l.next[0]) && !ends[l.id].some((id) => lanes[id].yields))));
  const right: (number | null)[] = lanes.map(() => null), left = [...right], joins: number[][] = lanes.map(() => []);
  for (const l of lanes) {
    if (l.fast && l.junction === null && l.beside != null) {
      const o = lanes[l.beside], p = l.points[0], h = headingAt(l, 0), side = (o.points[0].x - p.x) * Math.cos(h) - (o.points[0].z - p.z) * Math.sin(h);
      if (side > 0) { left[l.id] = o.id; right[o.id] = l.id; } else { right[l.id] = o.id; left[o.id] = l.id; }
    }
    if (l.junction !== null && glides[l.junction]) joins[l.id] = groups.get(l.junction)!.filter((o) => o !== l && o.next[0] === l.next[0]).map((o) => o.id);
  }
  // Un péage est fermé : la rue qui y mène ne va nulle part, jusqu'au dernier croisement.
  const tolls = new Set(ROAD_ENDS.filter((e) => e.kind === 'peage').map((e) => e.street)), shut = lanes.map((l) => l.street !== undefined && tolls.has(l.street) && (!l.next.length || l.entry));
  for (let more = tolls.size > 0; more; ) {
    more = false;
    for (const l of lanes) if (!shut[l.id] && ((l.next.length > 0 && l.next.every((id) => shut[id])) || (ends[l.id].length > 0 && ends[l.id].every((id) => shut[id])))) { shut[l.id] = true; more = true; }
  }
  // Pour un camion ou un bus, une rue d'où l'on ne sort que par un chemin étroit est sans issue aussi.
  const trap = lanes.map((l) => shut[l.id] || !l.heavy);
  for (let more = tolls.size > 0; more; ) {
    more = false;
    for (const l of lanes) if (!trap[l.id] && l.next.length > 0 && l.next.every((id) => trap[id])) { trap[l.id] = true; more = true; }
  }
  const n: Net = {
    map, trap, shut, cut, clash, ends, glides, right, left, joins, country, pace: lanes.map((l) => (country[l.id] ? Math.max(l.speed, Math.min(bendPace(l), l.speed * T.country.speed)) : paceOf(l, lanes, ends, map))),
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
/** Autoroute : voies voisines de même sens. */
export function sidesOf(map: MapDef, id: number): number[] {
  const n = netOf(map);
  return [n.right[id], n.left[id]].filter((o) => o !== null);
}
/** Passages piétons d'une voie, et leur distance depuis son début. */
export const walksOn = (map: MapDef, id: number): readonly { at: number }[] => netOf(map).walks[id];
/** Rue sans issue d'un péage fermé. */
export const isShut = (map: MapDef, id: number): boolean => netOf(map).shut[id];
/** Voie de droite, ou rue ordinaire : d'ici on peut prendre la sortie. */
export const keepsRight = (map: MapDef, id: number): boolean => netOf(map).right[id] === null;
/** Accélération de côté qu'un conducteur tranquille accepte, en m/s². */
const EASY_SIDE = 2.8, FAST_SIDE = 5;
/** Allure que la courbe la plus serrée de cette voie permet. */
function bendPace(l: Lane, side = EASY_SIDE): number {
  let most = 0;
  for (let at = 0; at + 3 <= l.length; at += 1.5) most = Math.max(most, Math.abs(angleDelta(headingAt(l, at), headingAt(l, at + 3))) / 3);
  return most < 1e-3 ? Infinity : Math.sqrt(side / most);
}
function paceOf(l: Lane, lanes: readonly Lane[], ends: readonly number[][], map: MapDef): number {
  if (l.junction === null) return l.speed;
  // On prend de l'élan sur la voie d'insertion, on ne freine que sur la bretelle.
  if (map.roads.junctions[l.junction].control === 'insertion') return Math.max(l.speed, Math.min(bendPace(l, FAST_SIDE), Math.max(...l.next.map((id) => lanes[id].speed), ...ends[l.id].map((id) => lanes[id].speed))));
  return Math.max(l.speed, Math.min(bendPace(l), ...l.next.map((id) => lanes[id].speed), ...ends[l.id].map((id) => lanes[id].speed)));
}
/** Voies hors croisement à portée d'un point, et leur longueur totale, où une petite route de campagne compte moins. Refait quand le point change de carré. */
let near: { map: MapDef; key: string; list: Lane[]; weight: number; share: number } | null = null;
function lanesNear(map: MapDef, p: Vec2, reach: number): { list: Lane[]; weight: number; share: number } {
  const key = `${Math.floor(p.x / 20)},${Math.floor(p.z / 20)}:${reach}`;
  if (near?.map === map && near.key === key) return near;
  const list = lanesAround(map, p, reach + 20).filter((l) => l.junction === null && !netOf(map).shut[l.id]);
  const { country } = netOf(map), full = list.reduce((s, l) => s + l.length, 0), weight = list.reduce((s, l) => s + l.length * (country[l.id] ? T.country.share : 1), 0);
  near = { map, key, list, weight, share: full ? weight / full : 1 };
  return near;
}
const sameStart = (a: Lane, b: Lane) => Math.hypot(a.points[0].x - b.points[0].x, a.points[0].z - b.points[0].z) < 0.1;

/** Pentes d'une voie courbe à chacun de ses points, en mètres par mètre : elle passe par ses points sans angle. null : tout droit. */
function slopesOf(l: Lane): Vec2[] | null {
  const { points: p } = l, n = p.length;
  let list: Vec2[] | null = null;
  if (n > 2) {
    const chord = (i: number): Vec2 => { const d = distance(p[i], p[i + 1]) || 1; return { x: (p[i + 1].x - p[i].x) / d, z: (p[i + 1].z - p[i].z) / d }; };
    const inner = p.map((_, i) => { const a = chord(Math.max(0, Math.min(n - 2, i - 1))), b = chord(Math.min(n - 2, i)); return { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }; });
    // Aux bouts, la pente prolonge le virage : elle rejoint l'axe de la rue.
    const c0 = chord(0), c1 = chord(n - 2);
    inner[0] = { x: 1.5 * c0.x - 0.5 * inner[1].x, z: 1.5 * c0.z - 0.5 * inner[1].z };
    inner[n - 1] = { x: 1.5 * c1.x - 0.5 * inner[n - 2].x, z: 1.5 * c1.z - 0.5 * inner[n - 2].z };
    list = inner;
  }
  return list;
}
/** Longueur de chaque morceau d'une voie, et ses pentes. Rangé par numéro : on relit des milliers de points par pas. */
interface Course { lane: Lane; lens: Float64Array; slopes: Vec2[] | null }
const courses: Course[] = [];
function courseOf(l: Lane): Course {
  const known = courses[l.id];
  if (known !== undefined && known.lane === l) return known;
  const { points: p } = l, lens = new Float64Array(p.length);
  for (let i = 1; i < p.length; i++) lens[i] = Math.hypot(p[i].x - p[i - 1].x, p[i].z - p[i - 1].z);
  return (courses[l.id] = { lane: l, lens, slopes: slopesOf(l) });
}
/** Morceau de la voie où tombe `at`, longueur de ce morceau, et part déjà faite, 0 à 1 (plus au-delà du bout). */
function pieceAt({ lens }: Course, at: number): { i: number; len: number; t: number } {
  let left = at;
  for (let i = 1; ; i++) {
    const len = lens[i];
    if (left <= len || i === lens.length - 1) return { i, len, t: left / len };
    left -= len;
  }
}
export function pointAt(l: Lane, at: number): Vec2 {
  const course = courseOf(l), { i, len, t } = pieceAt(course, at), a = l.points[i - 1], b = l.points[i], s = course.slopes;
  if (!s || t > 1) return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
  const t2 = t * t, t3 = t2 * t, h1 = 2 * t3 - 3 * t2 + 1, h2 = (t3 - 2 * t2 + t) * len, h3 = 3 * t2 - 2 * t3, h4 = (t3 - t2) * len, m = s[i - 1], n = s[i];
  return { x: h1 * a.x + h2 * m.x + h3 * b.x + h4 * n.x, z: h1 * a.z + h2 * m.z + h3 * b.z + h4 * n.z };
}
export function headingAt(l: Lane, at: number): number {
  const course = courseOf(l), { i, len, t } = pieceAt(course, at), a = l.points[i - 1], b = l.points[i], s = course.slopes;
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
  /** Voitures abandonnées : un renfort pressé les pousse. */
  left: Set<EntityId>;
  people: Disc[];
  walks: Map<Crosswalk, Walking[]>;
  /** Voies empruntées à contresens par quelqu'un qui double. */
  taken: Set<number>;
  grip: number;
  /** V4. Croisements dont une sirène approche. */
  urgent: Urgent[];
  /** La voiture du joueur, si elle roule ou klaxonne. */
  boss: Vehicle | null;
}
const pool: { on: Vehicle[][]; inside: Vehicle[][]; waiting: Vehicle[][]; /** Pour `startle`, hors du pas. */ seen: Vehicle[][] } = { on: [], inside: [], waiting: [], seen: [] };
function lists(which: keyof typeof pool, n: number): Vehicle[][] {
  const list = pool[which];
  while (list.length < n) list.push([]);
  // Presque toutes sont déjà vides : écrire leur longueur coûterait bien plus que la lire.
  for (const l of list) if (l.length) l.length = 0;
  return list;
}
export const onRails = (v: Vehicle): boolean => (v.mode === 'circule' || v.mode === 'fuite') && v.lane !== null;

export function stepFlow(ctx: SimContext, m: MissionState): void {
  const { state, map } = ctx, { vehicles } = state.traffic, { lanes, junctions } = map.roads;
  const f: Flow = {
    ctx, m, net: netOf(map), lanes, on: lists('on', lanes.length), inside: lists('inside', lanes.length),
    waiting: lists('waiting', junctions.length), things: [], left: new Set(), people: [], walks: new Map(), taken: new Set(), grip: weatherMult(state, 'gripMult'), urgent: [], boss: hurried(state),
  };
  for (const v of vehicles) {
    // De travers, ses coins dépassent des cercles.
    if (vm(v).remorque !== undefined && !isPushed(v)) continue;
    if (isLeft(v)) f.left.add(v.id);
    if (!onRails(v)) { addDiscs(f.things, v, Math.abs(Math.sin(2 * v.heading)) * 0.3); continue; }
    const mem = vm(v);
    if (Math.abs(mem.ecart ?? 0) > 0.8) addDiscs(f.things, v);
    // Serré à droite devant une sirène, ou en quittant le bord, il ne gêne pas la voie d'en face.
    const aside = (mem.range !== undefined || mem.appel !== undefined || mem.serre !== undefined) && (mem.ecart ?? 0) < 0.8;
    if (!aside && (mem.depasse !== undefined || Math.abs(mem.ecart ?? 0) > 0.8)) f.taken.add(lanes[v.lane!.id].opposite ?? -1);
    insert(f.on[v.lane!.id], v);
    if (lanes[v.lane!.id].junction !== null) f.inside[v.lane!.id].push(v);
    if (mem.accord !== undefined && mem.accord !== v.lane!.id) f.inside[mem.accord].push(v);
    if (mem.depuis !== undefined) f.inside[mem.depuis].push(v);
    if (mem.ligne !== undefined && mem.accord === undefined && lanes[v.lane!.id].stopAt !== null) f.waiting[lanes[v.lane!.id].stopAt!].push(v);
  }
  f.urgent = clearWay(ctx, f.on);
  if (f.urgent.length || vehicles.some((v) => hasWay(v, state.time.now))) {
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
  const put = (x: number, z: number, id: EntityId) => f.people.push({ x, z, r: 0.35, vx: 0, vz: 0, soft: true, id });
  /** Où il est, et où il sera bientôt s'il court se jeter sur la chaussée. `dx`, `dz` : son pas, en m/s. */
  const add = (p: Vec2, id: EntityId, dx: number, dz: number) => {
    if (onRoad(p)) put(p.x, p.z, id);
    if (dx * dx + dz * dz > RUNS * RUNS) for (const s of SOON) if (groundAt(map, p.x + dx * s, p.z + dz * s) === 'route') put(p.x + dx * s, p.z + dz * s, id);
  };
  for (const u of m.units) if (u.vehicleId === null && !isUpstairs(u.pos) && (u.life === 'actif' || u.life === 'a_terre')) add(u.pos, u.id, (u.pos.x - u.prevPos.x) / ctx.dt, (u.pos.z - u.prevPos.z) / ctx.dt);
  for (const w of state.crowd.walkers) {
    const d = w.to && w.speed > RUNS ? distance(w.to, w.pos) || 1 : 0, k = d ? Math.min(w.speed, d / SOON[1]) / d : 0;
    add(w.pos, w.id, k ? (w.to!.x - w.pos.x) * k : 0, k ? (w.to!.z - w.pos.z) * k : 0);
  }

  for (const v of [...vehicles]) {
    if (v.mode !== 'circule' && v.mode !== 'fuite') continue;
    if (!v.lane) { offRails(f, v); continue; }
    const { id } = v.lane;
    ride(f, v);
    if (v.lane && isCalled(v) && atStop(v)) arrive(ctx, v);
    // Parti en manœuvre ou abandonné : les suivants ne doivent plus le compter ici.
    if (!v.lane) { removeFrom(f.on[id], v); for (const list of f.inside) if (list.length) removeFrom(list, v); }
  }
}
const removeFrom = (list: Vehicle[], v: Vehicle): void => { const i = list.indexOf(v); if (i >= 0) list.splice(i, 1); };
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
  const rate = (down ? spec.braking * f.grip : spec.acceleration * (v.mode === 'fuite' || v.siren || (mem.fonce ?? 0) > now ? 1 : EASY_GAS)) * dt;
  v.speed = Math.max(0, v.speed + clamp(want - v.speed, -rate, rate));
  v.braking = down || want < 0.1;
  if (mem.abandon && v.speed < 0.1) { flee(ctx, m, v); return; }
  advance(f, v, v.speed * dt);
  if (mem.pousse !== undefined) nudge(ctx, v);
  if (plows(v, now) && plow(ctx, v)) v.speed = 0;
}

/** Avance sur la voie et les suivantes. L'arrière suit le point avant : dans un virage il coupe un peu, comme un vrai. */
function advance(f: Flow, v: Vehicle, ds: number): void {
  const mem = vm(v), { l } = shapeOf(v.model), base = l * AXLES;
  const target = mem.ecartVoulu ?? 0, side = mem.ecart ?? 0;
  if (ds <= 0) return;
  if (side !== target) mem.ecart = side + clamp(target - side, -SIDE_SPEED * ds / Math.max(2, v.speed) * 1.5, SIDE_SPEED * ds / Math.max(2, v.speed) * 1.5);
  const lane = v.lane!;
  lane.at += ds;
  if (mem.depasse !== undefined && lane.at > mem.depasse) {
    const o = mem.double === undefined ? undefined : f.on[lane.id].find((q) => q.id === mem.double);
    // Pas encore devant lui : il reste sur la voie d'en face un peu plus loin.
    if (o && rear(v) < nose(o) + 2 && lane.at < f.lanes[lane.id].length - 4) mem.depasse = lane.at + 2;
    else { delete mem.depasse; delete mem.double; mem.ecartVoulu = 0; }
  }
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
      // Les autres disparaissent une fois tout entiers sous le tunnel ou derrière le péage.
      if (lane.at < cur.length + (isCalled(v) ? BEYOND : l + 2) && watchDistance(f.m, v.pos) < T.spawnMin + 10) break;
      gone(f.ctx, f.m, v);
      return;
    }
    lane.at -= cur.length;
    lane.id = next;
    if (cur.junction !== null) mem.depuis = cur.id;
    else { delete mem.accord; delete mem.ligne; }
    delete mem.depasse; delete mem.double;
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

const SHORT = 9, ROOMY = 0.7;
/** Toujours deux voies d'avance. */
function route(f: Flow, v: Vehicle): void {
  if (isCalled(v)) { keepRoute(f.ctx, v); return; }
  const heavy = VEHICLES[v.model].heavy, long = isLong(v.model);
  while (v.route.length < 2) {
    const last = f.lanes[v.route[v.route.length - 1] ?? v.lane!.id];
    let next = last.next.filter((id) => !(heavy ? f.net.trap : f.net.shut)[id]);
    if (!next.length) next = last.next.filter((id) => !heavy || f.lanes[id].heavy);
    if (!next.length) return;
    if (last.fast && last.stopAt !== null) {
      // Il reste sur l'autoroute, ou prend la sortie de temps en temps.
      const off = f.ctx.rng.chance(T.motorway.exitShare), some = next.filter((id) => !f.lanes[f.lanes[id].next[0]]?.fast === off);
      if (some.length) next = some;
    }
    if (last.stopAt !== null) {
      const straight = next.filter((id) => f.net.bend[id] < 0.3);
      if (long && straight.length) next = straight;
      // Entre deux croisements collés il ne tient qu'une voiture : on y tourne moins souvent, sinon chacun y perd un feu.
      const roomy = next.filter((id) => f.net.bend[id] < 0.3 || f.lanes[f.lanes[id].next[0]].length > SHORT);
      if (roomy.length && roomy.length < next.length && f.ctx.rng.chance(ROOMY)) next = roomy;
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
  const called = isCalled(v), siren = hasWay(v, now), scared = v.mode === 'fuite';
  // Une sirène derrière lui : il dégage le croisement, même au rouge.
  const pressed = mem.presse !== undefined && now < mem.presse, runsRed = scared || siren || pressed;
  const hurry = scared ? T.panic.speedMult : siren ? SIREN_SPEED : 1;
  const brake = spec.braking * f.grip * (scared || siren ? 0.7 : EASY_BRAKE);
  const fast = isFast(f, here), open = fast || f.net.country[here.id];
  const top = Math.min(fast ? Math.min(spec.maxSpeed * M.civil, specOf(v).maxSpeed * ROAD_KINDS.motorway) : spec.maxSpeed, f.net.pace[here.id] * hurry * (open && !called ? temper(v) : 1), mem.allure ?? Infinity);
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
  // Celui qui double n'est plus devant lui, ni celui qu'il double.
  const holds = (o: Vehicle) => (!siren || vm(o).range === undefined) && !(vm(o).double !== undefined && Math.abs(vm(o).ecart ?? 0) > ALONGSIDE)
    && !(mem.double === o.id && (Math.abs(mem.ecart ?? 0) > ALONGSIDE || rear(o) - lane.at > 4));
  let first: { o: Vehicle; gap: number } | null = null;
  for (let i = mine - 1; i >= 0; i--) if (holds(mates[i])) { first = { o: mates[i], gap: rear(mates[i]) - lane.at }; leader(mates[i], first.gap); break; }
  let done = here.length - lane.at, speedNext = 0;
  for (let i = 0; i < v.route.length && done < look + 10; i++) {
    const next = lanes[v.route[i]];
    speedNext = f.net.pace[next.id] * hurry;
    if (done > 0) want = Math.min(want, Math.sqrt(speedNext ** 2 + 2 * brake * done));
    if (called && mem.appel === 'route' && next.id === mem.voie && !v.route.slice(0, i).includes(next.id)) hold(Math.max(0, done + mem.halte!), 0, null);
    const list = siren ? f.on[next.id].filter(holds) : f.on[next.id];
    if (list.length) first ??= { o: list[list.length - 1], gap: done + rear(list[list.length - 1]) };
    if (list.length) { leader(list[list.length - 1], done + rear(list[list.length - 1])); break; }
    done += next.length;
  }

  if (called && mem.appel === 'route' && lane.id === mem.voie && mem.halte! > lane.at - 1.5) hold(Math.max(0, mem.halte! - lane.at), 0, null);

  // Celui qui vient de partir vers une autre rue a encore l'arrière ici.
  for (const id of f.net.turns[here.id]) {
    if (id !== v.route[0]) for (const o of f.on[id]) if (rear(o) < 4) leader(o, here.length - lane.at + rear(o));
  }

  // Échangeur : personne ne s'arrête, chacun laisse passer celui qui arrivera avant lui au bout de la voie d'insertion.
  const glides = here.stopAt !== null && v.route.length > 0 && f.net.glides[here.stopAt], turn = here.junction !== null ? here.id : v.route[0];
  if (glides && mem.accord === undefined && here.length - lane.at < look + T.motorway.mergeFrom) { mem.accord = turn; f.inside[turn].push(v); }
  if (turn !== undefined && f.net.joins[turn].length) want = Math.min(want, mergePace(f, v, turn, brake));

  if (here.junction !== null && !f.net.joins[here.id].length) { const room = giveRoom(f, v, here.id, lane.at); if (room < look) hold(Math.max(0, room), 0, 'croisement'); }

  // Croisement.
  const left = here.length - lane.at;
  if (here.stopAt !== null && v.route.length && !glides) {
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
      const heavy = VEHICLES[v.model].heavy, open = here.next.filter((id) => {
        if ((heavy ? f.net.trap : f.net.shut)[id]) return false;
        v.route = [id, lanes[id].next[0]];
        return exitFree(f, v, id);
      });
      v.route = open.length ? [turnFor(v.model, ctx.rng.pick(open))] : [];
      route(f, v);
    }
    // V4. Un véhicule appelé aussi, sans perdre son but. Un taxi attend d'abord que la rue se vide : le détour coûte plus cher.
    if (called && mem.accord === undefined && mem.ligne !== undefined && now - mem.ligne > REROUTE && (mem.taxi === undefined || (mem.attente ?? 0) > FARE_WAITS) && now >= (mem.prochainPlan ?? 0) && !exitFree(f, v, v.route[0])) {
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
      if ((mem.attente ?? 0) > (siren || pressed ? CALLED.walk : called ? CALLED.walkCalm : WALK_PATIENCE)) mem.franchit = now + CALLED.cross;
      if (now < (mem.franchit ?? 0)) { want = Math.min(want, CREEP * 1.5); continue; }
      if (crossing(f, w.walk, v, lanes[id], w.at, gap, now)) hold(Math.max(0, gap - T.crosswalk.stopBefore), 0, 'pieton');
    }
    base += lanes[id].length;
    if (base > look) break;
  }

  if (!scared && !siren && here.junction === null && (now * 20 + v.id) % CHANGE_EVERY < dt * 20) {
    if (fast && changeLane(f, v, top, first)) return;
    if (!called && f.net.country[here.id] && first && mem.depasse === undefined && first.o.lane?.id === here.id) overtake(f, v, top, first.o, first.gap);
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
  if (called && !plows(v, now)) want = Math.min(want, swerve(ctx, v, here, now < (mem.contourne ?? 0) || (mem.appel === 'route' && here.id === mem.voie && mem.halte! - lane.at < 20) ? [...f.things, ...f.people] : f.things, here.opposite === null ? [] : f.on[here.opposite], look));

  // Quelqu'un ou quelque chose sur la voie.
  const block = obstacle(f, v, look, mem.ecartVoulu ?? 0);
  const pushing = mem.pousse !== undefined && now < mem.pousse, laid = block !== null && mem.renfortA !== undefined && f.left.has(block.id) ? block : null;
  // Une voiture abandonnée, sans place à côté : il la pousse au pas.
  if (laid && ((mem.attente ?? 0) > PLOW.after || (plows(v, now) && laid.gap < PLOW.near))) mem.bouscule = now + PLOW.hold;
  const plowing = laid !== null && plows(v, now);
  if (plowing) want = Math.min(want, PLOW.pace);
  if (!pushing) delete mem.pousse;
  // Un homme à terre ne peut pas s'écarter : on ne lui roule pas dessus.
  if (block && !plowing && !(pushing && block.soft && unitIn(m, block.id)?.life !== 'a_terre')) hold(block.gap - (block.soft ? 1.2 : block.speed > 1 ? T.follow.gap * 0.6 : SWERVE), block.speed, block.soft ? 'pieton' : 'obstacle');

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

  // La barrière du péage : on s'arrête devant, puis on fait demi-tour comme devant un obstacle.
  if (!here.next.length && f.net.shut[here.id]) hold(Math.max(0, here.length - lane.at - TOLL_STOP), 0, 'obstacle');

  // V4. L'ambulance reste à l'écart des tirs, moteur tournant, une fois hors du croisement.
  if (mem.patiente && here.junction === null) want = 0;

  mem.vise = want < 0.15 ? 0 : want;
  mem.cause = cause;
  if (mem.patiente) { mem.attente = 0; return; }
  if (v.speed > ROLLING) delete mem.degagements;
  if (v.speed > CREEP || cause === 'feu') { mem.attente = 0; return; }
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
  const mem = vm(v), turn = v.route[0], siren = hasWay(v, now);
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
    // Retenu par quelqu'un qui traverse, il ne passerait pas : inutile de lui laisser son tour.
    if (o === v || !o.lane || !o.route.length) return false;
    const lane = f.lanes[o.lane.id], his = now - vm(o).ligne!;
    // Un long véhicule attend que toute la rue d'en face se vide : passé un moment, plus personne ne la remplit devant lui.
    if (o.route[1] === v.route[1] && his > PATIENCE && his > waited && f.on[lane.id][0] === o && isLong(o.model)) return true;
    if (vm(o).cause === 'pieton' || !f.net.clash[turn].includes(o.route[0])) return false;
    return his > waited + QUEUE_CLAIM && f.on[lane.id][0] === o && !isRed(f, lane, now, false) && exitFree(f, o, o.route[0]);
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
/** Secondes de marge entre deux véhicules qui passent au même endroit d'un croisement : je passe avant lui, ou après. */
const BEFORE = 1.2, AFTER = 0.5;
/** Temps pour faire `d` mètres en partant de `speed`, sans dépasser `top`. */
function timeFor(d: number, speed: number, top: number, gas: number): number {
  if (d <= 0) return 0;
  const now = Math.min(speed, top), run = (top * top - now * now) / (2 * gas);
  return run >= d ? (Math.sqrt(now * now + 2 * gas * d) - now) / gas : (top - now) / gas + (d - run) / top;
}
function canEnter(f: Flow, v: Vehicle, turn: number): boolean {
  const { l } = shapeOf(v.model), lane = v.lane!, left = f.lanes[lane.id].length - lane.at, gas = specOf(v).civil.acceleration * EASY_GAS, top = Math.min(f.net.pace[turn], specOf(v).civil.maxSpeed);
  for (const id of f.net.clash[turn]) for (const o of f.inside[id]) {
    if (o === v) continue;
    const [from, to, oFrom, oTo] = f.net.cut.get(turn * f.lanes.length + id)!, tail = tailOn(f, o, id);
    // Celui qui a déjà passé l'endroit où les deux voies se coupent ne gêne plus.
    if (tail >= oTo) continue;
    const his = specOf(o).civil, nose = tail + lengthOf(o), pull = his.acceleration * EASY_GAS, most = Math.min(f.net.pace[id], his.maxSpeed);
    // Il va plus vite que prévu, ou s'arrête : la marge de temps, puis `giveRoom`, s'en chargent.
    if (nose < oFrom && timeFor(left + to + l, v.speed, top, gas) + BEFORE < timeFor(oFrom - nose, o.speed, most, pull)) continue;
    if (o.speed > 2 && timeFor(oTo - tail, o.speed, o.speed, pull) + AFTER < timeFor(left + from, v.speed, top, gas)) continue;
    return false;
  }
  // Du même départ : celui d'avant doit avoir dégagé, même s'il tourne ailleurs.
  for (const id of f.net.turns[v.lane!.id]) {
    if (id !== turn && f.on[id].some((o) => rear(o) < 6)) return false;
  }
  return exitFree(f, v, turn);
}
/** Dans le croisement : distance jusqu'à l'endroit où il doit laisser passer quelqu'un d'autre, ou Infinity. */
function giveRoom(f: Flow, v: Vehicle, turn: number, at: number): number {
  let room = Infinity;
  for (const id of f.net.clash[turn]) for (const o of f.inside[id]) {
    if (o === v || !o.lane) continue;
    const [from, , oFrom, oTo] = f.net.cut.get(turn * f.lanes.length + id)!, tail = tailOn(f, o, id);
    if (at >= from - 0.3 || tail >= oTo) continue;
    const nose = tail + lengthOf(o);
    // Déjà sur place, ou il y sera avant.
    if (nose < oFrom - 0.3) {
      const mine = (from - at) / Math.max(1.5, v.speed), his = (oFrom - nose) / Math.max(1.5, o.speed);
      if (mine < his || (mine === his && v.id < o.id)) continue;
    }
    room = Math.min(room, from - at - 0.8);
  }
  return room;
}
const LONG_TAIL = 3.5, lengthOf = (o: Vehicle): number => shapeOf(o.model).l + (isLong(o.model) ? LONG_TAIL : 0);
/** Où en est l'arrière de `o` sur la voie de croisement `id` : avant elle, donc négatif, s'il a son accord et arrive ; au-delà de son bout s'il en sort. */
function tailOn(f: Flow, o: Vehicle, id: number): number {
  if (!o.lane) return Infinity;
  // L'arrière d'un bus coupe le virage : il lui faut quelques mètres de plus pour dégager.
  const back = nose(o) - lengthOf(o) - (vm(o).traine ?? 0);
  if (o.lane.id === id) return back;
  return vm(o).depuis === id ? f.lanes[id].length + back : back - f.lanes[o.lane.id].length;
}
/** Assez de place après le croisement pour ne pas s'y arrêter, en comptant tous ceux qui y vont déjà. */
function exitFree(f: Flow, v: Vehicle, turn: number): boolean {
  const exit = v.route[1], { l } = shapeOf(v.model);
  if (exit === undefined) return true;
  if (f.taken.has(exit)) return false;
  const siren = hasWay(v, f.ctx.state.time.now), list = siren ? f.on[exit].filter((o) => vm(o).range === undefined) : f.on[exit], last = list[list.length - 1], lane = f.lanes[exit];
  let need = l + T.follow.gap + 0.5, coming = 0;
  for (const id of f.net.ends[exit]) for (const o of f.inside[id]) {
    if (o === v || !o.lane || o.lane.id === exit) continue;
    need += shapeOf(o.model).l + T.follow.gap;
    coming++;
  }
  // Rue plus courte qu'une voiture et sa marge : une seule à la fois.
  if (last ? rear(last) + last.speed * 1.5 < need : coming && lane.stopAt !== null && lane.length < need - T.follow.gap) return false;
  // Un obstacle posé à la sortie bloquerait le croisement.
  for (const s of [2, 5]) {
    const p = pointAt(lane, Math.min(s, lane.length));
    if (f.things.some((o) => o.id !== v.id && Math.hypot(o.x - p.x, o.z - p.z) < o.r + 1 && !(vm(v).renfortA !== undefined && f.left.has(o.id)))) return false;
  }
  return true;
}

/** Celui qui traverse, ou va s'engager. `vx`, `vz` : son pas ; 0 s'il est arrêté là. `moves` : on sait où il va. `road` : déjà sur la chaussée. */
interface Walking { x: number; z: number; vx: number; vz: number; moves: boolean; road: boolean }
function walkingOn(f: Flow, walk: Crosswalk): Walking[] {
  const known = f.walks.get(walk), r = walk.rect, p = { x: 0, z: 0 }, list: Walking[] = [];
  if (known) return known;
  const inside = walk.angle ? (x: number, z: number, e: number) => { p.x = x; p.z = z; return onPlacement(walk, p, e); } : (x: number, z: number, e: number) => x > r.cx - e && z > r.cz - e && x < r.cx + r.w + e && z < r.cz + r.d + e;
  for (const u of f.m.units) if (u.life === 'actif' && u.vehicleId === null && inside(u.pos.x, u.pos.z, 0)) list.push({ x: u.pos.x, z: u.pos.z, vx: 0, vz: 0, moves: false, road: groundAt(f.ctx.map, u.pos.x, u.pos.z) === 'route' });
  const range = T.crosswalk.pedestrianRange;
  for (const w of f.ctx.state.crowd.walkers) {
    if (!inside(w.pos.x, w.pos.z, range)) continue;
    const here = inside(w.pos.x, w.pos.z, 0), moves = w.to !== null && w.speed > 0.1, d = moves ? Math.hypot(w.to!.x - w.pos.x, w.to!.z - w.pos.z) || 1 : 1;
    const vx = moves ? ((w.to!.x - w.pos.x) / d) : 0, vz = moves ? ((w.to!.z - w.pos.z) / d) : 0;
    if (here || (moves && inside(w.pos.x + vx * (range + 0.5), w.pos.z + vz * (range + 0.5), 0))) list.push({ x: w.pos.x, z: w.pos.z, vx: vx * w.speed, vz: vz * w.speed, moves, road: groundAt(f.ctx.map, w.pos.x, w.pos.z) === 'route' });
  }
  f.walks.set(walk, list);
  return list;
}
/** Marge de chaque côté de la caisse, allure de calcul au plus lent, et temps gardé avant et après son passage. */
const BERTH = 1, WALK_PACE = 3, WALK_SPARE = 0.7;
/** Quelqu'un sera sur le chemin de `v` quand il passera là, à `gap` mètres. Celui qui en est déjà sorti ne le retient plus. */
function crossing(f: Flow, walk: Crosswalk, v: Vehicle, lane: Lane, at: number, gap: number, now: number): boolean {
  const list = walkingOn(f, walk);
  if (!list.length) return false;
  const p = pointAt(lane, at), h = headingAt(lane, at), cos = Math.cos(h), sin = Math.sin(h), { w, l } = shapeOf(v.model), half = w / 2 + BERTH, pace = Math.max(WALK_PACE, v.speed);
  const from = Math.max(0, gap / pace - WALK_SPARE), to = (gap + l + 3) / pace + WALK_SPARE;
  // Vert pour les voitures : celui qui est encore sur le trottoir attend le rouge.
  const j = lane.stopAt === null ? null : f.ctx.map.roads.junctions[lane.stopAt], stays = j !== null && walk.phase !== undefined && lightAt(j, walk.phase, now) !== 'rouge';
  return list.some((o) => {
    if (!o.road && (stays || !o.moves)) return false;
    const side = (o.x - p.x) * cos - (o.z - p.z) * sin, drift = o.vx * cos - o.vz * sin;
    if (!o.moves) return Math.abs(side) < half + 0.5;
    const a = side + drift * from, b = side + drift * to;
    return Math.min(a, b) < half && Math.max(a, b) > -half;
  });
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
    // Un camion du port n'est pas pressé : à la ligne, il garde son tour. Un taxi aussi, et dans la file, avant de faire demi-tour.
    const queues = mem.port !== undefined ? cause === 'croisement' : mem.taxi !== undefined && wait < FARE_TURNS && (cause === 'croisement' || cause === 'file');
    if (wait > FREE.after && !queues && now >= (mem.demiTour ?? 0)
      // Une épave au milieu du croisement : un taxi en course finit par la contourner.
      && (f.lanes[v.lane!.id].junction === null || (mem.taxi === 'roule' && cause === 'obstacle' && wait > FARE_WAITS))) {
      mem.demiTour = now + FREE.retry;
      if (free(f, v)) return;
    }
    stuck(ctx, m, v, wait);
    return;
  }
  if (wait > GONE_AFTER && v.role === 'ambiant' && outOfSight(ctx, m, v.pos)) { gone(ctx, m, v); return; }
  // Fourgon, patrouille : ils prennent leur temps, sans rester là pour toujours.
  if (hasCrew(v) && wait < GONE_AFTER) return;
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
  if (v.mode === 'fuite' && wait > PASS_AFTER && !hasCrew(v)) { mem.abandon = true; return; }
  if (wait > PASS_AFTER && mem.depasse === undefined && pass(f, v, length)) return;
  if (wait > TURN_AFTER && now >= (mem.prochainPlan ?? 0)) {
    const step = (mem.degagements ?? 0) % 3;
    mem.prochainPlan = now + (step < 2 ? U.lightNext : TURN_RETRY / 2);
    if (f.lanes[v.lane!.id].junction === null) free(f, v, step); else leave(f, v);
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
  if (!to.fast && q.at > to.length - length - 2) return false;
  if (isCalled(v) && !leadsOn(f.ctx, v, to, q.at)) return false;
  if (f.on[to.id].some((o) => o.lane && nose(o) > q.at - length - Math.max(SLIP_BACK, o.speed * 2) && rear(o) < q.at + SLIP_AHEAD)) return false;
  for (let d = Math.max(0, q.at - length); d < Math.min(to.length, q.at + SLIP_AHEAD); d += 1) {
    const p = pointAt(to, d);
    if ([...f.things, ...f.people].some((o) => o.id !== v.id && !apart(o, v.pos) && Math.hypot(o.x - p.x, o.z - p.z) < o.r + w / 2 + (o.soft ? 0.6 : 0.1))) return false;
  }
  shift(f, v, to, q);
  return true;
}
/** Passe sur la voie voisine `to`, au même endroit : l'écart à combler se referme en roulant. */
function shift(f: Flow, v: Vehicle, to: Lane, q: { at: number; side: number }): void {
  const mem = vm(v), here = f.lanes[v.lane!.id];
  if (mem.accord !== undefined) { const list = f.inside[mem.accord], i = list.indexOf(v); if (i >= 0) list.splice(i, 1); delete mem.accord; }
  f.on[here.id].splice(f.on[here.id].indexOf(v), 1);
  v.lane = { id: to.id, at: Math.min(q.at, to.length - 0.01) };
  v.route = [];
  delete mem.ligne; delete mem.depuis;
  // Il y est déjà, décalé d'une voie : `advance` le rabat au milieu de la nouvelle.
  mem.ecart = (mem.ecart ?? 0) + q.side;
  mem.ecartVoulu = 0;
  mem.attente = 0;
  insert(f.on[to.id], v);
  route(f, v);
}

// --- Autoroute et campagne ------------------------------------------------------------------------

const M = T.motorway;
/** Décalé d'au moins ça, en mètres, il roule à côté et non plus derrière. */
const ALONGSIDE = 2;
/** Pas entre deux regards sur la voie d'à côté. */
const CHANGE_EVERY = 6;
const isFast = (f: Flow, l: Lane): boolean => l.fast === true || (l.junction !== null && f.lanes[l.next[0]]?.fast === true && f.net.ends[l.id].some((id) => f.lanes[id].fast));
/** Chacun son allure sur route dégagée : toujours la même pour un conducteur. */
function temper(v: Vehicle): number {
  const [least, most] = M.temper;
  return least + (most - least) * ((v.id * 0.6180339887) % 1);
}
/**
 * Allure pour laisser passer, au bout d'une voie d'insertion, celui qui y sera le premier. Les deux font le même calcul : l'un passe,
 * l'autre se cale derrière. `turn` : la voie de l'échangeur qu'il suit ou va suivre.
 */
function mergePace(f: Flow, v: Vehicle, turn: number, brake: number): number {
  const road = f.lanes[turn], mine = v.lane!.id === turn ? road.length - v.lane!.at : road.length + f.lanes[v.lane!.id].length - v.lane!.at;
  if (mine > road.length + M.mergeFrom) return Infinity;
  const ramp = (id: number) => (f.net.ends[id].some((e) => f.lanes[e].yields) ? M.mergeYield : 0), time = (d: number, o: Vehicle, id: number) => d / Math.max(6, o.speed) + ramp(id);
  const me = time(mine, v, turn);
  let pace = Infinity;
  for (const id of f.net.joins[turn]) {
    const other = f.lanes[id], [from] = f.net.cut.get(turn * f.lanes.length + id) ?? [road.length], free = mine - (road.length - from);
    const against = (o: Vehicle, his: number) => {
      const { l } = shapeOf(o.model), away = other.length - (f.net.cut.get(id * f.lanes.length + turn)?.[0] ?? other.length);
      if (his > other.length + M.mergeFrom) return;
      // Celui qui est déjà dans la partie commune passe d'abord, sinon celui qui y sera le plus tôt.
      const inside = his < away, me2 = free < 0;
      const first = inside && me2 ? his < mine : inside !== me2 ? inside : (time(his, o, id) - me || o.id - v.id) < 0;
      if (!first) return;
      const gap = mine - his - l - T.follow.gap - Math.max(0, v.speed * (T.follow.headway - 0.7)), wait = (his - away + l + T.follow.gap) / Math.max(3, o.speed);
      // Il arrive à la partie commune quand l'autre en a dégagé le début ; derrière lui, il le suit.
      const behind = gap > 0 ? Math.sqrt(o.speed ** 2 + 2 * brake * gap) : 0, timed = wait > 0 && free > 1 ? free / wait : 0;
      pace = Math.min(pace, Math.max(behind, timed, CREEP));
    };
    for (const o of f.on[id]) if (o !== v && o.lane) against(o, other.length - o.lane.at);
    for (const e of f.net.ends[id]) for (const o of f.on[e]) if (o !== v && o.lane && o.route[0] === id) against(o, other.length + f.lanes[e].length - o.lane.at);
  }
  return pace;
}
/** Place libre sur `lane` autour du point `at` : le premier devant, et le premier derrière, voies d'avant et d'après comprises. */
function around(f: Flow, v: Vehicle, lane: Lane, at: number): { ahead: number; pace: number; behind: number; chase: number } {
  const out = { ahead: Infinity, pace: Infinity, behind: Infinity, chase: 0 }, { l } = shapeOf(v.model);
  const see = (id: number, from: number) => {
    for (const o of f.on[id]) {
      if (o === v || !o.lane) continue;
      const tail = from + rear(o) - at, back = at - l - from - nose(o);
      if (from + nose(o) > at - l / 2) { if (tail < out.ahead) { out.ahead = tail; out.pace = o.speed; } } else if (back < out.behind) { out.behind = back; out.chase = o.speed; }
    }
  };
  see(lane.id, 0);
  for (const id of lane.next) { see(id, lane.length); for (const far of f.lanes[id].next) see(far, lane.length + f.lanes[id].length); }
  for (const id of f.net.ends[lane.id]) { see(id, -f.lanes[id].length); for (const far of f.net.ends[id]) see(far, -f.lanes[id].length - f.lanes[far].length); }
  return out;
}
/** Autoroute : il double par la gauche celui qui le retient, laisse la droite à qui s'insère, puis se rabat dès que la voie est libre. */
function changeLane(f: Flow, v: Vehicle, top: number, first: { o: Vehicle; gap: number } | null): boolean {
  const mem = vm(v), here = f.lanes[v.lane!.id], now = f.ctx.state.time.now, left = f.net.left[here.id], right = f.net.right[here.id];
  if (Math.abs(mem.ecart ?? 0) > 0.4 || now < (mem.file ?? 0) || mem.depuis !== undefined || mem.range !== undefined || v.speed < M.changeSpeed) return false;
  const called = isCalled(v), slow = first !== null && first.gap < v.speed * M.seeSlow && first.o.speed < top - M.slower;
  const joining = right === null && v.route.length > 0 && f.net.joins[v.route[0]].some((id) => f.net.ends[id].some((e) => f.lanes[e].yields && f.on[e].some((o) => f.lanes[e].length - nose(o) < M.mergeFrom)) || f.on[id].some((o) => f.net.ends[id].some((e) => f.lanes[e].yields) && o.lane));
  const go = (id: number, room: number): boolean => {
    const to = f.lanes[id], q = project(to, pointAt(here, v.lane!.at)), a = around(f, v, to, q.at);
    if (a.behind < T.follow.gap + 1 + Math.max(0, a.chase - v.speed) * M.changeTime || a.ahead < T.follow.gap + 1 + Math.max(0, v.speed - a.pace) * M.changeTime) return false;
    if (a.ahead < room && a.pace < top - M.slower / 2) return false;
    if (called && !leadsOn(f.ctx, v, to, q.at)) return false;
    for (let d = Math.max(0, q.at - 6); d < Math.min(to.length, q.at + 30); d += 2) {
      const p = pointAt(to, d);
      if (f.things.some((o) => o.id !== v.id && !apart(o, v.pos) && Math.hypot(o.x - p.x, o.z - p.z) < o.r + 1.2)) return false;
    }
    shift(f, v, to, q);
    mem.file = now + M.changeEvery;
    return true;
  };
  if (left !== null && !called && (slow || joining) && go(left, first ? first.gap + 8 : 0)) return true;
  return right !== null && !slow && go(right, v.speed * M.keepRight);
}
/** Petite route : il double un véhicule lent par la voie d'en face, si elle est droite et vide assez loin. */
function overtake(f: Flow, v: Vehicle, top: number, o: Vehicle, gap: number): void {
  const mem = vm(v), here = f.lanes[v.lane!.id], { l } = shapeOf(v.model), gain = top - o.speed, { at } = v.lane!;
  if (gain < T.country.slower || gap > T.country.close || o.speed < 1 || mem.range !== undefined || vm(o).double !== undefined) return;
  const need = gap + shapeOf(o.model).l + l + 5, time = need / gain + 1, end = at + top * time, other = f.lanes[here.opposite!];
  if (end > here.length - 3 || Math.abs(angleDelta(headingAt(here, at), headingAt(here, end))) > 0.35 || f.taken.has(other.id)) return;
  if (f.on[other.id].length || f.on[here.id].some((q) => q !== v && nose(q) > nose(o) && rear(q) < end + 8)) return;
  // Personne ne doit pouvoir arriver en face avant la fin.
  const reach = end - here.length + top * time + 20;
  for (const id of f.net.ends[other.id]) for (const e of [id, ...f.net.ends[id]]) if (f.on[e].some((q) => (e === id ? f.lanes[id].length : f.lanes[id].length + f.lanes[e].length) - nose(q) < reach)) return;
  const a = pointAt(here, at), b = pointAt(other, project(other, a).at), side = Math.hypot(a.x - b.x, a.z - b.z);
  for (let s = at; s < end; s += 2) {
    const p = pointAt(here, s), h = headingAt(here, s), x = p.x + Math.cos(h) * side, z = p.z - Math.sin(h) * side;
    if (f.things.some((d) => d.id !== v.id && Math.hypot(d.x - x, d.z - z) < d.r + 1.3) || f.people.some((d) => Math.hypot(d.x - x, d.z - z) < 2.5)) return;
  }
  f.taken.add(other.id);
  mem.double = o.id;
  mem.ecartVoulu = side;
  mem.depasse = end;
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
/** Un obstacle au milieu du croisement : il passe à côté, jusqu'à la rue où il allait, sinon une autre. */
function leave(f: Flow, v: Vehicle): void {
  const mem = vm(v), { l } = shapeOf(v.model), from = f.lanes[v.lane!.id].points[0];
  mem.degagements = (mem.degagements ?? 0) + 1;
  const exits = [...new Set([v.route[0], ...f.lanes.filter((o) => o.junction === f.lanes[v.lane!.id].junction && distance(o.points[0], from) < 0.1).map((o) => o.next[0])])].filter((id) => id !== undefined);
  const exit = f.lanes[exits[mem.degagements % exits.length]], targets: Target[] = [];
  for (let at = l / 2 + 0.5; at < Math.min(exit.length - l / 2, l + 14); at += 1.5) targets.push({ ...pointAt(exit, at), h: headingAt(exit, at) });
  if (targets.length && !f.on[exit.id].some((o) => rear(o) < l + 4)) steerTo(f, v, targets, exit.id, LIGHT.turn);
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
  delete mem.accord; delete mem.ligne; delete mem.depuis; delete mem.depasse; delete mem.double; delete mem.ecart; delete mem.ecartVoulu;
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
  for (const u of ctx.state.mission?.units ?? []) if (u.vehicleId === null && !isUpstairs(u.pos) && (u.life === 'actif' || u.life === 'a_terre')) add(u.pos, u.id);
  for (const w of ctx.state.crowd.walkers) add(w.pos, w.id);
  const f = { ctx, people } as unknown as Flow;
  // Resté longtemps au milieu d'un croisement : il cherche plus loin, et plus de rues.
  const late = (vm(v).attente ?? 0) > PUSH_AFTER, reach = U.regainReach * (late ? 2 : 1);
  const near = lanesAround(ctx.map, v.pos, reach).filter((o) => o.junction === null && (isCalled(v) || !heavy || o.heavy)).map((o) => ({ o, q: project(o, v.pos) }))
    .filter(({ o, q }) => q.gap < reach && !apart({ x: 0, z: 0, level: levelOn(ctx.map, o, pointAt(o, q.at)) }, v.pos)).sort((a, b) => Number(b.o.id === first) - Number(a.o.id === first) || a.q.gap - b.q.gap);
  // Une voie par essai, chacune son tour.
  const open = near.slice(0, late ? 6 : 2).filter(({ o, q }) => !isCalled(v) || leadsOn(ctx, v, o, q.at));
  if (!open.length) return false;
  const { o, q } = open[Math.floor(ctx.state.time.now / U.regainEvery) % open.length], targets: Target[] = [];
  for (let at = q.at - 6; at < q.at + 14; at += 1.5) if (at > l / 2 && at < o.length - l / 2 - 1) targets.push({ ...pointAt(o, at), h: headingAt(o, at) });
  return steerTo(f, v, targets, o.id, late ? LIGHT.turn : LIGHT.nodes);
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
  delete mem.rejoint; delete mem.vise; delete mem.accord; delete mem.ligne; delete mem.depuis; delete mem.depasse; delete mem.double;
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
    const { lanes } = ctx.map.roads;
    const f: Flow = {
      ctx, m: ctx.state.mission!, net: netOf(ctx.map), lanes, on: lists('seen', lanes.length), inside: [], waiting: [],
      things: [], left: new Set(), people: [], walks: new Map(), taken: new Set(), grip: 1, urgent: [], boss: null,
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
  loseCargo(ctx, v, 'laissee');
  const list = ctx.state.traffic.vehicles, i = list.indexOf(v);
  if (i >= 0) list.splice(i, 1);
  if (isParked(v)) ctx.state.traffic.gridVersion++;
}

// --- Apparition ---------------------------------------------------------------------------------------

/** Départs manqués de suite avant de renvoyer une patrouille par les rues, comme un véhicule appelé. */
const FAILED_STARTS = 2;
/** Un policier valide et à pied est venu dans cette voiture (`memo.voiture`, posé par `ai/drive.ts`), ou y remonte. */
const matesOut = (m: MissionState, v: Vehicle): boolean => m.units.some((u) => u.faction === 'police' && u.life === 'actif' && u.vehicleId === null
  && (u.ai?.memo.voiture === v.id || (u.order?.type === 'monter' && u.order.vehicle === v.id)));
/** Plus personne n'est recherché et la patrouille reste assise à l'arrêt : elle disparaît dès qu'on ne la voit plus. */
function idlePolice(ctx: SimContext, m: MissionState, v: Vehicle): boolean {
  const mem = vm(v), { state } = ctx;
  const idle = state.police.level === 0 && Math.abs(v.speed) < 0.1 && hasCrew(v) && v.id !== m.sortie!.vehicleId
    && v.seats.every((id) => id === null || unitIn(m, id)?.faction === 'police') && !state.city.events.some((e) => e.vehicleId === v.id);
  if (!idle) { delete mem.arret; return false; }
  mem.arret ??= state.time.now;
  // Un collègue sorti de cette voiture est encore dehors : on l'attend, sauf s'il ne revient vraiment pas.
  if (state.time.now - mem.arret < T.mateWait && matesOut(m, v)) return false;
  if ((mem.rates ?? 0) >= FAILED_STARTS) { sendHome(ctx, v); return false; }
  return state.time.now - mem.arret > POLICE_IDLE && (state.time.tick + v.id) % 20 === 0 && outOfSight(ctx, m, v.pos);
}
/** Part des tirages près d'un tunnel qui en font sortir une voiture. */
const GATE_SHARE = 0.25;
/** Le joueur et sa vitesse, en m/s. */
type Riding = { pos: Vec2; x: number; z: number } | null;
/** Vitesse du joueur vers ce point, en m/s : tout entière droit devant, une part sur les côtés et derrière. */
function reachOf(ride: Riding, p: Vec2): number {
  if (!ride || (!ride.x && !ride.z)) return 0;
  const speed = Math.hypot(ride.x, ride.z), d = distance(p, ride.pos) || 1;
  return Math.max(speed * M.aside, ((p.x - ride.pos.x) * ride.x + (p.z - ride.pos.z) * ride.z) / d);
}
/** Tient le nombre de véhicules visé dans le quartier, et retire ceux qui sont loin. */
export function stepPopulation(ctx: SimContext, m: MissionState): void {
  const { state, map, rng } = ctx, { traffic, time } = state, { country, shut, trap } = netOf(map);
  const events = state.city.events, centre = m.units.find((u) => u.faction === 'equipe' && u.life === 'actif');
  const car = centre && centre.vehicleId !== null ? traffic.vehicles.find((v) => v.id === centre.vehicleId) : undefined, ride: Riding = centre ? { pos: centre.pos, x: 0, z: 0 } : null;
  // En voiture, l'image recule et regarde devant : on fait naître et disparaître les autres d'autant plus loin.
  if (ride && car) { ride.x = Math.sin(car.heading) * car.speed; ride.z = Math.cos(car.heading) * car.speed; }
  let count = 0;
  for (const v of [...traffic.vehicles]) {
    // Un corps dans le coffre : la voiture attend là où il l'a laissée.
    const used = hasCrew(v) || isCalled(v) || vm(v).remorque !== undefined || v.id === m.sortie!.vehicleId || events.some((e) => e.vehicleId === v.id) || state.npc.bodies.some((b) => b.vehicleId === v.id) || (isKept(state, v) && v.mode !== 'epave');
    if (v.role === 'police' && idlePolice(ctx, m, v)) { gone(ctx, m, v); continue; }
    const far = !used && (time.tick + v.id) % FAR_STEPS === 0 && teamDistance(m, v.pos) > T.despawnDistance + reachOf(ride, v.pos) * M.ahead;
    if (far && (v.role === 'ambiant' ? !(v.mode === 'gare' && v.stolen) : v.role !== 'equipe' || v.mode === 'epave')) { gone(ctx, m, v); continue; }
    if (!used && v.role === 'ambiant' && v.mode === 'abandonne' && (time.tick + v.id) % 20 === 0
      && time.now - (vm(v).attente ?? 0) > TOWED_AFTER && outOfSight(ctx, m, v.pos)) { gone(ctx, m, v); continue; }
    if (v.role === 'ambiant' && !isParked(v)) count++;
  }
  if (!centre) return;
  const speed = ride ? Math.hypot(ride.x, ride.z) : 0, lead = { x: centre.pos.x + ride!.x * M.ahead / 2, z: centre.pos.z + ride!.z * M.ahead / 2 }, { list, weight, share } = lanesNear(map, lead, Math.ceil((T.spawnMax + speed * M.ahead / 2) / 20) * 20);
  const id = districtAt(map, centre.pos), target = Math.min(T.maxVehicles, Math.round(T.maxVehicles * (id === null ? T.outside : DISTRICTS[id].traffic) * trafficDensity(state) * share));
  // D'un coup au départ, puis un tous les quarts de seconde.
  const first = traffic.memo.peuple !== m.id;
  if (!first && time.tick % 5) return;
  traffic.memo.peuple = m.id;
  const heavyWeights = Object.fromEntries(Object.entries(VEHICLES).filter(([, d]) => d.trafficWeight > 0).map(([id, d]) => [id, d.trafficWeight])) as Record<VehicleId, number>;
  const lightWeights = Object.fromEntries(Object.entries(heavyWeights).filter(([id]) => !VEHICLES[id as VehicleId].heavy)) as Record<VehicleId, number>;
  for (let tries = first ? target * 8 : 6; tries > 0 && count < target; tries--) {
    // Seulement les rues d'ici : dans une grande ville, un tirage sur la carte entière ne tombe presque jamais assez près.
    let pick = rng.range(0, weight);
    const lane = list.find((l) => (pick -= l.length * (country[l.id] ? T.country.share : 1)) < 0);
    if (!lane || shut[lane.id]) continue;
    const model = rng.weighted(!trap[lane.id] ? heavyWeights : lightWeights), { l } = shapeOf(model);
    let at = rng.range(0, lane.length), p = pointAt(lane, at), d = teamDistance(m, p);
    const more = reachOf(ride, p);
    // Au bout d'une route, il sort du tunnel ou du péage, même sous nos yeux.
    const gate = lane.entry && d < T.spawnMin + more;
    if (gate && !rng.chance(GATE_SHARE)) continue;
    if (gate) { at = 0.5; p = pointAt(lane, at); d = teamDistance(m, p); if (d < 15) continue; }
    else if (d < T.spawnMin + more * M.ahead * 0.75 || d > T.spawnMax + more * M.ahead || at < l || at > lane.length - 3) continue;
    // Quelqu'un double sur cette voie : il compte sur la place.
    if (traffic.vehicles.some((o) => o.lane?.id === lane.opposite && Math.max(Math.abs(vm(o).ecartVoulu ?? 0), Math.abs(vm(o).ecart ?? 0)) > 0.8)) continue;
    const h = headingAt(lane, at);
    const pos: Vec2 = { x: p.x - (Math.sin(h) * l) / 2, z: p.z - (Math.cos(h) * l) / 2 }, level = levelOn(map, lane, pos);
    if (level) pos.level = level;
    if (!roomAt(ctx, m, model, pos, 5)) continue;
    const v = makeVehicle(ctx, model, pos, h, 'ambiant', 'circule');
    v.lane = { id: lane.id, at };
    v.speed = lane.speed * (lane.fast ? 0.9 : 0.7);
    traffic.vehicles.push(v);
    count++;
    if (!first) break;
  }
}
/** Personne ni aucun véhicule sur cette place. `margin` : distance en plus entre deux véhicules. */
export function roomAt(ctx: SimContext, m: MissionState | null, model: VehicleId, pos: Vec2, margin: number): boolean {
  const { l } = shapeOf(model), near = (u: { pos: Vec2 }, reach: number) => Math.abs(u.pos.x - pos.x) < reach && Math.abs(u.pos.z - pos.z) < reach && distance(u.pos, pos) < reach;
  for (const o of ctx.state.traffic.vehicles) if (!apart(o.pos, pos) && distance(o.pos, pos) < (l + shapeOf(o.model).l) / 2 + margin) return false;
  for (const p of m?.props ?? []) if (distance(rectCenter(p.rect), pos) < l / 2 + Math.max(p.rect.w, p.rect.d) / 2) return false;
  return !m?.units.some((u) => near(u, l / 2 + 0.5) && u.vehicleId === null && !isUpstairs(u.pos) && (u.life === 'actif' || u.life === 'a_terre'));
}
