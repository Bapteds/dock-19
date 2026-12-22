/** Cases libres, répartition, suivi de chemin, évitement. */
import { COMBAT } from '../../data';
import { angleDelta, areHostile, cellCenter, distance, headingTo, inRect, isActive, toCell } from '../query';
import type { Cell, EntityId, MissionState, SimContext, Unit, Vec2 } from '../types';
import { coverAgainst, coverAt, findCover, findPath, isWalkable, lineOfSight } from '../world';
import { failOrder, mem } from './state';

// Réglages techniques, sans effet sur l'équilibrage.
const SEARCH_CELLS = 160;
const START_RINGS = 6;
export const REPATH_DELAY = 0.5;
const STUCK_STEPS = 10;

export type Gait = 'arret' | 'marche' | 'course' | 'accroupi';

/** Case où l'unité est, ou va s'arrêter. */
function isReservedBy(u: Unit, c: Cell): boolean {
  const p = u.path.length ? u.path[u.path.length - 1] : u.pos;
  return Math.floor(p.x) === c.cx && Math.floor(p.z) === c.cz;
}
function isFree(ctx: SimContext, m: MissionState, self: Unit, c: Cell, ignore: readonly EntityId[]): boolean {
  if (!isWalkable(ctx.state, ctx.map, c) || !inRect(cellCenter(c), m.area)) return false;
  for (const u of m.units) {
    if (u !== self && u.life === 'actif' && !ignore.includes(u.id) && isReservedBy(u, c)) return false;
  }
  return true;
}

/** Parcours en largeur sur les cases libres : ne traverse jamais un mur. */
function flood(ctx: SimContext, m: MissionState, from: Vec2, visit: (c: Cell) => boolean): void {
  const open = (c: Cell) => isWalkable(ctx.state, ctx.map, c) && inRect(cellCenter(c), m.area);
  let start: Cell | null = toCell(from);
  if (!open(start)) {
    const o = start;
    start = null;
    for (let r = 1; r <= START_RINGS && !start; r++) {
      let best = Infinity;
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
          const c = { cx: o.cx + dx, cz: o.cz + dz };
          const d = distance(cellCenter(c), from);
          if (d < best && open(c)) { best = d; start = c; }
        }
      }
    }
    if (!start) return;
  }
  const seen = new Set<number>([start.cz * ctx.map.width + start.cx]);
  const queue: Cell[] = [start];
  for (let i = 0; i < queue.length && i < SEARCH_CELLS; i++) {
    const c = queue[i];
    if (visit(c)) return;
    for (let k = 0; k < 4; k++) {
      const n = { cx: c.cx + (k === 0 ? 1 : k === 1 ? -1 : 0), cz: c.cz + (k === 2 ? 1 : k === 3 ? -1 : 0) };
      const key = n.cz * ctx.map.width + n.cx;
      if (!seen.has(key) && open(n)) { seen.add(key); queue.push(n); }
    }
  }
}

/**
 * Case libre la plus proche de `to`. La case demandée passe toujours en premier ; sinon, pour `couvrir`,
 * une case voisine qui protège de l'ennemi visible le plus proche, puis une case à couvert, puis n'importe laquelle.
 */
export function pickCell(
  ctx: SimContext, m: MissionState, u: Unit, to: Vec2, cover: boolean, ignore: readonly EntityId[],
  accept: ((c: Cell) => boolean) | null = null,
): Vec2 | null {
  const wanted = toCell(to);
  let threat: Unit | null = null;
  if (cover) {
    for (const e of m.units) {
      if (isActive(e) && e.visible && areHostile(u, e)
        && (!threat || distance(e.pos, to) < distance(threat.pos, to))) threat = e;
    }
  }
  let any: Cell | null = null;
  let covered: Cell | null = null;
  let best: Cell | null = null;
  flood(ctx, m, to, (c) => {
    if ((accept && !accept(c)) || !isFree(ctx, m, u, c, ignore)) return false;
    any ??= c;
    if (!cover || (c.cx === wanted.cx && c.cz === wanted.cz)) { best = c; return true; }
    if (coverAt(ctx.state, ctx.map, c) === 'aucune') return false;
    covered ??= c;
    if (threat && coverAgainst(ctx.state, ctx.map, cellCenter(c), threat.pos) === 'aucune') return false;
    best = c;
    return true;
  });
  const cell = best ?? covered ?? any;
  return cell ? cellCenter(cell) : null;
}

