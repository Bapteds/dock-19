/** Ressources : seules portes d'entrée et de sortie, avec leurs événements. */
import { canAfford, noCost } from '../query';
import type { Cost, EventOf, GameState, LedgerLine, Resources, SimContext } from '../types';
import { book, lineOf } from './phone';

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

/** Crédite sans événement : revenus continus et hors ligne. `line` : où le ranger dans le relevé du téléphone. */
export function credit(state: GameState, gain: Resources, line: LedgerLine = 'business'): void {
  for (const key of RESOURCE_KEYS) state.resources[key] += gain[key];
  state.stats.argent_gagne += gain.money;
  book(state, gain.money, line);
}

export function gain(ctx: SimContext, amount: Resources, cause: Cause): void {
  if (isEmpty(amount)) return;
  credit(ctx.state, amount, lineOf(ctx.state, cause));
  ctx.emit({ type: 'resources_changed', delta: { ...amount }, cause });
}

/** `line` : quand la cause ne dit pas assez où le ranger dans le relevé du téléphone. */
export function pay(ctx: SimContext, cost: Cost, cause: Cause, line?: LedgerLine): boolean {
  const { state } = ctx;
  if (!canAfford(state, cost)) return false;
  if (isEmpty(cost)) return true;
  const delta = noCost();
  for (const key of RESOURCE_KEYS) {
    state.resources[key] -= cost[key];
    delta[key] = cost[key] === 0 ? 0 : -cost[key];
  }
  book(state, -cost.money, line ?? lineOf(state, cause));
  ctx.emit({ type: 'resources_changed', delta, cause });
  return true;
}
