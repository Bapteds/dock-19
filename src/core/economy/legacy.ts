/** V4. Prestige : améliorations permanentes et changement de ville. Propriétaire : dev-economie. Seul fichier à écrire dans `state.legacy`. */
import { PRESTIGE } from '../../data';
import type { EventOf, GameState, LegacyCommand, LegacyEffect, LegacyState, RejectReason, SimContext } from '../types';

export function newLegacy(): LegacyState {
  return { prestiges: 0, points: 0, earned: 0, upgrades: [], timePlayed: 0, memo: {} };
}

/** Valeur de cet effet, 0 sans l'amélioration. Même unité que `prestige.json` : à appliquer par `x × (1 + bonus)` pour une part. */
export function legacyBonus(state: GameState, effect: LegacyEffect): number {
  return state.legacy.upgrades.reduce((sum, id) => sum + (PRESTIGE.upgrades[id].effect === effect ? PRESTIGE.upgrades[id].value : 0), 0);
}
/** Dureté de la ville, 0 pour la première. Ennemis, enquêtes et prix se multiplient par `1 + hardness`. */
export function hardness(state: GameState): number {
  return Math.min(PRESTIGE.hardness.max, state.legacy.prestiges * PRESTIGE.hardness.perPrestige);
}
/** Fortune totale : argent propre et sale, biens, voitures. Base de l'amende et du prestige. */
export function fortuneOf(state: GameState): number {
  const { resources, finance, player, estate } = state;
  return resources.money + finance.dirty + player.cash + Object.values(estate.list).reduce((sum, p) => sum + p.paid, 0);
}
/** null s'il peut quitter la ville maintenant. */
export function canLeave(_state: GameState): RejectReason | null {
  return 'pas_encore_disponible';
}

export function checkLegacyCommand(state: GameState, command: LegacyCommand): RejectReason | null {
  return command.type === 'leave_city' ? canLeave(state) : 'pas_encore_disponible';
}
/** `leave_city` : ici, seulement la vérification. `sim` crée la ville neuve, puis appelle `carryOver`. */
export function applyLegacyCommand(ctx: SimContext, command: LegacyCommand): RejectReason | null {
  return checkLegacyCommand(ctx.state, command);
}

/**
 * Passe d'une ville à l'autre : écrit dans `fresh` (partie neuve complète) ce qui est gardé de `old` : `legacy` avec ses points,
 * 2 hommes, 1 objet, et les effets des améliorations. `fresh.nextId` doit rester au-dessus de tous les identifiants gardés.
 */
export function carryOver(old: GameState, fresh: GameState, _command: Extract<LegacyCommand, { type: 'leave_city' }>): EventOf<'city_left'> {
  fresh.legacy = { ...old.legacy, prestiges: old.legacy.prestiges + 1, timePlayed: old.legacy.timePlayed + old.time.now };
  return { type: 'city_left', prestiges: fresh.legacy.prestiges, points: 0 };
}
