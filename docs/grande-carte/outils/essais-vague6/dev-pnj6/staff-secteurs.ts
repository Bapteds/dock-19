/**
 * Employés et vigiles d'un lieu. Un employé tient un comptoir ; ceux qui restent vont de place en place. Les mêmes visages chaque jour, et une équipe toutes les huit
 * heures là où l'on ne ferme jamais. Le vigile salue, prie de sortir une cagoule ou un visage banni, puis appelle ; il court après un voleur jusqu'à la porte.
 * La nuit, il fait sa ronde. Leurs réactions : `react.ts`.
 */
import { ENEMIES, HOMES } from '../../../data';
import { clockOf } from '../../city';
import { distance, isActive, nearestStreet } from '../../query';
import type { CharacterModelId, GameState, Mind, TemperId, Unit, VenueCounter, VenueDef, VenueLayout, Vec2 } from '../../types';
import { isVenueOpen } from '../../world';
import { bring, createMind, go, hold, num, sees, type Scene } from '../common';
import { react } from '../react';
import { rngOf } from '../residents';
import { leaveFloor } from '../tower/floor';
import { noteSight } from '../witness';
import { hasSeat } from './clients';
import { folkOfVenue, isAfterHours, isUnwelcome, type Folk } from './rules';
import { isOut } from './seller';
import { reach } from './walk';
import type { Place as Open } from './yard';

// Réglages techniques.
/** Une équipe toutes les tant d'heures, là où c'est toujours ouvert. */
const SHIFT = 8;
/** Secondes entre deux places pour celui qui range, entre deux rondes de jour, et à chaque étape d'une ronde. */
const TIDY = [12, 30] as const, ROUND = [40, 90] as const, PAUSE = [2, 6] as const;
/** La nuit, il s'attarde à chaque étape, tourné d'un seul côté : c'est là qu'on passe dans son dos. */
const NIGHT_PAUSE = [9, 16] as const;
/** Quand on force la porte, il est au milieu de sa ronde, à cette distance au moins de l'entrée. */
const DEEP = 9;
/** En dessous, deux places de ronde se valent. */
const APART = 3;
/** Il se tient à cette distance de celui qu'il prie de sortir. */
const BLOCK = 1.4;
/** Derrière son comptoir à cette distance près, il sert. */
const AT_POST = 1.3;
const FIRST = ['Nadia', 'Hugo', 'Sofia', 'Karim', 'Lena', 'Pablo', 'Irina', 'Yann', 'Mireille', 'Oscar'];

export interface Worker { id: string; folk: Exclude<Folk, 'client'>; rank: number; counter: VenueCounter | null }

/** Ceux qui travaillent à cette heure, comptoirs d'abord. Dehors, on ne voit que ceux qui ont un comptoir. Les vigiles restent la nuit. */
export function crewOf(state: GameState, venue: VenueDef, counters: readonly VenueCounter[], shops: VenueLayout['shops']): Worker[] {
  const { hours: [open, close] } = venue, shift = close - open >= 24 ? Math.floor(clockOf(state.time.now).hour / SHIFT) : 0;
  const posts = counters.filter((c, i) => c.clerk && counters.findIndex((o) => o.clerk && distance(o.clerk.pos, c.clerk!.pos) < 0.5) === i);
  // `<lieu>/0/<boutique>` : celle qu'il tient, comme un commerçant. Elle sert d'adresse quand il appelle.
  const shopOf = (c: VenueCounter | null): string => (c && shops.find((o) => o.id === c.id)?.home.id) ?? shops[0]?.home.id ?? `${venue.id}/0/salle`;
  const staff = isVenueOpen(state, venue.id) ? Array.from({ length: venue.indoor ? venue.staff : posts.length }, (_, i): Worker => ({ id: `${shopOf(posts[i] ?? null)}:e${shift}${i}`, folk: 'employe', rank: i, counter: posts[i] ?? null })) : [];
  return [...staff, ...Array.from({ length: venue.guards }, (_, i): Worker => ({ id: `${venue.id}/0/vigile:g${shift}${i}`, folk: 'vigile', rank: i, counter: null }))];
}
export const crewMinds = (s: Scene): [Mind, Unit][] => Object.values(s.npc.minds).flatMap((m): [Mind, Unit][] => {
  const folk = folkOfVenue(m), u = folk === 'employe' || folk === 'vigile' ? s.byId.get(m.unitId) : undefined;
  return u && isActive(u) ? [[m, u]] : [];
});

