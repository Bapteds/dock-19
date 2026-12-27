/**
 * Qui sont les 400 : places dans la ville (logement, métier, lieu de travail, liens), puis la personne qui l'occupe.
 * Une place ne change jamais ; seule la personne change quand quelqu'un part (`generation`). Tout est pur et gardé hors de l'état.
 */
import { CLOCK, DISTRICTS, PEOPLE } from '../../../data';
import DATA from '../../../data/people.json';
import { distance, districtAt, rectCenter, streetAt } from '../../query';
import type {
  CharacterModelId, DistrictId, GameState, JobId, LinkKind, PeopleState, Person, PersonState, Resident, Rng, StreetId, Vec2,
} from '../../types';
import { getMap } from '../../world';
import { JOBS, TEMPERS, distinct, formerNames, residentsOf, rngOf } from '../residents';

export type PlaceKind = keyof typeof PEOPLE.open;

/** Une place d'habitant. `key` = identifiant sans génération, aussi la clé de `people.list`. */
export interface Seat {
  index: number;
  key: string;
  homeId: string;
  buildingId: string;
  dwelling: string;
  job: JobId;
  workplaceId: string | null;
  hauntId: string | null;
  restDay: number;
  /** L'un des 65 de la V3 : ses horaires sont ceux de `residents.ts`. */
  first: Resident | null;
  /** Il tient une boutique cambriolable : il y est aux heures de `residents.ts`, et loge ailleurs. */
  keeper: boolean;
  districtId: DistrictId;
  streetId: StreetId;
  links: { to: number; kind: LinkKind }[];
}
export interface Roster {
  seats: Seat[];
  byKey: Map<string, Seat>;
  /** Porte principale de chaque bâtiment. */
  doors: Map<string, Vec2>;
  kinds: Map<string, PlaceKind>;
  /** Ceux qui y travaillent, le patron d'abord. */
  staff: Map<string, Seat[]>;
  /** Ceux qui y logent. */
  tenants: Map<string, Seat[]>;
}

let cached: Roster | null = null;
export function rosterOf(): Roster {
  return (cached ??= build());
}

