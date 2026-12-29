/**
 * Rendez-vous et livraisons. Un marché vaut UNE commande qui existe déjà : `dealCommand` dit laquelle, `checkDeal` et `settleDeal` la
 * passent à son système. Prix, verrou, horaires, plafond du jour et bourse sont les siens, à l'instant de l'échange. Le téléphone ne
 * remplace que la condition « être devant le comptoir ».
 *
 * Trois façons. `rendezvous` : on se retrouve dans la rue, au risque d'un piège. `livraison` : on vient au joueur, ou à la planque.
 * `atelier` : personne à voir, c'est fait à l'heure dite.
 */
import { GOODS, PHONE } from '../../data';
import {
  addDirty, applyEconomyCommand, applyFinanceCommand, careFor, carePrice, checkCare, checkEconomyCommand, checkFinanceCommand, fencePrice, lawyerPrice, supplyPrice,
  vehiclePrices,
} from '../economy';
import { applyPropertyCommand, checkPropertyCommand, repaintPrice } from '../property';
import { distance, isActive, newId, streetAt, unitById } from '../query';
import type { Contact, ContactKind, Deal, DealWay, DealRequest, DealTerms, GameState, RejectReason, ServiceDef, SimContext, SystemCommand, Vec2 } from '../types';
import { getMap, meetingSpot, openTrap } from '../world';
import { changeRelation } from './bonds';
import { contactById, isServiceUnlocked, serviceOf } from './contacts';
import { wearLine } from './device';
import { sendOff, startGuest, tripOfDeal } from './guests';
import { addMessage } from './messages';
import { bossOf, note, spanOf, streetName, talk } from './people';
import { deviceOf } from './read';
import { checkLeftCar, checkTrip, startTrip } from './trips';

/** Ce qu'une annonce en ligne rapporte en plus. */
const ONLINE = PHONE.deals.onlineBonus;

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
const D = PHONE.deals;
const WAYS: Record<DealTerms['type'], readonly DealWay[]> = {
  vente: ['rendezvous', 'livraison'], outil: ['rendezvous', 'livraison'], avocat: ['atelier'], voiture: ['atelier'],
  reparer: ['atelier'], maquiller: ['atelier'], repeindre: ['atelier'], amener: ['livraison'], soin: ['rendezvous', 'livraison'],
};
const bringing = (vehicleId: number) => ({ purpose: 'amener_voiture', mode: 'voiture', vehicleId }) as const;
const WITH: Record<DealTerms['type'], readonly ContactKind[]> = {
  vente: ['receleur'], outil: ['receleur', 'boutique'], avocat: ['avocat'], voiture: ['concessionnaire'],
  reparer: ['mecanicien'], maquiller: ['mecanicien'], repeindre: ['mecanicien'], amener: ['homme', 'mecanicien'], soin: ['medecin'],
};
/** Le comptoir qui vient à lui, null pour un métier. */
const placeOf = (deal: Pick<Deal, 'serviceId'>): ServiceDef | null => getMap().services.find((s) => s.id === deal.serviceId) ?? null;

/** Prix affiché avant l'accord. Négatif : le joueur reçoit. Pure. */
export function quoteOf(state: GameState, terms: DealTerms): number {
  switch (terms.type) {
    case 'vente': {
      const sum = [...state.player.bag, ...state.finance.goods].reduce((n, g) => n + (terms.goodIds.includes(g.id) ? fencePrice(state, terms.fenceId, g) : 0), 0);
      return -(sum + (terms.online ? Math.round(sum * ONLINE) : 0));
    }
    case 'outil': return supplyPrice(state, terms.supplyId);
    case 'avocat': return lawyerPrice(state);
    case 'voiture': return terms.price;
    case 'reparer': return vehiclePrices(state, terms.vehicleId)?.repair ?? 0;
    case 'maquiller': return vehiclePrices(state, terms.vehicleId)?.disguise ?? 0;
    case 'repeindre': return repaintPrice(state);
    case 'soin': return carePrice(state);
    default: return 0;
  }
}

