/** Une fois alerté : choisir une réaction selon le caractère, puis la jouer. Toutes les actions passent par `giveOrder`. */
import { NPC, WEAPONS } from '../../data';
import { giveOrder } from '../combat';
import { engage } from '../combat/attack';
import { computeHit, newDetail } from '../combat/hit';
import { turnTo } from '../combat/move';
import { angleDelta, cellCenter, distance, headingTo, isActive } from '../query';
import type { Mind, NoticeCause, Reaction, Unit, Vec2 } from '../types';
import { findCover, homeById, interiorOf, isWalkable } from '../world';
import { getPoint, go, hold, isHome, isInside, num, sees, setMode, setPoint, type Scene } from './common';
import { isThreatening } from './senses';
import { testify } from './witness';

// Réglages techniques. Les poids, les durées et les portées sont dans `npc.json`.
/** Sans arme sous les yeux, peu de gens obéissent à un inconnu. */
const UNTHREATENED = 0.3;
/** Tenu en joue, fuir est deux fois moins tentant. */
const UNDER_AIM = 0.5;
/** Un habitant qui s'est armé après un premier vol est plus prêt à s'en servir. */
const ARMED_FIGHT = 30;
/** Sous cette part de vie, il arrête de se battre. */
const GIVE_UP_HP = 0.4;
/** Une arme pointée se sent jusqu'à deux fois la portée de la voix, à 15 degrés près. */
const AIM_REACH = 2, AIM_CONE = Math.PI / 12;
/** Celui qui fait semblant attend que plus personne ne le regarde. */
const WATCH_CONE = Math.PI / 3, UNWATCHED = 1;
/** Il court au moins aussi loin de ce qu'il fuit. */
const FLEE_GAP = 20;
const FLEE_RETRY = 2, FLEE_TRIES = 3;
/** Rayon d'un cri, en mètres : les autres habitants se réveillent. */
const CRY = 9;

export interface Threat { unit: Unit | null; gap: number; /** 0 : personne. 1 : tout près. 2 : arme pointée sur lui. */ level: 0 | 1 | 2 }

export function threatTo(s: Scene, u: Unit): Threat {
  const out: Threat = { unit: null, gap: Infinity, level: 0 };
  const { range } = NPC.demand;
  for (const o of s.team) {
    const gap = distance(o.pos, u.pos);
    if (gap > range * AIM_REACH || o.vehicleId !== null || !sees(s, u.pos, o.pos)) continue;
    const aimed = isThreatening(o) && o.weapon.id !== 'poings'
      && (o.targetId === u.id || Math.abs(angleDelta(o.heading, headingTo(o.pos, u.pos))) <= AIM_CONE);
    const level = aimed ? 2 : gap <= range * 1.2 ? 1 : 0;
    if (level > out.level || (level === out.level && level > 0 && gap < out.gap)) Object.assign(out, { unit: o, gap, level });
  }
  return out;
}

const obeys = (r: Reaction | null) => r === 'obeir' || r === 'faire_semblant';

/** Tire une réaction : les poids du caractère, corrigés par ce qui se passe. */
export function decide(s: Scene, mind: Mind, u: Unit, level: Threat['level'], without: readonly Reaction[] = []): Reaction {
  const w = { ...NPC.reactions[mind.temper] };
  const obey = level === 2 ? NPC.demand.weaponMult : level === 1 || mind.demand ? 1 : UNTHREATENED;
  w.obeir *= obey;
  w.faire_semblant *= obey;
  if (level === 2) { w.appeler = 0; w.se_cacher = 0; w.fuir *= UNDER_AIM; }
  if (mind.memo.appele === true || mind.memo.tait === true) w.appeler = 0;
  if (mind.memo.arme === true) w.se_battre += ARMED_FIGHT;
  if (u.hp < u.stats.maxHp * GIVE_UP_HP) w.se_battre = 0;
  for (const r of without) w[r] = 0;
  return Object.values(w).some((v) => v > 0) ? s.ctx.rng.weighted(w) : 'obeir';
}

