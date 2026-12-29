/**
 * Téléphone du joueur. Propriétaire : dev-telephone. Seul module à écrire `state.phone`, sauf `ledger` (`economy/phone.ts`).
 * Types : `types-phone.ts`. Contrats : docs/ARCHITECTURE.md, « Téléphone ».
 *
 * Il n'invente aucune règle : il appelle les systèmes existants, avec leurs contrôles et leurs prix.
 * `read` : lectures sans dépendance, pour les modules bas (`player`, `npc`, `nav`). `contacts` : répertoire. `device` : l'appareil.
 * `bonds` : relations. `meet` : rencontres et touche E. `trips`, `guests` : venues. `deals` : marchés. `meetings` : où se retrouver. `visits` : reçu chez un ami. `calls`, `talk`, `messages`,
 * `photos` : ce qui se dit. `friends`, `pacts`, `incidents`, `victim` : ce qui se joue. `screen` : ce que l'écran montre.
 */
import type { SimContext } from '../types';
import { forget, syncOthers } from './bonds';
import { stepCalls } from './calls';
import { syncMen, syncTaxi } from './contacts';
import { stepDeals } from './deals';
import { stepDevice, stepOut } from './device';
import { stepFriends } from './friends';
import { stepIncidents } from './incidents';
import { stepMeetings } from './meetings';
import { stepMessages } from './messages';
import { stepPacts } from './pacts';
import { stepTrips } from './trips';
import { stepVictims } from './victim';

export { hearRefusal, isHushed, offersOf } from './calls';
export { applyPhoneCommand, checkPhoneCommand, isOfferGone, linkedCommand } from './commands';
export { addContact, contactById, contactIdOf, isServiceUnlocked, nameOf, noAnswerOf, relationOf, shortNameOf, seedContacts, serviceOf } from './contacts';
export { checkRequest, checkSettle, placeNow, quoteOf } from './deals';
export { checkBuy, checkLine, checkUnlock, checkUse, losePhone, newPhone, settlePhone } from './device';
export { phoneInteractions } from './meet';
export { checkPhoto, photoSubjects } from './photos';
export { freePlace } from './talk';
export { possibleIncidents } from './incidents';
export { appointmentsOf, type Appointment } from './meetings';
export { pressesRival } from './pacts';
export { GUIDE, firstName, inDanger, keyFor, spanOf, streetName, whereIs, type Whereabouts } from './people';
export { deviceOf, handsBusy, isInvited, isPhoneLive, isPhoneOut, networkOf, pactWith, phoneGlow, phonePace } from './read';
export { agendaOf, appsOf, noticesOf, phoneText, unreadOf } from './screen';
export { checkTrip, tripOf, tripPos } from './trips';

/** Le répertoire se relit une fois par seconde : un homme recruté ou perdu y est aussitôt. */
const SYNC_STEPS = 20, OTHERS_STEPS = 100, FORGET_STEPS = 1200;

/** Un pas, après `economy` : il lit tous les événements du pas. Appelé seulement si `PHONE_OPEN`. */
export function stepPhone(ctx: SimContext): void {
  const { tick } = ctx.state.time;
  if (tick % SYNC_STEPS === 0) { syncMen(ctx.state); syncTaxi(ctx.state); }
  if (tick % OTHERS_STEPS === 0) syncOthers(ctx);
  if (tick % FORGET_STEPS === 0) forget(ctx);
  stepOut(ctx);
  stepDevice(ctx);
  stepCalls(ctx);
  stepTrips(ctx);
  stepDeals(ctx);
  stepMessages(ctx);
  stepIncidents(ctx);
  stepFriends(ctx);
  stepMeetings(ctx);
  stepPacts(ctx);
  stepVictims(ctx);
}
