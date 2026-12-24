/**
 * La vie de la cour, un pas à la fois : détenus et gardiens vont d'une place à l'autre, une bagarre se joue aux poings.
 * Un civil n'a pas d'ennemi pour `combat` : les coups d'un détenu partent d'ici, avec les règles de tous.
 *
 * `prison.memo` : `bagarre`, le détenu en face ; `bagarreA`, son début ; `calmeA`, la fin de la dernière ; `rancuneA`, prochaine provocation.
 */
import { JUSTICE, WEAPONS } from '../../data';
import { giveOrder } from '../combat';
import { engage } from '../combat/attack';
import { computeHit, newDetail } from '../combat/hit';
import { turnTo } from '../combat/move';
import { clamp, distance, isActive } from '../query';
import { TICK_DT, type EntityId, type GameState, type Inmate, type PrisonState, type SimContext, type Unit, type Vec2 } from '../types';
import { civicLayout, lineOfSight } from '../world';
import { castOf, spotsOf } from './cast';

// Réglages techniques.
const THINK = Math.round(0.5 / TICK_DT);
/** Arrivé, en mètres. */
const THERE = 0.8;
/** Secondes avant de réessayer un chemin refusé, ou d'abandonner un trajet. */
const RETRY = 3, GIVE_UP = 60;

const { brawl: BRAWL, move: MOVE } = JUSTICE.prison;
const detail = newDetail();

export const num = (memo: PrisonState['memo'], key: string, fallback = 0): number => (typeof memo[key] === 'number' ? memo[key] : fallback);
export const inmateUnit = (state: GameState, inmateId: EntityId): Unit | null =>
  castOf(state, 'detenu').find((u) => u.ai!.memo.detenu === inmateId) ?? null;
export const isBrawling = ({ memo }: PrisonState): boolean => typeof memo.bagarre === 'number';
export function shiftRelation(inmate: Inmate, by: number): void {
  inmate.relation = clamp(inmate.relation + by, -100, 100);
}
/** Plus on est respecté, plus il faut en faire. Une perte compte toujours en entier. */
export function shiftRespect(prison: PrisonState, by: number): void {
  const gain = by > 0 ? by * (1 - prison.respect / JUSTICE.prison.respectScale) : by;
  prison.respect = clamp(prison.respect + gain, 0, 100);
}

export function startBrawl(ctx: SimContext, prison: PrisonState, inmateId: EntityId): void {
  const u = inmateUnit(ctx.state, inmateId);
  if (!u || isBrawling(prison)) return;
  prison.memo.bagarre = inmateId;
  prison.memo.bagarreA = ctx.state.time.now;
  u.ai!.mode = 'combat';
}
function endBrawl(ctx: SimContext, prison: PrisonState, won: boolean): void {
  const inmateId = Number(prison.memo.bagarre), u = inmateUnit(ctx.state, inmateId), { now } = ctx.state.time;
  delete prison.memo.bagarre;
  delete prison.memo.bagarreA;
  prison.memo.calmeA = now;
  prison.memo.rancuneA = now + BRAWL.grudgeEvery;
  if (u) {
    u.ai!.mode = 'calme';
    u.ai!.memo.bougeA = now;
    u.targetId = null;
    giveOrder(ctx, u.id, { type: 'attendre' });
  }
  if (won) {
    const inmate = prison.inmates.find((i) => i.id === inmateId);
    shiftRespect(prison, BRAWL.winRespect);
    if (inmate) shiftRelation(inmate, JUSTICE.prison.winRelation);
  }
  ctx.emit({ type: 'prison_acted', act: 'defier', inmateId, success: won });
}

/** `isolement` : il a frappé un gardien, ou quelqu'un après la fin d'une bagarre. */
export function stepYard(ctx: SimContext, prison: PrisonState, me: Unit): 'isolement' | null {
  const { state } = ctx, { now, tick } = state.time, inmates = castOf(state, 'detenu'), guards = castOf(state, 'gardien');
  for (const e of ctx.events) {
    if (e.type !== 'melee' || e.attackerId !== me.id || e.targetId === null) continue;
    if (guards.some((g) => g.id === e.targetId)) return 'isolement';
    const inmateId = state.mission!.units.find((u) => u.id === e.targetId)?.ai?.memo.detenu;
    if (typeof inmateId !== 'number' || prison.memo.bagarre === inmateId) continue;
    if (isBrawling(prison) || now - num(prison.memo, 'calmeA', -Infinity) < BRAWL.calm) return 'isolement';
    const inmate = prison.inmates.find((i) => i.id === inmateId);
    if (inmate) shiftRelation(inmate, BRAWL.attackRelation);
    startBrawl(ctx, prison, inmateId);
  }
  if (isBrawling(prison)) stepBrawl(ctx, prison, me, guards);
  else if (tick % THINK === 0 && now >= num(prison.memo, 'rancuneA')) provoke(ctx, prison, me, inmates);
  const foe = isBrawling(prison) ? inmateUnit(state, Number(prison.memo.bagarre)) : null;
  const helper = foe ? nearest(guards, me.pos) : null;
  for (const u of [...inmates, ...guards]) if (u !== foe && u !== helper) stroll(ctx, u);
  return null;
}

