/**
 * Le décor : bâtiments et mobilier fondus en quelques maillages, sol mouillé, carte de lumière.
 * Construit une fois. Un business qui apparaît, change de rue ou disparaît ne refait que les locaux.
 */
import {
  BufferAttribute, BufferGeometry, CanvasTexture, DataTexture, DataUtils, DoubleSide, Group, HalfFloatType,
  LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, PlaneGeometry,
  RGBAFormat, SRGBColorSpace, Vector3, type IUniform,
} from 'three';
import { rectCenter } from '../core/query';
import type { AssetId, CellRect, GameState, MapDef, QuarterTurn } from '../core/types';
import { BUSINESS_IDS } from '../core/types';
import type { Library } from './assets';
import { MARGIN, patchMaterial, REFLECT_LAYER, seeded, U } from './shared';

export interface Placed { asset: AssetId; x: number; y?: number; z: number; rotY: number; obj?: number; open?: number }

interface Bucket { pos: number[]; nor: number[]; uv: number[]; obj: number[]; index: number[] }
const bucket = (): Bucket => ({ pos: [], nor: [], uv: [], obj: [], index: [] });

export interface Emitter { x: number; y: number; z: number; nx: number; nz: number; r: number; g: number; b: number; area: number }

/** Accumule des modèles et les fond en deux géométries : palette et néon. */
export class Merger {
  palette = bucket();
  neon = bucket();
  roof = bucket();
  private v = new Vector3();
  constructor(private lib: Library, private emitters: Map<string, Emitter> | null = null) {}

  add(p: Placed): void {
    const model = this.lib.model(p.asset);
    const world = new Matrix4().makeRotationY(p.rotY).setPosition(p.x, p.y ?? 0, p.z);
    for (const part of model.parts) {
      const m = world.clone().multiply(part.pivot);
      if (p.open && part.node === 'porte') m.multiply(new Matrix4().makeRotationY(-p.open * 1.92));
      if (p.open && part.node === 'couvercle') m.multiply(new Matrix4().makeRotationX(-p.open * 1.833));
      const out = part.node === 'toit' ? this.roof : part.neon ? this.neon : this.palette;
      const base = out.pos.length / 3;
      const count = part.pos.length / 3;
      for (let i = 0; i < count; i++) {
        this.v.fromArray(part.pos, i * 3).applyMatrix4(m);
        out.pos.push(this.v.x, this.v.y, this.v.z);
        this.v.fromArray(part.nor, i * 3).transformDirection(m);
        out.nor.push(this.v.x, this.v.y, this.v.z);
        out.uv.push(part.uv[i * 2], part.uv[i * 2 + 1]);
        out.obj.push(p.obj ?? 0);
      }
      for (const i of part.index) out.index.push(base + i);
      if (part.neon && this.emitters) this.collect(out, base, part.index);
    }
  }

  /** Chaque surface lumineuse éclaire le sol : regroupée par morceaux de 2 m. */
  private collect(out: Bucket, base: number, index: Uint32Array): void {
    const a = new Vector3(), b = new Vector3(), c = new Vector3(), n = new Vector3();
    for (let i = 0; i < index.length; i += 3) {
      const ia = base + index[i], ib = base + index[i + 1], ic = base + index[i + 2];
      a.fromArray(out.pos, ia * 3); b.fromArray(out.pos, ib * 3); c.fromArray(out.pos, ic * 3);
      n.crossVectors(b.clone().sub(a), c.clone().sub(a));
      const area = n.length() / 2;
      if (area < 1e-5) continue;
      n.normalize();
      a.add(b).add(c).divideScalar(3);
      const col = (Math.min(7, Math.floor(out.uv[ia * 2 + 1] * 8)) * 8 + Math.min(7, Math.floor(out.uv[ia * 2] * 8))) * 3;
      const key = `${Math.floor(a.x / 2)},${Math.floor(a.y / 3)},${Math.floor(a.z / 2)},${Math.round(n.x)},${Math.round(n.z)},${col}`;
      let e = this.emitters!.get(key);
      if (!e) {
        const k = this.lib.colors;
        this.emitters!.set(key, (e = { x: 0, y: 0, z: 0, nx: n.x, nz: n.z, r: k[col], g: k[col + 1], b: k[col + 2], area: 0 }));
      }
      e.x += a.x * area; e.y += a.y * area; e.z += a.z * area; e.area += area;
    }
  }

