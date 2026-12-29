/**
 * Qui tient le volant : le joueur au clavier, ou le pilote automatique du clic, des hommes, de la police et des amis. Les deux ne donnent
 * que des gaz, un frein et un volant à `stepCar` (`car.ts`). Les manœuvres au centimètre (`stepManoeuvre`) suivent leurs arcs.
 */
import { POLICE, TRAFFIC, ROAD_KINDS } from '../../data';
import { weatherMult } from '../city';
import { angleDelta, clamp, distance, headingTo, isUpstairs } from '../query';
import { PLAYER_ID, type DriveStyle, type Lane, type SimContext, type Unit, type Vec2, type Vehicle } from '../types';
import { walkersNear } from '../crowd';
import { bodyOf, deal, knock, setBody, slide, worldAround } from './bump';
import { gripAt, stepCar, turnLimit, type CarInput } from './car';
import {
  discsAround, driverOf, driveShape, driveStyleOf, fromLocal, gaveUp, groundAt, movePose, outOfOrder, shapeOf, SKIN, specOf, touch, vm,
  type Disc, type DriveInputAide, type Pose3, onRoadway, poseOf, velocityOf,
} from './common';
import { headingAt, pointAt, project } from './flow';
import { ARC, manoeuvre, draftPath, onceSolid, RUB, streetPath, TIGHT, type Target } from './plan';
import { lanesAround } from '../world';
import { onMotorway } from '../world/deck';

const D = TRAFFIC.drive, K = TRAFFIC.car;
// Réglages techniques, sans effet sur l'équilibrage.
const STEER_RATE = 5, STEER_BACK = 8;
/** Part du freinage que le pilote automatique s'autorise. */
const SOFT = 0.55;
/** Part du freinage donnée quand rien ne presse. */
const EASY = 0.7;
/** Glissement de l'arrière qui fait crier les pneus, en m/s. */
const SQUEAL = 2.2;
/** Allure en manœuvre, en m/s. */
const SLOW = 4.5;
const BEHIND = 1.9, NEAR = 14;
const OFFSETS = [0, 1.2, -1.2, 2.4, -2.4, 3.6, -3.6, 5, -5];
/** Délai entre deux tracés d'une poursuite. */
const REPLAN = 1;
const STUCK_AFTER = 0.9, MAX_TRIES = 8, NO_PROGRESS = 25;

export const stopDistance = (speed: number, braking: number): number => (speed * speed) / (2 * braking);

/** Arrêt complet du pilote automatique. */
export function clearDrive(v: Vehicle): void {
  const m = vm(v);
  v.goal = null;
  delete m.butX; delete m.pret; delete m.butZ; delete m.chemin; delete m.rang; delete m.manoeuvre; delete m.arc; delete m.fait;
  delete m.tourne; delete m.evite; delete m.libre; delete m.coince; delete m.essais; delete m.bouches; delete m.verif; delete m.neuf; delete m.repere; delete m.repereZ; delete m.repereA; delete m.finA; delete m.trajet; delete m.degage; delete m.degageA;
}

/** Un pas pour une voiture hors des voies : clavier, clic, ou frein. */
export function stepDriven(ctx: SimContext, v: Vehicle, driver: Unit | null): void {
  const { throttle, steer, brake, aide } = v.input as DriveInputAide, m = vm(v);
  if (driver?.manId === PLAYER_ID) trace(v, throttle !== 0 && !brake);
  // Poussée sans personne pour la tenir : elle glisse.
  if (m.heurt !== undefined) {
    if (!driver && slide(ctx, v)) return;
    delete m.heurt;
  }
  if (outOfOrder(v) || !driver) { follow(ctx, v, 0, 0, true); return; }
  const keyed = throttle !== 0 || steer !== 0 || brake;
  if (keyed) {
    if (v.goal) clearDrive(v);
    m.clavier = true;
    const forcing = throttle !== 0 && !brake;
    if (forcing && m.glisse === true && wriggle(ctx, v, Math.sign(throttle), steer)) { v.braking = false; insist(ctx, v, CRAWL); return; }
    delete m.refait;
    const from = { x: v.pos.x, z: v.pos.z };
    wheel(ctx, v, throttle, steer, brake, aide);
    if (forcing) insist(ctx, v, distance(from, v.pos) / ctx.dt);
    return;
  }
  if (v.goal) { delete m.clavier; autopilot(ctx, v, driver); return; }
  // Touches relâchées : elle continue sur son élan. Les autres conducteurs s'arrêtent.
  if (m.clavier && driver.faction === 'equipe') wheel(ctx, v, 0, 0, false, aide);
  else follow(ctx, v, 0, 0, true);
}

/** Le joueur au volant, avec le réglage qu'il a choisi. */
function wheel(ctx: SimContext, v: Vehicle, throttle: number, steer: number, hand: boolean, aide: boolean | undefined): void {
  const turning = v.speed < -0.3 ? 1 : v.speed > 0.3 ? -1 : 0, name = driveStyleOf(ctx.state);
  const m = vm(v), stops = throttle !== 0 && Math.sign(throttle) === turning;
  // Volant fractionnaire : façon « Direction ». Elle rend 0 une fois au cap demandé, et l'aide l'en éloignerait.
  if (steer !== 0) m.cap = !Number.isInteger(steer);
  const help = steer === 0 && !hand && !m.cap && (aide ?? K.laneHelp.on) ? laneHelp(ctx, v) : 0;
  if (!help) delete m.aideVoie;
  move(ctx, v, {
    gas: stops ? 0 : throttle, brake: stops ? Math.abs(throttle) : 0, steer: steer || help, hand,
    // Une demande progressive (façon « Direction », manette) n'a pas besoin qu'on adoucisse la touche.
    keys: !help && Number.isInteger(steer), top: paceOf(ctx, v),
  }, name);
}
/** Un conducteur automatique : `want` en m/s, négatif pour reculer. Toujours souple, jamais de frein à main. `hard` : à fond sur le frein. */
function follow(ctx: SimContext, v: Vehicle, want: number, steer: number, hard: boolean): void {
  const spec = specOf(v), gap = want - v.speed, slowing = want === 0 || gap * v.speed < 0;
  const brake = slowing ? clamp(Math.abs(gap) / (spec.braking * weatherMult(ctx.state, 'gripMult') * ctx.dt), 0, hard ? 1 : EASY) : 0;
  move(ctx, v, { gas: slowing ? 0 : clamp(gap / (spec.acceleration * ctx.dt), -1, 1), brake, steer, hand: false, keys: false, top: (v.role === 'police' ? POLICE.pursuit.speedMult : 1) * paceOf(ctx, v) }, 'souple');
}
/** Fait rouler la voiture, puis règle ce qu'elle a touché. */
function move(ctx: SimContext, v: Vehicle, input: CarInput, name: DriveStyle): void {
  const spec = specOf(v), b = bodyOf(v), before = Math.abs(b.speed), { now } = ctx.state.time;
  v.braking = before > 0.05 && (input.brake > 0.1 || input.hand);
  if (before < 0.001 && !b.slip && !input.gas && !input.steer && !b.steer) { v.speed = v.slip = v.spin = v.hold = 0; return; }
  const world = worldAround(ctx, v);
  const hits = stepCar(b, input, spec, TRAFFIC.driving.styles[name], K.drift[name], driveShape(v.model), world, ctx.dt);
  setBody(v, b);
  deal(ctx, v, hits);
  knock(ctx, v);
  if (Math.abs(b.slip) > SQUEAL) screech(ctx, v, now, clamp(Math.abs(b.slip) / 10, 0.3, 1));
  else if (before > D.cornerSpeed && (input.brake > 0.9 || input.hand)) screech(ctx, v, now, clamp(before / 20, 0, 1));
}
function screech(ctx: SimContext, v: Vehicle, now: number, force: number): void {
  const m = vm(v);
  if (now < (m.crisse ?? 0)) return;
  m.crisse = now + 1.5;
  ctx.emit({ type: 'skid', vehicleId: v.id, pos: { ...v.pos }, force });
}

