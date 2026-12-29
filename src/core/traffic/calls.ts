/**
 * V4. Véhicules appelés : secours, dépanneuse, voiture d'une cible ou d'un tueur, filature. Propriétaire : dev-ia.
 * Appelé par `crime` et `contracts`.
 *
 * Il suit les voies comme la circulation (`flow.ts`), sur un trajet tracé d'avance. `memo.appel` dit où il en est :
 * `route` -> `sur_place` (garé, moteur coupé) -> `repart` -> retiré hors de vue. Tout est dans `Vehicle.memo` : une partie
 * rechargée au milieu continue. Volé, brûlé ou sans équipage, il n'est plus un appel : `callStatus` rend null.
 */
import { TRAFFIC, VEHICLES } from '../../data';
import { giveOrder } from '../combat';
import { angleDelta, civicOf, distance, isActive, isUpstairs, wayGap } from '../query';
import { PLAYER_ID, type EntityId, type GameState, type Lane, type MapDef, type MissionState, type SimContext, type Unit, type Vec2, type Vehicle, type VehicleId, type WayId } from '../types';
import { lineOfSight, lanesAround, nearestBase, nearestLane, startsNear, type BaseKind } from '../world';
import { levelOn } from '../world/deck';
import { crewOf, makeVehicle, park, seat, takeWheel } from './boarding';
import {
  addDiscs, groundAt, hasWay, isCalled, fromLocal, isKept, isParked, plainTurn, shapeOf, solid, touch, turnFor, unitIn, vm, type CallStage, type VehicleMemo, type Disc, type Pose3,
} from './common';
import { gone, headingAt, joinLane, onRails, pointAt, project, regain, roomAt, isShut, keepsRight, walksOn } from './flow';
import { onceSolid } from './plan';
import { portArrive, portStops } from './port';
import { backupStops, isBackup, isSought, sendBackup, stepBackup, stepSearch } from './backup';
import { COMING, stepTaxi, taxiArrived, taxiStops } from './taxi';

export interface VehicleCall {
  model: VehicleId;
  /** `gang` : renfort en voiture, voir `backup.ts`. */
  role: 'secours' | 'contrat' | 'gang';
  /** Où s'arrêter : au bord de la chaussée, au plus près. */
  to: Vec2;
  /** Voie par laquelle il entre en ville. null : la plus proche hors de vue. */
  from: WayId | null;
  siren: boolean;
  /** Unités déjà créées à asseoir à bord. */
  unitIds: EntityId[];
  /** Filature : il suit cette unité à distance, sans s'arrêter à `to`, jusqu'à `dismissVehicle`. Sans `follow`, une voiture `contrat` sans équipage envoyée à la place du joueur le suit. */
  follow?: EntityId;
  /** Renfort : garé entre ces deux durées, en secondes depuis l'appel. Trop tard, il s'arrête où il est. */
  arriveIn?: readonly [number, number];
  /** Renfort : jamais arrêté à moins de cette distance de l'équipe. */
  clear?: number;
}

// Réglages de structure, sans clé dans `src/data`.
/** Plus loin de l'équipe, personne ne le verrait : l'appelant compte les heures. */
const CALL_RANGE = 125;
/** Un mètre à pied pour l'équipage « coûte » ce temps de trajet, en secondes. */
const WALK_COST = 1.6;
/** Place gardée entre deux véhicules appelés : même côté, puis face à face. */
const SAME_SIDE = 4, OTHER_SIDE = 9;
/** Pire trajet admis, en secondes. Au-delà, hors de vue, il est avancé sur sa route. */
const LATE = 50, LATE_CALM = 45;
/** Au-delà, il se gare où il est, et l'équipage finit à pied : moins de 90 s, marche comprise. La dépanneuse, elle, doit atteindre l'épave. */
const LAST = 64, LAST_CALM = 82;
/** Un croisement se dégage encore pendant ce temps. */
const CROSS_FOR = 6;
/** Bloqué depuis ce temps : avancé s'il est hors de vue, sinon il s'arrête là et l'équipage finit à pied. */
const STUCK_HIDDEN = 8, STUCK_SEEN = 20;
/** Un taxi attend plus longtemps que la file avance. */
const STUCK_RIDE = TRAFFIC.taxi.stuckRide;
/** Retour de l'équipage : au-delà, ceux qui sont tout près ou hors de vue sont à bord, puis on part sans les autres. */
const BOARD_WAIT = 18, BOARD_LAST = 45;
/** Attente au plus pour laisser passer quelqu'un avant de déboîter. */
const MERGE_WAIT = 6;
/** Reparti, il est retiré à cette distance de l'équipe, sans vue sur lui. */
const VANISH = 62;
/** Parti depuis ce temps et toujours là, quoi qui le retienne : il disparaît dès que personne ne le voit. Jamais sous les yeux du joueur. */
const LEAVE_LAST = 40;
/** Il quitte les lieux sirène allumée sur cette distance. */
const LOUD_START = 25;
/** Coincé depuis ce temps, il la rallume. */
const LOUD_STUCK = 5;
/** Filature : bornes à l'arrêt, puis place cherchée. */
const TAIL = { near: 12, far: 36, min: 17, best: 23, max: 31, every: 1 };
/** Un demi-tour vaut ce détour en secondes ; temps laissé pour le réussir. */
const TURN_COST = 9, TURN_TIME = 8;
/** Épave emportée : portée, vitesse du treuil, attache derrière le camion. */
const TOW = { reach: 26, speed: 2.5, gap: 0.5, bed: 1.2, height: 0.98 };
const NARROW = 0.25;

/** Le joueur à terre regarde encore : un véhicule appelé ne se soucie pas de savoir si son homme est debout. */
export const watchers = (m: MissionState) => m.units.filter((u) => u.faction === 'equipe' && (u.life === 'actif' || u.life === 'a_terre' || u.manId === PLAYER_ID));
export function watchDistance(m: MissionState, p: Vec2): number {
  return watchers(m).reduce((best, u) => Math.min(best, distance(u.pos, p)), Infinity);
}
export function unseen(ctx: SimContext, m: MissionState, p: Vec2): boolean {
  const d = watchDistance(m, p);
  return d > TRAFFIC.spawnMin || (d > 30 && !watchers(m).some((u) => lineOfSight(ctx.state, ctx.map, u.pos, p)));
}

/** Sur un pont : le niveau vient de la voie, le point seul ne dit pas si l'on est dessous. */
export function liftOn(map: MapDef, lane: Lane, p: Vec2): Vec2 {
  const level = levelOn(map, lane, p);
  if (level) p.level = level;
  return p;
}

// --- Demander, lire ---------------------------------------------------------------------

