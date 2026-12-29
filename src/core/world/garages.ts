/**
 * Voitures rangées (`state.garage`) : leurs places sur la carte, et laquelle a chacune. Propriétaire : dev-monde.
 * Une seule règle pour l'image et pour la grille : le rendu dessine ce que rend `parkedCars`, `geometry.ts` en fait un obstacle.
 */
import { ASSETS, ESTATE } from '../../data';
import { displayCars, type DisplayCar } from '../property/dealers';
import { cellAt, cellIndex, groundAt, rectCenter } from '../query';
import type { CellRect, EntityId, GameState, MapDef, MissionState, Pose, PropertyDef, SimContext, StoredVehicle, Vec2 } from '../types';
import { freeSpot } from './geometry';

/** Lieu d'une voiture rangée à la planque. Même nom que `HIDEOUT_PLACE` (`property`), qui importe `world`. */
const HIDEOUT = 'planque';
/** Place d'une voiture, portières et pare-chocs compris, en mètres. */
const WIDTH = 2, LENGTH = 5;
/** Entre deux voitures, contre un mur, et passage laissé à pied le long d'elle. */
const GAP = 0.5, WALL = 0.1, PATH = 0.9;
/** Ce qui peut dépasser du coin du bâtiment. */
const PAST = 3;
/** Libre autour d'une porte, et autour d'un panneau, d'une lanterne ou d'un point d'arrêt. */
const DOOR = 1.4, THING = 0.7;
/** Largeur d'un passant, de part et d'autre de sa ligne. */
const BODY = 0.35;
/** Devant la façade, de part et d'autre de la porte : le rendu y pose un panneau et une lanterne. */
const PORCH = 2.4;
/** Mètres de décalage par mètre de hauteur, vue de départ (45°, 43° au-dessus du sol), et poids des quatre vues. */
const SHIFT = 0.758, VIEWS = [[-1, -1, 3], [1, -1, 1], [1, 1, 1], [-1, 1, 1]] as const;
/** Part de sa hauteur où un bâtiment cache vraiment : les toits sont en pente. */
const ROOF = 0.8;
const FRONT = [{ x: 0, z: 1 }, { x: 1, z: 0 }, { x: 0, z: -1 }, { x: -1, z: 0 }] as const;

interface Box { x0: number; z0: number; x1: number; z1: number }
const boxOf = (x: number, z: number, w: number, d: number): Box => ({ x0: x - w / 2, z0: z - d / 2, x1: x + w / 2, z1: z + d / 2 });
const rectBox = (r: CellRect): Box => ({ x0: r.cx, z0: r.cz, x1: r.cx + r.w, z1: r.cz + r.d });
const touch = (a: Box, b: Box, gap: number) => a.x0 < b.x1 + gap && b.x0 < a.x1 + gap && a.z0 < b.z1 + gap && b.z0 < a.z1 + gap;
/** Lignes que suivent les passants, coupées tous les demi-mètres. */
let walks: { map: MapDef; points: Vec2[] } | null = null;
function walkLines(map: MapDef): Vec2[] {
  if (walks?.map === map) return walks.points;
  const points: Vec2[] = [], { nodes, links } = map.walk;
  links.forEach((list, from) => {
    for (const { to } of list) if (to > from) {
      const a = nodes[from], b = nodes[to], n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) * 2));
      for (let i = 0; i <= n; i++) points.push({ x: a.x + ((b.x - a.x) * i) / n, z: a.z + ((b.z - a.z) * i) / n });
    }
  });
  walks = { map, points };
  return points;
}
/** Bien plus que ce que la recherche d'une place atteint depuis les murs, en mètres. */
const NEARBY = 60;
const near = (p: Vec2, b: Box) => Math.hypot(Math.max(b.x0 - p.x, 0, p.x - b.x1), Math.max(b.z0 - p.z, 0, p.z - b.z1));

/**
 * Places au pied d'un bien « garage » : hors de la chaussée, des portes et du mobilier, avec de quoi passer à pied, et en vue si
 * possible. Un trottoir, le passage des piétons, une porte de derrière ou une ruelle bouchée : seulement s'il ne reste rien d'autre.
 * Une fois par bien, à la construction de la carte : `map.entrances` doit être rempli.
 */
