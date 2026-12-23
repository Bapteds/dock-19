/**
 * V4. Dossiers de crime, traces, secours, enquêtes. Propriétaire : dev-enquete. Seul module à écrire dans `state.crime`.
 * Un crime = un dossier. Contrat : docs/ARCHITECTURE.md, « Crimes et enquêtes (V4) ». Appelé seulement si `V4_OPEN`.
 */
import type {
  CaseFile, CaseSummary, Clue, CrimeCommand, CrimeReport, CrimeState, EmergencyKind, EntityId, GameState, Interaction, Person,
  RejectReason, SimContext, Trace, Vec2,
} from '../types';

export function newCrime(): CrimeState {
  return { cases: [], archive: [], traces: [], calls: [], inspectors: [], stain: null, weapons: {}, memo: {} };
}

// --- Lire -------------------------------------------------------------------------

export function caseById(state: GameState, id: EntityId | null): CaseFile | null {
  return id === null ? null : (state.crime.cases.find((c) => c.id === id) ?? null);
}
/** Dossier de ce corps. Tant qu'il existe, `npc/bodies.ts` ne le fait plus trouver tout seul et `world/police.ts` ne compte pas `body_found`. */
export function caseOfBody(state: GameState, bodyId: EntityId): CaseFile | null {
  return state.crime.cases.find((c) => c.bodyId === bodyId) ?? null;
}
/** Dossiers à montrer au joueur. */
export function knownCases(state: GameState): CaseFile[] {
  return state.crime.cases.filter((c) => c.known);
}
/** Chance que ce visiteur entre et trouve le corps : lien, caractère, porte, gestes du joueur. Pure, 0 à 1. */
export function enterChance(_state: GameState, _file: CaseFile, _visitor: Person): number {
  return 0;
}
/** Ce qui trahit un lieu vu de dehors, avant la découverte. Pour le rendu (fenêtre, boîte aux lettres) et le son (téléphone, chien). */
export function signsOf(_state: GameState): { caseId: EntityId; buildingId: string; pos: Vec2; sign: 'telephone' | 'lumiere' | 'chien' | 'courrier' }[] {
  return [];
}
/** Vitesse à laquelle les gens se méfient : au-dessus de 1 avec des vêtements tachés. Pour `npc/senses.ts`. */
export function stainMult(_state: GameState): number {
  return 1;
}
/** Prix d'un bien après un crime dans ses murs, 1 sinon. Pour `property.propertyPrices`. */
export function crimePriceMult(_state: GameState, _buildingId: string): number {
  return 1;
}
/** Force de l'accusation contre le joueur sur ces dossiers, 0 à 100. Pour `justice`. */
export function chargeOf(_state: GameState, _caseIds: readonly EntityId[]): number {
  return 0;
}
/** Dossiers au mandat ou en enquête contre le joueur, à juger ensemble. */
export function chargeable(_state: GameState): EntityId[] {
  return [];
}
/** Touche E : gestes sur un lieu de crime. */
export function crimeInteractions(_state: GameState): Interaction[] {
  return [];
}

// --- Demander ---------------------------------------------------------------------

/** Ouvre un dossier, ou rend celui du même crime. null si la V4 est fermée. */
export function openCase(_ctx: SimContext, _report: CrimeReport): EntityId | null {
  return null;
}
export function addClue(_ctx: SimContext, _caseId: EntityId, _clue: Pick<Clue, 'kind' | 'ref' | 'label'> & { strength?: number }): void {}
export function addTrace(_ctx: SimContext, _trace: Pick<Trace, 'kind' | 'pos' | 'heading' | 'buildingId' | 'caseId'>): void {}
/** Appel aux secours. Les véhicules passent par `traffic.callVehicle`. */
export function callEmergency(_ctx: SimContext, _kind: EmergencyKind, _pos: Vec2, _caseId: EntityId | null, _calledBy: string | null): void {}
/** Le jugement est rendu : ces dossiers se ferment et ne seront jamais punis une seconde fois. Pour `justice`. */
export function closeCases(_ctx: SimContext, _caseIds: readonly EntityId[], _outcome: CaseSummary['outcome']): void {}

// --- Commandes et pas ----------------------------------------------------------------

export function checkCrimeCommand(_state: GameState, _command: CrimeCommand): RejectReason | null {
  return 'pas_encore_disponible';
}
export function applyCrimeCommand(ctx: SimContext, command: CrimeCommand): RejectReason | null {
  return checkCrimeCommand(ctx.state, command);
}
/** Un pas, après `world` : lit `ctx.events` (morts, vols, tirs, corps), fait avancer dossiers, traces et secours. */
export function stepCrime(_ctx: SimContext): void {}
