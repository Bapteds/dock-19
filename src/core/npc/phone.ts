/**
 * Téléphone, côté habitants. Propriétaire : dev-pnj (vague 3). Lu par `phone` et par `senses.ts`, seulement si `PHONE_OPEN`.
 * Travail à faire : docs/TELEPHONE-CONSIGNES.md, « dev-pnj ».
 */
import type { ContactMood, ContactRef, GameState, NoAnswerReason, TextRef } from '../types';

/** Multiplie la vitesse à laquelle on remarque le personnage : l'écran l'éclaire (`phone.phoneGlow`) dans le noir. 1 : rien. Pure. */
export function glowNotice(_state: GameState): number {
  return 1;
}
/** Pourquoi cet habitant ne répondrait pas : son emploi du temps, son sort, sa rancune. null : il décroche. Pure. */
export function personAnswer(_state: GameState, _personId: string): NoAnswerReason | null {
  return null;
}
/** Son humeur au bout du fil : opinion, deuil, souvenirs récents. Pure. */
export function personMood(_state: GameState, _personId: string): ContactMood {
  return 'neutre';
}
/** Il accepte de donner son numéro, face à face. Pure. */
export function givesNumber(_state: GameState, _personId: string): boolean {
  return false;
}
/** Rumeurs du quartier à montrer dans Actus : ce que des gens qu'il connaît racontent vraiment. Pure, 5 au plus. */
export function rumorLines(_state: GameState): { key: string; at: number; text: TextRef }[] {
  return [];
}
/**
 * Message sans enjeu que ce contact enverrait maintenant : soirée, avance demandée, plainte d'un locataire. `pick` : 0 à 1, tiré par
 * `phone`. null : il n'a rien à dire. Pure.
 */
export function lifeMessage(_state: GameState, _from: ContactRef, _pick: number): TextRef | null {
  return null;
}
