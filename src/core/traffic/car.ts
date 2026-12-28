/**
 * Le modèle de conduite, vu de haut. Pur : ne connaît ni la partie, ni la carte, ni le hasard. Même départ, même résultat.
 *
 * L'essieu arrière avance de `speed` et glisse de `slip`. Tourner fait pivoter la caisse, l'élan garde sa direction : l'écart entre les
 * deux est la glissade, que le pneu arrière reprend. Le frein à main lui retire son adhérence (`hold`).
 */
import { TRAFFIC, type DriveStyleData, type VehicleData } from '../../data';
import { clamp } from '../query';
import type { Disc, Pose3, Shape } from './common';

const S = TRAFFIC.driving, K = TRAFFIC.car;
/**
 * Contact avec un obstacle, en mètres (`car.contact`). `TOUCH` : ignoré. `REST` : appui laissé, le contact dure d'un pas à l'autre, sans rebond
 * ni tremblement. `SUNK` : au-delà, elle serait dans le mur et reprend sa place d'avant. `SQUEEZE` : serrée des deux côtés, elle passe quand même.
 * `EASE` : sortie par partie de pas d'un obstacle apparu sous elle, sans être éjectée. `CREEP`, `STILL` : dans un coin, sous ce déplacement ou
 * cette vitesse (m/s), elle ne bouge pas. `NOSE`, `NOSE_ARC` : rotation au plus par contact, en radians, puis chemin du nez.
 * `CORNER`, `FACING` : produit de deux directions de mur, sous lequel ils font un coin, puis se font face.
 */
const {
  ignore: TOUCH, rest: REST, max: SUNK, squeeze: SQUEEZE, easeOut: EASE, creep: CREEP, stop: STILL, noseTurn: NOSE, noseTravel: NOSE_ARC,
  cornerDot: CORNER, facingDot: FACING,
} = K.contact;
const TRIES = 6;

export interface CarBody {
  x: number; z: number; h: number;
  /** m/s vers l'avant, puis vers la gauche ; rad/s ; adhérence arrière perdue, 0 à 1 ; roues avant, -1 à 1. */
  speed: number; slip: number; spin: number; hold: number; steer: number;
}
export interface CarInput {
  /** -1 (recule) à 1. */
  gas: number;
  /** 0 à 1. */
  brake: number;
  /** -1 à 1, positif = à gauche. */
  steer: number;
  /** Frein à main. */
  hand: boolean;
  /** Touche tout ou rien : le braquage monte. Sinon les roues suivent la demande. */
  keys: boolean;
  /** Multiplie la vitesse maximale. */
  top: number;
}
/** Autre voiture : peut bouger. `ref` désigne ce qu'on touche, `mass` en tonnes. */
export interface Mover extends Disc { mass: number; ref: object }
export interface CarContact { depth: number; nx: number; nz: number; /** Cercle touché, compté depuis le centre, et son écart à gauche. */ at: number; side: number; disc: Disc | null }
export interface CarWorld {
  /** Adhérence du temps qu'il fait. */
  wet: number;
  onRoad(x: number, z: number): boolean;
  touch(p: Pose3): CarContact;
  /** Voitures proches. Leur vitesse change dès qu'on les pousse. */
  movers: Mover[];
}
/** Ce qu'elle a touché pendant ce pas. Une ligne par chose, `ref` null pour un mur. */
export interface CarHit {
  ref: object | null;
  /** Vitesse de rapprochement la plus forte, et ce qu'elle a perdu, en m/s. */
  speed: number; lost: number;
  /** Vitesse donnée à l'autre, et point du choc. */
  gx: number; gz: number; x: number; z: number;
}

/** Plus forte accélération de côté, en m/s² : la même pour `stepCar`, le tracé et la vue du pilote automatique. */
export const gripAt = (spec: VehicleData, style: DriveStyleData, wet: number, road: boolean): number => spec.grip * style.grip * wet * (road ? 1 : S.offroadGrip);
/** Rotation permise à cette allure, en rad/s. */
export const turnLimit = (spec: VehicleData, grip: number, speed: number): number => Math.min(speed / spec.turnRadius, grip / Math.max(1, speed));

