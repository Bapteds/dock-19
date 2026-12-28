/** Eau des fontaines : un bouquet au-dessus de la vasque, des gouttes le long des filets et leur éclat dans le bassin. Sans mémoire, d'après l'heure de l'image, et sans appel de dessin en plus. */
import type { Fx } from './fx';
import type { Rgb } from './marks';
import { U } from './shared';

export interface Fountain { x: number; z: number; /** Cap du modèle : les filets d'eau en dépendent. */ turn: number }

/** Lus sur le modèle `fontaine` (`mobilier_v2.py`), en mètres : le jet, la vasque, et les six filets, du bord de la vasque au bassin. */
const TIP = 3.15, BOWL = 2.42, JETS = 7, PER_JET = 4, UP = 2.3, OUT = 0.85, G = 9.8;
const RIM = 1.14, FOOT = 1.6, POOL = 0.6, STREAMS = 6, PER_STREAM = 5, SPLASH = 4;
const RISE = (UP + Math.sqrt(UP * UP + 2 * G * (TIP - BOWL))) / G, DROP = Math.sqrt((2 * (BOWL - POOL)) / G);
/** Au-delà de cette hauteur de vue, une goutte fait moins d'un pixel. */
const FAR_VIEW = 50;
const noise = (n: number): number => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v); };

export function playFountains(all: readonly Fountain[], focus: { x: number; z: number }, view: number, fx: Fx): void {
  if (view > FAR_VIEW) return;
  const t = U.uTime.value, day = U.uDay.value, tone: Rgb = [0.55 + 0.5 * day, 0.9 + 0.2 * day, 1.1 + 0.1 * day];
  for (const p of all) {
    if (Math.abs(p.x - focus.x) > view * 1.6 + 5 || Math.abs(p.z - focus.z) > view * 1.6 + 5) continue;
    for (let i = 0; i < JETS; i++) for (let k = 0; k < PER_JET; k++) {
      const u = t / RISE + k / PER_JET + i * 0.37, s = (u % 1) * RISE, a = (i / JETS) * 2 * Math.PI + 0.5 * noise(Math.floor(u) + i * 17 + k), r = OUT * s * (0.8 + 0.2 * noise(i * 5 + k));
      fx.dot(p.x + Math.sin(a) * r, TIP + UP * s - (G * s * s) / 2, p.z + Math.cos(a) * r, 0.08, tone, 0.8);
    }
    for (let i = 0; i < STREAMS; i++) {
      const a = p.turn + (Math.PI * (i + 0.5)) / 3, sx = Math.cos(a), sz = -Math.sin(a);
      for (let k = 0; k < PER_STREAM; k++) {
        const s = (t / DROP + k / PER_STREAM + i * 0.29) % 1, r = RIM + (FOOT - RIM) * s;
        fx.dot(p.x + sx * r, BOWL - (BOWL - POOL) * s * s, p.z + sz * r, 0.09, tone, 0.8);
      }
      for (let k = 0; k < SPLASH; k++) {
        const u = t * 2.6 + k / SPLASH + i * 0.41, s = u % 1, b = 2 * Math.PI * noise(Math.floor(u) * 3 + i * 7 + k), r = 0.34 * s;
        fx.dot(p.x + sx * FOOT + Math.sin(b) * r, POOL + 0.9 * s * (1 - s), p.z + sz * FOOT + Math.cos(b) * r, 0.08, tone, 0.8 * (1 - s));
      }
    }
  }
}
