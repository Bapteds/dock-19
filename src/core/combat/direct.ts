/**
 * Attaque du personnage sous contrôle direct. Propriétaire : dev-joueur (seul fichier de ce dossier qui est à lui).
 * `step.ts` l'appelle à la place des ordres quand `isDirect` est vrai, après blessures, temps de tir et recharge.
 * La place et le regard sont déjà posés par `stepPlayer`. Mêmes règles que les autres : `computeHit`, `readyToFire`, `shoot`.
 *
 * `player.memo.appui` : instant du dernier appui sur le bouton d'attaque, null quand il a servi.
 */
import { COMBAT, PLAYER, WEAPONS } from '../../data';
import { promote } from '../crowd';
import { angleDelta, distance, headingTo } from '../query';
import type { EntityId, GameState, HitEstimate, MapDef, MissionState, SimContext, Unit, Vec2 } from '../types';
import { isPhoneOut } from '../phone/read';
import { dropBody } from '../player/body';
import { intentOf, isHeld } from '../player/move';
import { lineOfSight } from '../world';
import { engage, isTarget, readyToFire, releaseThrow, shoot, startReload } from './attack';
import { dropCarried } from './health';
import { computeHit, maxRange, newDetail, type HitDetail } from './hit';
import { turnTo } from './move';
import { clearAct, mem, outOfAmmo, weaponOf } from './state';

// Réglages techniques, sans effet sur l'équilibrage.
/** Un appui bref juste avant que l'arme soit prête compte encore, en secondes. Bouton tenu : il compte jusqu'au tir. */
const PRESS_MEMORY = 0.3;
const SHOT_ANIM = 0.2;
/** Un coup de mêlée se lit moins vite qu'un tir. */
const SWING_ANIM = 0.35;

const detail = newDetail();

export interface DirectAim {
  /** Ce que toucherait un coup parti maintenant. null : rien, le coup part vers `at`. */
  target: Unit | null;
  /** Passant léger sous le curseur, quand il n'y a pas de cible. */
  walkerId: EntityId | null;
  at: Vec2;
  /** Chance réelle, celle du tir. null sans cible. */
  hit: HitEstimate | null;
}

/** Un tir pressé, 1 une fois l'arme remise en ligne. Voir `PLAYER.quickShot`. */
export function steadiness(state: GameState, unit: Unit): number {
  const w = weaponOf(unit), { shotAt } = mem(unit);
  if (w.melee || w.burst > 1 || unit.cooldown <= 0 || shotAt < 0) return 1;
  return Math.min(1, ((state.time.now - shotAt) * (1 + unit.stats.mods.cadence)) / w.fireInterval);
}
function measured(state: GameState, map: MapDef, unit: Unit, t: Unit, hit: HitDetail): HitDetail {
  const h = computeHit(state, map, unit, t, false, hit), k = steadiness(state, unit);
  h.chance *= k;
  h.open *= k;
  return h;
}

/**
 * Cible du personnage : un ennemi en vue et à portée, dans l'écart de `PLAYER.aimAssist`, le plus proche du curseur ;
 * sinon la personne sur laquelle est le curseur. Mêlée : devant lui, à longueur de bras. Pure, sans tirage.
 */
