/**
 * Ce que la touche E propose autour de lui. Pure : ne lit que l'état, appelée par l'interface.
 * Réunit ce que proposent les autres modules : `world.homeInteractions`, `npc.npcInteractions`, `property.propertyInteractions`.
 * Les services et la collecte sont dans `services.ts`. Se rendre a sa propre touche : jamais ici, un appui de trop le livrerait.
 *
 * Ici on réunit, sans classer : l'ordre et ce qu'on retire sont dans `rank.ts`. L'interface ajoute ses offres à cette liste,
 * repasse le tout par `rankOffers(state, offres)`, puis prend `mainOffer(liste, idAffiché)` pour E et le reste pour T.
 */
import { ACTIONS, MISSIONS, NAV, PLAYER, TRAFFIC, VEHICLES } from '../../data';
import { checkCityCommand } from '../city';
import { checkCarry, checkHeal } from '../combat/aid';
import { checkEconomyCommand } from '../economy';
import { contractInteractions } from '../contracts';
import { caseById, crimeInteractions } from '../crime';
import { justiceInteractions } from '../justice';
import { checkNavCommand } from '../nav';
import { npcInteractions } from '../npc';
import { isInvited, phoneInteractions } from '../phone';
import { checkPropertyCommand, displayCars, garagePlaces, isSellerOpen, propertyInteractions } from '../property';
import { isAtDisplay, isAtSeller } from '../property/dealers';
import { PHONE_OPEN, V4_OPEN, cellCenter, civicOf, distance, inRect, isActive, rectCenter, rectDistance, isUpstairs, vehicleById } from '../query';
import { checkVehicleOrder, freeTaxiNear, reachGap } from '../traffic';
import {
  BUSINESS_IDS, VEHICLE_IDS,
  type Command, type ContainerKind, type GameState, type Interaction, type MapDef, type MapObject, type MissionState, type Order, type Place,
  type RejectReason, type ShopId, type SimContext, type Unit, type Vec2, type VehicleId,
} from '../types';
import { apart, checkVenueCommand, counterNear, homeById, inHome, checkHomeCommand, checkOnSite, checkWorldCommand, getMap, homeInteractions, housesOf, isHouse, placesOf, floorInteractions, fromHome, sheetOf } from '../world';
import { bodyInTrunk, canReachBody, checkTrunk } from './body';
import { checkVault, isPrize, isVault } from './heist';
import { isHeld, playerUnit } from './move';
import { homeLookedAt, isHostHome, rankOffers, type Ranked } from './rank';
import { collectOffers, serviceOffers } from './services';

const REACH = PLAYER.interactDistance;

const BOXES: Record<ContainerKind, string> = {
  caisse_enregistreuse: 'Vider la caisse', coffre_fort: 'Ouvrir le coffre', caisse: 'Ouvrir la caisse', corps: 'Fouiller le corps',
  vitrine_bijoux: 'Vider la vitrine', caisse_contrebande: 'Ouvrir la caisse de contrebande', caisse_fonds: 'Ouvrir la caisse de fonds',
  wagon: 'Fouiller le wagon', casier_banque: 'Vider le casier', lot_encheres: 'Prendre le lot',
};

