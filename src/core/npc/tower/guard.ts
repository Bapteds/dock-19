/**
 * Le gardien du hall. Il salue une tenue correcte ; devant une cagoule ou une arme, il sort de son comptoir et barre le passage. Qui se corrige aussitôt passe,
 * qui insiste fait venir la police. Il ne se bat pas. Une arme pointée sur lui le fait obéir, comme tout le monde : voir `react.ts`.
 */
import { CLOCK, HOMES, NPC } from '../../../data';
import { stainMult } from '../../crime';
import { V4_OPEN, distance, isActive, nearestStreet } from '../../query';
import { PLAYER_ID, type MapDef, type Mind, type SimContext, type TowerDef, type TowerState, type Unit, type Vec2 } from '../../types';
import { sheetOf } from '../../world';
import { bring, createMind, go, hold, num, sees, type Scene } from '../common';
import { isAimedAt, react } from '../react';
import { rngOf } from '../residents';
import { noteSight } from '../witness';

// Réglages techniques.
/** Il se met à cette distance, sur le chemin de celui qu'il arrête. */
const BLOCK = 1.4;
/** Si près de l'ascenseur ou de l'escalier, c'est insister. */
const FORCING = 1.8, INSISTS = 3;
/** Une tenue tachée de sang à ce point n'est plus correcte. */
const STAINED = 1.05;
/** Un autre le remplace, en jours. La porte de la rue qu'on force s'entend encore quand on entre, en secondes. */
const RELIEF = 1, HEARD = 60;
const MEN = ['Marcel', 'Roland', 'Antoine', 'Joseph', 'Lucien', 'Armand'];

type Open = NonNullable<ReturnType<typeof sheetOf>>;
const hoursOf = (h: number): number => (h / 24) * CLOCK.dayLength;

export const guardId = (towerId: string): string => `${towerId}:gardien`;
export const isGuard = (mind: Mind | undefined): boolean => mind?.memo.poste === true;

/** Tant que c'est posé, `world` refuse l'ascenseur et l'escalier (`en_vue`). */
function bar({ ctx: { state } }: Scene, towerId: string, until: number | null): void {
  const { homes } = state, marks: TowerState | undefined = homes.towers?.[towerId];
  if (until !== null) ((homes.towers ??= {})[towerId] ??= {}).guardUntil = until;
  else if (marks) delete marks.guardUntil;
}
const refused = ({ ctx: { state }, now }: Scene, towerId: string): boolean => (state.homes.towers?.[towerId]?.guardUntil ?? 0) > now;

/** Le hall s'ouvre : il est à son poste, jour et nuit. */
export function postGuard(s: Scene, { tower, plan }: Open): Unit | null {
  const { npc, ctx } = s, post = plan.hall?.guard ?? null;
  if (!tower.guard || tower.venue || !post) return null;
  if (num(npc.memo, `im_releve_${tower.id}`) > s.now) { bar(s, tower.id, null); return null; }
  delete npc.memo[`im_releve_${tower.id}`];
  const ahead = { ...post.pos, x: post.pos.x + Math.sin(post.heading) * 3, z: post.pos.z + Math.cos(post.heading) * 3 };
  const u = bring(s, 'concierge', post.pos, ahead, nearestStreet(ctx.map, tower.door)), rng = rngOf(guardId(tower.id));
  u.name = `${rng.pick(MEN)}, gardien`;
  u.model = rng.pick(['passant_1', 'passant_2', 'passant_3'] as const);
  u.heading = post.heading;
  const mind = createMind(s, u, 'cooperatif', guardId(tower.id), false);
  if (u.ai) u.ai.role = 'concierge';
  mind.memo.poste = true;
  // Il a entendu forcer la porte de la rue : il ne laissera pas passer celui qui entre.
  if (s.now - num(npc.memo, `im_alerte_${tower.id}`, -Infinity) < HEARD) bar(s, tower.id, s.now + hoursOf(HOMES.tower.guard.refuseHours));
  return u;
}
export function guardDied(ctx: SimContext, residentId: string): void {
  ctx.state.npc.memo[`im_releve_${residentId.split(':')[0]}`] = Math.round(ctx.state.time.now + RELIEF * CLOCK.dayLength);
}

/** Son appel commence : le refus tient jusqu'au soir, et le joueur le voit décrocher. */
export function guardCalls(s: Scene, mind: Mind, pos: Vec2): void {
  const towerId = mind.residentId!.split(':')[0];
  bar(s, towerId, s.now + hoursOf(HOMES.tower.guard.refuseHours));
  if (mind.memo.dit === 'appelle') return;
  mind.memo.dit = 'appelle';
  s.ctx.emit({ type: 'guard_reacted', towerId, unitId: mind.unitId, pos: { ...pos }, what: 'appelle' });
}

/** Cagoule, arme en main, ou vêtements tachés de sang. */
function isShady(s: Scene, o: Unit): boolean {
  const { state } = s.ctx;
  return o.weapon.id !== 'poings' || (o.manId === PLAYER_ID && (state.player.masked || (V4_OPEN && stainMult(state) > STAINED)));
}
function say(s: Scene, mind: Mind, u: Unit, towerId: string, what: 'laisse' | 'refuse'): void {
  if (mind.memo.dit === what) return;
  mind.memo.dit = what;
  s.ctx.emit({ type: 'guard_reacted', towerId, unitId: u.id, pos: { ...u.pos }, what });
}

