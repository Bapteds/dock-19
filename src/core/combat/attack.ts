/** Tirs, balles perdues, mêlée, recharge, lancer, feu. */
import { apart } from '../world/deck';
import { ASSETS, BONUSES, COMBAT, GEAR, TRAFFIC, VEHICLES, WEAPONS, type WeaponData } from '../../data';
import { promote, walkersNear } from '../crowd';
import { angleDelta, areHostile, cellAt, cellCenter, headingTo, newId, vehicleById, isUpstairs, toCell } from '../query';
import { damageVehicle } from '../traffic';
import { stopsShot } from '../world';
import type { AccessoryId, BodyPart, MissionState, ShotImpact, SimContext, Unit, Vec2, Vehicle, WeaponId } from '../types';
import { addWound, damageUnit, noteBleed, suppressAround } from './health';
import { hasWeaponUnique, maxRange, piercing, type HitDetail } from './hit';
import { pathTo, pickCell, turnTo } from './move';
import { clearAct, mem, setAct, weaponOf, type UnitMemo } from './state';

// Réglages techniques, sans effet sur l'équilibrage.
const AIM_TOLERANCE = 0.3;
/** Pause après une rafale, en intervalles (voir `WeaponData.fireInterval`). */
export const BURST_PAUSE = 4;
/** Écart latéral d'une balle perdue à hauteur de la cible, en mètres. */
const MISS_MIN = 0.4;
const MISS_MAX = 1.2;
const RAY_STEP = 0.4;
/** On tire penché : l'obstacle contre lequel on est ne compte pas. */
const RAY_START = 1.5;
const FIRE_STEPS = 10;

const PART_WEIGHTS: Record<BodyPart, number> = {
  jambe: COMBAT.bodyParts.jambe.weight, bras: COMBAT.bodyParts.bras.weight, torse: COMBAT.bodyParts.torse.weight,
};

function damageOf(u: Unit, w: WeaponData, target: Unit, part: BodyPart): number {
  let d = w.damage * COMBAT.bodyParts[part].damageMult * (1 + u.stats.mods.degats);
  if (w.melee) d *= 1 + COMBAT.melee.damagePerSkill * u.stats.skills.corps_a_corps;
  // L'armure vaut pour une cartouche entière : elle se partage entre les plombs.
  if (!piercing(u)) d -= target.stats.mods.armure / w.pellets;
  return Math.max(1, d);
}
function suppressionOf(u: Unit, w: WeaponData): number {
  return w.suppression * (1 + u.stats.mods.suppression)
    * (hasWeaponUnique(u, 'terreur') ? BONUSES.uniques.terreur.value : 1);
}

export function startReload(ctx: SimContext, u: Unit): void {
  const w = WEAPONS[u.weapon.id];
  const memo = mem(u);
  memo.reload = false;
  if (w.melee || memo.act !== null || u.weapon.ammo >= u.weapon.magSize || u.weapon.reserve <= 0) return;
  const duration = w.reloadTime / (1 + u.stats.mods.recharge);
  memo.burst = 0;
  setAct(u, 'recharge', duration);
  ctx.emit({ type: 'reload_started', unitId: u.id, weapon: u.weapon.id as WeaponId, pos: { ...u.pos }, duration });
}
export function stepReload(ctx: SimContext, u: Unit): void {
  const memo = mem(u);
  if (memo.reload) startReload(ctx, u);
  if (memo.act !== 'recharge') return;
  u.actionLeft -= ctx.dt;
  if (u.actionLeft > 0) return;
  clearAct(u);
  const n = Math.min(u.weapon.magSize - u.weapon.ammo, u.weapon.reserve);
  u.weapon.ammo += n;
  // Seule l'équipe compte ses chargeurs : un ennemi à sec n'apporterait rien au jeu.
  if (u.faction === 'equipe') u.weapon.reserve -= n;
  ctx.emit({ type: 'reload_finished', unitId: u.id, weapon: u.weapon.id as WeaponId, pos: { ...u.pos } });
}

/** Vise `at`, et rend vrai quand le coup peut partir. */
export function readyToFire(ctx: SimContext, u: Unit, at: Vec2): boolean {
  // Par la fenêtre, on tire de tous les côtés.
  if (u.vehicleId === null && turnTo(u, headingTo(u.pos, at), ctx.dt) > AIM_TOLERANCE) return false;
  if (u.cooldown > 0 || mem(u).act !== null) return false;
  if (!weaponOf(u).melee && u.weapon.ammo <= 0) {
    startReload(ctx, u);
    return false;
  }
  return true;
}

