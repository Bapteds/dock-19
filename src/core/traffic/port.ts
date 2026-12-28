/**
 * V5. Les camions du port de commerce. Aux heures d'ouverture, quand l'équipe est dans le quartier, l'un arrive par les rues, attend que la
 * barrière se lève, entre, stationne sur le quai, puis ressort. Un seul à la fois derrière la barrière, jamais deux en même temps.
 *
 * Il suit les voies comme un véhicule appelé (`calls.ts`). `memo.port` dit où il en est :
 * `vient` -> `entre` -> `quai` -> `sort` -> plus rien, il repart comme les autres. Volé, il change de rôle et n'est plus un camion du port.
 */
import { VEHICLES } from '../../data';
import { distance, isUpstairs } from '../query';
import { createRng, seedRng } from '../rng';
import type { EntityId, GameState, Lane, MapDef, MissionState, SimContext, Vec2, Vehicle, VehicleId } from '../types';
import { isVenueOpen, lanesAround } from '../world';
import { makeVehicle, park } from './boarding';
import { leaveTown, sendVehicle, unseen, watchDistance, type Stop } from './calls';
import { bodyDistance, discsAround, isCalled, shapeOf, toLocal, vm, type Disc } from './common';
import { startManoeuvre } from './drive';
import { gone, headingAt, onRails, pointAt, project, roomAt } from './flow';
import { gateCenter, gateOf, isGateUp, moveGate } from './gate';
import { manoeuvre, type Target } from './plan';

const VENUE = 'fonderies_capitainerie', MODEL: VehicleId = 'camion';
// Réglages de structure, sans clé dans `src/data`.
/** Équipe à moins de tant de mètres : le port travaille. Au-delà de `far`, hors de vue, tout est rangé. */
const NEAR = 120, FAR = 190;
/** Il attend le nez à tant de mètres du milieu de la barrière, compté sur sa voie : la place de tourner. */
const BEFORE = 14;
/** Le quai commence là, derrière la barrière ; décalage vers sa gauche, loin des conteneurs. */
const INSIDE = 6.5, ASIDE = 0.7;
/** Elle se lève quand il est à cette distance de son arrêt. */
const HAIL = 24;
/** Secondes sur le quai, et entre deux camions : au moins, puis en plus au plus. */
const STAY = { min: 35, more: 50 }, BETWEEN = { min: 30, more: 60 };
/** Pas de camion envoyé : nouvel essai après ce temps. */
const AGAIN = 10;
/** Bloqué devant l'entrée depuis ce temps : il renonce et reprend la route. */
const GIVE_UP = 12;
/** Entre deux tracés de manœuvre. */
const RETRY = 1.5;
/** Pour sortir, personne sur sa voie de `back` mètres avant à `front` mètres après l'endroit où il recule, plus ce que l'autre roule en `ahead` secondes. */
const CLEAR = { back: 22, front: 8, ahead: 3 };
/** Voiture de derrière la barrière, à cette distance : le gardien lui ouvre. */
const LET_OUT = 10;

export type PortStage = 'vient' | 'entre' | 'quai' | 'sort';

interface Port { gate: Vec2; lane: Lane; /** Arrêt, et milieu de l'entrée, sur la voie. */ stop: number; mouth: number; /** Vers l'intérieur. */ heading: number; yard: Vec2 }
const ports = new WeakMap<MapDef, Port | null>();
function portOf(map: MapDef): Port | null {
  let port = ports.get(map);
  if (port !== undefined) return port;
  port = null;
  const barrier = gateOf(map);
  if (barrier && map.venues?.some((v) => v.id === VENUE)) {
    const gate = gateCenter(barrier);
    // La voie qui longe l'entrée, du bon côté de la rue.
    const [best] = lanesAround(map, gate, 12).filter((l) => l.junction === null && l.heavy).map((lane) => ({ lane, q: project(lane, gate) })).sort((a, b) => a.q.gap - b.q.gap);
    if (best && best.q.at > BEFORE + shapeOf(MODEL).l) {
      const p = pointAt(best.lane, best.q.at), heading = Math.atan2(gate.x - p.x, gate.z - p.z), sin = Math.sin(heading), cos = Math.cos(heading);
      port = { gate, lane: best.lane, stop: best.q.at - BEFORE, mouth: best.q.at, heading, yard: { x: gate.x + sin * INSIDE + cos * ASIDE, z: gate.z + cos * INSIDE - sin * ASIDE } };
    }
  }
  ports.set(map, port);
  return port;
}
const stageOf = (v: Vehicle): PortStage | undefined => (isCalled(v) && (v.mode === 'circule' || v.mode === 'gare') ? vm(v).port : undefined);

