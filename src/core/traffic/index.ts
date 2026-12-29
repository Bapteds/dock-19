/**
 * Circulation, conduite, dégâts des véhicules. Propriétaire : dev-combat.
 * Seul module à écrire dans `state.traffic`, dans `unit.vehicleId`, et dans la position d'une unité à bord.
 * Contrat complet : docs/ARCHITECTURE.md, « Circulation ».
 *
 * `car` : le modèle de conduite, pur. `bump` : ce qu'on touche, pousse ou renverse. `drive` : clavier et clic. `flow` : civils sur les
 * voies. `plan` : chemins. `boarding` : monter, descendre.
 * `calls` : V4, secours et voitures de contrat, sur les mêmes voies. `damage` : chocs, feu, explosion, personnes renversées. `common` : formes et collisions.
 */
import { manoeuvre, streetPath, warmPaths } from './plan';
import { rehearseBackup } from './backup';
import { stepBeyond } from './beyond';
import { TRAFFIC, VEHICLES } from '../../data';
import { placeForReturn } from '../property/places';
import { angleDelta, clamp, distance, isActive, isUpstairs, plateOf, rectCenter } from '../query';
import { createRng, seedRng } from '../rng';
import { DRIVE_STYLES } from '../types';
import type {
  EntityId, GameState, MissionState, Order, Pose, RejectReason, SimContext, StoredVehicle, TrafficCommand, TrafficState, Unit,
  Vec2, Vehicle, VehicleId,
} from '../types';
import { keepsCargo, loseCargo, stepCargo, storeCargo } from './cargo';
import { liftOn, rehearseCall, stepCalls, stepTowed } from './calls';
import { checkBoard, makeVehicle, park, seat, sit, stepExits, takeWheel } from './boarding';
import { slide, warmYard } from './bump';
import { bodyDistance, driverOf, driveStyleOf, fromLocal, hasCrew, isBought, isCalled, isHired, isKept, isParked, isPushed, outOfOrder, shapeOf, spillTrunk, unitIn, vm, warmTouch, type DriveInputAide } from './common';
import { honk, runOver, smash, stepBurning } from './damage';
import { clearDrive, readOrder, stepDriven } from './drive';
import { headingAt, joinLane, onRails, pointAt, project, roomAt, startle, stepFlow, stepPopulation } from './flow';
import { lanesAround } from '../world';
import { settleLevel } from '../world/deck';
import { rehearsePort, stepPort } from './port';
import { rehearseTaxi } from './taxi';

export { lightAt } from './lights';
/** V5. Barrière du port de commerce, en lecture : dessin et son. */
export { portGate, type PortGate } from './gate';
export { callTaxi, endTaxi, freeTaxiNear, hailTaxi, rideTaxi, taxiStage, type TaxiStage } from './taxi';
export { damageVehicle } from './damage';
/** V6. Le butin chargé : à la cachette, ou perdu et annoncé. À appeler avant de retirer une voiture de l'équipe. */
export { loseCargo, storeCargo } from './cargo';
/** V6. Voitures de police distancées sur l'autoroute, en données : à compter avec celles qui roulent. */
export { carsBeyond } from './beyond';
export { byWheel, emptyVehicle, execBoard, pullOut } from './boarding';
/** Piste d'essai, développement seulement (`?piste`). */
export { enterTrack, layTrack, TRACK_SHAPES, TRACK_SPOTS, type TrackSpot } from './piste';
export { bodyDistance, reachGap, driveStyleOf, isParked, type DriveInputAide } from './common';
/** V4. Secours et voitures d'un contrat. */
export { callPlace, callStatus, callVehicle, dismissVehicle, holdVehicle, type VehicleCall } from './calls';

export function newTraffic(): TrafficState {
  return { vehicles: [], takenObjects: [], knocked: [], gridVersion: 0, memo: {} };
}

