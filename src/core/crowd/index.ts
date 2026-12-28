/**
 * Passants légers et réputation des quartiers. Propriétaire : dev-economie.
 * Seul module à écrire dans `state.crowd` et dans `districts[].reputation`.
 * Contrat complet : docs/ARCHITECTURE.md, « Foule ».
 *
 * `net.ts` : trottoirs et lieux reliés, calculés une fois. `move.ts` : marcher. `think.ts` : décider. `fear.ts` : la panique.
 * `people.ts` : arriver, partir, devenir une `Unit`. `locals.ts` (V4) : les habitants parmi les passants. `reputation.ts` : ce que le quartier pense du clan.
 */
import { CROWD } from '../../data';
import { isTaped } from '../crime';
import { V4_OPEN } from '../query';
import { distance, isActive } from '../query';
import { isParked } from '../traffic';
import type { CrowdState, MissionState, SimContext, Vec2, Walker } from '../types';
import { parkedCars } from '../world';
import { APPROCHE, PLACE, num, teamGap, teamOf, townMission, type Crowd } from './common';
import { armedUnits, dodgeCars, hearEvents, hearRing, report, stepFear } from './fear';
import { stepMoves, watchProgress } from './move';
import { netOf, warm } from './net';
import { LOCAL_TICKS } from './locals';
import { demote, driverFled, dropFar, locals, populate, refill } from './people';
import { readDeeds, stepReputationTime, watchShops } from './reputation';
import { pose, reach, think } from './think';

export { promote } from './people';
export { addReputation, reputationMult } from './reputation';

/** Pas entre deux passages des tâches lentes : arrivées, retraits, temps qui passe. */
const SLOW = 10;

export function newCrowd(): CrowdState {
  return { walkers: [], scares: [], memo: {} };
}

/** Foules déjà peuplées pendant cette session : une sauvegarde rechargée n'a plus de passants, il faut les refaire. */
const alive = new WeakSet<CrowdState>();

function clear(crowd: CrowdState): void {
  if (crowd.walkers.length) crowd.walkers = [];
  if (crowd.scares.length) crowd.scares = [];
  // Seul l'appel d'un commerçant continue hors de la ville.
  for (const key of Object.keys(crowd.memo)) if (!key.startsWith('appel_')) delete crowd.memo[key];
}

function open(ctx: SimContext, mission: MissionState): Crowd {
  const { crowd, traffic } = ctx.state;
  const spots = ctx.map.walkSpots.length;
  // Tirée ou portée par la dépanneuse : c'est le camion qui compte.
  const cars = [...traffic.vehicles.filter((v) => isParked(v) && v.memo.remorque === undefined),
    ...parkedCars(ctx.state, ctx.map).map(({ car, at }) => ({ model: car.model, pos: at.pos, heading: at.heading }))];
  const c: Crowd = {
    ctx, mission, crowd, net: netOf(ctx.map), now: ctx.state.time.now, team: teamOf(mission),
    bodies: mission.units.filter((u) => isActive(u) && u.vehicleId === null),
    seated: new Uint8Array(spots), booked: new Uint8Array(spots),
    cluttered: cars.length > 0 || mission.props.length > 0 || mission.containers.length > 0,
    cars,
    taped: V4_OPEN ? ctx.state.crime.calls.filter((e) => isTaped(ctx.state, e)).map((e) => e.pos) : [],
  };
  for (const w of crowd.walkers) {
    if (w.spot < 0) continue;
    c.booked[w.spot]++;
    const mode = num(w, 'm');
    if (mode === PLACE || mode === APPROCHE) c.seated[w.spot]++;
  }
  return c;
}

/** Un pas, après `combat` et avant `world`. En mission lancée du menu, ne fait rien. */
export function stepCrowd(ctx: SimContext): void {
  const { state, map } = ctx;
  const { crowd, time } = state;
  if (state.mission && !state.mission.sortie) return;
  const slow = time.tick % SLOW === 0;
  if (slow) {
    stepReputationTime(ctx, SLOW * ctx.dt);
    watchShops(ctx);
  }
  const mission = townMission(ctx);
  if (!mission) {
    warm(netOf(map));
    readDeeds(ctx);
    clear(crowd);
    return;
  }
  if (crowd.memo.sortie !== mission.id) {
    clear(crowd);
    crowd.memo.sortie = mission.id;
    alive.delete(crowd);
  }
  readDeeds(ctx);
  const c = open(ctx, mission);
  if (!c.team.length) return;
  if (!alive.has(crowd)) {
    alive.add(crowd);
    // Relue sans ses passants, elle se repeuple. Mais une rue vide au moment d'enregistrer le reste : sinon la partie relue tirerait au sort de trop.
    if (!crowd.walkers.length && crowd.memo.vide !== true) populate(c);
  }

  for (const e of ctx.events) {
    if (e.type !== 'driver_fled' || crowd.walkers.length >= CROWD.maxWalkers) continue;
    driverFled(c, e.pos, state.traffic.vehicles.find((v) => v.id === e.vehicleId)?.heading ?? 0);
  }
  hearEvents(c);
  hearRing(c);
  dodgeCars(c);
  const { threats, carriers } = armedUnits(c);
  if (time.tick % CROWD.farThinkEvery === 0) stepFear(c, CROWD.farThinkEvery * ctx.dt, threats, carriers);

  stepMoves(c);

  const salute = respected(ctx, mission);
  const gone = new Set<Walker>();
  for (const w of crowd.walkers) {
    if (w.memo.pose === true) pose(c, w);
    if (w.memo.arrive === true && reach(c, w)) { gone.add(w); continue; }
    // Un sur dix à chaque pas ; un effrayé réagit tout de suite.
    const startled = w.fear >= CROWD.fear.fleeAt && w.memo.peur !== true && w.action !== 'mains_levees';
    if (!startled && (time.tick + w.id) % CROWD.farThinkEvery) continue;
    w.memo.pres = teamGap(c, w.pos) < CROWD.nearDistance;
    watchProgress(c, w);
    if (think(c, w, threats, salute)) gone.add(w);
  }
  // Entré par une porte : il n'est plus dans la rue, mais il peut encore appeler.
  for (const w of gone) if (typeof w.memo.appel === 'number' && w.memo.appel > c.now) w.memo.appel = c.now;
  report(c);
  if (gone.size) crowd.walkers = crowd.walkers.filter((w) => !gone.has(w));
  if (V4_OPEN && time.tick % LOCAL_TICKS === 11) locals(c, false);
  if (slow) {
    dropFar(c);
    refill(c, SLOW * ctx.dt);
    demote(c);
  }
  if (!crowd.walkers.length) crowd.memo.vide = true; else delete crowd.memo.vide;
}

/** Rue tenue depuis longtemps, dans un quartier qui respecte le clan : on salue l'équipe. */
function respected(ctx: SimContext, mission: MissionState): boolean {
  const street = ctx.state.streets[mission.streetId];
  return street.owner === 'joueur' && street.heldSince !== null && mission.stage === 'approche'
    && ctx.state.time.now - street.heldSince >= CROWD.effects.saluteHeldFor
    && ctx.state.districts[ctx.map.streets[mission.streetId].districtId].reputation >= CROWD.effects.saluteAt;
}

/** Passants à moins de `radius` : pour les balles perdues, les pare-chocs et la conduite. */
export function walkersNear(ctx: SimContext, pos: Vec2, radius: number): readonly Walker[] {
  return ctx.state.crowd.walkers.filter((w) => Math.abs(w.pos.x - pos.x) <= radius && distance(w.pos, pos) <= radius);
}