/** Volant lâché, presque dans l'axe de sa voie : un braquage léger qui l'y garde. 0 si elle n'a rien à suivre. */
function laneHelp(ctx: SimContext, v: Vehicle): number {
  const H = K.laneHelp, m = vm(v), { lanes } = ctx.map.roads;
  if (v.speed < H.from || Math.abs(v.slip ?? 0) > 1 || !onRoadway(ctx.map, v.pos)) return 0;
  const fits = (lane: Lane) => {
    const q = project(lane, v.pos);
    return q.gap <= H.reach && Math.abs(angleDelta(v.heading, headingAt(lane, q.at))) <= H.angle ? q : null;
  };
  let lane: Lane | null = m.aideVoie === undefined ? null : lanes[m.aideVoie] ?? null, q = lane && fits(lane);
  if (!q && (ctx.state.time.tick + v.id) % 4 === 0) {
    lane = null;
    for (const o of lanesAround(ctx.map, v.pos, H.reach)) {
      if (o.junction !== null) continue;
      const found = fits(o);
      if (found && (!q || found.gap < q.gap)) { lane = o; q = found; }
    }
  }
  if (!lane || !q) { delete m.aideVoie; return 0; }
  m.aideVoie = lane.id;
  // Vise un point plus loin sur la voie, prolongée tout droit au croisement.
  const at = q.at + 4 + v.speed * 1.1, over = Math.max(0, at - lane.length), p = pointAt(lane, Math.min(at, lane.length)), h = headingAt(lane, Math.min(at, lane.length));
  const x = p.x + Math.sin(h) * over - v.pos.x, z = p.z + Math.cos(h) * over - v.pos.z;
  const bend = (2 * Math.sin(angleDelta(v.heading, Math.atan2(x, z)))) / Math.max(1, Math.hypot(x, z)), most = H.force / (v.speed * v.speed);
  return steerFor(ctx, v, clamp(bend, -most, most), driveStyleOf(ctx.state));
}
/** Volant qui donne cette courbure, en 1/m, à l'allure du moment. */
function steerFor(ctx: SimContext, v: Vehicle, bend: number, name: DriveStyle): number {
  const speed = Math.max(0.5, Math.abs(v.speed));
  return clamp((bend * speed) / turnLimit(specOf(v), gripOf(ctx, v, name), speed), -1, 1);
}

/**
 * Se dégager d'un mur (`car.unstick`). `CRAWL`, `PIVOT` : allure et rotation. `CLEAR` : distance au-delà de laquelle elle est tirée d'affaire.
 * `AHEAD`, `FREE` : place libre exigée pour avancer, puis pour rendre la main. `RUBS` : frottement permis. Secondes : `PRESSED` sans bouger,
 * l'élan ne s'accumule plus ; `PINNED`, elle se dégage ; `POCKET`, un peu de place suffit.
 */
const U = K.unstick, { speed: CRAWL, turn: PIVOT, clear: CLEAR, ahead: AHEAD, free: FREE, after: PINNED, pressedAfter: PRESSED, pocketAfter: POCKET, rub: RUBS } = U;

/** Compte le temps passé à forcer sans quitter l'endroit. */
function insist(ctx: SimContext, v: Vehicle, pace: number): void {
  const m = vm(v);
  if (m.caleX === undefined || Math.hypot(v.pos.x - m.caleX, v.pos.z - m.caleZ!) > CLEAR) {
    m.caleX = v.pos.x; m.caleZ = v.pos.z;
    m.cale = m.bloque = 0; delete m.caleTour;
  }
  m.cale = (m.cale ?? 0) + ctx.dt;
  m.bloque = pace < 0.4 ? (m.bloque ?? 0) + ctx.dt : 0;
  // Elle pousse sans avancer : l'élan ne s'accumule pas, elle repart tout de suite dans l'autre sens.
  if (m.bloque > PRESSED) v.speed = clamp(v.speed, -CRAWL, CRAWL);
  if (m.bloque >= PINNED && !m.glisse) { m.glisse = true; delete m.caleDir; }
}
/**
 * Dernier recours, calée contre un mur alors que le joueur insiste : elle avance au pas dans le sens demandé dès qu'il y a la place, sinon
 * elle pivote, du côté du volant. Elle frotte à peine (`RUBS`) : jamais elle n'entre dans le mur. Une voiture légère n'est pas un mur : on la pousse.
 */