const STRIDE = 0.7;
const partsOf = (b: CarBody, dt: number): number => Math.max(S.subSteps, Math.ceil((Math.hypot(b.speed, b.slip) * dt) / STRIDE));
/** Un pas de voiture, en `subSteps` parties au moins. Change `b` et rend les chocs. `keep` : part du raccrochage gardée quand on tient la glissade. */
export function stepCar(b: CarBody, input: CarInput, spec: VehicleData, style: DriveStyleData, keep: number, shape: Shape, world: CarWorld, dt: number): CarHit[] {
  // Vite, des petits pas : jamais plus de `STRIDE` mètres entre deux contrôles, sinon une barrière se traverse.
  const hits: CarHit[] = [], n = partsOf(b, dt), sub = dt / n, { gas, brake, hand } = input;
  const road = world.onRoad(b.x, b.z), top = spec.maxSpeed * input.top * (road ? 1 : spec.offroad), grip = gripAt(spec, style, world.wet, road);
  steerWheels(b, input, style, dt);
  for (let i = 0; i < n; i++) {
    let u = b.speed;
    const pace = Math.abs(u);
    // 1. Moteur, élan, freins. Dans un virage à la limite, le moteur ne fait plus qu'entretenir l'allure.
    const bend = Math.abs(b.steer) * clamp((u * u) / (spec.turnRadius * grip), 0, 1);
    if (brake > 0) u -= Math.sign(u) * Math.min(pace, spec.braking * world.wet * brake * sub);
    else if (gas > 0 && !hand) { if (u < top) u += spec.acceleration * gas * (1 - S.scrub * bend) * Math.min(1, (1 - u / top) * 4 + 0.1) * sub; }
    else if (gas < 0 && !hand) { if (u > -spec.reverseSpeed) u += spec.acceleration * K.reverseGas * gas * sub; }
    else u -= Math.sign(u) * Math.min(pace, (S.coast * pace + S.coastMin + (pace < K.stopBelow ? K.stopDrag : 0)) * sub);
    const locks = hand && pace > S.handbrakeFrom;
    if (hand) u -= Math.sign(u) * Math.min(Math.abs(u), (locks ? style.handDrag : spec.braking * K.handStop) * world.wet * sub);
    // Trop vite pour l'herbe : elle ralentit sans à-coup.
    if (u > top) u = Math.max(top, u - S.offroadSlow * sub);
    // 2. L'arrière lâche d'un coup, et raccroche peu à peu. Gaz et volant tenus, la glissade dure.
    const angle = Math.atan2(b.slip, Math.max(1, Math.abs(u))), lost = 1 - style.handGrip;
    const holding = gas > 0 && b.steer !== 0 && Math.abs(angle) > K.driftFrom;
    b.hold = locks ? lost : Math.max(0, b.hold - (sub / style.regrip) * lost * (holding ? keep : 1));
    // 3. Rotation visée, bornée par l'adhérence, rejointe en `yaw` secondes.
    let goal = b.steer * turnLimit(spec, grip * (1 + (style.handTurn - 1) * Math.min(1, b.hold / lost)), Math.abs(u)) * (u < 0 ? -1 : 1);
    // Redressement : trop de travers, ou volant lâché, elle revient vers sa course.
    const over = Math.abs(angle) - style.alignFrom;
    // En marche arrière, l'élan est derrière : redresser, c'est tourner de l'autre côté, sinon un choc la fait tournoyer.
    const way = u < 0 ? -1 : 1;
    if (over > 0) goal += Math.sign(angle) * over * style.align * 2 * way;
    if (!input.steer) goal += angle * style.align * 0.5 * way;
    b.spin += (goal - b.spin) * (1 - Math.exp(-sub / style.yaw));
    // 4. La caisse tourne, l'élan non. Le pneu arrière reprend l'écart, et en rend une part vers l'avant.
    if (b.spin && presses(b, world, shape.pivot)) b.spin = 0;
    const turn = b.spin * sub, c = Math.cos(turn), k = Math.sin(turn), side = b.slip * c - u * k, before = Math.hypot(u, b.slip);
    u = u * c + b.slip * k;
    const w = side - Math.sign(side) * Math.min(Math.abs(side), grip * S.rearGrip * spec.slide * (1 - b.hold) * sub);
    u += Math.sign(u) * (before - Math.hypot(u, w)) * (b.hold < 0.01 && Math.abs(w) < 0.5 ? 1 : gas > 0 ? style.push : 0);
    // 5. Elle avance, puis glisse le long de ce qu'elle touche.
    const h2 = b.h + turn, mid = b.h + turn / 2, { pivot } = shape;
    const v = { x: Math.sin(mid) * u + Math.cos(mid) * w, z: Math.cos(mid) * u - Math.sin(mid) * w };
    const p: Pose3 = { x: b.x + (Math.sin(h2) - Math.sin(b.h)) * pivot + v.x * sub, z: b.z + (Math.cos(h2) - Math.cos(b.h)) * pivot + v.z * sub, h: h2 };
    const met = collide(p, b, v, spec.mass, shape, world, hits);
    if (met) {
      b.speed = v.x * Math.sin(p.h) + v.z * Math.cos(p.h);
      b.slip = v.x * Math.cos(p.h) - v.z * Math.sin(p.h);
      // Redressée par le mur : elle ne se rabat pas aussitôt dessus.
      if ((p.h - h2) * b.spin < 0) b.spin = 0;
      // Calée dans un coin : elle tient sa place au lieu de trembler.
      if (met === 2 && Math.hypot(p.x - b.x, p.z - b.z) < CREEP) { p.x = b.x; p.z = b.z; p.h = b.h; b.spin = 0; }
    } else {
      b.speed = Math.abs(u) < 0.02 && !gas ? 0 : u;
      b.slip = b.speed === 0 && Math.abs(w) < 0.05 ? 0 : w;
    }
    b.x = p.x; b.z = p.z; b.h = p.h;
    if (b.speed === 0 && b.slip === 0) b.spin = 0;
  }
  return hits;
}

