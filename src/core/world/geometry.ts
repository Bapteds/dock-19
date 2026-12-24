/**
 * Grille effective, chemins, vues et couvertures. Appelé très souvent : la grille est gardée en cache et les
 * tableaux de travail sont réutilisés. Le cache se déduit toujours de l'état : il ne change aucun résultat.
 */
import { ASSETS, COMBAT } from '../../data';
import { isActive } from '../query';
import type { ActiveHome, Cell, CellKind, CellRect, CoverLevel, GameState, MapDef, MissionState, Vec2 } from '../types';
import { civicDef, civicLayout } from './civicplan';
import { cellsUnder, parkedCars, type ParkedCar } from './garages';
import { layoutOf } from './home/interior';
import { buildWalkGraph, type WalkGraph } from './roads';

/** Dès `WALK_STOP` on ne marche plus, dès `COVER` on est à couvert, dès `SIGHT_STOP` on ne voit plus. */
const CODE: Record<CellKind, number> = { libre: 0, eau: 1, basse: 2, haute: 3, mur: 4 };
const WALK_STOP = 1, COVER = 2, SIGHT_STOP = 3;
/** Demi-largeur d'un homme, pour lisser les chemins sans frotter les murs. */
const BODY_RADIUS = 0.3;
const EPS = 1e-9;
const SQRT2 = Math.SQRT2;
const DX = [1, -1, 0, 0, 1, 1, -1, -1];
const DZ = [0, 0, 1, -1, 1, -1, 1, -1];

/** Réglages techniques, sans effet sur l'équilibrage. */
/** En ville, au-delà de cette distance, un trajet passe par les trottoirs : quatre fois moins cher, 4 % plus long en général. */
const LONG_PATH = 60;
/** Plus près, mêmes trottoirs si la recherche directe visite trop de cases. */
const MAX_VISITS = 4000;
/** Un coin de rue plus loin que ça n'est pas « à côté ». */
const NODE_REACH = 60;
/** Recherche d'une case libre : au-delà, le point demandé n'a pas de sens. */
const FREE_REACH = 25;
/** En ville, nombre d'abris proposés et de menaces regardées. */
const MAX_COVERS = 24, MAX_THREATS = 3;

interface Grid {
  map: MapDef;
  mission: MissionState | null;
  /** Aire de jeu au moment du calcul. */
  area: CellRect;
  props: number;
  containers: number;
  /** `memo.grille` : retraits en ville. Un retrait suivi d'un ajout ne change pas les longueurs. */
  removals: number;
  /** `traffic.gridVersion` et voitures prises sur la carte. */
  vehicles: number;
  taken: number;
  /** Voitures rangées et leur place : le même tableau tant que rien ne change. */
  parked: readonly ParkedCar[];
  /** Intérieur ouvert et sa version : voir `homes.active`. */
  home: ActiveHome | null;
  homeRevision: number;
  w: number;
  d: number;
  base: Uint8Array;
  cells: Uint8Array;
  /** Cases changées par rapport à la carte : index -> code. */
  over: Map<number, number>;
  /** Numéro de zone connexe dans l'aire de jeu, 0 = obstacle ou hors de l'aire. Seule l'égalité a un sens. */
  zone: Int32Array;
  labels: number;
}
/** Ce qu'il faut pour suivre une ligne droite : 0 = case libre. */
export type Floor = Pick<Grid, 'w' | 'd' | 'cells'>;
let cached: Grid | null = null;
/** Carte nue, calculée une fois. */
let baseMap: MapDef | null = null;
let baseCells = new Uint8Array(0);

// Tableaux de travail, à la taille de la carte.
let queue = new Int32Array(0);
let gScore = new Float64Array(0);
let parent = new Int32Array(0);
let opened = new Int32Array(0);
let closed = new Int32Array(0);
let stamp = 0;
let heapCell = new Int32Array(0);
let heapF = new Float64Array(0);
let heapSize = 0;

const sameRect = (a: CellRect, b: CellRect) => a.cx === b.cx && a.cz === b.cz && a.w === b.w && a.d === b.d;

