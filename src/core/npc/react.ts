/** Une fois alerté : choisir une réaction selon le caractère, puis la jouer. Toutes les actions passent par `giveOrder`. */
import { NPC, WEAPONS } from '../../data';
import { giveOrder } from '../combat';
import { engage } from '../combat/attack';
import { computeHit, newDetail } from '../combat/hit';
import { turnTo } from '../combat/move';
import { angleDelta, cellCenter, distance, headingTo, isActive, isUpstairs, toCell } from '../query';
import { intentOf } from '../player/move';
import { PLAYER_ID, type GameState, type Mind, type NoticeCause, type Reaction, type TemperId, type Unit, type Vec2 } from '../types';
import { findCover, homeById, interiorOf, isVenueOpen, isWalkable } from '../world';
import { guardCalls, isGuard } from './tower/guard';
import { leaveFloor, waysOut } from './tower/floor';
import { getPoint, go, hold, isHome, isInside, nearestTeam, num, onMap, sees, setMode, setPoint, type Saying, type Scene } from './common';
import { isThreatening } from './senses';
import { folkOfVenue, isVigile, mayCall, noteCall, openVenue } from './venue/rules';
import { addGrudge, testify } from './witness';

// Réglages techniques. Les poids, les durées et les portées sont dans `npc.json`.
/** Sans arme sous les yeux, peu de gens obéissent à un inconnu. */
const UNTHREATENED = 0.3;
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
/** Surpris, il guette le moindre geste : pas entre deux regards. */
const STARTLED_TICKS = 2;
/** Rayon d'un cri, en mètres : les autres habitants se réveillent. */
const CRY = 9;
/** Devant une arme, un employé cède : deux fois sur trois en moyenne. Sinon il appelle, une fois sur deux, ou il fuit. */
const CEDES: Record<TemperId, number> = { peureux: 0.75, cooperatif: 0.7, malin: 0.65, courageux: 0.6, bagarreur: 0.55 }, CALLS = 0.5;
/** Tenu en joue, un vigile cède vraiment sept fois sur dix ; sinon il fait semblant. */
const YIELDS = 0.7;

export interface Threat { unit: Unit | null; gap: number; /** 0 : personne. 1 : tout près. 2 : arme pointée sur lui. */ level: 0 | 1 | 2 }

/** Garde levée vers lui, arme ou poings. Le personnage peut viser en marchant : son bouton compte, pas sa pose. */
function facesUp(state: GameState, o: Unit, u: Unit): boolean {
  const raised = isThreatening(o) || (o.manId === PLAYER_ID && o.vehicleId === null && intentOf(state).aiming);
  return raised && (o.targetId === u.id || Math.abs(angleDelta(o.heading, headingTo(o.pos, u.pos))) <= AIM_CONE);
}
/** Tenu en joue par `o`. */
export const isAimedAt = (state: GameState, o: Unit, u: Unit): boolean => o.weapon.id !== 'poings' && facesUp(state, o, u);

export function threatTo(s: Scene, u: Unit): Threat {
  const out: Threat = { unit: null, gap: Infinity, level: 0 };
  const { range } = NPC.demand;
  for (const o of s.team) {
    const gap = distance(o.pos, u.pos);
    if (gap > range * AIM_REACH || o.vehicleId !== null || !sees(s, u.pos, o.pos)) continue;
    const level = isAimedAt(s.ctx.state, o, u) ? 2 : gap <= range * 1.2 ? 1 : 0;
    if (level > out.level || (level === out.level && level > 0 && gap < out.gap)) Object.assign(out, { unit: o, gap, level });
  }
  return out;
}

const obeys = (r: Reaction | null) => r === 'obeir' || r === 'faire_semblant';

