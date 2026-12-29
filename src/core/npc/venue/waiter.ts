/**
 * Celui qui attend le joueur à un rendez-vous : un ami, un commanditaire. `phone` dit qui, où et jusqu'à quand (`appointmentsOf`) ; ici on le pose, et on le fait
 * repartir dès qu'il n'est plus attendu, ou que l'heure est passée. Dans un lieu, il est assis à une vraie place, déjà là quand le joueur entre. Au bar des marins, il
 * est debout devant. Il n'est pas du recensement, et n'existe que tout près du joueur : au loin, seulement l'heure notée par `phone`.
 *
 * `Unit.memo.rendezvous` et `Mind.memo.rdv` : son numéro de contact ; `rdv` vaut `fini` quand il s'en va dans la rue. `npc.memo.rdv_<contact>` : il a pris peur et il est parti, on ne le repose pas.
 */
import { CROWD, PHONE_TEXTS } from '../../../data';
import { nearIn, netOf } from '../../crowd/net';
import { appointmentsOf, type Appointment } from '../../phone/meetings';
import { cellCenter, distance, isActive, isUpstairs, nearestStreet } from '../../query';
import { FRIEND_IDS, type TemperId, type Unit, type VenueDef, type VenueLayout, type Vec2 } from '../../types';
import { isVenueOpen, isWalkable, lineOfSight, roomFor } from '../../world';
import { bring, createMind, nearestTeam, num, type Scene } from '../common';
import { face } from '../react';
import { rngOf } from '../residents';
import { leaveFloor } from '../tower/floor';
import type { Place } from './yard';
import { forgetWalk, reach } from './walk';

/** Pas entre deux passages : marcher, puis ce qui se décide une fois par seconde. */
const STEP = 5, SECOND = 20;
/** Au bar, il est là à `NEAR` mètres du joueur, et plus personne au-delà de `FAR`. */
const NEAR = 60, FAR = 90;
/** Debout devant la porte, à cette distance, jamais dans le passage ; il se tourne vers le joueur qui arrive. */
const BESIDE = [1.5, 3] as const, TURN = 6;
/** Tout près d'une allée de piétons, il gênerait. */
const LANE = 0.6;
/** Le joueur était déjà là : il arrive à pied par le trottoir, d'aussi loin. */
const COMES = 55;

/** Il a sa place même dans un lieu plein : c'est un client de moins ensuite, voir `makeRoom`. */
const CROWDED = 29;

const key = (contactId: string): string => `rdv_${contactId}`;
const waiters = (s: Scene): Unit[] => s.mission.units.filter((u) => s.npc.minds[u.id]?.memo.rdv !== undefined && isActive(u));
const isPlaced = (s: Scene, contactId: string): boolean => s.mission.units.some((u) => u.memo.rendezvous === contactId && u.life !== 'parti');
const isDue = (s: Scene, a: Appointment): boolean => a.until > s.now && s.npc.memo[key(a.contactId)] === undefined && !isPlaced(s, a.contactId);
/** Le lieu où il s'assoit. null : dans la rue, devant la porte. */
const indoor = ({ ctx }: Scene, a: Appointment): VenueDef | null => ctx.map.venues?.find((v) => v.id === a.venueId && v.indoor) ?? null;
/** Un ami garde le caractère de ses textes ; un commanditaire en a vu d'autres. */
const temperOf = (contactId: string): TemperId => { const id = FRIEND_IDS.find((f) => `ami:${f}` === contactId); return id ? PHONE_TEXTS.friends[id].temper : 'malin'; };

function pose(s: Scene, a: Appointment, at: Vec2, look: Vec2, memo: Unit['memo']): void {
  const u = bring(s, 'habitant', at, look, nearestStreet(s.ctx.map, a.door));
  Object.assign(u, { name: a.name, model: a.model });
  u.memo.rendezvous = a.contactId;
  Object.assign(createMind(s, u, temperOf(a.contactId), null, false).memo, { rdv: a.contactId }, memo);
}

