/**
 * Leur journée. Elle se calcule depuis l'habitant et le jour, jamais depuis l'état : un habitant éloigné ne coûte rien.
 * Suite de séjours (travail, courses, bar...) entre lesquels il rentre chez lui ou va tout droit, puis trajets et sommeil.
 */
import { CLOCK, PEOPLE, TOWN } from '../../../data';
import DATA from '../../../data/people.json';
import { clockOf } from '../../city';
import { nearIn, netOf, routeFrom, type Net } from '../../crowd/net';
import { distance } from '../../query';
import type { ActivityId, GameState, PeopleState, Person, ScheduleSlot, Vec2 } from '../../types';
import { getMap } from '../../world';
import { awayWindow, rngOf, sleepWindow } from '../residents';
import { generationOf, isGone, personAt, rosterOf, type Seat } from './roster';

const S = DATA.schedule;
const range = (r: number[]) => r as [number, number];
/** Il rentre chez lui entre deux sorties s'il lui reste au moins ce temps, en heures. */
const WORTH_IT = 0.4;
/** Un séjour ne dure jamais moins, en heures. */
const SHORTEST = 0.3;
/** Dernier retour possible d'un bar. */
const LAST_CALL = 26;

/** Identifiant de bâtiment, ou `@<id>` pour un lieu de `map.walkSpots`. */
type Place = string;
/** `way` : trajet plus court que d'habitude, quand l'absence elle-même est courte. */
interface Stay { from: number; to: number; activity: ActivityId; place: Place; way?: number }
/** Ligne détaillée. `to` null : il est sur place ; sinon il marche de `place` vers `next`. */
export interface Leg { from: number; to: number; activity: ActivityId; place: Place; next: Place | null }

const isSpot = (p: Place) => p.startsWith('@');
/** Place d'origine d'un lieu de promenade des 400 premiers : leurs horaires en dépendent, pas de l'endroit où est le banc aujourd'hui. */
const strollBase = (id: string): Vec2 | null => { const at = TOWN.strolls[id]; return at ? { x: at[0], z: at[1] } : null; };
const canStroll = (kind: string): boolean => kind !== 'porte' && kind !== 'arret';
let spots: Map<string, number> | null = null;
/** Index dans `map.walkSpots`, -1 pour un bâtiment. Un lieu retiré est remplacé par le plus proche de sa place d'origine. */
export function spotIndex(p: Place): number {
  if (!isSpot(p)) return -1;
  const { walkSpots } = getMap(), id = p.slice(1);
  spots ??= new Map(walkSpots.map((s, i) => [s.id, i]));
  let index = spots.get(id);
  if (index === undefined) {
    const { spotNode } = netOf(getMap()), at = strollBase(id) ?? { x: 0, z: 0 };
    let gap = Infinity;
    index = 0;
    walkSpots.forEach((s, i) => { const d = distance(s.pos, at); if (canStroll(s.kind) && spotNode[i] >= 0 && d < gap) { gap = d; index = i; } });
    spots.set(id, index);
  }
  return index;
}
/** Où il est vraiment. */
export function placePos(p: Place): Vec2 {
  return isSpot(p) ? getMap().walkSpots[spotIndex(p)].pos : rosterOf().doors.get(p)!;
}
/** D'où se mesurent trajets et voisinages : la place d'origine, qui ne bouge plus. */
export function basePos(p: Place): Vec2 {
  return isSpot(p) ? strollBase(p.slice(1)) ?? placePos(p) : rosterOf().anchors.get(p)!;
}
/** Durée d'un trajet, en heures. Les plus longs se font en bus : ils ne prennent pas la matinée. */
function trip(a: Place, b: Place): number {
  return a === b ? 0 : Math.min(S.travelMax, Math.max(S.travel, (distance(basePos(a), basePos(b)) * 1.3) / S.metersPerHour));
}

// ---------------------------------------------------------------------------
// Sorties d'un jour
// ---------------------------------------------------------------------------