/** Tire une réaction : les poids du caractère, corrigés par ce qui se passe. `pressed` : menacé sans arme, encore surpris. */
export function decide(s: Scene, mind: Mind, u: Unit, level: Threat['level'], without: readonly Reaction[] = [], pressed = false): Reaction {
  if (isVigile(mind)) return vigileChoice(s, mind, level, without);
  if (folkOfVenue(mind) === 'employe' && (level === 2 || seesGun(s, u))) return clerkChoice(s, mind, without);
  const { arme, proche } = NPC.threatened;
  const w: Record<Reaction, number> = { ...(level === 2 ? arme : pressed ? proche : NPC.reactions)[mind.temper] };
  if (level === 0 && !pressed && !mind.demand) {
    w.obeir *= UNTHREATENED;
    w.faire_semblant *= UNTHREATENED;
  }
  if (mind.memo.appele === true || mind.memo.tait === true) w.appeler = 0;
  if (mind.memo.arme === true) w.se_battre += ARMED_FIGHT;
  if (u.hp < u.stats.maxHp * GIVE_UP_HP) w.se_battre = 0;
  // Le gardien d'immeuble ne se bat jamais et ne quitte pas son hall : il appelle, sauf une arme sous le nez.
  if (isGuard(mind)) { w.se_battre = 0; if (level < 2) { Object.assign(w, { obeir: 0, faire_semblant: 0, fuir: 0, se_cacher: 1, appeler: mind.memo.appele === true || mind.memo.tait === true ? 0 : 1000 }); } }
  if (!mayCall(s, mind)) w.appeler = 0;
  for (const r of without) w[r] = 0;
  return Object.values(w).some((v) => v > 0) ? s.ctx.rng.weighted(w) : 'obeir';
}

/** Une arme sortie tout près, même sans être pointée. */
const seesGun = (s: Scene, u: Unit): boolean => s.team.some((o) => o.vehicleId === null && o.weapon.id !== 'poings' && distance(o.pos, u.pos) <= NPC.surprise.aimRange && sees(s, u.pos, o.pos));
/**
 * Un employé devant une arme : il cède le plus souvent, sinon il fuit ou appelle, et il ne se bat jamais. Toujours le même homme à ce comptoir : son caractère penche, il ne
 * décide pas. `memo.cede` : tiré une fois par face-à-face, insister n'y change rien.
 */
function clerkChoice(s: Scene, mind: Mind, without: readonly Reaction[]): Reaction {
  const { memo, temper } = mind, { rng } = s.ctx, may = (r: Reaction) => !without.includes(r);
  memo.cede ??= rng.chance(CEDES[temper]);
  if (memo.cede === true && may('obeir')) return temper === 'malin' && may('faire_semblant') && rng.chance(0.5) ? 'faire_semblant' : 'obeir';
  const calls = may('appeler') && memo.appele !== true && memo.tait !== true && mayCall(s, mind);
  return calls && (!may('fuir') || rng.chance(CALLS)) ? 'appeler' : may('fuir') ? 'fuir' : may('se_cacher') ? 'se_cacher' : 'obeir';
}

/**
 * Un vigile : tenu en joue, il cède comme tout le monde. Une arme en vue, il appelle et se met à l'abri. Sinon il court après l'intrus ; la nuit, seul, il appelle d'abord.
 */
function vigileChoice(s: Scene, mind: Mind, level: Threat['level'], without: readonly Reaction[]): Reaction {
  if (level === 2) return s.ctx.rng.chance(YIELDS) ? 'obeir' : 'faire_semblant';
  const here = openVenue(s.ctx.state, s.ctx.map), staffed = here !== null && isVenueOpen(s.ctx.state, here.venue.id), calls = mind.memo.appele !== true && mind.memo.tait !== true && mayCall(s, mind);
  // Une arme, ou un véhicule qu'il ne rattrapera pas.
  const armed = s.team.some((o) => o.weapon.id !== 'poings') || (s.player !== null && s.player.vehicleId !== null), order: Reaction[] = armed ? ['appeler', 'se_cacher'] : staffed ? ['se_battre', 'appeler', 'se_cacher'] : ['appeler', 'se_battre', 'se_cacher'];
  return order.find((r) => !without.includes(r) && (r !== 'appeler' || calls)) ?? 'obeir';
}

