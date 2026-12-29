/**
 * Venues de ceux qui ne sont pas du clan : un ami, un livreur, un receleur au rendez-vous. `world.startVisitor` les met dans la rue avec
 * `manId` null. Sa voiture est un appel de `traffic` : elle vient seule se garer, on ne lui donne pas `conduire` en route. À pied, on le guide.
 * Arrivé sans marché, `world` prend la suite (`endArrival` « reste ») : il suit, il aide, puis il repart. `rentre` : `world` le raccompagne.
 *
 * Un ami part de chez lui. Trop loin pour être déjà dans les rues du joueur, sa venue existe sans personne (`unitIds` vide) jusqu'à `memo.entreA` :
 * il entre alors hors de vue, du côté d'où il vient, et l'heure annoncée tient. Au-delà de `FAR.time`, il peut refuser (`tooFar`).
 */
import { COMBAT, ENEMIES, PHONE, PHONE_TEXTS, WEAPONS } from '../../data';
import { giveOrder } from '../combat';
import { findRoute, targetPos } from '../nav';
import { distance, isActive, newId, unitById, vehicleById } from '../query';
import { callStatus } from '../traffic';
import type { CharacterModelId, Contact, Deal, GameState, HeldWeaponId, RejectReason, SimContext, TextRef, Trip, TripRequest, Unit, Vec2, VehicleId } from '../types';
import { endArrival, startVisitor, type Arrival } from '../world';
import { contactById, nameOf } from './contacts';
import { frontOf } from './meetings';
import { isHosting } from './visits';
import { bossOf, note, spanOf, talk } from './people';
import { addMessage } from './messages';
import { dropTrip, forecastTrip, isCrowded, steer, tellTrip, travelTime, tripOf } from './trips';

const T = PHONE.trips, F = PHONE.friends;
const THINK_STEPS = 20;
/**
 * Venir de loin. Au-delà de `time` secondes, il refuse avec la chance `refuse`, sauf à partir de `relation` ; son refus tient `again`. Jusqu'à `walk` mètres il vient à
 * pied ; à moins de `near`, il est déjà dans les rues du joueur. Il entre dans la ville `lead` avant l'heure dite, `leadCar` s'il doit se garer. Le joueur a bougé de plus
 * de `moved` entre-temps : il fait le détour.
 */
const FAR = PHONE.loin;

/** Ce qu'un ami accepte de faire en se déplaçant, et la relation qu'il faut. */
export function checkGuest(state: GameState, contact: Contact, { purpose, mode }: TripRequest): RejectReason | null {
  if (contact.ref.type !== 'ami') return 'introuvable';
  if (state.phase !== 'mission' || !state.mission?.sortie?.player || state.mission.sortie.civic) return 'mauvaise_phase';
  const trip = tripOf(state, contact.id);
  if (trip) return purpose === 'rentrer' ? null : trip.purpose === purpose ? 'deja_en_route' : 'inutile';
  if (purpose === 'rentrer') return 'inutile';
  if (isHosting(state, contact)) return 'rendezvous_en_cours';
  if (contact.relation < (purpose === 'couvrir' ? F.favors.combat : purpose === 'amener_voiture' ? F.favors.voiture : F.favors.service)) return 'relation_insuffisante';
  if (mode === 'voiture' && !carOf(contact)) return 'introuvable';
  return isCrowded(state) ? 'trop_de_monde' : null;
}
/** Sa voiture à lui, null s'il marche. */
export const carOf = ({ ref }: Contact): VehicleId | null => (ref.type === 'ami' ? ((F.cars as Partial<Record<string, string>>)[ref.friendId] as VehicleId | undefined) ?? null : null);
export const modelOf = ({ ref, kind }: Contact): CharacterModelId =>
  (ref.type === 'ami' ? PHONE_TEXTS.friends[ref.friendId].model : PHONE.guests[ref.type === 'client' ? ref.clientId : kind] ?? 'passant_2');