/** Où chacun a l'habitude d'aller. Calculé une fois par place : c'est ce qui coûte le plus. */
interface Haunts { shop: Place | null; shops: Place[]; nearWork: Place[]; bar: Place | null; bars: Place[]; strolls: Place[]; friends: Place[] }
const haunts: (Haunts | undefined)[] = [];
const strolls = new Map<Place, Place[]>();
const shopsBy = new Map<Place, Place[]>();
/** Les lieux qu'il connaît : ceux d'origine pour la première promotion, sans ceux de `second.places` pour les 148 suivants. */
const knowsPlace = ({ origin, late }: Seat) => { const { first, fresh } = rosterOf(); return (id: Place): boolean => (origin ? first.has(id) : late || !fresh.has(id)); };
/** Commerces du plus proche au plus lointain, parmi ceux qu'il connaît. */
function shopsNear(from: Place, seat: Seat): Place[] {
  const key = `${seat.origin}${seat.late}:${from}`, knows = knowsPlace(seat);
  let list = shopsBy.get(key);
  if (!list) {
    const { kinds, anchors } = rosterOf(), at = basePos(from);
    list = [...kinds].filter(([id, k]) => (k === 'commerce' || k === 'epicerie') && knows(id))
      .map(([id]) => ({ id, d: distance(anchors.get(id)!, at) })).sort((a, b) => a.d - b.d).map(({ id }) => id);
    shopsBy.set(key, list);
  }
  return list;
}
/** Bancs, terrasses et places où l'on se promène, à portée de ce bâtiment. */
function strollsFrom(from: Place, origin: boolean): Place[] {
  const key = `${origin}:${from}`;
  let list = strolls.get(key);
  if (!list) {
    const map = getMap(), net = netOf(map), at = basePos(from);
    list = origin ? Object.keys(TOWN.strolls).filter((id) => distance(strollBase(id)!, at) <= S.strollRange).map((id) => `@${id}`)
      : map.walkSpots.flatMap((s, i) => (canStroll(s.kind) && net.spotNode[i] >= 0 && distance(s.pos, at) <= S.strollRange ? [`@${s.id}`] : []));
    strolls.set(key, list);
  }
  return list;
}
function hauntsOf(seat: Seat): Haunts {
  const known = haunts[seat.index];
  if (known) return known;
  const { kinds, seats, anchors, zoneOf } = rosterOf(), other = (id: string) => id !== seat.workplaceId, { origin } = seat, knows = knowsPlace(seat);
  const bars = [...kinds].filter(([id, k]) => (k === 'bar' || k === 'nuit') && other(id) && knows(id)).map(([id]) => id);
  if (seat.late) { const at = basePos(seat.buildingId); bars.sort((a, b) => distance(anchors.get(a)!, at) - distance(anchors.get(b)!, at)); }
  /** Un tard venu reste dans son quartier trois fois sur quatre, sinon il va au plus proche ailleurs. `list` : du plus proche au plus lointain. */
  const local = (list: Place[]): Place[] => {
    if (!seat.late) return list;
    const home = zoneOf(seat.buildingId), own = list.filter((id) => zoneOf(id) === home), away = list.filter((id) => zoneOf(id) !== home).slice(0, 1);
    return own.length ? [0, 1, 2].map((i) => own[i % own.length]).concat(away) : list.slice(0, 3);
  };
  const near = (from: Place) => shopsNear(from, seat).slice(0, 5).filter(other).slice(0, 4);
  const own = seat.hauntId && other(seat.hauntId) ? seat.hauntId : null, buys = own !== null && (kinds.get(own) === 'commerce' || kinds.get(own) === 'epicerie');
  return (haunts[seat.index] = {
    shop: buys ? own : null, shops: seat.late ? local(shopsNear(seat.buildingId, seat).filter(other)) : near(seat.buildingId), nearWork: seat.workplaceId ? near(seat.workplaceId) : [],
    bar: buys ? null : own, bars: local(bars),
    strolls: strollsFrom(seat.buildingId, origin),
    // Chez quelqu'un qu'il connaît, dans les étages seulement : une maison où l'on entre garde ses vrais occupants.
    friends: seat.links.map((l) => seats[l.to]).filter((o) => (!origin || o.origin) && o.dwelling.includes('/') && o.buildingId !== seat.buildingId).map((o) => o.buildingId),
  });
}

