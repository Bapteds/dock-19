/**
 * Venues : quelqu'un se déplace en vrai vers le joueur. `world/arrivals.ts` le met dans la ville et l'en retire ; ici on le conduit.
 *
 * Tant que `unit.memo.venue` est posé, `ai/squad.ts` ne lui donne aucun ordre ; `world.endArrival(ctx, ids, 'reste')` l'efface et il
 * suit le joueur comme les autres. Un homme déjà dehors peut aussi être renvoyé : `rentrer`.
 *
 * Loin du joueur, il avance sur son trajet sans ordre (`away.ts`).
 *
 * `amener_voiture` : une voiture du garage, ou la dernière que le joueur a quittée en ville (`traffic.lastCar`). Pour celle-là il y va d'abord
 * à pied : `memo.auto` est la voiture, `memo.reste` le temps de la ramener. Au volant, ces notes s'effacent et c'est une venue comme une autre.
 */
import { COMBAT, PHONE } from '../../data';
import { applySquadCommand, joinSquad } from '../ai';
import { giveOrder } from '../combat';
import { findRoute } from '../nav';
import { areHostile, distance, inRect, isActive, newId, rectCenter, rectDistance, unitById, vehicleById } from '../query';
import type { GameState, Order, RejectReason, SimContext, Trip, TripDelay, TripRequest, Unit, Vec2, Vehicle } from '../types';
import { execBoard } from '../traffic';
import { checkArrival, endArrival, startArrival } from '../world';
import { openBases } from '../world/turf';
import { aimOf, isBeyond, legTime, roam } from './away';
import { contactById } from './contacts';
import { cancelGuest, checkGuest, startGuest, stepGuest } from './guests';
import { bossOf, inPlay, manOf, note, speak, talk, unitOf, whereIs } from './people';
import { addMessage } from './messages';

const T = PHONE.trips;
/** Prévision et ordres : une fois par seconde, chacun à son tour. */
const THINK_STEPS = 20;

export const tripOf = (state: GameState, contactId: string): Trip | null => state.phone.trips.find((t) => t.contactId === contactId) ?? null;
/** Trop de monde en route ? Un ami devant chez lui, pas encore rencontré, n'est pas une venue. */
export const isCrowded = ({ phone }: GameState): boolean => phone.trips.filter((t) => t.memo.croise !== true).length >= T.max;
/** Il vient vers le joueur, il ne s'en va pas. */
export const isComingTrip = (t: Trip): boolean => t.purpose !== 'rentrer';

/** Celle que le joueur a laissée en ville, si on peut la lui ramener : en état, à l'arrêt, personne dedans. Pure. */
export function leftCar(state: GameState): Vehicle | null {
  const car = vehicleById(state, state.traffic.lastCar?.vehicleId ?? null);
  return car && isFree(car) ? car : null;
}
const isFree = (v: Vehicle, except = -1): boolean => v.mode !== 'epave' && v.burnLeft === null && v.hp > 0 && v.seats.every((id) => id === null || id === except);
/** Peut-on aller la chercher ? Une voiture du garage n'est pas concernée. Pure. */
export function checkLeftCar(state: GameState, vehicleId: number | null): RejectReason | null {
  const car = leftCar(state), boss = bossOf(state);
  if (!car || car.id !== vehicleId) return 'introuvable';
  if (state.phone.trips.some((t) => t.memo.auto === car.id)) return 'deja_en_route';
  // Il est à côté : autant monter.
  return boss && distance(boss.pos, car.pos) <= T.nearRange ? 'inutile' : null;
}
const isLeft = (state: GameState, { purpose, vehicleId }: TripRequest): boolean => purpose === 'amener_voiture' && !state.garage.some((v) => v.id === vehicleId);

