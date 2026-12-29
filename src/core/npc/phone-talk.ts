/**
 * Ce que les gens racontent au téléphone : rumeurs d'Actus et messages de vie. Propriétaire : dev-pnj. Pur, sans phrase : des clés de
 * `phone-texts.json`. Une clé qui n'y est pas écrite n'est jamais proposée.
 *
 * Rien n'est inventé sur ce qui s'est passé : chaque sujet qui parle d'un fait vient d'un souvenir, d'une rumeur ou d'un état réel.
 * Un crime ne désigne le joueur que si quelqu'un l'a vraiment vu (docs/DECISIONS.md, « Police : coupable inconnu »).
 */
import { CLOCK, DISTRICTS, PHONE, PHONE_TEXTS, STREETS } from '../../data';
import DATA from '../../data/people.json';
import { clockOf } from '../city';
import { isNamed } from '../crime';
import { V4_OPEN, manById, inSentence, placeOf, type Where } from '../query';
import {
  STREET_IDS, type ContactRef, type DistrictId, type FactKind, type GameState, type Memory, type PersonState, type Rumor, type ShopId, type StreetId, type TextRef,
} from '../types';
import { getMap } from '../world';
import { legAt, planOf, staysIn } from './people/day';
import { currentId, isGone, personAt, rosterOf, seatOf, split, type Seat } from './people/roster';
import { TALK, isCross } from './phone';

type Params = TextRef['params'];
const isWritten = (key: string): boolean => (PHONE_TEXTS.lines[key]?.length ?? 0) > 0;

/** « la rue du Casino », « le quai des Brumes ». */
const streetName = (at: StreetId | Where): string => inSentence(typeof at === 'string' ? STREETS[at].name : placeOf(getMap(), at));
/** « le Port », « les Lilas », « le Centre-ville ». */
const quarterName = (id: DistrictId | null): string => (id === null ? 'la campagne' : inSentence(DISTRICTS[id].name));
/** Nom d'un habitant dont on parle, même déjà remplacé. */
function nameOf(personId: string | null): string | null {
  if (personId === null) return null;
  const { key, generation } = split(personId), seat = rosterOf().byKey.get(key);
  return seat ? personAt(seat, generation).name : null;
}
/** Vivant, en ville et libre : il peut parler. */
const isAround = (rec: PersonState | undefined): boolean => (rec?.fate ?? 'vivant') === 'vivant';

// ---------------------------------------------------------------------------
// Rumeurs
// ---------------------------------------------------------------------------

/** Actes de la police : personne ne les attribue au joueur sans l'avoir vu. */
const CRIMES: ReadonlySet<FactKind> = new Set<FactKind>(['meurtre', 'violence', 'vol', 'corps', 'disparition']);
const isSame = (a: Pick<Memory, 'kind' | 'at' | 'personId'>, b: Pick<Memory, 'kind' | 'at' | 'personId'>): boolean =>
  a.kind === b.kind && Math.abs(a.at - b.at) <= DATA.rumors.mergeTime && (a.personId === b.personId || a.personId === null || b.personId === null);

/** On peut lui répéter que c'est lui : quelqu'un était là et l'a vu, ou la police a déjà son nom. */
function pointsAtHim(state: GameState, fact: Pick<Rumor, 'kind' | 'at' | 'aboutPlayer' | 'caseId'>, streetId: StreetId | null): boolean {
  if (!fact.aboutPlayer) return false;
  if (!CRIMES.has(fact.kind) && fact.caseId === null) return true;
  const file = state.crime.cases.find((c) => (fact.caseId !== null ? c.id === fact.caseId
    : c.byPlayer && Math.abs(c.at - fact.at) <= DATA.rumors.mergeTime && (streetId === null || c.streetId === streetId)));
  return file !== undefined && file.byPlayer && (file.memo.vu === true || file.memo.expose === true || isNamed(file));
}

