/**
 * Déplacement du personnage. Fonctions pures, partagées par la simulation et le rendu : le rendu part du dernier pas simulé
 * et rejoue le temps écoulé depuis avec la même formule. À la fin du pas, les deux tombent au même endroit.
 * Pour que ce soit vrai, la position est une fonction continue de `dt` : on s'arrête au contact d'un mur, sans rebond.
 */
import { ASSETS, COMBAT, MEN, PLAYER } from '../../data';
import { isPhoneOut, phonePace } from '../phone/read';
import { angleDelta, headingTo } from '../query';
import { apart } from '../world/deck';
import type { Footing } from '../world/geometry';
import { ontoMap, ontoPlan } from '../world/sheet';
import { PLAYER_ID, type GameState, type PlayerIntent, type PlayerState, type Unit, type Vec2 } from '../types';

/** Ce que `movePlayer` fait avancer. Dans la simulation : `unit.pos`, `player.velocity`, `unit.heading`. */
export interface PlayerBody { pos: Vec2; velocity: Vec2; heading: number }
/** Vitesse de côté, en m/s, en dessous de laquelle il va tout droit. */
const DRIFT = 0.05;
/** Part de côté de son élan en dessous de laquelle il va presque tout droit. */
const SLANT = 0.35;
/** Vrai si on ne peut pas être dans cette case. Dans le jeu : `!isWalkable(state, map, { cx, cz })`. */
export type Blocked = (cx: number, cz: number) => boolean;
/** Une carrosserie hors de la grille : centre, orientation, demi-longueur et demi-largeur. */
export interface CarBody { pos: Vec2; heading: number; long: number; wide: number }

/** Voitures proches qui ne sont pas dans la grille : celles qui roulent ou attendent. Les garées y sont déjà. */
export function carsAround(state: GameState, at: Vec2): CarBody[] {
  const near: CarBody[] = [];
  for (const v of state.traffic.vehicles) {
    if (v.mode === 'gare' || v.mode === 'abandonne' || v.mode === 'epave' || apart(v.pos, at)) continue;
    const [w, , l] = ASSETS[v.model].size;
    if (Math.abs(v.pos.x - at.x) < l && Math.abs(v.pos.z - at.z) < l) near.push({ pos: v.pos, heading: v.heading, long: l / 2, wide: w / 2 });
  }
  return near;
}

export function idleIntent(): PlayerIntent {
  return { move: { x: 0, z: 0 }, aim: null, run: false, crouch: false, aiming: false, attack: false };
}

const STILL: Readonly<PlayerIntent> = idleIntent();
/** Mains levées : il ne bouge plus et ne tire plus. Un nouvel appui sur une touche de direction ou d'attaque y met fin. Pure. */
export function hasSurrendered(player: PlayerState): boolean {
  return player.memo.rendu === true;
}
/** Rendu ou déjà arrêté : ni déplacement, ni attaque. Pour `ai` : ne plus lui tirer dessus. Pure. */
export function isHeld(player: PlayerState): boolean {
  return player.status.kind === 'arrete' || hasSurrendered(player);
}
/**
 * Ce qui est vraiment suivi : ses touches, ou rien s'il est tenu. La simulation et l'affichage lisent la même. Téléphone en main : il
 * marche, sans courir, viser ni frapper, et regarde où il va.
 */
export function intentOf(state: GameState): Readonly<PlayerIntent> {
  const { player } = state;
  if (isHeld(player)) return STILL;
  return isPhoneOut(state) ? { ...player.intent, aim: null, run: false, aiming: false, attack: false } : player.intent;
}

/** L'unité du personnage pendant une sortie, sinon null. */
export function playerUnit(state: GameState): Unit | null {
  return state.mission?.units.find((u) => u.manId === PLAYER_ID) ?? null;
}
/** Conduit au clavier et à la souris : à pied, debout, sans ordre. Avec un ordre, `combat` l'exécute comme pour un homme. */
export function isDirect(state: GameState, unit: Unit): boolean {
  return unit.manId === PLAYER_ID && unit.life === 'actif' && unit.vehicleId === null && unit.order === null
    && state.mission?.sortie?.player === true;
}

