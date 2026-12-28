/** Dégâts, stress, saignement, mise à terre, mort, portage. */
import { BONUSES, COMBAT, PLAYER } from '../../data';
import { areHostile, clamp, distance, isChiefDown, toCell } from '../query';
import { PLAYER_ID, type BodyPart, type EntityId, type Faction, type MissionState, type SimContext, type Unit } from '../types';
import { isWalkable } from '../world';
import { apart } from '../world/deck';
import { clearAct, findPerson, findUnit, isComrade, mem } from './state';

export function addStress(ctx: SimContext, u: Unit, amount: number): void {
  if (u.life !== 'actif' || amount <= 0) return;
  const now = ctx.state.time.now;
  u.stress = clamp(u.stress + amount * Math.max(0, 1 + u.stats.mods.stress_gain), 0, 100);
  mem(u).dangerUntil = now + COMBAT.stress.calmDelay;
}

/** Balles qui passent près de `x, z` : tous les ennemis du tireur autour prennent peur, surtout `flankedId`, pris de côté. */
export function suppressAround(
  ctx: SimContext, m: MissionState, shooter: Unit, x: number, z: number, amount: number, skipId: EntityId | null,
  flankedId: EntityId | null = null,
): void {
  const now = ctx.state.time.now;
  for (const u of m.units) {
    if (u.life !== 'actif' || u.id === skipId || !areHostile(shooter, u) || apart(u.pos, shooter.pos)) continue;
    if (Math.hypot(u.pos.x - x, u.pos.z - z) > COMBAT.stress.nearMissRadius) continue;
    addStress(ctx, u, u.id === flankedId ? amount * COMBAT.stress.flankedMult : amount);
    const memo = mem(u);
    if (now >= memo.suppressedAt) {
      memo.suppressedAt = now + COMBAT.stress.calmDelay;
      ctx.emit({ type: 'unit_suppressed', unitId: u.id, pos: { ...u.pos }, stress: u.stress });
    }
  }
}

function stressAllies(ctx: SimContext, m: MissionState, fallen: Unit, amount: number): void {
  if (fallen.faction === 'civil') return;
  for (const u of m.units) {
    if (u !== fallen && u.faction === fallen.faction && distance(u.pos, fallen.pos) <= COMBAT.vision.range && !apart(u.pos, fallen.pos)) {
      addStress(ctx, u, amount);
    }
  }
}

export function addWound(u: Unit, part: BodyPart, bleeds: boolean): void {
  u.wounds[part]++;
  if (bleeds) u.bleeding = Math.min(COMBAT.wounds.bleedMax, u.bleeding + COMBAT.wounds.bleedPerWound);
}

/** Un civil saigne : le coupable de sa mort sera celui-là, même s'il a quitté la carte. */
export function noteBleed(v: Unit, shooter: Unit): void {
  if (v.faction === 'civil' && v.bleeding > 0) Object.assign(mem(v), { bledBy: shooter.id, bledSide: shooter.faction });
}

/**
 * `damage` est final : armure et partie du corps déjà comptées. `side` : camp du coupable quand il n'est pas une unité, comme
 * un civil au volant. Un civil n'accuse que son dernier agresseur, même inconnu, jamais le précédent.
 */
export function damageUnit(
  ctx: SimContext, m: MissionState, u: Unit, damage: number, part: BodyPart, attackerId: EntityId | null, stress: number,
  side: Faction | null = null,
): void {
  if (u.life !== 'actif') return;
  if (u.manId === PLAYER_ID) damage *= PLAYER.hands.damageTaken;
  u.hp = Math.max(0, u.hp - damage);
  if (u.faction === 'civil') Object.assign(mem(u), { lastHitBy: attackerId, lastHitSide: findPerson(ctx, m, attackerId)?.faction ?? side });
  else if (attackerId !== null) mem(u).lastHitBy = attackerId;
  ctx.emit({
    type: 'unit_hit', unitId: u.id, faction: u.faction, attackerId, pos: { ...u.pos }, part, damage, hpLeft: u.hp,
  });
  addStress(ctx, u, stress);
  if (u.hp <= 0) downUnit(ctx, m, u, damage);
}

/** Dégâts qui le mettent à terre à coup sûr, avantage du personnage compris. */
export function fellingDamage(u: Unit): number {
  return u.manId === PLAYER_ID ? (u.hp + 1) / PLAYER.hands.damageTaken : u.hp;
}

/** Un corps tombe en arrière : il s'étend derrière lui, sur cette longueur. */
const BODY = [0.5, 1, 1.5, 1.8], TURNS = [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.6, -1.6, 2, -2, 2.4, -2.4, 2.8, -2.8];
/** Contre un mur, il tombe du côté libre : sinon ses jambes ou sa tête dépassent dehors. */
function fallClear({ state, map }: SimContext, u: Unit): void {
  if (u.vehicleId !== null) return;
  const free = (h: number) => BODY.every((d) => isWalkable(state, map, toCell({ ...u.pos, x: u.pos.x - Math.sin(h) * d, z: u.pos.z - Math.cos(h) * d })));
  const turn = TURNS.find((t) => free(u.heading + t));
  if (turn) u.heading += turn;
}

