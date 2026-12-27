/**
 * V4. Où sont le commissariat, le tribunal et la prison, et leur plan intérieur. Propriétaire : dev-monde. Pur : la carte
 * (`city.ts`) et la grille (`geometry.ts`) en dépendent. Entrer et sortir : `civics.ts`.
 *
 * Joués dans la grille, à leur vraie place, comme les maisons de la V3. Commissariat et tribunal partagent un immeuble existant,
 * porte décalée le long de la façade (comme l'hôpital). La prison est posée sur le bassin du port, face au quai : ses cases sont
 * de l'eau tant qu'elle n'est pas jouée, donc rien ne change pour la V3, et aucun bâtiment n'est à modéliser. Rendu : murs en code.
 */
import { ASSETS, CIVICS } from '../../data';
import plans from '../../data/civics.json';
import { cellCenter, inRect, rectCenter } from '../query';
import {
  CIVIC_IDS,
  type AssetId, type Cell, type CellRect, type CivicDef, type CivicId, type CivicLayout, type CivicRoomId, type CoverLevel, type MapDef,
  type QuarterTurn, type StreetId, type Vec2,
} from '../types';

const PLACES: Record<CivicId, { buildingId: string | null; streetId: StreetId; rect: CellRect | null; aside: number }> = {
  commissariat: { buildingId: 'facade_1', streetId: 'boulevard_lumiere', rect: null, aside: 4 },
  tribunal: { buildingId: 'tour_a_0', streetId: 'boulevard_lumiere', rect: null, aside: 4 },
  // Entre le bout de l'avenue de l'Ouest et celui de l'avenue Centrale. Le rang 176 est le bord du quai.
  prison: { buildingId: null, streetId: 'quai_brumes', rect: { cx: 58, cz: 176, w: 36, d: 17 }, aside: 0 },
};

const defs = new Map<CivicId, CivicDef>();
/** Commissariat et tribunal ont leur façade au sud (rot 0) ; la porte de la prison est au nord, côté quai. */
export function buildCivics(map: MapDef): CivicDef[] {
  return CIVIC_IDS.map((id) => {
    const { buildingId, streetId, rect: water, aside } = PLACES[id];
    const rect = water ?? map.buildings.find((b) => b.id === buildingId)!.rect;
    const cx = Math.floor(rectCenter(rect).x) + aside, cz = water ? rect.cz : rect.cz + rect.d - 1;
    const def: CivicDef = {
      id, name: CIVICS[id].name, buildingId, streetId, rect: { ...rect },
      interior: { cx: rect.cx + 1, cz: rect.cz + 1, w: rect.w - 2, d: rect.d - 2 },
      door: { cx, cz }, doorOutside: { x: cx + 0.5, z: water ? cz - 1.5 : cz + 2 },
    };
    defs.set(id, def);
    return def;
  });
}
export const civicDef = (id: CivicId): CivicDef => defs.get(id)!;

type Use = CivicLayout['spots'][number]['use'];
/**
 * `civics.json`, en cases comptées depuis le coin nord-ouest de l'intérieur. rooms : [pièce, x, z, largeur, profondeur]. doors :
 * [sens du passage, x, z]. furniture : [modèle, x, z, quarts de tour]. bars : [x, z, largeur, profondeur], une grille par case.
 * gates : [x, z, quarts de tour]. spots : [usage, x, z, regard en quarts de tour]. Tout ce qui n'est ni pièce ni porte est un mur.
 */
interface Plan {
  rooms: [CivicRoomId, number, number, number, number][];
  doors: ['x' | 'z', number, number][];
  furniture: [AssetId, number, number, QuarterTurn][];
  bars: [number, number, number, number][];
  gates: [number, number, QuarterTurn][];
  spots: [Use, number, number, number][];
}

const layouts = new Map<CivicId, CivicLayout>();
/**
 * Plan du lieu, en cases de la carte : pur, calculé une fois, à ne pas modifier. Même contrat qu'`interiorOf`, avec en plus :
 * - la porte d'entrée est `CivicDef.door`, pas dans `doors`. Elle reste fermée : on ne sort que par `leaveCivic` ;
 * - une cellule est fermée par des `grille_cellule` (une par case, `cover` `basse` : on voit au travers, on ne passe pas) et une
 *   `porte_grille` ouverte, qu'on traverse. Les deux sont dans `furniture`, dans le rectangle de leur pièce. Leur case est celle
 *   de la grille : la charnière de `porte_grille` va au bord gauche de sa case (ouest à `rot` 0), pas au centre ;
 * - `rot` tourne la face +Z du modèle : 0 vers le sud, 1 l'est, 2 le nord, 3 l'ouest. La place de qui s'en sert reste libre ;
 * - `spots` : tous libres et reliés. Lit de l'infirmerie : un `lit` dans le rectangle de `infirmerie_prison`. Atelier : un
 *   `detenu` dans celui d'`atelier_prison`. `joueur`, `sortie` et `telephone` n'y sont qu'une fois.
 */
export function civicLayout(civicId: CivicId): CivicLayout {
  let layout = layouts.get(civicId);
  if (!layout) layouts.set(civicId, (layout = build(civicId)));
  return layout;
}

function build(civicId: CivicId): CivicLayout {
  const plan = plans[civicId].plan as unknown as Plan, { interior: r } = civicDef(civicId);
  const at = (x: number, z: number): Cell => ({ cx: r.cx + x, cz: r.cz + z });
  const rooms = plan.rooms.map(([room, x, z, w, d]) => ({ room, rect: { ...at(x, z), w, d } }));
  const doors = plan.doors.map(([axis, x, z]) => ({ cell: at(x, z), axis }));
  const walls: Cell[] = [];
  for (let z = r.cz; z < r.cz + r.d; z++) {
    for (let x = r.cx; x < r.cx + r.w; x++) {
      const p = { x, z };
      if (!rooms.some((o) => inRect(p, o.rect)) && !doors.some((o) => o.cell.cx === x && o.cell.cz === z)) walls.push({ cx: x, cz: z });
    }
  }
  const furniture: CivicLayout['furniture'] = [];
  const put = (asset: AssetId, x: number, z: number, rot: QuarterTurn, cover = ASSETS[asset].cover as CoverLevel) => {
    const [w, d] = ASSETS[asset].cells;
    furniture.push({ index: furniture.length, asset, rect: { ...at(x, z), w: rot % 2 ? d : w, d: rot % 2 ? w : d }, rot, cover });
  };
  for (const piece of plan.furniture) put(...piece);
  for (const [x, z, w, d] of plan.bars) {
    for (let i = 0; i < w * d; i++) put('grille_cellule', x + (i % w), z + Math.floor(i / w), d > w ? 1 : 0, 'basse');
  }
  for (const [x, z, rot] of plan.gates) put('porte_grille', x, z, rot);
  const spots = plan.spots.map(([use, x, z, turn]) => ({ use, pos: cellCenter(at(x, z)), heading: (turn * Math.PI) / 2 }));
  return { civicId, rooms, walls, doors, furniture, spots };
}
/** Première place de ce genre. */
export const civicSpot = (civicId: CivicId, use: Use): { pos: Vec2; heading: number } => civicLayout(civicId).spots.find((s) => s.use === use)!;
