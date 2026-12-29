/**
 * Grille effective, chemins, vues et couvertures. Appelé très souvent : la grille est gardée en cache et les
 * tableaux de travail sont réutilisés. Le cache se déduit toujours de l'état : il ne change aucun résultat.
 *
 * La grille ne couvre que la fenêtre (`mission.area`, voir `window.ts`), pas la carte entière. Dans ce fichier, un index et les
 * coordonnées de case `x`, `z` d'une fonction interne partent du coin de la fenêtre (`g.x0`, `g.z0`) ; les `Vec2` et les `Cell`
 * reçus et rendus sont toujours ceux de la carte. Hors de la fenêtre, seule la carte nue répond.
 */
import { ASSETS, COMBAT } from '../../data';
import { cellIndex, inMap, INSIDE, isActive, isUpstairs, cellsOf, onPlacement, tilt, untilt, cellCenter, toCell } from '../query';
import { CELL_KINDS } from '../types';
import type { ActiveHome, Cell, CellKind, CellRect, CoverLevel, GameState, MapDef, MapObject, MissionState, SheetLayout, TowerDef, Unit, Vec2 } from '../types';
import { civicDef, civicLayout } from './civicplan';
import { cellsUnder, cellsUnderShown, parkedCars, shownCars, type ParkedCar } from './garages';
import { layoutOf } from './home/interior';
import { homeWindow } from './window';
import { apart } from './deck';
import { shutDoors } from './home/doors';
import { homeById } from './home/flats';
import { sheetCells, sheetOf, towerById, ontoMap, ontoPlan } from './sheet';

/** Dès `WALK_STOP` on ne marche plus, dès `COVER` on est à couvert, dès `SIGHT_STOP` on ne voit plus. */
const CODE = Object.fromEntries(CELL_KINDS.map((kind, i) => [kind, i])) as Record<CellKind, number>;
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
  /** `mission.area` au moment du calcul. */
  wanted: CellRect;
  props: number;
  containers: number;
  /** `memo.grille` : retraits en ville. Un retrait suivi d'un ajout ne change pas les longueurs. */
  removals: number;
  /** `traffic.gridVersion` et voitures prises sur la carte. */
  vehicles: number;
  taken: number;
  /** Voitures rangées et leur place : le même tableau tant que rien ne change. */
  parked: readonly ParkedCar[];
  /** Voitures exposées par les vendeurs. */
  shown: ReturnType<typeof shownCars>;
  /** Intérieur ouvert et sa version : voir `homes.active`. */
  home: ActiveHome | null;
  homeRevision: number;
  /** Coin et taille de la fenêtre. */
  x0: number;
  z0: number;
  w: number;
  d: number;
  base: Uint8Array;
  cells: Uint8Array;
  /** Cases changées par rapport à la carte : index -> code. */
  over: Map<number, number>;
  /** Numéro de zone connexe dans la fenêtre, 0 = obstacle. Seule l'égalité a un sens. */
  zone: Int32Array;
  labels: number;
  /** Zones à refaire : seulement quand quelqu'un les lit (`nearestFree`). Plusieurs changements de suite n'en coûtent qu'une. */
  stale: boolean;
}
/** Ce qu'il faut pour suivre une ligne droite : 0 = case libre. */
export type Floor = Pick<Grid, 'x0' | 'z0' | 'w' | 'd' | 'cells'>;
let cached: Grid | null = null;
/** Change dès qu'une case se ferme ou s'ouvre, ou que la fenêtre bouge. */
let gridTurn = 0;

// Tableaux de travail, à la taille de la fenêtre.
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