/** L'employé de ce comptoir, s'il y est et s'il n'est pas affolé. Pour `world` aussi : sans lui, on n'est pas servi. */
export function clerkAt(state: GameState, { clerk }: VenueCounter): Unit | null {
  if (!clerk) return null;
  return state.mission?.units.find((u) => isActive(u) && (u.pos.level ?? 0) === (clerk.pos.level ?? 0) && distance(u.pos, clerk.pos) <= AT_POST
    && state.npc.minds[u.id]?.memo.lieu === 'employe' && state.npc.minds[u.id].mode !== 'alerte') ?? null;
}

const spotsOf = (plan: VenueLayout, ...uses: string[]) => plan.spots.filter((p) => uses.includes(p.use));
function postOf(w: Worker, { plan }: Open): { pos: Vec2; heading: number } | null {
  const layout = plan.venue!;
  if (w.counter?.clerk) return w.counter.clerk;
  const list = w.folk === 'vigile' ? spotsOf(layout, 'vigile') : spotsOf(layout, 'client');
  return list[w.folk === 'vigile' ? w.rank % Math.max(1, list.length) : (w.rank * 3) % Math.max(1, list.length)] ?? (plan.exit ? { pos: plan.exit.at, heading: 0 } : null);
}

/** La nuit, chaque vigile garde les places les plus proches de son poste : pendant qu'il est à un bout, l'autre bout est à qui sait attendre. */
function sectorOf(layout: VenueLayout, { guards }: VenueDef, rank: number): { pos: Vec2; heading: number }[] {
  const posts = spotsOf(layout, 'vigile').slice(0, guards), rounds = spotsOf(layout, 'ronde');
  // Deux places côte à côte ne font qu'une étape : sinon il ne quitterait guère ce coin-là.
  const all = [...(rounds.length ? rounds : spotsOf(layout, 'client')), ...posts].filter((p, i, list) => !list.slice(0, i).some((o) => distance(o.pos, p.pos) < APART));
  const own = all.filter((p) => posts.reduce((best, o, i) => (distance(o.pos, p.pos) < distance(posts[best].pos, p.pos) ? i : best), 0) === rank % Math.max(1, posts.length));
  return own.length > 1 ? own : all;
}

/** Toujours le même homme à ce poste. */
export function identityOf(w: Worker, venue: VenueDef): { name: string; model: CharacterModelId; temper: TemperId } {
  const rng = rngOf(`employe:${w.id}`), guard = w.folk === 'vigile';
  return {
    name: `${rng.pick(FIRST)}, ${guard ? 'vigile' : venue.name}`, model: guard ? rng.pick(['passant_1', 'passant_2', 'passant_3'] as const) : rng.pick(ENEMIES.habitant.models as CharacterModelId[]),
    temper: guard ? 'courageux' : rng.pick(['cooperatif', 'peureux', 'cooperatif', 'malin', 'courageux'] as const),
  };
}
/** Il prend son service. `inside` : déjà à son poste ; sinon il entre par la porte. */
export function addWorker(s: Scene, venue: VenueDef, open: Open, w: Worker, inside: boolean): void {
  const { plan } = open, night = inside && w.folk === 'vigile' && !isVenueOpen(s.ctx.state, venue.id) ? sectorOf(plan.venue!, venue, w.rank) : [];
  // La nuit, il n'attend pas derrière la porte : il est quelque part dans sa ronde.
  const deep = night.map((p, i) => ({ ...p, i })).filter((p) => !plan.exit || distance(p.pos, plan.exit.at) >= DEEP), start = deep.length ? s.ctx.rng.pick(deep) : null;
  const post = start ?? postOf(w, open);
  if (!post || !hasSeat(s, open)) return;
  const at = inside || !plan.exit ? post.pos : plan.exit.at, ahead = { ...at, x: at.x + Math.sin(post.heading), z: at.z + Math.cos(post.heading) };
  const u = bring(s, 'habitant', at, ahead, nearestStreet(s.ctx.map, open.tower.door));
  const { name, model, temper } = identityOf(w, venue);
  Object.assign(u, { name, model });
  const { memo } = createMind(s, u, temper, w.id, false);
  Object.assign(memo, { lieu: w.folk, rang: w.rank, ...(w.counter ? { comptoir: w.counter.id } : {}), ...(start ? { etape: start.i } : {}) });
}

