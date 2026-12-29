/**
 * Maisons cambriolables, biens à vendre et services de la carte. Propriétaire : dev-monde.
 * Listes fixes : les identifiants sont dans les sauvegardes. On en ajoute à la fin, on n'en retire ni n'en déplace jamais.
 * Portes, fenêtres et adresses viennent du bâtiment (`src/data/ville/batiments.json`).
 */
import type {
  BuildingPlacement, CellRect, FenceId, HomeDef, HomeLevel, MapDef, PropertyDef, PropertyKind, ServiceDef, ServiceKind,
  Vec2,
} from '../types';
import { ESTATE } from '../../data';
import { facing, frontPoint, headingTo } from '../query';
import { QUARTER_BUILDINGS, TRIAL } from './quarters';
import { BUILDINGS, buildingOf, openingOf } from './town';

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
const PROPERTIES: readonly [id: string, kind: PropertyKind, buildingId: string, name: string][] = [
  ['bien_01', 'studio', 'a_immeuble_1', 'Studio des Acacias'], ['bien_02', 'studio', 'd_immeuble_1', 'Studio de la Gare'],
  ['bien_03', 'studio', 'b_immeuble_2', 'Studio du Moulin'], ['bien_04', 'studio', 'd_immeuble_3', 'Studio sur cour'],
  ['bien_05', 'appartement', 'a_immeuble_2', 'Appartement des Acacias'], ['bien_06', 'appartement', 'c_immeuble_1', 'Appartement du Moulin'],
  ['bien_07', 'appartement', 'd_immeuble_2', 'Appartement de la Gare'], ['bien_08', 'appartement', 'facade_0', 'Appartement du Boulevard'],
  ['bien_09', 'appartement', 'tour_a_2', 'Appartement de la Tour'],
  ['bien_10', 'maison', 'a_maison_2', 'Maison des Acacias'], ['bien_11', 'maison', 'c_maison_2', 'Maison de la Gare'],
  ['bien_12', 'maison', 'c_maison_4', 'Maison du bout de la rue'], ['bien_13', 'maison', 'd_maison_2', 'Maison aux volets clos'],
  ['bien_14', 'local', 'bureau_port_7', 'Ancienne capitainerie'], ['bien_15', 'local', 'facade_7', 'Boutique du Boulevard'],
  ['bien_16', 'local', 'facade_15', 'Boutique du Marché'],
  ['bien_17', 'entrepot', 'hangar_5', 'Hangar des Docks'], ['bien_18', 'entrepot', 'hangar_6', "Hangar de l'Est"],
  ['bien_19', 'villa', 'facade_2', 'Villa Lumière'], ['bien_20', 'villa', 'facade_11', "Villa de l'Avenue"],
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
  ['receleur_terrasses', 'receleur', 'terrasses_bloc_commerce_1', 4, 'bricoleur'],
  ['receleur_vieille', 'receleur', 'vieille_bloc_ville_50', 3, 'antiquaire'],
  ['receleur_peripherie', 'receleur', 'peripherie_bloc_commerce_1', 4, 'garagiste'],
];

/** De la vieille ville ou d'un quartier neuf. */
const anyBuilding = (id: string): BuildingPlacement => QUARTER_BUILDINGS.find((b) => b.id === id) ?? buildingOf(id);
/** Faux seulement pour un bâtiment d'un quartier que la ville d'un outil n'a pas. Dans le jeu, un absent est refusé par `buildingOf`. */
const isHere = ({ buildingId: id }: { buildingId: string }): boolean => !TRIAL || [...QUARTER_BUILDINGS, ...BUILDINGS].some((b) => b.id === id);

/** Point à `ahead` mètres de la façade, décalé de `aside` le long d'elle. Même règle que `frontPoint` (`city.ts`). */
function front(b: BuildingPlacement, ahead: number, aside = 0): Vec2 {
  return frontPoint(b, ahead, aside);
}

/** Les 20 biens, puis ceux de `estate.json` : les appartements d'immeuble (`flats`), puis les bâtiments des quartiers neufs (`buildings`). Celui dont la porte n'est pas dans `doors` est ignoré : `check-immeuble` le dit. */
function deeds(map: MapDef): { id: string; kind: PropertyKind; b: BuildingPlacement; name: string; door: Vec2; homeId?: string }[] {
  const plain = PROPERTIES.map(([id, kind, buildingId, name]) => { const b = buildingOf(buildingId); return { id, kind, b, name, door: openingOf(b, 'door').outside }; });
  const whole = ESTATE.buildings.filter(isHere).map(({ id, kind, buildingId, name }) => { const b = anyBuilding(buildingId); return { id, kind, b, name, door: frontPoint(b, 1) }; });
  return [...plain, ...ESTATE.flats.flatMap(({ id, kind, homeId, name }) => {
    const [towerId, floor, letter] = homeId.split('/'), tower = map.towers.find((t) => t.id === towerId), b = map.buildings.find((o) => o.id === towerId);
    return tower?.doors?.includes(`${floor}/${letter}`) && b ? [{ id, kind, b, name, door: { ...tower.door }, homeId }] : [];
  }), ...whole];
}

export function buildEstate(map: MapDef): Pick<MapDef, 'homes' | 'properties' | 'services'> {
  const homes: HomeDef[] = [];
  for (const [kind, levels] of Object.entries(HOMES) as [HomeDef['kind'], Record<HomeLevel, readonly string[]>][]) {
    for (const [level, ids] of Object.entries(levels) as [HomeLevel, readonly string[]][]) {
      for (const id of ids) {
        const b = buildingOf(id), door = openingOf(b, 'door'), window = openingOf(b, 'window');
        const interior: CellRect = { cx: b.rect.cx + 1, cz: b.rect.cz + 1, w: b.rect.w - 2, d: b.rect.d - 2 };
        homes.push({
          id, kind, level, streetId: b.streetId, interior,
          door: door.cell, doorOutside: door.outside, window: window.cell, windowOutside: window.outside,
        });
      }
    }
  }

  const properties = deeds(map).map(({ id, kind, b, name, door, homeId }): PropertyDef => {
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
    const inOldTown = b.origin !== false || !QUARTER_BUILDINGS.includes(b);
    const x0 = Math.max(inOldTown ? 0 : map.x0, Math.floor(Math.min(door.x, spawn.x)) - 3), z0 = Math.max(inOldTown ? 0 : map.z0, Math.floor(Math.min(door.z, spawn.z)) - 3);
    const x1 = Math.min(map.x0 + map.width, Math.floor(Math.max(door.x, spawn.x)) + 4), z1 = Math.min(map.z0 + map.depth, Math.floor(Math.max(door.z, spawn.z)) + 4);
    return {
      id, kind, buildingId: b.id, ...(homeId === undefined ? {} : { homeId }), streetId: b.streetId, name, door,
      sign: { pos: front(b, 0.6, 2.5), heading: headingTo({ x: 0, z: 0 }, facing(b)) },
      homeZone: { cx: x0, cz: z0, w: x1 - x0, d: z1 - z0 }, vehicleSpawn: { pos: spawn, heading },
      // Remplies par `city.ts`, une fois toutes les portes connues.
      garageSlots: [],
    };
  });

  const services = SERVICES.filter(([, , buildingId]) => isHere({ buildingId })).map(([id, kind, buildingId, aside, fenceId]): ServiceDef => {
    const b = anyBuilding(buildingId), pos = front(b, 0.5, aside);
    return { id, kind, buildingId, fenceId, streetId: b.streetId, pos, heading: headingTo({ x: 0, z: 0 }, facing(b)) };
  });
  return { homes, properties, services };
}
