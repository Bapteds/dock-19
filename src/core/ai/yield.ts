/**
 * La circulation laisse de la place au joueur. Décision seulement : `traffic/flow.ts` l'applique, borne l'écart à la place libre et ne s'en sert pas dans
 * un croisement. Une voiture se serre à droite quand il arrive vite derrière elle, quand il vient en face sur sa voie, ou quand il klaxonne derrière.
 *
 * Branchement essayé dans `think`, juste avant « Quelqu'un reste planté devant » (`f.boss = hurried(state)`, une fois par pas ; `serre` dans `common.ts`) :
 *   const way = f.boss && !called && !scared && mem.range === undefined && mem.depasse === undefined && here.junction === null ? makeWay(ctx.state, v, f.boss) : null;
 *   if (way) {
 *     if (mem.serre === undefined) mem.serre = Math.max(way.side, -pullRight(ctx, v.model, here, Math.min(here.length - 1, lane.at + 4)));
 *     mem.ecartVoulu = mem.serre;
 *     want = Math.min(want, top * way.pace);
 *   } else if (mem.serre !== undefined) { delete mem.serre; mem.ecartVoulu = 0; }
 */
import { PLAYER_ID, type GameState, type Vehicle } from '../types';

export interface MakeWay {
  /** Écart voulu à la voie, en mètres, comme `memo.ecart` : négatif = vers la droite. */
  side: number;
  /** Part de son allure à garder. */
  pace: number;
}
// Réglages de structure.
/** Elle réagit quand il sera sur elle dans ce temps, en secondes, et s'il gagne au moins `CLOSING` m/s. */
const TIME = 2.5, CLOSING = 2;
/** Un klaxon s'entend à cette distance devant lui, et compte encore ce temps après. */
const HORN_REACH = 28, HORN_KEEP = 1.5;
/** Il est dans son dos : écart de côté en mètres, écart de cap en radians. En face, il faut qu'il soit sur sa voie. */
const LANE = 3.6, FACING_LANE = 2, ANGLE = 0.6;
const ASIDE = -1.1, SLOW = 0.75, SLOW_FACING = 0.5;

/** La voiture où se trouve le joueur, si elle roule ou klaxonne. À lire une fois par pas. */
export function hurried(state: GameState): Vehicle | null {
  const boss = state.mission?.units.find((u) => u.manId === PLAYER_ID);
  const car = boss && boss.vehicleId !== null ? state.traffic.vehicles.find((v) => v.id === boss.vehicleId) ?? null : null;
  return car && (Math.abs(car.speed) > CLOSING || car.hornUntil > 0) ? car : null;
}
/** Ce que fait `v`, sur sa voie, devant `car` (`hurried`). null : rien. */
export function makeWay(state: GameState, v: Vehicle, car: Vehicle): MakeWay | null {
  if (v === car) return null;
  const sin = Math.sin(car.heading), cos = Math.cos(car.heading), dx = v.pos.x - car.pos.x, dz = v.pos.z - car.pos.z;
  const ahead = dx * sin + dz * cos, side = Math.abs(dx * cos - dz * sin);
  if (ahead <= 0 || side > LANE) return null;
  const same = Math.cos(v.heading - car.heading), limit = Math.cos(ANGLE);
  if (Math.abs(same) < limit) return null;
  const closing = car.speed - v.speed * same;
  if (same > 0) {
    const honks = state.time.now < car.hornUntil + HORN_KEEP && ahead < HORN_REACH;
    return honks || (closing > CLOSING && ahead < closing * TIME) ? { side: ASIDE, pace: SLOW } : null;
  }
  return side < FACING_LANE && car.speed > CLOSING && ahead < closing * TIME ? { side: ASIDE, pace: SLOW_FACING } : null;
}
