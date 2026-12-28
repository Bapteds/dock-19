/** Eau des fontaines : gouttes en cloche, du jet au bassin. Calculées sans mémoire, d'après l'heure de l'image : ni liste ni appel de dessin en plus. */
import type { Vec2 } from '../core/types';
import type { Fx } from './fx';
import type { Rgb } from './marks';
import { U } from './shared';

/** Filets d'eau autour du jet, gouttes par filet. */
const ARCS = 9, DROPS = 7;
/** Départ et bassin, en mètres : lus sur le modèle `fontaine`. Élan vers le haut et vers dehors, en m/s. */
const SPOUT = 3.05, POOL = 0.84, UP = 1.9, OUT = 2.5, G = 9.8;
const FALL = (UP + Math.sqrt(UP * UP + 2 * G * (SPOUT - POOL))) / G;
/** Au-delà de cette hauteur de vue, une goutte fait moins d'un pixel. */
const FAR_VIEW = 50;

export function playFountains(at: readonly Vec2[], focus: Vec2, view: number, fx: Fx): void {
  if (view > FAR_VIEW) return;
  const t = U.uTime.value, day = U.uDay.value, tone: Rgb = [0.5 + 0.5 * day, 0.85 + 0.2 * day, 1.05 + 0.1 * day];
  for (const p of at) {
    if (Math.abs(p.x - focus.x) > view * 1.6 + 5 || Math.abs(p.z - focus.z) > view * 1.6 + 5) continue;
    for (let i = 0; i < ARCS; i++) for (let k = 0; k < DROPS; k++) {
      const n = i * DROPS + k, s = ((t / FALL + k / DROPS + i * 0.37) % 1) * FALL, a = (i / ARCS) * Math.PI * 2 + 0.09 * Math.sin(n * 7.3 + Math.floor(t / FALL + k / DROPS + i * 0.37) * 2.1);
      const r = 0.12 + OUT * s * (0.94 + 0.06 * Math.sin(n * 3.1)), y = SPOUT + UP * s - (G * s * s) / 2;
      fx.dot(p.x + Math.sin(a) * r, y, p.z + Math.cos(a) * r, 0.07 + 0.05 * (s / FALL), tone, 0.75);
    }
  }
}