/** Ce contact peut-il venir maintenant ? Mêmes règles que « Appeler un homme » (`call_men`) à la planque. Pure. */
export function checkTrip(state: GameState, contactId: string, request: TripRequest): RejectReason | null {
  const contact = contactById(state, contactId);
  if (!contact || contact.gone) return 'introuvable';
  if (!contact.hasNumber) return 'numero_inconnu';
  if (contact.ref.type !== 'homme') return checkGuest(state, contact, request);
  const { manId } = contact.ref, { purpose } = request, trip = tripOf(state, contactId);
  // Déjà en chemin : on ne change que ce qu'il va faire.
  if (trip) return trip.purpose === purpose || purpose === 'chercher' || purpose === 'amener_voiture' ? 'deja_en_route' : null;
  if (isCrowded(state)) return 'trop_de_monde';
  if (whereIs(state, manId) === 'avec_moi') {
    const unit = unitOf(state, manId)!;
    return purpose !== 'rentrer' ? 'inutile' : unit.carrying !== null || unit.carriedBy !== null ? 'homme_indisponible' : null;
  }
  if (purpose === 'rentrer') return 'inutile';
  return isLeft(state, request) ? checkLeftCar(state, request.vehicleId) ?? checkArrival(state, [manId], null) : checkArrival(state, [manId], request.vehicleId);
}
/** Où il est vraiment, pour la carte : sa voiture, sinon lui. null : plus dans la rue. Pure. */
export function tripPos(state: GameState, trip: Trip): Vec2 | null {
  const unit = trip.unitIds.map((id) => unitById(state, id)).find((u) => u !== null) ?? null;
  return vehicleById(state, unit?.vehicleId ?? null)?.pos ?? unit?.pos ?? vehicleById(state, trip.carId)?.pos ?? null;
}

export const tellTrip = (ctx: SimContext, t: Trip, what: 'part' | 'retard' | 'arrive' | 'finie' | 'annulee' | 'perdue'): void =>
  ctx.emit({ type: 'phone_trip', tripId: t.id, contactId: t.contactId, what, arrivesAt: t.arrivesAt });
export const dropTrip = ({ state }: SimContext, t: Trip): void => { state.phone.trips = state.phone.trips.filter((x) => x !== t); };
const contactOf = (ctx: SimContext, t: Trip) => contactById(ctx.state, t.contactId);

