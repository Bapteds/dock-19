/**
 * Où se retrouver, et le rendez-vous d'un commanditaire. Un ami propose le bar des marins, un lieu de tous les jours ou chez lui ; un commanditaire, un lieu
 * de tous les jours. Heures et fermeture : `world.isVenueOpen`. Jamais un lieu qui ne sert plus le joueur, ni un lieu qui fermerait avant qu'il y soit.
 *
 * Notes, facultatives dans la sauvegarde. Ami : `FriendState.memo.bar` (jusqu'à quand il attend) et `ou` (absent : au bar des marins).
 * Commanditaire : `Contact.memo.rdvA`, `rdvOu` et `rdvPour` (le contrat).
 */
import { PHONE, PHONE_TEXTS, SHOPS } from '../../data';
import { clockOf, nextHour } from '../city/clock';
import { manStats } from '../economy/men';
import { entrancesOf, traveller } from '../nav';
import { distance, inSentence, isUpstairs, placeAt } from '../query';
import { PLAYER_ID, type Contact, type Contract, type FriendId, type GameState, type NavTarget, type RejectReason, type SimContext, type TextRef, type Vec2, type VenueDef, type VenueKind } from '../types';
import { floorName, floorOf, getMap, holdDoor, homeById, isVenueOpen, towerById, venueAt, venueById, venueState } from '../world';
import { addMessage, say } from './messages';
import { bossOf, hasLine, note, spanOf, streetName, talk } from './people';

const BAR = 'bar_marins', F = PHONE.friends;
/** Là où l'on peut s'asseoir et parler. */
const FRIENDLY: readonly VenueKind[] = ['restaurant', 'boite', 'galerie'], DISCREET: readonly VenueKind[] = ['restaurant', 'boite', 'hotel'];
/** Un chemin à pied, en plus du vol d'oiseau. Comme `trips.travelTime`. */
const DETOUR = 1.25;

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
  return home?.floor === undefined ? street : `${street}, ${floorName(home.floor)}, porte ${homeId.split('/')[2]!.toUpperCase()}`;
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
/** Le joueur y est : dedans si l'on y entre, sinon devant la porte, au bon étage. */
export function isThere(state: GameState, { venue, spot }: Place, at: Vec2): boolean {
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
  return now + (distance(traveller(state, getMap()).pos, door) * DETOUR) / speed <= end ? end : null;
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
  const params = { rue: place.name, temps: spanOf(until - ctx.state.time.now) };
  // Les deux premières phrases conviennent à tous, qu'on se tutoie ou non.
  const text = hasLine(key) ? talk(ctx, contact, key, params) : { key: 'marche/convenu/rendezvous', variant: ctx.rng.int(0, 1), params };
  addMessage(ctx, contact.id, 'lui', { text, attachment: { type: 'lieu', target: place.target, streetId: null } }, true);
}
/** Le lieu a fermé avant l'heure, ou ne veut plus du joueur : personne n'est en faute. */
export function callOff(ctx: SimContext, contact: Contact): void {
  addMessage(ctx, contact.id, 'lui', { text: hasLine('message/lieu_ferme') ? talk(ctx, contact, 'message/lieu_ferme') : { key: 'reponse/impossible', variant: 2, params: {} } }, true);
}

// --- Avec un ami ------------------------------------------------------------------------------------

