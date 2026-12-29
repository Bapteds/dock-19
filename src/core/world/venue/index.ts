/**
 * Lieux de tous les jours : comptoirs, heures qui passent, `use_venue`. Propriétaire : dev-monde. Contrat : docs/grande-carte/ETAT-LIEUX.md.
 * Entrer et sortir : `home/tower.ts`. Forcer la porte : `home/hall.ts`. Voler : `home/active.ts`, comme dans une boutique.
 */
import { MISSIONS, VENUES } from '../../../data';
import { canPay, spend } from '../../economy';
import { clerkAt } from '../../npc';
import { playerUnit } from '../../player/move';
import { cellCenter, isActive, noCost, rectCenter } from '../../query';
import type { GameState, MapDef, RejectReason, SimContext, Unit, VenueCommand, VenueCounter, VenueDef, VenueUse } from '../../types';
import { enterShop, lockUpShop } from '../home/active';
import { fromHome, homeState, inHome, reachOf } from '../home/flats';
import { layoutOf } from '../home/interior';
import { siteInside } from '../coups';
import { sheetOf } from '../sheet';
import { gainOf, SERVICES, stepRoom, type Offer } from './services';
import { inHours, isCurtained, isInHours, isRented, isVenueOpen, shopsHere, venueAt, venueById, venueMarks, venueState } from './facts';

export { isVenueOpen, venueAt, venueById, venueMarks, venueShops, venueState } from './facts';

export type UseVenue = Extract<VenueCommand, { type: 'use_venue' }>;
/** Le portier prévient cette part d'une heure de jeu avant la fermeture. */
const SOON = 0.5;
/** Du milieu d'une voiture à la vitre du guichet, en plus de la portée d'un homme à pied. */
const DOOR = 1.8;
/** Pas entre deux regards : une seconde. */
const PERIOD = 20;

/** Comptoir le plus proche à portée : dedans, dehors, ou depuis la voiture pour ceux qui servent ainsi. `use` : seulement cet usage. Ouvert ou non. */
export function counterNear(state: GameState, map: MapDef, use?: VenueUse): { venue: VenueDef; counter: VenueCounter } | null {
  const unit = playerUnit(state);
  if (!unit || !isActive(unit)) return null;
  const here = venueAt(state, map), driving = unit.vehicleId !== null;
  let best = reachFor(unit), found: { venue: VenueDef; counter: VenueCounter } | null = null;
  const look = (venue: VenueDef, counters: readonly VenueCounter[]) => {
    for (const counter of counters) {
      if ((use && counter.use !== use) || (driving && !counter.fromCar)) continue;
      const gap = reachOf(unit.pos, counter.pos);
      if (gap <= best) { best = gap; found = { venue, counter }; }
    }
  };
  if (here) look(here, countersIn(state, map)); else for (const venue of map.venues ?? []) if (venue.outside.length) look(venue, venue.outside);
  return found;
}

/** De la main, ou de la portière. */
const reachFor = (unit: Unit): number => MISSIONS.sortie.interactDistance + (unit.vehicleId === null ? 0 : DOOR);
/** Comptoirs qui servent, dans le lieu où il se trouve : ceux du plan au rez-de-chaussée, la douche dans la chambre qu'il a louée. */
function countersIn(state: GameState, map: MapDef): readonly VenueCounter[] {
  const open = sheetOf(state, map), plan = open?.plan;
  if (!open || open.sheet.floor === 0) return plan?.venue?.counters ?? [];
  const room = plan!.flats.find((f) => f.open && isRented(state, f.id))?.home, rooms = room ? layoutOf(room).rooms : [], bath = rooms.find((r) => r.module === 'salle_de_bain') ?? rooms.find((r) => r.module === 'cuisine');
  // Pas à travers la cloison du palier : il faut être entré.
  const me = playerUnit(state);
  return room && me && inHome(map, room, me.pos) ? [{ id: 'douche', use: 'laver', pos: fromHome(map, room, bath ? rectCenter(bath.rect) : cellCenter(room.door)), clerk: null }] : [];
}

export function checkVenueCommand(state: GameState, map: MapDef, c: UseVenue): RejectReason | null {
  const unit = playerUnit(state), venue = venueById(map, c.venueId), { mission } = state;
  if (!mission?.sortie?.player || mission.outcome || !unit || !isActive(unit) || unit.carrying !== null || state.player.bodyId !== null) return 'personnage_indisponible';
  const counters = venue && (venue.indoor ? venueAt(state, map) === venue && countersIn(state, map) : venue.outside);
  const counter = counters ? counters.find((o) => o.id === c.counterId) : undefined;
  if (!venue || !counter) return counters === false ? 'hors_de_portee' : 'introuvable';
  // Personne derrière : ni comptoir ouvert, ni employé en fuite.
  if (reachOf(unit.pos, counter.pos) > reachFor(unit) || (unit.vehicleId !== null && !counter.fromCar)) return 'hors_de_portee';
  if (!isVenueOpen(state, venue.id) || (venue.indoor && counter.clerk && !clerkAt(state, counter))) return 'pas_encore_disponible';
  const marks = venueState(state, venue.id), { now } = state.time;
  if ((marks.bannedUntil ?? 0) > now) return 'respect_insuffisant';
  if (mission.stage === 'action') return 'pas_au_calme';
  const offer = offerOf(venue.id, counter.use, c.item), service = SERVICES[counter.use];
  if (!offer || !service) return 'introuvable';
  if ((marks.nextAt?.[counter.use] ?? 0) > now) return 'deja_fait';
  const reason = service.check?.(state, map, venue.id);
  if (reason) return reason;
  return canPay(state, { ...noCost(), money: offer.price }, 'libre') ? null : 'trop_cher';
}
/** Ce que coûte un passage, et ce qu'il calme. */
function offerOf(venueId: string, use: VenueUse, item = 0): Offer | null {
  return use === 'manger' ? VENUES[venueId].menu?.[item] ?? null : { price: VENUES[venueId].prices?.[use] ?? 0, calm: gainOf(venueId, use).calm ?? 0 };
}