function wriggle(ctx: SimContext, v: Vehicle, dir: number, steer: number): boolean {
  const m = vm(v), { dt } = ctx, { touch, movers } = worldAround(ctx, v), heavy = specOf(v).mass * U.lightMass;
  // Une voiture plus légère la retient : la conduite normale la pousse.
  const light = (c: { disc: Disc | null }) => c.disc !== null && movers.some((o) => o === c.disc && o.mass < heavy);
  const at = touch(poseOf(v)), here = at.depth;
  if (here > 0 && light(at)) return false;
  if (light(touch({ x: v.pos.x + Math.sin(v.heading) * dir * U.lightProbe, z: v.pos.z + Math.cos(v.heading) * dir * U.lightProbe, h: v.heading }))) return false;
  // Déjà plus loin dans un obstacle apparu sous elle : elle en sort un peu à chaque pas.
  const allowed = Math.max(RUBS, here - U.easeOut);
  const ahead = (h: number, ds: number, depth: number) => touch({ x: v.pos.x + Math.sin(h) * ds * dir, z: v.pos.z + Math.cos(h) * ds * dir, h }).depth <= depth;
  // Plus rien ne la touche et la voie est libre : conduite normale.
  // Forcée ici depuis longtemps : un poteau peut tenir entre deux de ces places.
  const near = () => (m.cale ?? 0) < TRAIL.sure || [0.1, 0.3, 0.5].every((d) => ahead(v.heading, d, SKIN));
  if (m.refait === undefined && here <= SKIN && ahead(v.heading, 1, SKIN) && ahead(v.heading, FREE, SKIN) && near()) { delete m.glisse; delete m.retourDir; m.bloque = 0; return false; }
  // Le côté du volant ; sans volant, celui où la voie se libère le plus tôt.
  const way = dir * 2 + Math.sign(steer);
  if (m.caleSens === undefined || m.caleDir !== way) {
    m.caleSens = Math.sign(steer) * dir || 1;
    for (let a = 0.15; !steer && a < Math.PI; a += 0.15) {
      const left = ahead(v.heading + a, 1.2, 0.08);
      if (left || ahead(v.heading - a, 1.2, 0.08)) { m.caleSens = left ? 1 : -1; break; }
    }
  }
  if (m.caleDir !== way) delete m.caleTour;
  m.caleDir = way;
  if (retrace(ctx, v, dir, touch, allowed)) return true;
  const now = m.cale ?? 0, turn = m.caleSens * PIVOT * dt, step = CRAWL * dt;
  v.speed = v.slip = v.spin = v.hold = 0;
  v.steer += clamp(m.caleSens * dir - v.steer, -STEER_RATE * dt, STEER_RATE * dt);
  const curve = (Math.sign(steer) * dir * step) / specOf(v).turnRadius;
  const go = (reach: number): boolean => (steer ? [v.heading + curve, v.heading] : [v.heading]).some((h) => {
    if (!ahead(h, reach, allowed) || !ahead(h, reach / 2, allowed) || !ahead(h, step, allowed)) return false;
    v.pos.x += Math.sin(h) * step * dir; v.pos.z += Math.cos(h) * step * dir; v.heading = h;
    v.speed = CRAWL * dir;
    return true;
  });
  // Une poche étroite : après un moment à tourner, un peu de place suffit.
  if (go((m.cale ?? 0) > POCKET ? step * U.pocketSteps : AHEAD)) return true;
  for (const t of [turn, -turn]) {
    // Ce côté est bouché : un peu de chemin d'abord, puis elle tourne encore. C'est ainsi qu'on sort d'une poche.
    if (t !== turn && go(step * U.sideSteps)) return true;
    // Elle s'écarte de ce qu'elle touche en tournant.
    const p: Pose3 = { x: v.pos.x, z: v.pos.z, h: v.heading + t };
    let c = touch(p);
    for (let i = 0; i < 4 && c.depth > allowed; i++) {
      const push = Math.min(0.05, c.depth - allowed + 0.005);
      p.x += c.nx * push; p.z += c.nz * push;
      c = touch(p);
    }
    if (c.depth > allowed) continue;
    if (t !== turn && now - (m.caleTour ?? -9) < U.wait) { m.caleTour = now; break; }
    v.pos.x = p.x; v.pos.z = p.z; v.heading = p.h;
    // Ce côté est bouché : elle continue de l'autre. À peine revenue, bouchée encore : elle attend, sinon elle vibrerait sur place.
    if (t !== turn) m.caleTour = now;
    m.caleSens = Math.sign(t);
    return true;
  }
  // Aucun côté ne tourne : elle prend le peu de place qu'il y a.
  go(step);
  return true;
}

/**
 * Par où le joueur est entré, il peut toujours ressortir. Sa voiture garde la trace de ses dernières places, une tous les `step` mètres ou
 * `turn` radians, `most` au plus. Calée depuis `after` secondes sans gagner `gain` mètres, elle les refait à l'envers, au pas, sur `back`
 * mètres dans le sens demandé : elle y a déjà tenu, elle ne peut donc entrer ni dans un mur ni dans l'eau. Si ses dernières places vont dans
 * l'autre sens (elle a reculé puis s'est calée), elle attend `twice` : elle repart d'abord d'où elle vient. `least` : chemin fait dans l'autre
 * sens sans lequel il n'y a pas d'entrée à refaire. `jump` : au-delà, elle a été déplacée, la trace ne vaut plus rien. `loop`, `loopTurn` :
 * revenue à une place connue, elle oublie le détour. `slack` : jeu entre deux places. `sure` : forcée depuis ce temps, une voie libre se vérifie de près.
 */
const TRAIL = { step: 0.1, turn: 0.12, most: 300, after: 1.5, twice: 3, gain: 0.6, back: 3, least: 0.5, jump: 3, loop: 0.08, loopTurn: 0.06, slack: 0.01, sure: 3 };
/** Dernière trace lue de chaque voiture : se déduit de `memo.trace`. */
const trails = new WeakMap<Vehicle, { text: string; list: Pose3[] }>();
const writePose = (p: Pose3): string => `${p.x.toFixed(3)},${p.z.toFixed(3)},${p.h.toFixed(3)}`;
const readPose = (t: string): Pose3 => { const [x, z, h] = t.split(',').map(Number); return { x, z, h }; };
function trailOf(v: Vehicle): Pose3[] {
  const text = vm(v).trace ?? '', known = trails.get(v);
  if (known?.text === text) return known.list;
  const list = text ? text.split(';').map(readPose) : [];
  trails.set(v, { text, list });
  return list;
}
function keepTrail(v: Vehicle, list: Pose3[], text = list.map(writePose).join(';')): void {
  vm(v).trace = text;
  trails.set(v, { text, list });
}