/** Étage d'immeuble : une petite grille à part, dans le repère de son plan. Les fonctions publiques y ramènent les points, et rendent de vraies places. */
let sheetGrid: { tower: TowerDef; plan: SheetLayout; revision: number; /** Logement ouvert. */ entered: string | null; /** Voitures exposées. */ shown: ReturnType<typeof shownCars>; /** Ce qu'un coup y pose. */ boxes: string; grid: Grid } | null = null;
const NONE: ReturnType<typeof shownCars> = [], NO_BOX: MissionState['containers'] = [];
/** Coffre, casiers, lots d'un coup : posés à cet étage, pleins comme un meuble bas. */
const boxesOn = ({ mission }: GameState, level: number): MissionState['containers'] => (mission?.containers.some((c) => c.cell.level === level && c.kind !== 'corps') ? mission.containers.filter((c) => c.cell.level === level && c.kind !== 'corps') : NO_BOX);
function gridUpstairs(state: GameState, map: MapDef): Grid | null {
  const open = sheetOf(state, map);
  if (!open) return null;
  const { plan, sheet, tower } = open, { active } = state.homes, shown = tower.venue ? shownCars(state, map) : NONE, entered = active?.enteredBy ? active.homeId : null;
  const posed = tower.venue ? boxesOn(state, INSIDE + sheet.floor) : NO_BOX, boxes = posed.length ? posed.map((c) => c.id).join() : '';
  if (sheetGrid?.plan === plan && sheetGrid.revision === sheet.revision && sheetGrid.entered === entered && sheetGrid.shown === shown && sheetGrid.boxes === boxes && sheetGrid.grid.map === map) return sheetGrid.grid;
  const { cx: x0, cz: z0, w, d } = plan.rect, cells = sheetCells(plan, shutDoors(state, plan));
  // Une voiture exposée dedans : posée sur la nappe, droite comme elle.
  for (const c of shown) {
    if (c.at.pos.level !== INSIDE + sheet.floor) continue;
    cellsUnderShown({ ...c, at: { pos: ontoPlan(tower, c.at.pos), heading: c.at.heading - tower.angle } }, (x, z) => { if (x >= x0 && z >= z0 && x < x0 + w && z < z0 + d) cells[(z - z0) * w + x - x0] = Math.max(cells[(z - z0) * w + x - x0], CODE.basse); });
  }
  for (const c of posed) {
    const p = ontoPlan(tower, cellCenter(c.cell)), i = (Math.floor(p.z) - z0) * w + Math.floor(p.x) - x0;
    cells[i] = Math.max(cells[i], CODE.basse);
  }
  const grid: Grid = {
    map, mission: state.mission, wanted: plan.rect, props: 0, containers: 0, removals: 0, vehicles: 0, taken: 0, parked: [], shown: [], home: null, homeRevision: 0, x0, z0, w, d,
    base: cells, cells, over: new Map(), zone: new Int32Array(w * d), labels: 0, stale: false,
  };
  // Les tableaux de travail sont à la taille de la fenêtre, bien plus grande.
  gridOf(state, map);
  labelZones(grid);
  sheetGrid = { tower, plan, revision: sheet.revision, entered, shown, boxes, grid };
  return grid;
}
interface Upstairs { g: Grid; tower: TowerDef; level: number }
/** L'étage de quelqu'un en `p`, ou null dans la rue. */
function upstairsOf(state: GameState, map: MapDef, p: { level?: number }): Upstairs | null {
  const g = (p.level ?? 0) >= INSIDE ? gridUpstairs(state, map) : null;
  return g && { g, tower: sheetGrid!.tower, level: p.level! };
}
const into = (up: Upstairs, p: Vec2): Vec2 => ontoPlan(up.tower, p);
const back = (up: Upstairs, p: Vec2): Vec2 => ({ ...ontoMap(up.tower, p), level: up.level });
/** La case du plan sous cette case, et le contraire. */
function planCell(up: Upstairs, c: Cell): Cell { const p = into(up, cellCenter(c)); return { cx: Math.floor(p.x), cz: Math.floor(p.z) }; }
export function sheetCell(up: Upstairs, c: Cell): Cell { return toCell(back(up, cellCenter(c))); }

/** Pour qui avance pas à pas : la grille où il est, et comment y ramener sa place, ses élans et son regard. Dans la rue, rien ne change. */
export interface Footing { blocked: (cx: number, cz: number) => boolean; tower: TowerDef | null }
export function footing(state: GameState, map: MapDef, p: Vec2): Footing {
  const up = upstairsOf(state, map, p), cell: Cell = { cx: 0, cz: 0 };
  if (up) return { blocked: (cx, cz) => codeIn(up.g, cx, cz) !== 0, tower: up.tower };
  return { blocked: (cx, cz) => { cell.cx = cx; cell.cz = cz; return !isWalkable(state, map, cell); }, tower: null };
}
/** Cette case, remise au pas de la grille de son étage, et ses quatre voisines. Dans la rue : elle-même. */
export function gridCell(state: GameState, map: MapDef, c: Cell): Cell { const up = upstairsOf(state, map, c); return up ? sheetCell(up, planCell(up, c)) : c; }
export function neighbours(state: GameState, map: MapDef, c: Cell): Cell[] {
  const a = upstairsOf(state, map, c)?.tower.angle ?? 0, s = Math.sin(a), k = Math.cos(a);
  return [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, z]) => (a ? { ...c, cx: c.cx + x * k + z * s, cz: c.cz - x * s + z * k } : { ...c, cx: c.cx + x, cz: c.cz + z }));
}

