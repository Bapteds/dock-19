/**
 * V4. Procès et prison jouable. Propriétaire : dev-joueur. Seul module à écrire dans `state.justice`.
 * `player.status` reste celui de la V3 (`arrete`, puis `prison` jusqu'à `until`), écrit par `player`. Appelé seulement si `V4_OPEN`.
 *
 * `trial.ts` : avocat, trois réponses, verdict. `prison.ts` : peine, séances, évasion. `yard.ts` : détenus, gardiens, bagarres.
 * `cast.ts` : les gens placés dans ces lieux.
 */
import type { GameState, Interaction, JusticeCommand, JusticeState, RejectReason, SimContext } from '../types';
import { applyPrison, checkPrison, prisonInteractions, stepPrison } from './prison';
import { applyTrial, checkTrial, tellVerdict } from './trial';

/** Pour l'interface. `choiceOdds` : effet et risque réels d'une réponse, indices et avocat compris. */
export { choiceOdds, facesTrial, inspectorOf, trialLawyerCost, trialStep } from './trial';
/** Pour `sim` : la garde à vue, dès la fin de la sortie. */
export { startCustody } from './trial';
/** `serveTimeLeft` : pour `sim`, l'accéléré de `serve_time`. `alliesOf`, `escapeChance` : pour l'interface. */
export { alliesOf, clearFugitive, escapeChance, owedTime, serveTimeLeft } from './prison';

export function newJustice(): JusticeState {
  return { trial: null, prison: null, record: [], fugitiveUntil: 0, memo: {} };
}
/** Touche E en prison : détenus, téléphone, atelier, sortie. */
export function justiceInteractions(state: GameState): Interaction[] {
  return prisonInteractions(state);
}
export function checkJusticeCommand(state: GameState, command: JusticeCommand): RejectReason | null {
  switch (command.type) {
    case 'open_trial':
    case 'trial_choice':
    case 'close_trial':
      return checkTrial(state, command);
    default:
      return checkPrison(state, command);
  }
}
export function applyJusticeCommand(ctx: SimContext, command: JusticeCommand): RejectReason | null {
  const reason = checkJusticeCommand(ctx.state, command);
  if (reason) return reason;
  switch (command.type) {
    case 'open_trial':
    case 'trial_choice':
    case 'close_trial':
      applyTrial(ctx, command);
      return null;
    default:
      return applyPrison(ctx, command);
  }
}
/** Un pas, après `crime` : verdict annoncé, peine qui court, séance de prison, évasion. */
export function stepJustice(ctx: SimContext): void {
  tellVerdict(ctx);
  stepPrison(ctx);
}