export function garageSlotsOf(map: MapDef, def: PropertyDef): Pose[] {
  const total = ESTATE.kinds[def.kind].cars, house = map.buildings.find((b) => b.id === def.buildingId);
  if (!house || !total) return [];
  const { rect: r, rot } = house, mid = { x: r.cx + r.w / 2, z: r.cz + r.d / 2 };
  // Une place se cherche à quelques mètres des murs : ce qui est plus loin ne compte pas.
  const around = rectBox(r), local = (b: Box, reach = NEARBY) => touch(around, b, reach), atLocal = (p: Vec2) => near(p, around) < NEARBY;
  const objects = map.objects.map((o) => rectBox(o.rect)).filter((b) => local(b));
  const open = (b: Box): boolean => {
    for (let z = Math.floor(b.z0 + 0.01); z < b.z1 - 0.01; z++) for (let x = Math.floor(b.x0 + 0.01); x < b.x1 - 0.01; x++) {
      const g = groundAt(map, x, z);
      if (cellAt(map, x, z) !== 'libre' || (g !== 'cour' && g !== 'quai' && g !== 'trottoir')) return false;
    }
    return !objects.some((o) => touch(b, o, 0));
  };
  const doors = [def.door, ...map.services.map((s) => s.pos)], back: Vec2[] = [];
  // Sa propre fenêtre ne sert plus une fois le bien acheté.
  for (const e of map.entrances) if (e.kind !== 'fenetre' || e.buildingId !== def.buildingId) (e.kind === 'principale' || e.kind === 'service' ? doors : back).push(e.pos);
  const paved = (b: Box) => [[b.x0, b.z0], [b.x1, b.z0], [b.x0, b.z1], [b.x1, b.z1]]
    .filter(([x, z]) => groundAt(map, x, z) === 'trottoir').length;
  const things = [def.sign.pos, ...map.walkSpots.map((s) => s.pos)].filter(atLocal);
  const lines = walkLines(map).filter((p) => near(p, rectBox(r)) < LENGTH + PAST);
  const ahead = FRONT[rot], porch = boxOf(def.door.x, def.door.z, ahead.x ? 1.4 : 2 * PORCH, ahead.x ? 2 * PORCH : 1.4);
  // Bâtiments pris pour des blocs pleins : assez pour savoir de quel côté on verra la voiture.
  const tall = map.buildings.map((b) => ({ ...rectBox(b.rect), top: ASSETS[b.asset].size[1] * ROOF })).filter((b) => local(b, NEARBY + b.top * SHIFT));
  const hidden = (x: number, z: number, sx: number, sz: number) => tall.some((b) => {
    for (let h = 0.5; 0.8 + h < b.top; h += 0.5) {
      const px = x - sx * h * SHIFT, pz = z - sz * h * SHIFT;
      if (px > b.x0 && px < b.x1 && pz > b.z0 && pz < b.z1) return true;
    }
    return false;
  });

  const found: { pose: Pose; box: Box; cost: number; side: number }[] = [];
  const search = (wall: number) => FRONT.forEach((f, side) => {
    const span = f.x ? r.d : r.w, deep = f.x ? r.w : r.d;
    for (const along of [true, false]) {
      // Le long du mur, ou nez vers le dehors.
      const wide = along ? LENGTH : WIDTH, out = along ? WIDTH : LENGTH, end = span / 2 - wide / 2 + PAST;
      for (let k = -end; k <= end + 1e-6; k += 0.5) {
        const reach = deep / 2 + wall + out / 2, x = mid.x + f.x * reach + (f.x ? 0 : k), z = mid.z + f.z * reach + (f.x ? k : 0);
        const box = f.x ? boxOf(x, z, out, wide) : boxOf(x, z, wide, out);
        const lane = boxOf(x + f.x * (out + PATH) / 2, z + f.z * (out + PATH) / 2, f.x ? PATH : wide, f.x ? wide : PATH);
        if (!open(box) || touch(box, porch, 0) || doors.some((p) => near(p, box) < DOOR) || things.some((p) => near(p, box) < THING)) continue;
        let cost = 0.04 * Math.hypot(x - def.door.x, z - def.door.z) + (along ? 0 : 0.3) + (open(lane) ? 0 : 6) + (back.some((p) => near(p, box) < DOOR) ? 6 : 0)
          + 1.5 * paved(box) + (lines.some((p) => near(p, box) < BODY) ? 5 : 0) + 0.35 * Math.max(0, Math.abs(k) + wide / 2 - span / 2);
        for (const [sx, sz, weight] of VIEWS) for (const e of [-1.6, 0, 1.6]) {
          const [px, pz] = (f.x !== 0) === along ? [x, z + e] : [x + e, z];
          if (hidden(px, pz, sx, sz)) cost += weight * 0.4;
        }
        const nose = along ? (f.x ? ahead.z || 1 : ahead.x || 1) : 0;
        const heading = along ? (f.x ? (nose > 0 ? 0 : Math.PI) : (nose * Math.PI) / 2) : (side * Math.PI) / 2;
        found.push({ pose: { pos: { x, z }, heading }, box, cost, side: side * 2 + (along ? 0 : 1) });
      }
    }
  });
  const chosen: typeof found = [];
  const choose = () => {
    while (chosen.length < total) {
      let best: (typeof found)[number] | null = null, least = Infinity;
      for (const c of found) {
        if (chosen.some((o) => touch(o.box, c.box, GAP))) continue;
        // Rangées ensemble : même mur, même sens.
        const cost = c.cost + (chosen.length && !chosen.some((o) => o.side === c.side) ? 1 : 0);
        if (cost < least) { least = cost; best = c; }
      }
      if (!best) break;
      chosen.push(best);
    }
  };
  search(WALL);
  choose();
  // Il en manque : un passage de 2 m suffit, collé au mur. Personne ne perd une place parce qu'un trottoir a rétréci.
  if (chosen.length < total) { search(0); choose(); }
  return chosen.map((c) => c.pose);
}

