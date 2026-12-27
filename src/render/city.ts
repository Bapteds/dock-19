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
import { MARGIN, patchMaterial, REFLECT_LAYER, seeded, TREE, U } from './shared';
import { prisonLamps, prisonOf } from './prison';
import { Skyline, type Standing } from './skyline';
import { cornerBeds, groundMaterial, soilMap } from './soil';
import { streetPlan } from './layout';
import { drawStreets, type StreetPlan } from './streets';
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

/** Bandes des rues, trottoirs compris, qui touchent chaque bord de la carte. */
interface Road { at: number; width: number }
interface Exits { west: Road[]; east: Road[]; north: Road[]; south: Road[] }

/** `plan` : les mêmes rues que celles dessinées au sol, déjà prolongées hors de la carte. */
function exitsOf(map: MapDef, plan: StreetPlan): Exits {
  const out: Exits = { west: [], east: [], north: [], south: [] };
  for (const { path, curb, walk } of plan.streets) {
    const a = path[0], b = path[path.length - 1], half = Math.max(walk[0] - curb[0], walk[1] + curb[1]);
    for (const p of [a, b]) {
      if (p.x < 0) out.west.push({ at: p.z - half, width: half * 2 });
      else if (p.x > map.width) out.east.push({ at: p.z - half, width: half * 2 });
      else if (p.z < 0) out.north.push({ at: p.x - half, width: half * 2 });
      else if (p.z > map.depth) out.south.push({ at: p.x - half, width: half * 2 });
    }
  }
  return out;
}