function checkTerms(state: GameState, terms: DealTerms, at: ServiceDef | null): RejectReason | null {
  if (terms.type === 'soin') return checkCare(state, terms.manId);
  if (terms.type === 'amener') return state.garage.some((v) => v.id === terms.vehicleId) ? null : checkLeftCar(state, terms.vehicleId);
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
export function checkRequest(state: GameState, contactId: string, { terms, way }: DealRequest): RejectReason | null {
  const contact = contactById(state, contactId);
  if (!contact || contact.gone) return 'introuvable';
  if (!contact.hasNumber) return 'numero_inconnu';
  if (!WITH[terms.type].includes(contact.kind)) return 'introuvable';
  // Sa voiture lui est amenée par un homme : une venue comme les autres.
  if (terms.type === 'amener') return checkTerms(state, terms, null) ?? checkTrip(state, contactId, bringing(terms.vehicleId));
  if (state.phone.deals.some((d) => d.contactId === contactId)) return 'rendezvous_en_cours';
  if (state.phone.deals.length >= D.max) return 'trop_de_monde';
  if (!WAYS[terms.type].includes(way)) return 'introuvable';
  const service = serviceOf(contact);
  if (service && !isServiceUnlocked(state, service)) return 'verrouille';
  const reason = checkTerms(state, terms, service);
  // Le médecin vient plus tard : être à bord, loin ou en danger n'empêche pas de l'appeler. Tout est recontrôlé devant lui.
  return terms.type === 'soin' && (reason === 'hors_de_portee' || reason === 'pas_au_calme') ? null : reason;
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
    case 'sell_goods': {
      const fence = state.finance.fences[command.fenceId], before = fence.bought, why = applyFinanceCommand(ctx, command, placeOf(deal));
      if (why || terms.type !== 'vente' || !terms.online) return why;
      // L'acheteur en ligne paie mieux. Cela compte dans ce que le receleur dépense par jour : le plafond ne bouge pas.
      const more = Math.round((fence.bought - before) * ONLINE);
      fence.bought += more;
      addDirty(ctx, more, 'vente');
      return null;
    }
    case 'buy_supply':
    case 'hire_lawyer': return applyFinanceCommand(ctx, command, placeOf(deal));
    case 'buy_car':
    case 'repaint_car': return applyPropertyCommand(ctx, command, true);
    case 'repair_vehicle':
    case 'disguise_vehicle': return applyEconomyCommand(ctx, command);
    default: return 'introuvable';
  }
}

// ---------------------------------------------------------------------------
// Déroulé
// ---------------------------------------------------------------------------

const tellDeal = (ctx: SimContext, deal: Deal, what: 'convenu' | 'sur_place' | 'conclu' | 'manque' | 'annule' | 'piege', reason: RejectReason | null = null): void =>
  ctx.emit({ type: 'phone_deal_changed', dealId: deal.id, contactId: deal.contactId, what, reason });
const isRare = (state: GameState, terms: DealTerms): boolean =>
  terms.type === 'vente' && [...state.player.bag, ...state.finance.goods].some((g) => terms.goodIds.includes(g.id) && GOODS[g.kind].rare);

/** Dans la rue seulement, avec un receleur. Une pièce rare en ligne attire du monde, une ligne écoutée attire la police. */
function trapFor(ctx: SimContext, contact: Contact, { terms, way }: DealRequest): Deal['trap'] {
  if (way !== 'rendezvous' || contact.kind !== 'receleur') return null;
  const { state } = ctx, online = terms.type === 'vente' && terms.online, tapped = deviceOf(state)?.watch === 'ecoute';
  const chance = D.trapChance * (online ? D.trapOnline * (isRare(state, terms) ? D.trapRare : 1) : 1);
  if (tapped && ctx.rng.chance(D.trapTapped)) return 'police';
  return ctx.rng.chance(Math.min(D.trapMax, chance)) ? (ctx.rng.chance(online ? D.trapPoliceOnline : D.trapPolice) ? 'police' : 'gang') : null;
}
const spotOf = (state: GameState, near: Vec2, service: ServiceDef | null): Vec2 => ({ ...(meetingSpot(state, near) ?? service?.pos ?? near) });

