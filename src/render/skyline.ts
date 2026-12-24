/**
 * Relief des bâtiments, tiré de leurs modèles : hauteur au-dessus de chaque point et plan au sol.
 * Dit si un mur cache quelqu'un à la caméra, et où un bâtiment sans intérieur est plein.
 */
import { DataTexture, NearestFilter, RedFormat, UnsignedByteType } from 'three';
import type { AssetId, CellRect, MapDef, QuarterTurn } from '../core/types';
import { ASSETS } from '../data';
import type { Library } from './assets';
import { MARGIN } from './shared';

/** Points par mètre. */
const RES = 4;
/** Coupe des murs pour le plan, et hauteur sous laquelle ce qui est enclos est une cour. */
const SECTION = 1.2, ROOFED = 2;
/** Pas du regard vers la caméra, en mètres de hauteur : assez fin pour l'acrotère d'un toit. */
const STEP = 0.12;

interface Relief { w: number; d: number; top: Float32Array; full: Uint8Array; high: number }
interface Triangles { pos: ArrayLike<number>; index: ArrayLike<number>; dy: number; dx: number; dz: number }

/** `w` × `d` mètres, coin nord-ouest en (0 ; 0). */
function reliefOf(w: number, d: number, parts: Iterable<Triangles>): Relief {
  const W = w * RES, D = d * RES, top = new Float32Array(W * D), wall = new Uint8Array(W * D);
  let high = 0;
  for (const { pos, index, dx, dy, dz } of parts) for (let i = 0; i < index.length; i += 3) {
    const p = [0, 1, 2].map((k) => { const o = index[i + k] * 3; return [(pos[o] + dx) * RES, pos[o + 1] + dy, (pos[o + 2] + dz) * RES]; });
    const [a, b, c] = p;
    // Murs : trace du triangle dans le plan de coupe.
    const cut: number[][] = [];
    for (const [m, n] of [[a, b], [b, c], [c, a]]) {
      const ym = m[1] - SECTION, yn = n[1] - SECTION;
      if (ym * yn < 0) { const k = ym / (ym - yn); cut.push([m[0] + (n[0] - m[0]) * k, m[2] + (n[2] - m[2]) * k]); }
    }
    if (cut.length === 2) {
      const [[x0, z0], [x1, z1]] = cut, n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) * 2) + 1;
      for (let k = 0; k <= n; k++) {
        const x = Math.min(W - 1, Math.max(0, Math.floor(x0 + ((x1 - x0) * k) / n))), z = Math.min(D - 1, Math.max(0, Math.floor(z0 + ((z1 - z0) * k) / n)));
        wall[z * W + x] = 1;
      }
    }
    // Toits : hauteur au centre de chaque point couvert.
    const area = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]);
    if (Math.abs(area) < 1e-6) continue;
    const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))), x1 = Math.min(W - 1, Math.floor(Math.max(a[0], b[0], c[0])));
    const z0 = Math.max(0, Math.floor(Math.min(a[2], b[2], c[2]))), z1 = Math.min(D - 1, Math.floor(Math.max(a[2], b[2], c[2])));
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5 - a[0], pz = z + 0.5 - a[2];
      const u = (px * (c[2] - a[2]) - (c[0] - a[0]) * pz) / area, v = ((b[0] - a[0]) * pz - px * (b[2] - a[2])) / area;
      if (u < 0 || v < 0 || u + v > 1) continue;
      const y = a[1] + (b[1] - a[1]) * u + (c[1] - a[1]) * v, o = z * W + x;
      if (y > top[o]) { top[o] = y; if (y > high) high = y; }
    }
  }
  // Plein : ce qu'on n'atteint pas du dehors sans traverser un mur, sous un toit.
  const out = new Uint8Array(W * D), queue: number[] = [];
  const reach = (x: number, z: number) => { const o = z * W + x; if (x >= 0 && z >= 0 && x < W && z < D && !out[o] && !wall[o]) { out[o] = 1; queue.push(o); } };
  for (let x = 0; x < W; x++) { reach(x, 0); reach(x, D - 1); }
  for (let z = 0; z < D; z++) { reach(0, z); reach(W - 1, z); }
  for (let o = queue.pop(); o !== undefined; o = queue.pop()) { const x = o % W, z = (o - x) / W; reach(x + 1, z); reach(x - 1, z); reach(x, z + 1); reach(x, z - 1); }
  return { w: W, d: D, top, full: out.map((v, o) => (v || (top[o] < ROOFED && !wall[o]) ? 0 : 1)), high };
}

/** Bâtiment posé : `asset` se relit, un local change de commerce. */
export interface Standing { rect: CellRect; rot: QuarterTurn; asset: () => AssetId; /** On y entre : pas de plein à montrer. */ open: boolean }

export class Skyline {
  /** 1 là où un bâtiment sans intérieur est plein. Même cadre que la carte de lumière. */
  readonly solid: DataTexture;
  private reliefs = new Map<AssetId, Relief>();
  private rank: Int16Array;
  private readonly w: number;
  private readonly d: number;
  private high = 0;
  /** Bâtiment d'un seul tenant, déjà en place : la prison. */
  private fixed: { rect: CellRect; relief: Relief } | null = null;