// --- Dans un lieu ---------------------------------------------------------------------------------------

/** Une place assise libre, sinon une place debout, loin de la porte et des autres, où le joueur peut venir se tenir. Toujours la même pour le même rendez-vous. null : aucune. */
function seatFor({ ctx, npc }: Scene, { contactId }: Appointment, layout: VenueLayout, door: Vec2): number | null {
  const { state, map } = ctx, taken = new Set(Object.values(npc.minds).filter((m) => m.memo.lieu === 'client').map((m) => num(m.memo, 'place', -1))), rng = rngOf(`rendezvous:${contactId}`);
  const free = layout.spots.flatMap((p, i) => ((p.use === 'assis' || p.use === 'client') && !taken.has(i) ? [i] : [])), at = (i: number) => layout.spots[i].pos;
  const near = (p: Vec2): boolean => [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]].some(([dx, dz]) => {
    const to = { ...p, x: p.x + dx * 1.3, z: p.z + dz * 1.3 };
    return isWalkable(state, map, { cx: Math.floor(to.x), cz: Math.floor(to.z), ...(p.level !== undefined && { level: p.level }) });
  });
  const cost = new Map(free.map((i) => [i, rng.next() * 2 + (layout.spots[i].use === 'assis' ? 0 : 50) + [...taken].filter((k) => k >= 0 && layout.spots[k] && distance(at(k), at(i)) < 2).length * 2 + (distance(at(i), door) < 4 ? 2 : 0) + (near(at(i)) ? 0 : 20)]));
  return free.sort((a, b) => cost.get(a)! - cost.get(b)!)[0] ?? null;
}
/** Ceux que le joueur vient retrouver dans ce lieu. `inside` : le lieu s'ouvre devant lui, ils y sont déjà ; sinon ils passent la porte. */
export function seatWaiters(s: Scene, venue: VenueDef, { plan, outside }: Place, inside: boolean): void {
  if (outside || !plan.exit || !plan.venue || num(s.npc.memo, 've_trouble') > s.now || !isVenueOpen(s.ctx.state, venue.id)) return;
  for (const a of appointmentsOf(s.ctx.state)) {
    if (a.venueId !== venue.id || !isDue(s, a) || s.mission.units.filter(isActive).length > CROWDED) continue;
    const place = seatFor(s, a, plan.venue, plan.exit.at);
    if (place === null) continue;
    const { pos, heading } = plan.venue.spots[place];
    pose(s, a, inside ? pos : plan.exit.at, inside ? { ...pos, x: pos.x + Math.sin(heading), z: pos.z + Math.cos(heading) } : pos, { lieu: 'client', but: 'place', place, ...(inside && { finA: a.until }) });
  }
}

// --- Dans la rue -------------------------------------------------------------------------------------------

/** À côté de la porte, sur le trottoir, hors du chemin des passants. */
function besideDoor({ ctx: { state, map } }: Scene, door: Vec2): Vec2 | null {
  const net = netOf(map), lanes = nearIn(net, 'samples', door, BESIDE[1] + 3).map((i) => net.samples[i].pos), [least, most] = BESIDE;
  let best: Vec2 | null = null, low = Infinity;
  for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) {
    const cell = { cx: Math.floor(door.x) + dx, cz: Math.floor(door.z) + dz }, at = cellCenter(cell), gap = distance(at, door), lane = Math.min(Infinity, ...lanes.map((p) => distance(p, at)));
    if (gap < least || gap > most || lane > most || !isWalkable(state, map, cell) || !lineOfSight(state, map, at, door)) continue;
    const cost = gap + (lane < LANE ? 2 : 0);
    if (cost < low) { low = cost; best = at; }
  }
  return best;
}
/** Un bout de trottoir hors de vue. */
function farAway(s: Scene, door: Vec2): Vec2 | null {
  const net = netOf(s.ctx.map), list = nearIn(net, 'samples', door, COMES).map((i) => net.samples[i].pos).filter((p) => nearestTeam(s, p) >= CROWD.spawnMin);
  return list.length ? { ...s.ctx.rng.pick(list) } : null;
}
function standOutside(s: Scene, list: readonly Appointment[]): void {
  const { player } = s;
  if (!player || isUpstairs(player.pos)) return;
  for (const a of list) {
    if (indoor(s, a) || !isDue(s, a) || distance(player.pos, a.door) > NEAR) continue;
    const spot = besideDoor(s, a.door), at = spot && (nearestTeam(s, spot) >= CROWD.spawnMin ? spot : farAway(s, a.door));
    if (!spot || !at || roomFor(s.ctx, s.mission, 1) < 1) continue;
    pose(s, a, at, away(spot, a.door), { rdvX: spot.x, rdvZ: spot.z, porteX: a.door.x, porteZ: a.door.z });
  }
}
/** Dos à la porte : il regarde la rue. */
const away = (p: Vec2, door: Vec2): Vec2 => ({ x: p.x * 2 - door.x, z: p.z * 2 - door.z });

