/**
 * Ce que font les clients selon le lieu. Un lieu de plus du même genre n'ajoute rien ici : ses nombres (`staff`, `clients`, `guards`, heures) sont dans `lieux.json`.
 * Réglages de décor : ils ne changent ni un prix, ni une chance, seulement ce que l'on croise.
 */
import type { VenueDef, VenueKind, VenueLayout } from '../../types';

export type SpotUse = VenueLayout['spots'][number]['use'];
type Range = readonly [number, number];
export interface Habit {
  /** Heures pleines ; entre deux, il en reste la moitié. */
  peaks: readonly number[];
  /** Nombre d'étapes avant de partir, et part de chaque sorte de place. */
  stops: Range;
  uses: Partial<Record<SpotUse, number>>;
  /** Secondes passées à chaque place. */
  stay: Partial<Record<SpotUse, Range>>;
  /** Part de ceux qui passent au comptoir, avant leurs étapes (`first`) ou après, et secondes devant l'employé. */
  pays: number;
  first?: boolean;
  serve: Range;
}
const shop = { stops: [2, 5], uses: { client: 1 }, stay: { client: [5, 14] }, serve: [4, 8] } as const;
const cars = { peaks: [11, 17], stops: [2, 3], uses: { client: 1 }, stay: { client: [12, 30] }, pays: 0.25, serve: [10, 20] } as const;
const closed = { peaks: [12], stops: [0, 0], uses: {}, stay: {}, pays: 0, serve: [5, 5] } as const;

export const HABITS: Readonly<Record<VenueKind, Habit>> = {
  supermarche: { ...shop, peaks: [12.5, 18], pays: 0.9 },
  galerie: { ...shop, peaks: [14, 17.5], uses: { client: 0.8, assis: 0.2 }, stay: { client: [6, 16], assis: [20, 45] }, pays: 0.4 },
  restaurant: { peaks: [12.5, 20], stops: [1, 1], uses: { assis: 1 }, stay: { assis: [60, 160], client: [10, 20] }, pays: 0.9, serve: [4, 8] },
  boite: { peaks: [0.5], stops: [3, 6], uses: { danse: 0.6, assis: 0.25, client: 0.15 }, stay: { danse: [20, 60], assis: [20, 50], client: [8, 20] }, pays: 0.6, serve: [4, 8] },
  sport: { peaks: [8, 18.5], stops: [2, 4], uses: { client: 0.9, assis: 0.1 }, stay: { client: [25, 60], assis: [15, 30] }, pays: 0.7, first: true, serve: [3, 6] },
  hotel: { peaks: [9, 18], stops: [0, 1], uses: { assis: 0.8, client: 0.2 }, stay: { assis: [25, 70], client: [6, 15] }, pays: 0.6, first: true, serve: [6, 14] },
  station: { ...shop, peaks: [8, 18], stops: [1, 2], pays: 1 },
  banque: { peaks: [11, 15], stops: [0, 1], uses: { assis: 0.7, client: 0.3 }, stay: { assis: [15, 40], client: [6, 14] }, pays: 1, serve: [10, 22] },
  hopital: { peaks: [10, 17], stops: [1, 1], uses: { assis: 1 }, stay: { assis: [40, 110], client: [15, 30] }, pays: 1, first: true, serve: [5, 10] },
  salon_auto: cars, vendeur_auto: cars, casse: closed, port: closed,
};

/** La vente aux enchères : une galerie qui n'ouvre que le soir. Assis pour la plupart, ils restent longtemps, et la salle est pleine du début à la fin. */
const SALE: Habit = { peaks: [], stops: [1, 3], uses: { assis: 0.65, client: 0.35 }, stay: { assis: [70, 160], client: [30, 80] }, pays: 0, serve: [5, 5] };
export const isSale = ({ kind, hours: [open] }: VenueDef): boolean => kind === 'galerie' && open >= 18;
export const habitOf = (venue: VenueDef): Habit => (isSale(venue) ? SALE : HABITS[venue.kind]);

/** Heures d'une journée entre deux heures, en passant par minuit. */
const apart = (a: number, b: number): number => { const d = Math.abs(a - b) % 24; return Math.min(d, 24 - d); };
/** Part de la foule des heures pleines à cette heure-ci. */
export function busyness(venue: VenueDef, hour: number): number {
  const { kind, hours: [open, close] } = venue;
  if (isSale(venue)) return 1;
  const near = Math.min(...HABITS[kind].peaks.map((p) => apart(p, hour))), base = 0.45 + 0.55 * Math.max(0, 1 - near / 3);
  // Jour et nuit : presque personne au petit matin.
  return close - open >= 24 && (hour < 6 || hour >= 23) ? base * 0.3 : base;
}
/** Heures avant la fermeture, infini si le lieu ne ferme pas. */
export function closesIn({ hours: [open, close] }: VenueDef, hour: number): number {
  return close - open >= 24 ? Infinity : (close - hour + 24) % 24;
}
