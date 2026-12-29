/**
 * Essayer une voiture, prendre celle qui est exposée, vendre une épave. Seul fichier à écrire dans `estate.testDrive`.
 * L'essai : le vendeur est passager. Rendue devant chez lui, elle ne coûte que la casse. Pas rendue, ou vendeur sorti : un vol de voiture ordinaire.
 * `unit.memo.essai` du vendeur : `assis`, puis `rentre` ou `fuit`, depuis `essaiA`.
 */
import { ESTATE, HOMES, MISSIONS, POLICE, TRAFFIC, VEHICLES } from '../../data';
import { giveOrder } from '../combat';
import { addClue, displayTheft, openCase } from '../crime';
import { addDirty, dirtyOf, payFrom } from '../economy';
import { gain } from '../economy/resources';
import { playerUnit } from '../player/move';
import { distance, frontPoint, isActive, isUpstairs, plateOf, unitById, vehicleById } from '../query';
import {
  DEALER_IDS, HOME_LEVELS,
  type CarOffer, type DealerId, type GameState, type MissionState, type Pose, type RejectReason, type SimContext, type TestDrive, type Unit, type Vec2,
  type Vehicle, type VenueCommand,
} from '../types';
import { emptyVehicle, reachGap, spawnVehicle, storeCargo } from '../traffic';
import { witnessed } from '../traffic/boarding';
import { spillTrunk } from '../traffic/common';
import { applyHomeCommand, getMap, sheetOf, spawnEnemy } from '../world';
import { addHeat, callPatrol } from '../world/police';
import {
  buildingOfSeller, displayCars, displayPlaces, distrust, frontRow, hpOf, isAtDisplay, isAtSeller, isBanned, isSellerOpen, isWary, levelOf, offerOf, placeOf, purseOf, putBack, removeOffer, resaleOf, stepStock,
} from './dealers';
import { cash } from './lease';

export type ShowroomCommand = Extract<VenueCommand, { type: 'test_drive' | 'take_display_car' | 'sell_wreck' }>;

// Réglages techniques.
/** Rendue : à moins de ça de sa place, en mètres, et presque à l'arrêt, en m/s. */
const BACK = 9, STILL = 0.8;
/** La casse achète sur son terrain : distance au bureau, en mètres. */
const YARD = 22;
/** Le vendeur rentre au comptoir, ou s'éloigne, puis n'est plus suivi. En secondes et en mètres. */
const WALK_IN = 20, RUN_OFF = 60, GONE = 30;

/** La sortie du personnage, dans la rue. */
function inTown({ mission }: GameState): MissionState | null {
  return mission?.sortie?.player && !mission.outcome && mission.sortie.civic === null && mission.kind === 'sortie' ? mission : null;
}
/** La même, sans bagarre en cours. */
const calmTown = (state: GameState): MissionState | null => (state.mission?.stage === 'approche' ? inTown(state) : null);
const isBack = (test: TestDrive, car: Vehicle): boolean => distance(car.pos, test.back) <= BACK && Math.abs(car.speed) <= STILL;
const carriesBody = (state: GameState, car: Vehicle): boolean => state.npc.bodies.some((b) => b.vehicleId === car.id);

