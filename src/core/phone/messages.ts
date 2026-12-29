/**
 * Conversations. `PHONE.messages.max` par contact : les plus anciens partent d'abord. Photos : `photos.ts`.
 *
 * Un message naturel part d'un sujet : quelque chose qui vient d'arriver, un homme pour le dire, des réponses qui ont un effet.
 * Avec un enjeu, il part tout de suite. Sans enjeu, un toutes les `calmEvery` au plus. Jamais pendant un combat.
 */
import { PHONE } from '../../data';
import { tapReason } from '../crime';
import { lifeMessage } from '../npc';
import { newId, rectCenter, streetAt, inSentence, placeAt } from '../query';
import { STREET_IDS } from '../types';
import { getMap, homeById, homeFacts, venueState } from '../world';
import type {
  CallChoice, ContactKind, EntryWay, GameState, Man, Message, SimContext, StreetId, TextRef, TripRequest,
} from '../types';
import { play, streetOffer } from './calls';
import { contactById, noAnswerOf } from './contacts';
import { wearLine } from './device';
import { bossOf, countOf, hint, inDanger, inPlay, manOf, speak, streetName, talk, whereIs } from './people';
import { isInvited, isPhoneLive, networkOf } from './read';
import { react } from './talk';
import { checkTrip } from './trips';

const M = PHONE.messages;

export type Draft = Pick<Message, 'text'> & Partial<Pick<Message, 'attachment' | 'replies' | 'repliesUntil' | 'compromising' | 'incidentId'>>;

/**
 * Seule façon d'ajouter un message, reçu ou envoyé. Émet `phone_message`. null : pas de contact. Éteint, il arrive au rallumage.
 * `calm` : sans enjeu.
 */
export function addMessage(ctx: SimContext, contactId: string, from: Message['from'], draft: Draft, calm = false): Message | null {
  const { state } = ctx, { phone } = state, { now } = state.time, contact = contactById(state, contactId);
  if (!contact) return null;
  const { text, attachment = null, replies = [], compromising = false, incidentId = null } = draft;
  const message: Message = {
    id: newId(state), at: now, from, text, attachment, replies: replies.slice(0, 5),
    repliesUntil: draft.repliesUntil ?? (replies.length ? now + M.replyTime : null), read: from === 'moi', compromising, incidentId,
  };
  const thread = (phone.messages[contactId] ??= []);
  thread.push(message);
  thread.splice(0, thread.length - M.max);
  contact.lastAt = now;
  if (isPhoneLive(state) || from === 'moi') ctx.emit({ type: 'phone_message', messageId: message.id, contactId, from, calm, silent: phone.settings.silent });
  else phone.memo.attend = true;
  return message;
}
/** Rallumé : ce qui est arrivé entre-temps se signale une fois. */
export function announceMissed(ctx: SimContext): void {
  const { phone } = ctx.state;
  if (phone.memo.attend !== true) return;
  delete phone.memo.attend;
  let last: { contactId: string; message: Message } | null = null;
  for (const contactId in phone.messages) {
    const message = phone.messages[contactId].at(-1);
    if (message && !message.read && message.from === 'lui' && (!last || message.at > last.message.at)) last = { contactId, message };
  }
  if (last) ctx.emit({ type: 'phone_message', messageId: last.message.id, contactId: last.contactId, from: 'lui', calm: true, silent: phone.settings.silent });
}
/** Une réplique tirée une fois pour toutes. Tire dans `ctx.rng` : jamais dans une fonction de lecture. */
export function say(ctx: SimContext, key: string, params: TextRef['params'] = {}): TextRef {
  return { key, variant: ctx.rng.int(0, 999), params };
}