function trace(v: Vehicle, forcing: boolean): void {
  const m = vm(v);
  if (!forcing) delete m.refait;
  if (m.refait !== undefined) return;
  const list = trailOf(v), last = list[list.length - 1], text = writePose(poseOf(v)), here = readPose(text), far = last ? Math.hypot(here.x - last.x, here.z - last.z) : Infinity;
  if (far > TRAIL.jump) { keepTrail(v, [here], text); return; }
  if (far < TRAIL.step && Math.abs(angleDelta(last.h, here.h)) < TRAIL.turn) return;
  // Au pas, elle tourne parfois en rond.
  const again = far > 2 * TRAIL.step ? -1 : list.findIndex((p) => Math.hypot(here.x - p.x, here.z - p.z) < TRAIL.loop && Math.abs(angleDelta(p.h, here.h)) < TRAIL.loopTurn);
  if (again >= 0) keepTrail(v, [...list.slice(0, again), here]);
  else if (list.length >= TRAIL.most) keepTrail(v, [...list.slice(1), here], `${m.trace!.slice(m.trace!.indexOf(';') + 1)};${text}`);
  else keepTrail(v, [...list, here], `${m.trace};${text}`);
}
/** Chemin de `a` à `b` dans le sens `dir`, négatif s'il va dans l'autre. */
const alongTrail = (a: Pose3, b: Pose3, dir: number): number => ((b.x - a.x) * Math.sin(a.h) + (b.z - a.z) * Math.cos(a.h)) * dir;
/** Un pas à l'envers sur sa trace. Faux : rien à refaire dans ce sens, ou quelqu'un barre la route. */
function retrace(ctx: SimContext, v: Vehicle, dir: number, touch: (p: Pose3) => { depth: number; nx: number; nz: number; disc: Disc | null }, allowed: number): boolean {
  const m = vm(v), { now } = ctx.state.time;
  if (m.retourDir !== dir || Math.hypot(v.pos.x - m.retourX!, v.pos.z - m.retourZ!) > TRAIL.gain) {
    if (m.retourDir !== dir) delete m.refait;
    m.retourDir = dir; m.retourX = v.pos.x; m.retourZ = v.pos.z; m.retourA = now;
  }
  if (m.refait === undefined && now - m.retourA! < TRAIL.after) return false;
  const list = trailOf(v).slice(), start = poseOf(v), p = poseOf(v);
  if (m.refait === undefined) {
    let came = 0;
    for (let i = 1; i < list.length; i++) came += Math.max(0, -alongTrail(list[i - 1], list[i], dir));
    const from = list.findLast((q) => Math.hypot(p.x - q.x, p.z - q.z) > TRAIL.least);
    if (!from || came < TRAIL.least || (alongTrail(p, from, dir) < 0 && now - m.retourA! < TRAIL.twice)) return false;
    m.refait = 0;
  }
  const all = CRAWL * ctx.dt, rate = PIVOT / CRAWL;
  let left = all;
  while (left > 1e-6 && list.length) {
    const to = list[list.length - 1], turn = angleDelta(p.h, to.h), cost = Math.max(Math.hypot(to.x - p.x, to.z - p.z), Math.abs(turn) / rate), part = cost > left ? left / cost : 1;
    p.x += (to.x - p.x) * part; p.z += (to.z - p.z) * part; p.h += turn * part;
    if (part === 1) list.pop();
    left -= cost * part;
  }
  // Entre deux places, un coin peut dépasser d'un cheveu : elle s'en écarte.
  const most = Math.max(allowed, K.contact.max);
  let met = touch(p);
  for (let i = 0; i < 4 && met.depth > most && !met.disc; i++) { const push = met.depth - most + 0.002; p.x += met.nx * push; p.z += met.nz * push; met = touch(p); }
  if (left === all || met.depth > (met.disc ? allowed : most + TRAIL.slack)) { delete m.refait; m.retourA = now; return false; }
  v.pos.x = p.x; v.pos.z = p.z; v.heading = p.h; v.speed = CRAWL * dir;
  keepTrail(v, list);
  m.refait += alongTrail(start, p, dir);
  if (m.refait > TRAIL.back) { delete m.refait; delete m.retourDir; }
  return true;
}

/** Sur l'autoroute, chacun va plus vite qu'en ville. En la quittant, l'élan retombe doucement (`stepCar`). */
const paceOf = (ctx: SimContext, v: Vehicle): number => (onMotorway(ctx.map, v.pos) ? ROAD_KINDS.motorway : 1);
function topSpeed(ctx: SimContext, v: Vehicle): number {
  const spec = specOf(v);
  return spec.maxSpeed * (onRoadway(ctx.map, v.pos) ? 1 : spec.offroad) * (v.role === 'police' ? POLICE.pursuit.speedMult : 1) * paceOf(ctx, v);
}
/** Adhérence là où elle est, en m/s² : celle de `stepCar`. */
const gripOf = (ctx: SimContext, v: Vehicle, name: DriveStyle = 'souple'): number =>
  gripAt(specOf(v), TRAFFIC.driving.styles[name], weatherMult(ctx.state, 'gripMult'), onRoadway(ctx.map, v.pos));

// --- Pilote automatique ----------------------------------------------------------------

interface Path { text: string; n: number; x: number[]; z: number[]; /** Tangente. */ tx: number[]; tz: number[]; /** Distance jusqu'à la fin. */ left: number[]; speed: number[] }
/** Dernier chemin lu de chaque véhicule : se déduit de `memo.chemin`. */
const paths = new WeakMap<Vehicle, Path>();

/** Deux morceaux de trajet se rejoignent sur le même point : une seule fois, sinon `verify` n'irait jamais au-delà. */
const encode = (list: readonly Vec2[]) => {
  const all = list.map((p) => `${Math.round(p.x * 10)},${Math.round(p.z * 10)}`), once = all.filter((p, i) => i === 0 || p !== all[i - 1]);
  return (once.length > 1 ? once : all).join(';');
};
function pathOf(v: Vehicle): Path | null {
  const text = vm(v).chemin;
  if (!text) return null;
  const known = paths.get(v);
  if (known && known.text === text) return known;
  const x: number[] = [], z: number[] = [];
  for (const part of text.split(';')) {
    const comma = part.indexOf(',');
    x.push(Number(part.slice(0, comma)) / 10);
    z.push(Number(part.slice(comma + 1)) / 10);
  }
  const n = x.length, tx: number[] = [], tz: number[] = [], left = new Array<number>(n).fill(0), speed = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 2), b = Math.min(n - 1, i + 2), dx = x[b] - x[a], dz = z[b] - z[a], len = Math.hypot(dx, dz) || 1;
    tx.push(dx / len);
    tz.push(dz / len);
  }
  const spec = specOf(v), lateral = gripAt(spec, TRAFFIC.driving.styles.souple, 1, true) * K.autoGrip;
  for (let i = n - 2; i >= 0; i--) {
    const step = Math.hypot(x[i + 1] - x[i], z[i + 1] - z[i]);
    left[i] = left[i + 1] + step;
    const a = Math.max(0, i - 2), b = Math.min(n - 1, i + 2);
    let span = 0;
    for (let j = a; j < b; j++) span += Math.hypot(x[j + 1] - x[j], z[j + 1] - z[j]);
    const bend = Math.abs(angleDelta(Math.atan2(tx[a], tz[a]), Math.atan2(tx[b], tz[b]))) / Math.max(1, span);
    const corner = bend < 0.01 ? Infinity : Math.max(3, Math.sqrt(lateral / bend));
    speed[i] = Math.min(corner, Math.sqrt(speed[i + 1] ** 2 + 2 * spec.braking * SOFT * step), 40);
  }
  const path = { text, n, x, z, tx, tz, left, speed };
  paths.set(v, path);
  return path;
}

