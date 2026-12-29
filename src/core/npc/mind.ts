/** Une tête : percevoir, douter, vérifier, réagir. Étalé dans le temps, simplifié avec la distance. */
import { AI, HOMES, NPC, PLAYER } from '../../data';
import { cellCenter, distance, isActive, isUpstairs, rectCenter } from '../query';
import { type GameEvent, type Mind, type NoticeCause, type Unit, type Vec2 } from '../types';
import { inHome, interiorOf, isVenueOpen } from '../world';
import {
  HOLD_SUSPICION, THINK_TICKS, createMind, getPoint, go, hold, isHome, isInside, nearestTeam, num, onMap, sees, setMode, setPoint, temperOf, type Scene,
} from './common';
import { stepDemand } from './demand';
import { isHosting, isInvited } from './host';
import { TALK } from './phone';
import { act, alarm, answered, cutCall, decide, endCall, face, isStartled, react, startCall, strike } from './react';
import { isShopping, loudness, watch } from './senses';
import { noticeDoors, sawBrokenDoor } from './tower/neighbours';
import { folkOfVenue, isAfterHours, mayCall, openVenue } from './venue/rules';
import { addGrudge, grudgeOf, noteSight } from './witness';

// Réglages techniques.
/** Loin de l'équipe, on réfléchit quatre fois moins. */
const FAR_MULT = 4;
/** Il s'arrête et tend l'oreille avant d'aller voir ; au bout du compte, il renonce. */
const LISTEN = 1, CHECK_MAX = 20;
/** Sur place, il tourne la tête d'un quart de tour à la fois. */
const SCAN = 1.5;
/** Un cri dans la maison compte double. */
const CRY_MULT = 2;
/** Chez lui et éveillé, il change de place de temps en temps. */
const ROUTINE = [15, 45] as const;
/** Secondes entre deux pas entendus, comme pour le personnage. */
const STEP_NOISE = 0.5;

/** Quelque chose cloche. `cap` : un bruit seul ne suffit jamais à le convaincre, il doit aller voir. */
function raise(s: Scene, mind: Mind, amount: number, cause: NoticeCause, where: Vec2, cap = 100): void {
  const { memo } = mind;
  if (mind.mode === 'alerte' || amount <= 0) return;
  mind.suspicion = Math.max(mind.suspicion, Math.min(cap, mind.suspicion + amount));
  memo.percuA = s.now;
  memo.motif = cause;
  if (!mind.look || distance(mind.look, where) > 1.5) delete memo.surPlaceA;
  mind.look = { ...where };
}

// ---------------------------------------------------------------------------
// Ce qui s'est passé au pas précédent
// ---------------------------------------------------------------------------

