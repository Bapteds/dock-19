/** Masque et tenue, objets volés laissés sur place. */
import { isWatched } from '../npc';
import { isActive } from '../query';
import type { GameState, PlayerCommand, RejectReason, SimContext } from '../types';
import { hasSupply, takeGoods } from './bag';
import { playerUnit } from './move';

export type OutfitCommand = Extract<PlayerCommand, { type: 'wear' | 'drop_good' }>;

export function checkOutfit(state: GameState, command: OutfitCommand): RejectReason | null {
  const { player } = state, unit = playerUnit(state);
  if (player.status.kind === 'arrete' || (unit && !isActive(unit))) return 'personnage_indisponible';
  if (command.type === 'drop_good') return player.bag.some((g) => g.id === command.goodId) ? null : 'introuvable';
  const { outfit, masked } = command;
  if (!hasSupply(state, outfit) || (masked && !hasSupply(state, 'masque'))) return 'outil_manquant';
  if (outfit === player.outfit && masked === player.masked) return 'inutile';
  return isWatchedByOthers(state) ? 'en_vue' : null;
}
/** Quelqu'un d'autre que ses hommes le voit. Faux à la planque. */
export function isWatchedByOthers(state: GameState): boolean {
  const unit = playerUnit(state);
  if (!unit) return false;
  const team = state.mission?.units.filter((u) => u.faction === 'equipe').map((u) => u.id) ?? [];
  return isWatched(state, unit.pos, team);
}

export function applyOutfit(ctx: SimContext, command: OutfitCommand): void {
  const { player } = ctx.state;
  if (command.type === 'drop_good') { takeGoods(ctx, [command.goodId]); return; }
  player.outfit = command.outfit;
  player.masked = command.masked;
  ctx.emit({ type: 'outfit_changed', outfit: player.outfit, masked: player.masked });
}
