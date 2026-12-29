/** Lumières fixes peintes dans une texture au sol, morceau par morceau. Alpha = occlusion au pied des murs. */
import { DataUtils, HalfFloatType, RGBAFormat, type DataTexture } from 'three';
import { cellIndex, inMap } from '../core/query';
import { CELL_KINDS, type CellRect, type MapDef } from '../core/types';
import { sendRows, Torus, torusTexture, type Sector, type Sectors } from './sectors';

export interface LightSpot { x: number; y: number; z: number; r: number; g: number; b: number; power: number; radius: number; nx?: number; nz?: number }
/** Lumière d'un point d'un intérieur : r, g, b, puis part du ciel. */
export type Tone = (x: number, z: number, out: [number, number, number, number]) => void | false;
type Box = readonly [x0: number, z0: number, x1: number, z1: number];

/** Points par mètre. */
const RES = 3;
const WALL = CELL_KINDS.indexOf('mur');
/** Cette case arrête-t-elle la lumière ? Une rampe de pont est pleine, mais les lampes sont plus hautes qu'elle : elles éclairent sa chaussée. */
const stops = (map: MapDef, x: number, z: number): boolean => { if (!inMap(map, x, z)) return false; const i = cellIndex(map, x, z); return map.cells[i] === WALL && !map.deck.has(i); };

export class LightMap {
  readonly texture: DataTexture;
  private readonly torus: Torus;
  private readonly sum: Float32Array;
  private readonly data: Uint16Array;
  /** Lumières de chaque morceau chargé. Une lumière près d'un bord éclaire aussi le voisin. */
  private spots = new Map<number, LightSpot[]>();
  /** Intérieur ouvert : sa lumière remplace celle de la carte sur ce rectangle. */
  private room: { rect: CellRect; tone: Tone } | null = null;

  constructor(private map: MapDef, private sectors: Sectors) {
    this.torus = new Torus(map, RES);
    const n = this.torus.size ** 2;
    this.sum = new Float32Array(n * 3);
    this.data = new Uint16Array(n * 4);
    this.texture = torusTexture(this.data, this.torus.size, RGBAFormat, HalfFloatType, true);
  }

  /** Un morceau arrive : ses lumières, et celles des voisins qui débordent chez lui. */
  *load(s: Sector, spots: LightSpot[]): Generator<void> {
    const box = this.torus.box(s), [i0, j0, i1, j1] = box;
    for (let j = j0; j <= j1; j++) this.sum.fill(0, this.torus.index(i0, j) * 3, (this.torus.index(i1, j) + 1) * 3);
    // Rempli au fur et à mesure : une construction interrompue ne reprend que ce qu'elle a peint.
    const own: LightSpot[] = [];
    this.spots.set(s.key, own);
    let n = 0;
    for (const l of spots) { for (const k of this.reached(l)) this.paint(l, 1, k); own.push(l); if (++n % 3 === 0) yield; }
    for (const [k, list] of this.spots) if (k !== s.key) for (const l of list) if (this.reached(l).includes(s.key)) { this.paint(l, 1, s.key); if (++n % 3 === 0) yield; }
    yield;
    for (let j = j0; j <= j1; j += 60) { this.shade([i0, j, i1, Math.min(j1, j + 59)]); yield; }
    this.write(box);
    for (const l of spots) for (const k of this.reached(l)) if (k !== s.key) this.write(this.clip(this.bounds(l), k));
  }
  unload(s: Sector): void {
    const spots = this.spots.get(s.key);
    if (!spots) return;
    this.spots.delete(s.key);
    for (const l of spots) for (const k of this.reached(l)) { this.paint(l, -1, k); this.write(this.clip(this.bounds(l), k)); }
  }