export function applyVenueCommand(ctx: SimContext, c: UseVenue): RejectReason | null {
  const { state, map } = ctx, reason = checkVenueCommand(state, map, c);
  if (reason) return reason;
  const unit = playerUnit(state)!, { indoor, outside } = venueById(map, c.venueId)!, counter = (indoor ? countersIn(state, map) : outside).find((o) => o.id === c.counterId)!, offer = offerOf(c.venueId, counter.use, c.item)!;
  if (offer.price && !spend(ctx, { ...noCost(), money: offer.price })) return 'trop_cher';
  unit.stress = Math.max(0, unit.stress - offer.calm);
  SERVICES[counter.use]!.apply?.(ctx, c.venueId, unit);
  const wait = VENUES[c.venueId].waits?.[counter.use];
  if (wait) (venueMarks(state, c.venueId).nextAt ??= {})[counter.use] = inHours(state.time.now, wait);
  ctx.emit({ type: 'venue_used', venueId: c.venueId, counterId: counter.id, use: counter.use, pos: { ...counter.pos }, money: offer.price });
  return null;
}

/** Un pas : les heures qui passent, et la boutique où il se trouve. */
export function stepVenues(ctx: SimContext): void {
  const { state, map } = ctx, { homes, time } = state, here = venueAt(state, map);
  if (here && homes.sheet!.floor === 0) stepShop(ctx);
  if (time.tick % PERIOD) return;
  for (const venue of map.venues ?? []) {
    const { id } = venue, change = isInHours(id, time.now), before = isInHours(id, time.now - PERIOD * ctx.dt), later = inHours(time.now, SOON);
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
    stepRoom(ctx, id);
    if (marks.bannedUntil !== undefined && marks.bannedUntil <= time.now) delete marks.bannedUntil;
    for (const use in marks.nextAt) if (marks.nextAt[use as VenueUse]! <= time.now) delete marks.nextAt[use as VenueUse];
    if (marks.nextAt && !Object.keys(marks.nextAt).length) delete marks.nextAt;
    if (!Object.keys(marks).length) delete homes.venues[id];
  }
  if (homes.venues && !Object.keys(homes.venues).length) delete homes.venues;
}
/** Rideaux baissés au pas d'avant, pour annoncer ceux qui bougent. Hors de la sauvegarde : sans lui, rien à annoncer. */
let drawn: { homes: GameState['homes']; towerId: string; ids: Set<string> } | null = null;
/** À la fin du pas, après les serrures : le son du rideau tombe avec `home_entered`. */
export function stepShutters({ state, map, emit }: SimContext): void {
  const { homes } = state;
  if (!homes.sheet || homes.sheet.floor !== 0) { drawn = null; return; }
  const { towerId } = homes.sheet, shops = shopsHere(state, map).filter((s) => s.shutter.length);
  if (!shops.length) return;
  const ids = new Set(shops.filter((s) => isCurtained(state, s)).map((s) => s.id)), last = drawn?.homes === homes && drawn.towerId === towerId ? drawn.ids : ids;
  for (const s of shops) {
    if (ids.has(s.id) === last.has(s.id)) continue;
    homes.sheet!.revision++;
    const change = ids.has(s.id) ? 'baisse' : isVenueOpen(state, towerId) || homes.list[s.home.id]?.porte !== 'forcee' ? 'leve' : 'force';
    emit({ type: 'shutter_moved', venueId: towerId, shopId: s.id, change, pos: fromHome(map, s.home, cellCenter(s.shutter[s.shutter.length >> 1])) });
  }
  drawn = { homes, towerId, ids };
}
/** Dans une boutique du lieu, la fouille et l'alarme répondent comme dans celles de la rue. Vidée il y a peu : rien à y prendre. */
function stepShop(ctx: SimContext): void {
  const { state, map } = ctx, { homes, mission, time } = state, me = playerUnit(state);
  // Un coup s'y joue : ses vitrines à lui, sa sonnerie à lui.
  if (siteInside(ctx)) return;
  if (homes.active || homes.hall || !me || !isActive(me) || !mission?.sortie?.player || mission.outcome) return;
  const shop = shopsHere(state, map).find((s) => inHome(map, s.home, me.pos) && !isCurtained(state, s));
  if (shop && homeState(state, shop.home.id).restUntil <= time.now) enterShop(ctx, shop.home, isVenueOpen(state, shop.home.towerId!) ? 'cle' : 'crochetage', me);
}
