/**
 * V6. Le taxi : appelé ou arrêté dans la rue, il attend, embarque derrière, roule jusqu'au lieu choisi et dépose. Propriétaire : dev-combat.
 * `nav/taxi.ts` décide et fait payer.
 *
 * C'est un véhicule appelé (`calls.ts`), sans personne dans `seats[0]` : son chauffeur est celui de toute la circulation. `memo.taxi` dit où il en est :
 * `vient` -> `attend` -> `roule` -> `arrive`, puis `depose` : il se range, fait descendre et s'en va. `perdu` : coincé, il a fait descendre sur place. Volé, il change de rôle et n'est plus un taxi.
 */
import { NAV, TRAFFIC } from '../../data';
import { angleDelta, civicOf, distance, isActive, isUpstairs, toCell } from '../query';
import { PLAYER_ID, type EntityId, type GameState, type Lane, type MissionState, type SimContext, type Unit, type Vec2, type Vehicle } from '../types';
import { getMap, isWalkable, nearestLane } from '../world';
import { isReached, nearestOpen } from '../world/settle';
import { leave, seat } from './boarding';
import {
  admits, arrive, clearBehind, dismissVehicle, drive, follow, jams, laneBeside, poseAt, sendVehicle, stopAt, stopsNear, straighten, tripTo, type Stop, type Trip,
} from './calls';
import { fromLocal, isCalled, outOfOrder, reachGap, shapeOf, toLocal, unitIn, vm } from './common';
import { isShut, onRails, pointAt, project } from './flow';
import { lightAt } from './lights';
import { onceSolid } from './plan';

export type TaxiStage = 'vient' | 'attend' | 'roule' | 'arrive';

const MODEL = 'taxi';
const X = TRAFFIC.taxi;
/** Trajet visé pour venir, en secondes, puis heure à laquelle il renonce. */
export const COMING = X.coming;
const LATE = X.late, GIVE_UP = X.giveUp;
/** Il s'arrête à tant de mètres du but, ou de la rue la plus proche du but. */
const NEAR = X.near, SPARE = X.spare;
/** Un mètre de trop dans la rue, faute de pouvoir se serrer à droite, vaut ce détour en secondes. */
const IN_THE_WAY = X.inTheWay, TUCKED = X.tucked;
/** Arrêté d'un geste : il cherche à tant de mètres au plus, tous les `STEP` mètres, après de quoi freiner, et sur tant de suites de rues. */
const { reach: HAIL_REACH, step: STEP, brake: BRAKE, ways: WAYS } = X.hail;
/** Serré d'autant, en mètres, les autres le doublent sans attendre longtemps. */
const ASIDE = X.aside;
/** Mètres laissés libres derrière lui après un croisement, et devant lui avant le suivant : la longueur d'un camion et un peu plus. */
const TRUCK_OUT = X.truckOut, TRUCK_IN = X.truckIn;
/** Pris sur place, il gêne : secondes avant d'avancer, moins si le feu est vert ; il va au pas, à tant de mètres si possible. */
const PATIENCE = X.patience, CREEP = X.creep, SHORT = X.short;
/** Gêné : arrêté à moins de `gap` mètres derrière lui. `line` : il est à la ligne du croisement. Un regard tous les `LOOK` pas. */
const BEHIND = X.behind, HALTED = X.halted, LOOK = X.look, IN_LANE = X.inLane;
/** Attente au plus avant de déboîter, entre deux essais pour se remettre droit, et essais avant de renoncer. */
const MERGE = X.merge, AGAIN = X.again, TRIES = X.tries, WEDGED = X.wedged;
/** On le renvoie en route : il s'arrête là où il est après ce temps, jamais sur une voie rapide ni sur un pont. */
const DROP_BY = X.dropBy;
/** Places dans l'ordre : l'arrière, côté trottoir d'abord, puis à côté du chauffeur. */
const CURB = 3, SEATS = [CURB, 2, 1];