  constructor(map: MapDef, private lib: Library, private list: readonly Standing[], own: { rect: CellRect; parts: { pos: number[]; index: number[] }[] } | null) {
    this.w = map.width + MARGIN * 2; this.d = map.depth + MARGIN * 2;
    this.rank = new Int16Array(this.w * this.d).fill(-1);
    const W = this.w * RES, solid = new Uint8Array(W * this.d * RES);
    list.forEach((b, i) => {
      const { cx, cz, w, d } = b.rect, x0 = Math.max(0, Math.floor(cx) + MARGIN), x1 = Math.min(this.w, Math.ceil(cx + w) + MARGIN);
      const z0 = Math.max(0, Math.floor(cz) + MARGIN), z1 = Math.min(this.d, Math.ceil(cz + d) + MARGIN);
      for (let z = z0; z < z1; z++) this.rank.fill(i, z * this.w + x0, z * this.w + x1);
      this.high = Math.max(this.high, this.relief(b.asset()).high);
      if (b.open) return;
      for (let z = z0 * RES; z < z1 * RES; z++) for (let x = x0 * RES; x < x1 * RES; x++) if (this.read(b, (x + 0.5) / RES - MARGIN, (z + 0.5) / RES - MARGIN, 'full')) solid[z * W + x] = 255;
    });
    if (own) {
      const { cx, cz, w, d } = own.rect;
      this.fixed = { rect: own.rect, relief: reliefOf(w, d, own.parts.map((p) => ({ ...p, dx: -cx, dy: 0, dz: -cz }))) };
      this.high = Math.max(this.high, this.fixed.relief.high);
    }
    this.solid = new DataTexture(solid, W, this.d * RES, RedFormat, UnsignedByteType);
    this.solid.magFilter = this.solid.minFilter = NearestFilter;
    this.solid.unpackAlignment = 1;
    this.solid.needsUpdate = true;
  }

  private relief(id: AssetId): Relief {
    let r = this.reliefs.get(id);
    if (!r) {
      const [w, d] = ASSETS[id].cells;
      const parts = this.lib.model(id).parts.map(({ pos, index, pivot: { elements: e } }): Triangles => ({ pos, index, dx: e[12] + w / 2, dy: e[13], dz: e[14] + d / 2 }));
      this.reliefs.set(id, (r = reliefOf(w, d, parts)));
    }
    return r;
  }
  private read(b: Standing, x: number, z: number, what: 'top' | 'full'): number {
    const r = this.relief(b.asset()), dx = x - b.rect.cx - b.rect.w / 2, dz = z - b.rect.cz - b.rect.d / 2;
    const cos = [1, 0, -1, 0][b.rot], sin = [0, 1, 0, -1][b.rot];
    const u = Math.floor((dx * cos - dz * sin) * RES + r.w / 2), v = Math.floor((dx * sin + dz * cos) * RES + r.d / 2);
    return u < 0 || v < 0 || u >= r.w || v >= r.d ? 0 : r[what][v * r.w + u];
  }

  private find(x: number, z: number): Standing | null {
    const cx = Math.floor(x) + MARGIN, cz = Math.floor(z) + MARGIN;
    const i = cx < 0 || cz < 0 || cx >= this.w || cz >= this.d ? -1 : this.rank[cz * this.w + cx];
    return i < 0 ? null : this.list[i];
  }

  /** Hauteur bâtie au-dessus d'un point du sol, 0 en plein air. */
  top(x: number, z: number): number {
    const f = this.fixed;
    if (f && x >= f.rect.cx && z >= f.rect.cz && x < f.rect.cx + f.rect.w && z < f.rect.cz + f.rect.d) {
      return f.relief.top[Math.floor((z - f.rect.cz) * RES) * f.relief.w + Math.floor((x - f.rect.cx) * RES)];
    }
    const b = this.find(x, z);
    return b ? this.read(b, x, z, 'top') : 0;
  }
  /** Dans les murs d'un bâtiment. Un jardin ou le dessous d'un auvent n'y sont pas. */
  inside(x: number, z: number): boolean { const b = this.find(x, z); return !!b && (b.open || this.read(b, x, z, 'full') > 0); }
  /** Un vrai mur, pas l'ouverture d'un garage. */
  wall(x: number, z: number): boolean { const b = this.find(x, z); return !!b && this.read(b, x, z, 'full') > 0; }

  /** Un bâtiment passe-t-il entre ce point et la caméra ? `shift` : `U.uShift`. Deux pas de suite : une antenne ne compte pas. */
  hides(x: number, z: number, y: number, shift: { x: number; y: number }): boolean {
    let run = 0;
    for (let h = STEP; y + h < this.high; h += STEP) {
      if (this.top(x - shift.x * h, z - shift.y * h) > y + h) { if (++run > 1) return true; } else run = 0;
    }
    return false;
  }

  dispose(): void { this.solid.dispose(); }
}
