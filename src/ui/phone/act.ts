/** Ce que le reste de l'interface demande au téléphone. Propriétaire : dev-telephone. Appelé seulement si `PHONE_OPEN`. */
import { isPhoneOut } from '../../core/phone';
import type { GameEvent, GameState } from '../../core/types';
import { actionFor } from '../keyboard';
import { store } from '../store';

/** Touche P et bouton : sortir ou ranger. */
export function togglePhone(): void {
  const state = store.api.getState();
  if (state) store.dispatch({ type: 'phone_out', out: !state.phone.out });
}
/**
 * Toute touche enfoncée en jeu passe d'abord ici, en contrôle direct comme en pause. Vrai : elle est pour le téléphone, personne
 * d'autre ne la voit. Vague 1 : P sort et range, Échap range. À ajouter : flèches et Entrée, seulement quand il est sorti.
 */
export function phoneKey(e: KeyboardEvent): boolean {
  const state = store.api.getState();
  if (!state) return false;
  if (e.code === 'Escape') {
    if (!isPhoneOut(state)) return false;
    if (!e.repeat) store.dispatch({ type: 'phone_out', out: false });
    return true;
  }
  // Un dialogue ouvert, un champ où l'on écrit, un raccourci du navigateur : pas pour lui.
  if (store.local.modals.length || document.activeElement instanceof HTMLInputElement || e.ctrlKey || e.metaKey || e.altKey) return false;
  if (actionFor(e) !== 'telephone') return false;
  if (!e.repeat) togglePhone();
  return true;
}
/** Événements `phone_` à annoncer : bannière, pastille, message. */
export function handlePhone(_event: GameEvent, _state: GameState): void {}
/** Suite de l'étiquette d'un homme sur les cartes : « arrive dans 40 s ». '' : il ne vient pas. */
export function tripNote(_state: GameState, _unitId: number): string {
  return '';
}
