/**
 * Décor découpé en blocs. Tous les blocs d'une matière partagent un seul maillage, dessiné en un appel par passe :
 * la liste des triangles ne contient que les blocs vus par la caméra de la passe (image, ombre ou reflet).
 * Elle n'est réécrite que lorsqu'un bloc entre ou sort. Le test est large : un bloc entre avant d'être visible.
 *
 * Les blocs arrivent et partent avec leur morceau de 100 m (`sectors.ts`) : la place d'un bloc parti sert au suivant.
 */
import {
  Box3, BufferAttribute, BufferGeometry, DynamicDrawUsage, Frustum, Matrix4, Mesh, Sphere, Vector3, type Camera, type Material,
} from 'three';

/** Côté d'un bloc, en mètres : trois par morceau. */
export const CHUNK = 100 / 3;
/** Coin de la carte, au mètre près dans un bloc : les blocs tombent juste dans les morceaux. */
let shiftX = 0, shiftZ = 0;
export function alignChunks(map: { x0: number; z0: number }): void { shiftX = map.x0; shiftZ = map.z0; }
export const chunkKey = (x: number, z: number): string => `${Math.floor((x - shiftX) / CHUNK)},${Math.floor((z - shiftZ) / CHUNK)}`;
/** Milieu du bloc `key`. */
export function chunkCenter(key: string): { x: number; z: number } {
  const [i, j] = key.split(',').map(Number);
  return { x: (i + 0.5) * CHUNK + shiftX, z: (j + 0.5) * CHUNK + shiftZ };
}

export interface Piece {
  geometry: BufferGeometry | null;
  /** Faux : jamais dans l'ombre portée. */
  shadow: boolean;
  /** Place gardée pour un contenu qui changera : sommets et indices. */
  reserve?: { vertices: number; indices: number };
}

/** Place en plus quand il en manque. */
const GROW = 1.3;
const list = (n: number): BufferAttribute => new BufferAttribute(new Uint32Array(n), 1).setUsage(DynamicDrawUsage);

/** `rev` : change avec le contenu, jamais deux fois le même. */
interface Slot { rev: number; box: Box3; shadow: boolean; vertex: number; index: number; count: number; vertices: number; indices: number }
/** Liste de triangles d'une passe. Deux tampons en alternance : jamais d'écriture dans celui que la carte graphique lit encore. */
interface Pass { index: BufferAttribute; spare: BufferAttribute; count: number; key: string }

/** Places libres d'un grand tableau : la première assez grande. Deux trous voisins n'en font qu'un. */
class Room {
  private free: [at: number, size: number][] = [];
  constructor(public size: number) { this.free = [[0, size]]; }
  take(n: number): number {
    if (!n) return 0;
    const i = this.free.findIndex((f) => f[1] >= n);
    if (i < 0) return -1;
    const f = this.free[i], at = f[0];
    if (f[1] === n) this.free.splice(i, 1); else { f[0] += n; f[1] -= n; }
    return at;
  }
  give(at: number, n: number): void {
    if (!n) return;
    let i = this.free.findIndex((f) => f[0] > at);
    if (i < 0) i = this.free.length;
    this.free.splice(i, 0, [at, n]);
    for (const k of [i, i - 1]) {
      const a = this.free[k], b = this.free[k + 1];
      if (a && b && a[0] + a[1] === b[0]) { a[1] += b[1]; this.free.splice(k + 1, 1); }
    }
  }
  grow(size: number): void { this.give(this.size, size - this.size); this.size = size; }
}

/** Donnée d'avance : three.js la chercherait sommet par sommet, dans toute la place réservée, pour trier ses maillages. */
const EVERYWHERE = new Sphere(new Vector3(), 1e6);
const matrix = new Matrix4();
const frustum = new Frustum();
/** Nombre de valeurs de chaque attribut d'un bloc de décor. */
export const PLAIN = { position: 3, normal: 4, uv: 2, aObj: 1 } as const;
/**
 * Rangement serré : une normale tient en quatre octets, une couleur de palette aussi. 24 octets par sommet au lieu de 36.
 * Valeurs de 0 à 1 (ou -1 à 1) dans le shader, comme avant.
 */
const PACK: Record<string, { type: typeof Int8Array | typeof Uint16Array; most: number }> = { normal: { type: Int8Array, most: 127 }, uv: { type: Uint16Array, most: 65535 } };
function roomOf(name: string, n: number, count: number): BufferAttribute {
  const pack = PACK[name];
  return pack ? new BufferAttribute(new pack.type(count * n), n, true) : new BufferAttribute(new Float32Array(count * n), n);
}

export class ChunkMesh extends Mesh<BufferGeometry, Material> {
  private slots = new Map<number, Slot>();
  private all: Uint32Array;
  private vertices: Room;
  private indices: Room;
  private passes = new Map<string, Pass>();
  private rev = 0;
  /** Les sommets peuvent descendre jusqu'au sol dans le shader. */
  sinks = false;
  private next = 1;

  /** `room` : place de départ. Il vaut mieux la prévoir large : s'agrandir renvoie tout à la carte graphique. */
  constructor(material: Material, room: { vertices: number; indices: number }, private sizes: Readonly<Record<string, number>> = PLAIN, /** Place de départ des listes de chaque passe. */ private seen = 36_000) {
    super(new BufferGeometry(), material);
    this.vertices = new Room(room.vertices);
    this.indices = new Room(room.indices);
    for (const [name, n] of Object.entries(sizes)) this.geometry.setAttribute(name, roomOf(name, n, room.vertices));
    this.geometry.boundingSphere = EVERYWHERE;
    this.all = new Uint32Array(room.indices);
    // Le tri est fait ici, passe par passe.
    this.frustumCulled = false;
    this.matrixAutoUpdate = false;
    this.geometry.index = this.pass('image').index;
    this.geometry.setDrawRange(0, 0);
    this.onBeforeRender = (_gl, _scene, camera) => this.select(camera.layers.isEnabled(0) ? 'image' : 'reflet', camera);
    this.onBeforeShadow = (_gl, _scene, _camera, shadowCamera) => this.select('ombre', shadowCamera);
  }

