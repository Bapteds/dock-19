/**
 * V6. Le renfort d'un gang arrive en voiture : `callVehicle` avec `arriveIn`. Propriétaire : dev-combat. Appelé par `ai/habit.ts`.
 *
 * Elle naît à couvert, suit les rues, et vise un arrêt près du lieu demandé, à l'heure demandée : trop tôt, elle ralentit ou attend à couvert ; prise
 * dans un bouchon ou en retard, encore loin de l'équipe, elle arrive par une autre rue. L'équipe approche, ou lui barre la route : elle s'arrête avant, et ses hommes
 * finissent à pied. Dans tous les cas elle s'arrête quelque part avec eux. Tout est dans `Vehicle.memo` : `renfortDe`, `renfortA`, `tenu`, `freineA`.
 *
 * Chercher son départ et sa route coûte cher : une part à chaque pas, une demi-seconde en tout (`Search`, dans `traffic.memo.renforts`). Son numéro est
 * donné tout de suite, `callStatus` dit 'route', et ses hommes, qui portent déjà ce numéro, ne sont nulle part dans la rue.
 */
import { TRAFFIC } from '../../data';
import { distance, newId } from '../query';
import type { EntityId, GameState, Lane, MapDef, MissionState, SimContext, Unit, Vec2, Vehicle } from '../types';
import { lanesAround, lineOfSight } from '../world';
import {
  admits, arrive, follow, jams, launch, liftOn, moveTo, poseAt, stopsNear, tripTo, watchDistance, watchers, type Stop, type Trip, type VehicleCall,
} from './calls';
import { outOfOrder, shapeOf, unitIn, vm } from './common';
import { isShut, keepsRight, onRails, pointAt, roomAt } from './flow';

// Réglages de structure, sans clé dans `src/data`.
/** Où elle naît, en mètres de l'équipe : au moins, de préférence, au plus. */
const BORN = { min: 64, best: 110, max: 260 };
/** Départs comparés, au plus tant du même côté, et pas entre deux essais le long d'une rue. */
const STARTS = 14, SIDES = 8, SAME = 2, ALONG = 6;
/** La recherche étalée : les rues en tant de parts, une par pas, sans regarder plus de `LOOKS` places ; puis tant de trajets par pas. */
const PARTS = 8, LOOKS = 60, TRIPS = 5;
/** Part de la fourchette visée au départ : la route réelle est toujours plus lente que le tracé. */
const AIM = 0.35;
/** Part du temps qui reste visée quand elle change de rue, et mètres à vol d'oiseau parcourus par seconde. */
const HURRY = 0.7, PACE = 6;
/** Un trajet qui frôle l'équipe coûte ce temps, en secondes. */
const PAST = 30;
/** Temps de freiner, en plus du trajet, puis marge gardée sur l'heure la plus tôt et sur la plus tardive. */
const REAL = { stop: 1, early: 1, late: 2 };
/** Temps d'un croisement, comme dans `spread`. */
const CROSS = 1.5;
/** Trop en avance et en vue, elle ne roule jamais moins vite. */
const SLOWEST = 4;
/** Une voiture devant elle, qui roule ou arrêtée, la retient de ce temps. Entre deux essais d'une autre rue. */
const QUEUE = { moving: 1, still: 5 }, RETRY = 3;
/** Elle force le passage dès qu'elle attend depuis `wait`, ou que la fin approche ; pendant `hold` ensuite. Jamais en avance, à `spare` secondes près. */
const PUSHY = { wait: 1, late: 5, hold: 6, spare: 2 };
/** Passé l'heure, elle s'arrête où elle est, sauf si elle y est presque : alors après ce temps. Dans un croisement, un peu plus. */
const { giveUp: GIVE_UP, crossFor: CROSS_FOR } = TRAFFIC.backup;
/** Sans avancer de `reach` mètres pendant `time` secondes, même dans un croisement, elle change de rue ou lâche ses hommes. Hors de vue, elle cherche une autre rue dès `leap`. */
const STILL = TRAFFIC.backup.still;
/** Bloquée sans être vue, d'aussi près, elle peut changer de rue ; en tout, pas plus de `leaps` fois. Les voies à moins de `jam` mètres devant elle sont celles qui la bloquent. */
const AWAY = TRAFFIC.backup.away;
/** Part de la distance à tenir en deçà de laquelle elle n'attend plus rien. */
const TOO_NEAR = 0.7;
/** Freinage de calcul, marge devant, puis temps laissé pour s'arrêter. */
const BRAKE = 5, MARGIN = 2, STOPS = 4;