/**
 * Il a compris. La cause est toujours dite : c'est elle qui explique au joueur pourquoi il est repéré.
 * `startled` : il tombe nez à nez avec quelqu'un. S'il n'est pas déjà tenu en joue, il reste figé un instant : voir `startle`.
 */
export function alarm(s: Scene, mind: Mind, u: Unit, cause: NoticeCause, startled = false): void {
  if (mind.mode === 'alerte') return;
  mind.suspicion = 100;
  const { level, gap } = threatTo(s, u), { memo } = mind;
  if (startled && level < 2 && s.team.some((o) => o.vehicleId === null && distance(o.pos, u.pos) <= NPC.vision.range && sees(s, u.pos, o.pos))) {
    setMode(s, mind, u, 'alerte', null, cause);
    // Debout, sans panique : il n'a encore rien décidé.
    if (u.ai) u.ai.mode = 'mefiant';
    memo.surpriseA = s.now + NPC.surprise.time[mind.temper];
    memo.surpriseGap = Math.min(gap, NPC.vision.range);
    mind.nextThinkTick = s.ctx.state.time.tick + STARTLED_TICKS;
    hold(s, u);
    return;
  }
  settle(s, mind, u, level, cause);
}
/** Encore sous le coup de la surprise. */
export const isStartled = (mind: Mind): boolean => mind.mode === 'alerte' && mind.reaction === null;

/** Il choisit. S'il ne cède pas et ne se cache pas, il crie : la maison se réveille. */
function settle(s: Scene, mind: Mind, u: Unit, level: Threat['level'], cause: NoticeCause | null, pressed = false): void {
  const resists = isStartled(mind);
  react(s, mind, u, decide(s, mind, u, level, [], pressed), cause);
  mind.memo.niveau = level;
  if ((level < 2 || resists) && mind.residentId !== null && !obeys(mind.reaction) && mind.reaction !== 'se_cacher') {
    s.ctx.emit({ type: 'noise_made', pos: { ...u.pos }, radius: CRY, unitId: u.id, cause: 'cri' });
  }
}

/** La surprise : le joueur a ce temps pour le viser, lever les poings ou venir tout près. Sinon, il fait ce qu'il aurait fait. */
function startle(s: Scene, mind: Mind, u: Unit, threat: Threat): void {
  const { memo } = mind, { close, step, touch } = NPC.surprise, { unit, gap, level } = threat;
  const pressed = unit !== null && ((gap <= close && gap <= num(memo, 'surpriseGap') - step) || gap <= touch
    || (gap <= NPC.demand.range && facesUp(s.ctx.state, unit, u)));
  if (level === 2 || pressed) {
    settle(s, mind, u, level, level === 2 ? 'arme' : null, true);
    if (mind.residentId !== null) addGrudge(s.ctx, mind.residentId, 'menace', memo.vuVisage === true);
  } else if (s.now >= num(memo, 'surpriseA')) settle(s, mind, u, level, null);
  else mind.nextThinkTick = s.ctx.state.time.tick + STARTLED_TICKS;
}

export function react(s: Scene, mind: Mind, u: Unit, reaction: Reaction, cause: NoticeCause | null = null, saying: Saying | null = null): void {
  if (reaction !== 'appeler') cutCall(s, mind, u);
  if (!obeys(reaction)) mind.demand = null;
  setMode(s, mind, u, 'alerte', reaction, cause, saying);
  const { memo } = mind;
  memo.reflexion = s.now + 2 * NPC.suspicion.checkTime;
  setPoint(memo, 'abri', null);
  setPoint(memo, 'quitte', null);
  setPoint(memo, 'sortie', null);
  delete memo.sommeA;
  delete memo.coups;
  delete memo.essaiA;
  delete memo.essais;
  delete memo.seulA;
  mind.nextThinkTick = s.ctx.state.time.tick;
  hold(s, u);
}

// --- Appel ---------------------------------------------------------------------------