function build(): Roster {
  const map = getMap(), { dwellings, count } = PEOPLE;
  const doors = new Map<string, Vec2>(map.buildings.map((b) => [b.id, map.entrances.find((e) => e.id === b.id)?.pos ?? rectCenter(b.rect)]));
  const kinds = new Map<string, PlaceKind>();
  for (const [kind, ids] of Object.entries(DATA.places) as [PlaceKind, string[]][]) for (const id of ids) if (doors.has(id)) kinds.set(id, kind);
  for (const h of map.homes) if (h.kind === 'commerce') kinds.set(h.id, 'commerce');
  const ofKind = (kind: PlaceKind) => [...kinds].filter(([, k]) => k === kind).map(([id]) => id);
  const shops = [...kinds].filter(([, k]) => k === 'commerce' || k === 'epicerie').map(([id]) => id), bars = ofKind('bar'), nights = ofKind('nuit'), offices = ofKind('bureau');

  // Logements des étages : un par bâtiment à chaque tour, pour que tous soient habités.
  const blocks = map.buildings.filter((b) => /^(immeuble|tour)/.test(b.asset));
  const flats: { id: string; buildingId: string }[] = [];
  for (let n = 1; n <= Math.max(dwellings.immeuble, dwellings.tour); n++) {
    for (const b of blocks) if (n <= (b.asset.startsWith('tour') ? dwellings.tour : dwellings.immeuble)) flats.push({ id: `${b.id}/${n}`, buildingId: b.id });
  }

  const seats: Seat[] = [];
  const add = (s: Pick<Seat, 'key' | 'homeId' | 'buildingId' | 'dwelling' | 'job' | 'first' | 'keeper'>) => {
    const door = doors.get(s.buildingId)!, rng = rngOf(`place:${s.key}`);
    seats.push({
      ...s, index: seats.length, workplaceId: s.keeper ? s.homeId : null, hauntId: null, restDay: rng.int(0, CLOCK.weekDays - 1),
      districtId: districtAt(map, door), streetId: streetAt(map, door), links: [],
    });
  };
  for (const h of map.homes) {
    const keeper = h.kind === 'commerce';
    // Les commerçants logent en famille, dans leur quartier.
    const quarter = map.streets[h.streetId].districtId;
    const at = keeper ? flats.splice(Math.max(0, flats.findIndex((f) => districtAt(map, doors.get(f.buildingId)!) === quarter)), 1)[0] : null;
    for (const r of residentsOf(h.id)) add({ key: r.id, homeId: h.id, buildingId: at?.buildingId ?? h.id, dwelling: at?.id ?? h.id, job: r.job, first: r, keeper });
  }
  for (const flat of flats) {
    const rng = rngOf(`logement:${flat.id}`), size = rng.int(...dwellings.size);
    for (let i = 0; i < size && seats.length < count; i++) {
      add({ key: `${flat.id}:${i}`, homeId: flat.id, buildingId: flat.buildingId, dwelling: flat.id, job: rng.weighted(JOBS), first: null, keeper: false });
    }
  }

  // Travail : chacun son tour, pour qu'aucun commerce ne reste sans personne. Les horaires de la V3 ne conviennent pas à un bar.
  const turn = { bureau: 0, boutique: 0, nuit: 0 };
  const counters = [...bars, ...shops];
  for (const s of seats) {
    if (s.workplaceId || (s.job !== 'bureau' && s.job !== 'boutique' && s.job !== 'nuit')) continue;
    const list = s.job === 'bureau' ? offices : s.job === 'nuit' ? nights : s.first ? shops : counters;
    s.workplaceId = list.length ? list[turn[s.job]++ % list.length] : null;
  }
  for (const s of seats) {
    const rng = rngOf(`habitude:${s.key}`), door = doors.get(s.buildingId)!;
    const near = [...shops].sort((a, b) => distance(doors.get(a)!, door) - distance(doors.get(b)!, door)).slice(0, 4);
    s.hauntId = rng.chance(0.5) ? rng.pick([...bars, ...nights]) : rng.pick(near);
  }

  const group = (of: (s: Seat) => string | null) => {
    const out = new Map<string, Seat[]>();
    for (const s of seats) { const id = of(s); if (id) (out.get(id) ?? out.set(id, []).get(id)!).push(s); }
    return out;
  };
  const roster: Roster = {
    seats, byKey: new Map(seats.map((s) => [s.key, s])), doors, kinds, staff: group((s) => s.workplaceId), tenants: group((s) => s.buildingId),
  };
  // Le propriétaire passe avant ses employés.
  for (const list of roster.staff.values()) list.sort((a, b) => Number(b.keeper) - Number(a.keeper) || a.index - b.index);
  tie(roster);
  return roster;
}

/** 2 à 6 liens chacun, toujours dans les deux sens. */
function tie({ seats, doors, staff, tenants }: Roster): void {
  const { min, max, neighborWeight, colleagueWeight } = PEOPLE.links;
  const knows = (a: Seat, b: Seat) => a.links.some((l) => l.to === b.index);
  const link = (a: Seat, b: Seat, kind: LinkKind) => { a.links.push({ to: b.index, kind }); b.links.push({ to: a.index, kind }); };
  const homes = new Map<string, Seat[]>();
  for (const s of seats) (homes.get(s.dwelling) ?? homes.set(s.dwelling, []).get(s.dwelling)!).push(s);
  for (const home of homes.values()) home.forEach((a, i) => { for (const b of home.slice(i + 1)) link(a, b, 'famille'); });
  const gap = (a: Seat, b: Seat) => distance(doors.get(a.buildingId)!, doors.get(b.buildingId)!);
  const free = (a: Seat, list: readonly Seat[]) => list.filter((b) => b !== a && b.dwelling !== a.dwelling && b.links.length < max && !knows(a, b));
  for (const a of seats) {
    const rng = rngOf(`liens:${a.key}`), want = rng.int(min, max);
    while (a.links.length < want) {
      let near = free(a, tenants.get(a.buildingId) ?? []);
      if (!near.length) near = free(a, seats).sort((p, q) => gap(a, p) - gap(a, q)).slice(0, 6);
      const mates = free(a, a.workplaceId ? staff.get(a.workplaceId) ?? [] : []);
      if (!near.length && !mates.length) break;
      const kind = rng.weighted({ voisin: near.length ? neighborWeight : 0, collegue: mates.length ? colleagueWeight : 0 });
      link(a, rng.pick(kind === 'voisin' ? near : mates), kind);
    }
  }
}