/** Sorties qui commencent ce jour-là, dans l'ordre. Heures depuis minuit, au-delà de 24 pour la nuit. */
function staysOf(seat: Seat, p: Person, day: number): Stay[] {
  const rng = rngOf(`sorties:${p.id}:${day}`), home = p.buildingId;
  const h = hauntsOf(seat), pick = (list: Place[]) => (list.length ? rng.pick(list) : null);
  const window = awayWindow(p, day), work = p.workplaceId;
  const stays: Stay[] = [];
  if (seat.first && !seat.keeper) {
    // V3 : parti de la première à la dernière minute de son absence, jamais autrement. Le repérage d'une maison en dépend.
    if (!window) return [];
    const { from, to } = window, length = to - from;
    const single = (activity: ActivityId, place: Place): Stay[] => {
      const t = Math.min(trip(home, place), (length - SHORTEST) / 2);
      return [{ from: from + t, to: to - t, activity, place, way: t }];
    };
    if (work) {
      const start = from + trip(home, work), shop = h.shop ?? pick(h.nearWork);
      if (shop && rng.chance(S.errands.chance)) {
        const back = trip(shop, home), go = trip(work, shop), there = to - back - S.errands.duration * 0.6, hour = there % 24;
        if (there - go - start > length / 2 && hour >= PEOPLE.open.commerce[0] && hour < PEOPLE.open.commerce[1] - SHORTEST) {
          return [{ from: start, to: there - go, activity: 'travail', place: work }, { from: there, to: to - back, activity: 'courses', place: shop }];
        }
      }
      return single('travail', work);
    }
    const kind = rng.weighted({ courses: 3, promenade: 4, visite: 2 });
    const friend = kind === 'visite' ? pick(h.friends) : null, shop = kind === 'courses' ? (h.shop ?? pick(h.shops)) : null;
    if (friend) return single('visite', friend);
    if (shop) return single('courses', shop);
    const place = pick(h.strolls);
    if (place) return single('promenade', place);
    // Appartement loin de tout banc : il va faire ses courses plutôt que d'être absent sans être nulle part.
    const market = seat.origin ? null : h.shop ?? pick(h.shops) ?? h.bar;
    return market ? single('courses', market) : [];
  }

  // Un mot d'excuse, et la journée change : il ne va pas travailler.
  const off = !seat.keeper && (day % CLOCK.weekDays === p.restDay || rng.chance(S.surprise));
  if (work && window && !off) {
    const kind = rosterOf().kinds.get(work), [open, close] = PEOPLE.open.bar;
    if (kind === 'bar') stays.push({ from: open - 0.2, to: close + 24, activity: 'travail', place: work });
    else stays.push({ from: window.from, to: window.to, activity: 'travail', place: work });
  }
  const asleep = [sleepWindow(p, day - 1), sleepWindow(p, day)].map((w, i) => (w && i === 0 ? { from: w.from - 24, to: w.to - 24 } : w));
  const night = p.job === 'nuit' ? asleep : asleep.slice(0, 1);
  const before = (from: Place, to: Place) => trip(from, to);
  const fits = (from: number, to: number, place: Place): boolean => night.every((w) => !w || to <= w.from || from - trip(home, place) >= w.to)
    && stays.every((o) => to + before(place, o.place) <= o.from || from - before(o.place, place) >= o.to);
  const add = (chance: number, hours: number[], duration: number, activity: ActivityId, place: () => Place | null, last = LAST_CALL) => {
    if (!rng.chance(Math.min(1, chance))) return;
    const at = place();
    if (!at) return;
    for (let k = 0; k < 4; k++) {
      const from = rng.range(...range(hours)), to = Math.min(last, from + duration * rng.range(0.7, 1.3));
      if (to - from < SHORTEST || !fits(from, to, at)) continue;
      stays.push({ from, to, activity, place: at });
      return;
    }
  };
  // Sans travail ce jour-là, on sort davantage.
  const idle = stays.length ? 1 : 1.5;
  add(S.errands.chance * idle, S.errands.hours, S.errands.duration, 'courses', () => h.shop ?? pick(h.shops), PEOPLE.open.commerce[1] - 0.1);
  add(S.walk.chance * idle, S.walk.hours, S.walk.duration, 'promenade', () => pick(h.strolls));
  add(S.bar.chance, S.bar.hours, S.bar.duration, 'bar', () => h.bar ?? pick(h.bars));
  add(S.visit.chance * idle, S.visit.hours, S.visit.duration, 'visite', () => pick(h.friends));
  // Imprévu : à n'importe quelle heure, il a besoin de prendre l'air.
  add(S.surprise, [7, 23], S.walk.duration, 'promenade', () => pick(h.strolls));
  return stays.sort((a, b) => a.from - b.from);
}