export function directAim(state: GameState, map: MapDef, unit: Unit, hit: HitDetail = newDetail()): DirectAim {
  const { aim } = state.player.intent;
  const range = maxRange(unit), { melee } = weaponOf(unit);
  const gap = aim ? distance(unit.pos, aim) : 0;
  const heading = aim && gap > 0.2 ? headingTo(unit.pos, aim) : unit.heading;
  const reach = aim && gap > 0.2 ? gap : range;
  const cursor = { x: unit.pos.x + Math.sin(heading) * reach, z: unit.pos.z + Math.cos(heading) * reach };
  const within = ((melee ? COMBAT.shield.angleDeg : PLAYER.aimAssist.angleDeg) * Math.PI) / 180;
  const body = COMBAT.move.separation;
  /** Hors de l'écart, à couvert des regards ou trop loin : null. */
  const measure = (t: Unit): number | null => {
    const d = distance(unit.pos, t.pos), off = distance(t.pos, cursor);
    if (d > range || t === unit) return null;
    const inside = Math.abs(angleDelta(heading, headingTo(unit.pos, t.pos))) <= within;
    if (isTarget(unit, t)) return inside || (!melee && off <= PLAYER.aimAssist.range) ? off : null;
    // Un civil n'est jamais pris par erreur : il faut le viser, lui.
    return t.faction === 'civil' && t.life === 'actif' && off <= body && (!melee || inside) ? off + range * 2 : null;
  };
  let target: Unit | null = null, best = Infinity;
  for (const t of state.mission?.units ?? []) {
    const score = measure(t);
    if (score === null || score >= best) continue;
    const h = computeHit(state, map, unit, t, false, detail);
    if (!h.inRange || !h.lineOfSight) continue;
    target = t;
    best = score;
  }
  if (target) {
    measured(state, map, unit, target, hit);
    return { target, walkerId: null, at: { ...target.pos }, hit };
  }
  let walkerId: EntityId | null = null, near = body;
  for (const w of state.crowd.walkers) {
    const off = distance(w.pos, cursor);
    if (off > near || distance(w.pos, unit.pos) > range || !lineOfSight(state, map, unit.pos, w.pos)) continue;
    walkerId = w.id;
    near = off;
  }
  // Le plus loin des deux : visée à ses pieds, une balle partirait de travers.
  const far = Math.min(range, Math.max(reach, weaponOf(unit).rangeBest));
  return {
    target: null, walkerId, hit: null,
    at: { x: unit.pos.x + Math.sin(heading) * far, z: unit.pos.z + Math.cos(heading) * far },
  };
}

export function stepDirect(ctx: SimContext, m: MissionState, unit: Unit): void {
  const { player, time } = ctx.state;
  const { velocity } = player, intent = intentOf(ctx.state);
  const memo = mem(unit);
  const pace = Math.hypot(velocity.x, velocity.z);
  memo.moving = pace > 0.05;
  // Un soin, une fouille ou une portière lâchés en route.
  if (memo.act === 'soigne' || memo.act === 'fouille' || memo.act === 'monte') clearAct(unit);
  stepThrow(ctx, unit);

  const w = weaponOf(unit);
  // Un clic pendant un coup lance toujours le suivant : les coups s'enchaînent.
  // Arrêté, rien ne part. Rendu, un nouveau clic a déjà mis fin à la reddition dans `stepPlayer`.
  // Téléphone en main : non plus.
  const pressed = !isHeld(player) && !isPhoneOut(ctx.state) && typeof player.memo.appui === 'number'
    && (intent.attack || time.now - player.memo.appui <= (w.melee ? Math.max(PRESS_MEMORY, w.fireInterval) : PRESS_MEMORY));
  if (!pressed) player.memo.appui = null;
  const attacking = pressed || (intent.attack && w.burst > 1);
  // Le doigt levé assez longtemps, la rafale repart de zéro ; plus tôt, cliquer vite contournerait la pause.
  if (!attacking && time.now - memo.shotAt > w.fireInterval * (w.burst + 1)) memo.burst = 0;

  if (attacking && unit.carrying !== null) dropCarried(ctx, m, unit);
  if (attacking && player.bodyId !== null) dropBody(ctx);
  if (attacking) attack(ctx, m, unit, pressed);
  // Chargeur vide : comme les autres, il n'attend pas le calme.
  if (!WEAPONS[unit.weapon.id].melee && unit.weapon.ammo <= 0 && unit.cooldown <= 0) startReload(ctx, unit);

  const recent = memo.shotAt >= 0 && time.now - memo.shotAt < (w.melee ? SWING_ANIM : SHOT_ANIM);
  // L'arme levée tient quelqu'un en respect. Sans viser ni tirer, il ne menace personne.
  if (intent.aiming && !recent) unit.targetId = directAim(ctx.state, ctx.map, unit, detail).target?.id ?? null;
  else if (!recent && !attacking) unit.targetId = null;

  if (memo.act === 'lance') unit.action = 'lance';
  else if (recent) unit.action = w.melee ? 'frappe' : 'tire';
  else if (memo.act === 'recharge') unit.action = 'recharge';
  else if (unit.carrying !== null || player.bodyId !== null) unit.action = 'porte';
  else if (memo.moving) unit.action = intent.run && !intent.crouch && !intent.aiming ? 'course' : 'marche';
  else unit.action = intent.aiming ? 'vise' : 'repos';
}