/** Chemin jusqu'au point exact, ou null. */
export function pathTo(ctx: SimContext, from: Vec2, to: Vec2): Vec2[] | null {
  const path = findPath(ctx.state, ctx.map, from, to);
  if (path && !path.length && distance(from, to) > COMBAT.move.arriveRadius) return [{ x: to.x, z: to.z }];
  return path;
}

/** Case libre de la zone de sortie la plus proche et accessible, avec son chemin. */
export function pathToExit(ctx: SimContext, m: MissionState, u: Unit, ignore: readonly EntityId[]): Vec2[] | null {
  const z = m.exitZone;
  let best: Vec2 | null = null;
  let bestD = Infinity;
  for (let cz = z.cz; cz < z.cz + z.d; cz++) {
    for (let cx = z.cx; cx < z.cx + z.w; cx++) {
      const c = { cx, cz };
      const p = cellCenter(c);
      const d = distance(p, u.pos);
      if (d < bestD && isFree(ctx, m, u, c, ignore)) { best = p; bestD = d; }
    }
  }
  return best ? pathTo(ctx, u.pos, best) : null;
}

/** Aucune menace ne peut le toucher sans passer par une couverture (il s'y accroupit). */
export function isSheltered(ctx: SimContext, u: Unit, threats: readonly Vec2[]): boolean {
  return threats.every((t) => coverAgainst(ctx.state, ctx.map, u.pos, t) !== 'aucune'
    || !lineOfSight(ctx.state, ctx.map, u.pos, t));
}

/** Chemin vers l'abri libre le plus proche, à `range` mètres au plus. Se rapprocher d'une menace compte double. */
export function pathToShelter(ctx: SimContext, m: MissionState, u: Unit, threats: Vec2[], range: number): Vec2[] | null {
  const nearest = (p: Vec2) => threats.reduce((d, t) => Math.min(d, distance(t, p)), Infinity);
  const now = nearest(u.pos);
  const spots: { p: Vec2; score: number }[] = [];
  for (const c of findCover(ctx.state, ctx.map, u.pos, threats, range)) {
    if (!isFree(ctx, m, u, c, [])) continue;
    const p = cellCenter(c);
    spots.push({ p, score: distance(u.pos, p) + Math.max(0, now - nearest(p)) });
  }
  // Tri stable : à égalité, l'ordre de `findCover`, la meilleure protection d'abord.
  spots.sort((a, b) => a.score - b.score);
  for (const { p } of spots) {
    const path = pathTo(ctx, u.pos, p);
    if (path) return path;
  }
  return null;
}

/** S'approche d'un point qui peut bouger. Rend false, et fait échouer l'ordre, si c'est impossible. */
export function chase(ctx: SimContext, u: Unit, to: Vec2): boolean {
  const memo = mem(u);
  const now = ctx.state.time.now;
  if (u.path.length && now < memo.repathAt) return true;
  const path = findPath(ctx.state, ctx.map, u.pos, to);
  if (!path || !path.length) {
    failOrder(ctx, u, 'introuvable');
    return false;
  }
  u.path = path;
  memo.repathAt = now + REPATH_DELAY;
  return true;
}

export function turnTo(u: Unit, heading: number, dt: number): number {
  const delta = angleDelta(u.heading, heading);
  const step = COMBAT.move.turnSpeed * dt;
  u.heading = Math.abs(delta) <= step ? heading : u.heading + Math.sign(delta) * step;
  return Math.abs(angleDelta(u.heading, heading));
}

function speedOf(u: Unit, gait: Gait): number {
  const V = COMBAT.move;
  let v = u.stats.speed;
  if (gait === 'course') v *= V.runMult;
  else if (gait === 'accroupi') v *= V.crouchMult;
  if (u.wounds.jambe > 0) v *= COMBAT.wounds.legSpeedMult;
  if (u.carrying !== null) v *= V.carryMult;
  return v;
}

