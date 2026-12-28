/** Cases libres, répartition, suivi de chemin, évitement. */
import { ASSETS, COMBAT } from '../../data';
import { bodyDistance, isParked } from '../traffic';
import { angleDelta, areHostile, cellCenter, cellIndex, distance, headingTo, inRect, isActive, isUpstairs, toCell } from '../query';
import { PLAYER_ID, type Cell, type EntityId, type MissionState, type SimContext, type Unit, type Vec2, type Vehicle } from '../types';
import { coverAgainst, coverAt, findCover, findPath, footing, gridCell, isWalkable, lineOfSight, neighbours, ontoMap, ontoPlan, parkedCars } from '../world';
import { apart } from '../world/deck';
import { sheetOf } from '../world/sheet';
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
  if (isUpstairs(u.pos) || c.level !== undefined) return u.pos.level === c.level && Math.max(Math.abs(p.x - c.cx - 0.5), Math.abs(p.z - c.cz - 0.5)) < 0.5;
  return Math.floor(p.x) === c.cx && Math.floor(p.z) === c.cz;
}
function isFree(ctx: SimContext, m: MissionState, self: Unit, c: Cell, ignore: readonly EntityId[]): boolean {
  if (!isWalkable(ctx.state, ctx.map, c) || !inRect(cellCenter(c), m.area)) return false;
  for (const u of m.units) {
    if (u !== self && u.life === 'actif' && u.vehicleId === null && !ignore.includes(u.id) && isReservedBy(u, c)) return false;
  }
  return true;
}

