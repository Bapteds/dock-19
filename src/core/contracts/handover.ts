/**
 * Où rendre compte. D'ordinaire, à l'adresse du commanditaire. La nuit, un contrat sur quatre se remet dans un lieu (`contracts.json`, `lagon`), si le joueur
 * y est admis. L'adresse se choisit une fois, quand le travail est fait. Le lieu ferme, ne veut plus du joueur, ou une scène fait fuir celui qui attend :
 * retour à l'adresse habituelle, avec le temps d'y aller.
 *
 * Celui qui attend est une vraie personne, comme à un rendez-vous : `handoversOf` dit qui, où et jusqu'à quand, `phone.appointmentsOf` l'ajoute aux siens et
 * `npc` l'installe. Sans elle, être sur les lieux un instant suffit.
 *
 * `Contract.memo` : `lagon` vaut `true` tant que c'est prévu, `attend` quand il y est ; `arriveA` et `table`, voir `hasJoined`. `trajet`, `aller` : temps de route.
 */
import { CLIENT_IDS, CONTRACT_GOALS, type ClientId, type Contract, type ContractGoal, type GameState, type MapDef, type SimContext, type Vec2 } from '../types';
import { PHONE } from '../../data';
import { clockOf, nextHour } from '../city/clock';
import { driveTime, traveller } from '../nav';
import { contactIdOf } from '../phone/contacts';
import { hasJoined, isSpoiled, isWelcome, placeById, waiterOf, type Place } from '../phone/meetings';
import { chief, num, placeOf } from './common';
import { MORE } from './config';
import { officeOf } from './generator';

const { lagon: CLUB, act } = MORE, SECOND = 20;

/** Amener quelqu'un se fait à pied, tout près ; et une voix au téléphone ne se montre jamais. */
const GOALS: readonly ContractGoal[] = CONTRACT_GOALS.filter((g) => g !== 'ramener'), FACES: readonly ClientId[] = CLIENT_IDS.filter((c) => c !== 'inconnu');
/** Un contrat sur quatre en tout : ceux qui s'y prêtent en prennent un peu plus, pour les autres. */
export function drawsClub(ctx: SimContext, goal: ContractGoal, clientId: ClientId): boolean {
  const all = CONTRACT_GOALS.length * CLIENT_IDS.length, fit = GOALS.length * FACES.length;
  return GOALS.includes(goal) && FACES.includes(clientId) && ctx.rng.chance(Math.min(1, (CLUB.share * all) / fit));
}

export const isAtClub = (c: Contract): boolean => c.memo.lagon === 'attend';
const contactOf = (c: Contract): string => contactIdOf({ type: 'client', clientId: c.clientId });
const isHour = (now: number): boolean => { const [open, close] = CLUB.hours, { hour } = clockOf(now); return open < close ? hour >= open && hour < close : hour >= open || hour < close; };
const isOpen = (state: GameState, place: Place): boolean => isHour(state.time.now) && isWelcome(state, place);

/** Le travail est fait : où l'attend-on ? Un trajet est cherché, une seule fois. */
export function chooseAddress({ state, map }: SimContext, c: Contract): void {
  if (c.memo.lagon !== true) return;
  const place = placeById(CLUB.venue), { now } = state.time;
  delete c.memo.lagon;
  if (!place || !isOpen(state, place) || now + driveTime(map, traveller(state, map).pos, place.door) >= nextHour(now, CLUB.hours[1])) return;
  c.memo.lagon = 'attend';
  c.dropoff = { ...place.door };
}
/** Une fois par seconde : l'a-t-il rejoint, et l'attend-on encore ? */
export function stepHandover({ state, map }: SimContext, c: Contract): void {
  if (!isAtClub(c) || state.time.tick % SECOND) return;
  const place = placeById(CLUB.venue);
  if (place && isOpen(state, place) && !isSpoiled(state, waiterOf(state, contactOf(c)))) {
    c.memo.table = hasJoined(state, contactOf(c), place, c.memo, chief(state)?.pos ?? null);
    return;
  }
  for (const key of ['lagon', 'arriveA', 'table']) delete c.memo[key];
  c.dropoff = officeOf(state, map, c.clientId);
  c.until = Math.max(c.until, state.time.now + act.reportGrace);
}
/** Où se tenir pour rendre compte au lieu, et si l'on y est. Dehors : sa porte. */
export function tableOf(state: GameState, c: Contract): { pos: Vec2; joined: boolean } {
  const joined = c.memo.table === true, me = chief(state)?.pos;
  return { pos: waiterOf(state, contactOf(c))?.pos ?? (joined && me ? me : c.dropoff!), joined };
}
export const clubName = (): string => placeById(CLUB.venue)?.name ?? '';

/** Les commanditaires qui attendent dans un lieu. Payé, il finit son verre. Vide presque toujours. Pour `phone.appointmentsOf`. Pure. */
export function handoversOf(state: GameState): { contactId: string; venueId: string; until: number }[] {
  const { now } = state.time;
  return state.contracts.list.flatMap((c) => {
    if (!isAtClub(c)) return [];
    const until = c.status === 'accepte' ? Math.min(c.until, nextHour(now, CLUB.hours[1])) : c.status === 'reussi' ? num(c.memo, 'finiA') + PHONE.meetings.talk : 0;
    return until > now ? [{ contactId: contactOf(c), venueId: CLUB.venue, until }] : [];
  });
}

/** Le délai compte la route : du joueur au travail de la cible, puis de là à l'adresse. Un seul trajet cherché par pas ; l'aller s'ajoute au pas qui suit l'accord. */
export function stepRoads({ state, map }: { state: GameState; map: MapDef }): void {
  const seconds = (from: Vec2, to: Vec2): number => { const time = driveTime(map, from, to); return Number.isFinite(time) ? Math.round(time) : 0; };
  for (const c of state.contracts.list) {
    const starts = c.status === 'accepte' && c.memo.aller === true;
    if (!starts && c.status !== 'propose') continue;
    if (c.memo.trajet === undefined) { c.memo.trajet = c.dropoff ? seconds(placeOf(c, 'travail'), c.dropoff) : 0; return; }
    if (!starts) continue;
    c.until += seconds(traveller(state, map).pos, placeOf(c, 'travail')) + num(c.memo, 'trajet');
    delete c.memo.aller;
    return;
  }
}
