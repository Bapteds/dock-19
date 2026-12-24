/**
 * Appels. Un seul à la fois, `state.phone.call`. La simulation avance pendant qu'on parle.
 * À écrire (dev-telephone, vague 2 : hommes ; vague 3 : tous). Phrases et choix : `src/data/phone-texts.json`.
 */
import type { CallChoice, ChoiceOffer, GameState, NoAnswerReason, PhoneCall, SimContext } from '../types';

/** Ce que ce contact propose maintenant, chaque choix avec son refus éventuel. Pour l'appel, et grisé dans la fiche. Pure. */
export function offersOf(_state: GameState, _contactId: string): ChoiceOffer[] {
  return [];
}
/** Le joueur compose : sonnerie, puis il décroche ou `noAnswerOf` dit pourquoi non. */
export function placeCall(_ctx: SimContext, _contactId: string): PhoneCall | null {
  return null;
}
/** Quelqu'un appelle. null : déjà en ligne, éteint, hors réseau, ou combat (`PHONE.calls.dangerQuiet`). `incidentId` : ce qu'il annonce. */
export function receiveCall(_ctx: SimContext, _contactId: string, _incidentId: number | null = null): PhoneCall | null {
  return null;
}
export function answerCall(_ctx: SimContext, _accept: boolean): void {}
export function hangUp(_ctx: SimContext, _reason: NoAnswerReason | null = null): void {}
/** Un choix, après que `sim` a joué sa commande s'il en a une : réplique suivante, venue, marché, faveur, accord, réponse à un événement. */
export function applyChoice(_ctx: SimContext, _contactId: string, _choice: CallChoice): void {}
/** Un pas : sonnerie (bruit `telephone` pour les habitants), silence, rappels prévus. */
export function stepCalls(_ctx: SimContext): void {}
