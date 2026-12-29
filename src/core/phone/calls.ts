/**
 * Appels. Un seul à la fois, `state.phone.call`. La simulation avance pendant qu'on parle.
 * Ici le déroulé, et ce que disent les hommes. Les autres contacts : `talk.ts`. Ce qu'annonce un appel : `incidents.ts`.
 * Phrases et choix : `src/data/phone-texts.json`.
 */
import { PHONE } from '../../data';
import { checkSquadCommand } from '../ai';
import { checkRemoteCommand, forecast } from '../combat';
import { changeLoyalty } from '../economy/men';
import { isActive, newId, streetAt, inSentence, placeAt } from '../query';
import { STREET_IDS } from '../types';
import type {
  CallChoice, CallLogEntry, ChoiceOffer, Command, Contact, ContactKind, GameState, Man, NoAnswerReason, PhoneCall, PhoneEffect, RemoteKind, SimContext, StreetId,
  RejectReason, SystemCommand, TextRef, TripRequest,
} from '../types';
import { getMap } from '../world';
import { TAXI, contactById, noAnswerOf } from './contacts';
import { checkLine, setOut, wearLine } from './device';
import { callEnded, incidentChoices, incidentParams } from './incidents';
import { bossOf, hint, inDanger, inPlay, manOf, note, spanOf, speak, streetName, talk, unitOf, whereIs } from './people';
import { deviceOf, isPhoneLive, networkOf } from './read';
import { othersOffers, paintOffers, react } from './talk';
import { checkTrip, isComingTrip, leftCar, startTrip, tripOf } from './trips';

const C = PHONE.calls;
const MAX_CHOICES = 4;

// ---------------------------------------------------------------------------
// Ce qu'on peut lui demander
// ---------------------------------------------------------------------------

type Params = TextRef['params'];
/** Un choix : son nom est aussi la clé de son étiquette, `choix/<id>`. */
function offer(id: string, effect: PhoneEffect, reason: ChoiceOffer['reason'], params: Params = {}): ChoiceOffer {
  return { id, label: { key: `choix/${id}`, variant: 0, params }, effect, reason };
}
function trip(state: GameState, contactId: string, id: string, request: TripRequest): ChoiceOffer {
  return offer(id, { type: 'venue', request }, checkTrip(state, contactId, request));
}
function order(state: GameState, man: Man, id: string, kind: RemoteKind, streetId: StreetId): ChoiceOffer {
  const command: Extract<SystemCommand, { type: 'send_team' }> = { type: 'send_team', plan: { kind, target: { type: 'rue', streetId }, manIds: [man.id], stance: 'prudent' } };
  const reason = checkRemoteCommand(state, command), params: Params = { rue: streetName(streetId) };
  // La chance annoncée est exactement celle qui sera tirée.
  if (id === 'attaque' && !reason) params.chance = Math.round((forecast(state, command.plan)?.chance ?? 0) * 100);
  return offer(id, { type: 'commande', command }, reason, params);
}
/** Une rue à lui confier : celle qu'on va nous prendre, celle où est le joueur, puis les autres. `calm` : sans prendre de risque. */
export function streetOffer(state: GameState, man: Man, calm = false): ChoiceOffer | null {
  const boss = bossOf(state), map = getMap(), here = boss ? streetAt(map, boss.pos) : map.hideout.streetId;
  const threatened = STREET_IDS.find((id) => state.streets[id].owner === 'joueur' && state.streets[id].attack?.warned);
  const near = [...(here ? [here] : []), ...STREET_IDS.filter((id) => id !== here && state.unlocks.includes(id))];
  const tries = [
    ...(threatened ? [order(state, man, 'defend', 'defendre', threatened)] : []),
    ...(calm ? [] : near.filter((id) => state.streets[id].owner !== 'joueur').map((id) => order(state, man, 'attaque', 'attaquer', id))),
    ...near.map((id) => order(state, man, 'surveille', 'surveiller', id)),
  ];
  // Seul contre une rue pleine : il ne se propose pas pour ça.
  return tries.find((o) => o.reason === null && Number(o.label.params.chance ?? 100) >= C.attackFrom) ?? null;
}

