/**
 * La ville entière, 240 × 190 cases : la Banlieue de la V1 au coin (0, 0), puis le Centre-ville et le Port.
 * Propriétaire : dev-monde. Bâtiments et mobilier : `src/data/ville/`, lus par `town.ts` ; quartiers et rues : `plan.ts` ;
 * voies, coins et trottoirs : `roads.ts` ; postes : `streets.ts`.
 */
import { ASSETS } from '../../data';
import {
  DISTRICT_IDS, SITE_IDS, STREET_IDS,
  type AssetId, type CellKind, type CellRect, type ContainerKind, type DistrictDef, type GroundKind, type MapDef, type MapObject, type Pose,
  type QuarterTurn, type RelayDef, type ShopDef, type SiteDef, type SiteId, type StreetDef, type StreetId, type WalkSpot,
} from '../types';
import { buildCivics } from './civicplan';
import { buildEstate } from './estate';
import { garageSlotsOf } from './garages';
import { BANLIEUE, V1_STREETS } from './map';
import { CITY_SIZE, DISTRICT_PLAN, ROADS, SHOP_DOORS, STREET_PLAN, WATER, type NewStreetId } from './plan';
import { buildRoads, layRoads, WALKS } from './roads';
import { newStreet } from './streets';
import { BUILDINGS, OBJECTS, buildingOf, planOf, rectOf } from './town';
import { buildEntrances, buildWays } from './ways';

const { width: W, depth: D } = CITY_SIZE;
const NEW_STREETS = Object.keys(STREET_PLAN) as NewStreetId[];

const cells = new Array<CellKind>(W * D).fill('libre');
const ground = new Array<GroundKind>(W * D).fill('cour');
const tiles: MapObject[] = [];

function fill<T>(grid: T[], r: CellRect, value: T): void {
  for (let z = r.cz; z < r.cz + r.d; z++) for (let x = r.cx; x < r.cx + r.w; x++) grid[z * W + x] = value;
}

// --- Sols -------------------------------------------------------------------------

fill(ground, { cx: 0, cz: 112, w: W, d: 61 }, 'quai');
fill(ground, STREET_PLAN.place_marche.band, 'place');
for (const r of WATER) {
  fill(ground, r, 'eau');
  fill(cells, r, 'eau');
}
function tile(asset: AssetId, cx: number, cz: number, rot: QuarterTurn): void {
  const rect = rectOf(asset, cx, cz, rot);
  tiles.push({ id: `dalle_${tiles.length}`, asset, rect, rot });
  fill(ground, rect, asset === 'dalle_place' ? 'place' : 'quai');
}
/** Pavage par carrés de 4 m, calé sur le bord sud ou est du rectangle ; le reste montre le sol nu. */
function pave(asset: AssetId, r: CellRect): void {
  for (let z = r.cz + r.d - 4; z >= r.cz; z -= 4) for (let x = r.cx; x + 4 <= r.cx + r.w; x += 4) tile(asset, x, z, 0);
}
pave('dalle_place', STREET_PLAN.place_marche.band);
for (const [cz, d] of [[112, 14], [140, 18]]) for (const [cx, w] of [[0, 40], [54, 40], [112, 64], [190, 50]]) pave('dalle_quai', { cx, cz, w, d });
layRoads((r, kind) => fill(ground, r, kind), (cx, cz) => ground[cz * W + cx]);
// Bord de l'eau, d'une traite. Chaussées et trottoirs n'ont pas de dalles : le rendu les trace d'après `ROAD_SHAPES`.
for (let x = 0; x < W; x += 4) tile('quai', x, 170, 0);
// Passages piétons : la carte de l'interface les lit ici, à leur vraie taille.
for (const rect of WALKS) tiles.push({ id: `dalle_${tiles.length}`, asset: 'route_passage', rect: { ...rect }, rot: rect.w > rect.d ? 1 : 0 });

// --- Bâtiments ----------------------------------------------------------------------

