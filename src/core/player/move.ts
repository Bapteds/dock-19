/**
 * Déplacement du personnage. Fonctions pures, partagées par la simulation et le rendu : le rendu part du dernier pas simulé
 * et rejoue le temps écoulé depuis avec la même formule. À la fin du pas, les deux tombent au même endroit.
 * Pour que ce soit vrai, la position est une fonction continue de `dt` : on s'arrête au contact d'un mur, sans rebond.
 */
import { MEN, PLAYER } from '../../data';
import { angleDelta, headingTo } from '../query';
import { PLAYER_ID, type GameState, type PlayerIntent, type Unit, type Vec2 } from '../types';

/** Ce que `movePlayer` fait avancer. Dans la simulation : `unit.pos`, `player.velocity`, `unit.heading`. */
export interface PlayerBody { pos: Vec2; velocity: Vec2; heading: number }
/** Vrai si on ne peut pas être dans cette case. Dans le jeu : `!isWalkable(state, map, { cx, cz })`. */
export type Blocked = (cx: number, cz: number) => boolean;

export function idleIntent(): PlayerIntent {
  return { move: { x: 0, z: 0 }, aim: null, run: false, crouch: false, aiming: false, attack: false };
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

/** Vitesse visée, en m/s : allure, traits et objets, jambe blessée, charge. */
export function playerSpeed(unit: Unit, intent: PlayerIntent, burdened: boolean): number {
  const { move, wounds } = PLAYER;
  let v = intent.crouch ? move.crouch : intent.aiming ? move.aim : intent.run ? move.run : move.walk;
  v *= unit.stats.speed / MEN.baseSpeed;
  if (unit.wounds.jambe > 0) v *= wounds.legSpeedMult;
  if (burdened || unit.carrying !== null) v *= wounds.carrySpeedMult;
  return v;
}

/** Avance `body` de `dt` secondes, au plus un pas de simulation. Ne lit rien d'autre que ses arguments. */
export function movePlayer(body: PlayerBody, intent: PlayerIntent, speed: number, blocked: Blocked, dt: number): void {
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

  const goal = intent.aim && Math.hypot(intent.aim.x - pos.x, intent.aim.z - pos.z) > 0.2 ? headingTo(pos, intent.aim)
    : length > 0 ? Math.atan2(intent.move.x, intent.move.z) : body.heading;
  const turn = angleDelta(body.heading, goal), most = turnSpeed * dt;
  body.heading = Math.abs(turn) <= most ? goal : body.heading + Math.sign(turn) * most;
}

/** Un axe : avance jusqu'au contact. Bloqué par un simple coin, la distance perdue sert à le contourner. */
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
  velocity[axis] = 0;
  if (solid(cell, mid)) return;
  const need = s0 < mid && solid(cell, s0) ? mid + radius + 1e-6 - pos[side] : mid + 1 - radius - 1e-6 - pos[side];
  const dodge = Math.sign(need) * Math.min(Math.abs(need), Math.abs(move - free));
  const near = Math.floor(pos[side] + dodge + Math.sign(need) * radius);
  if (!(axis === 'x' ? blocked(Math.floor(pos.x), near) : blocked(near, Math.floor(pos.z)))) pos[side] += dodge;
}
