/**
 * Un mort a des proches. Colère, puis toujours un avertissement, puis l'attaque, jamais avant `vengeance.warningTime`.
 * Chaque avertissement peut se régler en parlant ou en payant : insister aide un peu, mais rien n'est jamais acquis (`maxChance`).
 */
import { COMBAT, CONTRACTS, GANGS } from '../../data';
import { addReputation } from '../crowd';
import { publishNews } from '../city';
import { addClue, caseById } from '../crime';
import { payFrom, priceReason } from '../economy';
import { linkUnit, linksOf, personOf, setFate, tell, whereIs } from '../npc';
import { createRng, seedRng } from '../rng';
import { distance, districtAt, isActive, isChiefDown, newId, noCost, streetAt, unitById, nearestStreet } from '../query';
import { callVehicle, dismissVehicle } from '../traffic';
import {
  GANG_IDS, VENGEANCE_ANSWERS, VENGEANCE_KINDS,
  type Contract, type ContractCommand, type EnemyId, type EntityId, type GameState, type GangId, type LinkKind, type MissionState,
  type RejectReason, type SimContext, type Unit, type Vec2, type Vengeance,
} from '../types';
import { roomFor, spawnEnemy } from '../world';
import { MORE } from './config';
import { PERIOD, chief, dismiss, hiddenNear, isHidden, num, post, town } from './common';
import { fight } from './fight';

const { vengeance: V } = CONTRACTS, X = MORE.vengeance, SIGHT = COMBAT.vision.range;

// ---------------------------------------------------------------------------
// Naissance
// ---------------------------------------------------------------------------

/** Victime de chaque affaire du joueur, le temps qu'elle se ferme : le dossier peut disparaître avant nous. */
const mournKey = (caseId: EntityId): string => `deuil_${caseId}`;
function start(
  ctx: SimContext, name: string, link: LinkKind, personId: string | null, caseId: EntityId | null, pos: Vec2 | null,
  kinds: readonly Vengeance['kind'][] = VENGEANCE_KINDS, answers: readonly Vengeance['answers'][number][] = VENGEANCE_ANSWERS,
): void {
  const { state, rng } = ctx, { vengeances } = state.contracts;
  if (vengeances.length >= V.max || (personId !== null && vengeances.some((v) => v.personId === personId))) return;
  const weights = Object.fromEntries(kinds.map((id) => [id, V.kinds[id].weight])) as Record<Vengeance['kind'], number>;
  vengeances.push({
    id: newId(state), kind: rng.weighted(weights), personId, name, link, caseId, stage: 'colere', warning: null,
    nextAt: state.time.now + rng.range(...V.delay), answers: [...answers], unitIds: [], memo: pos ? { x: pos.x, z: pos.z } : {},
  });
}
/**
 * Un habitant est mort par la faute du joueur : l'un de ses liens, la famille d'abord, les courageux plus que les autres.
 * `linksOf` garde les morts, et rend le remplaçant de qui n'est plus là : ni les uns, ni ceux arrivés depuis ne se vengent.
 */
function kin(ctx: SimContext, victimId: string, died: number, caseId: EntityId, pos: Vec2 | null): void {
  const { state, rng } = ctx, { now } = state.time;
  const known = linksOf(state, victimId).flatMap((l) => {
    const person = personOf(state, l.personId), where = whereIs(state, l.personId, now);
    const newcomer = l.personId.includes('~') && (state.people.list[l.personId.split('~')[0]]?.since ?? 0) > died;
    return l.personId !== victimId && person && where && where.activity !== 'absent' && !newcomer ? [{ ...l, person }] : [];
  });
  if (!known.length || !rng.chance(V.chance)) return;
  const weights = Object.fromEntries(known.map((k, i) => [String(i), X.linkWeights[k.kind] * X.boldMult[k.person.temper]]));
  const who = known[Number(rng.weighted(weights))];
  start(ctx, who.person.name, who.kind, who.personId, caseId, pos);
}
/** La cible d'un contrat n'est pas un habitant suivi : son proche est inventé, avec son nom de famille. */
export function mourn(ctx: SimContext, c: Contract, pos: Vec2): void {
  const { state } = ctx, file = state.crime.cases.find((f) => f.victim?.name === c.target.name) ?? null;
  if (!ctx.rng.chance(V.chance)) return;
  const seed = seedRng(c.id), rng = createRng(() => seed), { firstNames } = MORE.generator;
  const family = c.target.name.split(' ').slice(1).join(' ');
  const first = rng.pick([...firstNames.h, ...firstNames.f].filter((n) => !c.target.name.startsWith(n)));
  start(ctx, `${first} ${family}`, 'famille', null, file?.id ?? null, pos);
}

