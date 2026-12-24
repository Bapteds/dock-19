/**
 * Conversations et photos. À écrire : messages par dev-telephone en vague 2, photos en vague 3.
 * `PHONE.messages.max` par contact et `PHONE.photosMax` en tout : les plus anciens partent d'abord.
 */
import type { GameState, Message, Photo, PhotoSubject, SimContext, TextRef } from '../types';

export type Draft = Pick<Message, 'text'> & Partial<Pick<Message, 'attachment' | 'replies' | 'repliesUntil' | 'compromising' | 'incidentId'>>;

/** Seule façon d'ajouter un message, reçu ou envoyé. Émet `phone_message`. null : pas de contact. Éteint, il arrive au rallumage. */
export function addMessage(_ctx: SimContext, _contactId: string, _from: Message['from'], _draft: Draft): Message | null {
  return null;
}
/** Une réplique tirée une fois pour toutes. Tire dans `ctx.rng` : jamais dans une fonction de lecture. */
export function say(ctx: SimContext, key: string, params: TextRef['params'] = {}): TextRef {
  return { key, variant: ctx.rng.int(0, 999), params };
}
/** Ce qu'il peut photographier devant lui, du plus près au plus loin. Pure. */
export function photoSubjects(_state: GameState): PhotoSubject[] {
  return [];
}
export function takePhoto(_ctx: SimContext, _subject: PhotoSubject): Photo | null {
  return null;
}
/** Un pas : réponses rapides trop tard, messages sans enjeu (`npc.lifeMessage`, `PHONE.messages.calmEvery`), oubli des relations. */
export function stepMessages(_ctx: SimContext): void {}