/** Tirage à part : le hasard de la ville ne bouge pas parce qu'un camion passe. */
const draw = ({ time }: GameState, salt: number): number => { const dice = seedRng(Math.floor(time.now * 20) * 31 + salt); return createRng(() => dice).next(); };
const quiet = (ctx: SimContext): SimContext => { const dice = seedRng(Math.floor(ctx.state.time.now * 20) * 31 + 7); return { ...ctx, rng: createRng(() => dice) }; };

/** Un pas, avant la circulation. */
export function stepPort(ctx: SimContext, m: MissionState): void {
  const port = portOf(ctx.map);
  if (!port) return;
  const { state } = ctx, { memo, vehicles } = state.traffic, { now, tick } = state.time, far = watchDistance(m, port.gate);
  if (far > FAR && memo.portA === undefined) return;
  const trucks = vehicles.filter((v) => stageOf(v) !== undefined), open = isVenueOpen(state, VENUE);
  for (const v of trucks) {
    const mem = vm(v);
    if (far > FAR && unseen(ctx, m, v.pos)) { gone(ctx, m, v); continue; }
    if (mem.port === 'quai' && (now >= mem.departA! || !open)) mem.port = 'sort';
    if (mem.port === 'sort') {
      // Revenu sur la rue : il s'en va comme tout véhicule appelé.
      if (onRails(v)) { delete mem.port; mem.appel = 'repart'; mem.departA = now; leaveTown(ctx, v); rest(ctx); }
      else if (mem.manoeuvre === undefined && now >= (mem.prochainPlan ?? 0)) backOut(ctx, port, v);
    } else if (mem.port === 'entre' && mem.manoeuvre === undefined && now >= (mem.prochainPlan ?? 0)) turnIn(ctx, port, v);
  }
  if (far > FAR) { if (!vehicles.some((v) => stageOf(v) !== undefined)) { delete memo.portA; moveGate(state, false); } return; }
  if (tick % 5 === 0) guard(ctx, port, trucks);
  if (!open || far > NEAR || trucks.length) return;
  const first = memo.portA === undefined;
  if (!first && now < Number(memo.portA)) return;
  memo.portA = now + AGAIN;
  if (!roomAt(ctx, m, MODEL, port.yard, 0.5)) return;
  // On arrive dans le quartier : une fois sur deux, il était déjà là.
  if (first && unseen(ctx, m, port.yard) && draw(ctx.state, 2) < 0.5) {
    const v = makeVehicle(quiet(ctx), MODEL, port.yard, port.heading, 'contrat', 'gare'), mem = vm(v);
    Object.assign(mem, { appel: 'sur_place', versX: port.gate.x, versZ: port.gate.z, port: 'quai' });
    vehicles.push(v);
    state.traffic.gridVersion++;
    stay(ctx, v);
    rest(ctx);
    return;
  }
  const sent = sendVehicle(quiet(ctx), m, { model: MODEL, role: 'contrat', to: { ...port.gate }, from: null, siren: false, unitIds: [] }, stopFor(port), { port: 'vient' });
  if (sent !== null) rest(ctx);
}
/** Le prochain n'arrive pas tout de suite. Compté de son envoi, puis de son départ. */
function rest({ state }: SimContext): void {
  state.traffic.memo.portA = state.time.now + BETWEEN.min + draw(state, 1) * BETWEEN.more;
}

