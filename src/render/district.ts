/**
 * Ambiance de chaque quartier en tout point de la carte : part du Port et du Centre-ville, la Banlieue est ce qui reste. Le passage de l'un à
 * l'autre prend la largeur d'une avenue. Un quartier choisit son ambiance par `DistrictDef.look`.
 */
import { inContour, inRect } from '../core/query';
import type { MapDef } from '../core/types';

/** Une valeur tous les tant de mètres, lue entre les points. */
const STEP = 4;

export interface Zones { at(x: number, z: number): { port: number; centre: number } }

export function zonesOf(map: MapDef): Zones {
  const W = Math.ceil(map.width / STEP) + 1, D = Math.ceil(map.depth / STEP) + 1, port = new Float32Array(W * D), centre = new Float32Array(W * D);
  const rects = map.districts.flatMap((d) => d.rects.map((rect) => ({ rect, look: d.look, contour: d.contour })));
  for (let j = 0; j < D; j++) for (let i = 0; i < W; i++) {
    const p = { x: map.x0 + i * STEP, z: map.z0 + j * STEP }, look = rects.find((r) => inRect(p, r.rect) && (!r.contour || inContour(r.contour, p)))?.look;
    if (look === 'port') port[j * W + i] = 1; else if (look === 'centre') centre[j * W + i] = 1;
  }
  // Deux moyennes de suite sur les points voisins : une pente douce aux deux bouts.
  const temp = new Float32Array(W * D);
  for (const field of [port, centre]) for (const step of [1, W, 1, W]) {
    for (let o = 0; o < field.length; o++) {
      const i = step === 1 ? o % W : Math.floor(o / W), n = step === 1 ? W : D, a = i ? field[o - step] : field[o], b = i < n - 1 ? field[o + step] : field[o];
      temp[o] = field[o] * 0.5 + (a + b) * 0.25;
    }
    field.set(temp);
  }
  return {
    at(x, z) {
      const u = Math.max(0, Math.min(W - 1.001, (x - map.x0) / STEP)), v = Math.max(0, Math.min(D - 1.001, (z - map.z0) / STEP)), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, o = j * W + i;
      const read = (f: Float32Array) => (f[o] * (1 - a) + f[o + 1] * a) * (1 - b) + (f[o + W] * (1 - a) + f[o + W + 1] * a) * b;
      return { port: read(port), centre: read(centre) };
    },
  };
}