const nearest = (list: readonly Unit[], p: Vec2): Unit | null =>
  list.reduce<Unit | null>((a, b) => (!a || distance(b.pos, p) < distance(a.pos, p) ? b : a), null);

/** Un ennemi juré ne laisse pas passer l'occasion. */
function provoke(ctx: SimContext, prison: PrisonState, me: Unit, inmates: readonly Unit[]): void {
  const foe = inmates.find((u) => distance(u.pos, me.pos) <= BRAWL.grudgeRange && lineOfSight(ctx.state, ctx.map, u.pos, me.pos)
    && (prison.inmates.find((i) => i.id === u.ai!.memo.detenu)?.relation ?? 0) <= BRAWL.hostileAt);
  if (foe) startBrawl(ctx, prison, Number(foe.ai!.memo.detenu));
}

function stepBrawl(ctx: SimContext, prison: PrisonState, me: Unit, guards: readonly Unit[]): void {
  const { state, map } = ctx, { now, tick } = state.time, u = inmateUnit(state, Number(prison.memo.bagarre));
  if (!u || u.hp < u.stats.maxHp * BRAWL.yieldHp) { endBrawl(ctx, prison, true); return; }
  if (now - num(prison.memo, 'bagarreA') >= BRAWL.guardDelay) { endBrawl(ctx, prison, false); return; }
  const think = tick % THINK === 0, guard = nearest(guards, me.pos);
  if (think && guard && distance(guard.pos, me.pos) > 2) giveOrder(ctx, guard.id, { type: 'aller', to: { ...me.pos }, run: true });
  if (distance(u.pos, me.pos) > WEAPONS[u.weapon.id].rangeBest) {
    if (think || !u.path.length) giveOrder(ctx, u.id, { type: 'aller', to: { ...me.pos }, run: true });
    return;
  }
  const h = computeHit(state, map, u, me, false, detail);
  if (!h.inRange || !h.lineOfSight) return;
  if (u.order?.type !== 'attendre') giveOrder(ctx, u.id, { type: 'attendre' });
  u.path = [];
  engage(ctx, state.mission!, u, me, h);
}

/** D'une place à l'autre, puis il y reste un moment. */
function stroll(ctx: SimContext, u: Unit): void {
  const { state, rng } = ctx, { now, tick } = state.time, memo = u.ai!.memo, guard = u.ai!.role === 'gardien';
  const spot = civicLayout('prison').spots[num(memo, 'poste', -1)];
  if (memo.enRoute === true) {
    const there = spot && distance(u.pos, spot.pos) <= THERE;
    if (!there && u.order?.type === 'aller' && now < num(memo, 'bougeA')) return;
    memo.enRoute = false;
    const [min, max] = guard ? MOVE.guardStay : MOVE.stay;
    memo.bougeA = now + (there ? rng.range(min, max) : RETRY);
    giveOrder(ctx, u.id, { type: 'attendre' });
    return;
  }
  if (now < num(memo, 'bougeA')) {
    if (spot && !u.path.length && distance(u.pos, spot.pos) <= THERE) turnTo(u, spot.heading, ctx.dt);
    return;
  }
  if ((tick + u.id) % THINK) return;
  const taken = new Set(state.mission!.units.filter((o) => o !== u && isActive(o)).map((o) => o.ai?.memo.poste));
  const free = (guard ? spotsOf('prison', 'garde') : spotsOf('prison', 'detenu', 'lit')).filter(({ index }) => index !== memo.poste && !taken.has(index));
  if (!free.length) { memo.bougeA = now + RETRY; return; }
  const next = rng.pick(free);
  if (giveOrder(ctx, u.id, { type: 'aller', to: { ...next.spot.pos }, run: false })) { memo.bougeA = now + RETRY; return; }
  memo.poste = next.index;
  memo.enRoute = true;
  memo.bougeA = now + GIVE_UP;
}
