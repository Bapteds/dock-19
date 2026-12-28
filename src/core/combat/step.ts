/** Un pas de combat : exécute les ordres, puis l'initiative, le feu, l'évitement et la vue. */
import { readFeuds } from '../ai/feud';
import { isPatient } from '../ai/warn';
import { AI, COMBAT, GEAR, TRAFFIC, WEAPONS } from '../../data';
import { distance, headingTo, toCell, vehicleById } from '../query';
import { PLAYER_ID, type EntityId, type MissionState, type SimContext, type Unit, type Vec2 } from '../types';
import { isDirect } from '../player/move';
import { execBoard } from '../traffic';
import { coverAt, lineOfSight } from '../world';
import { apart } from '../world/deck';
import { execCarry, execHeal, execSearch } from './aid';
import { engage, isTarget, isThrowable, readyToFire, releaseThrow, shoot, startReload, stepFires, stepReload } from './attack';
import { stepDirect } from './direct';
import { dropCarried, stepDown, stepVitals } from './health';
import { computeHit, maxRange, newDetail } from './hit';
import {
  aroundVehicles, chase, followPath, isSheltered, pathToExit, pathToShelter, REPATH_DELAY, separate, turnTo, type Gait,
} from './move';
import { clearAct, endOrder, failOrder, findUnit, interruptAct, isComrade, isQuiet, mem, outOfAmmo, setAct, weaponOf } from './state';

// Réglages techniques, sans effet sur l'équilibrage.
/** Un pas sur N : recherche de cible, posture, visibilité. Étalé selon l'identifiant. */
const THINK_STEPS = 4;
const SHOT_ANIM = 0.2;

const detail = newDetail();
const probe = newDetail();

function thinks(ctx: SimContext, u: Unit): boolean {
  return (ctx.state.time.tick + u.id) % THINK_STEPS === 0;
}

export function stepCombat(ctx: SimContext): void {
  const m = ctx.state.mission;
  if (!m) return;
  // Vue d'abord : une unité apparue ce pas-ci peut être visée tout de suite.
  stepVision(ctx, m);
  readBusy(ctx, m);
  for (let i = 0; i < m.units.length; i++) {
    const u = m.units[i];
    if (u.life === 'actif') stepUnit(ctx, m, u);
  }
  stepFires(ctx, m);
  separate(ctx, m);
  if (m.sortie) aroundVehicles(ctx, m);
  for (const u of m.units) if (u.life === 'a_terre') stepDown(ctx, m, u);
}

function stepVision(ctx: SimContext, m: MissionState): void {
  for (const u of m.units) {
    if (u.faction === 'equipe') { u.visible = true; continue; }
    // Un corps déjà vu reste affiché.
    if (u.life === 'parti' || (u.life !== 'actif' && u.visible) || !thinks(ctx, u)) continue;
    u.visible = false;
    for (const o of m.units) {
      // Le personnage à terre voit encore : ceux qui l'ont mis là ne s'effacent pas devant lui.
      if (o.faction === 'equipe' && (o.life === 'actif' || (o.manId === PLAYER_ID && o.life === 'a_terre')) && distance(o.pos, u.pos) <= COMBAT.vision.range
        && lineOfSight(ctx.state, ctx.map, o.pos, u.pos)) {
        u.visible = true;
        break;
      }
    }
  }
}

