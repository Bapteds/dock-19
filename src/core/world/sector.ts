/**
 * La base la plus proche par les rues : commissariat, hôpital, caserne, garage. Propriétaire : dev-monde. Pur.
 * Le temps de chaque base à chaque voie est calculé une fois par carte : une question ne coûte qu'une lecture, jamais une recherche de trajet.
 */
import { QUARTERS } from '../../data';
import { paceOf, waitOf } from '../nav/net';
import { districtAt } from '../query';
import type { MapDef, Vec2 } from '../types';
import { basesOf, type BaseDef, type BaseKind } from './lines/bases';
import { lanesAround, nearestLane, onLane } from './lines/near';

/** Voies d'un même lieu : la plus proche, et celles à moins de cela de plus, en mètres. L'autre sens de la rue compte aussi. */
const SLACK = 8;
/** Secondes de chaque base au début de chaque voie. */
const fields = new WeakMap<BaseDef, Float64Array>();

function fieldOf(map: MapDef, base: BaseDef): Float64Array {
  let cost = fields.get(base);
  if (cost) return cost;
  const { lanes } = map.roads, { gate } = base, own = lanes[gate.lane], heap: [number, number][] = [];
  cost = new Float64Array(lanes.length).fill(Infinity);
  const put = (id: number, c: number) => {
    if (c >= cost![id]) return;
    cost![id] = c;
    let i = heap.length;
    heap.push([c, id]);
    for (let up = (i - 1) >> 1; i > 0 && heap[i][0] < heap[up][0]; i = up, up = (i - 1) >> 1) [heap[i], heap[up]] = [heap[up], heap[i]];
  };
  const take = (): [number, number] => {
    const top = heap[0], last = heap.pop()!;
    if (!heap.length) return top;
    heap[0] = last;
    for (let i = 0; ;) {
      let low = 2 * i + 1;
      if (low >= heap.length) return top;
      if (low + 1 < heap.length && heap[low + 1][0] < heap[low][0]) low++;
      if (heap[low][0] >= heap[i][0]) return top;
      [heap[i], heap[low]] = [heap[low], heap[i]];
      i = low;
    }
  };
  for (const id of own.next) put(id, (own.length - gate.at) / paceOf(own) + waitOf(map, own));
  while (heap.length) {
    const [c, id] = take();
    if (c > cost[id]) continue;
    for (const next of lanes[id].next) put(next, c + lanes[id].length / paceOf(lanes[id]) + waitOf(map, lanes[id]));
  }
  fields.set(base, cost);
  return cost;
}

let warmed: MapDef | null = null;
/** Une base par pas, dès les premiers pas (`createWarmUp`, au chargement) : le premier appel aux secours ne paie jamais le calcul. */
export function warmBases(map: MapDef): void {
  if (warmed === map) return;
  const next = basesOf(map.roads).find((b) => !fields.has(b));
  if (next) fieldOf(map, next); else warmed = map;
}

/** Secondes en voiture de cette base à la rue la plus proche de `to`. Infinity : aucune route. */
export function timeFrom(map: MapDef, base: BaseDef, to: Vec2): number {
  const near = nearestLane(map, to);
  if (!near) return Infinity;
  const cost = fieldOf(map, base), { gate } = base;
  let best = Infinity;
  for (const lane of lanesAround(map, to, near.gap + SLACK)) {
    if (lane.junction !== null) continue;
    const { at, gap } = onLane(lane, to);
    if (gap > near.gap + SLACK) continue;
    best = Math.min(best, cost[lane.id] + at / paceOf(lane), lane.id === gate.lane && at >= gate.at ? (at - gate.at) / paceOf(lane) : Infinity);
  }
  return best;
}
/** Les morceaux de ville sans immeubles ni police à demeure, et leurs rues. */
const WILD: ReadonlySet<string> = new Set(['campagne', 'bois', 'cote_ouest', 'cote_est']);
let wildStreets: ReadonlySet<string> | null = null;
/** Campagne, bois ou côtes : hors de tout quartier, et la rue la plus proche est l'une des leurs. */
export function isCountry(map: MapDef, p: Vec2): boolean {
  if (districtAt(map, p) !== null) return false;
  wildStreets ??= new Set(QUARTERS.flatMap((q) => (WILD.has(q.id) ? q.streets.map((s) => s.id) : [])));
  const near = nearestLane(map, p);
  return near !== null && near.lane.street !== undefined && wildStreets.has(near.lane.street);
}
/** La base de cette sorte la plus proche de `to` par les rues, et son trajet en secondes. null : aucune n'y mène. */
export function nearestBase(map: MapDef, kind: BaseKind, to: Vec2): (BaseDef & { seconds: number }) | null {
  let best: (BaseDef & { seconds: number }) | null = null;
  for (const base of basesOf(map.roads)) {
    if (base.gate.kind !== kind) continue;
    const seconds = timeFrom(map, base, to);
    if (seconds < (best?.seconds ?? Infinity)) best = { ...base, seconds };
  }
  return best;
}
