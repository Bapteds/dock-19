/**
 * Téléphone, côté habitants. Propriétaire : dev-pnj. Lu par `phone` et par `senses.ts`, seulement si `PHONE_OPEN`.
 * Au bout du fil, il se comporte comme dans la rue : mêmes horaires, même rancune, même peur. `phone-talk.ts` : ce qu'il raconte.
 * Tout est pur : ni état écrit, ni `ctx.rng`. Et rien ne dit au joueur ce qu'il ne peut pas savoir : un mort que personne n'a trouvé
 * ne répond pas, comme quelqu'un d'occupé.
 */
import { PEOPLE, PHONE } from '../../data';
import DATA from '../../data/people.json';
import { stainMult } from '../crime';
import { phoneGlow } from '../phone/read';
import { V4_OPEN, clamp, isActive } from '../query';
import { PLAYER_ID, type Contact, type ContactMood, type FactKind, type GameState, type NoAnswerReason, type PersonState, type TemperId, type Unit, type Walker } from '../types';
import { getMap } from '../world';
import { legAt, staysIn } from './people/day';
import { moodOf } from './people/facts';
import { isGone, personAt, rosterOf, seatOf, split, type Seat } from './people/roster';
import { personOfUnit } from './people/scene';
import { rumorLines } from './phone-talk';
import { rngOf } from './residents';
import { isThreatening, lightAt } from './senses';
import { grudgeOf } from './witness';

export { lifeMessage, rumorLines } from './phone-talk';

/** Réglages, à remplacer par `npc` dans `phone.json` : une clé absente garde la valeur d'ici. */
const DEFAULTS = {
  /** Au travail, part des heures où il peut décrocher quand même. */
  workAnswer: { bureau: 0.3, boutique: 0.45, nuit: 0.2, retraite: 1, sans: 1 },
  /** Opinion à partir de laquelle une rancune est oubliée. */
  forgiven: 15,
  /** Secondes pendant lesquelles un événement pèse sur son humeur, et poids du souvenir à partir duquel il compte. */
  freshFor: 900, marks: 0.3,
  /** Opinion demandée pour donner son numéro, selon le caractère. L'avis du quartier s'y ajoute, multiplié par `quarter`. */
  number: { peureux: 5, cooperatif: -5, courageux: 0, bagarreur: 0, malin: 5 } as Record<TemperId, number>,
  quarter: 30,
  /** Recherche à partir de laquelle personne ne le donne. */
  wanted: 2,
  /** Sonnerie : ce qu'un dormeur en entend, et à quel point elle inquiète. */
  ringAsleep: 0.8, ringMult: 1.5,
  /** Rumeurs : sous cette part de vrai, le lieu devient vague. `heard` : bouches avant qu'elle arrive aux hommes du clan. */
  vague: 0.6, heard: 6,
  /** Secondes avant de reparler du même sujet. */
  repeatAfter: 3600,
};
export const TALK: typeof DEFAULTS = { ...DEFAULTS, ...(PHONE as { npc?: Partial<typeof DEFAULTS> }).npc };

const bossOf = (state: GameState): Unit | null => state.mission?.units.find((u) => u.manId === PLAYER_ID && isActive(u)) ?? null;

/** Multiplie la vitesse à laquelle on remarque le personnage : l'écran l'éclaire (`phone.phoneGlow`) dans le noir. 1 : rien. Pure. */
export function glowNotice(state: GameState): number {
  if (phoneGlow(state) <= 0) return 1;
  const me = bossOf(state), { noticeMult, darkUnder } = PHONE.glow;
  return me && me.vehicleId === null && lightAt(state, getMap(), me.pos) < darkUnder ? noticeMult : 1;
}

// ---------------------------------------------------------------------------
// Où il en est
// ---------------------------------------------------------------------------