export const isBackup = (v: Vehicle): boolean => vm(v).renfortA !== undefined;

/** Personne de l'équipe ne peut la voir naître ou sauter là. */
const covered = (ctx: SimContext, m: MissionState, from = BORN.min) => {
  const eyes = watchers(m);
  return (p: Vec2): boolean => eyes.every((u) => distance(u.pos, p) >= from && !lineOfSight(ctx.state, ctx.map, u.pos, p));
};

const nearest = (eyes: readonly Unit[], p: Vec2): number => { let least = Infinity; for (const u of eyes) least = Math.min(least, distance(u.pos, p)); return least; };
/** Départs possibles de toutes les voies pour une voiture de cette longueur : `at`, x, z, étage, quatre nombres par place. La carte ne change pas. */
let births: { map: MapDef; l: number; of: (Float64Array | undefined)[] } | null = null;
function birthsOn(map: MapDef, lane: Lane, l: number): Float64Array {
  if (births?.map !== map || births.l !== l) births = { map, l, of: [] };
  let list = births.of[lane.id];
  if (!list) {
    const all: number[] = [];
    for (let at = l + 0.1; at < lane.length - 4; at += ALONG) { const p = liftOn(map, lane, pointAt(lane, at - l / 2)); all.push(at, p.x, p.z, p.level ?? 0); }
    births.of[lane.id] = list = Float64Array.from(all);
  }
  return list;
}
/** Rues d'où partir, ajoutées à `list` : à couvert, avec la place, du bon côté. Une rue sur `PARTS`. `bare` : à découvert mais loin, faute de mieux. */
function starts(ctx: SimContext, m: MissionState, { call, wish, starts: list, bare }: Search, part: number): void {
  const { map } = ctx, { l } = shapeOf(call.model), hidden = covered(ctx, m), eyes = watchers(m), quota = bare ? STARTS : Math.ceil((STARTS * (part + 1)) / PARTS);
  /** Une rue : ses places, l'écart de chacune à la distance voulue, la meilleure pas encore essayée. */
  const streets: { lane: Lane; all: Float64Array; offs: Float64Array; best: number; off: number }[] = [];
  const next = (o: (typeof streets)[number]) => { o.off = Infinity; for (let i = 0; i < o.offs.length; i++) if (o.offs[i] < o.off) { o.off = o.offs[i]; o.best = i; } };
  for (const [rank, lane] of lanesAround(map, call.to, BORN.max).entries()) {
    if (rank % PARTS !== part || lane.junction !== null || isShut(map, lane.id) || !admits(ctx, lane, call.model) || !keepsRight(map, lane.id)) continue;
    const all = birthsOn(map, lane, l), offs = new Float64Array(all.length / 4), street = { lane, all, offs, best: 0, off: Infinity };
    for (let i = 0; i < offs.length; i++) {
      let gap = Infinity;
      for (const { pos } of eyes) gap = Math.min(gap, Math.sqrt((pos.x - all[i * 4 + 1]) ** 2 + (pos.z - all[i * 4 + 2]) ** 2));
      offs[i] = gap < BORN.min || gap > BORN.max ? Infinity : Math.abs(gap - wish);
    }
    next(street);
    if (street.off < Infinity) streets.push(street);
  }
  // La vue et la place coûtent cher : du meilleur endroit au moins bon, on s'arrête dès qu'on a tous les départs. Un par rue, et
  // de tous les côtés : la plus proche est peut-être bouchée.
  const taken = new Array<number>(SIDES).fill(0), sideOf = (p: Vec2) => Math.floor(((Math.atan2(p.x - call.to.x, p.z - call.to.z) / (2 * Math.PI) + 1) % 1) * SIDES) % SIDES;
  for (const [id, at] of list) taken[sideOf(pointAt(map.roads.lanes[id], at))]++;
  for (let looks = 0; looks < LOOKS && list.length < quota; looks++) {
    let o: (typeof streets)[number] | null = null;
    for (const street of streets) if (street.off < (o?.off ?? Infinity)) o = street;
    if (!o) break;
    const { lane, all, best } = o, at = all[best * 4], level = all[best * 4 + 3], p: Vec2 = { x: all[best * 4 + 1], z: all[best * 4 + 2], ...(level ? { level } : {}) };
    if ((bare || hidden(p)) && roomAt(ctx, m, call.model, p, 1.5)) {
      if (taken[sideOf(pointAt(lane, at))]++ < SAME) list.push([lane.id, at]);
      o.off = Infinity;
      continue;
    }
    o.offs[best] = Infinity;
    next(o);
  }
}