/** Une réponse rapide : son message part, l'effet a lieu, il répond un instant plus tard. */
export function sendReply(ctx: SimContext, contactId: string, message: Message, choice: CallChoice): void {
  const { state } = ctx, { phone } = state, contact = contactById(state, contactId), man = manOf(state, contact);
  message.replies = [];
  message.repliesUntil = null;
  message.read = true;
  hint(state, 'repondre');
  addMessage(ctx, contactId, 'moi', { text: choice.label });
  if (!contact) return;
  if (SHADY.has(contact.kind) && choice.effect.type !== 'rien' && choice.effect.type !== 'suite') wearLine(ctx, 'message', contactId);
  const { text } = man && choice.effect.type !== 'evenement' ? play(ctx, contact, man, choice) : react(ctx, contact, choice);
  later(ctx, contactId, { text });
}
/** Seules ces conversations usent la ligne : on y parle d'affaires. */
const SHADY: ReadonlySet<ContactKind> = new Set<ContactKind>(['homme', 'receleur', 'informateur', 'mecanicien', 'rival', 'client']);
/** Il répond un instant plus tard. */
export function later(ctx: SimContext, contactId: string, draft: Draft): void {
  const { state } = ctx;
  state.phone.memo[`suite:${contactId}`] = JSON.stringify({ at: state.time.now + ctx.rng.range(M.answerIn[0], M.answerIn[1]), draft });
}
/** Sa ligne est écoutée : un proche s'en doute et le dit. Faux : personne pour le prévenir. */
export function warnLine(ctx: SimContext): boolean {
  const { state } = ctx, near = state.phone.contacts.filter((c) => c.hasNumber && !c.gone && ['homme', 'ami', 'avocat', 'informateur'].includes(c.kind) && noAnswerOf(state, c.id) === null);
  if (!near.length || !isPhoneLive(state)) return false;
  const contact = near.find((c) => c.kind === 'avocat') ?? near[0];
  // Il dit aussi pourquoi, quand la police a une raison.
  const why = tapReason(state);
  addMessage(ctx, contact.id, 'lui', { text: talk(ctx, contact, why ? `ligne/raison/${why}` : 'message/ligne') });
  return true;
}

/** Un pas : réponses rapides trop tard, suites, messages naturels. */
export function stepMessages(ctx: SimContext): void {
  const { state } = ctx, { phone } = state;
  watch(ctx);
  if (state.time.tick % 10 !== 0) return;
  const { now } = state.time;
  for (const id in phone.messages) for (const m of phone.messages[id]) {
    if (m.replies.length && m.repliesUntil !== null && m.repliesUntil <= now) { m.replies = []; m.repliesUntil = null; }
  }
  for (const key in phone.memo) {
    if (!key.startsWith('suite:')) continue;
    // `text` seul : une partie de la vague 2 rechargée entre la question et la réponse.
    const { at, draft, text } = JSON.parse(String(phone.memo[key])) as { at: number; draft?: Draft; text?: TextRef };
    if (at > now) continue;
    delete phone.memo[key];
    if (draft || text) addMessage(ctx, key.slice('suite:'.length), 'lui', draft ?? { text: text! }, true);
  }
  if (inPlay(state) && isPhoneLive(state) && networkOf(state) > 0 && !inDanger(state) && !phone.call) live(ctx);
}

// ---------------------------------------------------------------------------
// Messages naturels
// ---------------------------------------------------------------------------

type News = 'gueri' | 'paie';
/** Il entre en voleur. Ni chez lui, ni dans sa chambre, ni chez un ami, ni dans une boutique ouverte. L'interface cache le rappel dans les mêmes cas : `isBurglar`, dans `ui/guest.ts`. */
function breaksIn(state: GameState, homeId: string, way: EntryWay): boolean {
  if (homeById(getMap(), homeId)?.kind === 'commerce') return way !== 'cle';
  const ours = homeFacts(state, homeId)?.owned === true || venueState(state, homeId.split('/')[0]!).room?.homeId === homeId;
  return !ours && (way !== 'cle' || !isInvited(state, homeId));
}
/** Ce qui vient d'arriver, en attendant un moment calme pour le dire. */
function watch(ctx: SimContext): void {
  const { state } = ctx, { memo } = state.phone, keep = (what: News, value: string | number) => { memo[`su:${what}`] = `${Math.round(state.time.now)}|${value}`; };
  for (const e of ctx.events) {
    if (e.type === 'man_recovered') keep('gueri', e.manId);
    else if (e.type === 'payday' && !e.paid) keep('paie', e.amount);
    else if (e.type === 'home_entered' && e.unitId === bossOf(state)?.id && !state.phone.settings.silent && breaksIn(state, e.homeId, e.way) && hint(state, 'silencieux')) memo.rappelA = state.time.now + PHONE.hintTime;
  }
  if (state.time.tick % 20 !== 0) return;
  // Combien il avait sur lui avant de rentrer, et combien de temps il est resté dehors.
  if (state.phase === 'mission' && state.mission?.sortie?.player) {
    memo.dehorsA ??= state.time.now;
    memo.poche = state.player.cash;
    delete memo.planqueA;
  } else if (state.phase === 'planque') {
    memo.planqueA ??= state.time.now;
    delete memo.dehorsA;
  }
}
/** Une nouvelle encore fraîche, ou null. */
function fresh({ phone, time }: GameState, what: News): string | null {
  const note = phone.memo[`su:${what}`];
  if (typeof note !== 'string') return null;
  const [at, value] = note.split('|');
  if (time.now - Number(at) <= M.freshFor) return value;
  delete phone.memo[`su:${what}`];
  return null;
}

