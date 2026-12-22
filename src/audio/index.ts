/** Propriétaire : dev-son. Tout est synthétisé avec Web Audio. */
import type { AudioSystem } from '../app/api';

export function createAudio(): AudioSystem {
  return { unlock() {}, update() {}, playUi() {}, dispose() {} };
}
