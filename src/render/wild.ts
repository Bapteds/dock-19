/**
 * Arbres, haies, buissons et bottes de foin des bois, des parcs et de la campagne : ce qui ne se compte pas. Tirés au sort une fois pour
 * toutes par morceau de 100 m, d'après les terrains de la carte. Une forme, un appel de dessin ; seuls les morceaux à l'image sont envoyés.
 * Les arbres qui gênent une voiture sont des `MapObject` : ceux d'ici ne poussent que sur des cases où rien n'est posé.
 */
import { BufferAttribute, BufferGeometry, Color, ConeGeometry, CylinderGeometry, DynamicDrawUsage, Group, IcosahedronGeometry, InstancedBufferAttribute, InstancedMesh, MeshLambertMaterial } from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { cellAt, groundAt, inContour, inMap } from '../core/query';
import type { MapDef, Vec2 } from '../core/types';
import type { Library } from './assets';
import { overlaps, POND_DROP, type Land } from './land';
import type { Sector } from './sectors';
import { patchMaterial, seeded, TREE } from './shared';

type Shape = 'feuillu' | 'bouquet' | 'sapin' | 'buisson' | 'botte' | 'roseau';
const SHAPES: readonly Shape[] = ['feuillu', 'bouquet', 'sapin', 'buisson', 'botte', 'roseau'];
/** Rangs de la palette. */
const WOOD = 22, LEAF = 38, DARK = 37, STRAW = 27;

/** Plusieurs volumes d'une couleur chacun, en un maillage. */
function join(parts: { g: BufferGeometry; ink: number; round?: [number, number, number] }[]): BufferGeometry {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], index: number[] = [];
  for (const { g: raw, ink, round } of parts) {
    let g = raw.clone();
    if (round) { g.deleteAttribute('normal'); g.deleteAttribute('uv'); g = mergeVertices(g, 1e-3); }
    const p = g.attributes.position, n = g.attributes.normal, base = pos.length / 3;
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      // Feuillage éclairé comme une boule : pas de facettes.
      const v = round ? [p.getX(i) - round[0], p.getY(i) - round[1] + 0.5, p.getZ(i) - round[2]] : [n.getX(i), n.getY(i), n.getZ(i)], l = Math.hypot(...v) || 1;
      nor.push(v[0] / l, v[1] / l, v[2] / l);
      uv.push(((ink % 8) + 0.5) / 8, (Math.floor(ink / 8) + 0.5) / 8);
    }
    for (let i = 0; i < (g.index ? g.index.count : p.count); i++) index.push(base + (g.index ? g.index.getX(i) : i));
  }
  const out = new BufferGeometry();
  out.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  out.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  out.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  out.setAttribute('aObj', new BufferAttribute(new Float32Array(pos.length / 3).fill(TREE), 1));
  out.setIndex(index);
  return out;
}
/** Boule de feuilles bosselée. */
function crown(r: number, x: number, y: number, z: number, detail: number, seed: number): BufferGeometry {
  const g = mergeVertices((() => { const i = new IcosahedronGeometry(r, detail); i.deleteAttribute('normal'); i.deleteAttribute('uv'); return i; })(), 1e-3), p = g.attributes.position, rand = seeded(seed);
  for (let i = 0; i < p.count; i++) { const k = 0.82 + rand() * 0.36; p.setXYZ(i, p.getX(i) * k + x, p.getY(i) * k * 0.86 + y, p.getZ(i) * k + z); }
  return g;
}
const trunk = (r: number, h: number) => new CylinderGeometry(r * 0.7, r, h, 5, 1, true).translate(0, h / 2, 0);
function shapeOf(s: Shape): BufferGeometry {
  if (s === 'feuillu') return join([{ g: trunk(0.2, 2.6), ink: WOOD }, { g: crown(2.3, 0, 4.4, 0, 1, 3), ink: LEAF, round: [0, 4.4, 0] }]);
  if (s === 'bouquet') return join([{ g: trunk(0.17, 2.2), ink: WOOD }, { g: crown(1.7, 0.6, 3.6, 0.2, 1, 9), ink: DARK, round: [0, 3.7, 0] }, { g: crown(1.45, -0.9, 3.9, -0.5, 0, 12), ink: LEAF, round: [0, 3.7, 0] }, { g: crown(1.2, 0.1, 5.2, -0.1, 0, 15), ink: LEAF, round: [0, 3.7, 0] }]);
  if (s === 'sapin') return join([{ g: trunk(0.18, 1.4), ink: WOOD }, ...[[1.9, 3, 2.5], [1.45, 2.7, 4.2], [0.95, 2.4, 5.8]].map(([r, h, y], i) => ({ g: new ConeGeometry(r, h, 7, 1).rotateY(i).translate(0, y, 0), ink: DARK }))]);
  if (s === 'buisson') return join([{ g: crown(0.95, 0, 0.55, 0, 1, 21), ink: LEAF, round: [0, 0.3, 0] }]);
  if (s === 'roseau') {
    // Une touffe : tiges penchées vers le dehors, quelques-unes finies par une massette.
    const rand = seeded(57), parts: Parameters<typeof join>[0] = [];
    for (let i = 0; i < 15; i++) {
      const a = i * 2.4, r = 0.1 + 0.42 * Math.sqrt(i / 15), h = 1.15 + rand() * 0.75, lean = 0.1 + r * 0.32;
      const set = (g: BufferGeometry) => g.rotateZ(-lean).rotateY(-a).translate(Math.cos(a) * r, 0, Math.sin(a) * r);
      parts.push({ g: set(new ConeGeometry(0.05, h, 3, 1, true).translate(0, h / 2, 0)), ink: i % 5 === 0 ? STRAW : i % 2 ? LEAF : DARK });
      if (i % 5 === 1) parts.push({ g: set(new CylinderGeometry(0.055, 0.055, 0.3, 4).translate(0, h, 0)), ink: WOOD });
    }
    return join(parts);
  }
  return join([{ g: new CylinderGeometry(0.75, 0.75, 1.3, 9).rotateZ(Math.PI / 2).translate(0, 0.72, 0), ink: STRAW }]);
}