/** Il part, après `checkTrip` : dans la rue tout de suite, le temps de se préparer devant la porte. */
export function startTrip(ctx: SimContext, contactId: string, request: TripRequest): Trip | null {
  const { state } = ctx, contact = contactById(state, contactId);
  if (!contact || checkTrip(state, contactId, request)) return null;
  if (contact.ref.type !== 'homme') return startGuest(ctx, contact, request.purpose, request.mode);
  const { purpose } = request, { manId } = contact.ref, { now } = state.time, old = tripOf(state, contactId);
  if (old) {
    redirect(ctx, old, purpose);
    return old;
  }
  let unitIds: number[], carId: number | null = null;
  const left = isLeft(state, request) ? leftCar(state) : null;
  const outside = unitOf(state, manId);
  if (outside) {
    outside.memo.venue = true;
    unitIds = [outside.id];
  } else {
    const arrival = startArrival(ctx, [manId], left ? null : request.vehicleId);
    if (!arrival?.unitIds.length) return null;
    ({ unitIds, carId } = arrival);
  }
  const unit = unitById(state, unitIds[0])!, wait = outside ? 0 : ctx.rng.range(T.prepare[0], T.prepare[1]);
  const trip: Trip = {
    id: newId(state), contactId, purpose, mode: carId === null ? 'pied' : 'voiture', manId, unitIds, carId,
    from: { ...unit.pos }, to: { ...unit.pos }, stage: 'prepare', startedAt: now, arrivesAt: now, delay: 0, delayCause: null,
    dealId: null, incidentId: null, memo: { pretA: now + wait, ordreA: 0, arretA: 0, x: unit.pos.x, z: unit.pos.z, echecs: 0 },
  };
  if (left) Object.assign(trip.memo, { auto: left.id, reste: driveBack(ctx, left) });
  trip.to = goalOf(state, trip) ?? trip.to;
  trip.arrivesAt = now + wait + travelTime(ctx, trip, unit);
  trip.memo.limite = patience(trip.arrivesAt - now);
  state.phone.trips.push(trip);
  tellTrip(ctx, trip, 'part');
  return trip;
}
/** Combien de temps il insiste, pour un trajet de cette durée. */
const patience = (time: number): number => Math.max(T.giveUpAfter, time * 2);
/** Secondes au volant jusqu'au joueur. Calculé une fois, au départ. */
function driveBack(ctx: SimContext, car: Vehicle): number {
  const boss = bossOf(ctx.state);
  return boss ? (findRoute(ctx.map, car.pos, boss.pos, 'voiture', car.heading)?.length ?? distance(car.pos, boss.pos) * 1.4) / T.driveSpeed : 0;
}
/** En chemin, on change d'avis : il rentre, il revient, ou il se dépêche. */
function redirect(ctx: SimContext, t: Trip, purpose: Trip['purpose']): void {
  t.purpose = purpose;
  t.startedAt = ctx.state.time.now;
  t.stage = t.stage === 'sur_place' ? 'route' : t.stage;
  t.delay = 0;
  t.delayCause = null;
  t.memo.ordreA = 0;
  t.memo.echecs = 0;
  delete t.memo.auto; delete t.memo.reste; delete t.memo.limite;
  t.to = goalOf(ctx.state, t) ?? t.to;
  const unit = unitById(ctx.state, t.unitIds[0]);
  if (!unit) return;
  const time = travelTime(ctx, t, unit);
  t.arrivesAt = ctx.state.time.now + time;
  t.memo.limite = patience(time);
}
/** Il fait demi-tour, ou reste avec le joueur s'il est déjà tout près. */
export function cancelTrip(ctx: SimContext, tripId: number): void {
  const { state } = ctx, t = state.phone.trips.find((x) => x.id === tripId), boss = bossOf(state), at = t && tripPos(state, t);
  if (!t) return;
  if (t.manId === null) return cancelGuest(ctx, t);
  if (at && boss && distance(at, boss.pos) <= T.nearRange) {
    settle(ctx, t);
    tellTrip(ctx, t, 'annulee');
    return;
  }
  if (isComingTrip(t)) redirect(ctx, t, 'rentrer');
  tellTrip(ctx, t, 'annulee');
}
/** La venue finit, il suit le joueur. */
function settle(ctx: SimContext, t: Trip): void {
  joinSquad(ctx, t.unitIds);
  endArrival(ctx, t.unitIds, 'reste');
  dropTrip(ctx, t);
}

/** Vers où. null : le joueur n'est plus dans la rue. */
function goalOf(state: GameState, t: Trip): Vec2 | null {
  const unit = unitById(state, t.unitIds[0]);
  if (t.purpose === 'rentrer') {
    const at = unit?.pos ?? t.from;
    const base = openBases(state).reduce((a, b) => (rectDistance(at, b.homeZone) < rectDistance(at, a.homeZone) ? b : a));
    return t.carId !== null && unit?.vehicleId === t.carId ? base.vehicleSpawn.pos : rectCenter(base.entrance);
  }
  const left = t.memo.auto === undefined ? null : vehicleById(state, Number(t.memo.auto));
  if (left) return { ...left.pos };
  const boss = bossOf(state);
  return boss && { ...boss.pos };
}
/** Secondes qui restent, d'après le chemin et son allure. */
export function travelTime(ctx: SimContext, t: Trip, u: Unit): number {
  const car = vehicleById(ctx.state, u.vehicleId), from = car?.pos ?? u.pos;
  // Un bout du trajet se fait hors de la fenêtre : par les rues, jusqu'au bout.
  if (t.manId !== null && (t.memo.dehors === true || isBeyond(ctx.state, from) || isBeyond(ctx.state, t.to))) return legTime(ctx, t, u) + Number(t.memo.reste ?? 0);
  if (car) {
    const route = findRoute(ctx.map, from, t.to, 'voiture', car.heading);
    return (route?.length ?? distance(from, t.to) * 1.4) / T.driveSpeed;
  }
  let length = 0, p = from;
  for (const q of u.path) { length += distance(p, q); p = q; }
  // Pas encore en marche, ou un chemin qui date : ce qui manque se compte à vol d'oiseau, un peu allongé.
  length += distance(p, t.to) * (u.path.length ? 1 : 1.25);
  return length / (u.stats.speed * COMBAT.move.runMult) + Number(t.memo.reste ?? 0);
}

