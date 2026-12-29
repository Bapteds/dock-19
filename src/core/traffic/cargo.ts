/**
 * Le butin chargé dans une voiture de l'équipe (`world/prizes.ts`) quand elle quitte la rue : rangée, il est sauvé ; détruite ou oubliée,
 * il est perdu et le joueur l'apprend (`cargo_lost`). Jamais en silence.
 */
import { CLOCK, TRAFFIC } from '../../data';
import { addItem } from '../economy';
import { gain } from '../economy/resources';
import { distance, noCost, rectCenter } from '../query';
import { PLAYER_ID, type GameEvent, type SimContext, type Vehicle } from '../types';
import { cargoOf, unloadVan } from '../world/prizes';
import { hasCrew, vm } from './common';

export type CargoLoss = Extract<GameEvent, { type: 'cargo_lost' }>['cause'];
/** Matériaux et armes y restent tant que personne n'est remonté (`vehicle_boarded`). Une voiture de la rue a son propre fond de coffre : il ne compte pas. */
const isLoaded = (v: Vehicle): boolean => v.role === 'equipe' && (v.memo.butin !== undefined || v.trunk.materials > 0 || v.trunk.items.length > 0);
const empty = (v: Vehicle): void => { delete v.memo.butin; delete vm(v).butinA; v.trunk = { money: 0, materials: 0, items: [] }; };

/** Tout va dans la cachette et la réserve. Sans effet si elle est vide. */
export function storeCargo(ctx: SimContext, v: Vehicle): void {
  if (!isLoaded(v)) return;
  const { materials, items } = v.trunk;
  unloadVan(ctx, v);
  if (materials) gain(ctx, { ...noCost(), materials }, 'mission');
  for (const item of items) addItem(ctx, item);
  empty(v);
}
/** Elle disparaît avec ce qu'elle porte. Sans effet si elle est vide. */
export function loseCargo(ctx: SimContext, v: Vehicle, cause: CargoLoss): void {
  if (!isLoaded(v)) return;
  const goods = cargoOf(v), { materials, items } = v.trunk;
  empty(v);
  ctx.emit({ type: 'cargo_lost', vehicleId: v.id, model: v.model, goods, materials, items: items.length, cause, pos: { ...v.pos } });
}

/** Une fois par seconde : l'heure où elle a été chargée ou quittée. */
export function stepCargo({ state: { time, traffic } }: SimContext): void {
  if (time.tick % 20) return;
  for (const v of traffic.vehicles) if (isLoaded(v) && (hasCrew(v) || vm(v).butinA === undefined)) vm(v).butinA = time.now;
}
/** Volée et chargée, elle attend dans la rue tant que le joueur est à moins de `TRAFFIC.cargo.near` mètres, ou un jour de jeu. */
export function keepsCargo({ state: { mission, time }, map }: SimContext, v: Vehicle): boolean {
  if (!isLoaded(v)) return false;
  const me = mission?.units.find((u) => u.manId === PLAYER_ID)?.pos ?? rectCenter(map.hideout.entrance);
  return time.now - (vm(v).butinA ?? time.now) < CLOCK.dayLength || distance(v.pos, me) < TRAFFIC.cargo.near;
}
