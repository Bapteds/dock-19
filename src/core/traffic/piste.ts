/**
 * Piste d'essai, développement seulement (`?piste`) : à l'est de la ville, qui ne bouge pas. Ligne droite, slalom, épingle, carrefour, mur
 * à frôler, rue entre deux tours, herbe et trottoirs, voitures garées, objets légers, circulation.
 *
 * `layTrack(getMap())` avant la première partie, puis `enterTrack(ctx, modèle)` une fois la sortie lancée. `TRACK_SHAPES` : les rues, au
 * format `StreetShape` de `render/streets.ts`, à ajouter à celles de la ville.
 */
import { ASSETS, VEHICLES } from '../../data';
import { CELL_KINDS, GROUND_KINDS, type AssetId, type CellKind, type CellRect, type GroundKind, type Lane, type MapDef, type QuarterTurn, type SimContext, type Vec2, type Vehicle, type VehicleId } from '../types';
import { distance, isActive } from '../query';
import { vm } from './common';
import { spawnVehicle } from './index';

/** Taille ajoutée à la carte, demi-largeur d'une rue, décalage d'une voie, demi-carrefour, en mètres. */
const WIDTH = 132, DEPTH = 172, HALF = 5, SIDE = 2.5, NODE = 6;
/** Coins de la boucle, rue du milieu, rue transversale et retour de l'épingle, depuis le coin nord-ouest de la piste. */
const L = 16, R = 114, T = 28, B = 160, MID = 62, CROSS = 86, BACK = 106;
/** Rayon des coins de la boucle, sur l'axe. */
const BEND = 9;
/** Allure de la circulation, en m/s, dans les rues puis dans les carrefours. */
const PACE = 9, SLOW = 6;

const at = (x: number, z: number): Vec2 => ({ x, z });
/** Quart ou demi-tour autour de `c`, de l'angle `a` à `b`, en radians. */
const arc = (c: Vec2, r: number, a: number, b: number): Vec2[] => {
  const n = Math.max(3, Math.ceil((Math.abs(b - a) * r) / 2.5));
  return Array.from({ length: n + 1 }, (_, i) => at(c.x + Math.cos(a + ((b - a) * i) / n) * r, c.z + Math.sin(a + ((b - a) * i) / n) * r));
};
const Q = Math.PI / 2;
/** Carrefours, puis rues de l'un à l'autre : axe complet, coins arrondis compris. */
const NODES = [at(L, CROSS), at(MID, T), at(MID, B), at(MID, CROSS), at(MID, BACK)];
const HAIRPIN = (BACK - CROSS) / 2;
const ROADS: { id: string; from: number; to: number; path: Vec2[] }[] = [
  { id: 'droite_nord', from: 0, to: 1, path: [NODES[0], ...arc(at(L + BEND, T + BEND), BEND, Math.PI, 1.5 * Math.PI), NODES[1]] },
  { id: 'tours_slalom', from: 1, to: 2, path: [NODES[1], ...arc(at(R - BEND, T + BEND), BEND, -Q, 0), ...arc(at(R - BEND, B - BEND), BEND, 0, Q), NODES[2]] },
  { id: 'mur_droite', from: 2, to: 0, path: [NODES[2], ...arc(at(L + BEND, B - BEND), BEND, Q, Math.PI), NODES[0]] },
  { id: 'traverse', from: 0, to: 3, path: [NODES[0], NODES[3]] },
  { id: 'epingle', from: 3, to: 4, path: [NODES[3], ...arc(at(R - 24, CROSS + HAIRPIN), HAIRPIN, -Q, Q), NODES[4]] },
  { id: 'milieu_nord', from: 1, to: 3, path: [NODES[1], NODES[3]] },
  { id: 'milieu', from: 3, to: 4, path: [NODES[3], NODES[4]] },
  { id: 'milieu_sud', from: 4, to: 2, path: [NODES[4], NODES[2]] },
];

/** Obstacles : modèle, coin nord-ouest, quarts de tour. */
const THINGS: [AssetId, number, number, QuarterTurn][] = [
  // Deux tours serrent la rue du nord.
  ['tour_a', 76, 8, 0], ['tour_b', 76, 34, 0], ['immeuble_c', 92, 9, 0], ['immeuble_c', 94, 34, 0],
  // Mur à frôler, tout le long de la rue du sud.
  ...Array.from({ length: 28 }, (_, i): [AssetId, number, number, QuarterTurn] => ['muret', 28 + i * 2, B + HALF, 0]),
  // Slalom : des bornes sur l'axe de la rue de l'est, tous les 12 m.
  ...Array.from({ length: 8 }, (_, i): [AssetId, number, number, QuarterTurn] => ['borne', R, 48 + i * 12, 0]),
  // Objets légers à renverser, sur l'herbe à l'est de la ligne droite.
  ...Array.from({ length: 5 }, (_, i): [AssetId, number, number, QuarterTurn] => ['cloture', 34 + i * 2, 56, 0]),
  ['terrasse', 30, 66, 0], ['etal_marche', 40, 68, 0],
  // Voitures garées à pousser, et arbres qui ne bougent pas.
  ['voiture_b', 26, CROSS + 3, 1], ['voiture_c', 36, CROSS + 3, 1], ['camion', 44, 40, 0], ['taxi', 50, 40, 0],
  ['arbre', 30, 120, 0], ['arbre', 40, 126, 0], ['arbre', 48, 118, 0],
];

