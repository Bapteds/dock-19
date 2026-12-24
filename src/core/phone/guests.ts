/**
 * Venues de ceux qui ne sont pas du clan : un ami, un livreur, un receleur au rendez-vous. `world.startVisitor` les met dans la rue avec
 * `manId` null. Sa voiture est un appel de `traffic` : elle vient seule se garer, on ne lui donne pas `conduire` en route. À pied, on le guide.
 * Arrivé sans marché, `world` prend la suite (`endArrival` « reste ») : il suit, il aide, puis il repart. `rentre` : `world` le raccompagne.
 */
import { PHONE, PHONE_TEXTS } from '../../data';
import { giveOrder } from '../combat';
import { targetPos } from '../nav';
import { distance, isActive, newId, unitById, vehicleById } from '../query';
import { callStatus } from '../traffic';
import type { CharacterModelId, Contact, Deal, GameState, RejectReason, SimContext, Trip, TripRequest, Unit, Vec2, VehicleId } from '../types';
import { endArrival, startVisitor } from '../world';
import { contactById, nameOf } from './contacts';
import { bossOf, note, talk } from './people';
import { addMessage } from './messages';
import { dropTrip, forecastTrip, isCrowded, steer, tellTrip, travelTime, tripOf } from './trips';

const T = PHONE.trips, F = PHONE.friends;
const THINK_STEPS = 20;

/** Ce qu'un ami accepte de faire en se déplaçant, et la relation qu'il faut. */
export function checkGuest(state: GameState, contact: Contact, { purpose, mode }: TripRequest): RejectReason | null {
  if (contact.ref.type !== 'ami') return 'introuvable';
  if (state.phase !== 'mission' || !state.mission?.sortie?.player || state.mission.sortie.civic) return 'mauvaise_phase';
  const trip = tripOf(state, contact.id);
  if (trip) return purpose === 'rentrer' ? null : trip.purpose === purpose ? 'deja_en_route' : 'inutile';
  if (purpose === 'rentrer') return 'inutile';
  if (contact.relation < (purpose === 'couvrir' ? F.favors.combat : purpose === 'amener_voiture' ? F.favors.voiture : F.favors.service)) return 'relation_insuffisante';
  if (mode === 'voiture' && !carOf(contact)) return 'introuvable';
  return isCrowded(state) ? 'trop_de_monde' : null;
}
/** Sa voiture à lui, null s'il marche. */
export const carOf = ({ ref }: Contact): VehicleId | null => (ref.type === 'ami' ? ((F.cars as Partial<Record<string, string>>)[ref.friendId] as VehicleId | undefined) ?? null : null);
const modelOf = ({ ref, kind }: Contact): CharacterModelId =>
  (ref.type === 'ami' ? PHONE_TEXTS.friends[ref.friendId].model : ((PHONE.guests as Partial<Record<string, string>>)[kind] as CharacterModelId | undefined) ?? 'passant_2');

/** Il se met en route. `to` : un lieu fixe, sinon il va vers le joueur. null : pas de place dans la ville, l'appelant s'en passe. */
export function startGuest(ctx: SimContext, contact: Contact, purpose: Trip['purpose'], mode: Trip['mode'], to: Vec2 | null = null, deal: Deal | null = null, from: Vec2 | null = null): Trip | null {
  const { state } = ctx, { now } = state.time, boss = bossOf(state), goal = to ?? boss?.pos;
  if (!goal || !boss) return null;
  const old = tripOf(state, contact.id);
  if (old && purpose === 'rentrer') { sendOff(ctx, old); return old; }
  if (old) return null;
  const arrival = startVisitor(ctx, { name: nameOf(state, contact), model: modelOf(contact), car: mode === 'voiture' ? carOf(contact) ?? (PHONE.guests.car as VehicleId) : null, from, to: { ...goal } });
  const unit = unitById(state, arrival?.unitIds[0] ?? null);
  if (!arrival || !unit) return null;
  unit.memo.venue = true;
  const trip: Trip = {
    id: newId(state), contactId: contact.id, purpose, mode: arrival.carId === null ? 'pied' : 'voiture', manId: null, unitIds: arrival.unitIds, carId: arrival.carId,
    from: { ...unit.pos }, to: { ...goal }, stage: 'route', startedAt: now, arrivesAt: now, delay: 0, delayCause: null, dealId: deal?.id ?? null, incidentId: null,
    memo: { ordreA: 0, arretA: now, x: unit.pos.x, z: unit.pos.z, echecs: 0, ...(to && { fixe: true }) },
  };
  trip.arrivesAt = now + travelTime(ctx, trip, unit);
  state.phone.trips.push(trip);
  tellTrip(ctx, trip, 'part');
  return trip;
}
/** Il s'en va : `world` le raccompagne hors de vue, à pied ou dans sa voiture. La venue est finie. */
export function sendOff(ctx: SimContext, t: Trip | null): void {
  if (!t || !ctx.state.phone.trips.includes(t)) return;
  endArrival(ctx, t.unitIds, 'rentre');
  dropTrip(ctx, t);
  tellTrip(ctx, t, 'finie');
}
export function cancelGuest(ctx: SimContext, t: Trip): void {
  tellTrip(ctx, t, 'annulee');
  sendOff(ctx, t);
}
export const tripOfDeal = (state: GameState, deal: Deal): Trip | null => state.phone.trips.find((t) => t.dealId === deal.id) ?? null;