/** Une sortie commence avec des rues neuves. */
function refresh(ctx: SimContext): void {
  const { traffic, mission } = ctx.state;
  const id = mission?.sortie ? mission.id : null;
  if ((traffic.memo.sortie ?? null) === id) return;
  // Une sauvegarde d'avant la circulation : sa sortie est déjà commencée, mais il n'y a rien à vider.
  if (traffic.vehicles.length || traffic.takenObjects.length) traffic.gridVersion++;
  // La dernière que le joueur a quittée, ou qu'on lui amène, attend là où il l'a laissée, coffre compris.
  // Une volée encore chargée aussi, un temps.
  const kept = traffic.vehicles.filter((v) => v.role === 'equipe' && !outOfOrder(v) && (isKept(ctx.state, v) || (!isBought(v) && keepsCargo(ctx, v))));
  // Une autre, achetée puis laissée en ville : elle retrouve son garage, son chargement la cachette. Détruite, ou volée et oubliée, tout est perdu.
  for (const v of traffic.vehicles) {
    if (kept.includes(v)) continue;
    // Plus une place au garage : la voiture se perd, pas ce qu'elle porte.
    if (isBought(v) && !outOfOrder(v)) { storeCargo(ctx, v); storeVehicle(ctx, v); } else loseCargo(ctx, v, outOfOrder(v) ? 'detruite' : 'laissee');
  }
  for (const v of traffic.vehicles) if (!kept.includes(v)) spillTrunk(ctx, v);
  traffic.vehicles = kept;
  // La place d'où il l'a prise reste vide.
  traffic.takenObjects = kept.flatMap((v) => vm(v).objet ?? []);
  for (const v of kept) { v.seats.fill(null); if (!isParked(v)) park(ctx, v, 'gare'); }
  // Rangée au garage, elle reste la dernière. Brûlée ou perdue, il n'en a plus.
  const { lastCar } = traffic;
  if (lastCar && ![...kept, ...ctx.state.garage].some((v) => v.id === lastCar.vehicleId)) traffic.lastCar = null;
  traffic.knocked = [];
  traffic.memo = { sortie: id };
  if (id !== null) warmPaths(ctx);
}

let ready: SimContext['map'] | null = null;
/** Au premier pas, partie neuve ou rechargée : ce qui se calcule une fois par carte se calcule là, pas au premier virage. */
function warm(ctx: SimContext): void {
  if (ready === ctx.map) return;
  ready = ctx.map;
  warmTouch(ctx);
  warmYard(ctx.map);
  if (ctx.state.mission?.sortie) warmPaths(ctx);
  rehearse(ctx);
}
/**
 * Un tracé, un demi-tour ou un appel aux secours coûtent bien plus cher les premières fois que le navigateur les exécute. On en fait quelques-uns ici, derrière
 * l'écran de chargement, avec une voiture qui n'existe pas : ni l'état, ni ses numéros, ni son hasard ne bougent.
 */
function rehearse(real: SimContext): void {
  const { map } = real, { lanes } = map.roads, dice = seedRng(1), ctx: SimContext = { ...real, state: { ...real.state }, rng: createRng(() => dice) }, home = rectCenter(map.hideout.entrance);
  const near = lanesAround(map, home, 100).filter((l) => l.junction === null && l.opposite !== null && l.length > 30);
  for (let i = 0; i < Math.min(REHEARSALS, near.length); i++) {
    const lane = near[Math.floor((i * near.length) / REHEARSALS)], other = lanes[lane.opposite!], far = near[(i * 7 + 3) % near.length], at = lane.length / 2;
    const car = makeVehicle(ctx, 'voiture_a', pointAt(lane, at), headingAt(lane, at), 'police', 'conduit'), back = project(other, car.pos).at;
    rehearseCall(ctx, i % 2 ? 'ambulance' : 'voiture_police', car.pos);
    rehearseTaxi(ctx, car.pos);
    if (i % 3 === 0) rehearseBackup(ctx, pointAt(far, far.length / 2));
    streetPath(ctx, car, pointAt(far, far.length / 2), [], i % 2 === 0);
    // Une fois sur deux, il part serré contre quelque chose.
    manoeuvre(ctx, car, [-3, 0, 3, 6, 9].map((d) => ({ ...pointAt(other, back + d), h: headingAt(other, back + d) })), 0.4, i % 2 ? [{ ...fromLocal(car, 0, 1.8), r: 1, vx: 0, vz: 0, soft: false, id: 0 }] : []);
  }
  rehearsePort(ctx);
}
const REHEARSALS = 12;

