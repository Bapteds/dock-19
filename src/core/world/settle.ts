/**
 * Une partie enregistrée sur une ancienne carte : ce qui se retrouve dans un mur, dans l'eau, dans une voiture garée ou coupé du reste est posé
 * sur la place libre et accessible la plus proche, au bon niveau, et un véhicule dont la voie a changé en reprend une. Ce qui a disparu de la
 * ville ou a reculé avec un bâtiment est déjà réglé par `src/save`. Propriétaire : dev-sauvegarde.
 * Une fois par état, par `createSim`. Sans effet si tout est à sa place : l'état ne change pas d'un bit. Aucun tirage.
 */
import { VEHICLES } from '../../data';
import { angleDelta, cellAt, cellCenter, cellIndex, distance, groundAt, inMap, inRect, INSIDE, isUpstairs, toCell } from '../query';
import { bodyDistance, driveShape, isParked, plainTurn, shapeOf, SKIN, solid, touch, type Shape } from '../traffic/common';
import { clearDrive } from '../traffic/drive';
import { headingAt, joinLane, pointAt, project } from '../traffic/flow';
import type { GameState, HomeDef, MapDef, SimContext, Vec2, Vehicle } from '../types';
import { apart, levelAt, levelOn, settleLevel } from './deck';
import { parkedCars, shownCars } from './garages';
import { freeSpot, isWalkable } from './geometry';
import { homeById, inShell } from './home/flats';
import { lanesAround } from './lines/near';
import { ontoPlan, sheetOf } from './sheet';
import { windowFor } from './window';

const done = new WeakSet<GameState>();
/** `Walker.memo.m` : il rejoint une place, il l'occupe, il la quitte (`crowd/common.ts` : APPROCHE, PLACE, RETOUR). */
const AT_SPOT: ReadonlySet<number> = new Set([2, 3, 4]);
/** Mètres : recherche d'une place pour une carrosserie, son pas, écart toléré entre un pare-chocs et sa voie, et de quoi repartir. */
const REACH = 40, STEP = 0.5, OFF_LANE = 4, CLEAR = 6;
/** Jusqu'où aller chercher une place où elle peut aussi pivoter : le bout d'un ponton est à 20 m de la plage. */
const TURN_REACH = 25;
/** Sortir de la chaussée vaut bien ce détour. */
const OFF_ROAD = 12;
/** Mètres de champ libre devant qui est reposé, d'un côté au moins : une encoche entre deux façades en biais est libre et reliée, mais on n'y marche pas. */
const ROOM = 3;

/** Là où devrait être le nez : à `aside` mètres de l'axe quand elle double ou se range (`memo.ecart`). */
function besideLane(lane: Parameters<typeof pointAt>[0], at: number, aside: number): Vec2 {
  const on = pointAt(lane, at), way = headingAt(lane, at);
  return { x: on.x + Math.cos(way) * aside, z: on.z - Math.sin(way) * aside };
}

const reached = new WeakMap<MapDef, Uint8Array>();
/** Cases où l'on va à pied depuis la porte de la planque, sur la carte nue. Une fois par carte, au premier besoin. */
function onFoot(map: MapDef): Uint8Array {
  const known = reached.get(map);
  if (known) return known;
  const { width: w, depth: d, cells } = map, seen = new Uint8Array(w * d), queue = new Int32Array(w * d), door = map.hideout.homeZone;
  let head = 0, tail = 0;
  const visit = (i: number) => { if (!seen[i] && !cells[i]) { seen[i] = 1; queue[tail++] = i; } };
  for (let z = door.cz; z < door.cz + door.d; z++) for (let x = door.cx; x < door.cx + door.w; x++) visit(cellIndex(map, x, z));
  while (head < tail) {
    const i = queue[head++], x = i % w;
    if (x + 1 < w) visit(i + 1);
    if (x > 0) visit(i - 1);
    if (i + w < w * d) visit(i + w);
    if (i >= w) visit(i - w);
  }
  reached.set(map, seen);
  return seen;
}
export const isReached = (map: MapDef, p: Vec2): boolean => inMap(map, p.x, p.z) && onFoot(map)[cellIndex(map, Math.floor(p.x), Math.floor(p.z))] === 1;
/** Place à pied la plus proche de `p`, au sol, dans toute la carte et jamais dans l'eau. Hors de la chaussée s'il y en a une à peine plus loin. */
export function nearestOpen(map: MapDef, p: Vec2, accept: (x: number, z: number) => boolean = () => true): Vec2 {
  const seen = onFoot(map), px = Math.max(map.x0, Math.min(map.x0 + map.width - 1, Math.floor(p.x))), pz = Math.max(map.z0, Math.min(map.z0 + map.depth - 1, Math.floor(p.z)));
  let best: Vec2 | null = null, score = Infinity;
  for (let r = 0; r <= Math.max(map.width, map.depth) && r - 1 < score; r++) {
    for (let z = pz - r; z <= pz + r; z++) for (let x = px - r; x <= px + r; x += z === pz - r || z === pz + r ? 1 : 2 * r || 1) {
      if (x < map.x0 || z < map.z0 || x >= map.x0 + map.width || z >= map.z0 + map.depth || !seen[cellIndex(map, x, z)]) continue;
      const cost = Math.hypot(x + 0.5 - p.x, z + 0.5 - p.z) + (groundAt(map, x, z) === 'route' ? OFF_ROAD : 0);
      if (cost < score && accept(x, z)) { score = cost; best = { x: x + 0.5, z: z + 0.5 }; }
    }
  }
  return best ?? { x: p.x, z: p.z };
}

