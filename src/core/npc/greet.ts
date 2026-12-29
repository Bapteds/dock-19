/**
 * Saluer quelqu'un que l'on croise. Il répond selon son humeur et ce qu'il pense du joueur, et s'en souvient un peu : une fois par jour et par
 * personne. Rien ici ne menace, n'inquiète ni ne se raconte. Seulement ceux du recensement : eux seuls ont un avis.
 */
import { NPC, PLAYER } from '../../data';
import { clockOf } from '../city';
import { promote } from '../crowd';
import { areHostile, distance, isActive, onPlacement, unitById } from '../query';
import { PLAYER_ID, type GameState, type Interaction, type NpcCommand, type RejectReason, type SimContext, type Unit, type Vec2, type Walker } from '../types';
import { getMap, homeById, inHome, lineOfSight } from '../world';
import { createMind, hold, openScene, temperOf } from './common';
import { gesture, moodOf, opinionOf, personOfUnit } from './people';
import { noteGreeting } from './people/facts';
import { seatOf } from './people/roster';
import { TALK, isCross, personMood } from './phone';

type Greeting = Extract<NpcCommand, { type: 'greet' }>;
type Target = Greeting['target'];

/** Il s'arrête et se tourne le temps de répondre, en secondes ; fâché, le temps d'un regard. */
const ANSWER = 1.8, GLARE = 0.8;
/** Sur un passage piéton, à cette marge près : là, personne ne s'arrête. */
const KERB = 0.5;
const BUSY: readonly Walker['action'][] = ['fuit', 'cache', 'mains_levees', 'telephone'];

export function playerOf(state: GameState): Unit | null {
  return state.mission?.sortie?.player && !state.mission.outcome
    ? (state.mission.units.find((u) => u.manId === PLAYER_ID && isActive(u)) ?? null) : null;
}
const today = (state: GameState): number => clockOf(state.time.now).day;
const dayKey = (personId: string): string => `salut_${personId}`;

/** Une arme en main, un visage caché, un corps dans les bras, ou quelqu'un tout près qui lui en veut. */
export function isAlarming(state: GameState, me: Unit): boolean {
  const { player, police, mission } = state;
  if (player.masked || player.bodyId !== null || player.intent.aiming || me.weapon.id !== 'poings') return true;
  return mission!.units.some((u) => isActive(u) && (areHostile(me, u) || (u.faction === 'civil' && u.ai?.mode === 'combat')) && (u.faction !== 'police' || police.level > 0)
    && distance(u.pos, me.pos) <= PLAYER.offers.threat && lineOfSight(state, getMap(), me.pos, u.pos));
}
/** Entré chez les gens sans y être invité : on ne salue pas ceux que l'on vole. */
export function isIntruding(state: GameState, me: Unit): boolean {
  const { active } = state.homes, home = active?.enteredBy ? homeById(getMap(), active.homeId) : null;
  return !!home && (home.kind === 'logement' || active!.enteredBy !== 'cle') && inHome(getMap(), home, me.pos);
}
/** Paisible : ni effrayé, ni inquiet, ni endormi, ni occupé par ce qui se passe dans la rue. */
function isPeaceful({ npc, city }: GameState, who: Unit | Walker): boolean {
  if ('look' in who) return !BUSY.includes(who.action) && who.memo.peur !== true;
  const mind = npc.minds[who.id];
  return !mind?.asleep && (mind?.mode ?? 'calme') === 'calme' && who.ai?.mode === 'calme' && !city.events.some((e) => e.unitIds.includes(who.id));
}
function find(state: GameState, target: Target): { who: Unit | Walker; personId: string } | null {
  let who: Unit | Walker | null, personId: string | null;
  if ('walkerId' in target) {
    who = state.crowd.walkers.find((w) => w.id === target.walkerId) ?? null;
    personId = who?.personId ?? null;
  } else {
    who = unitById(state, target.unitId);
    personId = who && who.faction === 'civil' && isActive(who) ? personOfUnit(state, who.id) : null;
  }
  return who && personId !== null && seatOf(state, personId) ? { who, personId } : null;
}

