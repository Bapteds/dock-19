/** Soins, stabilisation, relèvement, portage, fouille. */
import { BONUSES, COMBAT, PLAYER } from '../../data';
import { cellCenter, distance, headingTo, isUpstairs } from '../query';
import { PLAYER_ID, type EntityId, type MissionState, type Order, type RejectReason, type SimContext, type Unit } from '../types';
import { apart } from '../world/deck';
import { chase, turnTo, type Gait } from './move';
import { clearAct, endOrder, failOrder, findUnit, interruptAct, isQuiet, mem, setAct } from './state';

export function hasKit(u: Unit): boolean {
  return u.accessory === 'trousse_soins' && u.accessoryUses > 0;
}

/**
 * Sans trousse : on stabilise, ou on panse un saignement. Avec : on rend de la vie, on efface les blessures
 * et on relève un homme à terre, une utilisation à chaque fois.
 * Le personnage du joueur, lui, se relève d'un seul geste, même sans trousse : sinon la sortie serait finie pour lui.
 * V3 : l'homme sorti avec lui aussi, une fois stabilisé et au calme, avec aussi peu de vie. Une trousse en rend plus.
 */
export function checkHeal(u: Unit, t: Unit | null): RejectReason | null {
  if (!t || (t.life !== 'actif' && t.life !== 'a_terre')) return 'introuvable';
  if (t.faction !== u.faction || t.carriedBy !== null || t.vehicleId !== null) return 'inutile';
  if (elsewhere(u, t)) return 'hors_de_portee';
  if (t.life === 'a_terre') return !t.stabilized || hasKit(u) || t.manId === PLAYER_ID || mem(t).comrade === true ? null : 'inutile';
  if (t.bleeding > 0) return null;
  const hurt = t.hp < t.stats.maxHp || t.wounds.jambe + t.wounds.bras + t.wounds.torse > 0;
  return hurt && hasKit(u) ? null : 'inutile';
}
export function checkCarry(u: Unit, t: Unit | null): RejectReason | null {
  if (!t || t.life !== 'a_terre') return 'introuvable';
  if (elsewhere(u, t)) return 'hors_de_portee';
  return t !== u && t.faction === u.faction && t.carriedBy === null && t.vehicleId === null && u.carrying === null ? null : 'inutile';
}

/** À un autre étage, ou l'un dans l'immeuble et l'autre dans la rue : il faut d'abord prendre l'escalier. */
const elsewhere = (u: Unit, t: Unit): boolean => (isUpstairs(u.pos) || isUpstairs(t.pos)) && apart(u.pos, t.pos);

function approach(ctx: SimContext, m: MissionState, u: Unit, t: Unit): Gait {
  interruptAct(u);
  return chase(ctx, u, t.pos) ? (isQuiet(m) ? 'marche' : 'course') : 'arret';
}

