/** Rues en ligne : des données des quartiers aux voies, cases, trottoirs et formes. Mode d'emploi : docs/grande-carte/ETAT-FONDATIONS.md. */
import type { CellRect, GroundKind, JunctionDef, LaidJunction, LaidStreet, MapObject, RoadNetwork, StreetLine, Vec2, WalkGraph } from '../../types';
import { layLanes } from './lanes';
import { layLines } from './lay';
import { knotOf, roadOf, type Knot, type Road } from './knots';
import { postsOf } from './posts';

export interface Lines { roads: Map<string, Road>; knots: Knot[]; streets: LaidStreet[] }

/** Lit et vérifie. `taken` : noms des rues de la vieille ville. */
export function readLines(streets: readonly StreetLine[], junctions: readonly JunctionDef[], taken: ReadonlySet<string>): Lines {
  const roads = new Map<string, Road>();
  for (const s of streets) {
    if (roads.has(s.id) || taken.has(s.id)) throw new Error(`Rue en double : ${s.id}`);
    roads.set(s.id, roadOf(s));
  }
  const used = new Set<string>();
  for (const j of junctions) for (const a of j.arms) {
    const key = `${a.street}:${a.end}`;
    if (used.has(key)) throw new Error(`Bout de rue dans deux croisements : ${key}`);
    used.add(key);
  }
  const knots = junctions.map((j) => knotOf(j, roads));
  return { roads, knots, streets: [...roads.values()].map((r) => r.shape) };
}
export function paintLines(l: Lines, keep: CellRect, put: (cx: number, cz: number, kind: GroundKind) => void, at: (cx: number, cz: number) => GroundKind | null): void {
  layLines([...l.roads.values()], l.knots, keep, put, at);
}
export function joinLines(l: Lines, net: RoadNetwork, walk: WalkGraph, wide: Map<number, number>, onRoad: (p: Vec2) => boolean): LaidJunction[] {
  return layLanes(net, walk, wide, [...l.roads.values()], l.knots, onRoad);
}
/** Feux et lampadaires, à ajouter après le mobilier écrit. */
export const linePosts = (l: Lines, free: (p: Vec2) => boolean): MapObject[] => postsOf([...l.roads.values()], l.knots, free);
export { overrun } from './lanes';
