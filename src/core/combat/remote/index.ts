/**
 * Missions à distance. Propriétaire : dev-combat. Seul module à écrire dans `state.remote`.
 * Loin du joueur : un calcul court par seconde. Sur place : de vraies `Unit` dans `state.mission`. Règles du passage de
 * l'un à l'autre : docs/V3-CONSIGNES.md, « dev-combat ».
 */
import type { Forecast, GameState, RejectReason, RemoteCommand, RemotePlan, RemoteState, SimContext } from '../../types';

export function newRemote(): RemoteState {
  return { missions: [], history: [] };
}
/** Un pas, après `combat`. Tourne en planque, en ville et, toujours simplifié, pendant une mission du menu. */
export function stepRemote(_ctx: SimContext): void {}

/** Prévision affichée avant l'envoi. Pure et sans tirage. null si le plan est refusé. */
export function forecast(_state: GameState, _plan: RemotePlan): Forecast | null {
  return null;
}
export function checkRemoteCommand(_state: GameState, _command: RemoteCommand): RejectReason | null {
  return 'pas_encore_disponible';
}
export function applyRemoteCommand(ctx: SimContext, command: RemoteCommand): RejectReason | null {
  return checkRemoteCommand(ctx.state, command);
}