/** Prend rendez-vous après `checkRequest` : lieu, heure, piège éventuel, `phone_deal_changed` convenu. null : une voiture amenée, ou refusé. */
export function makeDeal(ctx: SimContext, contactId: string, request: DealRequest): Deal | null {
  const { state } = ctx, { terms, way } = request, contact = contactById(state, contactId);
  if (!contact || checkRequest(state, contactId, request)) return null;
  if (terms.type === 'amener') { startTrip(ctx, contactId, bringing(terms.vehicleId)); return null; }
  const { now } = state.time, service = serviceOf(contact), boss = state.phase === 'mission' ? bossOf(state) : null, [min, max] = D.delay[way];
  const pos = way === 'rendezvous' ? spotOf(state, boss?.pos ?? service?.pos ?? { x: 0, z: 0 }, service) : way === 'livraison' && boss ? { ...boss.pos } : null;
  const at = now + ctx.rng.range(min, max);
  const deal: Deal = {
    id: newId(state), contactId, serviceId: service?.id ?? null, terms: { ...terms }, way, stage: 'prevu', pos, streetId: way === 'rendezvous' && pos ? streetAt(getMap(), pos) : null,
    madeAt: now, at, until: at + D.wait, quote: quoteOf(state, terms), tripId: null, trap: trapFor(ctx, contact, request), memo: {},
  };
  state.phone.deals.push(deal);
  wearLine(ctx, 'marche', contactId);
  tellDeal(ctx, deal, 'convenu');
  if (way !== 'atelier') {
    addMessage(ctx, contactId, 'lui', {
      text: talk(ctx, contact, `marche/convenu/${deal.trap ? 'louche' : way}`, { rue: deal.streetId || deal.pos ? streetName(deal) : '', temps: spanOf(at - now) }),
      attachment: way === 'rendezvous' ? { type: 'lieu', target: { type: 'point', pos: { ...pos! } }, streetId: deal.streetId } : null, compromising: service?.kind === 'receleur',
    }, true);
  }
  return deal;
}
const drop = (state: GameState, deal: Deal): void => { state.phone.deals = state.phone.deals.filter((d) => d !== deal); };
/** Fini, d'une façon ou d'une autre : il s'en va, la liste se vide. */
function end(ctx: SimContext, deal: Deal, what: 'conclu' | 'manque' | 'annule' | 'piege', reason: RejectReason | null = null): void {
  sendOff(ctx, tripOfDeal(ctx.state, deal));
  drop(ctx.state, deal);
  tellDeal(ctx, deal, what, reason);
}
function tellHim(ctx: SimContext, deal: Deal, key: string): void {
  const contact = contactById(ctx.state, deal.contactId);
  if (contact) addMessage(ctx, contact.id, 'lui', { text: talk(ctx, contact, key, { rue: deal.streetId || deal.pos ? streetName(deal) : '' }) }, true);
}

/** Conclure se fait face à lui, ou à la planque. Annuler se fait de n'importe où. Pure. */
export function checkSettle(state: GameState, dealId: number, answer: 'conclure' | 'annuler'): RejectReason | null {
  const deal = state.phone.deals.find((d) => d.id === dealId);
  if (!deal || (deal.way === 'atelier' && answer === 'conclure')) return 'introuvable';
  if (answer === 'annuler') return null;
  if (deal.stage !== 'sur_place') return 'pas_encore_disponible';
  if (deal.pos === null) return state.phase === 'planque' ? checkDeal(state, deal) : 'hors_de_portee';
  const boss = state.phase === 'mission' ? bossOf(state) : null;
  if (!boss || !isActive(boss)) return 'hors_de_portee';
  return distance(boss.pos, placeNow(state, deal)!) <= D.range && boss.vehicleId === null ? checkDeal(state, deal) : 'hors_de_portee';
}
/** Où il se tient vraiment, sinon le lieu convenu. */
export function placeNow(state: GameState, deal: Deal): Vec2 | null {
  const trip = tripOfDeal(state, deal), unit = trip?.stage === 'sur_place' ? unitById(state, trip.unitIds[0]) : null;
  return unit?.pos ?? deal.pos;
}
export function applySettle(ctx: SimContext, dealId: number, answer: 'conclure' | 'annuler'): RejectReason | null {
  const { state } = ctx, deal = state.phone.deals.find((d) => d.id === dealId)!, contact = contactById(state, deal.contactId);
  if (answer === 'annuler') {
    end(ctx, deal, 'annule');
    changeRelation(ctx, contact, PHONE.relation.refused);
    tellHim(ctx, deal, 'marche/annule');
    return null;
  }
  const reason = settleDeal(ctx, deal);
  if (reason) return reason;
  done(ctx, deal);
  return null;
}
function done(ctx: SimContext, deal: Deal): void {
  const contact = contactById(ctx.state, deal.contactId);
  end(ctx, deal, 'conclu');
  const asked = ctx.state.phone.incidents.find((i) => i.memo.dealId === deal.id);
  if (asked) asked.memo.conclu = true;
  changeRelation(ctx, contact, PHONE.relation.meet);
  note(ctx, contact, `marche/${deal.terms.type}`);
}