function gridOf(state: GameState, map: MapDef): Grid {
  const { mission, traffic } = state;
  const props = mission ? mission.props.length : 0;
  const containers = mission ? mission.containers.length : 0;
  const removals = mission ? Number(mission.memo.grille ?? 0) : 0;
  const vehicles = traffic.gridVersion, taken = traffic.takenObjects.length, parked = parkedCars(state, map);
  const home = state.homes.active, homeRevision = home ? home.revision : 0;
  const g = cached;
  if (g && g.map === map && g.mission === mission && (!mission || sameRect(g.area, mission.area))) {
    if (g.props === props && g.removals === removals && g.vehicles === vehicles && g.taken === taken && g.parked === parked
      && g.home === home && g.homeRevision === homeRevision) {
      if (g.containers === containers) return g;
      // Un corps se traverse : la plupart des ajouts ne changent rien.
      let solid = containers < g.containers;
      for (let i = g.containers; i < containers && !solid; i++) solid = mission!.containers[i].kind !== 'corps';
      if (!solid) {
        g.containers = containers;
        return g;
      }
    }
    g.props = props;
    g.containers = containers;
    g.removals = removals;
    g.vehicles = vehicles;
    g.taken = taken;
    g.parked = parked;
    g.home = home;
    g.homeRevision = homeRevision;
    updateGrid(g, overrides(state, g));
    return g;
  }
  const { width: w, depth: d } = map;
  const size = w * d;
  if (queue.length !== size) {
    queue = new Int32Array(size);
    gScore = new Float64Array(size);
    parent = new Int32Array(size);
    opened = new Int32Array(size);
    closed = new Int32Array(size);
    heapCell = new Int32Array(size * 8);
    heapF = new Float64Array(size * 8);
    stamp = 0;
  }
  if (baseMap !== map) {
    baseMap = map;
    baseCells = Uint8Array.from(map.cells, (kind) => CODE[kind]);
  }
  const area: CellRect = mission ? { ...mission.area } : { cx: 0, cz: 0, w, d };
  const grid: Grid = {
    map, mission, area, props, containers, removals, vehicles, taken, parked, home, homeRevision, w, d,
    base: baseCells, cells: baseCells.slice(), over: new Map(), zone: new Int32Array(size), labels: 0,
  };
  grid.over = overrides(state, grid);
  for (const [i, code] of grid.over) grid.cells[i] = code;
  labelZones(grid);
  cached = grid;
  return grid;
}

/** Tout ce que l'état ajoute à la carte ou lui retire. */
function overrides(state: GameState, g: Grid): Map<number, number> {
  const { mission, traffic } = state;
  const { w, d, base } = g;
  const over = new Map<number, number>();
  const put = (x: number, z: number, code: number) => {
    if (x < 0 || z < 0 || x >= w || z >= d) return;
    const i = z * w + x;
    over.set(i, Math.max(over.get(i) ?? base[i], code));
  };
  if (traffic.takenObjects.length) {
    const gone = new Set(traffic.takenObjects);
    for (const o of g.map.objects) {
      if (!gone.has(o.id)) continue;
      for (let z = o.rect.cz; z < o.rect.cz + o.rect.d; z++) for (let x = o.rect.cx; x < o.rect.cx + o.rect.w; x++) over.set(z * w + x, 0);
    }
  }
  const home = state.homes.active;
  const def = home?.enteredBy ? g.map.homes.find((h) => h.id === home.homeId) : undefined;
  if (home && def) {
    // Intérieur ouvert, à sa vraie place : le bloc plein du bâtiment se creuse, cloisons et meubles s'y posent.
    const { interior: r } = def, { walls, furniture } = layoutOf(def);
    const set = (x: number, z: number, code: number) => over.set(z * w + x, code);
    for (let z = r.cz; z < r.cz + r.d; z++) for (let x = r.cx; x < r.cx + r.w; x++) set(x, z, CODE.libre);
    for (const c of walls) set(c.cx, c.cz, CODE.mur);
    for (const f of furniture) {
      if (f.cover === 'aucune') continue;
      for (let z = f.rect.cz; z < f.rect.cz + f.rect.d; z++) for (let x = f.rect.cx; x < f.rect.cx + f.rect.w; x++) set(x, z, CODE[f.cover]);
    }
    // De l'intérieur, la porte s'ouvre toujours. La fenêtre, seulement si on est passé par là.
    set(def.door.cx, def.door.cz, CODE.libre);
    if (home.enteredBy === 'fenetre') set(def.window.cx, def.window.cz, CODE.libre);
  }
  const civicId = mission?.sortie?.civic;
  if (civicId) {
    // V4. Lieu public joué : même principe. Le tour est un mur, porte comprise : on n'en sort que par `leaveCivic`. Hors de la
    // scène, rien ici ne tourne : la prison reste de l'eau.
    const { rect: s, interior: r } = civicDef(civicId), { walls, furniture } = civicLayout(civicId);
    const fill = (b: CellRect, code: number) => { for (let z = b.cz; z < b.cz + b.d; z++) for (let x = b.cx; x < b.cx + b.w; x++) over.set(z * w + x, code); };
    fill(s, CODE.mur);
    fill(r, CODE.libre);
    for (const c of walls) over.set(c.cz * w + c.cx, CODE.mur);
    for (const f of furniture) if (f.cover !== 'aucune') fill(f.rect, CODE[f.cover]);
  }
  // Une voiture qui roule n'est pas dans la grille : c'est elle qui évite.
  for (const v of traffic.vehicles) {
    if (v.mode !== 'gare' && v.mode !== 'abandonne' && v.mode !== 'epave') continue;
    // V4. Tirée ou portée par la dépanneuse : c'est le camion qui compte.
    if (v.memo.remorque !== undefined) continue;
    const { size, cover } = ASSETS[v.model];
    const sin = Math.sin(v.heading), cos = Math.cos(v.heading);
    const halfW = size[0] / 2, halfL = size[2] / 2, reach = Math.hypot(halfW, halfL);
    const code = cover === 'haute' ? CODE.haute : CODE.basse;
    for (let z = Math.floor(v.pos.z - reach); z <= v.pos.z + reach; z++) {
      for (let x = Math.floor(v.pos.x - reach); x <= v.pos.x + reach; x++) {
        const dx = x + 0.5 - v.pos.x, dz = z + 0.5 - v.pos.z;
        if (Math.abs(dx * sin + dz * cos) <= halfL && Math.abs(dx * cos - dz * sin) <= halfW) put(x, z, code);
      }
    }
  }
  for (const p of g.parked) cellsUnder(p, (x, z) => put(x, z, ASSETS[p.car.model].cover === 'haute' ? CODE.haute : CODE.basse));
  if (mission) {
    for (const p of mission.props) {
      for (let z = p.rect.cz; z < p.rect.cz + p.rect.d; z++) {
        for (let x = p.rect.cx; x < p.rect.cx + p.rect.w; x++) put(x, z, CODE[p.kind]);
      }
    }
    for (const c of mission.containers) if (c.kind !== 'corps') put(c.cell.cx, c.cell.cz, CODE.basse);
  }
  return over;
}

