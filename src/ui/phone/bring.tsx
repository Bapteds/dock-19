/** La voiture que le joueur a laissée en ville : un homme va la chercher et la lui amène. Le même bouton au téléphone et sur la fiche de la grande carte. */
import { checkRequest, noAnswerOf, shortNameOf } from '../../core/phone';
import { checkLeftCar } from '../../core/phone/trips';
import { PHONE_OPEN, vehicleById } from '../../core/query';
import type { Command, Contact, DealRequest, EntityId, GameState, RejectReason } from '../../core/types';
import { Button, whyNot } from '../parts';
import { store } from '../store';
import { REASONS } from '../text';

export const bringRequest = (vehicleId: EntityId): DealRequest => ({ terms: { type: 'amener', vehicleId }, way: 'livraison' });
/** L'homme qui l'amènerait. D'abord ceux qui peuvent ; `why` : ce qui retient le meilleur. null : personne à appeler. */
export function carrierOf(s: GameState, vehicleId: EntityId): { c: Contact; why: RejectReason | null } | null {
  const men = s.phone.contacts.filter((c) => c.kind === 'homme' && c.hasNumber && !c.gone && noAnswerOf(s, c.id) === null).map((c) => ({ c, why: checkRequest(s, c.id, bringRequest(vehicleId)) }));
  return men.find((m) => m.why === null) ?? men[0] ?? null;
}
/** Ce qui tient à la voiture, pas à celui qui irait la chercher. */
const OF_CAR: Partial<Record<RejectReason, string>> = { introuvable: 'Elle ne peut pas rouler', deja_en_route: 'On te l\'amène déjà', inutile: 'Tu es à côté' };
const OF_MAN: Partial<Record<RejectReason, string>> = { inutile: 'Tes hommes sont avec toi', deja_en_route: 'Tes hommes sont déjà en route', trop_de_monde: 'Trop de monde en route' };
/** null : ce n'est pas la voiture qu'il a laissée. `why` : le refus, en clair. */
export function bringOf(s: GameState, vehicleId: EntityId): { why: string | null; go: () => void } | null {
  if (!PHONE_OPEN || s.traffic.lastCar?.vehicleId !== vehicleId || !vehicleById(s, vehicleId)) return null;
  const car = checkLeftCar(s, vehicleId), man = car ? null : carrierOf(s, vehicleId), go = () => {};
  if (car) return { why: OF_CAR[car] ?? REASONS[car], go };
  if (!man) return { why: 'Personne pour te l\'amener', go };
  if (man.why) return { why: OF_MAN[man.why] ?? REASONS[man.why], go };
  // Le téléphone lui-même peut manquer, être éteint ou sans réseau.
  const command: Command = { type: 'phone_deal', contactId: man.c.id, request: bringRequest(vehicleId) };
  return { why: whyNot(s, command), go: () => { store.dispatch(command); store.toast(`${shortNameOf(s, man.c)} va la chercher`, 'bon'); } };
}
/** `then` : après l'envoi, fermer la fiche par exemple. Rien pour une autre voiture. */
export function BringCar({ s, vehicleId, then }: { s: GameState; vehicleId: EntityId; then?: () => void }) {
  const it = bringOf(s, vehicleId);
  return it && <Button why={it.why} onClick={() => { it.go(); then?.(); }}>Fais-la-moi amener</Button>;
}
