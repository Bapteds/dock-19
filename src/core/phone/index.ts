/**
 * Téléphone du joueur. Propriétaire : dev-telephone. Seul module à écrire `state.phone`, sauf `ledger` (`economy/phone.ts`).
 * Types : `types-phone.ts`. Contrats : docs/ARCHITECTURE.md, « Téléphone ».
 *
 * Il n'invente aucune règle : il appelle les systèmes existants, avec leurs contrôles et leurs prix.
 * `read` : lectures sans dépendance, pour les modules bas (`player`, `npc`, `nav`). `contacts` : répertoire. `device` : l'appareil.
 * `trips` : venues. `deals` : rendez-vous. `calls`, `messages`, `incidents` : ce qui se dit. `screen` : ce que l'écran montre.
 */
import type { Interaction, GameState, SimContext } from '../types';
import { stepCalls } from './calls';
import { syncMen } from './contacts';
import { stepDeals } from './deals';
import { stepDevice, stepOut } from './device';
import { stepIncidents } from './incidents';
import { stepMessages } from './messages';
import { stepTrips } from './trips';

export { isHushed, offersOf } from './calls';
export { applyPhoneCommand, checkPhoneCommand, linkedCommand } from './commands';
export { addContact, contactById, contactIdOf, isServiceUnlocked, nameOf, noAnswerOf, relationOf, seedContacts, serviceOf } from './contacts';
export { checkRequest, quoteOf } from './deals';
export { checkLine, losePhone, newPhone, settlePhone } from './device';
export { photoSubjects } from './messages';
export { GUIDE, firstName, inDanger, spanOf, streetName, whereIs, type Whereabouts } from './people';
export { deviceOf, handsBusy, isPhoneLive, isPhoneOut, networkOf, pactWith, phoneGlow, phonePace } from './read';
export { agendaOf, appsOf, noticesOf, phoneText, unreadOf } from './screen';
export { checkTrip, tripOf, tripPos } from './trips';

/** Le répertoire se relit une fois par seconde : un homme recruté ou perdu y est aussitôt. */
const SYNC_STEPS = 20;

/** Un pas, après `economy` : il lit tous les événements du pas. Appelé seulement si `PHONE_OPEN`. */
export function stepPhone(ctx: SimContext): void {
  if (ctx.state.time.tick % SYNC_STEPS === 0) syncMen(ctx.state);
  stepOut(ctx);
  stepDevice(ctx);
  stepCalls(ctx);
  stepTrips(ctx);
  stepDeals(ctx);
  stepMessages(ctx);
  stepIncidents(ctx);
}

/** Touche E : demander un numéro, conclure un rendez-vous, prendre le téléphone d'un corps. Appelé si `PHONE_OPEN`. Pure. */
export function phoneInteractions(_state: GameState): Interaction[] {
  return [];
}
