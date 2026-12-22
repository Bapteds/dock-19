/**
 * Décor découpé en blocs. Tous les blocs d'une matière partagent un seul maillage, dessiné en un appel par passe :
 * la liste des triangles ne contient que les blocs vus par la caméra de la passe (image, ombre ou reflet).
 * Elle n'est réécrite que lorsqu'un bloc entre ou sort. Le test est large : un bloc entre avant d'être visible.
 */
import {
  Box3, BufferAttribute, BufferGeometry, DynamicDrawUsage, Frustum, Matrix4, Mesh, type Camera, type Material,
} from 'three';

/** Côté d'un bloc, en mètres. */
export const CHUNK = 32;
export const chunkKey = (x: number, z: number): string => `${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)}`;

export interface Piece {
  geometry: BufferGeometry | null;
  /** Faux : jamais dans l'ombre portée (immeubles hors de la carte). */
  shadow: boolean;
  /** Place gardée pour un contenu qui changera : sommets et indices. */
  reserve?: { vertices: number; indices: number };
}

interface Slot { box: Box3; shadow: boolean; vertex: number; index: number; count: number; vertices: number; indices: number }
/** Liste de triangles d'une passe. Deux tampons en alternance : jamais d'écriture dans celui que la carte graphique lit encore. */
interface Pass { index: BufferAttribute; spare: BufferAttribute; count: number; key: string }

const matrix = new Matrix4();
const frustum = new Frustum();

export class ChunkMesh extends Mesh<BufferGeometry, Material> {
  private slots: Slot[] = [];
  private all: Uint32Array;
  private passes = new Map<string, Pass>();
  private version = 0;

  static build(pieces: Piece[], material: Material): ChunkMesh | null {
    const model = pieces.find((p) => p.geometry)?.geometry;
    return model ? new ChunkMesh(pieces, material, model) : null;
  }

  private constructor(pieces: Piece[], material: Material, model: BufferGeometry) {
    super(new BufferGeometry(), material);
    let vertices = 0, indices = 0;
    for (const p of pieces) {
      const v = Math.max(p.reserve?.vertices ?? 0, p.geometry?.attributes.position.count ?? 0);
      const n = Math.max(p.reserve?.indices ?? 0, p.geometry?.index?.count ?? 0);
      this.slots.push({ box: new Box3(), shadow: p.shadow, vertex: vertices, index: indices, count: 0, vertices: v, indices: n });
      vertices += v; indices += n;
    }
    for (const [name, a] of Object.entries(model.attributes)) {
      this.geometry.setAttribute(name, new BufferAttribute(new Float32Array(vertices * a.itemSize), a.itemSize));
    }
    this.all = new Uint32Array(indices);
    // Le tri est fait ici, passe par passe.
    this.frustumCulled = false;
    this.matrixAutoUpdate = false;
    pieces.forEach((p, i) => this.replace(i, p.geometry));
    this.geometry.index = this.pass('image').index;
    this.onBeforeRender = (_gl, _scene, camera) => this.select(camera.layers.isEnabled(0) ? 'image' : 'reflet', camera);
    this.onBeforeShadow = (_gl, _scene, _camera, shadowCamera) => this.select('ombre', shadowCamera);
  }

  /** Change le contenu d'une pièce, dans la place réservée à la construction. */
  replace(piece: number, geometry: BufferGeometry | null): void {
    const s = this.slots[piece];
    this.version++;
    s.count = 0;
    if (!geometry) return;
    const index = geometry.index!;
    if (index.count > s.indices || geometry.attributes.position.count > s.vertices) throw new Error('Bloc de décor plus gros que sa place réservée.');
    for (const [name, a] of Object.entries(this.geometry.attributes) as [string, BufferAttribute][]) {
      a.array.set(geometry.attributes[name].array, s.vertex * a.itemSize);
      a.addUpdateRange(s.vertex * a.itemSize, geometry.attributes[name].array.length);
      a.needsUpdate = true;
    }
    for (let i = 0; i < index.count; i++) this.all[s.index + i] = s.vertex + index.getX(i);
    s.count = index.count;
    s.box.setFromBufferAttribute(geometry.attributes.position as BufferAttribute);
    geometry.dispose();
  }

  private pass(name: string): Pass {
    let p = this.passes.get(name);
    if (!p) {
      const list = () => new BufferAttribute(new Uint32Array(this.all.length), 1).setUsage(DynamicDrawUsage);
      p = { index: list(), spare: list(), count: 0, key: '' };
      this.passes.set(name, p);
    }
    return p;
  }

  private select(name: string, camera: Camera): void {
    const p = this.pass(name);
    frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
    const seen = this.slots.filter((s) => s.count > 0 && (s.shadow || name !== 'ombre') && frustum.intersectsBox(s.box));
    const key = `${this.version}:${seen.map((s) => s.index).join()}`;
    if (key !== p.key) {
      p.key = key;
      p.count = 0;
      [p.index, p.spare] = [p.spare, p.index];
      const to = p.index.array as Uint32Array;
      for (const s of seen) {
        to.set(this.all.subarray(s.index, s.index + s.count), p.count);
        p.count += s.count;
      }
      p.index.clearUpdateRanges();
      p.index.addUpdateRange(0, p.count);
      p.index.needsUpdate = true;
    }
    this.geometry.index = p.index;
    this.geometry.setDrawRange(0, p.count);
  }

  dispose(): void { this.geometry.dispose(); }
}
