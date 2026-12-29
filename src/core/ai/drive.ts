/**
 * Police motorisée. `world` pose la voiture sur une voie avec son équipage (place 0 = conducteur) ; ici on donne
 * `conduire`, `descendre` et `monter`. Notes : `voiture` = la sienne, une fois descendu. Et pour tous : s'écarter d'une voiture.
 */
import { AI, ASSETS, POLICE, TRAFFIC, VEHICLES } from '../../data';
import { angleDelta, cellCenter, clamp, distance, headingTo, isActive, isUpstairs, toCell, vehicleById } from '../query';
import type { Unit, Vec2, Vehicle } from '../types';
import { isWalkable, nearestLane } from '../world';
import { shotAt, surrendered } from './arrest';
import { thinkScene } from './scene';
import { huntOf, huntSpot } from './hunt';
import { loseOf, roadAhead } from './pursuit';
import { towerCall } from './tower';
import { type AiUnit, type Brain, act, bark, clearSighting, find, getPoint, inTown, knownThreats, num, setPoint, type Sighting } from './common';

const { pursuit } = POLICE;
// Réglages de structure, sans clé dans `src/data`.
/** Un nouveau cap n'est donné que s'il change d'au moins ça. */
const NEW_COURSE = 3;
/** Le conducteur attend son équipage au plus ce temps. */
const CREW_WAIT = 8;
/**
 * Une voiture qui marque un arrêt repart souvent : on n'en descend qu'après `HALT` secondes. Il faut qu'elle soit vraiment arrêtée, sous
 * `STANDS` m/s, car son élan la fait rouler longtemps ; si elle se traîne, on descend quand même après `CREEPS` secondes.
 */
const HALT = 2, STANDS = 0.6, CREEPS = 6;
/** L'unité d'intervention descend plus tôt : il lui faut la place de former sa ligne. */
const RAID_EARLY = 1.6;
const heavy = (u: AiUnit) => u.enemy === 'intervention' || u.enemy === 'intervention_bouclier';
/** Une voiture plus loin que ça ne vaut pas la course. */
const CAR_REACH = 40;
/** La sienne, une fois la fouille finie, vaut une plus longue marche. */
const OWN_CAR_REACH = 130;
/** Rues à surveiller autour du dernier signalement. */
const CRUISE_RADIUS = 80;
/** On s'écarte d'une voiture qui passera à moins de `CAR_SIDE` dans les `CAR_AHEAD` secondes. */
const CAR_SIDE = 1.8;
const CAR_AHEAD = 1.4;
const SIDE_STEP = 2.5;
/** Un homme qui se laisse prendre : place gardée devant le capot, et demi-angle où la voiture peut encore tourner vers lui. */
const SPARE_GAP = 2.5;
const SPARE_ANGLE = Math.PI / 3;

const moving = (v: Vehicle | null): boolean => v !== null && Math.abs(v.speed) > TRAFFIC.drive.exitMaxSpeed;
const usable = (v: Vehicle) => v.mode !== 'epave' && v.burnLeft === null;
const carOf = (b: Brain, u: Unit | null) => vehicleById(b.ctx.state, u?.vehicleId ?? null);

/** Dernier contact du groupe avec l'équipe. */
function quarry(b: Brain, u: AiUnit): Sighting | null {
  return knownThreats(b, u).find((t) => find(b, t.unitId)?.faction === 'equipe') ?? null;
}
function steer(b: Brain, u: AiUnit, to: Vec2): void {
  const last = getPoint(u, 'cap');
  if (u.order?.type === 'conduire' && last && distance(last, to) < NEW_COURSE) return;
  if (act(b, u, { type: 'conduire', to: { ...to } })) setPoint(u, 'cap', to);
}
/** Le trajet demandé est-il terminé, arrivé ou abandonné faute de passage ? */
function trip(b: Brain, u: AiUnit, car: Vehicle): 'fini' | 'en_route' | null {
  if (!getPoint(u, 'cap') || car.seats[0] !== u.id) {
    // Les passagers suivent l'avis du conducteur.
    const driver = find(b, car.seats[0]);
    return driver && driver !== u && isActive(driver) && typeof driver.ai?.memo.capX === 'number' && !driver.order && !moving(car) ? 'fini' : null;
  }
  return u.order || moving(car) ? 'en_route' : 'fini';
}
function getOut(b: Brain, u: AiUnit): void {
  if (u.order?.type === 'descendre' || !act(b, u, { type: 'descendre' })) return;
  u.ai.memo.voiture = u.vehicleId;
  u.ai.memo.guetA = null;
  setPoint(u, 'cap', null);
}

