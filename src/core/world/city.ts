/**
 * La ville entière. Propriétaire : dev-monde. Rues, terrains et bâtiments neufs : `src/data/quartiers/`, lus par `lines/`, `shores.ts` et
 * `quarters.ts` ; bâtiments et mobilier de l'ancienne ville : `src/data/ville/`, lus par `town.ts` ; zones à prendre : `plan.ts` ; postes : `streets.ts`.
 */
import { ASSETS, QUARTERS } from '../../data';
import {
  CELL_KINDS, DISTRICT_IDS, GROUND_KINDS, STREET_IDS,
  type CellKind, type CellRect, type ContainerKind, type DistrictDef, type DistrictLook, type GroundKind, type MapDef, type MapObject, type Pose,
  type RelayDef, type RoadNetwork, type ShopDef, type SiteDef, type StreetDef, type StreetId, type WalkGraph, type WalkSpot,
} from '../types';
import { buildCivics } from './civicplan';
import { buildEstate } from './estate';
import { indoorSite, trainSite } from './stages';
import { garageSlotsOf } from './slots';
import { BANLIEUE, V1_STREETS } from './map';
import { BASIN, DISTRICT_PLAN, MAP, OLD_TOWN, SHOP_DOORS, STREET_PLAN, type NewStreetId } from './plan';
import { joinLines, linePosts, paintLines, readLines, roadside } from './lines';
import { layBases } from './lines/bases';
import { WIDE_TURNS } from './roads';
import { frontStreet, newStreet } from './streets';
import { BUILDINGS, OBJECTS, buildingOf, planOf } from './town';
import { buildEntrances, buildWays } from './ways';
import { boundsOf, cellsOf, frontPoint, nearestStreet, onPlacement } from '../query';
import { DECKS, LAMPS_MOVED, buildHouses, buildTowers, QUARTER_BUILDINGS, QUARTER_OBJECTS, quarterPlanOf, STOPS } from './quarters';
import { buildDeck, buildEnds, buildPiers, buildRails, type Works } from './deck';
import { windowSpot } from './home/window';
import { placeWindow } from './sheet';
import { buildVenues } from './venue/build';
import { cellsInside, layTerrains, ROAD_ENDS, SHORES, waterRects } from './shores';

const { cx: X0, cz: Z0, w: W, d: D } = MAP;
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

const onMap = (cx: number, cz: number) => cx >= X0 && cz >= Z0 && cx < X0 + W && cz < Z0 + D;
const wet = (cx: number, cz: number) => { ground[at(cx, cz)] = GROUND_KINDS.indexOf('eau'); cells[at(cx, cz)] = CELL_KINDS.indexOf('eau'); };
/** Cour d'un bâtiment, d'un mur à l'autre et un peu plus : son bord ondule, de sorte qu'aucun pâté de maisons ne dessine un rectangle. */
const YARD = { house: 3.4, car: 1.6, wave: 1.5 };
function yard(r: CellRect, reach: number): void {
  const far = Math.ceil(reach + YARD.wave), mid = { x: r.cx + r.w / 2, z: r.cz + r.d / 2 };
  for (let z = r.cz - far; z < r.cz + r.d + far; z++) for (let x = r.cx - far; x < r.cx + r.w + far; x++) {
    const p = { x: x + 0.5, z: z + 0.5 }, gap = Math.hypot(Math.max(r.cx - p.x, 0, p.x - r.cx - r.w), Math.max(r.cz - p.z, 0, p.z - r.cz - r.d)), turn = Math.atan2(p.z - mid.z, p.x - mid.x);
    if (onMap(x, z) && gap < reach + YARD.wave * Math.sin(3 * turn + r.cx) && ground[at(x, z)] === GROUND_KINDS.indexOf('herbe')) ground[at(x, z)] = GROUND_KINDS.indexOf('cour');
  }
}
// De l'herbe, les cours de l'ancienne ville, les terrains des quartiers, puis la mer. La rivière vient après les rues : ses ponts sont au sol.
for (const b of BUILDINGS) yard(b.rect, YARD.house);
for (const o of OBJECTS) if (ASSETS[o.asset].category === 'vehicule') yard(o.rect, YARD.car);
layTerrains((cx, cz, kind) => { if (onMap(cx, cz)) ground[at(cx, cz)] = GROUND_KINDS.indexOf(kind); });
for (const s of SHORES) if (s.id !== 'riviere') cellsInside(s.points, (cx, cz) => { if (onMap(cx, cz)) wet(cx, cz); });
const LINES = readLines(QUARTERS.flatMap((q) => q.streets), QUARTERS.flatMap((q) => q.junctions), new Set<string>());
paintLines(LINES, { cx: 0, cz: 0, w: 0, d: 0 }, (cx, cz, kind) => { ground[at(cx, cz)] = GROUND_KINDS.indexOf(kind); }, (cx, cz) => (onMap(cx, cz) ? GROUND_KINDS[ground[at(cx, cz)]] : null));
const LAID: ReadonlySet<number> = new Set(['route', 'trottoir', 'terre'].map((k) => GROUND_KINDS.indexOf(k as GroundKind)));
const nearRoad = roadside(LINES.streets);
for (const s of SHORES) if (s.id === 'riviere') cellsInside(s.points, (cx, cz) => { if (onMap(cx, cz) && !(LAID.has(ground[at(cx, cz)]) && nearRoad(cx + 0.5, cz + 0.5))) wet(cx, cz); });