/** Vitesse visée, en m/s : allure, traits et objets, jambe blessée, charge, téléphone en main. */
export function playerSpeed(state: GameState, unit: Unit, intent: PlayerIntent): number {
  const { move, wounds } = PLAYER;
  let v = intent.crouch ? move.crouch : intent.aiming ? move.aim : intent.run ? move.run : move.walk;
  v *= unit.stats.speed / MEN.baseSpeed;
  if (unit.wounds.jambe > 0) v *= wounds.legSpeedMult;
  if (state.player.bodyId !== null || unit.carrying !== null) v *= wounds.carrySpeedMult;
  return v * phonePace(state);
}

/** Le même, là où il est : dans un étage, il avance et glisse le long de murs qui ont l'angle de l'immeuble. */
export function movePlayerOn({ blocked, tower }: Footing, body: PlayerBody, intent: PlayerIntent, speed: number, dt: number, cars: readonly CarBody[]): void {
  if (!tower) { movePlayer(body, intent, speed, blocked, dt, cars); return; }
  const { angle } = tower, s = Math.sin(angle), c = Math.cos(angle), { pos, velocity } = body;
  const inward = (v: Vec2): Vec2 => ({ x: v.x * c - v.z * s, z: v.x * s + v.z * c });
  const own: PlayerBody = { pos: ontoPlan(tower, pos), velocity: inward(velocity), heading: body.heading - angle };
  movePlayer(own, { ...intent, move: inward(intent.move), aim: intent.aim && ontoPlan(tower, intent.aim) }, speed, blocked, dt);
  const p = ontoMap(tower, own.pos);
  pos.x = p.x; pos.z = p.z;
  velocity.x = own.velocity.x * c + own.velocity.z * s; velocity.z = -own.velocity.x * s + own.velocity.z * c;
  // Même tour qu'avant : l'affichage passe d'un cap à l'autre sans détour.
  body.heading += angleDelta(body.heading, own.heading + angle);
}

/** Avance `body` de `dt` secondes, au plus un pas de simulation. Ne lit rien d'autre que ses arguments. */
export function movePlayer(body: PlayerBody, intent: PlayerIntent, speed: number, blocked: Blocked, dt: number, cars: readonly CarBody[] = []): void {
  const { acceleration, braking, turnSpeed, radius } = PLAYER.move;
  const { pos, velocity } = body;
  const length = Math.hypot(intent.move.x, intent.move.z);
  const scale = length > 0 ? speed / Math.max(1, length) : 0;
  const dx = intent.move.x * scale - velocity.x, dz = intent.move.z * scale - velocity.z;
  const gap = Math.hypot(dx, dz), step = (length > 0 ? acceleration : braking) * dt;
  const k = gap <= step ? 1 : step / gap;
  velocity.x += dx * k;
  velocity.z += dz * k;

  slide(body, 'x', 'z', radius, blocked, dt);
  slide(body, 'z', 'x', radius, blocked, dt);
  for (const car of cars) alongCar(body, car, radius, blocked);

  const goal = intent.aim && Math.hypot(intent.aim.x - pos.x, intent.aim.z - pos.z) > 0.2 ? headingTo(pos, intent.aim)
    : length > 0 ? Math.atan2(intent.move.x, intent.move.z) : body.heading;
  const turn = angleDelta(body.heading, goal), most = turnSpeed * dt;
  body.heading = Math.abs(turn) <= most ? goal : body.heading + Math.sign(turn) * most;
}

/**
 * Contre une carrosserie : il reste au contact et garde sa vitesse le long. Même écart que `aroundVehicles` de `combat`,
 * qui n'a alors plus rien à corriger : sans cela il avancerait et reculerait à chaque pas.
 */
function alongCar({ pos, velocity }: PlayerBody, car: CarBody, radius: number, blocked: Blocked): void {
  const gap = COMBAT.move.separation / 2 + 1e-6, s = Math.sin(car.heading), c = Math.cos(car.heading);
  const dx = pos.x - car.pos.x, dz = pos.z - car.pos.z, along = dx * s + dz * c, across = dx * c - dz * s;
  const outLong = Math.abs(along) - car.long, outWide = Math.abs(across) - car.wide;
  // Normale au contact, dans le repère de la voiture : une face, ou l'arrondi d'un coin.
  let nl = 0, nw = 0, depth: number;
  if (outLong > 0 && outWide > 0) {
    const d = Math.hypot(outLong, outWide);
    nl = outLong / d; nw = outWide / d; depth = gap - d;
  } else if (outWide > outLong) { nw = 1; depth = gap - outWide; } else { nl = 1; depth = gap - outLong; }
  if (depth <= 0) return;
  nl *= Math.sign(along || 1); nw *= Math.sign(across || 1);
  const nx = nl * s + nw * c, nz = nl * c - nw * s, x = pos.x + nx * depth, z = pos.z + nz * depth;
  const inward = velocity.x * nx + velocity.z * nz;
  if (inward < 0) { velocity.x -= inward * nx; velocity.z -= inward * nz; }
  // Coincé entre la voiture et un mur : le mur l'emporte.
  for (const i of [-1, 1]) for (const j of [-1, 1]) if (blocked(Math.floor(x + i * radius), Math.floor(z + j * radius))) return;
  pos.x = x;
  pos.z = z;
}

