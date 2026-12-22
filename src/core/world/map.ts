/**
 * Plan de la Banlieue, 94 × 90 cases. Propriétaire : dev-monde.
 * Emprises tirées de `src/data/assets.json`, plan expliqué dans docs/ASSETS.md.
 *
 *   x : 0-40 parcelles | 40-43 trottoir | 43-51 route | 51-54 trottoir | 54-94 parcelles
 *   z : 0-12 parcelles A | 12-26 rue des Acacias | 26-38 B | 38-52 rue du Moulin | 52-64 C | 64-78 rue de la Gare | 78-90 D
 */
import { ASSETS } from '../../data';
import type {
  AssetId, BuildingPlacement, Cell, CellKind, CellRect, GroundKind, MapDef, MapObject, QuarterTurn,
  StreetDef, StreetId, Vec2,
} from '../types';
import { DISTRICT_PLAN, STREET_PLAN, type NewStreetId } from './plan';

/** Rues de la V1, les seules construites sur cette carte. */
type V1StreetId = Exclude<StreetId, NewStreetId>;
const V1_STREETS: readonly V1StreetId[] = ['rue_acacias', 'rue_moulin', 'rue_gare'];

const W = 94;
const D = 90;
/** Premier z de chaque rue : trottoir 3, route 8, trottoir 3. */
const STREET_Z: Record<V1StreetId, number> = { rue_acacias: 12, rue_moulin: 38, rue_gare: 64 };

function rectOf(asset: AssetId, cx: number, cz: number, rot: QuarterTurn): CellRect {
  const [w, d] = ASSETS[asset].cells;
  return rot % 2 ? { cx, cz, w: d, d: w } : { cx, cz, w, d };
}

const buildings: BuildingPlacement[] = [];
function building(
  id: string, asset: AssetId, cx: number, cz: number, rot: QuarterTurn,
  extra: { businessLot?: StreetId; enterable?: boolean } = {},
): void {
  buildings.push({
    id, asset, rect: rectOf(asset, cx, cz, rot), rot,
    businessLot: extra.businessLot ?? null, enterable: extra.enterable ?? false,
  });
}
// Rangée A, façades vers la rue des Acacias.
building('planque', 'planque', 0, 0, 0, { enterable: true });
building('a_maison_1', 'maison_a', 19, 4, 0);
building('a_maison_2', 'maison_b', 29, 4, 0);
building('a_immeuble_1', 'immeuble_a', 54, 0, 0);
building('lot_acacias', 'local_vide', 69, 2, 0, { businessLot: 'rue_acacias' });
building('a_immeuble_2', 'immeuble_a', 82, 0, 0);
// Rangée B, façades vers la rue du Moulin.
building('b_immeuble_1', 'immeuble_b', 0, 26, 0);
building('lot_moulin', 'local_vide', 17, 28, 0, { businessLot: 'rue_moulin' });
building('b_maison_1', 'maison_b', 30, 30, 0);
building('epicerie', 'epicerie', 57, 28, 0, { enterable: true });
building('b_immeuble_2', 'immeuble_a', 82, 26, 0);
// Rangée C, façades vers la rue de la Gare.
building('c_maison_1', 'maison_a', 1, 56, 0);
building('c_maison_2', 'maison_a', 12, 56, 0);
building('c_maison_3', 'maison_b', 23, 56, 0);
building('c_immeuble_1', 'immeuble_b', 54, 52, 0);
building('lot_gare', 'local_vide', 70, 54, 0, { businessLot: 'rue_gare' });
building('c_maison_4', 'maison_b', 84, 56, 0);
// Rangée D, façades vers la rue de la Gare (demi-tour).
building('d_immeuble_1', 'immeuble_a', 0, 78, 2);
building('d_maison_1', 'maison_a', 15, 78, 2);
building('d_maison_2', 'maison_b', 26, 78, 2);
building('d_immeuble_2', 'immeuble_b', 54, 78, 2);
building('d_maison_3', 'maison_a', 71, 78, 2);
building('d_immeuble_3', 'immeuble_a', 82, 78, 2);

