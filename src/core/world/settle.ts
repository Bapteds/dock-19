/**
 * Une partie enregistrée sur une ancienne carte : ce qui se retrouve dans un mur, un conteneur ou une voiture garée est posé sur la
 * place libre la plus proche, et un véhicule dont la voie a changé en reprend une. Propriétaire : dev-monde.
 * Une fois par état, par `createSim`. Sans effet si tout est à sa place : l'état ne change pas d'un bit.
 */
import { cellAt, distance, inMap, isUpstairs, toCell } from '../query';
import { bodyDistance, driveShape, isParked, plainTurn, shapeOf, SKIN, solid, touch, type Shape } from '../traffic/common';
import { joinLane, pointAt, project } from '../traffic/flow';
import type { GameState, SimContext, Vec2, Vehicle } from '../types';
import { freeSpot, isWalkable } from './geometry';
import { lanesAround } from './lines/near';

const done = new WeakSet<GameState>();
/** Mètres : recherche d'une place pour une carrosserie, son pas, écart toléré entre un pare-chocs et sa voie. */
const REACH = 40, STEP = 0.5, OFF_LANE = 4;

/** La partie vient d'être chargée : à appeler avant le premier pas. Rend le nombre de choses déplacées. */
export function settlePlaces(ctx: SimContext): number {
  const { state, map } = ctx;
  if (done.has(state)) return 0;
  done.add(state);
  let moved = 0;
  const door = map.hideout.entrance, outside = { x: door.cx + door.w / 2, z: door.cz + door.d - 0.5 };
  const stuck = (p: Vec2) => !isWalkable(state, map, toCell(p));
  const free = (p: Vec2): Vec2 => { moved++; return freeSpot(state, map, p, isUpstairs(p) ? p : outside); };

  for (const v of state.traffic.vehicles) if (settleVehicle(ctx, v)) moved++;
  for (const u of state.mission?.units ?? []) {
    if (u.vehicleId !== null || !stuck(u.pos)) continue;
    u.pos = free(u.pos);
    u.prevPos = { ...u.pos };
    u.path = [];
  }
  for (const b of state.npc.bodies) if (b.homeId === null && b.vehicleId === null && stuck(b.pos)) b.pos = free(b.pos);
  for (const w of state.crowd.walkers) {
    if (!stuck(w.pos)) continue;
    w.pos = free(w.pos);
    w.prevPos = { ...w.pos };
    w.to = null;
  }
  return moved;
}

function settleVehicle(ctx: SimContext, v: Vehicle): boolean {
  const { lanes } = ctx.map.roads, shape = shapeOf(v.model);
  if (v.lane) {
    // Les voies sont numérotées à chaque version de la carte : la sienne n'est plus sous ses roues.
    const nose = { x: v.pos.x + (Math.sin(v.heading) * shape.l) / 2, z: v.pos.z + (Math.cos(v.heading) * shape.l) / 2 };
    const lane = lanes[v.lane.id];
    if (lane && v.lane.at <= lane.length + 0.5 && distance(nose, pointAt(lane, v.lane.at)) < OFF_LANE && v.route.every((id, i) => lanes[i ? v.route[i - 1] : lane.id].next.includes(plainTurn(id)))) return false;
    v.lane = null;
    v.route = [];
    const near = lanesAround(ctx.map, nose, 60).filter((l) => l.junction === null).map((l) => ({ l, gap: project(l, nose).gap })).sort((a, b) => a.gap - b.gap);
    if (near.some(({ l }) => joinLane(ctx, v, l))) return true;
  }
  const others = ctx.state.traffic.vehicles.filter((o) => o !== v);
  // À l'arrêt, elle remplit elle-même des cases de la grille : les siennes ne la gênent pas.
  const was = { ...v, pos: { ...v.pos } }, parked = isParked(v);
  const wall = (c: SimContext, cx: number, cz: number) => solid(c, cx, cz)
    && !(parked && cellAt(ctx.map, cx, cz) === 'libre' && bodyDistance(was, { x: cx + 0.5, z: cz + 0.5 }) === 0);
  const fits = (x: number, z: number, h: number, form: Shape) => touch(ctx, { x, z, h }, form, [], wall).depth <= SKIN;
  const open = (x: number, z: number, h: number) => fits(x, z, h, shape)
    && !others.some((o) => Math.hypot(o.pos.x - x, o.pos.z - z) < (shapeOf(o.model).l + shape.l) / 2);
  // La forme du volant, plus petite : garée au ras d'un mur, elle y reste.
  if (fits(v.pos.x, v.pos.z, v.heading, driveShape(v.model))) return false;
  for (let r = STEP; r <= REACH; r += STEP) {
    const turns = Math.ceil((2 * Math.PI * r) / STEP);
    for (const h of [v.heading, 0, Math.PI / 2]) for (let i = 0; i < turns; i++) {
      const a = (2 * Math.PI * i) / turns, x = v.pos.x + Math.sin(a) * r, z = v.pos.z + Math.cos(a) * r;
      if (!inMap(ctx.map, x - 1, z - 1) || !inMap(ctx.map, x + 1, z + 1) || !open(x, z, h)) continue;
      v.pos = { x, z };
      v.heading = h;
      v.prevPos = { x, z };
      v.prevHeading = h;
      v.speed = 0;
      v.goal = null;
      if (parked) ctx.state.traffic.gridVersion++;
      return true;
    }
  }
  return false;
}