/** Il a compris. La cause est toujours dite : c'est elle qui explique au joueur pourquoi il est repéré. */
export function alarm(s: Scene, mind: Mind, u: Unit, cause: NoticeCause): void {
  if (mind.mode === 'alerte') return;
  mind.suspicion = 100;
  const { level } = threatTo(s, u);
  react(s, mind, u, decide(s, mind, u, level), cause);
  mind.memo.niveau = level;
  if (level < 2 && mind.residentId !== null && !obeys(mind.reaction) && mind.reaction !== 'se_cacher') {
    s.ctx.emit({ type: 'noise_made', pos: { ...u.pos }, radius: CRY, unitId: u.id, cause: 'cri' });
  }
}

export function react(s: Scene, mind: Mind, u: Unit, reaction: Reaction, cause: NoticeCause | null = null): void {
  if (reaction !== 'appeler') cutCall(s, mind, u);
  if (!obeys(reaction)) mind.demand = null;
  setMode(s, mind, u, 'alerte', reaction, cause);
  const { memo } = mind;
  memo.reflexion = s.now + 2 * NPC.suspicion.checkTime;
  setPoint(memo, 'abri', null);
  delete memo.essaiA;
  delete memo.essais;
  delete memo.seulA;
  mind.nextThinkTick = s.ctx.state.time.tick;
  hold(s, u);
}

// --- Appel ---------------------------------------------------------------------------

export function startCall(s: Scene, mind: Mind, pos: Vec2): void {
  if (mind.call || mind.memo.appele === true) return;
  const { duration } = NPC.call;
  mind.call = { startedAt: s.now, endsAt: s.now + duration };
  s.ctx.emit({ type: 'call_started', unitId: mind.unitId, pos: { ...pos }, duration });
}
/** Coupé avant la fin : personne ne vient. */
export function cutCall(s: Scene, mind: Mind, u: Unit): void {
  if (!mind.call) return;
  mind.call = null;
  s.ctx.emit({ type: 'call_stopped', unitId: mind.unitId, pos: { ...u.pos }, done: false });
}
/** La police est prévenue : `world` l'envoie, et ce qu'il a retenu devient un signalement. */
export function endCall(s: Scene, mind: Mind, pos: Vec2): void {
  mind.call = null;
  mind.memo.appele = true;
  // Un habitant donne son adresse, même s'il téléphone de loin.
  const home = homeById(s.ctx.map, mind.residentId?.split(':')[0] ?? null), at = home?.doorOutside ?? pos;
  s.ctx.emit({ type: 'call_stopped', unitId: mind.unitId, pos: { ...at }, done: true });
  testify(s.ctx, mind.memo, at);
}

// --- Jouer la réaction ---------------------------------------------------------------

/** Se tourne sans bouger. */
export function face(s: Scene, u: Unit, p: Vec2): void {
  if (!u.path.length && distance(u.pos, p) > 0.2) turnTo(u, headingTo(u.pos, p), s.ctx.dt);
}

const detail = newDetail();
/** À chaque pas : frapper demande plus de précision qu'une pensée. Un civil n'a pas d'ennemi pour `combat` : le coup part d'ici. */
export function strike(s: Scene, mind: Mind, u: Unit): void {
  const target = s.byId.get(num(mind.memo, 'rival', -1));
  if (!target || !isActive(target) || target.vehicleId !== null) return;
  const h = computeHit(s.ctx.state, s.ctx.map, u, target, false, detail);
  if (!h.inRange || !h.lineOfSight) return;
  hold(s, u);
  u.path = [];
  engage(s.ctx, s.mission, u, target, h);
}

