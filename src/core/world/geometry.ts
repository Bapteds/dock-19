/**
 * Grille effective, chemins, vues et couvertures. Appelé très souvent : la grille est gardée en cache et les
 * tableaux de travail sont réutilisés. Le cache se déduit toujours de l'état : il ne change aucun résultat.
 */
import { COMBAT } from '../../data';
import { isActive } from '../query';
import type { Cell, CellKind, CellRect, CoverLevel, GameState, MapDef, MissionState, Vec2 } from '../types';

/** 0 libre, 1 basse, 2 haute, 3 mur. L'eau arrête la marche et laisse voir ; `dev-monde` lui donne son code avec la grande carte (pas de couverture). */
const CODE: Record<CellKind, number> = { libre: 0, basse: 1, haute: 2, mur: 3, eau: 1 };
/** Demi-largeur d'un homme, pour lisser les chemins sans frotter les murs. */
const BODY_RADIUS = 0.3;
const EPS = 1e-9;
const SQRT2 = Math.SQRT2;
const DX = [1, -1, 0, 0, 1, 1, -1, -1];
const DZ = [0, 0, 1, -1, 1, -1, 1, -1];

interface Grid {
  map: MapDef;
  mission: MissionState | null;
  props: number;
  containers: number;
  /** `memo.grille` : retraits en ville. Un retrait suivi d'un ajout ne change pas les longueurs. */
  removals: number;
  w: number;
  d: number;
  cells: Uint8Array;
  /** Numéro de zone connexe dans l'aire de jeu, 0 = obstacle ou hors de l'aire. */
  zone: Int16Array;
}
let cached: Grid | null = null;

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

function gridOf(state: GameState, map: MapDef): Grid {
  const mission = state.mission;
  const props = mission ? mission.props.length : 0;
  const containers = mission ? mission.containers.length : 0;
  const removals = mission ? Number(mission.memo.grille ?? 0) : 0;
  if (cached && cached.map === map && cached.mission === mission && cached.props === props && cached.removals === removals) {
    if (cached.containers === containers) return cached;
    // Un corps se traverse : la plupart des ajouts ne changent rien.
    let solid = containers < cached.containers;
    for (let i = cached.containers; i < containers && !solid; i++) solid = mission!.containers[i].kind !== 'corps';
    if (!solid) {
      cached.containers = containers;
      return cached;
    }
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
  const cells = new Uint8Array(size);
  for (let i = 0; i < size; i++) cells[i] = CODE[map.cells[i]];
  if (mission) {
    for (const p of mission.props) {
      for (let z = p.rect.cz; z < p.rect.cz + p.rect.d; z++) {
        for (let x = p.rect.cx; x < p.rect.cx + p.rect.w; x++) {
          if (x >= 0 && z >= 0 && x < w && z < d) cells[z * w + x] = Math.max(cells[z * w + x], CODE[p.kind]);
        }
      }
    }
    for (const c of mission.containers) {
      if (c.kind !== 'corps') cells[c.cell.cz * w + c.cell.cx] = Math.max(cells[c.cell.cz * w + c.cell.cx], CODE.basse);
    }
  }
  const area: CellRect = mission ? mission.area : { cx: 0, cz: 0, w, d };
  cached = { map, mission, props, containers, removals, w, d, cells, zone: labelZones(cells, w, d, area) };
  return cached;
}

function labelZones(cells: Uint8Array, w: number, d: number, area: CellRect): Int16Array {
  const zone = new Int16Array(w * d);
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
  return zone;
}

export function isWalkable(state: GameState, map: MapDef, cell: Cell): boolean {
  const { cx, cz } = cell;
  return cx >= 0 && cz >= 0 && cx < map.width && cz < map.depth && gridOf(state, map).cells[cz * map.width + cx] === 0;
}

function unitOnCell(state: GameState, cx: number, cz: number): boolean {
  if (!state.mission) return false;
  for (const u of state.mission.units) {
    if ((u.life === 'actif' || u.life === 'a_terre') && Math.floor(u.pos.x) === cx && Math.floor(u.pos.z) === cz) return true;
  }
  return false;
}

/** Index de la case libre la plus proche du point, dans la zone `zone` (0 = n'importe laquelle), ou -1. */
function nearestFree(g: Grid, p: Vec2, zone: number, unoccupiedIn: GameState | null): number {
  const cx = Math.floor(p.x), cz = Math.floor(p.z);
  const reach = Math.max(g.w, g.d) + Math.max(Math.abs(cx), Math.abs(cz));
  let best = -1, bestD = Infinity;
  for (let r = 0; r <= reach; r++) {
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
        best = i;
        bestD = dist;
      }
    }
  }
  return best;
}

