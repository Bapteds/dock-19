/** Passage du clavier et de la souris aux commandes `player_intent` et `drive`. Pur. Propriétaire : dev-ui (rédigé par architecte). */
import { angleDelta, clamp } from '../core/query';
import type { DriveInputAide } from '../core/traffic';
import type { DriveInput, GameState, PlayerIntent, Vec2, Vehicle } from '../core/types';
import { driveSettings, type DriveSettings, type Settings, type ViewState } from './api';

/** Seule règle qui choisit entre contrôle direct et ordres. Relue à chaque image par `game.ts`. */
export function controlOf(state: GameState): ViewState['control'] {
  // Arrêté, il ne donne plus d'ordres : la partie rechargée en pause reste sur sa garde à vue.
  return state.phase === 'mission' && state.mission?.sortie?.player === true && (!state.time.paused || state.player.status.kind === 'arrete') ? 'direct' : 'ordres';
}

/** Direction au sol pour des touches lues à l'écran : `right` et `up` valent -1, 0 ou 1. Longueur 0 ou 1. */
export function moveOf(right: number, up: number, yaw: number): Vec2 {
  const length = Math.hypot(right, up);
  if (length === 0) return { x: 0, z: 0 };
  const s = Math.sin(yaw), c = Math.cos(yaw);
  return { x: (right * c - up * s) / length, z: (-right * s - up * c) / length };
}

const near = (a: Vec2 | null, b: Vec2 | null, gap: number) => a === b || (a !== null && b !== null && Math.hypot(a.x - b.x, a.z - b.z) < gap);

/**
 * Faut-il renvoyer l'intention ? Toujours pour une touche ou un bouton ; pour la visée, seulement si le point a bougé de
 * 5 cm. À comparer avec la dernière envoyée. Le `dispatch` se fait avant `sim.update` de l'image : réponse à l'image suivante.
 */
export function intentChanged(a: PlayerIntent, b: PlayerIntent): boolean {
  return a.run !== b.run || a.crouch !== b.crouch || a.aiming !== b.aiming || a.attack !== b.attack
    || !near(a.move, b.move, 1e-3) || !near(a.aim, b.aim, 0.05);
}

// --- Au volant ----------------------------------------------------------------------------

/** Ajoute l'aide à ce qui part au volant. En « direction », jamais : elle tirerait la voiture hors du cap demandé. */
export function withLane(input: DriveInput, settings: Settings): DriveInputAide {
  const aide = driveSettings(settings).steering === 'direction' ? false : driveSettings(settings).aide;
  return aide === undefined ? { ...input } : { ...input, aide };
}

export const NO_DRIVE: Readonly<DriveInput> = { throttle: 0, steer: 0, brake: false };
/** Écart de cap, en radians, où le volant est à fond ; en dessous de `STRAIGHT`, il est droit. */
const FULL_LOCK = 0.5, STRAIGHT = 0.02;
/** Façon « Direction » : elle recule si l'on pousse à plus de 135° du nez, et repart en avant sous 100°. Entre les deux, rien ne change. */
const BACK_FROM = (135 * Math.PI) / 180, BACK_UNTIL = (100 * Math.PI) / 180;
/** m/s : en dessous, la voiture est arrêtée et peut changer de sens. */
const STOPPED = 0.5;

/**
 * Touches tenues -> gaz, volant et frein. `right` et `up` valent -1, 0 ou 1. À rappeler à chaque image : en « direction », le cap demandé
 * suit la caméra. `backing` : ce que l'appel d'avant a rendu, pour ne pas hésiter entre avancer et reculer.
 */
export function driveOf(
  keys: { right: number; up: number; brake: boolean }, steering: DriveSettings['steering'], car: Pick<Vehicle, 'heading' | 'speed'>, yaw: number, backing: boolean,
): { input: DriveInput; backing: boolean } {
  const { right, up, brake } = keys;
  if (steering === 'volant') return { input: { throttle: up, steer: right ? -right : 0, brake }, backing: false };
  if (!right && !up) return { input: { throttle: 0, steer: 0, brake }, backing: false };
  const to = moveOf(right, up, yaw), wanted = Math.atan2(to.x, to.z);
  const gap = angleDelta(car.heading, wanted), back = Math.abs(gap) > (backing ? BACK_UNTIL : BACK_FROM);
  // En marche arrière c'est le coffre qui vise, et la voiture tourne à l'envers du volant.
  const error = back ? angleDelta(car.heading + Math.PI, wanted) : gap, rolling = Math.abs(car.speed) > STOPPED;
  let steer = Math.abs(error) < STRAIGHT ? 0 : clamp(error / FULL_LOCK, -1, 1);
  if (back) steer = rolling && car.speed > 0 ? 0 : -steer; // Elle freine d'abord, bien droite.
  else if (rolling && car.speed < 0) steer = -steer;
  return { input: { throttle: back ? -1 : 1, steer: steer || 0, brake }, backing: back };
}
/** Faut-il renvoyer la conduite ? Toujours pour une touche ; pour le volant, si l'écart est net, ou s'il arrive droit ou à fond. */
export function driveChanged(a: DriveInputAide, b: DriveInputAide): boolean {
  return a.aide !== b.aide || a.throttle !== b.throttle || a.brake !== b.brake
    || (a.steer !== b.steer && (Math.abs(a.steer - b.steer) > 0.05 || b.steer === 0 || Math.abs(b.steer) === 1));
}
