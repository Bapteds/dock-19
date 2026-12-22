/** Le gang : garde, ronde, enquête, combat, moral collectif et renforts. */
import { AI, ENEMIES } from '../../data';
import { distance, headingTo, inRect, rectCenter, toCell, unitById } from '../query';
import type { Vec2 } from '../types';
import { isWalkable } from '../world';
import {
  type AiUnit, type Brain, alliesOf, bark, getPoint, goTo, hold, knownThreats, num, pause, profile,
  setPoint,
} from './common';
import { fight, search } from './fight';
import { startFlee } from './flee';
import { keepTrack, spreadAlert } from './perception';

export function thinkGang(b: Brain, u: AiUnit): void {
  const { ai } = u;
  if (ai.mode === 'combat') {
    if (!keepTrack(b, u)) {
      ai.mode = 'mefiant';
      setPoint(u, 'bruit', getPoint(u, 'piste'));
      ai.memo.trajet = null;
      ai.memo.guetA = null;
      return;
    }
    spreadAlert(b, u);
    if (typeof ai.memo.appelA === 'number') return; // il téléphone
    const others = alliesOf(b, u).some((o) => o.ai.mode === 'combat');
    const boss = profile(u).boss;
    // Le chef reste derrière ses hommes tant qu'il en a.
    fight(b, u, { canFlank: !boss, canAdvance: !boss || !others, holds: ai.role !== 'assaut' });
  } else if (ai.mode === 'mefiant') investigate(b, u);
  else routine(b, u);
}

/** Les deux plus proches vont voir, les autres restent sur leurs gardes. */
function investigate(b: Brain, u: AiUnit): void {
  const { ai } = u;
  const clue = getPoint(u, 'bruit');
  if (ai.awareness <= 0 || !clue) {
    calmDown(b, u);
    return;
  }
  const closer = alliesOf(b, u).filter((o) => o.ai.mode === 'mefiant' && distance(o.pos, clue) < distance(u.pos, clue));
  if (closer.length >= 2 && ai.role !== 'assaut') {
    hold(b, u);
    return;
  }
  if (typeof ai.memo.guetA !== 'number') {
    if (!goTo(b, u, clue, ai.role === 'assaut')) return;
    ai.memo.guetA = b.now;
    setPoint(u, 'piste', clue);
  }
  search(b, u);
}
function calmDown(b: Brain, u: AiUnit): void {
  const { ai } = u;
  ai.mode = 'calme';
  ai.awareness = 0;
  ai.memo.trajet = null;
  ai.memo.pauseA = null;
  for (const key of ['bruit', 'piste', 'fouille', 'suite']) setPoint(u, key, null);
  hold(b, u);
}

function routine(b: Brain, u: AiUnit): void {
  const { ai } = u;
  const { mission } = b;
  const street = b.ctx.map.streets[mission.streetId];
  if (b.now < num(u, 'pauseA')) return;
  let to = getPoint(u, 'but');
  if (!to) {
    if (ai.role === 'assaut') to = assaultGoal(b, u);
    else if (ai.role === 'patrouille' && street.patrol.length) {
      const step = num(u, 'ronde', u.id) % street.patrol.length;
      ai.memo.ronde = step + 1;
      to = street.patrol[step];
    } else to = guardStep(b, u);
    setPoint(u, 'but', to);
  }
  if (!to) return;
  if (!goTo(b, u, to, ai.role === 'assaut')) return;
  setPoint(u, 'but', null);
  // Le garde s'attarde à son poste, tourné vers l'entrée de la rue, pas lors de ses quelques pas.
  ai.memo.pauseA = b.now + (ai.role === 'garde' && ai.memo.ecart === true ? AI.patrolPause[0] : pause(b));
  hold(b, u);
}
/** Quelques pas vers l'arrière, puis retour au poste : il finit face au côté d'où vient l'équipe. */
function guardStep(b: Brain, u: AiUnit): Vec2 {
  const { ai } = u;
  const entry = rectCenter(b.ctx.map.streets[b.mission.streetId].playerSpawn);
  if (ai.memo.ecart !== true && distance(u.pos, ai.home) <= 3) {
    // Dans l'axe de l'entrée : le retour l'oriente du bon côté.
    const h = headingTo(entry, ai.home);
    const spot = { x: ai.home.x + Math.sin(h) * 3, z: ai.home.z + Math.cos(h) * 3 };
    if (!isWalkable(b.ctx.state, b.ctx.map, toCell(spot))) return ai.home;
    ai.memo.ecart = true;
    return spot;
  }
  ai.memo.ecart = false;
  return ai.home;
}
/** L'assaut va droit sur la zone à prendre, puis ratisse la rue. */
function assaultGoal(b: Brain, u: AiUnit): Vec2 {
  const street = b.ctx.map.streets[b.mission.streetId];
  const known = knownThreats(b, u)[0];
  if (known) return { ...known.pos };
  const zone = b.mission.captureZone ?? street.captureZone;
  if (!inRect(u.pos, zone)) return rectCenter(zone);
  const step = num(u, 'ronde', u.id);
  u.ai.memo.ronde = step + 1;
  // Une fois sur trois, le ratissage pousse jusqu'à l'arrivée de l'équipe.
  return step % 3 === 0 || !street.patrol.length ? rectCenter(street.playerSpawn) : street.patrol[step % street.patrol.length];
}

