/**
 * Le trajet à pied contourne ce qui s'est arrêté en travers depuis le début de la partie : voiture garée ou abandonnée, épave,
 * barrage, voiture rangée à un garage. Le graphe n'en sait rien, et n'est jamais refait : seul le morceau bouché passe par `findPath`, le chemin des unités.
 */
import { ASSETS, NAV } from '../../data';
import { distance, inRect, onPlacement } from '../query';
import type { GameState, MapDef, Route, Vec2 } from '../types';
import { findPath, isWalkable, parkedCars } from '../world';
import { keepNotes } from './route';

const { step, body, margin, extraMax, ahead } = NAV.detour;

/** Rien d'arrêté en ville : rien à regarder. */
const clearCity = (state: GameState): boolean =>
  !state.garage.length && !state.mission?.props.length && state.traffic.vehicles.every((v) => v.mode !== 'gare' && v.mode !== 'abandonne' && v.mode !== 'epave');

/** Carrosserie arrêtée, vue d'en haut : demi-longueur et demi-largeur. */
interface Body { x: number; z: number; sin: number; cos: number; long: number; wide: number }
function bodies(state: GameState, map: MapDef): Body[] {
  const out: Body[] = [], add = (model: keyof typeof ASSETS, { x, z }: Vec2, h: number) => out.push({ x, z, sin: Math.sin(h), cos: Math.cos(h), long: ASSETS[model].size[2] / 2, wide: ASSETS[model].size[0] / 2 });
  for (const v of state.traffic.vehicles) if ((v.mode === 'gare' || v.mode === 'abandonne' || v.mode === 'epave') && v.memo.remorque === undefined) add(v.model, v.pos, v.heading);
  for (const { car, at } of parkedCars(state, map)) add(car.model, at.pos, at.heading);
  return out;
}
const within = (b: Body, p: Vec2): boolean => cuts(b, p, p);
/** Ce segment passe-t-il sur la carrosserie ? */
function cuts(b: Body, p: Vec2, q: Vec2): boolean {
  if (Math.min(p.x, q.x) > b.x + b.long + 1 || Math.max(p.x, q.x) < b.x - b.long - 1 || Math.min(p.z, q.z) > b.z + b.long + 1 || Math.max(p.z, q.z) < b.z - b.long - 1) return false;
  let from = 0, to = 1;
  for (const [ux, uz, half] of [[b.sin, b.cos, b.long - EDGE], [b.cos, -b.sin, b.wide - EDGE]] as const) {
    const s = (p.x - b.x) * ux + (p.z - b.z) * uz, d = (q.x - b.x) * ux + (q.z - b.z) * uz - s;
    if (Math.abs(d) < 1e-9) { if (Math.abs(s) >= half) return false; continue; }
    const k0 = (-half - s) / d, k1 = (half - s) / d;
    from = Math.max(from, Math.min(k0, k1));
    to = Math.min(to, Math.max(k0, k1));
  }
  return from < to || (from === to && p === q);
}
/** Tolérance au bord, en mètres, et écarts essayés pour passer un coin : la largeur d'un homme, sinon au ras. */
const EDGE = 0.01, SIDES = [body, 0.05];
/**
 * La grille ne prend une case que si son centre est sous la voiture : le trait peut encore mordre un bord ou un coin. Il passe alors
 * par les coins de la carrosserie, du côté le plus court. Rend le même tableau si rien ne mord, ou si rien d'autre ne passe.
 */
