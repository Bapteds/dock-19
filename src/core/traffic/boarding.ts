/** Monter, voler, descendre, vider. `combat/step.ts` appelle `execBoard` ; le reste se fait à bord. */
import { COMBAT, LOOT, TRAFFIC, VEHICLES } from '../../data';
import { followUp } from '../combat';
import { walkersNear } from '../crowd';
import { cellCenter, distance, isActive, isUpstairs, newId, parkedTint, rectCenter, toCell, turnOf } from '../query';
import {
  PLAYER_ID, VEHICLE_IDS,
  type Cell, type EntityId, type LootDrop, type MapDef, type MapObject, type MissionState, type RejectReason, type SimContext, type Unit, type Vec2,
  type Vehicle, type VehicleId,
} from '../types';
import { isWalkable, lineOfSight } from '../world';
import { bodyDistance, driverOf, fromLocal, hasCrew, isBought, isHired, isParked, isPushed, outOfOrder, shapeOf, toLocal, unitIn, vm, reachGap } from './common';
import { clearDrive } from './drive';

const B = TRAFFIC.board;

export const isVehicleId = (id: string): id is VehicleId => (VEHICLE_IDS as readonly string[]).includes(id);
export function parkedObject(map: MapDef, id: string): MapObject | null {
  const o = map.objects.find((x) => x.id === id);
  return o && isVehicleId(o.asset) ? o : null;
}

/** Véhicule visé par l'ordre, déjà créé ou pas. */
export function resolve(ctx: { state: SimContext['state']; map: MapDef }, ref: EntityId | string): { vehicle: Vehicle | null; object: MapObject | null } {
  const { vehicles, takenObjects } = ctx.state.traffic;
  if (typeof ref === 'number') return { vehicle: vehicles.find((v) => v.id === ref) ?? null, object: null };
  const vehicle = vehicles.find((v) => vm(v).objet === ref) ?? null;
  return { vehicle, object: vehicle || takenObjects.includes(ref) ? null : parkedObject(ctx.map, ref) };
}

/** La voiture garée de la carte devient un véhicule, à la même place. */
export function wake(ctx: SimContext, o: MapObject): Vehicle {
  const car = makeVehicle(ctx, o.asset as VehicleId, rectCenter(o.rect), turnOf(o), 'ambiant', 'gare');
  vm(car).objet = o.id;
  car.tint = parkedTint(o.id, TRAFFIC.tints);
  ctx.state.traffic.vehicles.push(car);
  ctx.state.traffic.takenObjects.push(o.id);
  ctx.state.traffic.gridVersion++;
  return car;
}
/** Plus aucun élan : arrêtée, montée, ou passée d'une façon de conduire à l'autre. */
export function still(v: Vehicle): void {
  const m = vm(v);
  v.speed = v.slip = v.spin = v.hold = 0;
  delete m.heurt;
  if (isPushed(v)) delete m.remorque;
}

/** Quelqu'un d'un autre camp, debout, est à bord. */
function heldBy(m: MissionState, v: Vehicle, u: Unit): boolean {
  if (isHired(v)) return true;
  return v.seats.some((id) => {
    const o = unitIn(m, id);
    // Le vendeur assis à côté pendant un essai ne tient pas la voiture : on descend et on remonte.
    return o !== null && isActive(o) && o.faction !== u.faction && o.memo.essai !== 'assis';
  });
}
/** Place réservée par ceux qui ont l'ordre de monter. */
function reserved(m: MissionState, u: Unit, ref: EntityId | string, vehicle: Vehicle | null): number {
  let n = 0;
  for (const o of m.units) {
    if (o === u || !isActive(o) || o.vehicleId !== null || o.order?.type !== 'monter') continue;
    const same = o.order.vehicle === ref || (vehicle && (o.order.vehicle === vehicle.id || o.order.vehicle === vm(vehicle).objet));
    if (same) n += o.carrying !== null ? 2 : 1;
  }
  return n;
}

