/**
 * Objets légers renversés : ils volent, rebondissent et finissent couchés. Le mouvement est une fonction de l'instant du choc, relu dans
 * `traffic.knocked` : une partie rechargée les retrouve où ils sont tombés. Tous dans un seul maillage.
 */
import { BatchedMesh, Matrix4, Quaternion, Vector3, type BufferGeometry, type MeshLambertMaterial } from 'three';
import type { AssetId, KnockedObject, MapDef, MapObject, Vec2 } from '../core/types';
import { rectCenter, turnOf } from '../core/query';
import { ASSETS } from '../data';
import type { Library } from './assets';
import { Merger } from './city';
import { REFLECT_LAYER, seeded } from './shared';

const MOST = 40, /** Plus loin de l'image, un objet couché n'est pas dessiné. */ FAR = 150, G = 11, UP = new Vector3(0, 1, 0);
interface Fall { matrix: Matrix4; done: boolean; geometry: number; rest: number }

export class Knocked {
  mesh: BatchedMesh | null = null;
  private shapes = new Map<AssetId, number>();
  private falls = new Map<string, Fall>();
  private room = { vertices: 60000, indices: 90000 };
  private shown = 0;

  /** Des milliers d'objets dans la grande ville : rangés une fois. */
  private byId: Map<string, MapObject>;

  constructor(private map: MapDef, private lib: Library, private material: MeshLambertMaterial) { this.byId = new Map(map.objects.map((o) => [o.id, o])); }

  /** Réserve faite au chargement : rien n'est créé pendant qu'on roule. */
  ready(): BatchedMesh {
    const mesh = this.mesh = new BatchedMesh(MOST, this.room.vertices, this.room.indices, this.material);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = mesh.sortObjects = false;
    mesh.perObjectFrustumCulled = false;
    mesh.layers.enable(REFLECT_LAYER);
    // Le mobilier bas de la carte, du plus léger au plus lourd, tant qu'il reste de la place.
    const light = [...new Set(this.map.objects.map((o) => o.asset))].filter((id) => ASSETS[id].category === 'accessoire').sort((a, b) => ASSETS[a].size[0] * ASSETS[a].size[1] * ASSETS[a].size[2] - ASSETS[b].size[0] * ASSETS[b].size[1] * ASSETS[b].size[2]);
    for (const id of light) this.shape(id);
    for (let i = 0; i < MOST; i++) mesh.setVisibleAt(mesh.addInstance(0), false);
    mesh.visible = false;
    return mesh;
  }
  private shape(id: AssetId): number | null {
    const known = this.shapes.get(id);
    if (known !== undefined) return known;
    const merger = new Merger(this.lib);
    merger.add({ asset: id, x: 0, z: 0, rotY: 0 });
    const g: BufferGeometry | null = Merger.geometry(merger.palette);
    if (!g || !this.mesh) return null;
    const v = g.attributes.position.count, n = g.index!.count;
    if (v > this.room.vertices || n > this.room.indices) { g.dispose(); return null; }
    this.room.vertices -= v; this.room.indices -= n;
    const i = this.mesh.addGeometry(g);
    g.dispose();
    this.shapes.set(id, i);
    return i;
  }

  /** `eye` : milieu de l'image. `now` : heure affichée, entre deux pas. `land` : l'objet touche le sol, une fois par rebond. */
  update(list: readonly KnockedObject[], eye: Vec2, now: number, land: (x: number, z: number, force: number) => void): void {
    const { mesh } = this;
    if (!mesh) return;
    const recent = list.filter((k) => Math.abs(k.at.x - eye.x) < FAR && Math.abs(k.at.z - eye.z) < FAR).slice(-MOST);
    if (this.falls.size > recent.length || recent.some((k) => !this.falls.has(k.id))) { const ids = new Set(recent.map((k) => k.id)); for (const id of this.falls.keys()) if (!ids.has(id)) this.falls.delete(id); }
    let n = 0;
    for (const k of recent) {
      let f = this.falls.get(k.id);
      if (!f) {
        const o = this.byId.get(k.id), geometry = o ? this.shape(o.asset) : null;
        if (!o || geometry === null) continue;
        this.falls.set(k.id, (f = { matrix: new Matrix4(), done: false, geometry, rest: -1 }));
      }
      if (!f.done) this.pose(k, f, now, land);
      mesh.setMatrixAt(n, f.matrix);
      mesh.setGeometryIdAt(n, f.geometry);
      mesh.setVisibleAt(n++, true);
    }
    for (let i = n; i < this.shown; i++) mesh.setVisibleAt(i, false);
    this.shown = n;
    mesh.visible = n > 0;
  }

