/**
 * Ce qu'une voiture conduite touche : murs, autres voitures, qu'elle pousse selon leur masse, et objets légers, qui volent.
 * Les voitures arrêtées comptent ici par leur vraie forme, pas par les cases qu'elles remplissent dans la grille.
 */
import { ASSETS, TRAFFIC, VEHICLES } from '../../data';
import { weatherMult } from '../city';
import { cellAt, cellIndex, clamp, rectCenter, cellsOf, turnOf, untilt } from '../query';
import type { MapDef, MapObject, SimContext, Vec2, Vehicle, VehicleId } from '../types';
import { freeUnder, isVehicleId, still, wake } from './boarding';
import { slideCar, type CarBody, type CarHit, type CarWorld, type Mover } from './car';
import {
  autoShape, bodyDistance, driverOf, driveShape, groundAt, isParked, isPushed, PUSHED, shapeOf, solid, specOf, touch, velocityOf, vm,
} from './common';
import { crash } from './damage';
import { apart } from '../world/deck';

const K = TRAFFIC.car, LIGHT: Readonly<Record<string, number>> = K.light;
/** Choc audible, en m/s, et délai entre deux. */
const LOUD = 1.5, AGAIN = 0.5;
/** Un appui interrompu plus longtemps que ça repart de zéro. */
const LEAN = 0.3;
/** Une voiture poussée est arrêtée sous cette vitesse, si plus rien ne la touche depuis `REST`. */
const SLOW = 0.3, REST = 0.4;

// --- Décor qui peut bouger ------------------------------------------------------------------

interface Yard {
  map: MapDef;
  /** Case -> objet léger ou voiture garée qui la remplit. */
  owner: Map<number, MapObject>;
  parked: { object: MapObject; at: Vec2; reach: number; discs: Mover[] }[];
}
let yard: Yard | null = null;
function yardOf(map: MapDef): Yard {
  if (yard?.map === map) return yard;
  const y: Yard = { map, owner: new Map(), parked: [] };
  for (const o of map.objects) {
    const car = isVehicleId(o.asset);
    if (!car && !(o.asset in LIGHT)) continue;
    const at = rectCenter(o.rect);
    cellsOf(o, (x, z) => y.owner.set(cellIndex(map, x, z), o));
    if (!car) continue;
    const s = shapeOf(o.asset as VehicleId), h = turnOf(o), { mass } = VEHICLES[o.asset as VehicleId];
    y.parked.push({ object: o, at, reach: s.l / 2, discs: s.offsets.map((k) => ({ x: at.x + Math.sin(h) * k, z: at.z + Math.cos(h) * k, r: s.r, vx: 0, vz: 0, soft: false, id: 0, mass, ref: o })) });
  }
  return (yard = y);
}

/** `yardOf`, avant de jouer. */
export const warmYard = (map: MapDef): void => { yardOf(map); };

/** Le monde vu par `stepCar` autour de cette voiture. `heavier` : ne garde que les voitures au moins aussi lourdes que ça, en tonnes. */
export function worldAround(ctx: SimContext, v: Vehicle, heavier = 0): CarWorld {
  const { state, map } = ctx, { traffic } = state, y = yardOf(map), shape = v.goal ? autoShape(v.model) : driveShape(v.model), reach = shape.l / 2 + 2.5;
  const movers: Mover[] = [], still: Vehicle[] = [];
  for (const o of traffic.vehicles) {
    const towed = vm(o).remorque;
    if (o === v || (towed !== undefined && towed !== PUSHED) || apart(o.pos, v.pos)) continue;
    const s = shapeOf(o.model), far = reach + s.l / 2;
    if (Math.abs(o.pos.x - v.pos.x) > far || Math.abs(o.pos.z - v.pos.z) > far) continue;
    if (isParked(o)) still.push(o);
    const { mass } = specOf(o);
    if (mass < heavier) continue;
    const sin = Math.sin(o.heading), cos = Math.cos(o.heading), { x, z } = velocityOf(o);
    for (const k of s.offsets) movers.push({ x: o.pos.x + sin * k, z: o.pos.z + cos * k, r: s.r, vx: x, vz: z, soft: false, id: o.id, mass, ref: o, level: o.pos.level });
  }
  for (const p of y.parked) {
    const far = reach + p.reach;
    if (Math.abs(p.at.x - v.pos.x) > far || Math.abs(p.at.z - v.pos.z) > far || p.discs[0].mass < heavier || traffic.takenObjects.includes(p.object.id)) continue;
    for (const d of p.discs) movers.push({ ...d });
  }
  // Une case pleine à cause d'une voiture arrêtée ou d'un objet léger n'est pas un mur.
  const wall = (c: SimContext, cx: number, cz: number, of?: MapObject): boolean => {
    if (!solid(c, cx, cz)) return false;
    // Un mur en biais se juge sur lui-même : un objet léger posé sur son milieu ne l'efface pas.
    if (of) return !isVehicleId(of.asset) && !(of.asset in LIGHT);
    const o = y.owner.get(cellIndex(map, cx, cz));
    if (o && !traffic.takenObjects.includes(o.id)) return false;
    return !((o || cellAt(map, cx, cz) === 'libre') && still.some((s) => bodyDistance(s, { x: cx + 0.5, z: cz + 0.5 }) === 0));
  };
  return {
    wet: weatherMult(state, 'gripMult'), movers,
    onRoad: (x, z) => !!v.pos.level || groundAt(map, x, z) === 'route',
    touch: (p) => { p.level = v.pos.level; return touch(ctx, p, shape, movers, wall); },
  };
}