export function thinkAboard(b: Brain, u: AiUnit): void {
  const car = carOf(b, u);
  // V4. Venu pour une scène : la voiture suit son trajet toute seule.
  if (car?.role === 'secours') { thinkScene(b, u); return; }
  // Les convoyeurs restent à bord tant que `world` ne les fait pas descendre.
  if (!car || u.ai.role === 'convoyeur' || car.role === 'fourgon_blinde') return;
  if (!usable(car)) {
    getOut(b, u);
    return;
  }
  const seen = quarry(b, u);
  const away = seen ? distance(car.pos, seen.pos) : 0;
  const prey = seen && find(b, seen.unitId);
  const preyCar = carOf(b, prey);
  if (seen && b.now - seen.at > (away > loseOf(Math.abs(preyCar?.speed ?? 0)) ? AI.thinkInterval : AI.police.loseTrackAfter)) {
    // Semée.
    setPoint(u, 'piste', seen.pos);
    u.ai.memo.pisteA = b.now;
    u.ai.memo.vue = false;
    clearSighting(b, u, seen);
    if (u.ai.mode === 'combat') u.ai.mode = 'mefiant';
    return;
  }
  // Arrêtée, ou seulement ralentie ?
  if (!preyCar || moving(preyCar)) u.ai.memo.arretA = null;
  else if (typeof u.ai.memo.arretA !== 'number') u.ai.memo.arretA = b.now;
  const halted = !preyCar || (!moving(preyCar) && b.now - num(u, 'arretA') >= (Math.abs(preyCar.speed) < STANDS ? HALT : CREEPS));
  // La voiture ne peut pas aller plus près : on finit à pied.
  const reach = trip(b, u, car) === 'fini' ? pursuit.loseDistance : pursuit.dismountDistance * (heavy(u) ? RAID_EARLY : 1);
  if (seen && halted && away <= reach) {
    if (u.ai.memo.sommeA === undefined) { u.ai.memo.sommeA = b.now; bark(b, u, 'police'); }
    getOut(b, u);
    return;
  }
  const driver = find(b, car.seats[0]);
  if (driver !== u) {
    // Plus personne au volant : on continue à pied.
    if (!driver || !isActive(driver)) getOut(b, u);
    return;
  }
  if (!seen && u.ai.mode === 'combat') u.ai.mode = 'mefiant';
  if (waitsForCrew(b, u, car)) return;
  // On le sait dans un immeuble : jusqu'à sa porte, puis à pied.
  const door = towerCall(b, u);
  if (door && (!seen || isUpstairs(seen.pos))) {
    const gap = distance(car.pos, door);
    if (gap <= pursuit.dismountDistance * 1.5 || (gap <= pursuit.loseDistance && trip(b, u, car) === 'fini')) getOut(b, u);
    else steer(b, u, door);
    return;
  }
  if (seen) chase(b, u, car, seen, preyCar);
  else cruise(b, u, car);
}