/** Forêt plantée au-delà de la carte, en mètres. */
const OUT = 150;
/** Seize valeurs de matrice, puis trois de teinte. */
const STRIDE = 19;
type Grove = Record<Shape, number[]>;

export class Wild {
  readonly group = new Group();
  private meshes: Record<Shape, InstancedMesh>;
  private groves = new Map<number, { sector: Sector; grove: Record<Shape, Float32Array> }>();
  private material: MeshLambertMaterial;
  private shown = '';
  private version = 0;

  constructor(private map: MapDef, lib: Library, private land: Land, /** Bouts de route : place, direction, demi-largeur à laisser libre. */ private shut: readonly { p: Vec2; d: Vec2; half: number; long: number }[], /** Hauteur du sol. */ private rise: (x: number, z: number) => number, shadow: (m: InstancedMesh) => void) {
    this.material = patchMaterial(new MeshLambertMaterial({ map: lib.palette }), 'city');
    this.material.customProgramCacheKey = () => 'clan-bois';
    this.meshes = Object.fromEntries(SHAPES.map((s) => {
      const m = this.make(shapeOf(s), 256);
      shadow(m);
      return [s, m];
    })) as Record<Shape, InstancedMesh>;
    this.group.add(...SHAPES.map((s) => this.meshes[s]));
  }
  private make(g: BufferGeometry, room: number): InstancedMesh {
    const m = new InstancedMesh(g, this.material, room);
    m.instanceMatrix.setUsage(DynamicDrawUsage);
    m.instanceColor = new InstancedBufferAttribute(new Float32Array(room * 3), 3).setUsage(DynamicDrawUsage);
    m.frustumCulled = false;
    m.castShadow = m.receiveShadow = true;
    m.count = 0;
    m.visible = false;
    return m;
  }