export interface ParkedCar { car: StoredVehicle; at: Pose }

/** Dernier résultat, et tout ce dont il dépend. Il se déduit de l'état : le garder ne change rien. */
let last: { map: MapDef; cars: StoredVehicle[]; places: string[]; vehicles: unknown; count: number; list: readonly ParkedCar[] } | null = null;

const slotsAt = (map: MapDef, place: string): readonly Pose[] =>
  (place === HIDEOUT ? map.hideout.garageSlots : map.properties.find((p) => p.id === place)?.garageSlots) ?? [];

/**
 * Voitures rangées visibles et leur place. Par ordre de numéro, qui ne change jamais : sortir puis rentrer ne déplace personne. Une
 * voiture achetée garde sa place pendant qu'elle roule, et la prête s'il en manque. Sans place libre, une voiture n'est pas rendue.
 * Même tableau tant que rien ne change : le comparer suffit. Pure.
 */
export function parkedCars(state: GameState, map: MapDef): readonly ParkedCar[] {
  const { garage, traffic: { vehicles } } = state;
  if (last && last.map === map && last.vehicles === vehicles && last.count === vehicles.length && last.cars.length === garage.length) {
    let i = 0;
    while (i < garage.length && garage[i] === last.cars[i] && garage[i].place === last.places[i]) i++;
    if (i === garage.length) return last.list;
  }
  const claims: { id: EntityId; place: string; car: StoredVehicle | null }[] = garage.map((car) => ({ id: car.id, place: car.place, car }));
  if (garage.length) {
    for (const v of vehicles) if (v.memo.achetee === true) claims.push({ id: v.id, place: typeof v.memo.place === 'string' ? v.memo.place : HIDEOUT, car: null });
  }
  claims.sort((a, b) => a.id - b.id);
  const list: ParkedCar[] = [], used = new Map<string, (StoredVehicle | null)[]>(), left: StoredVehicle[] = [];
  for (const { place, car } of claims) {
    const row = used.get(place) ?? [], slots = slotsAt(map, place);
    used.set(place, row);
    if (row.length < slots.length) { row.push(car); if (car) list.push({ car, at: slots[row.length - 1] }); } else if (car) left.push(car);
  }
  for (const car of left) {
    const row = used.get(car.place)!, i = row.indexOf(null);
    if (i < 0) continue;
    row[i] = car;
    list.push({ car, at: slotsAt(map, car.place)[i] });
  }
  const before = last?.list, same = before?.length === list.length && list.every((p, i) => p.car === before[i].car && p.at === before[i].at);
  last = { map, cars: [...garage], places: garage.map((g) => g.place), vehicles, count: vehicles.length, list: same ? before! : list };
  return last.list;
}