export function checkShowroom(state: GameState, c: ShowroomCommand): RejectReason | null {
  const unit = playerUnit(state), map = getMap();
  if (!state.mission?.sortie?.player || !unit || !isActive(unit)) return 'personnage_indisponible';
  if (c.type === 'sell_wreck') return checkWreck(state, unit, c.vehicleId);
  const test = state.estate.testDrive, { dealerId, index } = c;
  if (!DEALER_IDS.includes(dealerId)) return 'introuvable';
  if (c.type === 'test_drive' && test) {
    // Une seconde fois : la rendre.
    const car = vehicleById(state, test.vehicleId);
    if (!car || test.dealerId !== dealerId) return 'pas_au_calme';
    if (carriesBody(state, car)) return 'bien_occupe';
    return isBack(test, car) && (unit.vehicleId === car.id || reachGap(car, unit.pos) <= MISSIONS.sortie.interactDistance) ? null : 'hors_de_portee';
  }
  if (unit.carrying !== null || state.player.bodyId !== null) return 'personnage_indisponible';
  // Voler n'attend pas le calme : le vigile a pu appeler, il reste le temps de filer avec.
  if (test || !(c.type === 'take_display_car' ? inTown(state) : calmTown(state))) return 'pas_au_calme';
  if (!offerOf(state, dealerId, index)) return 'introuvable';
  if (c.type === 'take_display_car') {
    // De jour, le vendeur est là : on lui demande un essai.
    if (isSellerOpen(state, dealerId)) return 'en_vue';
    if (isWary(state, dealerId)) return 'deja_fait';
    return isAtDisplay(state, map, dealerId, index) ? null : 'hors_de_portee';
  }
  if (!isSellerOpen(state, dealerId)) return 'pas_encore_disponible';
  if (isBanned(state, dealerId)) return 'respect_insuffisant';
  if (isWary(state, dealerId)) return 'deja_fait';
  if (state.police.level > 0) return 'pas_au_calme';
  return isAtSeller(state, map, dealerId) || isAtDisplay(state, map, dealerId, index) ? null : 'hors_de_portee';
}

export function applyShowroom(ctx: SimContext, c: ShowroomCommand): RejectReason | null {
  const { state } = ctx, reason = checkShowroom(state, c);
  if (reason) return reason;
  switch (c.type) {
    case 'sell_wreck': return sellWreck(ctx, vehicleById(state, c.vehicleId)!);
    case 'take_display_car': return takeDisplay(ctx, c.dealerId, c.index);
    case 'test_drive':
      if (!state.estate.testDrive) return startTest(ctx, c.dealerId, c.index);
      giveBack(ctx, state.estate.testDrive, vehicleById(state, state.estate.testDrive.vehicleId)!);
      return null;
  }
}

// --- Mettre au volant ------------------------------------------------------------------------

/** Places où la voiture peut apparaître dehors : la sienne d'abord, puis les autres de la rangée. */
function waysOut(ctx: SimContext, id: DealerId, index: number): Pose[] {
  const row = frontRow(ctx.map, id, ESTATE.dealers[id].offers), at = placeOf(ctx.state, id, index), own = sheetOf(ctx.state, ctx.map) ? null : displayPlaces(ctx.state, ctx.map, id)[at];
  const near = [...row].sort((a, b) => distance(a.pos, row[at]?.pos ?? a.pos) - distance(b.pos, row[at]?.pos ?? b.pos));
  // Jamais sur une autre voiture exposée. Dans une salle, elles ne gênent pas la rue.
  const taken = displayCars(ctx.state, ctx.map).filter((c) => c.at.pos.level === undefined && !(c.dealerId === id && c.index === index));
  const free = near.filter((p) => !taken.some((c) => distance(c.at.pos, p.pos) < 2));
  return own ? [own, ...free.filter((p) => p !== own)] : free;
}
/** La voiture de cette offre, dehors, le personnage au volant. Du dedans, il passe d'abord la porte : l'étage se ferme comme d'habitude. */
function putAtWheel(ctx: SimContext, unit: Unit, offer: CarOffer, places: readonly Pose[], guest: Unit | null): Vehicle | null {
  const start = { ...unit.pos }, open = sheetOf(ctx.state, ctx.map);
  if (open && isUpstairs(unit.pos)) {
    const door = open.plan.exit?.at;
    if (!door) return null;
    unit.pos = { ...door };
    if (applyHomeCommand(ctx, { type: 'take_floor', towerId: open.tower.id, floor: null, by: 'porte' })) { unit.pos = start; return null; }
  }
  // Ceux qui montent ne se gênent pas eux-mêmes.
  const crew = guest ? [unit, guest] : [unit], stood = crew.map((u) => u.pos);
  for (const u of crew) u.pos = { x: -1e4, z: -1e4 };
  for (const { pos, heading } of places) {
    const car = spawnVehicle(ctx, { model: offer.model, pos, heading, role: 'equipe', mode: 'conduit', crew });
    if (!car) continue;
    car.hp = hpOf(offer);
    car.tint = offer.tint;
    return car;
  }
  crew.forEach((u, i) => { u.pos = stood[i]; });
  return null;
}