/** Tous les quelques pas, dans le hall ouvert. `dt` : depuis la dernière fois. */
export function stepGuard(s: Scene, { tower, plan }: Open, dt: number): void {
  const mind = Object.values(s.npc.minds).find(isGuard), u = mind && s.byId.get(mind.unitId);
  // Mort, à terre, ou qui obéit sous la menace : plus personne ne garde le passage.
  if (!mind || !u || !isActive(u) || mind.reaction === 'obeir' || mind.reaction === 'faire_semblant') {
    if (tower.guard) bar(s, tower.id, null);
    return;
  }
  if (mind.mode !== 'calme') return;
  const { memo } = mind, { sight, patience, refuseHours } = HOMES.tower.guard, post = plan.hall!.guard!, { state, map } = s.ctx;
  const seen = s.team.filter((o) => distance(o.pos, u.pos) <= sight * (o.crouched ? NPC.vision.crouchMult : 1) && sees(s, u.pos, o.pos));
  const shady = seen.find((o) => isShady(s, o)), player = s.player && seen.includes(s.player) ? s.player : null;
  // Une arme pointée sur lui : c'est `mind.ts` qui le fait réagir.
  if (shady && isAimedAt(state, shady, u)) return;
  // Déjà chassé plus tôt, ou la porte de la rue vient de céder : sa tenue n'y change rien.
  if (player && memo.dit === undefined && refused(s, tower.id)) memo.connu = true;
  const stop = shady ?? (memo.connu === true ? player : null);
  if (!stop) {
    // Arme rangée, cagoule ôtée à temps : c'est réglé. Hors de sa vue, il attend.
    if (player) { bar(s, tower.id, null); say(s, mind, u, tower.id, 'laisse'); mind.look = null; }
    back(s, u, post);
    return;
  }
  noteSight(state, map, memo, u.pos);
  if (memo.dit !== 'refuse') {
    memo.reste = patience;
    delete memo.loin;
    bar(s, tower.id, s.now + hoursOf(refuseHours));
    say(s, mind, u, tower.id, 'refuse');
  }
  block(s, mind, u, stop, plan.lift.at, plan.stairs.at);
  const forcing = [plan.lift.at, plan.stairs.at].some((p) => distance(p, stop.pos) < FORCING);
  // Il laisse le temps de ressortir : seul celui qui reste ou avance lui fait perdre patience.
  const out = plan.exit ? distance(stop.pos, plan.exit.at) : 0, leaving = !forcing && out < num(memo, 'loin', Infinity) - 0.05;
  memo.loin = out;
  if (!leaving) memo.reste = num(memo, 'reste', patience) - dt * (forcing ? INSISTS : 1);
  if (num(memo, 'reste') > 0) return;
  react(s, mind, u, 'appeler', stop.weapon.id !== 'poings' ? 'arme' : 'vue');
}
/** Le hall se ferme sur un refus. Il se souvient d'un visage ; d'une cagoule, il ne reste rien. */
export function guardForgets(ctx: SimContext, mind: Mind): void {
  const { memo } = mind, marks = ctx.state.homes.towers?.[mind.residentId!.split(':')[0]];
  if (marks && memo.dit === 'refuse' && memo.vuVisage !== true && memo.connu !== true) delete marks.guardUntil;
}

/** Il se place devant lui, du côté de l'ascenseur ou de l'escalier dont il est le plus près. */
function block(s: Scene, mind: Mind, u: Unit, o: Unit, lift: Vec2, stairs: Vec2): void {
  const to = distance(o.pos, lift) < distance(o.pos, stairs) ? lift : stairs, gap = Math.max(0.1, distance(o.pos, to)), k = Math.min(BLOCK, gap / 2) / gap;
  const at = { ...o.pos, x: o.pos.x + (to.x - o.pos.x) * k, z: o.pos.z + (to.z - o.pos.z) * k };
  mind.look = { ...o.pos };
  if (distance(u.pos, at) > 0.8) go(s, u, at, false); else hold(s, u);
}
function back(s: Scene, u: Unit, post: { pos: Vec2; heading: number }): void {
  if (distance(u.pos, post.pos) > 1) { if (!u.path.length) go(s, u, post.pos, false); return; }
  hold(s, u);
}
/** Où il regarde quand rien ne se passe : la porte, ou celui à qui il parle. */
export function guardLook(s: Scene, { plan }: Open, mind: Mind, u: Unit): Vec2 | null {
  const post = plan.hall?.guard;
  if (!post || u.path.length || mind.mode !== 'calme') return null;
  if (mind.look) return mind.look;
  return s.player && distance(s.player.pos, u.pos) < HOMES.tower.guard.sight ? s.player.pos : { x: u.pos.x + Math.sin(post.heading), z: u.pos.z + Math.cos(post.heading) };
}
/** La porte de la rue vient d'être forcée, de nuit. */
export function doorForced(ctx: SimContext, map: MapDef, towerId: string): void {
  const tower: TowerDef | undefined = map.towers.find((t) => t.id === towerId);
  if (tower?.guard && !tower.venue) ctx.state.npc.memo[`im_alerte_${towerId}`] = ctx.state.time.now;
}
