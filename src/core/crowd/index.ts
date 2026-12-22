/**
 * Passants légers et réputation des quartiers. Propriétaire : dev-economie. Vide pour l'instant.
 * Seul module à écrire dans `state.crowd` et dans `districts[].reputation`.
 * Contrat complet : docs/ARCHITECTURE.md, « Foule ».
 */
import type {
  CrowdState, DistrictId, EntityId, PromoteReason, ReputationCause, SimContext, Unit, Vec2, Walker,
} from '../types';

export function newCrowd(): CrowdState {
  return { walkers: [], scares: [], memo: {} };
}

/** Un pas, après `combat` et avant `world`. En mission lancée du menu, ne fait rien. */
export function stepCrowd(_ctx: SimContext): void {}

/** Passants à moins de `radius` : pour les balles perdues, les pare-chocs et la conduite. */
export function walkersNear(_ctx: SimContext, _pos: Vec2, _radius: number): readonly Walker[] {
  return NOBODY;
}
const NOBODY: readonly Walker[] = [];
/** Remplace le passant par une `Unit` au même endroit. null si la ville est pleine : l'appelant n'insiste pas. */
export function promote(_ctx: SimContext, _walkerId: EntityId, _reason: PromoteReason): Unit | null {
  return null;
}

/** Borne le résultat à [-100, 100] et émet `reputation_changed` à chaque point entier. */
export function addReputation(_ctx: SimContext, _districtId: DistrictId, _delta: number, _cause: ReputationCause): void {}
/** Multiplicateur tiré de la réputation : 1 à zéro, `atMax` à +100, `atMin` à -100. */
export function reputationMult(reputation: number, atMin: number, atMax: number): number {
  return reputation >= 0 ? 1 + (atMax - 1) * (reputation / 100) : 1 + (atMin - 1) * (-reputation / 100);
}
