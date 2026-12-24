/**
 * Rendez-vous et livraisons. Un marché vaut UNE commande qui existe déjà : `dealCommand` dit laquelle, `checkDeal` et `settleDeal` la
 * passent à son système. Prix, verrou, horaires, plafond du jour et bourse sont les siens, à l'instant de l'échange. Le téléphone ne
 * remplace que la condition « être devant le comptoir ».
 *
 * Fait en vague 1 : la correspondance, le contrôle, l'échange. À écrire (dev-telephone, vague 3) : prendre rendez-vous, venir, attendre,
 * tomber dans un piège (`stepDeals`).
 */
import {
  applyEconomyCommand, applyFinanceCommand, careFor, checkCare, checkEconomyCommand, checkFinanceCommand, fencePrice, lawyerPrice, supplyPrice,
  vehiclePrices,
} from '../economy';
import { applyPropertyCommand, checkPropertyCommand, repaintPrice } from '../property';
import type { ContactKind, Deal, DealRequest, DealTerms, GameState, RejectReason, ServiceDef, SimContext, SystemCommand } from '../types';
import { getMap } from '../world';
import { contactById, isServiceUnlocked, serviceOf } from './contacts';

/** La commande que vaut ce marché, null si l'offre a disparu ou si aucune commande n'est en jeu (`amener`, `soin`). Pure. */
export function dealCommand(state: GameState, terms: DealTerms): SystemCommand | null {
  switch (terms.type) {
    case 'vente': return { type: 'sell_goods', fenceId: terms.fenceId, goodIds: [...terms.goodIds] };
    case 'outil': return { type: 'buy_supply', supplyId: terms.supplyId };
    case 'avocat': return { type: 'hire_lawyer' };
    case 'voiture': {
      const { model, tint, price, place } = terms;
      const index = state.estate.forSale.findIndex((o) => o.model === model && o.tint === tint && o.price === price);
      return index < 0 ? null : { type: 'buy_car', index, place };
    }
    case 'reparer': return { type: 'repair_vehicle', vehicleId: terms.vehicleId };
    case 'maquiller': return { type: 'disguise_vehicle', vehicleId: terms.vehicleId };
    case 'repeindre': return { type: 'repaint_car', vehicleId: terms.vehicleId, tint: terms.tint };
    default: return null;
  }
}
const WITH: Record<DealTerms['type'], readonly ContactKind[]> = {
  vente: ['receleur'], outil: ['receleur', 'boutique'], avocat: ['avocat'], voiture: ['concessionnaire'],
  reparer: ['mecanicien'], maquiller: ['mecanicien'], repeindre: ['mecanicien'], amener: ['homme', 'mecanicien'], soin: ['medecin'],
};
/** Le comptoir qui vient à lui, null pour l'atelier et le soin. */
const placeOf = (deal: Pick<Deal, 'serviceId'>): ServiceDef | null => getMap().services.find((s) => s.id === deal.serviceId) ?? null;

/** Prix affiché avant l'accord. Négatif : le joueur reçoit. Pure. */
export function quoteOf(state: GameState, terms: DealTerms): number {
  switch (terms.type) {
    case 'vente': return -[...state.player.bag, ...state.finance.goods].reduce((sum, g) => sum + (terms.goodIds.includes(g.id) ? fencePrice(state, terms.fenceId, g) : 0), 0);
    case 'outil': return supplyPrice(state, terms.supplyId);
    case 'avocat': return lawyerPrice(state);
    case 'voiture': return terms.price;
    case 'reparer': return vehiclePrices(state, terms.vehicleId)?.repair ?? 0;
    case 'maquiller': return vehiclePrices(state, terms.vehicleId)?.disguise ?? 0;
    case 'repeindre': return repaintPrice(state);
    default: return 0;
  }
}

function checkTerms(state: GameState, terms: DealTerms, at: ServiceDef | null): RejectReason | null {
  if (terms.type === 'soin') return checkCare(state, terms.manId);
  if (terms.type === 'amener') return state.garage.some((v) => v.id === terms.vehicleId) ? null : 'introuvable';
  const command = dealCommand(state, terms);
  if (!command) return 'introuvable';
  switch (command.type) {
    case 'sell_goods':
    case 'buy_supply':
    case 'hire_lawyer': return at ? checkFinanceCommand(state, command, at) : 'introuvable';
    case 'buy_car': return at ? checkPropertyCommand(state, command, true) : 'introuvable';
    case 'repaint_car': return checkPropertyCommand(state, command, true);
    case 'repair_vehicle':
    case 'disguise_vehicle': return checkEconomyCommand(state, command);
    default: return 'introuvable';
  }
}
/** Peut-on convenir de ce marché avec ce contact ? Mêmes refus que devant lui, à cet instant. Pure. */
export function checkRequest(state: GameState, contactId: string, { terms }: DealRequest): RejectReason | null {
  const contact = contactById(state, contactId);
  if (!contact || contact.gone) return 'introuvable';
  if (!contact.hasNumber) return 'numero_inconnu';
  if (!WITH[terms.type].includes(contact.kind)) return 'introuvable';
  if (state.phone.deals.some((d) => d.contactId === contactId)) return 'rendezvous_en_cours';
  const service = serviceOf(contact);
  if (service && !isServiceUnlocked(state, service)) return 'verrouille';
  return checkTerms(state, terms, service);
}
/** L'échange peut-il se faire maintenant ? Tout est recontrôlé : l'argent a pu partir, l'objet être vendu ailleurs. Pure. */
export function checkDeal(state: GameState, deal: Deal): RejectReason | null {
  return deal.stage === 'sur_place' ? checkTerms(state, deal.terms, placeOf(deal)) : 'pas_encore_disponible';
}
/** L'échange : la commande du système, telle quelle. `amener` : rien ici, la voiture arrive par une venue. */
export function settleDeal(ctx: SimContext, deal: Deal): RejectReason | null {
  const { state } = ctx, reason = checkDeal(state, deal), { terms } = deal;
  if (reason || terms.type === 'amener') return reason;
  if (terms.type === 'soin') return careFor(ctx, terms.manId);
  const command = dealCommand(state, terms)!;
  switch (command.type) {
    case 'sell_goods':
    case 'buy_supply':
    case 'hire_lawyer': return applyFinanceCommand(ctx, command, placeOf(deal));
    case 'buy_car':
    case 'repaint_car': return applyPropertyCommand(ctx, command, true);
    case 'repair_vehicle':
    case 'disguise_vehicle': return applyEconomyCommand(ctx, command);
    default: return 'introuvable';
  }
}

/** Prend rendez-vous après `checkRequest` : lieu, heure, piège éventuel, `phone_deal_changed` convenu. dev-telephone, vague 3. */
export function makeDeal(_ctx: SimContext, _contactId: string, _request: DealRequest): Deal | null {
  return null;
}
/** Un pas : l'heure vient, il attend, il repart, ou c'était un piège. dev-telephone, vague 3. */
export function stepDeals(_ctx: SimContext): void {}
