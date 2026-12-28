/** Ce qu'on sait d'un lieu de tous les jours : sa fiche, ses heures, son état. Propriétaire : dev-monde. Pur, sauf `venueMarks`. */
import { VENUES } from '../../../data';
import { clockOf, days, nextHour } from '../../city/clock';
import type { GameState, HomeDef, MapDef, VenueDef, VenueShop, VenueState } from '../../types';
import { INSIDE, inRect } from '../../query';
import { CITY } from '../city';
import { ontoPlan, sheetLayout, sheetOf, towerById } from '../sheet';

export const venueById = (map: MapDef, id: string | null | undefined): VenueDef | null => map.venues?.find((v) => v.id === id) ?? null;
/** Le lieu où il se trouve, null dehors et dans un immeuble. */
export function venueAt(state: GameState, map: MapDef): VenueDef | null {
  const id = state.homes.sheet?.towerId;
  return id === undefined || !VENUES[id] ? null : venueById(map, id);
}

/** L'instant où l'horloge aura avancé de `hours` heures. Une heure de jour est plus courte qu'une heure de nuit. */
export const inHours = (now: number, hours: number): number => days(Math.floor(hours / 24)) + (hours % 24 ? nextHour(now, (clockOf(now).hour + hours) % 24) : now);
const within = ([open, close]: readonly [number, number], hour: number): boolean => (open < close ? hour >= open && hour < close : hour >= open || hour < close);
/** Ses heures seules, à cet instant. */
export const isInHours = (id: string, now: number): boolean => !!VENUES[id] && within(VENUES[id].hours, clockOf(now).hour);
/** Ouvert en ce moment : ses heures, et la fermeture après un crime. La seule source. Bâtiment qui n'est pas un lieu : faux. */
export function isVenueOpen(state: GameState, id: string): boolean {
  const { now } = state.time;
  return isInHours(id, now) && !state.crime.cases.some((c) => c.aftermath.closedUntil > now && (c.buildingId === id || !!c.homeId?.startsWith(`${id}/`)));
}

const FRESH: Readonly<VenueState> = Object.freeze({});
/** À lire seulement. */
export const venueState = (state: GameState, id: string): Readonly<VenueState> => state.homes.venues?.[id] ?? FRESH;
/** À écrire : le lieu entre dans la sauvegarde à cet instant. */
export const venueMarks = (state: GameState, id: string): VenueState => ((state.homes.venues ??= {})[id] ??= {});

/** Chambre louée en ce moment : sa porte s'ouvre, et ce n'est pas un vol. */
export const isRented = (state: GameState, homeId: string): boolean => { const room = state.homes.venues?.[homeId.split('/')[0]]?.room; return room?.homeId === homeId; };

/** Le lieu d'une boutique `<lieu>/0/<nom>`, null pour une maison ou un appartement. */
export const venueOfShop = (homeId: string): string | null => { const [id, floor, name] = homeId.split('/'); return name && floor === '0' && VENUES[id] ? id : null; };
/** Boutiques qui se volent, de tous les lieux où l'on entre. */
export const venueShops = (map: MapDef): HomeDef[] => map.towers.flatMap((t) => (t.venue ? sheetLayout(t, 0).venue?.shops.map((s) => s.home) ?? [] : []));
/** Quelqu'un debout, ou à terre, dans cette boutique. */
function isBusyShop(state: GameState, { home }: VenueShop): boolean {
  const tower = towerById(CITY, home.towerId!);
  return !!tower && !!state.mission?.units.some((u) => (u.life === 'actif' || u.life === 'a_terre') && u.pos.level === INSIDE && inRect(ontoPlan(tower, u.pos), home.interior));
}
/** Rideau baissé : le lieu est fermé et personne ne l'a forcé. Il attend que la boutique soit vide : on n'y enferme personne. Sans rideau, jamais. */
export const isCurtained = (state: GameState, shop: VenueShop): boolean =>
  shop.shutter.length > 0 && !isVenueOpen(state, shop.home.towerId!) && (state.homes.list[shop.home.id]?.porte ?? 'fermee') === 'fermee' && !(state.homes.sheet?.towerId === shop.home.towerId && isBusyShop(state, shop));
/** Les boutiques du lieu ouvert, là où il se trouve. */
export function shopsHere(state: GameState, map: MapDef): VenueShop[] {
  return sheetOf(state, map)?.plan.venue?.shops ?? [];
}
