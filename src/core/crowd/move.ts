/** Déplacement : suivre une arête, tourner au nœud, attendre le feu, s'installer, contourner. */
import { ASSETS, CROWD } from '../../data';
import { angleDelta, headingTo } from '../query';
import { lightAt } from '../traffic';
import type { Vec2, Walker } from '../types';
import { isWalkable } from '../world';
import { APPROCHE, HORS, NOEUD, PLACE, RESEAU, RETOUR, capacity, gap, isMoving, num, underTape, type Crowd } from './common';
import { isStall, placeAt } from './market';
import { isClear, isPath, routeFrom, type Crossing, type Edge } from './net';

/** Réglages de démarche, en mètres et secondes : ils ne changent pas l'équilibre du jeu. */
const TURN_RATE = 7, SIDE_SPEED = 1.3, LOOK = 0.75, BODY_GAP = 0.75, ELBOW = 0.65;
/** Bloqué : demi-tour. */
const GIVE_UP = 3;
/** Feu : marge avant qu'il change. Sans feu : une voiture qui arrive dans `CAR_TIME` secondes ou à moins de `CAR_LOOK` mètres, puis on se lance. */
const LIGHT_MARGIN = 1, CAR_TIME = 1.6, CAR_LOOK = 10, CAR_SLOW = 1.5, CAR_PATIENCE = 8;
/**
 * Voiture lancée hors des voies (le joueur, la police) : elle ne s'arrêtera pas forcément, même au rouge. On ne se lance pas devant elle si elle
 * peut être là dans `WILD_TIME` secondes, à moins de `WILD_SIDE` mètres du passage.
 */
const WILD_SPEED = 5, WILD_TIME = 3, WILD_SIDE = 2.5;

const endOf = (e: Edge, dir: number) => (dir > 0 ? e.pts.length - 1 : 0);
const nodeAt = (e: Edge, dir: number) => (dir > 0 ? e.b : e.a);

function setTarget(w: Walker, p: Vec2): void {
  w.memo.fx = w.pos.x;
  w.memo.fz = w.pos.z;
  w.to = { x: p.x, z: p.z };
}

/** Prochain point de l'arête, décalé à droite de sa marche pour que les flux se croisent. */
function nextTarget(c: Crowd, w: Walker): void {
  const e = c.net.edges[num(w, 'e')], dir = num(w, 'dir');
  const from = num(w, 'i');
  const i = from + dir;
  const p = e.pts[i];
  const dx = p.x - w.pos.x, dz = p.z - w.pos.z, length = Math.hypot(dx, dz) || 1;
  w.memo.retour = false;
  // Le nœud d'un lieu est étroit : on y arrive au milieu.
  const wide = i === endOf(e, dir) && c.net.nodeSpot[nodeAt(e, dir)] >= 0 ? 0 : num(w, 'o');
  for (const side of [wide, wide / 2, 0]) {
    const q = { x: p.x - (dz / length) * side, z: p.z + (dx / length) * side };
    if (isClear(c.net, w.pos, q) && isClear(c.net, q, p)) {
      w.memo.i = i;
      setTarget(w, q);
      return;
    }
  }
  // Trop décalé pour passer l'angle : d'abord le milieu, toujours dégagé.
  w.memo.retour = true;
  setTarget(w, e.pts[from]);
}

export function takeEdge(c: Crowd, w: Walker, id: number, node: number): void {
  const e = c.net.edges[id];
  const dir = e.a === node ? 1 : -1;
  Object.assign(w.memo, { m: RESEAU, e: id, dir, i: dir > 0 ? 0 : e.pts.length - 1, n: node });
  nextTarget(c, w);
}
/** Demi-tour sur place, en revenant sur la ligne déjà parcourue. */
export function turnBack(w: Walker, edges: readonly Edge[]): void {
  if (num(w, 'm') !== RESEAU || !w.to) return;
  const dir = num(w, 'dir');
  const e = edges[num(w, 'e')];
  w.memo.dir = -dir;
  w.memo.n = nodeAt(e, dir);
  if (w.memo.retour === true) return;
  w.memo.i = num(w, 'i') - dir;
  const back = { x: num(w, 'fx'), z: num(w, 'fz') };
  w.memo.fx = w.to.x;
  w.memo.fz = w.to.z;
  w.to = back;
}
/** Nœud vers lequel il marche, ou celui où il se trouve. */
export function aheadNode(c: Crowd, w: Walker): number {
  return num(w, 'm') === RESEAU ? nodeAt(c.net.edges[num(w, 'e')], num(w, 'dir')) : num(w, 'n');
}

