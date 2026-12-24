/**
 * Le décor : bâtiments et mobilier fondus par blocs (`chunks.ts`), sol mouillé, carte de lumière.
 * Construit une fois. Un business qui apparaît, change de rue ou disparaît ne refait que les locaux.
 */
import {
  BufferAttribute, BufferGeometry, CanvasTexture, DataTexture, DataUtils, DoubleSide, Group, HalfFloatType,
  LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, MeshBasicMaterial, MeshDepthMaterial, MeshLambertMaterial, RGBAFormat, SRGBColorSpace, Vector3, type IUniform,
} from 'three';
import { V4_OPEN, rectCenter } from '../core/query';
import type { AssetId, CellRect, DistrictId, GameState, MapDef, MapObject, QuarterTurn } from '../core/types';
import { BUSINESS_IDS } from '../core/types';
import { ASSETS } from '../data';
import { parkedPaint, swatchOf } from './paint';
import type { Library } from './assets';
import { chunkKey, ChunkMesh, type Piece } from './chunks';
import type { Zones } from './district';
import { MARGIN, patchMaterial, REFLECT_LAYER, seeded, U } from './shared';
import { prisonLamps, prisonOf } from './prison';
import { Skyline, type Standing } from './skyline';
import { basins, flat, water, without } from './water';

export interface Placed {
  asset: AssetId; x: number; y?: number; z: number; rotY: number; obj?: number; open?: number;
  /** Rang de palette donné aux parties lumineuses, à la place du leur. */
  glow?: number;
  /** Carrosserie repeinte : rang de palette remplacé, et le nouveau. */
  paint?: { from: number; to: number } | null;
  /** Nœud laissé de côté, ou seul gardé. */
  without?: string; only?: string;
}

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
      if ((p.without && part.node === p.without) || (p.only && part.node !== p.only)) continue;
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
        if (part.neon && p.glow !== undefined) out.uv.push(((p.glow % 8) + 0.5) / 8, (Math.floor(p.glow / 8) + 0.5) / 8);
        else if (p.paint && !part.neon && swatchOf(part, i) === p.paint.from) out.uv.push(((p.paint.to % 8) + 0.5) / 8, (Math.floor(p.paint.to / 8) + 0.5) / 8);
        else out.uv.push(part.uv[i * 2], part.uv[i * 2 + 1]);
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

/** Répartit les modèles par blocs, d'après leur centre. */
class Blocks {
  private mergers = new Map<string, Merger>();
  constructor(private lib: Library, private emitters: Map<string, Emitter> | null = null) {}
  add(p: Placed): void {
    const key = chunkKey(p.x, p.z);
    let m = this.mergers.get(key);
    if (!m) this.mergers.set(key, (m = new Merger(this.lib, this.emitters)));
    m.add(p);
  }
  pieces(part: 'palette' | 'neon', shadow: boolean): Piece[] {
    return [...this.mergers.values()].map((m) => ({ geometry: Merger.geometry(m[part]), shadow })).filter((p) => p.geometry);
  }
}

const MAX_ROOFS = 32;

export interface LightSpot { x: number; y: number; z: number; r: number; g: number; b: number; power: number; radius: number; nx?: number; nz?: number }
/** Halo ou cône à dessiner autour d'une source. */
export interface Halo { x: number; y: number; z: number; r: number; g: number; b: number; size: number; cone: boolean }

const extW = (map: MapDef) => map.width + MARGIN * 2;
const extD = (map: MapDef) => map.depth + MARGIN * 2;

/** Rangs de `fenetre_chaude` et `neon_menthe` dans la palette : ampoules du Centre-ville et du Port. */
const GLOW_CENTRE = 54, GLOW_PORT = 60;
type Lamp = readonly [r: number, g: number, b: number];
const LAMP: Record<DistrictId, Lamp> = { banlieue: [1, 0.5, 0.16], port: [0.52, 0.91, 0.74], centre: [1, 0.62, 0.27] };
const LAMP_HALO: Record<DistrictId, Lamp> = { banlieue: [1, 0.56, 0.26], port: [0.52, 0.91, 0.76], centre: [1, 0.69, 0.35] };

interface Tile { asset: AssetId; rect: CellRect; rot: QuarterTurn }

/** Premières cases des rues (trottoir compris) qui touchent chaque bord de la carte. */
interface Exits { west: Road[]; east: Road[]; north: Road[]; south: Road[] }
interface Road { at: number; width: number }
const WALK = 3;

function exitsOf(map: MapDef): Exits {
  const scan = (length: number, cell: (i: number) => number): Road[] => {
    const out: Road[] = [];
    for (let i = 0; i < length; i++) {
      if (map.ground[cell(i)] !== 'route') continue;
      let end = i;
      while (end < length && map.ground[cell(end)] === 'route') end++;
      if (end - i >= 8) out.push({ at: i - WALK, width: end - i });
      i = end;
    }
    return out;
  };
  const W = map.width, D = map.depth;
  return {
    west: scan(D, (i) => i * W), east: scan(D, (i) => i * W + W - 1),
    north: scan(W, (i) => i), south: scan(W, (i) => (D - 1) * W + i),
  };
}

