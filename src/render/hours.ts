/** Fenêtres selon l'heure : ce qu'est un bâtiment dit quand il est éclairé. Rien par bâtiment ni par image : une marque dans le maillage, quatre nombres par image. */
import type { Vector4 } from 'three';
import { clockOf } from '../core/city';
import type { AssetId, BuildingPlacement, GameState, MapDef } from '../core/types';
import * as world from '../core/world';
import { VENUES } from '../data';

/** `veille` : hôtel, hôpital, bar, club, tout ce qui vit la nuit. */
export type Use = 'bureau' | 'logement' | 'commerce' | 'veille';
/** Hauteur dans la case de palette, relue par le shader `neon`. */
export const USE: Record<Use, number> = { bureau: 0.2, logement: 0.5, commerce: 0.7, veille: 0.9 };

/** Ce que ses vitres jettent sur le trottoir, la nuit : une vitrine éteinte n'éclaire pas le sol. */
export const SPILL: Record<Use, number> = { bureau: 0.3, logement: 0.6, commerce: 0.4, veille: 1 };

const KINDS: readonly (readonly [RegExp, Use])[] = [
  [/hotel|motel|club|cafe|brasserie|resto|snack|cantine|buvette|auberge|relais|casino|cinema|roue|phare|cathedrale|station|bar$|salle_jeux|fournil|epicerie|planque|bateau|grue|cheminee|_eau$/, 'veille'],
  [/bureau|banque|parking|tour_[bc]$|tour_sommet|^bloc_tour|^tour_[ab]$|gare_fret|atelier|halle_[ab]|hangar|entrepot|silo|usine|concasseur/, 'bureau'],
  [/commerce|galerie|boutique|bijouterie|preteur|^vieille_halle|kiosque|garage|zone_grande|volant|lavage|magasin/, 'commerce'],
];
const known = new Map<AssetId, Use>();
function kindOf(asset: AssetId): Use {
  let use = known.get(asset);
  if (!use) known.set(asset, (use = KINDS.find(([name]) => name.test(asset))?.[1] ?? 'logement'));
  return use;
}
/** Un lieu suit ses propres heures, un immeuble où l'on habite est un logement quel que soit son modèle. */
export function useOf(map: MapDef, b: BuildingPlacement): Use {
  const venue = VENUES[b.id];
  if (venue) {
    const [from, to] = venue.hours;
    return to < from || to >= 22 ? 'veille' : venue.kind === 'banque' || venue.kind === 'casse' ? 'bureau' : 'commerce';
  }
  if (map.civics.some((c) => c.buildingId === b.id)) return 'veille';
  return map.towers.some((t) => t.id === b.id) ? 'logement' : kindOf(b.asset);
}

/** Le lieu sert-il en ce moment ? `world` fait foi, il connaît aussi les fermetures après un crime ; les heures seules tant qu'il ne l'exporte pas. */
export function venueOpen(state: GameState, id: string): boolean {
  const known = (world as unknown as { isVenueOpen?: (state: GameState, id: string) => boolean }).isVenueOpen;
  if (known) return known(state, id);
  const [open, close] = VENUES[id]?.hours ?? [0, 24], { hour } = clockOf(state.time.now);
  return open < close ? hour >= open && hour < close : hour >= open || hour < close;
}

/** Part des fenêtres allumées, par heure. Entre deux, droite. Les premières et dernières heures se rejoignent. */
const CURVES: Record<Use, readonly (readonly [hour: number, lit: number])[]> = {
  // Le ménage du soir, puis presque plus rien.
  bureau: [[0, 0.07], [6, 0.07], [7.7, 0.2], [8.3, 0.8], [17.7, 0.8], [19, 0.3], [21.5, 0.16], [23, 0.07], [24, 0.07]],
  // Ceux qui se lèvent tôt, la soirée, puis quelques insomniaques.
  logement: [[0, 0.2], [1, 0.13], [5.5, 0.1], [7, 0.4], [8.5, 0.12], [9.5, 0.04], [16.8, 0.04], [18, 0.5], [19.3, 0.85], [22, 0.85], [23.4, 0.32], [24, 0.2]],
  commerce: [[0, 0.06], [8.7, 0.06], [9.2, 0.85], [19.8, 0.85], [20.6, 0.12], [23, 0.06], [24, 0.06]],
  veille: [[0, 0.95], [2, 0.8], [4, 0.45], [7, 0.45], [9, 0.3], [16.5, 0.3], [18.5, 0.95], [24, 0.95]],
};
function at(curve: (typeof CURVES)[Use], hour: number): number {
  const i = Math.max(1, curve.findIndex(([h]) => h >= hour)), [a, from] = curve[i - 1], [b, to] = curve[i];
  return from + ((to - from) * (hour - a)) / (b - a);
}
/** `gloom` : lampes allumées en plein jour, sous un ciel noir. */
export function litAt(hour: number, gloom: number, out: Vector4): void {
  const home = at(CURVES.logement, hour);
  out.set(at(CURVES.bureau, hour), Math.max(home, 0.45 * gloom), at(CURVES.commerce, hour), Math.max(at(CURVES.veille, hour), 0.7 * gloom));
}