/** Ne touche qu'aux cases qui changent. Les zones ne sont refaites que si un passage se ferme ou s'ouvre. */
function updateGrid(g: Grid, over: Map<number, number>): void {
  const { cells, base, zone, w } = g;
  let relabel = false;
  const set = (i: number, code: number) => {
    const before = cells[i];
    if (before === code) return;
    cells[i] = code;
    const x = i % w, z = (i - x) / w;
    const { cx, cz, w: aw, d: ad } = g.area;
    if (relabel || (before === 0) === (code === 0) || x < cx || z < cz || x >= cx + aw || z >= cz + ad) return;
    if (code) {
      zone[i] = 0;
      relabel = splits(g, x, z);
      return;
    }
    let label = 0;
    for (let k = 0; k < 4; k++) {
      const near = zoneAt(g, x + DX[k], z + DZ[k]);
      if (!near || near === label) continue;
      if (label) relabel = true;
      label = near;
    }
    zone[i] = label || ++g.labels;
  };
  for (const i of g.over.keys()) if (!over.has(i)) set(i, base[i]);
  for (const [i, code] of over) set(i, code);
  g.over = over;
  if (relabel) labelZones(g);
}

function zoneAt(g: Grid, x: number, z: number): number {
  return x < 0 || z < 0 || x >= g.w || z >= g.d ? 0 : g.zone[z * g.w + x];
}
/** Tour de la case, dans l'ordre : côtés aux rangs pairs. */
const RING_X = [1, 1, 0, -1, -1, -1, 0, 1];
const RING_Z = [0, 1, 1, 1, 0, -1, -1, -1];
/** Cette case vient d'être bouchée : ses voisines libres se rejoignent-elles encore en la contournant de près ? */
function splits(g: Grid, x: number, z: number): boolean {
  let groups = 0;
  for (let k = 0; k < 8; k += 2) {
    if (!zoneAt(g, x + RING_X[k], z + RING_Z[k])) continue;
    // Un groupe commence là où le voisin d'avant, ou le coin entre les deux, est bouché.
    const corner = (k + 7) % 8, side = (k + 6) % 8;
    if (!zoneAt(g, x + RING_X[corner], z + RING_Z[corner]) || !zoneAt(g, x + RING_X[side], z + RING_Z[side])) groups++;
  }
  return groups > 1;
}

function labelZones(g: Grid): void {
  const { cells, zone, area, w, d } = g;
  zone.fill(0);
  const x0 = Math.max(0, area.cx), z0 = Math.max(0, area.cz);
  const x1 = Math.min(w, area.cx + area.w), z1 = Math.min(d, area.cz + area.d);
  let label = 0;
  for (let sz = z0; sz < z1; sz++) {
    for (let sx = x0; sx < x1; sx++) {
      const start = sz * w + sx;
      if (cells[start] || zone[start]) continue;
      label++;
      let head = 0, tail = 0;
      queue[tail++] = start;
      zone[start] = label;
      while (head < tail) {
        const i = queue[head++];
        const x = i % w, z = (i - x) / w;
        for (let k = 0; k < 4; k++) {
          const nx = x + DX[k], nz = z + DZ[k];
          if (nx < x0 || nz < z0 || nx >= x1 || nz >= z1) continue;
          const n = nz * w + nx;
          if (cells[n] || zone[n]) continue;
          zone[n] = label;
          queue[tail++] = n;
        }
      }
    }
  }
  g.labels = label;
}

