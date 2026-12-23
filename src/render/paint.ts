/**
 * Couleurs de carrosserie. Une voiture garée est fondue dans le décor, une voiture qui roule est instanciée : les deux
 * prennent leur couleur dans la palette commune, pour que rien ne change quand on la vole.
 */
import { Color, Vector3 } from 'three';
import { TRAFFIC } from '../data';
import { parkedTint } from '../core/query';
import type { AssetId, MapObject } from '../core/types';
import type { Library, Part } from './assets';

/** `Vehicle.tint`, ternes exprès : la voiture volée doit être la seule à attirer l'œil. 0 : couleur du modèle. */
const TINTS = [undefined, '#6b7078', '#2a3d52', '#5c2a28', '#23262b', '#3a4a40', '#8c8672', '#4a4453'];
/** Les autres ont une livrée. */
const PAINTED = new Set<string>(['voiture_a', 'voiture_b', 'voiture_c', 'voiture_sport', 'voiture_tout_terrain']);

export const tintHex = (model: AssetId, tint: number): string | undefined => (PAINTED.has(model) ? TINTS[tint % TINTS.length] : undefined);

export const swatchOf = (p: Part, i: number): number => Math.floor(p.uv[i * 2 + 1] * 8) * 8 + Math.floor(p.uv[i * 2] * 8);

/** Couleur de carrosserie d'un modèle : celle qui couvre le plus de surface. */
export function bodySwatch(parts: readonly Part[]): number {
  const area = new Map<number, number>(), a = new Vector3(), b = new Vector3(), c = new Vector3();
  for (const p of parts) if (!p.neon && !p.node) for (let i = 0; i < p.index.length; i += 3) {
    a.fromArray(p.pos, p.index[i] * 3); b.fromArray(p.pos, p.index[i + 1] * 3).sub(a); c.fromArray(p.pos, p.index[i + 2] * 3).sub(a);
    const s = swatchOf(p, p.index[i]);
    area.set(s, (area.get(s) ?? 0) + b.cross(c).length());
  }
  return [...area].sort((x, y) => y[1] - x[1])[0]?.[0] ?? -1;
}

/** Couleur de la palette la plus proche. */
export function nearestSwatch(lib: Library, hex: string): number {
  const c = new Color(hex);
  let best = 0, gap = Infinity;
  for (let i = 0; i < 64; i++) {
    // Écart sur les racines : proche de ce que voit l'œil.
    const d = (Math.sqrt(lib.colors[i * 3]) - Math.sqrt(c.r)) ** 2 + (Math.sqrt(lib.colors[i * 3 + 1]) - Math.sqrt(c.g)) ** 2 + (Math.sqrt(lib.colors[i * 3 + 2]) - Math.sqrt(c.b)) ** 2;
    if (d < gap) { best = i; gap = d; }
  }
  return best;
}

/** Remplacement de couleur d'une voiture garée, ou null si elle garde celle du modèle. */
export function parkedPaint(lib: Library, o: MapObject): { from: number; to: number } | null {
  const hex = tintHex(o.asset, parkedTint(o.id, TRAFFIC.tints));
  return hex ? { from: bodySwatch(lib.model(o.asset).parts), to: nearestSwatch(lib, hex) } : null;
}
