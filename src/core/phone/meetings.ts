/**
 * Où se retrouver, et le rendez-vous d'un commanditaire. Un ami propose le bar des marins, un lieu de tous les jours ou chez lui ; un commanditaire, un lieu
 * de tous les jours. Heures et fermeture : `world.isVenueOpen`. Jamais un lieu qui ne sert plus le joueur, ni un lieu qui fermerait avant qu'il y soit.
 *
 * Celui qui attend est une vraie personne : `appointmentsOf` dit qui, où et jusqu'à quand, `npc` l'assoit et la fait repartir quand elle n'y est plus.
 * Elle porte `unit.memo.rendezvous`, son numéro de contact : on se retrouve en allant à sa table. Sans elle (aucune place), être sur les lieux suffit.
 *
 * Notes, facultatives dans la sauvegarde. Ami : `FriendState.memo.bar` (jusqu'à quand il attend) et `ou` (absent : au bar des marins).
 * Commanditaire : `Contact.memo.rdvA`, `rdvOu` et `rdvPour` (le contrat). Les deux : `arriveA` (le joueur est sur les lieux) et `verreA`
 * (ils se sont retrouvés : jusque-là, il reste à table).
 */
import { PHONE, PHONE_TEXTS, SHOPS } from '../../data';
import { clockOf, nextHour } from '../city/clock';
import { handoversOf } from '../contracts';
import { manStats } from '../economy/men';
import { entrancesOf, traveller } from '../nav';
import { hostReady } from '../npc';
import { distance, inSentence, isActive, isUpstairs, placeAt } from '../query';
import { PLAYER_ID, type CharacterModelId, type Contact, type Contract, type FriendId, type GameState, type HomeDef, type NavTarget, type RejectReason, type Memo, type SimContext, type TextRef, type Unit, type Vec2, type VenueDef, type VenueKind } from '../types';
import { floorName, floorOf, getMap, holdDoor, homeById, inHome, isHouse, isVenueOpen, towerById, venueAt, venueById, venueState } from '../world';
import { contactById, nameOf } from './contacts';
import { modelOf } from './guests';
import { addMessage, say } from './messages';
import { bossOf, note, spanOf, streetName, talk } from './people';

const BAR = 'bar_marins';
/** `near` : à sa table, en mètres. `seatIn` : sans personne au bout de ce temps, on fait sans. `talk` : ce que reste un commanditaire. */
const M = PHONE.meetings;
/** Là où l'on peut s'asseoir et parler. */
const FRIENDLY: readonly VenueKind[] = ['restaurant', 'boite', 'galerie'], DISCREET: readonly VenueKind[] = ['restaurant', 'boite', 'hotel'];

/** `door` : dans la rue. `spot` : là où il attend, à l'étage pour un appartement. */
export interface Place { id: string; name: string; door: Vec2; spot: Vec2; target: NavTarget; venue: VenueDef | null }

