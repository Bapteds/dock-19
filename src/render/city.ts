/**
 * Le décor : bâtiments et mobilier fondus par blocs (`chunks.ts`), sol mouillé, carte de lumière.
 * Il se construit par morceaux de 100 m autour de la caméra (`sectors.ts`), un peu à chaque image, et part de même.
 * Un business qui apparaît, change de rue ou disparaît ne refait que son local.
 */
import {
  BufferAttribute, BufferGeometry, DoubleSide, Group, Matrix4, Mesh, MeshBasicMaterial, MeshDepthMaterial, MeshLambertMaterial, Vector3, type IUniform,
} from 'three';
import { V4_OPEN, boundsOf, cellAt, groundAt, inContour, onPlacement, rectCenter, turnOf } from '../core/query';
import type { AssetId, BuildingPlacement, CellRect, DistrictId, DistrictLook, GameState, MapDef, MapObject, QuarterTurn } from '../core/types';
import { BUSINESS_IDS } from '../core/types';
import { ASSETS } from '../data';
import { parkedPaint, swatchOf } from './paint';
import { farOf, type Library } from './assets';
import { alignChunks, chunkKey, ChunkMesh, type Piece } from './chunks';
import type { Zones } from './district';
import { LightMap, type LightSpot, type Tone } from './light';
import { AHEAD, KEEP, RING, Sectors, SPAN, type Sector } from './sectors';
import { SPILL, USE, useOf, type Use } from './hours';
import { isTree, MARGIN, patchMaterial, REFLECT_LAYER, seeded, SWAP, TREE, U } from './shared';
import { prisonLamps, prisonOf } from './prison';
import { Skyline, type Standing } from './skyline';
import { cornerBeds, groundMaterial, Soils, type Bed } from './soil';
import { streetPlan } from './layout';
import { drawStreets, StreetIndex, type StreetPlan } from './streets';
import { ladderNeeds, ladderOf, lightFlats } from './tower';
import { around, flat, water } from './water';
import { Land } from './land';
import { Motorway } from './motorway';
import { Wild } from './wild';
import { TURNING, turns, Wheel } from './wheel';

export type { LightSpot, Tone } from './light';

export interface Placed {
  asset: AssetId; x: number; y?: number; z: number; rotY: number; obj?: number; open?: number;
  /** Rang de palette donné aux parties lumineuses, à la place du leur. */
  glow?: number;
  /** Carrosserie repeinte : rang de palette remplacé, et le nouveau. */
  paint?: { from: number; to: number } | null;
  /** Nœud laissé de côté, ou seul gardé. */
  without?: string; only?: string;
  /** Étirement en hauteur. */
  tall?: number;
  /** Qui éclaire ses fenêtres, et donc à quelles heures. Absent : un logement. */
  use?: Use;
}

/** Porte ronde de la chambre forte, grande ouverte : 70 degrés, au-delà elle entre dans son mur. */
export const VAULT = 1.22;
interface Bucket { pos: number[]; nor: number[]; uv: number[]; obj: number[]; index: number[] }
const bucket = (): Bucket => ({ pos: [], nor: [], uv: [], obj: [], index: [] });

