/**
 * Voies rangées par carrés de 40 m : « les voies d'ici » sans parcourir la ville. Toute recherche de voie passe par ici.
 * Propriétaire : dev-monde. Tiré de la carte seule : jamais faux, jamais sauvegardé.
 */
import type { GateDef, Lane, MapDef, Vec2 } from '../../types';
import { ROAD_ENDS } from '../shores';

const TILE = 40;
const known = new WeakMap<Lane[], Map<number, number[]>>();
const keyOf = (x: number, z: number) => (Math.floor(x / TILE) + 4096) * 8192 + Math.floor(z / TILE) + 4096;

function tilesOf(lanes: Lane[]): Map<number, number[]> {
  let tiles = known.get(lanes);
  if (tiles) return tiles;
  tiles = new Map();
  for (const l of lanes) {
    const seen = new Set<number>();
    for (let i = 1; i < l.points.length; i++) {
      const a = l.points[i - 1], b = l.points[i], n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / (TILE / 4)));
      for (let k = 0; k <= n; k++) seen.add(keyOf(a.x + ((b.x - a.x) * k) / n, a.z + ((b.z - a.z) * k) / n));
    }
    for (const k of seen) { const list = tiles.get(k); if (list) list.push(l.id); else tiles.set(k, [l.id]); }
  }
  known.set(lanes, tiles);
  return tiles;
}

/** Voies qui passent à moins de `reach` mètres de `p`, et quelques-unes un peu plus loin. Croisements compris. Par numéro croissant. */
export function lanesAround(map: MapDef, p: Vec2, reach: number): Lane[] {
  const { lanes } = map.roads, tiles = tilesOf(lanes), ids = new Set<number>();
  for (let x = Math.floor((p.x - reach) / TILE); x <= Math.floor((p.x + reach) / TILE); x++) for (let z = Math.floor((p.z - reach) / TILE); z <= Math.floor((p.z + reach) / TILE); z++) {
    for (const id of tiles.get((x + 4096) * 8192 + z + 4096) ?? []) ids.add(id);
  }
  return [...ids].sort((a, b) => a - b).map((id) => lanes[id]);
}

export interface OnLane { lane: Lane; /** Mètres depuis le début de la voie. */ at: number; pos: Vec2; heading: number; gap: number }
/** Point de cette voie le plus proche. */
export function onLane(lane: Lane, p: Vec2): OnLane {
  let best: OnLane = { lane, at: 0, pos: lane.points[0], heading: 0, gap: Infinity }, done = 0;
  for (let i = 1; i < lane.points.length; i++) {
    const a = lane.points[i - 1], b = lane.points[i], dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz);
    const t = len ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (len * len))) : 0, x = a.x + dx * t, z = a.z + dz * t, gap = Math.hypot(p.x - x, p.z - z);
    if (gap < best.gap) best = { lane, at: done + len * t, pos: { x, z }, heading: Math.atan2(dx, dz), gap };
    done += len;
  }
  return best;
}
/** La voie la plus proche, hors croisement, que `accept` admet. null : aucune dans toute la ville. */
export function nearestLane(map: MapDef, p: Vec2, accept: (at: OnLane) => boolean = () => true): OnLane | null {
  for (const reach of [30, 120, 400, 4000]) {
    let best: OnLane | null = null;
    for (const lane of lanesAround(map, p, reach)) {
      if (lane.junction !== null) continue;
      const q = onLane(lane, p);
      if ((!best || q.gap < best.gap) && accept(q)) best = q;
    }
    if (best && best.gap <= reach) return best;
  }
  return null;
}
/** Points d'une voie, un tous les `step` mètres, bouts exclus. */
export function stepsOn(lane: Lane, step: number): { x: number; z: number; heading: number }[] {
  const out: { x: number; z: number; heading: number }[] = [];
  let done = 0, next = step;
  for (let i = 1; i < lane.points.length; i++) {
    const a = lane.points[i - 1], b = lane.points[i], len = Math.hypot(b.x - a.x, b.z - a.z), heading = Math.atan2(b.x - a.x, b.z - a.z);
    for (; next <= done + len && next < lane.length - step; next += step) { const t = (next - done) / len; out.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, heading }); }
    done += len;
  }
  return out;
}

/** Rues qui finissent à un péage fermé : rien n'en vient, rien n'y va. Seule la route qui y mène compte, pas l'autoroute entière. */
const TOLLS: ReadonlySet<string> = new Set(ROAD_ENDS.filter((e) => e.kind === 'peage').map((e) => e.street));

/** D'où vient un véhicule appelé : `at` mètres après le début de `lane`. */
export interface Start { lane: Lane; at: number; pos: Vec2; heading: number; /** Une vraie porte de la ville, sinon une rue des environs. */ gate: boolean }
type GateKind = GateDef['kind'];
/** Le nez d'une voiture qui sort d'un bord de carte est un peu plus loin que le bord ; une base (`bases.ts`) donne déjà sa vraie place. */
const OUT = 4;
/**
 * Où faire apparaître ce qu'on appelle, de `min` à `max` mètres de `p` : les portes de la ville (`roads.gates`) des sortes `kinds` s'il y en a à
 * portée, sinon les rues à cette distance. `both` : les deux. Une grande ville a ses bords trop loin pour attendre qu'on en vienne. À l'appelant de vérifier qu'on ne voit pas l'endroit.
 */
export function startsNear(map: MapDef, p: Vec2, min: number, max: number, heavy: boolean, kinds: readonly GateKind[] = ['bord'], both = false): Start[] {
  const out: Start[] = [], put = (lane: Lane, at: number, gate: boolean) => {
    if ((heavy && !lane.heavy) || (lane.street !== undefined && TOLLS.has(lane.street))) return;
    let left = at;
    for (let i = 1; i < lane.points.length; i++) {
      const a = lane.points[i - 1], b = lane.points[i], len = Math.hypot(b.x - a.x, b.z - a.z);
      if (!len || (left > len && i < lane.points.length - 1)) { left -= len; continue; }
      const pos = { x: a.x + ((b.x - a.x) * left) / len, z: a.z + ((b.z - a.z) * left) / len }, gap = Math.hypot(pos.x - p.x, pos.z - p.z);
      if (gap >= min && gap <= max) out.push({ lane, at, pos, heading: Math.atan2(b.x - a.x, b.z - a.z), gate });
      return;
    }
  };
  for (const g of map.roads.gates) if (kinds.includes(g.kind)) put(map.roads.lanes[g.lane], g.at + (g.kind === 'bord' ? OUT : 0), true);
  if (both || !out.length) for (const lane of lanesAround(map, p, max)) if (lane.junction === null && lane.length > 16) put(lane, OUT, false);
  return out;
}
