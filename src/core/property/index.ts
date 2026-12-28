/**
 * Biens, locataires, squat et voitures achetées. Propriétaire : dev-immobilier. Seul module à écrire dans `state.estate`.
 * `places` : lectures pures. `commands` : les 12 commandes. `tenants` : ce qui avance avec le temps. `interactions` : touche E.
 * V4 : `squat` : étapes. `lease` : bail, impayés, rôles, agence. `tenancy` : leurs 6 commandes et leur pas.
 */
import type { EstateState, MapDef, PropertyState, SimContext } from '../types';
import { V4_OPEN } from '../query';
import { stepTenancy } from './tenancy';
import { emptied, stepEstate } from './tenants';

export {
  extraBeds, garagePlaces, hideoutsOf, isFrozen, launderCapacity, lodgingLoyalty, propertyPrices, repaintPrice, workshopMult,
} from './places';
export { applyPropertyCommand, checkPropertyCommand, evictionPenalty, seizeProperty } from './commands';
export { propertyInteractions } from './interactions';
/** V5. Appartements d'immeuble : clé du logement et de l'immeuble, être chez soi. Pour `world`, `npc`, `crime`, le rendu et l'interface. */
export { atHome, hasHomeKey, hasTowerKey, homeOfProperty, isAtProperty, isOwnHome, propertyOfHome } from './keys';
/** V4. Squat par étapes, bail, services, agence. */
export { agencyCommission, applyTenancyCommand, checkTenancyCommand, tenantAllies } from './tenancy';
/** V4. Pour l'interface : prochains travaux d'un squat, et s'il sert déjà de planque. */
export { isLivable, nextWorks, squatOf } from './squat';

export function newEstate(map: MapDef): EstateState {
  return {
    list: Object.fromEntries(map.properties.map((p): [string, PropertyState] => [p.id, emptied()])),
    forSale: [], saleChangesAt: 0, agency: { active: false, since: 0 },
  };
}

/** Un pas, en dernier : loyers, humeur des locataires, squat, offres du concessionnaire. */
export function stepProperty(ctx: SimContext): void {
  stepEstate(ctx);
  if (V4_OPEN) stepTenancy(ctx);
}