/** Fait venir le véhicule par les rues. Rend `Vehicle.id`, ou null s'il ne peut pas exister (pas de sortie du personnage, trop loin). */
export function callVehicle(ctx: SimContext, call: VehicleCall): EntityId | null {
  const { state } = ctx, m = state.mission;
  if (!m?.sortie || m.outcome || civicOf(state) !== null || watchDistance(m, call.to) > CALL_RANGE) return null;
  if (call.arriveIn) return sendBackup(ctx, m, call, call.arriveIn, call.clear ?? 0);
  if (!m.sortie.player) return null;
  return sendVehicle(ctx, m, call, stopsNear(ctx, call.model, call.to, null));
}
/** Écart à la durée visée pour un taxi : arriver trop tôt gêne plus que quelques secondes de trop. */
const offBy = (gap: number): number => (gap < 0 ? -3 * gap : gap);
/** Le fait naître hors de vue et le met en route vers le meilleur de ces arrêts. `marks` : à ranger dans son `memo`. */
export function sendVehicle(ctx: SimContext, m: MissionState, call: VehicleCall, stops: readonly Stop[], marks: Partial<VehicleMemo> = {}): EntityId | null {
  const jam = jams(ctx);
  let best: { entry: Start; trip: Trip } | null = null, bestCost = Infinity;
  for (const entry of entriesFor(ctx, m, call)) {
    const trip = tripTo(ctx, call.model, entry.lane.id, entry.at, stops, undefined, null, jam);
    if (!trip) continue;
    // La voie demandée d'abord ; les autres seulement si elle est vue, prise ou sans issue.
    const cost = (marks.taxi ? offBy(trip.cost - trip.stop.cost - COMING) + trip.stop.cost : trip.cost) + (entry.asked ? 0 : 1000);
    if (cost < bestCost) { best = { entry, trip }; bestCost = cost; }
  }
  return best && launch(ctx, m, call, best.entry, best.trip, marks);
}
/** Le crée à ce départ, l'équipage à bord, en route sur ce trajet. `id` : numéro déjà donné. */
export function launch(ctx: SimContext, m: MissionState, call: VehicleCall, { lane, at }: Pick<Start, 'lane' | 'at'>, trip: Trip, marks: Partial<VehicleMemo>, id?: EntityId): EntityId {
  const { state } = ctx, { l } = shapeOf(call.model), h = headingAt(lane, at), nose = pointAt(lane, at), { now } = state.time;
  const v = makeVehicle(ctx, call.model, liftOn(ctx.map, lane, { x: nose.x - (Math.sin(h) * l) / 2, z: nose.z - (Math.cos(h) * l) / 2 }), h, call.role, 'circule');
  if (id !== undefined) v.id = id;
  v.lane = { id: lane.id, at };
  v.speed = lane.speed * 0.7;
  v.siren = call.siren;
  const mem = vm(v);
  Object.assign(mem, { appel: 'route', versX: call.to.x, versZ: call.to.z, sirene: call.siren, limite: now + (call.siren ? LATE : LATE_CALM), butoir: now + (call.siren ? LAST : LAST_CALM), ouvert: true, ...marks });
  // Une voiture de contrat sans équipage, envoyée sur le joueur lui-même, le suit.
  const me = call.role === 'contrat' && !call.unitIds.length && !marks.taxi ? m.units.find((u) => u.manId === PLAYER_ID && distance(u.pos, call.to) < 2) : undefined;
  const suit = call.follow ?? me?.id;
  if (suit !== undefined) mem.suit = suit;
  follow(v, trip);
  state.traffic.vehicles.push(v);
  const crew: EntityId[] = [];
  for (const id of call.unitIds) {
    const u = unitIn(m, id);
    if (!u || u.vehicleId !== null || !seat(v, u)) continue;
    u.order = null;
    crew.push(id);
  }
  if (crew.length) mem.equipage = crew.join(',');
  return v.id;
}

/** Les recherches de `callVehicle`, sans rien appeler : voir `rehearse`. */
export function rehearseCall(ctx: SimContext, model: VehicleId, to: Vec2): void {
  const m = ctx.state.mission;
  if (!m?.sortie) return;
  const stops = stopsNear(ctx, model, to, null), jam = jams(ctx);
  for (const entry of entriesFor(ctx, m, { model, to, from: null, role: 'secours', siren: true, unitIds: [] })) tripTo(ctx, model, entry.lane.id, entry.at, stops, undefined, null, jam);
}

/** Il repart par les rues et disparaît hors de vue. L'équipage encore dehors remonte d'abord. */
export function dismissVehicle(ctx: SimContext, vehicleId: EntityId): void {
  const v = ctx.state.traffic.vehicles.find((o) => o.id === vehicleId);
  if (!v || !isCalled(v) || vm(v).appel === 'repart') return;
  const mem = vm(v), driving = onRails(v);
  mem.appel = 'repart';
  mem.departA = ctx.state.time.now;
  delete mem.suit; delete mem.allure; delete mem.limite; delete mem.patiente; delete mem.fonce;
  if (driving) leaveTown(ctx, v);
}

/** Patrouille au calme qui ne parvient pas à partir seule : elle manœuvre jusqu'à sa voie, suit les rues et disparaît hors de vue. */
export function sendHome(ctx: SimContext, v: Vehicle): void {
  const mem = vm(v), crew = v.seats.map((id) => unitIn(ctx.state.mission, id)).filter((u): u is Unit => u !== null);
  for (const u of crew) u.order = null;
  delete mem.rates; delete mem.arret; delete mem.pretA; delete mem.prochainPlan;
  v.role = 'secours';
  Object.assign(mem, { appel: 'repart', sirene: false, ouvert: true, equipage: crew.map((u) => u.id).join(','), departA: ctx.state.time.now });
  park(ctx, v, 'gare');
}

/** Le fait attendre à l'écart, puis repartir. Ses heures limites reculent d'autant : `dt` secondes depuis le dernier appel. */
export function holdVehicle(state: GameState, vehicleId: EntityId | null, hold: boolean, dt: number): void {
  const v = state.traffic.vehicles.find((o) => o.id === vehicleId);
  if (!v || !isCalled(v)) return;
  const mem = vm(v);
  if (!hold || mem.appel !== 'route') { delete mem.patiente; return; }
  mem.patiente = true;
  if (mem.limite !== undefined) mem.limite += dt;
  if (mem.butoir !== undefined) mem.butoir += dt;
}

/** Où en est ce véhicule. null : retiré, volé, détruit, ou plus personne pour le conduire. */
export function callStatus(state: GameState, vehicleId: EntityId | null): CallStage | null {
  const v = vehicleId === null ? null : state.traffic.vehicles.find((o) => o.id === vehicleId);
  if (!v) return isSought(state, vehicleId) ? 'route' : null;
  return isCalled(v) ? vm(v).appel! : null;
}
/** Le lieu où on l'a appelé. */
export function callPlace(v: Vehicle): Vec2 | null {
  const { versX, versZ } = vm(v);
  return isCalled(v) && versX !== undefined && versZ !== undefined ? { x: versX, z: versZ } : null;
}

// --- Trajets ------------------------------------------------------------------------------

export interface Start { lane: Lane; at: number; asked: boolean }
export interface Stop { lane: number; at: number; pull: number; cost: number }
export interface Trip { lanes: number[]; stop: Stop; cost: number }

/** À quelle distance du lieu de l'appel naît un véhicule appelé, au moins et au plus, et combien de départs on compare. */
const NEAR = 45, FROM = 210, STARTS = 8;
/** D'où partent les secours de ce modèle : la même base que dans `crime/bases.ts`. */
const HOME: Partial<Record<VehicleId, BaseKind>> = { voiture_police: 'commissariat', ambulance: 'hopital', camion_pompiers: 'caserne', depanneuse: 'garage' };
/** Portes de la ville, ou rues des environs, hors de vue et libres. La voie demandée d'abord, et pour des secours celles du côté de leur base. */
function entriesFor(ctx: SimContext, m: MissionState, call: VehicleCall): Start[] {
  const { map } = ctx, { l } = shapeOf(call.model), way = map.ways.find((w) => w.id === call.from), list: (Start & { gap: number })[] = [];
  const near = startsNear(map, call.to, NEAR, FROM, VEHICLES[call.model].heavy), some = near.length ? near : startsNear(map, call.to, NEAR, 5000, VEHICLES[call.model].heavy);
  const eyes = watchers(m), kind = call.role === 'secours' ? HOME[call.model] : undefined, base = kind ? nearestBase(map, kind, call.to) : null;
  // La base elle-même est à portée : il peut en sortir, de sa vraie place.
  if (kind && base) some.push(...startsNear(map, call.to, NEAR, FROM, VEHICLES[call.model].heavy, [kind]).filter((s) => s.lane.id === base.gate.lane && s.gate));
  for (const { lane, gate, at: first } of some) {
    if (!admits(ctx, lane, call.model) || !keepsRight(map, lane.id) || isShut(map, lane.id)) continue;
    // De la place rendue vers le bout de la voie, sans sortir de la portée : une voie peut être longue, et finir loin de l'appel ou sur lui.
    for (let at = Math.max(l + 0.1, first); at < lane.length - 4; at += 5) {
      const p = liftOn(map, lane, pointAt(lane, at - l / 2)), away = distance(p, call.to);
      if (away < NEAR || (near.length && away > FROM)) continue;
      let gap = Infinity;
      for (const u of eyes) gap = Math.min(gap, distance(u.pos, p));
      if (gap < 45 || (gap <= TRAFFIC.spawnMin && eyes.some((u) => lineOfSight(ctx.state, ctx.map, u.pos, p))) || !roomAt(ctx, m, call.model, p, 1.5)) continue;
      // Depuis une rue des environs, assez loin pour qu'on l'entende venir.
      list.push({ lane, at, asked: !way || wayGap(way, lane.points[0]) < 1, gap: Math.abs(away - (gate ? NEAR : 130)) + (base ? (distance(base.pos, p) + away - distance(base.pos, call.to)) / 2 : 0) });
      break;
    }
  }
  return list.sort((a, b) => Number(b.asked) - Number(a.asked) || a.gap - b.gap).slice(0, STARTS);
}

