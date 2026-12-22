/** Propriétaire : dev-economie. Signatures fixées par docs/ARCHITECTURE.md. */
import { ECONOMY, HIDEOUT, MEN } from '../../data';
import { ROOM_IDS, type Cost, type SimContext } from '../types';
import { stepProduction } from './business';
import { createStartingMen, ensurePlayable, refreshRecruits, stepHealing, stepPayday } from './men';
import { stepMilestones } from './milestones';
import { stepMission } from './mission';
import { pay } from './resources';

export { applyOffline, businessOutput, businessUpgradeCost, roomUpgradeCost } from './business';
export { applyEconomyCommand, checkEconomyCommand } from './commands';
export { createItem, dismantleYield, rerollCost, rollLoot } from './items';
export { enemyStats, isManAvailable, manStats, maxMen, xpForNextLevel } from './men';
export { settleMission } from './mission';

/** Remplit les champs d'`economy` dans un état neuf : ressources, 3 hommes équipés, pièces, jalons. */
export function initEconomy(ctx: SimContext): void {
  const { state } = ctx;
  state.resources = { ...ECONOMY.start.resources };
  state.unlocks = [...ECONOMY.start.unlocks];
  for (const id of ROOM_IDS) state.rooms[id].level = HIDEOUT.startLevels[id];
  state.nextPaydayAt = state.time.now + MEN.paydayInterval;
  createStartingMen(ctx);
  refreshRecruits(ctx);
  state.stats.hommes_max = state.men.length;
}

/**
 * Un pas : production, paies, loyauté, guérisons, candidats, statistiques et jalons.
 * Lit `ctx.events` pour l'expérience, les compteurs et `street_*`.
 */
export function stepEconomy(ctx: SimContext): void {
  const { state } = ctx;
  stepProduction(ctx);
  stepMission(ctx);
  // Une défense perdue est comptée par `settleMission`, qui voit aussi `extract`.
  if (state.phase === 'planque') {
    for (const event of ctx.events) if (event.type === 'street_lost') state.stats.rues_perdues++;
  }
  stepHealing(ctx);
  stepPayday(ctx);
  if (state.time.now >= state.nextRecruitRefreshAt) {
    refreshRecruits(ctx);
    ctx.emit({ type: 'recruits_refreshed' });
  }
  if (state.phase === 'planque') ensurePlayable(ctx);
  stepMilestones(ctx);
}

/** Retire un prix. Rend false sans rien changer si c'est trop cher. Seule porte de sortie des ressources. */
export function spend(ctx: SimContext, cost: Cost): boolean {
  return pay(ctx, cost, 'achat');
}
