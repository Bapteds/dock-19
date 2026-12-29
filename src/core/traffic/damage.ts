/** Chocs, balles, feu, explosion, personnes renversées. */
import { TRAFFIC } from '../../data';
import { fellingDamage, giveOrder, hurt, shove } from '../combat';
import { promote, walkersNear } from '../crowd';
import { cellCenter, clamp, distance, isActive, isUpstairs, toCell } from '../query';
import type { EntityId, Faction, SimContext, Unit, Vec2, Vehicle } from '../types';
import { isWalkable, removeProps } from '../world';
import { emptyVehicle, freeUnder } from './boarding';
import { loseCargo } from './cargo';
import { BARRIER, driverOf, gaveUp, hasCrew, isBought, isParked, shapeOf, spillTrunk, toLocal, unitIn, velocityOf, vm, specOf } from './common';
import { startle } from './flow';
import { apart } from '../world/deck';

const D = TRAFFIC.damage, R = TRAFFIC.runOver, K = TRAFFIC.car;
/** Un choc aussi fort pour toutes les voitures, quelle que soit leur vitesse maximale. */
const forceOf = (speed: number): number => clamp(speed / K.crashFull, 0, 1);
/** Au-delà de cette allure, en m/s, on s'écarte plus vite : la voiture arrive plus tôt. */
const FAST = 15;
/** Allure de celui qui s'écarte d'une voiture au pas, en m/s. */
const NUDGE = 3;

/** Balle, choc ou explosion. `attackerId` null : accident. */
export function damageVehicle(ctx: SimContext, v: Vehicle, amount: number, attackerId: EntityId | null): void {
  if (v.mode === 'epave' || amount <= 0) return;
  v.hp = Math.max(0, v.hp - amount);
  ctx.emit({ type: 'vehicle_hit', vehicleId: v.id, attackerId, pos: { ...v.pos }, damage: amount, hpLeft: v.hp });
  if (v.hp <= 0 && v.burnLeft === null) {
    v.burnLeft = D.burnTime;
    ctx.emit({ type: 'vehicle_burning', vehicleId: v.id, pos: { ...v.pos }, duration: D.burnTime });
  }
  if (attackerId !== null) { v.memo.tireur = attackerId; startle(ctx, v); }
}

export function honk(ctx: SimContext, v: Vehicle): void {
  v.hornUntil = ctx.state.time.now + TRAFFIC.horn.time;
  ctx.emit({ type: 'horn', vehicleId: v.id, pos: { ...v.pos } });
}

/** Choc à `speed` m/s contre un décor (`other` null) ou un véhicule. `lost`, `given` : vitesse que chacun perd ou reçoit. La plus légère souffre le plus. */
export function crash(ctx: SimContext, v: Vehicle, speed: number, lost: number, other: Vehicle | null, given: number): void {
  ctx.emit({ type: 'vehicle_crashed', vehicleId: v.id, pos: { ...v.pos }, force: forceOf(speed) });
  const driver = driverOf(ctx, v);
  if (other && speed >= K.scareFrom) startle(ctx, other);
  else if (other?.lane && !hasCrew(other)) {
    honk(ctx, other);
  }
  for (const [car, by, share] of [[v, null, other ? lost * K.crashShare : speed], [other, driver?.id ?? null, given * K.crashShare]] as const) {
    const damage = (Math.min(speed, share) - D.crashMinSpeed) * D.crashPerSpeed;
    if (!car || damage <= 0) continue;
    // Plus vite qu'elle ne va jamais en ville : la tôle ne suit plus. Ceux qui sont dedans, eux, sont tenus par leur ceinture.
    const excess = Math.max(0, Math.min(speed, share) - specOf(car).maxSpeed * D.crashFastFrom) * D.crashPerFast;
    damageVehicle(ctx, car, damage + excess, by);
    for (const id of car.seats) {
      const u = unitIn(ctx.state.mission, id);
      if (u && isActive(u)) hurt(ctx, u, damage * D.occupantCrashMult, by, 'torse');
    }
  }
}