/** Un pas, après `ai` et avant `combat`. En mission lancée du menu, ne fait rien. */
export function stepTraffic(ctx: SimContext): void {
  const { state } = ctx, { traffic, mission: m } = state;
  refresh(ctx);
  warm(ctx);
  if (!m?.sortie || m.outcome) return;
  seats(m, traffic.vehicles);
  scare(ctx);
  stepBeyond(ctx, m);
  stepCargo(ctx);
  stepPopulation(ctx, m);
  stepCalls(ctx, m);
  stepPort(ctx, m);
  for (const v of traffic.vehicles) {
    // Un équipage qui suivait les voies reçoit un but : le conducteur prend la main.
    if ((v.mode !== 'circule' && v.mode !== 'fuite') || driverOf(ctx, v)?.order?.type !== 'conduire') continue;
    v.mode = 'conduit';
    v.lane = null;
    v.route = [];
  }
  stepFlow(ctx, m);
  stepTowed(ctx);
  for (const v of [...traffic.vehicles]) {
    stepBurning(ctx, v);
    if (v.mode === 'conduit') drive(ctx, m, v);
    if (isPushed(v)) slide(ctx, v);
    if (ctx.map.deck.size) settleLevel(ctx.map, v.pos);
    if (!isParked(v) || isPushed(v)) { runOver(ctx, v); if (hasCrew(v)) smash(ctx, v); }
    if (hasCrew(v)) crew(ctx, m, v);
  }
}

/** Libère la place de qui n'est plus là. */
function seats(m: MissionState, vehicles: readonly Vehicle[]): void {
  for (const v of vehicles) {
    for (let i = 0; i < v.seats.length; i++) {
      if (v.seats[i] === null) continue;
      const u = unitIn(m, v.seats[i]);
      if (u && u.life !== 'parti') continue;
      if (u) u.vehicleId = null;
      v.seats[i] = null;
    }
  }
}

/** Les conducteurs entendent les tirs du pas précédent. */
function scare(ctx: SimContext): void {
  const shots: Vec2[] = [];
  for (const e of ctx.lastEvents) {
    if (e.type === 'shot') shots.push(e.from);
    else if (e.type === 'vehicle_exploded') shots.push(e.pos);
  }
  if (!shots.length) return;
  for (const v of ctx.state.traffic.vehicles) {
    if (onRails(v) && shots.some((p) => distance(p, v.pos) <= TRAFFIC.panic.radius)) startle(ctx, v);
  }
}

function drive(ctx: SimContext, m: MissionState, v: Vehicle): void {
  // Un passager à qui on demande de conduire remplace un conducteur à terre.
  for (const id of v.seats) {
    const u = unitIn(m, id);
    if (u?.order?.type === 'conduire' && isActive(u) && v.seats[0] !== u.id && !takeWheel(ctx, v, u)) u.order = null;
  }
  // Conducteur de l'équipe à terre : un passager debout prend le volant et finit le trajet.
  const down = unitIn(m, v.seats[0]);
  if (down && !isActive(down) && down.faction === 'equipe') {
    const next = v.seats.map((id) => unitIn(m, id)).find((u) => u !== null && isActive(u) && u.faction === 'equipe');
    if (next && takeWheel(ctx, v, next) && v.goal && !next.order) next.order = { type: 'conduire', to: { ...v.goal } };
  }
  const driver = driverOf(ctx, v);
  const leaving = v.seats.some((id) => { const u = unitIn(m, id); return u !== null && isActive(u) && u.order !== null && exits(u.order); });
  if (driver && !leaving) readOrder(ctx, v, driver);
  v.siren = v.role === 'police' && driver?.faction === 'police' && (driver.ai?.mode === 'combat' || (v.goal !== null && ctx.state.police.level > 0));
  // Quelqu'un descend : on s'arrête pour lui. Le conducteur lui-même freine, touches tenues ou non.
  const out = driver?.order?.type === 'descendre';
  stepDriven(ctx, v, out || (leaving && !steered(v)) ? null : driver);
}
const steered = (v: Vehicle) => v.input.throttle !== 0 || v.input.steer !== 0;
const exits = (o: Order) => o.type !== 'conduire' && o.type !== 'tirer' && o.type !== 'supprimer' && o.type !== 'attendre';