/** Parcours en largeur sur les cases libres : ne traverse jamais un mur. */
function flood(ctx: SimContext, m: MissionState, from: Vec2, visit: (c: Cell) => boolean): void {
  const open = (c: Cell) => isWalkable(ctx.state, ctx.map, c) && inRect(cellCenter(c), m.area);
  let start: Cell | null = gridCell(ctx.state, ctx.map, toCell(from));
  if (!open(start)) {
    const o = start;
    start = null;
    for (let r = 1; r <= START_RINGS && !start; r++) {
      let best = Infinity;
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
          const c = gridCell(ctx.state, ctx.map, { ...o, cx: o.cx + dx, cz: o.cz + dz });
          const d = distance(cellCenter(c), from);
          if (d < best && open(c)) { best = d; start = c; }
        }
      }
    }
    if (!start) return;
  }
  // Au quart de mètre dans un étage, où deux cases voisines ne tombent pas sur des entiers.
  const keyOf = (c: Cell) => (c.level === undefined ? cellIndex(ctx.map, c.cx, c.cz) : cellIndex(ctx.map, Math.round((c.cx - start!.cx) * 4), Math.round((c.cz - start!.cz) * 4)));
  const seen = new Set<number>([keyOf(start)]);
  const queue: Cell[] = [start];
  for (let i = 0; i < queue.length && i < SEARCH_CELLS; i++) {
    const c = queue[i];
    if (visit(c)) return;
    for (const n of neighbours(ctx.state, ctx.map, c)) {
      const key = keyOf(n);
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
  // Un clic ne dit pas l'étage : c'est le sien.
  if (isUpstairs(u.pos)) to = { x: to.x, z: to.z, level: u.pos.level };
  const wanted = gridCell(ctx.state, ctx.map, toCell(to));
  let threat: Unit | null = null;
  if (cover) {
    for (const e of m.units) {
      if (isActive(e) && e.visible && areHostile(u, e) && !apart(e.pos, u.pos)
        && (!threat || distance(e.pos, to) < distance(threat.pos, to))) threat = e;
    }
  }
  let any: Cell | null = null;
  let covered: Cell | null = null;
  let best: Cell | null = null;
  flood(ctx, m, to, (c) => {
    if ((accept && !accept(c)) || !isFree(ctx, m, u, c, ignore)) return false;
    any ??= c;
    if (!cover || (Math.abs(c.cx - wanted.cx) < 0.01 && Math.abs(c.cz - wanted.cz) < 0.01)) { best = c; return true; }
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

/** Dans un immeuble : le passage le plus proche vers le bas ou vers la rue. null dans la rue. Qui le prend ensuite, c'est à `startTrip`. */
export function wayOut(ctx: SimContext, u: Unit): Vec2 | null {
  const plan = isUpstairs(u.pos) ? sheetOf(ctx.state, ctx.map)?.plan : null;
  if (!plan) return null;
  const ways = [plan.exit?.at, plan.back?.at, plan.ladder?.at, plan.floor > 0 ? plan.stairs.at : null].filter((p) => !!p);
  return ways.length ? ways.reduce((a, b) => (distance(b, u.pos) < distance(a, u.pos) ? b : a)) : null;
}

/** Case libre de la zone de sortie la plus proche et accessible, avec son chemin. */
export function pathToExit(ctx: SimContext, m: MissionState, u: Unit, ignore: readonly EntityId[]): Vec2[] | null {
  const door = wayOut(ctx, u);
  if (door) {
    const to = pickCell(ctx, m, u, door, false, ignore);
    return to && pathTo(ctx, u.pos, to);
  }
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

/** Avance si la case est libre, sinon glisse le long de l'obstacle. Dans un étage, les murs ont l'angle de l'immeuble. */
function tryMove(ctx: SimContext, u: Unit, dx: number, dz: number): boolean {
  const { blocked, tower } = footing(ctx.state, ctx.map, u.pos), from = tower ? ontoPlan(tower, u.pos) : u.pos;
  if (tower) { const s = Math.sin(tower.angle), c = Math.cos(tower.angle), x = dx * c - dz * s; dz = dx * s + dz * c; dx = x; }
  const cx = Math.floor(from.x), cz = Math.floor(from.z), { x, z } = from;
  const ok = (px: number, pz: number) => { const qx = Math.floor(px), qz = Math.floor(pz); return (qx === cx && qz === cz) || !blocked(qx, qz); };
  const go = (px: number, pz: number) => { const p = tower ? ontoMap(tower, { x: px, z: pz }) : { x: px, z: pz }; u.pos.x = p.x; u.pos.z = p.z; return true; };
  if (ok(x + dx, z + dz)) return go(x + dx, z + dz);
  if (dx !== 0 && ok(x + dx, z)) return go(x + dx, z);
  if (dz !== 0 && ok(x, z + dz)) return go(x, z + dz);
  return false;
}

/** Pousse quelqu'un, sans le faire traverser un mur. */
export function shove(ctx: SimContext, u: Unit, dx: number, dz: number): void {
  tryMove(ctx, u, dx, dz);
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
  const aim = u.path[0], gap = distance(u.pos, aim);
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
  const moved = Math.hypot(u.pos.x - startX, u.pos.z - startZ), least = speedOf(u, gait) * ctx.dt * 0.25;
  memo.moving = moved > 0;
  // Il court, mais une voiture le repousse d'autant après chaque pas : tant qu'il ne se rapproche plus du même point, il est bloqué aussi.
  const held = memo.nearX === aim.x && memo.nearZ === aim.z && gap > memo.near! - least;
  if (!held) { memo.nearX = aim.x; memo.nearZ = aim.z; memo.near = gap; }
  if (u.path.length && (moved < least || held)) {
    // Un barrage est apparu, ou un mur accroche : nouveau chemin.
    if (++memo.stuck >= STUCK_STEPS) {
      memo.stuck = 0;
      delete memo.nearX;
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
    if (a.life !== 'actif' || a.vehicleId !== null) continue;
    for (let j = i + 1; j < units.length; j++) {
      const b = units[j];
      if (b.life !== 'actif' || b.vehicleId !== null) continue;
      let dx = b.pos.x - a.pos.x;
      let dz = b.pos.z - a.pos.z;
      if (Math.abs(dx) >= min || Math.abs(dz) >= min || apart(a.pos, b.pos)) continue;
      let d = Math.hypot(dx, dz);
      if (d >= min) continue;
      if (d < 1e-4) { dx = (a.id + b.id) % 2 ? 1 : -1; dz = 1; d = Math.SQRT2; }
      dx /= d;
      dz /= d;
      // Ses hommes et les passants laissent passer le personnage : arrêtés dans une porte, ils l'y enfermeraient.
      const lead = a.manId === PLAYER_ID ? a : b.manId === PLAYER_ID ? b : null, other = lead === a ? b : a;
      if (lead && (other.faction === 'equipe' || other.faction === 'civil')) {
        const away = other === b ? 1 : -1;
        push(ctx, other, dx * away, dz * away, min - d, false);
        continue;
      }
      const aMoves = mem(a).moving;
      const bMoves = mem(b).moving;
      const both = aMoves === bMoves;
      if (both || bMoves) push(ctx, b, dx, dz, min - d, both);
      if (both || aMoves) push(ctx, a, -dx, -dz, min - d, both);
    }
  }
}

/**
 * À pied, on contourne les voitures en glissant le long. Garée ou rangée au garage, la grille l'arrête déjà, à une demi-case près :
 * on n'est repoussé que de ce qui dépasse, sans jamais fermer un passage, et jamais plus loin que là où l'on va.
 */
export function aroundVehicles(ctx: SimContext, m: MissionState): void {
  const gap = COMBAT.move.separation / 2;
  const { vehicles } = ctx.state.traffic, moving = vehicles.filter((v) => !isParked(v) && !v.pos.level);
  // Tirée ou portée par la dépanneuse : c'est le camion qui compte.
  for (const v of [...vehicles.filter((o) => isParked(o) && !o.pos.level && o.memo.remorque === undefined), ...parkedCars(ctx.state, ctx.map).map(({ car, at }) => ({ model: car.model, pos: at.pos, heading: at.heading }))]) outOfParked(ctx, m, v, gap);
  for (const v of moving) {
    const s = Math.sin(v.heading), c = Math.cos(v.heading);
    const [w, , l] = ASSETS[v.model].size;
    for (const u of m.units) {
      if (u.life !== 'actif' || u.vehicleId !== null || isUpstairs(u.pos)) continue;
      const dx = u.pos.x - v.pos.x, dz = u.pos.z - v.pos.z;
      if (Math.abs(dx) > l || Math.abs(dz) > l || bodyDistance(v, u.pos) >= gap) continue;
      // Une voiture arrêtée sur son prochain point de passage : il le saute, sinon ils s'attendent l'un l'autre.
      while (u.path.length > 1 && Math.abs(v.speed) < 0.5 && bodyDistance(v, u.path[0]) < gap) u.path.shift();
      const along = dx * s + dz * c, side = dx * c - dz * s;
      const outSide = w / 2 + gap - Math.abs(side), outEnd = l / 2 + gap - Math.abs(along);
      const step = u.stats.speed * COMBAT.move.runMult * ctx.dt;
      let push = 0, slide = 0;
      if (outSide < outEnd) {
        push = Math.sign(side || 1) * Math.min(outSide, step * 2);
        // Vers le bout de la voiture qui le rapproche de son but.
        const to = u.path[0];
        if (to) slide = Math.sign((to.x - u.pos.x) * s + (to.z - u.pos.z) * c || along || 1) * step * 0.6;
      } else {
        slide = Math.sign(along || 1) * Math.min(outEnd, step * 2);
        const to = u.path[0];
        if (to) {
          // Son but est derrière la voiture : il contourne par le côté où il est déjà, sans hésiter au milieu.
          const goal = (to.x - v.pos.x) * c - (to.z - v.pos.z) * s;
          push = Math.sign((Math.abs(goal) > w / 2 + gap ? goal - side : side) || 1) * step * 0.6;
        }
      }
      tryMove(ctx, u, c * push + s * slide, -s * push + c * slide);
    }
  }
}
function outOfParked(ctx: SimContext, m: MissionState, v: Pick<Vehicle, 'model' | 'pos' | 'heading'>, gap: number): void {
  const s = Math.sin(v.heading), c = Math.cos(v.heading), [w, , l] = ASSETS[v.model].size;
  /** Écart à la carrosserie sur chaque axe, et distance : négative dedans. */
  const from = (p: Vec2) => {
    const dx = p.x - v.pos.x, dz = p.z - v.pos.z, along = dx * s + dz * c, side = dx * c - dz * s, end = Math.abs(along) - l / 2, flank = Math.abs(side) - w / 2;
    return { along, side, end, flank, d: end > 0 && flank > 0 ? Math.hypot(end, flank) : Math.max(end, flank) };
  };
  /** Place le long de la ligne qu'il suit : on n'exige pas plus, sinon un passage étroit se fermerait. */
  const narrowest = (a: Vec2, b: Vec2) => {
    const n = Math.min(24, Math.ceil(distance(a, b) * 4)), len = distance(a, b) || 1;
    let least = gap;
    for (let i = 1; i <= n; i++) { const k = Math.min(1, i / 4 / len); least = Math.min(least, from({ x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k }).d); }
    return Math.max(0, least);
  };
  for (const u of m.units) {
    if (u.life !== 'actif' || u.vehicleId !== null || isUpstairs(u.pos) || Math.abs(u.pos.x - v.pos.x) > l || Math.abs(u.pos.z - v.pos.z) > l) continue;
    const q = from(u.pos), to = u.path.length ? from(u.path[0]) : null, wanted = to ? Math.min(to.d, narrowest(u.pos, u.path[0])) : u.manId === PLAYER_ID ? gap : 0;
    if (q.d >= wanted) continue;
    const most = u.stats.speed * COMBAT.move.runMult * ctx.dt, out = Math.min(wanted - q.d, most * 2);
    // Repoussé d'un côté, il glisse de l'autre vers son but : il passe le coin au lieu d'y buter.
    const slide = (now: number, goal: number | undefined) => (goal === undefined ? 0 : Math.sign(goal - now) * Math.min(Math.abs(goal - now), most * 0.6));
    const flank = q.flank > q.end, push = flank ? Math.sign(q.side || 1) * out : slide(q.side, to?.side), ahead = flank ? slide(q.along, to?.along) : Math.sign(q.along || 1) * out;
    tryMove(ctx, u, c * push + s * ahead, -s * push + c * ahead);
  }
}
/** Moins vite que la marche : l'écart ne bloque jamais la progression. */
function push(ctx: SimContext, u: Unit, dx: number, dz: number, overlap: number, shared: boolean): void {
  const step = Math.min(shared ? overlap / 2 : overlap, u.stats.speed * ctx.dt * 0.5);
  // Moitié recul, moitié pas de côté, toujours du même côté : deux hommes face à face se croisent.
  const side = mem(u).moving ? 1 : 0;
  tryMove(ctx, u, (dx + dz * side) * step * (side ? Math.SQRT1_2 : 1), (dz - dx * side) * step * (side ? Math.SQRT1_2 : 1));
}
