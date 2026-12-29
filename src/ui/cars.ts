/** Voitures : laquelle vise-t-on, qui est à bord, qui conduit. Traduit les déplacements selon qu'on est à pied ou au volant. */
import type { PickResult } from '../app/api';
import { distance, isActive, openRelays, rectCenter, vehicleById } from '../core/query';
import { VEHICLE_IDS, type EntityId, type GameState, type MapObject, type MissionState, type Unit, type Vec2, type Vehicle, type VehicleId } from '../core/types';
import { cargoOf } from '../core/world';
import { ACTIONS, TRAFFIC, VEHICLES } from '../data';
import { selected, send } from './orders';
import { store } from './store';

/** Mètres où la touche « Monter » prend la voiture la plus proche sans demander laquelle. */
const REACH = 8;
const MODELS = new Set<string>(VEHICLE_IDS);

/** Voiture que l'on peut désigner : un véhicule de la partie, ou une voiture garée de la carte. */
export interface Car {
  id: EntityId | string;
  model: VehicleId;
  pos: Vec2;
  /** null : garée là depuis toujours, personne ne l'a touchée. */
  vehicle: Vehicle | null;
}
const parked = (o: MapObject): Car => ({ id: o.id, model: o.asset as VehicleId, pos: rectCenter(o.rect), vehicle: null });
const moving = (v: Vehicle): Car => ({ id: v.id, model: v.model, pos: v.pos, vehicle: v });

let lots: MapObject[] | null = null;
/** Voitures garées de la carte : la liste ne change jamais, seules les voitures prises en sortent. */
const parkedCars = (): MapObject[] => (lots ??= store.api.map.objects.filter((o) => MODELS.has(o.asset)));

export function carById(s: GameState, id: EntityId | string | null | undefined): Car | null {
  if (id == null || !s.mission?.sortie) return null;
  if (typeof id === 'number') {
    const v = vehicleById(s, id);
    return v && moving(v);
  }
  const o = s.traffic.takenObjects.includes(id) ? undefined : parkedCars().find((x) => x.id === id);
  return o ? parked(o) : null;
}

/** Hommes de l'équipe à bord, le conducteur d'abord. */
export function aboard(m: MissionState, v: Vehicle): Unit[] {
  return v.seats.flatMap((id) => m.units.filter((u) => u.id === id && u.faction === 'equipe'));
}
export const isOurs = (m: MissionState, v: Vehicle): boolean => v.role === 'equipe' || v.role === 'livraison' || aboard(m, v).length > 0;

/** Le butin d'un coup chargé dans la camionnette de l'équipe : « 4 objets, 120 matériaux ». null : rien dedans. */
export function vanLoot(v: Vehicle | null): string | null {
  if (!v || v.role !== 'equipe' || v.model !== ACTIONS.livraison.vehicle || v.mode === 'epave') return null;
  const things = cargoOf(v).length + v.trunk.items.length, materials = Math.floor(v.trunk.materials);
  return [things && `${things} objet${things > 1 ? 's' : ''}`, materials && `${materials} matériaux`].filter(Boolean).join(', ') || null;
}

/** Pourquoi on ne peut pas y monter, ou null. */
export function whyNotBoard(m: MissionState, { model, vehicle: v }: Car): string | null {
  if (!v) return null;
  if (v.mode === 'epave' || v.burnLeft !== null) return 'Elle ne roulera plus';
  const crew = v.seats.filter((id) => id !== null);
  if (crew.length && !aboard(m, v).length) return 'Occupée';
  if (crew.length >= VEHICLES[model].seats) return 'Plus de place à bord';
  if ((v.mode === 'circule' || v.mode === 'fuite') && Math.abs(v.speed) > TRAFFIC.drive.exitMaxSpeed) return 'Elle roule : attends qu\'elle s\'arrête';
  return null;
}