/** Attaque une cible à portée et en vue ; `h` vient d'être calculé. */
export function engage(ctx: SimContext, m: MissionState, u: Unit, t: Unit, h: HitDetail): void {
  u.targetId = t.id;
  if (!readyToFire(ctx, u, t.pos)) return;
  if (weaponOf(u).melee) swing(ctx, m, u, t, h);
  else shoot(ctx, m, u, t, t.pos, false, h);
}

function swing(ctx: SimContext, m: MissionState, u: Unit, t: Unit, h: HitDetail): void {
  const w = weaponOf(u);
  u.cooldown += w.fireInterval / (1 + u.stats.mods.cadence);
  mem(u).shotAt = ctx.state.time.now;
  const hit = ctx.rng.next() < h.chance;
  const part = hit ? ctx.rng.weighted(PART_WEIGHTS) : 'torse';
  let damage = hit ? damageOf(u, w, t, part) : 0;
  const car = vehicleById(ctx.state, t.vehicleId);
  if (hit && car && ctx.rng.chance(VEHICLES[car.model].protection)) {
    // La carrosserie prend le coup.
    ctx.emit({
      type: 'melee', attackerId: u.id, targetId: t.id, weapon: w === WEAPONS.poings ? 'poings' : u.weapon.id,
      pos: { ...u.pos }, targetPos: { ...t.pos }, hit: false, damage: 0,
    });
    damageVehicle(ctx, car, damage * TRAFFIC.damage.bulletMult, u.id);
    return;
  }
  if (hit && w === WEAPONS.couteau && inBack(u, t)) damage *= COMBAT.surprise.knifeBackMult;
  ctx.emit({
    type: 'melee', attackerId: u.id, targetId: t.id, weapon: w === WEAPONS.poings ? 'poings' : u.weapon.id,
    pos: { ...u.pos }, targetPos: { ...t.pos }, hit, damage,
  });
  suppressAround(ctx, m, u, t.pos.x, t.pos.z, suppressionOf(u, w), hit ? t.id : null);
  if (hit) {
    const bleeds = part === 'torse' && ctx.rng.chance(w.bleedChance);
    addWound(t, part, bleeds);
    if (bleeds) noteBleed(t, u);
    damageUnit(ctx, m, t, damage, part, u.id, COMBAT.stress.hitTaken + suppressionOf(u, w));
  }
}

/** L'attaquant est dans le dos de la cible. */
function inBack(u: Unit, t: Unit): boolean {
  return Math.abs(angleDelta(t.heading, headingTo(t.pos, u.pos))) >= Math.PI - (COMBAT.cover.flankAngleDeg * Math.PI) / 180;
}

interface Victim { unit: Unit; damage: number; part: BodyPart; parts: BodyPart[]; bleeds: number }

/**
 * Un coup de feu. `h.chance` est la probabilité que le coup touche `t`. Au fusil à pompe, un coup au but met un plomb
 * à coup sûr ; chacun des autres suit avec une probabilité qui baisse jusqu'à la portée maximale.
 */
