/**
 * V4. 400 habitants suivis en données. Propriétaire : dev-pnj. Seul dossier à écrire dans `state.people`.
 * Tout ce qui se déduit d'une graine ou de l'heure est une fonction pure ; l'état ne garde que ce qui a changé.
 * Avant l'ouverture (`V4_OPEN` faux), `stepPeople` n'est jamais appelé et ces fonctions répondent « personne ».
 *
 * `roster.ts` : qui habite et travaille où, liens. `day.ts` : la journée et les trajets. `facts.ts` : souvenirs et rumeurs.
 * `fate.ts` : départs, deuil, remplaçants. `scene.ts` : ceux que l'on croise, témoins et gestes.
 *
 * Clés de `people.memo` : `version` (départs et arrivées), `u_<unité>` (son habitant), `m_<habitant>` (mort pas encore découvert),
 * `prenoms` (noms en double déjà corrigés), `r_ q_ w_ p_ x_ z_<rumeur>` (qui la porte, quartiers atteints, poids, police prévenue, lieu), `g_ coup_ tache_...` (délais), `salut_<habitant>` (jour où on l'a salué).
 */
import { PEOPLE } from '../../../data';
import { clockOf } from '../../city';
import { V4_OPEN, distance } from '../../query';
import type {
  DistrictId, GameState, PeopleState, Person, PersonLink, Resident, ScheduleSlot, SimContext, Vec2, Whereabouts,
} from '../../types';
import { isAtHome, residentsAtHome, residentsOf } from '../residents';
import { legAt, legPos, outdoors, placePos, slotsOf, staysIn, warmLegs } from './day';
import { moodOf as readMood, stepRumors } from './facts';
import { syncHomes, visit } from './fate';
import { currentId, generationOf, isGone, livingIds, personAt, rosterOf, seatOf, split, type Seat } from './roster';
import { renameTwins } from './twins';
import { bodies, forgetUnits, isWalker, readScene, stepGestures } from './scene';

/** Un fait arrive aux oreilles de quelqu'un : souvenir, puis rumeur. Pour `crime`, `contracts`, `justice`, `property`. */
export { tell } from './facts';
/**
 * Mort, disparu, parti, à l'hôpital, en prison, revenu. `until` : fin prévue. Émet `person_fate`. Sans effet s'il l'est déjà.
 * Un mort n'est pleuré, puis remplacé, qu'une fois son corps trouvé ou son affaire connue.
 */
export { setFate } from './fate';
/** `personOfUnit` : habitant derrière une unité, dans la rue ou chez lui. `linkUnit`, `gesture` : pour `crowd`. */
export { gesture, linkUnit, personOfUnit } from './scene';

export function newPeople(): PeopleState {
  return { list: {}, rumors: [], cursor: 0, memo: {} };
}

/** Celui qui porte cet identifiant, même déjà remplacé : une affaire peut encore parler d'un mort. */
function find(state: GameState, personId: string): { seat: Seat; person: Person } | null {
  if (!V4_OPEN) return null;
  const { key, generation } = split(personId), seat = rosterOf().byKey.get(key);
  return seat && generation <= generationOf(state, key) ? { seat, person: personAt(seat, generation) } : null;
}
const current = (state: GameState, seat: Seat): Person => personAt(seat, generationOf(state, seat.key));

/** Identifiants des habitants en vie dans la ville, toujours dans le même ordre. 400 au plus. */
export function everyone(state: GameState): readonly string[] {
  return V4_OPEN ? livingIds(state) : [];
}
/** Un habitant, remplaçant compris. null s'il n'existe pas. Accepte les identifiants de `residentsOf` (V3). */
export function personOf(state: GameState, personId: string): Person | null {
  return find(state, personId)?.person ?? null;
}
/** Ceux qui vivent ou travaillent dans ce bâtiment. */
export function peopleOf(state: GameState, buildingId: string): Person[] {
  if (!V4_OPEN) return [];
  const { tenants, staff } = rosterOf();
  return [...new Set([...(tenants.get(buildingId) ?? []), ...(staff.get(buildingId) ?? [])])]
    .filter((s) => !isGone(state.people.list[s.key])).map((s) => current(state, s));
}
/**
 * 2 à 6 liens. Réciproques : si A connaît B, B connaît A, même mort ou parti : `whereIs` rend alors null.
 * Un remplaçant n'est pas de la famille de ceux chez qui il s'installe : il devient leur voisin.
 */
