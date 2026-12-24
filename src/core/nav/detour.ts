/**
 * Le trajet à pied contourne ce qui s'est arrêté en travers depuis le début de la partie : voiture garée ou abandonnée, épave,
 * barrage. Le graphe n'en sait rien, et n'est jamais refait : seul le morceau bouché passe par `findPath`, le chemin des unités.
 */
import { NAV } from '../../data';
import { distance, inRect } from '../query';
import type { GameState, MapDef, Route, Vec2 } from '../types';
import { findPath, isWalkable } from '../world';

const { step, body, margin, extraMax } = NAV.detour;

/** Rien d'arrêté en ville : rien à regarder. */
const clearCity = (state: GameState): boolean =>
  !state.mission?.props.length && state.traffic.vehicles.every((v) => v.mode !== 'gare' && v.mode !== 'abandonne' && v.mode !== 'epave');

/** Morceaux bouchés de la partie à pied, en mètres depuis `points[first]`. `at` : distance de chaque point. */
function holes(state: GameState, map: MapDef, points: readonly Vec2[], first: number): { runs: [number, number][]; at: number[] } {
  const shut = (x: number, z: number) => !isWalkable(state, map, { cx: Math.floor(x), cz: Math.floor(z) })
    // Départ ou arrivée dans un bâtiment : ce n'est pas une voiture.
    && !map.buildings.some((b) => inRect({ x, z }, b.rect));
  const runs: [number, number][] = [], at = [0];
  for (let i = first + 1; i < points.length; i++) {
    const a = points[i - 1]!, b = points[i]!, len = distance(a, b), from = at[at.length - 1]!;
    at.push(from + len);
    if (len < 1e-6) continue;
    const ux = (b.x - a.x) / len, uz = (b.z - a.z) / len, n = Math.ceil(len / step);
    for (let k = 0; k <= n; k++) {
      const v = (k / n) * len, x = a.x + ux * v, z = a.z + uz * v;
      if (!shut(x, z) && !shut(x - uz * body, z + ux * body) && !shut(x + uz * body, z - ux * body)) continue;
      const last = runs[runs.length - 1], s = from + v;
      if (last && s - margin <= last[1]) last[1] = s + margin; else runs.push([s - margin, s + margin]);
    }
  }
  return { runs, at };
}
/** Où commence la partie à pied. */
const footFrom = (route: Route): number => (route.mode === 'pied' ? 0 : route.walkFrom ?? route.points.length - 1);

/** Quelque chose s'est arrêté sur la partie à pied. */
export function isCut(state: GameState, map: MapDef, route: Route): boolean {
  return !clearCity(state) && holes(state, map, route.points, footFrom(route)).runs.length > 0;
}
/**
 * Le même trajet, qui contourne. Une ruelle bouchée pour de bon : le chemin des unités, en entier. S'il n'y en a pas de
 * raisonnable, le trait reste : mieux vaut une direction qu'un détour absurde.
 */
export function goAround(state: GameState, map: MapDef, route: Route): Route {
  if (clearCity(state)) return route;
  const first = footFrom(route), { points } = route, { runs, at } = holes(state, map, points, first);
  if (!runs.length) return route;
  const total = at[at.length - 1]!, foot = points.slice(first);
  const spot = (s: number): Vec2 => {
    let i = 1;
    while (i < foot.length - 1 && at[i]! < s) i++;
    const a = foot[i - 1]!, b = foot[i]!, len = at[i]! - at[i - 1]!, k = len ? (s - at[i - 1]!) / len : 0;
    return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k };
  };
  const out: Vec2[] = [foot[0]!];
  let done = 0, closed = false;
  const upTo = (s: number) => { foot.forEach((p, i) => { if (i && at[i]! > done && at[i]! < s) out.push(p); }); done = s; };
  for (const [from, to] of runs) {
    const start = Math.max(0, from), end = Math.min(total, to), a = spot(start), b = spot(end), way = findPath(state, map, a, b);
    if (!way?.length) { closed = true; continue; }
    const length = way.reduce((n, p, i) => n + distance(i ? way[i - 1]! : a, p), 0);
    // Au bout du trajet, une voiture peut être posée sur l'arrivée même : on s'arrête à côté.
    if (length > end - start + extraMax || (end < total && distance(way[way.length - 1]!, b) > 0.3)) { closed = true; continue; }
    upTo(start);
    if (start > 0) out.push(a);
    out.push(...way);
    done = end;
  }
  upTo(total);
  const last = foot[foot.length - 1]!, whole = closed ? findPath(state, map, foot[0]!, last) : null;
  if (whole?.length && whole.reduce((n, p, i) => n + distance(i ? whole[i - 1]! : foot[0]!, p), 0) < total * 1.6 + extraMax) out.splice(1, out.length, ...whole);
  if (distance(out[out.length - 1]!, last) > 0.2) out.push(last);
  const next = [...points.slice(0, first), ...out].filter((p, i, list) => i === 0 || i <= first || distance(list[i - 1]!, p) > 0.05).map((p) => ({ ...p }));
  if (next.length < 2) return route;
  return { ...route, points: next, length: next.reduce((n, p, i) => (i ? n + distance(next[i - 1]!, p) : 0), 0) };
}
