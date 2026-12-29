/**
 * V6. Une voiture de police lancée sur l'autoroute et distancée hors de la zone où la circulation existe : elle reste en données `HOLD` secondes,
 * puis revient derrière, à la distance qu'elle avait plus l'écart de vitesse. Plus tôt si le fuyard ralentit et qu'elle le rattrape. Propriétaire : dev-combat.
 *
 * La voiture attend dans `traffic.memo.semees`, en JSON. Ses hommes restent dans la mission, à bord d'une voiture qui n'est nulle part : ils ne voient
 * rien, ne décident rien, et leur place suit la route pour la carte. `carsBeyond` les compte.
 */
import { TRAFFIC } from '../../data';
import { angleDelta, isActive } from '../query';
import type { EntityId, GameState, Lane, MapDef, MissionState, SimContext, Unit, Vec2, Vehicle } from '../types';
import { lanesAround } from '../world';
import { onMotorway } from '../world/deck';
import { liftOn, unseen } from './calls';
import { sit } from './boarding';
import { hasCrew, shapeOf, unitIn, vm } from './common';
import { clearDrive } from './drive';
import { gone, headingAt, pointAt, project, roomAt } from './flow';

const M = TRAFFIC.motorway;
/** Secondes en données, puis temps laissé pour trouver où revenir sans être vue. Au-delà, elle a perdu sa trace. */
const { hold: HOLD, late: LATE } = TRAFFIC.beyond;
// Réglages de structure, sans clé dans `src/data`.
/** Revenue, elle a ce temps pour décider seule si elle le poursuit encore, avant de pouvoir ressortir. */
const AGAIN = 5;
/** Elle ne revient pas dans la zone même, mais à cette distance au moins. */
const NEAREST = 90;
/** On cherche la place tous les `step` mètres, `reach` mètres plus loin au plus. */
const SPOT = { step: 8, reach: 120 };

type Seen = NonNullable<NonNullable<Unit['ai']>['lastSeen']>;
interface Beyond {
  v: Vehicle; at: number;
  /** Mètres de route derrière lui, et l'allure qu'elle avait. */
  gap: number; pace: number;
  /** Ce que chacun savait : le temps ne passe pas pour eux. */
  minds: [EntityId, string, Seen | null][];
}
const read = (state: GameState): Beyond[] => (typeof state.traffic.memo.semees === 'string' ? JSON.parse(state.traffic.memo.semees) as Beyond[] : []);
function write(state: GameState, list: Beyond[]): void {
  if (list.length) state.traffic.memo.semees = JSON.stringify(list); else delete state.traffic.memo.semees;
}
/** Voitures de police en données : toujours en chasse, à compter avec celles qui roulent. */
export const carsBeyond = (state: GameState): number => read(state).length;

/** Voies qui mènent à chacune. */
let before: { map: MapDef; of: number[][] } | null = null;
function leading(map: MapDef, id: number): number[] {
  if (before?.map !== map) {
    before = { map, of: map.roads.lanes.map(() => []) };
    for (const l of map.roads.lanes) for (const n of l.next) before.of[n].push(l.id);
  }
  return before.of[id];
}
/** Le point de route `gap` mètres derrière cette voiture, en remontant les voies, l'autoroute d'abord. null : elle n'est pas sur une voie, ou la route commence là. */
function behind(map: MapDef, prey: Vehicle, gap: number): { lane: Lane; at: number } | null {
  let lane: Lane | null = null, at = 0, off = 6;
  for (const l of lanesAround(map, prey.pos, off)) {
    const q = project(l, prey.pos);
    if (q.gap < off && Math.abs(angleDelta(headingAt(l, q.at), prey.heading)) < 1) { off = q.gap; lane = l; at = q.at; }
  }
  const { lanes } = map.roads;
  for (let left = gap, i = 0; lane && i < 60; i++) {
    if (at >= left) return { lane, at: at - left };
    left -= at;
    const from: number[] = leading(map, lane.id), worth = (l: Lane) => (l.fast ? 2 : 0) + (l.street === lane!.street ? 1 : 0);
    const best: Lane | null = from.length ? from.map((id) => lanes[id]).reduce((a, b) => (worth(b) > worth(a) ? b : a)) : null;
    lane = best;
    at = best?.length ?? 0;
  }
  return null;
}

/** Allure des autres sur cette autoroute : retenue par un bouchon, elle finit par s'en dégager. */
const flowAt = (map: MapDef, p: Vec2): number => Math.max(0, ...lanesAround(map, p, 4).filter((l) => l.fast).map((l) => l.speed * M.civil));
/** Celle que la police poursuit : la voiture du premier homme debout de l'équipe. */
function preyOf(state: GameState, m: MissionState): { u: Unit; car: Vehicle | null } | null {
  const u = m.units.find((o) => o.faction === 'equipe' && isActive(o));
  return u ? { u, car: u.vehicleId === null ? null : state.traffic.vehicles.find((v) => v.id === u.vehicleId) ?? null } : null;
}