const find = (state: GameState, id: EntityId): Vehicle | null => state.traffic.vehicles.find((v) => v.id === id) ?? null;
const aboard = (m: MissionState | null, v: Vehicle): Unit[] => v.seats.map((id) => unitIn(m, id)).filter((u): u is Unit => u !== null);
const calm = (lane: Lane): boolean => !lane.fast && !lane.level;

// --- Appeler, arrêter, lire ---------------------------------------------------------------

/** Un taxi vide entre hors de vue et se gare près de `at`. null : aucune voie libre. */
export function callTaxi(ctx: SimContext, at: Vec2): EntityId | null {
  const { state } = ctx, m = state.mission;
  if (!m?.sortie?.player || m.outcome || civicOf(state) !== null) return null;
  const stops = placesNear(ctx, at, null);
  if (!stops.length) return null;
  const { now } = state.time;
  return sendVehicle(ctx, m, { model: MODEL, role: 'contrat', to: { x: at.x, z: at.z }, from: null, siren: false, unitIds: [] }, stops, { taxi: 'vient', limite: now + LATE, butoir: now + GIVE_UP });
}
/** Le taxi le plus proche que `hailTaxi` acceptera, à `reach` mètres au plus : sans client, avec une place où se ranger. Pure. */
export function freeTaxiNear(state: GameState, at: Vec2, reach: number): EntityId | null {
  if (isUpstairs(at) || !walksAbout(state)) return null;
  const near = state.traffic.vehicles.filter((v) => v.model === MODEL && isFree(v) && !v.pos.level === !at.level).map((v) => ({ v, gap: reachGap(v, at) }))
    .filter((o) => o.gap <= reach).sort((a, b) => a.gap - b.gap);
  return near.find((o) => canPull(state, o.v))?.v.id ?? null;
}
/** Lue plusieurs fois par image : la réponse se garde tant que l'heure et les véhicules sont exactement les mêmes. */
let pulled: { state: GameState; mark: string; can: Map<EntityId, boolean> } | null = null;
function canPull(state: GameState, v: Vehicle): boolean {
  const { traffic, time } = state;
  let mark = `${time.tick} ${traffic.gridVersion}`;
  for (const o of traffic.vehicles) mark += ` ${o.id},${o.pos.x},${o.pos.z},${o.heading},${o.mode},${vm(o).voie},${vm(o).halte}`;
  if (pulled?.state !== state || pulled.mark !== mark) pulled = { state, mark, can: new Map() };
  let can = pulled.can.get(v.id);
  if (can === undefined) pulled.can.set(v.id, (can = onSpot(sight(state), v) || firstPlace(sight(state), v) !== null));
  return can;
}
/** Lire seulement : les recherches de place ne regardent que la partie et la ville. */
const sight = (state: GameState): SimContext => ({ state, map: getMap() }) as SimContext;
const walksAbout = ({ mission: m }: GameState): boolean => !!m?.sortie?.player && !m.outcome;
function isFree(v: Vehicle): boolean {
  const mem = vm(v);
  return v.mode === 'circule' && v.lane !== null && !outOfOrder(v) && mem.peur === undefined && mem.heurt === undefined && !mem.abandon && v.seats.every((id) => id === null)
    && (v.role === 'ambiant' || (isCalled(v) && mem.appel === 'repart'));
}
/** Celui-ci, libre et proche, se range et attend. */
export function hailTaxi(ctx: SimContext, vehicleId: EntityId): boolean {
  const { state } = ctx, v = find(state, vehicleId);
  if (!v || v.model !== MODEL || !isFree(v) || !walksAbout(state)) return false;
  const here = onSpot(ctx, v), trip = here ? null : firstPlace(ctx, v);
  if (!here && !trip) return false;
  // Arrêté au milieu d'un croisement : il y tient sa place tant qu'il ne gêne personne, puis va se ranger au pas.
  const holds = trip !== null && Math.abs(v.speed) <= TRAFFIC.drive.exitMaxSpeed && ctx.map.roads.lanes[v.lane!.id].junction !== null;
  const mem = vm(v), to = trip ? placeOf(ctx, trip.stop) : v.pos;
  v.role = 'contrat';
  delete mem.departA; delete mem.pretA; delete mem.serre; delete mem.range; delete mem.arretTaxi; delete mem.geneA;
  Object.assign(mem, { appel: 'route', taxi: here || holds ? 'attend' : 'vient', versX: to.x, versZ: to.z, sirene: false, ouvert: true });
  if (trip) {
    if (holds) mem.allure = 0; else mem.butoir = state.time.now + GIVE_UP;
    follow(v, trip);
    return true;
  }
  // Arrêté devant lui : il l'attend là, sur sa voie.
  v.speed = 0;
  mem.cote = 0;
  arrive(ctx, v);
  return true;
}
/** Arrêté dans une rue, dans l'axe de sa voie : il prend son client sur place. Jamais au milieu d'un croisement. */
const onSpot = (ctx: SimContext, v: Vehicle): boolean => Math.abs(v.speed) <= TRAFFIC.drive.exitMaxSpeed && ctx.map.roads.lanes[v.lane!.id].junction === null && laneBeside(ctx, v)?.id === v.lane!.id;
/** La première place à `SHORT` mètres, sinon la meilleure plus loin, et sur une voie rapide s'il n'y a rien d'autre. */
const firstPlace = (ctx: SimContext, v: Vehicle): Trip | null => pullOver(ctx, v, SHORT) ?? pullOver(ctx, v) ?? pullOver(ctx, v, HAIL_REACH, true);
const placeOf = (ctx: SimContext, s: Stop) => poseAt(ctx.map.roads.lanes[s.lane], s.at, 0, shapeOf(MODEL).l);

