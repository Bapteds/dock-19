/**
 * Actions de la V2 en ville : racket, fourgon blindé, entrepôt, bijouterie, livraison. Propriétaire : dev-monde.
 * Vide pour l'instant : les commandes sont refusées. Règles et cas limites dans docs/V2-CONSIGNES.md.
 */
import type { GameState, RejectReason, SimContext, WorldCommand } from '../types';

export type ActionCommand = Extract<WorldCommand, { type: 'racket' | 'start_delivery' }>;

export function checkActionCommand(_state: GameState, _command: ActionCommand): RejectReason | null {
  return 'pas_encore_disponible';
}
export function applyActionCommand(ctx: SimContext, command: ActionCommand): RejectReason | null {
  return checkActionCommand(ctx.state, command);
}
