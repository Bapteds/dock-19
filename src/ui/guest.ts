/** Chez quelqu'un : en voleur, ou à sa place ? Les conseils et les rappels du cambriolage ne parlent qu'au voleur. */
import { isInvited } from '../core/phone';
import type { GameState } from '../core/types';
import { homeById, homeFacts, venueState } from '../core/world';
import { store } from './store';

/** Reçu par un ami dans ce logement, jusqu'à ce qu'il ressorte : `isInvited` s'arrête quand l'ami le raccompagne. */
const isFriend = (s: GameState, homeId: string): boolean =>
  isInvited(s, homeId) || s.phone.friends.some((f) => f.memo.ou === homeId && f.memo.visiteA !== undefined);
/** Il a le droit d'être là : chez lui, dans sa chambre louée, ou chez un ami. */
export const isWelcome = (s: GameState, homeId: string): boolean =>
  homeFacts(s, homeId)?.owned === true || venueState(s, homeId.split('/')[0]!).room?.homeId === homeId || isFriend(s, homeId);

/** Le logement où il est entré, null dehors, dans un hall ou dans un lieu public. */
const inside = (s: GameState) => { const { active } = s.homes; return active?.enteredBy ? homeById(store.api.map, active.homeId) : null; };
/** Chez un ami qui l'a invité, entré par la porte ouverte. */
export function isGuest(s: GameState): boolean {
  const home = inside(s);
  return !!home && s.homes.active!.enteredBy === 'cle' && isFriend(s, home.id);
}
/** Chez quelqu'un où il n'a rien à faire. Une boutique ouverte où il est entré par la porte : non. Une porte forcée : oui, même chez un ami. */
export function isBurglar(s: GameState): boolean {
  const home = inside(s);
  if (!home) return false;
  const open = s.homes.active!.enteredBy === 'cle';
  return home.kind === 'commerce' ? !open : !isWelcome(s, home.id) || (!open && isFriend(s, home.id));
}