/** Quelqu'un est bloqué derrière lui, sur sa voie. */
function isBlocking(ctx: SimContext, v: Vehicle): boolean {
  const { l } = shapeOf(v.model);
  return ctx.state.traffic.vehicles.some((o) => {
    if (o === v || !onRails(o) || Math.abs(o.speed) > HALTED) return false;
    const p = toLocal(v, o.pos);
    return Math.abs(p.side) < BEHIND.side && p.along < 0 && -p.along < (l + shapeOf(o.model).l) / 2 + BEHIND.gap && Math.abs(angleDelta(v.heading, o.heading)) < 1;
  });
}
/** Dans un croisement : quelqu'un tout près attend son tour à cause de lui. */
const holdsUp = (ctx: SimContext, v: Vehicle): boolean => ctx.state.traffic.vehicles.some((o) => o !== v && onRails(o) && Math.abs(o.speed) <= HALTED && vm(o).cause === 'croisement' && distance(o.pos, v.pos) < BEHIND.cross);
/** Pris sur place, il gêne : il avance au pas jusqu'à la première place libre, et on peut encore y monter. */
function stepWaiting(ctx: SimContext, v: Vehicle): void {
  const mem = vm(v), { state: { time: { now, tick } }, map } = ctx;
  if ((onRails(v) && mem.allure !== 0) || mem.manoeuvre !== undefined || (tick + v.id) % LOOK) return;
  if (!isBlocking(ctx, v) && !(onRails(v) && holdsUp(ctx, v))) { delete mem.geneA; return; }
  mem.geneA ??= now;
  if (onRails(v)) { if (now - mem.geneA >= PATIENCE.green) { mem.allure = CREEP; delete mem.geneA; } return; }
  const lane = laneBeside(ctx, v), junction = lane && lane.stopAt !== null ? map.roads.junctions[lane.stopAt] : null;
  if (!lane) return;
  const at = project(lane, v.pos).at + shapeOf(v.model).l / 2, atLine = lane.length - at < BEHIND.line;
  const green = atLine && junction !== null && junction.control === 'feux' && lightAt(junction, lane.phase, now) === 'vert';
  if (now - mem.geneA < (green ? PATIENCE.green : PATIENCE.other)) return;
  // Il cherche depuis sa voie, sans la reprendre s'il n'a nulle part où aller.
  const ghost = { ...v, lane: { id: lane.id, at }, route: [], speed: 0 };
  const trip = firstPlace(ctx, ghost);
  mem.geneA = now;
  if (!trip || !drive(ctx, v, lane)) return;
  const to = placeOf(ctx, trip.stop);
  Object.assign(mem, { appel: 'route', versX: to.x, versZ: to.z, allure: CREEP });
  delete mem.geneA;
  follow(v, trip);
}
/**
 * Où il se range sans quitter sa route : la première place assez serrée devant lui, dans cette rue ou juste après le croisement ; sinon la moins gênante.
 * null : nulle part à `HAIL_REACH` mètres à vol d'oiseau. Le même calcul propose le taxi et l'arrête.
 */