/** Il passe si sa largeur laisse la place de se croiser. Dans un croisement, c'est la voie d'après qui compte. */
export function admits(ctx: SimContext, lane: Lane, model: VehicleId): boolean {
  if (lane.heavy || lane.junction !== null || lane.opposite === null) return true;
  if (between?.map !== ctx.map) between = { map: ctx.map, gap: new Float64Array(ctx.map.roads.lanes.length).fill(-1) };
  let gap = between.gap[lane.id];
  if (gap < 0) {
    const o = ctx.map.roads.lanes[lane.opposite];
    gap = between.gap[lane.id] = distance(pointAt(lane, lane.length / 2), pointAt(o, o.length / 2));
  }
  return shapeOf(model).w <= gap + NARROW;
}
/** Écart de chaque voie à celle d'en face. */
let between: { map: MapDef; gap: Float64Array } | null = null;

/** Une voie encombrée par une voiture arrêtée se double, mais coûte du temps. */
export function jams(ctx: SimContext): ReadonlyMap<number, number> {
  const jam = new Map<number, number>();
  for (const v of ctx.state.traffic.vehicles) {
    if (onRails(v)) continue;
    for (const lane of lanesAround(ctx.map, v.pos, 1.4)) if (lane.junction === null && project(lane, v.pos).gap < 1.4) jam.set(lane.id, (jam.get(lane.id) ?? 0) + 7);
  }
  return jam;
}
/** Tableaux de `spread`, réutilisés : lire le résultat avant d'en demander un autre. */
let cost = new Float64Array(0), prev = new Int32Array(0), done = new Uint8Array(0), heap = new Int32Array(1 << 12), size = 0;
function push(id: number): void {
  if (size === heap.length) { const more = new Int32Array(size * 2); more.set(heap); heap = more; }
  let i = size++;
  heap[i] = id;
  while (i > 0) {
    const up = (i - 1) >> 1;
    if (!(cost[heap[i]] < cost[heap[up]])) break;
    const h = heap[i]; heap[i] = heap[up]; heap[up] = h;
    i = up;
  }
}
function pop(): number {
  const top = heap[0], last = heap[--size];
  if (size) {
    heap[0] = last;
    for (let i = 0; ;) {
      let low = 2 * i + 1;
      if (low >= size) break;
      if (low + 1 < size && cost[heap[low + 1]] < cost[heap[low]]) low++;
      if (!(cost[heap[low]] < cost[heap[i]])) break;
      const h = heap[i]; heap[i] = heap[low]; heap[low] = h;
      i = low;
    }
  }
  return top;
}

/** Temps pour atteindre le début de chaque voie, dans `cost`, et par où, dans `prev`. `avoid` : personne à approcher, filature. `goals` : voie d'arrivée -> prix au-delà ; plus cher que `limit`, aucun but ne peut plus gagner. */
function spread(ctx: SimContext, model: VehicleId, from: number, at: number, first: number | undefined, avoid: Vec2 | null, goals: ReadonlyMap<number, number>, limit: number, jam: ReadonlyMap<number, number>): void {
  const { lanes } = ctx.map.roads, n = lanes.length;
  if (cost.length !== n) { cost = new Float64Array(n); prev = new Int32Array(n); done = new Uint8Array(n); }
  cost.fill(Infinity); prev.fill(-1); done.fill(0);
  size = 0;
  const shy = new Set(avoid ? lanesAround(ctx.map, avoid, TAIL.near).map((l) => l.id) : []);
  const start = lanes[from], left = (start.length - at) / start.speed;
  // Tas : la ville entière a des milliers de voies. On s'arrête quand le meilleur but est sûr.
  for (const id of start.next) if (first === undefined || id === plainTurn(first)) { cost[id] = left; prev[id] = from; push(id); }
  while (size) {
    const cur = pop();
    if (done[cur]) continue;
    done[cur] = 1;
    if (cost[cur] > limit + 1e-6) break;
    limit = Math.min(limit, cost[cur] + (goals.get(cur) ?? Infinity));
    const l = lanes[cur], c = cost[cur] + (l.length / l.speed + (l.junction !== null ? 1.5 : 0) + (jam.get(cur) ?? 0)
      + (avoid && shy.has(cur) && l.junction === null && project(l, avoid).gap < TAIL.near - 2 ? 12 : 0));
    for (const id of l.next) {
      if (done[id] || c >= cost[id] || !admits(ctx, lanes[id], model)) continue;
      cost[id] = c;
      prev[id] = cur;
      push(id);
    }
  }
}

/** Le meilleur de ces arrêts depuis là, trajet compris. */
export function tripTo(ctx: SimContext, model: VehicleId, from: number, at: number, stops: readonly Stop[], first?: number, avoid: Vec2 | null = null, jam = jams(ctx)): Trip | null {
  const { lanes } = ctx.map.roads;
  const goals = new Map<number, number>();
  let limit = Infinity;
  for (const s of stops) {
    goals.set(s.lane, Math.min(goals.get(s.lane) ?? Infinity, s.cost + s.at / lanes[s.lane].speed));
    if (s.lane === from && s.at > at + 6) limit = Math.min(limit, s.cost + (s.at - at) / lanes[from].speed);
  }
  spread(ctx, model, from, at, first, avoid, goals, limit, jam);
  let best: Stop | null = null, bestCost = Infinity;
  for (const s of stops) {
    // Devant lui sur la même voie, avec la place de freiner.
    const ahead = s.lane === from && s.at > at + 6;
    const c = s.cost + (ahead ? (s.at - at) / lanes[from].speed : cost[s.lane] + s.at / lanes[s.lane].speed);
    if (c < bestCost) { best = s; bestCost = c; }
  }
  if (!best) return null;
  const list: number[] = [];
  if (!(best.lane === from && best.at > at + 6)) {
    for (let id = best.lane; ; id = prev[id]) {
      list.unshift(id);
      if (prev[id] === from) break;
    }
  }
  return { lanes: list, stop: best, cost: bestCost };
}
export function follow(v: Vehicle, trip: Trip): void {
  const mem = vm(v);
  v.route = trip.lanes.map((id) => turnFor(v.model, id));
  mem.voie = trip.stop.lane;
  mem.halte = trip.stop.at;
  mem.cote = -trip.stop.pull;
  if (mem.taxi !== undefined) mem.arretTaxi = [trip.stop.lane, trip.stop.at, trip.stop.pull].join(',');
}