export function isWalkable(state: GameState, map: MapDef, cell: Cell): boolean {
  const { cx, cz } = cell;
  return cx >= 0 && cz >= 0 && cx < map.width && cz < map.depth && gridOf(state, map).cells[cz * map.width + cx] === 0;
}

/** V3. Arrête une balle : mur ou couverture haute, intérieur ouvert compris. */
export function stopsShot(state: GameState, map: MapDef, cell: Cell): boolean {
  const { cx, cz } = cell;
  return cx < 0 || cz < 0 || cx >= map.width || cz >= map.depth || gridOf(state, map).cells[cz * map.width + cx] >= CODE.haute;
}

function unitOnCell(state: GameState, cx: number, cz: number): boolean {
  if (!state.mission) return false;
  for (const u of state.mission.units) {
    if ((u.life === 'actif' || u.life === 'a_terre') && Math.floor(u.pos.x) === cx && Math.floor(u.pos.z) === cz) return true;
  }
  return false;
}

/** Index de la case libre la plus proche du point, dans la zone `zone` (0 = n'importe laquelle), ou -1. */
function nearestFree(g: Grid, p: Vec2, zone: number, unoccupiedIn: GameState | null, accept?: (spot: Vec2) => boolean): number {
  const cx = Math.floor(p.x), cz = Math.floor(p.z);
  let best = -1, bestD = Infinity;
  for (let r = 0; r <= FREE_REACH; r++) {
    // Toute case de l'anneau r est au moins à r - 1 du point.
    if (best >= 0 && (r - 1) * (r - 1) > bestD) break;
    for (let z = cz - r; z <= cz + r; z++) {
      if (z < 0 || z >= g.d) continue;
      const step = z === cz - r || z === cz + r ? 1 : 2 * r;
      for (let x = cx - r; x <= cx + r; x += step) {
        if (x < 0 || x >= g.w) continue;
        const i = z * g.w + x;
        if (g.zone[i] === 0 || (zone && g.zone[i] !== zone)) continue;
        const dist = (x + 0.5 - p.x) ** 2 + (z + 0.5 - p.z) ** 2;
        if (dist >= bestD || (unoccupiedIn && unitOnCell(unoccupiedIn, x, z))) continue;
        if (accept && !accept({ x: x + 0.5, z: z + 0.5 })) continue;
        best = i;
        bestD = dist;
      }
    }
  }
  return best;
}

/**
 * Centre de la case libre, inoccupée et accessible depuis `reachableFrom` la plus proche de `wanted`. `accept` : condition
 * de plus sur la place, oubliée si aucune ne la remplit.
 */
export function freeSpot(state: GameState, map: MapDef, wanted: Vec2, reachableFrom: Vec2, accept?: (spot: Vec2) => boolean): Vec2 {
  const g = gridOf(state, map);
  const origin = nearestFree(g, reachableFrom, 0, null);
  const zone = origin < 0 ? 0 : g.zone[origin];
  let i = nearestFree(g, wanted, zone, state, accept);
  if (i < 0 && accept) i = nearestFree(g, wanted, zone, state);
  if (i < 0) i = origin;
  return i < 0 ? { ...wanted } : { x: (i % g.w) + 0.5, z: Math.floor(i / g.w) + 0.5 };
}

// --- Chemins ------------------------------------------------------------------

function heapPush(cell: number, f: number): void {
  let i = heapSize++;
  while (i > 0) {
    const up = (i - 1) >> 1;
    if (heapF[up] <= f) break;
    heapF[i] = heapF[up];
    heapCell[i] = heapCell[up];
    i = up;
  }
  heapF[i] = f;
  heapCell[i] = cell;
}
function heapPop(): number {
  const top = heapCell[0];
  heapSize--;
  if (heapSize > 0) {
    const f = heapF[heapSize], cell = heapCell[heapSize];
    let i = 0;
    for (;;) {
      let child = 2 * i + 1;
      if (child >= heapSize) break;
      if (child + 1 < heapSize && heapF[child + 1] < heapF[child]) child++;
      if (heapF[child] >= f) break;
      heapF[i] = heapF[child];
      heapCell[i] = heapCell[child];
      i = child;
    }
    heapF[i] = f;
    heapCell[i] = cell;
  }
  return top;
}