/** À bord : on suit la voiture, on descend si on le veut, ou si elle brûle. */
function crew(ctx: SimContext, m: MissionState, v: Vehicle): void {
  if (outOfOrder(v)) {
    for (const id of v.seats) {
      const u = unitIn(m, id);
      if (u && isActive(u) && (!u.order || !exits(u.order))) u.order = { type: 'descendre' };
    }
  }
  // V4. Appelé, il ne lâche personne à un feu rouge : on descend une fois garé.
  if ((v.mode === 'conduit' || v.speed === 0) && !(isCalled(v) && onRails(v))) stepExits(ctx, m, v);
  if (!hasCrew(v)) {
    if (!isParked(v) && vm(v).heurt === undefined && Math.abs(v.speed) <= TRAFFIC.drive.exitMaxSpeed) park(ctx, v, 'gare');
    return;
  }
  v.seats.forEach((id, i) => { const u = unitIn(m, id); if (u) sit(v, u, i); });
}

// --- Commandes et ordres ----------------------------------------------------------------------

function wheel(state: GameState, v: Vehicle): Unit | RejectReason {
  if (outOfOrder(v)) return 'vehicule_hors_service';
  if (isHired(v)) return 'pas_au_volant';
  const team = v.seats.map((id) => unitIn(state.mission, id));
  const driver = team[0];
  if (driver && isActive(driver)) return driver.faction === 'equipe' ? driver : 'pas_au_volant';
  return team.find((u) => u !== null && isActive(u) && u.faction === 'equipe') ?? 'pas_au_volant';
}
export function checkTrafficCommand(state: GameState, command: TrafficCommand): RejectReason | null {
  if (command.type === 'set_drive_style') return !DRIVE_STYLES.includes(command.style) ? 'introuvable' : command.style === driveStyleOf(state) ? 'inutile' : null;
  const v = state.traffic.vehicles.find((o) => o.id === command.vehicleId);
  if (!v) return 'introuvable';
  const u = wheel(state, v);
  if (typeof u === 'string') return u;
  return command.type === 'horn' && v.hornUntil > 0 && state.time.now < v.hornUntil - TRAFFIC.horn.time + TRAFFIC.horn.again ? 'inutile' : null;
}
export function applyTrafficCommand(ctx: SimContext, command: TrafficCommand): RejectReason | null {
  if (command.type === 'set_drive_style') {
    const reason = checkTrafficCommand(ctx.state, command);
    if (!reason) ctx.state.traffic.driveStyle = command.style;
    return reason;
  }
  const v = ctx.state.traffic.vehicles.find((o) => o.id === command.vehicleId);
  if (!v) return 'introuvable';
  if (command.type === 'horn') {
    const reason = checkTrafficCommand(ctx.state, command);
    if (!reason) honk(ctx, v);
    return reason;
  }
  const u = wheel(ctx.state, v);
  if (typeof u === 'string') return u;
  const { throttle, steer, brake, aide } = command.input as DriveInputAide, idle = !v.input.throttle;
  const input: DriveInputAide = { throttle: clamp(throttle, -1, 1), steer: clamp(steer, -1, 1), brake };
  if (aide !== undefined) input.aide = aide;
  v.input = input;
  // Il allait descendre et remet les gaz : il a changé d'avis.
  if (throttle && idle && u.order?.type === 'descendre' && !outOfOrder(v)) u.order = null;
  if (throttle || steer || brake) {
    takeWheel(ctx, v, u);
    clearDrive(v);
    if (u.order?.type === 'conduire') u.order = null;
  }
  return null;
}

