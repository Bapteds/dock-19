/**
 * Les marchés : du monde le matin autour des étals, qui s'arrête, regarde, passe à l'étal d'à côté et repart. Propriétaire : dev-economie.
 * Un chaland est un passant ordinaire qui a encore des étals à voir (`memo.etals`). Il ne compte pas dans les passants voulus du quartier.
 */
import { CROWD } from '../../data';
import { clockOf, weatherMult } from '../city';
import { districtAt } from '../query';
import type { MapDef, SimContext, Vec2, Walker } from '../types';
import { APPROCHE, PLACE, capacity, gap, isCalm, num, underFire, underTape, type Crowd } from './common';
import { aheadNode, setGoal } from './move';
import { isClear, netOf, routeFrom } from './net';

const MARKET = CROWD.market;
/** Mètres entre deux étals du même marché, d'où l'on vient y faire un tour, à vol d'oiseau puis à pied. */
const NEXT = 22;
export const DRAW = 60;
const WALK = 90;
/** Mètres autour du milieu : on est au marché. */
const AMONG = 20;
/** Côte à côte devant l'étal. En mètres. */
const ROW = 0.72;

export interface Market { pos: Vec2; stalls: number[] }
/** Marché près de l'équipe, une fois par pas. `missing` : chalands qui manquent encore, négatif s'il y en a trop. */
export interface Fair extends Market { wanted: number; missing: number }

let cached: { map: MapDef; list: Market[]; stalls: Set<number> } | null = null;
function marketsOf(map: MapDef): NonNullable<typeof cached> {
  if (cached?.map === map) return cached;
  const { spotNode } = netOf(map), groups: number[][] = [];
  map.walkSpots.forEach((s, i) => {
    if (!s.id.includes('etal_marche') || spotNode[i] < 0 || (MARKET.skip as readonly (string | null)[]).includes(districtAt(map, s.pos))) return;
    const near = groups.filter((g) => g.some((o) => gap(map.walkSpots[o].pos, s.pos) < NEXT)), all = [...near.flat(), i];
    for (const g of near) groups.splice(groups.indexOf(g), 1);
    groups.push(all);
  });
  const list = groups.filter((g) => g.length >= MARKET.minStalls).map((stalls) => ({
    stalls, pos: { x: stalls.reduce((n, i) => n + map.walkSpots[i].pos.x, 0) / stalls.length, z: stalls.reduce((n, i) => n + map.walkSpots[i].pos.z, 0) / stalls.length },
  }));
  return (cached = { map, list, stalls: new Set(list.flatMap((m) => m.stalls)) });
}
export const isStall = (map: MapDef, spot: number): boolean => marketsOf(map).stalls.has(spot);
export const isShopper = (w: Walker): boolean => w.memo.etals !== undefined;

/** Part de l'affluence à cette heure, 0 à 1. */
function share(hour: number): number {
  const [from, to] = MARKET.hours;
  return Math.max(0, Math.min(1, 1 + (hour - from) / MARKET.ramp, 1 + (to - hour) / MARKET.ramp));
}
/** `mood` : un quartier qui a peur sort moins. */
export function fairOf(ctx: SimContext, lead: Vec2, reach: number, mood: () => number): Fair | null {
  const { state, map } = ctx;
  if (!state.mission?.sortie?.player) return null;
  const m = marketsOf(map).list.find((o) => gap(o.pos, lead) < reach);
  if (!m) return null;
  const part = share(clockOf(state.time.now).hour), wanted = part ? Math.round(m.stalls.length * MARKET.perStall * part * Math.min(1, weatherMult(state, 'walkersMult') / MARKET.dry) * mood()) : 0;
  return { ...m, wanted, missing: lack(m, wanted, state.crowd.walkers) };
}
const lack = (m: Market, wanted: number, walkers: readonly Walker[]): number => wanted - walkers.reduce((n, w) => n + (isShopper(w) || gap(w.pos, m.pos) < AMONG ? 1 : 0), 0);
export const recount = (c: Crowd): void => { if (c.fair) c.fair.missing = lack(c.fair, c.fair.wanted, c.crowd.walkers); };

const open = (c: Crowd, w: Walker, i: number): boolean => {
  const { pos } = c.ctx.map.walkSpots[i];
  return i !== w.spot && c.booked[i] < capacity('groupe') && !underTape(c, w.pos, pos) && !underFire(c, pos);
};
/** Du nœud `from`, le marché est à deux pas : pas s'il faut faire le tour du pâté de maisons. */
export function isWithinWalk(c: Crowd, fair: Fair, from: number): boolean {
  return routeFrom(c.net, c.net.spotNode[fair.stalls[0]], from, WALK).left[from] <= WALK;
}
/** Le prochain étal, au hasard. Rend faux s'il a fini son tour, si le marché ferme, ou s'il n'est pas là pour ça : il redevient un passant. */
export function shop(c: Crowd, w: Walker): boolean {
  const { fair, ctx: { rng } } = c;
  // Rue barrée : un détour d'abord, comme tout le monde.
  if (w.memo.barre !== undefined) return false;
  if (!isShopper(w)) {
    // Un passant libre se laisse tenter, tant qu'il manque du monde.
    if (!fair || fair.missing < 1 || w.personId || w.groupId !== null || !isCalm(w) || w.memo.vuMarche === true || gap(w.pos, fair.pos) > DRAW) return false;
    if (!fair.stalls.some((i) => open(c, w, i)) || !isWithinWalk(c, fair, aheadNode(c, w))) return false;
    w.memo.etals = rng.int(...MARKET.visits);
    fair.missing--;
  }
  const left = num(w, 'etals'), free = fair && left > 0 && fair.missing >= 0 ? fair.stalls.filter((i) => open(c, w, i)) : [];
  if (!free.length) {
    delete w.memo.etals;
    w.memo.vuMarche = true;
    if (fair) fair.missing++;
    return false;
  }
  w.memo.etals = left - 1;
  const i = rng.pick(free);
  setGoal(c, w, c.net.spotNode[i], i);
  return true;
}
/** Combien de temps il reste devant celui-ci. */
export const stayAt = (c: Crowd): number => c.ctx.rng.range(...MARKET.stay);
export const visitsLeft = (c: Crowd): number => c.ctx.rng.int(0, MARKET.visits[1] - 1);

/** Place libre devant l'étal, face à lui, au coude à coude. null : c'est plein. `from` : d'où il y va. */
export function placeAt(c: Crowd, spot: number, from: Vec2 | null): Vec2 | null {
  const { pos, heading } = c.ctx.map.walkSpots[spot], there = c.crowd.walkers.filter((w) => w.spot === spot && (num(w, 'm') === APPROCHE || num(w, 'm') === PLACE));
  for (const k of [-0.5, 0.5, -1.5, 1.5]) {
    const p = { x: pos.x + Math.cos(heading) * k * ROW, z: pos.z - Math.sin(heading) * k * ROW };
    const taken = there.some((w) => gap(w.pos, p) < ROW * 0.7 || (w.to !== null && gap(w.to, p) < ROW * 0.7));
    if (!taken && isClear(c.net, pos, p) && (!from || isClear(c.net, from, p))) return p;
  }
  return null;
}