export function execHeal(ctx: SimContext, m: MissionState, u: Unit, targetId: EntityId): Gait {
  const H = COMBAT.heal;
  const t = findUnit(m, targetId);
  const reason = checkHeal(u, t);
  if (!t || reason) {
    failOrder(ctx, u, reason ?? 'introuvable');
    return 'arret';
  }
  if (distance(u.pos, t.pos) > H.range) return approach(ctx, m, u, t);
  u.path.length = 0;
  if (t !== u) turnTo(u, headingTo(u.pos, t.pos), ctx.dt);

  const memo = mem(u);
  const mods = u.stats.mods;
  const stabilizing = t.life === 'a_terre' && !t.stabilized && t.manId !== PLAYER_ID;
  const calm = ctx.state.time.now >= memo.dangerUntil;
  if (memo.act !== 'soigne') {
    if (t.life === 'a_terre' && t.stabilized && t.manId !== PLAYER_ID && !hasKit(u) && !calm) {
      failOrder(ctx, u, 'pas_au_calme');
      return 'arret';
    }
    const base = stabilizing ? H.stabilizeTime : H.healTime;
    const duration = base / ((1 + mods.soin) * (1 + H.skillSpeedPerLevel * u.stats.skills.debrouille));
    setAct(u, 'soigne', duration);
    ctx.emit({ type: 'heal_started', unitId: u.id, targetId: t.id, pos: { ...t.pos }, duration });
    return 'arret';
  }
  u.actionLeft -= ctx.dt;
  if (u.actionLeft > 0) return 'arret';
  clearAct(u);

  if (stabilizing) {
    t.stabilized = true;
    t.downTimeLeft = null;
    ctx.emit({ type: 'unit_stabilized', unitId: t.id, healerId: u.id, pos: { ...t.pos } });
    // Avec une trousse, ou au calme pour un compagnon de sortie, on enchaîne pour le remettre debout.
    if (!hasKit(u) && !(mem(t).comrade === true && calm)) endOrder(u);
    return 'arret';
  }
  const before = t.hp;
  const kit = hasKit(u);
  if (kit) u.accessoryUses--;
  t.bleeding = 0;
  if (t.life === 'a_terre') {
    const fraction = !kit ? PLAYER.hospital.raisedHp : u.stats.uniques.includes('miracle') ? BONUSES.uniques.miracle.value : COMBAT.down.revivedHpFraction;
    t.life = 'actif';
    t.stabilized = false;
    t.downTimeLeft = null;
    t.hp = t.stats.maxHp * fraction;
    t.action = 'repos';
    mem(t).dangerUntil = 0;
    ctx.emit({ type: 'unit_revived', unitId: t.id, pos: { ...t.pos } });
  } else {
    t.hp = Math.min(t.stats.maxHp, t.hp + H.healAmount * (1 + mods.soin) * (kit ? 1 : H.bareHandsMult));
    if (kit) t.wounds.jambe = t.wounds.bras = t.wounds.torse = 0;
  }
  ctx.emit({ type: 'unit_healed', unitId: t.id, healerId: u.id, pos: { ...t.pos }, amount: t.hp - before });
  endOrder(u);
  return 'arret';
}

export function execCarry(ctx: SimContext, m: MissionState, u: Unit, targetId: EntityId): Gait {
  const t = findUnit(m, targetId);
  const reason = checkCarry(u, t);
  if (!t || reason) {
    failOrder(ctx, u, reason ?? 'introuvable');
    return 'arret';
  }
  if (distance(u.pos, t.pos) > COMBAT.heal.range) return approach(ctx, m, u, t);
  u.carrying = t.id;
  t.carriedBy = u.id;
  ctx.emit({ type: 'unit_picked_up', unitId: t.id, carrierId: u.id, pos: { ...t.pos } });
  endOrder(u);
  return 'arret';
}

export function execSearch(ctx: SimContext, m: MissionState, u: Unit, order: Extract<Order, { type: 'ramasser' }>): Gait {
  let c = null;
  for (const x of m.containers) if (x.id === order.containerId) c = x;
  if (!c) {
    failOrder(ctx, u, 'introuvable');
    return 'arret';
  }
  if (c.opened || c.progress >= 1) {
    endOrder(u); // un autre l'a ouvert
    return 'arret';
  }
  const at = cellCenter(c.cell);
  if (apart(u.pos, at) || distance(u.pos, at) > COMBAT.interact.range) {
    interruptAct(u);
    // Chemin fixe, choisi avec l'ordre ; on ne le recalcule que s'il est épuisé.
    if (!u.path.length && !chase(ctx, u, at)) return 'arret';
    return isQuiet(m) ? 'marche' : 'course';
  }
  u.path.length = 0;
  turnTo(u, headingTo(u.pos, at), ctx.dt);
  const total = c.openTime / (1 + COMBAT.interact.skillSpeedPerLevel * u.stats.skills.debrouille);
  if (mem(u).act !== 'fouille') {
    setAct(u, 'fouille', total);
    ctx.emit({ type: 'search_started', unitId: u.id, containerId: c.id, pos: at });
  }
  c.progress = total > 0 ? Math.min(1, c.progress + ctx.dt / total) : 1;
  u.actionLeft = (1 - c.progress) * total;
  if (c.progress >= 1) {
    ctx.emit({ type: 'search_finished', unitId: u.id, containerId: c.id, pos: at });
    endOrder(u);
  }
  return 'arret';
}
