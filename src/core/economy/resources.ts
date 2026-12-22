/** Ressources : seules portes d'entrée et de sortie, avec leurs événements. */
import { canAfford, noCost } from '../query';
import type { Cost, EventOf, GameState, Resources, SimContext } from '../types';

export const RESOURCE_KEYS = ['money', 'materials', 'influence', 'parts'] as const;
type Cause = EventOf<'resources_changed'>['cause'];

/** Prix entiers : la valeur affichée est exactement celle qui est prélevée. */
export function scaleCost(cost: Cost, factor: number): Cost {
  const out = noCost();
  for (const key of RESOURCE_KEYS) out[key] = Math.round(cost[key] * factor);
  return out;
}

export function scaleResources(value: Resources, factor: number): Resources {
  const out = noCost();
  for (const key of RESOURCE_KEYS) out[key] = value[key] * factor;
  return out;
}

export function isEmpty(value: Resources): boolean {
  return RESOURCE_KEYS.every((key) => value[key] === 0);
}

/** Crédite sans événement : revenus continus et hors ligne. */
export function credit(state: GameState, gain: Resources): void {
  for (const key of RESOURCE_KEYS) state.resources[key] += gain[key];
  state.stats.argent_gagne += gain.money;
}

export function gain(ctx: SimContext, amount: Resources, cause: Cause): void {
  if (isEmpty(amount)) return;
  credit(ctx.state, amount);
  ctx.emit({ type: 'resources_changed', delta: { ...amount }, cause });
}

export function pay(ctx: SimContext, cost: Cost, cause: Cause): boolean {
  const { state } = ctx;
  if (!canAfford(state, cost)) return false;
  if (isEmpty(cost)) return true;
  const delta = noCost();
  for (const key of RESOURCE_KEYS) {
    state.resources[key] -= cost[key];
    delta[key] = cost[key] === 0 ? 0 : -cost[key];
  }
  ctx.emit({ type: 'resources_changed', delta, cause });
  return true;
}
