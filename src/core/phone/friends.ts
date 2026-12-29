/**
 * Les six amis. On en croise un devant chez lui à ses heures, on lui demande son numéro, puis la relation ouvre ses services.
 * Personnalité, lieu et heures : `phone-texts.json`. Nombres : `PHONE.friends`. Chaque avantage passe par un système existant.
 */
import { GOODS, PHONE, PHONE_TEXTS } from '../../data';
import { clockOf } from '../city/clock';
import { addDirty, careFor, carePrice, checkCare } from '../economy';
import { gainXp } from '../economy/men';
import { isFullyKnown } from '../nav';
import { revealDistrict } from '../nav';
import { tell } from '../npc';
import { addGood, bagRoom } from '../player/bag';
import { distance, isActive, manById, newId } from '../query';
import { DISTRICT_IDS, FRIEND_IDS, PLAYER_ID, type CallChoice, type Contact, type FavorId, type FriendId, type FriendState, type GameState, type GoodId, type RejectReason, type SimContext, type TextRef, type Vec2 } from '../types';
import { getMap } from '../world';
import { changeRelation } from './bonds';
import { addContact, contactById } from './contacts';
import { checkGuest, fallen, startGuest, tooFar } from './guests';
import { canStart, startIncident } from './incidents';
import { callOff, checkHome, flatOf, friendPlace, frontOf, hasJoined, isSpoiled, isTogether, isWelcome, meetAtHome, meetFriend, waiterOf } from './meetings';
import { addMessage } from './messages';
import { bossOf, inDanger, note, spanOf, talk, quarterName } from './people';
import { isPhoneLive } from './read';
import { startTrip, tripOf } from './trips';
import { stepHosts, stepVisit, sweepHosts } from './visits';

const F = PHONE.friends;
const GIFT: GoodId = 'montre';

export const friendOf = (state: GameState, id: FriendId): FriendState | null => state.phone.friends.find((f) => f.id === id) ?? null;
/** Là où on le croise, dans la rue : pour un appartement, devant l'immeuble. */
export function doorOf(id: FriendId): Vec2 | null {
  return frontOf(PHONE_TEXTS.friends[id].buildingId);
}
const isOut = (state: GameState, id: FriendId): boolean => {
  const { hours: [from, to] } = PHONE_TEXTS.friends[id], { hour } = clockOf(state.time.now);
  return (hour >= from && hour < to) || hour + 24 < to;
};
/** Il a donné son numéro. */
export function befriend(ctx: SimContext, id: FriendId): void {
  const { state } = ctx, { now } = state.time;
  if (friendOf(state, id)) return;
  // Le suivant attendra : on ne les rencontre pas tous le même soir.
  state.phone.memo.croiseA = now + ctx.rng.range(F.meetEvery[0], F.meetEvery[1]);
  state.phone.friends.push({ id, step: 0, nextStepAt: now + F.stepEvery / 2, favorAt: 0, memo: {} });
  ctx.emit({ type: 'phone_friend', friendId: id, step: 0 });
}

// --- Services -----------------------------------------------------------------------------------

