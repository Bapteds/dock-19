/**
 * Les 12 commandes. En planque, tout se règle à distance. En ville, acheter, vendre, rénover ou changer d'usage se fait
 * devant la porte, une voiture neuve chez le concessionnaire. Un locataire se joint de partout.
 */
import { ESTATE, MISSIONS, VEHICLES } from '../../data';
import { canPay, payFrom } from '../economy';
import { gain } from '../economy/resources';
import { playerUnit } from '../player/move';
import { V4_OPEN, distance, isActive, isUpstairs, newId, plateOf } from '../query';
import type {
  EventOf, GameState, PropertyCommand, PropertyDef, PropertyState, Purse, RejectReason, SellerId, SimContext, Vec2, VehicleId,
} from '../types';
import { getMap } from '../world';
import {
  SELLER_IDS, cleanPart, hpOf, isAtDisplay, isAtSeller, isBanned, isSellerOpen, keepPapers, offerOf, purseOf, removeOffer,
} from './dealers';
import { isAtProperty, isInFlat } from './keys';
import { TENANCY, cash, moveIn, spread } from './lease';
import {
  HIDEOUT_PLACE, garagePlaces, isFrozen, propertyDef, propertyPrices, rehouse, repaintPrice,
} from './places';
import { newSquat } from './squat';
import { emptied, letOut } from './tenants';

/** null s'il peut payer, sinon la raison : pas assez, ou pas dans la bonne bourse. */
export function short(state: GameState, money: number, purse: Purse): RejectReason | null {
  if (canPay(state, cash(money), purse)) return null;
  return purse === 'propre' && canPay(state, cash(money), 'libre') ? 'argent_propre' : 'trop_cher';
}
/** Le personnage est à pied devant ce point, dans la rue. */
export function isAt(state: GameState, pos: Vec2): boolean {
  const unit = playerUnit(state);
  return unit !== null && isActive(unit) && unit.vehicleId === null && !isUpstairs(unit.pos) && distance(unit.pos, pos) <= MISSIONS.sortie.interactDistance;
}
export const away = (state: GameState, pos: Vec2 | undefined): RejectReason | null =>
  state.phase === 'planque' || (pos && isAt(state, pos)) ? null : 'hors_de_portee';
/** Même chose pour un bien : devant sa porte ou, s'il est dans un immeuble, chez lui. */
export const awayFrom = (state: GameState, def: PropertyDef): RejectReason | null =>
  state.phase === 'planque' || isAtProperty(state, def, true) ? null : 'hors_de_portee';
/** Il y est : le bien ne change pas de main sous ses pieds. */
function standsIn(state: GameState, def: PropertyDef): boolean {
  const unit = playerUnit(state);
  return unit !== null && isInFlat(unit, def);
}
export const dealer = () => getMap().services.find((s) => s.kind === 'concessionnaire');

/**
 * `met` : le vendeur ou le mécanicien est venu, par un rendez-vous ou une livraison (`phone/deals.ts`). Voitures seulement. Il remplace
 * « être devant », et rien d'autre : verrou, place, prix et bourse ne changent pas.
 */
export function checkPropertyCommand(state: GameState, c: PropertyCommand, met = false): RejectReason | null {
  if (c.type === 'buy_car') return checkBuyCar(state, c, met);
  if (c.type === 'repaint_car' || c.type === 'move_car') return checkCar(state, c, met);
  const def = propertyDef(c.propertyId), s = state.estate.list[c.propertyId];
  if (!def || !s) return 'introuvable';
  const { estate, unlocks } = state;
  const prices = propertyPrices(state, def.id)!;
  switch (c.type) {
    case 'buy_property':
      if (s.tenure === 'achete') return 'inutile';
      return locked(state, def) ?? awayFrom(state, def) ?? short(state, prices.buy, 'propre');
    case 'squat_property':
      if (s.tenure !== 'aucune' || !ESTATE.kinds[def.kind].uses.includes('planque')) return 'inutile';
      if (locked(state, def)) return 'verrouille';
      if (Object.values(estate.list).filter((o) => o.tenure === 'squat').length >= ESTATE.squat.max) return 'deja_fait';
      // On l'occupe en y entrant, jamais depuis la planque.
      return isAtProperty(state, def, true) ? null : 'hors_de_portee';
    case 'leave_squat':
      return s.tenure === 'squat' ? null : 'introuvable';
    default:
  }
  if (!unlocks.includes('immobilier') && s.tenure === 'aucune') return 'verrouille';
  if (s.tenure !== 'achete') return 'introuvable';
  if (isFrozen(state, def.id)) return 'bien_gele';
  switch (c.type) {
    case 'sell_property':
      if (s.tenant) return 'bien_occupe';
      // Dedans, il en sort d'abord : l'acheteur ne le trouve pas chez lui.
      if (standsIn(state, def)) return 'hors_de_portee';
      return awayFrom(state, def) ?? (rehouse(state, def.id) ? null : 'garage_plein');
    case 'set_property_use':
      if (s.use === c.use || !ESTATE.kinds[def.kind].uses.includes(c.use)) return 'inutile';
      if (s.tenant) return 'bien_occupe';
      return awayFrom(state, def) ?? (rehouse(state, def.id) ? null : 'garage_plein');
    case 'renovate_property':
      if (s.level >= ESTATE.renovation.max) return 'niveau_max';
      return awayFrom(state, def) ?? short(state, prices.renovate, 'propre');
    case 'accept_tenant':
      if (s.tenant) return 'bien_occupe';
      return s.use === 'location' && s.candidate ? null : 'introuvable';
    case 'answer_tenant':
      if (!s.tenant) return 'introuvable';
      return s.tenant.complaintUntil === null ? 'inutile' : short(state, prices.complaint, 'propre');
    case 'evict_tenant':
      return s.tenant ? null : 'introuvable';
  }
}