/** Ceux que le joueur connaît et qui lui parlent encore : habitants du répertoire, commerçants déjà approchés. */
function acquaintances(state: GameState): Seat[] {
  const { byKey } = rosterOf(), out = new Set<Seat>();
  const add = (seat: Seat | null | undefined) => { if (seat && byKey.has(seat.key) && isAround(state.people.list[seat.key]) && !isCross(state, currentId(state, seat))) out.add(seat); };
  for (const { ref, metAt, hasNumber, gone } of state.phone.contacts) {
    if (gone !== null || (metAt === null && !hasNumber)) continue;
    if (ref.type === 'habitant') add(seatOf(state, ref.personId));
    else if (ref.type === 'commerce') add(keeperOf(state, ref.shopId));
  }
  for (const shop of getMap().shops) if (state.shops[shop.id].status === 'protege') add(keeperOf(state, shop.id));
  return [...out];
}
function keeperOf(state: GameState, shopId: ShopId): Seat | null {
  const shop = getMap().shops.find((s) => s.id === shopId);
  return (shop && rosterOf().staff.get(shop.buildingId)?.find((s) => !isGone(state.people.list[s.key]))) ?? null;
}
/** Quartiers où ses hommes traînent : la planque et les rues tenues. */
function homeQuarters(state: GameState): Set<DistrictId> {
  const { streets, hideout } = getMap(), out = new Set<DistrictId>([streets[hideout.streetId].districtId]);
  for (const id of STREET_IDS) if (state.streets[id].owner === 'joueur') out.add(streets[id].districtId);
  return out;
}

/** Clé la plus précise parmi celles qui sont écrites : `rumeur/<genre>`, puis `/toi`, `/vague` ou `/nom`. */
function rumorText(state: GameState, r: Rumor, told: Pick<Rumor, 'kind' | 'at' | 'aboutPlayer' | 'caseId'>, truth: number, source: string): TextRef | null {
  const base = `rumeur/${r.kind}`, nom = nameOf(r.personId), vague = truth < TALK.vague;
  const wanted = pointsAtHim(state, told, r.streetId) ? 'toi' : vague ? 'vague' : nom ? 'nom' : '';
  const key = [wanted && `${base}/${wanted}`, vague ? '' : base].find((k) => k && isWritten(k));
  if (!key) return null;
  const params: Params = { source, quartier: quarterName(r.districtId) };
  // De bouche en bouche, le lieu puis le nom se perdent.
  if (!vague) { params.rue = streetName(r); if (nom) params.nom = nom; }
  return !vague || wanted === 'vague' || !/\{(rue|nom)\}/.test(PHONE_TEXTS.lines[key].join()) ? { key, variant: r.id, params } : null;
}

/**
 * Rumeurs du quartier à montrer dans Actus, la plus récente d'abord : ce que des gens qu'il connaît racontent vraiment. Il faut que
 * l'un d'eux s'en souvienne encore, ou qu'elle ait assez couru dans un quartier où vivent ses hommes. Pure, 5 au plus.
 */