  static geometry(b: Bucket): BufferGeometry | null {
    if (!b.index.length) return null;
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(b.pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(b.nor), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(b.uv), 2));
    g.setAttribute('aObj', new BufferAttribute(new Float32Array(b.obj), 1));
    g.setIndex(new BufferAttribute(b.pos.length / 3 > 65535 ? new Uint32Array(b.index) : new Uint16Array(b.index), 1));
    g.computeBoundingSphere();
    return g;
  }
}

export interface LightSpot { x: number; y: number; z: number; r: number; g: number; b: number; power: number; radius: number; nx?: number; nz?: number }
/** Halo ou cône à dessiner autour d'une source. */
export interface Halo { x: number; y: number; z: number; r: number; g: number; b: number; size: number; cone: boolean }

const extW = (map: MapDef) => map.width + MARGIN * 2;
const extD = (map: MapDef) => map.depth + MARGIN * 2;

interface Tile { asset: AssetId; rect: CellRect; rot: QuarterTurn }

/** Rues prolongées et immeubles autour du quartier : la ville continue. */
function outskirts(map: MapDef): { tiles: Tile[]; buildings: Placed[] } {
  const tiles: Tile[] = [];
  const buildings: Placed[] = [];
  const streets = Object.values(map.streets).map((s) => s.exitZone.cz);
  const xs: number[] = [], zs: number[] = [];
  for (let x = -MARGIN; x < 0; x += 4) xs.push(x);
  for (let x = map.width; x < map.width + MARGIN - 2; x += 4) xs.push(x);
  for (let z = -MARGIN; z < 0; z += 4) zs.push(z);
  for (let z = map.depth; z < map.depth + MARGIN - 2; z += 4) zs.push(z);
  for (const z of streets) {
    for (const x of xs) {
      tiles.push({ asset: 'trottoir', rect: { cx: x, cz: z, w: 4, d: 3 }, rot: 0 });
      tiles.push({ asset: 'route_droite', rect: { cx: x, cz: z + 3, w: 4, d: 8 }, rot: 0 });
      tiles.push({ asset: 'trottoir', rect: { cx: x, cz: z + 11, w: 4, d: 3 }, rot: 2 });
    }
  }
  const avenue = map.tiles.find((t) => t.asset === 'route_croisement')?.rect.cx ?? 43;
  for (const z of zs) {
    tiles.push({ asset: 'trottoir', rect: { cx: avenue - 3, cz: z, w: 3, d: 4 }, rot: 1 });
    tiles.push({ asset: 'route_droite', rect: { cx: avenue, cz: z, w: 8, d: 4 }, rot: 1 });
    tiles.push({ asset: 'trottoir', rect: { cx: avenue + 8, cz: z, w: 3, d: 4 }, rot: 3 });
  }
  const rand = seeded(4242);
  const kinds: AssetId[] = ['immeuble_a', 'immeuble_b', 'immeuble_a', 'maison_b', 'immeuble_b', 'maison_a'];
  const put = (x: number, z: number, turn: number) => {
    buildings.push({ asset: kinds[Math.floor(rand() * kinds.length)], x, z, rotY: (turn * Math.PI) / 2, obj: 1 });
  };
  const bands = [0, ...streets.map((z) => z + 14)];
  bands.forEach((z, i) => {
    for (const x of [-9, -25, map.width + 9, map.width + 25]) put(x, z + 6, i === bands.length - 1 ? 2 : 0);
  });
  for (let x = 7; x < map.width - 4; x += 16) {
    if (x > avenue - 11 && x < avenue + 19) continue;
    put(x, -10, 0);
    put(x + 4, -26, 0);
    put(x, map.depth + 10, 2);
  }
  put(avenue - 11, -10, 0); put(avenue + 19, -10, 0);
  put(avenue - 11, map.depth + 10, 2); put(avenue + 19, map.depth + 10, 2);
  return { tiles, buildings };
}