function stepUnit(ctx: SimContext, m: MissionState, u: Unit): void {
  const memo = mem(u);
  stepVitals(ctx, m, u, u.crouched && !memo.moving);
  if (u.life !== 'actif') return;
  // Le reste du pas compte pour le tir suivant : les cadences ne sont pas arrondies au pas.
  u.cooldown = u.cooldown > 0 ? u.cooldown - ctx.dt : 0;
  stepReload(ctx, u);
  if (u.order?.type !== 'tirer' && u.targetId !== null && !findTarget(m, u)) u.targetId = null;

  if (u.vehicleId !== null) {
    stepAboard(ctx, m, u);
    return;
  }

  if (isDirect(ctx.state, u)) {
    stepDirect(ctx, m, u);
    return;
  }
  const gait = stepPanic(ctx, m, u) ? 'course' : execute(ctx, m, u);
  if (u.life !== 'actif' || u.vehicleId !== null) return;
  const facing = u.targetId !== null && gait === 'marche' && u.path.length > 0;
  followPath(ctx, u, gait, facing);
  finishMove(u);
  posture(ctx, m, u, gait);
  animate(ctx, u, gait);
}

/** À bord : `traffic` conduit et fait descendre. Un passager tire par la fenêtre, le conducteur seulement si on le permet. */
function stepAboard(ctx: SimContext, m: MissionState, u: Unit): void {
  const memo = mem(u);
  u.crouched = false;
  memo.moving = false;
  const v = vehicleById(ctx.state, u.vehicleId);
  if (!v || (v.seats[0] === u.id && !TRAFFIC.driveBy.driverShoots) || weaponOf(u).melee) {
    u.targetId = null;
    memo.burst = 0;
    if (u.order?.type === 'tirer' || u.order?.type === 'supprimer') endOrder(u);
    return;
  }
  const o = u.order;
  if (o?.type === 'tirer') {
    const t = findUnit(m, o.targetId);
    if (!t || !isTarget(u, t)) { u.targetId = null; endOrder(u); return; }
    u.targetId = t.id;
    const h = computeHit(ctx.state, ctx.map, u, t, false, detail);
    const now = ctx.state.time.now;
    if (h.lineOfSight && h.inRange) { memo.seenAt = now; engage(ctx, m, u, t, h); }
    else if (now - memo.seenAt > COMBAT.suppress.duration) { u.targetId = null; failOrder(ctx, u, 'introuvable'); }
  } else if (o?.type === 'supprimer') {
    if (memo.suppressEnd > 0 || (distance(u.pos, o.at) <= maxRange(u) && lineOfSight(ctx.state, ctx.map, u.pos, o.at))) execSuppress(ctx, m, u, o.at);
    else failOrder(ctx, u, 'hors_de_portee');
  } else if (!o || o.type === 'attendre') freeFire(ctx, m, u);
}

/** Vers la portière, puis la serrure ou le conducteur, puis à bord. Le déroulé est dans `traffic`. */
function execMount(ctx: SimContext, m: MissionState, u: Unit, ref: number | string): Gait {
  const memo = mem(u);
  if (memo.act === 'monte') u.actionLeft -= ctx.dt;
  const next = execBoard(ctx, m, u, ref, memo.act === 'monte' ? u.actionLeft : null, (time) => {
    u.path.length = 0;
    setAct(u, 'monte', time);
  });
  if (next === 'attend') { u.path.length = 0; return 'arret'; }
  if (next === 'monte') { clearAct(u); u.order = null; u.path.length = 0; u.targetId = null; return 'arret'; }
  interruptAct(u);
  if ('fail' in next) { failOrder(ctx, u, next.fail); return 'arret'; }
  return chase(ctx, u, next.to) ? (isQuiet(m) ? 'marche' : 'course') : 'arret';
}

/** Arrivé : l'ordre de déplacement est rempli. `couvrir` reste, on tient la position. */
function finishMove(u: Unit): void {
  if (u.path.length || !u.order || mem(u).panic) return;
  if (u.order.type === 'aller' || (u.order.type === 'fuir' && u.faction === 'equipe')) endOrder(u);
}

function findTarget(m: MissionState, u: Unit): Unit | null {
  const t = findUnit(m, u.targetId);
  return t && isTarget(u, t) ? t : null;
}