/** `key` : aussi celle du texte, `message/homme/<key>`. `every` : pas deux fois avant ce délai. `then` : une fois dit. */
interface Topic {
  key: string; every: number; stake: boolean; from: Man; params?: TextRef['params']; replies?: (CallChoice | null)[];
  attachment?: Message['attachment']; then?: () => void;
}

const answer = (id: string, params: TextRef['params'] = {}): CallChoice => ({ id, label: { key: `choix/${id}`, variant: 0, params }, effect: { type: 'rien' } });
function come(state: GameState, contactId: string, id: string, request: TripRequest): CallChoice | null {
  return checkTrip(state, contactId, request) ? null : { id, label: { key: `choix/${id}`, variant: 0, params: {} }, effect: { type: 'venue', request } };
}
function street(state: GameState, man: Man): CallChoice | null {
  const o = streetOffer(state, man, true);
  return o && { id: o.id, label: o.label, effect: o.effect };
}
function goThere(streetId: StreetId, pos: { x: number; z: number }): CallChoice {
  return {
    id: 'jyvais', label: { key: 'choix/jyvais', variant: 0, params: { rue: streetName(streetId) } },
    effect: { type: 'commande', command: { type: 'set_target', target: { type: 'point', pos: { ...pos } } } },
  };
}

function* topics(ctx: SimContext, free: Man[]): Generator<Topic> {
  const { state, map } = ctx, { phone } = state, { memo } = phone, { now } = state.time, boss = bossOf(state);
  const someone = (): Man => ctx.rng.pick(free), idOf = (man: Man) => `homme:${man.id}`;
  const outside = state.phase === 'mission';

  // Avec un enjeu : on ne lui fait pas attendre.
  for (const id of STREET_IDS) {
    const { owner, attack } = state.streets[id];
    if (owner !== 'joueur' || !attack?.warned) continue;
    const from = someone(), pos = rectCenter(map.streets[id].captureZone);
    yield {
      key: 'menace', every: M.topicEvery, stake: true, from, params: { rue: streetName(id) },
      attachment: { type: 'lieu', target: { type: 'point', pos }, streetId: id }, replies: [street(state, from), outside ? goThere(id, pos) : null, answer('tant_pis')],
    };
  }
  if (now < phone.nextLifeAt) return;

  const paie = fresh(state, 'paie'), healed = free.find((m) => String(m.id) === fresh(state, 'gueri'));
  if (paie !== null) {
    yield { key: 'paie', every: M.topicEvery, stake: false, from: someone(), replies: [answer('demain'), answer('patiente')], then: () => { delete memo['su:paie']; } };
  }
  if (healed) {
    yield {
      key: 'gueri', every: 0, stake: false, from: healed, then: () => { delete memo['su:gueri']; },
      replies: [outside ? come(state, idOf(healed), 'rejoins', { purpose: 'rejoindre', mode: 'pied', vehicleId: null }) : street(state, healed), answer('repos')],
    };
  }
  const last = state.remote.history.at(-1);
  if (last && last.endedAt > Number(memo.equipeVu ?? 0) && now - last.endedAt < M.freshFor && last.outcome !== 'rappel' && last.target.type === 'rue') {
    yield {
      key: last.outcome === 'reussite' ? 'equipe_ok' : 'equipe_ko', every: 0, stake: false, from: someone(), params: { rue: streetName(last.target.streetId) },
      replies: [answer('bravo'), answer('repos')], then: () => { memo.equipeVu = last.endedAt; },
    };
  }
  if (outside && boss) {
    const idle = free.filter((m) => whereIs(state, m.id) === 'base');
    if (!idle.length) return;
    const from = ctx.rng.pick(idle), alone = !state.men.some((m) => ['avec_moi', 'en_route'].includes(whereIs(state, m.id)));
    const join = come(state, idOf(from), 'rejoins', { purpose: 'rejoindre', mode: 'pied', vehicleId: null });
    const car = state.garage[0] ? come(state, idOf(from), 'viens', { purpose: 'chercher', mode: 'voiture', vehicleId: state.garage[0].id }) : null;
    if (state.police.level >= 2) yield { key: 'police', every: M.topicEvery, stake: false, from, params: { rue: inSentence(placeAt(map, boss.pos)) }, replies: [car ?? join, answer('je_gere')] };
    if (alone && now - Number(memo.dehorsA ?? now) >= M.aloneAfter) {
      yield { key: idle.length > 1 ? 'seul' : 'seul_un', every: M.topicEvery, stake: false, from, params: { nombre: countOf(idle.length) }, replies: [join, street(state, from), answer('restez')] };
    }
    return;
  }
  if (Number(memo.poche ?? 0) >= M.goodHaul) {
    yield { key: 'argent', every: M.topicEvery, stake: false, from: someone(), params: { somme: Math.round(Number(memo.poche)) }, replies: [street(state, free[0]), answer('repos')], then: () => { memo.poche = 0; } };
  }
  if (now - Number(memo.planqueA ?? now) >= M.idleAfter) {
    const from = someone();
    yield { key: 'attente', every: M.topicEvery, stake: false, from, replies: [street(state, from), answer('pret'), answer('repos')] };
  }
}

