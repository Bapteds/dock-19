/**
 * Ce que les gens retiennent et se racontent. Un fait devient un souvenir, puis une rumeur qui passe de lien en lien, perd de
 * la vérité à chaque bouche et finit en peur, en respect ou en renseignement pour la police.
 */
import { CRIME, PEOPLE } from '../../../data';
import DATA from '../../../data/people.json';
import { caseById, addClue } from '../../crime';
import { addReputation } from '../../crowd/reputation';
import { V4_OPEN, clamp, distance, districtAt, newId, streetAt } from '../../query';
import type { DistrictId, Fact, FactKind, GameState, Memory, PersonState, Rumor, SimContext } from '../../types';
import { legAt, placePos } from './day';
import { currentId, isGone, personAt, recordOf, rosterOf, seatOf, type Seat } from './roster';

const { memory: MEMORY } = PEOPLE, MIND = DATA.memory, RUMOR = DATA.rumors, NEAR = DATA.witness;
/** Au plus près, un nombre court pèse moins dans la sauvegarde. */
const short = (n: number, digits: number) => Number(n.toFixed(digits));
/** Bouches gardées en mémoire par rumeur. */
const CARRIERS = 24;
/** Une rumeur s'éteint quand il n'en reste presque rien de vrai. */
const WORN = 0.05;

const carriersKey = (r: Pick<Rumor, 'id'>) => `r_${r.id}`;
/** Quartiers où elle est déjà passée. */
const placesKey = (r: Pick<Rumor, 'id'>) => `q_${r.id}`;
/** Ce qu'elle pèse, et si la police l'a déjà entendue. */
const weightKey = (r: Pick<Rumor, 'id'>) => `w_${r.id}`;
const clueKey = (r: Pick<Rumor, 'id'>) => `p_${r.id}`;
const words = (state: GameState, key: string): string[] => String(state.people.memo[key] ?? '').split(',').filter(Boolean);

function forgetRumor(state: GameState, rumor: Rumor): void {
  const { people } = state;
  people.rumors = people.rumors.filter((r) => r !== rumor);
  for (const key of [carriersKey(rumor), placesKey(rumor), weightKey(rumor), clueKey(rumor), `x_${rumor.id}`, `z_${rumor.id}`]) delete people.memo[key];
}

const sameFact = (a: Pick<Memory, 'kind' | 'at' | 'personId'>, b: Pick<Memory, 'kind' | 'at' | 'personId'>) => a.kind === b.kind && a.personId === b.personId
  && Math.abs(a.at - b.at) <= RUMOR.mergeTime;

/** Range un souvenir : le même fait n'est retenu qu'une fois, et les moins marquants s'effacent. */
function remember(rec: PersonState, m: Memory): boolean {
  const known = rec.memories.find((o) => sameFact(o, m));
  if (known) {
    known.weight = Math.max(known.weight, m.weight);
    known.hops = Math.min(known.hops, m.hops);
    known.caseId ??= m.caseId;
    if (m.aboutPlayer && !known.aboutPlayer) { known.aboutPlayer = true; return true; }
    return false;
  }
  rec.memories.push(m);
  if (rec.memories.length > MEMORY.max) {
    rec.memories.sort((a, b) => b.weight - a.weight || b.at - a.at);
    rec.memories.length = MEMORY.max;
  }
  return true;
}
function judge(rec: PersonState, kind: FactKind, weight: number): void {
  rec.opinion = short(clamp(rec.opinion + MEMORY.opinion[kind] * weight, -100, 100), 1);
}

/** On l'a salué : son avis monte un peu. Le souvenir passe derrière ce qui marque, personne n'en parle, aucune rumeur n'en sort. */
export function noteGreeting({ state }: SimContext, personId: string): void {
  const seat = seatOf(state, personId);
  if (!seat || isGone(state.people.list[seat.key])) return;
  const rec = recordOf(state, seat.key);
  remember(rec, { kind: 'salut', at: short(state.time.now, 1), weight: DATA.weights.salut, aboutPlayer: true, personId: null, caseId: null, hops: 0 });
  judge(rec, 'salut', 1);
}