/** Compte à rebours du feu, puis explosion. */
export function stepBurning(ctx: SimContext, v: Vehicle): void {
  if (v.burnLeft === null || v.mode === 'epave') return;
  v.burnLeft -= ctx.dt;
  if (v.burnLeft <= 0) { explode(ctx, v); return; }
  for (const u of ctx.state.mission?.units ?? []) if (u.faction === 'equipe') standClear(ctx, u, v);
}
/** Homme de l'équipe sans autre ordre à côté d'une voiture en feu : il s'écarte tout seul. */
function standClear(ctx: SimContext, u: Unit, v: Vehicle): void {
  const d = distance(u.pos, v.pos), idle = !u.order || u.order.type === 'couvrir' || u.order.type === 'attendre';
  if (!isActive(u) || u.vehicleId !== null || !idle || apart(u.pos, v.pos) || d > D.explosionRadius) return;
  const away = d > 0.1 ? Math.atan2(u.pos.x - v.pos.x, u.pos.z - v.pos.z) : u.heading;
  for (const turn of [0, 0.7, -0.7, 1.4, -1.4]) {
    const run = D.explosionRadius + 1.5 - d * Math.cos(turn);
    const to = cellCenter(toCell({ x: u.pos.x + Math.sin(away + turn) * run, z: u.pos.z + Math.cos(away + turn) * run }));
    if (!isWalkable(ctx.state, ctx.map, toCell(to))) continue;
    if (giveOrder(ctx, u.id, { type: 'aller', to, run: true }) === null) return;
  }
}

export function explode(ctx: SimContext, v: Vehicle): void {
  const { state } = ctx, { mission } = state;
  // La victime est à qui a mis le feu à la voiture.
  const by = typeof v.memo.tireur === 'number' ? v.memo.tireur : null;
  const aboard = v.seats.map((id) => unitIn(mission, id)).filter((u): u is Unit => u !== null);
  const wasParked = isParked(v);
  v.mode = 'epave';
  v.burnLeft = null;
  v.hp = 0;
  v.speed = v.slip = v.spin = v.hold = 0;
  v.lane = null;
  v.route = [];
  v.goal = null;
  v.siren = v.braking = false;
  loseCargo(ctx, v, 'detruite');
  v.memo = {};
  spillTrunk(ctx, v);
  emptyVehicle(ctx, v);
  if (!wasParked) state.traffic.gridVersion++;
  freeUnder(ctx, v);
  ctx.emit({ type: 'vehicle_exploded', vehicleId: v.id, pos: { ...v.pos }, radius: D.explosionRadius });
  const near = (p: Vec2) => Math.max(0, 1 - distance(p, v.pos) / (D.explosionRadius * 2));
  for (const u of aboard) if (isActive(u)) hurt(ctx, u, D.explosionDamage, by, 'torse');
  if (!v.pos.level) for (const w of [...walkersNear(ctx, v.pos, D.explosionRadius)]) promote(ctx, w.id, 'touche');
  for (const u of mission ? [...mission.units] : []) {
    if (!isActive(u) || aboard.includes(u) || u.vehicleId !== null || apart(u.pos, v.pos) || distance(u.pos, v.pos) > D.explosionRadius) continue;
    hurt(ctx, u, D.explosionDamage * near(u.pos), by, 'torse');
  }
  for (const o of [...state.traffic.vehicles]) {
    if (o !== v && o.mode !== 'epave' && !apart(o.pos, v.pos) && distance(o.pos, v.pos) <= D.explosionRadius) damageVehicle(ctx, o, D.explosionDamage * near(o.pos), by);
  }
}

/** Barrière de police sur le passage : elle vole, la voiture perd de l'élan et prend un coup. */
export function smash(ctx: SimContext, v: Vehicle): void {
  const m = ctx.state.mission;
  if (!m || !m.props.length || v.pos.level) return;
  const { r, offsets } = shapeOf(v.model), sin = Math.sin(v.heading), cos = Math.cos(v.heading);
  const hit = m.props.filter((p) => p.asset === BARRIER && offsets.some((o) => {
    const x = v.pos.x + sin * o, z = v.pos.z + cos * o;
    return Math.hypot(x - clamp(x, p.rect.cx, p.rect.cx + p.rect.w), z - clamp(z, p.rect.cz, p.rect.cz + p.rect.d)) < r;
  }));
  if (!hit.length) return;
  removeProps(m, (p) => hit.includes(p));
  ctx.emit({ type: 'vehicle_crashed', vehicleId: v.id, pos: { ...v.pos }, force: forceOf(Math.abs(v.speed)) });
  damageVehicle(ctx, v, Math.abs(v.speed) * D.barrierPerSpeed, null);
  v.speed *= D.barrierSlow;
}

/** Même décision pour le même passant et la même voiture pendant quelques secondes : il esquive ou non, une fois. */
function dodges(ctx: SimContext, id: EntityId, v: Vehicle): boolean {
  let h = (id * 73856093) ^ (v.id * 19349663) ^ (Math.floor(ctx.state.time.now / 4) * 83492791);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296 < R.civilianDodgeChance;
}