/** Tient le trajet : toujours deux voies d'avance, un nouveau tracé si l'arrêt n'est plus devant. Appelé par `flow`. */
export function keepRoute(ctx: SimContext, v: Vehicle): void {
  const mem = vm(v), { lanes } = ctx.map.roads, lane = v.lane!;
  const passed = lane.id === mem.voie && lane.at > mem.halte! + 1.5;
  if (mem.voie === undefined || (!v.route.includes(mem.voie) && (lane.id !== mem.voie || passed))) retrace(ctx, v);
  while (v.route.length < 2) {
    const last = lanes[v.route[v.route.length - 1] ?? lane.id];
    if (!last.next.length) return;
    v.route.push(turnFor(v.model, last.next.find((id) => admits(ctx, lanes[lanes[id].next[0] ?? id], v.model)) ?? last.next[0]));
  }
}
/** Trace de nouveau vers le même lieu, ou vers la sortie s'il s'en va. */
export function retrace(ctx: SimContext, v: Vehicle): void {
  const mem = vm(v);
  if (mem.appel === 'repart') { leaveTown(ctx, v); return; }
  const target = tailed(ctx, v), to = target ?? { x: mem.versX!, z: mem.versZ! };
  const stops = target ? tailStops(ctx, v, target) : portStops(ctx, v) ?? taxiStops(ctx, v) ?? backupStops(ctx, v) ?? stopsNear(ctx, v.model, to, v);
  const trip = tripTo(ctx, v.model, v.lane!.id, v.lane!.at, stops, mem.accord, target);
  if (trip) follow(v, trip);
}
/** Depuis cette voie, il peut encore atteindre son but, ou une sortie s'il s'en va. */
export function leadsOn(ctx: SimContext, v: Vehicle, lane: Lane, at: number): boolean {
  const mem = vm(v), target = tailed(ctx, v);
  const stops = mem.appel === 'repart' ? exitsFor(ctx, ctx.state.mission!, v.model) : target ? tailStops(ctx, v, target) : portStops(ctx, v) ?? taxiStops(ctx, v) ?? backupStops(ctx, v) ?? stopsNear(ctx, v.model, { x: mem.versX!, z: mem.versZ! }, v);
  return tripTo(ctx, v.model, lane.id, at, stops, undefined, target) !== null;
}
/** La rue prévue reste bouchée : il passe par une autre, si elle mène encore où il va. `free` : la sortie est libre. */
export function detour(ctx: SimContext, v: Vehicle, free: (turn: number, exit: number) => boolean): void {
  const m = ctx.state.mission!, mem = vm(v), { lanes } = ctx.map.roads, target = tailed(ctx, v);
  const stops = mem.appel === 'repart' ? exitsFor(ctx, m, v.model) : target ? tailStops(ctx, v, target) : portStops(ctx, v) ?? taxiStops(ctx, v) ?? backupStops(ctx, v) ?? stopsNear(ctx, v.model, { x: mem.versX!, z: mem.versZ! }, v);
  const jam = jams(ctx);
  let best: { turn: number; exit: number; trip: Trip } | null = null;
  for (const turn of lanes[v.lane!.id].next) {
    const exit = lanes[turn].next[0];
    if (turnFor(v.model, turn) === v.route[0] || exit === undefined || !admits(ctx, lanes[exit], v.model) || !free(turn, exit)) continue;
    const trip = tripTo(ctx, v.model, exit, 0, stops, undefined, target, jam);
    if (trip && (!best || trip.cost < best.trip.cost)) best = { turn, exit, trip };
  }
  if (!best) return;
  follow(v, best.trip);
  v.route = [turnFor(v.model, best.turn), best.exit, ...best.trip.lanes.map((id) => turnFor(v.model, id))];
}
/** Vers la sortie de la ville la plus rapide, loin des yeux de l'équipe. */
export function leaveTown(ctx: SimContext, v: Vehicle): void {
  const trip = tripTo(ctx, v.model, v.lane!.id, v.lane!.at, exitsFor(ctx, ctx.state.mission!, v.model), vm(v).accord);
  if (trip) follow(v, trip);
}
function exitsFor(ctx: SimContext, m: MissionState, model: VehicleId): Stop[] {
  const { lanes } = ctx.map.roads, exits: Stop[] = [];
  for (const lane of lanes) {
    if (lane.next.length || lane.junction !== null || isShut(ctx.map, lane.id) || !admits(ctx, lane, model)) continue;
    exits.push({ lane: lane.id, at: 9999, pull: 0, cost: watchDistance(m, lane.points[lane.points.length - 1]) < VANISH ? 60 : 0 });
  }
  return exits;
}

// --- S'arrêter au bord -----------------------------------------------------------------------

/** Pose de la voiture sur sa voie, le nez à `at`, décalée de `side` vers la gauche. */
export function poseAt(lane: Lane, at: number, side: number, l: number): Pose3 {
  const p = pointAt(lane, at), h = headingAt(lane, at);
  return { x: p.x + Math.cos(h) * side - (Math.sin(h) * l) / 2, z: p.z - Math.sin(h) * side - (Math.cos(h) * l) / 2, h };
}
const PULLS = [2.1, 1.7, 1.3, 1, 0.8, 0.6, 0.4, 0.2];
/** De combien il peut se serrer à droite ici, sans rien toucher ni monter vraiment sur le trottoir. */
export function pullRight(ctx: SimContext, model: VehicleId, lane: Lane, at: number, most = PULLS[0], filled: typeof solid = solid): number {
  const shape = shapeOf(model);
  for (const pull of PULLS) {
    if (pull > most) continue;
    if ([0, 2.5].every((back) => {
      const p = poseAt(lane, Math.max(shape.l, at - back), -pull, shape.l), edge = shape.w / 2 - 0.3;
      const ground = [-0.4, 0.4].every((k) => groundAt(ctx.map, p.x + Math.sin(p.h) * shape.l * k - Math.cos(p.h) * edge, p.z + Math.cos(p.h) * shape.l * k + Math.sin(p.h) * edge) === 'route');
      return ground && touch(ctx, p, shape, [], filled).depth <= 0.05;
    })) return pull;
  }
  return 0;
}

/** Peut-il s'arrêter là ? Ni sur un passage, ni contre un autre véhicule arrêté ou attendu. Rend l'arrêt, ou null. */
export function stopAt(ctx: SimContext, model: VehicleId, lane: Lane, at: number, self: Vehicle | null, filled: typeof solid): Stop | null {
  const { state, map } = ctx, { l } = shapeOf(model), { lanes } = map.roads;
  if (at < l + 0.8 || at > lane.length - (lane.stopAt !== null ? 2.2 : 1)) return null;
  for (const w of walksOn(map, lane.id)) if (at > w.at - 1 && at - l < w.at + 4) return null;
  const pose = poseAt(lane, at, 0, l), centre = { x: pose.x, z: pose.z };
  for (const o of state.traffic.vehicles) {
    if (o.id === self?.id) continue;
    const mem = vm(o), called = isCalled(o) && mem.appel === 'route' && mem.voie !== undefined;
    if (!called && onRails(o)) continue;
    const s = shapeOf(o.model), there = called ? poseAt(lanes[mem.voie!], mem.halte!, 0, s.l) : o.pos;
    const dx = there.x - centre.x, dz = there.z - centre.z;
    const along = Math.abs(dx * Math.sin(pose.h) + dz * Math.cos(pose.h)), side = dx * Math.cos(pose.h) - dz * Math.sin(pose.h);
    if (Math.abs(side) > 5.5 || side < -3.2) continue;
    if (along < (l + s.l) / 2 + (side < 1.5 ? SAME_SIDE : OTHER_SIDE)) return null;
  }
  return { lane: lane.id, at, pull: pullRight(ctx, model, lane, at, undefined, filled), cost: 0 };
}

/** Plus loin que la voie la plus proche, celles où chercher une place où s'arrêter, en mètres. */
const STOP_REACH = 90, PICKY = 9;
/** Un arrêt par voie proche, le plus près possible de `to`. `fits`, `accept` : voies et places admises, sinon toutes. */
export function stopsNear(ctx: SimContext, model: VehicleId, to: Vec2, self: Vehicle | null, fits?: (lane: Lane) => boolean, accept?: (lane: Lane, stop: Stop) => boolean): Stop[] {
  const { l } = shapeOf(model), near = lanesAround(ctx.map, to, (nearestLane(ctx.map, to)?.gap ?? 0) + STOP_REACH).filter((lane) => lane.junction === null && admits(ctx, lane, model) && (!fits || fits(lane)))
    .map((lane) => ({ lane, q: project(lane, to) })).sort((a, b) => a.q.gap - b.q.gap);
  const list: Stop[] = [], filled = onceSolid(ctx);
  for (const [rank, { lane, q }] of near.entries()) {
    // Exigeant, il refuse beaucoup de places : il regarde peu de rues.
    if (list.length >= 6 || (accept && rank >= PICKY)) break;
    // Quelqu'un sur la chaussée : on s'arrête avant lui, jamais dessus.
    const base = q.gap < 2.6 ? q.at - 4 : q.at + l / 2;
    for (let k = 0; k <= 40; k++) {
      const stop = stopAt(ctx, model, lane, base + (k % 2 ? 1 : -1) * Math.ceil(k / 2), self, filled);
      if (!stop || (accept && !accept(lane, stop))) continue;
      const p = poseAt(lane, stop.at, -stop.pull, l);
      stop.cost = distance(p as Vec2, to) * WALK_COST;
      list.push(stop);
      break;
    }
  }
  return list;
}

