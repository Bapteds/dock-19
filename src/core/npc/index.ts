/**
 * Habitants, victimes, témoins et corps. Propriétaire : dev-pnj. Seul module à écrire dans `state.npc`.
 * Conduit les unités dont `ai.role` vaut `habitant`, par `combat.giveOrder`. Travail à faire : docs/V3-CONSIGNES.md.
 */
import type {
  EntityId, GameState, Interaction, MapDef, NpcCommand, NpcState, RejectReason, Resident, SimContext, Vec2,
} from '../types';

export function newNpc(): NpcState {
  return { minds: {}, descriptions: [], grudges: [], bodies: [], memo: {} };
}

/** Un pas, après `ai` et avant `traffic`. Entend `ctx.lastEvents` : `shot`, `noise_made`, `unit_down`, `home_alarm`. */
export function stepNpc(_ctx: SimContext): void {}

/** Habitants d'une maison : toujours les mêmes, tirés de l'identifiant du bâtiment. Pure. */
export function residentsOf(_homeId: string): Resident[] {
  return [];
}
/** Chez eux à cet instant, selon leur travail et les exceptions du jour. Pure. */
export function residentsAtHome(_homeId: string, _now: number): Resident[] {
  return [];
}
/** `world` vient d'ouvrir une maison : place ses habitants présents, avec leur `Mind`. */
export function populateHome(_ctx: SimContext, _homeId: string): void {}

/** À quel point la police reconnaît le joueur maintenant, 0 à 1 : visage, tenue, voiture. Pure. Pour `ai` et l'interface. */
export function recognition(_state: GameState): number {
  return 0;
}
/** Lumière en ce point, 0 à 1 : heure, lampadaires, pièces éclairées. Pure. */
export function lightAt(_state: GameState, _map: MapDef, _pos: Vec2): number {
  return 1;
}
/** Quelqu'un voit ce point en ce moment, `except` mis à part. Pour changer de tenue ou cacher un corps. */
export function isWatched(_state: GameState, _pos: Vec2, _except: readonly EntityId[] = []): boolean {
  return false;
}
/** Seule façon de déplacer un corps, pour `player` : au sol, porté (`pos` suit) ou dans un coffre. */
export function placeBody(_ctx: SimContext, _bodyId: EntityId, _pos: Vec2, _vehicleId: EntityId | null): void {}

export function npcInteractions(_state: GameState): Interaction[] {
  return [];
}
export function checkNpcCommand(_state: GameState, _command: NpcCommand): RejectReason | null {
  return 'pas_encore_disponible';
}
export function applyNpcCommand(ctx: SimContext, command: NpcCommand): RejectReason | null {
  return checkNpcCommand(ctx.state, command);
}