/** Ceux qui vivent ou travaillent autour de ce point, les plus proches d'abord. */
export function around(state: GameState, pos: Fact['pos'], range: number, max: number): Seat[] {
  const { seats } = rosterOf();
  const gap = (s: Seat) => Math.min(distance(placePos(s.buildingId), pos), s.workplaceId ? distance(placePos(s.workplaceId), pos) : Infinity);
  return seats.map((s) => ({ s, d: gap(s) })).filter(({ s, d }) => d <= range && !isGone(state.people.list[s.key]))
    .sort((a, b) => a.d - b.d || a.s.index - b.s.index).slice(0, max).map(({ s }) => s);
}

/** Un fait arrive aux oreilles de quelqu'un. Voir `index.ts`. */
export function tell(ctx: SimContext, fact: Fact): void {
  if (!V4_OPEN) return;
  const { state } = ctx, { people } = state;
  const at = short(state.time.now, 1), weight = clamp(fact.weight, 0, 1);
  let heard = fact.personIds.map((id) => seatOf(state, id)).filter((s): s is Seat => s !== null && !isGone(people.list[s.key]));
  if (!fact.personIds.length) heard = around(state, fact.pos, NEAR.neighborhood, NEAR.neighbors);
  if (!heard.length || weight <= 0) return;
  for (const seat of heard) {
    const rec = recordOf(state, seat.key);
    const fresh = remember(rec, {
      kind: fact.kind, at, weight: short(weight, 3), aboutPlayer: fact.aboutPlayer, personId: fact.subjectId, caseId: fact.caseId, hops: 0,
    });
    if (fresh && fact.aboutPlayer) judge(rec, fact.kind, weight);
  }
  if (weight < RUMOR.startWeight) return;
  const known = people.rumors.find((r) => sameFact(r, { kind: fact.kind, at, personId: fact.subjectId }) && r.streetId === streetAt(ctx.map, fact.pos))
    // Deux témoins, ou `crime` après nous : le même acte ne fait pas deux rumeurs.
    ?? people.rumors.find((r) => r.kind === fact.kind && Math.abs(r.at - at) <= RUMOR.mergeTime && (r.personId === null || fact.subjectId === null)
      && distance({ x: Number(people.memo[`x_${r.id}`] ?? Infinity), z: Number(people.memo[`z_${r.id}`] ?? Infinity) }, fact.pos) <= RUMOR.mergeRange);
  if (known) {
    known.caseId ??= fact.caseId;
    known.personId ??= fact.subjectId;
    known.aboutPlayer ||= fact.aboutPlayer;
    carry(state, known, heard.map((s) => s.key));
    return;
  }
  const kindly = MEMORY.opinion[fact.kind] > 0;
  // Qui respecte le clan ne va pas trouver la police.
  const quiet = heard.every((s) => (people.list[s.key]?.opinion ?? 0) >= RUMOR.quietAbove);
  const rumor: Rumor = {
    id: newId(state), kind: fact.kind, at, districtId: districtAt(ctx.map, fact.pos), streetId: streetAt(ctx.map, fact.pos), aboutPlayer: fact.aboutPlayer,
    personId: fact.subjectId, caseId: fact.caseId, truth: 1, heard: heard.length, nextAt: state.time.now + ctx.rng.range(...PEOPLE.rumors.interval),
    effect: kindly ? 'respect' : fact.aboutPlayer && !quiet && ctx.rng.chance(RUMOR.policeChance) ? 'police' : 'peur',
  };
  people.rumors.push(rumor);
  people.memo[weightKey(rumor)] = short(weight, 2);
  people.memo[`x_${rumor.id}`] = short(fact.pos.x, 0);
  people.memo[`z_${rumor.id}`] = short(fact.pos.z, 0);
  carry(state, rumor, heard.map((s) => s.key));
  while (people.rumors.length > RUMOR.max) forgetRumor(state, people.rumors.reduce((a, b) => (b.truth < a.truth ? b : a)));
}
function carry(state: GameState, rumor: Rumor, keys: readonly string[]): void {
  const list = words(state, carriersKey(rumor));
  for (const k of keys) if (!list.includes(k)) list.push(k);
  state.people.memo[carriersKey(rumor)] = list.slice(-CARRIERS).join(',');
}
/** À chaque pas, sans rien faire tant qu'aucune rumeur n'est à l'heure. */
export function stepRumors(ctx: SimContext): void {
  const { state } = ctx;
  for (const rumor of state.people.rumors) {
    if (state.time.now < rumor.nextAt) continue;
    pass(ctx, rumor);
    return; // une par pas suffit
  }
}

