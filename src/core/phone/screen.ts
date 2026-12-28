/**
 * Ce que l'écran montre. Lectures pures, appelées par `src/ui/phone` : rien n'est gardé dans l'état.
 */
import { CLOCK, PHONE, PHONE_TEXTS, SHOPS } from '../../data';
import type { AgendaItem, AppId, GameState, PhoneNotice, TextRef } from '../types';
import { searchPlace } from '../crime';
import { contactById, nameOf, shortNameOf } from './contacts';
import { getMap } from '../world';
import { meetingsOf } from './meetings';
import { spanOf, streetName } from './people';
import { deviceOf } from './read';

/** Applications de l'écran d'accueil, dans l'ordre. Une application absente de `PHONE.apps` n'est pas finie : elle ne se montre pas. */
export function appsOf(state: GameState): AppId[] {
  return PHONE.apps.filter((id) => id !== 'radio' || state.phone.unlocked.includes(id));
}
/** La phrase, dans sa variante, avec ses paramètres. '' si la clé n'est pas écrite. */
export function phoneText({ key, variant, params }: TextRef): string {
  const lines = PHONE_TEXTS.lines[key];
  if (!lines?.length) return '';
  // Espace insécable : un « ? » ne passe pas seul à la ligne.
  return lines[variant % lines.length].replace(/ (?=[?!:;»])/g, '\u00a0').replace(/\{(\w+)\}/g, (all, name: string, at: number, line: string) => {
    // Phrase d'une ancienne sauvegarde, d'avant que l'avocat dise l'adresse.
    if (!(name in params)) return name === 'lieu' ? 'chez vous' : all;
    const word = String(params[name]);
    // « la rue du Casino » en tête de phrase.
    return at === 0 || /[.!?] $/.test(line.slice(0, at)) ? word.charAt(0).toUpperCase() + word.slice(1) : word;
  });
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
  const nameFor = (id: string) => { const c = contactById(state, id); return c ? shortNameOf(state, c) : ''; };
  for (const id in phone.messages) {
    const thread = phone.messages[id], last = thread.findLast((m) => !m.read && m.from === 'lui');
    if (last) out.push({ key: `message:${id}`, kind: 'message', text: last.text, at: last.at, contactId: id });
  }
  const missed = new Map<string, { n: number; at: number }>();
  for (const e of phone.log) if (!e.seen) missed.set(e.contactId, { n: (missed.get(e.contactId)?.n ?? 0) + 1, at: e.at });
  for (const [id, { n, at }] of missed) out.push(notice(`appel:${id}`, 'appel', n > 1 ? 'manques' : 'manque', at, id, { nombre: n }));
  if (phone.settings.battery && phone.battery < PHONE.battery.low && phone.on) out.push(notice('batterie', 'batterie', 'batterie', 0, null));
  if (Number(phone.memo.rappelA ?? 0) > time.now && !phone.settings.silent) out.push(notice('silencieux', 'ligne', 'silencieux', time.now, null));
  const device = deviceOf(state);
  if (device?.signs.length) out.push(notice('ligne', 'ligne', `ligne_${device.signs.at(-1)}`, device.watchedSince ?? 0, null));
  for (const i of phone.incidents) if (i.stage === 'accepte' && i.memo.seul !== true && i.memo.dealId === undefined && i.memo.equipeId === undefined) out.push(notice(`evenement:${i.id}`, 'evenement', 'evenement', i.startedAt, i.contactId, { nom: nameFor(i.contactId), temps: spanOf(i.until - time.now) }));
  for (const d of phone.deals) out.push(notice(`marche:${d.id}`, 'marche', d.stage === 'sur_place' ? (d.pos ? 'marche_la' : 'marche_porte') : `marche_${d.way}`, d.madeAt, d.contactId, { nom: nameFor(d.contactId), temps: spanOf(d.at - time.now), rue: d.streetId || d.pos ? streetName(d) : '' }));
  out.sort((a, b) => b.at - a.at);
  // Un inconnu croisé dans la rue n'est pas une venue ; un rendez-vous a déjà sa carte.
  const trips = phone.trips.filter((t) => t.dealId === null && contactById(state, t.contactId)?.hasNumber).map((t) => {
    const nom = nameFor(t.contactId), temps = spanOf(t.arrivesAt - time.now);
    const line = t.stage === 'sur_place' ? (t.purpose === 'chercher' ? 'devant' : 'avec_toi') : t.purpose === 'rentrer' ? 'rentre' : t.delay > 0 ? `retard_${t.delayCause ?? 'bloque'}` : 'venue';
    return notice(`venue:${t.id}`, 'venue', line, t.startedAt, t.contactId, { nom, temps });
  });
  return [...trips, ...out];
}
/** Agenda : ce qui arrive dans les prochaines journées de jeu, déjà connu du joueur. Lu chez son propriétaire, jamais copié. */
export function agendaOf(state: GameState): AgendaItem[] {
  const { now } = state.time, map = getMap(), out: AgendaItem[] = [], until = now + CLOCK.dayLength * 2;
  const add = (key: string, kind: AgendaItem['kind'], line: string, at: number, params: TextRef['params'] = {}, pos: AgendaItem['pos'] = null): void => {
    if (at <= until) out.push({ key, kind, at: Math.max(at, now), text: { key: `agenda/${line}`, variant: 0, params }, pos: pos && { ...pos } });
  };
  for (const p of map.properties) {
    const s = state.estate.list[p.id];
    if (s?.tenant && s.nextRentAt > 0) add(`loyer:${p.id}`, 'loyer', 'loyer', s.nextRentAt, { lieu: p.name }, p.sign.pos);
  }
  for (const shop of map.shops) { const s = state.shops[shop.id]; if (s.status === 'protege' && s.nextDueAt > 0) add(`racket:${shop.id}`, 'racket', s.nextDueAt <= now ? 'racket_pret' : 'racket', s.nextDueAt, { lieu: SHOPS[shop.id].name }, shop.door); }
  for (const d of state.phone.deals) {
    const c = contactById(state, d.contactId);
    add(`marche:${d.id}`, 'rendezvous', d.stage === 'sur_place' ? 'rendezvous_la' : d.way, d.stage === 'sur_place' ? now : d.at, { nom: c ? nameOf(state, c) : '', rue: d.streetId || d.pos ? streetName(d) : '' }, d.pos);
  }
  for (const { contactId, until: at, place } of meetingsOf(state)) {
    const c = contactById(state, contactId);
    if (c) add(`verre:${contactId}`, 'rendezvous', 'rendezvous', at, { nom: nameOf(state, c), rue: place.name }, place.door);
  }
  for (const c of state.contracts.list) if (c.status === 'accepte') add(`contrat:${c.id}`, 'contrat', 'contrat', c.until, { titre: c.title });
  for (const f of state.crime.cases) if (f.known && f.warrant && !f.warrant.done && state.phone.memo[`mandat:${f.id}`] === true) add(`mandat:${f.id}`, 'proces', 'mandat', f.warrant.at, { rue: streetName(f), lieu: searchPlace(map, f) });
  if (state.men.length) add('paie', 'paie', 'paie', state.nextPaydayAt, { nombre: state.men.length });
  return out.sort((a, b) => a.at - b.at);
}
