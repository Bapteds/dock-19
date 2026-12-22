/** Part de chaque quartier en tout point de la carte. Le passage de l'un à l'autre prend la largeur d'une avenue. */
import { districtAt } from '../core/query';
import type { MapDef } from '../core/types';

/** Demi-largeur du passage, en mètres. */
const HALF = 9;

export interface Zones {
  /** Entre 0 et 1, une valeur par case. La Banlieue est ce qui reste. */
  port: Float32Array;
  centre: Float32Array;
  at(x: number, z: number): { port: number; centre: number };
}

export function zonesOf(map: MapDef): Zones {
  const { width: W, depth: D } = map;
  const port = new Float32Array(W * D), centre = new Float32Array(W * D);
  if (map.streetIds.some((id) => map.streets[id].districtId !== 'banlieue')) {
    for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) {
      const id = districtAt(map, { x: x + 0.5, z: z + 0.5 });
      if (id === 'port') port[z * W + x] = 1; else if (id === 'centre') centre[z * W + x] = 1;
    }
    const temp = new Float32Array(W * D);
    // Deux moyennes glissantes à la suite : une pente douce aux deux bouts.
    for (const field of [port, centre]) for (const r of [HALF >> 1, HALF >> 1]) for (const [step, line, n, lines] of [[1, W, W, D], [W, 1, D, W]]) {
      for (let l = 0; l < lines; l++) {
        const at = (i: number) => field[l * line + Math.min(n - 1, Math.max(0, i)) * step];
        let sum = 0;
        for (let i = -r; i <= r; i++) sum += at(i);
        for (let i = 0; i < n; i++) { temp[l * line + i * step] = sum / (2 * r + 1); sum += at(i + r + 1) - at(i - r); }
      }
      field.set(temp);
    }
  }
  return {
    port, centre,
    at(x, z) {
      const o = Math.min(D - 1, Math.max(0, Math.floor(z))) * W + Math.min(W - 1, Math.max(0, Math.floor(x)));
      return { port: port[o], centre: centre[o] };
    },
  };
}
