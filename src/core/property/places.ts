/**
 * Lectures de l'immobilier : bases, lits, garages, blanchiment, prix. Tout est pur et sans tirage.
 * N'importe ni `player` ni l'index d'`economy` : `traffic`, `world` et `economy` s'en servent.
 */
import { ESTATE, FINANCE, TRAFFIC, type EstateData } from '../../data';
import { crimePriceMult } from '../crime';
import { hardness, legacyBonus } from '../economy/legacy';
import { V4_OPEN } from '../query';
import type { EntityId, GameState, HomeLevel, PropertyDef, PropertyState, PropertyUse, StoredVehicle } from '../types';
import { getMap } from '../world';
import { homeOfProperty } from './keys';
import { hasReached, isLivable } from './squat';

export const HIDEOUT_PLACE = 'planque';

export function propertyDef(id: string): PropertyDef | null {
  return getMap().properties.find((p) => p.id === id) ?? null;
}
const uses = (s: PropertyState | undefined, use: PropertyUse): boolean => s?.tenure === 'achete' && s.use === use;
/** Biens de la carte dont l'état passe ce test. */
function defsWhere(state: GameState, test: (s: PropertyState) => boolean): PropertyDef[] {
  return getMap().properties.filter((p) => { const s = state.estate.list[p.id]; return s !== undefined && test(s); });
}

/** Le fisc a gelé ce bien : il ne rapporte plus et toute commande est refusée. */
export function isFrozen(state: GameState, propertyId: string): boolean {
  const { stage, targetId } = state.finance;
  return targetId === propertyId && (stage === 'gel' || stage === 'saisie');
}

/** Biens qui servent de planque, squat aménagé compris : `world` en fait des points de départ et de retour. Pure. */
export function hideoutsOf(state: GameState): string[] {
  return defsWhere(state, (s) => (s.tenure === 'squat' && isLivable(s)) || uses(s, 'planque')).map((p) => p.id);
}
/** Lits en plus pour les hommes. Pour `economy.maxMen`. Pure. */
export function extraBeds(state: GameState): number {
  return lodgingBeds(state) + defsWhere(state, (s) => s.tenure === 'squat' && V4_OPEN && hasReached(s, 'confortable')).length * ESTATE.squat.comfortBeds;
}
const lodgingBeds = (state: GameState): number =>
  defsWhere(state, (s) => uses(s, 'logement')).reduce((sum, p) => sum + ESTATE.kinds[p.kind].beds, 0);
/** Loyauté gagnée par jour et par homme quand l'équipe est logée, 0 sinon. Pour `economy`. */
export function lodgingLoyalty(state: GameState): number {
  return lodgingBeds(state) > 0 ? ESTATE.uses.logement.loyaltyPerDay : 0;
}
/** Part du prix d'une réparation ou d'une peinture : moins cher dès qu'un bien sert d'atelier. Pour `economy` et l'interface. */
export function workshopMult(state: GameState): number {
  return defsWhere(state, (s) => uses(s, 'atelier')).length ? ESTATE.uses.atelier.repairMult : 1;
}
/** Argent sale qu'un bien loué peut blanchir par jour, 0 sinon. Pure. Pour `economy`. */
export function launderCapacity(state: GameState, propertyId: string): number {
  const def = propertyDef(propertyId), s = state.estate.list[propertyId];
  if (!def || !uses(s, 'location') || !s.tenant || isFrozen(state, propertyId)) return 0;
  const { property, propertyPerLevel } = FINANCE.launder;
  return Math.round(property[def.kind] * (1 + propertyPerLevel * s.level));
}

// --- Voitures ---------------------------------------------------------------------------------

/** La toute première voiture volée ouvre le garage : elle y entre, même si la récompense n'est pas encore touchée. */
const hideoutGarageOpen = (s: GameState) => s.unlocks.includes('garage_planque') || s.milestones.premier_volant.status !== 'en_cours';

/**
 * Places de voiture : 'planque' (celles de la V2, 0 tant que son garage est fermé) ou un bien « garage ». Une voiture
 * achetée garde sa place pendant qu'elle roule : elle doit toujours pouvoir rentrer.
 */
