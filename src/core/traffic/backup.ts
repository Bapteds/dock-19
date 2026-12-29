/**
 * V6. Le renfort d'un gang arrive en voiture : `callVehicle` avec `arriveIn`. Propriétaire : dev-combat. Appelé par `ai/habit.ts`.
 *
 * Elle naît à couvert, suit les rues, et vise un arrêt près du lieu demandé, à l'heure demandée : trop tôt, elle ralentit ou attend à couvert ; prise
 * dans un bouchon ou en retard, encore loin de l'équipe, elle arrive par une autre rue. L'équipe approche, ou lui barre la route : elle s'arrête avant, et ses hommes
 * finissent à pied. Dans tous les cas elle s'arrête quelque part avec eux. Tout est dans `Vehicle.memo` : `renfortDe`, `renfortA`, `tenu`, `freineA`.
 */
import { distance } from '../query';
import type { EntityId, Lane, MapDef, MissionState, SimContext, Unit, Vec2, Vehicle } from '../types';
import { lanesAround, lineOfSight } from '../world';
import {
  admits, arrive, follow, jams, launch, liftOn, moveTo, poseAt, stopsNear, tripTo, watchDistance, watchers, type Start, type Stop, type Trip, type VehicleCall,
} from './calls';
import { outOfOrder, shapeOf, vm } from './common';
import { isShut, keepsRight, onRails, pointAt, roomAt } from './flow';