/** Un pas : ordres, prévision, retard et sa cause, arrivée, mort en route. */
export function stepTrips(ctx: SimContext): void {
  const { state } = ctx, { trips } = state.phone;
  if (!trips.length) return;
  if (!inPlay(state) || !state.mission) { state.phone.trips = []; return; }
  for (const t of [...trips]) { if (t.manId === null) stepGuest(ctx, t); else stepTrip(ctx, t); }
}

function stepTrip(ctx: SimContext, t: Trip): void {
  const { state } = ctx, { now, tick } = state.time, unit = unitById(state, t.unitIds[0]);
  if (!unit || !isActive(unit)) return lose(ctx, t, unit);
  const boss = bossOf(state);
  if (t.stage === 'prepare') {
    if (now < Number(t.memo.pretA)) return;
    t.stage = 'route';
    t.memo.arretA = now;
  }
  if (t.memo.auto !== undefined) return fetchCar(ctx, t, unit, boss);
  // Un ordre du joueur ou un choc l'a fait descendre : la suite se fait à pied.
  if (t.mode === 'voiture' && unit.vehicleId === null && t.stage === 'route') {
    t.mode = 'pied';
    if (t.purpose === 'chercher') t.purpose = 'rejoindre';
  }
  const at = vehicleById(state, unit.vehicleId)?.pos ?? unit.pos;
  if (isComingTrip(t)) {
    if (!boss) return;
    const together = boss.vehicleId !== null && boss.vehicleId === unit.vehicleId;
    // Le joueur roule : on ne le rattrape pas en le frôlant.
    const still = Math.abs(vehicleById(state, boss.vehicleId)?.speed ?? 0) < 2;
    if (together || (unit.vehicleId === null && still && distance(unit.pos, boss.pos) <= T.arriveRange)) return arrive(ctx, t, unit);
  } else if (home(ctx, t, unit)) return;
  const thinks = (tick + t.id) % THINK_STEPS === 0;
  if (t.stage === 'sur_place') { if (thinks) waitAtCurb(ctx, t, unit, boss!); return; }
  if (thinks && now - t.startedAt > Number(t.memo.limite ?? T.giveUpAfter)) return giveUp(ctx, t, unit);
  if (thinks) t.to = goalOf(state, t) ?? t.to;
  if (roam(ctx, t, unit)) { if (thinks) passes(ctx, t, unit); return; }
  if (!thinks) return;
  steer(ctx, t, unit);
  if (state.phone.trips.includes(t)) forecastTrip(ctx, t, unit, at);
}