// ---------------------------------------------------------------------------
// La journée complète
// ---------------------------------------------------------------------------

const sorties = new Map<string, Map<number, Stay[]>>();
/** Trois jours servent à en construire un : chacun n'est tiré qu'une fois. */
function keptStays(seat: Seat, p: Person, day: number): Stay[] {
  let days = sorties.get(p.id);
  if (!days) sorties.set(p.id, (days = new Map()));
  let stays = days.get(day);
  if (!stays) {
    if (days.size >= 4) days.clear();
    days.set(day, (stays = staysOf(seat, p, day)));
  }
  return stays;
}

function build(seat: Seat, p: Person, day: number): Leg[] {
  const home = p.buildingId;
  const stays = [-1, 0, 1].flatMap((d) => keptStays(seat, p, day + d).map((s) => ({ ...s, from: s.from + d * 24, to: s.to + d * 24 })));
  const raw: Leg[] = [];
  const push = (from: number, to: number, activity: ActivityId, place: Place, next: Place | null = null) => {
    if (to > from) raw.push({ from, to, activity, place, next });
  };
  let t = -48, last: Stay | null = null;
  const goHome = () => {
    if (!last) return;
    const d = last.way ?? trip(last.place, home);
    push(t, t + d, 'trajet', last.place, home);
    t += d;
    last = null;
  };
  for (const s of stays) {
    if (s.to <= t) continue;
    if (last && s.from - t >= trip((last as Stay).place, home) + trip(home, s.place) + WORTH_IT) goHome();
    const place: Place = last ? (last as Stay).place : home;
    let leave = Math.max(t, s.from - (s.way ?? trip(place, s.place)));
    // Il s'attarde un peu plutôt que de rentrer pour rien ; du travail, il part à l'heure et arrive en avance.
    const early = last !== null && (last as Stay).activity === 'travail' ? leave - t : 0;
    leave -= early;
    push(t, leave, last ? (last as Stay).activity : 'chez_soi', place);
    const from = Math.max(leave, s.from - early);
    push(leave, from, 'trajet', place, s.place);
    push(from, s.to, s.activity, s.place);
    t = s.to;
    last = s;
  }
  goHome();
  push(t, 72, 'chez_soi', home);

  const beds = [-1, 0].flatMap((d) => { const w = sleepWindow(p, day + d); return w ? [{ from: w.from + d * 24, to: w.to + d * 24 }] : []; });
  const legs: Leg[] = [];
  const add = (leg: Leg) => {
    const from = Math.max(0, leg.from), to = Math.min(24, leg.to), before = legs[legs.length - 1];
    if (to <= from) return;
    if (before && before.activity === leg.activity && before.place === leg.place && !leg.next && !before.next) before.to = to;
    // Un trajet garde ses vraies bornes : on doit savoir où il en est, même à cheval sur minuit.
    else legs.push(leg.next ? { ...leg } : { ...leg, from, to });
  };
  for (const leg of raw) {
    if (leg.to <= 0 || leg.from >= 24) continue;
    if (leg.activity !== 'chez_soi') { add(leg); continue; }
    let at = leg.from;
    for (const bed of beds) {
      const from = Math.max(at, bed.from), to = Math.min(leg.to, bed.to);
      if (to <= from) continue;
      add({ ...leg, from: at, to: from });
      add({ ...leg, activity: 'dort', from, to });
      at = to;
    }
    add({ ...leg, from: at });
  }
  return legs;
}