/** Les arrêts assez loin de l'équipe. */
function clearStops(ctx: SimContext, m: MissionState, model: VehicleCall['model'], to: Vec2, clear: number, self: Vehicle | null): Stop[] {
  const { l } = shapeOf(model);
  return stopsNear(ctx, model, to, self, undefined, (lane, s) => watchDistance(m, poseAt(lane, s.at, -s.pull, l) as Vec2) >= clear + MARGIN);
}

interface Plan { /** Voie et mètres du départ. */ start: [number, number]; trip: Trip; time: number; past: boolean; /** Il repasse là où elle est bloquée. */ again: boolean; cost: number }
/** Une recherche en cours, en JSON plat : une partie rechargée au milieu la finit. */
interface Search {
  /** Numéro de la voiture : à naître, ou déjà en route si `leap`. */
  id: EntityId;
  call: Pick<VehicleCall, 'model' | 'to'> & Partial<VehicleCall>;
  clear: number; aim: number; wish: number;
  /** Fourchette d'arrivée, en `time.now`. */
  between: [number, number];
  /** Elle roule déjà et cherche une autre rue. `real` : son arrivée par celle-ci. `forced` : bloquée, elle prend tout ce qu'elle trouve. */
  leap: { real: number; forced: boolean } | null;
  part: number; bare: boolean; stops: Stop[]; starts: [number, number][];
  tried: number; best: Plan | null;
}
const searches = (state: GameState): Search[] => (typeof state.traffic.memo.renforts === 'string' ? JSON.parse(state.traffic.memo.renforts) as Search[] : []);
function keep(state: GameState, list: Search[]): void {
  if (list.length) state.traffic.memo.renforts = JSON.stringify(list); else delete state.traffic.memo.renforts;
}
/** Son départ ou sa nouvelle rue se cherche encore. */
export const isSought = (state: GameState, id: EntityId | null): boolean => searches(state).some((s) => s.id === id);
/** null : nulle part où s'arrêter. */
function open(ctx: SimContext, m: MissionState, id: EntityId, call: Search['call'], clear: number, aim: number, between: [number, number], self: Vehicle | null): Search | null {
  const stops = clearStops(ctx, m, call.model, call.to, clear, self);
  return stops.length ? { id, call, clear, aim, wish: Math.max(BORN.min, Math.min(BORN.best, aim * PACE)), between, leap: null, part: 0, bare: false, stops, starts: [], tried: 0, best: null } : null;
}
/** Une part de la recherche. Vrai : finie, `best` est le départ et le trajet qui la garent au plus près de `aim` secondes, sans file devant elle ni passage contre l'équipe. */
function dig(ctx: SimContext, m: MissionState, s: Search, self: Vehicle | null): boolean {
  if (s.part < PARTS) {
    starts(ctx, m, s, s.part++);
    if (s.part === PARTS && !s.starts.length && !s.bare) { s.bare = true; s.part = 0; }
    return false;
  }
  const { call, clear, aim, stops } = s, jam = jams(ctx), busy = queues(ctx, self);
  // Ce qui la bloque : les voies devant elle, et le croisement où elle attend.
  const { lanes } = ctx.map.roads, shut = new Set<number>();
  if (self?.lane) {
    let far = -self.lane.at;
    for (const id of [self.lane.id, ...self.route]) { if (far > AWAY.jam) break; shut.add(id); far += lanes[id].length; }
  }
  const next = self?.lane ? [self.lane.id, ...self.route].map((id) => lanes[id]).find((o) => o.junction !== null || o.stopAt !== null) : undefined, stuck = next?.junction ?? next?.stopAt ?? null;
  for (const start of s.starts.slice(s.tried, s.tried + TRIPS)) {
    const [from, at] = start, least = s.best?.cost ?? Infinity, trip = tripTo(ctx, call.model, from, at, stops, undefined, null, jam);
    if (!trip) continue;
    const path = [from, ...trip.lanes], held = path.reduce((sum, id) => sum + (busy.get(id) ?? 0), 0), time = trip.cost - trip.stop.cost + REAL.stop + held, gap = time - aim;
    const again = path.some((id) => shut.has(id) || (stuck !== null && lanes[id].junction === stuck));
    const base = (gap < 0 ? -gap / 2 : gap) + held + trip.stop.cost + (again ? PAST : 0);
    if (base >= least) continue;
    const past = closes(ctx, m, path, at, trip.stop.lane, trip.stop.at, clear, Infinity), cost = base + (past ? PAST : 0);
    if (cost < least) s.best = { start, trip, time, past, again, cost };
  }
  s.tried += TRIPS;
  return s.tried >= s.starts.length;
}
/** Retard causé par ceux qui roulent, voie par voie, en secondes. */
function queues(ctx: SimContext, self: Vehicle | null): Map<number, number> {
  const list = new Map<number, number>();
  for (const v of ctx.state.traffic.vehicles) if (v !== self && onRails(v)) list.set(v.lane!.id, (list.get(v.lane!.id) ?? 0) + (v.speed < 1 ? QUEUE.still : QUEUE.moving));
  return list;
}

