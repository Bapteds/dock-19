/**
 * D'où partent la police et les secours : une base de chaque sorte par moitié de la ville. Propriétaire : dev-monde.
 * Remplit `RoadNetwork.gates`. La base la plus proche par les rues : `nearestBase` (`../sector.ts`).
 */
import type { BuildingPlacement, GateDef, Lane, RoadNetwork, Vec2 } from '../../types';
import { frontPoint } from '../../query';
import { TRIAL } from '../quarters';
import { onLane } from './near';

export type BaseKind = Exclude<GateDef['kind'], 'bord'>;
export interface BaseDef { gate: GateDef; half: 'sud' | 'nord'; /** null : au bout d'une rue, sans bâtiment. */ buildingId: string | null; /** Nez du véhicule qui en sort, sur sa voie. */ pos: Vec2; heading: number }

/** `at` : un bâtiment, sa porte fait foi ; ou un point et sa rue. Ordre fixe. */
const BASES: readonly { kind: BaseKind; half: BaseDef['half']; at: string | { street: string; pos: Vec2 } }[] = [
  { kind: 'commissariat', half: 'sud', at: 'facade_1' },
  { kind: 'hopital', half: 'sud', at: 'd_immeuble_2' },
  { kind: 'caserne', half: 'sud', at: { street: 'avenue_est', pos: { x: 209.5, z: -121 } } },
  { kind: 'garage', half: 'sud', at: 'fonderies_casse_bureau' },
  { kind: 'commissariat', half: 'nord', at: 'affaires_bloc_commerce_7' },
  { kind: 'hopital', half: 'nord', at: 'affaires_bureaux_square' },
  { kind: 'caserne', half: 'nord', at: 'affaires_bloc_commerce_5' },
  { kind: 'garage', half: 'nord', at: 'affaires_parking_etages' },
];
/** Place derrière le nez, pour le plus long des camions, et devant, avant le croisement. En mètres. */
const BEHIND = 9, AHEAD = 6;

const known = new WeakMap<RoadNetwork, BaseDef[]>();
/** Les bases de cette ville, dans un ordre fixe. */
export const basesOf = (roads: RoadNetwork): readonly BaseDef[] => known.get(roads) ?? [];

/**
 * Pose chaque base sur la voie la plus proche de sa porte, dans le bon sens, assez longue pour qu'un véhicule y tienne, et l'ajoute à `roads.gates`.
 * Il en manque une : la ville est refusée. Dans la ville d'un outil, une base dont le bâtiment ou la rue n'y est pas est laissée de côté (`TRIAL`).
 */
export function layBases(roads: RoadNetwork, buildings: readonly BuildingPlacement[]): void {
  const out: BaseDef[] = [];
  for (const { kind, half, at } of BASES) {
    if (TRIAL && !(typeof at === 'string' ? buildings.some((o) => o.id === at) : roads.lanes.some((l) => l.street === at.street))) continue;
    const b = typeof at === 'string' ? buildings.find((o) => o.id === at) : null;
    if (b === undefined) throw new Error(`Base sans bâtiment : ${kind} ${half}`);
    const door = b ? frontPoint(b, 1) : (at as { pos: Vec2 }).pos, street = typeof at === 'string' ? null : at.street;
    let best: ReturnType<typeof onLane> | null = null;
    for (const lane of roads.lanes) {
      if (!fits(lane, kind) || (street !== null && lane.street !== street)) continue;
      const q = onLane(lane, door);
      if (!best || q.gap < best.gap) best = q;
    }
    if (!best) throw new Error(`Base sans voie : ${kind} ${half}`);
    const { lane } = best, gate: GateDef = { id: `${kind}:${b?.id ?? street}`, kind, lane: lane.id, at: Math.max(BEHIND, Math.min(lane.length - AHEAD, best.at)) };
    const nose = pointOf(lane, gate.at);
    roads.gates.push(gate);
    out.push({ gate, half, buildingId: b?.id ?? null, ...nose });
  }
  known.set(roads, out);
}
/** Ni croisement, ni voie rapide, ni bord de carte. Une voiture de police passe partout, les autres sont des poids lourds. */
const fits = (l: Lane, kind: BaseKind): boolean => l.junction === null && !l.fast && !l.entry && l.length >= BEHIND + AHEAD && (l.heavy || kind === 'commissariat');

/** Où l'on est, et dans quel sens, à `at` mètres du début d'une voie. */
export function pointOf(lane: Lane, at: number): { pos: Vec2; heading: number } {
  let left = at;
  for (let i = 1; ; i++) {
    const a = lane.points[i - 1], b = lane.points[i], len = Math.hypot(b.x - a.x, b.z - a.z);
    if (left > len && i < lane.points.length - 1) { left -= len; continue; }
    const t = len ? left / len : 0;
    return { pos: { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }, heading: Math.atan2(b.x - a.x, b.z - a.z) };
  }
}
