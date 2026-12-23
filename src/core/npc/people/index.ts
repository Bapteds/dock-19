/**
 * V4. 400 habitants suivis en données. Propriétaire : dev-pnj. Seul dossier à écrire dans `state.people`.
 * Tout ce qui se déduit d'une graine ou de l'heure est une fonction pure ; l'état ne garde que ce qui a changé.
 * Avant l'ouverture (`V4_OPEN` faux), `stepPeople` n'est jamais appelé et ces fonctions répondent « personne ».
 */
import type {
  DistrictId, EntityId, Fact, GameState, PeopleState, Person, PersonLink, PersonState, ScheduleSlot, SimContext, Vec2, Whereabouts,
} from '../../types';

export function newPeople(): PeopleState {
  return { list: {}, rumors: [], cursor: 0, memo: {} };
}

/** Identifiants des habitants en vie dans la ville, toujours dans le même ordre. 400 au plus. */
export function everyone(_state: GameState): readonly string[] {
  return [];
}
/** Un habitant, remplaçant compris. null s'il n'existe pas. Accepte les identifiants de `residentsOf` (V3). */
export function personOf(_state: GameState, _personId: string): Person | null {
  return null;
}
/** Ceux qui vivent ou travaillent dans ce bâtiment. */
export function peopleOf(_state: GameState, _buildingId: string): Person[] {
  return [];
}
/** 2 à 6 liens. Réciproques : si A connaît B, B connaît A. */
export function linksOf(_state: GameState, _personId: string): PersonLink[] {
  return [];
}
/** Sa journée, de minuit à minuit, sans trou. `day` : `clockOf(now).day`. Pure : même habitant, même jour, même réponse. */
export function scheduleOf(_state: GameState, _personId: string, _day: number): ScheduleSlot[] {
  return [];
}
export function whereIs(_state: GameState, _personId: string, _now: number): Whereabouts | null {
  return null;
}
/** Dehors et à moins de `range` mètres : candidats pour la scène, `PEOPLE.sceneMax` au plus. */
export function peopleNear(_state: GameState, _pos: Vec2, _range: number): Person[] {
  return [];
}
/** -100 à 100, 0 pour qui n'a pas d'avis. */
export function opinionOf(_state: GameState, _personId: string): number {
  return 0;
}
/** Humeur d'un quartier envers le joueur, de -1 (volets fermés, rues vides) à 1 (on offre un verre). Pour `crowd`, le rendu et le son. */
export function moodOf(_state: GameState, _districtId: DistrictId): number {
  return 0;
}
/** Ce commerce, bar ou bureau est ouvert à cette heure et a quelqu'un pour le tenir. Stub : toujours, comme en V3. */
export function isOpen(_state: GameState, _buildingId: string): boolean {
  return true;
}

/** Un fait arrive aux oreilles de quelqu'un : souvenir, puis rumeur. Pour `crime`, `contracts`, `justice`, `property`. */
export function tell(_ctx: SimContext, _fact: Fact): void {}
/** Mort, disparu, parti, à l'hôpital, en prison, revenu. `until` : fin prévue. Émet `person_fate`. */
export function setFate(_ctx: SimContext, _personId: string, _fate: PersonState['fate'], _until: number | null, _caseId: EntityId | null): void {}

/** Un pas, juste après `stepNpc` : `PEOPLE.perStep` habitants à la fois, et les rumeurs. */
export function stepPeople(_ctx: SimContext): void {}
