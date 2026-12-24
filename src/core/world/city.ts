/**
 * La ville entière, 240 × 190 cases : la Banlieue de la V1 au coin (0, 0), puis le Centre-ville et le Port.
 * Propriétaire : dev-monde. Emprises : `plan.ts` ; voies et dalles : `roads.ts` ; décor : `decor.ts` ; rues : `streets.ts`.
 */
import { ASSETS } from '../../data';
import {
  DISTRICT_IDS, STREET_IDS,
  type AssetId, type BuildingPlacement, type CellKind, type CellRect, type ContainerKind, type DistrictDef, type GroundKind, type MapDef,
  type MapObject, type Pose, type QuarterTurn, type RelayDef, type ShopDef, type SiteDef, type SiteId, type StreetId, type WalkSpot,
} from '../types';
import { buildCivics } from './civicplan';
import { buildEstate } from './estate';
import { DECOR, FACADES, INTERIORS, PARKED } from './decor';
import { garageSlotsOf } from './garages';
import { BANLIEUE, V1_STREETS } from './map';
import { CITY_SIZE, DISTRICT_PLAN, LANDMARKS, SHOP_PLAN, SITE_PLAN, STREET_PLAN, WATER, type NewStreetId } from './plan';
import { buildRoads, layLamps, layLights, layRoads } from './roads';
import { newStreet } from './streets';
import { buildEntrances, buildWays } from './ways';

const { width: W, depth: D } = CITY_SIZE;
const NEW_STREETS = Object.keys(STREET_PLAN) as NewStreetId[];

const cells = new Array<CellKind>(W * D).fill('libre');
const ground = new Array<GroundKind>(W * D).fill('cour');
const buildings: BuildingPlacement[] = [...BANLIEUE.buildings];
const objects: MapObject[] = [...BANLIEUE.objects];
const tiles: MapObject[] = [...BANLIEUE.tiles];

function fill<T>(grid: T[], r: CellRect, value: T): void {
  for (let z = r.cz; z < r.cz + r.d; z++) for (let x = r.cx; x < r.cx + r.w; x++) grid[z * W + x] = value;
}
function rectOf(asset: AssetId, cx: number, cz: number, rot: QuarterTurn): CellRect {
  const [w, d] = ASSETS[asset].cells;
  return rot % 2 ? { cx, cz, w: d, d: w } : { cx, cz, w, d };
}

// --- Sols -------------------------------------------------------------------------

for (let z = 0; z < BANLIEUE.depth; z++) {
  for (let x = 0; x < BANLIEUE.width; x++) {
    cells[z * W + x] = BANLIEUE.cells[z * BANLIEUE.width + x];
    ground[z * W + x] = BANLIEUE.ground[z * BANLIEUE.width + x];
  }
}
fill(ground, { cx: 0, cz: 108, w: W, d: 64 }, 'quai');
fill(ground, STREET_PLAN.place_marche.band, 'place');
for (const r of WATER) {
  fill(ground, r, 'eau');
  fill(cells, r, 'eau');
}
function tile(asset: AssetId, cx: number, cz: number, rot: QuarterTurn): void {
  const rect = rectOf(asset, cx, cz, rot);
  tiles.push({ id: `dalle_${tiles.length}`, asset, rect, rot });
  fill(ground, rect, asset === 'dalle_place' ? 'place' : asset === 'dalle_quai' || asset === 'quai' ? 'quai'
    : asset.startsWith('trottoir') ? 'trottoir' : 'route');
}
layRoads(tile);
/** Pavage par carrés de 4 m, calé sur le bord sud ou est du rectangle ; le reste montre le sol nu. */
function pave(asset: AssetId, r: CellRect): void {
  for (let z = r.cz + r.d - 4; z >= r.cz; z -= 4) for (let x = r.cx; x + 4 <= r.cx + r.w; x += 4) tile(asset, x, z, 0);
}
pave('dalle_place', STREET_PLAN.place_marche.band);
for (const cz of [108, 140]) for (const [cx, w] of [[0, 40], [54, 40], [112, 64], [190, 50]]) pave('dalle_quai', { cx, cz, w, d: 18 });

