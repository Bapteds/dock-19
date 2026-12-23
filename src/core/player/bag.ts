/** Ce qu'il a sur lui. Seule porte d'écriture de `player.bag`, `supplies` et `keys` : `world/home`, `npc` et `economy` passent par ici. */
import { GOODS, PLAYER } from '../../data';
import type { EntityId, GameState, Good, SimContext, SupplyId } from '../types';

const { bag } = PLAYER;

/** Places dans le sac, selon le plus grand qu'il possède. Pure. */
export function bagSize({ player }: GameState): number {
  return player.supplies.includes('grand_sac') ? bag.grand_sac : player.supplies.includes('sac') ? bag.sac : bag.poches;
}
/** Places encore libres. Pure. */
export function bagRoom(state: GameState): number {
  return bagSize(state) - state.player.bag.reduce((sum, g) => sum + GOODS[g.kind].size, 0);
}
/** Faux, sans rien changer, si l'objet ne tient pas. */
export function addGood(ctx: SimContext, good: Good): boolean {
  if (bagRoom(ctx.state) < GOODS[good.kind].size) return false;
  ctx.state.player.bag.push(good);
  return true;
}
/** Retire ces objets du sac et les rend : vendus, posés, rangés à la planque, saisis. */
export function takeGoods(ctx: SimContext, ids: readonly EntityId[]): Good[] {
  const { player } = ctx.state, out = player.bag.filter((g) => ids.includes(g.id));
  if (out.length) player.bag = player.bag.filter((g) => !ids.includes(g.id));
  return out;
}
export function hasSupply(state: GameState, id: SupplyId): boolean {
  return state.player.supplies.includes(id);
}
export function giveSupply(ctx: SimContext, id: SupplyId): void {
  if (!hasSupply(ctx.state, id)) ctx.state.player.supplies.push(id);
}
/** Clé volée d'une maison. Rendue inutile par `world/home` quand la serrure est changée : `dropKey`. */
export function giveKey(ctx: SimContext, homeId: string): void {
  if (!ctx.state.player.keys.includes(homeId)) ctx.state.player.keys.push(homeId);
}
export function dropKey(ctx: SimContext, homeId: string): void {
  ctx.state.player.keys = ctx.state.player.keys.filter((id) => id !== homeId);
}