/**
 * Trait `panique` : file vers un abri proche et y reste jusqu'à ce que le stress retombe, ou vers la sortie s'il n'y en
 * a aucun. Il refuse les ordres d'ici là. Sous un feu continu le stress ne baisse pas : la crise finit quand même,
 * après le temps qu'il aurait mis à se calmer au repos. Aux côtés du personnage, pas de crise sans ennemi tout proche, ni loin de lui.
 */
function stepPanic(ctx: SimContext, m: MissionState, u: Unit): boolean {
  const memo = mem(u);
  const S = COMBAT.stress;
  const now = ctx.state.time.now;
  const calm = S.panicThreshold / 2;
  if (!memo.panic) {
    if (u.stress < S.panicThreshold || u.faction !== 'equipe' || !u.stats.behaviors.includes('panique')) return false;
    // Une crise coupée court ne reprend pas avant l'heure où elle aurait fini.
    if (isComrade(m, u) && (now < memo.panicUntil || !mayHide(m, u))) return false;
    memo.panic = true;
    memo.panicUntil = now + (u.stress - calm) / S.decayPerSecond;
    memo.panicExit = false;
    memo.repathAt = 0;
    endOrder(u);
    u.targetId = null;
    memo.burst = 0;
    if (u.carrying !== null) dropCarried(ctx, m, u);
    ctx.emit({ type: 'unit_panicked', unitId: u.id, pos: { ...u.pos } });
  } else if (u.stress < calm || !(now < memo.panicUntil) || (isComrade(m, u) && !mayHide(m, u))) {
    memo.panic = false;
    u.stress = Math.min(u.stress, calm);
    u.path.length = 0;
    return false;
  }
  // En route vers un abri, il ne change pas d'avis ; vers la sortie, il saisit le premier qui se présente.
  if (now >= memo.repathAt && (!u.path.length || memo.panicExit)) {
    memo.repathAt = now + REPATH_DELAY;
    hide(ctx, m, u);
  }
  return true;
}

/**
 * V3. Aux côtés du personnage, on ne se terre que si un ennemi qui se bat est tout près, et lui aussi : s'il s'éloigne, on le
 * suit. Missions du menu et balades sans lui : inchangées.
 */
function mayHide(m: MissionState, u: Unit): boolean {
  const close = (o: Unit) => distance(o.pos, u.pos) <= COMBAT.stress.panicCoverRange && !apart(o.pos, u.pos);
  return m.units.some((o) => o.manId === PLAYER_ID && close(o)) && m.units.some((e) => isTarget(u, e) && e.ai?.mode === 'combat' && close(e));
}

function hide(ctx: SimContext, m: MissionState, u: Unit): void {
  const memo = mem(u);
  const threats: Vec2[] = [];
  for (const e of m.units) if (isTarget(u, e) && e.visible && !apart(e.pos, u.pos)) threats.push(e.pos);
  if (isSheltered(ctx, u, threats)) {
    if (memo.panicExit) u.path.length = 0;
    memo.panicExit = false;
    return;
  }
  const path = pathToShelter(ctx, m, u, threats, COMBAT.stress.panicCoverRange);
  if (path) {
    u.path = path;
    memo.panicExit = false;
  } else if (!memo.panicExit || !u.path.length) {
    u.path = pathToExit(ctx, m, u, []) ?? [];
    memo.panicExit = true;
  }
}

function execute(ctx: SimContext, m: MissionState, u: Unit): Gait {
  const o = u.order;
  switch (o?.type) {
    case 'aller':
      if (o.run || !u.path.length) return 'course';
      freeFire(ctx, m, u);
      return 'marche';
    case 'couvrir':
      if (u.path.length) return isQuiet(m) ? 'accroupi' : 'course';
      freeFire(ctx, m, u);
      return 'arret';
    case 'fuir':
      return 'course';
    case 'tirer':
      return execAttack(ctx, m, u, o.targetId);
    case 'supprimer':
      return execSuppress(ctx, m, u, o.at);
    case 'lancer':
      return execThrow(ctx, m, u, o.at);
    case 'soigner':
      return execHeal(ctx, m, u, o.targetId);
    case 'porter':
      return execCarry(ctx, m, u, o.targetId);
    case 'ramasser':
      return execSearch(ctx, m, u, o);
    case 'monter':
      return execMount(ctx, m, u, o.vehicle);
    case 'descendre':
    case 'conduire':
      endOrder(u);
      return 'arret';
    default:
      // Son ordre lui a été retiré en plein geste, en prenant l'escalier par exemple : il a de nouveau les mains libres.
      if (!o) interruptAct(u);
      freeFire(ctx, m, u);
      return 'arret';
  }
}

