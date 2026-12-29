/**
 * Où un taxi dépose sans rien déclencher : jamais dans la zone d'une rue tenue par un gang, ni à portée de vue de ses guetteurs ou des gardes d'un coup.
 * Une adresse trop près devient l'entrée de la rue, sur la voie d'où l'on arrive. Une arme en main affole aussi les employés d'un lieu
 * du dehors : armé, on descend hors de leur vue. Pur. Propriétaire : dev-carte.
 */
import { AI, NPC } from '../../data';
import { groundOf } from '../npc/venue/yard';
import { distance, frontPoint, isActive, rectDistance } from '../query';
import type { GameState, Lane, MapDef, StreetId, Vec2 } from '../types';
import { lanesAround, nearestLane } from '../world';
import { findRoute } from './route';

/** Mètres de plus que la vue d'un guetteur, écart avec la zone, et marge avant et après l'arrêt : la place exacte se choisit sur le moment. */
const MARGIN = 6, OFF_ZONE = 16, SLACK = 8;
/** Un arrêt est à tant de mètres de l'adresse, en plus de la rue la plus proche ; au plus loin, on finit à pied sur `WALK_MAX`. */
const SPREAD = 12, WALK_MAX = 150, STEP = 2;
/** Plus loin que ça de l'adresse, l'entrée sur le trajet cède la place à la plus proche. */
const BY_ROUTE = 75;

/** Postes et rondes d'une rue : ses guetteurs y sont, ou y passent. */
const posts = new WeakMap<MapDef, Map<StreetId, Vec2[]>>();
function postsOf(map: MapDef, id: StreetId): Vec2[] {
  let all = posts.get(map);
  if (!all) posts.set(map, (all = new Map(map.streetIds.map((s) => [s, [...map.streets[s].enemySpawns, ...map.streets[s].patrol]]))));
  return all.get(id) ?? [];
}
/** Comptoirs, employés et vigiles des lieux du dehors : port, stations, vente de voitures. */
const yards = new WeakMap<MapDef, Vec2[]>();
function yardsOf(map: MapDef): Vec2[] {
  let all = yards.get(map);
  if (!all) yards.set(map, (all = (map.venues ?? []).filter((v) => !v.indoor).flatMap((v) => {
    const b = v.outside.length ? undefined : map.buildings.find((o) => o.id === v.id);
    return [...v.outside.flatMap((c) => (c.clerk ? [c.pos, c.clerk.pos] : [c.pos])), ...(groundOf(map, v)?.spots ?? []).map((o) => o.pos), ...(b ? [frontPoint(b, 0.8)] : [])];
  })));
  return all;
}
const isArmed = (state: GameState): boolean => state.mission?.units.some((u) => u.faction === 'equipe' && isActive(u) && u.weapon.id !== 'poings') ?? false;

/** Ce point est dans une rue de gang, ou sous les yeux de ses guetteurs, à `more` mètres près. */
export function isWatched(state: GameState, map: MapDef, p: Vec2, more = 0): boolean {
  const sight = AI.sightRange + MARGIN + more;
  if (isArmed(state) && yardsOf(map).some((q) => distance(p, q) < NPC.vision.range + MARGIN / 2 + more)) return true;
  // L'entrepôt et les autres coups ouverts ont leurs gardes, hors des rues à prendre. Dans un immeuble, ils ne voient pas la rue.
  if (map.sites.some((o) => !o.towerId && state.unlocks.includes(o.id) && o.guards.some((q) => distance(p, q) < sight))) return true;
  return map.streetIds.some((id) => {
    if (state.streets[id].owner !== 'gang') return false;
    const zone = map.streets[id].captureZone;
    return rectDistance(p, zone) < 90 + more && (rectDistance(p, zone) < OFF_ZONE + more || postsOf(map, id).some((q) => distance(p, q) < sight));
  });
}

const calm = (lane: Lane): boolean => lane.junction === null && !lane.fast && !lane.level;
/** Un point tous les `STEP` mètres. */
function every(points: readonly Vec2[]): Vec2[] {
  const out: Vec2[] = [];
  points.forEach((p, i) => {
    const a = points[i - 1] ?? p, n = Math.max(1, Math.ceil(distance(a, p) / STEP));
    for (let k = 1; k <= n; k++) out.push({ x: a.x + ((p.x - a.x) * k) / n, z: a.z + ((p.z - a.z) * k) / n });
  });
  return out;
}
/** Le dernier endroit de `line` où s'arrêter sans être vu, avec de la marge des deux côtés. */
function lastSafe(line: readonly Vec2[], safe: (p: Vec2) => boolean, fits: (p: Vec2) => boolean): Vec2 | null {
  const room = SLACK / STEP;
  let run = 0;
  for (let i = line.length - 1; i >= 0; i--) {
    run = safe(line[i]!) ? run + 1 : 0;
    const at = line[i + room];
    if (at && run > room * 2 && fits(at)) return at;
  }
  return null;
}