export function interactionsOf(state: GameState): (Interaction & Ranked)[] {
  const { mission } = state;
  const unit = playerUnit(state);
  if (!unit || !isActive(unit) || !mission?.sortie?.player || mission.outcome || isHeld(state.player)) return [];
  // V4. En prison : ni voiture, ni maison, ni retour à la planque.
  if (civicOf(state)) return rankOffers(state, justiceInteractions(state));
  const map = getMap();
  const found: Interaction[] = [];
  const add: Add = (id, label, pos, command, reason) => found.push({ id, label, pos: { ...pos }, command, reason });
  const order: AddOrder = (id, label, pos, what, reason) =>
    add(id, label, pos, { type: 'order', unitIds: [unit.id], order: what }, reason);

  // Dans un étage d'immeuble : la rue n'existe plus, le reste répond comme dans une maison.
  if (isUpstairs(unit.pos)) {
    if (state.player.bodyId !== null) add('poser_corps', 'Poser le corps', unit.pos, { type: 'drop_body' }, null);
    else {
      people(mission, unit, order);
      boxes(state, map, unit, order);
      bodies(state, map, unit, add);
      found.push(...homeInteractions(state), ...npcInteractions(state), ...aroundUpstairs(state, map, unit));
      atVenue(state, map, unit, add);
    }
    friendDoor(state, map, unit, order);
    // Un appartement ne s'ouvre et ne se quitte que par sa porte, une maison aussi par sa fenêtre. Chez un ami qui attend le joueur, rien à crocheter ni à écouter.
    const kept = found.filter(({ command: c }) => (c.type !== 'enter_home' && c.type !== 'scout_home') || c.homeId === null
      || (!(c.type === 'enter_home' && c.way === 'fenetre' && !isHouseId(map, c.homeId)) && !isHostHome(state, c.homeId)));
    return rankOffers(state, [...kept.map((o) => atShutter(state, map, o)), ...floorInteractions(state, unit)]);
  }

  // Un corps dans les bras : le cacher, le poser ou rentrer, rien d'autre.
  const burdened = unit.vehicleId === null && state.player.bodyId !== null;
  if (unit.vehicleId !== null) order('descendre', 'Descendre', unit.pos, { type: 'descendre' }, null);
  else if (burdened) burden(state, unit, add);
  else {
    people(mission, unit, order);
    cars(state, map, unit, order);
    boxes(state, map, unit, order);
    bodies(state, map, unit, add);
    found.push(...floorInteractions(state, unit), ...homeInteractions(state).filter((i) => i.command.type !== 'scout_home' || i.command.homeId === null), ...npcInteractions(state), ...propertyInteractions(state));
    if (V4_OPEN) found.push(...crimeInteractions(state), ...justiceInteractions(state), ...contractInteractions(state));
    if (PHONE_OPEN) found.push(...phoneInteractions(state));
    watchable(state, map, unit, add);
    taxi(state, unit, add);
    atVenue(state, map, unit, add);
    for (const service of map.services) {
      if (distance(unit.pos, service.pos) <= REACH) for (const o of serviceOffers(state, service)) add(o.id, o.label, service.pos, o.command, o.reason);
    }
  }
  if (inRect(unit.pos, mission.exitZone)) {
    add('rentrer', 'Rentrer à la planque', rectCenter(mission.exitZone), { type: 'extract' }, checkWorldCommand(state, { type: 'extract' }));
  }
  if (unit.vehicleId === null && !burdened) for (const place of placesOf(state)) if (place.near) atPlace(state, map, mission, unit, place, add);

  return rankOffers(state, found);
}

/** Caisses, coffres et butin d'un coup, là où il est. Dans un immeuble, seulement ceux d'un gros coup ; la salle des coffres s'ouvre à plusieurs. */
function boxes(state: GameState, map: MapDef, unit: Unit, order: AddOrder): void {
  for (const box of state.mission!.containers) {
    const pos = cellCenter(box.cell);
    if (box.opened || apart(unit.pos, pos) || distance(unit.pos, pos) > REACH) continue;
    const vault = isVault(state, map, box);
    if (isUpstairs(pos) && !vault && !isPrize(box)) continue;
    order(`caisse:${box.id}`, vault ? 'Ouvrir la salle des coffres' : BOXES[box.kind], pos, { type: 'ramasser', containerId: box.id }, vault ? checkVault(state, unit, box) : null);
  }
}

/** Refus qui veulent dire « pas maintenant » : on les montre. Les autres : il n'y a pas de taxi à prendre. */
const LATER: ReadonlySet<RejectReason> = new Set<RejectReason>(['pas_au_calme', 'personnage_indisponible']);
/** Un taxi libre, arrêté à côté de lui. Celui qui passe n'est pas proposé, il clignoterait. Celui qui l'attend déjà : l'interface ouvre le choix du lieu. */
function taxi(state: GameState, unit: Unit, add: Add): void {
  const id = freeTaxiNear(state, unit.pos, NAV.taxi.reach), car = id === null ? null : vehicleById(state, id);
  if (!car || Math.abs(car.speed) > TRAFFIC.drive.exitMaxSpeed) return;
  const command = { type: 'call_taxi', vehicleId: car.id } as const, reason = checkNavCommand(state, command);
  if (reason === null || LATER.has(reason)) add(`taxi:${car.id}`, 'Taxi', car.pos, command, reason);
}

