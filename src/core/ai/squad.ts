/**
 * Les hommes qui suivent le personnage. Propriétaire : dev-ia. Seul fichier à écrire dans `mission.sortie.squad`.
 * N'agit que par `giveOrder`, et seulement sur l'équipe hors personnage. Un ordre précis donné en pause passe avant.
 */
import type { GameState, RejectReason, SimContext, SquadCommand } from '../types';

/** Un pas, à la fin de `stepAi`. Sans effet hors d'une sortie du personnage. */
export function stepSquad(_ctx: SimContext): void {}

export function checkSquadCommand(_state: GameState, _command: SquadCommand): RejectReason | null {
  return 'pas_encore_disponible';
}
export function applySquadCommand(ctx: SimContext, command: SquadCommand): RejectReason | null {
  return checkSquadCommand(ctx.state, command);
}
