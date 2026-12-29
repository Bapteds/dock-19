/** Police en ville : qui compte comme patrouille, arrivées en voiture, barrages sur la chaussée. */
import { POLICE, TRAFFIC, VEHICLES } from '../../data';
import { blockRange } from '../ai/pursuit';
import { cellAt, distance, inRect, isActive, isUpstairs, rectCenter, unitById } from '../query';
import { carsBeyond, spawnVehicle } from '../traffic';
import type { CellRect, EnemyId, FloorTrip, Lane, MissionState, QuarterTurn, SimContext, Unit, Vec2, Vehicle } from '../types';
import { removeProps, removeUnits } from './population';
import { addProp, crewSpot, isHidden, roomFor, spawnEnemy } from './spawn';
import { isCountry } from './sector';
import { lanesAround, stepsOn, startsNear } from './lines/near';

/** Réglages de tracé : nouvel essai après un refus de la circulation (s), hommes par voiture, départs essayés par vague, pas de recherche d'un barrage et écart entre deux (m). */
const RETRY = 15;
const PER_CAR = 2, TRIES = 4;
/** `BLOCK_APART` : plus que d'une file à l'autre, donc jamais deux barrières de front. Il reste toujours une file libre. */
const BLOCK_STEP = 6, BLOCK_APART = 7;

/** Ni un convoyeur, ni un policier venu pour un gang : ceux-là ne cherchent pas l'équipe. */
export function isPatrol(mission: MissionState, u: Unit): boolean {
  return u.faction === 'police' && u.enemy !== 'convoyeur' && !mission.memo[`descente_${u.id}`];
}
/** `trips` : `homes.trips`. Entre deux étages ou à un étage fermé, un policier est toujours là. */
export function countPatrol(mission: MissionState, trips: readonly FloorTrip[] = []): number {
  let n = 0;
  for (const u of mission.units) if (isPatrol(mission, u) && isActive(u)) n++;
  for (const { unit } of trips) if (isPatrol(mission, unit) && isActive(unit)) n++;
  return n;
}
/** Premier camp d'une `descente` : noté pour de bon, l'événement disparaît avant ses policiers. */
export function noteRaids(ctx: SimContext, mission: MissionState): void {
  for (const e of ctx.state.city.events) {
    if (e.kind !== 'descente' || mission.memo[`descente_${e.unitIds[0]}`]) continue;
    for (const id of e.unitIds.slice(0, Number(e.memo.camp ?? 0))) mission.memo[`descente_${id}`] = true;
  }
}

const team = (m: MissionState): Unit[] => m.units.filter((u) => u.faction === 'equipe' && isActive(u));

/** Voiture de l'équipe : celle du premier homme à bord. */
export function teamCar(ctx: SimContext, mission: MissionState): Vehicle | null {
  const rider = team(mission).find((u) => u.vehicleId !== null);
  return rider ? ctx.state.traffic.vehicles.find((v) => v.id === rider.vehicleId) ?? null : null;
}
/** Toute l'équipe est à bord. `known` : au moins une de ses voitures est reconnue par la police. */
export function aboard(ctx: SimContext, mission: MissionState): { all: boolean; known: boolean } {
  const men = team(mission);
  const all = men.length > 0 && men.every((u) => u.vehicleId !== null);
  return { all, known: all && ctx.state.traffic.vehicles.some((v) => v.wanted && men.some((u) => u.vehicleId === v.id)) };
}

// ---------------------------------------------------------------------------
// Arrivées en voiture
// ---------------------------------------------------------------------------

