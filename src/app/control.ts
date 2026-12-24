/** Passage du clavier et de la souris à la commande `player_intent`. Pur. Propriétaire : dev-ui (rédigé par architecte). */
import type { GameState, PlayerIntent, Vec2 } from '../core/types';
import type { ViewState } from './api';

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