// --- Bâtiments ----------------------------------------------------------------------

for (const b of BUILDINGS) {
  fillCells(b.rect, 'mur');
  if (!b.enterable) continue;
  const inside = { cx: b.rect.cx + 1, cz: b.rect.cz + 1, w: b.rect.w - 2, d: b.rect.d - 2 };
  fillCells(inside, 'libre');
  fillGround(inside, 'interieur');
}
for (const r of BANLIEUE.openings) fillCells(r, 'libre');
/** Case -> le mur en biais qui la remplit, sinon un de ceux qui la touchent. */
const slants = new Map<number, MapObject>();
/** Remplit les cases d'une chose posée à n'importe quel angle, et retient les biais. */
function stand(o: MapObject, kind: CellKind): void {
  const code = CELL_KINDS.indexOf(kind);
  cellsOf(o, (cx, cz) => {
    // Le plus haut garde la case : un grillage ou une table contre un mur n'y ouvre pas de jour.
    if (!onMap(cx, cz) || cells[at(cx, cz)] > code) return;
    cells[at(cx, cz)] = code;
    if (o.angle) slants.set(at(cx, cz), o); else slants.delete(at(cx, cz));
  });
  if (!o.angle) return;
  const b = boundsOf(o);
  // Toute case qui le touche, même d'un coin : `traffic/common.ts` mesure alors la distance au vrai mur.
  for (let cz = Math.floor(b.z0); cz < b.z1; cz++) for (let cx = Math.floor(b.x0); cx < b.x1; cx++) if (onMap(cx, cz) && !cells[at(cx, cz)] && onPlacement(o, { x: cx + 0.5, z: cz + 0.5 }, 0.71)) slants.set(at(cx, cz), o);
}
for (const b of QUARTER_BUILDINGS) stand(b, 'mur');
// Ponts : leurs rampes sont des murs au sol, bas tant qu'on voit par-dessus. Une glissière d'autoroute se longe, elle ne se traverse pas.
const deck = buildDeck(LINES.streets, (cx, cz) => (onMap(cx, cz) ? at(cx, cz) : null), (cx, cz, h) => { cells[at(cx, cz)] = CELL_KINDS.indexOf(h < 1.3 ? 'basse' : 'haute'); });
const works: Works = {
  deck, index: (cx, cz) => (onMap(cx, cz) ? at(cx, cz) : null),
  wall: (cx, cz, kind) => { if (onMap(cx, cz)) cells[at(cx, cz)] = CELL_KINDS.indexOf(kind); },
  ground: (x, z) => { const cx = Math.floor(x), cz = Math.floor(z); return onMap(cx, cz) ? GROUND_KINDS[ground[at(cx, cz)]] : null; },
};
buildRails(LINES.streets, works);
buildPiers(LINES.streets, works);
buildEnds(LINES.streets, ROAD_ENDS, works);