/** Ce que ce contact propose maintenant, chaque choix avec son refus éventuel, dans l'ordre d'intérêt. Pure. */
export function offersOf(state: GameState, contactId: string): ChoiceOffer[] {
  const contact = contactById(state, contactId), man = manOf(state, contact);
  if (!contact) return [];
  if (!man) return othersOffers(state, contact);
  const going = (id: string, request: TripRequest) => trip(state, contactId, id, request);
  const news = offer('nouvelles', { type: 'suite', key: 'nouvelles' }, null);
  const street = streetOffer(state, man), streets = street ? [street] : [];
  const run = tripOf(state, contactId);
  if (run) {
    const where = offer('ou', { type: 'suite', key: 'ou' }, null);
    return isComingTrip(run)
      ? [where, going('vite', { purpose: 'couvrir', mode: run.mode, vehicleId: null }), going('laisse', { purpose: 'rentrer', mode: 'pied', vehicleId: null })]
      : [where, going('demi_tour', { purpose: 'rejoindre', mode: 'pied', vehicleId: null })];
  }
  switch (whereIs(state, man.id)) {
    case 'avec_moi': {
      const holds = state.mission?.sortie?.squad?.id === 'tenir', command = { type: 'squad_order', order: holds ? 'suivre' : 'tenir', at: null, targetId: null } as const;
      return [
        offer(holds ? 'suis' : 'tiens', { type: 'commande', command: { ...command } }, checkSquadCommand(state, command)),
        going('planque', { purpose: 'rentrer', mode: 'pied', vehicleId: null }), news,
      ];
    }
    case 'base': {
      if (state.phase !== 'mission') return [...streets, news, offer('pret', { type: 'rien' }, null)];
      const car = state.garage.reduce<GameState['garage'][number] | null>((a, b) => (a && a.hp >= b.hp ? a : b), null);
      const join = going('rejoins', { purpose: 'rejoindre', mode: 'pied', vehicleId: null }), cover = going('couvre', { purpose: 'couvrir', mode: 'pied', vehicleId: null });
      const lift = car ? [going('viens', { purpose: 'chercher', mode: 'voiture', vehicleId: car.id })] : [];
      // La voiture qu'il a laissée quelque part en ville.
      const left = leftCar(state), fetch = left ? [going('amene', { purpose: 'amener_voiture', mode: 'voiture', vehicleId: left.id })] : [];
      return inDanger(state) ? [cover, ...lift, join, ...streets, ...fetch] : [join, ...fetch, ...lift, cover, ...streets, news];
    }
    default: return [news, offer('pret', { type: 'rien' }, null)];
  }
}
/** Deux à quatre choix possibles tout de suite. Plus : « Autre chose » montre la suite, puis revient au début. */
function choicesOf(state: GameState, contactId: string, without = ''): CallChoice[] {
  const contact = contactById(state, contactId), colours = without === 'repeindre' || (without === 'autre' && state.phone.call?.choices.some((c) => c.id.startsWith('teinte_')));
  const all = (contact && colours ? paintOffers(state, contact) : offersOf(state, contactId)).filter((o) => o.reason === null && o.id !== without);
  let list = all.slice(0, MAX_CHOICES);
  if (all.length > MAX_CHOICES) {
    const last = without === 'autre' ? state.phone.call?.choices.filter((c) => c.id !== 'autre').at(-1)?.id : undefined, from = all.findIndex((o) => o.id === last) + 1;
    list = [...all.slice(from < all.length ? from : 0).slice(0, MAX_CHOICES - 1), offer('autre', { type: 'suite', key: 'autre' }, null)];
  }
  if (list.length < 2) list.push(offer('merci', { type: 'rien' }, null));
  return list.map(({ id, label, effect }) => ({ id, label, effect }));
}

// ---------------------------------------------------------------------------
// Déroulé
// ---------------------------------------------------------------------------