/** Une fois par seconde : l'équipe du moment est là, celle d'avant s'en va une fois le dernier client parti. */
export function stepCrew(s: Scene, venue: VenueDef, open: Open, alone: boolean): void {
  const { state } = s.ctx, { memo } = s.npc, crew = crewOf(state, venue, open.plan.venue!.counters, open.plan.venue!.shops), here = new Map(crewMinds(s).map(([m]) => [m.residentId, m]));
  for (const key in memo) if (key.startsWith('ve_absent_') && num(memo, key) <= s.now) delete memo[key];
  const placed = new Set(Object.values(s.npc.minds).map((m) => m.residentId));
  for (const w of crew) if (!placed.has(w.id) && !isOut(s, w.id) && memo[`ve_absent_${w.id}`] === undefined && num(memo, 've_trouble') <= s.now) { addWorker(s, venue, open, w, false); break; }
  for (const [id, m] of here) if (m.memo.part !== true && !crew.some((w) => w.id === id) && (alone || isVenueOpen(state, venue.id))) { m.memo.part = true; break; }
}

export function stepWorker(s: Scene, venue: VenueDef, open: Open, mind: Mind, u: Unit, dt: number): void {
  const { memo } = mind, { plan } = open;
  if (mind.mode !== 'calme') return;
  if (memo.part === true) {
    if (!plan.exit || reach(s, mind, u, plan.exit.at, 1.3) !== 'route') leaveFloor(s.ctx, [u]);
    return;
  }
  const w: Worker = { id: mind.residentId!, folk: memo.lieu as Worker['folk'], rank: num(memo, 'rang'), counter: plan.venue!.counters.find((c) => c.id === memo.comptoir) ?? null };
  if (w.folk === 'vigile') { watchOver(s, venue, open, mind, u, w, dt); return; }
  const post = postOf(w, open);
  if (!post) return;
  if (w.counter) { if (reach(s, mind, u, post.pos, 0.5) === 'bloque') { delete memo.versA; delete memo.versN; } return; }
  stroll(s, mind, u, spotsOf(plan.venue!, 'client'), TIDY);
}

/** D'une place à l'autre, avec une pause à chacune. */
function stroll(s: Scene, mind: Mind, u: Unit, places: readonly { pos: Vec2; heading: number }[], pause: readonly [number, number]): void {
  const { memo } = mind;
  if (!places.length) { hold(s, u); return; }
  if (memo.etape === undefined) memo.etape = s.ctx.rng.int(0, places.length - 1);
  if (memo.finA === undefined) {
    const way = reach(s, mind, u, places[num(memo, 'etape') % places.length].pos, 0.9);
    if (way === 'route') return;
    memo.finA = s.now + (way === 'arrive' ? s.ctx.rng.range(...pause) : 0);
    memo.cap = places[num(memo, 'etape') % places.length].heading;
  }
  if (s.now < num(memo, 'finA')) return;
  delete memo.finA;
  delete memo.versA;
  delete memo.versN;
  // Une place voisine, pas toujours la suivante : sa ronde ne se devine pas tout à fait.
  memo.etape = (num(memo, 'etape') + s.ctx.rng.int(1, Math.min(2, Math.max(1, places.length - 1)))) % places.length;
  memo.faites = num(memo, 'faites') + 1;
}

// ---------------------------------------------------------------------------
// Vigile
// ---------------------------------------------------------------------------

