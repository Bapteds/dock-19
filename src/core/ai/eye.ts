/** Ce que le joueur a sous les yeux : une manœuvre qu'il ne voit pas ne sert à rien. Propriétaire : dev-ia. */
import { distance, isActive } from '../query';
import type { Unit, Vec2 } from '../types';
import { lineOfSight } from '../world';
import type { Brain } from './common';

/** Rayon que l'image montre à coup sûr autour de lui, en mètres : la vue de combat fait 26 m de haut, inclinée à 43 degrés. */
export const SCREEN = 18;

/** Le personnage du joueur. Sans lui, l'homme de l'équipe le plus au milieu. */
export function eyeOf(b: Brain): Unit | null {
  if (b.boss) return b.boss;
  const team = b.active.filter((u) => u.faction === 'equipe' && isActive(u));
  if (!team.length) return null;
  const mid = team.reduce((c, u) => ({ x: c.x + u.pos.x / team.length, z: c.z + u.pos.z / team.length }), { x: 0, z: 0 });
  return team.reduce((p, u) => (distance(u.pos, mid) < distance(p.pos, mid) ? u : p));
}
/** Dans l'image, et vu par l'équipe à cet instant. */
export const onScreen = (u: Unit, eye: Vec2): boolean => u.visible && distance(u.pos, eye) <= SCREEN;

/** Un des hommes du joueur a ce point sous les yeux. */
export const inView = (b: Brain, p: Vec2): boolean => b.active.some((u) => u.faction === 'equipe' && lineOfSight(b.ctx.state, b.ctx.map, u.pos, p));

/** Mètres d'un trajet (un point par mètre) que le joueur peut voir : dans l'image, et sous les yeux d'un de ses hommes. */
export function shown(b: Brain, route: Vec2[], eye: Vec2): number {
  return route.filter((p) => distance(p, eye) <= SCREEN && inView(b, p)).length;
}