/** Un civil évite tout le monde, un homme appelé au téléphone (`venue`) aussi, et la police aussi l'équipe tant que personne n'est recherché. Les autres évitent les civils, les leurs, et le personnage qui se rend. */
const spares = (ctx: SimContext, driver: Unit, u: Unit): boolean =>
  u.faction === 'civil' || u.faction === driver.faction || gaveUp(ctx, u) || driver.memo.venue !== undefined
  || (u.faction === 'equipe' && (driver.faction === 'civil' || (driver.faction === 'police' && ctx.state.police.level === 0)));
/** Quelqu'un que cette voiture préfère éviter. Un ennemi, non. */
function people(ctx: SimContext, v: Vehicle, driver: Unit, reach: number): Disc[] {
  const list: Disc[] = [];
  const add = (p: Vec2, id: number) => list.push({ x: p.x, z: p.z, r: 0.45, vx: 0, vz: 0, soft: true, id });
  for (const u of ctx.state.mission?.units ?? []) {
    if (u.vehicleId !== null || (u.life !== 'actif' && u.life !== 'a_terre') || isUpstairs(u.pos) || !spares(ctx, driver, u)) continue;
    if (distance(u.pos, v.pos) <= reach) add(u.pos, u.id);
  }
  for (const w of walkersNear(ctx, v.pos, reach)) add(w.pos, w.id);
  return list;
}

function finish(ctx: SimContext, v: Vehicle, driver: Unit, ok: boolean): void {
  const order = driver.order, m = vm(v);
  // Une patrouille au calme qui n'arrive pas à partir : `flow` finit par la renvoyer autrement.
  if (ok || driver.faction !== 'police' || ctx.state.police.level > 0) delete m.rates; else m.rates = (m.rates ?? 0) + 1;
  clearDrive(v);
  if (order?.type !== 'conduire') return;
  driver.order = null;
  if (!ok) ctx.emit({ type: 'order_failed', unitId: driver.id, order, reason: 'introuvable' });
}

function autopilot(ctx: SimContext, v: Vehicle, driver: Unit): void {
  const m = vm(v), goal = v.goal!, now = ctx.state.time.now;
  // L'ordre finit toujours : assez près et presque arrêté, plus aucun progrès, ou bien trop long.
  if (distance(v.pos, goal) <= D.arriveRadius && Math.abs(v.speed) < 1) { finish(ctx, v, driver, true); return; }
  if (m.repere === undefined || Math.hypot(v.pos.x - m.repere, v.pos.z - m.repereZ!) > 4) {
    if (m.repere !== undefined) delete m.rates;
    m.repere = v.pos.x; m.repereZ = v.pos.z; m.repereA = now;
  }
  m.finA ??= now + 60 + distance(v.pos, goal) / 2;
  if (now - m.repereA! > NO_PROGRESS || now > m.finA) { finish(ctx, v, driver, distance(v.pos, goal) <= D.arriveRadius * 2); return; }
  if (m.manoeuvre) {
    const state = stepManoeuvre(ctx, v, people(ctx, v, driver, 8));
    if (state === 'suit') return;
    if (state === 'bloque') { m.essais = (m.essais ?? 0) + 1; plan(ctx, v, goal, true); }
    m.rang = 0;
    if (distance(v.pos, goal) <= D.arriveRadius) { finish(ctx, v, driver, true); return; }
  }
  if (m.degage !== undefined) {
    if (now < (m.degageA ?? 0)) {
      follow(ctx, v, Math.sign(m.degage) * 2.5, [0, 1, -1][Math.abs(m.degage) - 1], false);
      return;
    }
    delete m.degage; delete m.degageA;
    plan(ctx, v, goal, false);
  }
  if (!m.chemin) {
    if (now < (m.prochainPlan ?? 0)) { follow(ctx, v, 0, 0, true); return; }
    // Un long trajet figerait l'image : la recherche commence deux pas plus tôt, de là où il sera.
    if ((m.pret ?? 0) < 2) {
      m.pret = (m.pret ?? 0) + 1;
      follow(ctx, v, v.speed, v.steer, false);
      const { x, z } = velocityOf(v), late = (2 - m.pret) * ctx.dt;
      draftPath(ctx, { ...v, pos: { ...v.pos, x: v.pos.x + x * late, z: v.pos.z + z * late } }, goal, wallsFor(ctx, v));
      return;
    }
    const fresh = !m.trajet;
    delete m.pret;
    if (!plan(ctx, v, goal, false)) { finish(ctx, v, driver, false); return; }
    if (fresh) m.prochainPlan = now + REPLAN;
  }
  // Un gros calcul par pas : le tracé, puis la vérification, puis la manœuvre.
  if (m.neuf) {
    delete m.neuf;
    follow(ctx, v, m.tourne ? 0 : v.speed, m.tourne ? 0 : v.steer, false);
    return;
  }
  const checking = m.verif !== undefined;
  if (m.verif !== undefined && verify(ctx, v, pathOf(v)!, m)) {
    const tried = m.bouches!.split(';').length;
    // Un détour s'il y en a un ; sinon on tentera quand même, au pas.
    if (tried <= MAX_DETOURS && v.goal) plan(ctx, v, goal, false);
    if (tried >= MAX_DETOURS) delete m.verif;
    if (!m.chemin) return;
  }
  if (m.tourne) {
    follow(ctx, v, 0, 0, true);
    if (v.speed === 0 && !checking) turnToPath(ctx, v);
    return;
  }
  const path = pathOf(v)!;
  const i = m.rang = nearestIndex(path, v.pos, m.rang ?? 0);
  const off = Math.hypot(path.x[i] - v.pos.x, path.z[i] - v.pos.z);
  if (off > 8) {
    // Sorti de sa route : on en trace une autre.
    delete m.chemin;
    m.prochainPlan = now + 0.5;
    follow(ctx, v, v.speed, v.steer, false);
    return;
  }
  if (path.left[i] < 1 || (path.left[i] < D.arriveRadius && Math.abs(v.speed) < 0.5)) {
    follow(ctx, v, 0, v.steer, true);
    if (v.speed === 0) finish(ctx, v, driver, distance(v.pos, goal) <= D.arriveRadius * 2 || path.left[i] < 1);
    return;
  }

  const cruise = topSpeed(ctx, v) * (driver.faction === 'equipe' ? D.clickSpeedMult : 1);
  if ((ctx.state.time.tick + v.id) % 2 === 0 || m.libre === undefined) lookAhead(ctx, v, path, i, driver);
  const free = m.libre ?? 0;
  let want = Math.min(cruise, path.speed[i] * Math.sqrt(weatherMult(ctx.state, 'gripMult')));
  want = Math.min(want, Math.sqrt(2 * specOf(v).braking * SOFT * Math.max(0, free - 0.8)));
  const { turnRadius } = specOf(v), steer = pursue({ x: v.pos.x, z: v.pos.z, h: v.heading }, path, i, m.evite ?? 0, Math.abs(v.speed), turnRadius);
  follow(ctx, v, want, steerFor(ctx, v, steer / turnRadius, 'souple'), want < 0.3);

  // Il veut avancer et n'avance pas : autre chemin, ou manœuvre.
  if (Math.abs(v.speed) < 0.4) {
    m.coince = (m.coince ?? 0) + ctx.dt;
    if (m.coince > STUCK_AFTER) {
      m.coince = 0;
      m.essais = (m.essais ?? 0) + 1;
      if (m.essais > MAX_TRIES) { finish(ctx, v, driver, distance(v.pos, goal) <= D.arriveRadius * 2); return; }
      if (m.essais > 2) {
        // Ça ne passe pas par là : le prochain tracé évite cet endroit.
        const s = shapeOf(v.model), p = fromLocal(v, s.l / 2 + 1.5, 0);
        blockedAt(m, p);
      }
      plan(ctx, v, goal, m.essais % 2 === 1 || m.essais > 2);
      m.tourne = true;
    }
  } else {
    m.coince = 0;
    if (Math.abs(v.speed) > 5) m.essais = 0;
  }
}