/** Remplit `parent` de start à goal. Les deux sont dans la même zone : le chemin existe. Faux après `limit` cases. */
function aStar(g: Grid, start: number, goal: number, limit = Infinity): boolean {
  const { w, zone } = g;
  const label = zone[start];
  const gx = goal % w, gz = Math.floor(goal / w);
  stamp++;
  heapSize = 0;
  gScore[start] = 0;
  parent[start] = -1;
  opened[start] = stamp;
  heapPush(start, 0);
  while (heapSize > 0) {
    const cur = heapPop();
    if (cur === goal) return true;
    if (closed[cur] === stamp) continue;
    closed[cur] = stamp;
    if (--limit < 0) return false;
    const x = cur % w, z = (cur - x) / w;
    for (let k = 0; k < 8; k++) {
      const nx = x + DX[k], nz = z + DZ[k];
      if (nx < 0 || nz < 0 || nx >= w || nz >= g.d) continue;
      const n = nz * w + nx;
      if (zone[n] !== label || closed[n] === stamp) continue;
      // Pas de coupe des coins.
      if (k >= 4 && (zone[z * w + nx] !== label || zone[nz * w + x] !== label)) continue;
      const cost = gScore[cur] + (k < 4 ? 1 : SQRT2);
      if (opened[n] === stamp && cost >= gScore[n] - EPS) continue;
      opened[n] = stamp;
      gScore[n] = cost;
      parent[n] = cur;
      const ax = Math.abs(nx - gx), az = Math.abs(nz - gz);
      heapPush(n, cost + Math.max(ax, az) + (SQRT2 - 1) * Math.min(ax, az));
    }
  }
  return false;
}

/**
 * Première case de code >= `min` traversée par le segment, ou -1. Hors de la carte compte comme un mur.
 * `ends` : les cases de départ et d'arrivée comptent aussi. Un passage exact par un coin est bloqué
 * si les deux cases voisines bloquent (`strict` : si une seule bloque).
 */
function trace(g: Floor, ax: number, az: number, bx: number, bz: number, min: number, ends: boolean, strict: boolean): number {
  const { w, d, cells } = g;
  let x = Math.floor(ax), z = Math.floor(az);
  const ex = Math.floor(bx), ez = Math.floor(bz);
  if (x < 0 || z < 0 || x >= w || z >= d || ex < 0 || ez < 0 || ex >= w || ez >= d) return 0;
  if (ends && cells[z * w + x] >= min) return z * w + x;
  const dx = bx - ax, dz = bz - az;
  const sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
  const stepX = dx ? Math.abs(1 / dx) : Infinity, stepZ = dz ? Math.abs(1 / dz) : Infinity;
  let tx = dx ? (dx > 0 ? x + 1 - ax : ax - x) * stepX : Infinity;
  let tz = dz ? (dz > 0 ? z + 1 - az : az - z) * stepZ : Infinity;
  let left = Math.abs(ex - x) + Math.abs(ez - z);
  while (left > 0) {
    if (x !== ex && z !== ez && Math.abs(tx - tz) < EPS) {
      const i = z * w + x + sx, j = (z + sz) * w + x;
      const bi = cells[i] >= min, bj = cells[j] >= min;
      if (strict ? bi || bj : bi && bj) return bi ? i : j;
      x += sx; z += sz;
      tx += stepX; tz += stepZ;
      left -= 2;
    } else if (z === ez || (x !== ex && tx < tz)) {
      x += sx; tx += stepX; left--;
    } else {
      z += sz; tz += stepZ; left--;
    }
    if (left <= 0 && !ends) return -1;
    const i = z * w + x;
    if (cells[i] >= min) return i;
  }
  return -1;
}

/** Un homme peut marcher tout droit de a à b. */
export function walkableLine(g: Floor, ax: number, az: number, bx: number, bz: number): boolean {
  const len = Math.hypot(bx - ax, bz - az);
  if (len < EPS) return true;
  const ox = (-(bz - az) / len) * BODY_RADIUS, oz = ((bx - ax) / len) * BODY_RADIUS;
  return trace(g, ax, az, bx, bz, WALK_STOP, true, true) < 0
    && trace(g, ax + ox, az + oz, bx + ox, bz + oz, WALK_STOP, true, true) < 0
    && trace(g, ax - ox, az - oz, bx - ox, bz - oz, WALK_STOP, true, true) < 0;
}