// --- Filature ----------------------------------------------------------------------------------

/** Où est celui qu'il suit, un peu en avance s'il roule. null : ne suit personne, ou il n'est plus là. */
function tailed(ctx: SimContext, v: Vehicle): Vec2 | null {
  const id = vm(v).suit, u = id === undefined ? null : unitIn(ctx.state.mission, id);
  if (!u || u.life === 'parti') return null;
  const car = u.vehicleId === null ? null : ctx.state.traffic.vehicles.find((o) => o.id === u.vehicleId);
  if (!car) return { ...u.pos };
  return { x: car.pos.x + Math.sin(car.heading) * car.speed * 2, z: car.pos.z + Math.cos(car.heading) * car.speed * 2 };
}
/** Places d'où on le voit sans être collé à lui. */
function tailStops(ctx: SimContext, v: Vehicle, target: Vec2): Stop[] {
  const { state, map } = ctx, { l } = shapeOf(v.model), list: Stop[] = [], filled = onceSolid(ctx);
  for (const lane of lanesAround(map, target, TAIL.max)) {
    if (lane.junction !== null || !admits(ctx, lane, v.model) || project(lane, target).gap > TAIL.max) continue;
    for (let at = l + 1; at < lane.length - 1; at += 5) {
      const p = poseAt(lane, at, 0, l) as Vec2, gap = distance(p, target);
      if (gap < TAIL.min || gap > TAIL.max) continue;
      const stop = stopAt(ctx, v.model, lane, at, v, filled);
      if (!stop) continue;
      stop.cost = Math.abs(gap - TAIL.best) * 0.4 + (lineOfSight(state, map, p, target) ? 0 : 6);
      list.push(stop);
    }
  }
  return list;
}
/** Il garde sa distance : se rapproche s'il le perd, s'éloigne si on vient vers lui. */
function stepTail(ctx: SimContext, m: MissionState, v: Vehicle): void {
  const mem = vm(v), { now } = ctx.state.time, target = tailed(ctx, v);
  if (!target) return;
  const gap = distance(v.pos, target);
  if (onRails(v)) {
    // Jamais dans son pare-chocs : il lève le pied s'il est devant.
    const u = unitIn(m, mem.suit!), car = u?.vehicleId ? ctx.state.traffic.vehicles.find((o) => o.id === u.vehicleId) : null;
    const front = Math.abs(angleDelta(v.heading, Math.atan2(target.x - v.pos.x, target.z - v.pos.z))) < Math.PI / 3;
    if (car && front && gap < TAIL.min) mem.allure = Math.max(0, Math.abs(car.speed) * 0.7 - 0.5);
    else delete mem.allure;
  }
  if (now < (mem.filA ?? 0)) return;
  mem.filA = now + TAIL.every;
  if (onRails(v)) {
    const { lanes } = ctx.map.roads, stop = distance(poseAt(lanes[mem.voie!], Math.min(mem.halte!, lanes[mem.voie!].length), 0, shapeOf(v.model).l) as Vec2, target);
    if (stop < TAIL.min - 2 || stop > TAIL.max + 2) retrace(ctx, v);
    if (gap > TAIL.far) turnIfShorter(ctx, v, target);
  } else if (mem.appel === 'sur_place' && (gap < TAIL.near || gap > TAIL.far)) {
    const lane = laneBeside(ctx, v);
    if (!lane && now >= (mem.prochainPlan ?? 0)) {
      mem.prochainPlan = now + TRAFFIC.unblock.unparkEvery;
      if (straighten(ctx, v)) { mem.appel = 'route'; return; }
    }
    const trip = lane && tripTo(ctx, v.model, lane.id, project(lane, v.pos).at + shapeOf(v.model).l / 2, tailStops(ctx, v, target), undefined, target);
    if (trip && clearBehind(ctx, v, lane) && drive(ctx, v, lane)) { mem.appel = 'route'; follow(v, trip); }
  }
}

/** Faire le tour du quartier le perdrait : demi-tour sur place quand c'est nettement plus court. `flow` le fait. */
function turnIfShorter(ctx: SimContext, v: Vehicle, target: Vec2): void {
  const mem = vm(v), { lanes } = ctx.map.roads, here = lanes[v.lane!.id];
  if (here.opposite === null || here.junction !== null || mem.accord !== undefined || (mem.demiA ?? 0) > ctx.state.time.now) return;
  const stops = tailStops(ctx, v, target), back = lanes[here.opposite];
  const on = tripTo(ctx, v.model, here.id, v.lane!.at, stops, undefined, target), other = tripTo(ctx, v.model, back.id, project(back, v.pos).at + 6, stops, undefined, target);
  if (other && (!on || other.cost + TURN_COST < on.cost)) mem.demiA = ctx.state.time.now + TURN_TIME;
}

// --- Un pas ------------------------------------------------------------------------------------

/** Avant `stepFlow` : arrivées tardives, retours à bord, départs, filatures, remorquage. */
export function stepCalls(ctx: SimContext, m: MissionState): void {
  stepSearch(ctx, m);
  for (const v of [...ctx.state.traffic.vehicles]) {
    const mem = vm(v);
    if (mem.tire !== undefined && !isCalled(v)) unhitch(ctx, v);
    if (!isCalled(v)) { if ((ctx.state.time.tick + v.id) % 20 === 0) clearAway(ctx, m, v); continue; }
    if (mem.taxi !== undefined && !stepTaxi(ctx, m, v)) continue;
    if (mem.equipage && !manned(ctx, m, v)) continue;
    if (isBackup(v) && mem.appel === 'route') { if (onRails(v)) stepBackup(ctx, m, v); continue; }
    if (mem.appel === 'repart' && ctx.state.time.now - mem.departA! > LEAVE_LAST && unseenCrew(ctx, m, v)) { vanish(ctx, m, v); continue; }
    if (onRails(v)) {
      v.siren = mem.sirene === true && (mem.appel === 'route' || (mem.attente ?? 0) > LOUD_STUCK || mem.degagements !== undefined || distance(v.pos, { x: mem.partX ?? v.pos.x, z: mem.partZ ?? v.pos.z }) < LOUD_START);
      if (mem.appel === 'repart' && watchDistance(m, v.pos) > VANISH && unseenConvoy(ctx, m, v)) { vanish(ctx, m, v); continue; }
      if (mem.appel === 'route' && mem.suit === undefined && ctx.state.time.now > mem.limite!) {
        mem.limite = ctx.state.time.now + 5;
        hop(ctx, m, v, true);
      }
      if (mem.appel === 'route' && mem.suit === undefined && mem.butoir !== undefined && ctx.state.time.now > mem.butoir
        && (ctx.map.roads.lanes[v.lane!.id].junction === null || ctx.state.time.now > mem.butoir + CROSS_FOR)) arrive(ctx, v);
    } else if (mem.appel === 'repart' && mem.manoeuvre === undefined) prepare(ctx, m, v);
    if (mem.suit !== undefined) stepTail(ctx, m, v);
  }
}

/** Resté sans personne pour le conduire : enlevé dès qu'on ne le voit plus. Volé, il a changé de rôle. */
function clearAway(ctx: SimContext, m: MissionState, v: Vehicle): void {
  if (isKept(ctx.state, v)) return;
  // Un renfort laisse sa voiture : elle sert à qui la prend, tant qu'on se bat là.
  if ((v.role !== 'secours' && v.role !== 'contrat' && !isBackup(v)) || (isBackup(v) && m.kind !== 'sortie') || v.mode === 'epave' || v.burnLeft !== null || v.seats.some((id) => id !== null)) return;
  if (watchDistance(m, v.pos) > VANISH && unseen(ctx, m, v.pos)) gone(ctx, m, v);
}
/** Le conducteur ne peut plus : un autre prend le volant. Personne : la voiture s'arrête là et ne sert plus à l'appel. */
function manned(ctx: SimContext, m: MissionState, v: Vehicle): boolean {
  const mem = vm(v), men = crewOf(ctx, m, v);
  if (!men.some(isActive)) { unhitch(ctx, v); abandon(ctx, v); return false; }
  if (!onRails(v)) return true;
  const driver = unitIn(m, v.seats[0]);
  if (driver && isActive(driver)) return true;
  const next = men.find((u) => isActive(u) && u.vehicleId === v.id);
  if (next && takeWheel(ctx, v, next)) return true;
  unhitch(ctx, v);
  abandon(ctx, v);
  delete mem.equipage;
  return false;
}
function abandon(ctx: SimContext, v: Vehicle): void {
  const mem = vm(v);
  if (onRails(v)) {
    v.mode = 'conduit';
    v.lane = null;
    v.route = [];
    // Sans personne à bord, rien ne l'arrêterait.
    if (v.seats.every((id) => id === null)) park(ctx, v, 'gare');
  }
  v.siren = false;
  delete mem.appel; delete mem.suit;
}