function live(ctx: SimContext): void {
  const { state } = ctx, { phone } = state, { now } = state.time;
  // Un homme en ligne, au calme, qui n'attend pas déjà une réponse.
  const free = state.men.filter((m) => {
    const id = `homme:${m.id}`;
    return contactById(state, id) && noAnswerOf(state, id) === null && !phone.messages[id]?.some((x) => x.replies.length) && phone.memo[`suite:${id}`] === undefined;
  });
  if (free.length) for (const t of topics(ctx, free)) {
    const seen = `dit:${t.key}`;
    if (now < Number(phone.memo[seen] ?? -Infinity) + t.every) continue;
    phone.memo[seen] = now;
    t.then?.();
    if (!t.stake) phone.nextLifeAt = now + M.calmEvery;
    addMessage(ctx, `homme:${t.from.id}`, 'lui', {
      text: speak(ctx, t.from, `message/homme/${t.key}`, t.params), attachment: t.attachment ?? null,
      replies: (t.replies ?? []).filter((r): r is CallChoice => r !== null),
    }, !t.stake);
    return;
  }
  if (now >= phone.nextLifeAt) chat(ctx);
}
/** Sans rien de spécial à dire, la vie des gens : `npc` choisit le sujet, vrai lui aussi. */
function chat(ctx: SimContext): void {
  const { state } = ctx, { phone } = state;
  const list = phone.contacts.filter((c) => c.hasNumber && !c.gone && noAnswerOf(state, c.id) === null && !phone.messages[c.id]?.some((m) => m.replies.length));
  // Quelques essais : beaucoup n'ont rien à dire. Aucun : on repassera.
  for (let n = 0; n < Math.min(4, list.length); n++) {
    const contact = ctx.rng.pick(list), text = lifeMessage(state, contact.ref, ctx.rng.next());
    if (!text) continue;
    phone.nextLifeAt = state.time.now + M.calmEvery;
    addMessage(ctx, contact.id, 'lui', { text }, true);
    return;
  }
  phone.nextLifeAt = state.time.now + M.calmEvery / 10;
}