// --- Essai -----------------------------------------------------------------------------------

function startTest(ctx: SimContext, dealerId: DealerId, index: number): RejectReason | null {
  const { state, map } = ctx, { mission, time } = state, unit = playerUnit(state)!, offer = offerOf(state, dealerId, index)!;
  const at = buildingOfSeller(map, dealerId)!, seller = spawnEnemy(ctx, mission!, 'commercant', 'cible', frontPoint(at, 1.5), null, unit.pos);
  // Conduit d'ici : `ai` et la ville le laissent tranquille.
  seller.ai!.mode = 'mefiant';
  seller.name = 'Le vendeur';
  Object.assign(seller.memo, { essai: 'assis', essaiA: time.now });
  const car = putAtWheel(ctx, unit, offer, waysOut(ctx, dealerId, index), seller);
  if (!car) {
    mission!.units = mission!.units.filter((u) => u !== seller);
    return 'emplacement_occupe';
  }
  const until = time.now + ESTATE.testDrive.duration;
  state.estate.testDrive = { dealerId, index, vehicleId: car.id, sellerId: seller.id, until, back: { ...car.pos } };
  ctx.emit({ type: 'test_drive_changed', dealerId, vehicleId: car.id, change: 'debut', until });
  return null;
}

const isDestroyed = (car: Vehicle): boolean => car.mode === 'epave' || car.hp <= 0;
/** Ce que coûte la casse : une réparation ordinaire, ou le prix de la voiture détruite. Jamais plus que `damageMax`. Pure. Pour l'interface aussi. */
export function testDamage(state: GameState): number {
  const test = state.estate.testDrive, car = vehicleById(state, test?.vehicleId ?? null), offer = test && offerOf(state, test.dealerId, test.index);
  if (!car || !offer) return 0;
  return Math.min(ESTATE.testDrive.damageMax, isDestroyed(car) ? offer.price : Math.ceil(Math.max(0, hpOf(offer) - car.hp) * TRAFFIC.garage.repairCostPerHp));
}
/** Il donne ce qu'il a. Faux : ce n'était pas assez. */
function payDamage(ctx: SimContext, { dealerId }: TestDrive): boolean {
  const { state } = ctx, purse = purseOf(dealerId), due = testDamage(state);
  const cost = Math.min(due, Math.floor(state.resources.money) + (purse === 'libre' ? Math.floor(dirtyOf(state)) : 0));
  if (cost > 0) payFrom(ctx, cash(cost), purse, 'achat');
  return cost >= due;
}
function giveBack(ctx: SimContext, test: TestDrive, car: Vehicle): void {
  const { state } = ctx, { dealerId, index, until } = test;
  // Pas assez pour une bosse : le vendeur préfère revoir sa voiture.
  payDamage(ctx, test);
  delete state.estate.testDrive;
  removeCar(ctx, car);
  putBack(ctx, dealerId, index);
  leadSeller(ctx, test, 'rentre');
  ctx.emit({ type: 'test_drive_changed', dealerId, vehicleId: car.id, change: 'rendue', until });
}
/** Accident : voiture détruite, ou vendeur à terre. Ce n'est pas un vol. L'épave reste sur la route ; en état de marche, la voiture repart chez elle. */
function endInAccident(ctx: SimContext, test: TestDrive, car: Vehicle): void {
  const { state } = ctx, { dealerId, index, until } = test, paid = payDamage(ctx, test);
  delete state.estate.testDrive;
  if (isDestroyed(car)) removeOffer(state, dealerId, index); else { removeCar(ctx, car); putBack(ctx, dealerId, index); }
  if (!paid) distrust(state, dealerId);
  leadSeller(ctx, test, 'rentre');
  ctx.emit({ type: 'test_drive_changed', dealerId, vehicleId: car.id, change: 'rendue', until });
}
/**
 * Le joueur ou ses hommes s'en sont pris au vendeur : `npc` l'a noté (`menace`), ou le coup l'a mis à terre avant. Un choc de la voiture blesse aussi, mais
 * son conducteur est au volant : ce n'est pas une menace.
 */