/** Centre de la case libre, inoccupée et accessible depuis `reachableFrom` la plus proche de `wanted`. */
export function freeSpot(state: GameState, map: MapDef, wanted: Vec2, reachableFrom: Vec2): Vec2 {
  const g = gridOf(state, map);
  const origin = nearestFree(g, reachableFrom, 0, null);
  const zone = origin < 0 ? 0 : g.zone[origin];
  let i = nearestFree(g, wanted, zone, state);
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

/** Remplit `parent` de start à goal. Les deux sont dans la même zone : le chemin existe. */
function aStar(g: Grid, start: number, goal: number): boolean {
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
function trace(g: Grid, ax: number, az: number, bx: number, bz: number, min: number, ends: boolean, strict: boolean): number {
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
function walkableLine(g: Grid, ax: number, az: number, bx: number, bz: number): boolean {
  const len = Math.hypot(bx - ax, bz - az);
  if (len < EPS) return true;
  const ox = (-(bz - az) / len) * BODY_RADIUS, oz = ((bx - ax) / len) * BODY_RADIUS;
  return trace(g, ax, az, bx, bz, 1, true, true) < 0
    && trace(g, ax + ox, az + oz, bx + ox, bz + oz, 1, true, true) < 0
    && trace(g, ax - ox, az - oz, bx - ox, bz - oz, 1, true, true) < 0;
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
  if (!aStar(g, start, goal)) return null;

  let count = 0;
  for (let i = goal; i >= 0; i = parent[i]) queue[count++] = i;
  // queue[count - 1] = départ, queue[0] = arrivée. On garde un point quand la ligne droite ne passe plus.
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
      const c = queue[next - 1];
      const px = next === 1 ? endX : (c % w) + 0.5, pz = next === 1 ? endZ : Math.floor(c / w) + 0.5;
      if (!walkableLine(g, ax, az, px, pz)) break;
      next--;
    }
    const c = queue[next];
    ax = next === 0 ? endX : (c % w) + 0.5;
    az = next === 0 ? endZ : Math.floor(c / w) + 0.5;
    path.push({ x: ax, z: az });
    k = next;
  }
  if (!path.length) path.push({ x: endX, z: endZ });
  return path;
}

// --- Vues -----------------------------------------------------------------------

/** La case bloquante touche-t-elle la case du point ? */
function touches(g: Grid, blocker: number, p: Vec2): boolean {
  const bx = blocker % g.w, bz = Math.floor(blocker / g.w);
  return Math.abs(bx - Math.floor(p.x)) <= 1 && Math.abs(bz - Math.floor(p.z)) <= 1;
}

export function lineOfSight(state: GameState, map: MapDef, a: Vec2, b: Vec2): boolean {
  const g = gridOf(state, map);
  // Ordre fixe des deux bouts : la vue est réciproque.
  if (a.x > b.x || (a.x === b.x && a.z > b.z)) { const t = a; a = b; b = t; }
  const first = trace(g, a.x, a.z, b.x, b.z, 2, false, false);
  if (first < 0) return true;
  const last = trace(g, b.x, b.z, a.x, a.z, 2, false, false);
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
      if (trace(g, ax, az, bx, bz, 2, false, false) < 0) return true;
    }
  }
  return false;
}

// --- Couvertures ------------------------------------------------------------------

const FLANK_COS = Math.cos((COMBAT.cover.flankAngleDeg * Math.PI) / 180) - EPS;
const LEVELS: readonly CoverLevel[] = ['aucune', 'basse', 'haute', 'haute'];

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
  const found: { cell: Cell; score: number }[] = [];
  const spot: Vec2 = { x: 0, z: 0 };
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
    if (!around4) continue;
    let worst = threats.length ? Infinity : PROTECTION[LEVELS[around4]];
    let safe = true;
    for (const threat of threats) {
      let value = PROTECTION[LEVELS[coverCode(g, x, z, spot.x, spot.z, threat)]];
      if (!value && !lineOfSight(state, map, spot, threat)) value = PROTECTION.basse;
      if (!value) { safe = false; break; }
      if (value < worst) worst = value;
    }
    if (!safe) continue;
    if ((x !== homeX || z !== homeZ) && activeOnCell(state, x, z)) continue;
    if (fires.some((f) => Math.hypot(f.pos.x - spot.x, f.pos.z - spot.z) <= f.radius)) continue;
    // Au bord du rayon, une couverture haute ne vaut plus qu'une basse toute proche.
    const score = worst - (dist / Math.max(radius, 1)) * (PROTECTION.haute - PROTECTION.basse);
    found.push({ cell: { cx: x, cz: z }, score });
  }
  found.sort((p, q) => q.score - p.score || p.cell.cz - q.cell.cz || p.cell.cx - q.cell.cx);
  return found.map((f) => f.cell);
}

function activeOnCell(state: GameState, cx: number, cz: number): boolean {
  if (!state.mission) return false;
  for (const u of state.mission.units) {
    if (isActive(u) && Math.floor(u.pos.x) === cx && Math.floor(u.pos.z) === cz) return true;
  }
  return false;
}
