/** Business, revenus des rues et des commerçants, pièces de la planque, production hors ligne. */
import { ACTIONS, BUSINESS, CROWD, DISTRICTS, ECONOMY, HIDEOUT, SHOPS, STREETS } from '../../data';
import { reputationMult } from '../crowd/reputation';
import { noCost } from '../query';
import {
  BUSINESS_IDS, SHOP_IDS, STREET_IDS,
  type BusinessId, type Cost, type GameState, type OfflineReport, type Resources, type RoomId, type ShopId,
  type SimContext, type StreetId,
} from '../types';
import { CITY } from '../world/city';
import { creditDirty, isFrozen } from './finance';
import { hardPrice, legacyBonus } from './legacy';
import { credit, gain, RESOURCE_KEYS, scaleCost, scaleResources } from './resources';

/** Production nue, sans le bureau. Ce qui tombe vraiment : `businessIncome`. */
export function businessOutput(businessId: BusinessId, level: number): Resources {
  if (level <= 0) return noCost();
  return scaleResources(BUSINESS.types[businessId].outputPerMinute, BUSINESS.outputGrowth ** level);
}
/** Le bureau tient les comptes des business et des rackets, pas ceux des rues. */
function officeMult(state: GameState): number {
  return HIDEOUT.rooms.bureau.incomeMultByLevel[state.rooms.bureau.level];
}
/** Par minute, bureau compris. */
export function businessIncome(state: GameState, businessId: BusinessId): Resources {
  const output = businessOutput(businessId, state.businesses[businessId].level);
  output.money *= officeMult(state);
  output.influence *= 1 + legacyBonus(state, 'influence');
  return output;
}
/** Par minute, quartier contrôlé compris. 0 si la rue n'est pas tenue. */
export function streetIncome(state: GameState, id: StreetId): Resources {
  const total = noCost();
  if (state.streets[id].owner !== 'joueur') return total;
  const { district, incomePerMinute, influencePerMinute } = STREETS[id];
  total.money = incomePerMinute * (state.districts[district].controlled ? DISTRICTS[district].controlledIncomeMult : 1);
  total.influence = influencePerMinute * (1 + legacyBonus(state, 'influence'));
  return total;
}
/** Argent par minute d'un commerçant sous accord. La terreur le fait payer plus, la protection un peu moins. */
export function shopIncome(state: GameState, id: ShopId): number {
  const { status, deal } = state.shops[id];
  const shop = CITY.shops.find((s) => s.id === id);
  if (status !== 'protege' || !shop) return 0;
  const { reputation } = state.districts[STREETS[shop.streetId].district];
  return SHOPS[id].incomePerMinute * (deal === 'protection' ? ACTIONS.racket.protectionMult : 1)
    * reputationMult(reputation, CROWD.effects.racketMultAtMin, 1) * officeMult(state);
}
/** Prix du quartier : meilleur avec du respect, pire avec la terreur. */
function localPrice(state: GameState, streetId: StreetId): number {
  const { priceMultAtMin, priceMultAtMax } = CROWD.effects;
  return reputationMult(state.districts[STREETS[streetId].district].reputation, priceMultAtMin, priceMultAtMax);
}

export function businessUpgradeCost(state: GameState, businessId: BusinessId): Cost | null {
  const { level, streetId } = state.businesses[businessId];
  const data = BUSINESS.types[businessId];
  if (level >= BUSINESS.maxLevel) return null;
  return hardPrice(state, level === 0 ? { ...data.buildCost }
    : scaleCost(data.upgradeCost, BUSINESS.costGrowth ** level * (streetId ? localPrice(state, streetId) : 1)));
}
export function roomUpgradeCost(state: GameState, roomId: RoomId): Cost | null {
  const { level } = state.rooms[roomId];
  if (level >= HIDEOUT.maxLevel) return null;
  return hardPrice(state, scaleCost(HIDEOUT.rooms[roomId].baseCost, HIDEOUT.costGrowth ** level));
}

/** Ajoute une production au stock sans dépasser `capMinutes` ; ne retire jamais rien. Rend l'ajout réel. */
function store(state: GameState, id: BusinessId, minutes: number, capMinutes: number): Resources {
  const added = noCost();
  const business = state.businesses[id];
  if (business.level === 0 || business.streetId === null || state.streets[business.streetId].owner !== 'joueur' || isFrozen(state, id)) {
    return added;
  }
  const output = businessIncome(state, id);
  for (const key of RESOURCE_KEYS) {
    const room = Math.max(0, output[key] * capMinutes - business.stored[key]);
    added[key] = Math.min(output[key] * minutes, room);
    business.stored[key] += added[key];
  }
  return added;
}
/** Rues tenues et commerçants : versés directement, sans récolte. L'argent du racket est sale. Rend le total. */
function payDirectIncome(state: GameState, minutes: number): Resources {
  const total = noCost();
  for (const id of STREET_IDS) {
    if (state.streets[id].owner !== 'joueur') continue;
    const { money, influence } = streetIncome(state, id);
    total.money += money * minutes;
    total.influence += influence * minutes;
  }
  credit(state, total);
  let racket = 0;
  for (const id of SHOP_IDS) if (state.shops[id].status === 'protege') racket += shopIncome(state, id) * minutes;
  creditDirty(state, racket);
  total.money += racket;
  return total;
}

export function stepProduction(ctx: SimContext): void {
  const minutes = ctx.dt / 60;
  for (const id of BUSINESS_IDS) store(ctx.state, id, minutes, BUSINESS.types[id].storageMinutes);
  payDirectIncome(ctx.state, minutes);
}

/** Les business remplissent leur stock (à récolter), les rues et les commerçants versent directement. */
export function applyOffline(state: GameState, seconds: number): OfflineReport {
  const maxSeconds = ECONOMY.offline.maxHours * 3600;
  const counted = Number.isNaN(seconds) ? 0 : Math.min(Math.max(0, seconds), maxSeconds);
  const minutes = (counted / 60) * ECONOMY.offline.rate;
  const capMinutes = (maxSeconds / 60) * ECONOMY.offline.rate;
  // Les commerçants paient, sans appeler : leurs échéances suivent `time.now`, qui n'avance pas hors ligne.
  const gained = payDirectIncome(state, minutes);
  for (const id of BUSINESS_IDS) {
    const added = store(state, id, minutes, Math.max(capMinutes, BUSINESS.types[id].storageMinutes));
    for (const key of RESOURCE_KEYS) gained[key] += added[key];
  }
  return { seconds: counted, gained };
}

/** Il y a au moins une unité entière à prendre. */
export function canCollect(state: GameState, id: BusinessId): boolean {
  return !isFrozen(state, id) && RESOURCE_KEYS.some((key) => state.businesses[id].stored[key] >= 1);
}
export function collect(ctx: SimContext, id: BusinessId): void {
  const business = ctx.state.businesses[id];
  const gained = business.stored;
  business.stored = noCost();
  gain(ctx, gained, 'recolte');
  ctx.emit({ type: 'business_collected', businessId: id, gained });
}