/** Appelé par `flow` quand il est au bout de son trajet, ou qu'il ne peut pas aller plus loin. */
export function arrive(ctx: SimContext, v: Vehicle): void {
  const mem = vm(v);
  if (mem.port !== undefined) { portArrive(ctx, v); return; }
  delete mem.accord; delete mem.ligne; delete mem.depuis; delete mem.vise; delete mem.limite; delete mem.butoir; delete mem.allure; delete mem.demiA; delete mem.fonce; delete mem.rejoint; delete mem.manoeuvre;
  if (v.lane) mem.voie = v.lane.id;
  mem.appel = 'sur_place';
  mem.arriveA = ctx.state.time.now;
  mem.attente = 0;
  park(ctx, v, 'gare');
  if (mem.taxi !== undefined) taxiArrived(ctx, v);
}

/** Manœuvre finie ou empêchée, de travers sur la chaussée. En route, il s'arrête là ; en partance, `prepare` le remet sur sa voie. */
export function halt(ctx: SimContext, v: Vehicle): void {
  if (vm(v).appel !== 'repart') { arrive(ctx, v); return; }
  delete vm(v).rejoint;
  park(ctx, v, 'gare');
}

/** Il s'en va : tout le monde à bord, l'épave accrochée, puis il déboîte dès que c'est libre. */
function prepare(ctx: SimContext, m: MissionState, v: Vehicle): void {
  const { state } = ctx, mem = vm(v), { now, tick } = state.time, waited = now - mem.departA!;
  const late = crewOf(ctx, m, v).filter((u) => isActive(u) && u.vehicleId !== v.id);
  if (late.length) {
    if ((tick + v.id) % 10 === 0) for (const u of late) if (!indoors(m, u)) callBack(ctx, m, v, u, waited);
    return;
  }
  const first = v.seats.map((id) => unitIn(m, id)).find((u) => u !== null && isActive(u));
  if (first) takeWheel(ctx, v, first);
  if (v.model === 'depanneuse' && !hitch(ctx, v)) return;
  const lane = laneBeside(ctx, v);
  mem.pretA ??= now;
  if (!lane) {
    if (unseenConvoy(ctx, m, v)) vanish(ctx, m, v);
    else if (now >= (mem.prochainPlan ?? 0)) {
      mem.prochainPlan = now + TRAFFIC.unblock.unparkEvery;
      straighten(ctx, v);
    }
    return;
  }
  if (!clearBehind(ctx, v, lane) && now - mem.pretA < MERGE_WAIT) return;
  if (drive(ctx, v, lane)) leaveTown(ctx, v);
}
/** Resté de travers, aucune voie dans son sens : il manœuvre pour en rejoindre une, puis `flow` l'y remet. */
export function straighten(ctx: SimContext, v: Vehicle): boolean {
  const { traffic } = ctx.state, { mode } = v;
  // Garé, il est dans la grille : il se gênerait lui-même.
  v.mode = 'circule';
  traffic.gridVersion++;
  if (regain(ctx, v)) { v.goal = null; vm(v).partX = v.pos.x; vm(v).partZ = v.pos.z; return true; }
  v.mode = mode;
  traffic.gridVersion++;
  return false;
}
/** Dans un immeuble, ou entre deux étages : on l'attend, `ai` le fera redescendre. */
const indoors = (m: MissionState, u: Unit): boolean => isUpstairs(u.pos) || !m.units.includes(u);
function callBack(ctx: SimContext, m: MissionState, v: Vehicle, u: Unit, waited: number): void {
  // Il se bat, va se battre ou arrête quelqu'un : on l'attend encore un peu.
  const arresting = u.ai?.memo.arrete === true, busy = arresting || u.ai?.mode === 'combat' || typeof u.ai?.memo.alerteA === 'number';
  if (waited > BOARD_WAIT && !busy && (distance(u.pos, v.pos) < shapeOf(v.model).l || unseen(ctx, m, u.pos))) {
    u.order = null;
    if (seat(v, u)) return;
  }
  const mem = vm(v), drop = () => { mem.equipage = mem.equipage!.split(',').filter((id) => Number(id) !== u.id).join(','); };
  // Renvoyé à pied par celui qui l'a créé, ou en fuite : il ne remontera pas.
  if (u.order?.type === 'fuir') {
    drop();
    if (!mem.equipage && v.seats.every((id) => id === null)) abandon(ctx, v);
    return;
  }
  if (waited > BOARD_LAST && arresting) {
    // On ne l'attend plus : il finit son arrestation et rentrera à pied. Sans personne, la voiture reste là, enlevée hors de vue.
    drop();
    if (!mem.equipage && v.seats.every((id) => id === null)) abandon(ctx, v);
    return;
  }
  if (waited > BOARD_LAST) {
    const exits = ctx.map.streetIds.flatMap((id) => ctx.map.streets[id].policeSpawns);
    drop();
    giveOrder(ctx, u.id, { type: 'fuir', to: { ...exits.reduce((a, b) => (distance(b, u.pos) < distance(a, u.pos) ? b : a)) } });
    return;
  }
  if (!busy && u.order?.type !== 'monter') giveOrder(ctx, u.id, { type: 'monter', vehicle: v.id });
}

/** Voie le long de laquelle il est garé. */
export function laneBeside(ctx: SimContext, v: Vehicle): Lane | null {
  const { l } = shapeOf(v.model);
  const nose = { x: v.pos.x + (Math.sin(v.heading) * l) / 2, z: v.pos.z + (Math.cos(v.heading) * l) / 2 };
  let best: Lane | null = null, bestGap = 6;
  for (const lane of lanesAround(ctx.map, nose, bestGap)) {
    if (lane.junction !== null) continue;
    const q = project(lane, nose);
    if (q.gap >= bestGap || Math.abs(angleDelta(v.heading, headingAt(lane, q.at))) > 1) continue;
    best = lane; bestGap = q.gap;
  }
  return best;
}
/** Personne n'arrive dans son dos. */
export function clearBehind(ctx: SimContext, v: Vehicle, lane: Lane): boolean {
  const { l } = shapeOf(v.model), at = project(lane, v.pos).at + l / 2;
  return !ctx.state.traffic.vehicles.some((o) => o !== v && onRails(o) && o.lane!.id === lane.id
    && o.lane!.at > at - l - 3 - o.speed * 1.6 && o.lane!.at - shapeOf(o.model).l < at + 1);
}
/** Moteur : il quitte le bord et reprend la voie. */
export function drive(ctx: SimContext, v: Vehicle, lane: Lane): boolean {
  const mem = vm(v), wasParked = isParked(v);
  mem.voie = lane.id; mem.halte = 9999;
  if (!joinLane(ctx, v, lane)) return false;
  v.mode = 'circule';
  v.speed = 0;
  v.goal = null;
  mem.partX = v.pos.x; mem.partZ = v.pos.z;
  if (wasParked) ctx.state.traffic.gridVersion++;
  return true;
}
/** Ni la voiture ni ceux de son équipage restés dehors ne sont en vue. */
function unseenCrew(ctx: SimContext, m: MissionState, v: Vehicle): boolean {
  return unseenConvoy(ctx, m, v) && crewOf(ctx, m, v).every((u) => u.vehicleId === v.id || !isActive(u) || (!indoors(m, u) && unseen(ctx, m, u.pos)));
}
const towedBy = ({ state }: SimContext, v: Vehicle): Vehicle | null => (vm(v).tire === undefined ? null : state.traffic.vehicles.find((o) => o.id === vm(v).tire) ?? null);
/** Personne ne le voit, ni l'épave qu'il traîne, d'un bout à l'autre. */
function unseenConvoy(ctx: SimContext, m: MissionState, v: Vehicle): boolean {
  if (!unseen(ctx, m, v.pos)) return false;
  const wreck = towedBy(ctx, v);
  return !wreck || [0, 0.5, -0.5].every((k) => unseen(ctx, m, { ...wreck.pos, ...fromLocal(wreck, k * shapeOf(wreck.model).l, 0) }));
}
function vanish(ctx: SimContext, m: MissionState, v: Vehicle): void {
  const wreck = towedBy(ctx, v);
  if (wreck) gone(ctx, m, wreck);
  gone(ctx, m, v);
}