/** Sol peint : remplace les dalles tant qu'elles manquent, et couvre les cours. */
function paintGround(map: MapDef, tiles: Tile[], lib: Library): CanvasTexture {
  const S = 10;
  const canvas = document.createElement('canvas');
  canvas.width = extW(map) * S;
  canvas.height = extD(map) * S;
  const c = canvas.getContext('2d')!;
  c.setTransform(S, 0, 0, S, MARGIN * S, MARGIN * S);
  c.fillStyle = '#33383a';
  c.fillRect(-MARGIN, -MARGIN, extW(map), extD(map));
  const rand = seeded(9);
  // Cours : terre, herbe pauvre et gravier.
  for (let i = 0; i < 1500; i++) {
    c.fillStyle = ['#2c3a30', '#3a3d3c', '#2f3335', '#34402f', '#41423f'][Math.floor(rand() * 5)];
    c.globalAlpha = 0.16 + rand() * 0.2;
    c.beginPath();
    c.ellipse(rand() * extW(map) - MARGIN, rand() * extD(map) - MARGIN, 0.6 + rand() * 3.2, 0.5 + rand() * 2, rand() * 3, 0, 7);
    c.fill();
  }
  c.globalAlpha = 1;
  for (const t of tiles) {
    const { cx, cz, w, d } = t.rect;
    if (lib.model(t.asset).loaded) continue;
    c.save();
    c.translate(cx + w / 2, cz + d / 2);
    c.rotate((-t.rot * Math.PI) / 2);
    const [lw, ld] = t.rot % 2 ? [d, w] : [w, d];
    if (t.asset.startsWith('trottoir')) {
      c.fillStyle = '#565b64';
      c.fillRect(-lw / 2, -ld / 2, lw, ld);
      c.fillStyle = '#868a90';
      c.fillRect(-lw / 2, ld / 2 - 0.22, lw, 0.22);
      if (t.asset === 'trottoir_coin') c.fillRect(lw / 2 - 0.22, -ld / 2, 0.22, ld);
    } else {
      c.fillStyle = '#2d3139';
      c.fillRect(-lw / 2, -ld / 2, lw, ld);
      c.fillStyle = '#b9bab2';
      if (t.asset === 'route_droite') c.fillRect(-lw / 2 + 0.8, -0.07, lw - 1.6, 0.14);
      if (t.asset === 'route_passage') for (let k = -3.25; k < 3.5; k += 1.1) c.fillRect(-lw / 2 + 0.3, k, lw - 0.6, 0.5);
    }
    c.restore();
  }
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.anisotropy = 8;
  return tex;
}

/** Texels de la carte de lumière par mètre. */
const LIGHT_RES = 3;

/** Lumières fixes peintes dans une texture au sol. Alpha = occlusion au pied des murs. */
class LightMap {
  readonly texture: DataTexture;
  private readonly w: number;
  private readonly d: number;
  /** Lumière de tout ce qui ne change jamais. */
  private readonly base: Float32Array;
  private readonly sum: Float32Array;
  private readonly data: Uint16Array;
  /** Lumières ajoutées par les locaux affichés. */
  private extra: LightSpot[] = [];

  constructor(private map: MapDef, fixed: LightSpot[]) {
    this.w = extW(map) * LIGHT_RES;
    this.d = extD(map) * LIGHT_RES;
    this.base = new Float32Array(this.w * this.d * 3);
    this.data = new Uint16Array(this.w * this.d * 4);
    for (const s of fixed) this.paint(this.base, s);
    this.sum = this.base.slice();
    this.shade();
    this.write([0, 0, this.w - 1, this.d - 1]);
    this.texture = new DataTexture(this.data, this.w, this.d, RGBAFormat, HalfFloatType);
    this.texture.magFilter = this.texture.minFilter = LinearFilter;
    this.texture.needsUpdate = true;
  }

  /** Remplace les lumières des locaux : seules leurs parcelles sont repeintes. */
  setExtra(spots: LightSpot[]): void {
    const touched = [...this.extra, ...spots].map((s) => this.bounds(s));
    this.extra = spots;
    this.sum.set(this.base);
    for (const s of spots) this.paint(this.sum, s);
    for (const r of touched) this.write(r);
    this.texture.needsUpdate = true;
  }

  private wall(x: number, z: number): boolean {
    const { map } = this;
    const cx = Math.floor(x), cz = Math.floor(z);
    return cx >= 0 && cz >= 0 && cx < map.width && cz < map.depth && map.cells[cz * map.width + cx] === 'mur';
  }