/** Moral collectif, appel de renforts, débandade. À chaque pas. */
export function stepMorale(b: Brain): void {
  const { mission, ctx } = b;
  const everyone = mission.units.filter((u): u is AiUnit => u.faction === 'gang' && u.ai !== null);
  const gang = b.units.filter((u) => u.faction === 'gang');
  for (const e of ctx.lastEvents) {
    if ((e.type === 'unit_down' || e.type === 'unit_died') && e.faction === 'gang') {
      const fallen = unitById(ctx.state, e.unitId);
      if (!fallen?.ai || !fallen.enemy || fallen.ai.memo.compte === true) continue;
      fallen.ai.memo.compte = true;
      mission.gangMorale = Math.max(0, mission.gangMorale - ENEMIES[fallen.enemy].moraleWeight);
    } else if (e.type === 'reinforcements_arrived' && e.faction === 'gang') {
      // Des hommes frais redonnent du cœur.
      const fresh = gang.filter((u) => u.ai.memo.connu !== true);
      const boost = fresh.reduce((sum, u) => sum + (u.enemy ? ENEMIES[u.enemy].moraleWeight : 0), 0);
      mission.gangMorale = Math.min(AI.gangMoraleStart, mission.gangMorale + boost);
    }
  }
  for (const u of gang) u.ai.memo.connu = true;
  if (!gang.length) return;

  if (mission.gangMorale < AI.gangBreakThreshold) {
    const standing = gang.filter((u) => u.ai.mode !== 'fuite');
    if (!standing.length) return;
    if (!everyone.some((u) => u.ai.memo.rompu === true)) {
      ctx.emit({ type: 'gang_broken', streetId: standing[0].ai.streetId, pos: { ...standing[0].pos } });
    }
    for (const u of standing) {
      // Chacun craque à son tour, sur un intervalle de réflexion.
      if (u.ai.memo.rompu !== true) {
        u.ai.memo.rompu = true;
        u.ai.memo.craqueA = b.now + ctx.rng.range(0, AI.thinkInterval * 2);
      } else if (b.now >= num(u, 'craqueA')) startFlee(b, u, knownThreats(b, u).map((t) => t.pos));
    }
    return;
  }
  callForHelp(b, gang, everyone);
}

/** Un seul appel par mission. Celui qui téléphone est vulnérable, l'abattre annule l'appel en cours. */
function callForHelp(b: Brain, gang: AiUnit[], everyone: AiUnit[]): void {
  const { mission, ctx } = b;
  // En défense, les vagues viennent toutes seules.
  if (mission.kind === 'defense' || mission.reinforcements.left <= 0) return;
  if (mission.gangMorale >= AI.callReinforcementsBelow || everyone.some((u) => u.ai.memo.appele === true)) return;
  const caller = gang.find((u) => typeof u.ai.memo.appelA === 'number');
  if (caller) {
    if (caller.ai.mode !== 'combat') caller.ai.memo.appelA = null;
    else if (b.now >= num(caller, 'appelA')) {
      caller.ai.memo.appelA = null;
      caller.ai.memo.appele = true;
      ctx.emit({ type: 'reinforcements_called', unitId: caller.id, pos: { ...caller.pos } });
    }
    return;
  }
  // Le chef s'en charge, sinon le plus loin du danger.
  let best: AiUnit | null = null;
  let bestScore = -1;
  for (const u of gang) {
    if (u.ai.mode !== 'combat') continue;
    const danger = u.ai.lastSeen;
    const score = profile(u).boss ? Infinity : danger ? distance(u.pos, danger.pos) : 0;
    if (score > bestScore) {
      best = u;
      bestScore = score;
    }
  }
  if (!best) return;
  best.ai.memo.appelA = b.now + AI.patrolPause[0];
  best.ai.memo.barkA = null; // cette réplique-là doit toujours s'afficher
  bark(b, best, 'renforts');
}
