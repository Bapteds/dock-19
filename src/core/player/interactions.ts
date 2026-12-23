/**
 * Ce que la touche E propose autour de lui. Pure : ne lit que l'état, appelée par l'interface.
 * Réunit ce que proposent les autres modules : `world.homeInteractions`, `npc.npcInteractions`, `property.propertyInteractions`.
 * Les services et la collecte sont dans `services.ts`. Se rendre a sa propre touche : jamais ici, un appui de trop le livrerait.
 */
import { ACTIONS, MISSIONS, PLAYER, TRAFFIC, VEHICLES } from '../../data';
import { checkCityCommand } from '../city';
import { checkCarry, checkHeal } from '../combat/aid';
import { checkEconomyCommand } from '../economy';
import { npcInteractions } from '../npc';
import { propertyInteractions } from '../property';
import { cellCenter, distance, inRect, isActive, rectCenter, rectDistance } from '../query';
import { bodyDistance, checkVehicleOrder } from '../traffic';
import {
  BUSINESS_IDS, VEHICLE_IDS,
  type Command, type ContainerKind, type GameState, type Interaction, type MapDef, type MapObject, type MissionState, type Order, type Place,
  type RejectReason, type ShopId, type SimContext, type Unit, type Vec2, type VehicleId,
} from '../types';
import { checkOnSite, checkWorldCommand, getMap, homeInteractions, placesOf } from '../world';
import { bodyInTrunk, canReachBody, checkTrunk } from './body';
import { isHeld, playerUnit } from './move';
import { collectOffers, serviceOffers } from './services';

const MOST = 10;
const REACH = PLAYER.interactDistance;
/** Rang d'une action à ne jamais prendre par erreur. */
const LAST = 1000;
/** Pendant qu'il observe : arrêter passe devant une voiture garée, jamais devant la porte de la maison. */
const WATCHING = REACH + 1;

const BOXES: Record<ContainerKind, string> = {
  caisse_enregistreuse: 'Vider la caisse', coffre_fort: 'Ouvrir le coffre', caisse: 'Ouvrir la caisse', corps: 'Fouiller le corps',
  vitrine_bijoux: 'Vider la vitrine', caisse_contrebande: 'Ouvrir la caisse de contrebande', caisse_fonds: 'Ouvrir la caisse de fonds',
};

type Found = Interaction & { gap: number };

export function interactionsOf(state: GameState): Interaction[] {
  const { mission } = state;
  const unit = playerUnit(state);
  if (!unit || !isActive(unit) || !mission?.sortie?.player || mission.outcome || isHeld(state.player)) return [];
  const map = getMap();
  const found: Found[] = [];
  const add = (id: string, label: string, pos: Vec2, gap: number, command: Command, reason: RejectReason | null) =>
    found.push({ id, label, pos: { ...pos }, command, reason, gap });
  const order = (id: string, label: string, pos: Vec2, gap: number, what: Order, reason: RejectReason | null) =>
    add(id, label, pos, gap, { type: 'order', unitIds: [unit.id], order: what }, reason);

  // Un corps dans les bras : le cacher, le poser ou rentrer, rien d'autre.
  const burdened = unit.vehicleId === null && state.player.bodyId !== null;
  if (unit.vehicleId !== null) order('descendre', 'Descendre', unit.pos, 0, { type: 'descendre' }, null);
  else if (burdened) burden(state, unit, add);
  else {
    people(mission, unit, order);
    cars(state, map, unit, order);
    for (const box of mission.containers) {
      const pos = cellCenter(box.cell), gap = distance(unit.pos, pos);
      if (!box.opened && gap <= REACH) order(`caisse:${box.id}`, BOXES[box.kind], pos, gap, { type: 'ramasser', containerId: box.id }, null);
    }
    bodies(state, map, unit, add);
    for (const i of [...homeInteractions(state), ...npcInteractions(state), ...propertyInteractions(state)]) {
      // Arme levée sur quelqu'un, c'est à lui qu'on parle, même devant une porte.
      const gap = i.command.type === 'scout_home' && i.command.homeId === null ? WATCHING : isStop(i.command) ? LAST : i.command.type === 'demand' && state.player.intent.aiming ? -1
        : Math.max(distance(unit.pos, i.pos), doorRank(state, map, unit, i.command));
      add(i.id, i.label, i.pos, gap, i.command, i.reason);
    }
    for (const service of map.services) {
      const gap = distance(unit.pos, service.pos);
      if (gap <= REACH) for (const o of serviceOffers(state, service)) add(o.id, o.label, service.pos, gap, o.command, o.reason);
    }
  }
  if (inRect(unit.pos, mission.exitZone)) {
    const pos = rectCenter(mission.exitZone);
    // À pied devant chez lui, rentrer passe d'abord : une voiture garée là ne doit pas lui voler la touche.
    const gap = unit.vehicleId === null ? -1 : distance(unit.pos, pos);
    add('rentrer', 'Rentrer à la planque', pos, gap, { type: 'extract' }, checkWorldCommand(state, { type: 'extract' }));
  }
  if (unit.vehicleId === null && !burdened) for (const place of placesOf(state)) if (place.near) atPlace(state, map, mission, unit, place, add);

  // Deux modules peuvent proposer la même commande : la plus proche reste.
  const seen = new Set<string>();
  return found.sort((a, b) => a.gap - b.gap).filter((i) => {
    const key = JSON.stringify(i.command);
    return !seen.has(key) && seen.add(key);
  }).slice(0, MOST).map(({ gap: _gap, ...rest }) => rest);
}

