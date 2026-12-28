/**
 * Lieux de tous les jours : comptoirs, heures qui passent, `use_venue`. Propriétaire : dev-monde. Contrat : docs/grande-carte/ETAT-LIEUX.md.
 * Entrer et sortir : `home/tower.ts`. Forcer la porte : `home/hall.ts`. Voler : `home/active.ts`, comme dans une boutique.
 */
import { MISSIONS, VENUES } from '../../../data';
import { canPay, spend } from '../../economy';
import { playerUnit } from '../../player/move';
import { distance, isActive, noCost } from '../../query';
import type { GameState, MapDef, RejectReason, SimContext, VenueCommand, VenueCounter, VenueDef, VenueUse } from '../../types';
import { enterShop, lockUpShop } from '../home/active';
import { homeState, inHome, reachOf } from '../home/flats';
import { sheetOf } from '../sheet';
import { HOUR, isCurtained, isInHours, isVenueOpen, shopsHere, venueAt, venueById, venueMarks, venueState } from './facts';

export { isVenueOpen, venueAt, venueById, venueMarks, venueShops, venueState } from './facts';

export type UseVenue = Extract<VenueCommand, { type: 'use_venue' }>;
/** Le portier prévient cette part d'une heure de jeu avant la fermeture. */
const SOON = 0.5;
/** Pas entre deux regards : une seconde. */
const PERIOD = 20;

/** Comptoir le plus proche à portée : dedans, dehors, ou depuis la voiture pour ceux qui servent ainsi. `use` : seulement cet usage. Ouvert ou non. */
export function counterNear(state: GameState, map: MapDef, use?: VenueUse): { venue: VenueDef; counter: VenueCounter } | null {
  const unit = playerUnit(state);
  if (!unit || !isActive(unit)) return null;
  const here = venueAt(state, map), driving = unit.vehicleId !== null, inside = here && sheetOf(state, map)?.plan.venue?.counters;
  let best = MISSIONS.sortie.interactDistance, found: { venue: VenueDef; counter: VenueCounter } | null = null;
  const look = (venue: VenueDef, counters: readonly VenueCounter[]) => {
    for (const counter of counters) {
      if ((use && counter.use !== use) || (driving && !counter.fromCar)) continue;
      const gap = reachOf(unit.pos, counter.pos);
      if (gap <= best) { best = gap; found = { venue, counter }; }
    }
  };
  if (here) look(here, inside ?? []); else for (const venue of map.venues ?? []) if (venue.outside.length) look(venue, venue.outside);
  return found;
}

/** L'employé d'un comptoir porte son nom dans `unit.memo.comptoir`. À terre ou en fuite, plus personne ne sert. */
function isServed(state: GameState, counter: VenueCounter): boolean {
  const clerk = counter.clerk && state.mission?.units.find((u) => u.faction === 'civil' && u.memo.comptoir === counter.id);
  return !clerk || (isActive(clerk) && distance(clerk.pos, counter.clerk!.pos) <= MISSIONS.sortie.interactDistance);
}

export function checkVenueCommand(state: GameState, map: MapDef, c: UseVenue): RejectReason | null {
  const unit = playerUnit(state), venue = venueById(map, c.venueId), { mission } = state;
  if (!mission?.sortie?.player || mission.outcome || !unit || !isActive(unit) || unit.carrying !== null || state.player.bodyId !== null) return 'personnage_indisponible';
  const counters = venue && (venue.indoor ? venueAt(state, map) === venue && sheetOf(state, map)?.plan.venue?.counters : venue.outside);
  const counter = counters ? counters.find((o) => o.id === c.counterId) : undefined;
  if (!venue || !counter) return counters === false ? 'hors_de_portee' : 'introuvable';
  if (reachOf(unit.pos, counter.pos) > MISSIONS.sortie.interactDistance || (unit.vehicleId !== null && !counter.fromCar)) return 'hors_de_portee';
  if (!isVenueOpen(state, venue.id) || !isServed(state, counter)) return 'pas_encore_disponible';
  const marks = venueState(state, venue.id), { now } = state.time;
  if ((marks.bannedUntil ?? 0) > now) return 'respect_insuffisant';
  if (mission.stage === 'action') return 'pas_au_calme';
  const offer = offerOf(venue.id, counter.use, c.item);
  if (!offer) return 'introuvable';
  if ((marks.nextAt?.[counter.use] ?? 0) > now) return 'deja_fait';
  return canPay(state, { ...noCost(), money: offer.price }, 'libre') ? null : 'trop_cher';
}
/** Ce que coûte un passage, et ce qu'il calme. null : pas encore servi. */
function offerOf(venueId: string, use: VenueUse, item = 0): { price: number; calm: number } | null {
  return use === 'manger' ? VENUES[venueId].menu?.[item] ?? null : null;
}