export function act(s: Scene, mind: Mind, u: Unit): void {
  const { memo } = mind;
  const threat = threatTo(s, u);
  if (threat.unit) {
    setPoint(memo, 'danger', threat.unit.pos);
    mind.look = { ...threat.unit.pos };
  }
  // Une arme se lève sur lui : il lâche le téléphone et choisit de nouveau.
  if (threat.level > num(memo, 'niveau') && !obeys(mind.reaction) && mind.reaction !== 'se_battre') {
    memo.niveau = threat.level;
    if (threat.level === 2 || mind.reaction !== 'fuir') react(s, mind, u, decide(s, mind, u, threat.level), threat.level === 2 ? 'arme' : null);
  }
  if (threat.level === 0 && memo.niveau !== 0 && s.now > num(memo, 'reflexion')) memo.niveau = 0;
  switch (mind.reaction) {
    case 'obeir':
      if (!mind.demand) hold(s, u);
      if (threat.level > 0 || mind.demand) memo.reflexion = s.now + NPC.suspicion.checkTime;
      else secondThought(s, mind, u);
      break;
    case 'faire_semblant':
      if (!mind.demand) hold(s, u);
      if (isStared(s, u)) memo.seulA = s.now;
      else if (memo.appele === true) secondThought(s, mind, u);
      else if (s.now - num(memo, 'seulA', num(memo, 'depuis')) > UNWATCHED) react(s, mind, u, 'appeler');
      break;
    case 'appeler':
      // On ne téléphone pas sous le nez de quelqu'un : d'abord un coin à l'abri des regards.
      if (memo.appele === true) react(s, mind, u, 'se_cacher');
      else if (mind.call || !shelter(s, mind, u) || threat.level === 0) startCall(s, mind, u.pos);
      break;
    case 'se_cacher':
      shelter(s, mind, u);
      if (threat.level === 0) secondThought(s, mind, u);
      break;
    case 'fuir':
      flee(s, mind, u);
      break;
    case 'se_battre':
      fight(s, mind, u);
      break;
    default:
  }
}

/** Au moins un homme de l'équipe a les yeux sur lui. */
function isStared(s: Scene, u: Unit): boolean {
  return s.team.some((o) => distance(o.pos, u.pos) <= NPC.vision.range && Math.abs(angleDelta(o.heading, headingTo(o.pos, u.pos))) <= WATCH_CONE && sees(s, o.pos, u.pos));
}

/** Le calme revenu, une seule fois : appeler, partir ou en rester là. */
function secondThought(s: Scene, mind: Mind, u: Unit): void {
  const { memo } = mind;
  if (s.now < num(memo, 'reflexion')) return;
  const inside = isHome(s, mind, u);
  if (memo.suite !== true) {
    memo.suite = true;
    const w = NPC.reactions[mind.temper];
    const next = s.ctx.rng.weighted({
      appeler: memo.appele === true || memo.tait === true ? 0 : w.appeler, fuir: w.fuir, rester: w.se_cacher + w.obeir + 1,
    });
    if (next !== 'rester') { react(s, mind, u, next); return; }
  }
  if (inside) return;
  // Un passant reprend sa route ; un habitant dehors s'éloigne de chez lui.
  if (mind.residentId !== null) react(s, mind, u, 'fuir');
  else { mind.suspicion = 0; setMode(s, mind, u, 'calme', null, null); }
}