/** Part vers ce nœud, par le côté le plus court. `spot` : lieu visé, -1 sans but. */
export function setGoal(c: Crowd, w: Walker, node: number, spot: number): void {
  if (w.spot >= 0) c.booked[w.spot]--;
  w.spot = spot;
  if (spot >= 0) c.booked[spot]++;
  w.memo.g = node;
  w.until = 0;
  w.action = 'marche';
  delete w.memo.pose;
  delete w.memo.sort;
  delete w.memo.arrive;
  switch (num(w, 'm')) {
    case RESEAU: {
      const e = c.net.edges[num(w, 'e')], dir = num(w, 'dir');
      routeFrom(c.net, node, e.a);
      const { left } = routeFrom(c.net, node, e.b);
      const total = e.length;
      const done = Math.min(total, gap(w.pos, c.net.nodes[dir > 0 ? e.a : e.b]));
      if (left[dir > 0 ? e.a : e.b] + done < left[nodeAt(e, dir)] + total - done) turnBack(w, c.net.edges);
      break;
    }
    case APPROCHE:
    case PLACE:
      w.memo.m = RETOUR;
      setTarget(w, c.net.nodes[num(w, 'n')]);
      break;
    case NOEUD: leaveNode(c, w); break;
    default:
  }
}

/** Au nœud : l'arête suivante, si la voie est libre. */
export function leaveNode(c: Crowd, w: Walker): void {
  const node = num(w, 'n'), goal = num(w, 'g');
  if (node === goal) { settle(c, w); return; }
  const id = routeFrom(c.net, goal, node).edge[node];
  if (id < 0) { w.memo.g = node; settle(c, w); return; }
  const e = c.net.edges[id];
  if (e.crossing && !mayCross(c, w, e, e.crossing)) {
    waitAt(c, w, node);
    const other = c.net.nodes[e.a === node ? e.b : e.a];
    w.memo.cap = headingTo(w.pos, other);
    return;
  }
  delete w.memo.feu;
  w.action = 'marche';
  takeEdge(c, w, id, node);
}
export function waitAt(c: Crowd, w: Walker, node: number): void {
  w.memo.m = NOEUD;
  w.memo.n = node;
  w.to = null;
  w.action = 'attend';
  if (typeof w.memo.feu !== 'number') w.memo.feu = c.now;
}

/** Rouge pour les voitures, assez longtemps pour finir de traverser. */
function mayCross(c: Crowd, w: Walker, e: Edge, { junction, phase, lanes }: Crossing): boolean {
  if (wildCar(c, w.pos, c.net.nodes[e.a === num(w, 'n') ? e.b : e.a])) return false;
  if (junction) {
    const need = e.length / num(w, 'v') + LIGHT_MARGIN;
    return lightAt(junction, phase, c.now) === 'rouge' && lightAt(junction, phase, c.now + need) === 'rouge';
  }
  if (!lanes.length || c.now - num(w, 'feu') > CAR_PATIENCE && typeof w.memo.feu === 'number') return true;
  return !c.ctx.state.traffic.vehicles.some((v) => v.lane && v.speed > CAR_SLOW
    && lanes.some((l) => l.lane === v.lane!.id && l.at - v.lane!.at < Math.max(CAR_LOOK, v.speed * CAR_TIME) && l.at > v.lane!.at - 1));
}

/** Une voiture lancée hors des voies va couper le passage `from`-`to`. */
function wildCar(c: Crowd, from: Vec2, to: Vec2): boolean {
  return c.ctx.state.traffic.vehicles.some((v) => {
    const speed = Math.abs(v.speed);
    if (v.lane || speed < WILD_SPEED || (v.mode !== 'conduit' && v.mode !== 'fuite')) return false;
    const sin = Math.sin(v.heading) * Math.sign(v.speed), cos = Math.cos(v.heading) * Math.sign(v.speed);
    const at = (p: Vec2) => { const dx = p.x - v.pos.x, dz = p.z - v.pos.z; return { ahead: dx * sin + dz * cos, side: dx * cos - dz * sin }; };
    const a = at(from), b = at(to);
    if (Math.max(a.ahead, b.ahead) < 0 || Math.min(a.ahead, b.ahead) > speed * WILD_TIME) return false;
    return Math.min(a.side, b.side) < WILD_SIDE && Math.max(a.side, b.side) > -WILD_SIDE;
  });
}

