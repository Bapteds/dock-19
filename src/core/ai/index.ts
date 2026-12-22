/** Propriétaire : dev-ia. N'agit que par `giveOrder` (combat) et par des événements. */
import type { AiRole, AiState, SimContext, Vec2 } from '../types';

/** État initial, appelé par `world` avant `createUnit`. Décale `nextThinkTick` pour étaler le calcul. */
export function createAiState(ctx: SimContext, role: AiRole, home: Vec2): AiState {
  return {
    role, mode: 'calme', awareness: 0, nextThinkTick: ctx.state.time.tick + ctx.rng.int(0, 9),
    lastSeen: null, home: { ...home }, reportIn: null, memo: {},
  };
}

/** Un pas : perception, alerte, décisions, moral, témoins. Sans effet hors mission. */
export function stepAi(ctx: SimContext): void {}
