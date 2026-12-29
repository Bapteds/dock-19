/**
 * D'où partent les secours : la base de leur moitié de ville (`world.nearestBase`), et le chemin par les vraies rues.
 * Les chemins depuis une base sont cherchés une fois pour toute la carte ; ensuite on ne fait que les relire. Rien n'est sauvegardé.
 */
import { admits, launch, liftOn, stopsNear, unseen, watchDistance, type Stop } from '../traffic/calls';
import { pointAt, roomAt } from '../traffic/flow';
import { shapeOf } from '../traffic/common';
import { rectCenter } from '../query';
import type { EmergencyKind, EntityId, GateDef, Lane, MapDef, MissionState, SimContext, Unit, Vec2, VehicleId } from '../types';
import { basesOf, nearestBase, timeFrom, type BaseKind } from '../world';
import { freeSpot } from '../world/geometry';

/** Quelle base sert à quel secours. Lu aussi par `audio/sirens.ts`. */
export const HOME: Record<EmergencyKind, BaseKind> = {
  ambulance: 'hopital', police: 'commissariat', inspecteur: 'commissariat', technique: 'commissariat', pompiers: 'caserne', depanneuse: 'garage',
};
/** Un croisement coûte ce temps de plus, comme dans `traffic/calls.ts`. En secondes. */
const CROSS = 1.5;
/** Durée vraie d'un trajet pour une seconde de calcul, avec la circulation : sirène, puis sans. Mesuré sur les neuf quartiers. */
const PACE = { loud: 0.85, calm: 1.2 };
/** La même chose pour une seconde de `nearestBase`, qui compte déjà les feux et la circulation. */
const ROAD = { loud: 1, calm: 1.3 };
/** Il apparaît entre ces deux distances du joueur, hors de vue. Plus loin, seule l'heure compte. En mètres. */
const NEAREST = 45, FARTHEST = 200;
/** Écart entre deux places regardées le long du trajet, en mètres. */
const STEP = 6;

/** Secondes de la base au début de chaque voie, et par où. */
interface Field { gate: GateDef; time: Float64Array; prev: Int32Array }
const known = new WeakMap<MapDef, Map<string, Field>>();

function fieldOf(ctx: SimContext, gate: GateDef, model: VehicleId): Field {
  let list = known.get(ctx.map);
  if (!list) known.set(ctx.map, (list = new Map()));
  const key = `${gate.id}|${shapeOf(model).w}`, old = list.get(key);
  if (old) return old;
  const { lanes } = ctx.map.roads, time = new Float64Array(lanes.length).fill(Infinity), prev = new Int32Array(lanes.length).fill(-1), start = lanes[gate.lane];
  // Rangées par seconde entière : pas besoin d'un tas pour une recherche faite une fois.
  const rows: number[][] = [];
  const reach = (id: number, t: number, by: number) => {
    if (t >= time[id] || (id !== start.id && !admits(ctx, lanes[id], model))) return;
    time[id] = t;
    prev[id] = by;
    (rows[Math.floor(t)] ??= []).push(id);
  };
  for (const id of start.next) reach(id, (start.length - gate.at) / start.speed, start.id);
  for (let s = 0; s < rows.length; s++) {
    const row = rows[s];
    if (row) for (let i = 0; i < row.length; i++) {
      const l = lanes[row[i]], t = time[l.id];
      if (Math.floor(t) !== s) continue;
      for (const id of l.next) reach(id, t + l.length / l.speed + (l.junction !== null ? CROSS : 0), l.id);
    }
  }
  const field = { gate, time, prev };
  list.set(key, field);
  return field;
}
/** Ce qui reste à chercher d'avance sur cette carte. */
const ahead = new WeakMap<MapDef, ((ctx: SimContext) => void)[]>();
/** Un chemin de base par appel, dans les premières secondes de la partie : le premier accident n'a plus rien à chercher. */
export function prepareBases(ctx: SimContext, models: Record<EmergencyKind, VehicleId>): void {
  const { map } = ctx;
  let list = ahead.get(map);
  if (!list) {
    list = basesOf(map.roads).flatMap((base) => [() => { timeFrom(map, base, base.pos); }, ...(Object.keys(HOME) as EmergencyKind[]).filter((k) => HOME[k] === base.gate.kind).map((k) => (now: SimContext) => { fieldOf(now, base.gate, models[k]); })]);
    ahead.set(map, list);
  }
  list.pop()?.(ctx);
}
/** Secondes de la base jusqu'à ce point de cette voie. */
function timeAt({ gate, time }: Field, lane: Lane, at: number): number {
  return Math.min(time[lane.id] + at / lane.speed, lane.id === gate.lane && at > gate.at + STEP ? (at - gate.at) / lane.speed : Infinity);
}
const paceOf = (siren: boolean): number => (siren ? PACE.loud : PACE.calm);