/** Arrêter ce qu'il fait : proposé, mais après tout le reste. Sinon la touche couperait le crochetage au lieu de tourner. */
const isStop = (c: Command): boolean => c.type === 'stop_task' || (c.type === 'scout_home' && c.homeId === null);

/** Mètres ajoutés pour ranger les actions d'une même porte, sans la faire passer derrière la voiture d'à côté. */
const NEXT = 0.15;
/**
 * Un bien et la maison qui l'abrite ont la même porte. À lui : ses actions d'abord, cambrioler les voisins ensuite.
 * À vendre : crocheter d'abord, la fiche du bien à un appui, puis les autres façons d'entrer.
 */
function doorRank(state: GameState, map: MapDef, unit: Unit, c: Command): number {
  const isOwn = (id: string) => (state.estate.list[id]?.tenure ?? 'aucune') !== 'aucune';
  if ('propertyId' in c && c.propertyId) {
    const def = map.properties.find((p) => p.id === c.propertyId);
    return def && !isOwn(def.id) ? distance(unit.pos, def.door) + NEXT : 0;
  }
  if (c.type !== 'enter_home' && c.type !== 'scout_home') return 0;
  const here = map.properties.filter((p) => p.buildingId === c.homeId), own = here.find((p) => isOwn(p.id));
  if (own) return distance(unit.pos, own.door) + 0.01;
  const late = c.type === 'scout_home' || c.way === 'force' || c.way === 'fenetre';
  return late && here[0] && state.unlocks.includes('immobilier') ? distance(unit.pos, here[0].door) + 2 * NEXT : 0;
}

type Add = (id: string, label: string, pos: Vec2, gap: number, command: Command, reason: RejectReason | null) => void;

function burden(state: GameState, unit: Unit, add: Add): void {
  for (const car of state.traffic.vehicles) {
    const gap = bodyDistance(car, unit.pos);
    if (gap > REACH || car.role !== 'equipe') continue;
    add(`coffre:${car.id}`, 'Mettre le corps dans le coffre', car.pos, gap, { type: 'trunk_body', vehicleId: car.id }, checkTrunk(state, unit, car));
  }
  add('poser_corps', 'Poser le corps', unit.pos, REACH, { type: 'drop_body' }, null);
}

function bodies(state: GameState, map: MapDef, unit: Unit, add: Add): void {
  if (!state.npc.bodies.length || unit.carrying !== null) return;
  for (const b of state.npc.bodies) {
    if (canReachBody(state, map, unit, b)) add(`corps:${b.id}`, `Porter le corps ${of(b.name)}`, b.pos, distance(unit.pos, b.pos), { type: 'carry_body', bodyId: b.id }, null);
  }
  for (const car of state.traffic.vehicles) {
    const gap = bodyDistance(car, unit.pos);
    // Juste après la portière : monter reste l'action de la touche.
    if (gap <= REACH && bodyInTrunk(state, car.id) && !checkTrunk(state, unit, car)) {
      add(`coffre:${car.id}`, 'Sortir le corps du coffre', car.pos, gap + 0.01, { type: 'trunk_body', vehicleId: car.id }, null);
    }
  }
}
const of = (name: string): string => (/^[aeiouyéèêh]/i.test(name) ? `d'${name}` : `de ${name}`);