/** Tirs, coups, bruits, alarme, passants visés. Un pas suffit pour que tout le monde l'apprenne. */
export function hear(s: Scene, events: readonly GameEvent[]): void {
  const { npc, byId, ctx } = s;
  const each = (visit: (mind: Mind, u: Unit) => void) => {
    for (const mind of Object.values(npc.minds)) {
      const u = byId.get(mind.unitId);
      if (u && isActive(u)) visit(mind, u);
    }
  };
  const ours = (id: number | null) => byId.get(id ?? -Infinity)?.faction === 'equipe';
  for (const e of events) {
    switch (e.type) {
      case 'walker_promoted': {
        const u = byId.get(e.unitId);
        if (e.reason !== 'vise' || !u || !isActive(u) || npc.minds[u.id]) break;
        const mind = createMind(s, u, temperOf(s, u), null, false);
        if (s.player) mind.look = { ...s.player.pos };
        noteSight(ctx.state, ctx.map, mind.memo, u.pos);
        alarm(s, mind, u, s.player && s.player.weapon.id === 'poings' ? 'vue' : 'arme');
        break;
      }
      case 'melee':
        if (ours(e.attackerId)) each((mind, u) => { if (e.targetId === u.id || (e.targetId === null && distance(e.pos, u.pos) <= NPC.restraint.chaseRange)) answered(s, mind); });
        break;
      case 'shot':
        each((mind, u) => {
          if (ours(e.shooterId) && distance(e.from, u.pos) <= NPC.vision.range) answered(s, mind);
          // Un coup de feu le sort de sa stupeur.
          if (isStartled(mind)) mind.memo.surpriseA = s.now;
          if (mind.mode === 'alerte' || e.shooterId === u.id || loudness(s, mind, u, e.from, AI.hearingRange * e.noise) <= 0) return;
          mind.look = { ...e.from };
          alarm(s, mind, u, 'bruit');
        });
        break;
      case 'noise_made': {
        // Entre habitants, seul un cri inquiète.
        const cry = e.cause === 'cri';
        // Une sonnerie est faite pour réveiller, et ce n'est pas la sienne.
        const ring = e.cause === 'telephone', guest = isInvited(s);
        if (!cry && e.unitId !== null && !ours(e.unitId)) break;
        // Dans le hall et le couloir d'un immeuble, tout le monde passe : seul compte ce qu'on entend dans le logement ouvert.
        // Un lieu fermé est vide : le vigile y entend courir.
        if ((e.cause === 'pas' || e.cause === 'ascenseur') && isUpstairs(e.pos) && !(s.def && inHome(ctx.map, s.def, e.pos)) && !isDeserted(s)) break;
        const radius = e.cause === 'pas' && e.radius >= PLAYER.noise.run && isDeserted(s) ? e.radius * HOMES.venue.night.echo : e.radius;
        each((mind, u) => {
          if (mind.residentId === null || mind.unitId === e.unitId || mind.mode === 'alerte') return;
          // Des clients, un invité marchent, poussent la porte et ont un téléphone.
          if ((e.cause === 'pas' || e.cause === 'porte' || e.cause === 'telephone') && (folkOfVenue(mind) === null ? guest || isShopping(s, mind) : isBusy(s))) return;
          const heard = loudness(s, mind, u, e.pos, radius, ring ? TALK.ringAsleep : undefined);
          if (heard > 0) raise(s, mind, NPC.hearing.suspicion * heard * (cry ? CRY_MULT : ring ? TALK.ringMult : 1), 'bruit', e.pos, NPC.suspicion.alerteAt - 1);
        });
        break;
      }
      case 'home_alarm':
        each((mind, u) => {
          if (!mind.residentId?.startsWith(`${e.homeId}:`)) return;
          mind.look ??= { ...e.pos };
          alarm(s, mind, u, 'bruit');
        });
        break;
      case 'unit_hit': {
        const mind = npc.minds[e.unitId], u = byId.get(e.unitId), by = npc.minds[e.attackerId ?? -Infinity];
        if (by && ours(e.unitId)) by.memo.coups = num(by.memo, 'coups') + 1;
        if (!mind || !ours(e.attackerId)) break;
        if (mind.residentId !== null) addGrudge(ctx, mind.residentId, 'violence', mind.memo.vuVisage === true);
        if (!u || !isActive(u)) break;
        mind.look = { ...byId.get(e.attackerId!)!.pos };
        // Frappé à mains nues ou renversé : il ne crie pas à l'arme.
        const cause = byId.get(e.attackerId!)!.weapon.id === 'poings' || byId.get(e.attackerId!)!.vehicleId !== null ? 'vue' : 'arme';
        if (mind.mode !== 'alerte') alarm(s, mind, u, cause);
        else if (mind.reaction !== 'se_battre' && mind.reaction !== 'fuir' && mind.memo.sommeA === undefined) {
          // Obéir ne l'a pas protégé, se cacher non plus.
          react(s, mind, u, decide(s, mind, u, 1, ['obeir', 'faire_semblant', 'se_cacher', 'appeler']), cause);
        }
        break;
      }
      default:
    }
  }
}