// --- Bouchon -------------------------------------------------------------------------------------

/** Rien n'avance : hors de vue il est posé plus loin sur sa route, sinon il s'arrête là. Appelé par `flow`, avec l'attente. */
export function stuck(ctx: SimContext, m: MissionState, v: Vehicle, wait: number): void {
  const mem = vm(v);
  if (isBackup(v) && mem.appel === 'route') return;
  if (wait > STUCK_HIDDEN && ctx.state.time.now >= (mem.prochainPlan ?? 0)) {
    mem.prochainPlan = ctx.state.time.now + 2;
    if (hop(ctx, m, v, false)) return;
    // Il s'en allait et personne ne le voit : inutile d'attendre d'être loin.
    if (mem.appel === 'repart') { if (wait > STUCK_SEEN && unseenConvoy(ctx, m, v)) vanish(ctx, m, v); return; }
    const goal = tailed(ctx, v) ?? { x: mem.versX!, z: mem.versZ! };
    if ((ctx.map.roads.lanes[v.lane!.id].junction === null || (mem.taxi === 'roule' && wait > STUCK_RIDE)) && (wait > (mem.taxi !== undefined ? STUCK_RIDE : STUCK_SEEN) || (distance(v.pos, goal) < 25 && mem.suit === undefined))) arrive(ctx, v);
  }
}
/** Le pose là, sur cette voie, comme s'il venait d'y arriver. Son trajet est à redonner. */
export function moveTo(ctx: SimContext, v: Vehicle, lane: Lane, at: number): void {
  const mem = vm(v), p = poseAt(lane, at, 0, shapeOf(v.model).l);
  v.lane = { id: lane.id, at };
  v.route = [];
  v.pos = liftOn(ctx.map, lane, { x: p.x, z: p.z });
  v.heading = p.h;
  v.prevPos = { ...v.pos };
  v.prevHeading = p.h;
  delete mem.accord; delete mem.ligne; delete mem.depuis; delete mem.vise; delete mem.ecart; delete mem.ecartVoulu;
  mem.attente = 0;
  mem.sauts = (mem.sauts ?? 0) + 1;
}
/** `far` : au plus près de l'arrivée. Sinon juste après le bouchon. Jamais sous les yeux de l'équipe. */
function hop(ctx: SimContext, m: MissionState, v: Vehicle, far: boolean): boolean {
  if (!unseenConvoy(ctx, m, v)) return false;
  const mem = vm(v), { lanes } = ctx.map.roads, { l } = shapeOf(v.model);
  let found: { step: number; at: number } | null = null;
  const path = [v.lane!.id, ...v.route];
  for (let step = 0; step < path.length && (far || !found); step++) {
    const lane = lanes[path[step]];
    const end = lane.id === mem.voie ? Math.min(mem.halte! - 6, lane.length - 3) : lane.length - 3;
    for (let at = step ? l + 1 : v.lane!.at + 6; lane.junction === null && at < end; at += 4) {
      const p = liftOn(ctx.map, lane, poseAt(lane, at, 0, l) as Vec2);
      if (!unseen(ctx, m, p) || !roomAt(ctx, m, v.model, p, 2)) continue;
      found = { step, at };
      if (!far) break;
    }
    if (lane.id === mem.voie) break;
  }
  if (!found) return false;
  moveTo(ctx, v, lanes[path[found.step]], found.at);
  v.route = path.slice(found.step + 1);
  return true;
}

// --- Dépanneuse -------------------------------------------------------------------------------------

/**
 * Treuil : l'épave s'aligne derrière le camion, puis monte sur le plateau. Vrai quand il n'y a plus rien à attendre.
 * La position et l'angle de l'épave sont ceux du plateau. `Vehicle` n'a pas de hauteur : elle est dans `memo.hauteur`, en
 * mètres, sur l'épave, 0 au sol. `memo.remorque` y désigne le camion.
 */
function hitch(ctx: SimContext, v: Vehicle): boolean {
  const mem = vm(v), { vehicles } = ctx.state.traffic;
  if (mem.charge === true) return true;
  let wreck = vehicles.find((o) => o.id === mem.tire) ?? null;
  if (!wreck) {
    const to = { x: mem.versX!, z: mem.versZ! };
    for (const o of vehicles) {
      const ours = o.mode === 'epave' || (o.mode === 'abandonne' && o.role === 'ambiant');
      if (!ours || o.seats.some((id) => id !== null) || vm(o).remorque !== undefined || distance(o.pos, v.pos) > TOW.reach) continue;
      if (!wreck || distance(o.pos, to) < distance(wreck.pos, to)) wreck = o;
    }
    if (!wreck) { mem.charge = true; return true; }
    mem.tire = wreck.id;
    vm(wreck).remorque = v.id;
    // `world/geometry` ne compte plus l'épave comme un obstacle.
    ctx.state.traffic.gridVersion++;
  }
  const own = vm(wreck), step = TOW.speed * ctx.dt, start = groundBehind(v, wreck);
  if (own.hauteur === undefined) {
    const goal = bedPose(v, start), left = distance(wreck.pos, goal), k = left > step ? step / left : 1;
    wreck.heading += angleDelta(wreck.heading, goal.h) * k;
    wreck.pos = { x: wreck.pos.x + (goal.x - wreck.pos.x) * k, z: wreck.pos.z + (goal.z - wreck.pos.z) * k };
    if (k === 1) own.hauteur = 0;
    return false;
  }
  const back = Math.max(TOW.bed, distance(wreck.pos, v.pos) - step);
  own.hauteur = TOW.height * Math.min(1, (start - back) / (start - TOW.bed));
  setOn(v, wreck, back);
  if (back > TOW.bed) return false;
  mem.charge = true;
  mem.traine = Math.max(0, TOW.bed + (shapeOf(wreck.model).l - shapeOf(v.model).l) / 2);
  return true;
}
const groundBehind = (v: Vehicle, wreck: Vehicle) => (shapeOf(v.model).l + shapeOf(wreck.model).l) / 2 + TOW.gap;
const bedPose = (v: Vehicle, back: number) => ({ x: v.pos.x - Math.sin(v.heading) * back, z: v.pos.z - Math.cos(v.heading) * back, h: v.heading });
function setOn(v: Vehicle, wreck: Vehicle, back: number): void {
  const at = bedPose(v, back);
  wreck.pos = { x: at.x, z: at.z };
  wreck.heading = at.h;
}
/** En route, l'épave est sur le plateau. Appelé après le mouvement des véhicules, pour ne jamais être un pas derrière. */
export function stepTowed(ctx: SimContext): void {
  for (const v of ctx.state.traffic.vehicles) {
    const mem = vm(v);
    if (mem.tire === undefined || mem.charge !== true || !onRails(v)) continue;
    const wreck = ctx.state.traffic.vehicles.find((o) => o.id === mem.tire);
    if (!wreck) { delete mem.tire; delete mem.traine; continue; }
    setOn(v, wreck, TOW.bed);
  }
}
/** Camion volé ou détruit : l'épave redescend juste derrière. */
function unhitch(ctx: SimContext, v: Vehicle): void {
  const mem = vm(v), wreck = ctx.state.traffic.vehicles.find((o) => o.id === mem.tire);
  if (wreck) {
    if (vm(wreck).hauteur !== undefined) setOn(v, wreck, groundBehind(v, wreck));
    delete vm(wreck).remorque; delete vm(wreck).hauteur;
    ctx.state.traffic.gridVersion++;
  }
  delete mem.tire; delete mem.traine; delete mem.charge;
}

