/**
 * La ville entière. La vieille ville, 240 × 190 cases, garde le coin (0, 0) : la Banlieue de la V1, puis le Centre-ville et le Port.
 * Propriétaire : dev-monde. Bâtiments et mobilier : `src/data/ville/`, lus par `town.ts` ; quartiers et rues : `plan.ts` ;
 * voies, coins et trottoirs : `roads.ts` ; postes : `streets.ts`.
 */
import { ASSETS, QUARTERS } from '../../data';
import {
  CELL_KINDS, DISTRICT_IDS, GROUND_KINDS, SITE_IDS, STREET_IDS,
  type AssetId, type CellKind, type CellRect, type ContainerKind, type DistrictDef, type DistrictLook, type GroundKind, type MapDef, type MapObject, type Pose,
  type QuarterTurn, type RelayDef, type ShopDef, type SiteDef, type SiteId, type StreetDef, type StreetId, type WalkSpot,
} from '../types';
import { buildCivics } from './civicplan';
import { buildEstate } from './estate';
import { garageSlotsOf } from './garages';
import { BANLIEUE, V1_STREETS } from './map';
import { CITY_SIZE, DISTRICT_PLAN, MAP, ROADS, SHOP_DOORS, STREET_PLAN, WATER, type NewStreetId } from './plan';
import { joinLines, linePosts, paintLines, readLines } from './lines';
import { buildRoads, buildWalkGraph, layRoads, WALKS, WIDE_TURNS } from './roads';
import { frontStreet, newStreet } from './streets';
import { BUILDINGS, OBJECTS, buildingOf, planOf, rectOf } from './town';
import { buildEntrances, buildWays } from './ways';
import { boundsOf, cellsOf, frontPoint, onPlacement } from '../query';
import { buildTowers, QUARTER_BUILDINGS, QUARTER_OBJECTS, quarterPlanOf } from './quarters';
import { buildDeck, buildRails } from './deck';

const { width: OLD_W, depth: OLD_D } = CITY_SIZE, { cx: X0, cz: Z0, w: W, d: D } = MAP;
const OLD: CellRect = { cx: 0, cz: 0, w: OLD_W, d: OLD_D };
const NEW_STREETS = Object.keys(STREET_PLAN) as NewStreetId[];

const cells = new Uint8Array(W * D), ground = new Uint8Array(W * D).fill(GROUND_KINDS.indexOf('herbe'));
const tiles: MapObject[] = [];

const at = (cx: number, cz: number) => (cz - Z0) * W + cx - X0;
function fill(grid: Uint8Array, r: CellRect, code: number): void {
  for (let z = r.cz; z < r.cz + r.d; z++) grid.fill(code, at(r.cx, z), at(r.cx + r.w, z));
}
const fillCells = (r: CellRect, kind: CellKind) => fill(cells, r, CELL_KINDS.indexOf(kind));
const fillGround = (r: CellRect, kind: GroundKind) => fill(ground, r, GROUND_KINDS.indexOf(kind));

// --- Sols -------------------------------------------------------------------------