/** Devant ce bâtiment, dans la rue : boutique, maison, lieu, ou immeuble de cet appartement. null : il n'existe pas. */
export function frontOf(id: string): Vec2 | null {
  const map = getMap(), home = homeById(map, id), tower = towerById(map, home?.towerId ?? id);
  return map.shops.find((s) => s.buildingId === id)?.door ?? tower?.door ?? home?.doorOutside ?? entrancesOf(map, id)[0]?.pos ?? null;
}
/** Son adresse dans une phrase : « la rue du Casino », « la rue des Genêts, 4e étage, porte B ». */
export function addressOf(homeId: string): string {
  const door = frontOf(homeId), home = homeById(getMap(), homeId), street = door ? inSentence(placeAt(getMap(), door)) : '';
  return home?.floor === undefined || isHouse(home) ? street : `${street}, ${floorName(home.floor)}, porte ${homeId.split('/')[2]!.toUpperCase()}`;
}
/** « la Table des Embruns », « l'hôtel MIRAGE », « LAGON ». */
function named(name: string): string {
  const low = name.charAt(0).toLowerCase() + name.slice(1);
  return /^(l[ae]s? |l')/.test(low) ? low : low.startsWith('bar ') ? `le ${low}` : low.startsWith('hôtel ') ? `l'${low}` : name;
}

/** Le lieu de rendez-vous, null s'il n'est plus sur la carte. */
export function placeById(id: string): Place | null {
  const map = getMap(), door = frontOf(id), venue = venueById(map, id);
  if (!door) return null;
  if (id === BAR) return { id, name: named(SHOPS[BAR].name), door, spot: door, target: { type: 'point', pos: { ...door } }, venue: null };
  return { id, name: venue ? named(venue.name) : addressOf(id), door, spot: venue ? door : homeById(map, id)?.doorOutside ?? door, target: { type: 'batiment', buildingId: id, entranceId: null }, venue };
}
/** L'appartement de ce rendez-vous : on y entre. null : un lieu, ou une porte dans la rue. */
export function flatOf({ venue, id }: Place): HomeDef | null {
  const home = venue ? null : homeById(getMap(), id);
  return home?.towerId === undefined ? null : home;
}
/** Le joueur y est : dedans si l'on y entre, sinon devant la porte. */
export function isThere(state: GameState, place: Place, at: Vec2): boolean {
  const { venue, spot } = place, flat = flatOf(place);
  if (flat) return inHome(getMap(), flat, at);
  if (venue?.indoor) return isUpstairs(at) && venueAt(state, getMap())?.id === venue.id;
  return floorOf(at) === floorOf(spot) && distance(at, spot) <= PHONE.incidents.reach;
}
/** Ouvert, et on y sert encore le joueur. Le bar et chez lui : toujours. */
export const isWelcome = (state: GameState, { venue }: Place): boolean => !venue || (isVenueOpen(state, venue.id) && (venueState(state, venue.id).bannedUntil ?? 0) <= state.time.now);
/** Quand il ferme, à partir d'une heure où il est ouvert. */
const closesAt = ({ hours: [open, close] }: VenueDef, now: number): number => (close - open >= 24 ? Infinity : nextHour(now, close % 24));
/** Jusqu'à quand l'autre y attendrait le joueur : `until`, ou la fermeture. null : pas le temps d'y aller à pied. */
function waitsUntil(state: GameState, { venue, door }: Place, until: number): number | null {
  const { now } = state.time, end = Math.min(until, venue ? closesAt(venue, now) : Infinity), speed = bossOf(state)?.stats.speed ?? manStats(state, PLAYER_ID).speed;
  return now + (distance(traveller(state, getMap()).pos, door) * M.detour) / speed <= end ? end : null;
}
export interface Meeting { place: Place; until: number }
function venuesFor(state: GameState, kinds: readonly VenueKind[], until: number): Meeting[] {
  return (getMap().venues ?? []).flatMap((v) => {
    const place = kinds.includes(v.kind) ? placeById(v.id) : null, end = place && isWelcome(state, place) ? waitsUntil(state, place, until) : null;
    return place && end !== null ? [{ place, until: end }] : [];
  });
}
/** Il y va : le lieu entre dans ses adresses, l'itinéraire y mène. */
function goTo({ state }: SimContext, { id, target }: Place): void {
  const site = id.split('/')[0]!;
  if (id !== BAR && !state.nav.places.includes(site)) state.nav.places.push(site);
  state.nav.target = target.type === 'point' ? { type: 'point', pos: { ...target.pos } } : { ...target };
}
/** Le lieu et le délai par écrit : un clic y mène. */
function writeDown(ctx: SimContext, contact: Contact, { place, until }: Meeting, key: string): void {
  const text = talk(ctx, contact, key, { rue: place.name, temps: spanOf(until - ctx.state.time.now) });
  addMessage(ctx, contact.id, 'lui', { text, attachment: { type: 'lieu', target: place.target, streetId: null } }, true);
}
/** Le lieu a fermé avant l'heure, ou ne veut plus du joueur : personne n'est en faute. */
export function callOff(ctx: SimContext, contact: Contact): void {
  addMessage(ctx, contact.id, 'lui', { text: talk(ctx, contact, 'message/lieu_ferme') }, true);
}

// --- Celui qui attend ---------------------------------------------------------------------------------

/** Quelqu'un attend le joueur dans la ville. Un appartement n'en est pas : `visits.ts` y reçoit. */
export interface Appointment {
  contactId: string; name: string; model: CharacterModelId;
  /** Le lieu où il s'assoit, null au bar des marins : debout devant `door`. */
  venueId: string | null; door: Vec2;
  /** Il part après, ou dès qu'il n'est plus dans la liste. */
  until: number;
}
/** Qui attend, où, et jusqu'à quand. Vide presque toujours. Pour `npc`, qui le pose à moins de 60 m ou sur la nappe, avec `memo.rendezvous`. Pure. */
export function appointmentsOf(state: GameState): Appointment[] {
  const out: Appointment[] = [], add = (contact: Contact | null, place: Place | null, until: number): void => {
    if (contact && !contact.gone && place && !flatOf(place)) out.push({ contactId: contact.id, name: nameOf(state, contact), model: modelOf(contact), venueId: place.venue?.id ?? null, door: { ...place.door }, until });
  };
  for (const { id, memo } of state.phone.friends) if (memo.bar !== undefined) add(contactById(state, `ami:${id}`), friendPlace(memo.ou), Number(memo.verreA ?? memo.bar));
  for (const c of state.phone.contacts) if (c.memo.rdvA !== undefined) add(c, placeById(String(c.memo.rdvOu)), Number(c.memo.verreA ?? c.memo.rdvA));
  // La remise d'un contrat dans un lieu : le commanditaire l'attend là. `contracts` tient les notes, le téléphone n'en écrit aucune.
  for (const h of handoversOf(state)) if (!out.some((a) => a.contactId === h.contactId)) add(contactById(state, h.contactId), placeById(h.venueId), h.until);
  return out;
}
/** Celui que `npc` a posé pour ce rendez-vous, debout ou tombé. */
export const waiterOf = (state: GameState, contactId: string): Unit | null => state.mission?.units.find((u) => u.memo.rendezvous === contactId && u.life !== 'parti') ?? null;
/** Le joueur l'a-t-il retrouvé ? À sa table ; sans personne au bout d'un instant, être sur les lieux suffit. À demander une fois par seconde. */
export function hasJoined(state: GameState, contactId: string, place: Place, memo: Memo, at: Vec2 | null): boolean {
  if (!at || !isWelcome(state, place)) { delete memo.arriveA; return false; }
  const waiter = waiterOf(state, contactId);
  if (waiter) return isActive(waiter) && floorOf(waiter.pos) === floorOf(at) && distance(waiter.pos, at) <= M.near;
  if (!isThere(state, place, at)) { delete memo.arriveA; return false; }
  return state.time.now - Number(memo.arriveA ??= state.time.now) >= M.seatIn;
}
/** Ils sont ensemble : tant qu'il est à table, calme, et le joueur avec lui. */
export const isTogether = (state: GameState, contactId: string, memo: Memo, at: Vec2 | null): boolean => {
  const waiter = waiterOf(state, contactId);
  return !!at && !!waiter && isActive(waiter) && state.time.now < Number(memo.verreA) && floorOf(waiter.pos) === floorOf(at) && distance(waiter.pos, at) <= M.near * 3;
};
/** Une scène devant lui : il a eu peur, ou on s'en est pris à lui. */
export const isSpoiled = (state: GameState, waiter: Unit | null): boolean => !!waiter && (!isActive(waiter) || state.npc.minds[waiter.id]?.mode === 'alerte');

// --- Avec un ami ------------------------------------------------------------------------------------

/** Son appartement, s'il invite chez lui : assez proche du joueur, et là pour le recevoir. */
function homeFor(state: GameState, contact: Contact, id: FriendId, until: number): Meeting | null {
  const { buildingId } = PHONE_TEXTS.friends[id], home = homeById(getMap(), buildingId), { now } = state.time;
  if (home?.kind !== 'logement' || home.towerId === undefined || contact.relation < M.homeRelation || hostReady(state, id, home.id) !== 'pret') return null;
  const [from, to] = PHONE.friends.sleep, { hour } = clockOf(now), place = placeById(buildingId);
  const end = place && !(hour >= from && hour < to) ? waitsUntil(state, place, Math.min(until, nextHour(now, from))) : null;
  return place && end !== null ? { place, until: end } : null;
}
/** « On va boire un verre ? » Il choisit où. Rend ce qu'il répond, et jusqu'à quand il attend. */
export function meetFriend(ctx: SimContext, contact: Contact, id: FriendId): { ou: string | null; until: number; text: TextRef } {
  const { state } = ctx, latest = state.time.now + M.wait, home = homeFor(state, contact, id, latest), bar: Meeting = { place: placeById(BAR)!, until: latest };
  const meeting = ctx.rng.pick([bar, ...venuesFor(state, FRIENDLY, latest), ...(home ? [home] : [])]), { place, until } = meeting, params = { temps: spanOf(until - state.time.now) };
  goTo(ctx, place);
  if (meeting === bar) return { ou: null, until, text: talk(ctx, contact, 'reponse/bar', params) };
  writeDown(ctx, contact, meeting, meeting === home ? 'message/chez_moi' : 'message/lieu');
  return { ou: place.id, until, text: talk(ctx, contact, 'reponse/verre', params) };
}
/** « On se voit chez toi ? » Pourquoi non. `introuvable` : il n'a pas de chez-lui où recevoir. Pure. */
export function checkHome(state: GameState, contact: Contact, id: FriendId): RejectReason | null {
  const home = homeById(getMap(), PHONE_TEXTS.friends[id].buildingId);
  if (home?.kind !== 'logement' || home.towerId === undefined) return 'introuvable';
  if (contact.relation < M.homeRelation) return 'relation_insuffisante';
  return homeFor(state, contact, id, state.time.now + M.wait) ? null : 'pas_encore_disponible';
}
/** Il dit oui, et il envoie l'adresse. Après `checkHome`. */
export function meetAtHome(ctx: SimContext, contact: Contact, id: FriendId): { ou: string; until: number } | null {
  const meeting = homeFor(ctx.state, contact, id, ctx.state.time.now + M.wait);
  if (!meeting) return null;
  goTo(ctx, meeting.place);
  writeDown(ctx, contact, meeting, 'message/chez_moi');
  return { ou: meeting.place.id, until: meeting.until };
}
export const friendPlace = (ou: unknown): Place => (typeof ou === 'string' ? placeById(ou) : null) ?? placeById(BAR)!;
/** La nuit, la porte de son immeuble est fermée : il ouvre au joueur qui est devant. */
export function letIn(ctx: SimContext, { door, spot, id }: Place, at: Vec2): void {
  if (isUpstairs(spot) && !isUpstairs(at) && distance(at, door) <= PHONE.incidents.reach) holdDoor(ctx, id.split('/')[0]!);
}

// --- Avec un commanditaire ----------------------------------------------------------------------------

const running = ({ contracts }: GameState, { ref }: Contact): Contract | null => contracts.list.find((c) => ref.type === 'client' && c.clientId === ref.clientId && c.status === 'accepte') ?? null;
/** Il ne dit pas tout au téléphone : de vive voix, ce qu'il sait de la cible vaut une photo d'elle (`PHONE.photo.cibleVue`). Pure. */
export function checkClientMeeting(state: GameState, contact: Contact): RejectReason | null {
  const contract = running(state, contact);
  // Une voix au téléphone ne se montre jamais.
  if (!contract || contract.clientId === 'inconnu') return 'introuvable';
  if (contact.memo.rdvA !== undefined) return 'rendezvous_en_cours';
  // Il attend déjà le joueur quelque part, pour la remise : pas à deux endroits.
  if (handoversOf(state).some((h) => h.contactId === contact.id)) return 'inutile';
  if (Number(contract.memo.vu ?? 0) >= PHONE.photo.cibleVue) return 'inutile';
  return venuesFor(state, DISCREET, Math.min(contract.until, state.time.now + M.wait)).length ? null : 'pas_encore_disponible';
}
export function meetClient(ctx: SimContext, contact: Contact): TextRef {
  const { state } = ctx, contract = running(state, contact);
  if (!contract || checkClientMeeting(state, contact)) return talk(ctx, contact, 'reponse/impossible');
  const meeting = ctx.rng.pick(venuesFor(state, DISCREET, Math.min(contract.until, state.time.now + M.wait))), { place, until } = meeting;
  Object.assign(contact.memo, { rdvA: until, rdvOu: place.id, rdvPour: contract.id });
  goTo(ctx, place);
  writeDown(ctx, contact, meeting, 'message/lieu');
  return say(ctx, 'reponse/rendezvous_client');
}
/** Un pas : il l'a rejoint, il l'a fait attendre, ou le lieu a fermé. */
export function stepMeetings(ctx: SimContext): void {
  const { state } = ctx, { now, tick } = state.time;
  if (tick % 20) return;
  for (const contact of state.phone.contacts) {
    const { memo } = contact;
    if (memo.rdvA === undefined) continue;
    const place = placeById(String(memo.rdvOu)), contract = running(state, contact), boss = state.phase === 'mission' ? bossOf(state) : null, late = now >= Number(memo.rdvA);
    const over = !place || (contract?.id !== memo.rdvPour && memo.verreA === undefined), end = () => { for (const key of ['rdvA', 'rdvOu', 'rdvPour', 'arriveA', 'verreA']) delete memo[key]; };
    // Tout est dit : il finit son verre, puis il s'en va.
    if (memo.verreA !== undefined) { if (over || now >= Number(memo.verreA)) end(); continue; }
    const waiter = waiterOf(state, contact.id), spoiled = isSpoiled(state, waiter), met = !over && !late && !spoiled && hasJoined(state, contact.id, place, memo, boss?.pos ?? null);
    if (!met && !over && !late && !spoiled && isWelcome(state, place)) continue;
    if (met && waiter) memo.verreA = now + M.talk; else end();
    if (over || (spoiled && !isActive(waiter!))) continue;
    if (met) {
      contract!.memo.vu = Math.max(Number(contract!.memo.vu ?? 0), PHONE.photo.cibleVue);
      note(ctx, contact, 'rendezvous_client');
      addMessage(ctx, contact.id, 'lui', { text: talk(ctx, contact, 'dit/contrat', { cible: contract!.target.name, rue: streetName(contract!.streetId), temps: spanOf(contract!.until - now) }) }, true);
    } else if (late) addMessage(ctx, contact.id, 'lui', { text: { key: 'marche/manque', variant: 1, params: {} } }, true);
    else callOff(ctx, contact);
  }
}

/** Rendez-vous en cours, pour l'agenda. Pure. */
export function meetingsOf(state: GameState): { contactId: string; until: number; place: Place }[] {
  const { friends, contacts } = state.phone;
  return [
    // Déjà chez lui : ce n'est plus un rendez-vous à venir.
    ...friends.filter((f) => f.memo.bar !== undefined && f.memo.verreA === undefined && f.memo.visiteA === undefined && f.memo.finA === undefined).map((f) => ({ contactId: `ami:${f.id}`, until: Number(f.memo.bar), place: friendPlace(f.memo.ou) })),
    ...contacts.flatMap((c) => { const place = c.memo.rdvA === undefined || c.memo.verreA !== undefined ? null : placeById(String(c.memo.rdvOu)); return place ? [{ contactId: c.id, until: Number(c.memo.rdvA), place }] : []; }),
  ];
}
