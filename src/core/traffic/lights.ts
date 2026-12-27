import { TRAFFIC } from '../../data';
import type { Junction } from '../types';

/**
 * Couleur du feu pour les voies de ce tour (`Lane.phase`). Fonction pure du temps : rien à sauvegarder, le rendu l'appelle aussi.
 */
export function lightAt(junction: Junction, phase: number, now: number): 'vert' | 'orange' | 'rouge' {
  const { green, orange, allRed } = TRAFFIC.lights;
  const turn = green + orange + allRed, n = junction.phases;
  const t = (now + junction.offset + (phase ? n - phase : 0) * turn) % (n * turn);
  return t < green ? 'vert' : t < green + orange ? 'orange' : 'rouge';
}