function pullOver(ctx: SimContext, v: Vehicle, reach = HAIL_REACH, anywhere = false): Trip | null {
  const { lanes } = ctx.map.roads, filled = onceSolid(ctx), { l } = shapeOf(MODEL), here = v.lane!, from = pointAt(lanes[here.id], here.at);
  let rough: Trip | null = null;
  const look = (id: number, start: number, path: number[]): Trip | null => {
    const lane = lanes[id];
    if (lane.junction !== null || !(calm(lane) || (anywhere && !lane.level)) || isShut(ctx.map, id)) return null;
    for (let at = start; at < lane.length && distance(pointAt(lane, at), from) <= reach; at += STEP) {
      const stop = stopAt(ctx, MODEL, lane, at, v, filled);
      if (!stop || !lands(ctx, lane, stop)) continue;
      const tight = cramped(lane, stop);
      stop.cost = Math.max(0, TUCKED - stop.pull) * IN_THE_WAY + (tight ? IN_THE_WAY : 0);
      const trip = { lanes: path, stop, cost: stop.cost };
      if (stop.pull >= ASIDE && !tight) return trip;
      if (!rough || stop.cost < rough.cost) rough = trip;
    }
    return null;
  };
  const found = look(here.id, here.at + BRAKE + v.speed, []);
  if (found) return found;
  // Sa route d'abord, telle qu'il l'a déjà annoncée ; au-delà, les rues qui la suivent, les plus proches d'abord.
  const ways: number[][] = [[...v.route]];
  for (let k = 1; k <= v.route.length; k++) {
    const trip = look(v.route[k - 1], l + 1, v.route.slice(0, k));
    if (trip) return trip;
  }
  for (let n = 0; n < ways.length && n < WAYS; n++) {
    const last = lanes[ways[n][ways[n].length - 1] ?? here.id];
    if (distance(pointAt(last, last.length), from) > reach) continue;
    if (last.junction !== null) { for (const id of last.next) if (admits(ctx, lanes[id], MODEL)) ways.push([...ways[n], id]); continue; }
    for (const turn of last.next) {
      const exit = lanes[turn].next[0], way = [...ways[n], turn, exit];
      if (exit === undefined || !admits(ctx, lanes[exit], MODEL)) continue;
      const trip = look(exit, l + 1, way);
      if (trip) return trip;
      ways.push(way);
    }
  }
  return rough;
}
/** Où il en est. null : volé, détruit, coincé ou retiré. Pure. */
export function taxiStage(state: GameState, vehicleId: EntityId): TaxiStage | null {
  const v = find(state, vehicleId), stage = v && isCalled(v) && !outOfOrder(v) ? vm(v).taxi : undefined;
  // Descendu en route : la course n'est pas perdue, `nav` voit que le client n'est plus à bord.
  return stage === undefined || stage === 'perdu' ? null : stage === 'depose' ? 'roule' : stage;
}

// --- Où s'arrêter -----------------------------------------------------------------------------

