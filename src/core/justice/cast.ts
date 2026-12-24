/**
 * Ceux qui peuplent le tribunal et la prison : `Unit` de rôle `gardien` ou `detenu`, que `ai` ignore. Placés sur les `spots` du plan.
 * `Unit.ai.memo` : `detenu`, son numéro dans `prison.inmates` ; `poste`, index du `spot` où il va ; `bougeA`, prochain départ.
 */
import { distance, isActive } from '../query';
import type { AiRole, CivicId, CivicLayout, EnemyId, GameState, SimContext, Unit, Vec2 } from '../types';
import { civicLayout, isWalkable, spawnEnemy } from '../world';

export type Spot = CivicLayout['spots'][number];

export const isCast = (u: Unit): boolean => u.ai?.role === 'gardien' || u.ai?.role === 'detenu';

export function spotsOf(civicId: CivicId, ...uses: Spot['use'][]): { index: number; spot: Spot }[] {
  return civicLayout(civicId).spots.map((spot, index) => ({ index, spot })).filter(({ spot }) => uses.includes(spot.use));
}

export function placeCast(ctx: SimContext, civicId: CivicId, enemy: EnemyId, role: AiRole, index: number): Unit | null {
  const { state, map } = ctx, { mission } = state, spot = civicLayout(civicId).spots[index];
  if (!mission || !spot) return null;
  const { pos, heading } = spot, look: Vec2 = { x: pos.x + Math.sin(heading), z: pos.z + Math.cos(heading) };
  const u = spawnEnemy(ctx, mission, enemy, role, pos, pos, look, map.civics.find((c) => c.id === civicId)?.streetId);
  // `world` place d'après la rue ; ici, les murs sont fermés : la place du plan fait foi.
  if (distance(u.pos, pos) > 0.8 && isWalkable(state, map, { cx: Math.floor(pos.x), cz: Math.floor(pos.z) })) {
    u.pos = { ...pos };
    u.prevPos = { ...pos };
  }
  u.heading = u.prevHeading = heading;
  u.ai!.memo.poste = index;
  return u;
}

/** Juge, avocat, gardes. Le temps est arrêté : ils ne bougent pas. */
export function castTrial(ctx: SimContext): void {
  for (const { index, spot } of spotsOf('tribunal', 'juge', 'avocat', 'garde')) {
    placeCast(ctx, 'tribunal', spot.use === 'garde' ? 'gardien' : 'avocat', 'gardien', index);
  }
}

/** Avant de quitter le lieu : personne ne le suit dehors. */
export function clearCast(state: GameState): void {
  if (state.mission) state.mission.units = state.mission.units.filter((u) => !isCast(u));
}
export const castOf = (state: GameState, role: 'gardien' | 'detenu'): Unit[] =>
  state.mission?.units.filter((u) => u.ai?.role === role && isActive(u)) ?? [];