export function rumorLines(state: GameState): { key: string; at: number; text: TextRef }[] {
  if (!V4_OPEN || !state.people.rumors.length) return [];
  const { people } = state, known = acquaintances(state), quarters = homeQuarters(state), out: { key: string; at: number; text: TextRef }[] = [];
  for (const r of [...people.rumors].sort((a, b) => b.at - a.at || b.id - a.id)) {
    let text: TextRef | null = null;
    for (const seat of known) {
      const m = people.list[seat.key]?.memories.find((x) => isSame(x, r));
      if (!m) continue;
      text = rumorText(state, r, { ...m, caseId: m.caseId ?? r.caseId }, 1 - m.hops * DATA.rumors.truthLoss, personAt(seat, people.list[seat.key].generation).name);
      break;
    }
    const reached = String(people.memo[`q_${r.id}`] ?? '').split(',') as DistrictId[];
    if (!text && state.men.length && r.heard >= TALK.heard && reached.some((id) => quarters.has(id))) {
      text = rumorText(state, r, r, r.truth, state.men[r.id % state.men.length].name);
    }
    if (text) out.push({ key: `rumeur:${r.id}`, at: r.at, text });
    if (out.length >= 5) break;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Messages de vie
// ---------------------------------------------------------------------------

/** `weight` : ce qui vient d'arriver passe avant la pluie et le beau temps. */
interface Topic { key: string; weight: number; params: Params }
/** Un sujet du jour, et un sujet tiré de ce qui s'est vraiment passé. */
const SMALL = 1, REAL = 4;

class Topics {
  readonly list: Topic[] = [];
  constructor(private readonly folder: string) {}
  add(when: boolean, id: string, weight: number, params: Params = {}): void {
    if (when) this.list.push({ key: `message/${this.folder}/${id}`, weight, params });
  }
}
const isWet = ({ city }: GameState): boolean => city.weather.current === 'pluie' || city.weather.current === 'averse' || city.weather.current === 'orage';
const isBright = ({ city }: GameState): boolean => city.weather.current === 'degage' || city.weather.current === 'accalmie';
const within = (hour: number, from: number, to: number): boolean => (from <= to ? hour >= from && hour < to : hour >= from || hour < to);
/** Pour une somme dite à voix haute. */
const round = (money: number): number => Math.max(10, Math.round(money / 10) * 10);

function manTopics(state: GameState, manId: number): Topic[] {
  const man = manById(state, manId), t = new Topics('homme'), { hour } = clockOf(state.time.now);
  // À côté de lui, en mission ou à l'hôpital, il n'écrit pas.
  if (!man || state.mission?.units.some((u) => u.manId === manId) || state.remote.missions.some((m) => m.manIds.includes(manId)) || man.injury?.severity === 'grave') return [];
  const { angryUnder, coldUnder, gladOver } = PHONE.relation, mates = state.men.filter((m) => m.id !== manId);
  if (man.loyalty < angryUnder) return [];
  const mate = mates.length ? mates[Math.floor(state.time.now / 600 + manId) % mates.length] : null, hurt = mates.find((m) => m.injury);
  const ours = STREET_IDS.filter((id) => state.streets[id].owner === 'joueur' && !state.streets[id].attack);
  t.add(true, 'avance', SMALL * 2, { somme: round(man.salary) });
  t.add(within(hour, 7, 14), 'soiree', SMALL * 2);
  t.add(within(hour, 11, 14) || within(hour, 18, 22), 'repas', SMALL);
  t.add(within(hour, 22, 6), 'nuit', SMALL * 2);
  t.add(mate !== null && !mate.injury, 'cartes', SMALL, { nom: mate?.name ?? '' });
  t.add(true, 'famille', SMALL);
  t.add(true, 'loyer', SMALL);
  t.add(isWet(state), 'pluie', SMALL);
  t.add(isBright(state) && within(hour, 7, 19), 'beau_temps', SMALL);
  t.add(ours.length > 0, 'rue', SMALL * 2, ours.length ? { rue: streetName(ours[Math.floor(state.time.now / 600) % ours.length]) } : {});
  t.add(man.loyalty > gladOver, 'merci', SMALL * 2);
  t.add(man.loyalty < coldUnder, 'oublie', REAL);
  t.add(man.injury !== null, 'blessure', REAL);
  t.add(hurt !== undefined, 'collegue', REAL, { nom: hurt?.name ?? '' });
  t.add(state.police.level > 0, 'inquiet', REAL);
  return t.list;
}

function personTopics(state: GameState, personId: string): Topic[] {
  const seat = seatOf(state, personId), t = new Topics('habitant'), { now } = state.time;
  const rec = seat ? state.people.list[seat.key] : undefined;
  if (!seat || !isAround(rec) || isCross(state, personId)) return [];
  const person = personAt(seat, rec?.generation ?? 0), { leg, hour, day } = legAt(seat, person, now), { people } = state;
  const { units = [] } = state.mission ?? {}, body = units.find((u) => state.npc.minds[u.id]?.residentId === personId);
  if (leg.activity === 'dort' || body) return [];
  const mourning = (rec?.mourningUntil ?? 0) > now;
  for (const m of rec?.memories ?? []) {
    if (now - m.at > TALK.repeatAfter / 2 || m.weight <= DATA.weights.suspect / 2) continue;
    const rumor = people.rumors.find((r) => isSame(m, r)), nom = nameOf(m.personId), mine = m.personId === personId;
    const him = pointsAtHim(state, m, rumor?.streetId ?? null), place: Params = rumor ? { rue: streetName(rumor) } : {};
    if (m.kind === 'deuil') t.add(nom !== null, 'deuil', REAL * 2, { nom: nom ?? '' });
    else if (mourning) continue;
    else if (m.kind === 'aide' || m.kind === 'cadeau') t.add(m.aboutPlayer, 'merci', REAL);
    else if (him) t.add(m.kind !== 'racket', 'on_parle_de_toi', REAL);
    else if (m.kind === 'disparition') t.add(nom !== null && !mine, 'disparu', REAL, { nom: nom ?? '' });
    else if (m.kind === 'bruit') t.add(true, 'coups_de_feu', REAL);
    else if (mine && (m.kind === 'vol' || m.kind === 'violence' || m.kind === 'menace')) t.add(true, `victime_${m.kind}`, REAL);
    else if (m.kind === 'vol') t.add(rumor !== undefined, 'vols', REAL, place);
    else if (m.kind === 'meurtre' || m.kind === 'corps' || m.kind === 'violence') t.add(rumor !== undefined, 'peur', REAL, place);
  }
  // En deuil, il ne parle de rien d'autre.
  if (mourning || staysIn(state, seat, now)) return t.list;
  const past = [...planOf(seat, person, day - 1).filter((l) => l.to > 17), ...planOf(seat, person, day).filter((l) => l.to <= hour && hour > 6)].filter((l) => !l.next).map((l) => l.activity);
  const worked = planOf(seat, person, day).some((l) => l.activity === 'travail' && l.to <= hour);
  const neighbours = seat.links.filter((l) => l.kind === 'voisin').map((l) => rosterOf().seats[l.to]).filter((s) => isAround(people.list[s.key]));
  const next = neighbours.length ? neighbours[Math.floor(now / 600) % neighbours.length] : null;
  t.add(within(hour, 7, 15) && past.includes('bar'), 'soiree', SMALL * 2);
  t.add(within(hour, 7, 20) && past.includes('visite'), 'visite', SMALL * 2);
  t.add(worked && leg.activity !== 'travail', 'travail', SMALL * 2);
  t.add(leg.activity === 'bar', 'au_bar', SMALL * 2);
  t.add(day % CLOCK.weekDays === seat.restDay && !worked && leg.activity !== 'travail' && within(hour, 8, 20), 'repos', SMALL);
  t.add(within(hour, 23, 5) && leg.activity === 'chez_soi', 'insomnie', SMALL * 2);
  t.add(next !== null, 'voisin', SMALL, { nom: next ? personAt(next, people.list[next.key]?.generation ?? 0).name : '' });
  t.add(person.job === 'sans' || person.job === 'retraite', 'loyer', SMALL);
  t.add(isWet(state), 'pluie', SMALL);
  t.add(isBright(state) && within(hour, 7, 19), 'beau_temps', SMALL);
  t.add(seat.districtId !== null && state.districts[seat.districtId].reputation >= DATA.mood.offerAt * 100, 'quartier_calme', SMALL * 2, { quartier: quarterName(seat.districtId) });
  return t.list;
}

function tenantTopics(state: GameState, propertyId: string, since: number): Topic[] {
  const s = state.estate.list[propertyId], tenant = s?.tenant, t = new Topics('locataire'), { hour } = clockOf(state.time.now);
  if (!s || !tenant || Math.round(tenant.since) !== Math.round(since) || within(hour, 23, 7)) return [];
  const def = getMap().properties.find((p) => p.id === propertyId), lieu = def?.name ?? '';
  const place: Params = { lieu };
  const age = state.time.now - tenant.since;
  t.add(tenant.complaintUntil !== null, 'plainte', REAL * 2, place);
  t.add(tenant.owed > 0, 'retard', REAL, { ...place, somme: round(tenant.owed) });
  t.add(s.rentShare > 1, 'loyer_cher', REAL, place);
  t.add(age < CLOCK.dayLength / 2, 'installe', REAL, place);
  t.add(tenant.mood < PHONE.relation.coldUnder, 'mecontent', REAL, place);
  t.add(tenant.mood > PHONE.relation.gladOver && tenant.owed <= 0, 'merci', SMALL * 2, place);
  t.add(tenant.noticed >= 50, 'curieux', REAL, place);
  t.add(tenant.kind === 'bavard' || tenant.kind === 'curieux', 'voisins', SMALL * 2, place);
  t.add(isWet(state), 'pluie', SMALL, place);
  t.add(tenant.owed <= 0 && s.nextRentAt - state.time.now < CLOCK.dayLength / 4, 'loyer_pret', SMALL * 2, place);
  t.add(tenant.complaintUntil === null && tenant.mood >= PHONE.relation.coldUnder, 'tranquille', SMALL, place);
  return t.list;
}

function shopTopics(state: GameState, shopId: ShopId): Topic[] {
  const s = state.shops[shopId], shop = getMap().shops.find((x) => x.id === shopId), t = new Topics('commerce'), { now } = state.time;
  const keeper = keeperOf(state, shopId);
  // Un accord qui a mal tourné, ou un appel à l'aide en cours : ce n'est plus de la conversation.
  if (!shop || !keeper || !isAround(state.people.list[keeper.key]) || s.status === 'refuse' || s.callUntil !== null) return [];
  if (legAt(keeper, personAt(keeper, state.people.list[keeper.key]?.generation ?? 0), now).leg.activity === 'dort') return [];
  const rue: Params = { rue: streetName(shop.streetId) }, paid = s.status === 'protege';
  t.add(s.wealth < 40, 'caisse_vide', REAL, rue);
  t.add(paid && s.nextDueAt > 0 && s.nextDueAt <= now, 'enveloppe', REAL, rue);
  t.add(paid && s.deal === 'protection' && s.wealth >= 40, 'merci', SMALL * 2, rue);
  t.add(paid && s.deal === 'menace', 'sec', SMALL * 2, rue);
  t.add(s.wealth >= 40, 'clients', SMALL, rue);
  t.add(isWet(state), 'pluie', SMALL, rue);
  t.add(state.people.rumors.some((r) => r.streetId === shop.streetId && (r.kind === 'vol' || r.kind === 'violence' || r.kind === 'meurtre')
    && state.people.list[keeper.key]?.memories.some((m) => isSame(m, r))), 'inquiet', REAL, rue);
  return t.list;
}

function friendTopics(state: GameState, ref: Extract<ContactRef, { type: 'ami' }>): Topic[] {
  const t = new Topics('ami'), { hour } = clockOf(state.time.now), known = state.phone.contacts.find((c) => c.ref.type === 'ami' && c.ref.friendId === ref.friendId);
  if (!known || known.gone !== null || within(hour, 3, 8)) return [];
  const { relation, lastAt } = known, { coldUnder, gladOver, forgetAfter } = PHONE.relation;
  t.add(within(hour, 9, 15), 'soiree', SMALL * 2);
  t.add(within(hour, 17, 2), 'sortir', SMALL * 2);
  t.add(within(hour, 9, 19), 'travail', SMALL);
  t.add(true, 'loyer', SMALL);
  t.add(isWet(state), 'pluie', SMALL);
  t.add(isBright(state) && within(hour, 8, 19), 'beau_temps', SMALL);
  t.add(within(hour, 22, 3), 'nuit', SMALL);
  t.add(relation > gladOver, 'merci', SMALL * 2);
  t.add(relation >= coldUnder && state.time.now - lastAt > forgetAfter / 2, 'nouvelles', REAL);
  t.add(relation >= coldUnder && state.police.level > 0, 'inquiet', REAL);
  return t.list;
}

function topicsOf(state: GameState, from: ContactRef): Topic[] {
  switch (from.type) {
    case 'homme': return manTopics(state, from.manId);
    case 'habitant': return V4_OPEN ? personTopics(state, from.personId) : [];
    case 'locataire': return tenantTopics(state, from.propertyId, from.since);
    case 'commerce': return V4_OPEN ? shopTopics(state, from.shopId) : [];
    case 'ami': return friendTopics(state, from);
    // Un comptoir, un client, un rival ou un inconnu n'écrit que pour affaires.
    default: return [];
  }
}

/** Variantes de chaque sujet déjà reçues, et sujets encore trop frais, tous contacts confondus. */
function recent(state: GameState): { said: Map<string, number[]>; fresh: Set<string> } {
  const said = new Map<string, number[]>(), fresh = new Set<string>(), { now } = state.time;
  for (const id in state.phone.messages) for (const { from, text, at } of state.phone.messages[id]) {
    if (from !== 'lui' || !text.key.startsWith('message/')) continue;
    (said.get(text.key) ?? said.set(text.key, []).get(text.key)!).push(text.variant);
    if (now - at < TALK.repeatAfter) fresh.add(text.key);
  }
  return { said, fresh };
}
/**
 * Message sans enjeu que ce contact enverrait maintenant : soirée, avance demandée, plainte d'un locataire. `pick` : 0 à 1, tiré par
 * `phone`. null : il n'a rien à dire. Un sujet ne revient pas avant une heure de jeu, une phrase déjà lue pas avant les autres. Pure.
 */
export function lifeMessage(state: GameState, from: ContactRef, pick: number): TextRef | null {
  const { said, fresh } = recent(state);
  const list = topicsOf(state, from).filter((t, i, all) => isWritten(t.key) && !fresh.has(t.key) && all.findIndex((o) => o.key === t.key) === i);
  if (!list.length) return null;
  let left = Math.min(0.999999, Math.max(0, pick)) * list.reduce((sum, t) => sum + t.weight, 0), n = 0;
  while (n < list.length - 1 && left >= list[n].weight) left -= list[n++].weight;
  const { key, weight, params } = list[n], count = PHONE_TEXTS.lines[key].length, start = Math.floor((left / weight) * count) % count;
  const used = Array.from({ length: count }, (_, i) => (said.get(key) ?? []).filter((v) => v % count === i).length), least = Math.min(...used);
  let variant = start;
  while (used[variant] > least) variant = (variant + 1) % count;
  return { key, variant, params };
}
