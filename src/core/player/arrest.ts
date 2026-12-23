/**
 * Se rendre, être arrêté, choisir entre l'avocat et la peine.
 *
 * `player.memo.rendu` : vrai, mains levées ; `ai/arrest.ts` le lit. `player.memo.prise` : recherche au moment de l'arrestation, tant
 * que la suite n'est pas choisie et réglée ; le prix et la peine n'en bougent plus. `annonce`, `perdu` : voir `announce`.
 */
import { COMBAT, PLAYER } from '../../data';
import { giveOrder } from '../combat';
import { interruptAct } from '../combat/state';
import { addDirty, canPay, payFrom } from '../economy';
import { distance, isActive, noCost, unitById, vehicleById } from '../query';
import type { Cost, GameState, PlayerCommand, PlayerState, RejectReason, SimContext, Unit } from '../types';
import { addHeat, endOuting } from '../world';
import { takeGoods } from './bag';
import { dropBody } from './body';
import { hasSurrendered, playerUnit } from './move';

export type ArrestCommand = Extract<PlayerCommand, { type: 'surrender' | 'choose_sentence' }>;

/** Ce que coûte chaque choix : prix de l'avocat en argent propre, durée de la peine en secondes. Pure, pour l'interface. */
export function sentenceOf({ player, police }: GameState): { lawyer: number; duration: number } {
  const { lawyerBase, lawyerPerHeat, sentenceBase, sentencePerHeat } = PLAYER.arrest;
  const heat = typeof player.memo.prise === 'number' ? player.memo.prise : police.heat;
  return { lawyer: Math.round(lawyerBase + lawyerPerHeat * heat), duration: Math.round(sentenceBase + sentencePerHeat * heat) };
}
const lawyerCost = (state: GameState): Cost => ({ ...noCost(), money: sentenceOf(state).lawyer });

/** Un policier debout à portée de vue. Sinon, personne à qui se rendre. */
function policeNear(state: GameState, unit: Unit): boolean {
  return !!state.mission?.units.some((u) => u.faction === 'police' && isActive(u) && distance(u.pos, unit.pos) <= COMBAT.vision.range);
}

export function checkArrest(state: GameState, command: ArrestCommand): RejectReason | null {
  const { player } = state;
  if (command.type === 'surrender') {
    const unit = playerUnit(state);
    if (!unit || !isActive(unit) || player.status.kind !== 'libre') return 'personnage_indisponible';
    return hasSurrendered(player) || !policeNear(state, unit) ? 'inutile' : null;
  }
  if (player.status.kind !== 'arrete') return 'inutile';
  // La peine est toujours possible : sans un sou, il y a quand même une suite.
  if (command.choice === 'peine') return null;
  const cost = lawyerCost(state);
  return canPay(state, cost, 'propre') ? null : canPay(state, cost, 'libre') ? 'argent_propre' : 'trop_cher';
}

export function applyArrest(ctx: SimContext, command: ArrestCommand): void {
  const { state } = ctx, { player, police, time } = state;
  if (command.type === 'surrender') {
    const unit = playerUnit(state)!;
    freeHands(ctx, unit);
    player.memo.rendu = true;
    if (unit.vehicleId !== null) giveOrder(ctx, unit.id, { type: 'descendre' });
    return;
  }
  if (command.choice === 'avocat') {
    payFrom(ctx, lawyerCost(state), 'propre', 'achat');
    player.status = { kind: 'libre' };
  } else player.status = { kind: 'prison', until: time.now + sentenceOf(state).duration };
  if (police.heat > PLAYER.arrest.heatAfter) addHeat(ctx, PLAYER.arrest.heatAfter - police.heat, 'arrestation');
  player.memo.annonce = true;
  // En ville, `settlePlayer` règle la suite dès la fin de la commande. À la planque, c'est déjà fait.
  if (state.mission?.sortie?.player) endOuting(ctx);
  else delete player.memo.prise;
}

/** `ai` a vu un policier le tenir, au pas précédent. */
export function readCaught(ctx: SimContext, unit: Unit): void {
  const { state } = ctx, { player } = state;
  if (player.status.kind !== 'libre' || !ctx.lastEvents.some((e) => e.type === 'player_caught' && unitById(state, e.byId) !== null)) return;
  freeHands(ctx, unit);
  delete player.memo.rendu;
  player.memo.prise = state.police.heat;
  player.status = { kind: 'arrete' };
  state.stats.arrestations++;
  ctx.emit({ type: 'player_status', status: 'arrete', until: 0, lost: 0 });
}

/** Mains vides : ni ordre, ni blessé, ni corps, ni geste en cours. */
function freeHands(ctx: SimContext, unit: Unit): void {
  dropBody(ctx);
  if (unit.carrying !== null) giveOrder(ctx, unit.id, { type: 'deposer' });
  interruptAct(unit);
  unit.order = null;
  unit.path = [];
  unit.targetId = null;
  ctx.state.player.memo.appui = null;
}

/** Repartir au volant, c'est ne plus se rendre. À pied, c'est `takesBack`. */
export function drivesOff(state: GameState, unit: Unit): boolean {
  const car = vehicleById(state, unit.vehicleId);
  return !!car && (car.input.throttle !== 0 || car.input.steer !== 0);
}

export const isArrested = ({ memo }: PlayerState): boolean => typeof memo.prise === 'number';

/** Fin de sortie d'un joueur arrêté : l'argent sale et les objets volés qu'il a sur lui sont saisis, son arme lui reste. */
export function seize(ctx: SimContext): void {
  const { player } = ctx.state, lost = player.cash;
  addDirty(ctx, -lost, 'saisie');
  takeGoods(ctx, player.bag.map((g) => g.id));
  player.memo.perdu = lost;
  if (player.status.kind !== 'arrete') delete player.memo.prise;
}

/**
 * Le choix vient d'une commande, et aucun pas ne revoit les événements d'une commande : `player_status` part au pas
 * suivant, pour qu'`economy` y lise la peine.
 */
export function announce(ctx: SimContext): void {
  const { player } = ctx.state, { memo, status } = player;
  if (memo.annonce !== true) return;
  ctx.emit({ type: 'player_status', status: status.kind, until: status.kind === 'prison' ? status.until : 0, lost: Number(memo.perdu ?? 0) });
  delete memo.annonce;
  delete memo.perdu;
}