  *load(sector: Sector): Generator<void> {
    const { map, land } = this, X1 = map.x0 + map.width, Z1 = map.z0 + map.depth, own = sector.rect;
    // Un morceau du bord plante aussi ce qu'on voit au-delà de la carte.
    const west = own.cx <= map.x0 ? OUT : 0, north = own.cz <= map.z0 ? OUT : 0, east = own.cx + own.w >= X1 ? X1 + OUT - own.cx - own.w : 0, south = own.cz + own.d >= Z1 ? Z1 + OUT - own.cz - own.d : 0;
    const r = { cx: own.cx - west, cz: own.cz - north, w: own.w + west + east, d: own.d + north + south }, rand = seeded(4001 + sector.key * 7), grove: Grove = { feuillu: [], bouquet: [], sapin: [], buisson: [], botte: [], roseau: [] }, tint = new Color();
    const box = { x0: r.cx, z0: r.cz, x1: r.cx + r.w, z1: r.cz + r.d }, terrains = land.terrains.filter((t) => overlaps(t.box, box));
    const clear = (x: number, z: number, by: number, wall: number, bare = false) => {
      for (const [u, v] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]]) {
        const a = x + u * by, b = z + v * by;
        if (!inMap(map, a, b)) continue;
        // De la terre hors d'une friche : un chemin ou un accotement.
        if (!bare && groundAt(map, a, b) === 'terre' && Math.abs(u) + Math.abs(v) < 1.2) return false;
        if (['route', 'trottoir', 'place', 'quai', 'eau', 'interieur'].includes(groundAt(map, a, b)) || cellAt(map, x + u * wall, z + v * wall) !== 'libre') return false;
      }
      return true;
    };
    // Un pas devant chaque porte : rien n'y pousse.
    const steps = map.entrances.filter((e) => e.pos.x > box.x0 - 6 && e.pos.x < box.x1 + 6 && e.pos.z > box.z0 - 6 && e.pos.z < box.z1 + 6).map((e) => ({ x: e.pos.x - Math.sin(e.heading) * 1.5, z: e.pos.z - Math.cos(e.heading) * 1.5 }));
    const put = (s: Shape, x: number, z: number, size: number, dry = 0) => {
      const a = rand() * 6.28, k = size * (0.8 + rand() * 0.45), h = k * (0.9 + rand() * 0.25), c = Math.cos(a) * k, d = Math.sin(a) * k, light = 0.62 + rand() * 0.42;
      tint.setRGB(light * (0.92 + dry * 0.5 + rand() ** 2 * 0.5), light, light * (0.86 - dry * 0.2));
      if (steps.some((d) => Math.hypot(d.x - x, d.z - z) < (s === 'buisson' ? 1.6 : 2.4) * k)) return;
      grove[s].push(c, 0, -d, 0, 0, h, 0, 0, d, 0, c, 0, x, this.rise(x, z), z, 1, tint.r, tint.g, tint.b);
    };
    /** Bosquets de la campagne : quelques taches denses, le reste presque nu. */
    const lump = (x: number, z: number) => { const n = Math.sin(x * 0.021 + 1.3) * Math.sin(z * 0.027 + 0.4) + 0.6 * Math.sin(x * 0.053 - z * 0.041) + 0.35 * Math.sin(x * 0.11 + z * 0.093); return Math.max(0, Math.min(1, (n - 0.95) * 2.6)); };
    const STEP = 4.2;
    let n = 0;
    for (let v = r.cz + STEP / 2; v < r.cz + r.d; v += STEP) {
      for (let u = r.cx + STEP / 2; u < r.cx + r.w; u += STEP) {
        const x = u + (rand() - 0.5) * STEP * 0.95, z = v + (rand() - 0.5) * STEP * 0.95, pick = rand(), kind = rand();
        const spot = terrains.filter((t) => x > t.box.x0 && x < t.box.x1 && z > t.box.z0 && z < t.box.z1 && inContour(t.edge, { x, z })).sort((a, b) => a.size - b.size)[0]?.kind;
        const { town, wood } = land.lookAt(x, z), old = map.origin;
        if (x > old.cx - 3 && x < old.cx + old.w + 3 && z > old.cz - 3) continue;
        let trees = 0, bushes = 0, pines = 0.12, dry = 0.1;
        // Lisière irrégulière : elle avance par endroits jusqu'à 45 m dans la carte, là où rien n'est posé.
        const over = Math.max(map.x0 - x, x - X1, map.z0 - z, z - Z1), past = over > 0 ? over + 20 : over > -48 && !spot && town < 0.05 && clear(x, z, 9, 2) ? over + 46 * Math.max(0, Math.min(1, 0.42 + 0.4 * Math.sin(x * 0.031 + z * 0.026) + 0.3 * Math.sin(x * 0.083 - z * 0.071 + 2))) : -1;
        // Au-delà de la limite, la forêt se referme : pas de vide, et on comprend qu'on ne passe pas. Une route fermée la traverse.
        if (past > 0) {
          if (spot === 'plage') continue;
          if (this.shut.some((e) => { const u = (x - e.p.x) * e.d.x + (z - e.p.z) * e.d.z; return u > -30 && u < e.long && Math.abs((z - e.p.z) * e.d.x - (x - e.p.x) * e.d.z) < e.half; })) continue;
          const deep = Math.min(1, past / 26), k = 0.12 + 0.68 * deep;
          if (pick < k && land.depthAt(x, z) < -5) put(kind < 0.4 ? 'sapin' : kind < 0.7 ? 'feuillu' : 'bouquet', x, z, 1 + 0.2 * deep); else if (pick < k + 0.1 && land.depthAt(x, z) < -2) put('buisson', x, z, 1);
          continue;
        }
        if (spot === 'bois') { trees = 0.74; bushes = 0.12; pines = 0.3 + 0.5 * (Math.sin(x * 0.03) * Math.sin(z * 0.035) > 0.1 ? 1 : 0) - 0.2; dry = 0; }
        else if (spot === 'colline') { trees = 0.1 + 0.5 * lump(x, z); bushes = 0.12; pines = 0.5; }
        else if (spot === 'marais') { trees = 0.05; bushes = 0.3; dry = 0.35; }
        else if (spot === 'friche') { trees = 0.03; bushes = 0.16; dry = 0.4; }
        else if (spot === 'parc') { trees = 0.05 + 0.3 * lump(x * 1.6, z * 1.6); bushes = 0.03; pines = 0.05; }
        else if (spot === 'jardin') { trees = 0.05; bushes = 0.12; pines = 0; }
        else if (spot === 'champ') { if (pick < 0.006) { if (clear(x, z, 4, 2, true)) put('botte', x, z, 1); } continue; }
        else if (spot) continue;
        // Lisière d'un bois, ou campagne.
        else if (town < 0.5) { trees = 0.006 + 0.62 * lump(x, z) + wood * 0.3; bushes = 0.02 + 0.1 * lump(x + 9, z); }
        if (pick > trees + bushes) continue;
        const tree = pick < trees;
        if (!clear(x, z, tree ? 4.6 : 2, tree ? 1.8 : 1, spot === 'friche') || land.depthAt(x, z) > (tree ? -4 : -1.6)) continue;
        if (tree) put(kind < pines ? 'sapin' : kind < pines + (1 - pines) * 0.5 ? 'feuillu' : 'bouquet', x, z, 1, dry); else put('buisson', x, z, 0.9 + rand() * 0.6, dry);
      }
      if (++n % (r.w > 120 ? 1 : 3) === 0) yield;
    }
    // Haies au bord des champs, un côté sur deux : c'est le bocage.
    for (const t of terrains) {
      if (t.kind !== 'champ') continue;
      t.points.forEach((a, i) => {
        const b = t.points[(i + 1) % t.points.length], long = Math.hypot(b.x - a.x, b.z - a.z), hash = Math.abs(Math.round(a.x * 7 + a.z * 13 + b.x * 3)) % 10, row = seeded(hash + Math.round(a.x + b.z) + 9000);
        if (hash < 4) return;
        for (let s = 2; s < long - 2; s += 1.5) {
          const x = a.x + ((b.x - a.x) * s) / long + (row() - 0.5) * 0.8, z = a.z + ((b.z - a.z) * s) / long + (row() - 0.5) * 0.8, tall = row(), skip = row();
          if (x < box.x0 || z < box.z0 || x >= box.x1 || z >= box.z1 || skip < 0.12 || !clear(x, z, tall < 0.09 ? 4 : 2.4, 1, true)) continue;
          if (tall < 0.09) put('feuillu', x, z, 0.95); else put('buisson', x, z, 0.95);
        }
      });
      yield;
    }
    // Roseaux : une ceinture autour de chaque étang, les pieds dans l'eau, avec de rares trouées et rien contre un ponton.
    for (const { points, box: b } of land.ponds) {
      if (!overlaps(b, { x0: box.x0 - 3, z0: box.z0 - 3, x1: box.x1 + 3, z1: box.z1 + 3 })) continue;
      const row = seeded(Math.round(b.x0 * 3 + b.z0 * 7) + 60000);
      points.forEach((a, i) => {
        const e = points[(i + 1) % points.length], long = Math.hypot(e.x - a.x, e.z - a.z);
        for (let s = 0; s < long; s += 0.75) {
          const u = (row() - 0.35) * 2.6, k = s / long, nx = (e.z - a.z) / long, nz = (a.x - e.x) / long, skip = row(), size = row(), mid = { x: a.x + (e.x - a.x) * k, z: a.z + (e.z - a.z) * k };
          const side = land.depthAt(mid.x + nx, mid.z + nz) > land.depthAt(mid.x - nx, mid.z - nz) ? 1 : -1, x = mid.x + nx * side * u, z = mid.z + nz * side * u;
          if (x < box.x0 || z < box.z0 || x >= box.x1 || z >= box.z1) continue;
          const gap = 0.5 + 0.5 * Math.sin(x * 0.31 + 1.7) * Math.sin(z * 0.27 + 0.6);
          if (skip < 0.12 + 0.5 * Math.max(0, gap - 0.62) / 0.38 || land.lookAt(x, z).wall > 0.12) continue;
          put('roseau', x, z, 0.72 + size * 0.4, 0.3 + size * 0.4);
          // Le pied suit le fond.
          grove.roseau[grove.roseau.length - STRIDE + 13] = -POND_DROP * Math.max(0, Math.min(1, (u + 0.4) / 1.6));
        }
      });
      yield;
    }
    this.groves.set(sector.key, { sector, grove: Object.fromEntries(SHAPES.map((s) => [s, new Float32Array(grove[s])])) as Record<Shape, Float32Array> });
    this.version++;
  }
  unload(key: number): void { if (this.groves.delete(key)) this.version++; }

  /** Envoie ce que voit la caméra, seulement quand les morceaux à l'image changent. */
  update(gap: (s: Sector) => number, sight: number): void {
    const seen = [...this.groves.values()].filter((g) => gap(g.sector) < sight), key = `${this.version}:${seen.map((g) => g.sector.key).join()}`;
    if (key === this.shown) return;
    this.shown = key;
    for (const s of SHAPES) {
      const m = this.meshes[s], count = seen.reduce((n, g) => n + g.grove[s].length / STRIDE, 0);
      if (count > m.instanceMatrix.count) {
        const room = Math.ceil(count * 1.5);
        m.dispose();
        m.instanceMatrix = new InstancedBufferAttribute(new Float32Array(room * 16), 16).setUsage(DynamicDrawUsage);
        m.instanceColor = new InstancedBufferAttribute(new Float32Array(room * 3), 3).setUsage(DynamicDrawUsage);
      }
      const matrix = m.instanceMatrix.array as Float32Array, color = m.instanceColor!.array as Float32Array;
      let i = 0;
      for (const { grove } of seen) for (let o = 0, list = grove[s]; o < list.length; o += STRIDE, i++) { for (let k = 0; k < 16; k++) matrix[i * 16 + k] = list[o + k]; for (let k = 0; k < 3; k++) color[i * 3 + k] = list[o + 16 + k]; }
      m.count = count;
      m.visible = count > 0;
      for (const [a, size] of [[m.instanceMatrix, 16], [m.instanceColor!, 3]] as const) { a.clearUpdateRanges(); a.addUpdateRange(0, count * size); a.needsUpdate = true; }
    }
  }
  dispose(): void { for (const s of SHAPES) { this.meshes[s].geometry.dispose(); this.meshes[s].dispose(); } this.material.dispose(); }
}