export const favorKey = ({ ref }: Contact, favor: FavorId): string => (favor === 'service' && ref.type === 'ami' ? `service_${ref.friendId}` : favor);
export function checkFavor(state: GameState, contactId: string, favor: FavorId): RejectReason | null {
  const contact = contactById(state, contactId);
  if (contact?.ref.type !== 'ami') return 'introuvable';
  const { friendId } = contact.ref, friend = friendOf(state, friendId);
  if (!friend) return 'introuvable';
  if (contact.relation < F.favors[favor]) return 'relation_insuffisante';
  if (favor === 'mission' && friend.memo.mission !== undefined) return 'deja_fait';
  if (favor === 'cadeau' && friend.memo.cadeau === true) return 'deja_fait';
  if (favor === 'bar' && friend.memo.bar !== undefined) return 'rendezvous_en_cours';
  if (favor !== 'voiture' && favor !== 'combat' && state.time.now < friend.favorAt) return 'pas_encore_disponible';
  switch (favor) {
    case 'service': return checkService(state, contact, friendId);
    case 'voiture': return checkGuest(state, contact, { purpose: 'amener_voiture', mode: 'voiture', vehicleId: null });
    case 'combat': return checkGuest(state, contact, { purpose: 'couvrir', mode: 'pied', vehicleId: null });
    case 'cadeau': return state.phase !== 'mission' ? 'mauvaise_phase' : bagRoom(state) < GOODS[GIFT].size ? 'sac_plein' : null;
    // Il rappelle sur le numéro du joueur : sur un jetable, personne ne peut.
    case 'mission': return !state.phone.main || state.phone.incidents.length || !canStart(state, 'dette_ami', contactId) ? 'pas_encore_disponible' : null;
    default: return null;
  }
}
/** « On se voit chez toi ? » : mêmes attentes qu'un verre, et l'amitié qu'il faut pour être invité. Pure. */
export function checkVisit(state: GameState, contact: Contact): RejectReason | null {
  if (contact.ref.type !== 'ami') return 'introuvable';
  const { friendId } = contact.ref, home = checkHome(state, contact, friendId);
  return home === 'introuvable' || home === 'relation_insuffisante' ? home : checkFavor(state, contact.id, 'bar') ?? (tripOf(state, contact.id) ? 'deja_en_route' : home);
}
export function askVisit(ctx: SimContext, contact: Contact): TextRef {
  const { state } = ctx, friend = contact.ref.type === 'ami' && !checkVisit(state, contact) ? friendOf(state, contact.ref.friendId) : null, meeting = friend && meetAtHome(ctx, contact, friend.id);
  if (!friend || !meeting) return talk(ctx, contact, 'reponse/impossible');
  Object.assign(friend.memo, { bar: meeting.until, ou: meeting.ou });
  return talk(ctx, contact, 'reponse/chez_toi', { temps: spanOf(meeting.until - state.time.now) });
}
/** Le blessé dont l'infirmier peut s'occuper : le joueur d'abord. */
const patient = (state: GameState): number | null => [PLAYER_ID, ...state.men.map((m) => m.id)].find((id) => { const why = checkCare(state, id); return why === null || why === 'trop_cher'; }) ?? null;
function checkService(state: GameState, contact: Contact, id: FriendId): RejectReason | null {
  switch (id) {
    case 'serveuse': return DISTRICT_IDS.some((d) => !isFullyKnown(state, d)) ? null : 'inutile';
    case 'chauffeur': return checkGuest(state, contact, { purpose: 'chercher', mode: 'voiture', vehicleId: null });
    case 'infirmier': return patient(state) === null ? 'inutile' : null;
    case 'docker': return state.phone.pacts.some((p) => p.gangId === 'dockers') ? 'inutile' : null;
    default: return null;
  }
}
/** Une faveur demandée à un ami, après `checkFavor`. Rend ce qu'il répond. */
export function askFavor(ctx: SimContext, contactId: string, favor: FavorId): TextRef {
  const { state } = ctx, contact = contactById(state, contactId)!, { now } = state.time;
  if (checkFavor(state, contactId, favor) || contact.ref.type !== 'ami') return talk(ctx, contact, 'reponse/impossible');
  const friend = friendOf(state, contact.ref.friendId)!, params: TextRef['params'] = {};
  const far = favor === 'voiture' || favor === 'combat' || (favor === 'service' && friend.id === 'chauffeur') ? tooFar(ctx, contact) : null;
  if (far) return far;
  // Pour `mission`, l'attente part de son rappel : tant qu'il n'a pas rappelé, elle ne coûte rien.
  if (favor === 'service' || favor === 'cadeau') friend.favorAt = now + F.favorEvery;
  switch (favor) {
    case 'bar': {
      const { ou, until, text } = meetFriend(ctx, contact, friend.id);
      friend.memo.bar = until;
      if (ou === null) delete friend.memo.ou; else friend.memo.ou = ou;
      return text;
    }
    case 'service': if (!serve(ctx, contact, friend.id, params)) { friend.favorAt = 0; return talk(ctx, contact, 'reponse/impossible'); } break;
    case 'voiture': case 'combat': {
      const trip = startTrip(ctx, contactId, { purpose: favor === 'voiture' ? 'amener_voiture' : 'couvrir', mode: favor === 'voiture' ? 'voiture' : 'pied', vehicleId: null });
      if (!trip) return talk(ctx, contact, 'reponse/impossible');
      params.temps = spanOf(trip.arrivesAt - now);
      break;
    }
    case 'cadeau':
      addGood(ctx, { id: newId(state), kind: GIFT, value: Math.round((GOODS[GIFT].value[0] + GOODS[GIFT].value[1]) / 2), takenAt: now });
      friend.memo.cadeau = true;
      note(ctx, contact, 'cadeau');
      break;
    // Il raccroche, puis il rappelle : on est encore en ligne avec lui.
    case 'mission': friend.memo.mission = now + PHONE.calls.waitAnswer[1]; break;
  }
  return talk(ctx, contact, `reponse/${favorKey(contact, favor)}`, params);
}
function serve(ctx: SimContext, contact: Contact, id: FriendId, params: Record<string, string | number>): boolean {
  const { state } = ctx, boss = bossOf(state);
  switch (id) {
    // Au comptoir, on entend tout : les adresses d'un quartier.
    case 'serveuse': { const d = DISTRICT_IDS.find((x) => !isFullyKnown(state, x))!; revealDistrict(ctx, d); params.quartier = quarterName(d); break; }
    case 'chauffeur': { const trip = startGuest(ctx, contact, 'chercher', 'voiture'); if (!trip) return false; trip.memo.chauffeur = true; params.temps = spanOf(trip.arrivesAt - state.time.now); break; }
    // Les mêmes soins que le médecin, sans la note : il ne se fait pas payer.
    case 'infirmier': { const who = patient(state)!, price = carePrice(state); addDirty(ctx, price, 'achat'); if (careFor(ctx, who)) { addDirty(ctx, -price, 'achat'); return false; } params.nom = manById(state, who)?.name.split(' ')[0] ?? ''; break; }
    case 'boxeuse': gainXp(ctx, state.player.man, 'corps_a_corps', F.xp); break;
    // Un joli portrait dans le quartier : on y parle du joueur en bien.
    case 'photographe': tell(ctx, { kind: 'aide', personIds: [], pos: boss?.pos ?? { ...getMap().hideout.vehicleSpawn.pos }, weight: 0.8, aboutPlayer: true, subjectId: null, caseId: null }); break;
    case 'docker': state.phone.pacts.push({ gangId: 'dockers', kind: 'treve', streetId: null, until: state.time.now + F.truce }); params.temps = spanOf(F.truce); break;
  }
  note(ctx, contact, `service_${id}`);
  return true;
}