function advance(ctx: SimContext, m: MissionState, u: Unit, to: Vec2): Gait {
  return chase(ctx, u, to) ? (isQuiet(m) ? 'marche' : 'course') : 'arret';
}

function execAttack(ctx: SimContext, m: MissionState, u: Unit, targetId: number): Gait {
  const t = findUnit(m, targetId);
  if (!t || !isTarget(u, t)) {
    u.targetId = null;
    mem(u).burst = 0;
    endOrder(u);
    return 'arret';
  }
  if (outOfAmmo(u)) {
    ctx.emit({ type: 'dry_fire', unitId: u.id, pos: { ...u.pos } });
    failOrder(ctx, u, 'plus_de_munitions');
    return 'arret';
  }
  u.targetId = t.id;
  const now = ctx.state.time.now;
  const memo = mem(u);
  const h = computeHit(ctx.state, ctx.map, u, t, false, detail);
  if (h.lineOfSight || (u.faction === 'equipe' && t.visible)) memo.seenAt = now;
  else if (now - memo.seenAt > COMBAT.suppress.duration) {
    u.targetId = null;
    failOrder(ctx, u, 'introuvable');
    return 'arret';
  }
  if (!h.inRange || !h.lineOfSight) return advance(ctx, m, u, t.pos);
  u.path.length = 0;
  engage(ctx, m, u, t, h);
  return 'arret';
}

function execSuppress(ctx: SimContext, m: MissionState, u: Unit, at: Vec2): Gait {
  const memo = mem(u);
  const now = ctx.state.time.now;
  if (memo.suppressEnd > 0 && now >= memo.suppressEnd) {
    memo.burst = 0;
    endOrder(u);
    return 'arret';
  }
  if (outOfAmmo(u)) {
    ctx.emit({ type: 'dry_fire', unitId: u.id, pos: { ...u.pos } });
    failOrder(ctx, u, 'plus_de_munitions');
    return 'arret';
  }
  const d = distance(u.pos, at);
  if (memo.suppressEnd === 0 && (d > maxRange(u) || !lineOfSight(ctx.state, ctx.map, u.pos, at))) {
    return advance(ctx, m, u, at);
  }
  u.path.length = 0;
  if (!readyToFire(ctx, u, at)) {
    // Recharger ne raccourcit pas le tir de suppression.
    if (memo.act === 'recharge' && memo.suppressEnd > 0) memo.suppressEnd += ctx.dt;
    return 'arret';
  }
  if (memo.suppressEnd === 0) memo.suppressEnd = now + COMBAT.suppress.duration;

  // Une balle vise un ennemi de la zone au hasard, ou la zone elle-même.
  const R = COMBAT.suppress.radius;
  let count = 0;
  let target: Unit | null = null;
  for (const t of m.units) {
    if (isTarget(u, t) && distance(t.pos, at) <= R && !apart(t.pos, u.pos) && ctx.rng.int(0, count++) === 0) target = t;
  }
  if (target) {
    computeHit(ctx.state, ctx.map, u, target, true, detail);
    if (detail.chance > 0) {
      shoot(ctx, m, u, target, target.pos, true, detail);
      return 'arret';
    }
  }
  const r = R * Math.sqrt(ctx.rng.next());
  const a = ctx.rng.range(0, 2 * Math.PI);
  detail.distance = d;
  detail.chance = detail.open = 0;
  detail.flanked = false;
  shoot(ctx, m, u, null, { x: at.x + Math.sin(a) * r, z: at.z + Math.cos(a) * r }, true, detail);
  return 'arret';
}