  private pose(k: KnockedObject, f: Fall, now: number, land: (x: number, z: number, force: number) => void): void {
    const o = this.byId.get(k.id)!, turn = turnOf(o), [w, h, d] = ASSETS[o.asset].size, c = rectCenter(o.rect);
    const rand = seeded([...k.id].reduce((s, ch) => (s * 31 + ch.charCodeAt(0)) | 0, 7)), a = rand(), b = rand();
    const speed = Math.min(16, Math.abs(k.speed)), t = Math.max(0, now - k.time);
    // Deux bonds de plus en plus courts, puis il glisse et s'arrête.
    const rise = Math.min(5.2, 1.4 + speed * 0.24) * (0.85 + 0.3 * a), hops = [rise, rise * 0.42, rise * 0.16], times = hops.map((v) => (2 * v) / G), all = times.reduce((s, x) => s + x, 0);
    let y = 0, from = 0, hop = 0;
    for (; hop < 3; hop++) { const q = t - from; if (q < times[hop]) { y = hops[hop] * q - (G / 2) * q * q; break; } from += times[hop]; }
    if (hop > f.rest + 1 && t > 0 && t < all + 0.4) land(k.at.x + Math.sin(k.dir) * speed * 0.5 * from, k.at.z + Math.cos(k.dir) * speed * 0.5 * from, hops[Math.min(2, hop - 1)]);
    f.rest = Math.max(f.rest, hop - 1);
    // Freiné par le sol à chaque rebond.
    const slow = 1.5, far = (speed * 0.62 * (1 - Math.exp(-Math.min(t, all * 1.6) * slow))) / slow, side = (b - 0.5) * 0.5;
    const dir = k.dir + side, x = c.x + Math.sin(dir) * far, z = c.z + Math.cos(dir) * far;
    // Il bascule dans le sens du choc et finit sur sa plus grande face : autour de sa longueur s'il est long, en tour complet s'il est plat.
    const s = Math.min(1, t / (all * 1.05)), ease = 1 - (1 - s) * (1 - s), flat = h < Math.min(w, d);
    const turns = ((flat ? 0 : 1) + (speed > 7 || flat ? 4 : 0)) * (Math.PI / 2), long = Math.max(w, d) > Math.min(w, d) * 1.5;
    const along = long ? (w > d ? turn : turn + Math.PI / 2) : k.dir, way = Math.cos(along - k.dir) < 0 ? -1 : 1;
    const tip = new Quaternion().setFromAxisAngle(new Vector3(Math.cos(along) * way, 0, -Math.sin(along) * way), turns * ease);
    const yaw = new Quaternion().setFromAxisAngle(UP, turn), twist = new Quaternion().setFromAxisAngle(UP, (a - 0.5) * 2.4 * ease);
    const q = twist.multiply(tip).multiply(yaw), m = f.matrix.makeRotationFromQuaternion(q), e = m.elements;
    // Posé sur le sol quel que soit son penchant : le coin le plus bas touche.
    let low = 0;
    for (const u of [-w / 2, w / 2]) for (const v of [0, h]) for (const r of [-d / 2, d / 2]) low = Math.min(low, e[1] * u + e[5] * v + e[9] * r);
    m.setPosition(x, y - low + 0.02, z);
    f.done = t > all * 1.7;
  }
  dispose(): void { this.mesh?.dispose(); }
}
