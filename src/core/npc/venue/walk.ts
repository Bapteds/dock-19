/** Aller quelque part et y rester un moment, dans un lieu. Personne n'est jamais planté : bloqué trop longtemps, il passe à la suite. */
import { distance } from '../../query';
import type { Mind, Unit, Vec2 } from '../../types';
import { go, hold, num, type Scene } from '../common';

const TRIES = 4, LONGEST = 45;

/** `arrive` : il y est. `bloque` : il n'y arrivera pas. */
export function reach(s: Scene, { memo }: Mind, u: Unit, at: Vec2, near: number): 'route' | 'arrive' | 'bloque' {
  if (distance(u.pos, at) <= near) { hold(s, u); forgetWalk(memo); return 'arrive'; }
  memo.versA ??= s.now;
  if (s.now - num(memo, 'versA') > LONGEST) return 'bloque';
  if (u.path.length && distance(u.path[u.path.length - 1], at) < 1.5) return 'route';
  memo.versN = num(memo, 'versN') + 1;
  return (!go(s, u, at, false) && num(memo, 'versN') > TRIES) || num(memo, 'versN') > TRIES * 4 ? 'bloque' : 'route';
}
export function forgetWalk(memo: Mind['memo']): void {
  delete memo.versA;
  delete memo.versN;
}