const isHouseId = (map: MapDef, homeId: string): boolean => { const home = homeById(map, homeId); return home !== null && isHouse(home); };
/** Un ami le reçoit et sa porte est ouverte : entrer, en marchant. */
function friendDoor(state: GameState, map: MapDef, unit: Unit, order: AddOrder): void {
  for (const { id, home } of sheetOf(state, map)?.plan.flats ?? []) {
    if (!isInvited(state, id) || inHome(map, home, unit.pos) || distance(unit.pos, home.doorOutside) > REACH) continue;
    const { door, interior: r } = home, clamp = (v: number, from: number, size: number) => Math.max(from, Math.min(from + size - 1, v));
    const to = fromHome(map, home, cellCenter({ cx: clamp(door.cx, r.cx, r.w), cz: clamp(door.cz, r.cz, r.d) }));
    order(`ami:${id}`, 'Entrer', home.doorOutside, { type: 'aller', to, run: false }, null);
  }
}

const SHUTTER = { cle: 'Lever le rideau', crochetage: 'Crocheter le rideau', force: 'Forcer le rideau' } as const;
/** Une boutique à rideau n'a ni serrure ni porte. */
function atShutter(state: GameState, map: MapDef, o: Interaction): Interaction {
  const { command: c } = o;
  if ((c.type !== 'enter_home' && c.type !== 'scout_home') || c.homeId === null || !sheetOf(state, map)?.plan.venue?.shops.some((s) => s.home.id === c.homeId && s.shutter.length > 0)) return o;
  return c.type === 'scout_home' ? { ...o, label: 'Écouter derrière le rideau' } : c.way === 'fenetre' ? o : { ...o, label: SHUTTER[c.way] };
}

/** Comptoir ou vendeur d'un lieu de tous les jours, là où il se trouve. L'interface a les siennes, avec leur petite fiche : elle saute celles-ci. */
function atVenue(state: GameState, map: MapDef, unit: Unit, add: Add): void {
  const near = counterNear(state, map, 'manger');
  if (near) {
    const command = { type: 'use_venue', venueId: near.venue.id, counterId: near.counter.id, item: 0 } as const;
    add(`comptoir:${near.venue.id}:${near.counter.id}`, 'Manger', near.counter.pos, command, checkVenueCommand(state, map, command));
  }
  if (!state.estate.dealers) return;
  const cars = displayCars(state, map).filter((c) => isSellerOpen(state, c.dealerId) && (isAtDisplay(state, map, c.dealerId, c.index) || isAtSeller(state, map, c.dealerId)));
  const car = cars.sort((a, b) => distance(a.at.pos, unit.pos) - distance(b.at.pos, unit.pos))[0];
  if (!car) return;
  const { dealerId, index, at } = car, garages = garagePlaces(state), command = { type: 'buy_car', dealerId, index, place: (garages.find((p) => p.used < p.total) ?? garages.find((p) => p.total > 0))?.place ?? 'planque' } as const;
  add(`vendeur:${dealerId}:${index}`, 'Voir la voiture', at.pos, command, checkPropertyCommand(state, command));
}

/** À l'étage : biens, gestes, numéros et affaires de cet étage. Ces modules mesurent à plat : ce qui se passe dessous, dans la rue, est retiré. */
function aroundUpstairs(state: GameState, map: MapDef, unit: Unit): Interaction[] {
  const here = (p: Vec2) => p.level === unit.pos.level;
  const flats = propertyInteractions(state).filter(({ command: c }) => 'propertyId' in c && map.properties.some((p) => p.id === c.propertyId && p.homeId !== undefined));
  const all = [...(V4_OPEN ? [...crimeInteractions(state), ...contractInteractions(state)] : []), ...(PHONE_OPEN ? phoneInteractions(state) : [])];
  return [...flats, ...all.filter(({ pos, command: c }) => {
    if (c.type === 'scene_gesture') { const file = caseById(state, c.caseId); return !!file && here(file.pos); }
    if (c.type === 'wash_clothes') return map.properties.some((p) => {
      const flat = p.homeId === undefined || (state.estate.list[p.id]?.tenure ?? 'aucune') === 'aucune' ? null : homeById(map, p.homeId);
      return !!flat && inHome(map, flat, unit.pos);
    });
    return here(pos);
  })];
}