/** Un pas : l'heure vient, il attend, il repart, ou c'était un piège. */
export function stepDeals(ctx: SimContext): void {
  const { state } = ctx;
  if (!state.phone.deals.length || state.time.tick % 10 !== 0) return;
  for (const deal of [...state.phone.deals]) stepDeal(ctx, deal);
}
function stepDeal(ctx: SimContext, deal: Deal): void {
  const { state } = ctx, { now } = state.time, contact = contactById(state, deal.contactId), boss = state.phase === 'mission' ? bossOf(state) : null, trip = tripOfDeal(state, deal);
  if (!contact) { drop(state, deal); return; }
  if (deal.stage === 'prevu') {
    if (deal.way === 'atelier') { if (now >= deal.at) workshop(ctx, deal); return; }
    // Le temps du trajet : il part avant l'heure.
    if (deal.pos && boss && !trip && deal.memo.parti !== true && now >= deal.at - D.leadTime) {
      deal.memo.parti = true;
      const fixed = deal.way === 'rendezvous';
      const made = startGuest(ctx, contact, fixed ? 'rendezvous' : 'livrer', fixed ? 'pied' : 'voiture', fixed ? deal.pos : null, deal) ?? (fixed ? null : startGuest(ctx, contact, 'livrer', 'pied', null, deal));
      deal.tripId = made?.id ?? null;
    }
    if (trip?.stage === 'sur_place') return present(ctx, deal);
    if (now < deal.at) return;
    // Il est en chemin, ou bien coincé : on l'attend un peu, puis il donne un point de rendez-vous.
    if (trip && now < deal.at + D.lateMax) return;
    if (deal.way === 'livraison' && deal.pos && boss) {
      sendOff(ctx, trip);
      if (trip) trip.dealId = null;
      deal.way = 'rendezvous';
      deal.pos = spotOf(state, boss.pos, placeOf(deal));
      deal.streetId = streetAt(getMap(), deal.pos);
      const text = talk(ctx, contact, 'marche/pas_livre', { rue: streetName(deal) });
      addMessage(ctx, contact.id, 'lui', { text, attachment: { type: 'lieu', target: { type: 'point', pos: { ...deal.pos } }, streetId: deal.streetId } }, true);
    } else if (deal.pos === null && state.phase !== 'planque') { if (now >= deal.until) missed(ctx, deal); return; }
    present(ctx, deal);
    return;
  }
  if (deal.trap && deal.pos && boss && distance(boss.pos, deal.pos) <= D.trapRange) {
    if (openTrap(ctx, deal)) { end(ctx, deal, 'piege'); note(ctx, contact, 'piege'); }
    // Pas encore de place pour eux : ils attendent, et l'échange avec.
    else if (now >= deal.until) { tellHim(ctx, deal, 'marche/grille'); end(ctx, deal, 'annule'); }
    return;
  }
  if (now >= deal.until) missed(ctx, deal);
}
function present(ctx: SimContext, deal: Deal): void {
  deal.stage = 'sur_place';
  deal.until = ctx.state.time.now + D.wait;
  tellDeal(ctx, deal, 'sur_place');
  tellHim(ctx, deal, deal.pos === null ? 'marche/porte' : 'marche/la');
}
function missed(ctx: SimContext, deal: Deal): void {
  changeRelation(ctx, contactById(ctx.state, deal.contactId), -D.relationLost);
  tellHim(ctx, deal, 'marche/manque');
  end(ctx, deal, 'manque');
}
/** Personne à voir : c'est fait, ou il dit pourquoi non. */
function workshop(ctx: SimContext, deal: Deal): void {
  deal.stage = 'sur_place';
  const reason = settleDeal(ctx, deal);
  if (!reason) { tellHim(ctx, deal, `marche/fait/${deal.terms.type}`); return done(ctx, deal); }
  tellHim(ctx, deal, reason === 'trop_cher' || reason === 'argent_propre' ? 'marche/sans_argent' : 'marche/impossible');
  end(ctx, deal, 'manque', reason);
}
/** La sortie finit : ce qui se passait dans la rue n'aura pas lieu. Ce qui vient à la planque ou se fait au garage continue. */
export function cancelStreetDeals(ctx: SimContext): void {
  for (const deal of [...ctx.state.phone.deals]) if (deal.pos !== null) { drop(ctx.state, deal); tellDeal(ctx, deal, 'annule'); }
}
