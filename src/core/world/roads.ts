/**
 * Ce qui reste des rues droites de la vieille ville : plus aucune. Toutes les rues sont en ligne (`lines/`), les siennes comprises
 * (`src/data/quartiers/ancienne.json`). Propriétaire : dev-monde.
 */
import type { CellRect, Vec2 } from '../types';

/** Coin de trottoir à angle droit, et rue droite : gardés pour le rendu, qui parcourt encore ces listes. Elles sont vides. */
export interface Corner { at: Vec2; u: 1 | -1; v: 1 | -1; r: number; junction: number; roads: [z: string, x: string] }
export interface RoadShape {
  id: string;
  axis: 'x' | 'z';
  band: CellRect;
  roadway: [from: number, to: number];
  walk: [number, number];
  lanes: { at: number; width: number; dir: 1 | -1 }[];
  median: { from: number; to: number; parts: [number, number][] } | null;
  turn: [from: number, to: number] | null;
}
export const ROAD_SHAPES: RoadShape[] = [];
export const ROAD_CORNERS: Corner[] = [];

/**
 * Virage à droite -> le même pour un véhicule de plus de 7 m. Ces voies sont à la fin de `lanes` et dans le `next` de personne :
 * une voiture ne les prend jamais. Un long véhicule remplace la voie du virage par celle-ci. Rempli par `lines/`.
 */
export const WIDE_TURNS: ReadonlyMap<number, number> = new Map();
