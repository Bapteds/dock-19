/** Les gens que le joueur doit voir en face de lui : habitant surpris, tenu en joue ou endormi. Rien ne s'écrit sur eux. */
import { distance } from '../core/query';
import type { GameState, Unit, Vec2, Vehicle } from '../core/types';
import { ASSETS } from '../data';
import { hero } from './direct';
import { store } from './store';

/** En pixels. */
export interface Area { l: number; t: number; r: number; b: number }
/** Mètres autour de lui où une étiquette peut les couvrir. */
const AROUND = 12;
/** Demi-largeur d'un corps, et hauteur jusqu'au signe posé au-dessus de sa tête, en mètres. */
const HALF = 0.5, TALL = 2.45;
/** Couché, il a les pieds à son point d'attache et la tête derrière, comme dans `render/minds.ts`. */
const LYING = 1.6;

export function faced(s: GameState): Unit[] {
  const me = hero(s);
  if (!me || me.vehicleId !== null) return [];
  return s.mission!.units.filter((u) => {
    const mind = s.npc.minds[u.id];
    return mind !== undefined && u !== me && u.life === 'actif' && u.visible && u.vehicleId === null
      && (mind.residentId !== null || mind.mode === 'alerte') && distance(u.pos, me.pos) <= AROUND;
  });
}
/** Menacé en ce moment : pas encore décidé, ou les mains levées. */
export function isHeldUp(s: GameState, u: Unit): boolean {
  const mind = s.npc.minds[u.id];
  return mind?.mode === 'alerte' && (mind.reaction === null || mind.reaction === 'obeir' || mind.reaction === 'faire_semblant');
}
export const placeOf = (u: Unit, alpha: number): Vec2 => ({
  x: u.prevPos.x + (u.pos.x - u.prevPos.x) * alpha, z: u.prevPos.z + (u.pos.z - u.prevPos.z) * alpha,
});
/** Place d'un corps à l'écran, de ses pieds au signe au-dessus de sa tête. */
export function areaOf(s: GameState, u: Unit, alpha: number): Area {
  const { renderer } = store.api, p = placeOf(u, alpha), lying = s.npc.minds[u.id]?.asleep === true;
  const feet = renderer.project(p, 0), top = renderer.project(p, lying ? 1.2 : TALL), metre = Math.abs(feet.y - renderer.project(p, 1).y);
  const area = { l: feet.x - HALF * metre, r: feet.x + HALF * metre, t: top.y, b: feet.y + 0.2 * metre };
  if (!lying) return area;
  const head = renderer.project({ x: p.x - Math.sin(u.heading) * LYING, z: p.z - Math.cos(u.heading) * LYING }, 0);
  return {
    l: Math.min(area.l, head.x - HALF * metre), r: Math.max(area.r, head.x + HALF * metre),
    t: Math.min(area.t, head.y - metre), b: Math.max(area.b, head.y + 0.2 * metre),
  };
}
/** Place d'une voiture à l'écran, du sol au toit. */
export function carArea(v: Vehicle, alpha: number): Area {
  const { renderer } = store.api, [w, h, l] = ASSETS[v.model].size, sin = Math.sin(v.heading), cos = Math.cos(v.heading);
  const x = v.prevPos.x + (v.pos.x - v.prevPos.x) * alpha, z = v.prevPos.z + (v.pos.z - v.prevPos.z) * alpha;
  const area = { l: Infinity, t: Infinity, r: -Infinity, b: -Infinity };
  for (const a of [-l / 2, l / 2]) for (const b of [-w / 2, w / 2]) for (const y of [0, h]) {
    const p = renderer.project({ x: x + sin * a + cos * b, z: z + cos * a - sin * b }, y);
    area.l = Math.min(area.l, p.x); area.r = Math.max(area.r, p.x); area.t = Math.min(area.t, p.y); area.b = Math.max(area.b, p.y);
  }
  return area;
}
/** Pixels carrés communs. */
export const common = (a: Area, b: Area): number =>
  Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t));