  private bounds(s: LightSpot): [number, number, number, number] {
    return [
      Math.max(0, Math.floor((s.x - s.radius + MARGIN) * LIGHT_RES)), Math.max(0, Math.floor((s.z - s.radius + MARGIN) * LIGHT_RES)),
      Math.min(this.w - 1, Math.ceil((s.x + s.radius + MARGIN) * LIGHT_RES)), Math.min(this.d - 1, Math.ceil((s.z + s.radius + MARGIN) * LIGHT_RES)),
    ];
  }

  private paint(acc: Float32Array, s: LightSpot): void {
    const [x0, z0, x1, z1] = this.bounds(s);
    for (let j = z0; j <= z1; j++) {
      for (let i = x0; i <= x1; i++) {
        const x = (i + 0.5) / LIGHT_RES - MARGIN, z = (j + 0.5) / LIGHT_RES - MARGIN;
        const dx = x - s.x, dz = z - s.z, d2 = dx * dx + dz * dz;
        const q = d2 / (s.radius * s.radius);
        if (q >= 1) continue;
        const dist = Math.sqrt(d2), steps = Math.ceil(dist / 0.45);
        let free = false, blocked = false;
        for (let k = 0; k <= steps && !blocked; k++) {
          const w = this.wall(s.x + (dx * k) / Math.max(1, steps), s.z + (dz * k) / Math.max(1, steps));
          if (!w) free = true; else if (free) blocked = true;
        }
        if (blocked) continue;
        // Une enseigne n'éclaire que devant elle.
        const facing = s.nx || s.nz ? Math.min(1, Math.max(0, (dx * (s.nx ?? 0) + dz * (s.nz ?? 0)) / Math.max(dist, 0.3) * 2 + 0.35)) : 1;
        const f = (facing * s.power * (1 - q) * (1 - q)) / (1 + d2 * 0.07 + s.y * s.y * 0.02);
        const o = (j * this.w + i) * 3;
        acc[o] += s.r * f; acc[o + 1] += s.g * f; acc[o + 2] += s.b * f;
      }
    }
  }

  private shade(): void {
    for (let j = 0; j < this.d; j++) {
      for (let i = 0; i < this.w; i++) {
        const x = (i + 0.5) / LIGHT_RES - MARGIN, z = (j + 0.5) / LIGHT_RES - MARGIN;
        let near = 0;
        for (const [a, b, w] of [[0.5, 0, 1], [-0.5, 0, 1], [0, 0.5, 1], [0, -0.5, 1], [1.2, 0, 0.6], [-1.2, 0, 0.6], [0, 1.2, 0.6], [0, -1.2, 0.6]]) {
          if (this.wall(x + a, z + b)) near += w;
        }
        this.data[(j * this.w + i) * 4 + 3] = DataUtils.toHalfFloat(Math.max(0.25, 1 - near * 0.3));
      }
    }
  }

  private write([x0, z0, x1, z1]: [number, number, number, number]): void {
    const { sum, data } = this;
    for (let j = z0; j <= z1; j++) {
      for (let i = x0; i <= x1; i++) {
        const o = j * this.w + i;
        // Les zones très éclairées plafonnent en douceur, sans perdre leur teinte.
        const peak = Math.max(sum[o * 3], sum[o * 3 + 1], sum[o * 3 + 2]);
        const soft = 1.25 / (1 + peak * 0.75);
        for (let k = 0; k < 3; k++) data[o * 4 + k] = DataUtils.toHalfFloat(sum[o * 3 + k] * soft);
      }
    }
  }
}

export class City {
  readonly group = new Group();
  halos: Halo[] = [];
  /** Change à chaque reconstruction. */
  version = 0;
  readonly roofFade: Record<string, IUniform<number>> = {};
  private signature = '';
  private roofs: MeshLambertMaterial[] = [];
  /** Les trois locaux, seule partie du décor qui change. */
  private lotMeshes: Mesh[] = [];
  private fixedHalos: Halo[] = [];
  private light!: LightMap;
  private solid: MeshLambertMaterial;
  private neon: MeshBasicMaterial;
  private wetTiles: MeshLambertMaterial;
  private wetBase: MeshLambertMaterial;
  private readonly ext: ReturnType<typeof outskirts>;