function gridOf(state: GameState, map: MapDef): Grid {
  const { mission, traffic } = state;
  const props = mission ? mission.props.length : 0;
  const containers = mission ? mission.containers.length : 0;
  const removals = mission ? Number(mission.memo.grille ?? 0) : 0;
  const vehicles = traffic.gridVersion, taken = traffic.takenObjects.length, parked = parkedCars(state, map), shown = shownCars(state, map);
  const home = state.homes.active, homeRevision = home ? home.revision : 0;
  const g = cached, known = g !== null && g.map === map && g.mission === mission && (!mission || sameRect(g.wanted, mission.area));
  const wanted: CellRect = known ? g.wanted : mission ? { ...mission.area } : homeWindow(map);
  // Une sortie qui commence, une partie rechargée : même fenêtre, seules les cases qui diffèrent changent.
  if (g && (known || (g.map === map && sameRect(g.wanted, wanted)))) {
    if (known && g.props === props && g.removals === removals && g.vehicles === vehicles && g.taken === taken && g.parked === parked && g.shown === shown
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
    g.mission = mission;
    g.props = props;
    g.containers = containers;
    g.removals = removals;
    g.vehicles = vehicles;
    g.taken = taken;
    g.parked = parked;
    g.shown = shown;
    g.home = home;
    g.homeRevision = homeRevision;
    updateGrid(g, overrides(state, g));
    return g;
  }
  const grid = bareGrid(map, wanted);
  Object.assign(grid, { mission, props, containers, removals, vehicles, taken, parked, shown, home, homeRevision });
  grid.over = overrides(state, grid);
  for (const [i, code] of grid.over) grid.cells[i] = code;
  cached = grid;
  return grid;
}
/** Une fenêtre de la carte nue. Zones à faire. */
function bareGrid(map: MapDef, wanted: CellRect): Grid {
  const x0 = Math.max(map.x0, wanted.cx), z0 = Math.max(map.z0, wanted.cz);
  const w = Math.max(1, Math.min(map.x0 + map.width, wanted.cx + wanted.w) - x0), d = Math.max(1, Math.min(map.z0 + map.depth, wanted.cz + wanted.d) - z0);
  const size = w * d;
  gridTurn++;
  if (queue.length < size) {
    queue = new Int32Array(size);
    gScore = new Float64Array(size);
    parent = new Int32Array(size);
    opened = new Int32Array(size);
    closed = new Int32Array(size);
    heapCell = new Int32Array(size * 8);
    heapF = new Float64Array(size * 8);
    stamp = 0;
  }
  const base = new Uint8Array(size);
  for (let z = 0; z < d; z++) {
    const row = cellIndex(map, x0, z0 + z);
    base.set(map.cells.subarray(row, row + w), z * w);
  }
  return {
    map, mission: null, wanted, props: -1, containers: 0, removals: 0, vehicles: 0, taken: 0, parked: NOTHING, shown: NOTHING, home: null, homeRevision: 0, x0, z0, w, d,
    base, cells: base.slice(), over: new Map(), zone: new Int32Array(size), labels: 0, stale: true,
  };
}
const NOTHING: never[] = [];
/** Au chargement : la fenêtre de la vieille ville, carte nue. La première sortie n'a plus qu'à y poser ce qui a changé. */
export function warmGrid(map: MapDef): void {
  const grid = bareGrid(map, homeWindow(map));
  labelZones(grid);
  cached = grid;
}

/** Tout ce que l'état ajoute à la carte ou lui retire. */
function overrides(state: GameState, g: Grid): Map<number, number> {
  const { mission, traffic } = state;
  const { x0, z0, w, d, base } = g;
  const over = new Map<number, number>();
  /** Cases de la carte. Hors de la fenêtre : rien. */
  const put = (cx: number, cz: number, code: number) => {
    const x = cx - x0, z = cz - z0;
    if (x < 0 || z < 0 || x >= w || z >= d) return;
    const i = z * w + x;
    over.set(i, Math.max(over.get(i) ?? base[i], code));
  };
  const set = (cx: number, cz: number, code: number) => {
    const x = cx - x0, z = cz - z0;
    if (x >= 0 && z >= 0 && x < w && z < d) over.set(z * w + x, code);
  };
  if (traffic.takenObjects.length) {
    const gone = new Set(traffic.takenObjects);
    for (const o of g.map.objects) {
      if (!gone.has(o.id)) continue;
      cellsOf(o, (x, z) => set(x, z, CODE.libre));
    }
  }
  const home = state.homes.active;
  const def = home?.enteredBy ? homeById(g.map, home.homeId) : null;
  // Un appartement est dans la grille de son étage.
  if (home && def && def.towerId === undefined) {
    // Intérieur ouvert, à sa vraie place : le bloc plein du bâtiment se creuse, cloisons et meubles s'y posent.
    const { interior: r } = def, { walls, furniture } = layoutOf(def);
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
    const fill = (b: CellRect, code: number) => { for (let z = b.cz; z < b.cz + b.d; z++) for (let x = b.cx; x < b.cx + b.w; x++) set(x, z, code); };
    fill(s, CODE.mur);
    fill(r, CODE.libre);
    for (const c of walls) set(c.cx, c.cz, CODE.mur);
    for (const f of furniture) if (f.cover !== 'aucune') fill(f.rect, CODE[f.cover]);
  }
  // Une voiture qui roule n'est pas dans la grille : c'est elle qui évite.
  for (const v of traffic.vehicles) {
    if (v.mode !== 'gare' && v.mode !== 'abandonne' && v.mode !== 'epave') continue;
    // Arrêtée sur un pont : on passe dessous.
    if (v.pos.level) continue;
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
  for (const c of g.shown) if (c.at.pos.level === undefined) cellsUnderShown(c, (x, z) => put(x, z, ASSETS[c.model].cover === 'haute' ? CODE.haute : CODE.basse));
  for (const p of g.parked) cellsUnder(p, (x, z) => put(x, z, ASSETS[p.car.model].cover === 'haute' ? CODE.haute : CODE.basse));
  if (mission) {
    for (const p of mission.props) {
      for (let z = p.rect.cz; z < p.rect.cz + p.rect.d; z++) {
        for (let x = p.rect.cx; x < p.rect.cx + p.rect.w; x++) put(x, z, CODE[p.kind]);
      }
    }
    for (const c of mission.containers) if (c.kind !== 'corps' && c.cell.level === undefined) put(c.cell.cx, c.cell.cz, CODE.basse);
  }
  return over;
}

/** Ne touche qu'aux cases qui changent. Les zones ne sont refaites que si un passage se ferme ou s'ouvre. */
function updateGrid(g: Grid, over: Map<number, number>): void {
  const { cells, base, zone, w } = g;
  let relabel = g.stale;
  const set = (i: number, code: number) => {
    const before = cells[i];
    if (before === code) return;
    cells[i] = code;
    if ((before === 0) !== (code === 0)) gridTurn++;
    const x = i % w, z = (i - x) / w;
    if (relabel || (before === 0) === (code === 0)) return;
    if (code) {
      zone[i] = 0;
      relabel = splits(g, x, z) && !parted(g, x, z);
      return;
    }
    const label = merged(g, x, z);
    if (label < 0) relabel = true;
    else zone[i] = label || ++g.labels;
  };
  for (const i of g.over.keys()) if (!over.has(i)) set(i, base[i]);
  for (const [i, code] of over) set(i, code);
  g.over = over;
  g.stale = relabel;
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

/** Une caisse, une voiture : on refait le tour d'à côté, `NEARBY` cases au plus. Au-delà, toute la fenêtre. Le partage en zones est le même. */
const NEARBY = 1500;
/** Remplit `queue` depuis cette case. Rend le nombre de cases de sa zone, ou -1 s'il y en a trop. `sides` toutes atteintes : -2. */
function flood(g: Grid, start: number, sides: readonly number[] | null): number {
  const { w } = g;
  let head = 0, tail = 0, left = sides ? sides.length - 1 : 0;
  stamp++;
  queue[tail++] = start;
  opened[start] = stamp;
  while (head < tail) {
    if (head >= NEARBY) return -1;
    const i = queue[head++], cx = i % w, cz = (i - cx) / w;
    for (let k = 0; k < 4; k++) {
      if (!zoneAt(g, cx + DX[k], cz + DZ[k])) continue;
      const n = i + DZ[k] * w + DX[k];
      if (opened[n] === stamp) continue;
      opened[n] = stamp;
      queue[tail++] = n;
      if (sides && sides.includes(n) && !--left) return -2;
    }
  }
  return tail;
}
function sidesOf(g: Grid, x: number, z: number): number[] {
  const sides: number[] = [];
  for (let k = 0; k < 4; k++) if (zoneAt(g, x + DX[k], z + DZ[k])) sides.push((z + DZ[k]) * g.w + x + DX[k]);
  return sides;
}
/** Case bouchée : ses côtés se rejoignent plus loin, ou un recoin se détache et prend son numéro. Faux : tout est à refaire. */
function parted(g: Grid, x: number, z: number): boolean {
  let left = sidesOf(g, x, z), large = false;
  while (left.length > 1 || (large && left.length)) {
    const size = flood(g, left[0], large ? null : left);
    if (size === -2) return true;
    if (size === -1) {
      if (large) return false;
      large = true;
    } else {
      const label = ++g.labels;
      for (let i = 0; i < size; i++) g.zone[queue[i]] = label;
    }
    left = left.filter((i) => opened[i] !== stamp);
  }
  return true;
}
/** Case ouverte : le numéro de la zone qu'elle rejoint, 0 si elle est seule. Un recoin prend celui de la grande zone. -1 : tout est à refaire. */
function merged(g: Grid, x: number, z: number): number {
  const { zone } = g, sides = sidesOf(g, x, z), first = sides.filter((i, k) => sides.findIndex((o) => zone[o] === zone[i]) === k);
  if (first.length < 2) return first.length ? zone[first[0]] : 0;
  const large = first.filter((i) => flood(g, i, null) < 0);
  if (large.length > 1) return -1;
  const label = zone[large[0] ?? first[0]];
  for (const i of first) {
    if (zone[i] === label) continue;
    const size = flood(g, i, null);
    for (let k = 0; k < size; k++) zone[queue[k]] = label;
  }
  return label;
}

/** Par bandes : chaque suite de cases libres d'une ligne rejoint celles qu'elle touche au-dessus, puis tout le monde prend le numéro de son groupe. */
let roots = new Int32Array(1024);
function rootOf(label: number): number {
  while (roots[label] !== label) label = roots[label] = roots[roots[label]];
  return label;
}
function labelZones(g: Grid): void {
  const { cells, zone, w, d } = g, size = w * d;
  let label = 0;
  for (let row = 0; row < size; row += w) {
    for (let i = row, end = row + w; i < end; i++) {
      if (cells[i]) { zone[i] = 0; continue; }
      let own = 0, before = 0;
      for (; i < end && !cells[i]; i++) {
        const above = row ? zone[i - w] : 0;
        if (above && above !== before) {
          const root = rootOf(above);
          if (!own) own = root; else if (root !== own) { if (root < own) { roots[own] = root; own = root; } else roots[root] = own; }
        }
        before = above;
        if (!own) {
          own = ++label;
          if (label >= roots.length) { const more = new Int32Array(roots.length * 2); more.set(roots); roots = more; }
          roots[own] = own;
        }
        zone[i] = own;
      }
      if (i < end) zone[i] = 0;
    }
  }
  for (let i = 0; i < size; i++) if (zone[i]) zone[i] = rootOf(zone[i]);
  g.labels = label;
  g.stale = false;
}

/** Code d'une case de la carte : la grille du moment dans la fenêtre, la carte nue ailleurs, un mur dehors. */
function codeAt(state: GameState, map: MapDef, cell: Cell): number {
  const { cx, cz } = cell, up = upstairsOf(state, map, cell);
  if (up) { const c = planCell(up, cell); return codeIn(up.g, c.cx, c.cz); }
  const g = gridOf(state, map), x = cx - g.x0, z = cz - g.z0;
  if (x >= 0 && z >= 0 && x < g.w && z < g.d) return g.cells[z * g.w + x];
  return inMap(map, cx, cz) ? map.cells[cellIndex(map, cx, cz)] : CODE.mur;
}
export function isWalkable(state: GameState, map: MapDef, cell: Cell): boolean {
  return codeAt(state, map, cell) === 0;
}

/** V3. Arrête une balle : mur ou couverture haute, intérieur ouvert compris. */
export function stopsShot(state: GameState, map: MapDef, cell: Cell): boolean {
  return codeAt(state, map, cell) >= CODE.haute;
}

/** Sa case, dans la grille de la rue ou celle de l'étage. Faux s'il n'est pas du même côté. */
function standsOn(u: Unit, cx: number, cz: number, up: Upstairs | null): boolean {
  if ((up ? up.level : 0) !== (isUpstairs(u.pos) ? u.pos.level : 0)) return false;
  const p = up ? into(up, u.pos) : u.pos;
  return Math.floor(p.x) === cx && Math.floor(p.z) === cz;
}
function unitOnCell(state: GameState, cx: number, cz: number, up: Upstairs | null): boolean {
  if (!state.mission) return false;
  for (const u of state.mission.units) {
    if ((u.life === 'actif' || u.life === 'a_terre') && standsOn(u, cx, cz, up)) return true;
  }
  return false;
}

/** Index de la case libre la plus proche du point, dans la zone `zone` (0 = n'importe laquelle), ou -1. */
function nearestFree(g: Grid, p: Vec2, zone: number, unoccupiedIn: GameState | null, accept?: (spot: Vec2) => boolean, up: Upstairs | null = null): number {
  if (g.stale) labelZones(g);
  const px = p.x - g.x0, pz = p.z - g.z0, cx = Math.floor(px), cz = Math.floor(pz);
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
        const dist = (x + 0.5 - px) ** 2 + (z + 0.5 - pz) ** 2;
        if (dist >= bestD || (unoccupiedIn && unitOnCell(unoccupiedIn, x + g.x0, z + g.z0, up))) continue;
        if (accept && !accept({ x: x + g.x0 + 0.5, z: z + g.z0 + 0.5 })) continue;
        best = i;
        bestD = dist;
      }
    }
  }
  return best;
}