/**
 * Un axe : avance jusqu'au contact. Bloqué par un coin, un poteau ou une voiture garée de travers (un escalier de cases),
 * la distance perdue sert à le contourner, sans perdre l'élan. Un mur plat arrête net.
 */
function slide(body: PlayerBody, axis: 'x' | 'z', side: 'x' | 'z', radius: number, blocked: Blocked, dt: number): void {
  const { pos, velocity } = body;
  const move = velocity[axis] * dt;
  if (move === 0) return;
  const sign = Math.sign(move);
  const solid = (a: number, s: number) => (axis === 'x' ? blocked(a, s) : blocked(s, a));
  const cell = Math.floor(pos[axis] + move + sign * radius);
  // Déjà à cheval sur cette case : ce n'est pas un obstacle neuf, on ne coince personne.
  if (cell === Math.floor(pos[axis] + sign * radius)) { pos[axis] += move; return; }
  const s0 = Math.floor(pos[side] - radius), s1 = Math.floor(pos[side] + radius), mid = Math.floor(pos[side]);
  let hit = false;
  for (let s = s0; s <= s1; s++) hit ||= solid(cell, s);
  if (!hit) { pos[axis] += move; return; }
  // Tout près du bord sans le toucher : la case suivante reste hors de portée, à l'arrondi près.
  const edge = (sign > 0 ? cell : cell + 1) - sign * (radius + 1e-6);
  const free = sign > 0 ? Math.max(0, Math.min(move, edge - pos[axis])) : Math.min(0, Math.max(move, edge - pos[axis]));
  pos[axis] += free;

  const need = aside(solid, cell, sign, pos[side], radius);
  // Il pousse de l'autre côté : c'est l'autre axe qui le fait avancer. Un reste d'arrondi (cosinus d'un angle droit) n'en est pas un.
  // Presque droit devant, il contourne quand même : sinon une plante l'arrête au milieu d'un palier.
  if (need !== 0 && Math.sign(need) * velocity[side] > -Math.max(DRIFT, Math.abs(velocity[axis]) * SLANT)) {
    const dodge = Math.sign(need) * Math.min(Math.abs(need), Math.abs(move - free));
    if (!solid(Math.floor(pos[axis]), Math.floor(pos[side] + dodge + Math.sign(need) * radius))) {
      pos[side] += dodge;
      // Dégagé, il avance de ce qui reste : sans cela, un élan un peu de travers le ramènerait devant l'obstacle à chaque pas.
      const left = Math.abs(move - free) - Math.abs(dodge), t0 = Math.floor(pos[side] - radius), t1 = Math.floor(pos[side] + radius);
      if (left > 0 && dodge === need && !solid(cell, t0) && !solid(cell, t1)) pos[axis] += sign * left;
      return;
    }
  }
  velocity[axis] = 0;
}

/** Pas de côté, en mètres, qui libère le passage vers la rangée `cell`. 0 : rien à contourner. */
function aside(solid: Blocked, cell: number, sign: number, at: number, radius: number): number {
  const mid = Math.floor(at), gap = radius + 1e-6, from = cell - sign;
  if (!solid(cell, mid)) return solid(cell, Math.floor(at - radius)) ? mid + gap - at : mid + 1 - gap - at;
  const open = (s: number) => !solid(cell, mid + s) && !solid(from, mid + s);
  let best = 0;
  for (const s of [-1, 1]) {
    if (!open(s)) continue;
    const need = s < 0 ? mid - gap - at : mid + 1 + gap - at;
    // Au bord d'un obstacle, devant un poteau, ou sur un escalier de cases. Plus loin du bord d'un mur, on s'arrête.
    const stairs = solid(from, mid - s) || solid(cell + sign, mid + s);
    if (Math.abs(need) > radius * 2 && !stairs && !open(-s)) continue;
    if (best === 0 || Math.abs(need) < Math.abs(best)) best = need;
  }
  return best;
}