export function startCall(s: Scene, mind: Mind, pos: Vec2): void {
  if (mind.call || mind.memo.appele === true || !mayCall(s, mind)) return;
  const { duration } = NPC.call;
  mind.call = { startedAt: s.now, endsAt: s.now + duration };
  s.ctx.emit({ type: 'call_started', unitId: mind.unitId, pos: { ...pos }, duration });
  if (isGuard(mind)) guardCalls(s, mind, pos);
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
  noteCall(s, mind);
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
  if (!h.inRange || !h.lineOfSight || isSpent(s, mind, u)) return;
  hold(s, u);
  u.path = [];
  engage(s.ctx, s.mission, u, target, h);
}

export function act(s: Scene, mind: Mind, u: Unit): void {
  const { memo } = mind;
  if (getPoint(memo, 'quitte')) { leave(s, mind, u); return; }
  if (memo.sommeA !== undefined) { expel(s, mind, u); return; }
  const threat = threatTo(s, u);
  if (threat.unit) {
    setPoint(memo, 'danger', threat.unit.pos);
    mind.look = { ...threat.unit.pos };
  }
  if (isStartled(mind)) { startle(s, mind, u, threat); return; }
  // Une arme se lève sur lui : il lâche le téléphone et choisit de nouveau.
  if (threat.level > num(memo, 'niveau') && !obeys(mind.reaction) && mind.reaction !== 'se_battre') {
    memo.niveau = threat.level;
    if (threat.level === 2 || (mind.reaction !== 'fuir' && memo.averti !== true)) react(s, mind, u, decide(s, mind, u, threat.level), threat.level === 2 ? 'arme' : null);
  }
  // Dans un lieu ouvert au public, des mains vides ne retiennent personne : l'arme rangée, chacun file.
  const armed = (folkOfVenue(mind) === null && memo.victime !== true) || threat.level === 2 || s.team.some((o) => o.weapon.id !== 'poings');
  if (threat.level === 0 && memo.niveau !== 0 && s.now > num(memo, 'reflexion')) memo.niveau = 0;
  switch (mind.reaction) {
    case 'obeir':
      if (!mind.demand) hold(s, u);
      if ((threat.level > 0 && armed) || mind.demand) memo.reflexion = s.now + NPC.suspicion.checkTime;
      else secondThought(s, mind, u);
      break;
    case 'faire_semblant':
      if (!mind.demand) hold(s, u);
      if (armed && isStared(s, u)) memo.seulA = s.now;
      else if (memo.appele === true) secondThought(s, mind, u);
      else if (s.now - num(memo, 'seulA', num(memo, 'depuis')) > UNWATCHED) react(s, mind, u, 'appeler');
      break;
    case 'appeler':
      // On ne téléphone pas sous le nez de quelqu'un : d'abord un coin à l'abri des regards.
      if (memo.appele === true || (!mind.call && !mayCall(s, mind))) react(s, mind, u, isVigile(mind) ? decide(s, mind, u, threat.level, ['appeler']) : 'se_cacher');
      else if (mind.call || !shelter(s, mind, u) || threat.level === 0) startCall(s, mind, u.pos);
      break;
    case 'se_cacher':
      shelter(s, mind, u);
      if (threat.level === 0 || !armed) secondThought(s, mind, u);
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
      appeler: memo.appele === true || memo.tait === true || !mayCall(s, mind) ? 0 : isGuard(mind) || memo.victime === true ? 1e6 : w.appeler, fuir: isGuard(mind) ? 0 : w.fuir, rester: w.se_cacher + w.obeir + 1,
    });
    if (next !== 'rester') { react(s, mind, u, next); return; }
  }
  // Employé ou vigile : plus rien ne le menace, il retourne à son poste. Un client s'en va.
  if (folkOfVenue(mind) !== null) { mind.suspicion = 0; mind.look = null; setMode(s, mind, u, 'calme', null, null); return; }
  if (inside || isGuard(mind)) return;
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
    ]).map((c) => onMap(s, cellCenter(c))).filter((p) => isWalkable(state, map, toCell(p))) ?? [];
    // Caché vaut mieux que loin ; et l'on n'y va pas en passant devant le danger.
    const score = (p: Vec2) => (danger ? Math.min(8, distance(p, danger)) + (sees(s, p, danger) ? 0 : 10) + (distance(p, danger) > distance(p, u.pos) ? 4 : 0) : 0) - distance(p, u.pos) * 0.5;
    return rooms.reduce<Vec2 | null>((best, p) => (!best || score(p) > score(best) ? p : best), null);
  }
  const cell = danger && findCover(state, map, u.pos, [danger], FLEE_GAP / 2)[0];
  return cell ? cellCenter(cell) : null;
}