export function checkBoard(ctx: SimContext, u: Unit, ref: EntityId | string): RejectReason | null {
  const m = ctx.state.mission;
  if (!m?.sortie) return 'pas_encore_disponible';
  const { vehicle, object } = resolve(ctx, ref);
  if (!vehicle && !object) return 'introuvable';
  if (isUpstairs(u.pos)) return 'hors_de_portee';
  if (vehicle) {
    if (outOfOrder(vehicle)) return 'vehicule_hors_service';
    if (u.vehicleId === vehicle.id) return 'inutile';
    if (heldBy(m, vehicle, u)) return 'vehicule_plein';
  }
  const seats = vehicle ? freeSeats(m, vehicle, u) : VEHICLES[object!.asset as VehicleId].seats;
  return seats - reserved(m, u, ref, vehicle) >= (u.carrying !== null ? 2 : 1) ? null : 'vehicule_plein';
}
/** Un corps d'un autre camp laisse sa place : on le sort. */
function freeSeats(m: MissionState, v: Vehicle, u: Unit): number {
  return v.seats.filter((id) => { const o = unitIn(m, id); return !o || (!isActive(o) && o.faction !== u.faction); }).length;
}

/** Devant chaque portière, du conducteur aux places arrière. */
export function doors(v: { pos: Vec2; heading: number; model: VehicleId }): Vec2[] {
  const { w, l } = shapeOf(v.model), side = w / 2 + 0.55;
  return [[0.12, 1], [0.12, -1], [-0.2, 1], [-0.2, -1], [-0.38, 1], [-0.38, -1]].map(([a, s]) => fromLocal(v, a * l, side * s));
}

function skillTime(u: Unit, time: number): number {
  return time / (1 + B.lockSkillPerLevel * u.stats.skills.debrouille);
}

export type BoardStep = { to: Vec2 } | 'attend' | { fail: RejectReason } | 'monte';
/**
 * Un pas de l'ordre `monter`. Rend où aller, ou ce qui se passe à la portière. `left` : temps restant de l'action en
 * cours, null si elle n'a pas commencé ; `start` la lance.
 */
export function execBoard(ctx: SimContext, m: MissionState, u: Unit, ref: EntityId | string, left: number | null, start: (time: number) => void): BoardStep {
  const { vehicle, object } = resolve(ctx, ref);
  if (vehicle && outOfOrder(vehicle)) return { fail: 'vehicule_hors_service' };
  if (!vehicle && !object) return { fail: 'introuvable' };
  if (vehicle && heldBy(m, vehicle, u)) return { fail: 'vehicule_plein' };
  // De l'étage au-dessus, la portière est tout près, mais il faut redescendre.
  if (isUpstairs(u.pos)) return { fail: 'hors_de_portee' };
  const body = vehicle ?? { pos: rectCenter(object!.rect), heading: turnOf(object!), model: object!.asset as VehicleId };
  const near = nearBody(body, u.pos);
  if (near > B.range || (vehicle && Math.abs(vehicle.speed) > TRAFFIC.drive.exitMaxSpeed)) {
    if (vehicle && Math.abs(vehicle.speed) > TRAFFIC.runOver.minSpeed && near > COMBAT.vision.range) return { fail: 'hors_de_portee' };
    if (near <= B.range) return 'attend';
    const free = doors(body).filter((p) => isWalkable(ctx.state, ctx.map, toCell(p)));
    const rank = driverSeatFree(vehicle) ? free[0] : null;
    const to = rank ?? free.sort((a, b) => distance(a, u.pos) - distance(b, u.pos))[0] ?? body.pos;
    return { to };
  }
  const civilian = vehicle && (vehicle.mode === 'circule' || vehicle.mode === 'fuite' || vm(vehicle).taxi === 'attend') && !hasCrew(vehicle);
  if (left === null) {
    if (civilian) start(B.carjackTime);
    else if (!vehicle || !(vm(vehicle).ouvert || hasCrew(vehicle))) {
      // Un seul homme force la serrure, les autres attendent.
      if (m.units.some((o) => o !== u && isActive(o) && o.memo.serrure === ref && o.memo.act === 'monte')) return 'attend';
      const time = skillTime(u, VEHICLES[body.model].lockTime);
      u.memo.serrure = ref;
      start(time);
      ctx.emit({ type: 'lock_forced', unitId: u.id, pos: { ...u.pos }, duration: time });
    } else start(B.time);
    return 'attend';
  }
  if (left > 0) return 'attend';
  const car = vehicle ?? wake(ctx, object!);
  u.memo.serrure = null;
  // Le joueur conduit toujours, sinon le plus débrouillard : s'il arrive, on lui laisse le volant.
  const better = car.seats[0] === null && m.units.some((o) => o !== u && isActive(o) && o.vehicleId === null && o.order?.type === 'monter'
    && (o.order.vehicle === ref || o.order.vehicle === car.id) && byWheel(o, u) < 0);
  board(ctx, m, car, u, civilian === true, better ? 1 : 0);
  return 'monte';
}
/** Ordre de préférence au volant : le personnage du joueur, puis le plus débrouillard. */
export const byWheel = (a: Unit, b: Unit): number =>
  Number(b.manId === PLAYER_ID) - Number(a.manId === PLAYER_ID) || b.stats.skills.debrouille - a.stats.skills.debrouille;