const openTo = ({ state, map }: SimContext, p: Vec2): boolean => isWalkable(state, map, toCell(p)) && isReached(map, p);
/** Garé là, un camion ne peut ni sortir du croisement d'avant, ni le doubler et se rabattre avant celui d'après. */
const cramped = (lane: Lane, s: Stop): boolean => s.at - shapeOf(MODEL).l < TRUCK_OUT || lane.length - s.at < TRUCK_IN;
/** De là, on descend sur un sol libre. */
function lands(ctx: SimContext, lane: Lane, s: Stop): boolean {
  const p = poseAt(lane, s.at, -s.pull, shapeOf(MODEL).l), car = { pos: { x: p.x, z: p.z }, heading: p.h };
  return [-1, 1].some((side) => [1.7, 2.4, 3.1].some((d) => [-1, 0.5].some((k) => openTo(ctx, fromLocal(car, k, side * d)))));
}
/** Au bord d'une rue calme, bien serré, avec un trottoir où descendre. Le trajet vers `at` s'arrête à l'une de ces places. */
function placesNear(ctx: SimContext, at: Vec2, self: Vehicle | null): Stop[] {
  const { map } = ctx, most = Math.max(NEAR, (nearestLane(map, at)?.gap ?? 0) + SPARE);
  const fine = (lane: Lane, s: Stop) => lands(ctx, lane, s);
  const calmly = (lane: Lane) => calm(lane) && !isShut(map, lane.id), close = (list: Stop[]) => list.filter((s) => gapOf(ctx, s, at) <= most);
  const tidy = stopsNear(ctx, MODEL, at, self, calmly, (lane, s) => s.pull >= TUCKED && !cramped(lane, s) && fine(lane, s)), near = close(tidy);
  if (near.length) return near;
  // Rien de bien rangé tout près : la moins gênante des autres, sinon plus loin.
  const rough = stopsNear(ctx, MODEL, at, self, calmly, fine);
  for (const s of rough) s.cost += Math.max(0, TUCKED - s.pull) * IN_THE_WAY + (cramped(ctx.map.roads.lanes[s.lane], s) ? IN_THE_WAY : 0);
  const some = close(rough);
  return some.length ? some : tidy.length ? tidy : rough;
}
/** De cette place au but, en mètres. */
function gapOf(ctx: SimContext, s: Stop, at: Vec2): number {
  const p = poseAt(ctx.map.roads.lanes[s.lane], s.at, -s.pull, shapeOf(MODEL).l);
  return Math.hypot(p.x - at.x, p.z - at.z);
}
/** L'arrêt d'un taxi en course, choisi une fois pour toutes : les tracés de `calls` y ramènent. null : ce n'en est pas un. */
export function taxiStops(ctx: SimContext, v: Vehicle): Stop[] | null {
  const { taxi, arretTaxi, versX, versZ } = vm(v);
  if (taxi === undefined || versX === undefined) return null;
  if (arretTaxi === undefined) return placesNear(ctx, { x: versX, z: versZ! }, v);
  const [lane, at, pull] = arretTaxi.split(',').map(Number);
  return [{ lane, at, pull, cost: 0 }];
}

/** Les recherches d'un appel, à blanc, derrière l'écran de chargement : voir `rehearse`. */
export function rehearseTaxi(ctx: SimContext, at: Vec2): void { placesNear(ctx, at, null); }

// --- Rouler -----------------------------------------------------------------------------------