function skirt(state: GameState, map: MapDef, points: readonly Vec2[], first: number): readonly Vec2[] {
  const cars = bodies(state, map), open = (p: Vec2) => isWalkable(state, map, { cx: Math.floor(p.x), cz: Math.floor(p.z) });
  const clear = (p: Vec2, q: Vec2) => { const n = Math.ceil(distance(p, q) / 0.25); for (let k = 1; k < n; k++) if (!open({ x: p.x + ((q.x - p.x) * k) / n, z: p.z + ((q.z - p.z) * k) / n })) return false; return true; };
  const out = [...points];
  let changed = false;
  for (let i = first + 1, tries = 0, done = 0; i < out.length && tries < 200 && done < ahead; i++) {
    const a = out[i - 1]!, b = out[i]!, car = cars.find((c) => cuts(c, a, b));
    done += distance(a, b);
    // Départ ou arrivée sous la voiture : rien à contourner.
    if (!car || within(car, a) || within(car, b)) continue;
    tries++;
    let best: Vec2[] | null = null, least = Infinity;
    for (const gap of SIDES) {
      const corners = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([l, w]) => {
        const along = l! * (car.long + gap), side = w! * (car.wide + gap);
        return { x: car.x + car.sin * along + car.cos * side, z: car.z + car.cos * along - car.sin * side };
      });
      const ux = b.x - a.x, uz = b.z - a.z, left = (p: Vec2) => (p.x - a.x) * uz - (p.z - a.z) * ux > 0;
      for (const hand of [true, false]) {
        const way = corners.filter((p) => left(p) === hand).sort((p, q) => (p.x - q.x) * ux + (p.z - q.z) * uz), line = [a, ...way, b];
        if (!way.length || !way.every(open) || line.some((p, k) => k > 0 && (cuts(car, line[k - 1]!, p) || !clear(line[k - 1]!, p)))) continue;
        const length = line.reduce((n, p, k) => (k ? n + distance(line[k - 1]!, p) : 0), 0);
        if (length < least) { least = length; best = way; }
      }
      if (best) break;
    }
    if (!best) continue;
    out.splice(i, 0, ...best);
    changed = true;
    done -= distance(a, b);
    // Les morceaux neufs peuvent mordre la voiture d'à côté.
    i--;
  }
  return changed ? out : points;
}

/** Morceaux bouchés de la partie à pied, en mètres depuis `points[first]`. `at` : distance de chaque point. */
function holes(state: GameState, map: MapDef, points: readonly Vec2[], first: number): { runs: [number, number][]; at: number[] } {
  const shut = (x: number, z: number) => !isWalkable(state, map, { cx: Math.floor(x), cz: Math.floor(z) })
    // Départ ou arrivée dans un bâtiment : ce n'est pas une voiture.
    && !map.buildings.some((b) => onPlacement(b, { x, z }));
  const runs: [number, number][] = [], at = [0];
  for (let i = first + 1; i < points.length; i++) {
    const a = points[i - 1]!, b = points[i]!, len = distance(a, b), from = at[at.length - 1]!;
    at.push(from + len);
    if (len < 1e-6 || from > ahead) continue;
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

/** Quelque chose s'est arrêté à pied dans les `detour.ahead` mètres à venir. `index` : le segment où il est ; plus loin, on verra en approchant. */
export function isCut(state: GameState, map: MapDef, route: Route, index: number): boolean {
  if (clearCity(state)) return false;
  const first = Math.max(footFrom(route), index);
  return holes(state, map, route.points, first).runs.length > 0 || skirt(state, map, route.points, first) !== route.points;
}
/**
 * Le même trajet, qui contourne. Une ruelle bouchée pour de bon : le chemin des unités, en entier. S'il n'y en a pas de
 * raisonnable, le trait reste : mieux vaut une direction qu'un détour absurde.
 */
export function goAround(state: GameState, map: MapDef, given: Route): Route {
  if (clearCity(state)) return given;
  const route = byCells(state, map, given), points = skirt(state, map, route.points, footFrom(route));
  if (points === route.points) return keepNotes(given, route);
  return keepNotes(given, { ...route, points: points.map((p) => ({ ...p })), length: points.reduce((n, p, i) => (i ? n + distance(points[i - 1]!, p) : 0), 0) });
}
function byCells(state: GameState, map: MapDef, route: Route): Route {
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
