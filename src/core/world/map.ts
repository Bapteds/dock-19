/**
 * La Banlieue, 94 × 90 cases : le coin (0, 0) de la ville, repris tel quel par `city.ts`. Propriétaire : dev-monde.
 * Bâtiments et mobilier sont dans `src/data/ville/`, rues et trottoirs dans `roads.ts` ; ici, ses postes, l'épicerie et la planque.
 * Emprises tirées de `src/data/assets.json`, plan expliqué dans docs/ASSETS.md.
 *
 *   x : 0-40 parcelles | 40-42 trottoir | 42-52 chaussée | 52-54 trottoir | 54-94 parcelles | 94 avenue Centrale
 *   z : 0-12 parcelles A | 12-26 rue des Acacias | 26-38 B | 38-52 rue du Moulin | 52-64 C | 64-78 rue de la Gare | 78-90 D
 */
import type { Cell, CellRect, HeistDef, HideoutDef, StreetDef, StreetId, Vec2 } from '../types';
import type { NewStreetId } from './plan';
import { buildingOf } from './town';

/** Rues de la V1. */
export type V1StreetId = Exclude<StreetId, NewStreetId>;
export const V1_STREETS: readonly V1StreetId[] = ['rue_acacias', 'rue_moulin', 'rue_gare'];

const W = 94;
/** Premier z de chaque rue : trottoir 2, chaussée 10, trottoir 2. */
const STREET_Z: Record<V1StreetId, number> = { rue_acacias: 12, rue_moulin: 38, rue_gare: 64 };

type Spot = readonly [x: number, dz: number];
interface StreetPlan {
  /** Coin et profondeur de la zone à tenir : la chaussée, ses deux trottoirs et ce qui les borde. */
  capture: readonly [x: number, dz: number, d: number];
  /** Le premier poste est celui du chef, sinon du garde principal. */
  enemies: readonly Spot[];
  reinforcements: readonly Spot[];
  civilians: readonly Spot[];
  patrol: readonly Spot[];
  containers: readonly Spot[];
}
/** Personne ne se poste sur la chaussée : trottoirs (0, 1, 12, 13), cours et passages. */
const PLANS: Record<V1StreetId, StreetPlan> = {
  rue_acacias: {
    capture: [60, 0, 14],
    enemies: [[72, 14], [61, 12], [69, 12], [76, 1], [73, 12], [80, 12], [84, 1], [88, 1]],
    reinforcements: [[92, 1], [92, 12], [90, 1], [90, 12]],
    civilians: [[22, 1], [36, 12], [57, 12], [78, 1], [28, 15]],
    patrol: [[56, 1], [70, 12], [86, 12], [70, 1]],
    containers: [[68, -8], [80, 20], [90, 13], [58, 0]],
  },
  rue_moulin: {
    capture: [70, 0, 14],
    enemies: [[61, 1], [75, 1], [73, 1], [71, 12], [79, 12], [83, 12], [78, -5], [88, 1]],
    reinforcements: [[92, 1], [90, 12], [80, -11], [83, 16]],
    civilians: [[25, 1], [36, 12], [57, 12], [77, 1], [20, 12]],
    patrol: [[56, 1], [68, 12], [86, 12], [72, -3]],
    containers: [[73, -9], [69, 20], [90, 13], [55, -4]],
  },
  rue_gare: {
    capture: [74, 0, 16],
    enemies: [[80, 12], [64, 1], [70, 12], [77, 1], [75, 12], [84, 12], [70, 1], [88, 1]],
    // La dernière vague peut prendre l'équipe à revers par le carrefour.
    reinforcements: [[92, 1], [92, 12], [52, -8], [52, 22]],
    civilians: [[22, 1], [36, 12], [57, 12], [71, 1], [27, 12]],
    patrol: [[58, 1], [71, 12], [87, 12], [69, -3]],
    containers: [[80, -11], [75, 22], [90, 13], [68, 15]],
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
    captureZone: { cx: plan.capture[0], cz: z + plan.capture[1], w: 10, d: plan.capture[2] },
    enemySpawns: plan.enemies.map(at),
    reinforcementSpawns: plan.reinforcements.map(at),
    // Au bout de l'avenue nord-sud : on les voit venir avant qu'ils coupent la route de la sortie.
    policeSpawns: ([[41, -9], [52, -9], [41, 23], [52, 23]] as const).map(at),
    policeCarSlots: [
      { rect: { cx: 43, cz: z + 4, w: 5, d: 2 }, rot: 3 },
      { rect: { cx: 47, cz: z + 8, w: 5, d: 2 }, rot: 1 },
    ],
    roadblockSlots: [
      { rect: { cx: 38, cz: z + 3, w: 1, d: 3 }, rot: 3 },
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
const ROAD_END = STREET_Z.rue_acacias + 12;

export interface Suburb {
  /** Cases de mur ouvertes : portes de l'épicerie et de la planque. */
  openings: CellRect[];
  streets: Record<V1StreetId, StreetDef>;
  heist: HeistDef; hideout: HideoutDef;
}
export const BANLIEUE: Suburb = {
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
    vehicleSpawn: { pos: { x: 7, z: STREET_Z.rue_acacias + 9.5 }, heading: Math.PI / 2 },
  },
};