/** À chaque pas, avant `stepPopulation`. Presque toujours rien à faire. */
export function stepBeyond(ctx: SimContext, m: MissionState): void {
  const { state, map } = ctx, { time, traffic, police } = state;
  if (traffic.memo.semees !== undefined) comeBack(ctx, m);
  if (time.tick % 5 || !police.level) return;
  const prey = preyOf(state, m), car = prey?.car;
  if (!car || !traffic.vehicles.some((v) => v.role === 'police') || !onMotorway(map, car.pos)) return;
  // La même distance que pour les autres voitures, derrière lui.
  const edge = TRAFFIC.despawnDistance + Math.abs(car.speed) * M.aside * M.ahead;
  for (const v of [...traffic.vehicles]) {
    if (v.role !== 'police' || v.mode !== 'conduit' || v.burnLeft !== null || !hasCrew(v) || time.now < (vm(v).revenueA ?? 0) + AGAIN) continue;
    const gap = Math.hypot(v.pos.x - car.pos.x, v.pos.z - car.pos.z), men = v.seats.map((id) => unitIn(m, id));
    if (gap <= edge || !onMotorway(map, v.pos) || men[0]?.ai?.mode !== 'combat' || men.some((u) => u && (u.faction !== 'police' || !isActive(u)))) continue;
    if (Math.abs(angleDelta(v.heading, Math.atan2(car.pos.x - v.pos.x, car.pos.z - v.pos.z))) > Math.PI / 2) continue;
    traffic.vehicles.splice(traffic.vehicles.indexOf(v), 1);
    clearDrive(v);
    for (const u of men) if (u) u.order = null;
    write(state, [...read(state), { v, at: time.now, gap, pace: Math.max(v.speed, flowAt(map, v.pos)), minds: men.flatMap((u): Beyond['minds'] => (u?.ai ? [[u.id, u.ai.mode, u.ai.lastSeen]] : [])) }]);
  }
}

function comeBack(ctx: SimContext, m: MissionState): void {
  const { state, map } = ctx, { time } = state, prey = preyOf(state, m), rest: Beyond[] = [];
  for (const b of read(state)) {
    const men = b.v.seats.map((id) => unitIn(m, id)).filter((u): u is Unit => u !== null), away = time.now - b.at, last = away > HOLD + LATE;
    b.gap = Math.max(NEAREST, b.gap + ((prey?.car ? Math.abs(prey.car.speed) : 0) - b.pace) * ctx.dt);
    // Plus personne à poursuivre, ou plus aucune route derrière lui : ils sont rentrés.
    if (!men.length || !prey || !state.police.level || last) { gone(ctx, m, b.v); continue; }
    const target = prey.car ?? { ...b.v, pos: prey.u.pos, heading: prey.u.heading }, due = away >= HOLD || b.gap <= TRAFFIC.despawnDistance;
    if ((due && time.tick % 5 === 0 && put(ctx, m, b, target, men))) continue;
    if (time.tick % 20 === 0) {
      const p = behind(map, target, b.gap);
      if (p) { b.v.pos = liftOn(map, p.lane, pointAt(p.lane, p.at)); men.forEach((u) => sit(b.v, u, b.v.seats.indexOf(u.id))); }
    }
    rest.push(b);
  }
  write(state, rest);
}
/** La remet sur la route, derrière lui, là où personne ne la voit naître. */
function put(ctx: SimContext, m: MissionState, { v, at, gap, pace, minds }: Beyond, prey: Vehicle, men: readonly Unit[]): boolean {
  const { state, map } = ctx, { l } = shapeOf(v.model);
  for (let more = 0; more <= SPOT.reach; more += SPOT.step) {
    const spot = behind(map, prey, gap + more);
    if (!spot) return false;
    const { lane } = spot;
    if (lane.junction !== null || spot.at < l || spot.at > lane.length - 3) continue;
    const p = liftOn(map, lane, pointAt(lane, spot.at - l / 2));
    if (!unseen(ctx, m, p) || !roomAt(ctx, m, v.model, p, 4)) continue;
    const h = headingAt(lane, spot.at);
    Object.assign(v, { pos: p, heading: h, prevPos: { ...p }, prevHeading: h, speed: Math.min(pace, lane.speed * (lane.fast ? M.civil : 1)), steer: 0, slip: 0, spin: 0 });
    delete vm(v).heurt;
    vm(v).revenueA = state.time.now;
    state.traffic.vehicles.push(v);
    men.forEach((u) => { sit(v, u, v.seats.indexOf(u.id)); u.prevPos = { ...u.pos }; });
    // Ils reprennent la chasse où ils l'avaient laissée.
    const passed = state.time.now - at;
    for (const [id, mode, seen] of minds) {
      const u = unitIn(m, id);
      if (!u?.ai) continue;
      u.ai.mode = mode as typeof u.ai.mode;
      if (seen) u.ai.lastSeen = { ...seen, pos: { ...prey.pos }, at: Math.max(u.ai.lastSeen?.at ?? 0, seen.at + passed) };
      u.ai.nextThinkTick = state.time.tick;
    }
    return true;
  }
  return false;
}