let kept: { map: MapDef; key: string; stops: Map<string, Vec2 | null> } | null = null;
/** Une voie calme, point par point : `seen` si un gang le voit, `room` s'il y a la marge avant et après. Gardé tant que les rues tenues ne changent pas. */
interface Kerb { line: Vec2[]; seen: boolean[]; room: boolean[] }
let kerbs: { map: MapDef; key: string; lanes: Map<number, Kerb> } | null = null;
function kerbOf(state: GameState, map: MapDef, key: string, lane: Lane): Kerb {
  if (kerbs?.map !== map || kerbs.key !== key) kerbs = { map, key, lanes: new Map() };
  let kerb = kerbs.lanes.get(lane.id);
  if (!kerb) {
    const line = every(lane.points), seen = line.map((p) => isWatched(state, map, p)), n = SLACK / STEP;
    kerbs.lanes.set(lane.id, (kerb = { line, seen, room: seen.map((_, i) => i >= n && i < line.length - n && !seen.slice(i - n, i + n + 1).includes(true)) }));
  }
  return kerb;
}
/** Ce qui change les endroits surveillés. */
const watchKey = (state: GameState, map: MapDef): string =>
  `${map.streetIds.map((id) => (state.streets[id].owner === 'gang' ? 1 : 0)).join('')}${isArmed(state) ? 'a' : ''}${map.sites.filter((o) => state.unlocks.includes(o.id)).map((o) => o.id).join()}`;
/**
 * Où demander l'arrêt pour aller en `to` : `to` lui-même si rien ne menace, sinon l'entrée la plus proche sur le trajet. null : nulle part.
 * Gardé tant que ni le départ ni les rues tenues ne changent : l'interface relit toutes les adresses deux fois par seconde.
 */
export function safeStop(state: GameState, map: MapDef, from: Vec2, heading: number | undefined, to: Vec2): Vec2 | null {
  const watch = watchKey(state, map), key = `${from.x.toFixed(1)} ${from.z.toFixed(1)} ${heading?.toFixed(1)} ${watch}`, at = `${to.x.toFixed(1)} ${to.z.toFixed(1)}`;
  if (kept?.map !== map || kept.key !== key) kept = { map, key, stops: new Map() };
  let stop = kept.stops.get(at);
  if (stop === undefined) kept.stops.set(at, (stop = search(state, map, watch, from, heading, to)));
  return stop && { ...stop };
}
function search(state: GameState, map: MapDef, watch: string, from: Vec2, heading: number | undefined, to: Vec2): Vec2 | null {
  const reach = (nearestLane(map, to)?.gap ?? 0) + SPREAD;
  if (!isWatched(state, map, to, reach)) return { ...to };
  const close = lanesAround(map, to, reach).filter(calm);
  if (close.length && close.every((lane) => {
    const { line, seen } = kerbOf(state, map, watch, lane);
    return line.every((p, i) => !seen[i] || distance(p, to) > reach);
  })) return { ...to };
  const route = findRoute(map, from, to, 'voiture', heading);
  let best: Vec2 | null = null;
  if (route?.mode === 'voiture') {
    const onCalm = (p: Vec2) => {
      const on = distance(p, to) <= WALK_MAX ? nearestLane(map, p) : null;
      return on !== null && on.gap < 1 && calm(on.lane);
    };
    best = lastSafe(every(route.walkFrom === null ? route.points : route.points.slice(0, route.walkFrom + 1)), (p) => distance(p, to) <= WALK_MAX + SLACK * 2 && !isWatched(state, map, p), onCalm);
    if (best && distance(best, to) <= BY_ROUTE) return best;
  }
  // Il part de la rue elle-même, ou la route n'offre rien d'assez près : l'endroit sûr le plus proche.
  let gap = best ? distance(best, to) : WALK_MAX;
  for (const lane of lanesAround(map, to, WALK_MAX)) {
    if (!calm(lane)) continue;
    const { line, room } = kerbOf(state, map, watch, lane);
    line.forEach((p, i) => {
      const d = room[i] ? distance(p, to) : Infinity;
      if (d < gap) { best = p; gap = d; }
    });
  }
  return best;
}
