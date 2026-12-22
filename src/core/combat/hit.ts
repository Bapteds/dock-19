/** Probabilité de toucher : une seule formule pour la simulation, l'IA et l'interface. */
import { BONUSES, COMBAT, WEAPONS } from '../../data';
import { clamp, distance, toCell } from '../query';
import type { CoverLevel, GameState, HitEstimate, MapDef, Unit } from '../types';
import { coverAgainst, coverAt, lineOfSight } from '../world';
import { isUnaware, mem, weaponOf } from './state';

export interface HitDetail extends HitEstimate {
  /** Probabilité sans la couverture : entre `chance` et `open`, c'est la couverture qui a arrêté la balle. */
  open: number;
}
export function newDetail(): HitDetail {
  return { chance: 0, distance: 0, cover: 'aucune', flanked: false, inRange: false, lineOfSight: false, open: 0 };
}

export function maxRange(u: Unit): number {
  const w = weaponOf(u);
  return w.melee ? w.rangeMax : w.rangeMax * (1 + u.stats.mods.portee);
}

/** Couverture qui compte : une couverture basse ne protège qu'accroupi. */
function effectiveCover(raw: CoverLevel, target: Unit): CoverLevel {
  return raw === 'basse' && COMBAT.cover.requiresCrouchForLow && !target.crouched ? 'aucune' : raw;
}

/** Remplit `out` sans allouer. Hors de portée ou sans vue, un tir est impossible : 0. */
export function computeHit(
  state: GameState, map: MapDef, shooter: Unit, target: Unit, suppressive: boolean, out: HitDetail,
): HitDetail {
  const H = COMBAT.hit;
  const w = weaponOf(shooter);
  const mods = shooter.stats.mods;
  out.distance = distance(shooter.pos, target.pos);
  out.inRange = out.distance <= maxRange(shooter);
  out.lineOfSight = lineOfSight(state, map, shooter.pos, target.pos);
  out.cover = 'aucune';
  out.flanked = false;

  let p = w.accuracy + mods.precision + H.stressMax * (shooter.stress / 100);
  if (shooter.wounds.bras > 0) p += H.armWound;

  if (w.melee) {
    const M = COMBAT.melee;
    p += M.base + M.perSkill * shooter.stats.skills.corps_a_corps
      + M.perEnemySkill * target.stats.skills.corps_a_corps;
    if (isUnaware(target)) p += M.surpriseBonus;
    // Hors d'atteinte, on donne la chance au contact : l'ordre `tirer` y conduit.
    out.chance = out.open = clamp(p, H.min, H.max);
    return out;
  }

  p += H.base + H.perSkill * shooter.stats.skills.tir;
  p -= H.falloffPerMeter * Math.max(0, out.distance - w.rangeBest * (1 + mods.portee));
  if (mem(shooter).moving) p += H.moving;
  if (mem(target).moving) p += H.targetMoving;
  if (target.crouched) p += H.targetCrouched;
  if (suppressive) p += H.suppressive;

  const cover = effectiveCover(coverAgainst(state, map, target.pos, shooter.pos), target);
  out.cover = cover;
  // Un homme qui court le long d'un mur n'est pas contourné : il faut qu'il se soit posté.
  if (cover === 'aucune' && !mem(target).moving) {
    out.flanked = effectiveCover(coverAt(state, map, toCell(target.pos)), target) !== 'aucune';
    if (out.flanked) p += H.flankedBonus;
  }
  if (!out.inRange || !out.lineOfSight) {
    out.chance = out.open = 0;
    return out;
  }
  let reduction = cover === 'aucune' ? 0 : COMBAT.cover[cover];
  if (piercing(shooter)) reduction *= 1 - BONUSES.uniques.perforant.value;
  out.open = clamp(p, H.min, H.max);
  out.chance = clamp(p * (1 - reduction), H.min, H.max);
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
export function estimateHit(state: GameState, map: MapDef, shooter: Unit, target: Unit): HitEstimate {
  const { chance, distance: d, cover, flanked, inRange, lineOfSight: los } =
    computeHit(state, map, shooter, target, false, newDetail());
  return { chance, distance: d, cover, flanked, inRange, lineOfSight: los };
}