export function linksOf(state: GameState, personId: string): PersonLink[] {
  const found = find(state, personId);
  if (!found) return [];
  const { seats } = rosterOf(), { generation } = split(personId);
  return found.seat.links.map(({ to, kind }) => {
    const other = seats[to];
    return { personId: currentId(state, other), kind: kind === 'famille' && generationOf(state, other.key) !== generation ? 'voisin' : kind };
  });
}
/** Sa journée, de minuit à minuit, sans trou. `day` : `clockOf(now).day`. Pure : même habitant, même jour, même réponse. */
export function scheduleOf(state: GameState, personId: string, day: number): ScheduleSlot[] {
  const found = find(state, personId);
  return found ? slotsOf(found.seat, found.person, day) : [];
}
/**
 * Où il est. null : mort, disparu, parti ou remplacé. S'il est dans la rue près du joueur, c'est sa vraie place. Hôpital ou
 * prison : `absent`, sans bâtiment.
 */
export function whereIs(state: GameState, personId: string, now: number): Whereabouts | null {
  const found = find(state, personId);
  if (!found || !seatOf(state, personId)) return null;
  const { seat, person } = found, rec = state.people.list[seat.key];
  if (isGone(rec)) return null;
  const home: Whereabouts = { activity: 'chez_soi', buildingId: person.buildingId, pos: { ...placePos(person.buildingId) }, to: null };
  if (rec && rec.fate !== 'vivant' && (rec.until === null || now < rec.until)) return { ...home, activity: 'absent', buildingId: null };
  if (Math.abs(now - state.time.now) < 1) {
    const b = bodies(state).get(personId);
    if (b) {
      const { leg } = legAt(seat, person, now), pos = { ...b.pos };
      if (!isWalker(b) && state.npc.minds[b.id]?.residentId === personId && !leg.next) return { activity: leg.activity, buildingId: seat.homeId, pos, to: null };
      return { activity: leg.activity === 'promenade' ? 'promenade' : 'trajet', buildingId: null, pos, to: { ...placePos(leg.next ?? leg.place) } };
    }
  }
  if (staysIn(state, seat, now)) return { ...home, activity: 'deuil' };
  const { leg, hour } = legAt(seat, person, now);
  const mourning = (rec?.mourningUntil ?? 0) > now && leg.activity === 'chez_soi';
  return {
    activity: mourning ? 'deuil' : leg.activity, buildingId: leg.next || leg.activity === 'promenade' ? null : leg.place, pos: legPos(leg, hour),
    to: leg.next ? { ...placePos(leg.next) } : null,
  };
}
/** Dehors et à moins de `range` mètres : candidats pour la scène, `PEOPLE.sceneMax` au plus. Les plus proches d'abord. */
export function peopleNear(state: GameState, pos: Vec2, range: number): Person[] {
  if (!V4_OPEN) return [];
  const { now } = state.time, { day, hour } = clockOf(now), near: { p: Person; d: number }[] = [];
  const real = bodies(state);
  for (const seat of outdoors(state, day, Math.floor(hour))) {
    const rec = state.people.list[seat.key];
    if (rec && (rec.fate !== 'vivant' || staysIn(state, seat, now))) continue;
    const p = current(state, seat);
    if (real.has(p.id)) continue;
    const { leg } = legAt(seat, p, now);
    if (!leg.next && leg.activity !== 'promenade') continue;
    const d = distance(legPos(leg, hour), pos);
    if (d <= range) near.push({ p, d });
  }
  for (const [id, b] of real) {
    const d = distance(b.pos, pos), p = d <= range && isWalker(b) ? personOf(state, id) : null;
    if (p) near.push({ p, d });
  }
  return near.sort((a, b) => a.d - b.d).slice(0, PEOPLE.sceneMax).map(({ p }) => p);
}
/** -100 à 100, 0 pour qui n'a pas d'avis. */
export function opinionOf(state: GameState, personId: string): number {
  const seat = V4_OPEN ? seatOf(state, personId) : null;
  return seat ? state.people.list[seat.key]?.opinion ?? 0 : 0;
}
/** Humeur d'un quartier envers le joueur, 0 hors quartier (null), de -1 (volets fermés, rues vides) à 1 (on offre un verre). Pour `crowd`, le rendu et le son. */
export function moodOf(state: GameState, districtId: DistrictId | null): number {
  return V4_OPEN ? readMood(state, districtId) : 0;
}
/** Ce commerce, bar ou bureau est ouvert à cette heure et a quelqu'un pour le tenir. Vrai pour tout autre bâtiment. */
export function isOpen(state: GameState, buildingId: string): boolean {
  if (!V4_OPEN) return true;
  const { kinds, staff } = rosterOf(), kind = kinds.get(buildingId);
  if (!kind) return true;
  const { now } = state.time, { hour } = clockOf(now), [from, to] = PEOPLE.open[kind];
  if (from <= to ? hour < from || hour >= to : hour < from && hour >= to) return false;
  if (state.crime.cases.some((c) => c.buildingId === buildingId && c.aftermath.closedUntil > now)) return false;
  const team = staff.get(buildingId) ?? [], boss = team[0];
  const works = (s: Seat) => (state.people.list[s.key]?.fate ?? 'vivant') === 'vivant';
  if (boss && !works(boss)) return false;
  // Boutique où l'on entre : il faut que quelqu'un y soit vraiment.
  return !boss?.keeper || team.some((s) => s.keeper && works(s) && !staysIn(state, s, now) && isAtHome(current(state, s), now));
}