const stopFor = ({ lane, stop }: Port): Stop[] => [{ lane: lane.id, at: stop, pull: 0, cost: 0 }];
/** L'arrêt d'un camion du port, pour les tracés de `calls`. null : ce n'en est pas un. */
export function portStops(ctx: SimContext, v: Vehicle): Stop[] | null {
  const port = vm(v).port === undefined ? null : portOf(ctx.map);
  return port && stopFor(port);
}
function stay(ctx: SimContext, v: Vehicle): void {
  const mem = vm(v), { now } = ctx.state.time;
  mem.arriveA = now;
  mem.departA = now + STAY.min + draw(ctx.state, 3) * STAY.more;
}

/** Appelé par `calls` quand il est au bout de ses voies ou de sa manœuvre, ou qu'il ne peut pas aller plus loin. */
export function portArrive(ctx: SimContext, v: Vehicle): void {
  const port = portOf(ctx.map), mem = vm(v), { now } = ctx.state.time;
  if (!port) { delete mem.port; return; }
  if (mem.port === 'vient') {
    const there = v.lane?.id === port.lane.id && Math.abs(v.lane.at - port.stop) < 3;
    if (there && now - (mem.arriveA ??= now) < GIVE_UP) {
      // Le bras monte encore, ou quelqu'un est dans le passage : il attend son tour, sur sa voie.
      if (isGateUp(ctx.state) && now >= (mem.prochainPlan ?? 0)) turnIn(ctx, port, v);
      return;
    }
    // Resté bloqué en chemin, ou refusé : il reprend la route.
    delete mem.port; delete mem.butoir; delete mem.limite;
    mem.appel = 'repart'; mem.departA = now;
    rest(ctx);
    if (v.lane) leaveTown(ctx, v);
    return;
  }
  // Au bout de sa manœuvre d'entrée, il coupe le moteur. Arrêté avant, il recommence.
  if (mem.port === 'entre' && distance(v.pos, port.yard) < 2) {
    park(ctx, v, 'gare');
    mem.port = 'quai'; mem.appel = 'sur_place';
    stay(ctx, v);
    return;
  }
  delete mem.manoeuvre;
  v.speed = 0;
  mem.prochainPlan = Math.max(mem.prochainPlan ?? 0, now + RETRY / 2);
}