const objects: MapObject[] = [];
let count = 0;
function object(asset: AssetId, cx: number, cz: number, rot: QuarterTurn = 0): void {
  objects.push({ id: `${asset}_${++count}`, asset, rect: rectOf(asset, cx, cz, rot), rot });
}
for (const z of Object.values(STREET_Z)) {
  for (const x of [6, 20, 34, 58, 72, 86]) {
    object('lampadaire', x, z + 2, 0);
    object('lampadaire', x + 6, z + 11, 2);
  }
  object('distributeur', 53, z);
}
type Placed = readonly [asset: AssetId, x: number, z: number, rot?: QuarterTurn];
/**
 * Mobilier de chaque rue, z compté depuis son bord nord (0-2 trottoir, 3-10 route, 11-13 trottoir).
 * On roule à droite : vers -X (rot 3) sur la file nord, vers +X (rot 1) sur la file sud.
 */
const FURNITURE: Record<V1StreetId, readonly Placed[]> = {
  // Pavillons : beaucoup de couvertures basses, on avance de voiture en muret. Contournement par les jardins.
  rue_acacias: [
    ['voiture_a', 10, 3, 3], ['voiture_a', 22, 3, 3], ['voiture_a', 16, 9, 1], ['voiture_b', 29, 9, 1],
    ['arbre', 14, 1], ['arbre', 26, 0], ['arbre', 36, 1], ['muret', 30, 1], ['muret', 8, 12], ['banc', 23, 12],
    ['muret', 35, 12], ['muret', 41, 1], ['muret', 51, 12],
    ['voiture_a', 56, 3, 3], ['voiture_a', 64, 9, 1], ['voiture_a', 67, 3, 3], ['voiture_a', 77, 9, 1], ['voiture_b', 80, 3, 3],
    ['muret', 59, 12], ['banc', 62, 1], ['arbre', 67, 0], ['muret', 72, 12], ['muret', 74, 0], ['arbre', 81, 12],
    ['cloture', 84, 12], ['cloture', 86, 12], ['benne', 88, 0],
    // Bennes poussées en travers par le gang.
    ['benne', 70, 6, 1], ['benne', 74, 6, 1],
  ],
  // Commerces : fourgons et abribus coupent la vue, combats courts. Contournement par la cour de l'épicerie.
  rue_moulin: [
    ['voiture_b', 8, 3, 3], ['voiture_b', 21, 3, 3], ['voiture_a', 14, 9, 1], ['voiture_b', 28, 9, 1],
    ['abribus', 30, 0, 0], ['benne', 15, 12], ['distributeur', 18, 0], ['muret', 23, 12], ['muret', 35, 12],
    ['benne', 41, 12], ['muret', 51, 1],
    ['voiture_a', 55, 3, 3], ['voiture_b', 58, 9, 1], ['voiture_b', 67, 3, 3], ['voiture_b', 71, 9, 1], ['voiture_a', 79, 3, 3],
    ['voiture_b', 85, 9, 1], ['abribus', 73, 12, 2], ['benne', 65, 12], ['banc', 55, 1], ['distributeur', 69, 0],
    ['muret', 80, 1], ['muret', 80, 12], ['arbre', 84, 1],
    ['benne', 74, 6, 1], ['benne', 78, 7, 1],
  ],
  // Rue large en travaux : longues lignes de tir, murets en quinconce sur la chaussée. Deux longs détours par les cours.
  rue_gare: [
    ['voiture_a', 10, 3, 3], ['voiture_b', 15, 9, 1], ['muret', 21, 4, 1], ['muret', 25, 8, 1], ['muret', 30, 5, 1], ['muret', 34, 9, 1],
    ['benne', 15, 1], ['benne', 30, 12], ['muret', 24, 1], ['muret', 8, 12],
    ['muret', 56, 5, 1], ['muret', 57, 9, 1], ['muret', 62, 7, 1], ['muret', 67, 4, 1], ['muret', 68, 9, 1], ['muret', 73, 6, 1],
    ['voiture_b', 76, 3, 3], ['muret', 79, 8, 1], ['voiture_a', 82, 9, 1], ['muret', 85, 5, 1],
    ['benne', 65, 1], ['benne', 61, 12], ['muret', 72, 12], ['benne', 74, 1], ['muret', 82, 1], ['benne', 84, 12],
    ['muret', 76, 9, 1], ['muret', 82, 6, 1],
  ],
};
for (const id of V1_STREETS) {
  for (const [asset, x, dz, rot] of FURNITURE[id]) object(asset, x, STREET_Z[id] + dz, rot);
}
/** Jardins, ruelles et cours, en cases de la carte : chaque passage garde au moins une case libre. */
const YARDS: readonly Placed[] = [
  // Rangée A
  ['cloture', 16, 11], ['arbre', 24, 1], ['cloture', 31, 3], ['benne', 36, 2], ['benne', 66, 9], ['muret', 74, 0],
  // Rangée B
  ['arbre', 16, 30], ['benne', 15, 34], ['arbre', 24, 26], ['muret', 34, 27], ['cloture', 31, 28],
  ['benne', 55, 31], ['muret', 60, 27], ['arbre', 71, 29], ['arbre', 74, 34], ['cloture', 72, 32], ['cloture', 75, 31],
  ['benne', 76, 28], ['voiture_a', 79, 29, 0], ['muret', 70, 35], ['muret', 77, 36],
  // Rangée C
  ['arbre', 5, 53], ['cloture', 14, 53], ['benne', 20, 54], ['arbre', 27, 53], ['muret', 31, 54], ['cloture', 9, 62],
  ['muret', 20, 60], ['voiture_a', 36, 57, 0], ['arbre', 34, 62], ['muret', 75, 52], ['arbre', 88, 53], ['benne', 90, 54],
  // Rangée D
  ['benne', 12, 80], ['arbre', 18, 87], ['muret', 22, 88], ['benne', 30, 86], ['cloture', 23, 83], ['muret', 36, 80],
  ['arbre', 38, 84], ['muret', 68, 80], ['benne', 72, 87], ['arbre', 77, 88], ['cloture', 79, 83],
];
for (const [asset, x, z, rot] of YARDS) object(asset, x, z, rot);
// Intérieur de l'épicerie (cases 58..67 × 29..36). Caisse et coffre sont des conteneurs de mission, pas des objets.
object('comptoir', 64, 33);
object('frigo', 60, 29);
object('rayon', 59, 31);
object('rayon', 59, 33);
object('rayon', 63, 31);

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