/** Une bouche de plus : quelques-uns de ceux qui savent en parlent à leurs proches, voisins ou collègues. */
function pass(ctx: SimContext, rumor: Rumor): void {
  const { state, rng } = ctx, { people } = state, { seats, byKey } = rosterOf(), { links } = PEOPLE;
  const knows = (s: Seat) => people.list[s.key]?.memories.some((m) => sameFact(m, rumor)) === true;
  const reached = words(state, placesKey(rumor)), weight = Number(people.memo[weightKey(rumor)] ?? RUMOR.startWeight);
  const tellers = words(state, carriersKey(rumor)).map((k) => byKey.get(k)).filter((s): s is Seat => !!s && !isGone(people.list[s.key]));
  const told: Seat[] = [];
  let teller: Seat | null = null;
  const bond = { famille: links.familyWeight, voisin: links.neighborWeight, collegue: links.colleagueWeight };
  const open = new Set<Seat>();
  for (let n = 0; n < RUMOR.listeners; n++) {
    const choices = new Map<string, { from: Seat; to: Seat; w: number }>();
    for (const from of tellers) {
      for (const l of from.links) {
        const to = seats[l.to], w = bond[l.kind];
        if (open.has(to) || isGone(people.list[to.key]) || people.list[to.key]?.fate === 'prison' || knows(to)) continue;
        const asleep = [from, to].some((s) => legAt(s, personAt(s, people.list[s.key]?.generation ?? 0), state.time.now).leg.activity === 'dort');
        const far = to.districtId === rumor.districtId || (to.districtId !== null && reached.includes(to.districtId)) ? 1 : RUMOR.newDistrictMult;
        const known = choices.get(to.key), total = w * far * (asleep ? RUMOR.asleepMult : 1);
        if (!known || known.w < total) choices.set(to.key, { from, to, w: total });
      }
    }
    if (!choices.size) break;
    const choice = choices.get(rng.weighted(Object.fromEntries([...choices].map(([k, c]) => [k, c.w]))))!;
    open.add(choice.to);
    told.push(choice.to);
    teller ??= choice.from;
  }
  rumor.truth = short(rumor.truth - RUMOR.truthLoss * rng.range(0.7, 1.3), 3);
  rumor.nextAt = state.time.now + rng.range(...PEOPLE.rumors.interval);
  rumor.heard += told.length;
  if (rumor.truth < RUMOR.wrongUnder) rumor.aboutPlayer = false;
  const hops = Math.round((1 - rumor.truth) / RUMOR.truthLoss);
  for (const seat of told) {
    const rec = recordOf(state, seat.key), w = short(weight * MIND.carry ** hops, 3);
    const fresh = remember(rec, { kind: rumor.kind, at: rumor.at, weight: w, aboutPlayer: rumor.aboutPlayer, personId: rumor.personId, caseId: rumor.caseId, hops });
    if (fresh && rumor.aboutPlayer) judge(rec, rumor.kind, w * MIND.hearsay * Math.max(0, rumor.truth));
  }
  carry(state, rumor, told.map((s) => s.key));

  // Là où elle arrive pour la première fois, elle change ce que le quartier pense.
  const districts: DistrictId[] = [];
  for (const id of [rumor.districtId, ...told.map((s) => s.districtId)]) if (id !== null && !reached.includes(id) && !districts.includes(id)) districts.push(id);
  for (const id of districts) {
    ctx.emit({ type: 'rumor_spread', rumorId: rumor.id, kind: rumor.kind, districtId: id, effect: rumor.effect, aboutPlayer: rumor.aboutPlayer, caseId: rumor.caseId });
    if (rumor.aboutPlayer) addReputation(ctx, id, (rumor.effect === 'respect' ? 1 : -1) * RUMOR.reputation * weight * rumor.truth, 'rumeur');
  }
  people.memo[placesKey(rumor)] = [...reached, ...districts].join(',');
  if (rumor.effect === 'police' && rumor.aboutPlayer && teller) inform(ctx, rumor, teller);
  if (rumor.truth <= WORN || !told.length) forgetRumor(state, rumor);
}