const nearBody = (b: { pos: Vec2; heading: number; model: VehicleId }, p: Vec2) => reachGap(b as Vehicle, p);
const driverSeatFree = (v: Vehicle | null) => !v || v.seats[0] === null;

/** Quelqu'un a vu le vol : passant ou témoin tout près, policier plus loin. */
export function witnessed(ctx: SimContext, m: MissionState, at: Vec2): boolean {
  for (const w of walkersNear(ctx, at, COMBAT.vision.range / 2)) if (lineOfSight(ctx.state, ctx.map, w.pos, at)) return true;
  return m.units.some((o) => isActive(o) && (o.faction === 'police' || o.faction === 'civil')
    && distance(o.pos, at) <= COMBAT.vision.range * (o.faction === 'police' ? 1 : 0.5) && lineOfSight(ctx.state, ctx.map, o.pos, at));
}

/** Met l'homme à bord, à la première place libre. Celui qu'il porte prend la suivante. */
function board(ctx: SimContext, m: MissionState, v: Vehicle, u: Unit, civilian: boolean, from: number): void {
  const team = u.faction === 'equipe';
  if (civilian) {
    ctx.emit({ type: 'driver_fled', vehicleId: v.id, pos: spotNear(ctx, m, v, 0) ?? { ...v.pos } });
    v.lane = null;
    v.route = [];
  }
  for (let i = 0; i < v.seats.length; i++) {
    const o = unitIn(m, v.seats[i]);
    if (o && !isActive(o) && o.faction !== u.faction) leave(ctx, m, v, o);
  }
  const first = !hasCrew(v);
  const stolen = first && !crewIds(v).includes(u.id) && v.role !== 'livraison' && v.role !== u.faction && !isBought(v);
  const seen = stolen && witnessed(ctx, m, v.pos);
  if (first) {
    if (stolen) v.stolen = true;
    if (seen && team) { v.wanted = true; v.disguised = false; }
    delete vm(v).taxi; delete vm(v).course;
    if (team && v.role !== 'livraison') v.role = 'equipe';
    else if (u.faction === 'gang' && v.role === 'ambiant') v.role = 'gang';
    vm(v).ouvert = true;
    still(v);
    clearDrive(v);
    // Il n'est plus un obstacle fixe.
    if (isParked(v)) ctx.state.traffic.gridVersion++;
    v.mode = 'conduit';
    v.input = { throttle: 0, steer: 0, brake: false };
  }
  const body = unitIn(m, u.carrying);
  seat(v, u, from);
  // Un de ses hommes tenait le volant : il lui rend la place.
  const wheel = unitIn(m, v.seats[0]);
  if (u.manId === PLAYER_ID && wheel !== u) {
    if (wheel?.order?.type === 'conduire') wheel.order = null;
    v.seats[v.seats.indexOf(u.id)] = v.seats[0];
    v.seats[0] = u.id;
    clearDrive(v);
  }
  const at = v.seats.indexOf(u.id);
  if (body) {
    u.carrying = null;
    body.carriedBy = null;
    seat(v, body, 1);
  }
  ctx.emit({ type: 'vehicle_boarded', vehicleId: v.id, unitId: u.id, seat: at, stolen, seen, pos: { ...v.pos } });
}
/** V4. Équipage d'un véhicule appelé, à bord ou pas. Celui qui change d'étage dans un immeuble en est toujours. */
export function crewOf({ state }: SimContext, m: MissionState, v: Vehicle): Unit[] {
  return crewIds(v).map((id) => unitIn(m, id) ?? state.homes.trips?.find((t) => t.unit.id === id)?.unit ?? null).filter((u): u is Unit => u !== null && u.life !== 'parti');
}
const crewIds = (v: Vehicle): EntityId[] => (vm(v).equipage ? vm(v).equipage!.split(',').map(Number) : []);
/** Assied sans rien vérifier. */
export function seat(v: Vehicle, u: Unit, from = 0): boolean {
  let i = from;
  while (i < v.seats.length && v.seats[i] !== null) i++;
  if (i >= v.seats.length) i = v.seats.indexOf(null);
  if (i < 0) return false;
  v.seats[i] = u.id;
  u.vehicleId = v.id;
  u.path = [];
  u.crouched = false;
  u.memo.moving = false;
  sit(v, u, i);
  return true;
}
/** Suit la voiture. */
export function sit(v: Vehicle, u: Unit, i: number): void {
  u.pos.x = v.pos.x;
  u.pos.z = v.pos.z;
  if (v.pos.level) u.pos.level = v.pos.level; else delete u.pos.level;
  u.heading = v.heading;
  if (u.life === 'actif') u.action = i === 0 ? 'conduit' : 'passager';
}