/** Mort, et le joueur peut le savoir : de sa main, corps trouvé, ou deuil commencé. */
function isKnownDead(state: GameState, seat: Seat, rec: PersonState): boolean {
  const note = state.people.memo[`m_${seat.key}`];
  if (note === undefined) return true;
  const { name } = personAt(seat, rec.generation), id = rec.generation ? `${seat.key}~${rec.generation}` : seat.key;
  const file = state.crime.cases.find((c) => c.id === note || c.victim?.personId === id);
  if (file) return file.byPlayer || file.discovery.stage === 'trouve';
  return state.crime.archive.some((c) => c.id === note || (c.victim === name && c.byPlayer));
}
/**
 * Pour `Contact.gone` : 'mort' ou 'parti' quand le joueur peut l'apprendre, sinon null. Ne pas se fier à `person_fate`, qui dit la
 * vérité tout de suite. Pure.
 */
export function personGone(state: GameState, personId: string): 'mort' | 'parti' | null {
  if (!V4_OPEN) return null;
  const { key, generation } = split(personId), seat = rosterOf().byKey.get(key);
  if (!seat) return 'parti';
  const rec = state.people.list[key];
  if (generation !== (rec?.generation ?? 0)) {
    // Quelqu'un d'autre a pris sa place : son histoire est finie.
    const { name } = personAt(seat, generation);
    return state.crime.cases.some((c) => c.kind === 'meurtre' && c.victim?.personId === personId) || state.crime.archive.some((c) => c.kind === 'meurtre' && c.victim === name) ? 'mort' : 'parti';
  }
  if (rec?.fate === 'mort') return isKnownDead(state, seat, rec) ? 'mort' : null;
  return rec?.fate === 'parti' ? 'parti' : null;
}

/** Son corps dans la rue ou chez lui, debout ou à terre. */
function bodyOf(state: GameState, personId: string): Walker | Unit | null {
  return state.crowd.walkers.find((w) => w.personId === personId)
    ?? state.mission?.units.find((u) => u.faction === 'civil' && u.life !== 'parti' && personOfUnit(state, u.id) === personId) ?? null;
}
const BUSY: readonly Walker['action'][] = ['fuit', 'cache', 'mains_levees'];

/** Il l'évite dans la rue, il ne décroche pas non plus : trop mauvaise opinion, ou un tort dont il a vu l'auteur. */
export function isCross(state: GameState, personId: string): boolean {
  const seat = seatOf(state, personId), opinion = seat ? state.people.list[seat.key]?.opinion ?? 0 : 0;
  return opinion <= DATA.acts.avoidAt || (grudgeOf(state, personId)?.sawFace === true && opinion < TALK.forgiven);
}

/**
 * Pourquoi cet habitant ne répondrait pas : ce qu'il fait vraiment, son sort, sa rancune. null : il décroche. Pure.
 * `mort` veut dire « ce numéro ne sert plus » : mort connu, ou parti pour de bon (`personGone`). `travaille` : occupé, au travail ou non.
 */
export function personAnswer(state: GameState, personId: string): NoAnswerReason | null {
  if (!V4_OPEN) return null;
  if (personGone(state, personId)) return 'mort';
  const seat = seatOf(state, personId);
  if (!seat) return 'mort';
  const { now } = state.time, rec = state.people.list[seat.key], person = personAt(seat, rec?.generation ?? 0);
  const { leg, day, hour } = legAt(seat, person, now);
  // Personne ne sait ce qui lui est arrivé : il ne répond pas, c'est tout.
  if (isGone(rec)) return leg.activity === 'dort' ? 'dort' : 'travaille';
  if (rec && rec.fate !== 'vivant' && (rec.until === null || now < rec.until)) return rec.fate === 'prison' ? 'en_prison' : 'blesse';

  const body = bodyOf(state, personId);
  let awake = false;
  if (body && 'look' in body) {
    if (BUSY.includes(body.action)) return 'travaille';
    awake = true;
  } else if (body) {
    const mind = state.npc.minds[body.id];
    if (!isActive(body)) return 'blesse';
    if (mind?.asleep) return 'dort';
    if (mind && mind.mode !== 'calme') return 'travaille';
    awake = true;
  }
  if (!awake && leg.activity === 'dort') return 'dort';
  if (isCross(state, personId)) return 'fache';
  // Au travail, il a des moments creux : les mêmes toute l'heure, pour lui.
  const works = leg.activity === 'travail' && !leg.next && !staysIn(state, seat, now);
  return works && !rngOf(`pause:${personId}:${day}:${Math.floor(hour)}`).chance(TALK.workAnswer[person.job]) ? 'travaille' : null;
}

