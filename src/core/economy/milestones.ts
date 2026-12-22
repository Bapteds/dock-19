/** Jalons et statistiques lues dans l'état. */
import { MILESTONES } from '../../data';
import { MILESTONE_IDS, STREET_IDS, type MilestoneId, type SimContext } from '../types';
import { gain } from './resources';

export function stepMilestones(ctx: SimContext): void {
  const { state } = ctx;
  const { stats } = state;
  stats.rues_tenues = STREET_IDS.filter((id) => state.streets[id].owner === 'joueur').length;
  stats.hommes_max = Math.max(stats.hommes_max, state.men.length);
  stats.police_niveau_max = Math.max(stats.police_niveau_max, state.police.level);
  for (const id of MILESTONE_IDS) {
    const milestone = state.milestones[id];
    if (milestone.status !== 'en_cours' || stats[MILESTONES[id].stat] < MILESTONES[id].target) continue;
    milestone.status = 'atteint';
    ctx.emit({ type: 'milestone_reached', milestoneId: id });
  }
}

export function claimMilestone(ctx: SimContext, id: MilestoneId): void {
  const { state } = ctx;
  const { reward, unlocks } = MILESTONES[id];
  state.milestones[id].status = 'recu';
  gain(ctx, reward, 'jalon');
  for (const unlock of unlocks) if (!state.unlocks.includes(unlock)) state.unlocks.push(unlock);
  ctx.emit({ type: 'milestone_claimed', milestoneId: id, unlocks: [...unlocks] });
}
