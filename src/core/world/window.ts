/**
 * Fenêtre de simulation : le carré de carte où l'on cherche des chemins et où les obstacles de la partie comptent. Propriétaire : dev-monde.
 * Elle est tenue dans `mission.area`, donc sauvegardée : une partie rechargée continue à l'identique. Ailleurs, seule la carte nue
 * répond (`geometry.ts`), et les longs trajets suivent les trottoirs (`map.walk`) et les voies (`map.roads`).
 */
import type { CellRect, MapDef, Vec2 } from '../types';

/** Côté de la fenêtre, en mètres. La vieille ville (240 × 190) y tient en entier. */
export const WINDOW = 384;
/** Le joueur s'écarte du centre de plus que cela : la fenêtre se recentre, sur un point de cette grille. */
const LEASH = 96, STEP = 32;
/** Sorti de la vieille ville depuis cette distance, elle le suit. */
const LEAVE = 48;

function around(map: MapDef, x: number, z: number): CellRect {
  const w = Math.min(WINDOW, map.width), d = Math.min(WINDOW, map.depth);
  const cx = Math.max(map.x0, Math.min(map.x0 + map.width - w, Math.round(x - w / 2))), cz = Math.max(map.z0, Math.min(map.z0 + map.depth - d, Math.round(z - d / 2)));
  return { cx, cz, w, d };
}
/** Celle de la vieille ville : tant que le joueur y est, rien n'y change jamais de place. */
export function homeWindow(map: MapDef): CellRect {
  const o = map.origin;
  return around(map, o.cx + o.w / 2, o.cz + o.d / 2);
}
/** La fenêtre pour un joueur en `p`, sachant que `now` est celle du moment. Rend `now` tant qu'elle convient. */
export function windowFor(map: MapDef, p: Vec2, now: CellRect): CellRect {
  const o = map.origin, home = homeWindow(map), atHome = same(now, home), margin = atHome ? LEAVE : 0;
  if (p.x >= o.cx - margin && p.z >= o.cz - margin && p.x < o.cx + o.w + margin && p.z < o.cz + o.d + margin) return atHome ? now : home;
  const size = around(map, p.x, p.z), fits = now.w === size.w && now.d === size.d && !atHome;
  if (fits && Math.abs(p.x - now.cx - now.w / 2) <= LEASH && Math.abs(p.z - now.cz - now.d / 2) <= LEASH) return now;
  const next = around(map, Math.round(p.x / STEP) * STEP, Math.round(p.z / STEP) * STEP);
  // Au bord de la carte, elle ne peut pas aller plus loin.
  return same(next, now) ? now : next;
}
const same = (a: CellRect, b: CellRect) => a.cx === b.cx && a.cz === b.cz && a.w === b.w && a.d === b.d;
