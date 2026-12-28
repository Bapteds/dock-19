/** Une image des cartes affichées, juste après celle de la ville : elles tournent avec la caméra, sans retard. */
import type { Frame } from '../../app/api';
import { traveller } from '../../core/nav';
import { vehicleById } from '../../core/query';
import type { GameState, Vec2 } from '../../core/types';
import { hero } from '../direct';
import { store } from '../store';
import { warmUp } from './base';
import { blips, type Blip } from './blips';
import { districtKnown } from './draw';

type Painter = (frame: Frame) => void;
const painters = new Set<Painter>();
export function onFrame(paint: Painter): () => void {
  painters.add(paint);
  return () => { painters.delete(paint); };
}

let list: Blip[] = [], listAt = -1e9, listFor: GameState | null = null, quiet = 0;
/** La liste des repères, refaite 10 fois par seconde, ou tout de suite après `refresh`. */
export function shownBlips(s: GameState): readonly Blip[] {
  const now = performance.now();
  if (now - listAt >= 100 || listFor !== s) { listAt = now; listFor = s; list = blips(s); }
  return list;
}
export const refresh = (): void => { listAt = -1e9; };

/** Coût du dernier dessin, en millisecondes, pour `clan.store` et les mesures. */
export const cost = { mini: 0, open: 0 };

let warm = false, warmFor: GameState | null = null;
export function frameLoop(frame: Frame): void {
  if (warmFor !== frame.state) { warmFor = frame.state; warm = false; quiet = 0; }
  // Le fond de la grande carte se prépare au calme, quelques morceaux quatre fois par seconde.
  if (!warm && (quiet += frame.realDt) > 0.25) { quiet = 0; warm = warmUp(store.api.map, whereIAm(frame.state, frame.alpha).pos, districtKnown); }
  for (const paint of painters) paint(frame);
}
/** Un quartier vient d'être découvert : son fond change. */
export const rewarm = (): void => { warm = false; refresh(); };

export interface Me { pos: Vec2; heading: number; speed: number; driving: boolean; there: boolean }
/** L'étage est celui de l'arrivée : c'est lui qui dit quel plan montrer. */
const between = (a: Vec2, b: Vec2, k: number): Vec2 => ({ x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, ...(b.level !== undefined && { level: b.level }) });
const turn = (a: number, b: number, k: number): number => a + (((b - a + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI) * k;
/** Où il est, entre deux pas de simulation. `there` faux : personne à montrer, la carte se pose sur la planque ou sur la vue. */
export function whereIAm(s: GameState, alpha: number): Me {
  const u = hero(s);
  if (u) {
    const v = vehicleById(s, u.vehicleId), body = v ?? u;
    return { pos: between(body.prevPos, body.pos, alpha), heading: turn(body.prevHeading, body.heading, alpha), speed: v ? Math.abs(v.speed) : 0, driving: v !== null, there: true };
  }
  return { pos: s.phase === 'mission' ? store.api.renderer.cameraTarget() : traveller(s, store.api.map).pos, heading: 0, speed: 0, driving: false, there: false };
}
export const placeOf = (b: Blip, alpha: number): Vec2 => (b.body ? between(b.body.prevPos, b.body.pos, alpha) : b.pos);