const SAD: ReadonlySet<FactKind> = new Set<FactKind>(['meurtre', 'violence', 'menace', 'vol', 'corps', 'disparition', 'deuil']);

/** Son humeur au bout du fil : opinion, deuil, souvenirs récents. Pure. */
export function personMood(state: GameState, personId: string): ContactMood {
  const seat = V4_OPEN ? seatOf(state, personId) : null, rec = seat ? state.people.list[seat.key] : undefined;
  if (!seat || isGone(rec)) return 'neutre';
  const { now } = state.time;
  // Un peureux n'ose pas se fâcher.
  if (isCross(state, personId)) return personAt(seat, rec?.generation ?? 0).temper === 'peureux' ? 'inquiet' : 'fache';
  if (!rec) return 'neutre';
  if (rec.mourningUntil > now || rec.fate !== 'vivant') return 'inquiet';
  const fresh = rec.memories.filter((m) => now - m.at <= TALK.freshFor && m.weight >= TALK.marks);
  const relation = (rec.opinion + 100) / 2, { coldUnder, gladOver } = PHONE.relation;
  if (relation < coldUnder || fresh.some((m) => SAD.has(m.kind))) return 'inquiet';
  return relation > gladOver || fresh.some((m) => m.aboutPlayer && PEOPLE.memory.opinion[m.kind] > 0) ? 'content' : 'neutre';
}

/** Il se souvient de quelque chose que le joueur ne lit pas encore dans Actus : avoir son numéro sert à l'apprendre. Pure. */
export function hasNews(state: GameState, personId: string): boolean {
  const seat = V4_OPEN ? seatOf(state, personId) : null, { phone } = state;
  if (!seat || !state.people.rumors.length || !state.people.list[seat.key]?.memories.length) return false;
  const known = new Set(rumorLines(state).map((r) => r.key)), friend = { ref: { type: 'habitant', personId }, metAt: 0, hasNumber: true, gone: null } as unknown as Contact;
  return rumorLines({ ...state, phone: { ...phone, contacts: [...phone.contacts, friend] } }).some((r) => !known.has(r.key));
}
/**
 * Il accepte de donner son numéro. Face à face seulement : il est là, réveillé, tranquille, et le personnage ne fait pas peur (ni
 * cagoule, ni arme levée, ni tache, ni police à ses trousses). Un inconnu juge d'après ce que dit son quartier. Pure.
 */
export function givesNumber(state: GameState, personId: string): boolean {
  const me = bossOf(state), seat = V4_OPEN ? seatOf(state, personId) : null, body = me && seat ? bodyOf(state, personId) : null;
  if (!me || !seat || !body) return false;
  if ('look' in body) {
    if (BUSY.includes(body.action) || body.memo.peur === true) return false;
  } else if (!isActive(body) || state.npc.minds[body.id]?.asleep || (state.npc.minds[body.id]?.mode ?? 'calme') !== 'calme') return false;
  if (state.player.masked || isThreatening(me) || stainMult(state) > 1 || state.police.level >= TALK.wanted || isCross(state, personId)) return false;
  const mood = moodOf(state, seat.districtId), rec = state.people.list[seat.key];
  if (mood <= DATA.mood.closeAt) return false;
  return clamp((rec?.opinion ?? 0) + mood * TALK.quarter, -100, 100) >= TALK.number[personAt(seat, rec?.generation ?? 0).temper];
}