/** Trahi, un commanditaire peut envoyer ses hommes. Lui aussi prévient, et lui aussi peut être calmé. */
export function resent(ctx: SimContext, c: Contract): void {
  const { chance, kinds, answers } = X.client;
  if (ctx.rng.chance(chance)) start(ctx, CONTRACTS.clients[c.clientId].name, 'collegue', null, null, null, kinds, answers);
}

/** Un commanditaire trahi : personne n'est mort, et il n'écoute que `client.answers`. Reconnu à son nom, parties en cours comprises. Pour l'interface. */
export function answersOf(v: Vengeance): { client: boolean; answers: readonly Vengeance['answers'][number][] } {
  const client = v.personId === null && Object.values(CONTRACTS.clients).some((c) => c.name === v.name);
  return { client, answers: client ? X.client.answers : VENGEANCE_ANSWERS };
}

/** `person_fate` et `case_closed`, émis dans ce pas par `npc` et `crime`. */
export function hearDeaths(ctx: SimContext): void {
  const { state } = ctx, { memo, vengeances } = state.contracts;
  for (const e of [...ctx.events]) {
    if (e.type === 'person_fate') {
      if (e.fate !== 'vivant' && e.fate !== 'hopital') {
        for (const v of [...vengeances]) if (v.personId === e.personId) settle(ctx, v, null);
      }
      const file = caseById(state, e.caseId) ?? state.crime.cases.find((f) => f.victim?.personId === e.personId);
      if (e.fate !== 'mort' || !file?.byPlayer || memo[mournKey(file.id)] !== undefined) continue;
      memo[mournKey(file.id)] = e.personId;
      kin(ctx, e.personId, file.at, file.id, file.pos);
    } else if (e.type === 'case_closed') {
      // Affaire classée : ce que la justice n'a pas fait, quelqu'un peut vouloir le faire.
      const { id, at, byPlayer, outcome } = e.summary, victimId = memo[mournKey(id)];
      delete memo[mournKey(id)];
      if (typeof victimId === 'string' && byPlayer && X.outcomes.includes(outcome) && !vengeances.some((v) => v.caseId === id)) kin(ctx, victimId, at, id, caseById(state, id)?.pos ?? null);
    }
  }
}

// ---------------------------------------------------------------------------
// Déroulé
// ---------------------------------------------------------------------------

function settle(ctx: SimContext, v: Vengeance, answer: Vengeance['answers'][number] | null): void {
  const { contracts } = ctx.state;
  contracts.vengeances = contracts.vengeances.filter((o) => o !== v);
  dismiss(ctx, v.unitIds);
  if (typeof v.memo.voiture === 'number') dismissVehicle(ctx, v.memo.voiture);
  ctx.emit({ type: 'vengeance_settled', vengeanceId: v.id, answer });
}
/** À l'hôpital ou en prison, on ne peut pas répondre : la menace attend. */
const reachable = (state: GameState): boolean => state.player.status.kind === 'libre' && (state.phase === 'planque' || town(state) !== null);

export function stepVengeances(ctx: SimContext): void {
  const { state } = ctx, { contracts, time: { now, tick } } = state;
  for (const v of [...contracts.vengeances]) {
    const answer = VENGEANCE_ANSWERS.find((a) => a === v.memo.reglee);
    if (answer) makePeace(ctx, v, answer);
  }
  if (tick % PERIOD) return;
  const mission = town(state);
  for (const v of [...contracts.vengeances]) {
    if (v.stage !== 'attaque' && !reachable(state)) { v.nextAt += PERIOD * ctx.dt; continue; }
    if (v.stage === 'colere') {
      // Tant que personne n'a rien découvert, il ne sait pas encore.
      if (caseById(state, v.caseId)?.status === 'cache') v.nextAt = Math.max(v.nextAt, now + V.delay[0]);
      else if (now >= v.nextAt) warn(ctx, mission, v);
      continue;
    }
    if (v.stage === 'avertissement') {
      if (v.unitIds.length || typeof v.memo.voiture === 'number') follow(ctx, mission, v);
      if (now >= v.nextAt) strike(ctx, mission, v);
      continue;
    }
    // Les hommes envoyés. Le chef tombé, ou le temps passé, ils s'en vont.
    const men = v.unitIds.map((id) => unitById(state, id)).filter((u): u is Unit => u !== null && isActive(u));
    if (!mission || !men.length || isChiefDown(state) || now >= v.nextAt) { settle(ctx, v, null); continue; }
    for (const u of men) fight(ctx, mission, u, null, Infinity);
  }
}