/** Le passager debout prend le volant si le conducteur ne peut plus. */
export function takeWheel(ctx: SimContext, v: Vehicle, u: Unit): boolean {
  const i = v.seats.indexOf(u.id);
  if (i === 0) return true;
  if (i < 0 || driverOf(ctx, v)) return false;
  v.seats[i] = v.seats[0];
  v.seats[0] = u.id;
  return true;
}

// --- Descendre --------------------------------------------------------------------------

/** Case libre à côté : sa portière d'abord, puis tout autour, sans passer un mur. `who` : quelqu'un de dehors, au plus près de lui et non d'une portière. */
export function spotNear(ctx: SimContext, m: MissionState, v: Vehicle, index: number, who: Unit | null = null): Vec2 | null {
  const list = doors(v);
  const own = who ? who.pos : list[Math.min(index, list.length - 1)];
  const { l, w } = shapeOf(v.model);
  const free = (p: Vec2) => isWalkable(ctx.state, ctx.map, toCell(p))
    && !m.units.some((o) => o !== who && o.vehicleId === null && (o.life === 'actif' || o.life === 'a_terre') && !isUpstairs(o.pos) && distance(o.pos, p) < COMBAT.move.separation)
    && !ctx.state.traffic.vehicles.some((o) => o !== v && Math.abs(o.pos.x - p.x) < 8 && Math.abs(o.pos.z - p.z) < 8 && bodyDistance(o, p) < 0.3);
  if (free(own)) return own;
  // Dehors, les cases sous la voiture qui vient de se garer ne sont pas un mur.
  const passes = (cell: Cell) => isWalkable(ctx.state, ctx.map, cell) || (who !== null && bodyDistance(v, cellCenter(cell)) === 0);
  // D'un pont, on descend au sol par le côté : la rampe, pleine, peut être large.
  const c = toCell(v.pos), up = !!v.pos.level, reach = Math.ceil(l / 2) + (up ? 10 : 3);
  let best: Vec2 | null = null, bestD = Infinity;
  for (let z = c.cz - reach; z <= c.cz + reach; z++) {
    for (let x = c.cx - reach; x <= c.cx + reach; x++) {
      const p = cellCenter({ cx: x, cz: z });
      const gap = bodyDistance(v, p), d = distance(p, own) + gap;
      if (gap < (who ? 0.01 : 0.35) || d >= bestD || !free(p)) continue;
      // En ligne droite depuis la carrosserie, tout doit être libre.
      const q = toLocal(v, p);
      const edge = fromLocal(v, Math.max(-l / 2, Math.min(l / 2, q.along)), Math.max(-w / 2, Math.min(w / 2, q.side)));
      let open = true;
      if (up) { best = p; bestD = d; continue; }
      for (let s = 0.3; s < gap && open; s += 0.3) open = passes(toCell({ x: edge.x + ((p.x - edge.x) * s) / gap, z: edge.z + ((p.z - edge.z) * s) / gap }));
      if (open) { best = p; bestD = d; }
    }
  }
  return best;
}