  /** Allume (1) ou éteint (-1) des lumières du morceau `key`. */
  toggle(key: number, spots: readonly LightSpot[], sign: 1 | -1): void {
    const own = this.spots.get(key);
    if (!own) return;
    for (const l of spots) {
      if (sign > 0) own.push(l); else { const i = own.indexOf(l); if (i < 0) continue; own.splice(i, 1); }
      for (const k of this.reached(l)) { this.paint(l, sign, k); this.write(this.clip(this.bounds(l), k)); }
    }
  }
  /** Éclaire un intérieur, ou rend le rectangle à la ville avec null. */
  setRoom(room: { rect: CellRect; tone: Tone } | null): void {
    const old = this.room;
    this.room = room;
    for (const r of [old, room]) {
      if (!r) continue;
      // Même pièce, autre lumière : une seule écriture.
      if (r === old && r.rect === room?.rect) continue;
      const box = this.boxOf(r.rect);
      if (r === old) this.shade(box);
      this.write(box);
    }
  }

  private boxOf(r: CellRect): Box {
    const { map } = this;
    return [Math.round((r.cx - map.x0) * RES), Math.round((r.cz - map.z0) * RES), Math.round((r.cx + r.w - map.x0) * RES) - 1, Math.round((r.cz + r.d - map.z0) * RES) - 1];
  }
  private bounds(s: LightSpot): Box {
    const t = this.torus;
    return [t.col(s.x - s.radius), t.row(s.z - s.radius), t.col(s.x + s.radius) + 1, t.row(s.z + s.radius) + 1];
  }
  private clip(b: Box, key: number): Box {
    const c = this.torus.box(this.sectors.sector(key));
    return [Math.max(b[0], c[0]), Math.max(b[1], c[1]), Math.min(b[2], c[2]), Math.min(b[3], c[3])];
  }
  /** Morceaux chargés que cette lumière atteint. */
  private reached(l: LightSpot): number[] {
    const out: number[] = [];
    for (const x of [l.x - l.radius, l.x + l.radius]) for (const z of [l.z - l.radius, l.z + l.radius]) {
      const k = this.sectors.at(x, z);
      if (k >= 0 && !out.includes(k) && this.spots.has(k)) out.push(k);
    }
    return out;
  }
  private wall(x: number, z: number): boolean {
    return stops(this.map, Math.floor(x), Math.floor(z));
  }

