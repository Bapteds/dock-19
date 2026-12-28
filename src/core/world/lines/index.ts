/** Rues en ligne : des données des quartiers aux voies, cases, trottoirs et formes. Mode d'emploi : docs/grande-carte/ETAT-FONDATIONS.md. */
import type { CellRect, GroundKind, JunctionDef, LaidJunction, LaidStreet, MapObject, RoadNetwork, StreetLine, Vec2, WalkGraph } from '../../types';
import { layLanes } from './lanes';
import { layLines } from './lay';
import { knotOf, roadOf, type Knot, type Road } from './knots';
import { postsOf } from './posts';
import { reach } from './curve';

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
/** Ce point est-il sur une rue, trottoirs et accotements compris ? Pour qu'une rivière s'arrête aux bords de ses ponts. */
export function roadside(streets: readonly LaidStreet[]): (x: number, z: number) => boolean {
  const boxes = streets.map((s) => {
    const half = Math.max(-s.curb[0] + s.walk[0] + s.verge[0], s.curb[1] + s.walk[1] + s.verge[1]) + 0.5, xs = s.path.map((p) => p.x), zs = s.path.map((p) => p.z);
    return { s, half, x0: Math.min(...xs) - half, z0: Math.min(...zs) - half, x1: Math.max(...xs) + half, z1: Math.max(...zs) + half };
  });
  return (x, z) => boxes.some((b) => x > b.x0 && z > b.z0 && x < b.x1 && z < b.z1 && reach(b.s.path, { x, z }) <= b.half);
}
/** Feux et lampadaires, à ajouter après le mobilier écrit. */
/** `moved` : lampadaires avancés le long de leur rue, en mètres, sous le même nom. */
export const linePosts = (l: Lines, free: (p: Vec2) => boolean, moved?: Readonly<Record<string, number>>): MapObject[] => postsOf([...l.roads.values()], l.knots, free, moved);
export { overrun } from './lanes';