// Hors de la vieille ville : de l'herbe, et une bande de sable le long de la mer.
fillGround({ cx: X0, cz: OLD_D - 25, w: W, d: 8 }, 'sable');
fillGround(OLD, 'cour');
fillGround({ cx: 0, cz: 112, w: OLD_W, d: 61 }, 'quai');
fillGround(STREET_PLAN.place_marche.band, 'place');
for (const r of WATER) {
  fillGround(r, 'eau');
  fillCells(r, 'eau');
}
function tile(asset: AssetId, cx: number, cz: number, rot: QuarterTurn): void {
  const rect = rectOf(asset, cx, cz, rot);
  tiles.push({ id: `dalle_${tiles.length}`, asset, rect, rot });
  fillGround(rect, asset === 'dalle_place' ? 'place' : 'quai');
}
/** Pavage par carrés de 4 m, calé sur le bord sud ou est du rectangle ; le reste montre le sol nu. */
function pave(asset: AssetId, r: CellRect): void {
  for (let z = r.cz + r.d - 4; z >= r.cz; z -= 4) for (let x = r.cx; x + 4 <= r.cx + r.w; x += 4) tile(asset, x, z, 0);
}
pave('dalle_place', STREET_PLAN.place_marche.band);
for (const [cz, d] of [[112, 14], [140, 18]]) for (const [cx, w] of [[0, 40], [54, 40], [112, 64], [190, 50]]) pave('dalle_quai', { cx, cz, w, d });
layRoads((r, kind) => fillGround(r, kind), (cx, cz) => GROUND_KINDS[ground[at(cx, cz)]]);
// La grande ville : rues en ligne, hors de la vieille ville seulement.
const LINES = readLines(QUARTERS.flatMap((q) => q.streets), QUARTERS.flatMap((q) => q.junctions), new Set(ROADS.map((r) => r.id)));
const onMap = (cx: number, cz: number) => cx >= X0 && cz >= Z0 && cx < X0 + W && cz < Z0 + D;
paintLines(LINES, OLD, (cx, cz, kind) => { ground[at(cx, cz)] = GROUND_KINDS.indexOf(kind); }, (cx, cz) => (onMap(cx, cz) ? GROUND_KINDS[ground[at(cx, cz)]] : null));
// Bord de l'eau, d'une traite. Chaussées et trottoirs n'ont pas de dalles : le rendu les trace d'après `ROAD_SHAPES`.
for (let x = 0; x < OLD_W; x += 4) tile('quai', x, 170, 0);
// Passages piétons : la carte de l'interface les lit ici, à leur vraie taille.
for (const rect of WALKS) tiles.push({ id: `dalle_${tiles.length}`, asset: 'route_passage', rect: { ...rect }, rot: rect.w > rect.d ? 1 : 0 });

// --- Bâtiments ----------------------------------------------------------------------

for (const b of BUILDINGS) {
  fillCells(b.rect, 'mur');
  if (!b.enterable) continue;
  const inside = { cx: b.rect.cx + 1, cz: b.rect.cz + 1, w: b.rect.w - 2, d: b.rect.d - 2 };
  fillCells(inside, 'libre');
  fillGround(inside, 'interieur');
}
for (const r of BANLIEUE.openings) fillCells(r, 'libre');
/** Case -> ce qui la touche, en biais. */
const slants = new Map<number, MapObject>();
/** Remplit les cases d'une chose posée à n'importe quel angle, et retient les biais. */
function stand(o: MapObject, kind: CellKind): void {
  cellsOf(o, (cx, cz) => { if (onMap(cx, cz)) cells[at(cx, cz)] = CELL_KINDS.indexOf(kind); });
  if (!o.angle) return;
  const b = boundsOf(o);
  // Toute case qui le touche, même d'un coin : `traffic/common.ts` mesure alors la distance au vrai mur.
  for (let cz = Math.floor(b.z0); cz < b.z1; cz++) for (let cx = Math.floor(b.x0); cx < b.x1; cx++) if (onMap(cx, cz) && onPlacement(o, { x: cx + 0.5, z: cz + 0.5 }, 0.71)) slants.set(at(cx, cz), o);
}
for (const b of QUARTER_BUILDINGS) stand(b, 'mur');
// Ponts : leurs rampes sont des murs au sol, bas tant qu'on voit par-dessus. Une glissière d'autoroute se longe, elle ne se traverse pas.
const deck = buildDeck(LINES.streets, (cx, cz) => (onMap(cx, cz) ? at(cx, cz) : null), (cx, cz, h) => { cells[at(cx, cz)] = CELL_KINDS.indexOf(h < 1.3 ? 'basse' : 'haute'); });
buildRails(LINES.streets, (cx, cz) => { if (onMap(cx, cz)) cells[at(cx, cz)] = CELL_KINDS.indexOf('basse'); });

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
  const { rect: r, rot } = buildingOf(id), streetId = buildingOf(id).streetId!;
  // Façade vers +Z, ou vers -Z après un demi-tour.
  const door = (x: number, front: boolean) => (rot === 2
    ? { cx: r.cx + r.w - 1 - x, cz: front ? r.cz : r.cz + r.d - 1 } : { cx: r.cx + x, cz: front ? r.cz + r.d - 1 : r.cz });
  const doors = [...SITE_DOORS[id].front.map((x) => door(x, true)), ...SITE_DOORS[id].back.map((x) => door(x, false))];
  for (const c of doors) fillCells({ ...c, w: 1, d: 1 }, 'libre');
  const { kind, spots, guards } = SITE_FILL[id];
  return {
    id, buildingId: id, streetId, interior: { cx: r.cx + 1, cz: r.cz + 1, w: r.w - 2, d: r.d - 2 }, doors,
    spots: spots.map(([x, z]) => ({ cell: { cx: r.cx + x, cz: r.cz + z }, kind })), guards: guards.map(([x, z]) => ({ x: r.cx + x + 0.5, z: r.cz + z + 0.5 })),
  };
});

