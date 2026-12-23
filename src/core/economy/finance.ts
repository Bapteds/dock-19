/**
 * Argent sale, blanchiment, soupçon, receleurs. Propriétaire : dev-economie. Seul fichier à écrire dans `state.finance`
 * et dans `player.cash`. Travail à faire : docs/V3-CONSIGNES.md.
 */
import { FINANCE } from '../../data';
import { canAfford } from '../query';
import { takeGoods } from '../player/bag';
import {
  FENCE_IDS,
  type Cost, type EventOf, type FenceId, type FenceState, type FinanceCommand, type FinanceState, type GameState, type Purse,
  type RejectReason, type SimContext,
} from '../types';
import { pay } from './resources';

export function newFinance(): FinanceState {
  return {
    dirty: 0, goods: [], launder: {}, day: 0, suspicion: 0, stage: 'calme', until: 0, targetId: null, lawyerUntil: 0,
    fences: Object.fromEntries(FENCE_IDS.map((id): [FenceId, FenceState] => [
      id, { taste: 'electronique', rate: FINANCE.fences[id].rate[0], bought: 0, changesAt: 0 },
    ])) as Record<FenceId, FenceState>,
  };
}

/** Argent sale disponible : celui de la planque, et celui sur lui quand il est en ville. */
export function dirtyOf(state: GameState): number {
  return state.finance.dirty + state.player.cash;
}
/** Seule façon de gagner ou perdre de l'argent sale. En ville, ses poches d'abord. */
export function addDirty(ctx: SimContext, amount: number, cause: EventOf<'dirty_changed'>['cause']): void {
  const { finance, player, mission } = ctx.state;
  if (!amount) return;
  if (amount > 0) {
    if (cause === 'coup' || cause === 'vente') ctx.state.stats.argent_sale_gagne += amount;
    if (mission?.sortie?.player) player.cash += amount; else finance.dirty += amount;
  } else {
    const pocket = Math.min(player.cash, -amount);
    player.cash -= pocket;
    finance.dirty = Math.max(0, finance.dirty + amount + pocket);
  }
  ctx.emit({ type: 'dirty_changed', delta: amount, cause });
}
/** Retour à la planque : l'argent et le sac dans la cachette. Pour `player.settlePlayer`. */
export function depositHaul(ctx: SimContext): { cash: number; goods: number } {
  const { finance, player } = ctx.state, { cash } = player;
  player.cash = 0;
  finance.dirty += cash;
  if (cash) ctx.emit({ type: 'dirty_changed', delta: 0, cause: 'transfert' });
  const goods = takeGoods(ctx, player.bag.map((g) => g.id));
  finance.goods.push(...goods);
  return { cash, goods: goods.length };
}
/** `libre` : l'argent sale d'abord, le propre complète. Sans argent sale, c'est exactement `canAfford` de la V2. */
export function canPay(state: GameState, cost: Cost, purse: Purse): boolean {
  const dirty = purse === 'libre' ? Math.min(cost.money, dirtyOf(state)) : 0;
  return canAfford(state, { ...cost, money: cost.money - dirty });
}
export function payFrom(ctx: SimContext, cost: Cost, purse: Purse, cause: EventOf<'resources_changed'>['cause']): boolean {
  if (!canPay(ctx.state, cost, purse)) return false;
  const dirty = purse === 'libre' ? Math.min(cost.money, dirtyOf(ctx.state)) : 0;
  if (dirty) addDirty(ctx, -dirty, 'achat');
  return pay(ctx, { ...cost, money: cost.money - dirty }, cause);
}

/** Un pas, dans `stepEconomy` : blanchiment du jour, soupçon, goûts et prix des receleurs. */
export function stepFinance(_ctx: SimContext): void {}

export function checkFinanceCommand(_state: GameState, _command: FinanceCommand): RejectReason | null {
  return 'pas_encore_disponible';
}
export function applyFinanceCommand(ctx: SimContext, command: FinanceCommand): RejectReason | null {
  return checkFinanceCommand(ctx.state, command);
}