// --- Bâtiments ----------------------------------------------------------------------

function building(
  id: string, asset: AssetId, cx: number, cz: number, rot: QuarterTurn,
  extra: { businessLot?: StreetId; enterable?: boolean } = {},
): BuildingPlacement {
  const b: BuildingPlacement = {
    id, asset, rect: rectOf(asset, cx, cz, rot), rot, businessLot: extra.businessLot ?? null, enterable: extra.enterable ?? false,
  };
  buildings.push(b);
  fill(cells, b.rect, 'mur');
  return b;
}
for (const id of NEW_STREETS) {
  const { lot, relay } = STREET_PLAN[id];
  building(`lot_${id}`, 'local_vide', lot.rect.cx, lot.rect.cz, lot.rot, { businessLot: id });
  building(`relais_${id}`, 'relais', relay.rect.cx, relay.rect.cz, relay.rot);
}
for (const [id, s] of Object.entries(SHOP_PLAN)) building(id, s.asset, s.rect.cx, s.rect.cz, s.rot);

/** Cases locales des portes, façade puis mur arrière : celles des modèles, voir `assets.json`. */
const SITE_DOORS: Record<SiteId, { front: number[]; back: number[] }> = {
  entrepot_port: { front: [10, 11, 12, 13], back: [2, 3] },
  bijouterie: { front: [6, 7], back: [12] },
};
const SITE_FILL: Record<SiteId, { kind: ContainerKind; spots: [number, number][]; guards: [number, number][] }> = {
  entrepot_port: {
    kind: 'caisse_contrebande',
    spots: [[202, 146], [206, 153], [213, 149], [219, 152], [222, 142]],
    guards: [[211, 144], [205, 150], [217, 147], [221, 151], [212, 138], [219, 156]],
  },
  bijouterie: {
    kind: 'vitrine_bijoux',
    spots: [[148, 47], [150, 47], [155, 47], [157, 47], [156, 43], [157, 44]],
    // Les deux derniers au fond, invisibles de la rue : les 2 gardes prévus trouvent toujours leur place.
    guards: [[153, 45], [150, 50], [148, 42], [151, 42]],
  },
};
const sites: SiteDef[] = (Object.keys(SITE_PLAN) as SiteId[]).map((id) => {
  const { asset, rect: r, rot, streetId } = SITE_PLAN[id];
  building(id, asset, r.cx, r.cz, rot, { enterable: true });
  const interior = { cx: r.cx + 1, cz: r.cz + 1, w: r.w - 2, d: r.d - 2 };
  fill(cells, interior, 'libre');
  fill(ground, interior, 'interieur');
  // Façade vers +Z, ou vers -Z après un demi-tour.
  const door = (x: number, front: boolean) => (rot === 2
    ? { cx: r.cx + r.w - 1 - x, cz: front ? r.cz : r.cz + r.d - 1 } : { cx: r.cx + x, cz: front ? r.cz + r.d - 1 : r.cz });
  const doors = [...SITE_DOORS[id].front.map((x) => door(x, true)), ...SITE_DOORS[id].back.map((x) => door(x, false))];
  for (const c of doors) fill(cells, { ...c, w: 1, d: 1 }, 'libre');
  const { kind, spots, guards } = SITE_FILL[id];
  return {
    id, buildingId: id, streetId, interior, doors,
    spots: spots.map(([cx, cz]) => ({ cell: { cx, cz }, kind })), guards: guards.map(([x, z]) => ({ x: x + 0.5, z: z + 0.5 })),
  };
});
LANDMARKS.forEach((l, i) => {
  if (l.asset !== 'fontaine') building(`${l.asset}_${i}`, l.asset, l.rect.cx, l.rect.cz, l.rot);
});
FACADES.forEach(([asset, x, z, rot], i) => building(`facade_${i}`, asset, x, z, rot ?? 0));