function execThrow(ctx: SimContext, m: MissionState, u: Unit, at: Vec2): Gait {
  const memo = mem(u);
  if (memo.act === 'lance') {
    turnTo(u, headingTo(u.pos, at), ctx.dt);
    u.actionLeft -= ctx.dt;
    if (u.actionLeft <= 0) {
      releaseThrow(ctx, u, at);
      endOrder(u);
    }
    return 'arret';
  }
  if (!isThrowable(u.accessory)) { failOrder(ctx, u, 'objet_incompatible'); return 'arret'; }
  if (distance(u.pos, at) > GEAR.accessories[u.accessory].throwRange || !lineOfSight(ctx.state, ctx.map, u.pos, at)) {
    return advance(ctx, m, u, at);
  }
  u.path.length = 0;
  turnTo(u, headingTo(u.pos, at), ctx.dt);
  // Une bouteille est peut-être encore en l'air.
  if (memo.flyAt === 0) setAct(u, 'lance', COMBAT.throw.windup);
  return 'arret';
}

/**
 * Initiative : tire sur place, ne poursuit jamais.
 * Équipe : pas de premier coup de feu tant que personne n'est repéré, sauf trait `tir_spontane`.
 * En balade, alerte ou pas : seulement sur qui se bat déjà. C'est au joueur de lancer les hostilités.
 * En ville, jamais sur un garde qui laisse encore une chance de partir.
 * IA : seulement en mode combat, c'est elle qui décide de l'alerte.
 */
/** Occupés par une bagarre qui n'est pas celle de l'équipe. Recalculé à chaque pas depuis l'état. */
let busy: ReadonlySet<EntityId> = new Set();
function readBusy(ctx: SimContext, m: MissionState): void {
  const set = new Set<EntityId>();
  busy = set;
  if (!m.sortie) return;
  const { now } = ctx.state.time;
  const provoked = (u: Unit) => now - (typeof u.ai?.memo.equipeA === 'number' ? u.ai.memo.equipeA : -Infinity) < AI.police.loseTrackAfter;
  for (const [id, feud] of readFeuds(ctx, new Map(m.units.map((u) => [u.id, u])))) {
    const u = findUnit(m, id);
    if (u?.ai && !feud.bully && !provoked(u) && !(m.streetId === u.ai.streetId && (m.kind === 'prise' || m.kind === 'defense'))) set.add(id);
  }
  for (const u of m.units) if (u.faction === 'police' && u.ai?.memo.descente === true && ctx.state.police.level === 0 && !provoked(u)) set.add(u.id);
}
/** L'un se bat ailleurs et l'autre est de l'équipe : pas de tir de lui-même, sauf pour répondre à qui le vise. */
function leavesAlone(m: MissionState, u: Unit, t: Unit): boolean {
  if (u.faction === 'equipe') return busy.has(t.id) && !(t.targetId !== null && findUnit(m, t.targetId)?.faction === 'equipe');
  return t.faction === 'equipe' && busy.has(u.id);
}

function mayFire(ctx: SimContext, m: MissionState, u: Unit, t: Unit): boolean {
  if (leavesAlone(m, u, t)) return false;
  if (u.faction !== 'equipe') return u.ai === null || u.ai.mode === 'combat';
  if (!t.visible || isPatient(ctx, m, t)) return false;
  const eager = u.stats.behaviors.includes('tir_spontane');
  const fighting = t.ai?.mode === 'combat';
  if (m.kind === 'sortie') return fighting && (eager || u.fireMode === 'libre');
  return eager || (u.fireMode === 'libre' && (!isQuiet(m) || fighting));
}