/** Ordres `monter`, `descendre` et `conduire`. `combat/orders.ts` les range ; leur déroulé est ici. */
export type VehicleOrder = Extract<Order, { type: 'monter' | 'descendre' | 'conduire' }>;
export function checkVehicleOrder(ctx: SimContext, unit: Unit, order: VehicleOrder): RejectReason | null {
  if (order.type === 'monter') return checkBoard(ctx, unit, order.vehicle);
  const v = ctx.state.traffic.vehicles.find((o) => o.id === unit.vehicleId);
  if (order.type === 'descendre') return v ? null : 'inutile';
  if (!v || isHired(v)) return 'pas_au_volant';
  if (outOfOrder(v)) return 'vehicule_hors_service';
  // Le volant est pris : ce n'est pas à lui de conduire.
  return v.seats[0] !== unit.id && driverOf(ctx, v) ? 'inutile' : null;
}

// --- Pour `world` et `city` -------------------------------------------------------------------

/** Personne ni aucun obstacle posé sous cette voiture. */
function standsFree(m: MissionState, v: Vehicle): boolean {
  const { l } = shapeOf(v.model);
  return !m.props.some((p) => distance(rectCenter(p.rect), v.pos) < l / 2 + Math.max(p.rect.w, p.rect.d) / 2)
    && !m.units.some((u) => u.vehicleId === null && !isUpstairs(u.pos) && (u.life === 'actif' || u.life === 'a_terre') && distance(u.pos, v.pos) < l && bodyDistance(v, u.pos) === 0);
}
export interface VehicleSpec {
  model: VehicleId; pos: Vec2; heading: number; role: Vehicle['role']; mode: Vehicle['mode'];
  /** Places occupées, dans l'ordre. Les unités sont mises à bord. */
  crew?: Unit[];
}
/**
 * Voiture de police, fourgon blindé, livraison, voiture de luxe. null si la place est prise, ou si aucune voie ne passe
 * là pour `circule`. `circule` avec un équipage : suit les voies seul. L'ordre `conduire` au conducteur prend la main.
 */
export function spawnVehicle(ctx: SimContext, spec: VehicleSpec): Vehicle | null {
  const { state, map } = ctx;
  if (!state.mission?.sortie) return null;
  refresh(ctx);
  let { pos, heading } = spec, laneId = -1;
  if (spec.mode === 'circule' || spec.mode === 'fuite') {
    const { l } = shapeOf(spec.model);
    let gap = 6;
    for (const lane of lanesAround(map, pos, gap)) {
      if (lane.junction !== null || (VEHICLES[spec.model].heavy && !lane.heavy)) continue;
      const q = project(lane, pos);
      if (q.gap >= gap || Math.abs(angleDelta(headingAt(lane, q.at), heading)) > 1) continue;
      const at = clamp(q.at + l / 2, l, lane.length - 1), p = pointAt(lane, at), h = headingAt(lane, at);
      gap = q.gap;
      laneId = lane.id;
      pos = liftOn(map, lane, { x: p.x - (Math.sin(h) * l) / 2, z: p.z - (Math.cos(h) * l) / 2 });
      heading = h;
    }
    if (laneId < 0) return null;
  } else if (spec.mode === 'conduit' && pos.level === undefined && map.deck.size) {
    const lane = lanesAround(map, pos, 1).find((o) => { const q = project(o, pos); return o.level === 1 && q.gap < 1 && Math.abs(angleDelta(headingAt(o, q.at), heading)) < 0.3; });
    if (lane) pos = liftOn(map, lane, { ...pos });
  }
  // Une voiture de l'équipe : quelqu'un debout à côté, un client devant l'étalage par exemple, ne prend pas la place. Dessous, si.
  const ours = laneId < 0 && spec.role === 'equipe';
  if (!roomAt(ctx, ours ? null : state.mission, spec.model, pos, 0.3)) return null;
  if (ours && !standsFree(state.mission, { model: spec.model, pos, heading } as Vehicle)) return null;
  const v = makeVehicle(ctx, spec.model, pos, heading, spec.role, spec.mode);
  if (laneId >= 0) joinLane(ctx, v, map.roads.lanes[laneId]);
  // Un équipage a les clés ; la camionnette à livrer est ouverte.
  if (spec.crew?.length || spec.role === 'livraison' || spec.role === 'equipe') vm(v).ouvert = true;
  state.traffic.vehicles.push(v);
  for (const u of spec.crew ?? []) { u.order = null; seat(v, u); }
  if (isParked(v)) state.traffic.gridVersion++;
  return v;
}