function waitsForCrew(b: Brain, u: AiUnit, car: Vehicle): boolean {
  // Plus personne n'est recherché : rien ne presse, l'équipe repart au complet. En poursuite, il n'attend qu'un homme qui monte déjà.
  const calm = b.ctx.state.police.level === 0 && u.ai.mode !== 'combat', wait = calm ? TRAFFIC.mateWait : CREW_WAIT;
  const late = b.units.some((o) => o.id !== u.id && o.faction === 'police' && o.vehicleId === null && isActive(o)
    && ((o.order?.type === 'monter' && o.order.vehicle === car.id) || (calm && o.ai.memo.voiture === car.id && distance(o.pos, car.pos) <= OWN_CAR_REACH)));
  if (!late) { u.ai.memo.attendA = null; return false; }
  // L'alerte revient pendant qu'il attend : le délai court reprend.
  if (typeof u.ai.memo.attendA !== 'number' || u.ai.memo.attendA > b.now + wait) u.ai.memo.attendA = b.now + wait;
  return b.now < num(u, 'attendA');
}

function chase(b: Brain, u: AiUnit, car: Vehicle, seen: Sighting, prey: Vehicle | null): void {
  const { memo } = u.ai;
  if (!prey || !moving(prey)) {
    // À pied ou à l'arrêt : on s'arrête un peu avant, pas dessus.
    const d = distance(car.pos, seen.pos);
    const k = Math.max(0, 1 - pursuit.dismountDistance / 2 / Math.max(d, 1));
    steer(b, u, { x: car.pos.x + (seen.pos.x - car.pos.x) * k, z: car.pos.z + (seen.pos.z - car.pos.z) * k });
    return;
  }
  const close = distance(car.pos, prey.pos) <= pursuit.dismountDistance;
  if (close && b.now >= num(u, 'percuteA')) {
    memo.percuteA = b.now + AI.patrolPause[0];
    memo.percute = b.ctx.rng.chance(pursuit.ramChance);
  }
  // On vise la route devant elle : la voiture de police garde son allure et prend les mêmes virages. `traffic` l'empêche de lui rentrer dedans.
  const ahead = close && memo.percute === true ? null : roadAhead(b.ctx.map, prey);
  if (ahead) { steer(b, u, ahead); return; }
  // Percuter : couper la route devant elle. Hors des voies, rester dans son sillage.
  const lead = close && memo.percute === true ? prey.speed : -Math.min(prey.speed, pursuit.dismountDistance / 2);
  steer(b, u, { x: prey.pos.x + Math.sin(prey.heading) * lead, z: prey.pos.z + Math.cos(prey.heading) * lead });
}

/** Sans contact : le lieu signalé, puis les rues autour. Plus de recherche : on quitte la ville. */
function cruise(b: Brain, u: AiUnit, car: Vehicle): void {
  const { memo } = u.ai;
  const { map, state, rng } = b.ctx;
  if (state.police.level === 0) {
    let exit = getPoint(u, 'depart');
    if (!exit) {
      for (const lane of map.roads.lanes) {
        const end = lane.points[lane.points.length - 1];
        if (!lane.next.length && (!exit || distance(end, car.pos) < distance(exit, car.pos))) exit = end;
      }
      setPoint(u, 'depart', exit);
    }
    if (exit) steer(b, u, exit);
    return;
  }
  setPoint(u, 'depart', null);
  // Un bruit plus récent que la piste la remplace.
  if (num(u, 'bruitA') > num(u, 'pisteA')) {
    setPoint(u, 'piste', getPoint(u, 'bruit'));
    memo.pisteA = num(u, 'bruitA');
    memo.vue = false;
  }
  let trail = getPoint(u, 'piste');
  if (!trail) {
    trail = { ...u.ai.home };
    setPoint(u, 'piste', trail);
    memo.pisteA = b.now;
  }
  // Téléphone suivi : la zone bouge, elle y va tout de suite. Un bruit plus frais que le dernier regard passe avant.
  const hunt = huntOf(b, u);
  if (hunt?.traced && !(num(u, 'bruitA') > hunt.seenAt && memo.vue !== true)) {
    const tour = memo.vue === true ? getPoint(u, 'tour') : null;
    if (!tour || distance(tour, hunt.center) > hunt.radius) { setPoint(u, 'tour', huntSpot(b, u, hunt, (p) => nearestRoad(b, p))); memo.tourA = null; }
    memo.vue = true;
  }
  const to = memo.vue === true ? getPoint(u, 'tour') ?? trail : trail;
  if (distance(car.pos, to) > pursuit.dismountDistance && trip(b, u, car) !== 'fini') {
    // Un point hors d'atteinte n'occupe pas la patrouille toute la nuit.
    if (typeof memo.tourA !== 'number') memo.tourA = b.now + AI.police.loseTrackAfter * 3;
    if (b.now < num(u, 'tourA')) {
      steer(b, u, to);
      return;
    }
  }
  memo.vue = true;
  memo.tourA = null;
  setPoint(u, 'cap', null);
  const spot = hunt && huntSpot(b, u, hunt, (p) => nearestRoad(b, p));
  if (spot) {
    setPoint(u, 'ratisse', spot);
    setPoint(u, 'tour', spot);
    return;
  }
  const near = map.streetIds.flatMap((id) => map.streets[id].patrol).filter((p) => distance(p, trail) <= CRUISE_RADIUS && distance(p, car.pos) > CAR_REACH / 2);
  setPoint(u, 'tour', near.length ? rng.pick(near) : trail);
}

