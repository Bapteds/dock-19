/**
 * Maisons cambriolables, biens à vendre et services de la carte. Propriétaire : dev-monde.
 * Listes fixes : les identifiants sont dans les sauvegardes. On en ajoute à la fin, on n'en retire ni n'en déplace jamais,
 * et on ne change pas non plus l'ordre de `FACADES` (`decor.ts`), dont dépendent les noms `facade_<n>`.
 */
import type {
  BuildingPlacement, Cell, CellRect, FenceId, HomeDef, HomeLevel, MapDef, PropertyDef, PropertyKind, ServiceDef, ServiceKind,
  Vec2,
} from '../types';
import { headingTo, streetAt } from '../query';

/** 40 bâtiments. Logements du quartier modeste au plus riche, puis boutiques du Centre. */
const HOMES: Record<HomeDef['kind'], Record<HomeLevel, readonly string[]>> = {
  logement: {
    modeste: ['a_maison_1', 'c_maison_1', 'c_maison_2', 'd_maison_1', 'd_maison_3', 'a_immeuble_1', 'd_immeuble_1', 'd_immeuble_3'],
    moyen: [
      'a_maison_2', 'b_maison_1', 'c_maison_3', 'c_maison_4', 'd_maison_2', 'a_immeuble_2', 'b_immeuble_1', 'b_immeuble_2',
      'c_immeuble_1', 'd_immeuble_2',
    ],
    aise: ['facade_0', 'facade_1'],
    luxe: ['tour_a_0', 'tour_b_1', 'tour_a_2'],
  },
  commerce: {
    modeste: ['facade_4', 'facade_14', 'facade_21'],
    moyen: ['facade_3', 'facade_5', 'facade_6', 'facade_9', 'facade_15', 'facade_17', 'facade_18'],
    aise: ['facade_8', 'facade_10', 'facade_13', 'facade_19', 'facade_20'],
    luxe: ['facade_12', 'facade_16'],
  },
};

/** 20 biens. Un studio ou un appartement partage un immeuble ; une maison ou un local achetés ne se cambriolent plus. */
const PROPERTIES: readonly [kind: PropertyKind, buildingId: string, name: string][] = [
  ['studio', 'a_immeuble_1', 'Studio des Acacias'], ['studio', 'd_immeuble_1', 'Studio de la Gare'],
  ['studio', 'b_immeuble_2', 'Studio du Moulin'], ['studio', 'd_immeuble_3', 'Studio sur cour'],
  ['appartement', 'a_immeuble_2', 'Appartement des Acacias'], ['appartement', 'c_immeuble_1', 'Appartement du Moulin'],
  ['appartement', 'd_immeuble_2', 'Appartement de la Gare'], ['appartement', 'facade_0', 'Appartement du Boulevard'],
  ['appartement', 'tour_a_2', 'Appartement de la Tour'],
  ['maison', 'a_maison_2', 'Maison des Acacias'], ['maison', 'c_maison_2', 'Maison de la Gare'],
  ['maison', 'c_maison_4', 'Maison du bout de la rue'], ['maison', 'd_maison_2', 'Maison aux volets clos'],
  ['local', 'bureau_port_7', 'Ancienne capitainerie'], ['local', 'facade_7', 'Boutique du Boulevard'],
  ['local', 'facade_15', 'Boutique du Marché'],
  ['entrepot', 'hangar_5', 'Hangar des Docks'], ['entrepot', 'hangar_6', "Hangar de l'Est"],
  ['villa', 'facade_2', 'Villa Lumière'], ['villa', 'facade_11', "Villa de l'Avenue"],
];

/** `aside` : décalage le long de la façade, pour laisser la porte du bâtiment à ses habitants. */
const SERVICES: readonly [id: string, kind: ServiceKind, buildingId: string, aside: number, fenceId: FenceId | null][] = [
  ['receleur_banlieue', 'receleur', 'b_immeuble_2', 4, 'brocanteur'],
  ['receleur_port', 'receleur', 'hangar_6', 6, 'marin'],
  ['receleur_centre', 'receleur', 'facade_16', 3, 'galeriste'],
  ['boutique_banlieue', 'boutique', 'c_immeuble_1', 4, null],
  ['boutique_centre', 'boutique', 'facade_12', 3, null],
  ['concessionnaire', 'concessionnaire', 'facade_19', 3, null],
  ['avocat', 'avocat', 'tour_b_1', 0, null],
  ['hopital', 'hopital', 'd_immeuble_2', 5, null],
];

/** Porte du modèle loin du milieu de la façade : décalage de la case, vers la droite de qui la regarde. L'avocat a la vitrine du milieu. */
const DOOR_ASIDE: Record<string, number> = { tour_b_1: 5 };

const FRONT = [{ x: 0, z: 1 }, { x: 1, z: 0 }, { x: 0, z: -1 }, { x: -1, z: 0 }];

/** Point à `ahead` mètres de la façade, décalé de `aside` le long d'elle. Même règle que `frontPoint` (`city.ts`). */
function front(b: BuildingPlacement, ahead: number, aside = 0): Vec2 {
  const f = FRONT[b.rot], { cx, cz, w, d } = b.rect;
  return { x: cx + w / 2 + f.x * (w / 2 + ahead) + f.z * aside, z: cz + d / 2 + f.z * (d / 2 + ahead) - f.x * aside };
}

