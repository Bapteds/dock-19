/**
 * Les commandes `phone_`. `sim` a déjà contrôlé la phase et `PHONE_OPEN`.
 *
 * Un choix ou une réponse rapide peut porter la commande d'un autre système (`PhoneEffect` « commande »). `linkedCommand` la rend, et
 * `sim` la contrôle puis la joue comme si son écran l'avait envoyée : le téléphone ne donne aucun droit.
 *
 * Une photo de maison et une réponse à un événement en portent parfois une aussi.
 */
import { PHONE } from '../../data';
import type { CallChoice, GameState, PhoneCommand, PhoneSettings, RejectReason, SimContext, SystemCommand } from '../types';
import { answerCall, applyChoice, hangUp, placeCall } from './calls';
import { contactById } from './contacts';
import { applySettle, checkRequest, checkSettle, makeDeal } from './deals';
import { buyDevice, checkBuy, checkLine, checkOut, checkUnlock, checkUse, losePhone, setOut, setPower, unlockApp } from './device';
import { incidentCommand } from './incidents';
import { askNumber, checkAsk } from './meet';
import { sendReply } from './messages';
import { checkPhoto, checkSendPhoto, photoCommand, sendPhoto, takePhoto } from './photos';
import { checkEffect } from './talk';
import { hint } from './people';
import { deviceOf } from './read';
import { cancelTrip } from './trips';
import { answerVictim, checkTake, checkThrowVictim, takeVictim, throwVictim } from './victim';

/** Messagerie des contrats : `phone_read` d'une offre, `offre:<id>` au lieu d'un contact, l'efface du téléphone. Elle reste dans Affaires. */
const OFFER = 'offre:';
const offerRead = (state: GameState, id: string): number | null => (id.startsWith(OFFER) ? state.contracts.list.find((c) => `${OFFER}${c.id}` === id && c.status === 'propose')?.id ?? null : null);
export const isOfferGone = ({ phone }: GameState, contractId: number): boolean => phone.memo[`${OFFER}${contractId}`] === true;

/** Le choix ou la réponse rapide que désigne cette commande. */
export function choiceOf({ phone }: GameState, c: PhoneCommand): CallChoice | null {
  if (c.type === 'phone_choice') return phone.call?.stage === 'parle' ? phone.call.choices.find((o) => o.id === c.choiceId) ?? null : null;
  if (c.type !== 'phone_reply') return null;
  return phone.messages[c.contactId]?.find((m) => m.id === c.messageId)?.replies.find((o) => o.id === c.replyId) ?? null;
}
/** La commande d'un autre système que ce choix déclenche, ou null. Pure. Pour `sim`. */
export function linkedCommand(state: GameState, c: PhoneCommand): SystemCommand | null {
  if (c.type === 'phone_photo') return photoCommand(state, c.subject);
  const effect = choiceOf(state, c)?.effect;
  return effect?.type === 'commande' ? effect.command : effect?.type === 'evenement' ? incidentCommand(state, effect.incidentId, effect.answer) : null;
}

export function checkPhoneCommand(state: GameState, c: PhoneCommand): RejectReason | null {
  const { phone } = state;
  switch (c.type) {
    case 'phone_out': return checkOut(state, c.out);
    case 'phone_power':
      if (!deviceOf(state)) return 'telephone_absent';
      if (phone.on === c.on) return 'inutile';
      return c.on && phone.settings.battery && phone.battery <= 0 ? 'batterie_vide' : null;
    case 'phone_settings': return checkSettings(c.settings);
    case 'phone_favorite': return contactById(state, c.contactId) ? null : 'introuvable';
    case 'phone_call': {
      const contact = contactById(state, c.contactId);
      if (!contact || contact.gone === 'parti') return 'introuvable';
      if (!contact.hasNumber) return 'numero_inconnu';
      if (deviceOf(state)?.callsLeft === 0) return 'plus_d_appels';
      return checkLine(state) ?? (phone.call ? 'ligne_occupee' : phone.out ? null : checkOut(state, true));
    }
    case 'phone_answer':
      if (phone.call?.stage !== 'sonne' || phone.call.direction !== 'entrant') return 'introuvable';
      return c.accept && !phone.out ? checkOut(state, true) : null;
    case 'phone_hang_up': return phone.call ? null : 'introuvable';
    case 'phone_choice': return checkChoice(state, phone.call?.contactId, choiceOf(state, c));
    case 'phone_reply': return checkLine(state) ?? checkChoice(state, c.contactId, choiceOf(state, c));
    case 'phone_read': return offerRead(state, c.contactId) !== null || contactById(state, c.contactId) ? null : 'introuvable';
    case 'phone_erase': {
      const { what } = c;
      if (what.type === 'photo') return phone.photos.some((p) => p.id === what.photoId) ? null : 'introuvable';
      const thread = phone.messages[what.contactId];
      return thread?.length && (what.type === 'conversation' || thread.some((m) => m.id === what.messageId)) ? null : 'introuvable';
    }
    case 'phone_cancel_trip': return phone.trips.some((t) => t.id === c.tripId && t.purpose !== 'rentrer') ? null : 'introuvable';
    case 'phone_use': return checkUse(state, c.model);
    case 'phone_buy': return checkBuy(state, c.model);
    case 'phone_throw': return (c.model === 'jetable' ? phone.burner : phone.main) ? null : 'telephone_absent';
    case 'phone_unlock': return checkUnlock(state, c.app);
    case 'phone_ask_number': return checkAsk(state, c.ref);
    case 'phone_deal': return checkLine(state) ?? checkRequest(state, c.contactId, c.request);
    case 'phone_settle': return checkSettle(state, c.dealId, c.answer);
    case 'phone_photo': return checkPhoto(state, c.subject);
    case 'phone_send_photo': return checkSendPhoto(state, c.contactId, c.photoId);
    case 'phone_take_victim': return checkTake(state, c.bodyId);
    // Seulement quand il sonne : un seul décalage par appel.
    case 'phone_answer_victim': return phone.victims.some((v) => v.id === c.victimPhoneId && v.nextRingAt <= state.time.now) ? null : 'introuvable';
    case 'phone_throw_victim': return checkThrowVictim(state, c.victimPhoneId);
  }
}
/** Une commande d'un autre système est contrôlée par `sim` ; une venue, ici. */
function checkChoice(state: GameState, contactId: string | undefined, choice: CallChoice | null): RejectReason | null {
  if (!choice || contactId === undefined) return 'introuvable';
  return checkEffect(state, contactId, choice.effect);
}
function checkSettings(settings: Partial<PhoneSettings>): RejectReason | null {
  for (const id of ['ringtone', 'wallpaper', 'shell'] as const) {
    const n = settings[id];
    if (n !== undefined && !(Number.isInteger(n) && n >= 0 && n < PHONE.choices[id])) return 'introuvable';
  }
  return null;
}

