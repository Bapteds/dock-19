/** Qui habite derrière chaque porte d'un immeuble, logements fermés compris. */
import type { GameState, MapDef, Resident, TowerDef } from '../../types';
import { homeById } from '../../world';
import { householdOf } from '../people';
import { familiesOf, shutFolk } from '../residents';

const familyName = (r: Resident): string => r.name.slice(r.name.indexOf(' ') + 1);

/** Les boîtes aux lettres du hall, étage par étage. Un nouvel occupant a mis son nom ; un logement vide garde l'ancien. */
export function mailboxes(state: GameState, map: MapDef, tower: TowerDef): { homeId: string; name: string }[] {
  return [...familiesOf(tower)].map(([homeId, name]) => {
    const names = homeById(map, homeId) ? [...new Set(householdOf(state, homeId).map(familyName))] : [];
    return { homeId, name: names.join(', ') || name };
  });
}

/** Occupants d'un logement de l'immeuble, morts mis à part. Fermé : des gens que l'on croise, sans rien au recensement. */
export function folkOf(state: GameState, map: MapDef, tower: TowerDef, homeId: string): Resident[] {
  return (homeById(map, homeId) ? householdOf(state, homeId) : shutFolk(tower, homeId)).filter((r) => state.npc.memo[`mort_${r.id}`] !== true);
}
/** Logements d'un étage, ou de tout l'immeuble. */
export const flatsAt = (tower: TowerDef, floor: number | null): string[] => [...familiesOf(tower).keys()].filter((id) => floor === null || id.startsWith(`${tower.id}/${floor}/`));