  private paint(s: LightSpot, sign: 1 | -1, key: number): void {
    const [i0, j0, i1, j1] = this.clip(this.bounds(s), key), { torus, sum } = this;
    if (i1 < i0 || j1 < j0) return;
    // Cases autour de la lampe, lues une fois : sans mur, aucun rayon à suivre.
    const { map } = this, bx = Math.floor(s.x - s.radius) - 1, bz = Math.floor(s.z - s.radius) - 1, side = Math.ceil(s.radius * 2) + 4, walls = new Uint8Array(side * side);
    let any = false;
    for (let v = 0; v < side; v++) for (let u = 0; u < side; u++) if (stops(map, bx + u, bz + v)) { walls[v * side + u] = 1; any = true; }
    const ox = s.x - bx, oz = s.z - bz;
    // Le rectangle tient dans un morceau : ses lignes se suivent dans la texture.
    const wide = i1 - i0 + 1, across = Float64Array.from({ length: wide }, (_, n) => torus.x(i0 + n) - s.x), r2 = s.radius * s.radius;
    for (let j = j0; j <= j1; j++) for (let n = 0, row = torus.index(i0, j), dz = torus.z(j) - s.z; n < wide; n++) {
      const dx = across[n], d2 = dx * dx + dz * dz, q = d2 / r2;
      if (q >= 1) continue;
      const dist = Math.sqrt(d2);
      // Une enseigne n'éclaire que devant elle.
      const facing = s.nx || s.nz ? Math.min(1, Math.max(0, (dx * (s.nx ?? 0) + dz * (s.nz ?? 0)) / Math.max(dist, 0.3) * 2 + 0.35)) : 1;
      if (!facing) continue;
      if (any) {
        const steps = Math.ceil(dist / 0.45), sx = dx / Math.max(1, steps), sz = dz / Math.max(1, steps);
        let free = false, blocked = false;
        for (let k = 0; k <= steps; k++) if (!walls[Math.floor(oz + sz * k) * side + Math.floor(ox + sx * k)]) free = true; else if (free) { blocked = true; break; }
        if (blocked) continue;
      }
      const f = (sign * facing * s.power * (1 - q) * (1 - q)) / (1 + d2 * 0.07 + s.y * s.y * 0.02), o = (row + n) * 3;
      sum[o] += s.r * f; sum[o + 1] += s.g * f; sum[o + 2] += s.b * f;
    }
  }
  private shade([i0, j0, i1, j1]: Box): void {
    const { torus, map } = this;
    // Cases à moins de deux mètres d'un mur : ailleurs, rien à assombrir.
    const bx = Math.floor(torus.x(i0)), bz = Math.floor(torus.z(j0)), w = Math.floor(torus.x(i1)) - bx + 1, d = Math.floor(torus.z(j1)) - bz + 1, close = new Uint8Array(w * d);
    for (let v = -2; v < d + 2; v++) for (let u = -2; u < w + 2; u++) {
      if (!stops(map, bx + u, bz + v)) continue;
      for (let b = Math.max(0, v - 2); b <= Math.min(d - 1, v + 2); b++) for (let a = Math.max(0, u - 2); a <= Math.min(w - 1, u + 2); a++) close[b * w + a] = 1;
    }
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = torus.x(i), z = torus.z(j);
      if (!close[(Math.floor(z) - bz) * w + Math.floor(x) - bx]) { this.data[torus.index(i, j) * 4 + 3] = OPEN; continue; }
      let near = 0;
      for (const [a, b, w] of AROUND) if (this.wall(x + a, z + b)) near += w;
      this.data[torus.index(i, j) * 4 + 3] = near ? DataUtils.toHalfFloat(Math.max(0.25, 1 - near * 0.3)) : OPEN;
    }
  }
  private write(box: Box): void {
    const [i0, j0, i1, j1] = box;
    if (i1 < i0 || j1 < j0) return;
    const { sum, data, torus } = this;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const o = torus.index(i, j), r = sum[o * 3], g = sum[o * 3 + 1], b = sum[o * 3 + 2], peak = Math.max(0, r, g, b);
      if (peak < 1e-5) { data[o * 4] = data[o * 4 + 1] = data[o * 4 + 2] = 0; continue; }
      // Les zones très éclairées plafonnent en douceur, sans perdre leur teinte.
      const soft = 1.25 / (1 + peak * 0.75);
      data[o * 4] = DataUtils.toHalfFloat(Math.max(0, r) * soft);
      data[o * 4 + 1] = DataUtils.toHalfFloat(Math.max(0, g) * soft);
      data[o * 4 + 2] = DataUtils.toHalfFloat(Math.max(0, b) * soft);
    }
    const { room } = this;
    if (room) {
      const [ri0, rj0, ri1, rj1] = this.boxOf(room.rect), out: [number, number, number, number] = [0, 0, 0, 1];
      for (let j = Math.max(j0, rj0); j <= Math.min(j1, rj1); j++) for (let i = Math.max(i0, ri0); i <= Math.min(i1, ri1); i++) {
        // Faux : hors des murs d'un immeuble de biais, la rue garde sa lumière.
        if (room.tone(torus.x(i), torus.z(j), out) === false) continue;
        for (let k = 0; k < 4; k++) data[torus.index(i, j) * 4 + k] = DataUtils.toHalfFloat(out[k]);
      }
    }
    // Un rectangle à cheval sur le bord de la texture : ses deux moitiés.
    const n = torus.size, wrap = Math.floor(i0 / n) === Math.floor(i1 / n) ? null : Math.floor(i1 / n) * n;
    if (wrap === null) sendRows(this.texture, torus, box, 4);
    else { sendRows(this.texture, torus, [i0, j0, wrap - 1, j1], 4); sendRows(this.texture, torus, [wrap, j0, i1, j1], 4); }
  }
  dispose(): void { this.texture.dispose(); }
}
const AROUND = [[0.5, 0, 1], [-0.5, 0, 1], [0, 0.5, 1], [0, -0.5, 1], [1.2, 0, 0.6], [-1.2, 0, 0.6], [0, 1.2, 0.6], [0, -1.2, 0.6]] as const;
const OPEN = DataUtils.toHalfFloat(1);