/** Hors de la fenêtre rien ne le retarde : l'heure suit son trajet. */
function passes(ctx: SimContext, t: Trip, unit: Unit): void {
  const { now } = ctx.state.time, at = vehicleById(ctx.state, unit.vehicleId)?.pos ?? unit.pos;
  Object.assign(t.memo, { x: at.x, z: at.z, arretA: now, ordreA: 0, echecs: 0 });
  delete t.memo.vuA;
  t.delay = 0;
  t.delayCause = null;
  t.arrivesAt = now + travelTime(ctx, t, unit);
}
/** À pied jusqu'à la voiture laissée en ville, puis au volant. Volée, détruite ou reprise entre-temps : il le dit et il rentre. */
function fetchCar(ctx: SimContext, t: Trip, unit: Unit, boss: Unit | null): void {
  const { state } = ctx, { now, tick } = state.time, car = vehicleById(state, Number(t.memo.auto));
  if (car && unit.vehicleId === car.id) {
    delete t.memo.auto; delete t.memo.reste; delete t.memo.dehors;
    Object.assign(t, { mode: 'voiture', carId: car.id, to: boss ? { ...boss.pos } : t.to });
    Object.assign(t.memo, { ordreA: 0, echecs: 0, arretA: now });
    t.arrivesAt = now + travelTime(ctx, t, unit);
    t.memo.limite = now - t.startedAt + patience(t.arrivesAt - now);
    return;
  }
  const thinks = (tick + t.id) % THINK_STEPS === 0, near = car !== null && distance(unit.pos, car.pos) <= T.arriveRange * 2;
  // Garée hors de la fenêtre, sa portière n'a pas de case libre autour : il monte sans ordre, personne ne le voit.
  if (near && isFree(car, unit.id) && isBeyond(state, car.pos) && isBeyond(state, unit.pos)) {
    Object.assign(unit, { order: null, path: [] });
    Object.assign(unit.pos, { x: car.pos.x, z: car.pos.z });
    execBoard(ctx, state.mission!, unit, car.id, 0, () => {});
    return;
  }
  const away = !near && roam(ctx, t, unit);
  if (away && thinks) passes(ctx, t, unit);
  if (!thinks) return;
  if (!car || !isFree(car, unit.id)) {
    const man = manOf(state, contactOf(ctx, t)), own = car !== null && boss !== null && boss.vehicleId === car.id, key = `message/homme/${own ? 'auto_reprise' : 'auto_partie'}`;
    redirect(ctx, t, 'rentrer');
    tellTrip(ctx, t, 'annulee');
    if (man) addMessage(ctx, t.contactId, 'lui', { text: speak(ctx, man, key) });
    return;
  }
  if (now - t.startedAt > Number(t.memo.limite)) return giveUp(ctx, t, unit);
  t.to = { ...car.pos };
  // Il court jusqu'à elle, puis il monte. On lui tire dessus : `steer` le laisse répondre.
  if (away) return;
  if (!near) steer(ctx, t, unit);
  else if (unit.order?.type !== 'monter') giveOrder(ctx, unit.id, { type: 'monter', vehicle: car.id });
  forecastTrip(ctx, t, unit, unit.pos);
}
/** Rentré : hors de la ville, voiture rangée. */
function home(ctx: SimContext, t: Trip, unit: Unit): boolean {
  if (!openBases(ctx.state).some((b) => inRect(unit.pos, b.homeZone)) || !endArrival(ctx, t.unitIds, 'rentre')) return false;
  dropTrip(ctx, t);
  note(ctx, contactOf(ctx, t), 'rentre');
  tellTrip(ctx, t, 'finie');
  return true;
}
function arrive(ctx: SimContext, t: Trip, unit: Unit): void {
  const { state } = ctx, waited = t.stage === 'sur_place';
  settle(ctx, t);
  t.arrivesAt = state.time.now;
  if (!waited) note(ctx, contactOf(ctx, t), t.purpose === 'chercher' ? 'cherche' : t.purpose === 'amener_voiture' ? 'amenee' : 'venu');
  tellTrip(ctx, t, waited ? 'finie' : 'arrive');
  if (t.purpose !== 'couvrir') return;
  // « Couvre-moi » : il va droit sur ceux qui se battent autour.
  const foe = foeNear(state, unit, T.coverRange);
  if (foe) applySquadCommand(ctx, { type: 'squad_order', order: 'attaquer', at: { ...foe.pos }, targetId: foe.id });
}
export function foeNear(state: GameState, unit: Unit, range: number): Unit | null {
  let best: Unit | null = null, gap = range;
  for (const u of state.mission!.units) {
    if (!isActive(u) || !u.visible || !areHostile(unit, u) || (u.faction === 'police' && state.police.level === 0)) continue;
    if (u.ai?.mode === 'calme') continue;
    const d = distance(u.pos, unit.pos);
    if (d < gap) { best = u; gap = d; }
  }
  return best;
}
/** À terre, mort, ou plus dans la ville. Celui qui peut encore parler dit où il est ; sinon un autre l'annonce. */
function lose(ctx: SimContext, t: Trip, unit: Unit | null): void {
  const { state } = ctx, contact = contactOf(ctx, t), man = manOf(state, contact);
  dropTrip(ctx, t);
  if (unit?.life === 'parti') return tellTrip(ctx, t, 'finie');
  for (const id of t.unitIds) { const u = unitById(state, id); if (u) delete u.memo.venue; }
  const down = unit?.life === 'a_terre';
  if (contact && !down) contact.gone = 'mort';
  note(ctx, contact, down ? 'tombe' : 'mort');
  tellTrip(ctx, t, 'perdue');
  if (!man || !contact) return;
  if (down) {
    addMessage(ctx, t.contactId, 'lui', {
      text: speak(ctx, man, 'message/homme/touche'), attachment: { type: 'lieu', target: { type: 'homme', manId: man.id }, streetId: null },
    });
    return;
  }
  const other = state.men.find((m) => m.id !== man.id && ['base', 'avec_moi', 'rentre'].includes(whereIs(state, m.id)));
  if (other && unit) {
    addMessage(ctx, `homme:${other.id}`, 'lui', {
      text: speak(ctx, other, 'message/homme/mort_en_route', { nom: man.name.split(' ')[0] }),
      attachment: { type: 'lieu', target: { type: 'point', pos: { ...unit.pos } }, streetId: null },
    });
  }
}
/** Trop long : il rentre. Même le retour est impossible : il rejoint les autres. */
function giveUp(ctx: SimContext, t: Trip, unit: Unit): void {
  if (!isComingTrip(t)) { settle(ctx, t); tellTrip(ctx, t, 'finie'); return; }
  const man = manOf(ctx.state, contactOf(ctx, t));
  redirect(ctx, t, 'rentrer');
  tellTrip(ctx, t, 'annulee');
  if (man) addMessage(ctx, t.contactId, 'lui', { text: speak(ctx, man, unit.vehicleId === null ? 'message/homme/perdu' : 'message/homme/bloque') });
}

