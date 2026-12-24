/**
 * Le téléphone dans sa main : l'objet, la posture et la lueur de l'écran sur son visage. Propriétaire : dev-rendu (vague 2).
 * Appelé à chaque image seulement si `PHONE_OPEN`. Rangé (`isPhoneOut` faux), sortir tout de suite : aucun objet, aucun calcul.
 * Travail à faire : docs/TELEPHONE-CONSIGNES.md, « dev-rendu ».
 */
import { Group } from 'three';
import type { Frame } from '../app/api';
import type { HeroPose } from './avatar';

export class HeldPhone {
  /** Déjà dans la scène. Vide : aucun appel de dessin. */
  readonly group = new Group();
  update(_frame: Frame | null, _pose: HeroPose | null, _realDt: number): void {}
  /** Autre partie, autre sortie : rien ne reste en main. */
  clear(): void {}
}