  constructor(private map: MapDef, private lib: Library, ground: Record<string, IUniform>) {
    this.ext = outskirts(map);
    this.solid = patchMaterial(new MeshLambertMaterial({ map: lib.palette, side: DoubleSide, shadowSide: DoubleSide }), 'city');
    this.neon = patchMaterial(new MeshBasicMaterial({ map: lib.palette, side: DoubleSide }), 'neon');
    this.wetTiles = patchMaterial(new MeshLambertMaterial({ map: lib.palette }), 'ground', ground);
    const tiles: Tile[] = [...map.tiles, ...this.ext.tiles];
    this.wetBase = patchMaterial(new MeshLambertMaterial({ map: paintGround(map, tiles, lib) }), 'ground', ground);

    const plane = new PlaneGeometry(extW(map), extD(map));
    plane.rotateX(-Math.PI / 2);
    const base = new Mesh(plane, this.wetBase);
    base.position.set(map.width / 2, -0.025, map.depth / 2);
    base.receiveShadow = true;
    this.group.add(base);

    const merger = new Merger(lib);
    for (const t of tiles) {
      const c = rectCenter(t.rect);
      merger.add({ asset: t.asset, x: c.x, z: c.z, rotY: (t.rot * Math.PI) / 2, obj: t.asset.startsWith('trottoir') ? 1 : 0 });
    }
    const tileGeometry = Merger.geometry(merger.palette);
    if (tileGeometry) {
      const mesh = new Mesh(tileGeometry, this.wetTiles);
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }
    this.buildFixed();
  }

  update(state: GameState | null): void {
    const lots = new Map<string, AssetId>();
    if (state) for (const id of BUSINESS_IDS) {
      const b = state.businesses[id];
      if (b.level > 0 && b.streetId) lots.set(b.streetId, id);
    }
    const signature = [...lots].map(([k, v]) => `${k}=${v}`).sort().join();
    if (this.version && signature === this.signature) return;
    this.signature = signature;
    this.buildLots(lots);
  }

  private buildLots(lots: Map<string, AssetId>): void {
    for (const m of this.lotMeshes) { this.group.remove(m); m.geometry.dispose(); }
    const emitters = new Map<string, Emitter>();
    const merger = new Merger(this.lib, emitters);
    for (const b of this.map.buildings) {
      if (!b.businessLot) continue;
      const c = rectCenter(b.rect);
      merger.add({ asset: lots.get(b.businessLot) ?? b.asset, x: c.x, z: c.z, rotY: (b.rot * Math.PI) / 2, obj: 1 });
    }
    this.lotMeshes = this.addMeshes(merger, true);
    const spots: LightSpot[] = [];
    this.halos = [...this.fixedHalos];
    this.emit(emitters, spots, this.halos);
    this.light.setExtra(spots);
    this.version++;
  }

  private buildFixed(): void {
    const { map, lib } = this;
    const emitters = new Map<string, Emitter>();
    const main = new Merger(lib, emitters);
    const spots: LightSpot[] = [];
    const halos = this.fixedHalos;

    const attach = (p: Placed) => {
      const model = lib.model(p.asset);
      const node = model.nodes.get('lumiere');
      if (!node) return;
      const v = new Vector3().setFromMatrixPosition(node).applyMatrix4(new Matrix4().makeRotationY(p.rotY).setPosition(p.x, 0, p.z));
      spots.push({ x: v.x, y: v.y, z: v.z, r: 1, g: 0.5, b: 0.16, power: 1.15, radius: 12 });
      halos.push({ x: v.x, y: v.y - 0.05, z: v.z, r: 1, g: 0.56, b: 0.26, size: 1.35, cone: true });
    };

    for (const b of map.buildings) {
      if (b.businessLot) continue;
      const c = rectCenter(b.rect);
      main.add({ asset: b.asset, x: c.x, z: c.z, rotY: (b.rot * Math.PI) / 2, obj: 1 });
      if (b.enterable) {
        this.addRoof(b.id, main);
        // Plafonniers : trois ampoules chaudes à la planque, des tubes froids à l'épicerie.
        const warm = b.id === map.hideout.buildingId;
        for (const k of [-0.32, 0, 0.32]) {
          spots.push({
            x: c.x + k * b.rect.w, y: 3, z: c.z - (warm ? 0.5 : 0), radius: 7.5, power: warm ? 1.15 : 0.7,
            r: warm ? 1 : 0.75, g: warm ? 0.66 : 0.95, b: warm ? 0.36 : 1,
          });
        }
      }
    }
    for (const o of map.objects) {
      const c = rectCenter(o.rect);
      const p: Placed = { asset: o.asset, x: c.x, z: c.z, rotY: (o.rot * Math.PI) / 2 };
      main.add(p);
      attach(p);
    }
    // Lampadaires des rues prolongées.
    for (const s of Object.values(map.streets)) {
      const z = s.exitZone.cz;
      for (const x of [-34, -20, -8, map.width + 8, map.width + 22]) {
        const p: Placed = { asset: 'lampadaire', x: x + 0.5, z: z + 2.5, rotY: 0 };
        main.add(p);
        attach(p);
      }
    }
    this.emit(emitters, spots, halos);
    this.addMeshes(main, true);

    const sides = [0, 1, 2, 3].map(() => new Merger(lib));
    for (const b of this.ext.buildings) sides[b.x < 0 ? 0 : b.x > map.width ? 1 : b.z < 0 ? 2 : 3].add(b);
    for (const s of sides) this.addMeshes(s, false);

    this.light = new LightMap(map, spots);
    U.uLight.value.dispose();
    U.uLight.value = this.light.texture;
    U.uLightRect.value.set(-MARGIN, -MARGIN, 1 / extW(map), 1 / extD(map));
  }

