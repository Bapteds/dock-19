/**
 * V4. Procès et prison jouable. Propriétaire : dev-joueur. Seul module à écrire dans `state.justice`.
 * `player.status` reste celui de la V3 (`arrete`, puis `prison` jusqu'à `until`), écrit par `player`. Appelé seulement si `V4_OPEN`.
 */
import type { GameState, Interaction, JusticeCommand, JusticeState, RejectReason, SimContext } from '../types';

export function newJustice(): JusticeState {
  return { trial: null, prison: null, record: [], fugitiveUntil: 0, memo: {} };
}
/** Arrêté avec un dossier contre lui : un procès remplace le choix avocat ou peine de la V3 (`choose_sentence`). */
export function facesTrial(_state: GameState): boolean {
  return false;
}
/** Touche E en prison : détenus, téléphone, atelier, sortie. */
export function justiceInteractions(_state: GameState): Interaction[] {
  return [];
}
export function checkJusticeCommand(_state: GameState, _command: JusticeCommand): RejectReason | null {
  return 'pas_encore_disponible';
}
export function applyJusticeCommand(ctx: SimContext, command: JusticeCommand): RejectReason | null {
  return checkJusticeCommand(ctx.state, command);
}
/** Un pas, après `crime` : peine qui court, séance de prison, évasion. */
export function stepJustice(_ctx: SimContext): void {}