/** Dans un lieu ouvert, on entend marcher et téléphoner toute la journée. */
function isBusy(s: Scene): boolean {
  const here = openVenue(s.ctx.state, s.ctx.map);
  return here !== null && isVenueOpen(s.ctx.state, here.venue.id);
}

/** Lieu fermé, le temps de sortir passé : plus personne n'a de raison d'y marcher. */
const isDeserted = (s: Scene): boolean => isAfterHours(s) && openVenue(s.ctx.state, s.ctx.map) !== null;

/** Un corps sous ses yeux : plus de doute possible. */
export function shock(s: Scene, unitId: number, where: Vec2): void {
  const mind = s.npc.minds[unitId], u = s.byId.get(unitId);
  if (!mind || !u || mind.mode === 'alerte') return;
  mind.look = { ...where };
  alarm(s, mind, u, 'corps');
}

// ---------------------------------------------------------------------------
// Un pas
// ---------------------------------------------------------------------------

export function stepMinds(s: Scene): void {
  const { npc, byId, ctx } = s, { tick } = ctx.state.time;
  for (const mind of Object.values(npc.minds)) {
    const u = byId.get(mind.unitId);
    if (!u || u.life === 'parti' || u.life === 'mort') { gone(s, mind, u?.life === 'mort'); continue; }
    if (u.life !== 'actif') {
      cutCall(s, mind, u);
      mind.demand = null;
      continue;
    }
    if (mind.call && s.now >= mind.call.endsAt) endCall(s, mind, u.pos);
    if (mind.memo.rentre === true) footsteps(s, mind, u);
    if (mind.mode === 'alerte') {
      stepDemand(s, mind, u);
      if (mind.reaction === 'se_battre') strike(s, mind, u);
      else if (mind.look && mind.reaction !== 'se_cacher') face(s, u, mind.look);
    } else if (mind.mode === 'mefiant') scan(s, mind, u);
    else attend(s, mind, u);
    if (tick < mind.nextThinkTick) continue;
    const gap = nearestTeam(s, u.pos);
    mind.nextThinkTick = tick + THINK_TICKS * (gap > NPC.fullRange ? FAR_MULT : 1);
    if (gap <= NPC.simpleRange) think(s, mind, u, gap <= NPC.fullRange);
  }
}

/** Calme : il se tourne vers celui qui le salue, ou qu'il reçoit chez lui. */
function attend(s: Scene, mind: Mind, u: Unit): void {
  const { memo } = mind;
  if (memo.salueA !== undefined) {
    if (s.now < num(memo, 'salueA')) { if (mind.look) face(s, u, mind.look); return; }
    delete memo.salueA;
    mind.look = null;
  }
  if (s.player && isHosting(s, mind) && isInside(s, s.player.pos)) face(s, u, s.player.pos);
}

/** Rentré pendant le vol, on l'entend marcher tant qu'on ne le voit pas. Pour le joueur seul : `hear` ignore les pas des habitants. */
function footsteps(s: Scene, { memo }: Mind, u: Unit): void {
  if (u.visible || (u.action !== 'marche' && u.action !== 'course') || s.now < num(memo, 'pasA')) return;
  memo.pasA = s.now + STEP_NOISE;
  s.ctx.emit({ type: 'noise_made', pos: { ...u.pos }, radius: PLAYER.noise[u.action === 'course' ? 'run' : 'walk'], unitId: u.id, cause: 'pas' });
}

/** Sorti de la carte, mort, ou maison refermée sur lui. Qui s'est enfui sans rien promettre peut encore téléphoner. */
function gone(s: Scene, mind: Mind, dead: boolean): void {
  const { npc, ctx } = s, { memo } = mind;
  const pos = getPoint(memo, 'ici') ?? mind.look ?? { x: 0, z: 0 };
  if (!dead) {
    if (mind.call) {
      if (s.now >= mind.call.endsAt) endCall(s, mind, pos);
      else return;
    } else if (mind.mode === 'alerte' && memo.suite !== true && memo.appele !== true && memo.tait !== true && mayCall(s, mind)) {
      memo.suite = true;
      const w = NPC.reactions[mind.temper];
      if (memo.victime === true || ctx.rng.chance(w.appeler / Math.max(1, w.appeler + w.fuir))) {
        startCall(s, mind, pos);
        return;
      }
    }
  } else if (mind.call) {
    mind.call = null;
    ctx.emit({ type: 'call_stopped', unitId: mind.unitId, pos, done: false });
  }
  delete npc.minds[mind.unitId];
}

