/**
 * Attaque du personnage sous contrôle direct. Propriétaire : dev-joueur (seul fichier de ce dossier qui est à lui).
 * `step.ts` l'appelle à la place des ordres quand `isDirect` est vrai, après blessures, temps de tir et recharge.
 * La place et le regard sont déjà posés par `stepPlayer`. Mêmes règles que les autres : `computeHit`, `readyToFire`, `shoot`.
 */
import type { MissionState, SimContext, Unit } from '../types';
import { mem } from './state';

/** À faire : viser, tirer sur la cible sous le curseur ou vers le sol, frapper, choisir `action`. */
export function stepDirect(ctx: SimContext, _mission: MissionState, unit: Unit): void {
  const { intent, velocity } = ctx.state.player;
  const pace = Math.hypot(velocity.x, velocity.z);
  mem(unit).moving = pace > 0.05;
  unit.action = pace > 0.05 ? (intent.run && !intent.crouch ? 'course' : 'marche') : intent.aiming ? 'vise' : 'repos';
}