export function shoot(
  ctx: SimContext, m: MissionState, u: Unit, t: Unit | null, at: Vec2, suppressive: boolean, h: HitDetail,
): void {
  const w = WEAPONS[u.weapon.id];
  const memo = mem(u);
  const { rng } = ctx;
  const interval = w.fireInterval / (1 + u.stats.mods.cadence);
  u.weapon.ammo--;
  memo.shotAt = ctx.state.time.now;
  if (++memo.burst >= w.burst) {
    memo.burst = 0;
    u.cooldown += w.burst > 1 ? interval * BURST_PAUSE : interval;
  } else u.cooldown += interval;

  const aim = { x: at.x, z: at.z };
  const roll = rng.next();
  const hit = t !== null && roll < h.chance;
  const blocked = t !== null && !hit && roll < h.open;
  const spread = Math.max(0, 1 - h.distance / maxRange(u));
  const impacts: ShotImpact[] = [];
  const victims: Victim[] = [];
  const car = t ? vehicleById(ctx.state, t.vehicleId) : null;
  /** Carrosseries touchées par ce coup. */
  const dents: { vehicle: Vehicle; damage: number }[] = [];
  for (let i = 0; i < w.pellets; i++) {
    if (t && hit && (i === 0 || rng.chance(spread))) {
      impacts.push(strike(ctx, u, w, t, { ...t.pos }, victims));
    } else if (blocked) {
      const k = h.distance > 0 ? Math.max(0, 1 - 0.6 / h.distance) : 0;
      const jitter = () => rng.range(-0.2, 0.2);
      impacts.push({
        to: { x: u.pos.x + (at.x - u.pos.x) * k + jitter(), z: u.pos.z + (at.z - u.pos.z) * k + jitter() },
        surface: h.guard, unitId: null, part: null, damage: 0,
      });
      if (car && h.guard === 'vehicule') dents.push({ vehicle: car, damage: w.damage });
    } else {
      impacts.push(stray(ctx, m, u, w, t, at, victims, dents));
    }
  }
  ctx.emit({
    type: 'shot', shooterId: u.id, faction: u.faction, targetId: t ? t.id : null, weapon: u.weapon.id as WeaponId,
    from: { ...u.pos }, aim, hit, suppressive, impacts,
    noise: w.noise * Math.max(0, 1 + u.stats.mods.bruit)
      * (hasWeaponUnique(u, 'fantome') ? BONUSES.uniques.fantome.value : 1),
  });
  // Bien abrité, on a moins peur des balles visées. Un tir de suppression garde tout son effet : c'est son rôle.
  const fear = suppressionOf(u, w)
    * (suppressive ? COMBAT.stress.firingMult : t && h.open > 0 ? h.chance / h.open : 1);
  const flankedId = t && h.flanked ? t.id : null;
  suppressAround(ctx, m, u, aim.x, aim.z, fear, hit && t ? t.id : null, flankedId);
  for (const v of new Set(dents.map((d) => d.vehicle))) {
    damageVehicle(ctx, v, dents.reduce((sum, d) => sum + (d.vehicle === v ? d.damage : 0), 0) * TRAFFIC.damage.bulletMult, u.id);
  }
  // Un seul `unit_hit` par victime et par coup, plombs additionnés.
  for (const v of victims) {
    for (const part of v.parts) addWound(v.unit, part, false);
    for (let i = 0; i < v.bleeds; i++) {
      v.unit.bleeding = Math.min(COMBAT.wounds.bleedMax, v.unit.bleeding + COMBAT.wounds.bleedPerWound);
    }
    if (v.bleeds) noteBleed(v.unit, u);
    damageUnit(ctx, m, v.unit, v.damage, v.part, u.id,
      COMBAT.stress.hitTaken * (v.unit.id === flankedId ? COMBAT.stress.flankedMult : 1));
  }
}

function strike(ctx: SimContext, u: Unit, w: WeaponData, t: Unit, to: Vec2, victims: Victim[]): ShotImpact {
  const part = ctx.rng.weighted(PART_WEIGHTS);
  const damage = damageOf(u, w, t, part);
  const bleeds = part === 'torse' && ctx.rng.chance(w.bleedChance) ? 1 : 0;
  const v = victims.find((x) => x.unit === t);
  if (v) {
    v.damage += damage;
    v.bleeds += bleeds;
    if (!v.parts.includes(part)) v.parts.push(part);
  } else victims.push({ unit: t, damage, part, parts: [part], bleeds });
  return { to, surface: 'corps', unitId: t.id, part, damage };
}

/** Le sol de l'étage où il est : ce qu'il lance y reste. Dans la rue, le point seul. */
const onFloor = (x: number, z: number, level: number | undefined): Vec2 => (level === undefined ? { x, z } : { x, z, level });

function blocksShot({ state, map }: SimContext, m: MissionState, from: Vec2, x: number, z: number): boolean {
  if (isUpstairs(from)) return stopsShot(state, map, toCell({ x, z, level: from.level }));
  const cx = Math.floor(x);
  const cz = Math.floor(z);
  if (state.homes.active?.enteredBy) return stopsShot(state, map, { cx, cz });
  const kind = cellAt(map, cx, cz);
  if (kind === 'haute' || kind === 'mur') return true;
  for (const p of m.props) {
    const r = p.rect;
    if (p.kind === 'haute' && cx >= r.cx && cx < r.cx + r.w && cz >= r.cz && cz < r.cz + r.d) return true;
  }
  return false;
}