function say(s: Scene, mind: Mind, u: Unit, towerId: string, what: 'laisse' | 'refuse'): void {
  if (mind.memo.dit === what) return;
  mind.memo.dit = what;
  s.ctx.emit({ type: 'guard_reacted', towerId, unitId: u.id, pos: { ...u.pos }, what });
}
function watchOver(s: Scene, venue: VenueDef, open: Open, mind: Mind, u: Unit, w: Worker, dt: number): void {
  const { memo } = mind, { patience } = HOMES.tower.guard, { state, map } = s.ctx, { plan } = open;
  const seen = isAfterHours(s) ? [] : s.team.filter((o) => distance(o.pos, u.pos) <= HOMES.tower.guard.sight * 1.5 && sees(s, u.pos, o.pos)), stop = seen.find((o) => isUnwelcome(s, o));
  if (stop) {
    noteSight(state, map, memo, u.pos);
    if (memo.dit !== 'refuse') { memo.patience = patience; delete memo.loin; say(s, mind, u, venue.id, 'refuse'); }
    mind.look = { ...stop.pos };
    if (distance(u.pos, stop.pos) > BLOCK * 1.5) go(s, u, stop.pos, false); else hold(s, u);
    // Il laisse le temps de ressortir : seul celui qui reste ou avance lui fait perdre patience.
    const out = plan.exit ? distance(stop.pos, plan.exit.at) : 0, leaving = out < num(memo, 'loin', Infinity) - 0.05;
    memo.loin = out;
    if (!leaving) memo.patience = num(memo, 'patience', patience) - dt;
    if (num(memo, 'patience') > 0) return;
    s.ctx.emit({ type: 'guard_reacted', towerId: venue.id, unitId: u.id, pos: { ...u.pos }, what: 'appelle' });
    memo.dit = 'appelle';
    react(s, mind, u, 'appeler', 'vue');
    // Il l'a déjà sous le nez : seule une arme pointée lui ferait lâcher le téléphone.
    memo.niveau = 1;
    return;
  }
  if (s.player && seen.includes(s.player)) { if (memo.dit === 'refuse') mind.look = null; say(s, mind, u, venue.id, 'laisse'); }
  const post = postOf(w, open), rounds = spotsOf(plan.venue!, 'ronde');
  // Fermé : il tourne dans son secteur. Ouvert : un tour de temps en temps, puis il revient près de la porte.
  if (!isVenueOpen(state, venue.id)) { stroll(s, mind, u, sectorOf(plan.venue!, venue, w.rank), NIGHT_PAUSE); return; }
  if (memo.rondeA === undefined) memo.rondeA = s.now + s.ctx.rng.range(...ROUND);
  if (rounds.length && s.now >= num(memo, 'rondeA')) {
    stroll(s, mind, u, rounds, PAUSE);
    if (num(memo, 'faites') < Math.min(4, rounds.length)) return;
    for (const key of ['faites', 'finA', 'versA', 'versN', 'cap', 'rondeA']) delete memo[key];
  }
  if (post && reach(s, mind, u, post.pos, 0.9) === 'bloque') { delete memo.versA; delete memo.versN; }
}

/** Où il regarde, arrêté : le client devant lui, celui qu'il arrête, sinon devant son poste. */
export function workerLook(s: Scene, open: Open, mind: Mind, u: Unit): Vec2 | null {
  const { memo } = mind, layout = open.plan.venue!, counter = layout.counters.find((c) => c.id === memo.comptoir);
  if (mind.look && memo.lieu === 'vigile') return mind.look;
  if (counter?.clerk) {
    const front = s.player && distance(s.player.pos, counter.pos) < 1.6 ? s.player.pos : null;
    return front ?? { x: u.pos.x + Math.sin(counter.clerk.heading), z: u.pos.z + Math.cos(counter.clerk.heading) };
  }
  const heading = typeof memo.cap === 'number' && memo.finA !== undefined ? memo.cap : memo.lieu === 'vigile' ? layout.spots.filter((p) => p.use === 'vigile')[num(memo, 'rang')]?.heading : undefined;
  return heading === undefined ? null : { x: u.pos.x + Math.sin(heading), z: u.pos.z + Math.cos(heading) };
}
