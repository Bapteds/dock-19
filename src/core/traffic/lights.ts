import { TRAFFIC } from '../../data';
import type { Junction } from '../types';

/**
 * Couleur du feu pour les voies de cet axe. Fonction pure du temps : rien à sauvegarder, le rendu l'appelle aussi.
 * `axis` : axe de la voie qui arrive au croisement.
 */
export function lightAt(junction: Junction, axis: 'x' | 'z', now: number): 'vert' | 'orange' | 'rouge' {
  const { green, orange, allRed } = TRAFFIC.lights;
  const half = green + orange + allRed;
  const t = (now + junction.offset + (axis === 'z' ? half : 0)) % (2 * half);
  return t < green ? 'vert' : t < green + orange ? 'orange' : 'rouge';
}
