/** Vue, ouïe et propagation de l'alerte. */
import { AI, COMBAT, POLICE, WEAPONS } from '../../data';
import { angleDelta, areHostile, clamp, distance, headingTo, isActive, unitById } from '../query';
import { TICK_DT, type Unit, type Vec2 } from '../types';
import {
  LOOK_TICKS, type AiUnit, type Brain, alliesOf, bark, hold, knownThreats, num, reaction, remember, sees,
  setPoint, setTask,
} from './common';

/**
 * Comprend qu'il y a danger. Il passe en mode combat après `delay` : avant, `combat` ne le laisse pas tirer,
 * et l'abattre à temps évite l'alerte.
 */
export function alarm(b: Brain, u: AiUnit, delay: number): void {
  const { ai } = u;
  if (ai.mode === 'combat' || ai.mode === 'fuite' || pending(u)) return;
  ai.mode = 'mefiant';
  ai.memo.alerteA = b.now + delay;
  // Surpris, il se fige le temps de comprendre.
  hold(b, u);
}
export function pending(u: AiUnit): boolean {
  return typeof u.ai.memo.alerteA === 'number';
}
function enterCombat(b: Brain, u: AiUnit): void {
  const { ai } = u;
  const { memo } = ai;
  ai.mode = 'combat';
  ai.awareness = 100;
  memo.alerteA = null;
  memo.trajet = null;
  memo.guetA = null;
  memo.decideA = 0;
  memo.etapes = 0;
  memo.recule = false;
  setTask(u, null);
  for (const key of ['suite', 'fouille', 'but']) setPoint(u, key, null);
  ai.nextThinkTick = b.ctx.state.time.tick;
  const seen = unitById(b.ctx.state, typeof memo.repere === 'number' ? memo.repere : null);
  memo.repere = null;
  if (!seen) return;
  if (u.faction !== 'police') bark(b, u, 'repere');
  if (seen.faction === 'equipe') b.ctx.emit({ type: 'enemy_spotted', spotterId: u.id, unitId: seen.id, pos: { ...seen.pos } });
}

function spot(b: Brain, u: AiUnit, seen: Unit): void {
  remember(b, u, seen);
  u.ai.memo.repere = seen.id;
  const delay = u.faction === 'police' && seen.faction === 'equipe' ? Math.max(reaction(u), summon(b, u)) : reaction(u);
  alarm(b, u, delay);
}

/** La patrouille somme une fois avant d'ouvrir le feu. Au niveau maximum, plus de sommation. Rend l'attente. */
function summon(b: Brain, u: AiUnit): number {
  bark(b, u, 'police');
  if (b.ctx.state.police.level >= POLICE.maxLevel) return 0;
  const squad = b.units.filter((o) => o.faction === 'police');
  let end = b.now + AI.patrolPause[0];
  for (const o of squad) end = Math.min(end, num(o, 'sommeFin', Infinity));
  u.ai.memo.sommeFin = end;
  return end - b.now;
}
/** On leur tire dessus : fini de parler. */
function endSummons(b: Brain): void {
  for (const o of b.units) {
    if (o.faction !== 'police') continue;
    o.ai.memo.sommeFin = b.now;
    if (pending(o)) o.ai.memo.alerteA = Math.min(num(o, 'alerteA'), b.now + reaction(o));
  }
}

/** Un regard : remplit la jauge d'éveil, retient la cible la plus pressante. */
export function look(b: Brain, u: AiUnit): void {
  const { ai } = u;
  if (ai.mode === 'fuite') return;
  const alert = ai.mode === 'combat';
  const range = alert ? COMBAT.vision.range : AI.sightRange;
  const halfAngle = (AI.sightAngleDeg * Math.PI) / 360;
  const dt = LOOK_TICKS * TICK_DT;
  let best: Unit | null = null;
  let bestScore = Infinity;
  let gain = 0;
  for (const o of b.active) {
    if (!areHostile(u, o)) continue;
    const d = distance(u.pos, o.pos);
    if (d > range) continue;
    if (!alert && Math.abs(angleDelta(u.heading, headingTo(u.pos, o.pos))) > halfAngle) continue;
    if (!sees(b, u, o.pos)) continue;
    // La police s'occupe de l'équipe d'abord ; chacun garde sa cible si elle reste proche.
    let score = d;
    if (u.faction === 'police' && o.faction !== 'equipe') score += AI.sightRange / 2;
    if (o.id === ai.memo.voit) score -= 2;
    if (score < bestScore) {
      bestScore = score;
      best = o;
    }
    const stealth = Math.max(0, 1 + AI.discretionPerLevel * o.stats.skills.discretion) * (o.crouched ? AI.crouchedMult : 1);
    gain = Math.max(gain, AI.awarenessPerSecond * (1 - (d / range) ** 2) * stealth);
  }
  if (!best) {
    ai.awareness = clamp(ai.awareness - AI.awarenessDecayPerSecond * dt, 0, 100);
    return;
  }
  ai.memo.voit = best.id;
  if (alert) {
    ai.awareness = 100;
    ai.memo.voitA = b.now;
    remember(b, u, best);
    return;
  }
  if (pending(u)) {
    if (ai.memo.repere === best.id) remember(b, u, best);
    return;
  }
  ai.awareness = clamp(ai.awareness + gain * dt, 0, 100);
  if (ai.awareness >= 100) {
    ai.memo.voitA = b.now;
    spot(b, u, best);
  } else if (ai.awareness >= AI.suspiciousAt) suspect(b, u, best.pos);
}