/** Une voiture vient de la porte d'un commissariat ou d'une rue du secteur, la plus proche, jamais plus près que `CARS_NEAR` ni en vue. En campagne les rues sont rares : on cherche jusqu'à `CARS_WIDE`. */
const CARS_NEAR = 60, CARS_FROM = 180, CARS_WIDE = 400;
/** Rend le nombre d'hommes arrivés, 0 si la circulation ne répond pas : ils viendront à pied. */
export function sendCars(ctx: SimContext, mission: MissionState, squad: EnemyId[], level: number, crime: Vec2): number {
  const { memo } = mission;
  if (mission.elapsed < Number(memo.voitures_a ?? 0)) return 0;
  const data = POLICE.levels.find((l) => l.level === level)!;
  // Celles qu'une poursuite a distancées sur l'autoroute, gardées en données, roulent encore.
  const rolling = ctx.state.traffic.vehicles.filter((v) => v.role === 'police' && v.mode !== 'epave').length + carsBeyond(ctx.state);
  const model = squad.some((id) => id === 'intervention') ? 'fourgon_intervention' : 'voiture_police';
  const load = model === 'fourgon_intervention' ? VEHICLES[model].seats : PER_CAR;
  const from = team(mission).map((u) => u.pos);
  // Plus personne debout : elle n'a nulle part où aller.
  if (!from.length) return 0;
  const gap = (p: Vec2) => Math.min(...from.map((q) => distance(p, q)));
  // Au-delà de cette distance, elle arriverait quand tout est fini.
  const wild = isCountry(ctx.map, from[0]), { heavy } = VEHICLES[model];
  const near = (reach: number, base = true) => startsNear(ctx.map, from[0], CARS_NEAR, reach, heavy, base ? ['bord', 'commissariat'] : ['bord'], wild)
    .filter((s) => gap(s.pos) >= CARS_NEAR && isHidden(ctx, mission, s.pos)).sort((a, b) => gap(a.pos) - gap(b.pos));
  let lanes = near(CARS_FROM);
  // En campagne, les rues sont rares. En ville, la porte du commissariat se voit d'ici : une rue.
  if (!lanes.length) lanes = wild ? near(CARS_WIDE) : near(CARS_FROM, false);
  // Une place prise ne doit pas coûter une vague à qui reste sur place : ce serait la même à chaque fois. En voiture, la suivante sera ailleurs.
  let sent = 0, tries = wild || !teamCar(ctx, mission) ? TRIES : 1;
  for (let cars = data.patrolCars - rolling; cars > 0 && sent < squad.length && lanes.length;) {
    const men = squad.slice(sent, sent + load);
    if (roomFor(ctx, mission, men.length) < men.length) break;
    const { pos, heading } = lanes.shift()!;
    const crew = men.map((enemy) => spawnEnemy(ctx, mission, enemy, 'police', crewSpot(pos, heading), crime, crime));
    const car = spawnVehicle(ctx, { model, pos, heading, role: 'police', mode: 'conduit', crew });
    if (!car) {
      removeUnits(mission, new Set(crew.map((u) => u.id)));
      // Place prise, par une voiture qui passe le plus souvent : le départ suivant.
      if (--tries > 0 && lanes.length) continue;
      if (!sent) memo.voitures_a = mission.elapsed + RETRY;
      break;
    }
    cars--;
    sent += men.length;
    ctx.emit({ type: 'reinforcements_arrived', faction: 'police', count: men.length, pos: { ...pos } });
  }
  return sent;
}

/** Plus loin que cela, sa voiture n'est pas pour lui (m) ; caché du joueur depuis ce temps, il est rentré (s) ; dehors, on ne disparaît pas plus près (m). */
const OWN_CAR = 45, ALONE = 15, UNSEEN = 30;
/**
 * Plus personne n'est recherché. Un agent à pied dont la voiture est partie sans lui, ou a disparu hors de vue, n'a pas toujours de rue où sortir :
 * il errait des minutes en pleine campagne. Il s'en va comme les voitures au calme, dès qu'on ne le voit plus.
 */
export function sendWalkersHome(ctx: SimContext, mission: MissionState): void {
  const { state } = ctx, { now, tick } = state.time;
  if (!mission.sortie || tick % 20) return;
  const men = team(mission), home = new Set<number>();
  for (const u of mission.units) {
    if (u.vehicleId !== null || !isPatrol(mission, u) || !isActive(u) || u.ai?.role !== 'police') continue;
    const waits = isUpstairs(u.pos) || u.ai.mode === 'combat' || state.traffic.vehicles.some((v) => v.role === 'police' && v.mode !== 'epave' && distance(v.pos, u.pos) <= OWN_CAR)
      || state.city.events.some((e) => e.unitIds.includes(u.id)) || !isHidden(ctx, mission, u.pos) || men.some((o) => !isUpstairs(o.pos) && distance(o.pos, u.pos) <= UNSEEN);
    if (waits) delete u.memo.seulA;
    else if (now - Number((u.memo.seulA ??= now)) >= ALONE) home.add(u.id);
  }
  removeUnits(mission, home);
}