/** Un renseignement par rumeur, donné par quelqu'un que le joueur peut retrouver. */
function inform(ctx: SimContext, rumor: Rumor, teller: Seat): void {
  const { state } = ctx, { memo } = state.people;
  if (memo[clueKey(rumor)] === true) return;
  const file = caseById(state, rumor.caseId) ?? state.crime.cases.find((c) => c.streetId !== null && c.streetId === rumor.streetId && Math.abs(c.at - rumor.at) <= RUMOR.mergeTime);
  if (!file || file.status === 'juge' || file.status === 'classe') return;
  memo[clueKey(rumor)] = true;
  const id = currentId(state, teller), { name } = personAt(teller, state.people.list[teller.key]?.generation ?? 0);
  addClue(ctx, file.id, { kind: 'temoin', ref: id, label: `Rumeur : ${name} en a parlé`, strength: Math.round(CRIME.clues.strength.temoin * RUMOR.clueMult * rumor.truth) });
}

/** Le temps passe pour un habitant : ce qui ne marque pas s'oublie, les avis s'adoucissent. */
export function fadeMemories(rec: PersonState, seconds: number): void {
  const lost = (MEMORY.fadePerMinute * seconds) / 60;
  for (const m of rec.memories) m.weight = short(m.weight - lost, 4);
  if (rec.memories.some((m) => m.weight <= 0)) rec.memories = rec.memories.filter((m) => m.weight > 0);
  if (rec.opinion) {
    const drift = (MIND.opinionDriftPerMinute * seconds) / 60;
    rec.opinion = Math.abs(rec.opinion) <= drift ? 0 : short(rec.opinion - Math.sign(rec.opinion) * drift, 3);
  }
}

const moods = new WeakMap<object, { at: number; values: Partial<Record<DistrictId, number>> }>();
/** Réputation, et ce dont on se souvient encore. Recalculée une fois par seconde au plus, quel que soit le nombre d'appels. */
export function moodOf(state: GameState, districtId: DistrictId | null): number {
  if (districtId === null) return 0;
  const { people } = state, at = Math.floor(state.time.now);
  let known = moods.get(people);
  if (!known || known.at !== at) moods.set(people, (known = { at, values: {} }));
  const old = known.values[districtId];
  if (old !== undefined) return old;
  const { byKey } = rosterOf();
  let recent = 0;
  for (const key in people.list) {
    if (byKey.get(key)?.districtId !== districtId) continue;
    // Une peur sans coupable vide les rues aussi, mais moitié moins.
    for (const m of people.list[key].memories) recent += (MEMORY.opinion[m.kind] / 100) * m.weight * (m.aboutPlayer ? 1 : 0.5) / (1 + m.hops);
  }
  const { recent: scale, recentMax } = DATA.mood;
  return (known.values[districtId] = clamp(state.districts[districtId].reputation / 100 + clamp(recent / scale, -recentMax, recentMax), -1, 1));
}
