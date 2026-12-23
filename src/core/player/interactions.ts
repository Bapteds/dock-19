/**
 * Ce que la touche E propose autour de lui. Pure : ne lit que l'état, appelée par l'interface.
 * Vague 3 : ajouter `world.homeInteractions`, `npc.npcInteractions`, `property.propertyInteractions` et les services.
 */
import { ACTIONS, MISSIONS, PLAYER, TRAFFIC, VEHICLES } from '../../data';
import { checkCityCommand } from '../city';
import { checkCarry, checkHeal } from '../combat/aid';
import { checkEconomyCommand } from '../economy';
import { cellCenter, distance, inRect, isActive, rectCenter, rectDistance } from '../query';
import { bodyDistance, checkVehicleOrder } from '../traffic';
import {
  BUSINESS_IDS, VEHICLE_IDS,
  type Command, type ContainerKind, type GameState, type Interaction, type MapDef, type MapObject, type MissionState, type Order, type Place,
  type RejectReason, type ShopId, type SimContext, type Unit, type Vec2, type VehicleId,
} from '../types';
import { checkOnSite, checkWorldCommand, getMap, placesOf } from '../world';
import { playerUnit } from './move';

const MOST = 10;
const REACH = PLAYER.interactDistance;

const BOXES: Record<ContainerKind, string> = {
  caisse_enregistreuse: 'Vider la caisse', coffre_fort: 'Ouvrir le coffre', caisse: 'Ouvrir la caisse', corps: 'Fouiller le corps',
  vitrine_bijoux: 'Vider la vitrine', caisse_contrebande: 'Ouvrir la caisse de contrebande', caisse_fonds: 'Ouvrir la caisse de fonds',
};

type Found = Interaction & { gap: number };

export function interactionsOf(state: GameState): Interaction[] {
  const { mission } = state;
  const unit = playerUnit(state);
  if (!unit || !isActive(unit) || !mission?.sortie?.player || mission.outcome) return [];
  const map = getMap();
  const found: Found[] = [];
  const add = (id: string, label: string, pos: Vec2, gap: number, command: Command, reason: RejectReason | null) =>
    found.push({ id, label, pos: { ...pos }, command, reason, gap });
  const order = (id: string, label: string, pos: Vec2, gap: number, what: Order, reason: RejectReason | null) =>
    add(id, label, pos, gap, { type: 'order', unitIds: [unit.id], order: what }, reason);

  if (unit.vehicleId !== null) order('descendre', 'Descendre', unit.pos, 0, { type: 'descendre' }, null);
  else {
    people(mission, unit, order);
    cars(state, map, unit, order);
    for (const box of mission.containers) {
      const pos = cellCenter(box.cell), gap = distance(unit.pos, pos);
      if (!box.opened && gap <= REACH) order(`caisse:${box.id}`, BOXES[box.kind], pos, gap, { type: 'ramasser', containerId: box.id }, null);
    }
  }
  if (inRect(unit.pos, mission.exitZone)) {
    const pos = rectCenter(mission.exitZone);
    // À pied devant chez lui, rentrer passe d'abord : une voiture garée là ne doit pas lui voler la touche.
    const gap = unit.vehicleId === null ? -1 : distance(unit.pos, pos);
    add('rentrer', 'Rentrer à la planque', pos, gap, { type: 'extract' }, checkWorldCommand(state, { type: 'extract' }));
  }
  if (unit.vehicleId === null) for (const place of placesOf(state)) if (place.near) atPlace(state, map, mission, unit, place, add);

  return found.sort((a, b) => a.gap - b.gap).slice(0, MOST).map(({ gap: _gap, ...rest }) => rest);
}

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
  const { vehicles, takenObjects } = state.traffic;
  // `checkVehicleOrder` ne lit que ces deux champs : aucun pas n'est en cours ici.
  const ctx = { state, map } as SimContext;
  const offer = (ref: number | string, label: string, pos: Vec2, gap: number) => {
    const what = { type: 'monter', vehicle: ref } as const;
    order(`voiture:${ref}`, label, pos, gap, what, checkVehicleOrder(ctx, unit, what));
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
  state: GameState, map: MapDef, mission: MissionState, unit: Unit, place: Place,
  add: (id: string, label: string, pos: Vec2, gap: number, command: Command, reason: RejectReason | null) => void,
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
      if (state.streets[streetId].owner !== 'joueur' || gap > MISSIONS.sortie.actionRange) return;
      const command = { type: 'defend_now', streetId } as const;
      add(`rue:${streetId}`, 'Défendre la rue maintenant', pos, gap, command, checkWorldCommand(state, command));
      return;
    }
    default:
      // planque, relais : `extract`. epicerie, site : leurs caisses.
  }
}
