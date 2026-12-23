/** « Taille de l'interface » : un seul nombre multiplie tout, dans `style.css`. Le choix est gardé dans `Settings.uiScale`. */
import type { UiScale } from '../app/api';

export const SCALE_NAMES: Record<UiScale, string> = { petite: 'Petite', moyenne: 'Moyenne', grande: 'Grande' };

export function applyScale(scale: UiScale): void {
  document.documentElement.dataset.taille = scale;
}