/** Les gens autour, et les voitures : la manœuvre les évite. */
function around(ctx: SimContext, v: Vehicle): Disc[] {
  const list = discsAround(ctx, v, 18), add = (p: Vec2, id: EntityId) => { if (!p.level && distance(p, v.pos) < 18) list.push({ x: p.x, z: p.z, r: 0.35, vx: 0, vz: 0, soft: true, id }); };
  for (const u of ctx.state.mission?.units ?? []) if (u.vehicleId === null && !isUpstairs(u.pos) && u.life !== 'parti') add(u.pos, u.id);
  for (const w of ctx.state.crowd.walkers) add(w.pos, w.id);
  return list;
}
const inside = ({ yard, heading: h }: Port): Target[] => [-0.5, 0, 0.5].map((d) => ({ x: yard.x + Math.sin(h) * d, z: yard.z + Math.cos(h) * d, h }));
/** La manœuvre d'entrée, à blanc, derrière l'écran de chargement : voir `rehearse`. Barrière levée, dans une copie de l'état. */
export function rehearsePort(ctx: SimContext): void {
  const port = portOf(ctx.map), { state } = ctx;
  if (!port) return;
  const { lane, stop } = port, h = headingAt(lane, stop), nose = pointAt(lane, stop), half = shapeOf(MODEL).l / 2;
  const blank: SimContext = { ...ctx, state: { ...state, traffic: { ...state.traffic, memo: { barriere: 1, barriereA: -1e3 } } } };
  const truck = makeVehicle(blank, MODEL, { x: nose.x - Math.sin(h) * half, z: nose.z - Math.cos(h) * half }, h, 'contrat', 'conduit');
  for (let i = 0; i < 3; i++) manoeuvre(blank, truck, inside(port), 0.6, []);
}
function turnIn(ctx: SimContext, port: Port, v: Vehicle): void {
  const mem = vm(v);
  mem.prochainPlan = ctx.state.time.now + RETRY;
  const arcs = manoeuvre(ctx, v, inside(port), 0.6, around(ctx, v));
  if (!arcs) return;
  leaveLane(v);
  mem.port = 'entre';
  startManoeuvre(v, arcs);
}
/** En marche arrière jusque sur sa voie, quand elle est libre. */
function backOut(ctx: SimContext, { lane, mouth }: Port, v: Vehicle): void {
  const mem = vm(v), { traffic, time } = ctx.state, { l } = shapeOf(v.model);
  mem.prochainPlan = time.now + RETRY / 3;
  if (!isGateUp(ctx.state)) return;
  if (traffic.vehicles.some((o) => o !== v && o.lane?.id === lane.id && o.lane.at > mouth - CLEAR.back - o.speed * CLEAR.ahead && o.lane.at - shapeOf(o.model).l < mouth + CLEAR.front)) return;
  mem.prochainPlan = time.now + RETRY;
  const { mode } = v, targets: Target[] = [];
  for (let at = mouth - BEFORE; at < mouth + BEFORE; at += 1.5) if (at > l / 2 && at < lane.length - l / 2 - 1) targets.push({ ...pointAt(lane, at), h: headingAt(lane, at) });
  // Garé, il est dans la grille : il se gênerait lui-même.
  if (mode === 'gare') { v.mode = 'circule'; traffic.gridVersion++; }
  const arcs = manoeuvre(ctx, v, targets, 0.4, around(ctx, v));
  if (!arcs) { if (mode === 'gare') { v.mode = mode; traffic.gridVersion++; } return; }
  leaveLane(v);
  mem.rejoint = lane.id;
  startManoeuvre(v, arcs);
}
function leaveLane(v: Vehicle): void {
  const mem = vm(v);
  v.lane = null;
  v.route = [];
  v.speed = 0;
  delete mem.accord; delete mem.ligne; delete mem.depuis; delete mem.depasse; delete mem.double; delete mem.ecart; delete mem.ecartVoulu; delete mem.rejoint; delete mem.limite; delete mem.butoir;
}

/** Le gardien : il lève le bras pour qui entre ou sort, et ne le baisse sur personne. */
function guard(ctx: SimContext, port: Port, trucks: readonly Vehicle[]): void {
  const { state } = ctx, { l } = shapeOf(MODEL);
  const asked = trucks.some((v) => {
    const { port: stage } = vm(v);
    return stage === 'entre' || stage === 'sort' || (stage === 'vient' && v.lane?.id === port.lane.id && port.stop - v.lane.at < HAIL && v.lane.at - port.stop < l);
  });
  const barrier = gateOf(ctx.map)!, { rect } = barrier, reach = Math.max(rect.w, rect.d) / 2;
  /** Quelqu'un au volant, derrière la barrière, qui voudrait sortir. */
  const waits = (v: Vehicle) => v.mode === 'conduit' && distance(v.pos, port.gate) < LET_OUT + VEHICLES[v.model].turnRadius / 2 && toLocal({ pos: port.gate, heading: port.heading }, v.pos).along > 0;
  const under = (v: Vehicle) => distance(v.pos, port.gate) < reach + shapeOf(v.model).l && [-1, -0.5, 0, 0.5, 1].some((k) => bodyDistance(v, { x: port.gate.x + Math.cos(port.heading) * reach * k, z: port.gate.z - Math.sin(port.heading) * reach * k }) < 0.9);
  if (asked || state.traffic.vehicles.some(waits)) moveGate(state, true);
  else if (!state.traffic.vehicles.some(under)) moveGate(state, false);
}
