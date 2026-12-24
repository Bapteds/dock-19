/**
 * Téléphone, côté argent. Propriétaire : dev-economie (vague 3). Seul fichier à écrire `state.phone.ledger`.
 * Rien d'ici ne tourne tant que `PHONE_OPEN` est faux. Travail à faire : docs/TELEPHONE-CONSIGNES.md, « dev-economie ».
 */
import type { EntityId, GameState, MarketOffer, RejectReason, SimContext, WeekStatement } from '../types';

/**
 * Un pas, en dernier dans `stepEconomy` : range les mouvements d'argent propre du pas dans le jour en cours, `PHONE.ledgerDays` au plus.
 * Jamais l'argent sale. Un événement de commande n'est vu d'aucun pas : comparer aussi `resources.money` à la note du pas précédent.
 */
export function stepLedger(_ctx: SimContext): void {}

/** Banque : solde, 7 jours, total des entrées et des sorties. Pure. null : rien à montrer. */
export function weekStatement(_state: GameState): WeekStatement | null {
  return null;
}
/** Marché noir : les `SUPPLY_IDS` pas encore à lui, au prix de `supplyPrice`, chez un comptoir débloqué. Pure. */
export function marketOffers(_state: GameState): MarketOffer[] {
  return [];
}
/** Le médecin peut soigner cet homme : blessé, au clan, pas en mission, et de quoi payer `PHONE.care.cost`. Pure. */
export function checkCare(_state: GameState, _manId: EntityId): RejectReason | null {
  return 'verrouille';
}
/** Il est passé : payer, puis raccourcir la guérison (`PHONE.care.timeMult`). Mêmes refus que `checkCare`. */
export function careFor(ctx: SimContext, manId: EntityId): RejectReason | null {
  return checkCare(ctx.state, manId);
}