  /** Surfaces lumineuses -> lumière au sol et halos. */
  private emit(emitters: Map<string, Emitter>, spots: LightSpot[], halos: Halo[]): void {
    for (const e of emitters.values()) {
      const x = e.x / e.area, y = e.y / e.area, z = e.z / e.area;
      const max = Math.max(e.r, e.g, e.b), min = Math.min(e.r, e.g, e.b);
      const tube = max > 0.6 && min / max < 0.1;
      const size = Math.sqrt(e.area);
      if (y < 5.4) {
        spots.push({
          x: x + e.nx * 0.5, y, z: z + e.nz * 0.5, r: e.r, g: e.g, b: e.b,
          power: Math.min(tube ? 0.62 : 0.34, size * (tube ? 0.62 : 0.24)), radius: tube ? 9 : 5.5, nx: e.nx, nz: e.nz,
        });
      }
      if (tube && size > 0.28) halos.push({ x: x + e.nx * 0.25, y, z: z + e.nz * 0.25, r: e.r, g: e.g, b: e.b, size: 0.55 + size * 0.7, cone: false });
    }
  }

  private addMesh(geometry: BufferGeometry | null, material: Mesh['material'], shadow: boolean): Mesh | null {
    if (!geometry) return null;
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = shadow;
    mesh.layers.enable(REFLECT_LAYER);
    this.group.add(mesh);
    return mesh;
  }
  private addMeshes(m: Merger, shadow: boolean): Mesh[] {
    return [
      this.addMesh(Merger.geometry(m.palette), this.solid, shadow), this.addMesh(Merger.geometry(m.neon), this.neon, false),
    ].filter((mesh) => mesh !== null);
  }
  private addRoof(id: string, m: Merger): void {
    const geometry = Merger.geometry(m.roof);
    m.roof = bucket();
    if (!geometry) return;
    const fade = (this.roofFade[id] ??= { value: 1 });
    const material = patchMaterial(new MeshLambertMaterial({ map: this.lib.palette, side: DoubleSide }), 'city');
    const patch = material.onBeforeCompile;
    material.onBeforeCompile = (shader, gl) => {
      patch(shader, gl);
      shader.uniforms.uRoof = fade;
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uRoof;')
        .replace('#include <map_fragment>', '#include <map_fragment>\nif (ign(gl_FragCoord.xy) >= uRoof) discard;');
    };
    material.customProgramCacheKey = () => 'clan-roof';
    this.roofs.push(material);
    this.addMesh(geometry, material, false);
  }

  dispose(): void {
    for (const m of this.group.children as Mesh[]) m.geometry.dispose();
    for (const m of this.roofs) m.dispose();
    this.wetBase.map?.dispose();
    for (const m of [this.solid, this.neon, this.wetTiles, this.wetBase]) m.dispose();
    U.uLight.value.dispose();
  }
}