/** Trottoirs éloignés du danger, les plus commodes d'abord. */
function exitsFrom(s: Scene, u: Unit, danger: Vec2): Vec2[] {
  const { map } = s.ctx;
  // Dans un immeuble : l'escalier, l'ascenseur ou la porte, d'abord ceux d'où l'on ne croise pas le danger.
  if (isUpstairs(u.pos)) return waysOut(s).sort((a, b) => distance(a, u.pos) - distance(a, danger) - distance(b, u.pos) + distance(b, danger));
  const score = (p: Vec2) => distance(p, u.pos) - distance(p, danger);
  return map.streetIds.flatMap((id) => map.streets[id].civilianSpawns)
    .filter((p) => distance(p, danger) > FLEE_GAP && distance(p, u.pos) > NPC.demand.range)
    .sort((a, b) => score(a) - score(b) || distance(a, u.pos) - distance(b, u.pos)).slice(0, FLEE_TRIES);
}

/** Arrivé à un passage de l'étage, il n'est plus là : la suite se joue en données. */
function goneUp(s: Scene, u: Unit): boolean {
  if (!isUpstairs(u.pos) || !waysOut(s).some((p) => distance(p, u.pos) < 1.3)) return false;
  leaveFloor(s.ctx, [u]);
  return true;
}