const probe: Cell = { cx: 0, cz: 0 };
/** Avance si la case est libre, sinon glisse le long de l'obstacle. */
function tryMove(ctx: SimContext, u: Unit, dx: number, dz: number): boolean {
  const cx = Math.floor(u.pos.x);
  const cz = Math.floor(u.pos.z);
  const ok = (x: number, z: number) => {
    probe.cx = Math.floor(x);
    probe.cz = Math.floor(z);
    return (probe.cx === cx && probe.cz === cz) || isWalkable(ctx.state, ctx.map, probe);
  };
  const { x, z } = u.pos;
  if (ok(x + dx, z + dz)) { u.pos.x = x + dx; u.pos.z = z + dz; return true; }
  if (dx !== 0 && ok(x + dx, z)) { u.pos.x = x + dx; return true; }
  if (dz !== 0 && ok(x, z + dz)) { u.pos.z = z + dz; return true; }
  return false;
}

/** Avance le long du chemin. `face` : garde le regard sur la cible au lieu de la route. */
export function followPath(ctx: SimContext, u: Unit, gait: Gait, face: boolean): void {
  const memo = mem(u);
  memo.moving = false;
  if (gait === 'arret' || !u.path.length) return;
  let left = speedOf(u, gait) * ctx.dt;
  if (!face) turnTo(u, headingTo(u.pos, u.path[0]), ctx.dt);
  const startX = u.pos.x;
  const startZ = u.pos.z;
  while (left > 0 && u.path.length) {
    const p = u.path[0];
    const dx = p.x - u.pos.x;
    const dz = p.z - u.pos.z;
    const d = Math.hypot(dx, dz);
    const last = u.path.length === 1;
    if (d <= left || (!last && d <= COMBAT.move.arriveRadius)) {
      if (d > 0 && !tryMove(ctx, u, dx, dz)) break;
      u.path.shift();
      left -= d;
    } else {
      tryMove(ctx, u, (dx / d) * left, (dz / d) * left);
      left = 0;
    }
  }
  const moved = Math.hypot(u.pos.x - startX, u.pos.z - startZ);
  memo.moving = moved > 0;
  if (u.path.length && moved < speedOf(u, gait) * ctx.dt * 0.25) {
    // Un barrage est apparu, ou un mur accroche : nouveau chemin.
    if (++memo.stuck >= STUCK_STEPS) {
      memo.stuck = 0;
      const path = findPath(ctx.state, ctx.map, u.pos, u.path[u.path.length - 1]);
      if (path) u.path = path;
      else failOrder(ctx, u, 'introuvable');
    }
  } else memo.stuck = 0;
}

/**
 * Évitement : celui qui bouge s'écarte et passe de côté, celui qui est arrêté ne cède rien.
 * Deux unités arrêtées au même endroit s'écartent doucement.
 */
export function separate(ctx: SimContext, m: MissionState): void {
  const min = COMBAT.move.separation;
  const units = m.units;
  for (let i = 0; i < units.length; i++) {
    const a = units[i];
    if (a.life !== 'actif') continue;
    for (let j = i + 1; j < units.length; j++) {
      const b = units[j];
      if (b.life !== 'actif') continue;
      let dx = b.pos.x - a.pos.x;
      let dz = b.pos.z - a.pos.z;
      if (Math.abs(dx) >= min || Math.abs(dz) >= min) continue;
      let d = Math.hypot(dx, dz);
      if (d >= min) continue;
      if (d < 1e-4) { dx = (a.id + b.id) % 2 ? 1 : -1; dz = 1; d = Math.SQRT2; }
      dx /= d;
      dz /= d;
      const aMoves = mem(a).moving;
      const bMoves = mem(b).moving;
      const both = aMoves === bMoves;
      if (both || bMoves) push(ctx, b, dx, dz, min - d, both);
      if (both || aMoves) push(ctx, a, -dx, -dz, min - d, both);
    }
  }
}
/** Moins vite que la marche : l'écart ne bloque jamais la progression. */
function push(ctx: SimContext, u: Unit, dx: number, dz: number, overlap: number, shared: boolean): void {
  const step = Math.min(shared ? overlap / 2 : overlap, u.stats.speed * ctx.dt * 0.5);
  // Moitié recul, moitié pas de côté, toujours du même côté : deux hommes face à face se croisent.
  const side = mem(u).moving ? 1 : 0;
  tryMove(ctx, u, (dx + dz * side) * step * (side ? Math.SQRT1_2 : 1), (dz - dx * side) * step * (side ? Math.SQRT1_2 : 1));
}