/** Arrivé au but : prend sa place, ou repart ailleurs si elle est prise. */
function settle(c: Crowd, w: Walker): void {
  const { map } = c.ctx;
  const node = num(w, 'n');
  w.memo.m = NOEUD;
  w.memo.n = node;
  w.to = null;
  const spot = w.spot >= 0 ? map.walkSpots[w.spot] : null;
  if (!spot || c.seated[w.spot] >= capacity(spot.kind)) {
    // Sans but, ou en trop : `think` choisit la suite au prochain passage.
    w.action = 'attend';
    w.until = c.now;
    return;
  }
  const rank = c.seated[w.spot];
  let place: Vec2 = spot.pos;
  if (isStall(map, w.spot)) place = placeAt(c, w.spot, w.pos) ?? spot.pos;
  else if (!spot.seat && (rank > 0 || spot.kind === 'groupe')) {
    // En cercle pour discuter, côte à côte ailleurs.
    for (let k = 0; k < 4; k++) {
      const turn = spot.kind === 'groupe' ? ((rank + k) % 4) * (Math.PI / 2) + spot.heading : spot.heading + Math.PI / 2 * ((rank + k) % 2 ? 1 : -1);
      const reach = spot.kind === 'groupe' ? ELBOW : ELBOW + 0.15;
      const p = { x: spot.pos.x + Math.sin(turn) * reach, z: spot.pos.z + Math.cos(turn) * reach };
      if (isClear(c.net, w.pos, p)) { place = p; break; }
    }
  }
  w.memo.m = APPROCHE;
  w.action = 'marche';
  c.seated[w.spot]++;
  setTarget(w, place);
}

/** Fin d'un segment. */
function arrive(c: Crowd, w: Walker): void {
  const { net } = c;
  switch (num(w, 'm')) {
    case RESEAU: {
      const e = net.edges[num(w, 'e')], dir = num(w, 'dir');
      if (num(w, 'i') === endOf(e, dir)) {
        w.memo.n = nodeAt(e, dir);
        w.memo.m = NOEUD;
        w.to = null;
        w.memo.arrive = true;
      } else nextTarget(c, w);
      break;
    }
    case HORS: {
      const { edge, at } = net.samples[num(w, 'g')];
      const e = net.edges[edge];
      Object.assign(w.memo, { m: RESEAU, e: edge, dir: 1, i: at, n: e.a, g: e.b, retour: false });
      nextTarget(c, w);
      break;
    }
    case RETOUR:
      w.memo.m = NOEUD;
      w.to = null;
      w.memo.arrive = true;
      break;
    case APPROCHE: {
      const spot = c.ctx.map.walkSpots[w.spot];
      w.memo.m = PLACE;
      w.to = null;
      w.memo.cap = spot.kind === 'groupe' && !isStall(c.ctx.map, w.spot) && gap(w.pos, spot.pos) > 0.1 ? headingTo(w.pos, spot.pos) : spot.heading;
      w.memo.pose = true;
      break;
    }
    default:
  }
}

function turnTo(w: Walker, heading: number, dt: number): void {
  const d = angleDelta(w.heading, heading);
  const max = TURN_RATE * dt;
  w.heading = angleDelta(0, w.heading + (Math.abs(d) <= max ? d : Math.sign(d) * max));
}

/** Marge le long d'une carrosserie, et distance où l'on commence à en tenir compte, en mètres. */
const CAR_GAP = 0.25, CAR_NEAR = 6;
/** Aller à `to` depuis `from` fait entrer dans une voiture garée. Celui qui s'y trouve déjà passe : il en sort. */
function intoCar(cars: Crowd['cars'], from: Vec2, to: Vec2): boolean {
  return cars.some((v) => {
    const s = Math.sin(v.heading), k = Math.cos(v.heading), [w, , l] = ASSETS[v.model].size;
    const out = (p: Vec2) => {
      const dx = p.x - v.pos.x, dz = p.z - v.pos.z;
      return Math.max(Math.abs(dx * s + dz * k) - l / 2, Math.abs(dx * k - dz * s) - w / 2);
    };
    const d = out(to);
    if (d >= CAR_GAP) return false;
    const before = out(from);
    return before > 0 && d < before - 1e-6;
  });
}
/** Bloqué trop longtemps par le décor : il fait demi-tour et prend un autre chemin. */
function blocked(c: Crowd, w: Walker): void {
  w.memo.bloque = num(w, 'bloque') + c.ctx.dt;
  if (num(w, 'bloque') <= GIVE_UP) return;
  w.memo.bloque = 0;
  w.memo.barre = num(w, 'e');
  turnBack(w, c.net.edges);
}

