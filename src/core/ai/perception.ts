/** Vue, ouïe et propagation de l'alerte. */
import { AI, COMBAT, POLICE, WEAPONS } from '../../data';
import { angleDelta, areHostile, clamp, distance, headingTo, inRect, isActive, streetAt, vehicleById } from '../query';
import { TICK_DT, type EntityId, type Faction, type Unit, type Vec2 } from '../types';
import { coverAgainst } from '../world';
import {
  LOOK_TICKS, type AiUnit, type Brain, alliesOf, attacked, bark, contested, find, hold, inTown, knownThreats, num, reaction, remember, sees,
  setPoint, setTask, tooFar,
} from './common';
import { arrest, betrayed, isArresting, noticeMult, shotAt, standsDown, surrendered, wantedMult } from './arrest';
import { busyElsewhere, isFeudEnemy, provokeCamp } from './feud';
import { spares, warn } from './warn';

/** À partir de ce niveau, la police tire sans sommation. */
const NO_SUMMONS = Math.min(2, POLICE.maxLevel);

/**
 * Comprend qu'il y a danger. Il passe en mode combat après `delay` : avant, `combat` ne le laisse pas tirer,
 * et l'abattre à temps évite l'alerte.
 */
export function alarm(b: Brain, u: AiUnit, delay: number): void {
  const { ai } = u;
  if (ai.mode === 'combat' || ai.mode === 'fuite' || pending(u) || isArresting(u) || standsDown(b, u)) return;
  ai.mode = 'mefiant';
  ai.memo.alerteA = Math.max(b.now + delay, num(u, 'pretA', -Infinity));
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
  if (inTown(b)) {
    memo.hostile = true;
    memo.veille = false;
    memo.rentre = false;
  }
  setTask(u, null);
  for (const key of ['suite', 'fouille', 'but']) setPoint(u, key, null);
  ai.nextThinkTick = b.ctx.state.time.tick;
  const seen = find(b, typeof memo.repere === 'number' ? memo.repere : null);
  memo.repere = null;
  if (!seen) return;
  if (u.faction !== 'police') bark(b, u, 'repere');
  if (seen.faction === 'equipe') b.ctx.emit({ type: 'enemy_spotted', spotterId: u.id, unitId: seen.id, pos: { ...seen.pos } });
}

function spot(b: Brain, u: AiUnit, seen: Unit): void {
  remember(b, u, seen);
  // Désarmé ou rendu : il vient le prendre au lieu de se préparer à tirer.
  if (seen === b.boss && arrest(b, u)) return;
  u.ai.memo.repere = seen.id;
  const delay = u.faction === 'police' && u.enemy !== 'convoyeur' && seen.faction === 'equipe' ? Math.max(reaction(u), summon(b, u)) : reaction(u);
  alarm(b, u, delay);
}

