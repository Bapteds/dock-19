/**
 * Biens, locataires, squat et voitures achetées. Propriétaire : dev-immobilier. Seul module à écrire dans `state.estate`.
 * Paie par `economy.spend`, blanchit par la capacité qu'il annonce. Travail à faire : docs/V3-CONSIGNES.md.
 */
import type {
  EstateState, GameState, Interaction, MapDef, PropertyCommand, PropertyState, RejectReason, SimContext,
} from '../types';

export function newEstate(map: MapDef): EstateState {
  return {
    list: Object.fromEntries(map.properties.map((p): [string, PropertyState] => [p.id, {
      tenure: 'aucune', use: null, level: 0, since: 0, paid: 0, tenant: null, candidate: null, nextRentAt: 0, eviction: 0,
    }])),
    forSale: [], saleChangesAt: 0,
  };
}

/** Un pas, en dernier : loyers, humeur des locataires, squat, offres du concessionnaire. */
export function stepProperty(_ctx: SimContext): void {}

/** Biens qui servent de planque : `world` en fait des points de départ et de retour. Pure. */
export function hideoutsOf(_state: GameState): string[] {
  return [];
}
/** Lits en plus pour les hommes. Pour `economy.maxMen`. Pure. */
export function extraBeds(_state: GameState): number {
  return 0;
}
/** Places de voiture : 'planque' (celles de la V2) ou un bien « garage ». Pure. Pour `traffic` et l'interface. */
export function garagePlaces(_state: GameState): { place: string; total: number; used: number }[] {
  return [];
}
/** Argent sale qu'un bien loué peut blanchir par jour, 0 sinon. Pure. Pour `economy`. */
export function launderCapacity(_state: GameState, _propertyId: string): number {
  return 0;
}
/** Le fisc prend un bien : perdu, sans remboursement. Pour `economy`. */
export function seizeProperty(_ctx: SimContext, _propertyId: string): void {}

export function propertyInteractions(_state: GameState): Interaction[] {
  return [];
}
export function checkPropertyCommand(_state: GameState, _command: PropertyCommand): RejectReason | null {
  return 'pas_encore_disponible';
}
export function applyPropertyCommand(ctx: SimContext, command: PropertyCommand): RejectReason | null {
  return checkPropertyCommand(ctx.state, command);
}
