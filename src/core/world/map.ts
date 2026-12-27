/**
 * La Banlieue, 94 × 90 cases : le coin (0, 0) de la ville, repris tel quel par `city.ts`. Propriétaire : dev-monde.
 * Bâtiments et mobilier sont dans `src/data/ville/` ; ici, ses dalles, ses postes, l'épicerie et la planque.
 * Emprises tirées de `src/data/assets.json`, plan expliqué dans docs/ASSETS.md.
 *
 *   x : 0-40 parcelles | 40-43 trottoir | 43-51 route | 51-54 trottoir | 54-94 parcelles
 *   z : 0-12 parcelles A | 12-26 rue des Acacias | 26-38 B | 38-52 rue du Moulin | 52-64 C | 64-78 rue de la Gare | 78-90 D
 */
import type { AssetId, Cell, CellRect, GroundKind, HeistDef, HideoutDef, MapObject, QuarterTurn, StreetDef, StreetId, Vec2 } from '../types';
import type { NewStreetId } from './plan';
import { buildingOf, rectOf } from './town';

/** Rues de la V1. */
export type V1StreetId = Exclude<StreetId, NewStreetId>;
export const V1_STREETS: readonly V1StreetId[] = ['rue_acacias', 'rue_moulin', 'rue_gare'];

const W = 94;
const D = 90;
/** Premier z de chaque rue : trottoir 3, route 8, trottoir 3. */
const STREET_Z: Record<V1StreetId, number> = { rue_acacias: 12, rue_moulin: 38, rue_gare: 64 };

const tiles: MapObject[] = [];
function tile(asset: AssetId, cx: number, cz: number, rot: QuarterTurn): void {
  tiles.push({ id: `dalle_${tiles.length}`, asset, rect: rectOf(asset, cx, cz, rot), rot });
}
for (const z of Object.values(STREET_Z)) {
  for (const start of [0, 54]) {
    for (let x = start; x < start + 40; x += 4) {
      tile('trottoir', x, z, 0);
      tile('route_droite', x, z + 3, 0);
      tile('trottoir', x, z + 11, 2);
    }
  }
  tile('route_passage', 40, z + 3, 0);
  tile('route_passage', 51, z + 3, 0);
  tile('route_croisement', 43, z + 3, 0);
  tile('route_passage', 43, z, 1);
  tile('route_passage', 43, z + 11, 1);
  tile('trottoir_coin', 40, z, 0);
  tile('trottoir_coin', 51, z, 3);
  tile('trottoir_coin', 51, z + 11, 2);
  tile('trottoir_coin', 40, z + 11, 1);
}
for (const start of [0, 26, 52, 78]) {
  for (let z = start; z < start + 12; z += 4) {
    tile('trottoir', 40, z, 1);
    tile('route_droite', 43, z, 1);
    tile('trottoir', 51, z, 3);
  }
}

const ground = new Array<GroundKind>(W * D).fill('cour');
for (const { asset, rect: r } of tiles) {
  for (let z = r.cz; z < r.cz + r.d; z++) for (let x = r.cx; x < r.cx + r.w; x++) ground[z * W + x] = asset.startsWith('trottoir') ? 'trottoir' : 'route';
}

type Spot = readonly [x: number, dz: number];
interface StreetPlan {
  /** Premier x de la zone à tenir. */
  captureX: number;
  /** Le premier poste est celui du chef, sinon du garde principal. */
  enemies: readonly Spot[];
  reinforcements: readonly Spot[];
  civilians: readonly Spot[];
  patrol: readonly Spot[];
  containers: readonly Spot[];
}
const PLANS: Record<V1StreetId, StreetPlan> = {
  rue_acacias: {
    captureX: 66,
    enemies: [[72, 5], [61, 11], [69, 8], [76, 1], [74, 11], [79, 7], [84, 5], [88, 2]],
    reinforcements: [[92, 5], [92, 8], [92, 1], [92, 12]],
    civilians: [[22, 1], [36, 11], [57, 12], [78, 1], [30, 14]],
    patrol: [[56, 6], [70, 11], [86, 6], [70, 2]],
    containers: [[68, -8], [79, 15], [90, 13], [58, 0]],
  },
  rue_moulin: {
    captureX: 70,
    enemies: [[61, 1], [76, 6], [73, 1], [71, 12], [79, 6], [83, 10], [78, -5], [88, 2]],
    reinforcements: [[92, 5], [92, 8], [80, -11], [83, 16]],
    civilians: [[25, 1], [36, 11], [57, 12], [77, 1], [20, 11]],
    patrol: [[56, 7], [68, 7], [86, 6], [72, -3]],
    containers: [[73, -9], [69, 20], [90, 13], [55, -4]],
  },
  rue_gare: {
    captureX: 74,
    enemies: [[80, 6], [64, 5], [70, 7], [76, 7], [75, 11], [84, 7], [70, 1], [88, 2]],
    // La dernière vague peut prendre l'équipe à revers par le carrefour.
    reinforcements: [[92, 5], [92, 8], [46, -11], [48, 24]],
    civilians: [[22, 1], [36, 11], [57, 11], [71, 1], [27, 11]],
    patrol: [[58, 7], [71, 9], [87, 7], [69, -3]],
    containers: [[80, -11], [75, 24], [90, 13], [69, 15]],
  },
};

