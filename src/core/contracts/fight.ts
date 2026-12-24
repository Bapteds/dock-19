/** Gardes privés et hommes envoyés par vengeance : conduits d'ici, par `giveOrder`. Même façon de se battre que les équipes à distance. */
import { AI } from '../../data';
import { estimateHit, giveOrder } from '../combat';
import { cellCenter, distance, isActive } from '../query';
import type { MissionState, SimContext, Unit, Vec2 } from '../types';
import { findCover } from '../world';
import { num, post, stay } from './common';

/** Rayon où chercher un abri, en mètres. */
const SHELTER = 8;

/** Un regard, un ordre. `home` et `chase` : il ne s'éloigne pas davantage de son poste. */
export function fight(ctx: SimContext, mission: MissionState, u: Unit, home: Vec2 | null, chase: number): void {
  if (!isActive(u) || u.vehicleId !== null || u.ai?.role !== 'cible') return;
  u.ai.mode = 'combat';
  u.ai.awareness = 100;
  const { state, map } = ctx;
  const foes = mission.units.filter((o) => o.faction === 'equipe' && isActive(o)).sort((a, b) => distance(a.pos, u.pos) - distance(b.pos, u.pos));
  const foe = foes.find((o) => { const h = estimateHit(state, map, u, o); return h.inRange && h.lineOfSight; });
  if (foe) {
    if (shelter(ctx, u, foe)) return;
    // Plus de cartouches : il vient au contact ou il attend.
    if (giveOrder(ctx, u.id, { type: 'tirer', targetId: foe.id })) stay(ctx, u);
    return;
  }
  const next = foes[0];
  if (next && (!home || distance(next.pos, home) <= chase)) post(ctx, u, next.pos, true);
  else if (home) post(ctx, u, home, false);
  else stay(ctx, u);
}
/** Touché à découvert, il gagne une fois un abri d'où il tire encore. */
function shelter(ctx: SimContext, u: Unit, foe: Unit): boolean {
  const { now } = ctx.state.time, { memo } = u.ai!;
  if (u.order?.type === 'couvrir') return true;
  if (u.hp >= u.stats.maxHp || now < num(memo, 'abriA')) return false;
  memo.abriA = now + AI.police.loseTrackAfter;
  const [spot] = findCover(ctx.state, ctx.map, u.pos, [foe.pos], SHELTER);
  return spot !== undefined && !giveOrder(ctx, u.id, { type: 'couvrir', to: cellCenter(spot) });
}
