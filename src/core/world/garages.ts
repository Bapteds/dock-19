/**
 * Voitures rangées (`state.garage`) : laquelle a quelle place. Les places elles-mêmes viennent de `slots.ts`. Propriétaire : dev-monde.
 * Une seule règle pour l'image et pour la grille : le rendu dessine ce que rend `parkedCars`, `geometry.ts` en fait un obstacle.
 */
import { ASSETS } from '../../data';
import { displayCars, type DisplayCar } from '../property/dealers';
import { cellIndex, rectCenter } from '../query';
import type { EntityId, GameState, MapDef, MissionState, Pose, SimContext, StoredVehicle } from '../types';
import { freeSpot } from './geometry';
import { LENGTH, WIDTH } from './slots';

/** Lieu d'une voiture rangée à la planque. Même nom que `HIDEOUT_PLACE` (`property`), qui importe `world`. */
const HIDEOUT = 'planque';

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