export function stepGuest(ctx: SimContext, t: Trip): void {
  const { state } = ctx, { now, tick } = state.time, unit = unitById(state, t.unitIds[0]), boss = bossOf(state);
  if (!unit || !isActive(unit)) return lose(ctx, t, unit);
  if (!boss || (tick + t.id) % THINK_STEPS !== 0) return;
  if (t.stage === 'sur_place') return stay(ctx, t, unit, boss);
  const contact = contactById(state, t.contactId);
  if (now - t.startedAt > T.giveUpAfter) {
    cancelGuest(ctx, t);
    if (contact) addMessage(ctx, contact.id, 'lui', { text: talk(ctx, contact, 'message/perdu') });
    return;
  }
  if (t.memo.fixe !== true) t.to = { ...boss.pos };
  const call = callStatus(state, t.carId), driving = unit.vehicleId !== null;
  if (driving && call === 'route') return forecastTrip(ctx, t, unit, vehicleById(state, unit.vehicleId)?.pos ?? unit.pos);
  // Garé : « viens me chercher » attend au volant, les autres finissent à pied.
  if (driving && t.purpose === 'chercher' && distance(unit.pos, boss.pos) <= T.walkRange) return arrive(ctx, t, unit);
  if (!driving) t.mode = 'pied';
  if (!driving && distance(unit.pos, t.to) <= T.arriveRange) return arrive(ctx, t, unit);
  if (driving) giveOrder(ctx, unit.id, { type: 'aller', to: { ...t.to }, run: true });
  else steer(ctx, t, unit);
  forecastTrip(ctx, t, unit, unit.pos);
}
function arrive(ctx: SimContext, t: Trip, unit: Unit): void {
  const contact = contactById(ctx.state, t.contactId), { now } = ctx.state.time;
  t.stage = 'sur_place';
  t.arrivesAt = t.memo.surPlaceA = now;
  t.delay = 0;
  t.delayCause = null;
  tellTrip(ctx, t, 'arrive');
  if (contact?.ref.type === 'ami' && t.dealId === null) note(ctx, contact, t.purpose === 'amener_voiture' ? 'pretee' : t.purpose === 'chercher' ? 'cherche' : 'venu');
  if (unit.vehicleId !== null) { if (contact) addMessage(ctx, contact.id, 'lui', { text: talk(ctx, contact, 'message/devant') }); return; }
  giveOrder(ctx, unit.id, { type: 'attendre' });
  // Sa voiture reste au joueur s'il la prend ; sinon il repart avec.
  if (t.purpose === 'amener_voiture') t.memo.finA = now + F.lendStay;
  else if (t.dealId === null && t.memo.fixe !== true) endArrival(ctx, t.unitIds, 'reste');
}

/** Sur place. Un marché le retient ; au volant il conduit le joueur ; sinon `world` le fait suivre, et le laisse repartir. */
function stay(ctx: SimContext, t: Trip, unit: Unit, boss: Unit): void {
  const { state } = ctx, { now } = state.time, contact = contactById(state, t.contactId), since = now - Number(t.memo.surPlaceA);
  if (t.dealId !== null) return;
  if (unit.memo.visite === 'part') {
    if (contact) addMessage(ctx, contact.id, 'lui', { text: talk(ctx, contact, 'message/au_revoir') }, true);
    dropTrip(ctx, t);
    return tellTrip(ctx, t, 'finie');
  }
  if (unit.vehicleId !== null) {
    if (boss.vehicleId === unit.vehicleId) return chauffeur(ctx, t, unit, unit.vehicleId);
    // Il l'a déposé, ou le joueur n'est jamais monté : il ne reste pas là toute la nuit.
    if (t.memo.aBord === true || since > T.curbTime || distance(unit.pos, boss.pos) > F.loseRange) sendOff(ctx, t);
    return;
  }
  if (t.memo.finA !== undefined ? now >= Number(t.memo.finA) : t.memo.fixe === true && since > F.stay) sendOff(ctx, t);
}
/** Le joueur est monté : il le conduit là où mène son itinéraire. */
function chauffeur(ctx: SimContext, t: Trip, unit: Unit, carId: number): void {
  const { state } = ctx, { target } = state.nav, to = target && targetPos(state, ctx.map, target), car = vehicleById(state, carId);
  t.memo.aBord = true;
  if (!to || !car || car.seats[0] !== unit.id || distance(car.pos, to) < T.curbRange) return;
  if (unit.order?.type !== 'conduire' || distance(unit.order.to, to) > T.followGap) giveOrder(ctx, unit.id, { type: 'conduire', to: { ...to } });
}
/** Tombé, mort ou disparu. Un ami mort ne répondra plus jamais. */
function lose(ctx: SimContext, t: Trip, unit: Unit | null): void {
  const { state } = ctx, contact = contactById(state, t.contactId);
  dropTrip(ctx, t);
  if (!unit || unit.life === 'parti') return tellTrip(ctx, t, 'finie');
  tellTrip(ctx, t, 'perdue');
  if (!contact || contact.ref.type !== 'ami') return;
  if (unit.life === 'mort') { contact.gone = 'mort'; note(ctx, contact, 'mort'); return; }
  contact.awayUntil = state.time.now + F.hurtAway;
  note(ctx, contact, 'tombe');
  addMessage(ctx, contact.id, 'lui', { text: talk(ctx, contact, 'message/touche'), attachment: { type: 'lieu', target: { type: 'point', pos: { ...unit.pos } }, streetId: null } });
}
