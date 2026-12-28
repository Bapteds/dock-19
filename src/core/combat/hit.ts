/** Probabilité de toucher : une seule formule pour la simulation, l'IA et l'interface. */
import { BONUSES, COMBAT, PLAYER, TRAFFIC, VEHICLES, WEAPONS } from '../../data';
import { angleDelta, clamp, distance, headingTo, toCell, vehicleById } from '../query';
import type { CoverLevel, GameState, HitEstimate, MapDef, Unit } from '../types';
import { isDirect } from '../player/move';
import { coverAgainst, coverAt, lineOfSight } from '../world';
import { apart } from '../world/deck';
import { isUnaware, mem, weaponOf } from './state';

export interface HitDetail extends HitEstimate {
  /** Probabilité sans la couverture : entre `chance` et `open`, c'est la couverture qui a arrêté la balle. */
  open: number;
  /** Ce qui arrête la balle dans cet écart. */
  guard: 'couverture' | 'vehicule' | 'bouclier';
}
export function newDetail(): HitDetail {
  return { chance: 0, distance: 0, cover: 'aucune', flanked: false, inRange: false, lineOfSight: false, open: 0, guard: 'couverture' };
}

export function maxRange(u: Unit): number {
  const w = weaponOf(u);
  return w.melee ? w.rangeMax : w.rangeMax * (1 + u.stats.mods.portee);
}

/** Couverture qui compte : une couverture basse ne protège qu'accroupi. */
function effectiveCover(raw: CoverLevel, target: Unit): CoverLevel {
  return raw === 'basse' && COMBAT.cover.requiresCrouchForLow && !target.crouched ? 'aucune' : raw;
}

/** Bouclier tenu vers ce tireur. Une arme longue occupe les deux mains. */
function shielded(target: Unit, shooter: Unit): boolean {
  return target.accessory === 'bouclier' && target.vehicleId === null && target.life === 'actif' && !WEAPONS[target.weapon.id].twoHanded
    && Math.abs(angleDelta(target.heading, headingTo(target.pos, shooter.pos))) <= (COMBAT.shield.angleDeg * Math.PI) / 180;
}

/**
 * Remplit `out` sans allouer. Hors de portée ou sans vue, un tir est impossible : 0. `floor` : sous cette chance, on ne
 * vérifie même pas la vue, qui coûte le plus cher.
 */
export function computeHit(
  state: GameState, map: MapDef, shooter: Unit, target: Unit, suppressive: boolean, out: HitDetail, floor = 0,
): HitDetail {
  const H = COMBAT.hit;
  const w = weaponOf(shooter);
  const mods = shooter.stats.mods;
  out.distance = distance(shooter.pos, target.pos);
  out.inRange = out.distance <= maxRange(shooter);
  out.lineOfSight = false;
  out.guard = 'couverture';
  out.cover = 'aucune';
  out.flanked = false;
  // Un étage au-dessus ou au-dessous : aucun coup ne passe un plancher.
  if (apart(shooter.pos, target.pos)) {
    out.inRange = false;
    out.chance = out.open = 0;
    return out;
  }

  const hands = isDirect(state, shooter) ? PLAYER.hands : null;
  const { intent } = state.player;
  let p = w.accuracy + mods.precision + H.stressMax * (shooter.stress / 100) * (hands?.stressMult ?? 1);
  if (hands) p += w.melee ? hands.melee : hands.hit + (intent.aiming ? hands.aiming : 0);
  if (shooter.wounds.bras > 0) p += H.armWound;

  if (w.melee) {
    const M = COMBAT.melee;
    p += M.base + M.perSkill * shooter.stats.skills.corps_a_corps
      + M.perEnemySkill * target.stats.skills.corps_a_corps;
    if (isUnaware(target)) p += M.surpriseBonus;
    // Hors d'atteinte, on donne la chance au contact : l'ordre `tirer` y conduit.
    out.chance = out.open = clamp(p, H.min, H.max);
    out.lineOfSight = lineOfSight(state, map, shooter.pos, target.pos);
    return out;
  }

  p += H.base + H.perSkill * shooter.stats.skills.tir;
  p -= H.falloffPerMeter * Math.max(0, out.distance - w.rangeBest * (1 + mods.portee));
  if (mem(shooter).moving) p += H.moving;
  if (mem(target).moving) p += H.targetMoving;
  if (mem(target).moving && intent.run && isDirect(state, target)) p -= PLAYER.hands.runDodge;
  if (target.crouched) p += H.targetCrouched;
  if (suppressive) p += H.suppressive;

  if (shooter.vehicleId !== null) {
    const D = TRAFFIC.driveBy;
    p += D.accuracy + D.movingPerSpeed * Math.abs(vehicleById(state, shooter.vehicleId)?.speed ?? 0) + (w.twoHanded ? D.twoHandedAccuracy : 0);
  }
  const car = vehicleById(state, target.vehicleId);
  const cover = car ? 'aucune' : effectiveCover(coverAgainst(state, map, target.pos, shooter.pos), target);
  out.cover = cover;
  // Un homme qui court le long d'un mur n'est pas contourné : il faut qu'il se soit posté.
  if (cover === 'aucune' && !car && !mem(target).moving) {
    out.flanked = effectiveCover(coverAt(state, map, toCell(target.pos)), target) !== 'aucune';
    if (out.flanked) p += H.flankedBonus;
  }
  let reduction = cover === 'aucune' ? 0 : COMBAT.cover[cover];
  if (car) {
    reduction = VEHICLES[car.model].protection;
    out.guard = 'vehicule';
  } else if (reduction < COMBAT.shield.stop && shielded(target, shooter)) {
    reduction = COMBAT.shield.stop;
    out.guard = 'bouclier';
  }
  if (hands && !car) reduction *= hands.coverMult;
  if (piercing(shooter)) reduction *= 1 - BONUSES.uniques.perforant.value;
  out.open = clamp(p, H.min, H.max);
  out.chance = clamp(p * (1 - reduction), H.min, H.max);
  // Hors de portée, la vue sert encore à celui qui s'approche de sa cible.
  if (floor === 0 || (out.inRange && out.chance >= floor)) out.lineOfSight = lineOfSight(state, map, shooter.pos, target.pos);
  if (!out.inRange || !out.lineOfSight) out.chance = out.open = 0;
  return out;
}

/** Les effets d'arme ne s'appliquent pas aux poings. */
export function hasWeaponUnique(u: Unit, id: 'perforant' | 'fantome' | 'terreur'): boolean {
  return u.stats.uniques.includes(id) && weaponOf(u) === WEAPONS[u.weapon.id];
}
export function piercing(u: Unit): boolean {
  return hasWeaponUnique(u, 'perforant');
}

/** Pure : utilisée par la simulation, par `ai` et par l'interface au survol. */
export function estimateHit(state: GameState, map: MapDef, shooter: Unit, target: Unit): HitEstimate & Pick<HitDetail, 'guard'> {
  const { chance, distance: d, cover, flanked, inRange, lineOfSight: los, guard } =
    computeHit(state, map, shooter, target, false, newDetail());
  return { chance, distance: d, cover, flanked, inRange, lineOfSight: los, guard };
}
