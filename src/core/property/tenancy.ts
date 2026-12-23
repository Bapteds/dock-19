/**
 * V4. Squat par étapes, bail, services, agence. Propriétaire : dev-immobilier. Appelé seulement si `V4_OPEN`.
 * Écrit `PropertyState.squat`, `rentShare`, `Tenant.owed`, `Tenant.role` et `estate.agency`.
 */
import type { GameState, RejectReason, SimContext, TenancyCommand } from '../types';

export function checkTenancyCommand(_state: GameState, _command: TenancyCommand): RejectReason | null {
  return 'pas_encore_disponible';
}
export function applyTenancyCommand(ctx: SimContext, command: TenancyCommand): RejectReason | null {
  return checkTenancyCommand(ctx.state, command);
}
/** Part des loyers prise par l'agence, 0 sans agence. Pour `economy` et l'interface. */
export function agencyCommission(_state: GameState): number {
  return 0;
}
export function stepTenancy(_ctx: SimContext): void {}