export const bodyOf = (v: Vehicle): CarBody => ({ x: v.pos.x, z: v.pos.z, h: v.heading, speed: v.speed, slip: v.slip ?? 0, spin: v.spin ?? 0, hold: v.hold ?? 0, steer: v.steer });
export function setBody(v: Vehicle, b: CarBody): void {
  v.pos.x = b.x; v.pos.z = b.z; v.heading = b.h;
  v.speed = b.speed; v.slip = b.slip; v.spin = b.spin; v.hold = b.hold; v.steer = b.steer;
}

// --- Chocs ----------------------------------------------------------------------------------

/** Bruit, dégâts, et élan donné à ce qui a été touché. */
export function deal(ctx: SimContext, v: Vehicle, hits: readonly CarHit[]): void {
  const m = vm(v), { now } = ctx.state.time;
  for (const hit of hits) {
    const given = Math.hypot(hit.gx, hit.gz), moves = hit.ref !== null && leans(ctx, v, hit.ref, given);
    let other: Vehicle | null = null;
    if (hit.ref) other = 'asset' in hit.ref ? (moves ? wake(ctx, hit.ref as MapObject) : null) : (hit.ref as Vehicle);
    if (hit.speed > LOUD && now >= (m.choc ?? 0)) {
      m.choc = now + AGAIN;
      crash(ctx, v, hit.speed, hit.lost, other, given);
    }
    if (other && moves) shoveCar(ctx, other, hit);
  }
}
/** Une voiture à peine effleurée ne bouge pas ; appuyer dessus finit par la pousser. */
function leans(ctx: SimContext, v: Vehicle, ref: object, given: number): boolean {
  const m = vm(v), { now } = ctx.state.time, key = String((ref as { id: number | string }).id);
  if (m.appui !== key || now - (m.appuiA ?? 0) > LEAN) { m.appui = key; m.appuiV = 0; }
  m.appuiA = now;
  m.appuiV = Math.min(K.pushFrom, m.appuiV! + given);
  return m.appuiV >= K.pushFrom;
}

/** Une voiture reçoit un choc : garée, elle glisse ; dans la circulation, elle quitte sa voie ; conduite, elle dérape. */
function shoveCar(ctx: SimContext, o: Vehicle, hit: CarHit): void {
  // C'est lui qui pousse : ce qu'il touche ne l'écarte pas de sa voie.
  if ((vm(o).bouscule ?? 0) > ctx.state.time.now) return;
  const m = vm(o), { l } = shapeOf(o.model), before = velocityOf(o), sin = Math.sin(o.heading), cos = Math.cos(o.heading);
  const x = before.x + hit.gx, z = before.z + hit.gz;
  o.speed = x * sin + z * cos;
  o.slip = x * cos - z * sin;
  // Touchée loin du milieu, elle tourne.
  const lever = (hit.z - o.pos.z) * hit.gx - (hit.x - o.pos.x) * hit.gz;
  o.spin = clamp((o.spin ?? 0) + (lever * 6) / (l * l), -3, 3);
  if (driverOf(ctx, o) && o.mode === 'conduit') { o.hold = Math.max(o.hold ?? 0, K.looseGrip); return; }
  m.heurt = ctx.state.time.now;
  if (isParked(o)) {
    if (!isPushed(o)) { m.remorque = PUSHED; ctx.state.traffic.gridVersion++; }
    return;
  }
  if (o.mode !== 'circule' && o.mode !== 'fuite') return;
  if (o.lane) {
    const { lanes } = ctx.map.roads, here = lanes[o.lane.id];
    m.rejoint = here.junction === null ? here.id : o.route.find((id) => lanes[id].junction === null);
  }
  o.lane = null;
  o.route = [];
  delete m.manoeuvre; delete m.arc; delete m.fait; delete m.accord; delete m.ligne; delete m.depuis; delete m.depasse; delete m.ecart; delete m.ecartVoulu; delete m.range; delete m.vise;
}