export function findPath(state: GameState, map: MapDef, from: Vec2, to: Vec2): Vec2[] | null {
  const g = gridOf(state, map);
  const { w } = g;
  const start = nearestFree(g, from, 0, null);
  if (start < 0) return null;
  const goal = nearestFree(g, to, g.zone[start], null);
  if (goal < 0) return null;
  const exact = Math.floor(to.x) === goal % w && Math.floor(to.z) === Math.floor(goal / w);
  const endX = exact ? to.x : (goal % w) + 0.5, endZ = exact ? to.z : Math.floor(goal / w) + 0.5;
  const inside = Math.floor(from.x) === start % w && Math.floor(from.z) === Math.floor(start / w);
  if (inside && Math.hypot(endX - from.x, endZ - from.z) <= COMBAT.move.arriveRadius) return [];
  if (inside && (start === goal || walkableLine(g, from.x, from.z, endX, endZ))) return [{ x: endX, z: endZ }];
  // Du départ (à la fin du tableau) à l'arrivée. On garde un point quand la ligne droite ne passe plus.
  let cells: ArrayLike<number> = queue;
  let count = 0;
  const inCity = !!state.mission?.sortie;
  const far = inCity && Math.hypot(endX - from.x, endZ - from.z) > LONG_PATH;
  const found = !far && aStar(g, start, goal, inCity ? MAX_VISITS : Infinity);
  const detour = found ? null : longPath(g, start, goal);
  if (detour) {
    cells = detour;
    count = detour.length;
  } else {
    // Aucun coin de rue ne convient : la recherche va au bout.
    if (!found && !aStar(g, start, goal)) return null;
    for (let i = goal; i >= 0; i = parent[i]) queue[count++] = i;
  }
  const path: Vec2[] = [];
  let ax = from.x, az = from.z;
  let k = count - 1;
  if (!inside) {
    ax = (start % w) + 0.5;
    az = Math.floor(start / w) + 0.5;
    path.push({ x: ax, z: az });
  }
  while (k > 0) {
    let next = k - 1;
    while (next > 0) {
      const c = cells[next - 1];
      const px = next === 1 ? endX : (c % w) + 0.5, pz = next === 1 ? endZ : Math.floor(c / w) + 0.5;
      if (!walkableLine(g, ax, az, px, pz)) break;
      next--;
    }
    const c = cells[next];
    ax = next === 0 ? endX : (c % w) + 0.5;
    az = next === 0 ? endZ : Math.floor(c / w) + 0.5;
    path.push({ x: ax, z: az });
    k = next;
  }
  if (!path.length) path.push({ x: endX, z: endZ });
  return path;
}

let walkGraph: WalkGraph | null = null;

/**
 * Long trajet en ville : de coin de rue en coin de rue par les trottoirs, puis un A* court par tronçon. Rend les cases
 * de l'arrivée au départ, ou null si aucun coin de rue ne convient.
 */
function longPath(g: Grid, start: number, goal: number): number[] | null {
  const { nodes, links } = (walkGraph ??= buildWalkGraph());
  const { w, zone } = g;
  const label = zone[start];
  const sx = (start % w) + 0.5, sz = Math.floor(start / w) + 0.5;
  const gx = (goal % w) + 0.5, gz = Math.floor(goal / w) + 0.5;
  // Un détour est probable avant de rejoindre la rue : ces deux bouts comptent un peu plus que leur longueur.
  const near = (n: Vec2, x: number, z: number) => {
    const far = Math.hypot(n.x - x, n.z - z);
    return far <= NODE_REACH ? far * 1.1 : Infinity;
  };
  const cost = nodes.map((n) => near(n, sx, sz));
  const from = nodes.map(() => -1);
  const done = nodes.map(() => false);
  let last = -1, total = Infinity;
  for (;;) {
    let cur = -1;
    for (let i = 0; i < nodes.length; i++) if (!done[i] && cost[i] < (cur < 0 ? Infinity : cost[cur])) cur = i;
    if (cur < 0 || cost[cur] >= total) break;
    done[cur] = true;
    const finish = cost[cur] + near(nodes[cur], gx, gz);
    if (finish < total) { total = finish; last = cur; }
    for (const { to, cost: step } of links[cur]) {
      if (cost[cur] + step >= cost[to]) continue;
      cost[to] = cost[cur] + step;
      from[to] = cur;
    }
  }
  if (last < 0) return null;
  const stops = [goal];
  for (let i = last; i >= 0; i = from[i]) {
    const cell = nearestFree(g, nodes[i], label, null);
    if (cell >= 0) stops.push(cell);
  }
  stops.push(start);
  const cells = [goal];
  // De l'arrivée vers le départ : `parent` se remonte dans ce sens.
  for (let i = 1; i < stops.length; i++) {
    const a = stops[i], b = stops[i - 1];
    if (a === b) continue;
    if (!walkableLine(g, (a % w) + 0.5, Math.floor(a / w) + 0.5, (b % w) + 0.5, Math.floor(b / w) + 0.5)) {
      if (!aStar(g, a, b)) return null;
      for (let c = parent[b]; c >= 0 && c !== a; c = parent[c]) cells.push(c);
    }
    cells.push(a);
  }
  return cells;
}