/** Ce qu'un tracé contourne : les véhicules autour, et les endroits où ça ne passe pas. */
function wallsFor(ctx: SimContext, v: Vehicle): Disc[] {
  const discs = discsAround(ctx, v, 60);
  for (const part of vm(v).bouches?.split(';') ?? []) {
    const [x, z] = part.split(',').map(Number);
    discs.push({ x, z, r: 1.5, vx: 0, vz: 0, soft: false, id: 0 });
  }
  return discs;
}
function plan(ctx: SimContext, v: Vehicle, goal: Vec2, hard: boolean): boolean {
  const m = vm(v), discs = wallsFor(ctx, v);
  delete m.manoeuvre; delete m.libre; delete m.tourne;
  m.rang = 0;
  // Court et derrière : une marche arrière vaut mieux qu'un demi-tour.
  const near = distance(v.pos, goal);
  const list = streetPath(ctx, v, goal, discs, hard) ?? (hard ? streetPath(ctx, v, goal, discs, false) : null);
  if (!list || list.length < 2) {
    if (!list || near > D.arriveRadius * 2) return false;
    list.push({ ...list[0] });
  }
  m.chemin = encode(list);
  const path = pathOf(v)!;
  // Par la sortie suivante, le trajet est bien plus long que la distance : il a le temps de le faire.
  if (!m.trajet) { m.trajet = true; m.finA = Math.max(m.finA ?? 0, ctx.state.time.now + 60 + path.left[0] / 6); }
  m.verif = 0;
  m.neuf = true;
  const ahead = Math.min(path.n - 1, 5);
  const bearing = Math.abs(angleDelta(v.heading, headingTo(v.pos, { x: path.x[ahead], z: path.z[ahead] })));
  const flow = Math.abs(angleDelta(v.heading, Math.atan2(path.tx[ahead], path.tz[ahead])));
  if (bearing > 1.2 || (near > NEAR && flow > BEHIND)) m.tourne = true;
  return true;
}

function targetsAt(path: Path, from: number): Target[] {
  const list: Target[] = [];
  for (let i = from; i < path.n && i < from + 26; i += 2) list.push({ x: path.x[i], z: path.z[i], h: Math.atan2(path.tx[i], path.tz[i]) });
  return list;
}
/** À l'arrêt, mal placé : demi-tour ou créneau jusqu'au chemin, ou marche arrière jusqu'au but s'il est proche. */
function turnToPath(ctx: SimContext, v: Vehicle): void {
  const m = vm(v), path = pathOf(v)!;
  delete m.tourne;
  delete m.libre;
  const discs = discsAround(ctx, v, 14);
  const end = { x: path.x[path.n - 1], z: path.z[path.n - 1] };
  let arcs: string | null = null;
  if (distance(v.pos, end) <= NEAR) arcs = manoeuvre(ctx, v, [{ ...end, h: null }], 1.2, discs, 600);
  if (!arcs) {
    // Déjà coincé ici : on vise au-delà du passage étroit, pas l'endroit où l'on est.
    const from = Math.min(path.n - 1, nearestIndex(path, v.pos, 0) + ((m.essais ?? 0) > 1 ? 7 : 0));
    const targets = targetsAt(path, from);
    arcs = manoeuvre(ctx, v, targets, 0.9, discs, from > 0 && (m.essais ?? 0) > 1 ? 1000 : 1500);
    if (!arcs && from > 0 && (m.essais ?? 0) > 1) arcs = manoeuvre(ctx, v, targetsAt(path, nearestIndex(path, v.pos, 0)), 0.9, discs, 900);
  }
  if (arcs) { m.manoeuvre = arcs; m.arc = 0; m.fait = 0; }
  else {
    // Aucune manœuvre propre : il se dégage en frottant, surtout en arrière.
    const tries = m.essais = (m.essais ?? 0) + 1;
    m.degage = [-1, -2, -3, 1][(tries >> 1) % 4];
    m.degageA = ctx.state.time.now + 1.6;
  }
}