/** Appelé par `callVehicle`. null : nulle part où s'arrêter, rien n'a changé. Sinon son numéro, et elle part dans un instant. */
export function sendBackup(ctx: SimContext, m: MissionState, call: VehicleCall, [from, until]: readonly [number, number], clear: number): EntityId | null {
  const { state } = ctx, { now } = state.time, s = open(ctx, m, 0, { ...call, to: { x: call.to.x, z: call.to.z } }, clear, from + (until - from) * AIM, [now + from + REAL.early, now + until - REAL.late], null);
  if (!s) return null;
  s.id = newId(state);
  for (const id of call.unitIds) { const u = unitIn(m, id); if (u && u.vehicleId === null) u.vehicleId = s.id; }
  keep(state, [...searches(state), s]);
  return s.id;
}
/** Un pas de la plus ancienne recherche. Finie : elle naît là, ou y saute. Rien de possible : ses hommes viennent à pied. */
export function stepSearch(ctx: SimContext, m: MissionState): void {
  const { state } = ctx;
  if (state.traffic.memo.renforts === undefined) return;
  const [s, ...rest] = searches(state), self = s.leap ? state.traffic.vehicles.find((v) => v.id === s.id) ?? null : null, lost = s.leap !== null && (!self || !onRails(self));
  if (!lost && !dig(ctx, m, s, self)) { keep(state, [s, ...rest]); return; }
  keep(state, rest);
  const { best } = s;
  if (s.leap) { if (self && !lost && best) leapTo(ctx, m, self, best, s.leap); return; }
  for (const id of s.call.unitIds!) { const u = unitIn(m, id); if (u?.vehicleId === s.id) u.vehicleId = null; }
  if (best) launch(ctx, m, s.call as VehicleCall, { lane: ctx.map.roads.lanes[best.start[0]], at: best.start[1] }, best.trip, { limite: undefined, butoir: undefined, renfortDe: s.between[0], renfortA: s.between[1], tenu: s.clear }, s.id);
}
/** Distance gardée pendant cette répétition. */
const NEARBY = 15;
/** La recherche de `sendBackup` d'un trait, sans rien appeler : voir `rehearse`. */
export function rehearseBackup(ctx: SimContext, to: Vec2): void {
  const m = ctx.state.mission, s = m?.sortie ? open(ctx, m, 0, { model: 'voiture_a', to }, NEARBY, BORN.best / PACE, [0, 0], null) : null;
  if (m && s) while (!dig(ctx, m, s, null));
}
/** Prise dans une file ou en retard, encore loin de l'équipe : elle cherche une autre rue, à couvert elle aussi. */
function elsewhere(ctx: SimContext, m: MissionState, v: Vehicle, real: number, forced = false): boolean {
  const { state } = ctx, mem = vm(v), { now } = state.time, left = mem.renfortA! - now;
  const s = open(ctx, m, v.id, { model: v.model, to: { x: mem.versX!, z: mem.versZ! } }, mem.tenu!, Math.max(mem.renfortDe! - now, left * HURRY), [mem.renfortDe!, mem.renfortA!], v);
  if (s) keep(state, [...searches(state), { ...s, leap: { real, forced } }]);
  return s !== null;
}
/** Elle arrive par cette rue, si elle vaut mieux que la sienne et que personne ne la voit sauter. */
function leapTo(ctx: SimContext, m: MissionState, v: Vehicle, best: Plan, { real, forced }: NonNullable<Search['leap']>): void {
  const mem = vm(v), lane = ctx.map.roads.lanes[best.start[0]];
  if (best.again || (!forced && (best.past || ctx.state.time.now + best.time > real - RETRY))) return;
  // Pendant qu'elle cherchait, elle a pu repartir, s'arrêter pour de bon, ou être rejointe.
  if (mem.appel !== 'route' || mem.freineA !== undefined || (forced && v.speed > 1) || !covered(ctx, m, AWAY.from)(v.pos)) return;
  moveTo(ctx, v, lane, best.start[1]);
  v.speed = lane.speed * 0.7;
  delete mem.bouscule; delete mem.repere;
  follow(v, best.trip);
}