/** La partie vient d'être chargée : à appeler avant le premier pas. Rend le nombre de choses déplacées. */
export function settlePlaces(ctx: SimContext): number {
  const { state, map } = ctx, { mission, homes } = state;
  if (done.has(state)) return 0;
  done.add(state);
  let moved = 0;
  const units = mission?.units ?? [], lead = units.find((u) => u.manId === -1) ?? units.find((u) => u.faction === 'equipe'), sortie = mission?.sortie;
  /** La grille du moment ne couvre que cette fenêtre : la recentrer si le joueur en est sorti. Au milieu, elle ne change pas. */
  const follow = () => {
    if (!mission || !sortie || sortie.civic || !lead) return;
    const { cx, cz, w, d } = mission.area, { x, z } = lead.pos;
    if (x < cx + 1 || z < cz + 1 || x > cx + w - 1 || z > cz + d - 1) mission.area = windowFor(map, lead.pos, mission.area);
  };
  follow();
  for (const v of state.traffic.vehicles) {
    if (!settleVehicle(ctx, v)) continue;
    moved++;
    for (const u of units) if (u.vehicleId === v.id) { u.pos = { ...v.pos }; u.prevPos = { ...v.pos }; }
  }

  const home = homes.active?.enteredBy ? homeById(map, homes.active.homeId) : null;
  const inside = (p: Vec2, h: HomeDef) => inShell(map, h, p);
  /** À l'étage ouvert de cet immeuble-là. */
  const shown = sheetOf(state, map), onSheet = (p: Vec2) => shown !== null && p.level === INSIDE + shown.sheet.floor && inRect(ontoPlan(shown.tower, p), shown.tower.rect);
  const stuck = (p: Vec2) => !isWalkable(state, map, toCell(p));
  const lies = (p: Vec2, x: number, z: number) => !isUpstairs(p) && Math.floor(p.x) === x && Math.floor(p.z) === z;
  const crowded = (x: number, z: number) => state.npc.bodies.some((b) => b.homeId === null && b.vehicleId === null && lies(b.pos, x, z)) || units.some((u) => u.vehicleId === null && (u.life === 'actif' || u.life === 'a_terre') && lies(u.pos, x, z));
  // Une voiture qui roule n'est pas dans la grille.
  const under = (p: Vec2) => state.traffic.vehicles.some((v) => !apart(v.pos, p) && bodyDistance(v, p) < 0.4);
  const open = (x: number, z: number) => isWalkable(state, map, { cx: x, cz: z }) && !crowded(x, z) && !under({ x: x + 0.5, z: z + 0.5 });
  /** Libre mais coupé du reste de la ville : personne n'y va ni n'en sort. Une pièce fermée est normale, sauf pour l'équipe. */
  const severed = (p: Vec2, own = false) => !isUpstairs(p) && !sortie?.civic && !(home && inside(p, home)) && !isReached(map, p) && (own || groundAt(map, p.x, p.z) !== 'interieur');
  const AROUND = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  /** De biais aussi, sans couper un coin : un ponton ne suit pas la grille. */
  const roomy = (x: number, z: number) => AROUND.some(([dx, dz]) => {
    const walks = (cx: number, cz: number) => isWalkable(state, map, { cx, cz });
    for (let k = 1; k <= ROOM; k++) if (!walks(x + dx * k, z + dz * k) || (dx && dz && !(walks(x + dx * k, z + dz * (k - 1)) && walks(x + dx * (k - 1), z + dz * k)))) return false;
    return true;
  });
  /** Une caisse ne se pose pas devant les roues, ni dans un passage étroit : elle y enfermerait quelqu'un. */
  const clear = (x: number, z: number) => open(x, z) && AROUND.every(([dx, dz]) => isWalkable(state, map, { cx: x + dx, cz: z + dz })) && !state.traffic.vehicles.some((v) => bodyDistance(v, { x: x + 0.5, z: z + 0.5 }) < 4);
  const free = (p: Vec2, accept = open): Vec2 => {
    moved++;
    // Dedans, on reste dedans : à l'étage, dans un lieu public, dans la maison ouverte.
    if (isUpstairs(p) || sortie?.civic) return freeSpot(state, map, p, p);
    if (home && inside(p, home)) return freeSpot(state, map, p, home.doorOutside);
    return nearestOpen(map, p, (x, z) => accept(x, z) && roomy(x, z));
  };

  for (const u of [...units].sort((a, b) => Number(b === lead) - Number(a === lead))) {
    if (u.vehicleId !== null || u.life === 'parti') continue;
    // Resté à un étage fermé : il y sera encore. Un étage disparu est déjà réglé par `src/save`.
    if (isUpstairs(u.pos) && !onSheet(u.pos)) continue;
    if (!stuck(u.pos) && !severed(u.pos, u.faction === 'equipe')) continue;
    u.pos = free(u.pos);
    u.prevPos = { ...u.pos };
    u.path = [];
    if (u.ai && !isUpstairs(u.pos) && inMap(map, u.ai.home.x, u.ai.home.z) && cellAt(map, u.ai.home.x, u.ai.home.z) !== 'libre' && !(home && inside(u.ai.home, home))) u.ai.home = { ...u.pos };
  }
  for (const u of units) {
    const by = u.carriedBy === null ? null : units.find((o) => o.id === u.carriedBy);
    if (by && distance(by.pos, u.pos) > 3) { u.pos = { ...by.pos }; u.prevPos = { ...by.pos }; }
  }
  follow();
  for (const b of state.npc.bodies) {
    if (b.homeId !== null || b.vehicleId !== null || isUpstairs(b.pos) || (!stuck(b.pos) && !severed(b.pos))) continue;
    const own = units.find((u) => u.id === b.unitId);
    b.pos = own ? { ...own.pos } : free(b.pos);
  }
  for (const c of mission?.containers ?? []) {
    const p = cellCenter(c.cell), beside = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([x, z]) => {
      // Une poche fermée entre des voitures garées est libre, mais personne n'y va.
      const cx = c.cell.cx + x, cz = c.cell.cz + z;
      return isWalkable(state, map, { ...c.cell, cx, cz }) && (isReached(map, { x: cx, z: cz }) || groundAt(map, cx, cz) === 'interieur');
    });
    if (isUpstairs(p) || sortie?.civic || (home && inside(p, home)) || (c.kind === 'corps' ? !stuck(p) && !severed(p) : beside)) continue;
    const own = c.unitId === null ? null : units.find((u) => u.id === c.unitId);
    c.cell = toCell(own ? own.pos : free(p, clear));
    // La suivante doit voir celle-ci.
    mission!.memo.grille = Number(mission!.memo.grille ?? 0) + 1;
  }

  // Rendez-vous, secours, événements : leur lieu doit rester un lieu où aller. La carte nue suffit.
  const places: { pos?: Vec2 | null; from?: Vec2; to?: Vec2; dropoff?: Vec2 | null }[] = [...state.city.events, ...state.crime.calls, ...state.phone.deals, ...state.phone.incidents, ...state.phone.trips, ...state.contracts.list, ...state.contracts.list.flatMap((c) => c.target.routine.map(({ pos }) => ({ pos })))];
  for (const place of places) for (const key of ['pos', 'from', 'to', 'dropoff'] as const) {
    const p = place[key];
    if (!p || p.level || (inMap(map, p.x, p.z) && cellAt(map, p.x, p.z) === 'libre')) continue;
    Object.assign(p, nearestOpen(map, p));
    moved++;
  }
  for (const w of state.crowd.walkers) {
    // Assis sur un banc ou adossé : sa place n'est pas une case libre, et c'est normal. Il y va ou il s'en relève : pareil, tant qu'il est à un pas du trottoir.
    if (w.action !== 'marche' || !stuck(w.pos) || (AT_SPOT.has(Number(w.memo.m)) && AROUND.some(([dx, dz]) => !stuck({ x: w.pos.x + dx, z: w.pos.z + dz })))) continue;
    w.pos = free(w.pos);
    w.prevPos = { ...w.pos };
    w.to = null;
  }
  return moved;
}