/** Le joueur descend de sa voiture, ou d'une volée : c'est la dernière. Ni un taxi, ni la camionnette d'un autre, ni une voiture à l'essai, ni une qui brûle. */
function noteLeft({ state }: SimContext, v: Vehicle, u: Unit): void {
  if (u.manId === PLAYER_ID && v.role === 'equipe' && !isHired(v) && !outOfOrder(v) && state.estate.testDrive?.vehicleId !== v.id) state.traffic.lastCar = { vehicleId: v.id, at: state.time.now };
}
/** Le pose à côté. Faux s'il n'y a aucune place : il reste à bord. */
export function leave(ctx: SimContext, m: MissionState, v: Vehicle, u: Unit): boolean {
  const i = v.seats.indexOf(u.id);
  const p = spotNear(ctx, m, v, Math.max(0, i));
  if (!p) return false;
  if (i >= 0) v.seats[i] = null;
  u.vehicleId = null;
  noteLeft(ctx, v, u);
  u.pos.x = p.x;
  u.pos.z = p.z;
  delete u.pos.level;
  u.targetId = null;
  if (u.life === 'actif') u.action = 'repos';
  ctx.emit({ type: 'vehicle_left', vehicleId: v.id, unitId: u.id, pos: { ...p } });
  return true;
}

/** Cet homme veut-il descendre ? Tout ordre à pied le demande. */
export function wantsOut(u: Unit): boolean {
  switch (u.order?.type) {
    case undefined: case 'conduire': case 'tirer': case 'supprimer': case 'attendre': return false;
    default: return true;
  }
}

/** À l'arrêt : descend, prend avec lui un blessé qui resterait seul, puis exécute son ordre. */
export function stepExits(ctx: SimContext, m: MissionState, v: Vehicle): void {
  if (Math.abs(v.speed) > TRAFFIC.drive.exitMaxSpeed) return;
  for (const id of [...v.seats]) {
    const u = unitIn(m, id);
    if (!u || !isActive(u) || !wantsOut(u) || !leave(ctx, m, v, u)) continue;
    if (!v.seats.some((s) => { const o = unitIn(m, s); return o !== null && isActive(o); })) {
      const body = v.seats.map((s) => unitIn(m, s)).find((o) => o !== null && o.life === 'a_terre' && o.faction === u.faction);
      if (body && u.carrying === null && leave(ctx, m, v, body)) {
        u.carrying = body.id;
        body.carriedBy = u.id;
        ctx.emit({ type: 'unit_picked_up', unitId: body.id, carrierId: u.id, pos: { ...body.pos } });
      }
    }
    followUp(ctx, m, u);
  }
}

/**
 * Sort d'une voiture arrêtée un homme à terre, depuis l'extérieur, et le pose sur une case libre à côté. Immédiat, sans
 * tirage. Même portée que pour monter. null si c'est fait, sinon la raison, sans rien changer. Pour `ai`.
 */