// --- Son histoire --------------------------------------------------------------------------------

/** Une étape : il raconte, le joueur choisit quoi en dire. Vrai si c'était une réponse à son histoire. */
export function answerStory(ctx: SimContext, contact: Contact, choiceId: string): TextRef | null {
  if (contact.ref.type !== 'ami' || !choiceId.startsWith('histoire_')) return null;
  const friend = friendOf(ctx.state, contact.ref.friendId), side = choiceId.slice('histoire_'.length);
  if (!friend) return null;
  changeRelation(ctx, contact, side === 'a' ? PHONE.relation.helped : PHONE.relation.call);
  return talk(ctx, contact, `histoire/${friend.id}/${friend.step}/${side}/suite`);
}
function stepStory(ctx: SimContext, friend: FriendState): void {
  const { state } = ctx, { now } = state.time, contact = contactById(state, `ami:${friend.id}`);
  if (!contact || contact.gone || friend.step >= 3 || friend.nextStepAt === null || now < friend.nextStepAt || contact.relation < F.steps[friend.step] || tripOf(state, contact.id)) return;
  if (state.phone.messages[contact.id]?.some((m) => m.replies.length)) return;
  friend.step = (friend.step + 1) as FriendState['step'];
  friend.nextStepAt = friend.step >= 3 ? null : now + F.stepEvery;
  const key = `histoire/${friend.id}/${friend.step}`;
  const reply = (side: 'a' | 'b'): CallChoice => ({ id: `histoire_${side}`, label: { key: `${key}/${side}`, variant: 0, params: {} }, effect: { type: 'rien' } });
  addMessage(ctx, contact.id, 'lui', { text: { key, variant: 0, params: {} }, replies: [reply('a'), reply('b')], repliesUntil: now + PHONE.friends.stepEvery / 2 });
  note(ctx, contact, `histoire_${friend.step}`);
  ctx.emit({ type: 'phone_friend', friendId: friend.id, step: friend.step });
}

// --- Un pas ---------------------------------------------------------------------------------------