type AddOrder = (id: string, label: string, pos: Vec2, gap: number, what: Order, reason: RejectReason | null) => void;

function people(mission: MissionState, unit: Unit, order: AddOrder): void {
  if (unit.carrying !== null) {
    const name = mission.units.find((u) => u.id === unit.carrying)?.name ?? 'le blessé';
    order('deposer', `Déposer ${name}`, unit.pos, 0, { type: 'deposer' }, null);
  }
  for (const t of mission.units) {
    if (t === unit || t.faction !== 'equipe' || t.id === unit.carrying) continue;
    const gap = distance(unit.pos, t.pos);
    if (gap > REACH) continue;
    if (!checkHeal(unit, t)) order(`soigner:${t.id}`, `Soigner ${t.name}`, t.pos, gap, { type: 'soigner', targetId: t.id }, null);
    if (!checkCarry(unit, t)) order(`porter:${t.id}`, `Porter ${t.name}`, t.pos, gap, { type: 'porter', targetId: t.id }, null);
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
  const { vehicles, takenObjects } = state.traffic, later = state.homes.scoutingId !== null ? WATCHING + 1 : 0;
  // `checkVehicleOrder` ne lit que ces deux champs : aucun pas n'est en cours ici.
  const ctx = { state, map } as SimContext;
  const offer = (ref: number | string, label: string, pos: Vec2, gap: number) => {
    const what = { type: 'monter', vehicle: ref } as const;
    order(`voiture:${ref}`, label, pos, gap + later, what, checkVehicleOrder(ctx, unit, what));
  };
  for (const v of vehicles) {
    // Celle qui passe n'est pas proposée : elle clignoterait à l'écran.
    if (Math.abs(v.speed) > TRAFFIC.drive.exitMaxSpeed) continue;
    const gap = bodyDistance(v, unit.pos);
    if (gap > REACH) continue;
    const ours = v.role === 'equipe' || v.role === 'livraison';
    offer(v.id, `${ours ? 'Monter' : 'Voler'} : ${VEHICLES[v.model].name}`, v.pos, gap);
  }
  for (const o of parkedCars(map)) {
    const gap = rectDistance(unit.pos, o.rect);
    if (gap <= REACH && !takenObjects.includes(o.id)) offer(o.id, `Voler : ${VEHICLES[o.asset as VehicleId].name}`, rectCenter(o.rect), gap);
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
      add(`local:${streetId}`, 'Récolter', pos, gap, command, checkOnSite(state, streetId) ?? checkEconomyCommand(state, command));
      return;
    }
    case 'commerce':
      if (gap > ACTIONS.racket.range || (mission.kind === 'racket' && mission.sortie?.shopId === ref)) return;
      for (const [deal, label] of [['menace', 'Menacer le commerçant'], ['protection', 'Proposer une protection']] as const) {
        const command = { type: 'racket', shopId: ref as ShopId, deal } as const;
        const reason = checkWorldCommand(state, command);
        // Déjà sous protection : rien à demander.
        if (reason !== 'inutile') add(`commerce:${ref}:${deal}`, label, pos, gap, command, reason);
      }
      for (const o of collectOffers(state, ref as ShopId)) add(o.id, o.label, pos, gap, o.command, o.reason);
      return;
    case 'evenement': {
      const command = { type: 'answer_event', eventId: Number(ref) } as const;
      const reason = checkCityCommand(state, command);
      if (gap <= reach && reason !== 'inutile') add(`evenement:${ref}`, 'Payer', pos, gap, command, reason);
      return;
    }
    case 'livraison':
      if (gap <= reach && mission.kind === 'sortie') {
        add('livraison', 'Commencer la livraison', pos, gap, { type: 'start_delivery' }, checkWorldCommand(state, { type: 'start_delivery' }));
      }
      return;
    case 'rue': {
      // Pendant qu'il la défend, le proposer encore volerait la touche.
      if (state.streets[streetId].owner !== 'joueur' || gap > MISSIONS.sortie.actionRange || mission.sortie?.actionStartedAt != null) return;
      const command = { type: 'defend_now', streetId } as const;
      add(`rue:${streetId}`, 'Défendre la rue maintenant', pos, gap, command, checkWorldCommand(state, command));
      return;
    }
    default:
      // planque, relais : `extract`. epicerie, site : leurs caisses.
  }
}
