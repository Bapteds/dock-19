/**
 * Les commandes `phone_`. `sim` a déjà contrôlé la phase et `PHONE_OPEN`.
 *
 * Un choix ou une réponse rapide peut porter la commande d'un autre système (`PhoneEffect` « commande »). `linkedCommand` la rend, et
 * `sim` la contrôle puis la joue comme si son écran l'avait envoyée : le téléphone ne donne aucun droit.
 *
 * Vague 1 : `phone_out`. Le reste répond `pas_encore_disponible` ; remplacer cas par cas, sans toucher à `sim.ts`.
 */
import type { CallChoice, GameState, PhoneCommand, RejectReason, SimContext, SystemCommand } from '../types';
import { checkOut, setOut } from './device';

/** Le choix ou la réponse rapide que désigne cette commande. */
export function choiceOf({ phone }: GameState, c: PhoneCommand): CallChoice | null {
  if (c.type === 'phone_choice') return phone.call?.stage === 'parle' ? phone.call.choices.find((o) => o.id === c.choiceId) ?? null : null;
  if (c.type !== 'phone_reply') return null;
  return phone.messages[c.contactId]?.find((m) => m.id === c.messageId)?.replies.find((o) => o.id === c.replyId) ?? null;
}
/** La commande d'un autre système que ce choix déclenche, ou null. Pure. Pour `sim`. */
export function linkedCommand(state: GameState, c: PhoneCommand): SystemCommand | null {
  const effect = choiceOf(state, c)?.effect;
  return effect?.type === 'commande' ? effect.command : null;
}

export function checkPhoneCommand(state: GameState, c: PhoneCommand): RejectReason | null {
  switch (c.type) {
    case 'phone_out': return checkOut(state, c.out);
    case 'phone_choice':
    case 'phone_reply': return choiceOf(state, c) ? 'pas_encore_disponible' : 'introuvable';
    default: return 'pas_encore_disponible';
  }
}
export function applyPhoneCommand(ctx: SimContext, c: PhoneCommand): RejectReason | null {
  const reason = checkPhoneCommand(ctx.state, c);
  if (reason) return reason;
  switch (c.type) {
    case 'phone_out':
      setOut(ctx, c.out, 'joueur');
      return null;
    default:
      return 'pas_encore_disponible';
  }
}