function street(id: V1StreetId): StreetDef {
  const z = STREET_Z[id];
  const plan = PLANS[id];
  const at = ([x, dz]: Spot): Vec2 => ({ x: x + 0.5, z: z + dz + 0.5 });
  return {
    id, districtId: 'banlieue', band: { cx: 0, cz: z, w: W, d: 14 },
    // Une rangée de parcelles de chaque côté, pour contourner par les passages et les cours.
    area: { cx: 0, cz: z - 12, w: W, d: 38 },
    playerSpawn: { cx: 1, cz: z + 4, w: 4, d: 6 },
    exitZone: { cx: 0, cz: z, w: 5, d: 14 },
    captureZone: { cx: plan.captureX, cz: z + 3, w: 10, d: 8 },
    enemySpawns: plan.enemies.map(at),
    reinforcementSpawns: plan.reinforcements.map(at),
    // Au bout de l'avenue nord-sud : on les voit venir avant qu'ils coupent la route de la sortie.
    policeSpawns: ([[45, -11], [48, -11], [45, 24], [48, 24]] as const).map(at),
    policeCarSlots: [
      { rect: { cx: 41, cz: z + 4, w: 5, d: 2 }, rot: 3 },
      { rect: { cx: 48, cz: z + 8, w: 5, d: 2 }, rot: 1 },
    ],
    roadblockSlots: [
      { rect: { cx: 38, cz: z + 4, w: 1, d: 3 }, rot: 3 },
      { rect: { cx: 38, cz: z + 8, w: 1, d: 3 }, rot: 3 },
    ],
    civilianSpawns: plan.civilians.map(at),
    patrol: plan.patrol.map(at),
    containerSpots: plan.containers.map(([x, dz]) => ({ cx: x, cz: z + dz })),
  };
}

/** L'épicerie et la planque se comptent depuis leur bâtiment : il les emporte s'il recule. */
const SHOP = buildingOf('epicerie').rect, BASE = buildingOf('planque').rect;
const inShop = (x: number, z: number): Cell => ({ cx: SHOP.cx + x, cz: SHOP.cz + z });
const inBase = (cx: number, cz: number, w: number, d: number): CellRect => ({ cx: BASE.cx + cx, cz: BASE.cz + cz, w, d });
const DOORS: Cell[] = [inShop(5, 9), inShop(6, 9), inShop(9, 0)];
/** Bord sud de la chaussée des Acacias : la zone de repli va jusque-là, où que soit la planque. */
const ROAD_END = STREET_Z.rue_acacias + 11;

export interface Suburb {
  width: number; depth: number;
  ground: GroundKind[];
  tiles: MapObject[];
  /** Cases de mur ouvertes : portes de l'épicerie et de la planque. */
  openings: CellRect[];
  streets: Record<V1StreetId, StreetDef>;
  heist: HeistDef; hideout: HideoutDef;
}
export const BANLIEUE: Suburb = {
  width: W, depth: D, ground, tiles,
  openings: [...DOORS.map((c) => ({ ...c, w: 1, d: 1 })), inBase(6, 11, 4, 1)],
  streets: { rue_acacias: street('rue_acacias'), rue_moulin: street('rue_moulin'), rue_gare: street('rue_gare') },
  heist: {
    buildingId: 'epicerie', streetId: 'rue_moulin',
    interior: { ...inShop(1, 1), w: 10, d: 8 }, doors: DOORS,
    registerCell: inShop(8, 5), safeCell: inShop(1, 1), clerkPos: { x: SHOP.cx + 8.5, z: SHOP.cz + 4.5 },
  },
  hideout: {
    buildingId: 'planque', streetId: 'rue_acacias',
    // Planque, trottoir et chaussée : une voiture rentre depuis les deux files. Les missions du menu ont leur `exitZone`.
    entrance: inBase(4, 12, 8, 4), homeZone: inBase(1, 1, 14, ROAD_END - BASE.cz - 1),
    interior: inBase(1, 1, 14, 10),
    rooms: {
      dortoir: inBase(1, 1, 4, 10),
      atelier: inBase(6, 1, 4, 6),
      infirmerie: inBase(11, 1, 4, 10),
      armurerie: inBase(6, 7, 2, 3),
      bureau: inBase(8, 7, 2, 3),
    },
    idleSpots: [
      { pos: { x: 6.5, z: 9.5 }, heading: 0.6 }, { pos: { x: 9.5, z: 9.5 }, heading: -0.6 },
      { pos: { x: 8, z: 8.2 }, heading: 0 }, { pos: { x: 8, z: 13.6 }, heading: 0.2 },
      { pos: { x: 11.5, z: 13.5 }, heading: -0.4 }, { pos: { x: 3.5, z: 13.2 }, heading: 0.2 },
    ].map(({ pos, heading }) => ({ pos: { x: BASE.cx + pos.x, z: BASE.cz + pos.z }, heading })),
    // Les deux du cadre jaune, sous le toit, puis l'allée à droite de la planque, avant le premier pavillon.
    garageSlots: [[6.85, 4.65], [9.15, 4.65], [17.5, 3], [17.5, 8.2]].map(([x, z]) => ({ pos: { x: BASE.cx + x, z: BASE.cz + z }, heading: 0 })),
    vehicleSpawn: { pos: { x: 7, z: 20 }, heading: Math.PI / 2 },
  },
};
