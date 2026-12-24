/**
 * Ce que l'écran montre. Lectures pures, appelées par `src/ui/phone` : rien n'est gardé dans l'état.
 * À écrire : `noticesOf` en vague 2, `agendaOf` en vague 3 (dev-telephone).
 */
import { PHONE, PHONE_TEXTS } from '../../data';
import type { AgendaItem, AppId, GameState, PhoneNotice, TextRef } from '../types';

/** Applications de l'écran d'accueil, dans l'ordre. Une application absente de `PHONE.apps` n'est pas finie : elle ne se montre pas. */
export function appsOf(state: GameState): AppId[] {
  return PHONE.apps.filter((id) => id !== 'radio' || state.phone.unlocked.includes(id));
}
/** La phrase, dans sa variante, avec ses paramètres. '' si la clé n'est pas écrite. */
export function phoneText({ key, variant, params }: TextRef): string {
  const lines = PHONE_TEXTS.lines[key];
  if (!lines?.length) return '';
  return lines[variant % lines.length].replace(/\{(\w+)\}/g, (all, name: string) => (name in params ? String(params[name]) : all));
}
/** Messages non lus et appels manqués : le nombre sur l'icône, et sur le bouton du téléphone rangé. */
export function unreadOf(state: GameState): number {
  const { messages, log } = state.phone;
  let n = log.reduce((sum, c) => sum + (c.seen ? 0 : 1), 0);
  for (const id in messages) for (const m of messages[id]) if (!m.read && m.from === 'lui') n++;
  return n;
}
/** Notifications de l'écran d'accueil, la plus récente d'abord. */
export function noticesOf(_state: GameState): PhoneNotice[] {
  return [];
}
/** Agenda : ce qui arrive dans les prochaines journées de jeu, déjà connu du joueur. Lu chez son propriétaire, jamais copié. */
export function agendaOf(_state: GameState): AgendaItem[] {
  return [];
}
