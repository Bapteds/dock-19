/** Tampon d'instances rempli à chaque image : une réserve fixe, un seul appel de dessin. */
import {
  DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, type BufferGeometry, type Material,
} from 'three';

export class InstanceBuffer {
  readonly mesh: Mesh;
  private geometry = new InstancedBufferGeometry();
  private attrs: InstancedBufferAttribute[];
  private n = 0;
  constructor(base: BufferGeometry, material: Material, private capacity: number, private layout: Record<string, number>) {
    this.geometry.index = base.index;
    for (const [k, v] of Object.entries(base.attributes)) this.geometry.setAttribute(k, v);
    this.attrs = Object.entries(layout).map(([name, size]) => {
      const a = new InstancedBufferAttribute(new Float32Array(capacity * size), size);
      a.setUsage(DynamicDrawUsage);
      this.geometry.setAttribute(name, a);
      return a;
    });
    this.mesh = new Mesh(this.geometry, material);
    this.mesh.frustumCulled = false;
  }
  begin(): void { this.n = 0; }
  /** Valeurs dans l'ordre du `layout`. */
  push(...values: number[]): void {
    if (this.n >= this.capacity) return;
    let k = 0;
    for (const a of this.attrs) {
      const o = this.n * a.itemSize;
      for (let i = 0; i < a.itemSize; i++) a.array[o + i] = values[k++];
    }
    this.n++;
  }
  end(): void {
    this.geometry.instanceCount = this.n;
    this.mesh.visible = this.n > 0;
    if (!this.n) return;
    for (const a of this.attrs) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.n * a.itemSize);
      a.needsUpdate = true;
    }
  }
  dispose(): void { this.geometry.dispose(); }
}
