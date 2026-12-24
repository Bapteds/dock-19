/**
 * V4. Entrer au commissariat, au tribunal ou en prison, en sortir, et l'état des portes des maisons. Propriétaire : dev-monde.
 * Lieux et plans : `civicplan.ts`. Contrat d'une scène : une sortie du personnage seul, `sortie.civic` posé. Le reste de `world`
 * se tait (`stepMission`, recherche, rues, commerces, foule, maisons) : ce qui s'y passe appartient à `justice`.
 */
import { createUnit } from '../combat';
import { manStats, settleMission } from '../economy';
import { settlePlayer } from '../player';
import { V4_OPEN } from '../query';
import type { CivicId, MissionState, SimContext } from '../types';
import { civicDef, civicSpot } from './civicplan';
import { endOuting, extract } from './missions';
import { populate } from './population';
import { newSortie } from './sortie';
import { spawnTeam } from './spawn';

export { civicLayout } from './civicplan';
export { doorState } from './home/doors';

/**
 * Fait jouer une scène dans ce lieu : crée une sortie du personnage seul (`sortie.civic`), sa grille ouverte, sans foule, sans
 * circulation, sans recherche. Faux si ce n'est pas possible : V4 fermée, bilan à l'écran, mission du menu. Pour `justice` seulement.
 *
 * Il est à la place `joueur`, sans arme. `justice` crée les autres par `world.spawnEnemy` aux places de `civicLayout` ; ne pas
 * demander `roomFor`, qui rend 0 ici pour que personne d'autre n'entre. Une sortie en ville se finit d'abord, règlement compris ;
 * une autre scène est remplacée. Passe en phase `mission`, événement compris : `sim` n'a rien à faire. Personne n'y finit la
 * sortie, même à terre : seulement `leaveCivic`.
 */
export function enterCivic(ctx: SimContext, civicId: CivicId): boolean {
  const { state } = ctx, before = state.mission;
  if (!V4_OPEN || state.phase === 'bilan' || (before && !before.sortie?.player)) return false;
  if (before?.sortie?.civic) closeScene(ctx, before);
  else if (before) {
    if (!before.outcome) {
      // Arrêté, ce qu'il a sur lui est saisi. Libre, il rentre d'abord.
      if (state.player.status.kind === 'libre') extract(ctx);
      else endOuting(ctx);
    }
    settlePlayer(ctx);
    settleMission(ctx);
    state.mission = state.report = null;
  }
  const { rect, streetId } = civicDef(civicId), at = civicSpot(civicId, 'joueur'), exit = civicSpot(civicId, 'sortie').pos;
  const mission = newSortie(ctx, streetId, exit, { cx: Math.floor(exit.x), cz: Math.floor(exit.z), w: 1, d: 1 }, true);
  mission.sortie!.civic = civicId;
  mission.area = { ...rect };
  state.mission = mission;
  const { man } = state.player;
  const unit = createUnit(ctx, {
    faction: 'equipe', manId: man.id, enemy: null, name: man.name, model: man.model, pos: { ...at.pos }, heading: at.heading,
    stats: manStats(state, man.id), weapon: 'poings', accessory: null, dropItem: null, ai: null,
  });
  mission.units.push(unit);
  ctx.emit({ type: 'unit_spawned', unitId: unit.id, faction: unit.faction, pos: { ...unit.pos } });
  goTo(ctx, 'mission');
  ctx.emit({ type: 'mission_started', kind: 'sortie', streetId });
  return true;
}

/**
 * Finit la scène. `free` : il sort par la porte, en ville ; sinon retour à la phase `planque`. Sans `mission_ended` ni
 * `player_back` : il n'est pas rentré à la planque. Rien si aucune scène n'est en cours.
 */
export function leaveCivic(ctx: SimContext, free: boolean): void {
  const { state, map } = ctx, before = state.mission, civicId = before?.sortie?.civic;
  if (!before || !civicId) return;
  closeScene(ctx, before);
  if (!free) {
    goTo(ctx, 'planque');
    return;
  }
  const { doorOutside: at, streetId, door } = civicDef(civicId);
  const mission = newSortie(ctx, streetId, at, { ...map.hideout.homeZone }, true);
  state.mission = mission;
  state.police.unseenFor = Math.min(0, state.police.unseenFor);
  const steps = { cx: Math.floor(at.x), cz: Math.floor(at.z), w: 1, d: 1 };
  spawnTeam(ctx, mission, [state.player.man.id], steps, at.z > door.cz ? 0 : Math.PI);
  populate(ctx, mission);
  ctx.emit({ type: 'mission_started', kind: 'sortie', streetId });
  ctx.emit({ type: 'mission_stage', stage: mission.stage });
}

function closeScene(ctx: SimContext, mission: MissionState): void {
  mission.outcome = 'repli';
  settlePlayer(ctx);
  ctx.state.mission = ctx.state.report = null;
  ctx.state.time.paused = false;
}
function goTo(ctx: SimContext, to: 'mission' | 'planque'): void {
  const { state } = ctx, from = state.phase;
  if (from === to) return;
  state.phase = to;
  ctx.emit({ type: 'phase_changed', from, to });
}