/** Gagne un coin hors de vue du danger, puis s'y baisse. Faux tant qu'il est en route. */
function shelter(s: Scene, mind: Mind, u: Unit): boolean {
  const { memo } = mind;
  let to = getPoint(memo, 'abri');
  if (!to) {
    to = hideout(s, mind, u) ?? u.pos;
    setPoint(memo, 'abri', to);
    if (distance(to, u.pos) > 1) go(s, u, to, true);
  }
  if (distance(to, u.pos) <= 1.2 || (!u.path.length && u.order?.type !== 'aller')) { hold(s, u); return true; }
  return false;
}
function hideout(s: Scene, mind: Mind, u: Unit): Vec2 | null {
  const { state, map } = s.ctx;
  const danger = getPoint(mind.memo, 'danger') ?? mind.look;
  if (isHome(s, mind, u) && s.def) {
    const plan = interiorOf(map, s.def.id);
    const rooms = plan?.rooms.flatMap(({ rect: r }) => [
      { cx: r.cx, cz: r.cz }, { cx: r.cx + r.w - 1, cz: r.cz + r.d - 1 }, { cx: r.cx + r.w - 1, cz: r.cz }, { cx: r.cx, cz: r.cz + r.d - 1 },
    ]).filter((c) => isWalkable(state, map, c)).map(cellCenter) ?? [];
    // Caché vaut mieux que loin ; et l'on n'y va pas en passant devant le danger.
    const score = (p: Vec2) => (danger ? Math.min(8, distance(p, danger)) + (sees(s, p, danger) ? 0 : 10) + (distance(p, danger) > distance(p, u.pos) ? 4 : 0) : 0) - distance(p, u.pos) * 0.5;
    return rooms.reduce<Vec2 | null>((best, p) => (!best || score(p) > score(best) ? p : best), null);
  }
  const cell = danger && findCover(state, map, u.pos, [danger], FLEE_GAP / 2)[0];
  return cell ? cellCenter(cell) : null;
}

/** Court vers un trottoir éloigné. `world` le retire une fois hors de vue. */
function flee(s: Scene, mind: Mind, u: Unit): void {
  const { memo } = mind;
  if (u.order?.type === 'fuir' || s.now < num(memo, 'essaiA')) return;
  memo.essaiA = s.now + FLEE_RETRY;
  memo.essais = num(memo, 'essais') + 1;
  const danger = getPoint(memo, 'danger') ?? mind.look ?? u.pos;
  const { map } = s.ctx;
  const score = (p: Vec2) => distance(p, u.pos) - distance(p, danger);
  const exits = map.streetIds.flatMap((id) => map.streets[id].civilianSpawns)
    .filter((p) => distance(p, danger) > FLEE_GAP && distance(p, u.pos) > NPC.demand.range)
    .sort((a, b) => score(a) - score(b) || distance(a, u.pos) - distance(b, u.pos));
  for (const to of exits.slice(0, FLEE_TRIES)) if (!giveOrder(s.ctx, u.id, { type: 'fuir', to })) return;
  if (num(memo, 'essais') >= FLEE_TRIES) react(s, mind, u, decide(s, mind, u, threatTo(s, u).level, ['fuir']));
}

function fight(s: Scene, mind: Mind, u: Unit): void {
  const { memo } = mind;
  if (u.hp < u.stats.maxHp * GIVE_UP_HP) { react(s, mind, u, decide(s, mind, u, threatTo(s, u).level, ['se_battre'])); return; }
  let rival: Unit | null = null, near = NPC.vision.range;
  for (const o of s.team) {
    const gap = distance(o.pos, u.pos);
    if (o.vehicleId === null && gap < near && sees(s, u.pos, o.pos)) { rival = o; near = gap; }
  }
  if (rival) {
    memo.rival = rival.id;
    memo.rivalA = s.now;
    mind.look = { ...rival.pos };
    if (near > WEAPONS[u.weapon.id].rangeBest) go(s, u, rival.pos, true);
    return;
  }
  delete memo.rival;
  // Perdu de vue : il va voir, puis renonce. Chez lui, il ne poursuit personne dans la rue.
  if (s.now - num(memo, 'rivalA', num(memo, 'depuis')) > NPC.suspicion.checkTime || !mind.look || (mind.residentId !== null && !isInside(s, mind.look))) {
    react(s, mind, u, decide(s, mind, u, 0, ['se_battre', 'obeir', 'faire_semblant']));
  } else if (!u.path.length) go(s, u, mind.look, true);
}