const plans = new Map<number, Map<string, Leg[]>>();
/** Journées déjà calculées : trois jours au plus. */
export function planOf(seat: Seat, p: Person, day: number): Leg[] {
  let days = plans.get(day);
  if (!days) {
    if (plans.size >= 3) plans.delete([...plans.keys()].sort((a, b) => Math.abs(b - day) - Math.abs(a - day))[0]);
    plans.set(day, (days = new Map()));
  }
  let legs = days.get(p.id);
  if (!legs) days.set(p.id, (legs = build(seat, p, day)));
  return legs;
}
export function slotsOf(seat: Seat, p: Person, day: number): ScheduleSlot[] {
  return planOf(seat, p, day).map((l) => ({
    from: Math.max(0, l.from), to: Math.min(24, l.to), activity: l.activity, buildingId: l.next || isSpot(l.place) ? null : l.place,
  }));
}
export function legAt(seat: Seat, p: Person, now: number): { leg: Leg; hour: number; day: number } {
  const { day, hour } = clockOf(now), legs = planOf(seat, p, day);
  return { leg: legs.find((l) => hour < l.to) ?? legs[legs.length - 1], hour, day };
}

// ---------------------------------------------------------------------------
// Dehors : où exactement
// ---------------------------------------------------------------------------

const nodes = new Map<Place, number>();
/** Le plus proche, le premier de la liste à égalité. On cherche de plus en plus loin plutôt que dans toute la ville. */
function nearestNode(net: Net, at: Vec2): number {
  for (let reach = 16; ; reach *= 2) {
    let node = -1, gap = Infinity;
    for (const k of reach < 4096 ? nearIn(net, 'nodes', at, reach) : net.nodes.keys()) {
      const d = distance(net.nodes[k], at);
      if ((d < gap || (d === gap && k < node)) && net.out[k].length) { gap = d; node = k; }
    }
    // Au-delà de `reach`, un plus proche a pu échapper à la recherche.
    if (gap <= reach || reach >= 4096) return node;
  }
}
/** Point du réseau des trottoirs devant ce lieu. */
export function nodeOf(net: Net, place: Place): number {
  let node = nodes.get(place);
  if (node === undefined) {
    const i = spotIndex(place), at = placePos(place);
    node = i >= 0 ? net.spotNode[i] : -1;
    if (node < 0) node = nearestNode(net, at);
    nodes.set(place, node!);
  }
  return node!;
}
/** Prépare une personne de plus : les lieux de sa journée, et son chemin si elle marche en ce moment. Un peu à chaque pas, pour ne jamais tout calculer d'un coup. */
export function warmLegs(seat: Seat, p: Person, now: number): void {
  const net = netOf(getMap()), { leg, hour, day } = legAt(seat, p, now);
  for (const { place } of planOf(seat, p, day)) nodeOf(net, place);
  if (leg.next) legPos(leg, hour);
}

