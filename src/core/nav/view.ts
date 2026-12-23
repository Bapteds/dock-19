/**
 * La seule conversion entre monde et carte. Pour l'interface (mini-carte, grande carte, repères du bord) et pour le rendu.
 * Pure. Même convention que `Renderer.cameraYaw` : « haut » = (-sin, -cos) au sol, « droite » = (cos, -sin).
 */
import type { MapView, Vec2 } from '../types';

/** Point du monde -> pixels, depuis le coin haut gauche de la carte. Peut sortir du cadre. */
export function toMap(view: MapView, p: Vec2): { x: number; y: number } {
  const dx = p.x - view.center.x, dz = p.z - view.center.z, c = Math.cos(view.yaw), s = Math.sin(view.yaw);
  return { x: view.width / 2 + (dx * c - dz * s) * view.scale, y: view.height / 2 + (dx * s + dz * c) * view.scale };
}
/** Pixels -> point du monde. Inverse exact de `toMap`. */
export function fromMap(view: MapView, x: number, y: number): Vec2 {
  const u = (x - view.width / 2) / view.scale, v = (y - view.height / 2) / view.scale, c = Math.cos(view.yaw), s = Math.sin(view.yaw);
  return { x: view.center.x + u * c + v * s, z: view.center.z - u * s + v * c };
}
/** Angle d'un `heading` du monde sur la carte : 0 = vers le haut, sens horaire, en radians. Pour dessiner une flèche. */
export function headingOnMap(view: MapView, heading: number): number {
  return Math.PI - heading + view.yaw;
}
/** Ramène un point hors du cadre sur son bord, à `margin` pixels. `edge` : vrai s'il a fallu le ramener. */
export function pinToEdge(view: MapView, at: { x: number; y: number }, margin: number): { x: number; y: number; edge: boolean } {
  const cx = view.width / 2, cy = view.height / 2, dx = at.x - cx, dy = at.y - cy;
  const k = Math.min(1, (cx - margin) / Math.max(1e-6, Math.abs(dx)), (cy - margin) / Math.max(1e-6, Math.abs(dy)));
  return { x: cx + dx * k, y: cy + dy * k, edge: k < 1 };
}
