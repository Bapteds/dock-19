/** Business, revenus des rues, pièces de la planque, production hors ligne. */
import { BUSINESS, ECONOMY, HIDEOUT, STREETS } from '../../data';
import { noCost } from '../query';
import {
  BUSINESS_IDS, STREET_IDS,
  type BusinessId, type Cost, type GameState, type OfflineReport, type Resources, type RoomId, type SimContext,
} from '../types';
import { credit, gain, RESOURCE_KEYS, scaleCost, scaleResources } from './resources';

export function businessOutput(businessId: BusinessId, level: number): Resources {
  if (level <= 0) return noCost();
  return scaleResources(BUSINESS.types[businessId].outputPerMinute, BUSINESS.outputGrowth ** level);
}
export function businessUpgradeCost(state: GameState, businessId: BusinessId): Cost | null {
  const { level } = state.businesses[businessId];
  const data = BUSINESS.types[businessId];
  if (level >= BUSINESS.maxLevel) return null;
  return level === 0 ? { ...data.buildCost } : scaleCost(data.upgradeCost, BUSINESS.costGrowth ** level);
}
export function roomUpgradeCost(state: GameState, roomId: RoomId): Cost | null {
  const { level } = state.rooms[roomId];
  if (level >= HIDEOUT.maxLevel) return null;
  return scaleCost(HIDEOUT.rooms[roomId].baseCost, HIDEOUT.costGrowth ** level);
}

/** Ajoute une production au stock sans dépasser `capMinutes` ; ne retire jamais rien. Rend l'ajout réel. */
function store(state: GameState, id: BusinessId, minutes: number, capMinutes: number): Resources {
  const added = noCost();
  const business = state.businesses[id];
  if (business.level === 0 || business.streetId === null || state.streets[business.streetId].owner !== 'joueur') {
    return added;
  }
  const output = businessOutput(id, business.level);
  for (const key of RESOURCE_KEYS) {
    const room = Math.max(0, output[key] * capMinutes - business.stored[key]);
    added[key] = Math.min(output[key] * minutes, room);
    business.stored[key] += added[key];
  }
  return added;
}
/** Les rues tenues rapportent directement, sans récolte. */
function streetIncome(state: GameState, minutes: number): Resources {
  const total = noCost();
  for (const id of STREET_IDS) {
    if (state.streets[id].owner !== 'joueur') continue;
    total.money += STREETS[id].incomePerMinute * minutes;
    total.influence += STREETS[id].influencePerMinute * minutes;
  }
  return total;
}

export function stepProduction(ctx: SimContext): void {
  const minutes = ctx.dt / 60;
  for (const id of BUSINESS_IDS) store(ctx.state, id, minutes, BUSINESS.types[id].storageMinutes);
  credit(ctx.state, streetIncome(ctx.state, minutes));
}

/** Les business remplissent leur stock (à récolter), les rues versent directement. */
export function applyOffline(state: GameState, seconds: number): OfflineReport {
  const maxSeconds = ECONOMY.offline.maxHours * 3600;
  const counted = Number.isNaN(seconds) ? 0 : Math.min(Math.max(0, seconds), maxSeconds);
  const minutes = (counted / 60) * ECONOMY.offline.rate;
  const capMinutes = (maxSeconds / 60) * ECONOMY.offline.rate;
  const gained = streetIncome(state, minutes);
  credit(state, gained);
  for (const id of BUSINESS_IDS) {
    const added = store(state, id, minutes, Math.max(capMinutes, BUSINESS.types[id].storageMinutes));
    for (const key of RESOURCE_KEYS) gained[key] += added[key];
  }
  return { seconds: counted, gained };
}

/** Il y a au moins une unité entière à prendre. */
export function canCollect(state: GameState, id: BusinessId): boolean {
  return RESOURCE_KEYS.some((key) => state.businesses[id].stored[key] >= 1);
}
export function collect(ctx: SimContext, id: BusinessId): void {
  const business = ctx.state.businesses[id];
  const gained = business.stored;
  business.stored = noCost();
  gain(ctx, gained, 'recolte');
  ctx.emit({ type: 'business_collected', businessId: id, gained });
}