/** Tourne la tête vers ce qui l'inquiète, puis tout autour une fois sur place. */
function scan(s: Scene, mind: Mind, u: Unit): void {
  const { memo } = mind;
  if (u.path.length || !mind.look) return;
  const since = num(memo, 'surPlaceA', -1);
  if (since < 0) { face(s, u, mind.look); return; }
  const turn = Math.floor((s.now - since) / SCAN) * (Math.PI / 2) + num(memo, 'cap');
  face(s, u, { x: u.pos.x + Math.sin(turn), z: u.pos.z + Math.cos(turn) });
}

function think(s: Scene, mind: Mind, u: Unit, full: boolean): void {
  const { memo } = mind, { mefiantAt, alerteAt, decayPerSecond } = NPC.suspicion;
  const dt = Math.min(2, s.now - num(memo, 'penseA', s.now));
  memo.penseA = s.now;
  setPoint(memo, 'ici', u.pos);
  if (full) perceive(s, mind, u, dt);
  if (mind.mode === 'alerte') { act(s, mind, u); return; }
  if (s.now - num(memo, 'percuA', -Infinity) > HOLD_SUSPICION) {
    mind.suspicion = Math.max(mind.mode === 'mefiant' ? Math.min(mind.suspicion, mefiantAt) : 0, mind.suspicion - decayPerSecond * dt);
  }
  const cause = (memo.motif as NoticeCause | undefined) ?? 'bruit';
  if (mind.suspicion >= alerteAt) alarm(s, mind, u, cause, true);
  else if (mind.mode === 'calme' && mind.suspicion >= mefiantAt) {
    delete memo.surPlaceA;
    setMode(s, mind, u, 'mefiant', null, cause);
    hold(s, u);
  } else if (s.now < num(memo, 'seuilA')) return;
  else if (mind.mode === 'mefiant') check(s, mind, u);
  else live(s, mind, u);
}

function perceive(s: Scene, mind: Mind, u: Unit, dt: number): void {
  const { ctx, npc } = s, { memo } = mind;
  const { mefiantAt, alerteAt } = NPC.suspicion;
  const seen = watch(s, mind, u);
  // Un client qu'il a déjà vu voler chez lui n'est pas un client.
  const back = seen !== null && mind.residentId !== null && folkOfVenue(mind) === null && isShopping(s, mind) && grudgeOf(ctx.state, mind.residentId)?.sawFace === true;
  if (seen && (seen.gain > 0 || mind.mode !== 'calme' || back)) {
    noteSight(ctx.state, ctx.map, memo, u.pos);
    if (memo.vuVisage === true && mind.residentId !== null) {
      npc.memo[`visage_${mind.residentId}`] = true;
      if (mind.mode !== 'alerte' && grudgeOf(ctx.state, mind.residentId)?.sawFace && (memo.averti !== true || isInside(s, seen.unit.pos)) && !isInvited(s)) {
        raise(s, mind, 100, 'souvenir', seen.unit.pos);
        return;
      }
    }
    // Il l'a fait sortir : tant que l'autre reste dehors sans menacer, l'affaire est close.
    if (memo.averti === true && !seen.menace && !isInside(s, seen.unit.pos)) return;
    // Pris de court : la surprise fait d'abord un méfiant, puis un alerté.
    raise(s, mind, seen.flagrant ? 100 : seen.gain * dt, seen.armed ? 'arme' : 'vue', seen.unit.pos);
  }
  if (mind.mode === 'alerte') return;
  noticeDoors(s, mind, u, (at) => raise(s, mind, alerteAt - mefiantAt, 'porte_ouverte', at));
  if (!s.home || !s.def || !isHome(s, mind, u)) return;
  if (mind.asleep) {
    // Un autre s'est levé et a allumé dans la pièce.
    for (const other of Object.values(npc.minds)) {
      if (other === mind || other.asleep || other.mode === 'calme' || other.residentId === null) continue;
      const o = s.byId.get(other.unitId);
      if (o && isActive(o) && distance(o.pos, u.pos) < NPC.vision.range / 2 && sees(s, u.pos, o.pos)) { raise(s, mind, mefiantAt, 'lumiere', o.pos, mefiantAt); return; }
    }
    return;
  }
  if (memo.porte !== true && memo.averti !== true && (s.home.enteredBy === 'force' || s.home.enteredBy === 'fenetre')) {
    const hole = onMap(s, cellCenter(s.home.enteredBy === 'force' ? s.def.door : s.def.window));
    if (distance(hole, u.pos) <= NPC.vision.range / 2 && sees(s, u.pos, hole)) {
      memo.porte = true;
      raise(s, mind, alerteAt - mefiantAt, 'porte_ouverte', hole);
    }
  }
}

