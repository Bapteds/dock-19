/**
 * Appels qui créent du jeu, amis et téléphone d'une victime. À écrire : dev-telephone, vague 3.
 * Ce qui se passe dans la rue (`Incident.unitIds`) est créé par `world/phone.ts` ; ici, quand, à qui, et ce que ça vaut.
 */
import type { FavorId, GameState, IncidentId, SimContext } from '../types';

/** Ceux qui peuvent arriver maintenant : contact joignable, état du jeu qui s'y prête, pas vécu depuis `repeatAfter`. Pure. */
export function possibleIncidents(_state: GameState): IncidentId[] {
  return [];
}
export function startIncident(_ctx: SimContext, _kind: IncidentId): void {}
/** Le joueur a répondu : `answer` est la clé du choix, propre à l'événement. */
export function answerIncident(_ctx: SimContext, _incidentId: number, _answer: string): void {}
/** Une faveur demandée à un ami, relation déjà contrôlée. */
export function askFavor(_ctx: SimContext, _contactId: string, _favor: FavorId): void {}
/** Un pas : prochain événement, suites, histoires d'amis, proche d'une victime qui appelle. */
export function stepIncidents(_ctx: SimContext): void {}