/** Appuyée contre un obstacle, tourner de ce côté y ferait entrer le nez ou l'arrière. */
function presses(b: CarBody, world: CarWorld, pivot: number): boolean {
  const { depth, nx, nz, at, side } = world.touch({ x: b.x, z: b.z, h: b.h });
  return depth > REST / 2 && b.spin * ((at + pivot) * (Math.cos(b.h) * nx - Math.sin(b.h) * nz) - side * (Math.sin(b.h) * nx + Math.cos(b.h) * nz)) < 0;
}

/** Touche enfoncée : une part du braquage tout de suite, le reste en montant. Lâchée : retour rapide. */
function steerWheels(b: CarBody, { steer, keys }: CarInput, style: DriveStyleData, dt: number): void {
  const back = S.steerReturn * dt;
  if (!keys) { b.steer += clamp(steer - b.steer, -back, back); return; }
  if (steer * b.steer < 0) b.steer = 0;
  const now = Math.abs(b.steer), want = Math.abs(steer);
  if (want <= now) b.steer = Math.sign(b.steer) * Math.max(want, now - back);
  else b.steer = Math.sign(steer) * Math.min(want, now < style.bite ? style.bite : now + style.turn * dt);
}

/** Corps sans conducteur, poussé : il glisse et tourne sur lui-même jusqu'à l'arrêt. */
export function slideCar(b: CarBody, drag: number, mass: number, shape: Shape, world: CarWorld, dt: number): CarHit[] {
  const hits: CarHit[] = [], n = partsOf(b, dt), sub = dt / n, sin = Math.sin(b.h), cos = Math.cos(b.h);
  const v = { x: sin * b.speed + cos * b.slip, z: cos * b.speed - sin * b.slip };
  for (let i = 0; i < n; i++) {
    const pace = Math.hypot(v.x, v.z), left = pace > 0 ? Math.max(0, 1 - (drag * sub) / pace) : 0;
    v.x *= left; v.z *= left;
    b.spin *= Math.exp(-sub * K.spinDrag);
    const p: Pose3 = { x: b.x + v.x * sub, z: b.z + v.z * sub, h: b.h + b.spin * sub };
    if (collide(p, b, v, mass, shape, world, hits)) b.spin *= 0.5;
    b.x = p.x; b.z = p.z; b.h = p.h;
  }
  b.speed = v.x * Math.sin(b.h) + v.z * Math.cos(b.h);
  b.slip = v.x * Math.cos(b.h) - v.z * Math.sin(b.h);
  return hits;
}