export function carAt(pick: PickResult): Car | null {
  const s = store.api.getState();
  return s ? carById(s, pick.vehicle) : null;
}
/** Mètres où l'on retourne à sa propre voiture plutôt que d'en prendre une trop petite. */
const REACH_OWN = 40;
export const freeSeats = ({ model, vehicle: v }: Car): number => VEHICLES[model].seats - (v ? v.seats.filter((id) => id !== null).length : 0);
/** La plus proche des hommes choisis, à quelques pas. Celle où tout le monde tient passe d'abord, puis les nôtres. */
export function nearestCar(units: Unit[]): Car | null {
  const s = store.api.getState();
  const m = s?.mission;
  if (!s || !m?.sortie || !units.length) return null;
  let best: Car | null = null, gap = Infinity;
  const look = (car: Car, ours: boolean) => {
    const d = Math.min(...units.map((u) => distance(u.pos, car.pos)));
    const fits = freeSeats(car) >= units.length;
    if (d > (ours && fits ? REACH_OWN : REACH) || whyNotBoard(m, car)) return;
    const rank = d + (fits ? 0 : REACH_OWN * 2) - (ours && d <= REACH ? REACH : 0);
    if (rank < gap) { best = car; gap = rank; }
  };
  for (const v of s.traffic.vehicles) look(moving(v), isOurs(m, v));
  for (const o of parkedCars()) if (!s.traffic.takenObjects.includes(o.id)) look(parked(o), false);
  return best;
}

export interface Ride { vehicle: Vehicle; crew: Unit[]; driver: Unit | null }
/** Voiture des hommes choisis. `driver` null : plus personne au volant. */
export function ride(): Ride | null {
  const s = store.api.getState();
  const m = s?.mission;
  if (!s || !m) return null;
  for (const u of selected()) {
    const vehicle = vehicleById(s, u.vehicleId);
    if (!vehicle) continue;
    const crew = aboard(m, vehicle);
    return { vehicle, crew, driver: crew.find((x) => x.id === vehicle.seats[0] && isActive(x)) ?? null };
  }
  return null;
}
/** Tous les hommes choisis sont en voiture : la barre d'ordres devient celle du volant. */
export const riding = (units: Unit[]): boolean => units.length > 0 && units.every((u) => u.vehicleId !== null);

/** Va à un point : à pied pour ceux qui marchent, au volant pour ceux qui sont à bord. Descendre est un ordre à part. */
export function moveTo(units: Unit[], to: Vec2, run = false): void {
  const s = store.api.getState();
  const m = s?.mission;
  if (!s || !m) return;
  send(units.filter((u) => u.vehicleId === null), { type: 'aller', to: { ...to }, run });
  for (const id of new Set(units.map((u) => u.vehicleId))) {
    const v = vehicleById(s, id);
    if (!v) continue;
    const crew = aboard(m, v).filter(isActive);
    // Conducteur à terre : un passager prend le volant.
    const driver = crew.find((u) => u.id === v.seats[0]) ?? crew[0];
    if (driver) send([driver], { type: 'conduire', to: { ...to } });
  }
}
/** Repli : court, ou roule, vers la planque ou le relais le plus proche. */
export function goHome(units: Unit[]): void {
  send(units.filter((u) => u.vehicleId === null), { type: 'fuir', to: null });
  const cars = units.filter((u) => u.vehicleId !== null);
  if (cars.length) moveTo(cars, homeStop(cars[0]!.pos));
}
/** Où arrêter une voiture pour être rentré : la base ouverte la plus proche. */
export function homeStop(from: Vec2): Vec2 {
  const { map, getState } = store.api;
  const spots = [map.hideout.vehicleSpawn.pos, ...openRelays(getState()!, map).map((r) => r.vehicleSpawn.pos)];
  return spots.reduce((a, b) => (distance(from, b) < distance(from, a) ? b : a));
}
/** Au volant, on ne tire pas : les passagers s'en chargent. */
export function shooters(units: Unit[]): Unit[] {
  const s = store.api.getState();
  if (!s || TRAFFIC.driveBy.driverShoots) return units;
  return units.filter((u) => vehicleById(s, u.vehicleId)?.seats[0] !== u.id);
}
