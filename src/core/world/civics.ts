/**
 * V4. Commissariat, tribunal, prison. Propriétaire : dev-monde.
 *
 * Joués dans la grille, à leur vraie place, comme les maisons de la V3. Commissariat et tribunal partagent un immeuble existant,
 * porte décalée le long de la façade (comme l'hôpital). La prison est posée sur le bassin du port, face au quai : ses cases sont
 * de l'eau tant qu'elle n'est pas jouée, donc rien ne change pour la V3, et aucun bâtiment n'est à modéliser. Rendu : murs en code.
 */
import { CIVICS } from '../../data';
import { rectCenter } from '../query';
import { CIVIC_IDS, type CellRect, type CivicDef, type CivicId, type CivicLayout, type DoorState, type GameState, type MapDef, type SimContext, type StreetId } from '../types';

const PLACES: Record<CivicId, { buildingId: string | null; streetId: StreetId; rect: CellRect | null; aside: number }> = {
  commissariat: { buildingId: 'facade_1', streetId: 'boulevard_lumiere', rect: null, aside: 4 },
  tribunal: { buildingId: 'tour_a_0', streetId: 'boulevard_lumiere', rect: null, aside: 4 },
  // Entre le bout de l'avenue de l'Ouest et celui de l'avenue Centrale. Le rang 172 est le bord du quai.
  prison: { buildingId: null, streetId: 'quai_brumes', rect: { cx: 56, cz: 172, w: 36, d: 17 }, aside: 0 },
};

/** Commissariat et tribunal ont leur façade au sud (rot 0) ; la porte de la prison est au nord, côté quai. */
export function buildCivics(map: MapDef): CivicDef[] {
  return CIVIC_IDS.map((id) => {
    const { buildingId, streetId, rect: water, aside } = PLACES[id];
    const rect = water ?? map.buildings.find((b) => b.id === buildingId)!.rect;
    const cx = Math.floor(rectCenter(rect).x) + aside, cz = water ? rect.cz : rect.cz + rect.d - 1;
    return {
      id, name: CIVICS[id].name, buildingId, streetId, rect: { ...rect },
      interior: { cx: rect.cx + 1, cz: rect.cz + 1, w: rect.w - 2, d: rect.d - 2 },
      door: { cx, cz }, doorOutside: { x: cx + 0.5, z: water ? cz - 1.5 : cz + 2 },
    };
  });
}

/** Plan du lieu : pur, calculé une fois. Stub : vide. */
export function civicLayout(civicId: CivicId): CivicLayout {
  return { civicId, rooms: [], walls: [], doors: [], furniture: [], spots: [] };
}
/**
 * Fait jouer une scène dans ce lieu : crée une sortie du personnage seul (`sortie.civic`), sa grille ouverte, sans foule, sans
 * circulation, sans recherche. Faux si ce n'est pas possible. Pour `justice` seulement.
 */
export function enterCivic(_ctx: SimContext, _civicId: CivicId): boolean {
  return false;
}
/** Finit la scène. `free` : il sort par la porte, en ville ; sinon retour à la phase `planque`. */
export function leaveCivic(_ctx: SimContext, _free: boolean): void {}

/** La porte de cette maison, pour un visiteur sans clé. Une porte forcée le reste jusqu'à ce que l'habitant la répare. */
export function doorState(_state: GameState, _homeId: string): Exclude<DoorState, 'cle'> {
  return 'fermee';
}