export function pullOut(ctx: SimContext, vehicleId: EntityId, unitId: EntityId, byUnitId: EntityId): RejectReason | null {
  const m = ctx.state.mission, v = ctx.state.traffic.vehicles.find((o) => o.id === vehicleId);
  const u = unitIn(m, unitId), by = unitIn(m, byUnitId);
  if (!m || !v || !u || !by || u.vehicleId !== v.id) return 'introuvable';
  if (u.life !== 'a_terre' || u.faction !== by.faction) return 'inutile';
  if (!isActive(by) || by.vehicleId !== null) return 'homme_indisponible';
  if (Math.abs(v.speed) > TRAFFIC.drive.exitMaxSpeed || isUpstairs(by.pos) || bodyDistance(v, by.pos) > B.range) return 'hors_de_portee';
  if (!leave(ctx, m, v, u)) return 'emplacement_occupe';
  // Vide, elle redevient un obstacle fixe : `stepTraffic` ne le fait que pour une voiture encore occupée.
  if (!hasCrew(v) && !isParked(v)) park(ctx, v, 'gare');
  return null;
}

/** Fait descendre tout le monde à côté, corps compris. La voiture reste sur place, vide. */
export function emptyVehicle(ctx: SimContext, v: Vehicle): void {
  const m = ctx.state.mission;
  for (let i = 0; i < v.seats.length; i++) {
    const u = unitIn(m, v.seats[i]);
    if (m && u && !leave(ctx, m, v, u)) {
      // Aucune case autour : il se retrouve dessous plutôt que perdu.
      u.vehicleId = null;
      delete u.pos.level;
      noteLeft(ctx, v, u);
      ctx.emit({ type: 'vehicle_left', vehicleId: v.id, unitId: u.id, pos: { ...u.pos } });
    }
    if (u?.order?.type === 'descendre' || u?.order?.type === 'conduire') u.order = null;
    v.seats[i] = null;
  }
  if (v.mode === 'conduit' || v.mode === 'circule' || v.mode === 'fuite') park(ctx, v, 'gare');
}

/** Moteur coupé : redevient un obstacle fixe. Personne ne reste dessous. */
export function park(ctx: SimContext, v: Vehicle, mode: 'gare' | 'abandonne'): void {
  clearDrive(v);
  v.mode = mode;
  still(v);
  v.steer = 0;
  v.braking = v.siren = false;
  v.lane = null;
  v.route = [];
  v.input = { throttle: 0, steer: 0, brake: false };
  ctx.state.traffic.gridVersion++;
  freeUnder(ctx, v);
}
export function freeUnder(ctx: SimContext, v: Vehicle): void {
  const m = ctx.state.mission;
  if (!m) return;
  for (const u of m.units) {
    if (u.vehicleId !== null || u.carriedBy !== null || u.life === 'parti' || isUpstairs(u.pos)) continue;
    if (distance(u.pos, v.pos) > shapeOf(v.model).l || bodyDistance(v, u.pos) > 1 || isWalkable(ctx.state, ctx.map, toCell(u.pos))) continue;
    const p = spotNear(ctx, m, v, 0, u);
    if (p) { u.pos.x = p.x; u.pos.z = p.z; }
  }
}

// --- Fabrication -------------------------------------------------------------------------

export function makeVehicle(ctx: SimContext, model: VehicleId, pos: Vec2, heading: number, role: Vehicle['role'], mode: Vehicle['mode']): Vehicle {
  const data = VEHICLES[model], { rng } = ctx;
  const trunk: LootDrop = { money: 0, materials: 0, items: [] };
  if (role === 'ambiant') {
    const { money, materials } = LOOT.sources.corps;
    trunk.money = Math.round(rng.range(money[0], money[1]));
    trunk.materials = Math.round(rng.range(materials[0], materials[1]));
  }
  return {
    id: newId(ctx.state), model, role, mode, pos: { ...pos }, heading, prevPos: { ...pos }, prevHeading: heading,
    speed: 0, steer: 0, slip: 0, spin: 0, hold: 0, braking: false, hp: data.hp, burnLeft: null, seats: new Array<number | null>(data.seats).fill(null),
    lane: null, route: [], goal: null, input: { throttle: 0, steer: 0, brake: false },
    stolen: false, wanted: false, disguised: false, hornUntil: 0, siren: false, trunk,
    tint: rng.int(0, TRAFFIC.tints - 1), memo: {},
  };
}