/** Occupants actuels d'une maison ou d'une boutique : ceux de la V3, ou leurs remplaçants. Sans la V4, `residentsOf`. */
export function householdOf(state: GameState, homeId: string): Resident[] {
  if (!V4_OPEN) return residentsOf(homeId);
  const { byKey } = rosterOf();
  return residentsOf(homeId).map((r) => byKey.get(r.id)!).filter((s) => (state.people.list[s.key]?.fate ?? 'vivant') === 'vivant').map((s) => current(state, s));
}
/** Occupants présents maintenant. Celui qui est encore dans la rue n'est pas rentré. Sans la V4, `residentsAtHome`. */
export function presentAt(state: GameState, homeId: string): Resident[] {
  const { now } = state.time;
  if (!V4_OPEN) return residentsAtHome(homeId, now);
  const out = bodies(state);
  return householdOf(state, homeId).filter((r) => {
    if (!isAtHome(r, now) || staysAway(state, r, now)) return false;
    const b = out.get(r.id);
    return !b || (!isWalker(b) && state.npc.minds[b.id]?.residentId === r.id);
  });
}
/** Commerçant en deuil : il reste chez lui, pas à la boutique. */
function staysAway(state: GameState, r: Resident, now: number): boolean {
  const seat = seatOf(state, r.id);
  return !!seat?.keeper && staysIn(state, seat, now);
}

/**
 * Les journées en cours, 70 à 130 ms d'un coup pour 400 habitants : à appeler pendant un chargement, avant de rendre une partie au
 * joueur. Ensuite, `stepPeople` prépare chaque lendemain un peu à la fois.
 */
export function warmPeople(state: GameState): void {
  if (!V4_OPEN) return;
  const { day, hour } = clockOf(state.time.now);
  outdoors(state, day, Math.floor(hour));
  // Minuit tombe avant que `stepPeople` ait fait le tour de tout le monde.
  if (hour > 22) outdoors(state, day + 1, 0);
}

/** Pas entre deux passages des tâches lentes. */
const SLOW = 20;

/** Un pas, juste après `stepNpc` : `PEOPLE.perStep` habitants à la fois, et les rumeurs. */
export function stepPeople(ctx: SimContext): void {
  const { state } = ctx, { people, time } = state, { seats } = rosterOf();
  renameTwins(state);
  readScene(ctx);
  stepRumors(ctx);
  if (time.tick % SLOW === 7) {
    syncHomes(ctx);
    forgetUnits(state);
    stepGestures(ctx, (id) => isOpen(state, id));
  }
  const { day, hour } = clockOf(time.now);
  const seconds = (seats.length / PEOPLE.perStep) * ctx.dt;
  for (let n = 0; n < PEOPLE.perStep; n++) {
    const seat = seats[people.cursor % seats.length];
    people.cursor = (people.cursor + 1) % seats.length;
    visit(ctx, seat, seconds);
    // La journée de demain se prépare d'avance, un peu à la fois.
    if (isGone(people.list[seat.key])) continue;
    const person = current(state, seat);
    slotsOf(seat, person, hour > 12 ? day + 1 : day);
    warmLegs(seat, person, time.now);
  }
}