// --- Vues -----------------------------------------------------------------------

/** La case bloquante touche-t-elle la case du point ? */
function touches(g: Grid, blocker: number, p: Vec2): boolean {
  const bx = blocker % g.w, bz = Math.floor(blocker / g.w);
  return Math.abs(bx - Math.floor(p.x)) <= 1 && Math.abs(bz - Math.floor(p.z)) <= 1;
}

/** Un nuage coupe la vue, sauf entre deux hommes au contact. */
function inSmoke(mission: MissionState, a: Vec2, b: Vec2): boolean {
  const dx = b.x - a.x, dz = b.z - a.z;
  const len2 = dx * dx + dz * dz;
  if (len2 <= COMBAT.smoke.sightInside ** 2) return false;
  return mission.smokes.some(({ pos, radius }) => {
    const t = Math.max(0, Math.min(1, ((pos.x - a.x) * dx + (pos.z - a.z) * dz) / len2));
    return Math.hypot(a.x + dx * t - pos.x, a.z + dz * t - pos.z) < radius;
  });
}

export function lineOfSight(state: GameState, map: MapDef, a: Vec2, b: Vec2): boolean {
  const g = gridOf(state, map);
  if (state.mission && state.mission.smokes.length && inSmoke(state.mission, a, b)) return false;
  // Ordre fixe des deux bouts : la vue est réciproque.
  if (a.x > b.x || (a.x === b.x && a.z > b.z)) { const t = a; a = b; b = t; }
  const first = trace(g, a.x, a.z, b.x, b.z, SIGHT_STOP, false, false);
  if (first < 0) return true;
  const last = trace(g, b.x, b.z, a.x, a.z, SIGHT_STOP, false, false);
  const leanA = touches(g, first, a), leanB = last >= 0 && touches(g, last, b);
  if (!leanA && !leanB) return false;
  for (let i = leanA ? 0 : 4; i < 5; i++) {
    let ax = a.x, az = a.z;
    if (i < 4) {
      const cx = Math.floor(a.x) + DX[i], cz = Math.floor(a.z) + DZ[i];
      if (cx < 0 || cz < 0 || cx >= g.w || cz >= g.d || g.cells[cz * g.w + cx]) continue;
      ax = cx + 0.5; az = cz + 0.5;
    }
    for (let j = leanB ? 0 : 4; j < 5; j++) {
      let bx = b.x, bz = b.z;
      if (j < 4) {
        const cx = Math.floor(b.x) + DX[j], cz = Math.floor(b.z) + DZ[j];
        if (cx < 0 || cz < 0 || cx >= g.w || cz >= g.d || g.cells[cz * g.w + cx]) continue;
        bx = cx + 0.5; bz = cz + 0.5;
      }
      if (trace(g, ax, az, bx, bz, SIGHT_STOP, false, false) < 0) return true;
    }
  }
  return false;
}

// --- Couvertures ------------------------------------------------------------------

const FLANK_COS = Math.cos((COMBAT.cover.flankAngleDeg * Math.PI) / 180) - EPS;
const LEVELS: readonly CoverLevel[] = ['aucune', 'aucune', 'basse', 'haute', 'haute'];

/** Code du meilleur obstacle entre la case du point et le tireur ; 0 = contourné. */
function coverCode(g: Grid, cx: number, cz: number, tx: number, tz: number, from: Vec2): number {
  const dx = from.x - tx, dz = from.z - tz;
  const len = Math.hypot(dx, dz);
  if (len < EPS) return 0;
  let best = 0;
  for (let k = 0; k < 4; k++) {
    if ((dx * DX[k] + dz * DZ[k]) / len < FLANK_COS) continue;
    const x = cx + DX[k], z = cz + DZ[k];
    if (x < 0 || z < 0 || x >= g.w || z >= g.d) continue;
    // Un tireur sur la case d'à côté n'a plus rien entre lui et sa cible.
    if (x === Math.floor(from.x) && z === Math.floor(from.z)) continue;
    const code = g.cells[z * g.w + x];
    if (code > best) best = code;
  }
  return best;
}

export function coverAgainst(state: GameState, map: MapDef, target: Vec2, from: Vec2): CoverLevel {
  return LEVELS[coverCode(gridOf(state, map), Math.floor(target.x), Math.floor(target.z), target.x, target.z, from)];
}

