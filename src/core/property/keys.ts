/**
 * V5. Un bien qui est un vrai appartement d'immeuble (`PropertyDef.homeId`) : à qui il est, qui en a la clé, qui s'y tient. Lectures pures.
 * Rien n'est enregistré : la clé suit `estate.list`. Acheté, on l'a ; vendu ou saisi, on ne l'a plus. `player.keys` reste aux clés volées.
 * `world` s'en sert pour les portes et `isOwned`. N'importe aucun autre fichier de ce dossier.
 */
import { MISSIONS } from '../../data';
import { playerUnit } from '../player/move';
import { distance, isActive, isUpstairs } from '../query';
import type { GameState, HomeDef, PropertyDef, Unit } from '../types';
import { getMap, homeById, inHome } from '../world';

/** Le bien qui occupe ce logement, à lui ou non. null pour un logement ordinaire, et pour un bien sans intérieur. */
export const propertyOfHome = (homeId: string): PropertyDef | null => getMap().properties.find((p) => p.homeId === homeId) ?? null;
/** Le logement de ce bien. null s'il n'est relié à aucun, ou si sa porte n'est pas dans `doors`. */
export const homeOfProperty = (def: PropertyDef): HomeDef | null => (def.homeId === undefined ? null : homeById(getMap(), def.homeId));

const isOwn = (state: GameState, def: PropertyDef): boolean => (state.estate.list[def.id]?.tenure ?? 'aucune') !== 'aucune';
/** À lui : acheté, même loué à quelqu'un, ou squatté. Il ne le cambriole pas. Les autres logements du palier ne sont pas concernés. */
export function isOwnHome(state: GameState, homeId: string): boolean {
  const def = propertyOfHome(homeId);
  return def !== null && isOwn(state, def);
}
/** Sa porte s'ouvre pour lui. Un locataire garde la sienne. S'il est dedans quand le bien change de main, elle le laisse sortir. */
export function hasHomeKey(state: GameState, homeId: string): boolean {
  const def = propertyOfHome(homeId);
  if (!def) return false;
  const unit = playerUnit(state);
  return (isOwn(state, def) && !state.estate.list[def.id].tenant) || (unit !== null && isInFlat(unit, def));
}
/** La porte de cet immeuble s'ouvre pour lui, la nuit aussi : il y a un logement, même loué. */
export const hasTowerKey = (state: GameState, towerId: string): boolean =>
  getMap().properties.some((p) => p.homeId?.startsWith(`${towerId}/`) && isOwn(state, p));

/** Dans ce logement, au bon étage. */
export function isInFlat(unit: Unit, def: PropertyDef): boolean {
  const home = homeOfProperty(def);
  return home !== null && inHome(getMap(), home, unit.pos);
}
/** Le logement à lui où se tient le personnage, null ailleurs. */
export function atHome(state: GameState): PropertyDef | null {
  const unit = playerUnit(state);
  if (!unit || !isUpstairs(unit.pos)) return null;
  return getMap().properties.find((p) => p.homeId !== undefined && isOwn(state, p) && isInFlat(unit, p)) ?? null;
}

/**
 * Le personnage est à pied devant ce bien : sa porte sur la rue ou, dans un immeuble, celle du palier, d'un côté ou de l'autre.
 * `inside` : partout dedans compte aussi.
 */
export function isAtProperty(state: GameState, def: PropertyDef, inside = false): boolean {
  const unit = playerUnit(state), reach = MISSIONS.sortie.interactDistance;
  if (!unit || !isActive(unit) || unit.vehicleId !== null) return false;
  if (!isUpstairs(unit.pos)) return distance(unit.pos, def.door) <= reach;
  const home = homeOfProperty(def);
  if (!home) return false;
  return (home.doorOutside.level === unit.pos.level && distance(unit.pos, home.doorOutside) <= reach) || (inside && isInFlat(unit, def));
}