/** En suivant ces voies depuis `at`, sur `reach` mètres au plus, passe-t-elle trop près de l'équipe avant son arrêt ? */
function closes(ctx: SimContext, m: MissionState, path: readonly number[], at: number, last: number | undefined, halt: number, clear: number, reach: number): boolean {
  const { lanes } = ctx.map.roads, eyes = watchers(m);
  let from = at, left = reach;
  for (const [i, id] of path.entries()) {
    const lane = lanes[id], final = id === last && (i > 0 || halt >= at), end = final ? Math.min(halt, lane.length) : lane.length;
    for (let s = from; s <= end; s += 3) {
      if (s - from > left) return false;
      if (nearest(eyes, pointAt(lane, s)) < clear) return true;
    }
    if (final) return false;
    left -= end - from;
    from = 0;
  }
  return false;
}

/** Ce qu'il lui reste à rouler, en mètres, et en secondes si rien ne la gêne. */
function ahead(ctx: SimContext, v: Vehicle): { far: number; time: number } {
  const { lanes } = ctx.map.roads, mem = vm(v);
  let far = 0, time = 0, from = v.lane!.at;
  for (const [i, id] of [v.lane!.id, ...v.route].entries()) {
    const lane = lanes[id], final = id === mem.voie && (i > 0 || mem.halte! >= from), left = (final ? mem.halte! : lane.length) - from;
    far += left;
    time += left / lane.speed + (lane.junction !== null ? CROSS : 0);
    if (final) break;
    from = 0;
  }
  return { far, time: time + REAL.stop };
}

/** Pour `retrace` et les détours : jamais un arrêt contre l'équipe. null : pas un renfort, ou rien d'assez loin. */
export function backupStops(ctx: SimContext, v: Vehicle): Stop[] | null {
  const mem = vm(v), m = ctx.state.mission;
  if (!m || !isBackup(v) || mem.appel !== 'route') return null;
  const stops = clearStops(ctx, m, v.model, { x: mem.versX!, z: mem.versZ! }, mem.tenu!, v);
  return stops.length ? stops : null;
}