/** Où est le joueur, vu de la rue : à l'étage, on compte jusqu'à son immeuble. */
const streetPos = (state: GameState): Vec2 | null => { const u = bossOf(state); return u && { x: u.pos.x, z: u.pos.z }; };
/** Sa porte. null : il n'a pas d'adresse connue. */
const homeOf = ({ ref }: Contact): Vec2 | null => (ref.type === 'ami' ? frontOf(PHONE_TEXTS.friends[ref.friendId].buildingId) : null);
/** Secondes de chez lui jusqu'au joueur : à pied tout près, sinon par les rues. Un trajet est cherché : une fois par demande. 0 : pas d'adresse. */
export function awayTime(ctx: SimContext, contact: Contact): number {
  const from = homeOf(contact), to = streetPos(ctx.state), gap = from && to ? distance(from, to) : 0;
  if (!from || !to || gap <= FAR.walk) return (gap * PHONE.meetings.detour) / (ENEMIES.habitant.speed * COMBAT.move.runMult);
  return (findRoute(ctx.map, from, to, 'voiture')?.length ?? gap * 1.4) / T.driveSpeed;
}
/** Trop loin, il refuse une fois sur deux, sauf un vrai ami. Rend ce qu'il dit, null s'il vient. Tiré à la demande ; son refus tient un moment. */
export function tooFar(ctx: SimContext, contact: Contact): TextRef | null {
  const { state } = ctx, { now } = state.time;
  if (contact.ref.type !== 'ami' || contact.relation >= FAR.relation || tripOf(state, contact.id)) return null;
  const time = awayTime(ctx, contact), still = now < Number(contact.memo.loinA ?? 0);
  if (time <= FAR.time || (!still && !ctx.rng.chance(FAR.refuse))) return null;
  if (!still) contact.memo.loinA = now + FAR.again;
  return talk(ctx, contact, 'reponse/trop_loin', { temps: spanOf(time) });
}