/** Le point de chaussée le plus proche. */
function nearestRoad(b: Brain, p: Vec2): Vec2 | null {
  return nearestLane(b.ctx.map, p)?.pos ?? null;
}

/** À pied, l'équipe file en voiture, ou la fouille n'a rien donné : on remonte. Vrai s'il y va. */
export function remount(b: Brain, u: AiUnit): boolean {
  if (!inTown(b) || !b.ctx.state.traffic.vehicles.length || isUpstairs(u.pos)) return false;
  const { memo } = u.ai;
  const seen = quarry(b, u);
  const fled = seen !== null && moving(carOf(b, find(b, seen.unitId))) && distance(seen.pos, u.pos) > pursuit.dismountDistance;
  const idle = !seen && u.ai.mode !== 'combat' && typeof memo.voiture === 'number'
    && (b.ctx.state.police.level === 0 || b.now - num(u, 'pisteA') > AI.police.loseTrackAfter * 2);
  if (u.order?.type === 'monter' && b.now < num(u, 'monteA') && (fled || !seen)) return true;
  if ((!fled && !idle) || b.now < num(u, 'sansVoitureA')) return false;
  let best: Vehicle | null = null;
  const cost = (v: Vehicle) => distance(v.pos, u.pos) - (v.id === memo.voiture ? OWN_CAR_REACH : 0);
  for (const v of b.ctx.state.traffic.vehicles) {
    if (v.role !== 'police' || !usable(v) || moving(v) || !v.seats.includes(null) || distance(v.pos, u.pos) > (idle && v.id === memo.voiture ? OWN_CAR_REACH : CAR_REACH)) continue;
    if (!best || cost(v) < cost(best)) best = v;
  }
  if (best && act(b, u, { type: 'monter', vehicle: best.id })) {
    memo.voiture = best.id;
    memo.monteA = b.now + CREW_WAIT * 2;
    delete memo.sommeA;
    return true;
  }
  memo.sansVoitureA = b.now + CREW_WAIT;
  return false;
}

/** Une voiture qui brûle va sauter : on s'en éloigne, tout droit si c'est libre. */
function clearBlast(b: Brain, v: Vehicle): void {
  const radius = TRAFFIC.damage.explosionRadius;
  for (const u of b.units) {
    const d = distance(u.pos, v.pos);
    if (u.vehicleId !== null || isUpstairs(u.pos) || d > radius || b.now < num(u, 'ecarteA')) continue;
    const away = d > 0.1 ? Math.atan2(u.pos.x - v.pos.x, u.pos.z - v.pos.z) : u.heading;
    for (const turn of [0, 0.7, -0.7, 1.4, -1.4]) {
      const run = radius + 1.5 - d * Math.cos(turn);
      const to = cellCenter(toCell({ x: u.pos.x + Math.sin(away + turn) * run, z: u.pos.z + Math.cos(away + turn) * run }));
      if (!isWalkable(b.ctx.state, b.ctx.map, toCell(to))) continue;
      u.ai.memo.ecarteA = b.now + CAR_AHEAD;
      u.ai.memo.trajet = null;
      act(b, u, { type: 'aller', to, run: true });
      break;
    }
  }
}