// ---------------------------------------------------------------------------
// Barrages
// ---------------------------------------------------------------------------

/** Équipe au volant et recherchée : des barrières en travers des voies, loin devant, d'autant plus loin qu'elle roule vite. */
export function stepRoadblocks(ctx: SimContext, mission: MissionState): void {
  const { state } = ctx;
  const isBlock = (asset: string) => asset === 'barrage_police';
  const wanted = POLICE.levels.find((l) => l.level === state.police.level)?.roadblocks ?? 0;
  const riding = teamCar(ctx, mission), range = blockRange(Math.abs(riding?.speed ?? 0));
  if (mission.props.some((p) => isBlock(p.asset))) {
    // Plus recherchée : ils plient bagage dès qu'on ne les voit plus, où que soit l'équipe.
    const far = (p: Vec2) => (!wanted || team(mission).every((u) => distance(u.pos, p) > range.keep)) && isHidden(ctx, mission, p);
    removeProps(mission, (p) => isBlock(p.asset) && far(rectCenter(p.rect)));
  }
  const car = wanted ? riding : null;
  if (!car || Math.abs(car.speed) < TRAFFIC.drive.exitMaxSpeed) return;
  let missing = wanted - mission.props.filter((p) => isBlock(p.asset)).length;
  if (missing <= 0) return;
  const [sin, cos] = [Math.sin(car.heading), Math.cos(car.heading)];
  const spots: { slot: { rect: CellRect; rot: QuarterTurn }; gap: number }[] = [];
  for (const lane of lanesAround(ctx.map, car.pos, range.max)) {
    if (lane.junction !== null) continue;
    for (const p of stepsOn(lane, BLOCK_STEP)) {
      const gap = distance(car.pos, p);
      if (gap < range.min || gap > range.max) continue;
      if (((p.x - car.pos.x) * sin + (p.z - car.pos.z) * cos) / gap < 0.95) continue;
      const alongX = Math.abs(Math.sin(p.heading)) > Math.abs(Math.cos(p.heading));
      const [w, d] = alongX ? [1, 3] : [3, 1];
      spots.push({ slot: { rect: { cx: Math.round(p.x - w / 2), cz: Math.round(p.z - d / 2), w, d }, rot: alongX ? 1 : 0 }, gap });
    }
  }
  spots.sort((x, y) => x.gap - y.gap);
  for (const { slot } of spots) {
    if (missing <= 0) return;
    if (!isClear(ctx, slot.rect)) continue;
    // En quinconce : l'autre file un peu plus loin, on passe en zigzag.
    if (mission.props.some((p) => isBlock(p.asset) && distance(rectCenter(p.rect), rectCenter(slot.rect)) < BLOCK_APART)) continue;
    if (addProp(ctx, mission, 'barrage_police', slot)) missing--;
  }
}

/** Chaussée libre, sans véhicule à moins de quelques mètres. */
function isClear(ctx: SimContext, r: CellRect): boolean {
  const { map, state } = ctx;
  for (let z = r.cz; z < r.cz + r.d; z++) for (let x = r.cx; x < r.cx + r.w; x++) if (cellAt(map, x, z) !== 'libre') return false;
  const wide = { cx: r.cx - 4, cz: r.cz - 4, w: r.w + 8, d: r.d + 8 };
  return !state.traffic.vehicles.some((v) => inRect(v.pos, wide));
}

/** Pour les causes de jauge : un tireur ou un conducteur de l'équipe. */
export const isOurs = (ctx: SimContext, id: number | null): boolean => unitById(ctx.state, id)?.faction === 'equipe';
