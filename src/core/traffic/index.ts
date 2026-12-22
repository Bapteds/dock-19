/**
 * Circulation, conduite, dégâts des véhicules. Propriétaire : dev-combat. Vide pour l'instant.
 * Seul module à écrire dans `state.traffic`, dans `unit.vehicleId`, et dans la position d'une unité à bord.
 * Contrat complet : docs/ARCHITECTURE.md, « Circulation ».
 */
import { TRAFFIC } from '../../data';
import type {
  EntityId, GameState, Junction, Order, RejectReason, SimContext, StoredVehicle, TrafficCommand, TrafficState, Unit,
  Vec2, Vehicle, VehicleId,
} from '../types';

export function newTraffic(): TrafficState {
  return { vehicles: [], takenObjects: [], gridVersion: 0, memo: {} };
}

/** Un pas, après `ai` et avant `combat`. En mission lancée du menu, ne fait rien. */
export function stepTraffic(_ctx: SimContext): void {}

export function checkTrafficCommand(state: GameState, command: TrafficCommand): RejectReason | null {
  return state.traffic.vehicles.some((v) => v.id === command.vehicleId) ? 'pas_au_volant' : 'introuvable';
}
export function applyTrafficCommand(ctx: SimContext, command: TrafficCommand): RejectReason | null {
  return checkTrafficCommand(ctx.state, command);
}

/** Ordres `monter`, `descendre` et `conduire`. `combat/orders.ts` les range ; leur déroulé est ici. */
export type VehicleOrder = Extract<Order, { type: 'monter' | 'descendre' | 'conduire' }>;
export function checkVehicleOrder(_ctx: SimContext, _unit: Unit, _order: VehicleOrder): RejectReason | null {
  return 'pas_encore_disponible';
}

/**
 * Couleur du feu pour les voies de cet axe. Fonction pure du temps : rien à sauvegarder, le rendu l'appelle aussi.
 * `axis` : axe de la voie qui arrive au croisement.
 */
export function lightAt(junction: Junction, axis: 'x' | 'z', now: number): 'vert' | 'orange' | 'rouge' {
  const { green, orange, allRed } = TRAFFIC.lights;
  const half = green + orange + allRed;
  const t = (now + junction.offset + (axis === 'z' ? half : 0)) % (2 * half);
  return t < green ? 'vert' : t < green + orange ? 'orange' : 'rouge';
}

export interface VehicleSpec {
  model: VehicleId; pos: Vec2; heading: number; role: Vehicle['role']; mode: Vehicle['mode'];
  /** Places occupées, dans l'ordre. Les unités sont mises à bord. */
  crew?: Unit[];
}
/** Pour `world` et `city` : voiture de police, fourgon blindé, livraison, voiture de luxe. */
export function spawnVehicle(_ctx: SimContext, _spec: VehicleSpec): Vehicle | null {
  return null;
}
/** Balle ou explosion. `attackerId` null : accident. */
export function damageVehicle(_ctx: SimContext, _vehicle: Vehicle, _amount: number, _attackerId: EntityId | null): void {}
/** Fait descendre tout le monde à côté, sur des cases libres. */
export function emptyVehicle(_ctx: SimContext, _vehicle: Vehicle): void {}
/** Fin de sortie : range la voiture de l'équipe si le garage a de la place. */
export function storeVehicle(_ctx: SimContext, _vehicle: Vehicle): StoredVehicle | null {
  return null;
}