/** Cases d'un rectangle tourné. Une carrosserie qui frôle le milieu d'une case ne la prend pas : le passage à côté reste ouvert. */
function cellsIn({ pos, heading }: Pose, w: number, l: number, visit: (x: number, z: number) => void): void {
  const sin = Math.sin(heading), cos = Math.cos(heading), reach = Math.hypot(w, l) / 2;
  for (let z = Math.floor(pos.z - reach); z <= pos.z + reach; z++) for (let x = Math.floor(pos.x - reach); x <= pos.x + reach; x++) {
    const dx = x + 0.5 - pos.x, dz = z + 0.5 - pos.z;
    if (Math.abs(dx * sin + dz * cos) < l / 2 - 1e-6 && Math.abs(dx * cos - dz * sin) < w / 2 - 1e-6) visit(x, z);
  }
}
/** Voitures exposées par les vendeurs, dehors et dans le lieu où il se trouve. Même tableau tant que rien ne change : le comparer suffit. */
let shown: { map: MapDef; tower: unknown; dealer: unknown; index: unknown; /** Chaque stock, puis sa longueur. */ stock: unknown[]; list: readonly DisplayCar[] } | null = null;
export function shownCars(state: GameState, map: MapDef): readonly DisplayCar[] {
  const { dealers, testDrive } = state.estate, tower = state.homes.sheet?.towerId;
  // Lue pour chaque case regardée : la comparaison ne crée rien.
  if (shown && shown.map === map && shown.tower === tower && shown.dealer === testDrive?.dealerId && shown.index === testDrive?.index) {
    const { stock } = shown;
    let n = 0;
    for (const id in dealers) {
      const { forSale } = dealers[id as keyof typeof dealers]!;
      if (stock[n] !== forSale || stock[n + 1] !== forSale.length) { n = -1; break; }
      n += 2;
    }
    if (n === stock.length) return shown.list;
  }
  const stock = Object.values(dealers ?? {}).flatMap((d): unknown[] => [d.forSale, d.forSale.length]);
  shown = { map, tower, dealer: testDrive?.dealerId, index: testDrive?.index, stock, list: displayCars(state, map) };
  return shown.list;
}
/** `at` : sa place, dans le repère du plan pour celles du dedans. */
export const cellsUnderShown = ({ model, at }: DisplayCar, visit: (x: number, z: number) => void): void => cellsIn(at, ASSETS[model].size[0], ASSETS[model].size[2], visit);
/** Cases sous une voiture rangée. */
export function cellsUnder({ car, at }: ParkedCar, visit: (x: number, z: number) => void): void {
  const { size } = ASSETS[car.model];
  cellsIn(at, size[0], size[2], visit);
}
/** Cases de toutes les places, prises ou non : l'itinéraire affiché n'y passe jamais. */
export function slotCells(map: MapDef, visit: (x: number, z: number) => void): void {
  for (const at of [...map.hideout.garageSlots, ...map.properties.flatMap((p) => p.garageSlots)]) cellsIn(at, WIDTH, LENGTH, visit);
}

/** Une voiture vient de se ranger là où quelqu'un se tenait : il se retrouve à côté, du côté de la porte. */
export function clearSlots({ state, map }: SimContext, mission: MissionState): void {
  for (const p of parkedCars(state, map)) {
    const close = mission.units.filter((u) => u.vehicleId === null && Math.abs(u.pos.x - p.at.pos.x) < LENGTH && Math.abs(u.pos.z - p.at.pos.z) < LENGTH);
    if (!close.length) continue;
    const under = new Set<number>();
    cellsUnder(p, (x, z) => under.add(cellIndex(map, x, z)));
    for (const u of close) {
      if (!under.has(cellIndex(map, Math.floor(u.pos.x), Math.floor(u.pos.z)))) continue;
      const door = map.properties.find((d) => d.id === p.car.place)?.door ?? rectCenter(map.hideout.entrance);
      u.pos = freeSpot(state, map, u.pos, door);
    }
  }
}