/** La patrouille somme une fois avant d'ouvrir le feu. Au niveau maximum, plus de sommation. Rend l'attente. */
function summon(b: Brain, u: AiUnit): number {
  bark(b, u, 'police');
  if (b.ctx.state.police.level >= NO_SUMMONS) return 0;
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

/**
 * Ville : tant que personne ne se bat dans sa rue, un guetteur tient à l'œil qui passe, sans tirer.
 * Entrer dans la zone à prendre, voler l'épicerie de sa rue ou l'attaquer rompt la trêve.
 */
function tolerates(b: Brain, u: AiUnit, o: Unit): boolean {
  if (!inTown(b) || u.faction !== 'gang' || u.ai.mode === 'combat') return false;
  if (isFeudEnemy(b, u, o)) return false;
  // Sorti du quartier : l'affaire est close, sauf s'il tire de là-bas.
  if (tooFar(b, u, o.pos) && !attacked(b, u)) return true;
  if (u.ai.memo.hostile === true) return false;
  if (alliesOf(b, u).some((a) => a.ai.mode === 'combat')) return false;
  if (o.faction !== 'equipe') return true;
  if (b.feuds.get(u.id)?.bully && distance(u.pos, o.pos) <= AI.coverSearchRadius) return false;
  const { mission } = b;
  if (mission.kind !== 'sortie' && mission.streetId === u.ai.streetId) return false;
  // Un homme armé dans l'entrepôt ou la boutique gardée n'est pas un simple passant.
  if (b.ctx.map.sites.some((site) => inRect(o.pos, site.interior))) return false;
  return !inRect(o.pos, b.ctx.map.streets[u.ai.streetId].captureZone);
}
/**
 * Téléphone. Un appelé en voiture qui ne fait que traverser : rien ne le distingue d'un passant, même arrêté dans un bouchon. Descendu, s'il
 * vient de tirer, ou garé depuis `STOPPED` secondes, il redevient une cible comme une autre. `phone/trips.ts` note dans `arretA` quand sa voiture a avancé.
 */
const STOPPED = 6;
function passesBy(b: Brain, o: Unit): boolean {
  if (o.memo.venue === undefined || o.vehicleId === null || b.now - shotAt(o) < AI.police.loseTrackAfter) return false;
  const trip = b.ctx.state.phone.trips.find((t) => t.unitIds.includes(o.id));
  if (!trip) return false;
  const driver = vehicleById(b.ctx.state, o.vehicleId)?.seats[0];
  return (trip.stage === 'route' && driver != null && trip.unitIds.includes(driver)) || b.now - Number(trip.memo.arretA) < STOPPED;
}
/** Ville : ce que cette unité ne regarde même pas. */
function ignores(b: Brain, u: AiUnit, o: Unit, d: number): boolean {
  if (!inTown(b)) return false;
  if (isFeudEnemy(b, u, o)) return false;
  if (u.faction === 'gang' && passesBy(b, o)) return true;
  if (standsDown(b, u)) return true;
  if (o.faction === 'equipe') {
    if (busyElsewhere(b, u, d)) return true;
    // Une voiture maquillée passe inaperçue tant qu'on ne l'a pas vue servir.
    if (u.faction === 'police' && o !== b.boss && b.boss && surrendered(b.ctx.state) && !attacked(b, u)) return true;
    if (u.faction === 'police' && o.vehicleId !== null && vehicleById(b.ctx.state, o.vehicleId)?.disguised && !attacked(b, u)) return true;
  }
  // La police cherche l'équipe, pas le gang qui se tient tranquille.
  if (u.faction === 'police') return o.faction === 'gang' && o.ai?.mode !== 'combat';
  // Il rentre chez lui après une poursuite : seul un ennemi tout proche, ou un assaut sur sa rue, l'arrête.
  return u.ai.memo.rentre === true && d > AI.coverSearchRadius && !contested(b, u.ai.streetId);
}

/** Part du corps cachée à un guetteur : ce qui protège des balles protège aussi des regards. */
function hidden(b: Brain, o: Unit, from: Vec2): number {
  const cover = coverAgainst(b.ctx.state, b.ctx.map, o.pos, from);
  return cover === 'aucune' ? 0 : COMBAT.cover[cover];
}

/**
 * Au combat, l'homme regarde devant lui : qui arrive par le côté n'est remarqué qu'après un moment, ou s'il le touche.
 * `su<id>` : dernier instant où cet ennemi était repéré ; `cote<id>` : depuis quand il est visible sur le côté.
 */
function notices(b: Brain, u: AiUnit, o: Unit, d: number, halfAngle: number): boolean {
  const { memo } = u.ai;
  const known = b.now - num(u, `su${o.id}`, -Infinity) < AI.patrolPause[0];
  if (!known && d > AI.coverSearchRadius / 2 && Math.abs(angleDelta(u.heading, headingTo(u.pos, o.pos))) > halfAngle) {
    const since = num(u, `cote${o.id}`, -Infinity);
    // Trop ancien : c'est une nouvelle approche.
    if (b.now - since > AI.police.loseTrackAfter) memo[`cote${o.id}`] = b.now;
    if (b.now - num(u, `cote${o.id}`) < AI.patrolPause[0]) return false;
  }
  memo[`su${o.id}`] = b.now;
  return true;
}

/** Un regard : remplit la jauge d'éveil, retient la cible la plus pressante. */
export function look(b: Brain, u: AiUnit): void {
  const { ai } = u;
  if (ai.mode === 'fuite') return;
  const alert = ai.mode === 'combat' || isArresting(u);
  // La police d'une sortie du personnage ne s'en prend qu'à qui elle recherche.
  const wanted = u.faction === 'police' ? wantedMult(b, u) : 1;
  // En voiture, on regarde partout et plus loin.
  const riding = u.vehicleId !== null;
  const sight = (riding ? POLICE.pursuit.sightRange : alert ? COMBAT.vision.range : AI.sightRange) * b.sight;
  const far = Math.max(sight, COMBAT.vision.range * b.sight);
  const halfAngle = (AI.sightAngleDeg * Math.PI) / 360;
  const dt = LOOK_TICKS * TICK_DT;
  let best: Unit | null = null;
  let bestScore = Infinity;
  let bestTolerated = false;
  let gain = 0;
  for (const o of b.active) {
    if (!areHostile(u, o) || o.ai?.role === 'secours') continue;
    const d = distance(u.pos, o.pos);
    if (d > far) continue;
    // Un homme qui court se remarque de loin.
    const running = o.action === 'course';
    const range = running ? far : sight;
    if (d > range || ignores(b, u, o, d) || (wanted === 0 && o.faction === 'equipe')) continue;
    if (!alert && !riding && Math.abs(angleDelta(u.heading, headingTo(u.pos, o.pos))) > halfAngle) continue;
    if (!sees(b, u, o.pos)) continue;
    if (alert && !riding && !notices(b, u, o, d, halfAngle)) continue;
    // La police s'occupe de l'équipe d'abord ; chacun garde sa cible si elle reste proche.
    let score = d;
    if (u.faction === 'police' && o.faction !== 'equipe') score += AI.sightRange / 2;
    if (o.id === ai.memo.voit) score -= 2;
    // Un homme désarmé passe après ses gardes du corps.
    if (o === b.boss && b.yields && u.faction === 'police') score += isArresting(u) ? -AI.sightRange : b.friends.length ? AI.sightRange : 0;
    const tolerated = tolerates(b, u, o);
    if (tolerated) score += COMBAT.vision.range;
    if (score < bestScore) {
      bestScore = score;
      bestTolerated = tolerated;
      best = o;
    }
    const stealth = Math.max(0, 1 + AI.discretionPerLevel * o.stats.skills.discretion)
      * (o.crouched ? AI.crouchedMult * (1 - hidden(b, o, u.pos)) : 1) * (running ? COMBAT.move.runMult : 1)
      * noticeMult(b, o) * (o.faction === 'equipe' ? wanted : 1);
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
  if (bestTolerated) {
    if (ai.awareness < AI.suspiciousAt) return;
    // Il se tourne vers l'intrus et ne le lâche plus des yeux, sans donner l'alerte.
    ai.awareness = Math.min(ai.awareness, 99);
    suspect(b, u, best.pos);
    ai.memo.veille = true;
    return;
  }
  if (ai.awareness >= 100) {
    ai.memo.voitA = b.now;
    // Un homme seul et sans arme est d'abord prié de partir.
    if (!warn(b, u, best, dt)) spot(b, u, best);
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

/** Ville : ce bruit vient-il de sa rue ? Deux rues voisines partagent une rangée de parcelles, l'action en cours tranche. */
function concerns(b: Brain, u: AiUnit, source: Vec2): boolean {
  const { mission } = b;
  const { map } = b.ctx;
  const own = u.ai.streetId;
  // Tout près, c'est pour lui, quelle que soit la rue.
  if (distance(u.pos, source) < AI.coverSearchRadius) return true;
  if (!inRect(source, map.streets[own].area)) return false;
  if (mission.kind === 'sortie') return streetAt(map, source) === own;
  return mission.streetId === own || !inRect(source, map.streets[mission.streetId].area);
}

/** Un bruit localisé d'autant moins bien qu'il est loin. */
function hear(b: Brain, u: AiUnit, source: Vec2, noise: number, gunshot = false): void {
  const reach = AI.hearingRange * noise * b.noise;
  const d = distance(u.pos, source);
  if (d > reach || u.ai.mode === 'fuite') return;
  const blur = d / AI.coverSearchRadius;
  const { rng } = b.ctx;
  if (inTown(b) && u.faction === 'gang') {
    if (u.ai.memo.rentre === true) return;
    u.ai.memo.veille = false;
    // Ça se bat dans une autre rue : il tend l'oreille, mais ce n'est pas son affaire.
    if (u.ai.mode !== 'combat' && !concerns(b, u, source)) {
      suspect(b, u, source);
      return;
    }
  }
  suspect(b, u, { x: source.x + rng.range(-blur, blur), z: source.z + rng.range(-blur, blur) });
  // La police veut voir avant de tirer.
  if (u.ai.mode === 'combat' || u.faction === 'police') return;
  u.ai.awareness = clamp(u.ai.awareness + AI.suspiciousAt * (1 - d / reach), 0, 100);
  // Un coup de feu ne laisse aucun doute : toute la garnison à portée d'oreille réagit, les plus proches d'abord.
  if (gunshot || u.ai.awareness >= 100) alarm(b, u, reaction(u) + (gunshot ? AI.thinkInterval * (d / reach) : 0));
}

/** Attaqué hors de sa rue : il répond sur place au lieu de rentrer. */
function provoke(b: Brain, u: AiUnit, from: Vec2): void {
  u.ai.memo.rentre = false;
  setPoint(u, 'bruit', from);
  u.ai.memo.bruitA = b.now;
  alarm(b, u, reaction(u));
}

/** Lit les événements du pas précédent pour le gang et la police. */
export function listen(b: Brain): void {
  const fighters = b.units.filter((u) => u.faction !== 'civil');
  if (!fighters.length) return;
  // Deux gangs ne sont pas du même côté : un tir du rival vient de l'ennemi.
  const allied = (u: AiUnit, faction: Faction, id: EntityId) => u.faction === faction && (faction !== 'gang' || (find(b, id)?.gang ?? u.gang) === u.gang);
  for (const e of b.ctx.lastEvents) {
    if (e.type === 'shot') {
      const target = find(b, e.targetId);
      if (e.faction === 'equipe' && target?.ai) provokeCamp(b, target as AiUnit);
      if (e.faction === 'equipe' && target?.faction === 'police') endSummons(b);
      for (const u of fighters) {
        if (u.id === e.shooterId) continue;
        if (u.id === e.targetId && inTown(b) && u.faction === 'gang') {
          // Pris pour cible en rentrant : il se retourne.
          if (u.ai.memo.rentre === true) provoke(b, u, e.from);
          u.ai.memo.attaqueA = b.now;
        }
        // Un tir allié indique où se trouve l'ennemi, un tir ennemi d'où il vient.
        hear(b, u, allied(u, e.faction, e.shooterId) ? e.aim : e.from, e.noise, true);
      }
    } else if (e.type === 'melee') {
      // Un coup dans le vide ne s'entend pas plus loin que ses pas.
      if (e.targetId === null) continue;
      const beaten = find(b, e.targetId), brawler = find(b, e.attackerId);
      for (const u of fighters) {
        if (u.id === e.attackerId) continue;
        // Un des siens chasse l'intrus sans arme : pas de quoi sortir les armes.
        if (beaten && brawler?.faction === 'gang' && allied(u, brawler.faction, brawler.id) && spares(b, u, beaten)) continue;
        hear(b, u, e.pos, WEAPONS[e.weapon].noise);
      }
    } else if (e.type === 'fire_started') {
      for (const u of fighters) hear(b, u, e.pos, 1);
    } else if (e.type === 'unit_hit') {
      const u = fighters.find((o) => o.id === e.unitId);
      const attacker = find(b, e.attackerId);
      if (!u || !attacker || !areHostile(u, attacker) || attacker.ai?.role === 'secours') continue;
      if (attacker.faction === 'equipe') provokeCamp(b, u);
      if (u.faction === 'police' && attacker.faction === 'equipe') endSummons(b);
      u.ai.memo[`su${attacker.id}`] = b.now;
      setPoint(u, 'bruit', attacker.pos);
      u.ai.memo.bruitA = b.now;
      if (inTown(b)) u.ai.memo.attaqueA = b.now;
      betrayed(b, u, attacker);
      // Touché avant d'être en place, il n'attend plus.
      if (num(u, 'pretA', -Infinity) > b.now) {
        u.ai.memo.pretA = null;
        if (pending(u)) u.ai.memo.alerteA = Math.min(num(u, 'alerteA'), b.now + reaction(u));
      }
      alarm(b, u, reaction(u));
    } else if (e.type === 'unit_down' || e.type === 'unit_died') {
      // Un compagnon s'écroule sous ses yeux.
      for (const u of fighters) {
        if (!allied(u, e.faction, e.unitId) || u.ai.mode === 'combat' || u.id === e.unitId) continue;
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

/** Celui qui se bat crie : toute la garnison à portée de voix se lève ensemble. La police a la radio. */
export function spreadAlert(b: Brain, u: AiUnit): void {
  for (const o of alliesOf(b, u)) {
    if (o.ai.mode === 'combat' || o.ai.mode === 'fuite' || pending(o)) continue;
    if (o.ai.memo.rentre === true && !contested(b, o.ai.streetId)) continue;
    if (u.faction !== 'police' && distance(o.pos, u.pos) > AI.sightRange) continue;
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
    const target = find(b, freshest.unitId);
    const shareable = u.faction !== 'police' || target?.faction === 'equipe';
    if (shareable && target && isActive(target) && (!u.ai.lastSeen || u.ai.lastSeen.at < freshest.at)) {
      u.ai.lastSeen = { unitId: freshest.unitId, pos: { ...freshest.pos }, at: freshest.at };
    }
    return true;
  }
  if (b.now - num(u, 'bruitA', -Infinity) < AI.police.loseTrackAfter) return true;
  return u.ai.awareness >= AI.suspiciousAt;
}