export function garagePlaces(state: GameState): { place: string; total: number; used: number }[] {
  const out = state.traffic.vehicles.filter((v) => v.memo.achetee === true && v.mode !== 'epave');
  const used = (place: string) => state.garage.filter((v) => v.place === place).length
    + out.filter((v) => (v.memo.place ?? HIDEOUT_PLACE) === place).length;
  return [
    { place: HIDEOUT_PLACE, total: hideoutGarageOpen(state) ? TRAFFIC.garage.size + legacyBonus(state, 'places_garage') : 0 },
    ...defsWhere(state, (s) => uses(s, 'garage')).map((p) => ({ place: p.id, total: ESTATE.kinds[p.kind].cars })),
  ].map((p) => ({ ...p, used: used(p.place) }));
}
/**
 * Où ranger une voiture qui rentre : sa place, sinon la première libre. `kept` : achetée, sa place lui est réservée, et
 * à défaut elle reste à la planque, un peu serrée, plutôt que perdue.
 */
export function placeForReturn(state: GameState, own: string, kept: boolean): string | null {
  const places = garagePlaces(state);
  const free = places.filter((p) => p.used - (kept && p.place === own ? 1 : 0) < p.total);
  return (free.find((p) => p.place === own) ?? free[0])?.place ?? (kept ? HIDEOUT_PLACE : null);
}
/** Nouvelle place de chaque voiture d'un garage qui ferme. null s'il en reste une dehors. */
export function rehouse(state: GameState, place: string): Map<EntityId, string> | null {
  const cars: StoredVehicle[] = state.garage.filter((v) => v.place === place);
  const free = garagePlaces(state).filter((p) => p.place !== place).flatMap((p) => new Array<string>(Math.max(0, p.total - p.used)).fill(p.place));
  return cars.length > free.length ? null : new Map(cars.map((v, i) => [v.id, free[i]]));
}

// --- Prix ------------------------------------------------------------------------------------

/** Un appartement d'immeuble se paie selon le standing de son immeuble, dans `estate.json`. Les autres biens gardent le prix de leur genre. */
function standing(def: PropertyDef): number {
  const { standing: mult } = ESTATE as EstateData & { standing?: Partial<Record<HomeLevel, number>> }, home = homeOfProperty(def);
  return (home && mult?.[home.level]) ?? 1;
}
/**
 * Prix et revenus d'un bien dans son état actuel, pour l'interface. `rent` : par jour, au loyer demandé, avec son locataire s'il
 * y en a un, avant la commission de l'agence. Un crime dans ses murs baisse achat et revente ; le notaire et la dureté
 * de la ville, l'achat seulement : loyers, travaux et revente restent ceux de la première ville.
 */
export function propertyPrices(state: GameState, propertyId: string): {
  buy: number; sell: number; renovate: number; rent: number; complaint: number;
} | null {
  const def = propertyDef(propertyId), s = state.estate.list[propertyId];
  if (!def || !s) return null;
  const kind = ESTATE.kinds[def.kind], mult = standing(def), price = kind.price * mult, rent = kind.rent * mult, { costShare, valueShare, rentPerLevel } = ESTATE.renovation;
  const full = rent * (1 + rentPerLevel * s.level), crime = crimePriceMult(state, def.buildingId);
  const sell = Math.round(price * (1 + valueShare * s.level) * ESTATE.resaleShare * crime);
  return {
    buy: Math.round(price * crime * (1 + hardness(state)) * (1 + legacyBonus(state, 'prix_biens'))),
    // Jamais plus que ce qu'il a coûté : acheter après un crime puis revendre ne rapporte rien.
    sell: s.tenure === 'achete' ? Math.min(sell, s.paid) : sell,
    renovate: Math.round(price * costShare),
    rent: Math.round(full * s.rentShare * (s.tenant ? ESTATE.tenants[s.tenant.kind].rentMult : 1)),
    complaint: Math.round(full * ESTATE.tenant.complaintCostShare),
  };
}
export function repaintPrice(state: GameState): number {
  return Math.round(ESTATE.cars.repaintCost * workshopMult(state));
}
