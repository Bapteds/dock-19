/**
 * La cible et ses gardes. Loin du joueur, il ne reste que l'heure et la routine. Près de lui, des unités `cible`, conduites d'ici.
 * Rien n'est bloqué par une unité disparue : elle revient, hors de vue, là où sa routine la place.
 */
import { AI, COMBAT, CONTRACTS } from '../../data';
import { distance, isActive, isChiefDown, rectCenter, streetAt, unitById, nearestStreet } from '../query';
import { TARGET_FACTS, type Contract, type MissionState, type SimContext, type Unit, type Vec2 } from '../types';
import { lineOfSight, roomFor, spawnEnemy } from '../world';
import { end } from './board';
import { MORE } from './config';
import {
  PERIOD, chief, dismiss, guardUnits, guardsWanted, hiddenNear, isHidden, num, placeOf, post, slotNow, stay, targetUnit, wayOf,
} from './common';
import { fight } from './fight';
import { chooseAddress } from './handover';
import { mourn } from './vengeance';

const { scene, observe } = MORE, SIGHT = COMBAT.vision.range;

/** Le travail est fait : il reste à rendre compte, avec un délai honnête pour le faire. */
export function finishJob(ctx: SimContext, c: Contract): void {
  c.memo.fait = c.memo.commence = true;
  delete c.memo.agitA;
  c.progress = 1;
  c.until = Math.max(c.until, ctx.state.time.now + MORE.act.reportGrace);
  chooseAddress(ctx, c);
  dismiss(ctx, c.unitIds);
  c.unitIds = [];
}

/** La cible ne se relèvera pas. Pour qui la voulait vivante, c'est un échec. */
export function targetDead(ctx: SimContext, c: Contract, byPlayer: boolean, pos: Vec2): void {
  if (c.memo.mort === true || c.status !== 'accepte') return;
  c.memo.mort = true;
  c.memo.suit = false;
  if (byPlayer) mourn(ctx, c, pos);
  // Mort de ses blessures, une fois le travail fait.
  if (c.memo.fait === true) return;
  // Ce qu'il gardait est toujours dans son bureau.
  if (c.goal === 'voler' || c.goal === 'enlever_preuve') { delete c.memo.agitA; return; }
  if (c.goal === 'eliminer') finishJob(ctx, c);
  else end(ctx, c, 'echoue', 0, byPlayer);
}

/** On l'attaque, ou on tire près de lui. Avec des gardes, plus question d'être discret. */
export function provoke(ctx: SimContext, c: Contract): void {
  c.memo.hostile = c.memo.commence = true;
  if (guardUnits(ctx.state, c).length && wayOf(c) !== 'frontale') c.memo.grille = true;
}

/** Plus de sortie : la ville continue sans lui. */
export function leaveScene(ctx: SimContext, c: Contract): void {
  if (c.memo.aTerre === true) targetDead(ctx, c, c.memo.parJoueur === true, slotNow(ctx.state, c).pos);
  c.unitIds = [];
  c.memo.hostile = c.memo.aTerre = false;
  delete c.memo.cible;
  letGo(c);
}
/** Il ne suit plus, ou l'on s'est interrompu : à recommencer. */
export function letGo(c: Contract): void {
  c.memo.suit = false;
  delete c.memo.agitA;
  if (c.memo.fait !== true) c.progress = 0;
}

export function stepTarget(ctx: SimContext, mission: MissionState, c: Contract): void {
  const { state } = ctx, { memo } = c, me = chief(state);
  if (memo.fait === true) return;
  let t = targetUnit(state, c);
  if (typeof memo.cible === 'number' && (!t || t.life === 'parti')) {
    const lost = memo.aTerre === true;
    c.unitIds = c.unitIds.filter((id) => id !== memo.cible);
    delete memo.cible;
    letGo(c);
    if (lost) targetDead(ctx, c, memo.parJoueur === true, t?.pos ?? slotNow(state, c).pos);
    if (c.status !== 'accepte' || c.progress === 1) return;
    t = null;
  }
  // Il ne se relèvera pas de sitôt : c'est assez pour le commanditaire. Les secours peuvent encore le sauver.
  if (c.goal === 'eliminer' && memo.aTerre === true && state.time.now - num(memo, 'tombeA') >= MORE.act.downTime) {
    c.unitIds = c.unitIds.filter((id) => id !== memo.cible);
    finishJob(ctx, c);
    return;
  }
  if (!me) { if (isChiefDown(state)) calm(ctx, c); return; }
  const at = slotNow(state, c).pos, gap = distance(me.pos, t?.pos ?? at);
  if (memo.mort !== true) {
    if (!t && gap <= scene.spawnRange) t = arrive(ctx, mission, c, at);
    // Trop loin, ou bousculé puis laissé seul : il disparaît hors de vue, et reviendra calmé.
    else if (t && isActive(t) && (gap > scene.despawnRange || (t.ai?.role !== 'cible' && gap > scene.calmRange)) && isHidden(ctx, mission, t.pos, SIGHT)) {
      dismiss(ctx, c.unitIds);
      c.unitIds = [];
      memo.hostile = false;
      delete memo.cible;
      letGo(c);
      return;
    }
    watch(ctx, c, me, t);
  }
  if (t && isActive(t)) lead(ctx, c, t, me, at);
  stepGuards(ctx, mission, c, t && isActive(t) ? t : null, me, at);
}