function locked(state: GameState, def: PropertyDef): RejectReason | null {
  const open = state.unlocks.includes('immobilier') && (def.kind !== 'villa' || state.unlocks.includes('villas'));
  return open ? null : 'verrouille';
}
/** Celles du Salon gardent leur peinture. */
const OWN_PAINT: ReadonlySet<VehicleId> = new Set(ESTATE.dealers.salon.models);
/** Il reste une place à cet endroit. */
function room(state: GameState, place: string): RejectReason | null {
  const p = garagePlaces(state).find((o) => o.place === place);
  if (!p) return 'introuvable';
  if (!p.total) return 'verrouille';
  return p.used < p.total ? null : 'garage_plein';
}
/** Les nouveaux vendeurs n'attendent aucun jalon : une place de garage suffit. Seulement sur place, aux heures. */
function checkNewSeller(state: GameState, c: Extract<PropertyCommand, { type: 'buy_car' }>, id: SellerId): RejectReason | null {
  if (!SELLER_IDS.includes(id)) return 'introuvable';
  const offer = offerOf(state, id, c.index);
  if (!offer) return 'introuvable';
  if (!isAtSeller(state, getMap(), id) && !isAtDisplay(state, getMap(), id, c.index)) return 'hors_de_portee';
  if (!isSellerOpen(state, id)) return 'pas_encore_disponible';
  if (isBanned(state, id)) return 'respect_insuffisant';
  // Il est en voiture avec le joueur : personne au comptoir.
  if (state.estate.testDrive?.dealerId === id) return 'pas_au_calme';
  // Pas de garage du tout : le même refus qu'un garage plein.
  const full = room(state, c.place);
  return (full === 'verrouille' ? 'garage_plein' : full) ?? short(state, offer.price, purseOf(id));
}
function checkBuyCar(state: GameState, c: Extract<PropertyCommand, { type: 'buy_car' }>, met: boolean): RejectReason | null {
  if (c.dealerId) return checkNewSeller(state, c, c.dealerId);
  if (!state.unlocks.includes('concessionnaire')) return 'verrouille';
  const offer = state.estate.forSale[c.index];
  if (!offer) return 'introuvable';
  return (met ? null : away(state, dealer()?.pos)) ?? room(state, c.place) ?? short(state, offer.price, 'propre');
}
function checkCar(state: GameState, c: Extract<PropertyCommand, { type: 'repaint_car' | 'move_car' }>, met: boolean): RejectReason | null {
  const car = state.garage.find((v) => v.id === c.vehicleId);
  if (!car) return 'introuvable';
  const far = met ? null : away(state, propertyDef(car.place)?.door);
  if (c.type === 'move_car') return car.place === c.place ? 'inutile' : room(state, c.place) ?? far;
  if (!Number.isInteger(c.tint) || c.tint < 0 || c.tint >= ESTATE.cars.tints) return 'introuvable';
  if (OWN_PAINT.has(car.model)) return 'inutile';
  return car.tint === c.tint ? 'inutile' : far ?? short(state, repaintPrice(state), 'libre');
}