function attack(ctx: SimContext, m: MissionState, unit: Unit, pressed: boolean): void {
  const { player, time } = ctx.state;
  const memo = mem(unit);
  if (memo.act !== null) return;
  if (unit.cooldown > 0) {
    // Encore en train de sortir l'arme, ou trop tôt après le tir d'avant.
    const k = steadiness(ctx.state, unit);
    if (k >= 1 || k < PLAYER.quickShot || time.now < Number(player.memo.sortieA ?? 0)) return;
  }
  let shot = directAim(ctx.state, ctx.map, unit, detail);
  if (shot.walkerId !== null) {
    // Un passant visé devient une vraie personne, avec les mêmes règles que les autres.
    const person = promote(ctx, shot.walkerId, 'vise');
    if (person) {
      const h = measured(ctx.state, ctx.map, unit, person, detail);
      if (h.inRange && h.lineOfSight) shot = { target: person, walkerId: null, at: { ...person.pos }, hit: h };
    }
  }
  const { target, at } = shot;
  if (!target && outOfAmmo(unit)) {
    // Un clic à vide ; les poings ne servent que sur quelqu'un.
    if (pressed) ctx.emit({ type: 'dry_fire', unitId: unit.id, pos: { ...unit.pos } });
    player.memo.appui = null;
    return;
  }
  // Le coup part à l'appui : il se tourne d'un bloc, sans attendre.
  unit.heading = headingTo(unit.pos, at);
  unit.cooldown = Math.min(0, unit.cooldown);
  if (target) engage(ctx, m, unit, target, detail);
  else if (readyToFire(ctx, unit, at)) {
    unit.targetId = null;
    if (weaponOf(unit).melee) swingAtNothing(ctx, unit, at);
    else {
      detail.distance = distance(unit.pos, at);
      detail.chance = detail.open = 0;
      detail.flanked = false;
      shoot(ctx, m, unit, null, at, false, detail);
    }
  }
  if (memo.shotAt === time.now) player.memo.appui = null;
}

/** Un coup dans le vide : même temps qu'un vrai, sans cible ni alerte. */
function swingAtNothing(ctx: SimContext, unit: Unit, at: Vec2): void {
  const w = weaponOf(unit);
  unit.cooldown += w.fireInterval / (1 + unit.stats.mods.cadence);
  mem(unit).shotAt = ctx.state.time.now;
  ctx.emit({
    type: 'melee', attackerId: unit.id, targetId: null, weapon: w === WEAPONS.poings ? 'poings' : unit.weapon.id,
    pos: { ...unit.pos }, targetPos: { ...at }, hit: false, damage: 0,
  });
}

/** Lancer commencé par `player_accessory` : même geste que l'ordre `lancer`, mais sans s'arrêter de marcher. */
function stepThrow(ctx: SimContext, unit: Unit): void {
  const memo = mem(unit);
  if (memo.act !== 'lance') return;
  const at = { x: memo.reqX, z: memo.reqZ };
  turnTo(unit, headingTo(unit.pos, at), ctx.dt);
  unit.actionLeft -= ctx.dt;
  if (unit.actionLeft > 0) return;
  clearAct(unit);
  releaseThrow(ctx, unit, at);
}