/** Regard, message ou voiture qui suit. Le délai avant l'attaque ne part que d'ici. */
function warn(ctx: SimContext, mission: MissionState | null, v: Vengeance): void {
  const { state, rng } = ctx, me = chief(state);
  if (mission && !me) return;
  const wanted = mission ? rng.pick(['regard', 'message', 'voiture'] as const) : 'message';
  v.warning = 'message';
  if (me && wanted === 'voiture') {
    const id = callVehicle(ctx, { model: X.car, role: 'contrat', to: { ...me.pos }, from: null, siren: false, unitIds: [] });
    if (id !== null) { v.warning = 'voiture'; v.memo.voiture = id; }
  }
  if (me && mission && (wanted === 'regard' || (wanted === 'voiture' && v.warning === 'message'))) {
    const spot = roomFor(ctx, mission, 1) >= 1 ? hiddenNear(ctx, mission, me.pos, SIGHT, X.attackRange[0] / 2) : null;
    if (spot) {
      const u = spawnEnemy(ctx, mission, 'habitant', 'cible', spot, null, me.pos, nearestStreet(ctx.map, spot));
      const person = v.personId ? personOf(state, v.personId) : null;
      u.name = v.name;
      if (person) {
        u.model = person.model;
        // C'est vraiment lui : s'il meurt ici, `npc` et `crime` le savent.
        linkUnit(state, u.id, person.id);
      }
      v.unitIds = [u.id];
      v.warning = 'regard';
    }
  }
  v.stage = 'avertissement';
  v.memo.vuA = state.time.now;
  v.nextAt = state.time.now + rng.range(...V.warningTime);
  const seen = v.unitIds.length ? unitById(state, v.unitIds[0])?.pos : v.warning === 'voiture' ? me?.pos : null;
  ctx.emit({ type: 'vengeance_warned', vengeanceId: v.id, kind: v.kind, name: v.name, warning: v.warning, pos: seen ? { ...seen } : null });
}
/** Il s'approche, regarde, puis s'en va. */
function follow(ctx: SimContext, mission: MissionState | null, v: Vengeance): void {
  const { state } = ctx, me = chief(state), over = state.time.now >= num(v.memo, 'vuA') + X.lookTime;
  const u = v.unitIds.length ? unitById(state, v.unitIds[0]) : null;
  if (u && !isActive(u) && u.life !== 'parti') {
    // Le proche est tombé : plus personne pour se venger.
    if (u.life === 'mort') settle(ctx, v, null);
    return;
  }
  if (!mission || !u || over) {
    dismiss(ctx, v.unitIds);
    v.unitIds = [];
  } else if (me && u.ai?.role === 'cible') post(ctx, u, me.pos, false, X.attackRange[0] / 2);
  if (typeof v.memo.voiture === 'number' && over) { dismissVehicle(ctx, v.memo.voiture); delete v.memo.voiture; }
}

/** Ses hommes, ceux d'un gang rival pour une alliance. Un gang qui tient encore une rue, sinon le premier venu. */
function squadOf(ctx: SimContext, v: Vengeance): { squad: EnemyId[]; gang: GangId | null } {
  if (v.kind !== 'alliance') return { squad: X.squads[v.kind] ?? [], gang: null };
  const { streets } = ctx.state, held = ctx.map.streetIds.filter((id) => streets[id].owner === 'gang').map((id) => streets[id].gang);
  const gang = ctx.rng.pick(held.length ? held : GANG_IDS);
  return { squad: GANGS[gang].rivals ?? X.rivals[gang] ?? X.squads.embuscade ?? [], gang };
}
function strike(ctx: SimContext, mission: MissionState | null, v: Vengeance): void {
  const { state, map } = ctx, me = chief(state);
  const struck = (pos: Vec2 | null) => ctx.emit({ type: 'vengeance_struck', vengeanceId: v.id, kind: v.kind, pos: pos && { ...pos } });
  if (v.kind === 'denonciation') {
    const label = X.clue.replace('{nom}', v.name), at = typeof v.memo.x === 'number' ? { x: v.memo.x, z: num(v.memo, 'z') } : me?.pos ?? null;
    if (caseById(state, v.caseId)) addClue(ctx, v.caseId!, { kind: 'temoin', ref: v.personId, label, strength: X.clueStrength });
    if (at) tell(ctx, { kind: 'suspect', personIds: [], pos: at, weight: 1, aboutPlayer: true, subjectId: null, caseId: v.caseId });
    struck(null);
    settle(ctx, v, null);
    return;
  }
  // Il faut le trouver dehors : à la planque ou en voiture, ils attendent leur heure.
  if (!mission || !me || me.vehicleId !== null) return;
  const { squad, gang } = squadOf(ctx, v), [min, max] = X.attackRange;
  if (roomFor(ctx, mission, squad.length) < squad.length) return;
  const spot = hiddenNear(ctx, mission, me.pos, SIGHT, min);
  if (!spot || distance(spot, me.pos) > max || !isHidden(ctx, mission, spot, SIGHT)) return;
  dismiss(ctx, v.unitIds);
  const streetId = streetAt(map, spot);
  v.unitIds = squad.map((enemy) => spawnEnemy(ctx, mission, enemy, 'cible', spot, null, me.pos, nearestStreet(map, spot), gang ?? undefined).id);
  v.stage = 'attaque';
  v.nextAt = state.time.now + X.attackTime;
  if (v.kind === 'alliance') {
    addReputation(ctx, districtAt(map, me.pos), X.reputation, 'contrat');
    publishNews(ctx, { kind: 'gang', caseId: null, streetId, name: null, body: X.news, source: 'radio' });
  }
  struck(spot);
}