/** Cases locales des portes, façade puis mur arrière : celles des modèles, voir `assets.json`. */
const SITE_DOORS: Record<'entrepot_port' | 'bijouterie', { front: number[]; back: number[] }> = {
  entrepot_port: { front: [10, 11, 12, 13], back: [2, 3] },
  bijouterie: { front: [6, 7], back: [12] },
};
/** Conteneurs et gardes, en cases depuis le coin nord-ouest du bâtiment : ils le suivent. */
const SITE_FILL: Record<'entrepot_port' | 'bijouterie', { kind: ContainerKind; spots: [number, number][]; guards: [number, number][] }> = {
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
// Un coup sans plan n'est pas encore construit : il n'est nulle part. Ceux d'une nappe viennent après les immeubles.
const sites: SiteDef[] = (['entrepot_port', 'bijouterie'] as const).map((id) => {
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
// Un ponton se marche, au-dessus de l'eau seulement : sur le sable, il ne change rien.
for (const o of QUARTER_OBJECTS) if (DECKS.has(o.id)) cellsOf(o, (cx, cz) => {
  if (!onMap(cx, cz) || GROUND_KINDS[ground[at(cx, cz)]] !== 'eau') return;
  ground[at(cx, cz)] = GROUND_KINDS.indexOf('quai');
  cells[at(cx, cz)] = CELL_KINDS.indexOf('libre');
});
// Un grillage se traverse du regard, pas à pied : même case que l'eau.
for (const o of QUARTER_OBJECTS) if (ASSETS[o.asset].cover !== 'aucune') stand(o, ASSETS[o.asset].cover as CellKind); else if (STOPS.has(o.id)) stand(o, 'eau');

/** Tout ce qui est posé : le mobilier écrit, puis les mâts des rues en ligne. */
const PLACED: MapObject[] = [...OBJECTS, ...QUARTER_OBJECTS, ...linePosts(LINES, (p) => {
  const cx = Math.floor(p.x), cz = Math.floor(p.z);
  return onMap(cx, cz) && ['trottoir', 'terre'].includes(GROUND_KINDS[ground[at(cx, cz)]]) && isFree(p);
}, LAMPS_MOVED)];

// --- Lieux ------------------------------------------------------------------------------

/** Angle de la façade, ou du dos. Entre -90 et 180 degrés sans biais, comme toujours. */
const headingOf = (o: MapObject, back = false): number => [0, Math.PI / 2, Math.PI, -Math.PI / 2][(o.rot + (back ? 2 : 0)) % 4] + (o.angle ?? 0);
function isFree(p: { x: number; z: number }): boolean { return cells[at(Math.floor(p.x), Math.floor(p.z))] === CELL_KINDS.indexOf('libre'); }

function buildWalkSpots(): WalkSpot[] {
  const streets = [...V1_STREETS.map((id) => BANLIEUE.streets[id]), ...NEW_STREETS.map((id) => ({ id, band: STREET_PLAN[id].band }))];
  // Hors de l'ancienne ville, aucune : `query.streetAt` dirait de même.
  const nearest = (p: { x: number; z: number }): StreetId | null => {
    if (p.x < OLD_TOWN.cx || p.z < OLD_TOWN.cz || p.x >= OLD_TOWN.cx + OLD_TOWN.w || p.z >= OLD_TOWN.cz + OLD_TOWN.d) return null;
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

const roads: RoadNetwork = { lanes: [], junctions: [], crosswalks: [], gates: [] }, walk: WalkGraph = { nodes: [], links: [] };
const laidJunctions = joinLines(LINES, roads, walk, WIDE_TURNS as Map<number, number>, (p) => {
  const cx = Math.floor(p.x), cz = Math.floor(p.z);
  return onMap(cx, cz) && GROUND_KINDS[ground[at(cx, cz)]] === 'route';
});
for (const c of roads.crosswalks) if (c.angle !== undefined) tiles.push({ id: `dalle_${tiles.length}`, asset: 'route_passage', rect: c.rect, rot: 0, angle: c.angle });

layBases(roads, [...BUILDINGS, ...QUARTER_BUILDINGS]);

/** Point de voie le plus proche, tourné dans son sens : où attend une voiture qu'on vient chercher à une porte. */
function laneSpot(p: { x: number; z: number }): Pose {
  let best: Pose = { pos: { ...p }, heading: 0 }, gap = Infinity;
  for (const lane of roads.lanes) {
    if (lane.junction !== null) continue;
    for (let k = 1; k < lane.points.length; k++) {
      const a = lane.points[k - 1], b = lane.points[k], dx = b.x - a.x, dz = b.z - a.z, t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
      const pos = { x: a.x + dx * t, z: a.z + dz * t }, d = Math.hypot(pos.x - p.x, pos.z - p.z);
      if (d < gap) { gap = d; best = { pos, heading: Math.atan2(dx, dz) }; }
    }
  }
  return best;
}
const relays: RelayDef[] = NEW_STREETS.map((id) => {
  const { rect: r } = buildingOf(`relais_${id}`), { home } = STREET_PLAN[id], from = Math.min(home.cz, r.cz + r.d);
  // Devant sa porte, sur la file de son côté : le milieu de la voie la plus proche, dans son sens.
  const vehicleSpawn: Pose = laneSpot({ x: home.cx + home.w / 2, z: from });
  return {
    streetId: id, buildingId: `relais_${id}`, entrance: { cx: r.cx + 1, cz: r.cz + r.d, w: 6, d: 3 },
    // De la porte au bout de la chaussée, même si le relais recule.
    homeZone: { ...home, cz: from, d: home.cz + home.d - from }, vehicleSpawn,
  };
});
/** De la porte jusqu'à la voiture, trois cases de marge : la zone de retour d'un relais de quartier. */
const HOME_MARGIN = 3;
// Quartiers neufs : un bâtiment ordinaire, nommé par la rue à prendre (`fronts[].relay`), à n'importe quel angle.
for (const [streetId, { relay }] of QUARTERS.flatMap((q) => Object.entries(q.fronts ?? {}))) {
  if (relay === undefined) continue;
  const b = QUARTER_BUILDINGS.find((x) => x.id === relay);
  if (!b) throw new Error(`Quartier mal écrit : ${streetId}, relais inconnu ${relay}`);
  const door = frontPoint(b, 1.5), vehicleSpawn = laneSpot(door), { pos } = vehicleSpawn, cx = Math.floor(door.x), cz = Math.floor(door.z);
  const x0 = Math.min(cx, Math.floor(pos.x)) - HOME_MARGIN, z0 = Math.min(cz, Math.floor(pos.z)) - HOME_MARGIN;
  relays.push({
    streetId, buildingId: b.id, entrance: { cx: cx - 1, cz: cz - 1, w: 3, d: 3 }, vehicleSpawn,
    homeZone: { cx: x0, cz: z0, w: Math.max(cx, Math.floor(pos.x)) + HOME_MARGIN + 1 - x0, d: Math.max(cz, Math.floor(pos.z)) + HOME_MARGIN + 1 - z0 },
  });
}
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

export const CITY: MapDef = {
  id: 'ville', x0: X0, z0: Z0, width: W, depth: D, origin: { ...OLD_TOWN }, cells, ground, buildings: [...BUILDINGS, ...QUARTER_BUILDINGS], slants, deck, objects: PLACED, tiles,
  streetIds: STREET_IDS,
  streets: Object.fromEntries(STREET_IDS.map((id) => [id, (BANLIEUE.streets as Partial<Record<StreetId, StreetDef>>)[id] ?? (id in STREET_PLAN ? newStreet(id as NewStreetId) : frontStreet(id))])) as Record<StreetId, StreetDef>,
  heist, hideout: BANLIEUE.hideout, districts, relays, sites, shops, roads, laid: { streets: LINES.streets, junctions: laidJunctions }, walk, water: waterRects((cx, cz) => ground[at(cx, cz)] === GROUND_KINDS.indexOf('eau'), MAP, BASIN),
  walkSpots: buildWalkSpots(),
  homes: [], properties: [], services: [], ways: buildWays(LINES.streets), entrances: [], civics: [], towers: buildTowers(QUARTER_BUILDINGS),
};
// Après les immeubles : leur ordre fait celui des habitants.
const lieux = buildVenues(QUARTER_BUILDINGS, CITY.towers);
CITY.venues = lieux.venues;
CITY.towers.push(...lieux.towers, ...buildHouses(QUARTER_BUILDINGS));
CITY.sites.push(trainSite());
for (const [id, buildingId] of [['coffre_banque', 'affaires_bloc_bureaux_3'], ['vente_encheres', 'vieille_bloc_ville_60']] as const) {
  const tower = lieux.towers.find((t) => t.id === buildingId);
  if (tower) CITY.sites.push(indoorSite(id, tower, nearestStreet(CITY, tower.door)));
}
for (const t of CITY.towers) if (t.house) placeWindow(t.id, windowSpot(CITY, t));
Object.assign(CITY, buildEstate(CITY));
CITY.civics = buildCivics(CITY);
CITY.entrances = buildEntrances(CITY);
for (const p of CITY.properties) p.garageSlots = garageSlotsOf(CITY, p);