/** Assoit derrière, jamais au volant, puis roule jusqu'à `to`. Le trajet est tracé ici, une fois. false : personne n'est monté. */
export function rideTaxi(ctx: SimContext, vehicleId: EntityId, unitIds: readonly EntityId[], to: Vec2): boolean {
  const { state } = ctx, m = state.mission, v = find(state, vehicleId);
  if (!m || !v || taxiStage(state, vehicleId) !== 'attend') return false;
  const riders = unitIds.map((id) => unitIn(m, id)).filter((u): u is Unit => u !== null && isActive(u) && u.vehicleId === null && u.carrying === null && !isUpstairs(u.pos) && reachGap(v, u.pos) <= NAV.taxi.reach);
  // Le premier est celui qui paie : sans lui, personne ne part.
  if (!riders.length || riders[0].id !== unitIds[0]) return false;
  const moving = onRails(v) ? v.lane : null, lane = moving ? ctx.map.roads.lanes[moving.id] : laneBeside(ctx, v), stops = placesNear(ctx, to, v);
  const trip = moving ? tripTo(ctx, v.model, moving.id, moving.at, stops, vm(v).accord) : lane && tripFrom(ctx, v, lane, stops);
  if (lane ? !trip : !stops.length) return false;
  const mem = vm(v), free = SEATS.filter((i) => i < v.seats.length && v.seats[i] === null);
  for (const u of riders.slice(0, free.length)) {
    u.order = null;
    u.targetId = null;
    seat(v, u, free.shift());
    ctx.emit({ type: 'vehicle_boarded', vehicleId: v.id, unitId: u.id, seat: v.seats.indexOf(u.id), stolen: false, seen: false, pos: { ...v.pos } });
  }
  Object.assign(mem, { taxi: 'roule', versX: to.x, versZ: to.z, pretA: state.time.now, essais: 0 });
  delete mem.limite; delete mem.butoir; delete mem.course;
  delete mem.arretTaxi; delete mem.allure; delete mem.geneA;
  // Il roulait au pas : il continue, sur son nouveau trajet.
  if (moving && trip) { follow(v, trip); return true; }
  if (trip) { mem.arretTaxi = [trip.stop.lane, trip.stop.at, trip.stop.pull].join(','); mem.course = [lane!.id, ...trip.lanes].join(','); }
  return true;
}
const tripFrom = (ctx: SimContext, v: Vehicle, lane: Lane, stops: readonly Stop[]): Trip | null => tripTo(ctx, v.model, lane.id, project(lane, v.pos).at + shapeOf(v.model).l / 2, stops, undefined, null, jams(ctx));

/** Il quitte le bord dès que c'est libre. */
function depart(ctx: SimContext, v: Vehicle): void {
  const mem = vm(v), { now } = ctx.state.time, lane = laneBeside(ctx, v), waited = now - (mem.pretA ??= now);
  if (!lane) {
    // Arrêté de travers : il se remet droit, `flow` le rend à sa voie et le trajet se retrace.
    if (waited > WEDGED) { giveUp(ctx, v); return; }
    if (now < (mem.prochainPlan ?? 0)) return;
    mem.prochainPlan = now + AGAIN;
    if (straighten(ctx, v)) { mem.appel = 'route'; delete mem.voie; delete mem.pretA; delete mem.course; }
    return;
  }
  // Arrêté sur sa voie, il n'a personne à laisser passer.
  if (Math.abs(mem.cote ?? 0) > IN_LANE && !clearBehind(ctx, v, lane) && waited < MERGE) return;
  const [from, ...lanes] = (mem.course ?? '').split(',').map(Number), stops = taxiStops(ctx, v)!;
  const trip = mem.course !== undefined && from === lane.id ? { lanes, stop: stops[0], cost: 0 } : tripFrom(ctx, v, lane, stops);
  if (!trip || !drive(ctx, v, lane)) { if (waited > WEDGED) giveUp(ctx, v); return; }
  mem.appel = 'route';
  delete mem.course; delete mem.pretA;
  follow(v, trip);
}

