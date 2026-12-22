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

const W = 94;
const D = 90;
/** Premier z de chaque rue : trottoir 3, route 8, trottoir 3. */
const STREET_Z: Record<StreetId, number> = { rue_acacias: 12, rue_moulin: 38, rue_gare: 64 };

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
  // Voitures garées. On roule à droite : vers -X sur la file nord, vers +X sur la file sud.
  object('voiture_a', 10, z + 3, 3);
  object('voiture_b', 26, z + 9, 1);
  object('voiture_a', 62, z + 9, 1);
  object('voiture_b', 76, z + 3, 3);
  object('benne', 15, z + 12);
  object('muret', 30, z + 1);
  object('banc', 66, z + 1);
  object('muret', 80, z + 12);
  object('distributeur', 53, z);
}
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

function street(id: StreetId): StreetDef {
  const z = STREET_Z[id];
  const at = (x: number, dz: number): Vec2 => ({ x: x + 0.5, z: z + dz + 0.5 });
  return {
    id,
    // Une rangée de parcelles de chaque côté, pour contourner par les passages et les cours.
    area: { cx: 0, cz: z - 12, w: W, d: 38 },
    playerSpawn: { cx: 1, cz: z + 4, w: 4, d: 6 },
    exitZone: { cx: 0, cz: z, w: 5, d: 14 },
    captureZone: { cx: 66, cz: z + 3, w: 10, d: 8 },
    enemySpawns: [at(56, 1), at(60, 12), at(68, 4), at(70, 12), at(74, 1), at(79, 11), at(84, 5), at(88, 1)],
    reinforcementSpawns: [at(92, 5), at(92, 8), at(92, 1), at(92, 12)],
    policeSpawns: [at(45, 0), at(48, 0), at(45, 13), at(48, 13)],
    policeCarSlots: [
      { rect: { cx: 41, cz: z + 4, w: 5, d: 2 }, rot: 3 },
      { rect: { cx: 48, cz: z + 8, w: 5, d: 2 }, rot: 1 },
    ],
    roadblockSlots: [
      { rect: { cx: 38, cz: z + 4, w: 1, d: 3 }, rot: 3 },
      { rect: { cx: 38, cz: z + 8, w: 1, d: 3 }, rot: 3 },
    ],
    civilianSpawns: [at(22, 1), at(36, 12), at(57, 12), at(78, 1)],
    patrol: [at(56, 5), at(70, 9), at(86, 5), at(70, 1)],
    containerSpots: [{ cx: 68, cz: z + 13 }, { cx: 80, cz: z }, { cx: 90, cz: z + 13 }, { cx: 56, cz: z }],
  };
}

export const BANLIEUE: MapDef = {
  id: 'banlieue', width: W, depth: D, cells, ground, buildings, objects, tiles,
  streets: { rue_acacias: street('rue_acacias'), rue_moulin: street('rue_moulin'), rue_gare: street('rue_gare') },
  heist: {
    buildingId: 'epicerie', streetId: 'rue_moulin',
    interior: { cx: 58, cz: 29, w: 10, d: 8 }, doors: DOORS,
    registerCell: { cx: 65, cz: 33 }, safeCell: { cx: 58, cz: 29 }, clerkPos: { x: 65.5, z: 32.5 },
  },
  hideout: {
    buildingId: 'planque',
    interior: { cx: 1, cz: 1, w: 14, d: 10 },
    rooms: {
      dortoir: { cx: 1, cz: 1, w: 4, d: 10 },
      atelier: { cx: 6, cz: 1, w: 4, d: 6 },
      infirmerie: { cx: 11, cz: 1, w: 4, d: 10 },
    },
    idleSpots: [
      { pos: { x: 6.5, z: 9.5 }, heading: 0.6 }, { pos: { x: 9.5, z: 9.5 }, heading: -0.6 },
      { pos: { x: 8, z: 8.2 }, heading: 0 }, { pos: { x: 5.5, z: 13.5 }, heading: 0.4 },
      { pos: { x: 11.5, z: 13.5 }, heading: -0.4 }, { pos: { x: 3.5, z: 13.2 }, heading: 0.2 },
    ],
  },
};