/** Téléphone. Un ami, un livreur ou un homme en chemin traverse la ville en courant : la circulation ne le tue pas par hasard. Le joueur et les gangs, si. */
const isExpected = (u: Unit, driver: Unit | null): boolean =>
  (u.memo.visite !== undefined || u.memo.venue !== undefined) && driver?.faction !== 'equipe' && driver?.faction !== 'gang';

/** Au pas, devant le capot : on s'écarte, sans mal. */
export function nudge(ctx: SimContext, v: Vehicle): void {
  const { w, l } = shapeOf(v.model), step = NUDGE * ctx.dt;
  for (const u of ctx.state.mission?.units ?? []) {
    if (!isActive(u) || u.vehicleId !== null || isUpstairs(u.pos) || Math.abs(u.pos.x - v.pos.x) > l || Math.abs(u.pos.z - v.pos.z) > l) continue;
    const q = toLocal(v, u.pos), side = Math.sign(q.side) || 1;
    if (q.along > 0 && q.along < l / 2 + 0.6 && Math.abs(q.side) < w / 2 + 0.3) shove(ctx, u, Math.cos(v.heading) * side * step, -Math.sin(v.heading) * side * step);
  }
}

/** À qui la faute quand personne de debout n'est au volant. Un civil qui conduit n'est pas une unité. null : une voiture de l'équipe laissée seule. */
function wheelSide(ctx: SimContext, v: Vehicle): Faction | null {
  if (v.mode === 'circule' || v.mode === 'fuite') return 'civil';
  const seat = unitIn(ctx.state.mission, v.seats[0]);
  return seat && seat.faction !== 'equipe' ? seat.faction : null;
}

/** Devant les roues d'une voiture qui roule : renversé, ou il saute de côté. */
export function runOver(ctx: SimContext, v: Vehicle): void {
  const m = ctx.state.mission;
  // En glissade, c'est le flanc qui arrive.
  const vel = velocityOf(v), speed = Math.hypot(vel.x, vel.z);
  // Personne ne marche sur un pont.
  if (!m || speed < R.minSpeed || v.pos.level) return;
  const { w, l } = shapeOf(v.model), dir = v.speed < 0 ? -1 : 1, driver = driverOf(ctx, v), quick = Math.max(1, speed / FAST);
  const inFront = (p: Vec2) => {
    const q = toLocal(v, p);
    return (p.x - v.pos.x) * vel.x + (p.z - v.pos.z) * vel.z > 0 && Math.abs(q.along) < l / 2 + 0.4 && Math.abs(q.side) < w / 2 + 0.25;
  };
  for (const walker of [...walkersNear(ctx, v.pos, l / 2 + 1)]) {
    if (inFront(walker.pos) && !dodges(ctx, walker.id, v)) promote(ctx, walker.id, 'touche');
  }
  for (const u of [...m.units]) {
    // Celui qui est à sa fenêtre, au-dessus du trottoir, ne risque rien.
    if (!isActive(u) || u.vehicleId !== null || isUpstairs(u.pos) || Math.abs(u.pos.x - v.pos.x) > l || Math.abs(u.pos.z - v.pos.z) > l || !inFront(u.pos)) continue;
    const side = Math.sign(toLocal(v, u.pos).side) || 1;
    const friend = (driver?.faction === u.faction && u.faction !== 'gang') || gaveUp(ctx, u) || isExpected(u, driver);
    const fresh = u.memo.roueDe !== v.id || ctx.state.time.now - Number(u.memo.roueA) > 2;
    // Les siens s'écartent toujours, et on épargne le personnage qui se rend, comme ceux que le joueur attend.
    if (friend || (u.faction === 'civil' && fresh && dodges(ctx, u.id, v))) {
      shove(ctx, u, Math.cos(v.heading) * side * 0.5 * quick, -Math.sin(v.heading) * side * 0.5 * quick);
      continue;
    }
    u.memo.roueDe = v.id;
    u.memo.roueA = ctx.state.time.now;
    shove(ctx, u, Math.cos(v.heading) * side * 0.4 + Math.sin(v.heading) * dir * 0.3, -Math.sin(v.heading) * side * 0.4 + Math.cos(v.heading) * dir * 0.3);
    if (!fresh) continue;
    ctx.emit({ type: 'unit_run_over', unitId: u.id, vehicleId: v.id, driverId: driver?.id ?? null, pos: { ...u.pos }, speed });
    if (driver?.faction === 'equipe' && !isBought(v)) { v.wanted = true; v.disguised = false; }
    const damage = speed * R.damagePerSpeed;
    hurt(ctx, u, speed >= R.downSpeed ? Math.max(damage, fellingDamage(u)) : damage, driver?.id ?? null, 'jambe', wheelSide(ctx, v));
    v.speed *= 0.92;
  }
}
