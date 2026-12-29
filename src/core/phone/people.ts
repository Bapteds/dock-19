/** Un homme au bout du fil : où il est, comment il parle, ce qu'on retient de lui. Lectures pures, sauf `speak` et `note`. */
import { PHONE, PHONE_TEXTS, STREETS, DISTRICTS } from '../../data';
import { personOf } from '../npc';
import { PLAYER_ID, type Contact, type EntityId, type GameState, type Man, type SimContext, type StreetId, type TextRef, type Unit, type DistrictId } from '../types';
import { isAway, manById, inSentence, placeOf, type Where } from '../query';
import { say } from './messages';
import { getMap } from '../world';

/** `avec_moi` : dans la rue avec le joueur. `rentre` : déjà sorti cette fois, il ne ressort pas. */
export type Whereabouts = 'base' | 'soin' | 'mission' | 'avec_moi' | 'en_route' | 'a_terre' | 'mort' | 'rentre';

export function unitOf(state: GameState, manId: EntityId): Unit | null {
  return state.mission?.units.find((u) => u.manId === manId) ?? null;
}
export const bossOf = (state: GameState): Unit | null => unitOf(state, PLAYER_ID);

export function whereIs(state: GameState, manId: EntityId): Whereabouts {
  const unit = unitOf(state, manId);
  if (unit) {
    if (unit.life === 'mort') return 'mort';
    if (unit.life === 'a_terre') return 'a_terre';
    if (unit.life === 'parti') return 'rentre';
    return unit.memo.venue === undefined ? 'avec_moi' : 'en_route';
  }
  if (isAway(state, manId)) return 'mission';
  return manById(state, manId)?.injury?.severity === 'grave' ? 'soin' : 'base';
}

/** Le téléphone du jeu : à la planque, ou en ville avec le personnage. Ni dans une mission du menu, ni dans un lieu public. */
export function inPlay(state: GameState): boolean {
  return state.phase === 'planque' || (state.phase === 'mission' && state.mission?.sortie?.player === true && !state.mission.sortie.civic);
}
/** On se bat, ou on s'est battu il y a un instant : personne n'écrit ni n'appelle. */
export function inDanger(state: GameState): boolean {
  const until = Number(bossOf(state)?.memo.dangerUntil ?? 0);
  return until > 0 && state.time.now < until + PHONE.calls.dangerQuiet;
}

export const firstName = (name: string): string => name.split(' ')[0];
export const manOf = (state: GameState, contact: Contact | null): Man | null =>
  (contact?.ref.type === 'homme' ? manById(state, contact.ref.manId) : null);

/** Sa façon de parler, d'après son humeur puis son caractère. '' : ordinaire. */
export function toneOf(man: Man): string {
  if (man.loyalty < PHONE.relation.coldUnder) return 'froid';
  if (man.traits.includes('trouillard')) return 'nerveux';
  if (man.traits.includes('gachette_facile')) return 'chaud';
  if (man.traits.includes('fidele') || man.loyalty > PHONE.relation.gladOver) return 'proche';
  return man.traits.includes('sang_froid') || man.traits.includes('ex_militaire') ? 'sec' : '';
}
/** Une réplique de cet homme : à sa façon si elle est écrite, sinon celle de tout le monde. */
export function speak(ctx: SimContext, man: Man, key: string, params: TextRef['params'] = {}): TextRef {
  const own = `${key}/${toneOf(man)}`;
  return say(ctx, PHONE_TEXTS.lines[own] ? own : key, params);
}
/** La voix au bout du fil : un ami a la sienne, un comptoir ou un métier celle de son genre. */
const voiceOf = ({ ref, kind }: Contact): string => (ref.type === 'ami' ? ref.friendId : kind);
/** Pour les accords : « elle ne décroche pas ». */
export function isShe(state: GameState, { ref }: Contact): boolean {
  const model = ref.type === 'ami' ? PHONE_TEXTS.friends[ref.friendId].model : ref.type === 'habitant' ? personOf(state, ref.personId)?.model : ref.type === 'homme' ? null : undefined;
  return model?.startsWith('passante') ?? (ref.type === 'client' && (ref.clientId === 'avocate' || ref.clientId === 'veuve'));
}
/** La première clé écrite, de la plus personnelle à celle de tout le monde. */
export function keyFor(state: GameState, contact: Contact, key: string): string {
  const cold = contact.ref.type !== 'habitant' && contact.relation < (contact.ref.type === 'ami' ? PHONE.relation.angryUnder : PHONE.relation.coldUnder) ? [`${key}/${voiceOf(contact)}/froid`, `${key}/froid`] : [];
  const tries = [...cold, `${key}/${voiceOf(contact)}`, `${key}/${contact.kind}`, ...(isShe(state, contact) ? [`${key}/elle`] : [])];
  return tries.find((k) => PHONE_TEXTS.lines[k]) ?? key;
}
/** Une réplique de ce contact, quel qu'il soit. */
export function talk(ctx: SimContext, contact: Contact, key: string, params: TextRef['params'] = {}): TextRef {
  const man = manOf(ctx.state, contact);
  return man ? speak(ctx, man, key, params) : say(ctx, keyFor(ctx.state, contact, key), params);
}
export const hasLine = (key: string): boolean => PHONE_TEXTS.lines[key] !== undefined;
/** Une ligne de l'historique de sa fiche. */
export function note({ state }: SimContext, contact: Contact | null, key: string, params: TextRef['params'] = {}): void {
  if (!contact) return;
  contact.lastAt = state.time.now;
  contact.history.push({ at: state.time.now, text: { key: `note/${key}`, variant: 0, params } });
  contact.history.splice(0, contact.history.length - PHONE.contacts.historyMax);
}

/** « la rue du Casino », « le quai des Brumes ». Un lieu sans rue à prendre : la voie la plus proche. */
export function streetName(at: StreetId | Where): string {
  return inSentence(typeof at === 'string' ? STREETS[at].name : placeOf(getMap(), at));
}
/** « le Port », « les Lilas », « le centre ». */
export const quarterName = (id: DistrictId): string => (id === 'centre' ? 'le centre' : inSentence(DISTRICTS[id].name));
/** « 40 secondes », « 2 minutes ». */
export function spanOf(seconds: number): string {
  const s = Math.max(5, Math.ceil(seconds / 5) * 5);
  if (s < 60) return `${s} secondes`;
  const m = Math.round(s / 60);
  return m === 1 ? 'une minute' : `${m} minutes`;
}
export const countOf = (n: number): string => ['personne', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit'][n] ?? String(n);

/** Une étape du guide ou un rappel, montré une fois. */
export const GUIDE = ['sortir', 'appeler', 'choisir', 'repondre'] as const;
export function hint({ phone }: GameState, id: string): boolean {
  if (phone.hints.includes(id)) return false;
  phone.hints.push(id);
  phone.guide = GUIDE.filter((g) => phone.hints.includes(g)).length as typeof phone.guide;
  return true;
}
