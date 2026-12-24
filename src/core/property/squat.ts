/** V4. État d'un squat, étape par étape. Lectures pures et création, sans aucun import de module de jeu. */
import { ESTATE } from '../../data';
import { SQUAT_STAGES, type PropertyState, type SimContext, type SquatStage, type SquatState } from '../types';

/** Un squat pris avant la V4 n'a pas de détail : il est « aménagé », sans courant ni occupants. */
export const squatOf = (s: PropertyState): SquatState =>
  s.squat ?? { stage: 'amenage', worksUntil: 0, power: false, occupants: 0, kept: false };

export const hasReached = (s: PropertyState, stage: SquatStage): boolean =>
  SQUAT_STAGES.indexOf(squatOf(s).stage) >= SQUAT_STAGES.indexOf(stage);
/** Des gens y vivent sans son accord : ni travaux, ni planque. */
export const isCrowded = (s: PropertyState): boolean => { const q = squatOf(s); return q.occupants > 0 && !q.kept; };
/** Il peut servir de planque. */
export const isLivable = (s: PropertyState): boolean => hasReached(s, ESTATE.squat.hideoutFrom as SquatStage) && !isCrowded(s);

/** Prochains travaux, null s'il n'y a plus rien à faire. Des occupants gardés donnent un coup de main. */
export function nextWorks(s: PropertyState): { stage: SquatStage; cost: number; time: number; needsPower: boolean } | null {
  const q = squatOf(s), stage = SQUAT_STAGES[SQUAT_STAGES.indexOf(q.stage) + 1];
  if (!stage) return null;
  const { cost, time } = ESTATE.squat.stages[stage];
  return { stage, cost, time: time * (q.kept ? ESTATE.squat.keptWorksMult : 1), needsPower: stage === ESTATE.squat.powerFor && !q.power };
}
/** Le lieu tel qu'il le trouve : vide, parfois déjà habité. */
export function newSquat({ rng }: SimContext): SquatState {
  const { chance, count } = ESTATE.squat.occupants;
  return { stage: 'vide', worksUntil: 0, power: false, occupants: rng.chance(chance) ? rng.int(count[0], count[1]) : 0, kept: false };
}
/** Risque d'expulsion pris chaque jour. */
export function evictionPerDay(s: PropertyState): number {
  const q = squatOf(s), { evictionPerDay: base, stages, occupants } = ESTATE.squat;
  return base * stages[q.stage].evictionMult + (q.kept ? occupants.keepNotice : 0);
}