function settleVehicle(ctx: SimContext, v: Vehicle): boolean {
  const { map, state } = ctx, { lanes } = map.roads, shape = shapeOf(v.model), others = state.traffic.vehicles.filter((o) => o !== v);
  // À l'arrêt, elle remplit elle-même des cases de la grille : les siennes ne la gênent pas.
  const was = { ...v, pos: { ...v.pos } }, parked = isParked(v);
  const wall = (c: SimContext, cx: number, cz: number) => solid(c, cx, cz)
    && !(parked && cellAt(map, cx, cz) === 'libre' && bodyDistance(was, { x: cx + 0.5, z: cz + 0.5 }) === 0);
  const fits = (p: Vec2, h: number, form: Shape) => touch(ctx, { x: p.x, z: p.z, h, level: p.level }, form, [], wall).depth <= SKIN;
  // Une voiture exposée ou rangée devant chez lui, apparue exactement sous la sienne : `wall` ne la voit pas, elle est dans ses propres cases.
  const laid = parked && !v.pos.level ? [...shownCars(state, map).map((c) => ({ model: c.model, at: c.at })), ...parkedCars(state, map).map((c) => ({ model: c.car.model, at: c.at }))].filter((c) => !c.at.pos.level) : [];
  const clearOf = (p: Vec2, h: number) => !laid.some((c) => distance(c.at.pos, p) < 12 && shapeOf(c.model).offsets.some((k) => shape.offsets.some((o) => (
    Math.hypot(p.x + Math.sin(h) * o - c.at.pos.x - Math.sin(c.at.heading) * k, p.z + Math.cos(h) * o - c.at.pos.z - Math.cos(c.at.heading) * k) < shape.r + shapeOf(c.model).r - 0.15))));
  /** Là où on la pose : sa forme dessinée et sa forme au volant, dont les coins dépassent. */
  const settles = (p: Vec2, h: number) => clearOf(p, h) && fits(p, h, shape) && fits(p, h, driveShape(v.model));
  const alone = (p: Vec2) => !others.some((o) => !apart(o.pos, p) && Math.hypot(o.pos.x - p.x, o.pos.z - p.z) < (shapeOf(o.model).l + shape.l) / 2);
  const inTown = (p: Vec2) => inMap(map, p.x - 1, p.z - 1) && inMap(map, p.x + 1, p.z + 1);
  const put = (p: Vec2, h: number) => {
    v.pos = { x: p.x, z: p.z, ...(p.level ? { level: p.level } : {}) };
    v.heading = v.prevHeading = h;
    settleLevel(map, v.pos);
    v.prevPos = { ...v.pos };
    v.speed = 0;
    v.slip = v.spin = v.hold = 0;
    clearDrive(v);
    if (parked) state.traffic.gridVersion++;
  };

  if (v.lane) {
    // Les voies sont numérotées à chaque version de la carte : la sienne n'est plus sous ses roues.
    const nose = { x: v.pos.x + (Math.sin(v.heading) * shape.l) / 2, z: v.pos.z + (Math.cos(v.heading) * shape.l) / 2 };
    const lane = lanes[v.lane.id];
    if (lane && v.lane.at <= lane.length + 0.5 && distance(nose, besideLane(lane, v.lane.at, Number(v.memo.ecart ?? 0))) < OFF_LANE && v.route.every((id, i) => lanes[i ? v.route[i - 1] : lane.id].next.includes(plainTurn(id)))) {
      // Posé sous le pont dont il suit la voie, ou sous sa rampe : il remonte sur le tablier, à la même place.
      const level = levelOn(map, lane, v.pos);
      if (!level || levelAt(map, v.pos, v.pos.level ?? 0)) return false;
      v.pos.level = v.prevPos.level = level;
      return true;
    }
    v.lane = null;
    v.route = [];
    const heavy = VEHICLES[v.model].heavy, up = (v.pos.level ?? 0) > 0;
    /** Appelée quelque part : l'arrêt prévu est à retracer, sa voie n'existe plus. « Déjà dépassé » le demande. */
    const joined = (l: (typeof lanes)[number]): boolean => {
      if (!joinLane(ctx, v, l)) return false;
      if (v.memo.appel !== undefined) { v.memo.voie = v.lane!.id; v.memo.halte = v.lane!.at - (v.memo.appel === 'route' ? 2 : 0); }
      return true;
    };
    for (const from of [nose, nearestOpen(map, nose)]) {
      const near = lanesAround(map, from, 60).filter((l) => l.junction === null && (!heavy || l.heavy)).map((l) => { const q = project(l, from); return { l, at: q.at, cost: q.gap + 3 * Math.abs(angleDelta(v.heading, headingAt(l, q.at))) + ((l.level === 1) === up ? 0 : 20) }; }).sort((a, b) => a.cost - b.cost);
      if (from === nose && fits(v.pos, v.heading, driveShape(v.model)) && near.some(({ l }) => (l.level === 1) === up && joined(l))) return true;
      // Là où il est, il ne peut pas rouler : sur la voie la plus proche, dans son sens, là où personne n'est.
      for (const { l, at } of near) for (const off of [0, 8, -8, 16, -16]) {
        const nosed = Math.max(shape.l + 0.5, Math.min(l.length - 1, at + off)), mid = pointAt(l, nosed - shape.l / 2), h = headingAt(l, nosed - shape.l / 2);
        if (l.length < shape.l + 2 || !inTown(mid)) continue;
        const p = { x: mid.x, z: mid.z, level: levelOn(map, l, mid) };
        if (!fits(p, h, driveShape(v.model)) || !alone(p)) continue;
        put(p, h);
        if (joined(l)) return true;
      }
    }
  }
  // La forme du volant, plus petite : garée au ras d'un mur, elle y reste.
  const crewed = v.role === 'equipe', cut = crewed && !v.pos.level && !isReached(map, v.pos) && !isReached(map, nearestOpen(map, v.pos, (x, z) => Math.hypot(x + 0.5 - v.pos.x, z + 0.5 - v.pos.z) < shape.l));
  if (inTown(v.pos) && !cut && clearOf(v.pos, v.heading) && fits(v.pos, v.heading, driveShape(v.model))) return false;
  const start = { x: v.pos.x, z: v.pos.z };
  /** De quoi repartir tout droit, en avant ou en arrière : sinon elle serait posée entre deux murs. */
  const leaves = (p: Vec2, h: number) => [1, -1].some((way) => [0.25, 0.5, 0.75, 1].every((t) => {
    const q = { x: p.x + Math.sin(h) * way * t * CLEAR, z: p.z + Math.cos(h) * way * t * CLEAR };
    return inTown(q) && fits(q, h, shape);
  }));
  /** De quoi pivoter sur place : un ponton ou un passage plus étroit qu'elle n'est longue la coincerait au premier coup de volant. */
  const turns = (p: Vec2) => [0, 1, 2, 3].every((k) => fits(p, (k * Math.PI) / 4, driveShape(v.model)));
  for (const [turning, roomy] of [[true, true], [false, true], [false, false]]) for (const from of [start, nearestOpen(map, start)]) for (let r = STEP; r <= (turning ? TURN_REACH : REACH); r += STEP) {
    const around = Math.ceil((2 * Math.PI * r) / STEP);
    for (const h of [v.heading, 0, Math.PI / 2]) for (let i = 0; i < around; i++) {
      const a = (2 * Math.PI * i) / around, p = { x: from.x + Math.sin(a) * r, z: from.z + Math.cos(a) * r };
      if (!inTown(p) || !isReached(map, p) || !settles(p, h) || !alone(p) || (roomy && !leaves(p, h)) || (turning && !turns(p))) continue;
      put(p, h);
      return true;
    }
  }
  return false;
}
