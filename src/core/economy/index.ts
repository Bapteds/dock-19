/** Propriétaire : dev-economie. Signatures fixées par docs/ARCHITECTURE.md. */
import { ECONOMY, HIDEOUT, MEN, OPEN_STREETS } from '../../data';
import { PHONE_OPEN } from '../query';
import { ROOM_IDS, type Cost, type GameState, type SimContext } from '../types';
import { payFrom, stepFinance } from './finance';
import { stepProduction } from './business';
import { createStartingMen, ensurePlayable, refreshRecruits, stepHealing, stepMood, stepPayday } from './men';
import { stepMilestones } from './milestones';
import { stepMission } from './mission';
import { stepLedger } from './phone';
import { stepTally } from './tally';
import { stepTeams } from './teams';
import { stepTown } from './town';

export {
  applyOffline, businessIncome, businessOutput, businessUpgradeCost, roomUpgradeCost, shopIncome, streetIncome,
} from './business';
export { applyEconomyCommand, checkEconomyCommand } from './commands';
/** V3. Argent sale et propre : `payFrom` pour tout nouvel achat, `addDirty` pour tout gain d'un coup. */
export { addDirty, canPay, depositHaul, dirtyOf, newFinance, payFrom, priceReason } from './finance';
/** V3. Pour l'interface : receleurs, sources de blanchiment, gel. `serviceHere` : le service devant lequel il se tient. */
export { fencePrice, isFrozen, isOverLimit, launderLimit, launderSources, sellableGoods, serviceHere, venueGifts, venuePhoneReason, venueSupplies, type BoughtGood, type LaunderSource, type VenueGift } from './finance';
export { garageRoom, vehiclePrices } from './garage';
/** Téléphone. Mêmes règles qu'au comptoir, `at` : celui qui est venu au rendez-vous. Pour `phone/deals.ts` seulement. */
export { applyFinanceCommand, checkFinanceCommand } from './finance';
/** Téléphone. Relevé de la semaine, marché noir, soin d'un homme par le médecin. */
export { carePrice, careFor, checkCare, marketOffers, weekStatement } from './phone';
export { addItem, createItem, dismantleYield, fixUnique, loseItem, rerollCost, rollLoot } from './items';
export { createRecruit, enemyStats, isManAvailable, manStats, maxMen, xpForNextLevel } from './men';
export { settleMission } from './mission';
/** V4. Prix de cette ville, à afficher à la place de ceux des données. */
export { lawyerPrice, supplyPrice } from './finance';
/** V4. Prestige : `legacyBonus` et `hardness` valent 0 dans une première ville. `carryOver` : pour `sim` seulement. `leavePoints` : points gagnés en partant maintenant.
 * `influenceGain` : influence d'une récompense, avec l'amélioration `nom_connu`. */
export { canLeave, carryOver, fortuneOf, hardness, influenceGain, leavePoints, leaveRule, legacyBonus, newLegacy, settleLeaveRule } from './legacy';

/** Remplit les champs d'`economy` dans un état neuf : ressources, 3 hommes équipés, pièces, jalons. */
export function initEconomy(ctx: SimContext): void {
  const { state } = ctx;
  state.resources = { ...ECONOMY.start.resources };
  state.unlocks = [...ECONOMY.start.unlocks, ...OPEN_STREETS];
  for (const id of ROOM_IDS) state.rooms[id].level = HIDEOUT.startLevels[id];
  state.nextPaydayAt = state.time.now + MEN.paydayInterval;
  createStartingMen(ctx);
  refreshRecruits(ctx);
  state.stats.hommes_max = state.men.length;
  state.legacy.rule = 2;
}

/**
 * Un pas : production, paies, loyauté, guérisons, candidats, statistiques et jalons.
 * Lit `ctx.events` pour l'expérience, les compteurs et `street_*`.
 */
export function stepEconomy(ctx: SimContext): void {
  const { state } = ctx;
  stepProduction(ctx);
  stepMood(ctx, stepFinance(ctx));
  countLostStreets(ctx); // avant `stepMission`, qui règle les défenses
  stepMission(ctx);
  stepTown(ctx);
  stepTeams(ctx);
  stepTally(ctx);
  stepHealing(ctx);
  stepPayday(ctx);
  if (state.time.now >= state.nextRecruitRefreshAt) {
    refreshRecruits(ctx);
    ctx.emit({ type: 'recruits_refreshed' });
  }
  if (state.phase === 'planque') ensurePlayable(ctx);
  stepMilestones(ctx);
  if (PHONE_OPEN) stepLedger(ctx);
}

/**
 * Rues perdues sans combattre, en planque ou en balade. Une défense perdue est comptée ailleurs, là où `extract` se
 * voit aussi : `settleActions` en ville, `settleMission` pour une mission lancée du menu.
 */
function countLostStreets({ state, events }: SimContext): void {
  const sortie = state.mission?.sortie;
  if (state.phase !== 'planque' && !sortie) return;
  for (const event of events) {
    if (event.type !== 'street_lost') continue;
    const fought = sortie?.actions.some((a) => a.kind === 'defense' && a.streetId === event.streetId && !a.settled);
    if (!fought) state.stats.rues_perdues++;
  }
}

/** Réserve de munitions au départ, selon l'armurerie : à multiplier par `world` quand il crée un homme de l'équipe. */
export function reserveMult(state: GameState): number {
  return HIDEOUT.rooms.armurerie.reserveMultByLevel[state.rooms.armurerie.level];
}

/** Retire un prix, argent sale d'abord : pots-de-vin, accords, vendeurs de rue. Faux sans rien changer si c'est trop cher. */
export function spend(ctx: SimContext, cost: Cost): boolean {
  return payFrom(ctx, cost, 'libre', 'achat', 'autre');
}