// --- Un pas ---------------------------------------------------------------------------------------------------

/** Il n'attend plus : dans un lieu, il sort par la porte ; dans la rue, il s'éloigne et disparaît hors de vue. */
function dismiss(s: Scene, u: Unit): void {
  const memo = s.npc.minds[u.id]?.memo;
  delete u.memo.rendezvous;
  if (!memo) return;
  if (memo.lieu === 'client') { delete memo.rdv; Object.assign(memo, { presse: true, paie: false, finA: s.now }); return; }
  memo.rdv = 'fini';
  leave(s, u);
}
/** Un pas de plus vers le bout de la rue. */
function leave(s: Scene, u: Unit): void {
  const { memo } = s.npc.minds[u.id];
  if (nearestTeam(s, u.pos) >= CROWD.spawnMin) { leaveFloor(s.ctx, [u]); return; }
  const to = farAway(s, u.pos);
  forgetWalk(memo);
  if (to) Object.assign(memo, { rdvX: to.x, rdvZ: to.z });
}
/** Après les têtes et les lieux. */
export function stepWaiters(s: Scene): void {
  const { ctx, npc } = s, { tick } = ctx.state.time;
  if (tick % STEP) return;
  const here = waiters(s);
  for (const u of here) {
    const mind = npc.minds[u.id], x = mind?.memo.rdvX, z = mind?.memo.rdvZ;
    if (!mind || mind.mode !== 'calme' || typeof x !== 'number' || typeof z !== 'number') continue;
    const way = reach(s, mind, u, { x, z }, 0.6);
    if (mind.memo.rdv === 'fini') { if (way !== 'route' || nearestTeam(s, u.pos) >= CROWD.spawnMin) leave(s, u); }
    else if (way === 'arrive') face(s, u, s.player && distance(s.player.pos, u.pos) <= TURN ? s.player.pos : away(u.pos, { x: num(mind.memo, 'porteX', x), z: num(mind.memo, 'porteZ', z) }));
  }
  if (tick % SECOND !== 5) return;
  const list = appointmentsOf(ctx.state), waited = new Map(list.map((a) => [a.contactId, a]));
  for (const k in npc.memo) if (k.startsWith('rdv_') && !waited.has(k.slice(4))) delete npc.memo[k];
  for (const u of here) {
    const mind = npc.minds[u.id];
    if (mind.memo.rdv === 'fini') continue;
    const a = waited.get(String(u.memo.rendezvous));
    // Il a eu peur, ou tout le monde sort : il ne se rassoit pas.
    if (a && (mind.mode === 'alerte' || mind.memo.presse === true)) npc.memo[key(a.contactId)] = Math.round(a.until);
    else if (!a || a.until <= s.now) dismiss(s, u);
    else if (mind.memo.lieu === undefined && nearestTeam(s, u.pos) > FAR) leaveFloor(ctx, [u]);
    else if (mind.memo.finA !== undefined) mind.memo.finA = a.until;
  }
  standOutside(s, list);
}