/** Maisons qu'il pourrait observer : celle qu'il regarde et celles dont il est à la porte. `rank.ts` garde les bonnes. */
function watchable(state: GameState, map: MapDef, unit: Unit, add: Add): void {
  if (state.homes.active?.enteredBy || state.homes.scoutingId !== null) return;
  const looked = homeLookedAt(state, map, unit);
  for (const { id: homeId, doorOutside } of [...map.homes, ...housesOf(map)]) {
    if (homeId !== looked && distance(unit.pos, doorOutside) > REACH * 2) continue;
    const command = { type: 'scout_home', homeId } as const;
    if (!checkHomeCommand(state, command)) add(`maison:${homeId}:observer`, 'Observer la maison', doorOutside, command, null);
  }
}

type Add = (id: string, label: string, pos: Vec2, command: Command, reason: RejectReason | null) => void;

function burden(state: GameState, unit: Unit, add: Add): void {
  for (const car of state.traffic.vehicles) {
    if (apart(car.pos, unit.pos) || reachGap(car, unit.pos) > REACH || car.role !== 'equipe') continue;
    add(`coffre:${car.id}`, 'Mettre le corps dans le coffre', car.pos, { type: 'trunk_body', vehicleId: car.id }, checkTrunk(state, unit, car));
  }
  // Un immeuble se prend avec un corps dans les bras, comme on en sort.
  for (const o of floorInteractions(state, unit)) add(o.id, o.label, o.pos, o.command, o.reason);
  add('poser_corps', 'Poser le corps', unit.pos, { type: 'drop_body' }, null);
}

function bodies(state: GameState, map: MapDef, unit: Unit, add: Add): void {
  if (!state.npc.bodies.length || unit.carrying !== null) return;
  for (const b of state.npc.bodies) {
    if (canReachBody(state, map, unit, b)) add(`corps:${b.id}`, `Porter le corps ${of(b.name)}`, b.pos, { type: 'carry_body', bodyId: b.id }, null);
  }
  for (const car of state.traffic.vehicles) {
    if (reachGap(car, unit.pos) <= REACH && bodyInTrunk(state, car.id) && !checkTrunk(state, unit, car)) {
      add(`coffre:${car.id}`, 'Sortir le corps du coffre', car.pos, { type: 'trunk_body', vehicleId: car.id }, null);
    }
  }
}
const of = (name: string): string => (/^[aeiouyéèêh]/i.test(name) ? `d'${name}` : `de ${name}`);

type AddOrder = (id: string, label: string, pos: Vec2, what: Order, reason: RejectReason | null) => void;

function people(mission: MissionState, unit: Unit, order: AddOrder): void {
  if (unit.carrying !== null) {
    const name = mission.units.find((u) => u.id === unit.carrying)?.name ?? 'le blessé';
    order('deposer', `Déposer ${name}`, unit.pos, { type: 'deposer' }, null);
  }
  for (const t of mission.units) {
    if (t === unit || t.faction !== 'equipe' || t.id === unit.carrying) continue;
    if (apart(unit.pos, t.pos) || distance(unit.pos, t.pos) > REACH) continue;
    if (!checkHeal(unit, t)) order(`soigner:${t.id}`, `Soigner ${t.name}`, t.pos, { type: 'soigner', targetId: t.id }, null);
    if (!checkCarry(unit, t)) order(`porter:${t.id}`, `Porter ${t.name}`, t.pos, { type: 'porter', targetId: t.id }, null);
  }
}

const MODELS: ReadonlySet<string> = new Set(VEHICLE_IDS);
let lots: { map: MapDef; cars: MapObject[] } | null = null;
/** Voitures garées de la carte : elle ne change jamais, la liste se fait une fois. */
function parkedCars(map: MapDef): MapObject[] {
  if (lots?.map !== map) lots = { map, cars: map.objects.filter((o) => MODELS.has(o.asset)) };
  return lots.cars;
}