function open(ctx: SimContext, contactId: string, direction: PhoneCall['direction'], wait: number, incidentId: number | null): PhoneCall {
  const { state } = ctx, { now } = state.time;
  return (state.phone.call = {
    id: newId(state), contactId, direction, stage: 'sonne', startedAt: now, until: now + wait, line: null, choices: [], noAnswer: null, incidentId,
    model: state.phone.inUse,
  });
}
/** Le joueur compose : sonnerie, puis il décroche ou `noAnswerOf` dit pourquoi non. */
export function placeCall(ctx: SimContext, contactId: string): PhoneCall | null {
  const contact = contactById(ctx.state, contactId);
  if (!contact || ctx.state.phone.call) return null;
  contact.lastAt = ctx.state.time.now;
  ctx.state.phone.callbacks = ctx.state.phone.callbacks.filter((c) => c.contactId !== contactId);
  hint(ctx.state, 'appeler');
  const device = deviceOf(ctx.state);
  if (device && device.callsLeft !== null) device.callsLeft = Math.max(0, device.callsLeft - 1);
  return open(ctx, contactId, 'sortant', ctx.rng.range(C.waitAnswer[0], C.waitAnswer[1]), null);
}
/** Il peut être dérangé : allumé, joignable, au calme, et pas déjà en ligne. */
function canRing(state: GameState): boolean {
  // Sur le jetable, personne n'a ce numéro.
  return inPlay(state) && !state.phone.call && state.phone.inUse === 'normal' && isPhoneLive(state) && networkOf(state) > 0 && !inDanger(state);
}
/** Quelqu'un appelle. null : déjà en ligne, éteint, hors réseau, ou combat (`PHONE.calls.dangerQuiet`). `incidentId` : ce qu'il annonce. */
export function receiveCall(ctx: SimContext, contactId: string, incidentId: number | null = null): PhoneCall | null {
  const { state } = ctx;
  if (!canRing(state) || !contactById(state, contactId)) return null;
  const call = open(ctx, contactId, 'entrant', C.ring, incidentId), at = bossOf(state)?.pos ?? null;
  ctx.emit({ type: 'phone_ringing', callId: call.id, contactId, silent: state.phone.settings.silent, pos: at && { ...at } });
  state.phone.memo.bruitA = 0;
  return call;
}
export function answerCall(ctx: SimContext, accept: boolean): void {
  const { call } = ctx.state.phone;
  if (call?.stage !== 'sonne' || call.direction !== 'entrant') return;
  if (!accept) return finish(ctx, call, 'refuse');
  setOut(ctx, true, 'joueur');
  pickUp(ctx, call, true);
}
export function hangUp(ctx: SimContext, reason: NoAnswerReason | null = null): void {
  const { call } = ctx.state.phone;
  if (!call) return;
  const missed = call.stage === 'sonne' && call.direction === 'entrant';
  finish(ctx, call, call.stage === 'sans_reponse' ? 'sans_reponse' : missed ? 'manque' : 'fini', reason);
}
function finish(ctx: SimContext, call: PhoneCall, outcome: CallLogEntry['outcome'], reason: NoAnswerReason | null = call.noAnswer): void {
  const { state } = ctx, { phone } = state;
  phone.call = null;
  phone.log.push({ contactId: call.contactId, at: call.startedAt, direction: call.direction, outcome, seen: outcome !== 'manque' });
  phone.log.splice(0, phone.log.length - C.logMax);
  ctx.emit({ type: 'phone_call_ended', callId: call.id, contactId: call.contactId, outcome, reason });
  if (call.incidentId !== null && outcome !== 'sans_reponse') callEnded(ctx, call.incidentId, outcome);
}

function tell(ctx: SimContext, call: PhoneCall, text: TextRef, choices: CallChoice[], time: number): void {
  call.line = text;
  call.choices = choices;
  call.until = ctx.state.time.now + time;
  ctx.emit({ type: 'phone_line', callId: call.id, contactId: call.contactId, text });
}
/** Ceux avec qui on ne parle que d'affaires louches : la ligne s'use. */
const SHADY: ReadonlySet<ContactKind> = new Set<ContactKind>(['homme', 'receleur', 'informateur', 'mecanicien', 'rival', 'client']);
function pickUp(ctx: SimContext, call: PhoneCall, back = false): void {
  const { state } = ctx, contact = contactById(state, call.contactId), man = manOf(state, contact);
  if (!contact) return finish(ctx, call, 'fini');
  call.stage = 'parle';
  ctx.emit({ type: 'phone_call_started', callId: call.id, contactId: call.contactId, direction: call.direction });
  if (SHADY.has(contact.kind)) wearLine(ctx, 'appel', contact.id);
  const news = state.phone.incidents.find((i) => i.id === call.incidentId);
  if (news) return tell(ctx, call, talk(ctx, contact, `evenement/${news.kind}/appel`, incidentParams(ctx, news)), incidentChoices(state, news), C.talk);
  if (!man) {
    const run = tripOf(state, contact.id);
    return tell(ctx, call, talk(ctx, contact, back ? 'appel/rappel' : run?.stage === 'route' ? 'appel/en_route' : 'appel/decroche'), choicesOf(state, contact.id), C.talk);
  }
  const at = whereIs(state, man.id);
  const key = back ? 'appel/homme/rappel' : at === 'en_route' ? 'appel/homme/en_route' : at === 'avec_moi' ? 'appel/homme/a_cote' : inDanger(state) ? 'appel/homme/danger' : 'appel/homme/decroche';
  tell(ctx, call, speak(ctx, man, key), choicesOf(state, call.contactId), C.talk);
}

