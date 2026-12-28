/** Voitures gardées à la planque : maquiller, réparer, vendre. `traffic` les range et les sort. */
import { ESTATE, TRAFFIC, VEHICLES } from '../../data';
import { garagePlaces, resaleOf, workshopMult } from '../property';
import { noCost } from '../query';
import type { Cost, EconomyCommand, EntityId, GameState, RejectReason, SimContext, StoredVehicle } from '../types';
import { addDirty, payFrom, priceReason } from './finance';
import { hardness } from './legacy';
import { gain } from './resources';

export type GarageCommand = Extract<EconomyCommand, { type: 'disguise_vehicle' | 'repair_vehicle' | 'sell_vehicle' }>;

const money = (amount: number): Cost => ({ ...noCost(), money: amount });

/** Places libres, tous garages réunis : planque et biens « garage ». Le détail par lieu : `property.garagePlaces`. */
export function garageRoom(state: GameState): number {
  return garagePlaces(state).reduce((sum, p) => sum + Math.max(0, p.total - p.used), 0);
}
/**
 * Ce que rapporte la vente, dans chaque bourse. Volée : tout est sale. Achetée : elle a des papiers et se revend sur son prix neuf, mais jamais
 * plus cher qu'elle n'a coûté, et l'argent sale qui l'a payée ressort sale (`property.resaleOf`).
 */
function saleOf(state: GameState, car: StoredVehicle): { clean: number; dirty: number } {
  const { hp, value } = VEHICLES[car.model], bought = car.origin === 'achetee';
  const worth = Math.round((bought ? value * ESTATE.cars.priceMult * ESTATE.resaleShare : value * TRAFFIC.garage.sellMult) * Math.min(1, Math.max(0, car.hp / hp)));
  return bought ? resaleOf(state, car, worth) : { clean: 0, dirty: worth };
}
/** Prix des trois gestes, pour l'interface. `repair` vaut 0 si elle est intacte, `sell` 0 si personne n'en veut. */
export function vehiclePrices(state: GameState, vehicleId: EntityId): { disguise: number; repair: number; sell: number } | null {
  const car = state.garage.find((v) => v.id === vehicleId);
  if (!car) return null;
  const { hp } = VEHICLES[car.model], { disguiseCost, repairCostPerHp } = TRAFFIC.garage, { clean, dirty } = saleOf(state, car);
  const hard = 1 + hardness(state);
  // Un bien « atelier » répare moins cher.
  return {
    disguise: Math.round(disguiseCost * hard),
    repair: Math.ceil(Math.max(0, hp - car.hp) * repairCostPerHp * workshopMult(state) * hard),
    sell: clean + dirty,
  };
}
/** Le business garage tourne : construit, dans une rue tenue. */
function hasWorkshop(state: GameState): boolean {
  const { level, streetId } = state.businesses.garage;
  return level > 0 && streetId !== null && state.streets[streetId].owner === 'joueur';
}

export function checkGarage(state: GameState, { type, vehicleId }: GarageCommand): RejectReason | null {
  const car = state.garage.find((v) => v.id === vehicleId);
  const prices = vehiclePrices(state, vehicleId);
  if (!car || !prices) return 'introuvable';
  switch (type) {
    case 'disguise_vehicle':
      if (!hasWorkshop(state)) return 'verrouille';
      if (car.disguised) return 'inutile';
      return priceReason(state, money(prices.disguise), 'libre');
    case 'repair_vehicle':
      if (prices.repair <= 0) return 'inutile';
      return priceReason(state, money(prices.repair), 'libre');
    case 'sell_vehicle':
      // Un corps dans le coffre : l'acheteur l'ouvrirait. Il faut d'abord l'en sortir.
      if (state.npc.bodies.some((b) => b.vehicleId === car.id)) return 'bien_occupe';
      return prices.sell > 0 ? null : 'inutile';
  }
}

/** Déjà contrôlée par `checkGarage`. */
export function applyGarage(ctx: SimContext, { type, vehicleId }: GarageCommand): RejectReason | null {
  const { state } = ctx;
  const car = state.garage.find((v) => v.id === vehicleId);
  const prices = vehiclePrices(state, vehicleId);
  if (!car || !prices) return 'introuvable';
  switch (type) {
    case 'disguise_vehicle':
      if (!payFrom(ctx, money(prices.disguise), 'libre', 'achat')) return 'trop_cher';
      car.disguised = true;
      break;
    case 'repair_vehicle':
      if (!payFrom(ctx, money(prices.repair), 'libre', 'achat')) return 'trop_cher';
      car.hp = VEHICLES[car.model].hp;
      break;
    case 'sell_vehicle': {
      const { clean, dirty } = saleOf(state, car);
      state.garage = state.garage.filter((v) => v !== car);
      state.stats.voitures_vendues++;
      gain(ctx, money(clean), 'vente');
      addDirty(ctx, dirty, 'vente');
      break;
    }
  }
  return null;
}