// --- Conduire ----------------------------------------------------------------------------------

export function steer(ctx: SimContext, t: Trip, unit: Unit): void {
  const { state } = ctx, { now } = state.time, { memo } = t, car = vehicleById(state, unit.vehicleId);
  if (car) return drive(ctx, t, unit, car);
  // On lui tire dessus : il répond un moment, puis il repart. Celui qui rentre ne s'arrête pas.
  const danger = now < Number(unit.memo.dangerUntil ?? 0) && foeNear(state, unit, T.fightRange) !== null;
  if (danger && isComingTrip(t)) {
    if (memo.combatA === undefined || now - Number(memo.combatA) > T.fightTime * 2) memo.combatA = now;
    if (now - Number(memo.combatA) < T.fightTime) {
      if (unit.order?.type !== 'attendre') giveOrder(ctx, unit.id, { type: 'attendre' });
      memo.ordreA = 0;
      return;
    }
  }
  const end = unit.order?.type === 'aller' ? unit.order.to : null, to = aimOf(ctx, t, unit);
  if (end && distance(end, to) <= T.followGap && unit.path.length) return;
  // `combat` vise la case libre la plus proche : le joueur peut être en voiture ou contre un mur.
  giveOrder(ctx, unit.id, { type: 'aller', to: { ...to }, run: true });
}
function drive(ctx: SimContext, t: Trip, unit: Unit, car: Vehicle): void {
  const { state } = ctx, { memo } = t, gap = distance(car.pos, t.to), to = aimOf(ctx, t, unit);
  const ask = (order: Order) => giveOrder(ctx, unit.id, order);
  if (isComingTrip(t) && gap <= T.curbRange) return park(ctx, t, unit, car);
  if (unit.order?.type === 'conduire') {
    if (distance(unit.order.to, to) > T.followGap * 2) ask({ type: 'conduire', to: { ...to } });
    return;
  }
  // Plus d'ordre : arrivé au plus près par la route, ou coincé.
  if (Number(memo.ordreA) > 0) {
    if (isComingTrip(t) && gap <= T.walkRange) return park(ctx, t, unit, car);
    memo.echecs = Number(memo.echecs) + 1;
    if (Number(memo.echecs) >= T.driveTries) {
      t.delayCause = 'bloque';
      if (Math.abs(car.speed) < 2) ask({ type: 'descendre' });
      return;
    }
  }
  memo.ordreA = state.time.now;
  if (ask({ type: 'conduire', to: { ...to } })) memo.echecs = Number(memo.echecs) + 1;
}
/** À sa hauteur : « viens me chercher » attend au volant, les autres descendent finir à pied. */
function park(ctx: SimContext, t: Trip, unit: Unit, car: Vehicle): void {
  if (Math.abs(car.speed) > 1.5 || unit.order?.type === 'conduire') giveOrder(ctx, unit.id, { type: 'attendre' });
  if (Math.abs(car.speed) > 1.5) return;
  if (t.purpose !== 'chercher') { giveOrder(ctx, unit.id, { type: 'descendre' }); return; }
  const { now } = ctx.state.time, contact = contactOf(ctx, t), man = manOf(ctx.state, contact);
  t.stage = 'sur_place';
  t.arrivesAt = t.memo.surPlaceA = now;
  note(ctx, contact, 'cherche');
  tellTrip(ctx, t, 'arrive');
  if (contact && t.memo.dit !== true) {
    t.memo.dit = true;
    addMessage(ctx, t.contactId, 'lui', { text: man ? speak(ctx, man, 'message/homme/devant') : talk(ctx, contact, 'message/devant') });
  }
}
/** Au volant, moteur tournant. Le joueur s'éloigne : il suit. Il ne monte pas : il descend et le rejoint. */
function waitAtCurb(ctx: SimContext, t: Trip, unit: Unit, boss: Unit): void {
  if (unit.vehicleId === null || distance(unit.pos, boss.pos) > T.walkRange) { t.stage = 'route'; t.memo.ordreA = 0; t.to = { ...boss.pos }; return; }
  if (ctx.state.time.now - Number(t.memo.surPlaceA) > T.curbTime && boss.vehicleId === null) { settle(ctx, t); tellTrip(ctx, t, 'finie'); }
}