/** Réputation perdue à le mettre dehors, 0 s'il doit un loyer entier : personne ne plaint un mauvais payeur. Pure. Pour l'interface aussi. */
export function evictionPenalty(state: GameState, propertyId: string): number {
  const t = state.estate.list[propertyId]?.tenant, prices = propertyPrices(state, propertyId);
  return V4_OPEN && t && prices && t.owed < prices.rent * TENANCY.badPayer ? TENANCY.evictReputation : 0;
}
export function applyPropertyCommand(ctx: SimContext, c: PropertyCommand, met = false): RejectReason | null {
  const { state } = ctx;
  const reason = checkPropertyCommand(state, c, met);
  if (reason) return reason;
  if (c.type === 'buy_car' && c.dealerId) {
    const { dealerId } = c, offer = offerOf(state, dealerId, c.index)!, purse = purseOf(dealerId), clean = cleanPart(state, offer.price, purse);
    if (!payFrom(ctx, cash(offer.price), purse, 'achat')) return 'trop_cher';
    removeOffer(state, dealerId, c.index);
    const id = newId(state);
    state.garage.push({ id, model: offer.model, hp: hpOf(offer), disguised: false, tint: offer.tint, origin: 'achetee', plate: plateOf(id), place: c.place });
    keepPapers(state, id, offer.price, clean);
    ctx.emit({ type: 'car_bought', vehicleId: id, model: offer.model, price: offer.price });
    return null;
  }
  if (c.type === 'buy_car') {
    const [offer] = state.estate.forSale.slice(c.index, c.index + 1);
    if (!payFrom(ctx, cash(offer.price), 'propre', 'achat')) return 'argent_propre';
    state.estate.forSale.splice(c.index, 1);
    const id = newId(state);
    state.garage.push({
      id, model: offer.model, hp: VEHICLES[offer.model].hp, disguised: false, tint: offer.tint,
      origin: 'achetee', plate: plateOf(id), place: c.place,
    });
    ctx.emit({ type: 'car_bought', vehicleId: id, model: offer.model, price: offer.price });
    return null;
  }
  if (c.type === 'repaint_car' || c.type === 'move_car') {
    const car = state.garage.find((v) => v.id === c.vehicleId)!;
    if (c.type === 'move_car') { car.place = c.place; return null; }
    if (!payFrom(ctx, cash(repaintPrice(state)), 'libre', 'achat')) return 'trop_cher';
    car.tint = c.tint;
    car.disguised = true;
    return null;
  }
  const { propertyId } = c, s = state.estate.list[propertyId], prices = propertyPrices(state, propertyId)!;
  const changed = (change: EventOf<'property_changed'>['change']) => { ctx.emit({ type: 'property_changed', propertyId, change }); return null; };
  switch (c.type) {
    case 'buy_property':
      if (!payFrom(ctx, cash(prices.buy), 'propre', 'immobilier')) return 'argent_propre';
      // Il rachète son squat : la planque reste ouverte.
      Object.assign(s, { ...emptied(), tenure: 'achete', use: s.use, since: state.time.now, paid: prices.buy });
      return changed('achat');
    case 'sell_property':
      closeGarage(state, propertyId);
      Object.assign(s, emptied());
      gain(ctx, cash(prices.sell), 'immobilier');
      return changed('vente');
    case 'squat_property':
      Object.assign(s, { ...emptied(), tenure: 'squat', use: 'planque', since: state.time.now, squat: V4_OPEN ? newSquat(ctx) : null });
      changed('squat');
      if (s.squat?.occupants) ctx.emit({ type: 'squat_changed', propertyId, stage: s.squat.stage, what: 'occupants' });
      return null;
    case 'leave_squat':
      Object.assign(s, emptied());
      return changed('usage');
    case 'set_property_use':
      closeGarage(state, propertyId);
      s.use = c.use;
      letOut(state, s);
      return changed('usage');
    case 'renovate_property':
      if (!payFrom(ctx, cash(prices.renovate), 'propre', 'immobilier')) return 'argent_propre';
      s.level++;
      s.paid += prices.renovate;
      return changed('renovation');
    case 'accept_tenant':
      moveIn(ctx, propertyId, s);
      return null;
    case 'answer_tenant': {
      if (!payFrom(ctx, cash(prices.complaint), 'propre', 'immobilier')) return 'argent_propre';
      const tenant = s.tenant!;
      tenant.complaintUntil = null;
      tenant.mood = Math.min(100, tenant.mood + ESTATE.tenant.answeredMood);
      return null;
    }
    case 'evict_tenant':
      // Mettre dehors un bon payeur se sait. Un mauvais payeur, personne ne le reproche.
      if (evictionPenalty(state, propertyId)) {
        spread(ctx, propertyDef(propertyId)!, 'menace', TENANCY.factWeight.expulsion, TENANCY.evictReputation);
      }
      letOut(state, s);
      ctx.emit({ type: 'tenant_event', propertyId, what: 'part' });
      return null;
  }
}

/** Ses voitures vont dans les autres garages, ou s'entassent à la planque plutôt que d'être perdues. */
function closeGarage(state: GameState, place: string): void {
  const to = rehouse(state, place);
  for (const car of state.garage) if (car.place === place) car.place = to?.get(car.id) ?? HIDEOUT_PLACE;
}

/** Le fisc prend un bien : perdu, sans remboursement. Pour `economy`. */
export function seizeProperty(ctx: SimContext, propertyId: string): void {
  const s: PropertyState | undefined = ctx.state.estate.list[propertyId];
  if (s?.tenure !== 'achete') return;
  closeGarage(ctx.state, propertyId);
  Object.assign(s, emptied());
  ctx.emit({ type: 'property_changed', propertyId, change: 'saisie' });
}