// ---------------------------------------------------------------------------
// Répondre
// ---------------------------------------------------------------------------

type Answer = Extract<ContractCommand, { type: 'answer_vengeance' }>;
export const chanceOf = (v: Vengeance, answer: Answer['answer']): number => Math.min(X.maxChance, V.answers[answer].success + X.failBonus * num(v.memo, 'essais'));

export function checkAnswer(state: GameState, { vengeanceId, answer }: Answer): RejectReason | null {
  const v = state.contracts.vengeances.find((o) => o.id === vengeanceId);
  if (!v || v.stage === 'colere') return 'introuvable';
  if (v.stage === 'attaque') return 'trop_tard';
  if (typeof v.memo.reglee === 'string') return 'inutile';
  if (!v.answers.includes(answer)) return 'deja_fait';
  if (answer === 'expliquer' && state.time.now < num(v.memo, 'encoreA')) return 'pas_encore_disponible';
  return priceReason(state, { ...noCost(), money: V.answers[answer].cost }, 'libre');
}
export function applyAnswer(ctx: SimContext, command: Answer): RejectReason | null {
  const { state } = ctx, reason = checkAnswer(state, command);
  if (reason) return reason;
  const v = state.contracts.vengeances.find((o) => o.id === command.vengeanceId)!, { answer } = command, { cost } = V.answers[answer];
  if (cost) payFrom(ctx, { ...noCost(), money: cost }, 'libre', 'contrat');
  if (!ctx.rng.chance(chanceOf(v, answer))) {
    v.memo.essais = num(v.memo, 'essais') + 1;
    // S'expliquer ne coûte rien et peut se retenter ; le reste ne sert qu'une fois.
    if (answer === 'expliquer') v.memo.encoreA = state.time.now + X.retry;
    else v.answers = v.answers.filter((a) => a !== answer);
    ctx.emit({ type: 'vengeance_warned', vengeanceId: v.id, kind: v.kind, name: v.name, warning: 'message', pos: null });
    return null;
  }
  v.memo.reglee = answer;
  return null;
}
/** Une réponse acceptée prend effet à l'étape suivante, pour que tous les modules l'entendent. */
function makePeace(ctx: SimContext, v: Vengeance, answer: Vengeance['answers'][number]): void {
  settle(ctx, v, answer);
  if (!v.personId) return;
  if (answer === 'eloigner') { setFate(ctx, v.personId, 'parti', null, v.caseId); return; }
  const at = chief(ctx.state)?.pos ?? (typeof v.memo.x === 'number' ? { x: v.memo.x, z: num(v.memo, 'z') } : { x: 0, z: 0 });
  tell(ctx, { kind: 'aide', personIds: [v.personId], pos: { ...at }, weight: 1, aboutPlayer: true, subjectId: null, caseId: null });
}

/** Ce qu'il a remarqué : celui qui le regarde, ceux qui viennent. */
export function threatMarks(state: GameState): { contractId: EntityId; what: 'menace'; pos: Vec2; label: string }[] {
  return state.contracts.vengeances.flatMap((v) => (v.stage === 'colere' ? [] : v.unitIds.flatMap((id) => {
    const u = unitById(state, id);
    return u && isActive(u) && u.visible ? [{ contractId: v.id, what: 'menace' as const, pos: { ...u.pos }, label: v.name }] : [];
  })));
}