// --- Mobilier -------------------------------------------------------------------------

function object(asset: AssetId, cx: number, cz: number, rot: QuarterTurn = 0): void {
  const rect = rectOf(asset, cx, cz, rot);
  objects.push({ id: `${asset}_v${objects.length}`, asset, rect, rot });
  const cover = ASSETS[asset].cover;
  if (cover !== 'aucune') fill(cells, rect, cover);
}
for (const l of LANDMARKS) if (l.asset === 'fontaine') object(l.asset, l.rect.cx, l.rect.cz, l.rot);
for (const [asset, x, z, rot] of [...DECOR, ...PARKED, ...INTERIORS]) object(asset, x, z, rot);
layLights(object);
layLamps((asset, cx, cz, rot, axis) => {
  // Case prise : on glisse le long du trottoir.
  for (const shift of [0, 1, -1, 2, -2, 3]) {
    const x = axis === 'x' ? cx + shift : cx, z = axis === 'x' ? cz : cz + shift;
    if (cells[z * W + x] !== 'libre' || objects.some((o) => o.asset === 'feu_tricolore' && o.rect.cx === x && o.rect.cz === z)) continue;
    object(asset, x, z, rot);
    return;
  }
});

// --- Lieux ------------------------------------------------------------------------------

/** Direction de la façade à `rot`, et angle correspondant. */
const FRONT = [{ x: 0, z: 1 }, { x: 1, z: 0 }, { x: 0, z: -1 }, { x: -1, z: 0 }];
const HEADING = [0, Math.PI / 2, Math.PI, -Math.PI / 2];

/** Points à `ahead` mètres du milieu de la façade, décalés de `aside` le long d'elle. */
export function frontPoint(b: { rect: CellRect; rot: QuarterTurn }, ahead: number, aside = 0): { x: number; z: number } {
  const f = FRONT[b.rot];
  const { cx, cz, w, d } = b.rect;
  return {
    x: cx + w / 2 + f.x * (w / 2 + ahead) + f.z * aside,
    z: cz + d / 2 + f.z * (d / 2 + ahead) - f.x * aside,
  };
}
const isFree = (p: { x: number; z: number }) => cells[Math.floor(p.z) * W + Math.floor(p.x)] === 'libre';

