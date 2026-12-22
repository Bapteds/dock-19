/** Revenus par minute, vrais ou promis. Les promesses passent par les mêmes calculs, sur un état où l'affaire serait faite. */
import { businessIncome, shopIncome, streetIncome } from '../core/economy';
import type { BusinessId, GameState, Resources, ShopId, StreetId } from '../core/types';

export const businessAt = (s: GameState, id: BusinessId, level: number): Resources =>
  businessIncome({ ...s, businesses: { ...s.businesses, [id]: { ...s.businesses[id], level } } }, id);
export const shopAt = (s: GameState, id: ShopId, deal: 'menace' | 'protection'): number =>
  shopIncome({ ...s, shops: { ...s.shops, [id]: { ...s.shops[id], status: 'protege', deal } } }, id);
export const streetHeld = (s: GameState, id: StreetId): Resources =>
  streetIncome({ ...s, streets: { ...s.streets, [id]: { ...s.streets[id], owner: 'joueur' } } }, id);
