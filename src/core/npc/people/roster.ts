/**
 * Qui sont les 400 : places dans la ville (logement, métier, lieu de travail, liens), puis la personne qui l'occupe.
 * Une place ne change jamais ; seule la personne change quand quelqu'un part (`generation`). Tout est pur et gardé hors de l'état.
 *
 * L'ordre est figé : une sauvegarde nomme les gens par leur place, et chacun a ses proches.
 * 1. Les 400 premiers (`people.count`) : bâtiments d'origine (`origin`) et leurs portes de départ (`anchors`) seulement.
 * 2. Les 135 des appartements où l'on entre, puis les 13 des six premières maisons de `HOMES.houses`.
 * 3. Les tard venus (`late`) : la seconde promotion (`people.second`, logée selon `people.homesOf`), puis les maisons suivantes, une par
 *    une. Eux seuls connaissent les lieux de `second.places`, et ils n'ont de proches qu'entre eux : rien ne change pour les autres.
 * Contrôles : `node tools/check-stability.mjs`, `node tools/check-vie.mjs --groupe=identites`.
 */
import { CLOCK, DISTRICTS, HOMES, PEOPLE, TOWN, CROWD } from '../../../data';
import DATA from '../../../data/people.json';
import { distance, rectCenter } from '../../query';
import type {
  BuildingPlacement, CharacterModelId, DistrictId, GameState, JobId, LinkKind, PeopleState, Person, PersonState, Resident, Rng, StreetId, Vec2,
} from '../../types';
import { flatsOf, getMap } from '../../world';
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
  /** L'un des 65 de la V3, ou d'un appartement où l'on entre : ses horaires sont ceux de `residents.ts`. */
  first: Resident | null;
  /** Il tient une boutique cambriolable : il y est aux heures de `residents.ts`, et loge ailleurs. */
  keeper: boolean;
  districtId: DistrictId | null;
  streetId: StreetId | null;
  /** De la première promotion : ses habitudes ne lisent que les lieux d'origine et ses proches de la même promotion. */
  origin: boolean;
  /** Arrivé après les 548 premiers : il travaille et sort près de chez lui, dans les lieux neufs aussi. */
  late: boolean;
  links: { to: number; kind: LinkKind }[];
}
export interface Roster {
  seats: Seat[];
  byKey: Map<string, Seat>;
  /** Porte principale de chaque bâtiment. */
  doors: Map<string, Vec2>;
  /** La même au départ, avant que le bâtiment recule : toutes les distances entre habitants, commerces et promenades. */
  anchors: Map<string, Vec2>;
  /** Bâtiments d'origine. */
  first: ReadonlySet<string>;
  /** Quartier d'un bâtiment. En campagne ou sur la côte : celui du bâtiment de quartier le plus proche. */
  zoneOf: (buildingId: string) => DistrictId | null;
  /** Lieux de `second.places` : seuls les tard venus y vont. */
  fresh: ReadonlySet<string>;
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

/** Maisons de `HOMES.houses` habitées avant la seconde promotion. Jamais changé : les suivantes passent après elle. */
const EARLY_HOUSES = 6;

const isShop = (kind: PlaceKind): boolean => kind === 'commerce' || kind === 'epicerie';

function build(): Roster {
  const map = getMap(), { dwellings } = PEOPLE, byId = new Map(map.buildings.map((b) => [b.id, b]));
  const doors = new Map<string, Vec2>(map.buildings.map((b) => [b.id, map.entrances.find((e) => e.id === b.id)?.pos ?? rectCenter(b.rect)]));
  const anchors = new Map(doors);
  for (const { id, seat } of TOWN.buildings) if (seat) anchors.set(id, { x: seat[0], z: seat[1] });
  const first: ReadonlySet<string> = new Set(map.buildings.filter((b) => b.origin).map((b) => b.id));
  const isFirst = (id: string) => first.has(id), isNew = (id: string) => !first.has(id);

  // Lieux de travail et de sortie : ceux d'origine d'abord, dans leur ordre.
  const kinds = new Map<string, PlaceKind>();
  for (const mine of [isFirst, isNew]) {
    for (const [kind, ids] of Object.entries(DATA.places) as [PlaceKind, string[]][]) for (const id of ids) if (doors.has(id) && mine(id)) kinds.set(id, kind);
    for (const h of map.homes) if (h.kind === 'commerce' && mine(h.id)) kinds.set(h.id, 'commerce');
  }

  // Les lieux des tard venus, toujours en dernier.
  const fresh = new Set<string>();
  for (const [kind, ids] of Object.entries(PEOPLE.second.places ?? {}) as [PlaceKind, string[]][]) for (const id of ids) {
    if (doors.has(id) && !kinds.has(id)) { kinds.set(id, kind); fresh.add(id); }
  }
  const isKnown = (id: string) => !fresh.has(id);
  const zones = new Map<string, DistrictId | null>();
  const zoneOf = (id: string): DistrictId | null => {
    let zone = zones.get(id);
    if (zone === undefined) {
      const at = anchors.get(id)!;
      let gap = Infinity;
      zone = byId.get(id)!.districtId;
      if (zone === null) for (const b of map.buildings) { const d = b.districtId === null ? Infinity : distance(anchors.get(b.id)!, at); if (d < gap) { gap = d; zone = b.districtId; } }
      zones.set(id, zone);
    }
    return zone;
  };

  const seats: Seat[] = [];
  const roster: Roster = { seats, byKey: new Map(), doors, anchors, first, zoneOf, fresh, kinds, staff: new Map(), tenants: new Map() };
  const add = (s: Pick<Seat, 'key' | 'homeId' | 'buildingId' | 'dwelling' | 'job' | 'first' | 'keeper'>, origin: boolean, late = false) => {
    const { districtId, streetId } = byId.get(s.buildingId)!, rng = rngOf(`place:${s.key}`);
    seats.push({
      ...s, index: seats.length, workplaceId: s.keeper ? s.homeId : null, hauntId: null, restDay: rng.int(0, CLOCK.weekDays - 1), districtId, streetId, origin, late, links: [],
    });
  };
  const levels = (b: BuildingPlacement): number => (b.asset.startsWith('tour') ? dwellings.tour : dwellings.immeuble);

  /** La première promotion : elle n'habite, ne travaille et ne sort que dans les bâtiments d'origine. */
  const settle = () => {
    // Logements des étages : un par bâtiment à chaque tour, pour que tous soient habités.
    const blocks = map.buildings.filter((b) => /^(immeuble|tour)/.test(b.asset) && isFirst(b.id));
    const flats: { id: string; buildingId: string }[] = [];
    for (let n = 1; n <= Math.max(dwellings.immeuble, dwellings.tour); n++) for (const b of blocks) if (n <= levels(b)) flats.push({ id: `${b.id}/${n}`, buildingId: b.id });
    for (const h of map.homes) {
      if (!isFirst(h.id)) continue;
      const keeper = h.kind === 'commerce', quarter = byId.get(h.id)!.districtId;
      // Les commerçants logent en famille, dans leur quartier.
      const at = keeper ? flats.splice(Math.max(0, flats.findIndex((f) => byId.get(f.buildingId)!.districtId === quarter)), 1)[0] : null;
      for (const r of residentsOf(h.id)) add({ key: r.id, homeId: h.id, buildingId: at?.buildingId ?? h.id, dwelling: at?.id ?? h.id, job: r.job, first: r, keeper }, true);
    }
    for (const flat of flats) {
      const rng = rngOf(`logement:${flat.id}`), size = rng.int(...dwellings.size);
      for (let i = 0; i < size && seats.length < PEOPLE.count; i++) {
        add({ key: `${flat.id}:${i}`, homeId: flat.id, buildingId: flat.buildingId, dwelling: flat.id, job: rng.weighted(JOBS), first: null, keeper: false }, true);
      }
    }
    employ(seats.slice(), isFirst, true);
  };
  /** Range ceux qui arrivent dans leurs adresses. */
  const file = (group: readonly Seat[]) => {
    const put = (into: Map<string, Seat[]>, id: string | null, s: Seat) => { if (id) (into.get(id) ?? into.set(id, []).get(id)!).push(s); };
    for (const s of group) { roster.byKey.set(s.key, s); put(roster.staff, s.workplaceId, s); put(roster.tenants, s.buildingId, s); }
    // Le propriétaire passe avant ses employés, un ancien avant un nouveau : le patron d'un lieu ne change pas.
    for (const list of roster.staff.values()) list.sort((a, b) => Number(b.origin) - Number(a.origin) || Number(b.keeper) - Number(a.keeper) || a.index - b.index);
  };
  /** Travail, habitudes et proches de ceux qui arrivent. `tower` : immeuble où l'on monte ; il ne dépend que de lui-même, en ouvrir un autre ne le change pas. `lane` : les maisons d'à côté, déjà habitées. */
  const employ = (group: Seat[], open: (id: string) => boolean, origin: boolean, tower?: string, lane: readonly Seat[] = []) => {
    const places = [...kinds].filter(([id]) => open(id)), ofKind = (kind: PlaceKind) => places.filter(([, k]) => k === kind).map(([id]) => id);
    const shops = places.filter(([, k]) => isShop(k)).map(([id]) => id), bars = ofKind('bar'), nights = ofKind('nuit'), offices = ofKind('bureau');
    // Travail : chacun son tour, pour qu'aucun commerce ne reste sans personne. Les horaires de la V3 ne conviennent pas à un bar.
    const first = tower === undefined ? 0 : rngOf(`travail:${tower}`).int(0, 99), turn = { bureau: first, boutique: first, nuit: first };
    const counters = [...bars, ...shops];
    // Les lieux nouveaux d'abord : les anciens ont déjà leur monde.
    if (!origin) for (const list of [counters, shops, nights, offices]) list.sort((a, b) => Number(isFirst(a)) - Number(isFirst(b)));
    for (const s of group) {
      if (s.workplaceId || (s.job !== 'bureau' && s.job !== 'boutique' && s.job !== 'nuit')) continue;
      const list = s.job === 'bureau' ? offices : s.job === 'nuit' ? nights : s.first ? shops : counters;
      s.workplaceId = list.length ? list[turn[s.job]++ % list.length] : null;
    }
    for (const s of group) {
      const rng = rngOf(`habitude:${s.key}`), door = anchors.get(s.buildingId)!;
      const near = [...shops].sort((a, b) => distance(anchors.get(a)!, door) - distance(anchors.get(b)!, door)).slice(0, 4);
      s.hauntId = rng.chance(0.5) ? rng.pick([...bars, ...nights]) : rng.pick(near);
    }

    file(group);
    tie(roster, group, tower !== undefined, lane);
  };
  const [own, next] = DATA.second.near;
  /** Un lieu de cette liste, dans son quartier le plus souvent. Rien de tel si près : un cercle plus loin. */
  const circle = (rng: Rng, s: Seat, list: readonly string[]): string[] => {
    const home = zoneOf(s.buildingId), around = home === null ? [] : DISTRICTS[home].neighbors ?? [], roll = rng.next();
    const rings = [list.filter((id) => zoneOf(id) === home), list.filter((id) => around.includes(zoneOf(id)!)), list.filter((id) => { const z = zoneOf(id); return z !== home && !around.includes(z!); })];
    const ring = roll < own ? 0 : roll < own + next ? 1 : 2;
    return [rings[ring], ...rings].find((r) => r.length) ?? [];
  };
  /** Les tard venus : la place la moins occupée du cercle tiré, pour qu'aucun commerce ne reste sans personne. */
  const welcome = (group: Seat[]) => {
    const all = [...kinds], ofKind = (...wanted: PlaceKind[]) => all.filter(([, k]) => wanted.includes(k)).map(([id]) => id);
    const shops = ofKind('commerce', 'epicerie'), bars = ofKind('bar'), nights = ofKind('nuit'), offices = ofKind('bureau'), crew = new Map([...roster.staff].map(([id, list]) => [id, list.length]));
    for (const s of group) {
      if (s.job === 'bureau' || s.job === 'boutique' || s.job === 'nuit') {
        const list = circle(rngOf(`travail:${s.key}`), s, s.job === 'bureau' ? offices : s.first ? (s.job === 'nuit' ? nights : shops) : s.job === 'nuit' ? [...nights, ...bars] : [...bars, ...shops]);
        s.workplaceId = list.reduce<string | null>((best, id) => (best === null || (crew.get(id) ?? 0) < (crew.get(best) ?? 0) ? id : best), null);
        if (s.workplaceId) crew.set(s.workplaceId, (crew.get(s.workplaceId) ?? 0) + 1);
      }
      const rng = rngOf(`habitude:${s.key}`), list = circle(rng, s, rng.chance(0.5) ? [...bars, ...nights] : shops);
      s.hauntId = list.length ? rng.pick(list) : null;
    }
    file(group);
    tie(roster, group, false, []);
  };
  settle();

  // Appartements où l'on entre : toujours après tous les autres, qui ne voient rien changer. Horaires de `residents.ts`, comme dans les maisons.
  for (const t of map.towers) {
    if (t.venue || t.house) continue;
    const start = seats.length;
    for (const h of flatsOf(map)) {
      if (h.towerId !== t.id) continue;
      for (const r of residentsOf(h.id)) add({ key: r.id, homeId: h.id, buildingId: t.id, dwelling: h.id, job: r.job, first: r, keeper: false }, false);
    }
    if (seats.length > start) employ(seats.slice(start), isKnown, false, t.id);
  }
  // Les maisons des quartiers neufs : une par une, dans l'ordre de la liste, qui ne s'allonge que par la fin.
  const lane = seats.length;
  const move = ({ id }: { id: string }, late: boolean) => {
    const start = seats.length, homeId = `${id}/0/maison`;
    for (const r of residentsOf(homeId)) add({ key: r.id, homeId, buildingId: id, dwelling: homeId, job: r.job, first: r, keeper: false }, false, late);
    if (seats.length === start) return;
    if (late) welcome(seats.slice(start)); else employ(seats.slice(start), isKnown, false, id, seats.slice(lane, start));
  };
  for (const house of HOMES.houses.slice(0, EARLY_HOUSES)) move(house, false);

  // La seconde promotion : un logement par bâtiment à chaque tour, jamais là où l'on entre, on y connaît déjà tout le monde.
  const { homesOf } = PEOPLE, taken = new Set([...map.towers.map((t) => t.id), ...HOMES.houses.map((h) => h.id), ...map.properties.map((p) => p.buildingId)]);
  const flatsIn = (b: BuildingPlacement): number => (homesOf ? homesOf[b.asset] ?? 0 : /^(immeuble|tour)/.test(b.asset) ? levels(b) : 0);
  const blocks = map.buildings.filter((b) => isNew(b.id) && !taken.has(b.id) && flatsIn(b) > 0), start = seats.length, most = Math.max(0, ...blocks.map(flatsIn));
  for (let n = 1; n <= most; n++) for (const b of blocks) {
    if (n > flatsIn(b)) continue;
    const id = `${b.id}/${n}`, rng = rngOf(`logement:${id}`), size = rng.int(...dwellings.size);
    for (let i = 0; i < size && seats.length - start < PEOPLE.second.count; i++) {
      add({ key: `${id}:${i}`, homeId: id, buildingId: b.id, dwelling: id, job: rng.weighted(JOBS), first: null, keeper: false }, false, true);
    }
  }
  if (seats.length > start) welcome(seats.slice(start));
  for (const house of HOMES.houses.slice(EARLY_HOUSES)) move(house, true);
  return roster;
}

/** 2 à 6 liens chacun, toujours dans les deux sens. `group` : la promotion qui arrive ; elle peut se lier à la précédente. `local` : ses voisins sont ceux de l'immeuble, ou de `lane`. */
function tie({ seats, anchors, staff, tenants }: Roster, group: readonly Seat[], local: boolean, lane: readonly Seat[]): void {
  const { min, max, neighborWeight, colleagueWeight } = PEOPLE.links;
  const knows = (a: Seat, b: Seat) => a.links.some((l) => l.to === b.index);
  const link = (a: Seat, b: Seat, kind: LinkKind) => { a.links.push({ to: b.index, kind }); b.links.push({ to: a.index, kind }); };
  const homes = new Map<string, Seat[]>();
  for (const s of group) (homes.get(s.dwelling) ?? homes.set(s.dwelling, []).get(s.dwelling)!).push(s);
  for (const home of homes.values()) home.forEach((a, i) => { for (const b of home.slice(i + 1)) link(a, b, 'famille'); });
  const gap = (a: Seat, b: Seat) => distance(anchors.get(a.buildingId)!, anchors.get(b.buildingId)!);
  const room = (a: Seat, b: Seat) => max + (b.origin && !a.origin ? PEOPLE.second.oldLinks : 0);
  const free = (a: Seat, list: readonly Seat[]) => list.filter((b) => b !== a && b.late === a.late && b.dwelling !== a.dwelling && b.links.length < room(a, b) && !knows(a, b));
  /** Toute la ville, du plus proche au plus lointain de cette porte : un seul tri par bâtiment. */
  const sorted = new Map<string, Seat[]>();
  const around = (a: Seat): Seat[] => {
    let list = sorted.get(a.buildingId);
    if (!list) sorted.set(a.buildingId, (list = seats.filter((b) => b.late === a.late).map((b) => ({ b, d: gap(a, b) })).sort((p, q) => p.d - q.d).map(({ b }) => b)));
    return list;
  };
  for (const a of group) {
    const rng = rngOf(`liens:${a.key}`), want = rng.int(min, max);
    while (a.links.length < want) {
      let near = free(a, lane.length ? lane : tenants.get(a.buildingId) ?? []);
      if (!near.length && !local) near = free(a, around(a)).slice(0, 6);
      const mates = free(a, a.workplaceId ? staff.get(a.workplaceId) ?? [] : []).filter((b) => !local || b.origin || b.buildingId === a.buildingId);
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
  const model = rng.weighted((seat.districtId === null ? CROWD.outside : DISTRICTS[seat.districtId]).looks) as CharacterModelId, list = model.startsWith('passante') ? women : men;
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