// --- Mobilier -------------------------------------------------------------------------

for (const o of OBJECTS) {
  const { cover } = ASSETS[o.asset];
  if (cover !== 'aucune') fillCells(o.rect, cover);
}
for (const o of QUARTER_OBJECTS) if (ASSETS[o.asset].cover !== 'aucune') stand(o, ASSETS[o.asset].cover as CellKind);

/** Tout ce qui est posé : le mobilier écrit, puis les mâts des rues en ligne. */
const PLACED: MapObject[] = [...OBJECTS, ...QUARTER_OBJECTS, ...linePosts(LINES, (p) => {
  const cx = Math.floor(p.x), cz = Math.floor(p.z);
  return onMap(cx, cz) && ['trottoir', 'terre'].includes(GROUND_KINDS[ground[at(cx, cz)]]) && isFree(p);
})];

// --- Lieux ------------------------------------------------------------------------------

/** Angle de la façade, ou du dos. Entre -90 et 180 degrés sans biais, comme toujours. */
const headingOf = (o: MapObject, back = false): number => [0, Math.PI / 2, Math.PI, -Math.PI / 2][(o.rot + (back ? 2 : 0)) % 4] + (o.angle ?? 0);
function isFree(p: { x: number; z: number }): boolean { return cells[at(Math.floor(p.x), Math.floor(p.z))] === CELL_KINDS.indexOf('libre'); }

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
  const add = (id: string, kind: WalkSpot['kind'], pos: { x: number; z: number }, heading: number, seat = false, streetId: StreetId | null = nearest(pos)) => {
    if (seat || isFree(pos)) spots.push({ id, kind, pos, heading, seat, streetId });
  };
  const noDoor = /^(conteneur|grue|bateau|local_vide|relais|entrepot|planque)/;
  for (const b of BUILDINGS) {
    if (noDoor.test(b.asset)) continue;
    // Entrée du casino dans l'angle avant droit de son modèle : côté avenue Est, devant la zone à prendre.
    add(`porte:${b.id}`, 'porte', frontPoint(b, 0.5, b.asset === 'casino' ? 9 : 0), headingOf(b), false, b.streetId);
    // Un fumeur, dos au mur.
    if (planOf(b.id).smoker) add(`fumeur:${b.id}`, 'fumeur', frontPoint(b, 0.5, 2.5), headingOf(b), false, b.streetId);
  }
  for (const b of QUARTER_BUILDINGS) {
    const { blind, smoker } = quarterPlanOf(b.id)!;
    if (!blind) add(`porte:${b.id}`, 'porte', frontPoint(b, 1), headingOf(b), false, b.streetId);
    if (smoker) add(`fumeur:${b.id}`, 'fumeur', frontPoint(b, 1, 2.5), headingOf(b), false, b.streetId);
  }
  for (const o of [...OBJECTS, ...QUARTER_OBJECTS]) {
    const mid = { x: o.rect.cx + o.rect.w / 2, z: o.rect.cz + o.rect.d / 2 };
    if (o.asset === 'banc') add(o.id, 'banc', mid, headingOf(o), true);
    else if (o.asset === 'abribus') [-1.2, 0, 1.2].forEach((aside, n) => add(`${o.id}:${n}`, 'arret', frontPoint(o, 0.5, aside), headingOf(o)));
    else if (o.asset === 'terrasse') [0, 2.1, 4.2].forEach((a, n) => add(`${o.id}:${n}`, 'terrasse', { x: mid.x - Math.sin(a), z: mid.z - Math.cos(a) }, a, true));
    else if (o.asset === 'etal_marche') add(o.id, 'groupe', frontPoint(o, 0.5), headingOf(o, true));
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
    return { id, streetId: streetId!, buildingId: id, door: { x: r.cx + at.x, z: r.cz + at.z } };
  }),
  ...QUARTERS.flatMap((q) => Object.entries(q.shops ?? {})).map(([id, s]): ShopDef => {
    const b = QUARTER_BUILDINGS.find((x) => x.id === s.building);
    if (!b || !STREET_IDS.includes(s.front)) throw new Error(`Quartier mal écrit : ${id}, bâtiment ou rue à prendre inconnus`);
    return { id, streetId: s.front, buildingId: b.id, door: frontPoint(b, 1) };
  }),
];
const districts: DistrictDef[] = DISTRICT_IDS.map((id) => {
  const { rects, streets, gang, boss, bossStreet, contour, look = id as DistrictLook } = DISTRICT_PLAN[id];
  return { id, rect: { ...rects[0] }, rects: rects.map((r) => ({ ...r })), look, contour, streetIds: [...streets], gang, boss, bossStreet };
});