/**
 * À chaque pas : une voiture de police ne renverse pas le personnage qui se laisse prendre, ni celui qui reste là sans attaquer, même
 * armé. `traffic` ne freine pas pour un homme recherché : dès que la distance d'arrêt l'atteint, le conducteur descend, donc il freine
 * à fond. On finit à pied. S'il vient de tirer ou de frapper, ou s'il se jette devant au dernier moment, tant pis pour lui.
 */
export function spareBoss(b: Brain): void {
  const { boss, ctx } = b;
  if (!boss || boss.vehicleId !== null || !isActive(boss) || isUpstairs(boss.pos)) return;
  if (!b.yields && b.now - shotAt(boss) < AI.police.loseTrackAfter) return;
  // Personne ne le cherche : la voiture suit sa route, comme avec n'importe quel passant.
  if (ctx.state.police.level === 0 && !surrendered(ctx.state)) return;
  for (const v of ctx.state.traffic.vehicles) {
    if (v.role === 'secours') continue;
    const speed = Math.abs(v.speed);
    const driver = speed > TRAFFIC.drive.exitMaxSpeed ? find(b, v.seats[0]) : null;
    if (driver?.faction !== 'police' || !driver.ai) continue;
    const stop = speed ** 2 / (2 * VEHICLES[v.model].braking) + ASSETS[v.model].size[2] / 2 + SPARE_GAP;
    if (distance(v.pos, boss.pos) > stop) continue;
    const course = v.speed > 0 ? v.heading : v.heading + Math.PI;
    if (Math.abs(angleDelta(course, headingTo(v.pos, boss.pos))) <= SPARE_ANGLE) getOut(b, driver as AiUnit);
  }
}

/** Sort de la trajectoire des voitures lancées. À chaque pas ; ni chemin long, ni vue. */
export function stepAside(b: Brain): void {
  const { vehicles } = b.ctx.state.traffic;
  if (!vehicles.length) return;
  const { tick } = b.ctx.state.time;
  for (const v of vehicles) {
    if (v.burnLeft !== null) clearBlast(b, v);
    if (Math.abs(v.speed) < TRAFFIC.runOver.minSpeed) continue;
    const s = Math.sign(v.speed);
    const sin = Math.sin(v.heading) * s, cos = Math.cos(v.heading) * s;
    const reach = Math.abs(v.speed) * CAR_AHEAD + SIDE_STEP;
    for (const u of b.units) {
      if ((tick + u.id) % 2 || u.vehicleId !== null || isUpstairs(u.pos)) continue;
      const dx = u.pos.x - v.pos.x, dz = u.pos.z - v.pos.z;
      const along = dx * sin + dz * cos;
      if (along <= 0 || along > reach) continue;
      const side = dx * cos - dz * sin;
      if (Math.abs(side) > CAR_SIDE || b.now < num(u, 'ecarteA')) continue;
      if (u.order?.type === 'monter' && u.order.vehicle === v.id) continue;
      // Du côté où il est déjà, sinon de l'autre.
      for (const turn of side >= 0 ? [1, -1] : [-1, 1]) {
        const to = cellCenter(toCell({ x: u.pos.x + cos * SIDE_STEP * turn, z: u.pos.z - sin * SIDE_STEP * turn }));
        if (!isWalkable(b.ctx.state, b.ctx.map, toCell(to))) continue;
        u.ai.memo.ecarteA = b.now + CAR_AHEAD;
        u.ai.memo.trajet = null;
        act(b, u, { type: 'aller', to, run: true });
        break;
      }
    }
  }
}