/** Où passer, de côté, pour éviter quelqu'un. null : rien devant. */
function sidestep(c: Crowd, w: Walker, along: number, side: number, dir: Vec2, length: number): number | null {
  for (const u of c.bodies) {
    const dx = u.pos.x - w.pos.x, dz = u.pos.z - w.pos.z;
    if (Math.abs(dx) > 1.6 || Math.abs(dz) > 1.6) continue;
    const ahead = dx * dir.x + dz * dir.z;
    if (ahead < -0.2 || ahead > 1.6) continue;
    const across = side + (-dx * dir.z + dz * dir.x);
    if (Math.abs(across - side) > BODY_GAP) continue;
    const from = { x: num(w, 'fx'), z: num(w, 'fz') };
    for (const s of side >= across ? [1, -1] : [-1, 1]) {
      const lane = across + s * (BODY_GAP + 0.1);
      if (Math.abs(lane) > 1.8) continue;
      // Jamais de l'autre côté d'un arbre ou d'un banc : tout l'écart doit être libre, ici et devant.
      const at = (t: number, k: number) => ({ x: from.x + dir.x * t - dir.z * k, z: from.z + dir.z * t + dir.x * k });
      const past = Math.min(length, Math.max(along, along + ahead));
      if (isClear(c.net, at(along, 0), at(along, lane)) && isClear(c.net, at(along, lane), at(past, lane))
        && isClear(c.net, at(past, lane), at(past, 0))) return lane;
    }
  }
  return null;
}

/** À chaque décision : trois secondes sans avancer, et il cesse d'éviter les gens le temps de se dégager. */
export function watchProgress(c: Crowd, w: Walker): void {
  if (!isMoving(w)) return;
  if (gap(w.pos, { x: num(w, 'vx'), z: num(w, 'vz') }) > 0.2) {
    w.memo.vx = w.pos.x;
    w.memo.vz = w.pos.z;
    w.memo.vu = c.now;
  } else if (c.now - num(w, 'vu') > GIVE_UP) {
    w.memo.force = c.now + 2 * GIVE_UP;
    w.memo.vu = c.now;
  }
}