export function applyPhoneCommand(ctx: SimContext, c: PhoneCommand): RejectReason | null {
  const { state } = ctx, { phone } = state, reason = checkPhoneCommand(state, c);
  if (reason) return reason;
  switch (c.type) {
    case 'phone_out':
      if (c.out) hint(state, 'sortir');
      setOut(ctx, c.out, 'joueur');
      return null;
    case 'phone_power':
      setPower(ctx, c.on, 'joueur');
      return null;
    case 'phone_settings':
      for (const key of ['silent', 'battery'] as const) { const value = c.settings[key]; if (value !== undefined) phone.settings[key] = value; }
      for (const key of ['ringtone', 'wallpaper', 'shell'] as const) { const value = c.settings[key]; if (value !== undefined) phone.settings[key] = value; }
      return null;
    case 'phone_favorite':
      contactById(state, c.contactId)!.favorite = c.favorite;
      return null;
    case 'phone_call':
      setOut(ctx, true, 'joueur');
      placeCall(ctx, c.contactId);
      return null;
    case 'phone_answer':
      answerCall(ctx, c.accept);
      return null;
    case 'phone_hang_up':
      hangUp(ctx);
      return null;
    case 'phone_choice':
      applyChoice(ctx, phone.call!.contactId, choiceOf(state, c)!);
      return null;
    case 'phone_reply':
      sendReply(ctx, c.contactId, phone.messages[c.contactId].find((m) => m.id === c.messageId)!, choiceOf(state, c)!);
      return null;
    case 'phone_read': {
      const offer = offerRead(state, c.contactId);
      if (offer !== null) {
        for (const key in phone.memo) if (key.startsWith(OFFER) && !state.contracts.list.some((x) => key === `${OFFER}${x.id}`)) delete phone.memo[key];
        phone.memo[`${OFFER}${offer}`] = true;
        return null;
      }
      for (const m of phone.messages[c.contactId] ?? []) m.read = true;
      for (const e of phone.log) if (e.contactId === c.contactId) e.seen = true;
      return null;
    }
    case 'phone_erase': {
      const { what } = c;
      if (what.type === 'photo') phone.photos = phone.photos.filter((p) => p.id !== what.photoId);
      else if (what.type === 'conversation') delete phone.messages[what.contactId];
      else phone.messages[what.contactId] = phone.messages[what.contactId].filter((m) => m.id !== what.messageId);
      return null;
    }
    case 'phone_cancel_trip':
      cancelTrip(ctx, c.tripId);
      return null;
    case 'phone_use':
      phone.inUse = c.model;
      return null;
    case 'phone_buy': return buyDevice(ctx, c.model);
    case 'phone_throw':
      hangUp(ctx);
      losePhone(ctx, c.model, 'jete');
      return null;
    case 'phone_unlock': return unlockApp(ctx, c.app);
    case 'phone_ask_number':
      askNumber(ctx, c.ref);
      return null;
    case 'phone_deal':
      makeDeal(ctx, c.contactId, c.request);
      return null;
    case 'phone_settle': return applySettle(ctx, c.dealId, c.answer);
    case 'phone_photo':
      takePhoto(ctx, c.subject);
      return null;
    case 'phone_send_photo':
      sendPhoto(ctx, c.contactId, c.photoId);
      return null;
    case 'phone_take_victim':
      takeVictim(ctx, c.bodyId);
      return null;
    case 'phone_answer_victim':
      answerVictim(ctx, c.victimPhoneId, c.answer);
      return null;
    case 'phone_throw_victim':
      throwVictim(ctx, c.victimPhoneId);
      return null;
  }
}