// Réglages de structure, sans clé dans `src/data`.
/** Où elle naît, en mètres de l'équipe : au moins, de préférence, au plus. */
const BORN = { min: 64, best: 110, max: 260 };
/** Départs comparés, au plus tant du même côté, et pas entre deux essais le long d'une rue. */
const STARTS = 14, SIDES = 8, SAME = 2, ALONG = 6;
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
const GIVE_UP = 4, CROSS_FOR = 4;
/** Sans avancer de `reach` mètres pendant `time` secondes, même dans un croisement, elle change de rue ou lâche ses hommes. Hors de vue, elle cherche une autre rue dès `leap`. */
const STILL = { time: 5, reach: 1.5, leap: 3 };
/** Bloquée sans être vue, d'aussi près, elle peut changer de rue ; en tout, pas plus de `leaps` fois. Les voies à moins de `jam` mètres devant elle sont celles qui la bloquent. */
const AWAY = { from: 45, leaps: 3, jam: 35 };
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
/** Rues d'où partir : à couvert, avec la place, du bon côté. À découvert mais loin, faute de mieux. */
function starts(ctx: SimContext, m: MissionState, call: Pick<VehicleCall, 'model' | 'to'>, wish: number): Start[] {
  const { map } = ctx, { l } = shapeOf(call.model), hidden = covered(ctx, m), eyes = watchers(m);
  /** Une rue : ses places, l'écart de chacune à la distance voulue, la meilleure pas encore essayée. */
  const streets: { lane: Lane; all: Float64Array; offs: Float64Array; best: number; off: number }[] = [];
  const next = (o: (typeof streets)[number]) => { o.off = Infinity; for (let i = 0; i < o.offs.length; i++) if (o.offs[i] < o.off) { o.off = o.offs[i]; o.best = i; } };
  for (const lane of lanesAround(map, call.to, BORN.max)) {
    if (lane.junction !== null || isShut(map, lane.id) || !admits(ctx, lane, call.model) || !keepsRight(map, lane.id)) continue;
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
  const list: Start[] = [], open: { lane: Lane; at: number; p: Vec2 }[] = [], taken = new Array<number>(SIDES).fill(0), room = (p: Vec2) => roomAt(ctx, m, call.model, p, 1.5);
  const keep = (lane: Lane, at: number) => {
    const p = pointAt(lane, at), side = Math.floor(((Math.atan2(p.x - call.to.x, p.z - call.to.z) / (2 * Math.PI) + 1) % 1) * SIDES) % SIDES;
    if (taken[side]++ < SAME) list.push({ lane, at, asked: true });
  };
  while (list.length < STARTS) {
    let o: (typeof streets)[number] | null = null;
    for (const street of streets) if (street.off < (o?.off ?? Infinity)) o = street;
    if (!o) break;
    const { lane, all, best } = o, at = all[best * 4], level = all[best * 4 + 3], p: Vec2 = { x: all[best * 4 + 1], z: all[best * 4 + 2], ...(level ? { level } : {}) }, unseen = hidden(p);
    if (unseen && room(p)) { keep(lane, at); o.off = Infinity; continue; }
    if (!unseen) open.push({ lane, at, p });
    o.offs[best] = Infinity;
    next(o);
  }
  if (list.length) return list;
  const used = new Set<Lane>();
  for (const { lane, at, p } of open) {
    if (list.length === STARTS) break;
    if (used.has(lane) || !room(p)) continue;
    used.add(lane);
    keep(lane, at);
  }
  return list;
}

/** Les arrêts assez loin de l'équipe. */
function clearStops(ctx: SimContext, m: MissionState, model: VehicleCall['model'], to: Vec2, clear: number, self: Vehicle | null): Stop[] {
  const { l } = shapeOf(model);
  return stopsNear(ctx, model, to, self, undefined, (lane, s) => watchDistance(m, poseAt(lane, s.at, -s.pull, l) as Vec2) >= clear + MARGIN);
}

interface Plan { start: Start; trip: Trip; time: number; past: boolean; /** Il repasse là où elle est bloquée. */ again: boolean }
/** Le départ et le trajet qui la garent au plus près de `aim` secondes, sans file devant elle ni passage contre l'équipe. */
function plan(ctx: SimContext, m: MissionState, call: Pick<VehicleCall, 'model' | 'to'>, clear: number, aim: number, self: Vehicle | null): Plan | null {
  const stops = clearStops(ctx, m, call.model, call.to, clear, self), jam = jams(ctx), busy = queues(ctx, self);
  if (!stops.length) return null;
  // Ce qui la bloque : les voies devant elle, et le croisement où elle attend.
  const { lanes } = ctx.map.roads, shut = new Set<number>();
  if (self?.lane) {
    let far = -self.lane.at;
    for (const id of [self.lane.id, ...self.route]) { if (far > AWAY.jam) break; shut.add(id); far += lanes[id].length; }
  }
  const next = self?.lane ? [self.lane.id, ...self.route].map((id) => lanes[id]).find((o) => o.junction !== null || o.stopAt !== null) : undefined, stuck = next?.junction ?? next?.stopAt ?? null;
  let best: Plan | null = null, least = Infinity;
  for (const start of starts(ctx, m, call, Math.max(BORN.min, Math.min(BORN.best, aim * PACE)))) {
    const trip = tripTo(ctx, call.model, start.lane.id, start.at, stops, undefined, null, jam);
    if (!trip) continue;
    const path = [start.lane.id, ...trip.lanes], held = path.reduce((sum, id) => sum + (busy.get(id) ?? 0), 0), time = trip.cost - trip.stop.cost + REAL.stop + held, gap = time - aim;
    const again = path.some((id) => shut.has(id) || (stuck !== null && lanes[id].junction === stuck));
    const base = (gap < 0 ? -gap / 2 : gap) + held + trip.stop.cost + (again ? PAST : 0);
    if (base >= least) continue;
    const past = closes(ctx, m, path, start.at, trip.stop.lane, trip.stop.at, clear, Infinity), cost = base + (past ? PAST : 0);
    if (cost < least) { least = cost; best = { start, trip, time, past, again }; }
  }
  return best;
}
/** Retard causé par ceux qui roulent, voie par voie, en secondes. */
function queues(ctx: SimContext, self: Vehicle | null): Map<number, number> {
  const list = new Map<number, number>();
  for (const v of ctx.state.traffic.vehicles) if (v !== self && onRails(v)) list.set(v.lane!.id, (list.get(v.lane!.id) ?? 0) + (v.speed < 1 ? QUEUE.still : QUEUE.moving));
  return list;
}

/** Appelé par `callVehicle`. null : aucune rue n'y mène, rien n'a changé. */
export function sendBackup(ctx: SimContext, m: MissionState, call: VehicleCall, [from, until]: readonly [number, number], clear: number): EntityId | null {
  const { now } = ctx.state.time, best = plan(ctx, m, call, clear, from + (until - from) * AIM, null);
  return best && launch(ctx, m, call, best.start, best.trip, { limite: undefined, butoir: undefined, renfortDe: now + from + REAL.early, renfortA: now + until - REAL.late, tenu: clear });
}
/** Distance gardée pendant cette répétition. */
const NEARBY = 15;
/** La recherche de `sendBackup`, sans rien appeler : voir `rehearse`. */
export function rehearseBackup(ctx: SimContext, to: Vec2): void {
  const m = ctx.state.mission;
  if (m?.sortie) plan(ctx, m, { model: 'voiture_a', to }, NEARBY, BORN.best / PACE, null);
}
/** Prise dans une file ou en retard, encore loin de l'équipe : elle arrive par une autre rue, à couvert elle aussi. */
function elsewhere(ctx: SimContext, m: MissionState, v: Vehicle, real: number, forced = false): boolean {
  const mem = vm(v), { now } = ctx.state.time, left = mem.renfortA! - now, call = { model: v.model, to: { x: mem.versX!, z: mem.versZ! } };
  const best = plan(ctx, m, call, mem.tenu!, Math.max(mem.renfortDe! - now, left * HURRY), v);
  if (!best || best.again || (!forced && (best.past || now + best.time > real - RETRY))) return false;
  moveTo(ctx, v, best.start.lane, best.start.at);
  v.speed = best.start.lane.speed * 0.7;
  delete mem.bouscule; delete mem.repere;
  follow(v, best.trip);
  return true;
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
  if ((wait > STILL.leap || real > mem.renfortA!) && (mem.sauts ?? 0) < AWAY.leaps && now >= (mem.prochainPlan ?? 0) && covered(ctx, m, AWAY.from)(v.pos)) {
    mem.prochainPlan = now + RETRY;
    elsewhere(ctx, m, v, real);
  }
}