/** Où poser la voiture pour chaque essai, une fois `layTrack` passé. */
export const TRACK_SPOTS = {
  droite: { x: L - SIDE, z: 40, heading: 0 },
  slalom: { x: R, z: 40, heading: 0 },
  epingle: { x: MID + 8, z: CROSS + SIDE, heading: Q },
  carrefour: { x: MID - SIDE, z: 40, heading: 0 },
  mur: { x: MID - 10, z: B - SIDE, heading: -Q },
  tours: { x: MID + 8, z: T + SIDE, heading: Q },
  herbe: { x: 36, z: 44, heading: 0 },
} satisfies Record<string, { x: number; z: number; heading: number }>;
export type TrackSpot = keyof typeof TRACK_SPOTS;

/** Rues de la piste, au format `StreetShape` de `render/streets.ts`. Vide tant que la piste n'est pas posée. */
export const TRACK_SHAPES: {
  id: string; path: Vec2[]; curb: [number, number]; walk: [number, number]; bare: [boolean, boolean];
  lanes: { at: number; width: number; dir: 1 | -1 }[]; parking: [number, number][]; median: [number, number] | null; turn: [number, number] | null;
}[] = [];

/** Coin nord-ouest de la piste. null : pas posée. */
let origin: Vec2 | null = null;

/** Même tracé, à `side` mètres à droite, sans les `cut` premiers et derniers mètres. */
function offset(path: readonly Vec2[], side: number, cut: number): Vec2[] {
  const n = path.length, dir = (i: number) => { const a = path[i], b = path[i + 1], d = Math.hypot(b.x - a.x, b.z - a.z); return at((b.x - a.x) / d, (b.z - a.z) / d); };
  return path.map((p, i) => {
    const a = dir(Math.max(0, i - 1)), b = dir(Math.min(n - 2, i)), k = side / (1 + a.x * b.x + a.z * b.z), along = i === 0 ? cut : i === n - 1 ? -cut : 0;
    return at(p.x - (a.z + b.z) * k + a.x * along, p.z + (a.x + b.x) * k + a.z * along);
  });
}
const lengthOf = (p: readonly Vec2[]): number => p.reduce((sum, q, i) => (i ? sum + Math.hypot(q.x - p[i - 1].x, q.z - p[i - 1].z) : 0), 0);
/** Virage de la fin d'une voie au début de l'autre, par le point où leurs axes se coupent. */
function turn(a: Lane, b: Lane): Vec2[] {
  const p = a.points.at(-1)!, q = b.points[0], before = a.points.at(-2)!, d = Math.hypot(p.x - before.x, p.z - before.z), ux = (p.x - before.x) / d, uz = (p.z - before.z) / d;
  const ahead = (q.x - p.x) * ux + (q.z - p.z) * uz;
  if (Math.abs((q.x - p.x) * uz - (q.z - p.z) * ux) < 0.5) return [p, q];
  const c = at(p.x + ux * ahead, p.z + uz * ahead);
  return Array.from({ length: 7 }, (_, i) => { const t = i / 6, s = 1 - t; return at(s * s * p.x + 2 * s * t * c.x + t * t * q.x, s * s * p.z + 2 * s * t * c.z + t * t * q.z); });
}

