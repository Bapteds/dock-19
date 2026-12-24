/**
 * Retour d'une mission envoyée depuis la carte : part des hommes, morts, blessés, loyauté, expérience, influence.
 * `combat/remote` décide de l'issue, verse l'argent et les objets et fait monter la recherche, puis émet `team_done` ; la
 * mission est encore dans `state.remote` à ce pas.
 */
import { MEN, PLAYER, REMOTE } from '../../data';
import { teamFates } from '../combat/remote/plan';
import { manById, noCost } from '../query';
import type { BodyPart, SimContext } from '../types';
import { takeStash } from './finance';
import { influenceGain } from './legacy';
import { changeLoyalty, gainXp, injure, removeMan } from './men';
import { gain } from './resources';

const PARTS: readonly BodyPart[] = ['torse', 'bras', 'jambe'];

export function stepTeams(ctx: SimContext): void {
  const { state } = ctx;
  // Copie : verser une récompense émet pendant la lecture.
  for (const e of [...ctx.events]) {
    if (e.type !== 'team_done') continue;
    const won = e.outcome === 'reussite';
    if (won) state.stats.missions_equipe++;
    const mission = state.remote.missions.find((m) => m.id === e.missionId);
    if (!mission) continue;
    if (won && mission.kind === 'defendre') state.stats.rues_defendues++;
    if (won) gain(ctx, { ...noCost(), influence: influenceGain(state, mission.forecast.influence) }, 'mission');

    const fates = teamFates(mission), dead = fates.filter((f) => f.fate === 'mort').length;
    // La prévision annonce la somme avant leur part. Un mort ne touche rien.
    takeStash(ctx, Math.round(e.money * PLAYER.share.perFollower * (fates.length - dead)), 'part');
    const { victory, defeat, allyLost, woundedGrave } = MEN.loyalty;
    const mood = won ? victory : e.outcome === 'echec' ? defeat : 0;
    for (const { manId, fate } of fates) {
      const man = manById(state, manId);
      if (!man) continue;
      if (fate === 'mort') { removeMan(ctx, man, 'mort'); continue; }
      man.missions++;
      if (fate !== 'indemne') injure(state, man, fate === 'blesse_grave' ? 'grave' : 'legere', ctx.rng.pick(PARTS));
      changeLoyalty(ctx, man, mood);
      if (dead) changeLoyalty(ctx, man, allyLost * dead);
      if (fate === 'blesse_grave') changeLoyalty(ctx, man, woundedGrave);
      // Rappelés en route, ils n'ont rien appris.
      if (e.outcome !== 'rappel') gainXp(ctx, man, REMOTE.kinds[mission.kind].skill, REMOTE.missionXp);
    }
  }
}