function cars(state: GameState, map: MapDef, unit: Unit, order: AddOrder): void {
  const { vehicles, takenObjects } = state.traffic;
  // `checkVehicleOrder` ne lit que ces deux champs : aucun pas n'est en cours ici.
  const ctx = { state, map } as SimContext;
  const offer = (ref: number | string, label: string, pos: Vec2) => {
    const what = { type: 'monter', vehicle: ref } as const;
    order(`voiture:${ref}`, label, pos, what, checkVehicleOrder(ctx, unit, what));
  };
  for (const v of vehicles) {
    // Celle qui passe n'est pas proposée : elle clignoterait à l'écran.
    if (Math.abs(v.speed) > TRAFFIC.drive.exitMaxSpeed) continue;
    if (apart(v.pos, unit.pos) || reachGap(v, unit.pos) > REACH) continue;
    const ours = v.role === 'equipe' || v.role === 'livraison';
    offer(v.id, `${ours ? 'Monter' : 'Voler'} : ${VEHICLES[v.model].name}`, v.pos);
  }
  for (const o of parkedCars(map)) {
    if (rectDistance(unit.pos, o.rect) <= REACH && !takenObjects.includes(o.id)) offer(o.id, `Voler : ${VEHICLES[o.asset as VehicleId].name}`, rectCenter(o.rect));
  }
}

/** `place.near` vaut pour toute l'équipe : ici, c'est lui qui doit être devant. */
function atPlace(
  state: GameState, map: MapDef, mission: MissionState, unit: Unit, place: Place, add: Add,
): void {
  const { pos, ref, streetId } = place;
  const gap = distance(unit.pos, pos), reach = MISSIONS.sortie.interactDistance;
  switch (place.kind) {
    case 'local': {
      const lot = map.buildings.find((b) => b.businessLot === streetId);
      const businessId = BUSINESS_IDS.find((id) => state.businesses[id].level > 0 && state.businesses[id].streetId === streetId);
      if (!lot || !businessId || rectDistance(unit.pos, lot.rect) > reach) return;
      const command = { type: 'collect', businessId } as const;
      add(`local:${streetId}`, 'Récolter', pos, command, checkOnSite(state, streetId) ?? checkEconomyCommand(state, command));
      return;
    }
    case 'commerce':
      if (gap > ACTIONS.racket.range || (mission.kind === 'racket' && mission.sortie?.shopId === ref)) return;
      for (const [deal, label] of [['menace', 'Menacer le commerçant'], ['protection', 'Proposer une protection']] as const) {
        const command = { type: 'racket', shopId: ref as ShopId, deal } as const;
        const reason = checkWorldCommand(state, command);
        // Déjà sous protection : rien à demander.
        if (reason !== 'inutile') add(`commerce:${ref}:${deal}`, label, pos, command, reason);
      }
      for (const o of collectOffers(state, ref as ShopId)) add(o.id, o.label, pos, o.command, o.reason);
      return;
    case 'evenement': {
      const command = { type: 'answer_event', eventId: Number(ref) } as const;
      const reason = checkCityCommand(state, command);
      if (gap <= reach && reason !== 'inutile') add(`evenement:${ref}`, 'Payer', pos, command, reason);
      return;
    }
    case 'livraison':
      if (gap <= reach && mission.kind === 'sortie') {
        add('livraison', 'Commencer la livraison', pos, { type: 'start_delivery' }, checkWorldCommand(state, { type: 'start_delivery' }));
      }
      return;
    case 'rue': {
      // Pendant qu'il la défend, le proposer encore volerait la touche.
      if (state.streets[streetId].owner !== 'joueur' || gap > MISSIONS.sortie.actionRange || mission.sortie?.actionStartedAt != null) return;
      const command = { type: 'defend_now', streetId } as const;
      const reason = checkWorldCommand(state, command);
      // Des hommes déjà envoyés la défendent.
      if (reason !== 'deja_fait') add(`rue:${streetId}`, 'Défendre la rue maintenant', pos, command, reason);
      return;
    }
    default:
      // planque, relais : `extract`. epicerie, site : leurs caisses.
  }
}