function freeFire(ctx: SimContext, m: MissionState, u: Unit): void {
  const memo = mem(u);
  if (u.carrying !== null || u.faction === 'civil') { u.targetId = null; return; }
  // Une rafale commencée finit sur la même cible.
  if (thinks(ctx, u) && memo.burst === 0) u.targetId = acquire(ctx, m, u);
  const t = findTarget(m, u);
  if (!t || !mayFire(ctx, m, u, t)) {
    u.targetId = null;
    memo.burst = 0;
    calmReload(ctx, u);
    return;
  }
  const h = computeHit(ctx.state, ctx.map, u, t, false, detail);
  if (!h.inRange || !h.lineOfSight) {
    u.targetId = null;
    memo.burst = 0;
    return;
  }
  engage(ctx, m, u, t, h);
}

/** Meilleure chance de toucher ; à égalité, la plus proche. Ne gaspille pas une balle au minimum de chance. */
function acquire(ctx: SimContext, m: MissionState, u: Unit): number | null {
  let best: number | null = null;
  let bestChance: number = COMBAT.hit.min;
  let bestDistance = Infinity;
  const range = maxRange(u);
  for (const t of m.units) {
    if (!isTarget(u, t) || distance(u.pos, t.pos) > range || !mayFire(ctx, m, u, t)) continue;
    const h = computeHit(ctx.state, ctx.map, u, t, false, probe, bestChance);
    if (!h.lineOfSight || h.chance < bestChance || h.chance <= COMBAT.hit.min) continue;
    if (h.chance === bestChance && h.distance >= bestDistance) continue;
    best = t.id;
    bestChance = h.chance;
    bestDistance = h.distance;
  }
  return best;
}

/** Plus de menace : on recharge un chargeur à moitié vide. Vide, on n'attend pas le calme. */
function calmReload(ctx: SimContext, u: Unit): void {
  if (WEAPONS[u.weapon.id].melee || (u.weapon.ammo > 0 && ctx.state.time.now < mem(u).dangerUntil)) return;
  if (u.weapon.ammo * 2 < u.weapon.magSize) startReload(ctx, u);
}

function posture(ctx: SimContext, m: MissionState, u: Unit, gait: Gait): void {
  if (mem(u).moving) {
    u.crouched = gait === 'accroupi';
    return;
  }
  if (u.order?.type === 'couvrir' || mem(u).panic) { u.crouched = true; return; }
  if (!thinks(ctx, u)) return;
  if (u.ai?.mode === 'panique') { u.crouched = true; return; }
  // Sous la menace, un homme arrêté contre une couverture s'y accroupit de lui-même.
  const threat = u.targetId !== null || ctx.state.time.now < mem(u).dangerUntil;
  u.crouched = threat && u.carrying === null && !weaponOf(u).melee
    && coverAt(ctx.state, ctx.map, toCell(u.pos)) !== 'aucune';
}

function animate(ctx: SimContext, u: Unit, gait: Gait): void {
  const memo = mem(u);
  if (memo.panic) u.action = 'panique';
  else if (memo.act === 'soigne') u.action = 'soigne';
  else if (memo.act === 'fouille' || memo.act === 'monte') u.action = 'fouille';
  else if (memo.act === 'lance') u.action = 'lance';
  else if (memo.act === 'recharge') u.action = 'recharge';
  else if (u.carrying !== null) u.action = 'porte';
  else if (memo.moving) u.action = gait === 'course' ? 'course' : 'marche';
  else if (memo.shotAt >= 0 && ctx.state.time.now - memo.shotAt < SHOT_ANIM) {
    u.action = weaponOf(u).melee ? 'frappe' : 'tire';
  } else if (u.targetId !== null || u.order?.type === 'supprimer') u.action = 'vise';
  else if (u.ai?.mode === 'panique') u.action = 'panique';
  else u.action = 'repos';
}