export function checkGreet(state: GameState, target: Target): RejectReason | null {
  const me = playerOf(state);
  if (!me || me.vehicleId !== null) return 'personnage_indisponible';
  const found = find(state, target);
  if (!found) return 'introuvable';
  const { who, personId } = found;
  if (('vehicleId' in who && who.vehicleId !== null) || isIntruding(state, me)) return 'inutile';
  if (distance(who.pos, me.pos) > NPC.demand.range || !lineOfSight(state, getMap(), me.pos, who.pos)) return 'hors_de_portee';
  if (state.people.memo[dayKey(personId)] === today(state)) return 'deja_fait';
  return isAlarming(state, me) || !isPeaceful(state, who) ? 'pas_au_calme' : null;
}

/** Il le connaît, et l'aime bien : son avis, celui de son quartier, et sa journée. */
function isWarm(state: GameState, personId: string): boolean {
  const mood = personMood(state, personId), own = opinionOf(state, personId);
  return own > 0 && (mood === 'content' || mood === 'neutre') && own + moodOf(state, seatOf(state, personId)!.districtId) * TALK.quarter > 0;
}

/** Il répond. Après `checkGreet`. */
export function applyGreet(ctx: SimContext, { target }: Greeting): RejectReason | null {
  const { state } = ctx, reason = checkGreet(state, target);
  if (reason) return reason;
  const { who, personId } = find(state, target)!, me = playerOf(state)!;
  // Au milieu de la rue, il répond en marchant : il reste dans la foule, qui sait traverser.
  const crossing = ctx.map.roads.crosswalks.some((c) => onPlacement(c, who.pos, KERB));
  const u = 'walkerId' in target ? (crossing ? null : promote(ctx, target.walkerId, 'role')) : unitById(state, target.unitId);
  if (!u && !crossing) return 'trop_de_monde';
  const cross = isCross(state, personId), warm = !cross && isWarm(state, personId);
  state.people.memo[dayKey(personId)] = today(state);
  ctx.emit({ type: 'greeted', unitId: u?.id ?? who.id, warm, pos: { ...who.pos } });
  // Il lui en veut : il passe son chemin, et un bonjour n'y change rien.
  if (cross) gesture(ctx, personId, who.pos, 'evite'); else noteGreeting(ctx, personId);
  if (!u || crossing) return null;
  const s = openScene(ctx, state.mission!), mind = state.npc.minds[u.id] ?? (u.enemy === 'passant' ? createMind(s, u, temperOf(s, u), null, false) : null);
  if (!mind) return null;
  mind.memo.salueA = s.now + (cross ? GLARE : ANSWER);
  mind.look = { ...me.pos };
  // Celui qui a un travail le continue : il tourne la tête sans quitter sa place ni son chemin.
  if (mind.residentId === null || mind.memo.trajet !== undefined) hold(s, u);
  return null;
}

/** « Saluer » : la personne paisible la plus proche, seulement quand rien ne s'y oppose. */
export function greetOffer(state: GameState): Interaction[] {
  const me = playerOf(state);
  if (!me || me.vehicleId !== null || !state.mission) return [];
  const near: { target: Target; who: string; pos: Vec2; gap: number }[] = [], { range } = NPC.demand;
  const add = (target: Target, who: string, pos: Vec2) => { const gap = distance(pos, me.pos); if (gap <= range) near.push({ target, who, pos, gap }); };
  for (const w of state.crowd.walkers) if (w.personId) add({ walkerId: w.id }, `p${w.id}`, w.pos);
  for (const u of state.mission.units) if (u.faction === 'civil' && isActive(u)) add({ unitId: u.id }, String(u.id), u.pos);
  if (!near.length || isAlarming(state, me)) return [];
  near.sort((a, b) => a.gap - b.gap);
  const best = near.find((n) => checkGreet(state, n.target) === null);
  return best ? [{ id: `personne:${best.who}:saluer`, label: 'Saluer', pos: { ...best.pos }, command: { type: 'greet', target: best.target }, reason: null }] : [];
}