for (const b of BUILDINGS) {
  fill(cells, b.rect, 'mur');
  if (!b.enterable) continue;
  const inside = { cx: b.rect.cx + 1, cz: b.rect.cz + 1, w: b.rect.w - 2, d: b.rect.d - 2 };
  fill(cells, inside, 'libre');
  fill(ground, inside, 'interieur');
}
for (const r of BANLIEUE.openings) fill(cells, r, 'libre');

/** Cases locales des portes, façade puis mur arrière : celles des modèles, voir `assets.json`. */
const SITE_DOORS: Record<SiteId, { front: number[]; back: number[] }> = {
  entrepot_port: { front: [10, 11, 12, 13], back: [2, 3] },
  bijouterie: { front: [6, 7], back: [12] },
};
/** Conteneurs et gardes, en cases depuis le coin nord-ouest du bâtiment : ils le suivent. */
const SITE_FILL: Record<SiteId, { kind: ContainerKind; spots: [number, number][]; guards: [number, number][] }> = {
  entrepot_port: {
    kind: 'caisse_contrebande',
    spots: [[2, 6], [6, 13], [13, 9], [19, 12], [22, 2]],
    guards: [[11, 4], [5, 10], [17, 7], [21, 11], [12, -2], [19, 16]],
  },
  bijouterie: {
    kind: 'vitrine_bijoux',
    spots: [[2, 7], [4, 7], [9, 7], [11, 7], [10, 3], [11, 4]],
    // Les deux derniers au fond, invisibles de la rue : les 2 gardes prévus trouvent toujours leur place.
    guards: [[7, 5], [4, 10], [2, 2], [5, 2]],
  },
};
const sites: SiteDef[] = SITE_IDS.map((id) => {
  const { rect: r, rot, streetId } = buildingOf(id);
  // Façade vers +Z, ou vers -Z après un demi-tour.
  const door = (x: number, front: boolean) => (rot === 2
    ? { cx: r.cx + r.w - 1 - x, cz: front ? r.cz : r.cz + r.d - 1 } : { cx: r.cx + x, cz: front ? r.cz + r.d - 1 : r.cz });
  const doors = [...SITE_DOORS[id].front.map((x) => door(x, true)), ...SITE_DOORS[id].back.map((x) => door(x, false))];
  for (const c of doors) fill(cells, { ...c, w: 1, d: 1 }, 'libre');
  const { kind, spots, guards } = SITE_FILL[id];
  return {
    id, buildingId: id, streetId, interior: { cx: r.cx + 1, cz: r.cz + 1, w: r.w - 2, d: r.d - 2 }, doors,
    spots: spots.map(([x, z]) => ({ cell: { cx: r.cx + x, cz: r.cz + z }, kind })), guards: guards.map(([x, z]) => ({ x: r.cx + x + 0.5, z: r.cz + z + 0.5 })),
  };
});

// --- Mobilier -------------------------------------------------------------------------

for (const o of OBJECTS) {
  const { cover } = ASSETS[o.asset];
  if (cover !== 'aucune') fill(cells, o.rect, cover);
}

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
  const add = (id: string, kind: WalkSpot['kind'], pos: { x: number; z: number }, heading: number, seat = false, streetId = nearest(pos)) => {
    if (seat || isFree(pos)) spots.push({ id, kind, pos, heading, seat, streetId });
  };
  const noDoor = /^(conteneur|grue|bateau|local_vide|relais|entrepot|planque)/;
  for (const b of BUILDINGS) {
    if (noDoor.test(b.asset)) continue;
    // Entrée du casino dans l'angle avant droit de son modèle : côté avenue Est, devant la zone à prendre.
    add(`porte:${b.id}`, 'porte', frontPoint(b, 0.5, b.asset === 'casino' ? 9 : 0), HEADING[b.rot], false, b.streetId);
    // Un fumeur, dos au mur.
    if (planOf(b.id).smoker) add(`fumeur:${b.id}`, 'fumeur', frontPoint(b, 0.5, 2.5), HEADING[b.rot], false, b.streetId);
  }
  for (const o of OBJECTS) {
    const mid = { x: o.rect.cx + o.rect.w / 2, z: o.rect.cz + o.rect.d / 2 };
    if (o.asset === 'banc') add(o.id, 'banc', mid, HEADING[o.rot], true);
    else if (o.asset === 'abribus') [-1.2, 0, 1.2].forEach((aside, n) => add(`${o.id}:${n}`, 'arret', frontPoint(o, 0.5, aside), HEADING[o.rot]));
    else if (o.asset === 'terrasse') [0, 2.1, 4.2].forEach((a, n) => add(`${o.id}:${n}`, 'terrasse', { x: mid.x - Math.sin(a), z: mid.z - Math.cos(a) }, a, true));
    else if (o.asset === 'etal_marche') add(o.id, 'groupe', frontPoint(o, 0.5), HEADING[(o.rot + 2) % 4]);
  }
  // Leur numéro est leur rang : en ajouter à la fin.
  [
    [142, 79, 1.5], [154, 72, -1.5], [140, 84, 0], [156, 81, 2.4], [126, 30, 0], [170, 15, 1.2], [118, 62, 3], [207, 62, 3.1], [220, 51, 0],
    [95, 60, 1.5], [111, 40, -1.5], [22, 138, 3], [165, 138, 3], [122, 170, 0], [212, 170, 0], [36, 170, 0.4], [234, 91, 0],
  ].forEach(([x, z, h], n) => add(`groupe:${n}`, 'groupe', { x: x + 0.5, z: z + 0.5 }, h));
  return spots;
}

