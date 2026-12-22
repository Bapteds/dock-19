/** Voitures gardées à la planque : maquiller, réparer, vendre. `traffic` les range et les sort. */
import { TRAFFIC, VEHICLES } from '../../data';
import { canAfford, noCost } from '../query';
import type { Cost, EconomyCommand, EntityId, GameState, RejectReason, SimContext } from '../types';
import { gain, pay } from './resources';

export type GarageCommand = Extract<EconomyCommand, { type: 'disguise_vehicle' | 'repair_vehicle' | 'sell_vehicle' }>;

const money = (amount: number): Cost => ({ ...noCost(), money: amount });

/** Places libres. 0 tant que le garage de la planque n'est pas ouvert : à lire avant de ranger une voiture. */
export function garageRoom(state: GameState): number {
  return state.unlocks.includes('garage_planque') ? Math.max(0, TRAFFIC.garage.size - state.garage.length) : 0;
}
/** Prix des trois gestes, pour l'interface. `repair` vaut 0 si elle est intacte, `sell` 0 si personne n'en veut. */
export function vehiclePrices(state: GameState, vehicleId: EntityId): { disguise: number; repair: number; sell: number } | null {
  const car = state.garage.find((v) => v.id === vehicleId);
  if (!car) return null;
  const { hp, value } = VEHICLES[car.model];
  const { disguiseCost, repairCostPerHp, sellMult } = TRAFFIC.garage;
  return {
    disguise: disguiseCost,
    repair: Math.ceil(Math.max(0, hp - car.hp) * repairCostPerHp),
    sell: Math.round(value * sellMult * Math.min(1, Math.max(0, car.hp / hp))),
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
      return canAfford(state, money(prices.disguise)) ? null : 'trop_cher';
    case 'repair_vehicle':
      if (prices.repair <= 0) return 'inutile';
      return canAfford(state, money(prices.repair)) ? null : 'trop_cher';
    case 'sell_vehicle':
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
      if (!pay(ctx, money(prices.disguise), 'achat')) return 'trop_cher';
      car.disguised = true;
      break;
    case 'repair_vehicle':
      if (!pay(ctx, money(prices.repair), 'achat')) return 'trop_cher';
      car.hp = VEHICLES[car.model].hp;
      break;
    case 'sell_vehicle':
      state.garage = state.garage.filter((v) => v !== car);
      state.stats.voitures_vendues++;
      gain(ctx, money(prices.sell), 'vente');
      break;
  }
  return null;
}
