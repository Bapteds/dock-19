/**
 * Le décor par morceaux de 100 m. Seuls ceux qui entourent la caméra existent : maillages, lumière au sol, matière du sol, relief.
 *
 * Les textures au sol couvrent `RING` × `RING` morceaux et se répètent : le morceau (ix, iz) s'écrit toujours à la place
 * (ix mod RING, iz mod RING), et un point du monde s'y lit par `(p - origine) / SPAN`, sans rien savoir de ce qui est chargé
 * (`U.uLightRect`). Deux morceaux à la même place ne sont jamais chargés ensemble : c'est le rôle de `KEEP`.
 */
import { DataTexture, LinearFilter, NearestFilter, RepeatWrapping, type PixelFormat, type TextureDataType } from 'three';
import type { CellRect, MapDef } from '../core/types';

/** Côté d'un morceau, morceaux par côté dans les textures, et côté couvert, en mètres. */
export const SECTOR = 100, RING = 5, SPAN = SECTOR * RING;
/** Distance de la caméra au bord d'un morceau : il doit être là, on le prépare, on le retire. `KEEP` × 2 + `SECTOR` ne dépasse pas `SPAN`. */
export const NEED = 118, AHEAD = 172, KEEP = 200;

export interface Sector { key: number; ix: number; iz: number; rect: CellRect }

export class Sectors {
  readonly cols: number;
  readonly rows: number;
  constructor(readonly map: Pick<MapDef, 'x0' | 'z0' | 'width' | 'depth'>) {
    this.cols = Math.ceil(map.width / SECTOR); this.rows = Math.ceil(map.depth / SECTOR);
  }
  /** Numéro du morceau sous ce point, -1 hors de la carte. */
  at(x: number, z: number): number {
    const ix = Math.floor((x - this.map.x0) / SECTOR), iz = Math.floor((z - this.map.z0) / SECTOR);
    return ix < 0 || iz < 0 || ix >= this.cols || iz >= this.rows ? -1 : iz * this.cols + ix;
  }
  /** Le même, ramené au bord : un arbre posé un peu dehors appartient au morceau voisin. */
  near(x: number, z: number): number {
    const { map } = this;
    return this.at(Math.max(map.x0, Math.min(map.x0 + map.width - 0.01, x)), Math.max(map.z0, Math.min(map.z0 + map.depth - 0.01, z)));
  }
  sector(key: number): Sector {
    const ix = key % this.cols, iz = (key - ix) / this.cols;
    return { key, ix, iz, rect: { cx: this.map.x0 + ix * SECTOR, cz: this.map.z0 + iz * SECTOR, w: SECTOR, d: SECTOR } };
  }
  /** Morceaux à moins de `reach` mètres, le plus proche d'abord. */
  around(x: number, z: number, reach: number): Sector[] {
    const out: { s: Sector; gap: number }[] = [];
    for (let key = 0; key < this.cols * this.rows; key++) {
      const s = this.sector(key), gap = this.gap(s, x, z);
      if (gap < reach) out.push({ s, gap });
    }
    return out.sort((a, b) => a.gap - b.gap).map((o) => o.s);
  }
  gap({ rect: r }: Sector, x: number, z: number): number {
    return Math.max(r.cx - x, 0, x - r.cx - r.w, r.cz - z, z - r.cz - r.d);
  }
}

/** Points d'une texture qui se répète. `res` : points par mètre. */
export class Torus {
  readonly size: number;
  constructor(private map: Pick<MapDef, 'x0' | 'z0'>, readonly res: number) { this.size = SPAN * res; }
  /** Rang du point (colonne, ligne) compté depuis le coin de la carte, en points. */
  index(i: number, j: number): number { const n = this.size; return (((j % n) + n) % n) * n + (((i % n) + n) % n); }
  col(x: number): number { return Math.floor((x - this.map.x0) * this.res); }
  row(z: number): number { return Math.floor((z - this.map.z0) * this.res); }
  x(i: number): number { return (i + 0.5) / this.res + this.map.x0; }
  z(j: number): number { return (j + 0.5) / this.res + this.map.z0; }
  /** Points du morceau, bornes comprises. */
  box(s: Sector): [i0: number, j0: number, i1: number, j1: number] {
    const n = SECTOR * this.res;
    return [s.ix * n, s.iz * n, s.ix * n + n - 1, s.iz * n + n - 1];
  }
}

export function torusTexture(data: ConstructorParameters<typeof DataTexture>[0], size: number, format: PixelFormat, type: TextureDataType, smooth: boolean, rows = size): DataTexture {
  const t = new DataTexture(data, size, rows, format, type);
  t.magFilter = t.minFilter = smooth ? LinearFilter : NearestFilter;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.unpackAlignment = 1;
  t.onUpdate = () => { t.userData.sent = true; };
  t.needsUpdate = true;
  return t;
}
/** Envoie à la carte graphique les lignes d'un morceau. `n` : valeurs par point, 4 obligatoirement (limite de three.js). */
export function sendRows(t: DataTexture, torus: Torus, [i0, j0, i1, j1]: readonly number[], n: number): void {
  // Tant que la texture n'est jamais partie, tout part d'un coup.
  if (t.userData.sent) for (let j = j0; j <= j1; j++) t.addUpdateRange(torus.index(i0, j) * n, (i1 - i0 + 1) * n);
  t.needsUpdate = true;
}