/**
 * Sort une voiture de `state.garage`. null si elle n'y est pas ou si rien n'est libre près de là. `crew` : montés dès
 * le départ, conducteur d'abord, moteur en marche ; ceux qui n'ont pas de place restent à pied. Sans lui, garée vide.
 */
export function takeVehicle(ctx: SimContext, storedId: EntityId, at: Pose, crew: readonly Unit[] = []): Vehicle | null {
  const { garage } = ctx.state, i = garage.findIndex((g) => g.id === storedId);
  if (i < 0) return null;
  const g = garage[i], aboard = crew.slice(0, VEHICLES[g.model].seats);
  for (const shift of [0, 6, -6, 12, 18]) {
    const pos = { x: at.pos.x + Math.sin(at.heading) * shift, z: at.pos.z + Math.cos(at.heading) * shift };
    const v = spawnVehicle(ctx, { model: g.model, pos, heading: at.heading, role: 'equipe', mode: aboard.length ? 'conduit' : 'gare', crew: aboard });
    if (!v) continue;
    v.id = g.id;
    for (const u of aboard) u.vehicleId = g.id;
    v.hp = g.hp;
    v.tint = g.tint;
    v.disguised = g.disguised;
    v.stolen = g.origin === 'volee';
    // Retrouvés au retour par `storeVehicle`.
    if (g.origin === 'achetee') v.memo.achetee = true;
    if (g.place !== 'planque') v.memo.place = g.place;
    v.wanted = v.stolen && !g.disguised;
    garage.splice(i, 1);
    return v;
  }
  return null;
}

/**
 * Range la voiture de l'équipe à sa place, ou dans le premier garage libre. Ses occupants en sont sortis. Son numéro ne
 * change pas : un corps dans le coffre y reste. Son chargement va dans la cachette.
 */
export function storeVehicle(ctx: SimContext, v: Vehicle): StoredVehicle | null {
  const { garage, traffic, mission } = ctx.state, bought = isBought(v);
  if (v.role !== 'equipe' || outOfOrder(v) || VEHICLES[v.model].heavy) return null;
  const place = placeForReturn(ctx.state, vm(v).place ?? 'planque', bought);
  if (!place) return null;
  const stored: StoredVehicle = {
    id: v.id, model: v.model, hp: v.hp, disguised: v.disguised, tint: v.tint,
    origin: bought ? 'achetee' : 'volee', plate: plateOf(v.id), place,
  };
  for (const id of v.seats) { const u = unitIn(mission, id); if (u) u.vehicleId = null; }
  traffic.vehicles = traffic.vehicles.filter((o) => o !== v);
  if (isParked(v)) traffic.gridVersion++;
  garage.push(stored);
  storeCargo(ctx, v);
  ctx.emit({ type: 'vehicle_stored', vehicleId: v.id, model: v.model });
  return stored;
}