/** Court vers un trottoir éloigné. `world` le retire une fois hors de vue. */
function flee(s: Scene, mind: Mind, u: Unit): void {
  const { memo } = mind;
  if (goneUp(s, u)) return;
  if (u.order?.type === 'fuir' || s.now < num(memo, 'essaiA')) return;
  memo.essaiA = s.now + FLEE_RETRY;
  memo.essais = num(memo, 'essais') + 1;
  for (const to of exitsFrom(s, u, getPoint(memo, 'danger') ?? mind.look ?? u.pos)) if (!giveOrder(s.ctx, u.id, { type: 'fuir', to })) return;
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
    if (isAnswering(s, u)) answered(s, mind);
    if (isSpent(s, mind, u)) { giveUp(s, mind, u, rival); return; }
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

// --- Ne pas s'acharner -----------------------------------------------------------------

/** L'équipe se défend : il compte ses coups de nouveau. */
export function answered(s: Scene, { memo }: Mind): void {
  memo.riposteA = s.now;
  memo.coups = 0;
}
/** Quelqu'un de l'équipe vise de son côté, même poings levés. */
function isAnswering(s: Scene, u: Unit): boolean {
  return s.team.some((o) => (isThreatening(o) || (o === s.player && o.vehicleId === null && s.ctx.state.player.intent.aiming))
    && distance(o.pos, u.pos) <= NPC.vision.range && Math.abs(angleDelta(o.heading, headingTo(o.pos, u.pos))) <= WATCH_CONE && sees(s, o.pos, u.pos));
}
/** Assez de coups portés à quelqu'un qui ne se défend pas. Trois ou quatre selon l'homme : aucun tirage, le reste du jeu n'en dépend pas. */
function isSpent(s: Scene, { memo }: Mind, u: Unit): boolean {
  const { blowsMin, blowsMax, idle } = NPC.restraint;
  return num(memo, 'coups') >= blowsMin + (u.id % (blowsMax - blowsMin + 1)) && s.now - num(memo, 'riposteA', -Infinity) >= idle;
}

const keepsShop = (u: Unit): boolean => u.enemy === 'epicier' || u.enemy === 'commercant';

/** Il en reste là. Dehors, il s'en va ; chez lui ou dans sa boutique, il ordonne de sortir. */
function giveUp(s: Scene, mind: Mind, u: Unit, rival: Unit): void {
  const { memo } = mind;
  if (mind.residentId !== null) addGrudge(s.ctx, mind.residentId, 'menace', memo.vuVisage === true);
  if (isHome(s, mind, u) || keepsShop(u) || isVigile(mind)) {
    react(s, mind, u, 'appeler', null, 'sommation');
    memo.sommeA = s.now + NPC.restraint.orderTime;
    // Il ne quittera pas les lieux, et la seule présence du chef ne le relance pas.
    memo.averti = memo.suite = true;
  } else {
    react(s, mind, u, 'fuir', null, 'renonce');
    setPoint(memo, 'quitte', rival.pos);
  }
  // Ni panique ni course : il reste debout et marche.
  if (u.ai) u.ai.mode = 'calme';
  u.targetId = null;
}

/** S'en va à pied. Attaqué, visé ou suivi, il se bat de nouveau ; sinon il ne revient pas. */
function leave(s: Scene, mind: Mind, u: Unit): void {
  const { memo } = mind, { chaseRange, chaseMove } = NPC.restraint, from = getPoint(memo, 'quitte')!;
  if (isAnswering(s, u)) answered(s, mind);
  const chased = s.team.some((o) => o.vehicleId === null && distance(o.pos, u.pos) <= chaseRange && distance(o.pos, from) >= chaseMove && sees(s, o.pos, u.pos));
  if (chased || num(memo, 'riposteA', -Infinity) > num(memo, 'depuis')) {
    react(s, mind, u, 'se_battre');
    answered(s, mind);
    return;
  }
  if (goneUp(s, u)) return;
  const to = getPoint(memo, 'sortie');
  if (!to) {
    const exit = exitsFrom(s, u, from).find((p) => go(s, u, p, false));
    if (exit) setPoint(memo, 'sortie', exit);
    // Nulle part où aller : il redevient un passant ordinaire.
    else { setPoint(memo, 'quitte', null); mind.suspicion = 0; setMode(s, mind, u, 'calme', null, null); }
    return;
  }
  // Hors de vue, `world` peut le retirer : seul un ordre de fuite le permet.
  if (u.order?.type !== 'fuir' && ((!u.visible && nearestTeam(s, u.pos) > FLEE_GAP) || !u.path.length)) giveOrder(s.ctx, u.id, { type: 'fuir', to });
}

/** Il attend que le chef sorte, puis appelle la police. */
function expel(s: Scene, mind: Mind, u: Unit): void {
  const { memo } = mind;
  if (isAnswering(s, u)) answered(s, mind);
  if (num(memo, 'riposteA', -Infinity) > num(memo, 'depuis')) {
    react(s, mind, u, 'se_battre');
    answered(s, mind);
    return;
  }
  const home = isHome(s, mind, u);
  const intruder = s.team.find((o) => (home ? isInside(s, o.pos) : distance(o.pos, u.pos) <= NPC.demand.range * AIM_REACH && sees(s, o.pos, u.pos)));
  if (!intruder) {
    delete memo.sommeA;
    mind.suspicion = 0;
    setMode(s, mind, u, 'calme', null, null);
    return;
  }
  setPoint(memo, 'danger', intruder.pos);
  mind.look = { ...intruder.pos };
  if (s.now < num(memo, 'sommeA')) return;
  memo.niveau = 1;
  delete memo.sommeA;
  if (memo.appele === true || memo.tait === true) react(s, mind, u, 'se_cacher');
  // Même réaction qu'avant : seul l'état change, sans nouvelle réplique.
  else { if (u.ai) u.ai.mode = 'panique'; startCall(s, mind, u.pos); }
}