  /** Pose un bloc. Rend le numéro à donner à `replace` et `drop`. */
  put(p: Piece): number {
    const id = this.next++, vertices = Math.max(p.reserve?.vertices ?? 0, p.geometry?.attributes.position.count ?? 0), indices = Math.max(p.reserve?.indices ?? 0, p.geometry?.index?.count ?? 0);
    let vertex = this.vertices.take(vertices), index = this.indices.take(indices);
    if (vertex < 0) { this.growVertices(vertices); vertex = this.vertices.take(vertices); }
    if (index < 0) { this.growIndices(indices); index = this.indices.take(indices); }
    this.slots.set(id, { rev: ++this.rev, box: new Box3(), shadow: p.shadow, vertex, index, count: 0, vertices, indices });
    this.used += vertices;
    this.replace(id, p.geometry);
    return id;
  }
  drop(id: number): void {
    const s = this.slots.get(id);
    if (!s) return;
    this.slots.delete(id);
    this.vertices.give(s.vertex, s.vertices);
    this.indices.give(s.index, s.indices);
    this.used -= s.vertices;
  }
  /** Change le contenu d'un bloc, dans la place réservée à la pose. */
  replace(id: number, geometry: BufferGeometry | null): void {
    const s = this.slots.get(id);
    if (!s) return;
    s.rev = ++this.rev;
    s.count = 0;
    if (!geometry) return;
    const index = geometry.index!;
    if (index.count > s.indices || geometry.attributes.position.count > s.vertices) throw new Error('Bloc de décor plus gros que sa place réservée.');
    for (const [name, a] of Object.entries(this.geometry.attributes) as [string, BufferAttribute][]) {
      const from = geometry.attributes[name], pack = PACK[name], start = s.vertex * a.itemSize;
      if (!pack) a.array.set(from.array, start);
      else {
        const { itemSize: n, count, array } = from, to = a.array, m = a.itemSize;
        for (let i = 0; i < count; i++) for (let k = 0; k < n; k++) to[start + i * m + k] = Math.round(Math.max(pack.type === Int8Array ? -1 : 0, Math.min(1, array[i * n + k])) * pack.most);
      }
      a.addUpdateRange(start, from.count * a.itemSize);
      a.needsUpdate = true;
    }
    for (let i = 0; i < index.count; i++) this.all[s.index + i] = s.vertex + index.getX(i);
    s.count = index.count;
    s.box.setFromBufferAttribute(geometry.attributes.position as BufferAttribute);
    if (this.sinks) s.box.min.y = Math.min(0, s.box.min.y);
    geometry.dispose();
  }
  private used = 0;
  /** Part prise de la place réservée, de 0 à 1. */
  get load(): number { return this.used / this.vertices.size; }
  /** Sommets et indices pris, et place réservée : pour les mesures. */
  usage(): Record<string, unknown> {
    let vertices = 0, indices = 0;
    for (const s of this.slots.values()) { vertices += s.vertices; indices += s.indices; }
    return { sommets: vertices, sur: this.vertices.size, indices, surIndices: this.indices.size, blocs: this.slots.size, listes: Object.fromEntries([...this.passes].map(([k, p]) => [k, [p.count, p.index.array.length]])) };
  }

  private growVertices(more: number): void {
    const size = Math.ceil((this.vertices.size + more) * GROW), old = this.geometry, g = new BufferGeometry();
    for (const [name, n] of Object.entries(this.sizes)) {
      const a = roomOf(name, n, size);
      a.array.set((old.attributes[name] as BufferAttribute).array);
      g.setAttribute(name, a);
    }
    g.boundingSphere = EVERYWHERE;
    g.index = old.index;
    g.setDrawRange(old.drawRange.start, old.drawRange.count);
    old.index = null;
    old.dispose();
    this.geometry = g;
    this.vertices.grow(size);
  }
  private growIndices(more: number): void {
    const size = Math.ceil((this.indices.size + more) * GROW), all = new Uint32Array(size);
    all.set(this.all);
    this.all = all;
    this.indices.grow(size);
  }

  /** Une liste ne garde que la place de ce qui se voit. Trop courte, elle double : l'ancienne n'est pas rendue, d'où un départ large. */
  private pass(name: string): Pass {
    let p = this.passes.get(name);
    if (!p) {
      p = { index: list(this.seen), spare: list(this.seen), count: 0, key: '' };
      this.passes.set(name, p);
    }
    return p;
  }

  /** Seuls ces blocs sont dessinés. Null : tous. */
  show(only: ReadonlySet<number> | null): void { this.only = only; }
  private only: ReadonlySet<number> | null = null;

  private select(name: string, camera: Camera): void {
    const p = this.pass(name);
    frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
    const seen: Slot[] = [];
    for (const [id, s] of this.slots) if (s.count > 0 && (!this.only || this.only.has(id)) && (s.shadow || name !== 'ombre') && frustum.intersectsBox(s.box)) seen.push(s);
    // Un bloc qui arrive hors de cette vue n'y change rien : la liste n'est pas renvoyée.
    const key = seen.map((s) => s.rev).join();
    if (key !== p.key) {
      p.key = key;
      p.count = 0;
      [p.index, p.spare] = [p.spare, p.index];
      const need = seen.reduce((n, s) => n + s.count, 0);
      if (need > p.index.array.length) p.index = list(Math.ceil((need * 1.6) / 3) * 3);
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