const relays: RelayDef[] = NEW_STREETS.map((id) => {
  const { rect: r } = buildingOf(`relais_${id}`), { home } = STREET_PLAN[id], from = Math.min(home.cz, r.cz + r.d);
  // Au bord de la chaussée, nez vers l'ouest : c'est la file du côté du relais.
  const lane = ROADS.find((road) => road.axis === 'x' && road.band.cz === home.cz && road.band.cx <= home.cx && road.band.cx + road.band.w > home.cx)!.lanes[0];
  const vehicleSpawn: Pose = { pos: { x: home.cx + home.w / 2, z: home.cz + lane.at }, heading: -Math.PI / 2 };
  return {
    streetId: id, buildingId: `relais_${id}`, entrance: { cx: r.cx + 1, cz: r.cz + r.d, w: 6, d: 3 },
    // De la porte au bout de la chaussée, même si le relais recule.
    homeZone: { ...home, cz: from, d: home.cz + home.d - from }, vehicleSpawn,
  };
});
const { heist } = BANLIEUE;
const shops: ShopDef[] = [
  { id: 'epicerie', streetId: heist.streetId, buildingId: heist.buildingId, door: { x: heist.doors[0].cx + 1, z: heist.doors[0].cz + 1.5 } },
  ...(Object.keys(SHOP_DOORS) as (keyof typeof SHOP_DOORS)[]).map((id): ShopDef => {
    const { rect: r, streetId } = buildingOf(id), at = SHOP_DOORS[id];
    return { id, streetId, buildingId: id, door: { x: r.cx + at.x, z: r.cz + at.z } };
  }),
];
const districts: DistrictDef[] = DISTRICT_IDS.map((id) => {
  const { rects, streets, gang, boss, bossStreet } = DISTRICT_PLAN[id];
  return { id, rect: { ...rects[0] }, streetIds: [...streets], gang, boss, bossStreet };
});

export const CITY: MapDef = {
  id: 'ville', width: W, depth: D, cells, ground, buildings: BUILDINGS, objects: OBJECTS, tiles,
  streetIds: STREET_IDS,
  streets: Object.fromEntries(STREET_IDS.map((id) => [id, (BANLIEUE.streets as Partial<Record<StreetId, StreetDef>>)[id] ?? newStreet(id as NewStreetId)])) as Record<StreetId, StreetDef>,
  heist, hideout: BANLIEUE.hideout, districts, relays, sites, shops, roads: buildRoads(), water: WATER.map((r) => ({ ...r })),
  walkSpots: buildWalkSpots(),
  homes: [], properties: [], services: [], ways: buildWays(), entrances: [], civics: [],
};
Object.assign(CITY, buildEstate(CITY));
CITY.civics = buildCivics(CITY);
CITY.entrances = buildEntrances(CITY);
for (const p of CITY.properties) p.garageSlots = garageSlotsOf(CITY, p);
