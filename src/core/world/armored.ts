/** Fourgon blindé : il traverse la ville, l'équipe l'arrête, le vide et s'éloigne. */
import { ACTIONS, MISSIONS, TRAFFIC } from '../../data';
import { distance, isActive, rectCenter, streetAt, unitById, vehicleById, nearestStreet } from '../query';
import { emptyVehicle, spawnVehicle } from '../traffic';
import type { GameEvent, LootContainer, MissionOutcome, MissionState, SimContext, Unit, Vec2, Vehicle } from '../types';
import { freeSpot } from './geometry';
import { addContainer, setObjective } from './missions';
import { removeUnits } from './population';
import { startAction } from './sortie';
import { crewSpot, isHidden, roomFor, spawnEnemy, squadList } from './spawn';
import { startsNear } from './lines/near';

/** Réglages de tracé, sans effet sur l'équilibrage : nouvel essai (s), demi-largeur de voie (m), arrêt (m/s). */
const RETRY = 15;
const HALF_LANE = 2;
/** Même chose pour une voiture en travers : son centre peut être de côté. */
const HALF_CAR = 3.6;
const STILL = 0.4;
/** Du centre du fourgon à la caisse posée derrière. */
const BEHIND = 4;

const team = (m: MissionState): Unit[] => m.units.filter((u) => u.faction === 'equipe' && isActive(u));
const crewOf = (m: MissionState, v: Vehicle): Unit[] => m.units.filter((u) => u.enemy === 'convoyeur' && u.vehicleId === v.id && isActive(u));
const nearest = (m: MissionState, p: Vec2) => team(m).reduce((gap, u) => Math.min(gap, distance(u.pos, p)), Infinity);
const isFunds = (c: LootContainer) => c.kind === 'caisse_fonds';

/** Le fourgon encore à prendre. */
export function truckOf(ctx: SimContext, mission: MissionState): Vehicle | null {
  return ctx.state.traffic.vehicles.find((v) => v.role === 'fourgon_blinde' && v.mode !== 'epave' && v.id !== mission.memo.fourgon_fini) ?? null;
}

const FROM = 260;
/** Il entre par le bord de la carte, ou vient d'une rue des environs, sur une voie de camion, hors de vue. */
function sendTruck(ctx: SimContext, mission: MissionState): void {
  const { state, map, rng } = ctx;
  const { jobs, time } = state;
  if (!jobs.armoredAt) jobs.armoredAt = time.now + ACTIONS.fourgon.firstDelay;
  if (time.now < jobs.armoredAt) return;
  jobs.armoredAt = time.now + RETRY;
  const squad = squadList(ACTIONS.fourgon.guards);
  if (roomFor(ctx, mission, squad.length, false) < squad.length) return;
  const me = mission.units.find((u) => u.faction === 'equipe')?.pos ?? map.hideout.vehicleSpawn.pos;
  for (const { lane, heading, pos } of rng.shuffle(startsNear(map, me, TRAFFIC.spawnMin, FROM, true))) {
    const b = lane.points[lane.points.length - 1];
    if (nearest(mission, pos) < TRAFFIC.spawnMin || !isHidden(ctx, mission, pos)) continue;
    const crew = squad.map((enemy) => spawnEnemy(ctx, mission, enemy, 'convoyeur', crewSpot(pos, heading), null, b));
    const truck = spawnVehicle(ctx, { model: 'fourgon_blinde', pos, heading, role: 'fourgon_blinde', mode: 'circule', crew });
    if (truck) jobs.armoredAt = time.now + ACTIONS.fourgon.cooldown;
    else removeUnits(mission, new Set(crew.map((u) => u.id)));
    return;
  }
}

/** Une voiture de l'équipe, ou deux hommes, devant lui. */
function isBlocked(ctx: SimContext, mission: MissionState, truck: Vehicle): boolean {
  if (Math.abs(truck.speed) > STILL) return false;
  const [sin, cos] = [Math.sin(truck.heading), Math.cos(truck.heading)];
  const ahead = (p: Vec2, half = HALF_LANE) => {
    const x = p.x - truck.pos.x, z = p.z - truck.pos.z;
    const front = x * sin + z * cos;
    return front > 0 && front <= ACTIONS.fourgon.stopDistance + BEHIND && Math.abs(x * cos - z * sin) <= half;
  };
  if (ctx.state.traffic.vehicles.some((v) => v.id !== truck.id && ahead(v.pos, HALF_CAR)
    && (v.role === 'equipe' || v.seats.some((id) => unitById(ctx.state, id)?.faction === 'equipe')))) return true;
  return team(mission).filter((u) => u.vehicleId === null && ahead(u.pos)).length >= 2;
}

function begin(ctx: SimContext, mission: MissionState, truck: Vehicle): void {
  startAction(ctx, mission, 'fourgon', nearestStreet(ctx.map, truck.pos), truck.pos);
  mission.sortie!.vehicleId = truck.id;
}