/** Quelque chose cloche par là : il ira voir. */
export function suspect(b: Brain, u: AiUnit, where: Vec2): void {
  setPoint(u, 'bruit', where);
  u.ai.memo.bruitA = b.now;
  u.ai.awareness = Math.max(u.ai.awareness, AI.suspiciousAt);
  if (u.ai.mode !== 'calme' || pending(u)) return;
  u.ai.mode = 'mefiant';
  u.ai.memo.trajet = null;
  u.ai.memo.guetA = null;
  // Il s'arrête net, puis réfléchit après son temps de réaction.
  hold(b, u);
  u.ai.nextThinkTick = b.ctx.state.time.tick + Math.ceil(reaction(u) / TICK_DT);
}

/** Un bruit localisé d'autant moins bien qu'il est loin. */
function hear(b: Brain, u: AiUnit, source: Vec2, noise: number): void {
  const reach = AI.hearingRange * noise;
  const d = distance(u.pos, source);
  if (d > reach || u.ai.mode === 'fuite') return;
  const blur = d / AI.coverSearchRadius;
  const { rng } = b.ctx;
  suspect(b, u, { x: source.x + rng.range(-blur, blur), z: source.z + rng.range(-blur, blur) });
  // La police veut voir avant de tirer.
  if (u.ai.mode === 'combat' || u.faction === 'police') return;
  u.ai.awareness = clamp(u.ai.awareness + AI.suspiciousAt * (1 - d / reach), 0, 100);
  if (u.ai.awareness >= 100) alarm(b, u, reaction(u));
}

/** Lit les événements du pas précédent pour le gang et la police. */
export function listen(b: Brain): void {
  const fighters = b.units.filter((u) => u.faction !== 'civil');
  for (const e of b.ctx.lastEvents) {
    if (e.type === 'shot') {
      const target = unitById(b.ctx.state, e.targetId);
      if (e.faction === 'equipe' && target?.faction === 'police') endSummons(b);
      for (const u of fighters) {
        if (u.id === e.shooterId) continue;
        // Un tir allié indique où se trouve l'ennemi, un tir ennemi d'où il vient.
        hear(b, u, e.faction === u.faction ? e.aim : e.from, e.noise);
      }
    } else if (e.type === 'melee') {
      for (const u of fighters) if (u.id !== e.attackerId) hear(b, u, e.pos, WEAPONS[e.weapon].noise);
    } else if (e.type === 'fire_started') {
      for (const u of fighters) hear(b, u, e.pos, 1);
    } else if (e.type === 'unit_hit') {
      const u = fighters.find((o) => o.id === e.unitId);
      const attacker = unitById(b.ctx.state, e.attackerId);
      if (!u || !attacker || !areHostile(u, attacker)) continue;
      if (u.faction === 'police' && attacker.faction === 'equipe') endSummons(b);
      setPoint(u, 'bruit', attacker.pos);
      u.ai.memo.bruitA = b.now;
      alarm(b, u, reaction(u));
    } else if (e.type === 'unit_down' || e.type === 'unit_died') {
      // Un compagnon s'écroule sous ses yeux.
      for (const u of fighters) {
        if (u.faction !== e.faction || u.ai.mode === 'combat' || u.id === e.unitId) continue;
        if (distance(u.pos, e.pos) <= AI.sightRange && sees(b, u, e.pos)) hear(b, u, e.pos, 1);
      }
    } else if (e.type === 'order_failed') {
      // Une cible perdue de vue n'est pas un blocage ; un chemin impossible, si.
      if (e.reason !== 'introuvable') continue;
      const u = b.units.find((o) => o.id === e.unitId);
      const walk = e.order.type === 'aller' || e.order.type === 'couvrir' || e.order.type === 'fuir';
      if (u && (walk || WEAPONS[u.weapon.id].melee)) u.ai.memo.echec = true;
    }
  }
}

/** Celui qui se bat prévient ses voisins, qui préviendront les leurs. La police a la radio. */
export function spreadAlert(b: Brain, u: AiUnit): void {
  for (const o of alliesOf(b, u)) {
    if (o.ai.mode === 'combat' || o.ai.mode === 'fuite' || pending(o)) continue;
    if (u.faction !== 'police' && distance(o.pos, u.pos) > AI.sightRange / 2) continue;
    alarm(b, o, reaction(o));
  }
}
/** L'alerte prend effet après le temps de réaction. */
export function receiveAlert(b: Brain, u: AiUnit): void {
  if (!pending(u) || b.now < num(u, 'alerteA')) return;
  // L'alerte tombe si personne ne sait plus où est l'ennemi.
  if (knownThreats(b, u).length || b.now - num(u, 'bruitA', -Infinity) < AI.police.loseTrackAfter) enterCombat(b, u);
  else {
    u.ai.memo.alerteA = null;
    u.ai.memo.repere = null;
  }
}

/** Met à jour l'éveil avec ce que sait le groupe. Faux si la trace est perdue. */
export function keepTrack(b: Brain, u: AiUnit): boolean {
  const freshest = knownThreats(b, u)[0];
  if (freshest) {
    const target = unitById(b.ctx.state, freshest.unitId);
    const shareable = u.faction !== 'police' || target?.faction === 'equipe';
    if (shareable && target && isActive(target) && (!u.ai.lastSeen || u.ai.lastSeen.at < freshest.at)) {
      u.ai.lastSeen = { unitId: freshest.unitId, pos: { ...freshest.pos }, at: freshest.at };
    }
    return true;
  }
  if (b.now - num(u, 'bruitA', -Infinity) < AI.police.loseTrackAfter) return true;
  return u.ai.awareness >= AI.suspiciousAt;
}