/** Chemin d'un nœud à l'autre : arêtes prises, et distance restante à chaque nœud. Vide : même endroit, ou aucun passage. */
interface Path { nodes: number[]; edges: number[]; left: number[] }
const paths = new Map<number, Path>();
/** Chemins gardés : largement ceux qui marchent en même temps dans la ville. */
const MAX_PATHS = 600;
function pathOf(net: Net, start: number, goal: number): Path {
  const key = start * net.nodes.length + goal;
  let path = paths.get(key);
  if (path) return path;
  path = { nodes: [], edges: [], left: [] };
  const { edge, left } = routeFrom(net, goal, start);
  if (start !== goal && Number.isFinite(left[start])) {
    for (let node = start; ;) {
      path.nodes.push(node);
      path.left.push(left[node]);
      if (node === goal) break;
      const e = net.edges[edge[node]];
      path.edges.push(edge[node]);
      node = e.a === node ? e.b : e.a;
    }
  }
  if (paths.size >= MAX_PATHS) paths.delete(paths.keys().next().value!);
  paths.set(key, path);
  return path;
}

/** Sur une arête du réseau : entre ses points `i - dir` et `i`, en allant vers `i`. */
export interface Track { pos: Vec2; edge: number; dir: 1 | -1; i: number; from: number }
export function trackOf(a: Place, b: Place, share: number): Track | null {
  const net = netOf(getMap()), { nodes: way, edges, left } = pathOf(net, nodeOf(net, a), nodeOf(net, b));
  if (!edges.length) return null;
  const rest = left[0] * (1 - Math.min(1, Math.max(0, share)));
  for (let n = 0; n < edges.length; n++) {
    if (left[n + 1] > rest) continue;
    const node = way[n], id = edges[n], e = net.edges[id], forward = e.a === node;
    let walk = e.length * ((left[n] - rest) / Math.max(1e-6, left[n] - left[n + 1]));
    const dir = forward ? 1 : -1;
    for (let i = forward ? 1 : e.pts.length - 2; i >= 0 && i < e.pts.length; i += dir) {
      const p = e.pts[i - dir], q = e.pts[i], d = distance(p, q), end = i === (forward ? e.pts.length - 1 : 0);
      if (walk > d && !end) { walk -= d; continue; }
      const t = d ? Math.min(1, walk / d) : 0;
      return { pos: { x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t }, edge: id, dir, i, from: node };
    }
  }
  return null;
}
export function legPos(leg: Leg, hour: number): Vec2 {
  if (!leg.next) return { ...placePos(leg.place) };
  const share = shareOf(leg, hour);
  return trackOf(leg.place, leg.next, share)?.pos ?? { ...placePos(share < 0.5 ? leg.place : leg.next) };
}
export const shareOf = (leg: Leg, hour: number): number => (hour - leg.from) / Math.max(1e-6, leg.to - leg.from);

/** En deuil, il ne sort plus. Les 65 de la V3 gardent leurs heures : seule leur humeur change. */
export const staysIn = (state: GameState, seat: Seat, now: number): boolean => (!seat.first || seat.keeper)
  && (state.people.list[seat.key]?.mourningUntil ?? 0) > now;

const outside = new Map<string, Seat[]>();
let owner: PeopleState | null = null, signature = '';
/**
 * Ceux qui passent au moins un moment dehors pendant cette heure-là. Un petit rangement par heure, refait quand quelqu'un
 * arrive ou part : le reste du temps, chercher autour du joueur ne regarde que ceux-là.
 */
export function outdoors(state: GameState, day: number, hour: number): readonly Seat[] {
  const version = `${state.people.memo.version ?? 0}`;
  if (version !== signature || owner !== state.people) { outside.clear(); signature = version; owner = state.people; }
  const key = `${day}:${hour}`;
  let list = outside.get(key);
  if (!list) {
    if (outside.size > 6) outside.clear();
    list = rosterOf().seats.filter((s) => !isGone(state.people.list[s.key]) && planOf(s, personAt(s, generationOf(state, s.key)), day)
      .some((l) => l.from < hour + 1 && l.to > hour && (l.next !== null || isSpot(l.place))));
    outside.set(key, list);
  }
  return list;
}