function bestAround(g: Grid, cx: number, cz: number): number {
  let best = 0;
  for (let k = 0; k < 4; k++) {
    const x = cx + DX[k], z = cz + DZ[k];
    if (x < 0 || z < 0 || x >= g.w || z >= g.d) continue;
    const code = g.cells[z * g.w + x];
    if (code > best) best = code;
  }
  return best;
}

export function coverAt(state: GameState, map: MapDef, cell: Cell): CoverLevel {
  const { cx, cz } = cell;
  const g = gridOf(state, map);
  if (cx < 0 || cz < 0 || cx >= g.w || cz >= g.d || g.cells[cz * g.w + cx]) return 'aucune';
  return LEVELS[bestAround(g, cx, cz)];
}

const PROTECTION: Record<CoverLevel, number> = { aucune: 0, basse: COMBAT.cover.basse, haute: COMBAT.cover.haute };

/**
 * Cases atteignables à pied sans grand détour, protégées de chaque menace. Une menace qui ne voit pas la case
 * compte comme une couverture basse : on y est à l'abri, mais on n'y riposte pas.
 */
export function findCover(state: GameState, map: MapDef, around: Vec2, threats: Vec2[], radius: number): Cell[] {
  const g = gridOf(state, map);
  const { w, d } = g;
  const start = nearestFree(g, around, 0, null);
  if (start < 0) return [];
  const label = g.zone[start];
  const homeX = Math.floor(around.x), homeZ = Math.floor(around.z);
  const maxSteps = Math.ceil(radius * 2);
  const found: { cell: Cell; score: number; open: boolean }[] = [];
  const spot: Vec2 = { x: 0, z: 0 };
  const inCity = !!state.mission?.sortie;
  if (inCity && threats.length > MAX_THREATS) {
    const far = (t: Vec2) => (t.x - around.x) ** 2 + (t.z - around.z) ** 2;
    threats = [...threats].sort((p, q) => far(p) - far(q)).slice(0, MAX_THREATS);
  }
  const fires = state.mission ? state.mission.fires : [];
  stamp++;
  let head = 0, tail = 0;
  queue[tail++] = start;
  opened[start] = stamp;
  gScore[start] = 0;
  while (head < tail) {
    const i = queue[head++];
    const x = i % w, z = (i - x) / w;
    if (gScore[i] < maxSteps) {
      for (let k = 0; k < 4; k++) {
        const nx = x + DX[k], nz = z + DZ[k];
        if (nx < 0 || nz < 0 || nx >= w || nz >= d) continue;
        const n = nz * w + nx;
        if (g.zone[n] !== label || opened[n] === stamp) continue;
        opened[n] = stamp;
        gScore[n] = gScore[i] + 1;
        queue[tail++] = n;
      }
    }
    spot.x = x + 0.5;
    spot.z = z + 0.5;
    const dist = Math.hypot(spot.x - around.x, spot.z - around.z);
    if (dist > radius) continue;
    const around4 = bestAround(g, x, z);
    if (around4 < COVER) continue;
    let worst = threats.length ? Infinity : PROTECTION[LEVELS[around4]];
    // Contourné, il reste l'espoir de ne pas être vu : vérifié plus bas, sur les meilleures cases d'abord.
    let open = false;
    for (const threat of threats) {
      let value = PROTECTION[LEVELS[coverCode(g, x, z, spot.x, spot.z, threat)]];
      if (!value) { open = true; value = PROTECTION.basse; }
      if (value < worst) worst = value;
    }
    if ((x !== homeX || z !== homeZ) && activeOnCell(state, x, z)) continue;
    if (fires.some((f) => Math.hypot(f.pos.x - spot.x, f.pos.z - spot.z) <= f.radius)) continue;
    // Au bord du rayon, une couverture haute ne vaut plus qu'une basse toute proche.
    const score = worst - (dist / Math.max(radius, 1)) * (PROTECTION.haute - PROTECTION.basse);
    found.push({ cell: { cx: x, cz: z }, score, open });
  }
  found.sort((p, q) => q.score - p.score || p.cell.cz - q.cell.cz || p.cell.cx - q.cell.cx);
  const cells: Cell[] = [];
  for (const { cell, open } of found) {
    if (inCity && cells.length >= MAX_COVERS) break;
    if (open) {
      const p = { x: cell.cx + 0.5, z: cell.cz + 0.5 };
      if (threats.some((t) => !PROTECTION[LEVELS[coverCode(g, cell.cx, cell.cz, p.x, p.z, t)]] && lineOfSight(state, map, p, t))) continue;
    }
    cells.push(cell);
  }
  return cells;
}

function activeOnCell(state: GameState, cx: number, cz: number): boolean {
  if (!state.mission) return false;
  for (const u of state.mission.units) {
    if (isActive(u) && Math.floor(u.pos.x) === cx && Math.floor(u.pos.z) === cz) return true;
  }
  return false;
}