/** Chaque pas en ville, avant les objectifs. */
export function stepArmored(ctx: SimContext, mission: MissionState, events: readonly GameEvent[]): void {
  const truck = truckOf(ctx, mission);
  if (!truck) {
    if (mission.kind === 'sortie' && ctx.state.time.tick % 10 === 0) sendTruck(ctx, mission);
    return;
  }
  if (mission.kind !== 'sortie' && mission.kind !== 'fourgon') return;
  const { memo } = mission;
  const crew = crewOf(mission, truck);
  const blocked = memo.fourgon_vide !== truck.id && isBlocked(ctx, mission, truck);
  memo.fourgon_bloque = blocked ? Number(memo.fourgon_bloque ?? 0) + ctx.dt : 0;
  const stopped = Number(memo.fourgon_bloque) >= ACTIONS.fourgon.stopTime;
  if (mission.kind === 'sortie') {
    const mine = (id: number | null) => unitById(ctx.state, id)?.faction === 'equipe';
    const hit = events.some((e) => (e.type === 'vehicle_hit' && e.vehicleId === truck.id && mine(e.attackerId))
      || (e.type === 'unit_hit' && mine(e.attackerId) && crew.some((u) => u.id === e.unitId)));
    if (!stopped && !hit && !team(mission).some((u) => crew.some((c) => c.id === u.targetId))) return;
    begin(ctx, mission, truck);
  }
  // Arrêté, ou plus personne en état de conduire.
  if (memo.fourgon_vide !== truck.id && (stopped || !crew.length)) {
    memo.fourgon_vide = truck.id;
    emptyVehicle(ctx, truck);
    dropFunds(ctx, mission, truck, 0);
  }
}

/** Première caisse : les portes, longues à ouvrir. Les suivantes : ce qu'il y a derrière. */
function dropFunds(ctx: SimContext, mission: MissionState, truck: Vehicle, rank: number): void {
  const aside = rank === 0 ? 0 : rank % 2 ? 1.5 : -1.5;
  const [sin, cos] = [Math.sin(truck.heading), Math.cos(truck.heading)];
  const wanted = { x: truck.pos.x - sin * BEHIND + cos * aside, z: truck.pos.z - cos * BEHIND - sin * aside };
  const spot = freeSpot(ctx.state, ctx.map, wanted, rectCenter(ctx.map.hideout.entrance));
  addContainer(ctx, mission, 'caisse_fonds', { cx: Math.floor(spot.x), cz: Math.floor(spot.z) }, null, ACTIONS.fourgon.openTime);
}

/** Fouiller une caisse laissée derrière un fourgon abandonné reprend l'action. */
export function searchFunds(ctx: SimContext, mission: MissionState): void {
  const truck = truckOf(ctx, mission);
  if (mission.kind === 'sortie' && truck) begin(ctx, mission, truck);
}

export function stepFourgon(ctx: SimContext, mission: MissionState): void {
  const { memo } = mission;
  const truck = vehicleById(ctx.state, mission.sortie!.vehicleId);
  const stopped = memo.fourgon_vide === mission.sortie!.vehicleId;
  if (truck) Object.assign(memo, { fourgon_x: truck.pos.x, fourgon_z: truck.pos.z });
  setObjective(ctx, mission, 'bloquer_fourgon', stopped ? 1 : 0, 1, stopped);
  const { crates } = ACTIONS.fourgon;
  const boxes = mission.containers.filter(isFunds);
  const open = boxes.filter((c) => c.opened).length;
  if (truck && open > 0 && boxes.length < crates) for (let i = boxes.length; i < crates; i++) dropFunds(ctx, mission, truck, i);
  setObjective(ctx, mission, 'ouvrir_fourgon', Math.min(open, crates), crates, open >= crates);
  const men = team(mission);
  const away = men.filter((u) => distance(u.pos, place(mission)) > MISSIONS.sortie.actionRange).length;
  setObjective(ctx, mission, 'sortir', open >= crates ? away : 0, Math.max(1, men.length), open >= crates && men.length > 0 && away === men.length);
}

const place = (m: MissionState): Vec2 => ({ x: Number(m.memo.fourgon_x ?? m.memo.lieu_x), z: Number(m.memo.fourgon_z ?? m.memo.lieu_z) });

export function fourgonOver(ctx: SimContext, mission: MissionState): MissionOutcome | null {
  const truck = vehicleById(ctx.state, mission.sortie!.vehicleId);
  const stopped = mission.memo.fourgon_vide === mission.sortie!.vehicleId;
  // Sorti de la carte, ou brûlé avec l'argent.
  if (!stopped && (!truck || truck.mode === 'epave')) return 'repli';
  return nearest(mission, place(mission)) > MISSIONS.sortie.actionRange ? 'repli' : null;
}

export function endFourgon(_ctx: SimContext, mission: MissionState, outcome: MissionOutcome): void {
  if (outcome === 'victoire') mission.memo.fourgon_fini = mission.sortie!.vehicleId;
  delete mission.memo.fourgon_x;
  delete mission.memo.fourgon_z;
}