/** Balle perdue : file à côté de la cible, s'arrête sur un mur ou sur quelqu'un d'autre (jamais un allié du tireur). */
function stray(
  ctx: SimContext, m: MissionState, u: Unit, w: WeaponData, t: Unit | null, at: Vec2, victims: Victim[],
  dents: { vehicle: Vehicle; damage: number }[],
): ShotImpact {
  const { rng } = ctx;
  const aimDist = Math.max(1, Math.hypot(at.x - u.pos.x, at.z - u.pos.z));
  const off = rng.range(MISS_MIN, MISS_MAX) * (rng.chance(0.5) ? 1 : -1);
  const heading = headingTo(u.pos, at) + Math.atan2(off, aimDist);
  const sx = Math.sin(heading);
  const sz = Math.cos(heading);
  const range = maxRange(u);
  let end = range;
  let wall = false;
  for (let d = RAY_START; d < range; d += RAY_STEP) {
    if (blocksShot(ctx, m, u.pos, u.pos.x + sx * d, u.pos.z + sz * d)) { end = d; wall = true; break; }
  }
  let struck: Unit | null = null;
  const body = COMBAT.move.separation / 2;
  for (const o of m.units) {
    if (o === t || o.life !== 'actif' || o.crouched || o.faction === u.faction || o.vehicleId !== null || apart(o.pos, u.pos)) continue;
    const dx = o.pos.x - u.pos.x;
    const dz = o.pos.z - u.pos.z;
    const along = dx * sx + dz * sz;
    if (along <= 0 || along >= end || Math.abs(dx * sz - dz * sx) > body) continue;
    end = along;
    struck = o;
  }
  // En ville : une carrosserie arrête la balle, et un passant peut la prendre.
  let car: Vehicle | null = null;
  let walker: number | null = null;
  if (m.sortie) {
    for (const v of ctx.state.traffic.vehicles) {
      if (v.id === u.vehicleId || apart(v.pos, u.pos)) continue;
      const near = rayBox(v, u.pos, sx, sz);
      if (near > RAY_START && near < end) { end = near; car = v; struck = null; }
    }
    for (const o of walkersNear(ctx, u.pos, end)) {
      if (apart(o.pos, u.pos)) continue;
      const dx = o.pos.x - u.pos.x, dz = o.pos.z - u.pos.z, along = dx * sx + dz * sz;
      if (along <= 0 || along >= end || Math.abs(dx * sz - dz * sx) > body) continue;
      end = along;
      walker = o.id;
    }
    if (walker !== null) {
      car = null;
      struck = promote(ctx, walker, 'touche');
    }
  }
  const to = { x: u.pos.x + sx * end, z: u.pos.z + sz * end };
  if (car) {
    dents.push({ vehicle: car, damage: w.damage });
    return { to, surface: 'vehicule', unitId: null, part: null, damage: 0 };
  }
  if (struck) return strike(ctx, u, w, struck, to, victims);
  return { to, surface: wall ? 'mur' : 'sol', unitId: null, part: null, damage: 0 };
}

/** Distance où le rayon entre dans la carrosserie, ou l'infini. */
function rayBox(v: Vehicle, from: Vec2, sx: number, sz: number): number {
  const [w, , l] = ASSETS[v.model].size;
  const s = Math.sin(v.heading), c = Math.cos(v.heading), dx = from.x - v.pos.x, dz = from.z - v.pos.z;
  let near = 0, far = Infinity;
  for (const [p, d, half] of [[dx * s + dz * c, sx * s + sz * c, l / 2], [dx * c - dz * s, sx * c - sz * s, w / 2]]) {
    if (Math.abs(d) < 1e-9) {
      if (Math.abs(p) > half) return Infinity;
      continue;
    }
    const a = (-half - p) / d, b = (half - p) / d;
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
  }
  return near <= far ? near : Infinity;
}

// --- Lancer et feu ---------------------------------------------------------------

export const isThrowable = (id: AccessoryId | null): id is 'molotov' | 'fumigene' => id === 'molotov' || id === 'fumigene';

/** Fin du geste : la bouteille part, un peu à côté selon la distance. */
export function releaseThrow(ctx: SimContext, u: Unit, at: Vec2): void {
  const kind = u.accessory!;
  const data = GEAR.accessories[kind];
  const memo = mem(u);
  memo.flyKind = kind;
  const d = Math.hypot(at.x - u.pos.x, at.z - u.pos.z);
  const r = COMBAT.throw.scatterPerMeter * d * Math.sqrt(ctx.rng.next());
  const angle = ctx.rng.range(0, 2 * Math.PI);
  memo.flyX = at.x + Math.sin(angle) * r;
  memo.flyZ = at.z + Math.cos(angle) * r;
  delete memo.flyLevel;
  if (isUpstairs(u.pos)) {
    memo.flyLevel = u.pos.level;
    keepInside(ctx, u.pos, memo);
  }
  memo.flyAt = ctx.state.time.now + data.flightTime;
  u.accessoryUses--;
  // Une seule bouteille en l'air par homme.
  u.cooldown = Math.max(u.cooldown, data.flightTime);
  ctx.emit({
    type: 'thrown', unitId: u.id, accessory: kind, from: { ...u.pos },
    to: onFloor(memo.flyX, memo.flyZ, memo.flyLevel), flightTime: data.flightTime,
  });
}
/** Dans un étage, la bouteille s'arrête au premier mur : elle ne tombe ni chez le voisin, ni dans la rue. */
function keepInside({ state, map }: SimContext, from: Vec2, memo: UnitMemo): void {
  const dx = memo.flyX - from.x, dz = memo.flyZ - from.z, d = Math.hypot(dx, dz);
  for (let s = RAY_STEP; s < d + RAY_STEP; s += RAY_STEP) {
    const k = Math.min(1, s / d);
    if (!stopsShot(state, map, toCell(onFloor(from.x + dx * k, from.z + dz * k, from.level)))) continue;
    const back = Math.max(0, k - RAY_STEP / d);
    memo.flyX = from.x + dx * back;
    memo.flyZ = from.z + dz * back;
    return;
  }
}

