/**
 * Sons du téléphone : sonneries, vibreur, message, tonalité, touches. Propriétaire : dev-son (vague 2).
 * Appelé seulement si `PHONE_OPEN`. Travail à faire : docs/TELEPHONE-CONSIGNES.md, « dev-son ».
 */
import type { Frame } from '../app/api';
import type { GameEvent, GameState } from '../core/types';
import type { Engine } from './engine';
import type { Space } from './space';

export class PhoneSounds {
  constructor(readonly engine: Engine, readonly space: Space) {}
  /** Un événement `phone_`. */
  onEvent(_event: GameEvent, _state: GameState): void {}
  /** À chaque image. `dt` 0 en pause : la sonnerie attend. Sonner ou non se lit dans `state.phone.call`, jamais dans une note d'ici. */
  update(_dt: number, _frame: Frame | null): void {}
  /** Autre partie. */
  reset(): void {}
}