/** Une voiture laissée par un passant : elle se pousse. Celles du joueur, des gangs et de la police barrent la route pour de vrai. */
export const isLeft = (o: Vehicle): boolean => isParked(o) && o.role === 'ambiant' && o.seats.every((id) => id === null) && vm(o).achetee === undefined && (o.burnLeft ?? null) === null;
/** Allure donnée à la voiture poussée, en plus de celle de qui pousse, et part de côté : elle finit contre le trottoir. */
const PLOW = { faster: 0.4, aside: 0.6, near: 0.15, deep: 0.35 };
/** Un véhicule sur sa voie pousse devant lui les voitures abandonnées. Vrai s'il est calé : rien ne bouge plus. */
export function plow(ctx: SimContext, v: Vehicle): boolean {
  const s = shapeOf(v.model), sin = Math.sin(v.heading), cos = Math.cos(v.heading), { now } = ctx.state.time;
  let stuck = false;
  for (const o of ctx.state.traffic.vehicles) {
    if (o === v || !isLeft(o) || apart(o.pos, v.pos)) continue;
    const t = shapeOf(o.model), far = (s.l + t.l) / 2 + 1, dx = o.pos.x - v.pos.x, dz = o.pos.z - v.pos.z;
    if (Math.abs(dx) > far || Math.abs(dz) > far || dx * sin + dz * cos < 0) continue;
    let deep = -Infinity;
    for (const a of s.offsets) for (const b of t.offsets) {
      deep = Math.max(deep, s.r + t.r - Math.hypot(dx + Math.sin(o.heading) * b - sin * a, dz + Math.cos(o.heading) * b - cos * a));
    }
    if (deep < -PLOW.near) continue;
    if (deep > PLOW.deep) stuck = true;
    // Du côté où elle dépasse déjà, sinon à droite.
    const side = dx * cos - dz * sin > 0.2 ? 1 : -1, pace = v.speed + PLOW.faster, m = vm(o);
    const x = (sin + cos * side * PLOW.aside) * pace, z = (cos - sin * side * PLOW.aside) * pace;
    o.speed = x * Math.sin(o.heading) + z * Math.cos(o.heading);
    o.slip = x * Math.cos(o.heading) - z * Math.sin(o.heading);
    m.heurt = now;
    if (!isPushed(o)) { m.remorque = PUSHED; ctx.state.traffic.gridVersion++; }
  }
  return stuck;
}

/** Un pas d'une voiture poussée. Vrai tant qu'elle bouge. */
export function slide(ctx: SimContext, v: Vehicle): boolean {
  const m = vm(v), { now } = ctx.state.time, b = bodyOf(v), leaned = now - (m.heurt ?? 0) < 0.15 && Math.hypot(b.speed, b.slip) < 3, world = worldAround(ctx, v);
  const hits = slideCar(b, (leaned ? K.leanDrag : K.slideDrag) * world.wet, specOf(v).mass, driveShape(v.model), world, ctx.dt);
  setBody(v, b);
  v.braking = !isParked(v);
  deal(ctx, v, hits);
  if (Math.hypot(b.speed, b.slip) > SLOW || Math.abs(b.spin) > 0.15 || now - (m.heurt ?? 0) < REST) return true;
  if (isParked(v)) {
    still(v);
    ctx.state.traffic.gridVersion++;
    freeUnder(ctx, v);
  } else v.speed = v.slip = v.spin = v.hold = 0;
  return false;
}

// --- Objets légers --------------------------------------------------------------------------

/** Clôture, borne, poubelle : elles volent, la voiture perd un peu d'élan selon leur poids. */
export function knock(ctx: SimContext, v: Vehicle): void {
  const vel = velocityOf(v), pace = Math.hypot(vel.x, vel.z);
  if (pace < 0.5) return;
  const { state, map } = ctx, { traffic } = state, { owner } = yardOf(map), shape = driveShape(v.model), sin = Math.sin(v.heading), cos = Math.cos(v.heading);
  let last: MapObject | null = null;
  for (const k of shape.offsets) {
    const x = v.pos.x + sin * k, z = v.pos.z + cos * k, x1 = Math.floor(x + shape.r), z1 = Math.floor(z + shape.r);
    for (let cz = Math.floor(z - shape.r); cz <= z1; cz++) for (let cx = Math.floor(x - shape.r); cx <= x1; cx++) {
      const o = owner.get(cellIndex(map, cx, cz));
      if (!o || o === last || !(o.asset in LIGHT)) continue;
      const [w, , l] = ASSETS[o.asset].size, at = rectCenter(o.rect), turned = o.rot % 2 === 1, hw = (turned ? l : w) / 2, hl = (turned ? w : l) / 2, p = untilt(o, { x, z });
      if (Math.hypot(Math.max(0, Math.abs(p.x - at.x) - hw), Math.max(0, Math.abs(p.z - at.z) - hl)) >= shape.r || traffic.takenObjects.includes(o.id)) continue;
      last = o;
      const mass = LIGHT[o.asset], side = (at.x - v.pos.x) * vel.z - (at.z - v.pos.z) * vel.x;
      const line = { id: o.id, at, dir: Math.atan2(vel.x, vel.z) + clamp(side / pace, -1, 1) * 0.5, speed: pace, time: state.time.now };
      traffic.takenObjects.push(o.id);
      (traffic.knocked ??= []).push(line);
      ctx.emit({ type: 'object_knocked', objectId: o.id, modelId: o.asset, at: { ...at }, dir: line.dir, speed: pace });
      const left = 1 - mass / (mass + specOf(v).mass);
      v.speed *= left;
      v.slip = (v.slip ?? 0) * left;
    }
  }
}