const roads = buildRoads(), walk = buildWalkGraph();
const laidJunctions = joinLines(LINES, roads, walk, WIDE_TURNS as Map<number, number>, (p) => {
  const cx = Math.floor(p.x), cz = Math.floor(p.z);
  return onMap(cx, cz) && GROUND_KINDS[ground[at(cx, cz)]] === 'route';
});
for (const c of roads.crosswalks) if (c.angle !== undefined) tiles.push({ id: `dalle_${tiles.length}`, asset: 'route_passage', rect: c.rect, rot: 0, angle: c.angle });

export const CITY: MapDef = {
  id: 'ville', x0: X0, z0: Z0, width: W, depth: D, origin: OLD, cells, ground, buildings: [...BUILDINGS, ...QUARTER_BUILDINGS], slants, deck, objects: PLACED, tiles,
  streetIds: STREET_IDS,
  streets: Object.fromEntries(STREET_IDS.map((id) => [id, (BANLIEUE.streets as Partial<Record<StreetId, StreetDef>>)[id] ?? (id in STREET_PLAN ? newStreet(id as NewStreetId) : frontStreet(id))])) as Record<StreetId, StreetDef>,
  heist, hideout: BANLIEUE.hideout, districts, relays, sites, shops, roads, laid: { streets: LINES.streets, junctions: laidJunctions }, walk, water: WATER.map((r) => ({ ...r })),
  walkSpots: buildWalkSpots(),
  homes: [], properties: [], services: [], ways: buildWays(LINES.streets), entrances: [], civics: [], towers: buildTowers(QUARTER_BUILDINGS),
};
Object.assign(CITY, buildEstate(CITY));
CITY.civics = buildCivics(CITY);
CITY.entrances = buildEntrances(CITY);
for (const p of CITY.properties) p.garageSlots = garageSlotsOf(CITY, p);