/** Temps passé au même endroit sans l'avoir voulu. */
function stuckFor(v: Vehicle, now: number, meant: boolean): number {
  const mem = vm(v);
  if (meant || mem.repere === undefined || Math.hypot(v.pos.x - mem.repere, v.pos.z - mem.repereZ!) > STILL.reach) { mem.repere = v.pos.x; mem.repereZ = v.pos.z; mem.repereA = now; }
  return now - mem.repereA!;
}

/** En route, à chaque pas, avant `stepFlow`. */
export function stepBackup(ctx: SimContext, m: MissionState, v: Vehicle): void {
  const mem = vm(v), { lanes } = ctx.map.roads, { now, tick } = ctx.state.time, lane = lanes[v.lane!.id], crossing = lane.junction !== null;
  const wait = mem.attente ?? 0, clear = mem.tenu!;
  if (mem.freineA !== undefined) {
    delete mem.patiente;
    mem.allure = 0;
    if (v.speed < 0.3 || now - mem.freineA > STOPS) { delete mem.freineA; arrive(ctx, v); }
    return;
  }
  const reach = (v.speed * v.speed) / (2 * BRAKE) + MARGIN;
  const met = (!crossing || watchDistance(m, v.pos) < clear * TOO_NEAR) && closes(ctx, m, [v.lane!.id, ...v.route], v.lane!.at, mem.voie, mem.halte ?? 0, clear, reach);
  // En avance, elle attend là, moteur tournant, au lieu de lâcher ses hommes trop tôt.
  if (met && now < mem.renfortDe! && !outOfOrder(v) && watchDistance(m, v.pos) > clear * TOO_NEAR) { mem.allure = 0; delete mem.fonce; stuckFor(v, now, true); return; }
  if (outOfOrder(v) || met || now > mem.renfortA! + (crossing ? CROSS_FOR : 0) + (ahead(ctx, v).time > REAL.late ? 0 : GIVE_UP)) { mem.freineA = now; return; }
  if (stuckFor(v, now, mem.patiente === true) > STILL.time) {
    if (isSought(ctx.state, v.id)) return;
    if (now >= (mem.essaiA ?? 0)) {
      mem.essaiA = now + RETRY;
      if ((mem.sauts ?? 0) < AWAY.leaps && covered(ctx, m, AWAY.from)(v.pos) && elsewhere(ctx, m, v, Infinity, true)) return;
    }
    // Jamais avant l'heure : elle attend là, et dépose ses hommes dès qu'elle sonne.
    if (now >= mem.renfortDe!) { mem.freineA = now; return; }
  }
  if ((tick + v.id) % 5) return;
  // L'équipe a bougé jusqu'à sa place : il en faut une autre.
  if ((tick + v.id) % 20 === 0 && mem.voie !== undefined) {
    const spot = poseAt(lanes[mem.voie], mem.halte!, mem.cote ?? 0, shapeOf(v.model).l) as Vec2, stops = watchDistance(m, spot) < clear + MARGIN ? backupStops(ctx, v) : null;
    const trip = stops && tripTo(ctx, v.model, lane.id, v.lane!.at, stops, mem.accord);
    if (trip) follow(v, trip);
  }
  const { far, time } = ahead(ctx, v), hidden = covered(ctx, m);
  const early = now + time < mem.renfortDe!, alone = early && hidden(v.pos);
  if (alone) mem.patiente = true; else delete mem.patiente;
  if (early && !alone) mem.allure = Math.max(SLOWEST, far / (mem.renfortDe! - now)); else delete mem.allure;
  const held = queues(ctx, v), real = now + time + [v.lane!.id, ...v.route].reduce((sum, id) => sum + (held.get(id) ?? 0), 0);
  if (now + time < mem.renfortDe! + PUSHY.spare) delete mem.fonce;
  else if (wait > PUSHY.wait || real > mem.renfortA! - PUSHY.late) mem.fonce = now + PUSHY.hold;
  if ((wait > STILL.leap || real > mem.renfortA!) && (mem.sauts ?? 0) < AWAY.leaps && now >= (mem.prochainPlan ?? 0) && covered(ctx, m, AWAY.from)(v.pos) && !isSought(ctx.state, v.id)) {
    mem.prochainPlan = now + RETRY;
    elsewhere(ctx, m, v, real);
  }
}
