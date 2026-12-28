/** Sol, murs et lumière d'une boutique ou d'un lieu : ce qui les distingue vus d'en haut. La boutique se lit dans `VenueLayout.shops`, le genre dans `lieux.json`. */
import { Color } from 'three';
import type { ModuleId, VenueKind } from '../core/types';

type Rgb = readonly [number, number, number];
/** Absent : celui du standing et de la pièce. */
export interface Decor { floor?: 'wood' | 'tile' | 'carpet' | 'marble' | 'concrete'; tone?: Color; wall?: Color; light?: Rgb }
const decor = (floor: Decor['floor'], tone: string | null, wall: string | null, light?: Rgb): Decor => (
  { floor, tone: tone ? new Color(tone) : undefined, wall: wall ? new Color(wall) : undefined, light });

const SPOTS: Rgb = [1.02, 0.86, 0.66], TUBES: Rgb = [0.90, 0.95, 0.98];
/** Les boutiques de la Galerie. */
const SHOPS: Readonly<Record<string, Decor>> = {
  supermarche: decor('tile', null, '#5f7a69'),
  restaurant: decor('wood', '#745240', '#8a5442', [1.02, 0.76, 0.48]),
  parfums: decor('carpet', '#b3969a', '#c4a0a6', [1.0, 0.86, 0.84]),
  vetements: decor('wood', '#80604a', '#3d6b4e', SPOTS),
  electronique: decor('marble', '#aeb8c2', '#b4c0cb', TUBES),
  bijoux: decor('carpet', '#323d5c', '#27345a', SPOTS),
  sport: decor('carpet', '#8f6248', '#bd6a35', [0.98, 0.90, 0.78]),
};
/** L'allée, plus claire que les boutiques, et les bandes de pierre autour de la fontaine. */
const MALL = decor('marble', '#bcb29b', '#a79f8c', [0.98, 0.88, 0.72]);
export const BANDS = { tone: new Color('#8a6f4e'), radii: [[4.0, 4.4], [5.1, 5.25]] as const };
/** Le jour sous la verrière. */
export const DAYLIGHT: Rgb = [1.02, 0.97, 0.86];
/** Veilleuse au-dessus d'un rideau, et reflet de la fontaine. */
export const NIGHT_LAMP: Rgb = [0.42, 0.27, 0.13], POOL: Rgb = [0.10, 0.46, 0.50];

/** Boîte de nuit : trois taches de couleur tournent sur la piste, une dans les platines, l'ambre au bar et au comptoir. Lent : un tour en 40 secondes. */
export const CLUB = { dim: 0.52, colors: [[1.0, 0.16, 0.52], [0.16, 0.34, 1.05], [0.58, 0.16, 1.0]] as readonly Rgb[], decks: [0.36, 0.22, 0.95] as Rgb, amber: [1.0, 0.56, 0.20] as Rgb, turn: Math.PI / 20 };
/** Teinte des dalles et des platines à cet instant : elle glisse d'une couleur à l'autre. */
export const clubTint = (t: number, out: Color): Color => out.setRGB(0.72 + 0.28 * Math.sin(t * 0.5), 0.66 + 0.30 * Math.sin(t * 0.37 + 2.1), 0.84 + 0.16 * Math.sin(t * 0.43 + 4.2));

/** Les autres lieux : les murs surtout, et le sol quand le genre l'appelle. */
const KINDS: Partial<Record<VenueKind, Decor>> = {
  supermarche: decor(undefined, null, '#5f7a69'), restaurant: decor(undefined, null, '#8c5a40'), boite: decor('wood', '#4a3f58', '#4b2c70'),
  hopital: decor(undefined, null, '#3f8584'), banque: decor(undefined, null, '#5a3f2e'), sport: decor(undefined, null, '#a8552c'), station: decor(undefined, null, '#a87a2c'),
};
const BACK: readonly ModuleId[] = ['reserve', 'bureau', 'cuisine', 'salle_de_bain'];

/** `shop` : la boutique de cette pièce, null dans l'allée. Les arrière-salles gardent leur sol et leurs murs. */
export function decorOf(kind: VenueKind, module: ModuleId, shop: string | null): Decor {
  if (kind !== 'galerie') return BACK.includes(module) ? {} : KINDS[kind] ?? {};
  return (shop && SHOPS[shop]) || (module === 'entree' ? MALL : {});
}