/** Bâtiments à acheter comme villas : leur propre modèle, de même emprise que l'immeuble du Centre qu'il remplace. */
const VILLAS = PROPERTIES.filter(([kind]) => kind === 'villa').map(([, id]) => id);

/** Donne aussi leur modèle aux villas : `asset` change, jamais l'ordre ni la place des bâtiments. */
export function buildEstate(map: MapDef): Pick<MapDef, 'homes' | 'properties' | 'services'> {
  const byId = new Map(map.buildings.map((b) => [b.id, b]));
  for (const id of VILLAS) byId.get(id)!.asset = 'villa';
  const get = (id: string): BuildingPlacement => {
    const b = byId.get(id);
    if (!b) throw new Error(`Bâtiment absent de la carte : ${id}`);
    return b;
  };
  const isFree = (x: number, z: number) => x >= 0 && z >= 0 && x < map.width && z < map.depth && map.cells[z * map.width + x] === 'libre';

  /** Case du mur percée de ce côté, la plus proche du milieu dont le dehors et l'intérieur se rejoignent. */
  const opening = ({ rect: r }: BuildingPlacement, side: number, aside = 0): { cell: Cell; outside: Vec2 } | null => {
    const f = FRONT[side], length = f.x ? r.d : r.w, middle = (length - 1) / 2 + aside;
    const order = [...Array(length - 2).keys()].map((i) => i + 1).sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle));
    for (const i of order) {
      const cell = f.x ? { cx: f.x > 0 ? r.cx + r.w - 1 : r.cx, cz: r.cz + i } : { cx: r.cx + i, cz: f.z > 0 ? r.cz + r.d - 1 : r.cz };
      if (isFree(cell.cx + f.x, cell.cz + f.z)) return { cell, outside: { x: cell.cx + f.x + 0.5, z: cell.cz + f.z + 0.5 } };
    }
    return null;
  };

  const homes: HomeDef[] = [];
  for (const [kind, levels] of Object.entries(HOMES) as [HomeDef['kind'], Record<HomeLevel, readonly string[]>][]) {
    for (const [level, ids] of Object.entries(levels) as [HomeLevel, readonly string[]][]) {
      for (const id of ids) {
        const b = get(id);
        const door = opening(b, b.rot, DOOR_ASIDE[id]);
        // Fenêtre : derrière si possible, sinon sur un côté.
        const window = [2, 1, 3].map((turn) => opening(b, (b.rot + turn) % 4)).find((o) => o !== null);
        if (!door || !window) throw new Error(`Maison sans porte ou sans fenêtre : ${id}`);
        const interior: CellRect = { cx: b.rect.cx + 1, cz: b.rect.cz + 1, w: b.rect.w - 2, d: b.rect.d - 2 };
        homes.push({
          id, kind, level, streetId: streetAt(map, door.outside), interior,
          door: door.cell, doorOutside: door.outside, window: window.cell, windowOutside: window.outside,
        });
      }
    }
  }

  const properties = PROPERTIES.map(([kind, buildingId, name], i): PropertyDef => {
    const b = get(buildingId);
    // Au milieu de la façade, ou à côté si un arbre ou une voiture gêne.
    const door = opening(b, b.rot)?.outside ?? front(b, 0.5);
    // Voiture : sur la voie la plus proche, nez dans son sens.
    let spawn = door, heading = 0, gap = Infinity;
    for (const lane of map.roads.lanes) {
      if (lane.junction !== null) continue;
      for (let k = 1; k < lane.points.length; k++) {
        const a = lane.points[k - 1], c = lane.points[k], dx = c.x - a.x, dz = c.z - a.z;
        const t = Math.max(0, Math.min(1, ((door.x - a.x) * dx + (door.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
        const p = { x: a.x + dx * t, z: a.z + dz * t }, d = Math.hypot(p.x - door.x, p.z - door.z);
        if (d < gap) { gap = d; spawn = p; heading = headingTo(a, c); }
      }
    }
    // Zone de retour : de la porte jusqu'à la voiture, trois cases de marge.
    const x0 = Math.max(0, Math.floor(Math.min(door.x, spawn.x)) - 3), z0 = Math.max(0, Math.floor(Math.min(door.z, spawn.z)) - 3);
    const x1 = Math.min(map.width, Math.floor(Math.max(door.x, spawn.x)) + 4), z1 = Math.min(map.depth, Math.floor(Math.max(door.z, spawn.z)) + 4);
    return {
      id: `bien_${String(i + 1).padStart(2, '0')}`, kind, buildingId, streetId: streetAt(map, door), name, door,
      sign: { pos: front(b, 0.6, 2.5), heading: headingTo({ x: 0, z: 0 }, FRONT[b.rot]) },
      homeZone: { cx: x0, cz: z0, w: x1 - x0, d: z1 - z0 }, vehicleSpawn: { pos: spawn, heading },
      // Remplies par `city.ts`, une fois toutes les portes connues.
      garageSlots: [],
    };
  });

  const services = SERVICES.map(([id, kind, buildingId, aside, fenceId]): ServiceDef => {
    const b = get(buildingId), pos = front(b, 0.5, aside);
    return { id, kind, fenceId, streetId: streetAt(map, pos), pos, heading: headingTo({ x: 0, z: 0 }, FRONT[b.rot]) };
  });
  return { homes, properties, services };
}