function isThreatened({ state, events, lastEvents }: SimContext, seller: Unit | null): boolean {
  if (!seller) return false;
  const ours = (id: number | null) => { const u = unitById(state, id); return u?.faction === 'equipe' ? u : null; };
  return seller.memo.menace !== undefined || [...lastEvents, ...events].some((e) => (e.type === 'unit_hit' && e.unitId === seller.id && ours(e.attackerId)?.vehicleId === null)
    || (e.type === 'shot' && e.impacts.some((i) => i.unitId === seller.id) && ours(e.shooterId) !== null));
}
/** Elle est à lui sans l'être : recherchée, et le vendeur se méfie une semaine. `gone` : partie avec lui, plus rien à marquer. */
function keepIt(ctx: SimContext, test: TestDrive, car: Vehicle | null): void {
  const { state } = ctx, { dealerId, index, vehicleId, until } = test, stored = state.garage.find((v) => v.id === vehicleId), me = playerUnit(state);
  const model = car?.model ?? stored?.model ?? offerOf(state, dealerId, index)?.model;
  if (car) Object.assign(car, { stolen: true, wanted: true, disguised: false });
  if (stored) { stored.origin = 'volee'; stored.disguised = false; }
  delete state.estate.testDrive;
  removeOffer(state, dealerId, index, true);
  leadSeller(ctx, test, 'fuit');
  // Le vendeur a tout vu, il connaît la plaque. Même poids qu'une voiture volée devant témoin.
  addHeat(ctx, POLICE.heat.carTheftSeen, 'vol');
  const pos = car?.pos ?? me?.pos ?? test.back;
  const caseId = openCase(ctx, { kind: 'vol_voiture', pos: { ...pos }, buildingId: null, victim: null, bodyId: null, byPlayer: true, manIds: [state.player.man.id], seen: true, heatPaid: true });
  if (caseId !== null && model) addClue(ctx, caseId, { kind: 'voiture', ref: plateOf(vehicleId), label: `Voiture volée : ${VEHICLES[model].name}, plaque ${plateOf(vehicleId)}.` });
  ctx.emit({ type: 'test_drive_changed', dealerId, vehicleId, change: 'volee', until });
}
/** Retirée de la rue, tout le monde dehors. Le butin va à la cachette et à la réserve ; un corps dans le coffre reste sur place. */
function removeCar(ctx: SimContext, car: Vehicle): void {
  const { state } = ctx;
  storeCargo(ctx, car);
  spillTrunk(ctx, car);
  emptyVehicle(ctx, car);
  state.traffic.vehicles = state.traffic.vehicles.filter((v) => v !== car);
  state.traffic.gridVersion++;
}