/** Méfiant : il écoute, va voir, regarde autour de lui, puis se rassure. */
function check(s: Scene, mind: Mind, u: Unit): void {
  const { memo } = mind, since = s.now - num(memo, 'depuis');
  if (since < LISTEN || !mind.look) return;
  if (typeof memo.surPlaceA !== 'number') {
    const there = distance(u.pos, mind.look) <= 1.5;
    if (!there && since < CHECK_MAX && go(s, u, mind.look, false)) return;
    memo.surPlaceA = s.now;
    memo.cap = u.heading;
    hold(s, u);
  }
  if (s.now - num(memo, 'surPlaceA') < NPC.suspicion.checkTime) return;
  // Dans le couloir, une porte enfoncée ne s'explique pas : il prévient.
  if (sawBrokenDoor(s, mind, u)) { alarm(s, mind, u, 'porte_ouverte'); return; }
  mind.suspicion = 0;
  mind.look = null;
  setMode(s, mind, u, 'calme', null, null);
}

/** Calme. Chez lui, il va d'une pièce à l'autre ; dehors, il redevient un passant ordinaire. */
function live(s: Scene, mind: Mind, u: Unit): void {
  const { memo } = mind;
  if (mind.asleep) { hold(s, u); return; }
  if (memo.salueA !== undefined) return;
  const coming = memo.seuilA !== undefined;
  delete memo.seuilA;
  // Celle qui reçoit reste avec son invité : `phone` lui dit où aller, et la retire.
  if (memo.hote !== undefined) return;
  // Celui qui attend le joueur dans la rue : voir `venue/waiter.ts`.
  if (memo.rdv !== undefined) return;
  // Client, employé, vigile : `venue/` les conduit.
  if (folkOfVenue(mind) !== null) return;
  // Un passant, ou un habitant dont la maison s'est refermée avant qu'il entre.
  if (mind.residentId === null || (coming && !s.def)) {
    if (u.ai) u.ai.role = 'civil';
    delete s.npc.minds[mind.unitId];
    return;
  }
  if (coming && s.def) { go(s, u, onMap(s, rectCenter(s.def.interior)), false); return; }
  if (!s.def || !isHome(s, mind, u)) return;
  if (memo.routineA === undefined) memo.routineA = s.now + s.ctx.rng.range(...ROUTINE);
  if (s.now < num(memo, 'routineA')) return;
  memo.routineA = s.now + s.ctx.rng.range(...ROUTINE);
  const spots = interiorOf(s.ctx.map, s.def.id)?.spots ?? [];
  if (spots.length) go(s, u, onMap(s, s.ctx.rng.pick(spots).pos), false);
}
