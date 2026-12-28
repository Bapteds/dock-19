/** Corps porté, posé, mis dans un coffre. Seul `npc` écrit dans `npc.bodies` : tout passe par `placeBody`. */
import { PLAYER, TRAFFIC } from '../../data';
import { placeBody } from '../npc';
import { distance, isActive, vehicleById } from '../query';
import { reachGap } from '../traffic';
import type { Body, EntityId, GameState, MapDef, PlayerCommand, RejectReason, SimContext, Unit, Vec2, Vehicle } from '../types';
import { apart, getMap, lineOfSight } from '../world';
import { playerUnit } from './move';

export type BodyCommand = Extract<PlayerCommand, { type: 'carry_body' | 'drop_body' | 'trunk_body' }>;

const REACH = PLAYER.interactDistance;

export const bodyById = (state: GameState, id: EntityId | null): Body | null =>
  id === null ? null : (state.npc.bodies.find((b) => b.id === id) ?? null);
export const bodyInTrunk = (state: GameState, vehicleId: EntityId): Body | null =>
  state.npc.bodies.find((b) => b.vehicleId === vehicleId) ?? null;

/** À pied, debout, les mains libres. */
const freeHands = (state: GameState, unit: Unit): boolean => state.player.bodyId === null && unit.carrying === null;

/** Au sol, à portée, sans mur entre eux. */
export function canReachBody(state: GameState, map: MapDef, unit: Unit, body: Body): boolean {
  return body.vehicleId === null && distance(unit.pos, body.pos) <= REACH && lineOfSight(state, map, unit.pos, body.pos);
}
/** Coffre qu'il peut ouvrir : une voiture à lui, arrêtée, en état. */
export function checkTrunk(state: GameState, unit: Unit, car: Vehicle | null): RejectReason | null {
  if (!car) return 'introuvable';
  if (car.role !== 'equipe') return 'verrouille';
  if (car.mode === 'epave' || car.burnLeft !== null || car.hp <= 0) return 'vehicule_hors_service';
  if (apart(car.pos, unit.pos) || reachGap(car, unit.pos) > REACH || Math.abs(car.speed) > TRAFFIC.drive.exitMaxSpeed) return 'hors_de_portee';
  const inside = bodyInTrunk(state, car.id);
  if (state.player.bodyId !== null) return inside ? 'vehicule_plein' : null;
  return inside && freeHands(state, unit) ? null : 'inutile';
}

export function checkBody(state: GameState, command: BodyCommand): RejectReason | null {
  const unit = playerUnit(state);
  if (!unit || !isActive(unit) || state.player.status.kind !== 'libre') return 'personnage_indisponible';
  if (unit.vehicleId !== null) return 'inutile';
  switch (command.type) {
    case 'carry_body': {
      const body = bodyById(state, command.bodyId);
      if (!body) return 'introuvable';
      if (!freeHands(state, unit)) return 'inutile';
      return canReachBody(state, getMap(), unit, body) ? null : 'hors_de_portee';
    }
    case 'drop_body':
      return state.player.bodyId === null ? 'inutile' : null;
    case 'trunk_body':
      return checkTrunk(state, unit, vehicleById(state, command.vehicleId));
  }
}

export function applyBody(ctx: SimContext, command: BodyCommand): void {
  const { state } = ctx, { player } = state, unit = playerUnit(state)!;
  if (command.type === 'drop_body') { dropBody(ctx); return; }
  // Un geste en cours s'arrête là.
  unit.order = null;
  unit.path = [];
  if (command.type === 'trunk_body' && player.bodyId !== null) {
    const car = vehicleById(state, command.vehicleId)!, id = player.bodyId;
    player.bodyId = null;
    move(ctx, id, car.pos, car.id);
    return;
  }
  const body = command.type === 'carry_body' ? bodyById(state, command.bodyId)! : bodyInTrunk(state, command.vehicleId)!;
  player.bodyId = body.id;
  move(ctx, body.id, unit.pos, null);
}

/** `at` garde son étage : un corps posé au quatrième y reste. */
function move(ctx: SimContext, bodyId: EntityId, at: Vec2, vehicleId: EntityId | null): void {
  const pos = { ...at };
  placeBody(ctx, bodyId, pos, vehicleId);
  ctx.emit({ type: 'body_moved', bodyId, pos: { ...pos }, vehicleId });
}

/** Posé où il est. Sans effet s'il ne porte rien. */
export function dropBody(ctx: SimContext): void {
  const { state } = ctx, { player } = state, body = bodyById(state, player.bodyId), unit = playerUnit(state);
  player.bodyId = null;
  // Monté en voiture entre-temps : le corps reste où on l'a vu en dernier, pas sous le volant.
  if (body) move(ctx, body.id, unit && unit.vehicleId === null ? unit.pos : body.pos, null);
}

/** Un pas, après le déplacement : le corps suit, ou tombe s'il ne peut plus le porter. */
export function stepBody(ctx: SimContext, unit: Unit): void {
  const { player } = ctx.state;
  if (player.bodyId === null) return;
  if (!bodyById(ctx.state, player.bodyId)) { player.bodyId = null; return; }
  if (unit.life !== 'actif' || unit.vehicleId !== null) dropBody(ctx);
  else placeBody(ctx, player.bodyId, { ...unit.pos }, null);
}