function stepTest(ctx: SimContext): void {
  const { state } = ctx, test = state.estate.testDrive;
  if (!test) return;
  const { now } = state.time, car = vehicleById(state, test.vehicleId), seller = unitById(state, test.sellerId);
  if (!state.mission?.sortie?.player || state.mission.outcome || !car) {
    // Fin de sortie. Arrêté ou à l'hôpital, la voiture retourne chez elle ; rentré avec elle, il l'a gardée.
    if (state.player.status.kind === 'libre') return keepIt(ctx, test, car);
    delete state.estate.testDrive;
    if (car) removeCar(ctx, car);
    putBack(ctx, test.dealerId, test.index);
    leadSeller(ctx, test, 'rentre');
    ctx.emit({ type: 'test_drive_changed', dealerId: test.dealerId, vehicleId: test.vehicleId, change: 'rendue', until: test.until });
    return;
  }
  if (!isThreatened(ctx, seller) && (isDestroyed(car) || (seller && !isActive(seller)))) return endInAccident(ctx, test, car);
  const aboard = seller !== null && isActive(seller) && seller.vehicleId === car.id;
  // Vendeur sorti ou abattu, ou menacé dans une voiture détruite : un vol.
  if (!aboard || isDestroyed(car)) return keepIt(ctx, test, car);
  if (now < test.until) return;
  if (isBack(test, car) && !carriesBody(state, car)) return giveBack(ctx, test, car);
  if (now >= test.until + ESTATE.testDrive.grace) keepIt(ctx, test, car);
}

/** L'essai fini, il rentre au comptoir ou s'enfuit. */
function leadSeller({ state }: SimContext, { sellerId }: TestDrive, how: 'rentre' | 'fuit'): void {
  const seller = unitById(state, sellerId);
  if (seller && isActive(seller)) Object.assign(seller.memo, { essai: how, essaiA: state.time.now });
}
/** Une fois par demi-seconde : les vendeurs dont l'essai est fini. */
function stepSellers(ctx: SimContext): void {
  const { state, map } = ctx, { mission, time } = state, me = playerUnit(state);
  if (!mission) return;
  for (const u of mission.units) {
    const how = u.memo.essai;
    if ((how !== 'rentre' && how !== 'fuit') || !isActive(u)) continue;
    if (u.vehicleId !== null) { if (u.order?.type !== 'descendre') giveOrder(ctx, u.id, { type: 'descendre' }); continue; }
    const waited = time.now - Number(u.memo.essaiA), door = nearestDoor(map, u.pos), far = me ? distance(me.pos, u.pos) > GONE : true;
    if (how === 'rentre' ? distance(u.pos, door) <= 2 || waited > WALK_IN : waited > RUN_OFF && far) { vanish(ctx, u); continue; }
    if (how === 'rentre') { if (u.order?.type !== 'aller') giveOrder(ctx, u.id, { type: 'aller', to: door, run: false }); } else if (u.order?.type !== 'fuir' && me && !far) {
      const gap = Math.max(1, distance(me.pos, u.pos));
      giveOrder(ctx, u.id, { type: 'fuir', to: { x: u.pos.x + ((u.pos.x - me.pos.x) / gap) * GONE, z: u.pos.z + ((u.pos.z - me.pos.z) / gap) * GONE } });
    }
  }
}
const nearestDoor = (map: SimContext['map'], p: Vec2): Vec2 => DEALER_IDS.map((id) => frontPoint(buildingOfSeller(map, id)!, 0.8)).sort((a, b) => distance(a, p) - distance(b, p))[0];
function vanish(ctx: SimContext, u: Unit): void {
  u.life = 'parti';
  ctx.emit({ type: 'unit_left', unitId: u.id, faction: u.faction, pos: { ...u.pos } });
}

// --- Voiture exposée -------------------------------------------------------------------------

