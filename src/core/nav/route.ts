/** Graphes et itinéraires. Propriétaire : dev-carte. Purs : mêmes entrées, même chemin. Résultats gardés hors de l'état. */
import type { MapDef, NavGraph, Route, RouteMode, Vec2 } from '../types';

/** À pied : trottoirs, passages, ruelles et cours. En voiture : `map.roads`, dans le sens des voies. Construit une fois par carte. */
export function graphOf(_map: MapDef, _mode: RouteMode): NavGraph {
  return { nodes: [], links: [] };
}
/** null s'il n'y a pas de chemin. En voiture, la fin se fait à pied (`walkFrom`). */
export function findRoute(_map: MapDef, _from: Vec2, _to: Vec2, _mode: RouteMode): Route | null {
  return null;
}
