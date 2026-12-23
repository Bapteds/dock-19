/**
 * Cambriolages : repérage, entrée, fouille, bruit, alarme, et l'intérieur actif. Propriétaire : dev-monde.
 * Seul dossier à écrire dans `state.homes`. Travail à faire : docs/V3-CONSIGNES.md, « dev-monde ».
 */
import type {
  GameState, HomeCommand, HomeDef, HomesState, HomeState, Interaction, InteriorLayout, LockTest, MapDef, RejectReason, SimContext,
} from '../../types';
import { layoutOf } from './interior';

export function newHomes(map: MapDef): HomesState {
  return {
    list: Object.fromEntries(map.homes.map((h): [string, HomeState] => [h.id, { scouted: 0, restUntil: 0, robberies: 0, protection: 0 }])),
    active: null, scoutingId: null,
  };
}
export function homeById(map: MapDef, homeId: string | null): HomeDef | null {
  return homeId === null ? null : (map.homes.find((h) => h.id === homeId) ?? null);
}
/** Plan de cette maison, le même à chaque visite. Le rendu et `npc` le lisent aussi. Pure. */
export function interiorOf(map: MapDef, homeId: string): InteriorLayout | null {
  const home = homeById(map, homeId);
  return home && layoutOf(home);
}
/** Place de l'aiguille du crochetage, 0 à 1. Pure : le rendu de l'interface et la simulation lisent la même. */
export function needleAt(test: LockTest, now: number): number {
  const t = (((now - test.startedAt) * test.speed * 2) % 2 + 2) % 2;
  return t < 1 ? t : 2 - t;
}

/** Un pas, dans `stepWorld`, avant la mission. */
export function stepHomes(_ctx: SimContext): void {}

export function homeInteractions(_state: GameState): Interaction[] {
  return [];
}
export function checkHomeCommand(_state: GameState, _command: HomeCommand): RejectReason | null {
  return 'pas_encore_disponible';
}
export function applyHomeCommand(ctx: SimContext, command: HomeCommand): RejectReason | null {
  return checkHomeCommand(ctx.state, command);
}