/** Il arrive hors de vue, puis rejoint sa place à pied. */
function arrive(ctx: SimContext, mission: MissionState, c: Contract, at: Vec2): Unit | null {
  const spot = hiddenNear(ctx, mission, at, SIGHT);
  if (!spot || roomFor(ctx, mission, 1) < 1) return null;
  const streetId = nearestStreet(ctx.map, at);
  const u = spawnEnemy(ctx, mission, 'cible', 'cible', spot, at, rectCenter(ctx.map.streets[streetId].captureZone), streetId);
  u.name = c.target.name;
  u.model = c.target.model;
  c.memo.cible = u.id;
  c.unitIds.unshift(u.id);
  return u;
}

/** Il suit sa journée, il suit le joueur, ou il se fige de peur. Une fois sous la menace de `npc`, il ne dépend plus d'ici. */
function lead(ctx: SimContext, c: Contract, t: Unit, me: Unit, at: Vec2): void {
  if (t.ai?.role !== 'cible' || t.vehicleId !== null) return;
  const { memo } = c;
  if (memo.suit === true) {
    const gap = distance(t.pos, me.pos);
    if (gap > scene.followLost) { letGo(c); return; }
    t.ai.mode = 'calme';
    post(ctx, t, me.pos, gap > scene.followGap * 2, scene.followGap);
  } else if (memo.hostile === true) { t.ai.mode = 'panique'; stay(ctx, t); }
  else if (typeof memo.agitA === 'number') stay(ctx, t);
  else { t.ai.mode = 'calme'; post(ctx, t, at); }
}

function calm(ctx: SimContext, c: Contract): void {
  c.memo.hostile = false;
  for (const g of guardUnits(ctx.state, c)) { if (g.ai?.role === 'cible') g.ai.mode = 'calme'; stay(ctx, g); }
}

function stepGuards(ctx: SimContext, mission: MissionState, c: Contract, t: Unit | null, me: Unit, at: Vec2): void {
  const { state, map } = ctx, { memo } = c;
  // Tombés pour de bon : ils ne seront pas remplacés.
  c.unitIds = c.unitIds.filter((id) => {
    if (id === memo.cible) return true;
    const u = unitById(state, id);
    if (u && u.life !== 'parti' && !isActive(u)) memo.tombes = num(memo, 'tombes') + 1;
    return u !== null && isActive(u);
  });
  let guards = guardUnits(state, c);
  const wanted = guardsWanted(state, c);
  if (guards.length > wanted && memo.hostile !== true) {
    const extra = guards.slice(wanted).map((g) => g.id);
    dismiss(ctx, extra);
    c.unitIds = c.unitIds.filter((id) => !extra.includes(id));
    guards = guards.slice(0, wanted);
  }
  const ring = (i: number) => {
    const a = (i / Math.max(1, wanted)) * 2 * Math.PI + Math.PI / 4;
    return { x: at.x + Math.sin(a) * scene.guardRing, z: at.z + Math.cos(a) * scene.guardRing };
  };
  if (t && memo.suit !== true) {
    for (let i = guards.length; i < wanted; i++) {
      const spot = hiddenNear(ctx, mission, ring(i), SIGHT);
      if (!spot || roomFor(ctx, mission, 1) < 1) break;
      const g = spawnEnemy(ctx, mission, 'garde_prive', 'cible', spot, ring(i), me.pos, nearestStreet(map, at));
      c.unitIds.push(g.id);
      guards.push(g);
    }
  }
  if (!guards.length) { if (memo.hostile === true && (!t || distance(t.pos, me.pos) > scene.calmRange)) memo.hostile = false; return; }
  const near = Math.min(...guards.map((g) => distance(g.pos, me.pos)));
  if (memo.hostile === true && near > scene.calmRange) calm(ctx, c);
  if (memo.hostile !== true && me.vehicleId === null) {
    const sees = (range: number) => guards.some((g) => distance(g.pos, me.pos) <= range && lineOfSight(state, map, g.pos, me.pos));
    // Venu de front, on l'attend. Sinon, il faut une arme levée sous leurs yeux.
    if ((wayOf(c) === 'frontale' && sees(scene.noticeRange)) || (state.player.intent.aiming && me.weapon.id !== 'poings' && sees(scene.aimRange))) provoke(ctx, c);
  }
  guards.forEach((g, i) => {
    if (memo.hostile === true) fight(ctx, mission, g, at, scene.chaseRange);
    else if (g.ai?.role === 'cible') { g.ai.mode = 'calme'; post(ctx, g, ring(i)); }
  });
}

/** Rester en vue de lui, ou traîner près de son travail : on apprend ses heures, ses gardes, puis ce qui le tient. */
function watch(ctx: SimContext, c: Contract, me: Unit, t: Unit | null): void {
  if (c.known.length === TARGET_FACTS.length) return;
  const { state, map } = ctx, dt = PERIOD * ctx.dt;
  const seen = t !== null && isActive(t) && distance(me.pos, t.pos) <= observe.range && lineOfSight(state, map, me.pos, t.pos);
  const near = !seen && distance(me.pos, placeOf(c, 'travail')) <= observe.placeRange;
  if (!seen && !near) return;
  c.memo.vu = num(c.memo, 'vu') + dt * (seen ? 1 : observe.placeMult);
  for (const fact of TARGET_FACTS) {
    if (c.known.includes(fact) || num(c.memo, 'vu') < observe.facts[fact]) continue;
    c.known.push(fact);
    ctx.emit({ type: 'target_fact', contractId: c.id, fact });
  }
}