export function stepFires(ctx: SimContext, m: MissionState): void {
  const data = GEAR.accessories.molotov;
  const now = ctx.state.time.now;
  // Parti dans l'escalier juste après son lancer : la bouteille tombe quand même, là d'où il l'a jetée.
  const { trips } = ctx.state.homes;
  for (const u of trips ? [...m.units, ...trips.map((t) => t.unit)] : m.units) {
    const memo = mem(u);
    if (memo.flyAt <= 0 || now < memo.flyAt) continue;
    memo.flyAt = 0;
    if (memo.flyKind === 'fumigene') {
      const { radius, duration } = GEAR.accessories.fumigene;
      const smoke = { id: newId(ctx.state), pos: onFloor(memo.flyX, memo.flyZ, memo.flyLevel), radius, timeLeft: duration };
      m.smokes.push(smoke);
      ctx.emit({ type: 'smoke_started', smokeId: smoke.id, pos: { ...smoke.pos }, radius, duration });
      continue;
    }
    const fire = {
      id: newId(ctx.state), pos: onFloor(memo.flyX, memo.flyZ, memo.flyLevel), radius: data.radius,
      timeLeft: data.duration, sourceId: u.id,
    };
    m.fires.push(fire);
    ctx.emit({ type: 'fire_started', fireId: fire.id, pos: { ...fire.pos }, radius: fire.radius, duration: data.duration });
  }
  for (let i = m.smokes.length - 1; i >= 0; i--) {
    const s = m.smokes[i];
    s.timeLeft -= ctx.dt;
    if (s.timeLeft > 0) continue;
    m.smokes.splice(i, 1);
    ctx.emit({ type: 'smoke_ended', smokeId: s.id, pos: { ...s.pos } });
  }
  for (let i = m.fires.length - 1; i >= 0; i--) {
    const f = m.fires[i];
    f.timeLeft -= ctx.dt;
    if (f.timeLeft <= 0) {
      m.fires.splice(i, 1);
      ctx.emit({ type: 'fire_ended', fireId: f.id, pos: { ...f.pos } });
      continue;
    }
    // Par demi-seconde : un événement lisible plutôt que vingt.
    if ((ctx.state.time.tick + f.id) % FIRE_STEPS) continue;
    const span = FIRE_STEPS * ctx.dt;
    for (const u of m.units) {
      if (u.life !== 'actif' || u.vehicleId !== null || !burns(f.pos, f.radius, u.pos)) continue;
      damageUnit(ctx, m, u, data.damagePerSecond * span, 'jambe', f.sourceId, COMBAT.stress.hitTaken * span);
      if (isStanding(u)) leaveFire(ctx, m, u);
    }
  }
}
function burns(center: Vec2, radius: number, p: Vec2): boolean {
  return Math.hypot(center.x - p.x, center.z - p.z) <= radius && !apart(center, p);
}
function isStanding(u: Unit): boolean {
  const act = mem(u).act;
  return u.life === 'actif' && !u.path.length && act !== 'soigne' && act !== 'fouille';
}
/** Personne ne reste dans les flammes sans rien faire, ordre ou pas. */
function leaveFire(ctx: SimContext, m: MissionState, u: Unit): void {
  const to = pickCell(ctx, m, u, u.pos, false, [], (c) => {
    const p = cellCenter(c);
    return m.fires.every((f) => !burns(f.pos, f.radius, p));
  });
  const path = to && pathTo(ctx, u.pos, to);
  if (!to || !path) return;
  u.order = { type: 'aller', to, run: true };
  u.path = path;
}

/** Hostile, debout : seule cible possible d'un tir. */
export function isTarget(u: Unit, t: Unit): boolean {
  return t.life === 'actif' && areHostile(u, t);
}