/** Commence une manœuvre calculée ailleurs (demi-tour d'un civil). */
export function startManoeuvre(v: Vehicle, arcs: string): void {
  const m = vm(v);
  m.manoeuvre = arcs; m.arc = 0; m.fait = 0; m.coince = 0;
}

/** Secondes pendant lesquelles un civil qui manœuvre pousse celui qui reste planté devant lui. */
const PUSH_FOR = 4;
/** Suit les arcs au centimètre. `fini` : la dernière pose est atteinte. `bloque` : quelque chose est arrivé depuis. */
export function stepManoeuvre(ctx: SimContext, v: Vehicle, soft: readonly Disc[]): 'suit' | 'fini' | 'bloque' {
  const m = vm(v), { turnRadius, reverseSpeed, civil } = specOf(v), spec = v.mode === 'conduit' ? specOf(v) : civil, shape = shapeOf(v.model), { dt } = ctx;
  v.slip = v.spin = v.hold = 0;
  const arcs = m.manoeuvre!.split(';').map((a) => a.split(',').map(Number) as [number, number]);
  let i = m.arc ?? 0, done = m.fait ?? 0;
  const k = TIGHT / turnRadius;
  const [dir, steer] = arcs[i];
  let ahead = ARC - done;
  for (let j = i + 1; j < arcs.length && arcs[j][0] === dir; j++) ahead += ARC;
  // Un mètre et demi devant : quelqu'un, ou une voiture arrivée entre-temps ?
  // Quelqu'un qui reste planté là finit poussé, sans mal à cette allure.
  const { now: time } = ctx.state.time, civilian = v.mode !== 'conduit';
  // Un civil le pousse pour de bon, sans s'arrêter à chaque centimètre.
  if (civilian && (m.coince ?? 0) >= 0.9) m.pousse = time + PUSH_FOR;
  const pushing = civilian && time < (m.pousse ?? 0);
  const discs = [...discsAround(ctx, v, shape.l / 2 + 3), ...((m.coince ?? 0) < 0.9 && !pushing ? soft : [])];
  const here = poseOf(v);
  const now = touch(ctx, here, shape, discs).depth;
  const p = { ...here };
  let j = i, rest = done, blocked = false;
  for (let s = 0; s < 3 && j < arcs.length && arcs[j][0] === dir; s++) {
    const step = Math.min(0.5, ARC - rest);
    movePose(p, dir * step, arcs[j][1] * k, shape.pivot);
    rest += step;
    if (rest >= ARC - 1e-6) { j++; rest = 0; }
    if (touch(ctx, p, shape, discs).depth > Math.max(SKIN + RUB, now + U.planSlack)) { blocked = true; break; }
  }
  // Un civil qui manœuvre au milieu des gens va assez lentement pour n'en renverser aucun.
  const calm = civilian && soft.some((o) => distance(o, v.pos) < shape.l / 2 + 3) ? TRAFFIC.runOver.minSpeed * 0.8 : SLOW;
  const top = dir > 0 ? calm : Math.min(calm, reverseSpeed);
  const want = blocked ? 0 : dir * Math.min(top, Math.sqrt(2 * spec.braking * SOFT * ahead) + 0.3);
  const slowing = want * v.speed < 0 || Math.abs(want) < Math.abs(v.speed);
  const rate = (slowing ? spec.braking : spec.acceleration) * dt;
  v.speed += clamp(want - v.speed, -rate, rate);
  v.braking = slowing;
  v.steer += clamp(steer - v.steer, -STEER_BACK * dt, STEER_BACK * dt);
  if (blocked) {
    if (v.speed * dir > 0) v.speed = 0;
    m.coince = (m.coince ?? 0) + dt;
    if (m.coince < 1.5) return 'suit';
    m.coince = 0;
    delete m.manoeuvre;
    return 'bloque';
  }
  m.coince = 0;
  let left = Math.max(0, v.speed * dir) * dt;
  Object.assign(p, here);
  while (left > 0 && i < arcs.length && arcs[i][0] === dir) {
    const step = Math.min(left, ARC - done);
    movePose(p, dir * step, arcs[i][1] * k, shape.pivot);
    left -= step;
    done += step;
    if (done >= ARC - 1e-6) { i++; done = 0; }
  }
  if (left > 0) v.speed = 0;
  v.pos.x = p.x; v.pos.z = p.z; v.heading = p.h;
  m.arc = i; m.fait = done;
  if (i < arcs.length) return 'suit';
  delete m.manoeuvre;
  return 'fini';
}

function nearestIndex(path: Path, p: Vec2, from: number): number {
  let best = Math.min(from, path.n - 1), bestD = Infinity;
  const first = Math.max(0, from - 2), last = from === 0 ? Math.min(path.n, 30) : Math.min(path.n, from + 14);
  for (let i = first; i < last; i++) {
    const d = (path.x[i] - p.x) ** 2 + (path.z[i] - p.z) ** 2;
    if (d < bestD) { best = i; bestD = d; }
  }
  return best;
}

const NOTHING: readonly Disc[] = [];
const VERIFY_STEP = 60, MAX_DETOURS = 4;
/** Faux si l'endroit était déjà noté : le détour coûte plus cher que d'essayer. */
function blockedAt(m: ReturnType<typeof vm>, p: Vec2): boolean {
  const list = m.bouches ? m.bouches.split(';') : [];
  if (list.some((q) => { const [x, z] = q.split(',').map(Number); return Math.hypot(x - p.x, z - p.z) < 1; })) return false;
  list.push(`${p.x.toFixed(1)},${p.z.toFixed(1)}`);
  m.bouches = list.slice(-6).join(';');
  return true;
}
/** Roule en pensée sur la suite du chemin, sans la circulation. Vrai si la voiture touche : l'endroit est noté. */
function verify(ctx: SimContext, v: Vehicle, path: Path, m: ReturnType<typeof vm>): boolean {
  const shape = shapeOf(v.model), { turnRadius } = specOf(v);
  // Le départ se règle en manœuvre, pas ici.
  const first = Math.max(m.verif!, 6);
  let i = first;
  if (i >= path.n - 3) { delete m.verif; return false; }
  const p: Pose3 = { x: path.x[i], z: path.z[i], h: Math.atan2(path.tx[i], path.tz[i]) }, filled = onceSolid(ctx);
  // On part d'un peu avant pour être déjà dans le virage.
  for (let s = 0; s < VERIFY_STEP; s++) {
    while (i < path.n - 1 && (path.x[i + 1] - p.x) ** 2 + (path.z[i + 1] - p.z) ** 2 < (path.x[i] - p.x) ** 2 + (path.z[i] - p.z) ** 2) i++;
    if (path.left[i] < 2) { delete m.verif; return false; }
    movePose(p, STEP, pursue(p, path, i, 0, Math.min(path.speed[i], 6), turnRadius) / turnRadius, shape.pivot);
    if (s > 2 && touch(ctx, p, shape, NOTHING, filled).depth > 0.12) {
      if (blockedAt(m, p)) return true;
      delete m.verif;
      return false;
    }
  }
  // Elle tourne en rond sans avancer : la suite se règle en roulant, jamais en attendant à l'arrêt.
  if (i === first) delete m.verif; else m.verif = i;
  return false;
}