/** Rues prolongées et immeubles autour de la carte : la ville continue. */
function outskirts(map: MapDef, zones: Zones, lib: Library): { tiles: Tile[]; buildings: Placed[]; exits: Exits } {
  const tiles: Tile[] = [];
  const buildings: Placed[] = [];
  const exits = exitsOf(map);
  /** Chaussée de 8 : la Banlieue garde la sienne, les quartiers neufs ont une file de stationnement. */
  const lane = (x: number, z: number): AssetId => {
    const part = zones.at(Math.min(map.width - 1, Math.max(0, x)), Math.min(map.depth - 1, Math.max(0, z)));
    return part.port + part.centre > 0.5 && lib.model('rue_droite').loaded ? 'rue_droite' : 'route_droite';
  };
  const steps = (length: number, before: boolean) => {
    const out: number[] = [];
    if (before) for (let i = -MARGIN; i < 0; i += 4) out.push(i);
    else for (let i = length; i < length + MARGIN - 2; i += 4) out.push(i);
    return out;
  };
  for (const [roads, before] of [[exits.west, true], [exits.east, false]] as const) {
    for (const r of roads) for (const x of steps(map.width, before)) {
      tiles.push({ asset: 'trottoir', rect: { cx: x, cz: r.at, w: 4, d: 3 }, rot: 0 });
      if (r.width === 12) tiles.push({ asset: 'avenue_droite', rect: { cx: x, cz: r.at + WALK, w: 4, d: 12 }, rot: 0 });
      else for (let k = 0; k + 8 <= r.width; k += 8) tiles.push({ asset: lane(x, r.at + 7), rect: { cx: x, cz: r.at + WALK + k, w: 4, d: 8 }, rot: 0 });
      // Le trottoir sud du quai est le bord de l'eau, dehors comme sur la carte.
      const edge = r.at + WALK + r.width;
      if (map.water.some((b) => b.cz === edge + WALK)) tiles.push({ asset: 'quai', rect: { cx: x, cz: edge, w: 4, d: 3 }, rot: 0 });
      else tiles.push({ asset: 'trottoir', rect: { cx: x, cz: edge, w: 4, d: 3 }, rot: 2 });
    }
  }
  for (const [roads, before] of [[exits.north, true], [exits.south, false]] as const) {
    for (const r of roads) for (const z of steps(map.depth, before)) {
      tiles.push({ asset: 'trottoir', rect: { cx: r.at, cz: z, w: 3, d: 4 }, rot: 1 });
      if (r.width === 12) tiles.push({ asset: 'avenue_droite', rect: { cx: r.at + WALK, cz: z, w: 12, d: 4 }, rot: 1 });
      else for (let k = 0; k + 8 <= r.width; k += 8) tiles.push({ asset: lane(r.at + 7, z), rect: { cx: r.at + WALK + k, cz: z, w: 8, d: 4 }, rot: 1 });
      tiles.push({ asset: 'trottoir', rect: { cx: r.at + WALK + r.width, cz: z, w: 3, d: 4 }, rot: 3 });
    }
  }
  const rand = seeded(4242);
  const kinds: AssetId[] = ['immeuble_a', 'immeuble_b', 'immeuble_a', 'maison_b', 'immeuble_b', 'maison_a'];
  // Chaque quartier continue avec ses propres façades ; un modèle absent laisse la place à ceux de la Banlieue.
  const ready = (list: AssetId[]) => list.filter((id) => lib.model(id).loaded);
  const dock = ready(['hangar', 'hangar', 'immeuble_a']), smart = ready(['immeuble_c', 'immeuble_c', 'immeuble_b']);
  const lakes = basins(map);
  const put = (x: number, z: number, turn: number) => {
    const roll = rand(), part = zones.at(x, z);
    const list = part.port > 0.5 && dock.length ? dock : part.centre > 0.5 && smart.length ? smart : kinds;
    const asset = list[Math.floor(roll * list.length)];
    const [w, d] = ASSETS[asset].cells, reach = Math.max(w, d) / 2;
    // Rien au large : la vue sur l'eau reste ouverte.
    if (lakes.some((l) => x + reach > l.cx && x - reach < l.cx + l.w && z + reach > l.cz && z - reach < l.cz + l.d)) return;
    buildings.push({ asset, x, z, rotY: (turn * Math.PI) / 2, obj: 1 });
  };
  const clear = (roads: Road[], from: number, to: number) => roads.every((r) => to <= r.at || from >= r.at + r.width + WALK * 2);
  // Rangées de 12 m entre les rues, vues depuis l'ouest puis l'est.
  const starts = new Set([0]);
  for (const r of [...exits.west, ...exits.east]) starts.add(r.at + r.width + WALK * 2);
  const bands = [...starts].sort((a, b) => a - b);
  for (let i = 0; i < bands.length; i++) {
    const next = bands[i + 1] ?? map.depth;
    if (next - bands[i] >= 40) bands.splice(i + 1, 0, bands[i] + 14);
  }
  bands.forEach((z, i) => {
    for (const x of [-9, -25, map.width + 9, map.width + 25]) {
      if (clear(x < 0 ? exits.west : exits.east, z, z + 12)) put(x, z + 6, i === bands.length - 1 ? 2 : 0);
    }
  });
  for (let x = 7; x < map.width - 4; x += 16) {
    if (clear(exits.north, x - 7, x + 11)) { put(x, -10, 0); put(x + 4, -26, 0); }
    if (clear(exits.south, x - 7, x + 11)) put(x, map.depth + 10, 2);
  }
  for (const r of exits.north) { put(r.at - 8, -10, 0); put(r.at + r.width + 14, -10, 0); }
  for (const r of exits.south) { put(r.at - 8, map.depth + 10, 2); put(r.at + r.width + 14, map.depth + 10, 2); }
  return { tiles, buildings, exits };
}