/** Sort `p` de ce qu'il touche. Un mur ôte la vitesse qui entre dedans ; une voiture la partage selon les masses. 0 : aucun contact. 2 : calée dans un coin. */
function collide(p: Pose3, from: { x: number; z: number; h: number }, v: { x: number; z: number }, mass: number, shape: Shape, world: CarWorld, hits: CarHit[]): 0 | 1 | 2 {
  let hit: 0 | 1 | 2 = 0, sunk = 0, nose = 0, ax = 0, az = 0, pushes = false;
  for (let i = 0; i < TRIES; i++) {
    let { depth, nx, nz, at, side, disc } = world.touch(p);
    if (depth <= TOUCH) return hit;
    if (!hit && depth > SUNK) {
      const was = world.touch(from).depth;
      sunk = was > SUNK ? was - EASE : 0;
      ({ depth, nx, nz, at, side, disc } = world.touch(p));
    }
    // Un coin rentrant : ce que le premier mur laisse, le second le prend. Elle s'y cale, sans pivoter de l'un à l'autre.
    const corner = hit > 0 && nx * ax + nz * az < CORNER;
    if (!hit) { hit = 1; ax = nx; az = nz; }
    // Serrée des deux côtés d'un cheveu : elle frotte et passe, au lieu de rester prise.
    if (corner && depth <= SQUEEZE && nx * ax + nz * az < FACING) {
      const into = Math.min(0, v.x * nx + v.z * nz);
      v.x -= nx * into; v.z -= nz * into;
      return hit;
    }
    // Aligner le nez l'a mis contre l'autre mur : il reste où il était.
    if (corner && nose) { p.h -= nose; nose = 0; hit = pushes ? 1 : 2; continue; }
    if (depth <= Math.max(TOUCH, sunk)) return hit;
    const out = depth - Math.max(sunk, REST);
    p.x += nx * out; p.z += nz * out;
    const closing = -((v.x - (disc?.vx ?? 0)) * nx + (v.z - (disc?.vz ?? 0)) * nz);
    if (closing <= 0) continue;
    const mover = disc && 'ref' in disc ? (disc as Mover) : null, other = mover?.mass ?? 0, before = Math.hypot(v.x, v.z);
    pushes ||= !!mover;
    const lost = mover ? (closing * (1 + K.bounce) * other) / (mass + other) : closing;
    v.x += nx * lost; v.z += nz * lost;
    const after = Math.hypot(v.x, v.z);
    // De biais, le mur dévie l'élan au lieu de le manger.
    const kept = !mover && after > 0 && closing < before * K.glance ? 1 + (K.wallKeep * (before - after)) / after : 1;
    const rub = kept * Math.max(0, 1 - (K.wallRub * closing) / Math.max(4, after));
    v.x *= rub; v.z *= rub;
    if (corner && !pushes && v.x * ax + v.z * az < STILL) { v.x = v.z = 0; hit = 2; }
    // Le nez s'aligne sur ce qu'il touche au lieu de s'y planter.
    // Autant de chemin pour le nez d'un bus que pour celui d'une voiture.
    const most = Math.min(NOSE, NOSE_ARC / Math.abs(at || 1)), swing = corner || hit === 2 ? 0 : clamp(at * (Math.cos(p.h) * nx - Math.sin(p.h) * nz) * K.noseAlign * Math.min(1, closing / 3), -most - nose, most - nose);
    p.h += swing; nose += swing;
    // Tourner l'éloigne déjà du mur : elle s'en écarte d'autant moins, et y reste appuyée au lieu de rebondir dessus.
    const gain = Math.min(out, Math.max(0, swing * (at * (Math.cos(p.h) * nx - Math.sin(p.h) * nz) - side * (Math.sin(p.h) * nx + Math.cos(p.h) * nz))));
    p.x -= nx * gain; p.z -= nz * gain;
    let line = hits.find((o) => o.ref === (mover?.ref ?? null));
    if (!line) hits.push((line = { ref: mover?.ref ?? null, speed: 0, lost: 0, gx: 0, gz: 0, x: 0, z: 0 }));
    line.speed = Math.max(line.speed, closing);
    line.lost = Math.max(line.lost, lost);
    line.x = p.x + Math.sin(p.h) * at - nx * shape.r; line.z = p.z + Math.cos(p.h) * at - nz * shape.r;
    if (!mover) continue;
    const given = (closing * (1 + K.bounce) * mass) / (mass + other);
    line.gx -= nx * given; line.gz -= nz * given;
    for (const o of world.movers) if (o.ref === mover.ref) { o.vx -= nx * given; o.vz -= nz * given; }
  }
  // Pris entre deux obstacles : jamais plus enfoncé qu'avant.
  const left = world.touch(p).depth;
  if (left > SUNK && left > world.touch(from).depth) { p.x = from.x; p.z = from.z; p.h = from.h; v.x = v.z = 0; }
  return hit;
}