// ---------------------------------------------------------------------------
// La personne qui occupe une place
// ---------------------------------------------------------------------------

export const blank = (): PersonState => ({ memories: [], opinion: 0, fate: 'vivant', since: 0, until: null, generation: 0, mourningUntil: 0 });
export const idOf = (key: string, generation: number): string => (generation ? `${key}~${generation}` : key);
/** Clé de `people.list` et génération demandée. */
export function split(personId: string): { key: string; generation: number } {
  const at = personId.indexOf('~');
  return at < 0 ? { key: personId, generation: 0 } : { key: personId.slice(0, at), generation: Number(personId.slice(at + 1)) };
}
export const generationOf = (state: GameState, key: string): number => state.people.list[key]?.generation ?? 0;
/** Celui qui occupe cette place aujourd'hui. */
export const currentId = (state: GameState, seat: Seat): string => idOf(seat.key, generationOf(state, seat.key));

const persons = new Map<string, Person>();
export function personAt(seat: Seat, generation: number): Person {
  const id = idOf(seat.key, generation);
  let p = persons.get(id);
  if (!p) persons.set(id, (p = create(seat, id, generation)));
  return p;
}
/** Premiers tirages d'une personne : allure, puis prénom. Le caractère suit, sur le même `rng`. */
function draw(seat: Seat, generation: number): { rng: Rng; model: CharacterModelId; given: string; list: readonly string[] } {
  const rng = rngOf(`personne:${idOf(seat.key, generation)}`), { men, women } = DATA.names;
  const model = rng.weighted(DISTRICTS[seat.districtId].looks) as CharacterModelId, list = model.startsWith('passante') ? women : men;
  return { rng, model, given: rng.pick(list), list };
}
function create(seat: Seat, id: string, generation: number): Person {
  const { homeId, buildingId, dwelling, workplaceId, hauntId, restDay, job } = seat;
  const place = { homeId, buildingId, dwelling, workplaceId, hauntId, restDay, job };
  if (seat.first && !generation) return { ...seat.first, ...place };
  const { rng, model, given } = draw(seat, generation), { last } = DATA.names;
  // Arrivés ensemble, ils portent le même nom.
  const family = rngOf(`famille:${dwelling}:${generation}`).pick(last);
  const mates = rosterOf().tenants.get(buildingId)!.filter((s) => s.dwelling === dwelling);
  const name = distinct(mates.map((s) => draw(s, generation)))[mates.indexOf(seat)];
  if (name !== given) formerNames.set(id, `${given} ${family}`);
  return { id, name: `${name} ${family}`, model, temper: rng.weighted(TEMPERS), ...place };
}

/** Absent de la ville : ni chez lui, ni dans la rue, ni en vie. */
export const isGone = (p: PersonState | undefined): boolean => !!p && (p.fate === 'mort' || p.fate === 'disparu' || p.fate === 'parti');

const lists = new WeakMap<PeopleState, { version: number; ids: string[] }>();
/** `memo.version` change à chaque départ ou arrivée. */
export function livingIds(state: GameState): readonly string[] {
  const { people } = state, version = Number(people.memo.version ?? 0);
  let known = lists.get(people);
  if (!known || known.version !== version) {
    known = { version, ids: rosterOf().seats.filter((s) => !isGone(people.list[s.key])).map((s) => currentId(state, s)) };
    lists.set(people, known);
  }
  return known.ids;
}
export function touch(state: GameState): void {
  state.people.memo.version = Number(state.people.memo.version ?? 0) + 1;
}
/** Sa place, s'il s'agit de l'occupant actuel. */
export function seatOf(state: GameState, personId: string): Seat | null {
  const { key, generation } = split(personId), seat = rosterOf().byKey.get(key);
  return seat && generationOf(state, key) === generation ? seat : null;
}
/** Ce qui a changé chez lui, créé au premier changement. */
export function recordOf(state: GameState, key: string): PersonState {
  return (state.people.list[key] ??= blank());
}