export interface Emitter { x: number; y: number; z: number; nx: number; nz: number; r: number; g: number; b: number; area: number; /** Ampoule de porche. */ bulb?: boolean; /** Part de ses vitres allumées la nuit. */ spill?: number }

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
    if (p.tall) world.scale(new Vector3(1, p.tall, 1));
    for (const part of model.parts) {
      if ((p.without && part.node === p.without) || (p.only && part.node !== p.only)) continue;
      const m = world.clone().multiply(part.pivot);
      if (p.open && part.node === 'porte') m.multiply(new Matrix4().makeRotationY(-p.open * (p.asset === 'lieu_porte_coffre' ? VAULT : 1.92)));
      // Le rideau de fer remonte dans son coffre : l'origine de la pièce est en haut.
      if (p.open && part.node === 'rideau') m.scale(new Vector3(1, 1 - 0.96 * p.open, 1));
      if (p.open && part.node === 'couvercle') m.multiply(new Matrix4().makeRotationX(-p.open * 1.833));
      // Une pièce qui tourne a son propre maillage (`wheel.ts`) : d'elle, on ne garde ici que la lueur au sol.
      const apart = turns(p.asset, part.node);
      if (apart && !(part.neon && this.emitters)) continue;
      const out = apart ? bucket() : part.node === 'toit' ? this.roof : part.neon ? this.neon : this.palette;
      const base = out.pos.length / 3;
      const count = part.pos.length / 3;
      for (let i = 0; i < count; i++) {
        this.v.fromArray(part.pos, i * 3).applyMatrix4(m);
        out.pos.push(this.v.x, this.v.y, this.v.z);
        this.v.fromArray(part.nor, i * 3).transformDirection(m);
        out.nor.push(this.v.x, this.v.y, this.v.z);
        if (part.neon && p.glow !== undefined) out.uv.push(((p.glow % 8) + 0.5) / 8, (Math.floor(p.glow / 8) + 0.5) / 8);
        else if (p.paint && !part.neon && swatchOf(part, i) === p.paint.from) out.uv.push(((p.paint.to % 8) + 0.5) / 8, (Math.floor(p.paint.to / 8) + 0.5) / 8);
        // Hauteur dans la case de palette : même teinte, mais le shader des néons y lit l'usage du bâtiment.
        else if (part.neon && p.use) out.uv.push(part.uv[i * 2], (Math.floor(part.uv[i * 2 + 1] * 8) + USE[p.use]) / 8);
        else out.uv.push(part.uv[i * 2], part.uv[i * 2 + 1]);
        out.obj.push(p.obj ?? 0);
      }
      for (const i of part.index) out.index.push(base + i);
      if (part.neon && this.emitters) this.collect(out, base, part.index, p.use && SPILL[p.use]);
      if (this.emitters) for (const b of part.bulbs ?? []) {
        const at = this.v.set(b.x, b.y, b.z).applyMatrix4(m).clone(), n = this.v.set(b.nx, 0, b.nz).transformDirection(m);
        this.emitters.set(`porche:${at.x.toFixed(1)},${at.y.toFixed(1)},${at.z.toFixed(1)}`, { x: at.x, y: at.y, z: at.z, nx: n.x, nz: n.z, r: 1, g: 0.66, b: 0.32, area: 1, bulb: true });
      }
    }
  }

  /** Chaque surface lumineuse éclaire le sol : regroupée par morceaux de 2 m. */
  private collect(out: Bucket, base: number, index: Uint32Array, spill?: number): void {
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
        this.emitters!.set(key, (e = { x: 0, y: 0, z: 0, nx: n.x, nz: n.z, r: k[col], g: k[col + 1], b: k[col + 2], area: 0, spill }));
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
/** Un modèle est demandé à cette distance, en mètres : à 145 km/h, 5 secondes avant que son morceau se prépare. */
const FETCH = 420;
/** Mètres hors de l'image où l'on n'attend plus un modèle : 2 secondes au plus vite, de quoi bâtir le morceau sans figer. */
const LAST = 90;
/** À moins de tant de mètres de l'image, un morceau passe à `HURRY` millisecondes par image : le plus qu'on prend en jouant. `STEP` : une étape. */
const SOON = 110, HURRY = 4, STEP = 0.8;
/** Un saut de la caméra plus long que ça, en mètres, d'une image à l'autre : la ville se bâtit d'un coup, comme au chargement. */
const LEAP = 40;
/** Au-delà de cette part de la place réservée aux murs, les morceaux gardés en réserve s'en vont. */
const FULL = 0.92;
/** Un morceau à moins de tant de mètres de l'image ne cède pas sa place à un autre, loin devant : un demi-tour le remontrerait. */
const CLOSE = 75;
/** Fondu d'une version simple vers le vrai modèle, quand il a lieu à l'image, en secondes : jamais plus d'une demi-seconde. */
const SWAP_TIME = 0.4;

/** Bâtiments à charger avant de jouer : ceux qu'on voit autour de ces points et, dans l'ancienne ville seulement, ceux où l'on entre et les commerces, qui changent de rue. */
export function startModels(map: MapDef, spots: readonly { x: number; z: number }[], reach: number): Set<string> {
  const out = new Set<string>([...BUSINESS_IDS, 'local_vide', 'relais']), o = map.origin;
  for (const b of map.buildings) {
    const { x0, z0, x1, z1 } = boundsOf(b);
    const old = x0 < o.cx + o.w && x1 > o.cx && z0 < o.cz + o.d && z1 > o.cz;
    if ((old && (b.enterable || b.businessLot)) || spots.some((p) => Math.hypot(Math.max(x0 - p.x, 0, p.x - x1), Math.max(z0 - p.z, 0, p.z - z1)) < reach)) out.add(b.asset);
  }
  // Un conteneur est posé comme un objet : rien ne le redemanderait en chemin, il part avec les premiers.
  for (const o of map.objects) if (ASSETS[o.asset].category === 'batiment') out.add(o.asset);
  return out;
}

/** Halo ou cône à dessiner autour d'une source. */
export interface Halo { x: number; y: number; z: number; r: number; g: number; b: number; size: number; cone: boolean; /** Brûle et s'éteint avec les lampadaires, sans cône. */ lamp?: boolean }

/** Rangs de `fenetre_chaude`, `neon_menthe` et `fenetre_froide` dans la palette : ampoules du Centre-ville, du Port et du Quartier d'affaires. */
const GLOW: Partial<Record<Bulb, number>> = { centre: 54, port: 60, blanc: 55 };
type Bulb = DistrictLook | 'blanc';
/** Teinte des lampes d'un quartier, quand ce n'est pas celle de son ambiance. `banlieue` est l'orange sodium. */
const BULBS: Partial<Record<DistrictId, Bulb>> = { fonderies: 'banlieue', affaires: 'blanc', zone: 'blanc' };
type Lamp = readonly [r: number, g: number, b: number];
const LAMP: Record<Bulb, Lamp> = { blanc: [0.8, 0.9, 1], banlieue: [1, 0.5, 0.16], port: [0.52, 0.91, 0.74], centre: [1, 0.62, 0.27] };
const LAMP_HALO: Record<Bulb, Lamp> = { blanc: [0.82, 0.91, 1], banlieue: [1, 0.56, 0.26], port: [0.52, 0.91, 0.76], centre: [1, 0.69, 0.35] };

/** Voiture garée ou mobilier de la carte : il quitte le décor quand quelqu'un le prend ou le renverse. */
interface Parked { object: MapObject; placed: Placed; key: string; spots: LightSpot[]; halos: Halo[] }
/** Local à business ou relais, seule partie du décor qui change. */
interface Lot { building: BuildingPlacement; asset: AssetId; lit: boolean; wall: number; lamp: number; spots: LightSpot[]; halos: Halo[] }
/** Bâtiment dont le vrai modèle n'était pas arrivé : sa version simple tient sa place. `next` : le vrai, pendant le fondu. */
interface Late extends Raised { building: BuildingPlacement; next: Raised | null }
/** Bâtiment posé seul, hors des blocs. */
interface Raised { wall: number; lamp: number; /** Murs et néons, pour les reposer avec la marque du fondu. */ shape: [BufferGeometry | null, BufferGeometry | null]; spots: LightSpot[]; halos: Halo[] }
/** Lampe d'un feu tricolore, tournée vers les voitures qui arrivent. `axis` : phase d'après la direction de la rue. */
export interface Signal { lamps: Record<'rouge' | 'orange' | 'vert', Vector3>; junction: number; phase: number; nx: number; nz: number }

/** Ce que la carte pose sur un morceau, rangé une fois pour toutes. */
interface Content { standing: Standing[]; buildings: BuildingPlacement[]; objects: MapObject[]; tiles: MapDef['tiles'] }
/** Morceau affiché : tout ce qu'il faudra retirer. */
interface Loaded {
  sector: Sector;
  slabs: number[]; walls: number[]; lamps: number[]; caps: number[];
  roofs: string[]; lots: Lot[]; late: Late[]; parked: Parked[];
  /** Voitures garées et mobilier d'un même bloc. */
  yards: Map<string, { wall: number; lamp: number }>;
  trees: Placed[]; halos: Halo[];
  /** Un vrai modèle vient d'y prendre la place d'une version simple. */
  stale?: boolean;
}
/** `lower.ts` suit les morceaux : ses volumes viennent, petit à petit, et partent avec eux. */
export interface Watcher { load(s: Sector): Generator<void>; unload(s: Sector): void }

export class City {
  readonly group = new Group();
  halos: Halo[] = [];
  /** Change quand un morceau arrive ou part, ou qu'un local change. */
  version = 0;
  /** Présence de chaque toit affiché, de 0 (ouvert) à 1. */
  readonly roofFade: Record<string, { value: number }> = {};
  readonly sectors: Sectors;
  private signature = '';
  private uRoofs = { value: new Float32Array(MAX_ROOFS).fill(1) };
  private ranks: number[] = Array.from({ length: MAX_ROOFS }, (_, i) => i);
  private slabs: ChunkMesh;
  /** Tout le décor plein, puis tout le lumineux : un appel de dessin chacun. */
  private walls: ChunkMesh;
  private lamps: ChunkMesh;
  /** Toits qui s'ouvrent. */
  private caps: ChunkMesh;
  private taken: ReadonlySet<string> = new Set();
  readonly signals: Signal[] = [];
  /** Ce que les bâtiments cachent à la caméra. */
  readonly skyline: Skyline;
  /** Commerce affiché dans chaque local, et relais ouverts. */
  private built = new Map<string, AssetId>();
  private held: readonly string[] = [];
  private light: LightMap;
  private soils: Soils;
  private solid: MeshLambertMaterial;
  private neon: MeshBasicMaterial;
  private cover: MeshLambertMaterial;
  private wetTiles: MeshLambertMaterial;
  private readonly bases: Mesh<BufferGeometry, MeshLambertMaterial>[] = [];
  readonly land: Land;
  readonly wild: Wild;
  private readonly motorway: Motorway;
  private readonly plan: StreetPlan;
  private readonly streets: StreetIndex;
  private readonly beds: Bed[];
  private readonly contents = new Map<number, Content>();
  private readonly loaded = new Map<number, Loaded>();
  private building: { sector: Sector; steps: Generator<void, Loaded> } | null = null;
  private watchers: Watcher[] = [];
  /** Numéro (`aObj`) des bâtiments où l'on entre par effraction : `U.uHome` en efface un seul, voisins intacts. */
  private readonly homeRank = new Map<string, number>();
  private readonly prison: MapDef['civics'][number] | undefined;
  private depth = new MeshDepthMaterial();

  constructor(private map: MapDef, private lib: Library, private zones: Zones, ground: Record<string, IUniform>) {
    this.sectors = new Sectors(map);
    alignChunks(map);
    this.plan = streetPlan(map);
    this.streets = new StreetIndex(this.plan);
    this.land = new Land(map);
    this.motorway = new Motorway(map, this.land);
    this.wild = new Wild(map, lib, this.land, this.motorway.shut, this.motorway.rise, (m) => { m.receiveShadow = false; });
    this.group.add(this.wild.group);
    if (this.motorway.mesh) this.group.add(this.motorway.mesh);
    this.beds = cornerBeds(map);
    map.homes.forEach((h, i) => this.homeRank.set(h.id, 2 + i));
    // Lieux publics : l'immeuble qui les abrite, ou la prison, dessinée ici.
    map.civics.forEach((c, i) => { const rank = this.homeRank.get(c.buildingId ?? '') ?? 2 + map.homes.length + i; this.homeRank.set(c.id, rank); if (c.buildingId) this.homeRank.set(c.buildingId, rank); });
    map.towers.forEach((t, i) => this.homeRank.set(t.id, 2 + map.homes.length + map.civics.length + i));
    // La prison n'existe pas avant la V4 : le bassin reste vide.
    this.prison = V4_OPEN ? map.civics.find((c) => c.id === 'prison') : undefined;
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
    this.wetTiles = groundMaterial(lib.palette, ground, null, this.land);

    // Ce que la carte pose, rangé par morceaux.
    const list = map.buildings.map((b): Standing => ({ rect: b.rect, angle: b.angle, y: b.y, turn: turnOf(b), open: b.enterable, asset: () => (b.businessLot && this.built.get(b.businessLot)) || this.faceOf(b.asset) }));
    map.buildings.forEach((b, i) => { const c = this.content(this.under(b.rect)); c.buildings.push(b); c.standing.push(list[i]); });
    for (const o of map.objects) this.content(this.under(o.rect)).objects.push(o);
    for (const t of map.tiles) if (t.asset === 'dalle_place' || t.asset === 'quai') this.content(this.under(t.rect)).tiles.push(t);
    const jail = this.prison && prisonOf(this.prison, this.homeRank.get('prison')!, new Merger(lib));
    this.skyline = new Skyline(map, lib, list, this.prison && jail ? { rect: this.prison.rect, parts: [jail.palette] } : null);
    this.light = new LightMap(map, this.sectors);
    this.soils = new Soils(map, zones, this.beds, this.land);
    U.uSolid.value = this.skyline.solid;
    U.uLight.value.dispose();
    U.uLight.value = this.light.texture;
    U.uLightRect.value.set(map.x0, map.z0, 1 / SPAN, 1 / SPAN);
    U.uWorld.value.set(map.x0, map.z0, map.x0 + map.width, map.z0 + map.depth);

    // Le sol nu : à sec partout, ou découpé par la rive. À part, le premier reste rapide à dessiner.
    const whole = around(map, MARGIN), { dry, edge, wet } = this.land.tiles(whole);
    for (const [rects, shore] of [[dry, false], [edge, true]] as const) {
      if (!rects.length) continue;
      const base = new Mesh(flat(rects, -0.025, whole), groundMaterial(null, ground, this.soils.texture, this.land, shore));
      base.receiveShadow = true;
      this.bases.push(base);
      this.group.add(base);
    }
    const sea = water(map, ground, this.land, wet);
    if (sea) this.group.add(sea);

    // Rues tracées d'après la carte ; les pavés de la place et le bord du quai restent des modèles.
    this.slabs = new ChunkMesh(this.wetTiles, { vertices: 160_000, indices: 260_000 });
    this.walls = new ChunkMesh(this.solid, { vertices: 1_200_000, indices: 1_900_000 }, undefined, 360_000);
    this.lamps = new ChunkMesh(this.neon, { vertices: 60_000, indices: 90_000 });
    this.caps = new ChunkMesh(this.roofMaterial(), { vertices: 16_000, indices: 30_000 });
    this.slabs.receiveShadow = true;
    for (const mesh of [this.walls, this.lamps]) {
      mesh.castShadow = mesh.receiveShadow = mesh === this.walls;
      mesh.customDepthMaterial = this.depth;
      mesh.layers.enable(REFLECT_LAYER);
    }
    this.caps.layers.enable(REFLECT_LAYER);
    this.group.add(this.slabs, this.walls, this.lamps, this.caps);
    for (const o of map.objects) if (o.asset === 'feu_tricolore') this.signal(o);
    for (const b of map.buildings) if (TURNING[b.asset]) { const w = new Wheel(b, lib, { solid: this.walls, neon: this.lamps, obj: this.homeRank.get(b.id) ?? 1 }); this.wheels.push(w); this.group.add(w.group); }
  }
  private readonly wheels: Wheel[] = [];
  /** Le vrai modèle de ce bâtiment est-il à l'image, ou en train d'y venir ? */
  private real(b: BuildingPlacement): boolean {
    if (!this.lib.ready([b.asset])) return false;
    for (const l of this.loaded.values()) for (const late of l.late) if (late.building.id === b.id) return !!late.next && !!this.swap;
    return true;
  }

  // --- Morceaux ---------------------------------------------------------------------------------

  private under(r: CellRect): number { return this.sectors.near(r.cx + r.w / 2, r.cz + r.d / 2); }
  private content(key: number): Content {
    let c = this.contents.get(key);
    if (!c) this.contents.set(key, (c = { standing: [], buildings: [], objects: [], tiles: [] }));
    return c;
  }
  /** Ce qui est posé sur ce morceau et ses huit voisins : un bâtiment dépasse de son morceau. */
  private around(s: Sector): { buildings: BuildingPlacement[]; objects: MapObject[]; standing: Standing[] } {
    const out = { buildings: [] as BuildingPlacement[], objects: [] as MapObject[], standing: [] as Standing[] };
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const ix = s.ix + dx, iz = s.iz + dz, c = ix < 0 || iz < 0 || ix >= this.sectors.cols ? undefined : this.contents.get(iz * this.sectors.cols + ix);
      if (c) { out.buildings.push(...c.buildings); out.objects.push(...c.objects); out.standing.push(...c.standing); }
    }
    return out;
  }
  /** Morceaux affichés, et ce qu'ils portent : pour `lower.ts`. */
  shown(): Sector[] { return [...this.loaded.values()].map((l) => l.sector); }
  has(key: number): boolean { return this.loaded.has(key); }
  standing(key: number): readonly Standing[] { return this.contents.get(key)?.standing ?? []; }
  objects(key: number): readonly MapObject[] { return this.contents.get(key)?.objects ?? []; }
  trees(key: number): readonly Placed[] { return this.loaded.get(key)?.trees ?? []; }
  get signs(): Mesh | null { return this.motorway.mesh; }
  watch(w: Watcher): void { this.watchers.push(w); for (const s of this.shown()) this.tail.push({ s, steps: w.load(s) }); }
  /** Le modèle à montrer aujourd'hui : le vrai, sinon sa version simple, sinon une forme. */
  private faceOf(id: AssetId): AssetId {
    if (this.lib.ready([id])) return id;
    const far = farOf(id);
    return this.lib.has(far) ? far : id;
  }
  private ready(b: BuildingPlacement): boolean { return this.lib.ready([b.asset, ...ladderNeeds(this.map, b)]); }
  private readonly needed = new Map<number, AssetId[]>();
  /** Modèles des bâtiments qui touchent ce morceau. */
  private needs(s: Sector): AssetId[] {
    let list = this.needed.get(s.key);
    if (!list) {
      const { cx, cz, w, d } = s.rect, ids = new Set<AssetId>();
      for (const b of this.around(s).buildings) { const o = boundsOf(b); if (o.x0 < cx + w && o.x1 > cx && o.z0 < cz + d && o.z1 > cz) { ids.add(b.asset); for (const id of ladderNeeds(this.map, b)) ids.add(id); } }
      this.needed.set(s.key, (list = [...ids]));
    }
    return list;
  }
  private asked = '';
  /** Demande les modèles des environs : versions simples d'abord, puis les vrais, du plus proche au plus loin. */
  private ask(mid: { x: number; z: number }): void {
    const { sectors } = this, key = `${Math.round(mid.x / 20)},${Math.round(mid.z / 20)}`;
    if (key === this.asked) return;
    this.asked = key;
    const ids = sectors.around(mid.x, mid.z, Infinity).map((s) => ({ s, gap: sectors.gap(s, mid.x, mid.z) })), full = new Set<string>();
    for (const { s, gap } of ids) if (gap < FETCH) for (const id of this.needs(s)) full.add(id);
    const near = [...full], far = new Set(near.map(farOf));
    for (const { s } of ids) for (const id of this.needs(s)) far.add(farOf(id));
    // Toutes les versions simples pèsent moins d'un méga-octet : elles d'abord, du plus proche au plus loin, puis les vrais modèles d'ici.
    this.lib.want([...far, ...near]);
  }

  /** `reset` : repart de zéro après la lecture. */
  usage(reset = false): Record<string, unknown> {
    const out = { morceaux: this.loaded.size, poses: this.builds, tardifs: this.late, bords: this.holes, simples: this.simple, fondus: this.faded, fondu: U.uSwap.value, fonduMaxS: this.longest, restent: [...this.loaded.values()].reduce((n, l) => n + l.late.length, 0), attente: this.lib.pending(), avanceMin: this.soonest, moyenneMs: this.spent / Math.max(1, this.builds), pireMs: this.worst, toits: this.caps.usage(), murs: this.walls.usage(), sols: this.slabs.usage(), neons: this.lamps.usage() };
    if (reset) { this.builds = this.late = this.holes = this.simple = this.faded = this.longest = this.spent = this.worst = 0; this.soonest = Infinity; }
    return out;
  }

  /**
   * À chaque image. `sight` : ce que voit la caméra autour d'elle, en mètres. Les morceaux se préparent pendant `budget` millisecondes,
   * ceux qui touchent l'image d'abord : jamais une image entière, sauf après un saut de la caméra. `ahead` : avance vers où l'on roule,
   * en mètres : la zone préparée glisse dans ce sens, sans grandir. Un morceau dépassé reste là tant qu'un autre ne prend pas sa place :
   * d'un virage à l'autre, on ne refait pas les mêmes.
   */
  stream(at: { x: number; z: number }, sight: number, budget: number, ahead: { x: number; z: number } = { x: 0, z: 0 }): void {
    this.wild.update((s) => this.sectors.gap(s, at.x, at.z), sight);
    this.lib.pump();
    this.exchange(at, sight);
    for (const w of this.wheels) w.update(this.real(w.building), at, sight);
    const { sectors } = this, long = Math.hypot(ahead.x, ahead.z), k = long > 0 ? Math.min(1, Math.max(0, KEEP - 6 - sight) / long) : 0, mid = { x: at.x + ahead.x * k, z: at.z + ahead.z * k };
    // Pas pendant le chargement (`budget` 0) : seuls les modèles du départ partent avant de jouer.
    if (budget > 0) this.ask({ x: at.x + ahead.x * 1.5, z: at.z + ahead.z * 1.5 });
    const start = performance.now(), leap = !budget || !this.seen || sight > AHEAD || Math.hypot(at.x - this.seen.x, at.z - this.seen.z) > LEAP;
    this.seen = { x: at.x, z: at.z };
    const near = (s: Sector) => sectors.gap(s, at.x, at.z) < sight + CLOSE;
    if (leap || this.walls.load > FULL || this.ranks.length < 6) this.lighten(mid, leap, near);
    if (this.building && sectors.gap(this.building.sector, mid.x, mid.z) > KEEP) this.abandon();
    for (const [key, born] of this.born) if (sectors.gap(this.loaded.get(key)!.sector, at.x, at.z) < sight - 12) { this.born.delete(key); this.soonest = Math.min(this.soonest, (performance.now() - born) / 1000); }
    const wanted = sectors.around(mid.x, mid.z, Math.max(AHEAD, sight)).filter((s) => !this.loaded.has(s.key) && (leap || !this.rivals(s).some((l) => near(l.sector))));
    if (!wanted.length) { while (this.tail.length && performance.now() - start < budget - STEP) this.trail(); return; }
    // Celui qu'on a commencé d'abord, sauf si un autre manque à l'image.
    const missing = sectors.around(at.x, at.z, sight).filter((s) => !this.loaded.has(s.key));
    if (this.building && missing.length && !missing.some((s) => s.key === this.building!.sector.key)) this.abandon();
    // Sous la caméra même, ou après un saut : tout de suite. Au bord de l'image, il finit d'arriver en quelques images.
    for (const s of missing) {
      if (!leap && sectors.gap(s, at.x, at.z) > sight * 0.4) { if (sectors.gap(s, at.x, at.z) < sight - 12) this.holes++; continue; }
      this.start(s); this.late++; while (!this.step()); while (this.tail.length) this.trail();
    }
    // Le plus proche de l'image d'abord, puis de là où elle sera.
    const soon = { x: at.x + ahead.x * 0.4, z: at.z + ahead.z * 0.4 }, rank = new Map(wanted.map((s) => [s.key, sectors.gap(s, at.x, at.z) + 0.6 * sectors.gap(s, soon.x, soon.z)]));
    wanted.sort((a, b) => rank.get(a.key)! - rank.get(b.key)!);
    if (missing.length > 0) wanted.unshift(...missing.filter((s) => !this.loaded.has(s.key)));
    // Le prochain est presque à l'image : un peu plus de temps.
    if (budget > 0 && sectors.gap(wanted[0], at.x, at.z) < sight + SOON) budget = Math.max(budget, HURRY);
    while (performance.now() - start < budget - STEP) {
      if (this.tail.length && !(missing.length && this.building)) { this.trail(); continue; }
      // Un morceau dont un modèle est en route laisse passer les autres. Trop près, il se bâtit avec les versions simples.
      if (!this.building) { const s = wanted.find((w) => !this.loaded.has(w.key) && (this.lib.ready(this.needs(w)) || sectors.gap(w, at.x, at.z) < sight + LAST)); if (!s) break; this.start(s); }
      this.step();
    }
  }
  private seen: { x: number; z: number } | null = null;
  /** Rend le morceau gardé en réserve le plus loin, ou tous : ceux que la zone préparée ne couvre plus. */
  private lighten(mid: { x: number; z: number }, all: boolean, near: (s: Sector) => boolean): void {
    const spare = [...this.loaded.values()].map((l) => ({ l, gap: this.sectors.gap(l.sector, mid.x, mid.z) })).filter((o) => o.gap > KEEP && (all || !near(o.l.sector))).sort((a, b) => b.gap - a.gap);
    for (const { l } of all ? spare : spare.slice(0, 1)) this.unload(l);
  }
  /** Images où un morceau manquait encore dans ce que voit la caméra. */
  private holes = 0;
  /** Morceaux posés, dont ceux qui manquaient déjà à l'image ; temps passé et plus long morceau de travail, en millisecondes. */
  private builds = 0; private late = 0; private spent = 0; private worst = 0;
  /** Heure où chaque morceau a été prêt, tant qu'on ne l'a pas vu, et plus courte avance constatée, en secondes. */
  private readonly born = new Map<number, number>();
  private soonest = Infinity;
  /** Bâtiments montrés en version simple, et ceux remplacés à l'image, sous les yeux du joueur. */
  private simple = 0; private faded = 0;
  /** Plus long fondu constaté, de sa première image à la dernière tramée, en secondes. */
  private longest = 0;

  // --- Du simple au vrai ------------------------------------------------------------------------

  /** Pose un bâtiment seul. `phase` : voir `SWAP`. */
  private raise(b: BuildingPlacement, asset: AssetId, phase: number): Raised {
    const c = rectCenter(b.rect), emitters = new Map<string, Emitter>(), m = new Merger(this.lib, emitters);
    m.add({ asset, x: c.x, y: b.y, z: c.z, rotY: turnOf(b), obj: (this.homeRank.get(b.id) ?? 1) + phase, use: useOf(this.map, b) });
    if (asset === b.asset) for (const p of ladderOf(this.map, this.lib, b, (this.homeRank.get(b.id) ?? 1) + phase)) m.add(p);
    const shape: Raised['shape'] = [Merger.geometry(m.palette), Merger.geometry(m.neon)], out: Raised = { ...this.stand(shape), shape, spots: [], halos: [] };
    this.emit(emitters, out.spots, out.halos);
    return out;
  }
  private stand([wall, lamp]: Raised['shape']): { wall: number; lamp: number } { return { wall: this.walls.put({ geometry: wall, shadow: true }), lamp: this.lamps.put({ geometry: lamp, shadow: true }) }; }
  private lower(r: Raised): void { this.walls.drop(r.wall); this.lamps.drop(r.lamp); }
  /** Fondu en cours : les bâtiments concernés, et son départ. */
  private swap: { list: { l: Loaded; late: Late }[]; from: number } | null = null;
  /** Remplace les versions simples dont le vrai modèle est arrivé : d'un coup hors de l'image, en fondu dedans. Un bâtiment par image. */
  private exchange(at: { x: number; z: number }, sight: number): void {
    const { swap } = this;
    if (swap) {
      const t = (performance.now() - swap.from) / 1000 / SWAP_TIME;
      U.uSwap.value = Math.min(1, t);
      if (t < 1) { this.longest = Math.max(this.longest, t * SWAP_TIME); return; }
      // Fini : la version simple part, le vrai modèle reprend un numéro ordinaire. Un par image, là aussi.
      let done = swap.list.pop();
      while (done && this.loaded.get(done.l.sector.key) !== done.l) done = swap.list.pop();
      if (done) { this.settle(done.l, done.late); return; }
      this.swap = null;
      U.uSwap.value = 0;
      return;
    }
    const seen: { l: Loaded; late: Late }[] = [];
    for (const l of this.loaded.values()) for (const late of l.late) {
      if (!this.ready(late.building)) continue;
      const o = boundsOf(late.building), gap = Math.max(o.x0 - at.x, 0, at.x - o.x1, o.z0 - at.z, at.z - o.z1);
      if (gap > sight + 10) { this.settle(l, late); return; }
      seen.push({ l, late });
    }
    const next = seen.find((s) => !s.late.next);
    if (next) {
      const { late } = next;
      late.next = this.raise(late.building, late.building.asset, SWAP.in);
      // Seule celle qui part porte la marque du fondu : les autres versions simples ne bougent pas.
      this.lower(late);
      for (const g of late.shape) { const o = g?.attributes.aObj; if (o) for (let i = 0; i < o.count; i++) o.setX(i, o.getX(i) + SWAP.out); }
      Object.assign(late, this.stand(late.shape));
      return;
    }
    if (seen.length) { this.swap = { list: seen, from: performance.now() }; this.faded += seen.length; return; }
    // Relief et découpe au volant : une fois par morceau, quand tout y est.
    const l = [...this.loaded.values()].find((o) => o.stale);
    if (!l) return;
    l.stale = false;
    this.skyline.load(l.sector, this.around(l.sector).standing);
    this.follow(l.sector, true);
  }
  private settle(l: Loaded, late: Late): void {
    this.lower(late);
    if (late.next) this.lower(late.next);
    l.late.splice(l.late.indexOf(late), 1);
    const own = this.raise(late.building, late.building.asset, 0), { key } = l.sector;
    l.walls.push(own.wall); l.lamps.push(own.lamp); l.halos.push(...own.halos);
    this.light.toggle(key, late.spots, -1);
    this.light.toggle(key, own.spots, 1);
    l.stale = true;
    this.gather();
  }

  /** Morceaux posés qui tiennent la même place que celui-ci dans les textures du sol. */
  private rivals(s: Sector): Loaded[] { return [...this.loaded.values()].filter((l) => (l.sector.ix - s.ix) % RING === 0 && (l.sector.iz - s.iz) % RING === 0); }
  private start(sector: Sector): void {
    if (this.building?.sector.key === sector.key) return;
    this.abandon();
    // Sa place dans les textures du sol peut être tenue par un morceau dépassé.
    for (const l of this.rivals(sector)) this.unload(l);
    this.building = { sector, steps: this.build(sector) };
  }
  /** Vrai quand le morceau est posé. */
  private step(): boolean {
    const b = this.building!, start = performance.now(), { done, value } = b.steps.next(), took = performance.now() - start;
    this.spent += took;
    if (took > this.worst) this.worst = took;
    if (!done) return false;
    this.builds++;
    this.building = null;
    this.born.set(b.sector.key, performance.now());
    this.loaded.set(b.sector.key, value);
    this.follow(b.sector);
    this.gather();
    return true;
  }
  /** Morceaux posés que `watchers` n'a pas fini de lire. Un seul à la fois, dans l'ordre. */
  private tail: { s: Sector; steps: Generator<void> }[] = [];
  private follow(s: Sector, again = false): void {
    if (again) this.leave(s);
    for (const w of this.watchers) this.tail.push({ s, steps: w.load(s) });
  }
  private leave(s: Sector): void {
    this.tail = this.tail.filter((t) => t.s.key !== s.key);
    for (const w of this.watchers) w.unload(s);
  }
  private trail(): void { if (this.tail[0].steps.next().done) this.tail.shift(); }
  private abandon(): void {
    const b = this.building;
    if (!b) return;
    this.building = null;
    b.steps.return(undefined as never);
  }
  private unload(l: Loaded): void {
    this.loaded.delete(l.sector.key);
    this.born.delete(l.sector.key);
    this.drop(l);
    this.leave(l.sector);
    this.gather();
  }
  private drop(l: Loaded): void {
    for (const id of l.slabs) this.slabs.drop(id);
    for (const id of l.walls) this.walls.drop(id);
    for (const id of l.lamps) this.lamps.drop(id);
    for (const id of l.caps) this.caps.drop(id);
    for (const late of l.late) { this.lower(late); if (late.next) this.lower(late.next); }
    for (const id of l.roofs) this.closeRoof(id);
    this.light.unload(l.sector);
    this.wild.unload(l.sector.key);
  }

  /** Construit un morceau, petit bout par petit bout. Interrompu, il rend ce qu'il avait pris. */
  private *build(sector: Sector): Generator<void, Loaded> {
    const { map, lib } = this, { objects, buildings, tiles } = this.content(sector.key), near = this.around(sector);
    const out: Loaded = { sector, slabs: [], walls: [], lamps: [], caps: [], roofs: [], lots: [], late: [], parked: [], yards: new Map(), trees: [], halos: [] };
    let whole = false;
    // Un modèle qui arrive pendant la construction laisserait le relief de sa version simple.
    const early = !lib.ready(this.needs(sector));
    try {
      const emitters = new Map<string, Emitter>(), main = new Blocks(lib, emitters), roofs = new Merger(lib), spots: LightSpot[] = [];
      this.skyline.load(sector, near.standing);
      yield* this.soils.load(sector, near);
      yield;
      for (const p of yield* drawStreets(this.streets, sector.rect)) { out.slabs.push(this.slabs.put(p)); }
      yield;
      yield* this.wild.load(sector);
      const { walls, lamps, slabs } = yield* this.motorway.pieces(sector.rect);
      for (const p of slabs) out.slabs.push(this.slabs.put(p));
      for (const p of walls) out.walls.push(this.walls.put(p));
      for (const p of lamps) out.lamps.push(this.lamps.put(p));
      yield;
      if (tiles.length) {
        const blocks = new Blocks(lib);
        for (const t of tiles) { const c = rectCenter(t.rect); blocks.add({ asset: t.asset, x: c.x, z: c.z, rotY: turnOf(t) }); }
        for (const p of blocks.pieces('palette', false)) out.slabs.push(this.slabs.put(p));
        yield;
      }

      for (const b of buildings) {
        if (b.businessLot || b.asset === 'relais') {
          out.lots.push({ building: b, asset: b.asset, lit: false, spots: [], halos: [], wall: this.walls.put({ geometry: null, shadow: true, reserve: this.lotReserve(b, false) }), lamp: this.lamps.put({ geometry: null, shadow: true, reserve: this.lotReserve(b, true) }) });
          const lot = out.lots[out.lots.length - 1];
          out.walls.push(lot.wall); out.lamps.push(lot.lamp);
          continue;
        }
        if (!this.ready(b)) {
          const late: Late = { building: b, next: null, ...this.raise(b, this.faceOf(b.asset), 0) };
          out.late.push(late);
          spots.push(...late.spots);
          this.simple++;
          yield;
          continue;
        }
        const c = rectCenter(b.rect), placed: Placed = { asset: b.asset, x: c.x, y: b.y, z: c.z, rotY: turnOf(b), obj: this.homeRank.get(b.id) ?? 1, use: useOf(map, b) };
        main.add(placed);
        for (const p of ladderOf(map, lib, b, placed.obj!)) main.add(p);
        if (b.enterable) {
          this.openRoof(b.id, placed, roofs, out);
          // Plafonniers : trois ampoules chaudes à la planque, des tubes froids à l'épicerie. L'entrepôt du Port reste dans le noir.
          const warm = b.id === map.hideout.buildingId;
          if (b.asset !== 'entrepot') for (const k of [-0.32, 0, 0.32]) {
            spots.push({
              x: c.x + k * b.rect.w, y: 3, z: c.z - (warm ? 0.5 : 0), radius: 7.5, power: warm ? 1.15 : 0.7,
              r: warm ? 1 : 0.75, g: warm ? 0.66 : 0.95, b: warm ? 0.36 : 1,
            });
          }
        }
        yield;
      }
      let n = 0;
      for (const o of objects) {
        const c = rectCenter(o.rect), p: Placed = { asset: o.asset, x: c.x, y: o.y, z: c.z, rotY: turnOf(o), glow: this.glowOf(o.asset, c.x, c.z) };
        // -1 : jamais effacé par la découpe des murs, le feu doit rester lisible.
        if (o.asset === 'feu_tricolore') { p.obj = -1; main.add(p); this.attach(p, spots, out.halos); continue; }
        // Son bras se lève : il est dessiné à part (`gate.ts`).
        if (o.asset === 'barriere_levante') p.without = 'bras';
        if (o.asset === 'arbre') Object.assign(p, this.treeOf(o, c.x, c.z));
        if (isTree(o.asset)) { p.obj = TREE; out.trees.push(p); }
        // Voitures et mobilier : ce qu'on vole ou renverse quitte le décor, avec sa lumière.
        const parked = this.park(o, p, out);
        this.attach(p, parked.spots, parked.halos);
        if (++n % 6 === 0) yield;
      }
      for (const p of this.plants(sector, near)) { main.add(p); if (++n % 20 === 0) yield; }
      this.emit(emitters, spots, out.halos);
      yield;
      for (const p of main.pieces('palette', true)) { out.walls.push(this.walls.put(p)); yield; }
      for (const p of main.pieces('neon', true)) out.lamps.push(this.lamps.put(p));
      yield;
      for (const key of new Set(out.parked.map((p) => p.key))) {
        const merger = new Merger(lib);
        let n = 0;
        for (const p of out.parked) if (p.key === key) { merger.add(p.placed); if (++n % 6 === 0) yield; }
        yield;
        // Place pour le bloc complet ; ce qui est déjà pris n'y est pas.
        const all = [merger.palette, merger.neon].map((b) => ({ vertices: b.pos.length / 3, indices: b.index.length }));
        const yard = { wall: this.walls.put({ geometry: Merger.geometry(merger.palette), shadow: true, reserve: all[0] }), lamp: this.lamps.put({ geometry: Merger.geometry(merger.neon), shadow: true, reserve: all[1] }) };
        out.yards.set(key, yard);
        out.walls.push(yard.wall); out.lamps.push(yard.lamp);
        yield;
      }
      const cover = Merger.geometry(roofs.roof);
      if (cover) out.caps.push(this.caps.put({ geometry: cover, shadow: true }));
      if (this.prison && this.under(this.prison.rect) === sector.key) {
        const jail = prisonOf(this.prison, this.homeRank.get('prison')!, new Merger(lib)), wall = Merger.geometry(jail.palette), lamp = Merger.geometry(jail.neon);
        if (wall) out.walls.push(this.walls.put({ geometry: wall, shadow: true }));
        if (lamp) out.lamps.push(this.lamps.put({ geometry: lamp, shadow: true }));
        for (const l of prisonLamps(this.prison)) spots.push(l);
      }
      yield;
      // Une voiture garée éteint ses lumières en partant : elles sont comptées à part.
      const then = this.taken;
      for (const p of out.parked) if (!then.has(p.object.id)) spots.push(...p.spots);
      for (const lot of out.lots) this.paintLot(lot, null);
      for (const lot of out.lots) spots.push(...lot.spots);
      yield* this.light.load(sector, spots);
      if (then !== this.taken) for (const p of out.parked) if (then.has(p.object.id) !== this.taken.has(p.object.id)) this.light.toggle(sector.key, p.spots, this.taken.has(p.object.id) ? -1 : 1);
      if (this.taken.size) this.clearYards(out, new Set(out.parked.filter((p) => this.taken.has(p.object.id)).map((p) => p.key)));
      if (early && !out.late.length) out.stale = true;
      whole = true;
      return out;
    } finally {
      if (!whole) this.drop(out);
    }
  }

  // --- Ce qui change ------------------------------------------------------------------------------

  update(state: GameState | null): void {
    lightFlats(this.map, state, this.seen, (id) => this.homeRank.get(id) ?? -9);
    // Le jour, un toit ouvert à l'image arrête encore le soleil.
    this.caps.castShadow = U.uDay.value > 0.5;
    const lots = new Map<string, AssetId>();
    if (state) for (const id of BUSINESS_IDS) {
      const b = state.businesses[id];
      if (b.level > 0 && b.streetId) lots.set(b.streetId, id);
    }
    const held = state ? this.map.relays.filter((r) => state.streets[r.streetId].owner === 'joueur').map((r) => r.buildingId) : [];
    const signature = `${[...lots].map(([k, v]) => `${k}=${v}`).sort().join()}|${held.join()}`;
    if (signature !== this.signature) {
      this.signature = signature;
      this.built = lots;
      this.held = held;
      this.abandon();
      let changed = false;
      for (const l of this.loaded.values()) {
        const old = l.lots.map((b) => b.asset);
        for (const lot of l.lots) if (this.paintLot(lot, l.sector.key)) changed = true;
        if (l.lots.some((b, i) => b.asset !== old[i])) { this.skyline.load(l.sector, this.around(l.sector).standing); this.follow(l.sector, true); }
      }
      if (changed) this.gather();
    }
    const taken = state?.traffic.takenObjects ?? [];
    if (taken.length !== this.taken.size || taken.some((id) => !this.taken.has(id))) this.take(new Set(taken));
  }

  /** Ouvre ce bâtiment, ou tous les referme avec null. Sa hauteur de coupe est dans `U.uHome.y`. */
  openHome(id: string | null): void { U.uHome.value.set((id !== null && this.homeRank.get(id)) || -9, 99); }
  lightRoom(room: { rect: CellRect; tone: Tone } | null): void { this.light.setRoom(room); }

  /** Retire du décor ce qui est pris ou renversé, remet ce qui l'était d'une nouvelle sortie. */
  private take(gone: ReadonlySet<string>): void {
    // Un morceau en cours de fabrication en tient compte en finissant : le recommencer à chaque poubelle prendrait du retard.
    const before = this.taken;
    this.taken = gone;
    let any = false;
    for (const l of this.loaded.values()) {
      const changed = l.parked.filter((p) => gone.has(p.object.id) !== before.has(p.object.id));
      if (!changed.length) continue;
      any = true;
      for (const p of changed) this.light.toggle(l.sector.key, p.spots, gone.has(p.object.id) ? -1 : 1);
      this.clearYards(l, new Set(changed.map((p) => p.key)));
    }
    if (any) this.gather();
  }
  private clearYards(l: Loaded, keys: ReadonlySet<string>): void {
    for (const key of keys) {
      const merger = new Merger(this.lib), yard = l.yards.get(key)!;
      for (const p of l.parked) if (p.key === key && !this.taken.has(p.object.id)) merger.add(p.placed);
      this.walls.replace(yard.wall, Merger.geometry(merger.palette));
      this.lamps.replace(yard.lamp, Merger.geometry(merger.neon));
    }
  }
  private gather(): void {
    this.halos = [];
    for (const l of this.loaded.values()) {
      this.halos.push(...l.halos);
      for (const b of l.late) this.halos.push(...b.halos);
      for (const b of l.lots) this.halos.push(...b.halos);
      for (const p of l.parked) if (!this.taken.has(p.object.id)) this.halos.push(...p.halos);
    }
    this.version++;
  }

  /** Le commerce du moment dans ce local, et sa lampe. `key` : morceau déjà éclairé, null pendant sa construction. Vrai s'il a changé. */
  private paintLot(lot: Lot, key: number | null): boolean {
    const { building: b } = lot, asset = (b.businessLot && this.built.get(b.businessLot)) || b.asset;
    // La lampe d'un relais s'éteint avec la rue.
    const lit = b.businessLot !== null || this.held.includes(b.id);
    if (key !== null && lot.asset === asset && lot.lit === lit) return false;
    Object.assign(lot, { asset, lit });
    if (key !== null) this.light.toggle(key, lot.spots, -1);
    const c = rectCenter(b.rect), turn = turnOf(b), emitters = new Map<string, Emitter>(), merger = new Merger(this.lib, lit ? emitters : null);
    merger.add({ asset, x: c.x, z: c.z, rotY: turn, obj: 1, use: 'veille' });
    this.walls.replace(lot.wall, Merger.geometry(merger.palette));
    this.lamps.replace(lot.lamp, lit ? Merger.geometry(merger.neon) : null);
    lot.spots = []; lot.halos = [];
    this.emit(emitters, lot.spots, lot.halos);
    // Lampe verte d'un relais ouvert, seule de son quartier.
    const node = b.asset === 'relais' && lit ? this.lib.model(b.asset).nodes.get('neon') : null;
    if (node) {
      const v = new Vector3().setFromMatrixPosition(node).applyMatrix4(new Matrix4().makeRotationY(turn).setPosition(c.x, 0, c.z)), nx = Math.sin(turn), nz = Math.cos(turn);
      lot.spots.push({ x: v.x + nx * 0.5, y: v.y, z: v.z + nz * 0.5, r: 0.09, g: 1, b: 0.36, power: 1.5, radius: 8, nx, nz });
      for (const size of [0.3, 1.3]) lot.halos.push({ x: v.x + nx * 0.15, y: v.y, z: v.z + nz * 0.15, r: size < 1 ? 3 : 0.12, g: size < 1 ? 20 : 1, b: size < 1 ? 9 : 0.42, size, cone: false });
    }
    if (key !== null) this.light.toggle(key, lot.spots, 1);
    return true;
  }
  /** Plus gros contenu possible d'un local, pour réserver sa place. */
  private lotReserve(b: BuildingPlacement, neon: boolean): { vertices: number; indices: number } {
    let vertices = 0, indices = 0;
    for (const id of new Set<AssetId>(b.businessLot ? [b.asset, ...BUSINESS_IDS] : [b.asset])) {
      let v = 0, n = 0;
      for (const p of this.lib.model(id).parts) if (p.node !== 'toit' && p.neon === neon) { v += p.pos.length / 3; n += p.index.length; }
      vertices = Math.max(vertices, v); indices = Math.max(indices, n);
    }
    return { vertices, indices };
  }

  // --- Pose ---------------------------------------------------------------------------------------

  private attach(p: Placed, spots: LightSpot[], halos: Halo[]): void {
    const node = this.lib.model(p.asset).nodes.get('lumiere');
    if (!node) return;
    const v = new Vector3().setFromMatrixPosition(node).applyMatrix4(new Matrix4().makeRotationY(p.rotY).setPosition(p.x, p.y ?? 0, p.z));
    const id = this.lampOf(p.x, p.z), [r, g, b] = LAMP[id], h = LAMP_HALO[id], flood = p.asset === 'projecteur';
    // Port : flaques nettes et noir entre elles. Centre-ville : lumière presque continue. Le mât éclaire devant lui.
    const ahead = flood ? 4.5 : 0;
    spots.push({
      x: v.x + Math.sin(p.rotY) * ahead, y: flood ? 4 : v.y, z: v.z + Math.cos(p.rotY) * ahead, r, g, b,
      power: flood ? 2.1 : id === 'centre' ? 1.2 : 1.15, radius: flood ? 13 : id === 'centre' ? 13.5 : 12,
    });
    halos.push({ x: v.x, y: v.y - 0.05, z: v.z, r: h[0], g: h[1], b: h[2], size: flood ? 2 : 1.35, cone: true });
  }
  private lampOf(x: number, z: number): Bulb {
    const own = this.map.districts.find((d) => BULBS[d.id] && d.contour && inContour(d.contour, { x, z }));
    if (own) return BULBS[own.id]!;
    const { port, centre } = this.zones.at(x, z);
    return port > 0.5 ? 'port' : centre > 0.5 ? 'centre' : 'banlieue';
  }
  private glowOf(asset: AssetId, x: number, z: number): number | undefined {
    return asset === 'lampadaire' || asset === 'candelabre_parvis' ? GLOW[this.lampOf(x, z)] : undefined;
  }
  private park(object: MapObject, at: Placed, out: Loaded): Parked {
    const placed: Placed = ASSETS[object.asset].category === 'vehicule' ? { ...at, paint: parkedPaint(this.lib, object) } : at;
    const emitters = new Map<string, Emitter>();
    new Merger(this.lib, emitters).add(placed);
    const p: Parked = { object, placed, key: chunkKey(placed.x, placed.z), spots: [], halos: [] };
    this.emit(emitters, p.spots, p.halos);
    out.parked.push(p);
    return p;
  }
  /** Massifs bas : dans les terre-pleins, au pied des clôtures et des murs qui donnent sur une pelouse. On les traverse. */
  private plants({ key, rect: r }: Sector, near: { buildings: BuildingPlacement[]; objects: MapObject[] }): Placed[] {
    if (!this.lib.model('massif').loaded) return [];
    const { map } = this, out: Placed[] = [], rand = seeded(88 + key), mine = (x: number, z: number) => x >= r.cx && z >= r.cz && x < r.cx + r.w && z < r.cz + r.d;
    const taken = (x: number, z: number) => near.objects.some((o) => onPlacement(o, { x, z }, 1.3));
    for (const { path, median } of this.plan.streets) {
      if (!median || median.rail) continue;
      let gone = 0;
      for (let i = 1; i < path.length; i++) {
        const a = path[i - 1], b = path[i], long = Math.hypot(b.x - a.x, b.z - a.z), start = gone;
        gone += long;
        if (long < 1e-6 || Math.min(a.x, b.x) > r.cx + r.w || Math.max(a.x, b.x) < r.cx || Math.min(a.z, b.z) > r.cz + r.d || Math.max(a.z, b.z) < r.cz) continue;
        const d = { x: (b.x - a.x) / long, z: (b.z - a.z) / long }, off = (median.edges[0] + median.edges[1]) / 2;
        for (const [from, to] of median.parts) for (let s = Math.max(from + 2.4, start); s < Math.min(to - 2, gone); s += 2.6 + rand() * 1.8) {
          const x = a.x + d.x * (s - start) - d.z * off, z = a.z + d.z * (s - start) + d.x * off;
          if (rand() < 0.82 && mine(x, z) && !taken(x, z)) out.push({ asset: 'massif', x, y: 0.04, z, rotY: Math.atan2(-d.z, d.x) + (rand() < 0.5 ? Math.PI : 0) });
        }
      }
    }
    for (const { x, z, a } of this.beds) if (mine(x, z)) out.push({ asset: 'massif', x, z, rotY: a });
    // Le long des murs d'immeubles et de boutiques, côté cour, jamais devant une porte.
    for (const b of this.content(key).buildings) {
      if (/^(conteneur|grue|bateau|hangar|entrepot|planque)/.test(b.asset)) continue;
      const { w, d } = b.rect, c = rectCenter(b.rect), cos = Math.cos(b.angle ?? 0), sin = Math.sin(b.angle ?? 0);
      for (const [x0, z0, dx, dz, n] of [[1.5 - w / 2, -d / 2 - 0.6, 1, 0, w], [1.5 - w / 2, d / 2 + 0.6, 1, 0, w], [-w / 2 - 0.6, 1.5 - d / 2, 0, 1, d], [w / 2 + 0.6, 1.5 - d / 2, 0, 1, d]]) {
        for (let i = 0; i < n - 2; i += 2.2) {
          const u = x0 + dx * i, v = z0 + dz * i, x = c.x + u * cos + v * sin, z = c.z - u * sin + v * cos;
          if (rand() > 0.42 || groundAt(map, x, z) !== 'cour' || cellAt(map, x, z) !== 'libre' || taken(x, z)) continue;
          if (map.entrances.some((e) => Math.hypot(e.pos.x - x, e.pos.z - z) < 2.4)) continue;
          out.push({ asset: 'massif', x, z, rotY: (b.angle ?? 0) + (dx ? 0 : Math.PI / 2) });
        }
      }
    }
    return out;
  }
  /** Le même arbre n'est pas partout : haut le long des avenues, bas dans les cours, tourné au hasard. */
  private treeOf(o: MapObject, x: number, z: number): Partial<Placed> {
    const hash = [...o.id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7), kind = groundAt(this.map, x, z);
    const asset: AssetId = kind === 'route' || (kind === 'trottoir' && this.map.ways.some((w) => w.kind === 'avenue' && x > w.band.cx && z > w.band.cz && x < w.band.cx + w.band.w && z < w.band.cz + w.band.d))
      ? 'arbre_avenue' : (kind === 'cour' || kind === 'herbe') && hash % 3 ? 'arbre_jardin' : 'arbre';
    // La grille du pied affleure. Sur un terre-plein elle tient entre les bordures : l'arbre se rapproche du milieu, sans quitter sa case.
    const at: Partial<Placed> = { rotY: (hash % 628) / 100, y: kind === 'trottoir' ? 0.05 : 0 };
    if (kind === 'route' || kind === 'trottoir') for (const { path, median } of this.plan.streets) {
      if (!median || median.rail) continue;
      for (let i = 1; i < path.length; i++) {
        const a = path[i - 1], b = path[i], long = Math.hypot(b.x - a.x, b.z - a.z), dx = (b.x - a.x) / long, dz = (b.z - a.z) / long, along = (x - a.x) * dx + (z - a.z) * dz;
        const off = (z - a.z) * dx - (x - a.x) * dz, gap = (median.edges[0] + median.edges[1]) / 2 - off;
        if (!(long > 1e-6) || along < 0 || along > long || Math.abs(gap) > (median.edges[1] - median.edges[0]) / 2) continue;
        const k = Math.sign(gap) * Math.min(0.35, Math.abs(gap));
        Object.assign(at, { x: x - dz * k, z: z + dx * k, y: 0.05 });
      }
    }
    return this.lib.model(asset).loaded ? { asset, ...at } : at;
  }
  private signal(o: MapObject): void {
    const p = rectCenter(o.rect), turn = turnOf(o), { nodes } = this.lib.model(o.asset), m = new Matrix4().makeRotationY(turn).setPosition(p.x, 0, p.z);
    const gap = (r: CellRect) => Math.hypot(Math.max(r.cx - p.x, 0, p.x - r.cx - r.w), Math.max(r.cz - p.z, 0, p.z - r.cz - r.d));
    const near = this.map.roads.junctions.filter((j) => j.control === 'feux').sort((a, b) => gap(a.rect) - gap(b.rect))[0];
    const lamp = (name: string, y: number) => {
      const node = nodes.get(name);
      return (node ? new Vector3().setFromMatrixPosition(node) : new Vector3(-0.12, y, 1.1)).applyMatrix4(m);
    };
    if (!near) return;
    this.signals.push({
      lamps: { rouge: lamp('rouge', 4.3), orange: lamp('orange', 3.85), vert: lamp('vert', 3.4) }, junction: near.id,
      phase: this.phaseAt(near.id, turn), nx: -Math.cos(turn), nz: Math.sin(turn),
    });
  }

  /** Tour du feu de ce mât : celui de la voie qui arrive face à lui. */
  private phaseAt(junction: number, turn: number): number {
    const nx = -Math.cos(turn), nz = Math.sin(turn);
    let best = { face: -2, phase: 0 };
    for (const l of this.map.roads.lanes) {
      if (l.stopAt !== junction) continue;
      const b = l.points[l.points.length - 1], a = l.points[l.points.length - 2], face = -((b.x - a.x) * nx + (b.z - a.z) * nz) / Math.hypot(b.x - a.x, b.z - a.z);
      if (face > best.face + 1e-6) best = { face, phase: l.phase };
    }
    return best.phase;
  }

  /** Surfaces lumineuses -> lumière au sol et halos. */
  private emit(emitters: Map<string, Emitter>, spots: LightSpot[], halos: Halo[]): void {
    for (const e of emitters.values()) {
      const x = e.x / e.area, y = e.y / e.area, z = e.z / e.area;
      if (e.bulb) {
        spots.push({ x: x + e.nx * 0.5, y, z: z + e.nz * 0.5, r: e.r, g: e.g, b: e.b, power: 0.6, radius: 6, nx: e.nx, nz: e.nz });
        halos.push({ x: x + e.nx * 0.2, y, z: z + e.nz * 0.2, r: e.r, g: e.g, b: e.b, size: 0.6, cone: false, lamp: true });
        continue;
      }
      const max = Math.max(e.r, e.g, e.b), min = Math.min(e.r, e.g, e.b);
      const tube = max > 0.6 && min / max < 0.1;
      const size = Math.sqrt(e.area);
      if (y < 5.4) {
        spots.push({
          x: x + e.nx * 0.5, y, z: z + e.nz * 0.5, r: e.r, g: e.g, b: e.b,
          power: Math.min(tube ? 0.62 : 0.34, size * (tube ? 0.62 : 0.24)) * (tube ? 1 : e.spill ?? 1), radius: tube ? 9 : 5.5, nx: e.nx, nz: e.nz,
        });
      }
      if (tube && size > 0.28) halos.push({ x: x + e.nx * 0.25, y, z: z + e.nz * 0.25, r: e.r, g: e.g, b: e.b, size: 0.55 + size * 0.7, cone: false });
    }
  }

  /** Tous les toits qui s'ouvrent en un maillage : `aObj` = 1 + rang du toit. Un rang rendu sert au suivant. */
  private openRoof(id: string, placed: Placed, roofs: Merger, out: Loaded): void {
    const rank = this.ranks.shift();
    if (rank === undefined) throw new Error(`Plus de ${MAX_ROOFS} toits à ouvrir affichés ensemble : augmenter MAX_ROOFS.`);
    roofs.add({ ...placed, obj: 1 + rank });
    const fades = this.uRoofs.value;
    fades[rank] = 1;
    out.roofs.push(id);
    this.rankOf.set(id, rank);
    this.roofFade[id] = { get value() { return fades[rank]; }, set value(v) { fades[rank] = v; } };
  }
  private rankOf = new Map<string, number>();
  private closeRoof(id: string): void {
    const rank = this.rankOf.get(id);
    if (rank === undefined) return;
    this.rankOf.delete(id);
    delete this.roofFade[id];
    this.ranks.push(rank);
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
    this.abandon();
    for (const m of this.group.children as Mesh[]) { if (m instanceof ChunkMesh) m.dispose(); else m.geometry.dispose(); }
    this.soils.dispose();
    for (const m of [this.solid, this.neon, this.cover, this.wetTiles, this.depth, ...this.bases.map((b) => b.material)]) m.dispose();
    for (const b of this.bases) b.geometry.dispose();
    this.land.dispose();
    this.wild.dispose();
    this.motorway.dispose();
    U.uLight.value.dispose();
    this.skyline.dispose();
  }
}