export function applyVenueCommand(ctx: SimContext, c: UseVenue): RejectReason | null {
  const { state, map } = ctx, reason = checkVenueCommand(state, map, c);
  if (reason) return reason;
  const unit = playerUnit(state)!, { counter } = counterOf(state, map, c), offer = offerOf(c.venueId, counter.use, c.item)!;
  if (offer.price && !spend(ctx, { ...noCost(), money: offer.price })) return 'trop_cher';
  unit.stress = Math.max(0, unit.stress - offer.calm);
  const wait = VENUES[c.venueId].waits?.[counter.use];
  if (wait) (venueMarks(state, c.venueId).nextAt ??= {})[counter.use] = state.time.now + wait * HOUR;
  ctx.emit({ type: 'venue_used', venueId: c.venueId, counterId: counter.id, use: counter.use, pos: { ...counter.pos }, money: offer.price });
  return null;
}
function counterOf(state: GameState, map: MapDef, c: UseVenue): { counter: VenueCounter } {
  const { outside, indoor } = venueById(map, c.venueId)!;
  return { counter: (indoor ? sheetOf(state, map)!.plan.venue!.counters : outside).find((o) => o.id === c.counterId)! };
}

/** Un pas : les heures qui passent, et la boutique où il se trouve. */
export function stepVenues(ctx: SimContext): void {
  const { state, map } = ctx, { homes, time } = state, here = venueAt(state, map);
  if (here && homes.sheet!.floor === 0) stepShop(ctx);
  if (time.tick % PERIOD) return;
  for (const venue of map.venues ?? []) {
    const { id } = venue, change = isInHours(id, time.now), before = isInHours(id, time.now - PERIOD * ctx.dt), later = time.now + SOON * HOUR;
    if (change !== before) {
      if (change && !isVenueOpen(state, id)) continue;
      ctx.emit({ type: 'venue_changed', venueId: id, change: change ? 'ouvre' : 'ferme' });
      if (here !== venue) continue;
      // Les rideaux se lèvent ou se baissent sous ses yeux.
      homes.sheet!.revision++;
      if (!change) lockUpShop(ctx);
    } else if (change && !isInHours(id, later) && isInHours(id, later - PERIOD * ctx.dt)) ctx.emit({ type: 'venue_changed', venueId: id, change: 'ferme_bientot' });
  }
  for (const id in homes.venues) {
    const marks = homes.venues[id];
    if (marks.bannedUntil !== undefined && marks.bannedUntil <= time.now) delete marks.bannedUntil;
    for (const use in marks.nextAt) if (marks.nextAt[use as VenueUse]! <= time.now) delete marks.nextAt[use as VenueUse];
    if (marks.nextAt && !Object.keys(marks.nextAt).length) delete marks.nextAt;
    if (!Object.keys(marks).length) delete homes.venues[id];
  }
  if (homes.venues && !Object.keys(homes.venues).length) delete homes.venues;
}
/** Dans une boutique du lieu, la fouille et l'alarme répondent comme dans celles de la rue. Vidée il y a peu : rien à y prendre. */
function stepShop(ctx: SimContext): void {
  const { state, map } = ctx, { homes, mission, time } = state, me = playerUnit(state);
  if (homes.active || homes.hall || !me || !isActive(me) || !mission?.sortie?.player || mission.outcome) return;
  const shop = shopsHere(state, map).find((s) => inHome(map, s.home, me.pos) && !isCurtained(state, s));
  if (shop && homeState(state, shop.home.id).restUntil <= time.now) enterShop(ctx, shop.home, isVenueOpen(state, shop.home.towerId!) ? 'cle' : 'crochetage', me);
}
