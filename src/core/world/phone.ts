/**
 * Téléphone, côté rue. Propriétaire : dev-monde (vague 3). Appelé par `phone`, seulement si `PHONE_OPEN`.
 * Venues : `arrivals.ts`. Ici, les scènes des appels, l'accord avec un rival et la radio de police.
 * Travail à faire : docs/TELEPHONE-CONSIGNES.md, « dev-monde ».
 */
import type { GameState, Incident, PoliceCall, SimContext } from '../types';

/** Met en place la scène : agresseurs autour d'un homme, chef rival seul, piège. Remplit `pos`, `streetId`, `unitIds`. Faux : pas de place. */
export function openIncident(_ctx: SimContext, _incident: Incident): boolean {
  return false;
}
/** Où en est la scène, une fois par pas. Pure : le résultat se lit sur les unités et leur place. */
export function incidentResult(_state: GameState, _incident: Incident): 'en_cours' | 'reussite' | 'echec' {
  return 'en_cours';
}
/** Fini ou ignoré : ses unités repartent hors de vue. */
export function closeIncident(_ctx: SimContext, _incident: Incident): void {}
/** Radio de police : patrouilles et appels en cours, avec retard. Pure, 5 au plus. */
export function policeCalls(_state: GameState): PoliceCall[] {
  return [];
}