/** Pourquoi le standard n'envoie personne. La raison vient de `nav` ; l'état du joueur dit seulement comment la dire. */
function taxiRefusal(state: GameState, reason: RejectReason): string {
  const me = bossOf(state);
  switch (reason) {
    case 'mauvaise_phase': return state.phase === 'planque' ? 'planque' : 'mission';
    case 'pas_au_calme': return state.police.level > 0 ? 'recherche' : 'combat';
    case 'personnage_indisponible': return me && me.vehicleId !== null ? 'en_voiture' : me && (me.carrying !== null || state.player.bodyId !== null) ? 'charge' : 'blesse';
    case 'deja_fait': return 'deja';
    default: return 'aucune';
  }
}
/**
 * Le standard des taxis dit pourquoi il refuse, puis il raccroche. Pour `sim`, qui l'appelle à chaque commande refusée : ce refus n'arrive jamais
 * jusqu'au pas suivant, et le téléphone ne contrôle pas lui-même ce que `nav` décide.
 */
export function hearRefusal(ctx: SimContext, command: Command, reason: RejectReason): void {
  const { state } = ctx, { call } = state.phone;
  if (call?.contactId !== TAXI || call.stage !== 'parle' || !(command.type === 'call_taxi' || (command.type === 'phone_choice' && command.choiceId === 'taxi' && call.choices.some((c) => c.id === 'taxi')))) return;
  tell(ctx, call, talk(ctx, contactById(state, TAXI)!, `reponse/taxi/${taxiRefusal(state, reason)}`), [], C.goodbye);
}
/** Un pas : sonnerie (bruit `telephone` pour les habitants), silence, rappels prévus. */
export function stepCalls(ctx: SimContext): void {
  const { state } = ctx, { call } = state.phone;
  if (!call) { if (state.time.tick % 20 === 0) stepCallbacks(ctx); return; }
  const { now } = state.time, incoming = call.stage === 'sonne' && call.direction === 'entrant';
  if (checkLine(state) || !inPlay(state)) return hangUp(ctx);
  // Rangé, il a raccroché. Une sonnerie, elle, s'entend dans la poche.
  if (!state.phone.out && !incoming) return hangUp(ctx);
  if (incoming) ringOut(ctx);
  if (now < call.until) return;
  switch (call.stage) {
    case 'sonne': return incoming ? finish(ctx, call, 'manque') : answered(ctx, call);
    case 'sans_reponse': return finish(ctx, call, 'sans_reponse');
    case 'parle': return finish(ctx, call, 'fini');
  }
}
function answered(ctx: SimContext, call: PhoneCall): void {
  const { state } = ctx, { now } = state.time, contact = contactById(state, call.contactId)!, why = noAnswerOf(state, call.contactId);
  if (!why) return pickUp(ctx, call);
  call.stage = 'sans_reponse';
  call.noAnswer = why;
  call.line = talk(ctx, contact, `appel/absent/${why}`);
  call.until = now + C.unansweredTime;
  if (why === 'mort') return;
  if (why === 'fache' && contact.awayUntil <= now) {
    contact.awayUntil = now + PHONE.contacts.awayWhenAngry;
    contact.memo.calme = contact.awayUntil + C.calmTime;
  }
  state.phone.callbacks = state.phone.callbacks.filter((c) => c.contactId !== contact.id);
  state.phone.callbacks.push({ contactId: contact.id, at: now + ctx.rng.range(C.callback[0], C.callback[1]), text: null });
}
/** Le joueur l'a rangé pendant cette sonnerie : elle s'est tue. Pure. */
export const isHushed = ({ phone }: GameState): boolean => phone.call !== null && phone.memo.tu === phone.call.id;
/** La sonnerie s'entend autour de lui, même le vibreur dans une pièce vide. */
function ringOut(ctx: SimContext): void {
  const { state } = ctx, { memo, settings } = state.phone, boss = bossOf(state), { now } = state.time;
  if (!boss || !isActive(boss) || isHushed(state) || now < Number(memo.bruitA ?? 0)) return;
  memo.bruitA = now + PHONE.noise.every;
  ctx.emit({ type: 'noise_made', pos: { ...boss.pos }, radius: settings.silent ? PHONE.noise.vibrate : PHONE.noise.ring, unitId: boss.id, cause: 'telephone' });
}
/** Il rappelle dès qu'il peut parler et que le joueur est tranquille. */
function stepCallbacks(ctx: SimContext): void {
  const { state } = ctx, { phone } = state, { now } = state.time;
  if (!phone.callbacks.length) return;
  phone.callbacks = phone.callbacks.filter((c) => { const contact = contactById(state, c.contactId); return contact !== null && contact.gone === null; });
  const due = phone.callbacks.find((c) => c.at <= now && noAnswerOf(state, c.contactId) === null);
  if (due && receiveCall(ctx, due.contactId)) phone.callbacks = phone.callbacks.filter((c) => c !== due);
}

