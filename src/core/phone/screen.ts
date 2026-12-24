/**
 * Ce que l'écran montre. Lectures pures, appelées par `src/ui/phone` : rien n'est gardé dans l'état.
 * `agendaOf` : vague 3.
 */
import { PHONE, PHONE_TEXTS } from '../../data';
import type { AgendaItem, AppId, GameState, PhoneNotice, TextRef } from '../types';
import { contactById, nameOf } from './contacts';
import { firstName, spanOf } from './people';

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
const notice = (key: string, kind: PhoneNotice['kind'], line: string, at: number, contactId: string | null, params: TextRef['params'] = {}): PhoneNotice =>
  ({ key, kind, text: { key: `avis/${line}`, variant: 0, params }, at, contactId });

/** Notifications de l'écran d'accueil : ce qui vient vers lui, puis le plus récent d'abord. Pure. */
export function noticesOf(state: GameState): PhoneNotice[] {
  const { phone, time } = state, out: PhoneNotice[] = [];
  const nameFor = (id: string) => { const c = contactById(state, id); return c ? firstName(nameOf(state, c)) : ''; };
  for (const id in phone.messages) {
    const thread = phone.messages[id], last = thread.findLast((m) => !m.read && m.from === 'lui');
    if (last) out.push({ key: `message:${id}`, kind: 'message', text: last.text, at: last.at, contactId: id });
  }
  const missed = new Map<string, { n: number; at: number }>();
  for (const e of phone.log) if (!e.seen) missed.set(e.contactId, { n: (missed.get(e.contactId)?.n ?? 0) + 1, at: e.at });
  for (const [id, { n, at }] of missed) out.push(notice(`appel:${id}`, 'appel', n > 1 ? 'manques' : 'manque', at, id, { nombre: n }));
  if (phone.settings.battery && phone.battery < PHONE.battery.low && phone.on) out.push(notice('batterie', 'batterie', 'batterie', 0, null));
  if (Number(phone.memo.rappelA ?? 0) > time.now && !phone.settings.silent) out.push(notice('silencieux', 'ligne', 'silencieux', time.now, null));
  out.sort((a, b) => b.at - a.at);
  const trips = phone.trips.map((t) => {
    const nom = nameFor(t.contactId), temps = spanOf(t.arrivesAt - time.now);
    const line = t.stage === 'sur_place' ? 'devant' : t.purpose === 'rentrer' ? 'rentre' : t.delay > 0 ? `retard_${t.delayCause ?? 'bloque'}` : 'venue';
    return notice(`venue:${t.id}`, 'venue', line, t.startedAt, t.contactId, { nom, temps });
  });
  return [...trips, ...out];
}
/** Agenda : ce qui arrive dans les prochaines journées de jeu, déjà connu du joueur. Lu chez son propriétaire, jamais copié. */
export function agendaOf(_state: GameState): AgendaItem[] {
  return [];
}
