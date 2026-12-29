/**
 * Actions de la ville : racket, fourgon blindé, livraison, et les coups de `sites.ts` (entrepôt, bijouterie, train, banque, vente). Propriétaire : dev-monde.
 * Ici, l'aiguillage ; chaque action a son fichier. Règles et cas limites dans docs/V2-CONSIGNES.md.
 */
import type {
  ActionKind, GameEvent, GameState, LootContainer, MissionOutcome, MissionState, RejectReason, SimContext, WorldCommand,
} from '../types';
import { endFourgon, fourgonOver, searchFunds, stepArmored, stepFourgon } from './armored';
import { checkDelivery, deliveryOver, endDelivery, startDelivery, stepLivraison } from './delivery';
import { checkRacket, racketOver, startRacket, stepRacket, stepThugs } from './shops';
import { takeGain } from './prizes';
import { endSite, isSiteAction, noteGuards, searchSite, siteOver, stepSiteAction, stepSites } from './sites';

export type ActionCommand = Extract<WorldCommand, { type: 'racket' | 'start_delivery' }>;
export type NewAction = Exclude<ActionKind, 'braquage' | 'prise' | 'defense'>;

export function isNewAction(kind: MissionState['kind']): kind is NewAction {
  return kind === 'racket' || kind === 'fourgon' || kind === 'livraison' || isSiteAction(kind);
}

export function checkActionCommand(state: GameState, command: ActionCommand): RejectReason | null {
  return command.type === 'racket' ? checkRacket(state, command) : checkDelivery(state);
}
export function applyActionCommand(ctx: SimContext, command: ActionCommand): RejectReason | null {
  const reason = checkActionCommand(ctx.state, command);
  if (reason) return reason;
  if (command.type === 'start_delivery') return startDelivery(ctx);
  startRacket(ctx, command);
  return null;
}

/** Fouille commencée sur une caisse d'un lieu de la V2. */
export function searchBox(ctx: SimContext, mission: MissionState, box: LootContainer): void {
  if (box.kind === 'caisse_fonds') searchFunds(ctx, mission);
  else searchSite(ctx, mission, box);
}

/** Chaque pas en ville : ce qui peut déclencher une action, ou continue après elle. */
export function stepTriggers(ctx: SimContext, mission: MissionState, events: readonly GameEvent[]): void {
  noteGuards(ctx, mission, events);
  stepSites(ctx, mission);
  stepArmored(ctx, mission, events);
  if (ctx.state.time.tick % 10 === 0) stepThugs(ctx, mission);
}

/** Objectifs de l'action en cours. */
export function stepAction(ctx: SimContext, mission: MissionState): void {
  switch (mission.kind) {
    case 'racket': return stepRacket(ctx, mission);
    case 'fourgon': return stepFourgon(ctx, mission);
    case 'livraison': return stepLivraison(ctx, mission);
    default: if (isSiteAction(mission.kind)) stepSiteAction(ctx, mission);
  }
}

/** Abandon ou échec. null : elle continue. La victoire vient des objectifs, avant cette question. */
export function actionOver(ctx: SimContext, mission: MissionState): MissionOutcome | null {
  switch (mission.kind) {
    case 'racket': return racketOver(mission);
    case 'fourgon': return fourgonOver(ctx, mission);
    case 'livraison': return deliveryOver(ctx, mission);
    default: return isSiteAction(mission.kind) ? siteOver(mission) : null;
  }
}

/** Conséquences sur le lieu. Rend l'argent propre à l'action. */
export function settleAction(ctx: SimContext, mission: MissionState, outcome: MissionOutcome): number {
  switch (mission.kind) {
    case 'fourgon': endFourgon(ctx, mission, outcome); return 0;
    case 'livraison': return endDelivery(ctx, mission, outcome);
    default: if (isSiteAction(mission.kind)) endSite(ctx, mission, outcome); return takeGain(mission);
  }
}
