/** Racket suivi (V3) : la somme demandée à chaque passage, la richesse du commerçant, ses recours. Propriétaire : dev-monde. */
import type { GameState, RejectReason, ShakedownCommand, SimContext } from '../types';

export function checkShakedown(_state: GameState, _command: ShakedownCommand): RejectReason | null {
  return 'pas_encore_disponible';
}
/** À faire : `ACTIONS.collecte`, `economy.addDirty`, événements `racket_paid` et `racket_broken`. */
export function applyShakedown(ctx: SimContext, command: ShakedownCommand): RejectReason | null {
  return checkShakedown(ctx.state, command);
}