export function stepFriends(ctx: SimContext): void {
  const { state } = ctx, { phone, time: { now, tick } } = state;
  stepHosts(ctx);
  if (tick % 20) return;
  sweepHosts(ctx);
  const boss = state.phase === 'mission' ? bossOf(state) : null, calm = isPhoneLive(state) && !inDanger(state) && !phone.call;
  for (const friend of phone.friends) {
    if (friend.memo.bar !== undefined) stepBar(ctx, friend, boss?.pos ?? null);
    if (friend.memo.mission !== undefined) stepMission(ctx, friend, calm);
    if (calm && tick % 100 === 0) stepStory(ctx, friend);
  }
  if (boss && tick % 40 === 0 && now >= Number(phone.memo.croiseA ?? F.meetFirst) && !inDanger(state) && !isMeeting(state)) FRIEND_IDS.some((id) => !friendOf(state, id) && cross(ctx, id, boss.pos));
}
/** Il rappelle dès qu'on est tranquille. Impossible trop longtemps : on pourra lui redemander. */
function stepMission(ctx: SimContext, friend: FriendState, calm: boolean): void {
  const { state } = ctx, { now, tick } = state.time, at = Number(friend.memo.mission);
  if (now < at) return;
  const started = calm && tick % 100 === 0 && !state.phone.incidents.length && startIncident(ctx, 'dette_ami', `ami:${friend.id}`);
  if (!started && now < at + PHONE.incidents.lookTime) return;
  delete friend.memo.mission;
  if (started) friend.favorAt = now + F.favorEvery;
}
/** Un verre promis : on y va, il a attendu pour rien, ou le lieu a fermé entre-temps. */
function stepBar(ctx: SimContext, friend: FriendState, pos: Vec2 | null): void {
  const { state } = ctx, contact = contactById(state, `ami:${friend.id}`), place = friendPlace(friend.memo.ou), late = state.time.now >= Number(friend.memo.bar);
  const open = isWelcome(state, place), { memo } = friend, over = () => { for (const key of ['bar', 'ou', 'arriveA', 'verreA']) delete memo[key]; };
  if (!contact) return over();
  const flat = flatOf(place);
  if (flat) return stepVisit(ctx, friend, contact, place, flat);
  const waiter = waiterOf(state, contact.id), together = memo.verreA !== undefined;
  if (isSpoiled(state, waiter)) {
    over();
    if (!isActive(waiter!)) return fallen(ctx, contact, waiter!);
    changeRelation(ctx, contact, PHONE.relation.ignored);
    addMessage(ctx, contact.id, 'lui', { text: talk(ctx, contact, 'message/verre_gache') }, true);
    return;
  }
  if (together ? !isTogether(state, contact.id, memo, pos) : hasJoined(state, contact.id, place, memo, pos)) {
    // Assis avec lui : le temps d'un verre. Sans personne à table, il n'y a rien à attendre.
    if (!together && waiter) { memo.verreA = state.time.now + PHONE.meetings.visit; return; }
    over();
    friend.favorAt = state.time.now + F.favorEvery;
    changeRelation(ctx, contact, PHONE.relation.helped);
    note(ctx, contact, place.id === 'bar_marins' ? 'bar' : 'lieu', { lieu: place.name });
    addMessage(ctx, contact.id, 'lui', { text: talk(ctx, contact, 'message/bar') }, true);
  } else if (together) {
    return;
  } else if (late) {
    over();
    changeRelation(ctx, contact, PHONE.relation.ignored);
    addMessage(ctx, contact.id, 'lui', { text: talk(ctx, contact, 'message/bar_rate') }, true);
  } else if (!open) {
    over();
    callOff(ctx, contact);
  }
}
/** Quelqu'un attend déjà d'être rencontré, devant chez lui ou à côté de sa voiture en panne : jamais deux à la fois. */
export const isMeeting = ({ phone }: GameState): boolean =>
  phone.trips.some((t) => t.memo.croise === true) || phone.incidents.some((i) => i.kind === 'ami_en_panne' && i.memo.inconnu === true);
/** Le joueur passe près de chez lui, à ses heures : il est là, devant la porte, en vrai. Vrai : il y est. */
function cross(ctx: SimContext, id: FriendId, pos: Vec2): boolean {
  const { state } = ctx, { now } = state.time, door = doorOf(id), key = `croise:${id}`;
  if (!door || !isOut(state, id) || distance(pos, door) > PHONE.incidents.sceneDistance[0] || now < Number(state.phone.memo[key] ?? 0)) return false;
  const contact = addContact(state, { type: 'ami', friendId: id }, false, null);
  if (!contact || tripOf(state, contact.id)) return false;
  const trip = startGuest(ctx, contact, 'rendezvous', 'pied', door, null, door);
  state.phone.memo[key] = now + (trip ? F.stay * 2 : 10);
  if (!trip) return false;
  trip.memo.croise = true;
  // Pas abordé : quelqu'un d'autre, ou lui, une autre fois.
  state.phone.memo.croiseA = now + F.meetAgain;
  return true;
}