/** Un pas de tous les passants. Loin de l'équipe, seule la position avance. */
export function stepMoves(c: Crowd): void {
  const { ctx, net } = c;
  const { dt, state, map } = ctx;
  for (const w of c.crowd.walkers) {
    w.speed = 0;
    if (!w.to || !isMoving(w)) {
      if (typeof w.memo.cap === 'number' && w.heading !== w.memo.cap) turnTo(w, w.memo.cap, dt);
      continue;
    }
    const mode = num(w, 'm');
    const fx = num(w, 'fx'), fz = num(w, 'fz');
    const lx = w.to.x - fx, lz = w.to.z - fz, length = Math.hypot(lx, lz);
    if (length < 1e-6) {
      w.pos.x = w.to.x;
      w.pos.z = w.to.z;
      arrive(c, w);
      continue;
    }
    const dir = { x: lx / length, z: lz / length };
    const rx = w.pos.x - fx, rz = w.pos.z - fz;
    const along = rx * dir.x + rz * dir.z;
    let side = -rx * dir.z + rz * dir.x;
    const near = w.memo.pres === true;
    let speed = w.action === 'fuit' ? CROWD.fleeSpeed * num(w, 'souffle') : num(w, 'v');
    // S'asseoir, se relever, rejoindre le trottoir : tout droit, un siège n'est pas une case où l'on marche.
    if (mode !== RESEAU) {
      const step = Math.min(gap(w.pos, w.to), speed * dt);
      const h = headingTo(w.pos, w.to);
      const there = step >= gap(w.pos, w.to) - 1e-6;
      w.speed = step / dt;
      w.pos.x = there ? w.to.x : w.pos.x + Math.sin(h) * step;
      w.pos.z = there ? w.to.z : w.pos.z + Math.cos(h) * step;
      if (step > 1e-6) turnTo(w, h, dt);
      if (there) arrive(c, w);
      continue;
    }
    // V4. Un ruban en travers : il fait demi-tour et choisit un autre chemin, comme devant une rue barrée. En fuite, il passe.
    if (c.taped.length && w.action === 'marche' && typeof w.memo.barre !== 'number'
      && underTape(c, w.pos, { x: w.pos.x + dir.x * LOOK, z: w.pos.z + dir.z * LOOK })) {
      w.memo.barre = num(w, 'e');
      turnBack(w, net.edges);
      continue;
    }
    const cars = c.cars.filter((v) => Math.abs(v.pos.x - w.pos.x) < CAR_NEAR && Math.abs(v.pos.z - w.pos.z) < CAR_NEAR);
    let wanted = 0;
    if (near) {
      // Gêné trop longtemps, quelqu'un campe au coin : il se faufile.
      const lane = c.now < num(w, 'force') ? null : sidestep(c, w, along, side, dir, length);
      wanted = lane ?? 0;
      w.memo.gene = lane === null ? 0 : num(w, 'gene') + dt;
      if (num(w, 'gene') > GIVE_UP) w.memo.force = c.now + GIVE_UP;
    }
    if (cars.length || near && c.cluttered) {
      const at = Math.min(length, along + LOOK);
      const free = (x: number, z: number) => isWalkable(state, map, { cx: Math.floor(x), cz: Math.floor(z) });
      // Une voiture ou un barrage vient d'être posé sur lui : il en sort.
      const caught = !free(w.pos.x, w.pos.z);
      const clear = (s: number) => {
        const x = fx + dir.x * at - dir.z * s, z = fz + dir.z * at + dir.x * s;
        return isPath(net, x, z) && (caught || free(x, z)) && !intoCar(cars, w.pos, { x, z });
      };
      if (!clear(wanted)) {
        const line = { x: fx + dir.x * at, z: fz + dir.z * at };
        const lane = [0.9, -0.9, 1.7, -1.7].find((k) => clear(k)
          && isClear(net, line, { x: line.x - dir.z * k, z: line.z + dir.x * k }));
        if (lane === undefined) { blocked(c, w); continue; }
        wanted = lane;
        if (Math.abs(side - lane) > 0.4) speed = 0.3;
      }
    }
    if (side !== wanted) {
      const max = SIDE_SPEED * dt;
      const next = Math.abs(wanted - side) <= max ? wanted : side + Math.sign(wanted - side) * max;
      const x = w.pos.x - dir.z * (next - side), z = w.pos.z + dir.x * (next - side);
      if ((Math.abs(next) < Math.abs(side) || isPath(net, x, z)) && !intoCar(cars, w.pos, { x, z })) side = next;
    }
    let step = Math.min(length, along + speed * dt);
    let x = fx + dir.x * step - dir.z * side, z = fz + dir.z * step + dir.x * side;
    if (side !== 0 && !isPath(net, x, z)) {
      // Un écart ne fait jamais entrer dans le décor : on se rabat vers la ligne avant d'avancer.
      const back = Math.abs(side) <= SIDE_SPEED * dt ? 0 : side - Math.sign(side) * SIDE_SPEED * dt;
      step = back === 0 ? step : along;
      side = back;
      x = fx + dir.x * step - dir.z * side;
      z = fz + dir.z * step + dir.x * side;
      if (!isPath(net, x, z) && c.now >= num(w, 'force') && isPath(net, w.pos.x, w.pos.z)) continue;
    }
    if (intoCar(cars, w.pos, { x, z })) { blocked(c, w); continue; }
    if (num(w, 'bloque')) w.memo.bloque = 0;
    w.speed = Math.hypot(x - w.pos.x, z - w.pos.z) / dt;
    w.pos.x = x;
    w.pos.z = z;
    turnTo(w, Math.atan2(dir.x, dir.z), dt);
    if (step >= length - 1e-6) {
      w.pos.x = w.to.x - dir.z * side;
      w.pos.z = w.to.z + dir.x * side;
      const open = w.memo.retour !== true && c.net.nodeSpot[aheadNode(c, w)] < 0;
      if (Math.abs(side) < 0.02 || (open && isClear(net, w.pos, w.to))) arrive(c, w);
      else if (isClear(net, w.pos, w.to)) setTarget(w, w.to);
      else w.memo.fx = w.to.x - dir.x * 0.01, w.memo.fz = w.to.z - dir.z * 0.01;
    }
  }
}