/** Il se met en route. `to` : un lieu fixe, sinon il va vers le joueur. null : pas de place dans la ville, l'appelant s'en passe. */
export function startGuest(ctx: SimContext, contact: Contact, purpose: Trip['purpose'], mode: Trip['mode'], to: Vec2 | null = null, deal: Deal | null = null, from: Vec2 | null = null): Trip | null {
  const { state } = ctx, { now } = state.time, boss = bossOf(state), goal = to ?? boss?.pos;
  if (!goal || !boss) return null;
  const old = tripOf(state, contact.id);
  if (old && purpose === 'rentrer') { sendOff(ctx, old); return old; }
  if (old) return null;
  const home = to || deal ? null : homeOf(contact), time = home ? awayTime(ctx, contact) : 0;
  if (home && distance(home, boss.pos) > FAR.near && time > leadOf(mode)) {
    // Encore loin : personne à montrer, seulement une heure d'arrivée.
    const away: Trip = {
      id: newId(state), contactId: contact.id, purpose, mode, manId: null, unitIds: [], carId: null, from: { ...home }, to: streetPos(state)!, stage: 'route', startedAt: now, arrivesAt: now + time,
      delay: 0, delayCause: null, dealId: null, incidentId: null, memo: { ordreA: 0, arretA: now, x: home.x, z: home.z, echecs: 0, trajet: time, entreA: now + time - leadOf(mode) },
    };
    state.phone.trips.push(away);
    tellTrip(ctx, away, 'part');
    return away;
  }
  const arrival = enter(ctx, contact, mode, goal, from ?? home), unit = unitById(state, arrival?.unitIds[0] ?? null);
  if (!arrival || !unit) return null;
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
/** Combien de temps avant l'heure dite il apparaît. */
const leadOf = (mode: Trip['mode']): number => (mode === 'voiture' ? FAR.leadCar : FAR.lead);
/** Il apparaît hors de vue, du côté de `from`. */
function enter(ctx: SimContext, contact: Contact, mode: Trip['mode'], to: Vec2, from: Vec2 | null): Arrival | null {
  const arrival = startVisitor(ctx, { name: nameOf(ctx.state, contact), model: modelOf(contact), car: mode === 'voiture' ? carOf(contact) ?? (PHONE.guests.car as VehicleId) : null, from, to: { ...to } });
  const unit = unitById(ctx.state, arrival?.unitIds[0] ?? null);
  if (unit) unit.memo.venue = true;
  return unit && arrival;
}
/** Encore loin : l'heure venue, il entre près du joueur. Celui-ci a changé de quartier : il fait le détour, et l'heure recule d'autant. */
function onHisWay(ctx: SimContext, t: Trip): void {
  const { state } = ctx, { now } = state.time, contact = contactById(state, t.contactId), at = streetPos(state);
  if (!at || !contact || now < Number(t.memo.entreA)) return;
  const moved = distance(t.to, at), later = moved > FAR.moved ? (moved * PHONE.meetings.detour) / T.driveSpeed : 0, from = t.to;
  if (later) t.to = at;
  const arrival = later ? null : enter(ctx, contact, t.mode, bossOf(state)!.pos, t.from), unit = unitById(state, arrival?.unitIds[0] ?? null);
  if (!arrival || !unit) {
    // Personne ne peut entrer tout de suite, la rue est pleine ou le joueur est à l'étage : il attend au coin.
    if (later) t.from = { ...from };
    t.memo.entreA = now + later;
    t.arrivesAt = Math.max(t.arrivesAt, now + later + leadOf(t.mode));
    return;
  }
  delete t.memo.entreA;
  Object.assign(t, { unitIds: arrival.unitIds, carId: arrival.carId, mode: arrival.carId === null ? 'pied' : 'voiture', from: { ...unit.pos }, to: { ...at } });
  Object.assign(t.memo, { arretA: now, x: unit.pos.x, z: unit.pos.z });
  t.arrivesAt = now + travelTime(ctx, t, unit);
}
/** Venu se battre, il a de quoi. En repartant, il la range. */
function hold(unit: Unit | null, id: HeldWeaponId): void {
  if (!unit) return;
  const { melee, magSize, reserve } = WEAPONS[id];
  unit.weapon = melee ? { id, ammo: 0, magSize: 0, reserve: 0 } : { id, ammo: magSize, magSize, reserve };
}
/** Il s'en va : `world` le raccompagne hors de vue, à pied ou dans sa voiture. La venue est finie. */
export function sendOff(ctx: SimContext, t: Trip | null): void {
  if (!t || !ctx.state.phone.trips.includes(t)) return;
  if (t.purpose === 'couvrir' || t.purpose === 'rejoindre') hold(unitById(ctx.state, t.unitIds[0]), 'poings');
  // Le joueur est monté : elle n'est plus là où `traffic` l'avait garée. Elle n'est plus appelée, son conducteur la ramène lui-même.
  const car = t.memo.aBord === true ? vehicleById(ctx.state, t.carId) : null;
  if (car) delete car.memo.appel;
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
  const { state } = ctx, { now, tick } = state.time, unit = unitById(state, t.unitIds[0]), boss = bossOf(state), away = !t.unitIds.length;
  if (!away && (!unit || !isActive(unit))) return lose(ctx, t, unit);
  if (!boss || (tick + t.id) % THINK_STEPS !== 0) return;
  if (away || !unit) return now - t.startedAt > T.giveUpAfter + Number(t.memo.trajet) ? lost(ctx, t) : onHisWay(ctx, t);
  if (t.stage === 'sur_place') return stay(ctx, t, unit, boss);
  if (now - t.startedAt > T.giveUpAfter + Number(t.memo.trajet ?? 0)) return lost(ctx, t);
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
/** Trop long : il renonce, et il le dit. */
function lost(ctx: SimContext, t: Trip): void {
  const contact = contactById(ctx.state, t.contactId);
  cancelGuest(ctx, t);
  if (contact) addMessage(ctx, contact.id, 'lui', { text: talk(ctx, contact, 'message/perdu') });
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
  else if (t.dealId === null && t.memo.fixe !== true) {
    if (t.purpose === 'couvrir') hold(unit, F.weapon as HeldWeaponId);
    endArrival(ctx, t.unitIds, 'reste');
  }
}

/** Sur place. Un marché le retient ; au volant il conduit le joueur ; sinon `world` le fait suivre, et le laisse repartir. */
function stay(ctx: SimContext, t: Trip, unit: Unit, boss: Unit): void {
  const { state } = ctx, { now } = state.time, contact = contactById(state, t.contactId), since = now - Number(t.memo.surPlaceA);
  if (t.dealId !== null) return;
  if (unit.memo.visite === 'part') {
    if (t.purpose === 'couvrir' || t.purpose === 'rejoindre') hold(unit, 'poings');
    if (contact) addMessage(ctx, contact.id, 'lui', { text: talk(ctx, contact, 'message/au_revoir') }, true);
    dropTrip(ctx, t);
    return tellTrip(ctx, t, 'finie');
  }
  // « Rejoins-moi » : il ne sort son arme que pour se battre, sans inquiéter la rue le reste du temps.
  const armed = unit.order?.type === 'tirer';
  if (t.purpose === 'rejoindre' && armed !== (unit.weapon.id !== 'poings')) hold(unit, armed ? F.weapon as HeldWeaponId : 'poings');
  if (unit.vehicleId !== null) {
    if (boss.vehicleId === unit.vehicleId) return chauffeur(ctx, t, unit, unit.vehicleId);
    // Chauffeur d'un soir : il attend en bas et le reprend autant de fois qu'il veut.
    if (t.memo.chauffeur === true) {
      if (since <= F.hireTime && distance(unit.pos, boss.pos) <= F.hireRange) return;
      if (contact) addMessage(ctx, contact.id, 'lui', { text: talk(ctx, contact, 'message/au_revoir') }, true);
      return sendOff(ctx, t);
    }
    // Il l'a déposé, ou le joueur n'est jamais monté : il ne reste pas là toute la nuit.
    if (t.memo.aBord === true || since > T.curbTime || distance(unit.pos, boss.pos) > F.loseRange) sendOff(ctx, t);
    return;
  }
  if (t.memo.finA !== undefined ? now >= Number(t.memo.finA) : t.memo.fixe === true && since > F.stay) sendOff(ctx, t);
}
/** Le joueur est monté : un chauffeur le conduit là où mène son itinéraire, un autre lui laisse le volant. */
function chauffeur(ctx: SimContext, t: Trip, unit: Unit, carId: number): void {
  const { state } = ctx, { target } = state.nav, to = target && targetPos(state, ctx.map, target), car = vehicleById(state, carId);
  t.memo.aBord = true;
  // Garée par `traffic`, elle attendait : à deux à bord, elle roule de nouveau.
  if (car?.mode === 'gare') { car.mode = 'conduit'; state.traffic.gridVersion++; }
  // En montant, le joueur prend toujours le volant. Un chauffeur le garde : lui passe à côté, libre de ses mains.
  if (t.memo.chauffeur === true && car && car.seats[0] !== unit.id && car.seats.includes(unit.id)) {
    const [boss] = car.seats, u = unitById(state, boss);
    car.seats[car.seats.indexOf(unit.id)] = boss;
    car.seats[0] = unit.id;
    unit.action = 'conduit';
    if (u) u.action = 'passager';
  }
  if (!to || !car || car.seats[0] !== unit.id || distance(car.pos, to) < T.curbRange) return;
  if (unit.order?.type !== 'conduire' || distance(unit.order.to, to) > T.followGap) giveOrder(ctx, unit.id, { type: 'conduire', to: { ...to } });
}
/** Tombé, mort ou disparu. Un ami mort ne répondra plus jamais. */
function lose(ctx: SimContext, t: Trip, unit: Unit | null): void {
  const contact = contactById(ctx.state, t.contactId);
  dropTrip(ctx, t);
  if (!unit || unit.life === 'parti') return tellTrip(ctx, t, 'finie');
  tellTrip(ctx, t, 'perdue');
  if (contact) fallen(ctx, contact, unit);
}
/** Un ami à terre ou mort, en venant ou chez lui. */
export function fallen(ctx: SimContext, contact: Contact, unit: Unit): void {
  const { state } = ctx;
  if (contact.ref.type !== 'ami') return;
  if (unit.life === 'mort') { contact.gone = 'mort'; note(ctx, contact, 'mort'); return; }
  contact.memo.blesse = contact.awayUntil = state.time.now + F.hurtAway;
  note(ctx, contact, 'tombe');
  addMessage(ctx, contact.id, 'lui', { text: talk(ctx, contact, 'message/touche'), attachment: { type: 'lieu', target: { type: 'point', pos: { ...unit.pos } }, streetId: null } });
}