/** À travers la vitrine ou droit devant : au volant, dehors, et l'alarme part tout de suite. */
function takeDisplay(ctx: SimContext, dealerId: DealerId, index: number): RejectReason | null {
  // Vu de là où il la prend : dedans, le vigile compte, même si la voiture ressort dans la rue.
  const { state } = ctx, unit = playerUnit(state)!, caught = witnessed(ctx, state.mission!, { ...unit.pos }), car = putAtWheel(ctx, unit, offerOf(state, dealerId, index)!, waysOut(ctx, dealerId, index), null);
  if (!car) return 'emplacement_occupe';
  Object.assign(car, { stolen: true, wanted: true, disguised: false });
  removeOffer(state, dealerId, index, true);
  const pos = { ...car.pos }, level = HOME_LEVELS.indexOf(levelOf(dealerId));
  // Vu seulement si quelqu'un était là. L'alarme, elle, sonne toujours.
  const seen = caught || witnessed(ctx, state.mission!, pos);
  displayTheft(ctx, car, seen);
  ctx.emit({ type: 'vehicle_boarded', vehicleId: car.id, unitId: unit.id, seat: 0, stolen: true, seen, pos });
  ctx.emit({ type: 'display_car_taken', dealerId, vehicleId: car.id, pos });
  callPatrol(ctx, state.mission!, pos, HOMES.alarm.policeDelay + HOMES.alarm.policeDelayPerLevel * level, HOMES.heat.alarm, 'vol');
  return null;
}

// --- La casse --------------------------------------------------------------------------------

function checkWreck(state: GameState, unit: Unit, vehicleId: number): RejectReason | null {
  const car = vehicleById(state, vehicleId), office = buildingOfSeller(getMap(), 'casse');
  if (!car || !office) return 'introuvable';
  if (isUpstairs(unit.pos) || distance(car.pos, frontPoint(office, 0)) > YARD || (unit.vehicleId !== car.id && reachGap(car, unit.pos) > MISSIONS.sortie.interactDistance)) return 'hors_de_portee';
  if (!isSellerOpen(state, 'casse')) return 'pas_encore_disponible';
  if (isBanned(state, 'casse')) return 'respect_insuffisant';
  if (!calmTown(state) || Math.abs(car.speed) > STILL) return 'pas_au_calme';
  // Elle brûle encore : personne n'approche.
  if (car.burnLeft !== null) return 'vehicule_hors_service';
  const taken = car.seats.some((id) => { const u = unitById(state, id); return u !== null && u.faction !== 'equipe'; });
  // Voiture d'un essai, quelqu'un dedans, corps dans le coffre. En état de marche, il faut qu'il l'ait prise.
  if (state.estate.testDrive?.vehicleId === car.id || taken || carriesBody(state, car) || (car.mode !== 'epave' && car.role !== 'equipe')) return 'bien_occupe';
  return null;
}
/**
 * Ce que la casse donne pour ce véhicule : le minimum pour une épave, puis selon son état. Pure. Pour l'interface aussi.
 * `carMult` reste sous `TRAFFIC.garage.sellMult` : une voiture volée rapporte toujours plus au garage.
 */
export function wreckPrice(state: GameState, vehicleId: number): number {
  const car = vehicleById(state, vehicleId);
  if (!car) return 0;
  const { value, hp } = VEHICLES[car.model], { carMult, wreckMult, minPrice } = ESTATE.scrapyard;
  return Math.max(minPrice, Math.round(car.mode === 'epave' ? value * wreckMult : value * carMult * Math.max(0, Math.min(1, car.hp / hp))));
}
function sellWreck(ctx: SimContext, car: Vehicle): RejectReason | null {
  const { state } = ctx, pos = { ...car.pos }, price = wreckPrice(state, car.id);
  // Achetée, elle a des papiers. Toute autre se paie de la main à la main.
  const { clean, dirty } = car.memo.achetee === true ? resaleOf(state, car, price) : { clean: 0, dirty: price };
  removeCar(ctx, car);
  if (clean) gain(ctx, cash(clean), 'vente');
  if (dirty) addDirty(ctx, dirty, 'vente');
  ctx.emit({ type: 'wreck_sold', vehicleId: car.id, pos, money: clean + dirty });
  return null;
}

/** Un pas : l'essai à chaque instant, le reste de temps en temps. */
export function stepShowroom(ctx: SimContext): void {
  const { tick } = ctx.state.time;
  stepTest(ctx);
  if (tick % 10 === 0) stepSellers(ctx);
  if (tick % 20 === 0) stepStock(ctx);
}