/** Sol peint : remplace les dalles tant qu'elles manquent, et couvre les cours. */
function paintGround(map: MapDef, tiles: Tile[], lib: Library): CanvasTexture {
  // La toile reste sous 4096 points de côté.
  const S = Math.min(10, Math.floor(4096 / Math.max(extW(map), extD(map))));
  const canvas = document.createElement('canvas');
  canvas.width = extW(map) * S;
  canvas.height = extD(map) * S;
  const c = canvas.getContext('2d')!;
  c.setTransform(S, 0, 0, S, MARGIN * S, MARGIN * S);
  c.fillStyle = '#33383a';
  c.fillRect(-MARGIN, -MARGIN, extW(map), extD(map));
  const rand = seeded(9);
  // Cours : terre, herbe pauvre et gravier.
  for (let i = 0; i < (extW(map) * extD(map)) / 23.6; i++) {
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
    if (t.asset === 'quai' || t.asset.startsWith('dalle')) {
      c.fillStyle = t.asset === 'dalle_place' ? '#7d725f' : '#5d6065';
      c.fillRect(-lw / 2, -ld / 2, lw, ld);
      c.strokeStyle = '#4b4e53'; c.lineWidth = 0.08;
      c.strokeRect(-lw / 2, -ld / 2, lw, ld);
    } else if (t.asset.startsWith('trottoir')) {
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
      if (t.asset === 'rue_droite') c.fillRect(-lw / 2 + 0.8, 0.93, lw - 1.6, 0.14);
      if (t.asset === 'avenue_droite') c.fillRect(-lw / 2, -0.2, lw, 0.12);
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

type Box = [x0: number, z0: number, x1: number, z1: number];
/** Lumière d'un point d'un intérieur : r, g, b, puis part du ciel. */
export type Tone = (x: number, z: number, out: [number, number, number, number]) => void;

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
  /** Intérieur ouvert : sa lumière remplace celle de la carte sur ce rectangle. */
  private room: { rect: CellRect; tone: Tone } | null = null;
  /** Vrai une fois la texture sur la carte graphique : ensuite, seules les lignes changées y repartent. */
  private sent = false;

  constructor(private map: MapDef, fixed: LightSpot[]) {
    this.w = extW(map) * LIGHT_RES;
    this.d = extD(map) * LIGHT_RES;
    this.base = new Float32Array(this.w * this.d * 3);
    this.data = new Uint16Array(this.w * this.d * 4);
    for (const s of fixed) this.paint(this.base, s);
    this.sum = this.base.slice();
    this.shade([0, 0, this.w - 1, this.d - 1]);
    this.write([0, 0, this.w - 1, this.d - 1]);
    this.texture = new DataTexture(this.data, this.w, this.d, RGBAFormat, HalfFloatType);
    this.texture.magFilter = this.texture.minFilter = LinearFilter;
    this.texture.onUpdate = () => { this.sent = true; };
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
  /** Allume (1) ou éteint (-1) des lumières fixes. */
  toggle(spots: LightSpot[], sign: 1 | -1): void {
    for (const s of spots) {
      const lit = { ...s, power: s.power * sign };
      this.paint(this.base, lit);
      this.paint(this.sum, lit);
      this.write(this.bounds(s));
    }
    if (spots.length) this.texture.needsUpdate = true;
  }

  /** Éclaire un intérieur, ou rend le rectangle à la ville avec null. */
  setRoom(room: { rect: CellRect; tone: Tone } | null): void {
    const old = this.room;
    this.room = room;
    for (const r of [old, room]) {
      if (!r) continue;
      const box = this.box(r.rect.cx, r.rect.cz, r.rect.cx + r.rect.w, r.rect.cz + r.rect.d);
      if (r === old && r.rect !== room?.rect) this.shade(box);
      this.write(box);
    }
    if (old || room) this.texture.needsUpdate = true;
  }
  private box(x0: number, z0: number, x1: number, z1: number): Box {
    return [
      Math.max(0, Math.round((x0 + MARGIN) * LIGHT_RES)), Math.max(0, Math.round((z0 + MARGIN) * LIGHT_RES)),
      Math.min(this.w, Math.round((x1 + MARGIN) * LIGHT_RES)) - 1, Math.min(this.d, Math.round((z1 + MARGIN) * LIGHT_RES)) - 1,
    ];
  }

  private wall(x: number, z: number): boolean {
    const { map } = this;
    const cx = Math.floor(x), cz = Math.floor(z);
    return cx >= 0 && cz >= 0 && cx < map.width && cz < map.depth && map.cells[cz * map.width + cx] === 'mur';
  }

  private bounds(s: LightSpot): Box {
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

  private shade([x0, z0, x1, z1]: Box): void {
    for (let j = z0; j <= z1; j++) {
      for (let i = x0; i <= x1; i++) {
        const x = (i + 0.5) / LIGHT_RES - MARGIN, z = (j + 0.5) / LIGHT_RES - MARGIN;
        let near = 0;
        for (const [a, b, w] of [[0.5, 0, 1], [-0.5, 0, 1], [0, 0.5, 1], [0, -0.5, 1], [1.2, 0, 0.6], [-1.2, 0, 0.6], [0, 1.2, 0.6], [0, -1.2, 0.6]]) {
          if (this.wall(x + a, z + b)) near += w;
        }
        this.data[(j * this.w + i) * 4 + 3] = DataUtils.toHalfFloat(Math.max(0.25, 1 - near * 0.3));
      }
    }
  }

  private write([x0, z0, x1, z1]: Box): void {
    const { sum, data } = this;
    for (let j = z0; j <= z1; j++) {
      for (let i = x0; i <= x1; i++) {
        const o = j * this.w + i;
        // Les zones très éclairées plafonnent en douceur, sans perdre leur teinte.
        const peak = Math.max(0, sum[o * 3], sum[o * 3 + 1], sum[o * 3 + 2]);
        const soft = 1.25 / (1 + peak * 0.75);
        for (let k = 0; k < 3; k++) data[o * 4 + k] = DataUtils.toHalfFloat(Math.max(0, sum[o * 3 + k]) * soft);
      }
      if (this.sent && x1 >= x0) this.texture.addUpdateRange((j * this.w + x0) * 4, (x1 - x0 + 1) * 4);
    }
    const { room } = this;
    if (!room) return;
    const [rx0, rz0, rx1, rz1] = this.box(room.rect.cx, room.rect.cz, room.rect.cx + room.rect.w, room.rect.cz + room.rect.d);
    const out: [number, number, number, number] = [0, 0, 0, 1];
    for (let j = Math.max(z0, rz0); j <= Math.min(z1, rz1); j++) for (let i = Math.max(x0, rx0); i <= Math.min(x1, rx1); i++) {
      room.tone((i + 0.5) / LIGHT_RES - MARGIN, (j + 0.5) / LIGHT_RES - MARGIN, out);
      for (let k = 0; k < 4; k++) data[(j * this.w + i) * 4 + k] = DataUtils.toHalfFloat(out[k]);
    }
  }
}

/** Voiture garée de la carte : elle quitte le décor quand quelqu'un la prend. */
interface Parked { object: MapObject; placed: Placed; key: string; spots: LightSpot[]; halos: Halo[] }
/** Lampe d'un feu tricolore, tournée vers les voitures qui arrivent. */
export interface Signal { lamps: Record<'rouge' | 'orange' | 'vert', Vector3>; junction: number; axis: 'x' | 'z'; nx: number; nz: number }

export class City {
  readonly group = new Group();
  halos: Halo[] = [];
  /** Change à chaque reconstruction. */
  version = 0;
  /** Présence de chaque toit, de 0 (ouvert) à 1. */
  readonly roofFade: Record<string, { value: number }> = {};
  private signature = '';
  private uRoofs = { value: new Float32Array(MAX_ROOFS).fill(1) };
  /** Tout le décor plein, puis tout le lumineux : un appel de dessin chacun. */
  private walls: ChunkMesh | null = null;
  private lamps: ChunkMesh | null = null;
  /** Locaux à business, seule partie du décor qui change : leur place dans `walls` et `lamps`. */
  private lots: { building: MapDef['buildings'][number]; piece: number }[] = [];
  /** Voitures garées et leurs blocs, à la suite des locaux dans `walls` et `lamps`. */
  readonly parked: Parked[] = [];
  private yards: string[] = [];
  private taken = '';
  readonly signals: Signal[] = [];
  /** Ce que les bâtiments cachent à la caméra. */
  skyline!: Skyline;
  /** Commerce affiché dans chaque local. */
  private built = new Map<string, AssetId>();
  private fixedHalos: Halo[] = [];
  private lotHalos: Halo[] = [];
  private light!: LightMap;
  private solid: MeshLambertMaterial;
  private neon: MeshBasicMaterial;
  private cover: MeshLambertMaterial;
  private wetTiles: MeshLambertMaterial;
  private wetBase: MeshLambertMaterial;
  private readonly ext: ReturnType<typeof outskirts>;
  /** Toits qui s'ouvrent. */
  private cap: Mesh | null = null;
  /** Numéro (`aObj`) des bâtiments où l'on entre par effraction : `U.uHome` en efface un seul, voisins intacts. */
  private readonly homeRank = new Map<string, number>();
  private depth = new MeshDepthMaterial();

  constructor(private map: MapDef, private lib: Library, private zones: Zones, ground: Record<string, IUniform>) {
    this.ext = outskirts(map, zones, lib);
    map.homes.forEach((h, i) => this.homeRank.set(h.id, 2 + i));
    // Lieux publics : l'immeuble qui les abrite, ou la prison, dessinée ici.
    map.civics.forEach((c, i) => { const rank = this.homeRank.get(c.buildingId ?? '') ?? 2 + map.homes.length + i; this.homeRank.set(c.id, rank); if (c.buildingId) this.homeRank.set(c.buildingId, rank); });
    // Ombre : la nuit, un bâtiment ouvert ne couvre plus ses pièces. Le jour il les garde à l'abri du soleil.
    this.depth.onBeforeCompile = (shader) => {
      shader.uniforms.uHome = U.uHome;
      shader.uniforms.uDay = U.uDay;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aObj; uniform vec2 uHome; uniform float uDay;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nif (uDay < .5 && abs(aObj - uHome.x) < .5 && uHome.y < .5) gl_Position = vec4(2., 2., 2., 1.);');
    };
    this.depth.customProgramCacheKey = () => 'clan-city-depth';
    this.solid = patchMaterial(new MeshLambertMaterial({ map: lib.palette, side: DoubleSide, shadowSide: DoubleSide }), 'city');
    this.neon = patchMaterial(new MeshBasicMaterial({ map: lib.palette, side: DoubleSide }), 'neon');
    this.cover = patchMaterial(new MeshLambertMaterial({ map: lib.palette, side: DoubleSide }), 'city');
    this.wetTiles = patchMaterial(new MeshLambertMaterial({ map: lib.palette }), 'ground', ground);
    const tiles: Tile[] = [...map.tiles, ...this.ext.tiles];
    this.wetBase = patchMaterial(new MeshLambertMaterial({ map: paintGround(map, tiles, lib) }), 'ground', ground);

    const whole = { cx: -MARGIN, cz: -MARGIN, w: extW(map), d: extD(map) };
    const base = new Mesh(flat(without(whole, basins(map)), -0.025, whole), this.wetBase);
    base.receiveShadow = true;
    this.group.add(base);
    const sea = water(map, ground);
    if (sea) this.group.add(sea);

    const blocks = new Blocks(lib);
    for (const t of tiles) {
      const c = rectCenter(t.rect);
      blocks.add({ asset: t.asset, x: c.x, z: c.z, rotY: (t.rot * Math.PI) / 2, obj: t.asset.startsWith('trottoir') ? 1 : 0 });
    }
    const slabs = ChunkMesh.build(blocks.pieces('palette', true), this.wetTiles);
    if (slabs) {
      slabs.receiveShadow = true;
      this.group.add(slabs);
    }
    this.buildFixed();
  }

  update(state: GameState | null): void {
    // Le jour, un toit ouvert à l'image arrête encore le soleil.
    if (this.cap) this.cap.castShadow = U.uDay.value > 0.5;
    const lots = new Map<string, AssetId>();
    if (state) for (const id of BUSINESS_IDS) {
      const b = state.businesses[id];
      if (b.level > 0 && b.streetId) lots.set(b.streetId, id);
    }
    const held = state ? this.map.relays.filter((r) => state.streets[r.streetId].owner === 'joueur').map((r) => r.buildingId) : [];
    const signature = `${[...lots].map(([k, v]) => `${k}=${v}`).sort().join()}|${held.join()}`;
    if (!this.version || signature !== this.signature) {
      this.signature = signature;
      this.buildLots(lots, held);
    }
    const taken = state?.traffic.takenObjects.join() ?? '';
    if (taken !== this.taken) this.take(new Set(taken.split(',')));
  }

  /** Ouvre ce bâtiment, ou tous les referme avec null. Sa hauteur de coupe est dans `U.uHome.y`. */
  openHome(id: string | null): void { U.uHome.value.set((id !== null && this.homeRank.get(id)) || -9, 99); }
  lightRoom(room: { rect: CellRect; tone: Tone } | null): void { this.light.setRoom(room); }

  /** Retire du décor les voitures prises, remet celles d'une nouvelle sortie. */
  private take(gone: ReadonlySet<string>): void {
    const before = new Set(this.taken.split(','));
    this.taken = [...gone].join();
    const changed = this.parked.filter((p) => gone.has(p.object.id) !== before.has(p.object.id));
    if (!changed.length) return;
    for (const p of changed) this.light.toggle(p.spots, gone.has(p.object.id) ? -1 : 1);
    for (const key of new Set(changed.map((p) => p.key))) {
      const merger = new Merger(this.lib), piece = this.lots.length + this.yards.indexOf(key);
      for (const p of this.parked) if (p.key === key && !gone.has(p.object.id)) merger.add(p.placed);
      this.walls?.replace(piece, Merger.geometry(merger.palette));
      this.lamps?.replace(piece, Merger.geometry(merger.neon));
    }
    this.gather();
  }
  private gather(): void {
    const gone = new Set(this.taken.split(','));
    this.halos = [...this.fixedHalos, ...this.lotHalos, ...this.parked.filter((p) => !gone.has(p.object.id)).flatMap((p) => p.halos)];
    this.version++;
  }

  private buildLots(built: Map<string, AssetId>, held: readonly string[]): void {
    this.built = built;
    const emitters = new Map<string, Emitter>();
    for (const { building: b, piece } of this.lots) {
      const c = rectCenter(b.rect);
      // La lampe d'un relais s'éteint avec la rue.
      const lit = b.businessLot !== null || held.includes(b.id);
      const merger = new Merger(this.lib, lit ? emitters : null);
      merger.add({ asset: (b.businessLot && built.get(b.businessLot)) || b.asset, x: c.x, z: c.z, rotY: (b.rot * Math.PI) / 2, obj: 1 });
      this.walls?.replace(piece, Merger.geometry(merger.palette));
      this.lamps?.replace(piece, lit ? Merger.geometry(merger.neon) : null);
    }
    const spots: LightSpot[] = [];
    this.lotHalos = [];
    this.emit(emitters, spots, this.lotHalos);
    // Lampe verte d'un relais ouvert, seule de son quartier.
    for (const { building: b } of this.lots) {
      const node = b.asset === 'relais' && held.includes(b.id) ? this.lib.model(b.asset).nodes.get('neon') : null;
      if (!node) continue;
      const c = rectCenter(b.rect), turn = (b.rot * Math.PI) / 2, v = new Vector3().setFromMatrixPosition(node).applyMatrix4(new Matrix4().makeRotationY(turn).setPosition(c.x, 0, c.z));
      const nx = Math.sin(turn), nz = Math.cos(turn);
      spots.push({ x: v.x + nx * 0.5, y: v.y, z: v.z + nz * 0.5, r: 0.09, g: 1, b: 0.36, power: 1.5, radius: 8, nx, nz });
      for (const size of [0.3, 1.3]) this.lotHalos.push({ x: v.x + nx * 0.15, y: v.y, z: v.z + nz * 0.15, r: size < 1 ? 3 : 0.12, g: size < 1 ? 20 : 1, b: size < 1 ? 9 : 0.42, size, cone: false });
    }
    this.light.setExtra(spots);
    this.gather();
  }

  /** Plus gros contenu possible d'un local, pour réserver sa place. */
  private lotReserve(b: MapDef['buildings'][number], neon: boolean): { vertices: number; indices: number } {
    let vertices = 0, indices = 0;
    for (const id of new Set<AssetId>(b.businessLot ? [b.asset, ...BUSINESS_IDS] : [b.asset])) {
      let v = 0, n = 0;
      for (const p of this.lib.model(id).parts) if (p.node !== 'toit' && p.neon === neon) { v += p.pos.length / 3; n += p.index.length; }
      vertices = Math.max(vertices, v); indices = Math.max(indices, n);
    }
    return { vertices, indices };
  }

  private buildFixed(): void {
    const { map, lib } = this;
    const emitters = new Map<string, Emitter>();
    const main = new Blocks(lib, emitters);
    const roofs = new Merger(lib);
    const spots: LightSpot[] = [];
    const halos = this.fixedHalos;

    const attach = (p: Placed) => {
      const model = lib.model(p.asset);
      const node = model.nodes.get('lumiere');
      if (!node) return;
      const v = new Vector3().setFromMatrixPosition(node).applyMatrix4(new Matrix4().makeRotationY(p.rotY).setPosition(p.x, 0, p.z));
      const id = this.lampOf(p.x, p.z), [r, g, b] = LAMP[id], h = LAMP_HALO[id], flood = p.asset === 'projecteur';
      // Port : flaques nettes et noir entre elles. Centre-ville : lumière presque continue. Le mât éclaire devant lui.
      const ahead = flood ? 4.5 : 0;
      spots.push({
        x: v.x + Math.sin(p.rotY) * ahead, y: flood ? 4 : v.y, z: v.z + Math.cos(p.rotY) * ahead, r, g, b,
        power: flood ? 2.1 : id === 'centre' ? 1.2 : 1.15, radius: flood ? 13 : id === 'centre' ? 13.5 : 12,
      });
      halos.push({ x: v.x, y: v.y - 0.05, z: v.z, r: h[0], g: h[1], b: h[2], size: flood ? 2 : 1.35, cone: true });
    };

    for (const b of map.buildings) {
      if (b.businessLot || b.asset === 'relais') continue;
      const c = rectCenter(b.rect);
      const placed: Placed = { asset: b.asset, x: c.x, z: c.z, rotY: (b.rot * Math.PI) / 2, obj: this.homeRank.get(b.id) ?? 1 };
      main.add(placed);
      if (b.enterable) {
        this.addRoof(b.id, placed, roofs);
        // Plafonniers : trois ampoules chaudes à la planque, des tubes froids à l'épicerie.
        // L'entrepôt du Port reste dans le noir.
        if (b.asset === 'entrepot') continue;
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
      const p: Placed = { asset: o.asset, x: c.x, z: c.z, rotY: (o.rot * Math.PI) / 2, glow: this.glowOf(o.asset, c.x, c.z) };
      if (ASSETS[o.asset].category === 'vehicule') { this.park(o, p); continue; }
      // -1 : jamais effacé par la découpe des murs, le feu doit rester lisible.
      if (o.asset === 'feu_tricolore') { p.obj = -1; this.signal(p, o.rot); }
      main.add(p);
      attach(p);
    }
    // Lampadaires des rues prolongées.
    const { west, east } = this.ext.exits;
    const post = (x: number, z: number, rotY: number) => {
      if (this.map.water.some((w) => z >= w.cz)) return;
      const p: Placed = { asset: 'lampadaire', x, z, rotY, glow: this.glowOf('lampadaire', x, z) };
      main.add(p);
      attach(p);
    };
    for (const r of west) for (const x of [-34, -20, -8]) post(x + 0.5, r.at + 2.5, 0);
    for (const r of east) for (const x of [map.width + 8, map.width + 22]) post(x + 0.5, r.at + 2.5, 0);
    this.emit(emitters, spots, halos);

    const far = new Blocks(lib);
    for (const b of this.ext.buildings) far.add(b);
    const lots = map.buildings.filter((b) => b.businessLot || b.asset === 'relais');
    const cars = this.yards.map((key) => {
      const merger = new Merger(lib);
      for (const p of this.parked) if (p.key === key) merger.add(p.placed);
      return merger;
    });
    // Une voiture garée éteint ses lumières en partant : elles sont comptées à part.
    for (const p of this.parked) spots.push(...p.spots);
    // La prison n'existe pas avant la V4 : le bassin reste vide.
    const prison = V4_OPEN ? map.civics.find((c) => c.id === 'prison') : undefined, jail = prison && prisonOf(prison, this.homeRank.get('prison')!, new Merger(lib));
    if (prison) for (const l of prisonLamps(prison)) spots.push(l);
    const standing = map.buildings.map((b): Standing => ({ rect: b.rect, rot: b.rot, open: b.enterable, asset: () => (b.businessLot && this.built.get(b.businessLot)) || b.asset }));
    for (const b of this.ext.buildings) {
      const rot = (Math.round((b.rotY * 2) / Math.PI) & 3) as QuarterTurn, [a, c] = ASSETS[b.asset].cells, [w, d] = rot % 2 ? [c, a] : [a, c];
      standing.push({ rect: { cx: b.x - w / 2, cz: b.z - d / 2, w, d }, rot, open: false, asset: () => b.asset });
    }
    this.skyline = new Skyline(map, lib, standing, prison && jail ? { rect: prison.rect, parts: [jail.palette] } : null);
    U.uSolid.value = this.skyline.solid;
    const fixed = (part: 'palette' | 'neon'): Piece[] => [
      ...lots.map((b): Piece => ({ geometry: null, shadow: true, reserve: this.lotReserve(b, part === 'neon') })),
      ...cars.map((m): Piece => ({ geometry: Merger.geometry(m[part]), shadow: true })),
      ...main.pieces(part, true), ...far.pieces(part, false),
      ...(jail ? [{ geometry: Merger.geometry(jail[part]), shadow: true }] : []),
    ];
    this.lots = lots.map((building, piece) => ({ building, piece }));
    this.walls = ChunkMesh.build(fixed('palette'), this.solid);
    this.lamps = ChunkMesh.build(fixed('neon'), this.neon);
    for (const mesh of [this.walls, this.lamps]) {
      if (!mesh) continue;
      mesh.castShadow = mesh.receiveShadow = mesh === this.walls;
      mesh.customDepthMaterial = this.depth;
      mesh.layers.enable(REFLECT_LAYER);
      this.group.add(mesh);
    }
    const cover = Merger.geometry(roofs.roof);
    if (cover) {
      const mesh = this.cap = new Mesh(cover, this.roofMaterial());
      mesh.layers.enable(REFLECT_LAYER);
      this.group.add(mesh);
    }

    this.light = new LightMap(map, spots);
    U.uLight.value.dispose();
    U.uLight.value = this.light.texture;
    U.uLightRect.value.set(-MARGIN, -MARGIN, 1 / extW(map), 1 / extD(map));
  }

  private lampOf(x: number, z: number): DistrictId {
    const { port, centre } = this.zones.at(x, z);
    return port > 0.5 ? 'port' : centre > 0.5 ? 'centre' : 'banlieue';
  }
  private glowOf(asset: AssetId, x: number, z: number): number | undefined {
    if (asset !== 'lampadaire') return undefined;
    const id = this.lampOf(x, z);
    return id === 'port' ? GLOW_PORT : id === 'centre' ? GLOW_CENTRE : undefined;
  }
  private park(object: MapObject, at: Placed): void {
    const placed: Placed = { ...at, paint: parkedPaint(this.lib, object) };
    const key = chunkKey(placed.x, placed.z), emitters = new Map<string, Emitter>();
    new Merger(this.lib, emitters).add(placed);
    const p: Parked = { object, placed, key, spots: [], halos: [] };
    this.emit(emitters, p.spots, p.halos);
    this.parked.push(p);
    if (!this.yards.includes(key)) this.yards.push(key);
  }
  private signal(p: Placed, rot: QuarterTurn): void {
    const { nodes } = this.lib.model(p.asset), m = new Matrix4().makeRotationY(p.rotY).setPosition(p.x, 0, p.z);
    const { junctions } = this.map.roads;
    const gap = (r: CellRect) => Math.hypot(Math.max(r.cx - p.x, 0, p.x - r.cx - r.w), Math.max(r.cz - p.z, 0, p.z - r.cz - r.d));
    const near = junctions.filter((j) => j.control === 'feux').sort((a, b) => gap(a.rect) - gap(b.rect))[0];
    const lamp = (name: string, y: number) => {
      const node = nodes.get(name);
      return (node ? new Vector3().setFromMatrixPosition(node) : new Vector3(-0.12, y, 1.1)).applyMatrix4(m);
    };
    if (!near) return;
    this.signals.push({
      lamps: { rouge: lamp('rouge', 4.3), orange: lamp('orange', 3.85), vert: lamp('vert', 3.4) }, junction: near.id,
      axis: rot % 2 ? 'z' : 'x', nx: -Math.cos(p.rotY), nz: Math.sin(p.rotY),
    });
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

  /** Tous les toits qui s'ouvrent en un maillage : `aObj` = 1 + rang du toit. */
  private addRoof(id: string, placed: Placed, roofs: Merger): void {
    const rank = Object.keys(this.roofFade).length;
    if (rank >= MAX_ROOFS) throw new Error(`Plus de ${MAX_ROOFS} toits à ouvrir : augmenter MAX_ROOFS.`);
    roofs.add({ ...placed, obj: 1 + rank });
    const fades = this.uRoofs.value;
    this.roofFade[id] = { get value() { return fades[rank]; }, set value(v) { fades[rank] = v; } };
  }
  private roofMaterial(): MeshLambertMaterial {
    const material = this.cover;
    const patch = material.onBeforeCompile;
    material.onBeforeCompile = (shader, gl) => {
      patch.call(material, shader, gl);
      shader.uniforms.uRoofs = this.uRoofs;
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\nuniform float uRoofs[${MAX_ROOFS}];`)
        .replace('#include <map_fragment>', '#include <map_fragment>\nif (ign(gl_FragCoord.xy) >= uRoofs[int(vObj - .5)]) discard;');
    };
    material.customProgramCacheKey = () => 'clan-roof';
    return material;
  }

  dispose(): void {
    for (const m of this.group.children as Mesh[]) { if (m instanceof ChunkMesh) m.dispose(); else m.geometry.dispose(); }
    this.wetBase.map?.dispose();
    for (const m of [this.solid, this.neon, this.cover, this.wetTiles, this.wetBase, this.depth]) m.dispose();
    U.uLight.value.dispose();
    this.skyline.dispose();
  }
}