export function downUnit(ctx: SimContext, m: MissionState, u: Unit, lastDamage: number): void {
  const memo = mem(u);
  if (!memo.increvableUsed && u.stats.uniques.includes('increvable')) {
    memo.increvableUsed = true;
    u.hp = BONUSES.uniques.increvable.value;
    u.bleeding = 0;
    return;
  }
  if (u.carrying !== null) dropCarried(ctx, m, u);
  fallClear(ctx, u);
  u.life = 'a_terre';
  u.action = 'a_terre';
  u.hp = 0;
  u.bleeding = 0;
  u.order = null;
  u.path.length = 0;
  u.targetId = null;
  u.crouched = false;
  u.cooldown = 0;
  clearAct(u);
  memo.reload = false;
  memo.moving = false;
  memo.panic = false;
  memo.burst = 0;
  u.stabilized = false;
  u.downTimeLeft = COMBAT.down.duration;
  ctx.emit({ type: 'unit_down', unitId: u.id, faction: u.faction, ...killerOf(ctx, m, u), pos: { ...u.pos } });
  // Un homme du joueur a toujours ses 60 secondes (GDD) ; les autres peuvent mourir sur le coup.
  if (u.faction !== 'equipe'
    && (lastDamage >= COMBAT.down.overkillDeathDamage || ctx.rng.chance(COMBAT.down.enemyDeathChance))) {
    killUnit(ctx, m, u);
  } else {
    stressAllies(ctx, m, u, COMBAT.stress.allyDown);
  }
}

/** Le camp noté au moment du coup pour un civil ; sinon celui qui se lit sur la carte. */
function killerOf(ctx: SimContext, m: MissionState, u: Unit): { killerId: EntityId | null; killerFaction: Faction | null } {
  const { lastHitBy, lastHitSide } = mem(u);
  return { killerId: lastHitBy, killerFaction: lastHitSide === undefined ? findPerson(ctx, m, lastHitBy)?.faction ?? null : lastHitSide };
}

function killUnit(ctx: SimContext, m: MissionState, u: Unit): void {
  if (u.carriedBy !== null) {
    const carrier = findUnit(m, u.carriedBy);
    if (carrier) dropCarried(ctx, m, carrier);
  }
  u.life = 'mort';
  u.action = 'mort';
  u.downTimeLeft = null;
  ctx.emit({ type: 'unit_died', unitId: u.id, faction: u.faction, ...killerOf(ctx, m, u), pos: { ...u.pos } });
  stressAllies(ctx, m, u, COMBAT.stress.allyDied);
}

/** Le corps est là où est celui qui le porte, à son étage. */
function follow(body: Unit, carrier: Unit): void {
  body.pos.x = carrier.pos.x;
  body.pos.z = carrier.pos.z;
  if (carrier.pos.level) body.pos.level = carrier.pos.level; else delete body.pos.level;
}

export function dropCarried(ctx: SimContext, m: MissionState, carrier: Unit): void {
  const body = findUnit(m, carrier.carrying);
  carrier.carrying = null;
  if (!body) return;
  body.carriedBy = null;
  follow(body, carrier);
  ctx.emit({ type: 'unit_dropped', unitId: body.id, carrierId: carrier.id, pos: { ...body.pos } });
}

/** Saignement et stress d'une unité debout. */
export function stepVitals(ctx: SimContext, m: MissionState, u: Unit, inCover: boolean): void {
  const S = COMBAT.stress;
  if (u.bleeding > 0) {
    u.hp -= u.bleeding * ctx.dt;
    if (u.hp <= 0) {
      const memo = mem(u);
      if (memo.bledBy !== undefined) Object.assign(memo, { lastHitBy: memo.bledBy, lastHitSide: memo.bledSide });
      downUnit(ctx, m, u, 0);
      if (u.life !== 'actif') return;
    }
  }
  if (u.stress > 0 && ctx.state.time.now >= mem(u).dangerUntil) {
    const rate = S.decayPerSecond * Math.max(0, 1 + u.stats.mods.stress_recup) * (inCover ? S.decayInCoverMult : 1);
    u.stress = Math.max(0, u.stress - rate * ctx.dt);
  }
}

/** Compte à rebours d'une unité à terre ; arrêté tant qu'on la porte. */
export function stepDown(ctx: SimContext, m: MissionState, u: Unit): void {
  if (isComrade(m, u)) mem(u).comrade = true;
  if (u.carriedBy !== null) {
    const carrier = findUnit(m, u.carriedBy);
    if (!carrier) { u.carriedBy = null; return; }
    follow(u, carrier);
    u.heading = carrier.heading;
    return;
  }
  // En voiture comme sur une épaule, le compte à rebours s'arrête.
  if (u.downTimeLeft === null || u.vehicleId !== null) return;
  // Le personnage est tombé : le compte à rebours de ses hommes attend. Il reprend s'il se relève.
  if (isComrade(m, u) && isChiefDown(ctx.state)) return;
  u.downTimeLeft -= ctx.dt;
  if (u.downTimeLeft <= 0) killUnit(ctx, m, u);
}