/** Un pas, avant la circulation. Rend faux si le reste de `stepCalls` ne le concerne plus. */
export function stepTaxi(ctx: SimContext, m: MissionState, v: Vehicle): boolean {
  const mem = vm(v), { now, tick } = ctx.state.time;
  if (outOfOrder(v)) {
    // Il brûle : il s'arrête, et chacun saute dehors comme de n'importe quelle voiture.
    if (onRails(v)) { v.mode = 'conduit'; v.lane = null; v.route = []; }
    delete mem.taxi; delete mem.appel; delete mem.manoeuvre;
    return false;
  }
  if (mem.taxi === 'roule' || mem.taxi === 'arrive') {
    const riders = aboard(m, v), me = riders.find((u) => u.manId === PLAYER_ID);
    // Tous partis autrement, à l'hôpital par exemple.
    if (!riders.length) { endTaxi(ctx, v.id); return true; }
    if (me?.order?.type === 'descendre' && mem.taxi === 'roule') endTaxi(ctx, v.id);
    else if (mem.taxi === 'roule' && !onRails(v) && mem.manoeuvre === undefined) depart(ctx, v);
  } else if (mem.taxi === 'attend') stepWaiting(ctx, v);
  else if (mem.taxi === 'depose' && mem.appel === 'route' && v.lane && mem.departA !== undefined && now > mem.departA) {
    const lane = ctx.map.roads.lanes[v.lane.id];
    if (lane.junction === null && calm(lane) && (tick + v.id) % 4 === 0) arrive(ctx, v);
  }
  return true;
}

/** Appelé par `calls` une fois garé : au bout du trajet, ou là où il n'a pas pu aller plus loin. */
export function taxiArrived(ctx: SimContext, v: Vehicle): void {
  const mem = vm(v);
  if (mem.taxi === 'depose') { letOut(ctx, v); return; }
  if (mem.taxi !== 'vient' && mem.taxi !== 'roule') return;
  if (taxiStops(ctx, v)!.some((s) => gapOf(ctx, s, v.pos) <= SPARE)) { mem.taxi = mem.taxi === 'vient' ? 'attend' : 'arrive'; return; }
  // Bloqué en route : il essaie encore de repartir, avec son client.
  mem.essais = (mem.essais ?? 0) + 1;
  delete mem.pretA; delete mem.course;
  if (mem.taxi === 'vient' || mem.essais > TRIES) giveUp(ctx, v);
}
/** Coincé : on descend ici, et la course est perdue. */
function giveUp(ctx: SimContext, v: Vehicle): void {
  vm(v).taxi = 'perdu';
  letOut(ctx, v);
}

// --- Descendre ---------------------------------------------------------------------------------

/** Fait descendre tout le monde à l'arrêt, puis repart. En route, il se range d'abord. */
export function endTaxi(ctx: SimContext, vehicleId: EntityId): void {
  const v = find(ctx.state, vehicleId), mem = v && vm(v);
  if (!v || !mem || !isCalled(v) || mem.taxi === undefined || mem.taxi === 'depose' || mem.taxi === 'perdu') return;
  mem.taxi = 'depose';
  if (v.seats.every((id) => id === null) || (!onRails(v) && mem.manoeuvre === undefined)) { letOut(ctx, v); return; }
  mem.departA = ctx.state.time.now + DROP_BY;
  if (!v.lane) return;
  const trip = pullOver(ctx, v);
  if (trip) follow(v, trip);
}
/** À l'arrêt. Chacun sur une case libre d'où l'on va partout à pied : jamais dans un mur, dans l'eau ni dans une cour fermée. */
function letOut(ctx: SimContext, v: Vehicle): void {
  const { state, map } = ctx, m = state.mission!, open = (p: Vec2) => openTo(ctx, p);
  for (const u of aboard(m, v)) {
    if (u.order?.type === 'descendre') u.order = null;
    // Chacun à son tour par la portière du trottoir.
    if (v.seats[CURB] === null) { v.seats[v.seats.indexOf(u.id)] = null; v.seats[CURB] = u.id; }
    if (leave(ctx, m, v, u) && open(u.pos)) continue;
    const p = nearestOpen(map, v.pos, (x, z) => open({ x: x + 0.5, z: z + 0.5 })), i = v.seats.indexOf(u.id);
    u.pos.x = p.x; u.pos.z = p.z;
    delete u.pos.level;
    if (i < 0) continue;
    v.seats[i] = null;
    u.vehicleId = null;
    if (u.life === 'actif') u.action = 'repos';
    ctx.emit({ type: 'vehicle_left', vehicleId: v.id, unitId: u.id, pos: { ...p } });
  }
  dismissVehicle(ctx, v.id);
}
