/**
 * Biens, locataires, squat et voitures achetées. Propriétaire : dev-immobilier. Seul module à écrire dans `state.estate`.
 * `places` : lectures pures. `commands` : les 12 commandes. `tenants` : ce qui avance avec le temps. `interactions` : touche E.
 */
import type { EstateState, MapDef, PropertyState, SimContext } from '../types';
import { emptied, stepEstate } from './tenants';

export {
  extraBeds, garagePlaces, hideoutsOf, isFrozen, launderCapacity, lodgingLoyalty, propertyPrices, repaintPrice, workshopMult,
} from './places';
export { applyPropertyCommand, checkPropertyCommand, seizeProperty } from './commands';
export { propertyInteractions } from './interactions';

export function newEstate(map: MapDef): EstateState {
  return {
    list: Object.fromEntries(map.properties.map((p): [string, PropertyState] => [p.id, emptied()])),
    forSale: [], saleChangesAt: 0,
  };
}

/** Un pas, en dernier : loyers, humeur des locataires, squat, offres du concessionnaire. */
export function stepProperty(ctx: SimContext): void {
  stepEstate(ctx);
}