/** Secondes de route depuis la base la plus proche par les rues, circulation comprise. Infinity : aucune rue n'y mène. */
export const driveTime = ({ map }: SimContext, kind: EmergencyKind, pos: Vec2, siren: boolean): number => (nearestBase(map, HOME[kind], pos)?.seconds ?? Infinity) * ROAD[siren ? 'loud' : 'calm'];

/** Lit d'avance ce que `comeFromBase` demandera : d'abord la place des gens, puis celles le long des rues. Rien ne change. */
export function lookAhead(ctx: SimContext, model: VehicleId, to: Vec2, step: number): void {
  if (step === 0) freeSpot(ctx.state, ctx.map, to, rectCenter(ctx.map.hideout.entrance));
  else stopsNear(ctx, model, to, null);
}

export interface Departure { kind: EmergencyKind; model: VehicleId; to: Vec2; siren: boolean; /** Secondes d'ici l'heure prévue devant la porte. */ left: number; /** Heures où il est avancé hors de vue, puis s'arrête où il est (`time.now`). */ late: number; last: number }
/**
 * Le véhicule sur son trajet depuis la base, là où il en est. `wait` : il est encore loin, seule l'heure compte pendant ce temps. null : aucune place hors de vue.
 * `crew` crée l'équipage, une fois la place trouvée ; vide, rien ne part.
 */
export function comeFromBase(ctx: SimContext, m: MissionState, d: Departure, crew: (from: Vec2) => Unit[]): EntityId | { wait: number } | null {
  const { lanes } = ctx.map.roads, { l } = shapeOf(d.model), base = nearestBase(ctx.map, HOME[d.kind], d.to);
  if (!base) return null;
  const field = fieldOf(ctx, base.gate, d.model), pace = paceOf(d.siren);
  let stop: Stop | null = null, time = 0, least = Infinity;
  for (const s of stopsNear(ctx, d.model, d.to, null)) {
    const t = timeAt(field, lanes[s.lane], s.at);
    if (t + s.cost < least) { stop = s; time = t; least = t + s.cost; }
  }
  if (!stop) return null;
  const path = [stop.lane];
  // La même voie que la base, plus loin devant : il n'en sort pas.
  if (!(stop.lane === field.gate.lane && time < field.time[stop.lane])) for (let id = field.prev[stop.lane]; id >= 0; id = field.prev[id]) { path.unshift(id); if (id === field.gate.lane) break; }
  // En remontant depuis l'arrivée, tant qu'on reste dans les environs du joueur.
  const spots: { i: number; at: number; left: number; pos: Vec2 }[] = [];
  for (let i = path.length - 1, inside = true; i >= 0 && inside; i--) {
    const lane = lanes[path[i]], from = i === 0 && lane.id === field.gate.lane ? field.gate.at : l + 0.5, to = i === path.length - 1 ? stop.at - STEP : lane.length - 3;
    for (let at = to; at >= from; at -= STEP) {
      const pos = liftOn(ctx.map, lane, pointAt(lane, at - l / 2)), gap = watchDistance(m, pos);
      if (gap > FARTHEST) { inside = false; break; }
      if (lane.junction !== null || gap < NEAREST) continue;
      if (!unseen(ctx, m, pos) || !roomAt(ctx, m, d.model, pos, 1.5)) continue;
      spots.push({ i, at, left: (time - (i === 0 && lane.id === field.gate.lane ? (at - field.gate.at) / lane.speed : field.time[lane.id] + at / lane.speed)) * pace, pos });
    }
  }
  if (!spots.length) return null;
  // De la plus proche de l'arrivée à la plus lointaine : il part de la plus lointaine d'où il est à l'heure.
  const far = spots[spots.length - 1], best = spots.filter((s) => s.left <= d.left).pop() ?? spots[0];
  if (far.left < d.left) return { wait: d.left - far.left };
  const units = crew(best.pos);
  if (!units.length) return null;
  const { i, at } = best;
  return launch(ctx, m, { model: d.model, role: 'secours', to: d.to, from: null, siren: d.siren, unitIds: units.map((u) => u.id) }, { lane: lanes[path[i]], at }, { lanes: path.slice(i + 1), stop, cost: best.left }, { limite: d.late, butoir: d.last });
}
