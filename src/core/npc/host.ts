/**
 * Quelqu'un reçoit le joueur chez lui, le plus souvent une amie du téléphone : elle n'est pas du recensement et n'y entre jamais. `phone` dit quand, pose son
 * corps et le retire ; ici, on répond si elle peut ouvrir, et on la fait se conduire comme quelqu'un qui a invité.
 *
 * `Unit.memo.hote` : le logement où elle reçoit, écrit par `phone`. C'est à cette note qu'on la reconnaît ; `Mind.memo.hote` la recopie.
 */
import { PHONE, PHONE_TEXTS } from '../../data';
import { clockOf } from '../city';
import { isActive, unitById } from '../query';
import { FRIEND_IDS, type EntityId, type FriendId, type GameState, type Mind, type Unit } from '../types';
import { getMap, homeById, inHome } from '../world';
import { createMind, temperOf, type Scene } from './common';
import { personOfUnit } from './people';
import { seatOf } from './people/roster';

export type HostState = 'pret' | 'absent' | 'mort' | 'arrete' | 'endormi';

const nameOf = (id: FriendId): string => PHONE_TEXTS.friends[id].name;
const isHostOf = (u: Unit, homeId: string): boolean => u.faction === 'civil' && u.memo.hote === homeId;

/**
 * Peut-elle ouvrir sa porte maintenant ? Un ami par son `FriendId`, quelqu'un qui a un corps par le numéro de son unité.
 * `absent` : ce n'est pas chez elle, elle est dehors, blessée, retenue ou partie. Pure.
 */
export function hostReady(state: GameState, hostId: FriendId | EntityId, homeId: string): HostState {
  return typeof hostId === 'string' ? friendReady(state, hostId, homeId) : unitReady(state, unitById(state, hostId), homeId);
}
function friendReady(state: GameState, id: FriendId, homeId: string): HostState {
  const { phone, mission, time } = state, contact = phone.contacts.find((c) => c.ref.type === 'ami' && c.ref.friendId === id);
  const body = mission?.units.find((u) => isHostOf(u, homeId) && u.name === nameOf(id) && u.life !== 'parti');
  if (contact?.gone === 'mort' || body?.life === 'mort') return 'mort';
  if (contact?.gone || PHONE_TEXTS.friends[id].buildingId !== homeId || !homeById(getMap(), homeId)) return 'absent';
  if (body) return isActive(body) ? 'pret' : 'absent';
  // En route vers le joueur ou devant chez elle, à l'hôpital, ou retenue par ses dettes.
  if ((contact?.awayUntil ?? 0) > time.now || phone.trips.some((t) => t.contactId === contact?.id)) return 'absent';
  const [from, to] = PHONE.friends.sleep, { hour } = clockOf(time.now);
  return hour >= from && hour < to ? 'endormi' : 'pret';
}
function unitReady(state: GameState, u: Unit | null, homeId: string): HostState {
  const home = homeById(getMap(), homeId);
  if (u?.life === 'mort') return 'mort';
  if (!u || !home) return 'absent';
  const personId = personOfUnit(state, u.id), seat = personId === null ? null : seatOf(state, personId), fate = seat && state.people.list[seat.key]?.fate;
  if (fate === 'mort' || fate === 'prison') return fate === 'mort' ? 'mort' : 'arrete';
  if (!isActive(u) || !inHome(getMap(), home, u.pos)) return 'absent';
  return state.npc.minds[u.id]?.asleep ? 'endormi' : 'pret';
}

/** À chaque pas, avant les têtes : celle que `phone` vient de poser reçoit la sienne. Son caractère est celui de ses textes. */
export function adoptHosts(s: Scene): void {
  for (const u of s.mission.units) {
    if (typeof u.memo.hote !== 'string' || u.faction !== 'civil' || !isActive(u) || !u.ai || s.npc.minds[u.id]) continue;
    const id = FRIEND_IDS.find((f) => nameOf(f) === u.name);
    createMind(s, u, id ? PHONE_TEXTS.friends[id].temper : temperOf(s, u), null, false).memo.hote = u.memo.hote;
  }
}
/** Elle reçoit, dans la maison ouverte. */
export const isHosting = (s: Scene, mind: Mind): boolean => s.def !== null && mind.memo.hote === s.def.id;
/** Le joueur est attendu dans la maison ouverte : ceux qui y vivent aussi le laissent en paix, tant que celle qui l'a invité n'a rien à lui reprocher. */
export function isInvited(s: Scene): boolean {
  if (s.home?.enteredBy !== 'cle') return false;
  for (const mind of Object.values(s.npc.minds)) if (isHosting(s, mind) && mind.mode !== 'alerte' && s.byId.has(mind.unitId)) return true;
  return false;
}