// --- Prévision ---------------------------------------------------------------------------------

export function forecastTrip(ctx: SimContext, t: Trip, unit: Unit, at: Vec2): void {
  const { state } = ctx, { now } = state.time, { memo } = t;
  // Avancé d'au moins un mètre depuis la dernière fois : il ne perd pas de temps.
  if (Math.hypot(at.x - Number(memo.x), at.z - Number(memo.z)) > 1) {
    memo.x = at.x;
    memo.z = at.z;
    memo.arretA = now;
    if (t.delay > 0 && now - Number(memo.retardA ?? 0) > T.lateAfter) { t.delay = 0; t.delayCause = null; }
  }
  const stopped = now - Number(memo.arretA), walks = unit.vehicleId === null, full = walks ? unit.stats.speed * COMBAT.move.runMult : T.driveSpeed;
  // Son allure des dernières secondes, en part de l'allure prévue : ralenti, le temps annoncé monte tout de suite.
  const seen = memo.vuA !== undefined && memo.vuPied === walks, since = now - Number(memo.vuA ?? now);
  const pace = seen && since > 0 ? Math.min(1, Math.hypot(at.x - Number(memo.vuX), at.z - Number(memo.vuZ)) / since / full) : 1, old = seen ? Number(memo.allure) : 1;
  memo.allure = old + (pace - old) * Math.min(1, since / T.lateAfter);
  Object.assign(memo, { vuA: now, vuX: at.x, vuZ: at.z, vuPied: walks });
  // Arrêté, il le sera encore autant : même à deux pas, « 5 secondes » ne reste pas figé.
  t.arrivesAt = now + travelTime(ctx, t, unit) / Math.max(T.slowest, memo.allure) + stopped;
  if (stopped < T.alarmAfter) return;
  // On lui tire dessus : cela se dit tout de suite. Le reste attend d'être un vrai retard.
  const cause = causeOf(state, unit, at);
  if (stopped < T.lateAfter && cause !== 'attaque') return;
  const first = t.delay === 0;
  t.delay = stopped;
  t.delayCause = cause;
  memo.retardA = now;
  if (first) tellTrip(ctx, t, 'retard');
}
function causeOf(state: GameState, unit: Unit, at: Vec2): TripDelay {
  if (state.time.now < Number(unit.memo.dangerUntil ?? 0)) return 'attaque';
  if (state.mission!.units.some((u) => u.faction === 'police' && isActive(u) && distance(u.pos, at) < T.fightRange)) return 'police';
  return unit.vehicleId !== null && state.traffic.vehicles.some((v) => v.id !== unit.vehicleId && distance(v.pos, at) < 9) ? 'circulation' : 'bloque';
}