// --- Laisser passer -----------------------------------------------------------------------------------

/** Distance à laquelle on entend la sirène arriver, sur sa route et en face. */
const HEARD = 42;
/** Trop près du croisement : on le dégage au lieu de se ranger. */
const JUNCTION_GAP = 10;
/** Attente derrière des voitures rangées avant de les faire rouler devant, et pour combien de temps. */
const JAMMED = 2.5, LEAD_FOR = 9;
/** Un véhicule prioritaire approche de ce croisement. */
export interface Urgent { v: Vehicle; junction: number; lane: number; turn: number }

/** Les voitures devant une sirène se rangent, ou dégagent le croisement. Rend les croisements à laisser libres. */
export function clearWay(ctx: SimContext, on: readonly Vehicle[][]): Urgent[] {
  const list: Urgent[] = [], { lanes } = ctx.map.roads, { now } = ctx.state.time;
  for (const v of ctx.state.traffic.vehicles) {
    if (!hasWay(v, now) || !onRails(v)) continue;
    const here = lanes[v.lane!.id];
    if (here.stopAt !== null && v.route.length && here.length - v.lane!.at < 28) list.push({ v, junction: here.stopAt, lane: here.id, turn: v.route[0] });
    // Pas la place entre les files : ceux de devant roulent au lieu de se ranger, et lui ouvrent la route.
    const own = vm(v), full = (own.attente ?? 0) > JAMMED || own.degagements !== undefined;
    if (full) own.ouvreA = now + LEAD_FOR;
    const lead = now < (own.ouvreA ?? 0);
    // Celui qui tient le prochain croisement et n'avance pas le bloque pour tout le monde.
    const cross = full ? here.stopAt ?? here.junction : null;
    if (cross !== null) for (const o of ctx.state.traffic.vehicles) {
      if (o === v || !onRails(o) || vm(o).appel !== undefined) continue;
      const lane = lanes[o.lane!.id];
      if (lane.junction === cross || (lane.stopAt === cross && vm(o).accord !== undefined)) vm(o).presse = now + 1;
    }
    let done = -v.lane!.at;
    for (const id of [here.id, ...v.route]) {
      if (done > HEARD) break;
      const lane = lanes[id];
      if (lane.junction === null) {
        for (const o of on[id]) if (done + o.lane!.at > 0 && done + o.lane!.at < HEARD) {
          if (lead && vm(o).appel === undefined) { delete vm(o).range; vm(o).ecartVoulu = 0; vm(o).presse = now + 1; } else giveWay(ctx, o, lane, now, true);
        }
        if (lane.opposite !== null) for (const o of on[lane.opposite]) {
          const ahead = done + lane.length - o.lane!.at;
          if (ahead <= -8 || ahead >= HEARD) continue;
          // Rangé en face, il peut boucher l'écart qui reste : coincés, tous roulent.
          if (!lead) giveWay(ctx, o, lanes[lane.opposite], now, false);
          else if (vm(o).appel === undefined) { delete vm(o).range; vm(o).ecartVoulu = 0; }
        }
      } else for (const o of on[id]) if (done + o.lane!.at > 0 && vm(o).appel === undefined) vm(o).presse = now + 1;
      done += lane.length;
    }
  }
  return list;
}
function giveWay(ctx: SimContext, o: Vehicle, lane: Lane, now: number, ahead: boolean): void {
  const mem = vm(o), { l } = shapeOf(o.model), at = o.lane!.at;
  if (mem.appel !== undefined || mem.depasse !== undefined || o.role === 'police') return;
  if (lane.stopAt !== null && lane.length - at < JUNCTION_GAP) { if (ahead) mem.presse = now + 1; return; }
  // Tout juste sorti du croisement : il avance encore, pour ne pas en boucher la sortie.
  if (at < l + 8) return;
  if (mem.range === undefined) mem.cote = -pullRight(ctx, o.model, lane, Math.min(lane.length - 1, at + 4));
  mem.range = now + 1.2;
}

// --- Contourner ----------------------------------------------------------------------------------------

interface Item { along: number; side: number; r: number; closing: number }
const SIDES = [0, 1.2, 1.35, 1.5, 1.65, 1.8, 2.1, 2.4, 2.8, 3.2, 3.6, 4];
/** Attente avant de passer par le trottoir. */
const CURB_AFTER = 4;
const scratch: Disc[] = [];
/**
 * Un véhicule appelé passe à côté de ce qui est arrêté : entre deux files qui se rangent, ou par la voie d'en face si elle
 * est libre. Écrit `ecartVoulu` et rend l'allure qui lui laisse le temps de se décaler. Rues droites seulement.
 */
export function swerve(ctx: SimContext, v: Vehicle, lane: Lane, things: readonly Disc[], facing: readonly Vehicle[], look: number): number {
  const mem = vm(v), { w, l } = shapeOf(v.model), at = v.lane!.at, cur = mem.ecart ?? 0;
  const parking = lane.id === mem.voie && mem.appel === 'route' && mem.halte! - at < 9;
  if (lane.junction !== null || lane.opposite === null) return Infinity;
  const other = ctx.map.roads.lanes[lane.opposite], width = distance(pointAt(lane, lane.length / 2), pointAt(other, other.length / 2));
  const nose = pointAt(lane, at), h = headingAt(lane, at), sin = Math.sin(h), cos = Math.cos(h), reach = Math.min(26, look + 4);
  const items: Item[] = [];
  const add = (o: Disc, closing: number) => {
    if (o.id === v.id) return;
    const dx = o.x - nose.x, dz = o.z - nose.z, along = dx * sin + dz * cos, side = dx * cos - dz * sin;
    if (along > -l - o.r - 0.3 && along < 46 && Math.abs(side) < width + 3) items.push({ along, side, r: o.r, closing });
  };
  for (const o of things) if (Math.abs(o.x - nose.x) < 46 && Math.abs(o.z - nose.z) < 46) add(o, 1);
  for (const o of facing) {
    if (vm(o).range !== undefined) continue;
    scratch.length = 0;
    addDiscs(scratch, o);
    // En face, il vient vers nous : sa place compte pour la moitié du chemin.
    for (const d of scratch) add(d, 0.5);
  }
  const free = (s: number) => {
    let best = 99;
    for (const i of items) if (Math.abs(i.side - s) < w / 2 + i.r + 0.12) best = Math.min(best, i.along - i.r <= 0 ? 0 : (i.along - i.r) * i.closing);
    return best;
  };
  /** Rien à côté de la carrosserie sur le chemin du décalage. */
  const slides = (s: number) => items.every((i) => i.along - i.r > 0.4
    || Math.max(Math.min(cur, s) - i.side, i.side - Math.max(cur, s), 0) >= w / 2 + i.r + 0.06);
  const home = parking ? mem.cote ?? 0 : 0;
  let pick = cur;
  if (slides(home) && (parking || free(home) >= reach)) pick = home;
  else {
    const kept = mem.ecartVoulu ?? 0;
    // Coincé, il mord sur le trottoir s'il n'y a rien dessus.
    const right = (mem.attente ?? 0) > CURB_AFTER || kept < -0.05 ? pullRight(ctx, v.model, lane, Math.min(lane.length - 1, at + 4), 1.7) : 0;
    const wide = [...SIDES, ...PULLS.filter((p) => p <= right).reverse().map((p) => -p)].filter((s) => s <= width + 0.05 && slides(s)).map((s) => ({ s, room: free(s) }));
    const open = wide.find((c) => c.s === kept && c.room >= reach) ?? wide.find((c) => c.room >= reach);
    const most = open ?? wide.reduce<{ s: number; room: number } | null>((a, b) => (!a || b.room > a.room + 3 ? b : a), null);
    if (most && (open || most.room > free(cur) + 4)) pick = most.s;
  }
  mem.ecartVoulu = pick;
  const shift = Math.abs(pick - cur);
  return shift < 0.15 ? Infinity : Math.max(2, (2.4 * (free(cur) - 1)) / shift);
}