const cells = new Array<CellKind>(W * D).fill('libre');
const ground = new Array<GroundKind>(W * D).fill('cour');
function fill<T>(grid: T[], r: CellRect, value: T): void {
  for (let z = r.cz; z < r.cz + r.d; z++) for (let x = r.cx; x < r.cx + r.w; x++) grid[z * W + x] = value;
}
for (const t of tiles) fill(ground, t.rect, t.asset.startsWith('trottoir') ? 'trottoir' : 'route');
for (const b of buildings) {
  fill(cells, b.rect, 'mur');
  if (b.enterable) {
    const inside = { cx: b.rect.cx + 1, cz: b.rect.cz + 1, w: b.rect.w - 2, d: b.rect.d - 2 };
    fill(cells, inside, 'libre');
    fill(ground, inside, 'interieur');
  }
}
const DOORS: Cell[] = [{ cx: 62, cz: 37 }, { cx: 63, cz: 37 }, { cx: 66, cz: 28 }];
for (const c of DOORS) fill(cells, { ...c, w: 1, d: 1 }, 'libre');
fill(cells, { cx: 6, cz: 11, w: 4, d: 1 }, 'libre'); // porte de la planque
for (const o of objects) {
  const cover = ASSETS[o.asset].cover;
  if (cover !== 'aucune') fill(cells, o.rect, cover);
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

/** Rue prévue mais pas encore construite : emplacement définitif, sans personne ni décor. Absente de `streetIds`. */
function planned(id: NewStreetId): StreetDef {
  const { band, area, capture } = STREET_PLAN[id];
  return {
    id, districtId: DISTRICT_PLAN.port.streets.includes(id) ? 'port' : 'centre', band, area, captureZone: capture,
    playerSpawn: STREET_PLAN[id].relay.entrance, exitZone: STREET_PLAN[id].relay.home,
    enemySpawns: [], reinforcementSpawns: [], policeSpawns: [], policeCarSlots: [], roadblockSlots: [],
    civilianSpawns: [], patrol: [], containerSpots: [],
  };
}

export const BANLIEUE: MapDef = {
  id: 'banlieue', width: W, depth: D, cells, ground, buildings, objects, tiles,
  streetIds: V1_STREETS,
  streets: {
    rue_acacias: street('rue_acacias'), rue_moulin: street('rue_moulin'), rue_gare: street('rue_gare'),
    quai_brumes: planned('quai_brumes'), rue_docks: planned('rue_docks'), rue_conteneurs: planned('rue_conteneurs'),
    boulevard_lumiere: planned('boulevard_lumiere'), rue_casino: planned('rue_casino'), place_marche: planned('place_marche'),
  },
  districts: [{
    id: 'banlieue', rect: { cx: 0, cz: 0, w: W, d: D }, streetIds: [...V1_STREETS], gang: 'frappes', boss: 'chef', bossStreet: 'rue_gare',
  }],
  relays: [], sites: [], shops: [], roads: { lanes: [], junctions: [], crosswalks: [] }, water: [], walkSpots: [],
  heist: {
    buildingId: 'epicerie', streetId: 'rue_moulin',
    interior: { cx: 58, cz: 29, w: 10, d: 8 }, doors: DOORS,
    registerCell: { cx: 65, cz: 33 }, safeCell: { cx: 58, cz: 29 }, clerkPos: { x: 65.5, z: 32.5 },
  },
  hideout: {
    buildingId: 'planque', streetId: 'rue_acacias',
    entrance: { cx: 4, cz: 12, w: 8, d: 4 }, homeZone: { cx: 1, cz: 1, w: 14, d: 15 },
    interior: { cx: 1, cz: 1, w: 14, d: 10 },
    rooms: {
      dortoir: { cx: 1, cz: 1, w: 4, d: 10 },
      atelier: { cx: 6, cz: 1, w: 4, d: 6 },
      infirmerie: { cx: 11, cz: 1, w: 4, d: 10 },
      armurerie: { cx: 6, cz: 7, w: 2, d: 3 },
      bureau: { cx: 8, cz: 7, w: 2, d: 3 },
    },
    idleSpots: [
      { pos: { x: 6.5, z: 9.5 }, heading: 0.6 }, { pos: { x: 9.5, z: 9.5 }, heading: -0.6 },
      { pos: { x: 8, z: 8.2 }, heading: 0 }, { pos: { x: 8, z: 13.6 }, heading: 0.2 },
      { pos: { x: 11.5, z: 13.5 }, heading: -0.4 }, { pos: { x: 3.5, z: 13.2 }, heading: 0.2 },
    ],
    // À droite de la planque, entre elle et le premier pavillon.
    garageSlots: [{ pos: { x: 17.5, z: 3 }, heading: 0 }, { pos: { x: 17.5, z: 8.2 }, heading: 0 }],
    vehicleSpawn: { pos: { x: 7, z: 20 }, heading: Math.PI / 2 },
  },
};