/** Braquage pour rejoindre le chemin, décalé de `offset` vers la gauche. */
function pursue(p: Pose3, path: Path, index: number, offset: number, speed: number, radius: number): number {
  const reach = clamp(2.6 + 0.5 * speed, 3.2, 12);
  let i = index;
  while (i < path.n - 1 && path.left[index] - path.left[i] < reach) i++;
  // Au-delà du bout, on prolonge tout droit ; le décalage s'efface en arrivant.
  const extra = reach - (path.left[index] - path.left[i]);
  const side = offset * Math.min(1, path.left[i] / 6);
  const over = i === path.n - 1 ? Math.max(0, extra) : 0;
  const x = path.x[i] + path.tz[i] * side + path.tx[i] * over, z = path.z[i] - path.tx[i] * side + path.tz[i] * over;
  const dist = Math.max(1, Math.hypot(x - p.x, z - p.z));
  const alpha = clamp(angleDelta(p.h, Math.atan2(x - p.x, z - p.z)), -Math.PI / 2, Math.PI / 2);
  return clamp(((2 * Math.sin(alpha)) / dist) * radius, -1, 1);
}

const REACH_MIN = 7, STEP = 1;
/** Plus loin que ça, en mètres, un pas de deux mètres suffit. */
const NEARBY = 14;
/** Essaie quelques décalages et garde le plus dégagé, avec une préférence pour la voie et pour le choix d'avant. */
function lookAhead(ctx: SimContext, v: Vehicle, path: Path, index: number, driver: Unit): void {
  const m = vm(v), spec = specOf(v), shape = shapeOf(v.model);
  const speed = Math.abs(v.speed);
  const reach = clamp(stopDistance(speed, spec.braking * SOFT) + 5, REACH_MIN, K.autoReach);
  const discs = discsAround(ctx, v, reach + 8);
  // Un passant qui ne bouge pas ne retient pas la voiture pour toujours.
  if ((m.coince ?? 0) < STUCK_AFTER / 2) discs.push(...people(ctx, v, driver, reach + 2));
  // Les décalages repassent des dizaines de fois sur les mêmes cases.
  const filled = onceSolid(ctx), slack = touch(ctx, poseOf(v), shape, discs, filled).depth;
  const past = m.evite ?? 0, pace = Math.max(speed, 4), limit = gripOf(ctx, v), corner = Math.sqrt(weatherMult(ctx.state, 'gripMult'));
  const top = Math.max(pace, topSpeed(ctx, v) * (driver.faction === 'equipe' ? D.clickSpeedMult : 1));
  const p: Pose3 = { x: 0, z: 0, h: 0 };
  const moved = discs.map((c) => ({ ...c }));
  let best = 0, bestScore = -Infinity, bestFree = 0;
  for (const offset of past ? [past, ...OFFSETS.filter((o) => o !== past)] : OFFSETS) {
    p.x = v.pos.x; p.z = v.pos.z; p.h = v.heading; p.level = v.pos.level;
    let i = index, free = reach, fast = pace, t = 0;
    for (let s = 0, step = STEP; s < reach;) {
      step = s < NEARBY ? STEP : STEP * 2;
      s += step;
      while (i < path.n - 1 && (path.x[i + 1] - p.x) ** 2 + (path.z[i + 1] - p.z) ** 2 < (path.x[i] - p.x) ** 2 + (path.z[i] - p.z) ** 2) i++;
      if (path.left[i] < 0.5) break;
      const steer = pursue(p, path, i, offset, fast, spec.turnRadius);
      movePose(p, step, clamp(steer / spec.turnRadius, -limit / (fast * fast), limit / (fast * fast)), shape.pivot);
      t += step / fast;
      // Il accélère ou freine en route, comme le fera la vraie voiture.
      fast = clamp(path.speed[i] * corner, Math.sqrt(Math.max(9, fast * fast - 2 * spec.braking * SOFT * step)), Math.min(top, Math.sqrt(fast * fast + 2 * spec.acceleration * step)));
      for (let c = 0; c < discs.length; c++) { moved[c].x = discs[c].x + discs[c].vx * t; moved[c].z = discs[c].z + discs[c].vz * t; }
      if (touch(ctx, p, shape, moved, filled).depth > Math.max(SKIN, s < 3 ? slack : 0) + 0.01) { free = s - step; break; }
    }
    const score = free * 1.2 - Math.abs(offset) * 0.9 - Math.abs(offset - past) * 0.35;
    if (score > bestScore) { best = offset; bestScore = score; bestFree = free; }
    if (offset === 0 && free >= reach) { best = 0; bestFree = free; break; }
  }
  m.evite = best;
  // Tout est dégagé jusqu'où l'on regarde : pas de limite.
  m.libre = bestFree >= reach ? 99 : bestFree;
}

/** Copie l'ordre du conducteur dans la voiture. Sans ordre, elle garde son but. */
export function readOrder(ctx: SimContext, v: Vehicle, driver: Unit): void {
  const o = driver.order, m = vm(v);
  if (o?.type === 'conduire') {
    if (m.butX === o.to.x && m.butZ === o.to.z && v.goal) return;
    // L'IA change d'avis souvent : un petit écart attend le prochain tracé permis.
    const now = ctx.state.time.now;
    if (v.goal && driver.faction !== 'equipe' && now < (m.prochainPlan ?? 0)) return;
    clearDrive(v);
    v.goal = { ...o.to };
    v.input = { throttle: 0, steer: 0, brake: false };
    m.butX = o.to.x; m.butZ = o.to.z;
    m.prochainPlan = 0;
  } else if (v.goal) clearDrive(v);
}