/** Autour de la carte : des immeubles espacés, des arbres entre eux. La ville continue, sans faire un mur. */
function outskirts(map: MapDef, plan: StreetPlan, zones: Zones, lib: Library): { buildings: Placed[]; trees: Placed[]; exits: Exits } {
  const buildings: Placed[] = [], trees: Placed[] = [];
  const exits = exitsOf(map, plan), rand = seeded(4242);
  const kinds: AssetId[] = ['immeuble_a', 'maison_b', 'immeuble_b', 'maison_a', 'maison_b', 'maison_a'];
  // Chaque quartier continue avec ses propres façades ; un modèle absent laisse la place à ceux de la Banlieue.
  const ready = (list: AssetId[]) => list.filter((id) => lib.model(id).loaded);
  const dock = ready(['hangar', 'hangar', 'immeuble_a']), smart = ready(['immeuble_c', 'immeuble_c', 'immeuble_b']);
  const lakes = basins(map);
  const wet = (x: number, z: number, reach: number) => lakes.some((l) => x + reach > l.cx && x - reach < l.cx + l.w && z + reach > l.cz && z - reach < l.cz + l.d);
  const clear = (roads: Road[], from: number, to: number) => roads.every((r) => to <= r.at || from >= r.at + r.width);
  /** `side` : rues qui passent là ; `at` : place le long de ce bord. */
  const put = (x: number, z: number, turn: number, side: Road[], at: number) => {
    const roll = rand(), part = zones.at(x, z), list = part.port > 0.5 && dock.length ? dock : part.centre > 0.5 && smart.length ? smart : kinds;
    const asset = list[Math.floor(roll * list.length)], [w, d] = ASSETS[asset].cells, reach = Math.max(w, d) / 2;
    if (wet(x, z, reach)) return;
    // Un emplacement sur trois reste ouvert.
    if (rand() < 0.36 || !clear(side, at - reach - 1, at + reach + 1)) {
      for (let i = 0; i < 4; i++) {
        const tx = x + (rand() - 0.5) * 13, tz = z + (rand() - 0.5) * 11, along = side === exits.west || side === exits.east ? tz : tx;
        if (part.port < 0.5 && clear(side, along - 1.6, along + 1.6)) trees.push({ asset: rand() < 0.5 ? 'arbre' : 'arbre_jardin', x: tx, z: tz, rotY: rand() * 6.28 });
      }
      return;
    }
    buildings.push({ asset, x, z, rotY: (turn * Math.PI) / 2, obj: 1 });
  };
  for (const [x0, side] of [[-10, exits.west], [-27, exits.west], [map.width + 10, exits.east], [map.width + 27, exits.east]] as const) {
    const starts = [0, ...side.map((r) => r.at + r.width)].sort((a, b) => a - b);
    for (const from of starts) {
      const next = Math.min(map.depth, ...side.map((r) => r.at).filter((v) => v > from + 1));
      const n = Math.floor((next - from) / 15);
      for (let i = 0; i < n; i++) { const z = from + ((next - from) * (i + 0.5)) / n; put(x0 + (rand() - 0.5) * 5, z, x0 < 0 ? 1 : 3, side, z); }
    }
  }
  for (let x = 9; x < map.width; x += 18) {
    put(x, -11 - rand() * 4, 0, exits.north, x);
    put(x + 6, -29, 0, exits.north, x + 6);
    put(x, map.depth + 11 + rand() * 4, 2, exits.south, x);
  }
  return { buildings, trees, exits };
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

/** Voiture garée ou mobilier de la carte : il quitte le décor quand quelqu'un le prend ou le renverse. */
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
  /** Voitures garées, mobilier et leurs blocs, à la suite des locaux dans `walls` et `lamps`. */
  readonly parked: Parked[] = [];
  private yards: string[] = [];
  private taken = '';
  readonly signals: Signal[] = [];
  /** Arbres de la carte, tels que dessinés : ils deviennent transparents devant la voiture (`lower.ts`). */
  readonly trees: Placed[] = [];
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
  private readonly soil: DataTexture;
  private readonly ext: ReturnType<typeof outskirts>;
  /** Toits qui s'ouvrent. */
  private cap: Mesh | null = null;
  /** Numéro (`aObj`) des bâtiments où l'on entre par effraction : `U.uHome` en efface un seul, voisins intacts. */
  private readonly homeRank = new Map<string, number>();
  private depth = new MeshDepthMaterial();

  constructor(private map: MapDef, private lib: Library, private zones: Zones, ground: Record<string, IUniform>) {
    const plan = streetPlan(map);
    this.ext = outskirts(map, plan, zones, lib);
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
    this.wetTiles = groundMaterial(lib.palette, ground, null, map);
    this.soil = soilMap(map, zones);
    this.wetBase = groundMaterial(null, ground, this.soil, map);

    const whole = { cx: -MARGIN, cz: -MARGIN, w: extW(map), d: extD(map) };
    const base = new Mesh(flat(without(whole, basins(map)), -0.025, whole), this.wetBase);
    base.receiveShadow = true;
    this.group.add(base);
    const sea = water(map, ground);
    if (sea) this.group.add(sea);

    // Rues tracées d'après la carte ; les pavés de la place et le bord du quai restent des modèles.
    const blocks = new Blocks(lib);
    for (const t of map.tiles) {
      if (t.asset !== 'dalle_place' && t.asset !== 'quai') continue;
      const c = rectCenter(t.rect), rotY = (t.rot * Math.PI) / 2;
      blocks.add({ asset: t.asset, x: c.x, z: c.z, rotY });
      // Le bord du quai continue hors de la carte.
      if (t.asset === 'quai' && t.rect.cx <= 0) for (let x = c.x - 4; x > -MARGIN; x -= 4) blocks.add({ asset: t.asset, x, z: c.z, rotY });
      if (t.asset === 'quai' && t.rect.cx + t.rect.w >= map.width) for (let x = c.x + 4; x < map.width + MARGIN; x += 4) blocks.add({ asset: t.asset, x, z: c.z, rotY });
    }
    const slabs = ChunkMesh.build([...drawStreets(plan), ...blocks.pieces('palette', false)], this.wetTiles);
    if (slabs) {
      slabs.receiveShadow = true;
      this.group.add(slabs);
    }
    this.buildFixed(plan);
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

  /** Retire du décor ce qui est pris ou renversé, remet ce qui l'était d'une nouvelle sortie. */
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

  private buildFixed(plan: StreetPlan): void {
    const { map, lib } = this;
    const emitters = new Map<string, Emitter>();
    const main = new Blocks(lib, emitters);
    const roofs = new Merger(lib);
    const spots: LightSpot[] = [];
    const halos = this.fixedHalos;

    const attach = (p: Placed, spots: LightSpot[], halos: Halo[]) => {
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
      // -1 : jamais effacé par la découpe des murs, le feu doit rester lisible.
      if (o.asset === 'feu_tricolore') { p.obj = -1; this.signal(p, o.rot); main.add(p); attach(p, spots, halos); continue; }
      if (o.asset === 'arbre') Object.assign(p, this.treeOf(o, c.x, c.z, plan));
      if (o.asset.startsWith('arbre')) { p.obj = TREE; this.trees.push(p); }
      // Voitures et mobilier : ce qu'on vole ou renverse quitte le décor, avec sa lumière.
      attach(p, ...this.park(o, p));
    }
    for (const p of [...this.ext.trees, ...this.plants(plan)]) main.add(p);
    // Lampadaires des rues prolongées.
    const { west, east } = this.ext.exits;
    const post = (x: number, z: number, rotY: number) => {
      if (this.map.water.some((w) => z >= w.cz)) return;
      const p: Placed = { asset: 'lampadaire', x, z, rotY, glow: this.glowOf('lampadaire', x, z) };
      main.add(p);
      attach(p, spots, halos);
    };
    for (const r of west) for (const x of [-34, -20, -8]) post(x + 0.5, r.at + 1, 0);
    for (const r of east) for (const x of [map.width + 8, map.width + 22]) post(x + 0.5, r.at + 1, 0);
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
  private park(object: MapObject, at: Placed): [LightSpot[], Halo[]] {
    const placed: Placed = ASSETS[object.asset].category === 'vehicule' ? { ...at, paint: parkedPaint(this.lib, object) } : at;
    const key = chunkKey(placed.x, placed.z), emitters = new Map<string, Emitter>();
    new Merger(this.lib, emitters).add(placed);
    const p: Parked = { object, placed, key, spots: [], halos: [] };
    this.emit(emitters, p.spots, p.halos);
    this.parked.push(p);
    if (!this.yards.includes(key)) this.yards.push(key);
    return [p.spots, p.halos];
  }
  /** Massifs bas : dans les terre-pleins, au pied des clôtures et des murs qui donnent sur une pelouse. On les traverse. */
  private plants(plan: StreetPlan): Placed[] {
    if (!this.lib.model('massif').loaded) return [];
    const { map } = this, out: Placed[] = [], rand = seeded(88), W = map.width;
    const taken = (x: number, z: number) => map.objects.some((o) => x > o.rect.cx - 1.3 && x < o.rect.cx + o.rect.w + 1.3 && z > o.rect.cz - 1.3 && z < o.rect.cz + o.rect.d + 1.3);
    for (const { path: [a, b], median } of plan.streets) {
      if (!median) continue;
      const long = Math.hypot(b.x - a.x, b.z - a.z), d = { x: (b.x - a.x) / long, z: (b.z - a.z) / long }, off = (median.edges[0] + median.edges[1]) / 2;
      for (const [from, to] of median.parts) for (let s = from + 2.4; s < to - 2; s += 2.6 + rand() * 1.8) {
        const x = a.x + d.x * s - d.z * off, z = a.z + d.z * s + d.x * off;
        if (rand() < 0.82 && !taken(x, z)) out.push({ asset: 'massif', x, y: 0.04, z, rotY: Math.atan2(-d.z, d.x) + (rand() < 0.5 ? Math.PI : 0) });
      }
    }
    for (const { x, z, a } of cornerBeds(map)) out.push({ asset: 'massif', x, z, rotY: a });
    // Le long des murs d'immeubles et de boutiques, côté cour, jamais devant une porte.
    for (const b of map.buildings) {
      if (/^(conteneur|grue|bateau|hangar|entrepot|planque)/.test(b.asset)) continue;
      const { cx, cz, w, d } = b.rect;
      for (const [x0, z0, dx, dz, n] of [[cx + 1.5, cz - 0.6, 1, 0, w], [cx + 1.5, cz + d + 0.6, 1, 0, w], [cx - 0.6, cz + 1.5, 0, 1, d], [cx + w + 0.6, cz + 1.5, 0, 1, d]]) {
        for (let i = 0; i < n - 2; i += 2.2) {
          const x = x0 + dx * i, z = z0 + dz * i, c = Math.floor(z) * W + Math.floor(x);
          if (rand() > 0.42 || x < 0 || z < 0 || x >= W || z >= map.depth || map.ground[c] !== 'cour' || map.cells[c] !== 'libre' || taken(x, z)) continue;
          if (map.entrances.some((e) => Math.hypot(e.pos.x - x, e.pos.z - z) < 2.4)) continue;
          out.push({ asset: 'massif', x, z, rotY: dx ? 0 : Math.PI / 2 });
        }
      }
    }
    return out;
  }
  /** Le même arbre n'est pas partout : haut le long des avenues, bas dans les cours, tourné au hasard. */
  private treeOf(o: MapObject, x: number, z: number, plan: StreetPlan): Partial<Placed> {
    const hash = [...o.id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7), kind = this.map.ground[Math.floor(z) * this.map.width + Math.floor(x)];
    const asset: AssetId = kind === 'route' || (kind === 'trottoir' && this.map.ways.some((w) => w.kind === 'avenue' && x > w.band.cx && z > w.band.cz && x < w.band.cx + w.band.w && z < w.band.cz + w.band.d))
      ? 'arbre_avenue' : kind === 'cour' && hash % 3 ? 'arbre_jardin' : 'arbre';
    // La grille du pied affleure. Sur un terre-plein elle tient entre les bordures : l'arbre se rapproche du milieu, sans quitter sa case.
    const at: Partial<Placed> = { rotY: (hash % 628) / 100, y: kind === 'trottoir' ? 0.05 : 0 };
    for (const { path: [a, b], median } of plan.streets) {
      if (!median) continue;
      const long = Math.hypot(b.x - a.x, b.z - a.z), dx = (b.x - a.x) / long, dz = (b.z - a.z) / long, off = (z - a.z) * dx - (x - a.x) * dz, gap = (median.edges[0] + median.edges[1]) / 2 - off;
      if (Math.abs(gap) > (median.edges[1] - median.edges[0]) / 2) continue;
      const k = Math.sign(gap) * Math.min(0.35, Math.abs(gap));
      Object.assign(at, { x: x - dz * k, z: z + dx * k, y: 0.05 });
    }
    return this.lib.model(asset).loaded ? { asset, ...at } : at;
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
    this.soil.dispose();
    for (const m of [this.solid, this.neon, this.cover, this.wetTiles, this.wetBase, this.depth]) m.dispose();
    U.uLight.value.dispose();
    this.skyline.dispose();
  }
}