/** Ajoute la piste à l'est de `map`, sur place : tout ce qui lit la carte la voit. À appeler avant la première partie. Une seconde fois : rien. */
export function layTrack(map: MapDef): void {
  if (origin) return;
  const from = map.x0 + map.width, width = map.width + WIDTH, { x0, z0, depth } = map, o = at(from, 0), put = (p: Vec2) => at(p.x + o.x, p.z + o.z);
  const soil = (kind: GroundKind) => GROUND_KINDS.indexOf(kind), index = (x: number, z: number) => (z - z0) * width + x - x0;
  const cells = new Uint8Array(width * depth), ground = new Uint8Array(width * depth).fill(soil('cour'));
  for (let z = 0; z < depth; z++) {
    cells.set(map.cells.subarray(z * map.width, (z + 1) * map.width), z * width);
    ground.set(map.ground.subarray(z * map.width, (z + 1) * map.width), z * width);
  }
  const fill = (r: CellRect, kind: CellKind) => { for (let z = r.cz; z < r.cz + r.d; z++) for (let x = r.cx; x < r.cx + r.w; x++) cells[index(x, z)] = CELL_KINDS.indexOf(kind); };
  // Un mur ferme le côté de la ville : on ne va d'une carte à l'autre qu'au chargement.
  fill({ cx: from + 2, cz: z0, w: 1, d: depth }, 'mur');

  // Chaussées et trottoirs : chaque case regarde à quelle distance passe l'axe le plus proche.
  for (let z = o.z; z < o.z + DEPTH; z++) for (let x = from + 3; x < from + WIDTH; x++) {
    const p = at(x + 0.5 - o.x, z + 0.5 - o.z);
    let gap = Infinity;
    for (const { path } of ROADS) for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i], dx = b.x - a.x, dz = b.z - a.z, t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz)));
      gap = Math.min(gap, Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t));
    }
    if (gap < HALF) ground[index(x, z)] = soil('route');
    else if (gap < HALF + 2) ground[index(x, z)] = soil('trottoir');
  }

  const objects = [...map.objects];
  THINGS.forEach(([asset, x, z, rot], i) => {
    const [w, d] = ASSETS[asset].cells, rect = { cx: x + o.x, cz: z + o.z, w: rot % 2 ? d : w, d: rot % 2 ? w : d }, { cover } = ASSETS[asset];
    objects.push({ id: `piste_${asset}_${i}`, asset, rect, rot });
    if (cover !== 'aucune') fill(rect, cover);
  });

  // Voies : deux par rue, puis toutes les façons de traverser chaque carrefour.
  const lanes = [...map.roads.lanes], junctions = [...map.roads.junctions], firstNode = junctions.length;
  const add = (points: Vec2[], junction: number | null, stopAt: number | null): Lane => {
    const [a, b] = points.slice(-2);
    const lane: Lane = { phase: Math.abs(b.x - a.x) > Math.abs(b.z - a.z) ? 0 : 1, id: lanes.length, points, length: lengthOf(points), speed: junction === null ? PACE : SLOW, heavy: true, next: [], opposite: null, junction, stopAt, entry: false };
    lanes.push(lane);
    return lane;
  };
  NODES.forEach((n, i) => junctions.push({ id: firstNode + i, rect: { cx: n.x + o.x - NODE, cz: n.z + o.z - NODE, w: NODE * 2, d: NODE * 2 }, control: i === 3 ? 'feux' : 'priorite', phases: 2, offset: 0 }));
  const roads: { from: number; to: number; lane: Lane }[] = [];
  for (const r of ROADS) {
    const path = r.path.map(put), back = [...path].reverse();
    const go = add(offset(path, SIDE, NODE), null, firstNode + r.to), come = add(offset(back, SIDE, NODE), null, firstNode + r.from);
    go.opposite = come.id; come.opposite = go.id;
    roads.push({ from: r.from, to: r.to, lane: go }, { from: r.to, to: r.from, lane: come });
    TRACK_SHAPES.push({
      id: `piste_${r.id}`, path, curb: [-HALF, HALF], walk: [2, 2], bare: [false, false],
      lanes: [{ at: -SIDE, width: HALF, dir: -1 }, { at: SIDE, width: HALF, dir: 1 }], parking: [], median: null, turn: null,
    });
  }
  for (const a of roads) for (const b of roads) {
    if (a.to !== b.from || a.lane.opposite === b.lane.id) continue;
    const across = add(turn(a.lane, b.lane), firstNode + a.to, null);
    across.next = [b.lane.id];
    a.lane.next.push(across.id);
  }
  Object.assign(map, { width, depth, cells, ground, objects, roads: { ...map.roads, lanes, junctions } });
  origin = o;
}

/** Pose la voiture du joueur sur la piste, lui au volant et ses hommes à côté. Pendant une sortie, `layTrack` déjà passé. Rappelée : change d'endroit. */
export function enterTrack(ctx: SimContext, model: VehicleId = 'voiture_a', spot: TrackSpot = 'droite'): Vehicle | null {
  const { mission, traffic } = ctx.state, team = mission?.units.filter((u) => u.faction === 'equipe' && isActive(u)) ?? [];
  if (!origin || !team.length) return null;
  for (const u of team) {
    for (const v of traffic.vehicles) v.seats = v.seats.map((id) => (id === u.id ? null : id));
    u.vehicleId = null;
  }
  const { x, z, heading } = TRACK_SPOTS[spot], pos = at(x + origin.x, z + origin.z);
  // Celle de l'essai d'avant laisse la place, et la circulation qui passait là aussi.
  traffic.vehicles = traffic.vehicles.filter((v) => vm(v).essai !== true && distance(v.pos, pos) > 12);
  const v = spawnVehicle(ctx, { model, pos, heading, role: 'equipe', mode: 'conduit', crew: team.slice(0, VEHICLES[model].seats) });
  if (v) vm(v).essai = true;
  return v;
}