/** Son logement, s'il invite chez lui : assez proche du joueur, et réveillé. */
function homeFor(state: GameState, contact: Contact, id: FriendId, until: number): Meeting | null {
  const { buildingId } = PHONE_TEXTS.friends[id], home = homeById(getMap(), buildingId), { now } = state.time;
  if (home?.kind !== 'logement' || contact.relation < F.favors.service || getMap().services.some((s) => distance(s.pos, frontOf(buildingId)!) <= PHONE.shopRange)) return null;
  const [from, to] = F.sleep, { hour } = clockOf(now), place = placeById(buildingId);
  const end = place && !(hour >= from && hour < to) ? waitsUntil(state, place, Math.min(until, nextHour(now, from))) : null;
  return place && end !== null ? { place, until: end } : null;
}
/** « On va boire un verre ? » Il choisit où. Rend ce qu'il répond, et jusqu'à quand il attend. */
export function meetFriend(ctx: SimContext, contact: Contact, id: FriendId): { ou: string | null; until: number; text: TextRef } {
  const { state } = ctx, latest = state.time.now + F.barTime, home = homeFor(state, contact, id, latest), bar: Meeting = { place: placeById(BAR)!, until: latest };
  const meeting = ctx.rng.pick([bar, ...venuesFor(state, FRIENDLY, latest), ...(home ? [home] : [])]), { place, until } = meeting, params = { temps: spanOf(until - state.time.now) };
  goTo(ctx, place);
  if (meeting === bar) return { ou: null, until, text: talk(ctx, contact, 'reponse/bar', params) };
  writeDown(ctx, contact, meeting, meeting === home ? 'message/chez_moi' : 'message/lieu');
  // Celles de `reponse/bar` qui ne nomment pas le bar ; l'adresse, il l'écrit.
  return { ou: place.id, until, text: hasLine('reponse/verre') ? talk(ctx, contact, 'reponse/verre', params) : { key: 'reponse/bar', variant: ctx.rng.int(1, 2), params } };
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
  if (Number(contract.memo.vu ?? 0) >= PHONE.photo.cibleVue) return 'inutile';
  return venuesFor(state, DISCREET, Math.min(contract.until, state.time.now + F.barTime)).length ? null : 'pas_encore_disponible';
}
export function meetClient(ctx: SimContext, contact: Contact): TextRef {
  const { state } = ctx, contract = running(state, contact);
  if (!contract || checkClientMeeting(state, contact)) return talk(ctx, contact, 'reponse/impossible');
  const meeting = ctx.rng.pick(venuesFor(state, DISCREET, Math.min(contract.until, state.time.now + F.barTime))), { place, until } = meeting;
  Object.assign(contact.memo, { rdvA: until, rdvOu: place.id, rdvPour: contract.id });
  goTo(ctx, place);
  writeDown(ctx, contact, meeting, 'message/lieu/client');
  return hasLine('reponse/rendezvous_client') ? say(ctx, 'reponse/rendezvous_client') : { key: 'marche/convenu/rendezvous', variant: 1, params: { rue: place.name, temps: spanOf(until - state.time.now) } };
}
/** Un pas : il l'a rejoint, il l'a fait attendre, ou le lieu a fermé. */
export function stepMeetings(ctx: SimContext): void {
  const { state } = ctx, { now, tick } = state.time;
  if (tick % 20) return;
  for (const contact of state.phone.contacts) {
    const { memo } = contact;
    if (memo.rdvA === undefined) continue;
    const place = placeById(String(memo.rdvOu)), contract = running(state, contact), boss = state.phase === 'mission' ? bossOf(state) : null, late = now >= Number(memo.rdvA);
    const met = !!place && !!boss && !late && isWelcome(state, place) && isThere(state, place, boss.pos), over = !place || contract?.id !== memo.rdvPour;
    if (!met && !over && !late && isWelcome(state, place)) continue;
    delete memo.rdvA; delete memo.rdvOu; delete memo.rdvPour;
    if (over) continue;
    if (met) {
      contract!.memo.vu = Math.max(Number(contract!.memo.vu ?? 0), PHONE.photo.cibleVue);
      note(ctx, contact, hasLine('note/rendezvous_client') ? 'rendezvous_client' : 'venu');
      addMessage(ctx, contact.id, 'lui', { text: talk(ctx, contact, 'dit/contrat', { cible: contract!.target.name, rue: streetName(contract!.streetId), temps: spanOf(contract!.until - now) }) }, true);
    } else if (late) addMessage(ctx, contact.id, 'lui', { text: { key: 'marche/manque', variant: 1, params: {} } }, true);
    else callOff(ctx, contact);
  }
}

/** Rendez-vous en cours, pour l'agenda. Pure. */
export function meetingsOf(state: GameState): { contactId: string; until: number; place: Place }[] {
  const { friends, contacts } = state.phone;
  return [
    ...friends.filter((f) => f.memo.bar !== undefined).map((f) => ({ contactId: `ami:${f.id}`, until: Number(f.memo.bar), place: friendPlace(f.memo.ou) })),
    ...contacts.flatMap((c) => { const place = c.memo.rdvA === undefined ? null : placeById(String(c.memo.rdvOu)); return place ? [{ contactId: c.id, until: Number(c.memo.rdvA), place }] : []; }),
  ];
}
