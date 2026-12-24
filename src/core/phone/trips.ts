/**
 * Venues : quelqu'un se déplace en vrai vers le joueur. `world/arrivals.ts` le met dans la ville et l'en retire ; ici on le conduit.
 *
 * Fait en vague 1 : contrôle et lecture. À écrire (dev-telephone, vague 2) : `startTrip`, `cancelTrip`, `stepTrips`.
 * Conduire : `combat.giveOrder` avec `aller` ou `conduire`, `monter`, `descendre`. Tant que `unit.memo.venue` est posé, `ai/squad.ts`
 * ne lui donne aucun ordre ; `world.endArrival(ctx, ids, 'reste')` l'efface et il suit le joueur comme les autres.
 */
import { PHONE } from '../../data';
import { unitById, vehicleById } from '../query';
import type { GameState, RejectReason, SimContext, Trip, TripRequest, Vec2 } from '../types';
import { checkArrival } from '../world';
import { contactById } from './contacts';

/** Ce contact peut-il venir maintenant ? Mêmes règles que « Appeler un homme » (`call_men`) à la planque. Pure. */
export function checkTrip(state: GameState, contactId: string, request: TripRequest): RejectReason | null {
  const contact = contactById(state, contactId);
  if (!contact || contact.gone) return 'introuvable';
  if (!contact.hasNumber) return 'numero_inconnu';
  const { trips } = state.phone;
  if (trips.some((t) => t.contactId === contactId)) return 'deja_en_route';
  if (trips.length >= PHONE.trips.max) return 'trop_de_monde';
  // Amis et livreurs : vague 3, avec `world.startVisitor`.
  if (contact.ref.type !== 'homme') return 'pas_encore_disponible';
  return checkArrival(state, [contact.ref.manId], request.vehicleId);
}
/** Où il est vraiment, pour la carte : sa voiture, sinon lui. null : plus dans la rue. Pure. */
export function tripPos(state: GameState, trip: Trip): Vec2 | null {
  const unit = trip.unitIds.map((id) => unitById(state, id)).find((u) => u !== null) ?? null;
  return vehicleById(state, unit?.vehicleId ?? null)?.pos ?? unit?.pos ?? vehicleById(state, trip.carId)?.pos ?? null;
}
/** Il part, après `checkTrip` : `world.startArrival`, première prévision par `nav.findRoute`, `phone_trip` part. */
export function startTrip(_ctx: SimContext, _contactId: string, _request: TripRequest): Trip | null {
  return null;
}
/** Il fait demi-tour, ou reste avec le joueur s'il est déjà tout près. */
export function cancelTrip(_ctx: SimContext, _tripId: number): void {}
/** Un pas : ordres, prévision, retard et sa cause, arrivée, mort en route. */
export function stepTrips(_ctx: SimContext): void {}