/** Centre, sur la carte, de la case `i` de la fenêtre. */
const center = (g: Floor, i: number): Vec2 => ({ x: (i % g.w) + g.x0 + 0.5, z: Math.floor(i / g.w) + g.z0 + 0.5 });

/**
 * Centre de la case libre, inoccupée et accessible depuis `reachableFrom` la plus proche de `wanted`. `accept` : condition
 * de plus sur la place, oubliée si aucune ne la remplit.
 */
export function freeSpot(state: GameState, map: MapDef, wanted: Vec2, reachableFrom: Vec2, accept?: (spot: Vec2) => boolean): Vec2 {
  const up = upstairsOf(state, map, reachableFrom);
  if (up) {
    const { g } = up, far = nearestFree(g, into(up, reachableFrom), 0, null), zone = far < 0 ? 0 : g.zone[far], fine = accept && ((p: Vec2) => accept(back(up, p)));
    let i = nearestFree(g, into(up, wanted), zone, state, fine, up);
    if (i < 0 && fine) i = nearestFree(g, into(up, wanted), zone, state, undefined, up);
    if (i < 0) i = far;
    return i < 0 ? { ...wanted, level: up.level } : back(up, center(g, i));
  }
  const g = gridOf(state, map);
  const origin = nearestFree(g, reachableFrom, 0, null);
  const zone = origin < 0 ? 0 : g.zone[origin];
  let i = nearestFree(g, wanted, zone, state, accept);
  if (i < 0 && accept) i = nearestFree(g, wanted, zone, state);
  if (i < 0) i = origin;
  return i < 0 ? { ...wanted } : center(g, i);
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
function aStar(g: Grid, start: number, goal: number, limit = Infinity, box: Int32Array | null = null): boolean {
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
    if (box) {
      if (x < box[0]) box[0] = x;
      if (z < box[1]) box[1] = z;
      if (x > box[2]) box[2] = x;
      if (z > box[3]) box[3] = z;
    }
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
  const { x0, z0, w, d, cells } = g;
  ax -= x0; bx -= x0;
  az -= z0; bz -= z0;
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
  // Vers quelqu'un qui est dans un immeuble : jusqu'à sa porte.
  if (isUpstairs(to) && !isUpstairs(from)) to = towerById(map, state.homes.sheet?.towerId)?.door ?? to;
  const up = upstairsOf(state, map, from);
  if (up) return pathOn(up.g, state, map, into(up, from), into(up, to), false)?.map((p) => back(up, p)) ?? null;
  return pathOn(gridOf(state, map), state, map, from, to, !!state.mission?.sortie);
}
/** Le même, une fois sur sa grille. */
function pathOn(g: Grid, state: GameState, map: MapDef, from: Vec2, to: Vec2, inCity: boolean): Vec2[] | null {
  const start = nearestFree(g, from, 0, null);
  if (start < 0) return null;
  const at = center(g, start), inside = Math.floor(from.x) === Math.floor(at.x) && Math.floor(from.z) === Math.floor(at.z);
  const goal = nearestFree(g, to, g.zone[start], null);
  // Le but est hors de la fenêtre : le trajet suit les trottoirs jusqu'à lui, et se précise en approchant.
  if (goal < 0 && !(inCity && beyond(g, map, to))) return null;
  const last = goal < 0 ? null : center(g, goal);
  const exact = !last || (Math.floor(to.x) === Math.floor(last.x) && Math.floor(to.z) === Math.floor(last.z));
  const end = exact ? { x: to.x, z: to.z } : last!;
  if (inside && Math.hypot(end.x - from.x, end.z - from.z) <= COMBAT.move.arriveRadius) return [];
  if (inside && (start === goal || walkableLine(g, from.x, from.z, end.x, end.z))) return [end];
  // Du départ (à la fin du tableau) à l'arrivée. On garde un point quand la ligne droite ne passe plus.
  const far = inCity && (goal < 0 || Math.hypot(end.x - from.x, end.z - from.z) > LONG_PATH);
  const found = !far && aStar(g, start, goal, inCity ? MAX_VISITS : Infinity);
  let points = found ? null : longPath(g, map, start, goal, end);
  if (!points) {
    if (goal < 0) return null;
    // Aucun coin de rue ne convient : la recherche va au bout.
    if (!found && !aStar(g, start, goal)) return null;
    points = [];
    for (let i = goal; i >= 0; i = parent[i]) points.push(center(g, i));
  }
  points[0] = end;
  const path: Vec2[] = [];
  let a = from;
  if (!inside) path.push((a = at));
  for (let k = points.length - 1; k > 0;) {
    let next = k - 1;
    while (next > 0 && walkableLine(g, a.x, a.z, points[next - 1].x, points[next - 1].z)) next--;
    path.push((a = points[next]));
    k = next;
  }
  if (!path.length) path.push(end);
  return path;
}

/**
 * Tronçons déjà cherchés, d'un coin de rue à l'autre : les mêmes reviennent pour chaque long trajet. `free` : les cases libres que la recherche
 * a pu regarder. On les relit avant de resservir le tronçon, il est donc toujours celui que la recherche rendrait. Ne se garde pas en partie.
 */
interface Leg { x: number; z: number; w: number; d: number; free: Uint8Array; /** De l'arrivée au départ, sans eux : `x` et `z` à la suite. */ way: Int32Array; turn: number }
const LEGS = 3000;
let legs = new Map<number, Leg>(), legsOf: MapDef | null = null;
const seenBox = new Int32Array(4);
/** Ajoute à `points` les cases entre `b` et `a`, bouts exclus. Faux s'il n'y a pas de chemin. */
function legBetween(g: Grid, map: MapDef, a: number, b: number, points: Vec2[]): boolean {
  const { w, d, x0, z0, cells } = g, size = map.width * map.depth;
  if (legsOf !== map) { legs = new Map(); legsOf = map; }
  const abs = (i: number) => (Math.floor(i / w) + z0 - map.z0) * map.width + (i % w) + x0 - map.x0, key = abs(a) * size + abs(b);
  const old = legs.get(key);
  if (g === cached && old && isSame(g, old)) {
    for (let i = 0; i < old.way.length; i += 2) points.push({ x: old.way[i] + 0.5, z: old.way[i + 1] + 0.5 });
    return true;
  }
  seenBox[0] = w; seenBox[1] = d; seenBox[2] = -1; seenBox[3] = -1;
  if (!aStar(g, a, b, Infinity, seenBox)) return false;
  const way: number[] = [];
  for (let c = parent[b]; c >= 0 && c !== a; c = parent[c]) {
    const x = (c % w) + x0, z = Math.floor(c / w) + z0;
    way.push(x, z);
    points.push({ x: x + 0.5, z: z + 0.5 });
  }
  // Une case de marge : les voisines regardées. Au bord de la fenêtre, la réponse dépend d'elle : on ne la garde pas.
  const bx = seenBox[0] - 1, bz = seenBox[1] - 1, bw = seenBox[2] - bx + 2, bd = seenBox[3] - bz + 2;
  if (g !== cached || bx < 0 || bz < 0 || bx + bw > w || bz + bd > d) return true;
  const free = new Uint8Array(bw * bd);
  for (let z = 0, i = 0; z < bd; z++) for (let x = 0, at = (bz + z) * w + bx; x < bw; x++) free[i++] = cells[at + x] ? 0 : 1;
  if (legs.size >= LEGS) legs.clear();
  legs.set(key, { x: bx + x0, z: bz + z0, w: bw, d: bd, free, way: Int32Array.from(way), turn: gridTurn });
  return true;
}
function isSame(g: Grid, leg: Leg): boolean {
  if (leg.turn === gridTurn) return true;
  const { w, cells } = g, x0 = leg.x - g.x0, z0 = leg.z - g.z0, { free } = leg;
  if (x0 < 0 || z0 < 0 || x0 + leg.w > w || z0 + leg.d > g.d) return false;
  for (let z = 0, i = 0; z < leg.d; z++) for (let x = 0, at = (z0 + z) * w + x0; x < leg.w; x++) if ((cells[at + x] === 0) !== (free[i++] === 1)) return false;
  leg.turn = gridTurn;
  return true;
}

/** Ce point de la carte est hors de la fenêtre. */
function beyond(g: Grid, map: MapDef, p: Vec2): boolean {
  return inMap(map, p.x, p.z) && (p.x < g.x0 || p.z < g.z0 || p.x >= g.x0 + g.w || p.z >= g.z0 + g.d);
}

/** File d'attente des coins de rue : le moins cher d'abord, puis le plus petit numéro. Un coin amélioré y revient : le premier sorti est le bon. */
const cornerQueue: { node: number; cost: number }[] = [];
const sooner = (a: { node: number; cost: number }, b: { node: number; cost: number }) => a.cost < b.cost || (a.cost === b.cost && a.node < b.node);
function queueCorner(node: number, cost: number): void {
  const q = cornerQueue, item = { node, cost };
  let i = q.push(item) - 1;
  while (i > 0) {
    const up = (i - 1) >> 1;
    if (!sooner(item, q[up])) break;
    q[i] = q[up];
    i = up;
  }
  q[i] = item;
}
function nextCorner(): number {
  const q = cornerQueue, top = q[0].node, item = q.pop()!;
  if (!q.length) return top;
  let i = 0;
  for (;;) {
    let child = 2 * i + 1;
    if (child >= q.length) break;
    if (child + 1 < q.length && sooner(q[child + 1], q[child])) child++;
    if (!sooner(q[child], item)) break;
    q[i] = q[child];
    i = child;
  }
  q[i] = item;
  return top;
}
let cornerCost = new Float64Array(0), cornerFrom = new Int32Array(0), cornerDone = new Uint8Array(0);

/**
 * Long trajet en ville : de coin de rue en coin de rue par les trottoirs, puis un A* court par tronçon. Rend les points
 * de l'arrivée au départ, ou null si aucun coin de rue ne convient. Hors de la fenêtre, les coins de rue suffisent.
 */
function longPath(g: Grid, map: MapDef, start: number, goal: number, end: Vec2): Vec2[] | null {
  const { nodes, links } = map.walk;
  const label = g.zone[start], s = center(g, start), t = goal < 0 ? end : center(g, goal);
  // Un détour est probable avant de rejoindre la rue : ces deux bouts comptent un peu plus que leur longueur.
  const near = (n: Vec2, p: Vec2) => {
    const far = Math.hypot(n.x - p.x, n.z - p.z);
    return far <= NODE_REACH ? far * 1.1 : Infinity;
  };
  if (cornerCost.length < nodes.length) {
    cornerCost = new Float64Array(nodes.length);
    cornerFrom = new Int32Array(nodes.length);
    cornerDone = new Uint8Array(nodes.length);
  }
  const cost = cornerCost, from = cornerFrom, done = cornerDone;
  from.fill(-1);
  done.fill(0);
  cornerQueue.length = 0;
  for (let i = 0; i < nodes.length; i++) if ((cost[i] = near(nodes[i], s)) < Infinity) queueCorner(i, cost[i]);
  let last = -1, total = Infinity;
  while (cornerQueue.length) {
    const cur = nextCorner();
    if (done[cur]) continue;
    if (cost[cur] >= total) break;
    done[cur] = 1;
    const finish = cost[cur] + near(nodes[cur], t);
    if (finish < total) { total = finish; last = cur; }
    for (const { to, cost: step } of links[cur]) {
      if (cost[cur] + step >= cost[to]) continue;
      cost[to] = cost[cur] + step;
      from[to] = cur;
      queueCorner(to, cost[to]);
    }
  }
  if (last < 0) return null;
  /** `cell` : -1 hors de la fenêtre. */
  const stops: { cell: number; p: Vec2 }[] = [{ cell: goal, p: t }];
  for (let i = last; i >= 0; i = from[i]) {
    if (beyond(g, map, nodes[i])) { stops.push({ cell: -1, p: nodes[i] }); continue; }
    const cell = nearestFree(g, nodes[i], label, null);
    if (cell >= 0) stops.push({ cell, p: center(g, cell) });
  }
  stops.push({ cell: start, p: s });
  const points = [t];
  // De l'arrivée vers le départ : `parent` se remonte dans ce sens.
  for (let i = 1; i < stops.length; i++) {
    const a = stops[i], b = stops[i - 1];
    if (a.cell === b.cell && a.cell >= 0) continue;
    if (a.cell >= 0 && b.cell >= 0 && !walkableLine(g, a.p.x, a.p.z, b.p.x, b.p.z)) {
      if (!legBetween(g, map, a.cell, b.cell, points)) return null;
    }
    points.push(a.p);
  }
  return points;
}

// --- Vues -----------------------------------------------------------------------

/** Code d'une case de la carte, lue dans la fenêtre. Dehors : un mur. */
function codeIn(g: Grid, cx: number, cz: number): number {
  const x = cx - g.x0, z = cz - g.z0;
  return x < 0 || z < 0 || x >= g.w || z >= g.d ? CODE.mur : g.cells[z * g.w + x];
}
/** Pour les abris : ce qui est hors de la fenêtre ne protège pas. */
function shelterIn(g: Grid, cx: number, cz: number): number {
  const x = cx - g.x0, z = cz - g.z0;
  return x < 0 || z < 0 || x >= g.w || z >= g.d ? 0 : g.cells[z * g.w + x];
}

/** La case bloquante touche-t-elle la case du point ? */
function touches(g: Grid, blocker: number, p: Vec2): boolean {
  const bx = (blocker % g.w) + g.x0, bz = Math.floor(blocker / g.w) + g.z0;
  return Math.abs(bx - Math.floor(p.x)) <= 1 && Math.abs(bz - Math.floor(p.z)) <= 1;
}

/** Un nuage coupe la vue, sauf entre deux hommes au contact. */
function inSmoke(mission: MissionState, a: Vec2, b: Vec2): boolean {
  const dx = b.x - a.x, dz = b.z - a.z;
  const len2 = dx * dx + dz * dz;
  if (len2 <= COMBAT.smoke.sightInside ** 2) return false;
  return mission.smokes.some(({ pos, radius }) => {
    // Celle d'un autre étage, ou de la rue, ne cache rien ici.
    if (apart(pos, a)) return false;
    const t = Math.max(0, Math.min(1, ((pos.x - a.x) * dx + (pos.z - a.z) * dz) / len2));
    return Math.hypot(a.x + dx * t - pos.x, a.z + dz * t - pos.z) < radius;
  });
}

/** La grille sans les ponts : ce que voit quelqu'un qui est dessus. Les cases sont celles du sol, relues à chaque changement. */
let aloftGrid: { of: Uint8Array; stamp: string; grid: Grid } | null = null;
function sightAloft(g: Grid, map: MapDef): Grid {
  const stamp = `${g.props}/${g.removals}/${g.vehicles}/${g.taken}`;
  if (aloftGrid?.of === g.cells && aloftGrid.stamp === stamp) return aloftGrid.grid;
  const cells = g.cells.slice();
  for (const i of map.deck.keys()) {
    const x = (i % map.width) + map.x0 - g.x0, z = Math.floor(i / map.width) + map.z0 - g.z0;
    if (x >= 0 && z >= 0 && x < g.w && z < g.d) cells[z * g.w + x] = 0;
  }
  aloftGrid = { of: g.cells, stamp, grid: { ...g, cells } };
  return aloftGrid.grid;
}

export function lineOfSight(state: GameState, map: MapDef, a: Vec2, b: Vec2): boolean {
  // Du pont au sol, on ne se voit pas. D'une rampe, ses propres murs ne cachent rien.
  if (apart(a, b)) return false;
  if (state.mission && state.mission.smokes.length && inSmoke(state.mission, a, b)) return false;
  const up = upstairsOf(state, map, a), ground = up ? up.g : gridOf(state, map), g = !up && (a.level || b.level) ? sightAloft(ground, map) : ground;
  if (up) { a = into(up, a); b = into(up, b); }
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
      if (codeIn(g, cx, cz)) continue;
      ax = cx + 0.5; az = cz + 0.5;
    }
    for (let j = leanB ? 0 : 4; j < 5; j++) {
      let bx = b.x, bz = b.z;
      if (j < 4) {
        const cx = Math.floor(b.x) + DX[j], cz = Math.floor(b.z) + DZ[j];
        if (codeIn(g, cx, cz)) continue;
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
    // Un tireur sur la case d'à côté n'a plus rien entre lui et sa cible.
    if (x === Math.floor(from.x) && z === Math.floor(from.z)) continue;
    const code = shelterIn(g, x, z);
    if (code > best && !aslant(g, x, z, tx, tz, dx / len, dz / len)) best = code;
  }
  return best;
}
/** Contre un mur en biais, seul compte l'angle du tireur avec le vrai mur, pas avec ses cases en escalier. */
function aslant(g: Grid, cx: number, cz: number, tx: number, tz: number, dx: number, dz: number): boolean {
  const { map } = g, { slants } = map;
  // Le plan d'un étage est droit : l'angle de l'immeuble y est déjà retiré.
  if (!slants.size || g === sheetGrid?.grid || !inMap(map, cx, cz)) return false;
  const o = slants.get(cellIndex(map, cx, cz));
  if (!o || !turned(o, tx, tz, dx, dz)) return false;
  // À une jointure, deux murs remplissent la même case : il suffit que l'autre fasse face.
  for (let z = cz - 1; z <= cz + 1; z++) for (let x = cx - 1; x <= cx + 1; x++) {
    const other = inMap(map, x, z) ? slants.get(cellIndex(map, x, z)) : undefined;
    if (other && other !== o && ASSETS[other.asset].cover !== 'aucune' && onPlacement(other, { x: cx + 0.5, z: cz + 0.5 }) && !turned(other, tx, tz, dx, dz)) return false;
  }
  return true;
}
function turned(o: MapObject, tx: number, tz: number, dx: number, dz: number): boolean {
  const { rect: r } = o, p = untilt(o, { x: tx, z: tz }), q = tilt(o, { x: Math.max(r.cx, Math.min(r.cx + r.w, p.x)), z: Math.max(r.cz, Math.min(r.cz + r.d, p.z)) });
  const nx = q.x - tx, nz = q.z - tz, n = Math.hypot(nx, nz);
  return n > EPS && (nx * dx + nz * dz) / n < FLANK_COS;
}

export function coverAgainst(state: GameState, map: MapDef, target: Vec2, from: Vec2): CoverLevel {
  const up = upstairsOf(state, map, target);
  if (up) { target = into(up, target); from = into(up, from); }
  return LEVELS[coverCode(up ? up.g : gridOf(state, map), Math.floor(target.x), Math.floor(target.z), target.x, target.z, from)];
}

function bestAround(g: Grid, cx: number, cz: number): number {
  let best = 0;
  for (let k = 0; k < 4; k++) {
    const x = cx + DX[k], z = cz + DZ[k];
    const code = shelterIn(g, x, z);
    if (code > best) best = code;
  }
  return best;
}

export function coverAt(state: GameState, map: MapDef, cell: Cell): CoverLevel {
  const up = upstairsOf(state, map, cell), { cx, cz } = up ? planCell(up, cell) : cell;
  const g = up ? up.g : gridOf(state, map);
  if (codeIn(g, cx, cz)) return 'aucune';
  return LEVELS[bestAround(g, cx, cz)];
}

const PROTECTION: Record<CoverLevel, number> = { aucune: 0, basse: COMBAT.cover.basse, haute: COMBAT.cover.haute };

/**
 * Cases atteignables à pied sans grand détour, protégées de chaque menace. Une menace qui ne voit pas la case
 * compte comme une couverture basse : on y est à l'abri, mais on n'y riposte pas.
 */
export function findCover(state: GameState, map: MapDef, around: Vec2, threats: Vec2[], radius: number): Cell[] {
  const up = upstairsOf(state, map, around), g = up ? up.g : gridOf(state, map);
  if (up) { around = into(up, around); threats = threats.map((t) => into(up, t)); }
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
    const lx = i % w, lz = (i - lx) / w, x = lx + g.x0, z = lz + g.z0;
    if (gScore[i] < maxSteps) {
      for (let k = 0; k < 4; k++) {
        const nx = lx + DX[k], nz = lz + DZ[k];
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
    if ((x !== homeX || z !== homeZ) && activeOnCell(state, x, z, up)) continue;
    const real = up && fires.length ? back(up, spot) : spot;
    if (fires.some((f) => !apart(f.pos, real) && Math.hypot(f.pos.x - real.x, f.pos.z - real.z) <= f.radius)) continue;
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
      if (threats.some((t) => !PROTECTION[LEVELS[coverCode(g, cell.cx, cell.cz, p.x, p.z, t)]] && (up ? lineOfSight(state, map, back(up, p), back(up, t)) : lineOfSight(state, map, p, t)))) continue;
    }
    cells.push(up ? sheetCell(up, cell) : cell);
  }
  return cells;
}

function activeOnCell(state: GameState, cx: number, cz: number, up: Upstairs | null): boolean {
  if (!state.mission) return false;
  for (const u of state.mission.units) {
    if (isActive(u) && standsOn(u, cx, cz, up)) return true;
  }
  return false;
}
