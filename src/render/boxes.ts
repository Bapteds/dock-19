/** Petites formes à arêtes droites, rangées par blocs : glissières, portiques, tunnels, péages. Couleurs de la palette commune. */
import { BufferAttribute, BufferGeometry } from 'three';
import type { Vec2 } from '../core/types';
import { chunkKey, type Piece } from './chunks';

interface Bucket { pos: number[]; nor: number[]; uv: number[]; obj: number[]; index: number[] }
type Point = readonly [x: number, y: number, z: number];

export class Boxes {
  private buckets = new Map<string, Bucket>();
  /** `obj` : ce que `shared.ts` en fait, 0 pour un objet qui se perce autour du joueur. */
  constructor(private obj = 0) {}
  private bucket(x: number, z: number): Bucket {
    const key = chunkKey(x, z);
    let b = this.buckets.get(key);
    if (!b) this.buckets.set(key, (b = { pos: [], nor: [], uv: [], obj: [], index: [] }));
    return b;
  }
  /** Face à quatre coins, vue des deux côtés. `out` : vers où elle regarde. */
  face(corners: readonly Point[], out: Point, ink: number): void {
    const [a] = corners, b = this.bucket(a[0], a[2]), n = b.pos.length / 3, l = Math.hypot(...out) || 1;
    for (const c of corners) { b.pos.push(...c); b.nor.push(out[0] / l, out[1] / l, out[2] / l); b.uv.push(((ink % 8) + 0.5) / 8, (Math.floor(ink / 8) + 0.5) / 8); b.obj.push(this.obj); }
    const [p, q, r] = corners, ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2], vx = r[0] - p[0], vy = r[1] - p[1], vz = r[2] - p[2];
    const turned = (uy * vz - uz * vy) * out[0] + (uz * vx - ux * vz) * out[1] + (ux * vy - uy * vx) * out[2] < 0;
    for (let i = 1; i < corners.length - 1; i++) b.index.push(n, ...(turned ? [n + i + 1, n + i] : [n + i, n + i + 1]));
  }
  /** Boîte posée à `y`. `d` : direction, longue de `long` ; `wide` en travers. */
  box(at: Vec2, d: Vec2, long: number, wide: number, y: number, high: number, ink: number, top = ink): void {
    const n = { x: -d.z, z: d.x }, c = (i: number, j: number, k: number): Point => [at.x + (d.x * i * long + n.x * j * wide) / 2, y + k * high, at.z + (d.z * i * long + n.z * j * wide) / 2];
    this.face([c(-1, -1, 1), c(1, -1, 1), c(1, 1, 1), c(-1, 1, 1)], [0, 1, 0], top);
    for (const k of [-1, 1]) {
      this.face([c(k, -1, 0), c(k, 1, 0), c(k, 1, 1), c(k, -1, 1)], [d.x * k, 0, d.z * k], ink);
      this.face([c(-1, k, 0), c(1, k, 0), c(1, k, 1), c(-1, k, 1)], [n.x * k, 0, n.z * k], ink);
    }
    if (y > 1) this.face([c(-1, -1, 0), c(1, -1, 0), c(1, 1, 0), c(-1, 1, 0)], [0, -1, 0], ink);
  }
  pieces(shadow = true): Piece[] {
    return [...this.buckets.values()].map((b) => {
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array(b.pos), 3));
      g.setAttribute('normal', new BufferAttribute(new Float32Array(b.nor), 3));
      g.setAttribute('uv', new BufferAttribute(new Float32Array(b.uv), 2));
      g.setAttribute('aObj', new BufferAttribute(new Float32Array(b.obj), 1));
      g.setIndex(b.index);
      g.computeBoundingSphere();
      return { geometry: g, shadow };
    });
  }
}
