/** V4. Véhicules appelés : secours, voiture d'une cible ou d'un tueur. Propriétaire : dev-ia. Appelé par `crime` et `contracts`. */
import type { EntityId, SimContext, Vec2, VehicleId, WayId } from '../types';

export interface VehicleCall {
  model: VehicleId;
  role: 'secours' | 'contrat';
  /** Où s'arrêter : au bord de la chaussée, au plus près. */
  to: Vec2;
  /** Voie par laquelle il entre en ville. null : la plus proche hors de vue. */
  from: WayId | null;
  siren: boolean;
  /** Unités déjà créées à asseoir à bord. */
  unitIds: EntityId[];
}
/** Fait venir le véhicule par les rues. Rend `Vehicle.id`, ou null s'il ne peut pas exister (pas de sortie du personnage, trop loin). */
export function callVehicle(_ctx: SimContext, _call: VehicleCall): EntityId | null {
  return null;
}
/** Il repart par les rues et disparaît hors de vue. */
export function dismissVehicle(_ctx: SimContext, _vehicleId: EntityId): void {}