// ---------------------------------------------------------------------------
// Un choix, au téléphone ou par message
// ---------------------------------------------------------------------------

/** Il répond, et ce qu'on lui demande commence. Rend sa réplique, et si la conversation continue. */
export function play(ctx: SimContext, contact: Contact, man: Man, { id, effect }: CallChoice): { text: TextRef; more: boolean } {
  const { state } = ctx;
  contact.lastAt = state.time.now;
  switch (effect.type) {
    case 'suite': return { text: effect.key === 'ou' ? whereabouts(ctx, contact, man) : effect.key === 'autre' ? speak(ctx, man, 'dit/autre') : news(ctx, contact, man), more: true };
    case 'venue': {
      const started = startTrip(ctx, contact.id, effect.request);
      if (!started) return { text: speak(ctx, man, 'reponse/impossible'), more: false };
      // Pas de place pour la voiture devant la planque : il vient à pied, et il le dit.
      const key = effect.request.mode === 'voiture' && started.mode === 'pied' && started.memo.auto === undefined ? 'a_pied' : id;
      return { text: speak(ctx, man, `reponse/${key}`, { temps: spanOf(started.arrivesAt - state.time.now) }), more: false };
    }
    case 'commande': {
      const { command } = effect;
      if (command.type === 'send_team' && command.plan.target.type === 'rue') {
        const rue = streetName(command.plan.target.streetId);
        note(ctx, contact, id, { rue });
        return { text: speak(ctx, man, `reponse/${id}`, { rue }), more: false };
      }
      return { text: speak(ctx, man, `reponse/${id}`), more: false };
    }
    default: return { text: speak(ctx, man, `reponse/${id}`), more: false };
  }
}
/** Un choix de l'appel, après contrôle ; `sim` joue ensuite sa commande s'il en a une. */
export function applyChoice(ctx: SimContext, contactId: string, choice: CallChoice): void {
  const { state } = ctx, { call } = state.phone, contact = contactById(state, contactId), man = manOf(state, contact);
  if (!call || !contact) return;
  hint(state, 'choisir');
  const { text, more } = man && choice.effect.type !== 'evenement' ? play(ctx, contact, man, choice) : react(ctx, contact, choice);
  tell(ctx, call, text, more ? choicesOf(state, contactId, choice.id) : [], more ? C.talk : C.goodbye);
}
function whereabouts(ctx: SimContext, contact: Contact, man: Man): TextRef {
  const run = tripOf(ctx.state, contact.id), unit = unitOf(ctx.state, man.id);
  if (!run || !unit) return speak(ctx, man, 'reponse/nouvelles');
  const rue = inSentence(placeAt(ctx.map, unit.pos)), temps = spanOf(run.arrivesAt - ctx.state.time.now);
  return speak(ctx, man, run.delay > 0 ? `reponse/retard/${run.delayCause ?? 'bloque'}` : 'reponse/ou', { rue, temps });
}
/** Comment il va, vraiment : blessure, loyauté, puis le reste. Une fois de temps en temps, ça le touche. */
function news(ctx: SimContext, contact: Contact, man: Man): TextRef {
  const { state } = ctx, { now } = state.time;
  if (now >= Number(contact.memo.nouvellesA ?? 0)) {
    contact.memo.nouvellesA = now + C.newsEvery;
    const delta = changeLoyalty(ctx, man, PHONE.relation.call);
    if (delta) ctx.emit({ type: 'phone_relation', contactId: contact.id, relation: man.loyalty, delta });
  }
  const unit = unitOf(state, man.id), hurt = man.injury !== null || (unit !== null && unit.hp < unit.stats.maxHp * 0.6);
  return speak(ctx, man, hurt ? 'reponse/nouvelles_blesse' : man.loyalty < PHONE.relation.coldUnder ? 'reponse/nouvelles_mal' : 'reponse/nouvelles');
}
