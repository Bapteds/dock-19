/** Tirs, balles perdues, mêlée, recharge, lancer, feu. */
import { BONUSES, COMBAT, GEAR, WEAPONS, type WeaponData } from '../../data';
import { areHostile, cellCenter, headingTo, newId } from '../query';
import type { BodyPart, MapDef, MissionState, ShotImpact, SimContext, Unit, Vec2, WeaponId } from '../types';
import { addWound, damageUnit, suppressAround } from './health';
import { hasWeaponUnique, maxRange, piercing, type HitDetail } from './hit';
import { pathTo, pickCell, turnTo } from './move';
import { clearAct, mem, setAct, weaponOf } from './state';

// Réglages techniques, sans effet sur l'équilibrage.
const AIM_TOLERANCE = 0.3;
/** Pause après une rafale, en intervalles (voir `WeaponData.fireInterval`). */
const BURST_PAUSE = 4;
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
  if (turnTo(u, headingTo(u.pos, at), ctx.dt) > AIM_TOLERANCE) return false;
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
  const damage = hit ? damageOf(u, w, t, part) : 0;
  ctx.emit({
    type: 'melee', attackerId: u.id, targetId: t.id, weapon: w === WEAPONS.poings ? 'poings' : u.weapon.id,
    pos: { ...u.pos }, targetPos: { ...t.pos }, hit, damage,
  });
  suppressAround(ctx, m, u, t.pos.x, t.pos.z, suppressionOf(u, w), hit ? t.id : null);
  if (hit) {
    addWound(t, part, part === 'torse' && ctx.rng.chance(w.bleedChance));
    damageUnit(ctx, m, t, damage, part, u.id, COMBAT.stress.hitTaken + suppressionOf(u, w));
  }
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
  for (let i = 0; i < w.pellets; i++) {
    if (t && hit && (i === 0 || rng.chance(spread))) {
      impacts.push(strike(ctx, u, w, t, { ...t.pos }, victims));
    } else if (blocked) {
      const k = h.distance > 0 ? Math.max(0, 1 - 0.6 / h.distance) : 0;
      const jitter = () => rng.range(-0.2, 0.2);
      impacts.push({
        to: { x: u.pos.x + (at.x - u.pos.x) * k + jitter(), z: u.pos.z + (at.z - u.pos.z) * k + jitter() },
        surface: 'couverture', unitId: null, part: null, damage: 0,
      });
    } else {
      impacts.push(stray(ctx, m, u, w, t, at, victims));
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
  // Un seul `unit_hit` par victime et par coup, plombs additionnés.
  for (const v of victims) {
    for (const part of v.parts) addWound(v.unit, part, false);
    for (let i = 0; i < v.bleeds; i++) {
      v.unit.bleeding = Math.min(COMBAT.wounds.bleedMax, v.unit.bleeding + COMBAT.wounds.bleedPerWound);
    }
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

function blocksShot(m: MissionState, map: MapDef, x: number, z: number): boolean {
  const cx = Math.floor(x);
  const cz = Math.floor(z);
  if (cx < 0 || cz < 0 || cx >= map.width || cz >= map.depth) return true;
  const kind = map.cells[cz * map.width + cx];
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
    if (blocksShot(m, ctx.map, u.pos.x + sx * d, u.pos.z + sz * d)) { end = d; wall = true; break; }
  }
  let struck: Unit | null = null;
  const body = COMBAT.move.separation / 2;
  for (const o of m.units) {
    if (o === t || o.life !== 'actif' || o.crouched || o.faction === u.faction) continue;
    const dx = o.pos.x - u.pos.x;
    const dz = o.pos.z - u.pos.z;
    const along = dx * sx + dz * sz;
    if (along <= 0 || along >= end || Math.abs(dx * sz - dz * sx) > body) continue;
    end = along;
    struck = o;
  }
  const to = { x: u.pos.x + sx * end, z: u.pos.z + sz * end };
  if (struck) return strike(ctx, u, w, struck, to, victims);
  return { to, surface: wall ? 'mur' : 'sol', unitId: null, part: null, damage: 0 };
}

// --- Lancer et feu ---------------------------------------------------------------

/** Fin du geste : la bouteille part, un peu à côté selon la distance. */
export function releaseThrow(ctx: SimContext, u: Unit, at: Vec2): void {
  const data = GEAR.accessories.molotov;
  const memo = mem(u);
  const d = Math.hypot(at.x - u.pos.x, at.z - u.pos.z);
  const r = COMBAT.throw.scatterPerMeter * d * Math.sqrt(ctx.rng.next());
  const angle = ctx.rng.range(0, 2 * Math.PI);
  memo.flyX = at.x + Math.sin(angle) * r;
  memo.flyZ = at.z + Math.cos(angle) * r;
  memo.flyAt = ctx.state.time.now + data.flightTime;
  u.accessoryUses--;
  // Une seule bouteille en l'air par homme.
  u.cooldown = Math.max(u.cooldown, data.flightTime);
  ctx.emit({
    type: 'thrown', unitId: u.id, accessory: 'molotov', from: { ...u.pos },
    to: { x: memo.flyX, z: memo.flyZ }, flightTime: data.flightTime,
  });
}

export function stepFires(ctx: SimContext, m: MissionState): void {
  const data = GEAR.accessories.molotov;
  const now = ctx.state.time.now;
  for (const u of m.units) {
    const memo = mem(u);
    if (memo.flyAt <= 0 || now < memo.flyAt) continue;
    memo.flyAt = 0;
    const fire = {
      id: newId(ctx.state), pos: { x: memo.flyX, z: memo.flyZ }, radius: data.radius,
      timeLeft: data.duration, sourceId: u.id,
    };
    m.fires.push(fire);
    ctx.emit({ type: 'fire_started', fireId: fire.id, pos: { ...fire.pos }, radius: fire.radius, duration: data.duration });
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
      if (u.life !== 'actif' || !burns(f.pos, f.radius, u.pos)) continue;
      damageUnit(ctx, m, u, data.damagePerSecond * span, 'jambe', f.sourceId, COMBAT.stress.hitTaken * span);
      if (isStanding(u)) leaveFire(ctx, m, u);
    }
  }
}
function burns(center: Vec2, radius: number, p: Vec2): boolean {
  return Math.hypot(center.x - p.x, center.z - p.z) <= radius;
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