function buildWalkSpots(): WalkSpot[] {
  const streets = [...V1_STREETS.map((id) => BANLIEUE.streets[id]), ...NEW_STREETS.map((id) => ({ id, band: STREET_PLAN[id].band }))];
  const nearest = (p: { x: number; z: number }): StreetId => {
    let best = streets[0].id as StreetId, gap = Infinity;
    for (const { id, band: r } of streets) {
      const d = Math.hypot(Math.max(r.cx - p.x, 0, p.x - r.cx - r.w), Math.max(r.cz - p.z, 0, p.z - r.cz - r.d));
      if (d < gap) { best = id; gap = d; }
    }
    return best;
  };
  const spots: WalkSpot[] = [];
  const add = (kind: WalkSpot['kind'], pos: { x: number; z: number }, heading: number, seat = false) => {
    if (seat || isFree(pos)) spots.push({ kind, pos, heading, seat, streetId: nearest(pos) });
  };
  const noDoor = /^(conteneur|grue|bateau|local_vide|relais|entrepot|planque)/;
  buildings.forEach((b, i) => {
    if (noDoor.test(b.asset)) return;
    // Entrée du casino dans l'angle avant droit de son modèle : côté avenue Est, devant la zone à prendre.
    add('porte', frontPoint(b, 0.5, b.asset === 'casino' ? 9 : 0), HEADING[b.rot]);
    // Un fumeur près d'une porte sur deux, dos au mur.
    if (i % 2) add('fumeur', frontPoint(b, 0.5, 2.5), HEADING[b.rot]);
  });
  for (const o of objects) {
    const mid = { x: o.rect.cx + o.rect.w / 2, z: o.rect.cz + o.rect.d / 2 };
    if (o.asset === 'banc') add('banc', mid, HEADING[o.rot], true);
    else if (o.asset === 'abribus') for (const aside of [-1.2, 0, 1.2]) add('arret', frontPoint(o, 0.5, aside), HEADING[o.rot]);
    else if (o.asset === 'terrasse') for (const a of [0, 2.1, 4.2]) add('terrasse', { x: mid.x - Math.sin(a), z: mid.z - Math.cos(a) }, a, true);
    else if (o.asset === 'etal_marche') add('groupe', frontPoint(o, 0.5), HEADING[(o.rot + 2) % 4]);
  }
  for (const [x, z, h] of [
    [142, 79, 1.5], [154, 72, -1.5], [140, 84, 0], [156, 81, 2.4], [126, 30, 0], [170, 15, 1.2], [118, 62, 3], [207, 62, 3.1], [220, 51, 0],
    [95, 60, 1.5], [111, 40, -1.5], [22, 138, 3], [165, 138, 3], [122, 169, 0], [212, 169, 0], [36, 169, 0.4], [234, 91, 0],
  ]) add('groupe', { x: x + 0.5, z: z + 0.5 }, h);
  return spots;
}

const relays: RelayDef[] = NEW_STREETS.map((id) => {
  const { entrance, home } = STREET_PLAN[id].relay;
  // Au bord de la chaussée, nez vers l'ouest : c'est la file du côté du relais.
  const vehicleSpawn: Pose = { pos: { x: home.cx + home.w / 2, z: home.cz + 4 }, heading: -Math.PI / 2 };
  return { streetId: id, buildingId: `relais_${id}`, entrance: { ...entrance }, homeZone: { ...home }, vehicleSpawn };
});
const { heist } = BANLIEUE;
const shops: ShopDef[] = [
  { id: 'epicerie', streetId: heist.streetId, buildingId: heist.buildingId, door: { x: heist.doors[0].cx + 1, z: heist.doors[0].cz + 1.5 } },
  ...(Object.keys(SHOP_PLAN) as (keyof typeof SHOP_PLAN)[]).map((id): ShopDef => (
    { id, streetId: SHOP_PLAN[id].streetId, buildingId: id, door: { ...SHOP_PLAN[id].door } })),
];
const districts: DistrictDef[] = DISTRICT_IDS.map((id) => {
  const { rects, streets, gang, boss, bossStreet } = DISTRICT_PLAN[id];
  return { id, rect: { ...rects[0] }, streetIds: [...streets], gang, boss, bossStreet };
});

export const CITY: MapDef = {
  id: 'ville', width: W, depth: D, cells, ground, buildings, objects, tiles,
  streetIds: STREET_IDS,
  streets: {
    ...BANLIEUE.streets,
    quai_brumes: newStreet('quai_brumes'), rue_docks: newStreet('rue_docks'), rue_conteneurs: newStreet('rue_conteneurs'),
    boulevard_lumiere: newStreet('boulevard_lumiere'), rue_casino: newStreet('rue_casino'), place_marche: newStreet('place_marche'),
  },
  heist, hideout: BANLIEUE.hideout, districts, relays, sites, shops, roads: buildRoads(), water: WATER.map((r) => ({ ...r })),
  walkSpots: buildWalkSpots(),
  homes: [], properties: [], services: [], ways: buildWays(), entrances: [], civics: [],
};
Object.assign(CITY, buildEstate(CITY));
CITY.civics = buildCivics(CITY);
CITY.entrances = buildEntrances(CITY);
for (const p of CITY.properties) p.garageSlots = garageSlotsOf(CITY, p);
