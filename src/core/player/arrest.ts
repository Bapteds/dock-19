/**
 * Se rendre, être arrêté, choisir entre l'avocat et la peine.
 *
 * `player.memo.rendu` : vrai, mains levées ; `ai/arrest.ts` le lit. `player.memo.prise` : recherche au moment de l'arrestation, tant
 * que la suite n'est pas choisie et réglée ; le prix et la peine n'en bougent plus. `annonce`, `perdu` : voir `announce`.
 *
 * V4 : avec un dossier, pas de choix ici. La sortie finit tout de suite, puis `justice` tient le procès et appelle `endArrest`.
 */
import { COMBAT, JUSTICE, PLAYER } from '../../data';
import { giveOrder } from '../combat';
import { interruptAct } from '../combat/state';
import { addDirty, canPay, payFrom } from '../economy';
import { clearFugitive, facesTrial, owedTime } from '../justice';
import { losePhone } from '../phone/device';
import { PHONE_OPEN, distance, isActive, noCost, unitById, vehicleById } from '../query';
import type { Cost, GameState, PlayerCommand, PlayerState, RejectReason, SimContext, Unit } from '../types';
import { addHeat, apart, endOuting } from '../world';
import { takeGoods } from './bag';
import { dropBody } from './body';
import { hasSurrendered, playerUnit } from './move';

export type ArrestCommand = Extract<PlayerCommand, { type: 'surrender' | 'choose_sentence' }>;

/**
 * Ce que coûte chaque choix : prix de l'avocat en argent propre, durée de la peine en secondes. Pure, pour l'interface.
 * V4 : un évadé repris doit en plus ce qui lui restait à purger.
 */
export function sentenceOf(state: GameState): { lawyer: number; duration: number } {
  const { player, police } = state, owed = owedTime(state);
  const { lawyerBase, lawyerPerHeat, sentenceBase, sentencePerHeat } = PLAYER.arrest;
  const heat = typeof player.memo.prise === 'number' ? player.memo.prise : police.heat;
  return { lawyer: Math.round(lawyerBase + lawyerPerHeat * heat + owed * JUSTICE.prison.escape.lawyerPerSecond), duration: Math.round(sentenceBase + sentencePerHeat * heat + owed) };
}
const lawyerCost = (state: GameState): Cost => ({ ...noCost(), money: sentenceOf(state).lawyer });

/** Un policier debout à portée de vue, au même étage. Sinon, personne à qui se rendre. */
function policeNear(state: GameState, unit: Unit): boolean {
  return !!state.mission?.units.some((u) => u.faction === 'police' && isActive(u) && !apart(u.pos, unit.pos) && distance(u.pos, unit.pos) <= COMBAT.vision.range);
}

export function checkArrest(state: GameState, command: ArrestCommand): RejectReason | null {
  const { player } = state;
  if (command.type === 'surrender') {
    const unit = playerUnit(state);
    if (!unit || !isActive(unit) || player.status.kind !== 'libre') return 'personnage_indisponible';
    return hasSurrendered(player) || !policeNear(state, unit) ? 'inutile' : null;
  }
  if (player.status.kind !== 'arrete') return 'inutile';
  if (facesTrial(state)) return 'mauvaise_phase';
  // La peine est toujours possible : sans un sou, il y a quand même une suite.
  if (command.choice === 'peine') return null;
  const cost = lawyerCost(state);
  return canPay(state, cost, 'propre') ? null : canPay(state, cost, 'libre') ? 'argent_propre' : 'trop_cher';
}

export function applyArrest(ctx: SimContext, command: ArrestCommand): void {
  const { state } = ctx, { player, time } = state;
  if (command.type === 'surrender') {
    const unit = playerUnit(state)!;
    freeHands(ctx, unit);
    player.memo.rendu = true;
    if (unit.vehicleId !== null) giveOrder(ctx, unit.id, { type: 'descendre' });
    return;
  }
  const until = command.choice === 'peine' ? time.now + sentenceOf(state).duration : null;
  if (command.choice === 'avocat') payFrom(ctx, lawyerCost(state), 'propre', 'achat');
  endArrest(ctx, until);
}

/** La suite est décidée : libre (`until` null) ou en prison jusque-là. Après l'avocat ou la peine, et pour le verdict de `justice`. */
export function endArrest(ctx: SimContext, until: number | null): void {
  const { state } = ctx, { player, police } = state, sortie = state.mission?.sortie;
  player.status = until === null ? { kind: 'libre' } : { kind: 'prison', until };
  clearFugitive(state);
  if (police.heat > PLAYER.arrest.heatAfter) addHeat(ctx, PLAYER.arrest.heatAfter - police.heat, 'arrestation');
  player.memo.annonce = true;
  // En ville, `settlePlayer` règle la suite dès la fin de la commande. À la planque ou au tribunal, c'est déjà fait.
  if (sortie?.player && !sortie.civic) endOuting(ctx);
  else delete player.memo.prise;
}
/** V4. La peine s'allonge ou se raccourcit. Pour `justice`. */
export function setSentence(state: GameState, until: number): void {
  if (state.player.status.kind === 'prison') state.player.status.until = until;
}
/** V4. Évadé : dehors avant l'heure. Pour `justice`. */
export function breakFree(state: GameState): void {
  state.player.status = { kind: 'libre' };
  state.player.memo.annonce = true;
}

/** `ai` a vu un policier le tenir, au pas précédent. S'il vient de changer d'étage, il lui a échappé. */
export function readCaught(ctx: SimContext, unit: Unit): void {
  const { state } = ctx, { player } = state;
  const holds = (byId: number) => { const cop = unitById(state, byId); return cop !== null && !apart(cop.pos, unit.pos); };
  if (player.status.kind !== 'libre' || !ctx.lastEvents.some((e) => e.type === 'player_caught' && holds(e.byId))) return;
  freeHands(ctx, unit);
  delete player.memo.rendu;
  player.memo.prise = state.police.heat;
  player.status = { kind: 'arrete' };
  state.stats.arrestations++;
  ctx.emit({ type: 'player_status', status: 'arrete', until: 0, lost: 0 });
  // Un dossier l'attend : il quitte la rue tout de suite, le procès se tient au tribunal.
  if (facesTrial(state)) endOuting(ctx);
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

/**
 * Fin de sortie d'un joueur arrêté : l'argent sale et les objets volés qu'il a sur lui sont saisis, son arme lui reste.
 * V4 : avec ou sans procès, tout l'argent sale porté y passe. Un procès n'ajoute une amende que sous la part maximale (`justice`).
 */
export function seize(ctx: SimContext): void {
  const { state } = ctx, { player } = state;
  const lost = player.cash;
  addDirty(ctx, -lost, 'saisie');
  takeGoods(ctx, player.bag.map((g) => g.id));
  if (PHONE_OPEN) losePhone(ctx, state.phone.inUse, 'saisi');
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
