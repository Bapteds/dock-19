/**
 * La ville posée : bâtiments et objets de `src/data/ville/`, lus tels quels, avec leurs identifiants et leurs adresses écrits.
 * Propriétaire : dev-monde. Rien ici ne regarde ce qu'il y a autour : ajouter, déplacer ou retirer une chose n'en renomme aucune autre.
 * Règles d'écriture : en tête de chaque fichier. Contrôle : `node tools/check-stability.mjs`.
 */
import { ASSETS, TOWN, type TownBuilding } from '../../data';
import reculs from '../../data/ville/reculs.json';
import type { AssetId, BuildingPlacement, Cell, CellRect, MapObject, QuarterTurn, Vec2 } from '../types';

export function rectOf(asset: AssetId, cx: number, cz: number, rot: QuarterTurn): CellRect {
  const [w, d] = ASSETS[asset].cells;
  return rot % 2 ? { cx, cz, w: d, d: w } : { cx, cz, w, d };
}

const plans = new Map<string, TownBuilding>();
/** Ce qui est écrit d'un bâtiment. Plante s'il n'existe pas : une faute de frappe se voit au démarrage. */
export function planOf(id: string): TownBuilding {
  const plan = plans.get(id);
  if (!plan) throw new Error(`Bâtiment absent de batiments.json : ${id}`);
  return plan;
}
/** Façades reculées depuis la vague 2 : `reculs.json`, lu aussi par la reprise des parties enregistrées. */
const MOVED = new Map<string, readonly number[]>(Object.entries(reculs.list));
for (const id of MOVED.keys()) if (!TOWN.buildings.some((b) => b.id === id) && !TOWN.retiredBuildings.includes(id)) throw new Error(`Bâtiment absent de batiments.json, mais écrit dans reculs.json : ${id}`);
/** Un bâtiment par identifiant, un identifiant par bâtiment : même règle que pour les objets. */
export const BUILDINGS: BuildingPlacement[] = TOWN.buildings.map((b) => {
  if (plans.has(b.id) || TOWN.retiredBuildings.includes(b.id)) throw new Error(`Bâtiment en double ou retiré dans batiments.json : ${b.id}`);
  plans.set(b.id, b);
  const [dx, dz] = MOVED.get(b.id) ?? [0, 0];
  return {
    id: b.id, asset: b.asset, rect: rectOf(b.asset, b.at[0] + dx, b.at[1] + dz, b.rot), rot: b.rot, businessLot: b.lot ?? null, enterable: b.enterable ?? false,
    streetId: b.street, districtId: b.district, wayId: b.way, origin: b.origin ?? false,
  };
});
export const buildingOf = (id: string): BuildingPlacement => {
  const b = BUILDINGS.find((x) => x.id === id);
  if (!b) throw new Error(`Bâtiment absent de batiments.json : ${id}`);
  return b;
};

const used = new Set<string>(TOWN.objects.retired);
export const OBJECTS: MapObject[] = Object.values(TOWN.objects.list).flat().map(([id, asset, cx, cz, rot = 0]) => {
  if (used.has(id)) throw new Error(`Identifiant en double ou retiré dans objets.json : ${id}`);
  used.add(id);
  return { id, asset, rect: rectOf(asset, cx, cz, rot), rot };
});

const FRONT = [{ x: 0, z: 1 }, { x: 1, z: 0 }, { x: 0, z: -1 }, { x: -1, z: 0 }];
/** Porte ou fenêtre écrite d'un bâtiment : case du mur, et point libre devant. Elle suit le bâtiment, quoi qu'il y ait autour. */
export function openingOf({ id, rect: r }: BuildingPlacement, which: 'door' | 'window'): { cell: Cell; outside: Vec2 } {
  const at = planOf(id)[which];
  if (!at) throw new Error(`${which === 'door' ? 'Porte' : 'Fenêtre'} à écrire dans batiments.json : ${id}`);
  const [x, z] = at, side = z === r.d - 1 ? 0 : x === r.w - 1 ? 1 : z === 0 ? 2 : x === 0 ? 3 : -1;
  if (side < 0) throw new Error(`${which === 'door' ? 'Porte' : 'Fenêtre'} hors du mur dans batiments.json : ${id}`);
  const cell = { cx: r.cx + x, cz: r.cz + z }, f = FRONT[side];
  return { cell, outside: { x: cell.cx + f.x + 0.5, z: cell.cz + f.z + 0.5 } };
}
