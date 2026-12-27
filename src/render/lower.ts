/**
 * Au volant, ce qui passe entre la caméra et la route s'abaisse : un bâtiment garde son rez-de-chaussée, coiffé de son vrai toit
 * (`roof.ts`). Un arbre n'est jamais coupé : le feuillage de celui qui cache la voiture devient une trame. Affichage seulement : les chocs, les tirs, la vue des gens et l'ombre portée ne changent pas.
 *
 * Rien n'est repris du décor : la carte graphique retrouve à quel volume appartient un point par sa place au sol (`uLowMap`), puis lit à
 * quelle hauteur ce volume est coupé (`uLow`). Le couloir dégagé suit les voies de la carte, quelle que soit leur direction.
 */
import {
  BufferAttribute, BufferGeometry, DataTexture, DoubleSide, DynamicDrawUsage, FloatType, Group, Mesh, MeshDepthMaterial, MeshLambertMaterial, NearestFilter, RedFormat, RGBAFormat, UnsignedByteType, type Material,
} from 'three';
import type { AssetId, MapDef, QuarterTurn, Vec2 } from '../core/types';
import { rectCenter } from '../core/query';
import { ASSETS } from '../data';
import type { Library, Part } from './assets';
import type { City } from './city';
import { roofOf, type Roof } from './roof';
import { LOW_GLSL, LOW_RES, MARGIN, patchMaterial, REFLECT_LAYER, U } from './shared';
import { planAt } from './skyline';

/** Hauteur gardée : un rez-de-chaussée. */
const GROUND_FLOOR = 3.3;
/** Arbres : secondes de trajet dégagées devant la voiture, demi-largeur de son passage, rayon où l'on cherche leur feuillage, en mètres. */
const TREE_SOON = 2, TREE_SIDE = 0.9, CANOPY = 2.4;
/** Hauteur gardée par un bâtiment dont même le rez-de-chaussée cacherait la voiture, collée derrière. */
const SILL = 1.15;
/** Ce qui dépasse d'un toit abaissé est tassé à cette hauteur, pour ne pas cacher la rue à son tour ; puis à celle-ci contre la voiture. */
const OVER = 1.2, OVER_SILL = 0.3;
/** Plus bas que cela au-dessus de la coupe, un volume ne vaut pas la peine d'être abaissé. */
const WORTH = 0.6;
/** Durée du mouvement, et temps d'attente avant de remonter : au bord du couloir, rien ne clignote. En secondes. */
const MOVE = 0.3, HOLD = 1.6;
/** Le couloir est relu à ce rythme, en secondes. */
const EVERY = 0.05;
/** Demi-largeur balayée de part et d'autre d'une voie, route dégagée derrière la voiture, et rayon dégagé autour d'elle, en mètres. */
const HALF = 8, BEHIND = 9, AROUND = 3.6;
/** Secondes de route dégagées dans les rues qui croisent, et longueur au moins. */
const SOON = 2.6, BRANCH = 20;
/** Débord de l'image où l'on abaisse déjà : personne ne voit le mouvement. */
const EARLY = 1.22;
/** Côté d'une case de route, et nombre d'angles de caméra retenus dans un tour. */
const TILE = 2, TURNS = 24;
/** Cases neuves examinées par passage : le plus près d'abord, le reste aux passages suivants. */
const FRESH = 90;
/** Descente au moins, même pour un toit bas : une maison garde ainsi ses murs et perd sa pente. */
const DESCENT = 0.6;
/** Demi-épaisseur du filet clair au bord d'une coupe, en mètres. */
const EDGE = 0.1;
const OPEN = 99, NAME = 1024;
/** Hauts et fins : ils ne cachent rien, et leur lampe doit rester au bout de leur mât. */
const THIN = new Set<AssetId>(['lampadaire', 'projecteur', 'feu_tricolore']);

interface Shape { x: number; z: number; w: number; d: number; top: Float32Array; high: number }
interface Volume { x: number; z: number; rot: QuarterTurn; shape: Shape; keep: number; from: number; tree: boolean; until: number; t: number; near: number; s: number; asset: AssetId }

/** Hauteur du modèle vu de dessus, dans son repère, débords compris. */
function shapeOf(parts: readonly Part[]): Shape {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const { pos, pivot: { elements: e } } of parts) for (let i = 0; i < pos.length; i += 3) {
    x0 = Math.min(x0, pos[i] + e[12]); x1 = Math.max(x1, pos[i] + e[12]); z0 = Math.min(z0, pos[i + 2] + e[14]); z1 = Math.max(z1, pos[i + 2] + e[14]);
  }
  const x = Math.floor(x0 * LOW_RES), z = Math.floor(z0 * LOW_RES), w = Math.ceil(x1 * LOW_RES) - x, d = Math.ceil(z1 * LOW_RES) - z, top = new Float32Array(Math.max(1, w * d));
  let high = 0;
  for (const { pos, index, pivot: { elements: e } } of parts) for (let i = 0; i < index.length; i += 3) {
    let ax = Infinity, az = Infinity, bx = -Infinity, bz = -Infinity, y = -Infinity;
    for (let k = 0; k < 3; k++) {
      const o = index[i + k] * 3, px = (pos[o] + e[12]) * LOW_RES - x, pz = (pos[o + 2] + e[14]) * LOW_RES - z;
      ax = Math.min(ax, px); bx = Math.max(bx, px); az = Math.min(az, pz); bz = Math.max(bz, pz); y = Math.max(y, pos[o + 1] + e[13]);
    }
    // Boîte du triangle : un peu large, jamais trop étroite. Un grand pan de toit en biais compte pour son point le plus haut.
    for (let v = Math.max(0, Math.floor(az + 0.02)); v <= Math.min(d - 1, Math.floor(bz - 0.02)); v++) for (let u = Math.max(0, Math.floor(ax + 0.02)); u <= Math.min(w - 1, Math.floor(bx - 0.02)); u++) {
      if (y > top[v * w + u]) top[v * w + u] = y;
    }
    high = Math.max(high, y);
  }
  return { x: x / LOW_RES, z: z / LOW_RES, w, d, top, high };
}

const NONE: readonly number[] = [];
/** Numéro écrit dans `uLow` pour un arbre : 1000, plus la part effacée. Lu dans CUT_GLSL. */
const LEAVES = 1000;
const COS = [1, 0, -1, 0], SIN = [0, 1, 0, -1];

export interface Driver { x: number; z: number; heading: number; vx: number; vz: number; spin: number }

export class Lowering {
  readonly group = new Group();
  private volumes: Volume[] = [];
  private shapes = new Map<AssetId, Shape>();
  private roofs = new Map<AssetId, Roof>();
  /** Volume de chaque point du sol : bâtiments, puis objets. 0 : aucun. */
  private built: Uint16Array;
  private things: Uint16Array;
  private readonly w: number;
  private readonly d: number;
  private map4: Uint8Array;
  private index: DataTexture;
  private heights = new Float32Array(NAME).fill(OPEN);
  private cuts = new DataTexture(this.heights, NAME, 1, RedFormat, FloatType);
  /** Les toits qui descendent, en un seul maillage. Seuls ceux des bâtiments abaissés sont dans la liste des triangles. */
  private caps: Mesh<BufferGeometry> | null = null;
  private capMaterial: MeshLambertMaterial;
  private ranges = new Map<number, [from: number, to: number]>();
  private listed = '';
  private key = '';
  /** Ce qui cache chaque case de route, par angle de caméra. Rempli au fur et à mesure. */
  private hiders = new Map<number, readonly number[]>();
  private high = 0;
  /** Feuillages : rayon, bas et haut. */
  private trees: { i: number; r: number; low: number; high: number }[] = [];
  private clock = 0;
  private fresh = 0;
  private next = 0;
  private moving = new Set<number>();
  /** Voies par carrés de 16 m : un point tous les 3 m. */
  private lanes = new Map<number, { lane: number; at: number; x: number; z: number; ux: number; uz: number }[]>();
  private before = new Map<number, number[]>();
  /** Objets renversés, ôtés du décor. */
  private gone = new Map<string, number>();

  constructor(private map: MapDef, private lib: Library, private city: City, private slope: number) {
    this.w = (map.width + MARGIN * 2) * LOW_RES; this.d = (map.depth + MARGIN * 2) * LOW_RES;
    this.built = new Uint16Array(this.w * this.d);
    this.things = new Uint16Array(this.w * this.d);
    this.map4 = new Uint8Array(this.w * this.d * 4);
    this.index = new DataTexture(this.map4, this.w, this.d, RGBAFormat, UnsignedByteType);
    for (const t of [this.index, this.cuts]) { t.magFilter = t.minFilter = NearestFilter; t.generateMipmaps = false; }
    U.uLowMap.value.dispose(); U.uLow.value.dispose();
    U.uLowMap.value = this.index;
    U.uLow.value = this.cuts;
    this.capMaterial = patchMaterial(new MeshLambertMaterial({ map: lib.palette, side: DoubleSide }), 'city');
    const patch = this.capMaterial.onBeforeCompile;
    this.capMaterial.onBeforeCompile = (shader, gl) => {
      patch.call(this.capMaterial, shader, gl);
      // Le sommet descend, son ombre reste lue à sa vraie place : le toit garde le soleil qu'il avait là-haut.
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 aLow; attribute float aGlow; varying float vGlow, vSunk; uniform highp sampler2D uLow;')
        .replace('vObj = aObj;', `vObj = aObj; vGlow = aGlow;
        { float cut = texelFetch(uLow, ivec2(int(aLow.x), 0), 0).r, level = aLow.y;
          float squeeze = clamp((level - cut) / max(level - ${GROUND_FLOOR.toFixed(2)}, ${DESCENT.toFixed(2)}), 0., 1.), room = mix(${OVER_SILL.toFixed(2)}, ${OVER.toFixed(2)}, clamp((cut - ${SILL.toFixed(2)}) / ${(GROUND_FLOOR - SILL).toFixed(2)}, 0., 1.));
          vSunk = squeeze;
          vW.y = cut + (vW.y - level) * mix(1., min(1., room / max(aLow.w, .01)), squeeze);
          gl_Position = cut < aLow.z ? projectionMatrix * viewMatrix * vec4(vW, 1.) : vec4(2., 2., 2., 1.); }`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vGlow, vSunk;')
        // Abaissé, un toit sombre s'éclaircit et se réchauffe : il ne se confond plus avec la chaussée. Les couleurs vives restent. Le bord de la coupe est clair.
        .replace('#include <color_fragment>', `#include <color_fragment>
          { vec3 c = diffuseColor.rgb; float top = max(c.r, max(c.g, c.b)), dull = smoothstep(.75, .45, (top - min(c.r, min(c.g, c.b))) / max(top, .01)) * smoothstep(.30, .10, top);
            diffuseColor.rgb = mix(c, vec3(.215, .178, .142) * (.72 + top * 3.2), dull * vSunk);
            if (vGlow > 1.5) diffuseColor.rgb = vec3(.80, .74, .63); }`)
        .replace('#include <opaque_fragment>', 'if (vGlow > .5 && vGlow < 1.5) outgoingLight = diffuseColor.rgb * mix(.25, .55, uGlow.y);\nelse outgoingLight += diffuseColor.rgb * vec3(.32, .20, .09) * vSunk * (1. - uDay);\n#include <opaque_fragment>');
    };
    this.capMaterial.customProgramCacheKey = () => 'clan-city-caps';
    this.collect();
    this.tie();
    this.readLanes();
    this.shade();
  }

  // --- Volumes ------------------------------------------------------------------------------

  private shape(id: AssetId): Shape {
    let s = this.shapes.get(id);
    if (!s) this.shapes.set(id, (s = shapeOf(this.lib.model(id).parts)));
    return s;
  }
  private roof(id: AssetId): Roof {
    let r = this.roofs.get(id);
    if (!r) this.roofs.set(id, (r = roofOf(this.lib.model(id).parts)));
    return r;
  }
  private collect(): void {
    this.volumes = [{ x: 0, z: 0, rot: 0, shape: { x: 0, z: 0, w: 0, d: 0, top: new Float32Array(1), high: 0 }, keep: OPEN, from: 0, tree: false, until: 0, t: 0, near: 0, s: 0, asset: 'arbre' }];
    this.trees = [];
    this.built.fill(0); this.things.fill(0);
    const add = (asset: AssetId, x: number, z: number, rot: QuarterTurn, keep: number): number => {
      const shape = this.shape(asset);
      if (shape.high < SILL + WORTH || this.volumes.length >= NAME - 1) return 0;
      // Il part de son plus haut toit, et le plus bas descend aussi : sinon ce dernier resterait en l'air, avec toute sa pente.
      const levels = this.roof(asset).levels, last = levels[levels.length - 1] ?? 0;
      const from = levels.length && shape.high - last < 8 ? last : shape.high;
      this.volumes.push({ x, z, rot, shape, keep: Math.min(keep, ...levels.map((l) => l - DESCENT)), from, tree: false, until: 0, t: 0, near: 0, s: 0, asset });
      this.high = Math.max(this.high, shape.high);
      return this.volumes.length - 1;
    };
    for (const b of this.city.skyline.list) {
      const asset = b.asset(), i = add(asset, b.rect.cx + b.rect.w / 2, b.rect.cz + b.rect.d / 2, b.rot, GROUND_FLOOR);
      if (!i) continue;
      // Son terrain est à lui ; ses débords (flèche d'une grue, auvent) prennent ce qui est libre autour.
      this.fill(b.rect.cx, b.rect.cz, b.rect.w, b.rect.d, (o) => { this.built[o] = i; });
    }
    for (let i = 1; i < this.volumes.length; i++) this.stamp(i, this.built, 1);
    for (const o of this.map.objects) {
      if (THIN.has(o.asset) || o.asset.startsWith('arbre') || this.shape(o.asset).high < GROUND_FLOOR + WORTH) continue;
      const c = rectCenter(o.rect), i = add(o.asset, c.x, c.z, o.rot, GROUND_FLOOR);
      if (i) this.stamp(i, this.things, 0);
    }
    // Chaque point sous une cime va à l'arbre le plus proche.
    const nearest = new Map<number, number>();
    for (const p of this.city.trees) {
      if (this.volumes.length >= NAME - 1) break;
      const [w, high, d] = ASSETS[p.asset].size, i = this.volumes.length;
      this.volumes.push({ x: p.x, z: p.z, rot: 0, shape: this.shape(p.asset), keep: OPEN, from: 0, tree: true, until: 0, t: 0, near: 0, s: 0, asset: p.asset });
      this.trees.push({ i, r: Math.max(w, d) / 2, low: high * 0.36, high });
      this.fill(p.x - CANOPY, p.z - CANOPY, CANOPY * 2, CANOPY * 2, (o) => {
        const far = Math.hypot(((o % this.w) + 0.5) / LOW_RES - MARGIN - p.x, (Math.floor(o / this.w) + 0.5) / LOW_RES - MARGIN - p.z);
        if (far < CANOPY && far < (nearest.get(o) ?? Infinity)) { nearest.set(o, far); this.things[o] = i; }
      });
    }
  }
  private fill(x: number, z: number, w: number, d: number, put: (o: number) => void): void {
    const x0 = Math.max(0, Math.floor((x + MARGIN) * LOW_RES + 0.01)), x1 = Math.min(this.w, Math.ceil((x + w + MARGIN) * LOW_RES - 0.01));
    const z0 = Math.max(0, Math.floor((z + MARGIN) * LOW_RES + 0.01)), z1 = Math.min(this.d, Math.ceil((z + d + MARGIN) * LOW_RES - 0.01));
    for (let j = z0; j < z1; j++) for (let i = x0; i < x1; i++) put(j * this.w + i);
  }
  /** Marque les points sous le modèle, plus `more` autour. Deux arbres qui se touchent : le plus proche. */
  private stamp(i: number, into: Uint16Array, more: number): void {
    const v = this.volumes[i], { shape: s } = v, reach = Math.hypot(Math.max(-s.x, s.x + s.w / LOW_RES), Math.max(-s.z, s.z + s.d / LOW_RES)) + 1;
    this.fill(v.x - reach, v.z - reach, reach * 2, reach * 2, (o) => {
      const x = ((o % this.w) + 0.5) / LOW_RES - MARGIN, z = (Math.floor(o / this.w) + 0.5) / LOW_RES - MARGIN, was = into[o];
      if (was === i || (was && (into === this.built || Math.hypot(x - this.volumes[was].x, z - this.volumes[was].z) < Math.hypot(x - v.x, z - v.z)))) return;
      for (let b = -more; b <= more; b++) for (let a = -more; a <= more; a++) if (this.top(i, x + a / LOW_RES, z + b / LOW_RES) > 0) { into[o] = i; return; }
    });
  }
  /** Hauteur de ce volume au-dessus d'un point, 0 à côté. */
  private top(i: number, x: number, z: number): number {
    const v = this.volumes[i], { shape: s } = v, dx = x - v.x, dz = z - v.z, c = COS[v.rot], n = SIN[v.rot];
    const u = Math.floor((dx * c - dz * n - s.x) * LOW_RES), w = Math.floor((dx * n + dz * c - s.z) * LOW_RES);
    return u < 0 || w < 0 || u >= s.w || w >= s.d ? 0 : s.top[w * s.w + u];
  }
  private at(list: Uint16Array, x: number, z: number): number {
    const i = Math.floor((x + MARGIN) * LOW_RES), j = Math.floor((z + MARGIN) * LOW_RES);
    return i < 0 || j < 0 || i >= this.w || j >= this.d ? 0 : list[j * this.w + i];
  }
  private send(): void {
    for (let o = 0; o < this.built.length; o++) { const b = this.built[o], t = this.things[o], k = o * 4; this.map4[k] = b & 255; this.map4[k + 1] = b >> 8; this.map4[k + 2] = t & 255; this.map4[k + 3] = t >> 8; }
    this.index.needsUpdate = true;
  }

  /** Toits des bâtiments, à leur vraie place. Dessous, un fond de la même teinte ferme ce qu'aucun toit ne couvre. */
  private tie(): void {
    this.key = this.city.skyline.list.map((b) => b.asset()).join();
    this.send();
    const pos: number[] = [], nor: number[] = [], uv: number[] = [], low: number[] = [], glow: number[] = [];
    this.ranges.clear();
    this.volumes.forEach((v, id) => {
      if (!id || v.tree || v.keep === OPEN) return;
      const roof = this.roof(v.asset), c = COS[v.rot], n = SIN[v.rot], start = pos.length / 3;
      const put = (x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, t: number, level: number, below: number, over: number, lit: number) => {
        pos.push(v.x + x * c + z * n, y, v.z - x * n + z * c); nor.push(nx * c + nz * n, ny, -nx * n + nz * c); uv.push(u, t); low.push(id, level, below, over); glow.push(lit);
      };
      for (let i = 0; i < roof.level.length; i++) {
        const o = i * 3;
        put(roof.pos[o], roof.pos[o + 1], roof.pos[o + 2], roof.nor[o], roof.nor[o + 1], roof.nor[o + 2], roof.uv[i * 2], roof.uv[i * 2 + 1], roof.level[i], roof.level[i], roof.over[i], roof.glow[i]);
      }
      for (const [y, below] of [[v.keep, v.keep + 0.4], [SILL, (v.keep + SILL) / 2]]) {
        const { xs, zs, full, w, d } = planAt(this.lib, v.asset, y), on = (i: number, j: number) => i < w && j < d && full[j * w + i] > 0, used = new Uint8Array(w * d);
        for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) {
          if (!on(i, j) || used[j * w + i]) continue;
          let a = i, b = j;
          while (on(a + 1, j) && !used[j * w + a + 1]) a++;
          const row = (k: number) => { for (let q = i; q <= a; q++) if (!on(q, k) || used[k * w + q]) return false; return true; };
          while (row(b + 1)) b++;
          for (let k = j; k <= b; k++) used.fill(1, k * w + i, k * w + a + 1);
          for (const [x, z] of [[xs[i], zs[j]], [xs[i], zs[b + 1]], [xs[a + 1], zs[b + 1]], [xs[i], zs[j]], [xs[a + 1], zs[b + 1]], [xs[a + 1], zs[j]]]) put(x, v.from - 0.06, z, 0, 1, 0, roof.tint[0], roof.tint[1], v.from, below, 0, 0);
        }
      }
      // Bord : un filet sur le tracé exact des murs coupés, une face dessus et une devant.
      for (const [ax, az, bx, bz, ox, oz] of planAt(this.lib, v.asset, v.keep).edges) {
        const long = Math.hypot(bx - ax, bz - az), ux = ((bx - ax) / long) * EDGE, uz = ((bz - az) / long) * EDGE, y = v.from;
        const p = (end: number, out: number, up: number): [number, number, number] => [(end ? bx + ux : ax - ux) + ox * out, y + up, (end ? bz + uz : az - uz) + oz * out];
        const face = (q: [number, number, number][], nx: number, ny: number, nz: number) => { for (const k of [0, 1, 2, 0, 2, 3]) put(...q[k], nx, ny, nz, roof.tint[0], roof.tint[1], v.from, v.from, 0, 2); };
        face([p(0, -EDGE, 0.05), p(0, EDGE, 0.05), p(1, EDGE, 0.05), p(1, -EDGE, 0.05)], 0, 1, 0);
        face([p(0, EDGE, -0.2), p(0, EDGE, 0.05), p(1, EDGE, 0.05), p(1, EDGE, -0.2)], ox, 0, oz);
      }
      this.ranges.set(id, [start, pos.length / 3]);
    });
    if (this.caps) { this.group.remove(this.caps); this.caps.geometry.dispose(); }
    const g = new BufferGeometry(), count = pos.length / 3;
    for (const [name, list, size] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['aLow', low, 4], ['aGlow', glow, 1]] as const) g.setAttribute(name, new BufferAttribute(new Float32Array(list), size));
    g.setAttribute('aObj', new BufferAttribute(new Float32Array(count).fill(-1), 1));
    g.setIndex(new BufferAttribute(new Uint32Array(count), 1).setUsage(DynamicDrawUsage));
    g.setDrawRange(0, 0);
    this.listed = '';
    this.caps = new Mesh(g, this.capMaterial);
    this.caps.receiveShadow = true;
    this.caps.frustumCulled = false;
    this.caps.visible = false;
    this.caps.layers.enable(REFLECT_LAYER);
    this.group.add(this.caps);
  }
  private list(): void {
    const key = [...this.moving].join(), index = this.caps?.geometry.index;
    if (!index || key === this.listed) return;
    this.listed = key;
    let n = 0;
    for (const id of this.moving) { const r = this.ranges.get(id); if (r) for (let k = r[0]; k < r[1]; k++) index.setX(n++, k); }
    index.clearUpdateRanges();
    index.addUpdateRange(0, n);
    index.needsUpdate = true;
    this.caps!.geometry.setDrawRange(0, n);
  }

  /** L'ombre d'un objet renversé part avec lui ; celle d'un bâtiment abaissé reste. */
  private shade(): void {
    const done = new Set<Material>();
    for (const m of this.city.group.children as Mesh[]) {
      const depth = m.customDepthMaterial as MeshDepthMaterial | undefined;
      if (!depth || done.has(depth)) continue;
      done.add(depth);
      const patch = depth.onBeforeCompile;
      depth.onBeforeCompile = (shader, gl) => {
        patch.call(depth, shader, gl);
        Object.assign(shader.uniforms, { uLowMap: U.uLowMap, uLow: U.uLow, uLowOn: U.uLowOn });
        shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vLow;').replace('#include <project_vertex>', '#include <project_vertex>\nvLow = (modelMatrix * vec4(transformed, 1.)).xz;');
        shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vLow; uniform highp sampler2D uLowMap, uLow; uniform float uLowOn;\n${LOW_GLSL}`)
          .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (uLowOn > 1.5 && lowAt(vLow, false) < -.5) discard;');
      };
      const was = depth.customProgramCacheKey();
      depth.customProgramCacheKey = () => `${was}-low`;
    }
  }

  // --- Objets renversés ------------------------------------------------------------------------

  /** Ôte du décor exactement ces objets, ombre comprise. */
  knock(ids: readonly string[]): void {
    if (ids.length === this.gone.size && ids.every((id) => this.gone.has(id))) return;
    for (const [id, i] of this.gone) if (!ids.includes(id)) { this.gone.delete(id); this.heights[i] = OPEN; }
    for (const id of ids) {
      const o = this.gone.has(id) ? null : this.map.objects.find((q) => q.id === id);
      if (!o || this.volumes.length >= NAME - 1) continue;
      const c = rectCenter(o.rect), i = this.volumes.length;
      this.volumes.push({ x: c.x, z: c.z, rot: o.rot, shape: this.shape(o.asset), keep: OPEN, from: 0, tree: false, until: 0, t: 0, near: 0, s: 0, asset: o.asset });
      this.stamp(i, this.things, 1);
      this.heights[i] = -1;
      this.gone.set(id, i);
    }
    this.cuts.needsUpdate = true;
    this.send();
  }

  // --- Voies ----------------------------------------------------------------------------------

  private readLanes(): void {
    this.lanes.clear(); this.before.clear();
    for (const l of this.map.roads.lanes) {
      for (const n of l.next) { const b = this.before.get(n); if (b) b.push(l.id); else this.before.set(n, [l.id]); }
      let done = 0;
      for (let i = 1; i < l.points.length; i++) {
        const a = l.points[i - 1], b = l.points[i], n = Math.hypot(b.x - a.x, b.z - a.z);
        if (n < 1e-6) continue;
        for (let k = 0; k < n; k += 3) {
          const s = { lane: l.id, at: done + k, x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n, ux: (b.x - a.x) / n, uz: (b.z - a.z) / n };
          const key = Math.floor(s.z / 16) * 4096 + Math.floor(s.x / 16), list = this.lanes.get(key);
          if (list) list.push(s); else this.lanes.set(key, [s]);
        }
        done += n;
      }
    }
  }
  /** Voie la plus proche dans le sens de la course. `way` -1 : à contresens. */
  private laneAt(x: number, z: number, ux: number, uz: number): { lane: number; at: number; way: 1 | -1 } | null {
    let best: { lane: number; at: number; way: 1 | -1 } | null = null, cost = 22;
    const cx = Math.floor(x / 16), cz = Math.floor(z / 16);
    for (let j = cz - 1; j <= cz + 1; j++) for (let i = cx - 1; i <= cx + 1; i++) for (const s of this.lanes.get(j * 4096 + i) ?? []) {
      const dot = s.ux * ux + s.uz * uz, c = Math.hypot(s.x - x, s.z - z) + (1 - Math.abs(dot)) * 14 + (dot < 0 ? 2 : 0);
      if (c < cost) { cost = c; best = { lane: s.lane, at: s.at, way: dot < 0 ? -1 : 1 }; }
    }
    return best;
  }

  /** Volumes entre cette case et la caméra. */
  private hiding(cx: number, cz: number, turn: number): readonly number[] {
    const key = ((cz + 64) * 4096 + cx + 64) * TURNS + turn, known = this.hiders.get(key);
    if (known) return known;
    if (this.fresh-- <= 0) return NONE;
    const yaw = Math.PI / 4 + (turn * 2 * Math.PI) / TURNS, sx = Math.sin(yaw), sz = Math.cos(yaw), out: number[] = [], far = this.high / this.slope;
    for (const [a, b] of [[0.5, 0.5], [0, 0], [1, 0], [0, 1], [1, 1]]) for (let t = 0; t < far; t += 0.5) {
      const x = (cx + a) * TILE + sx * t, z = (cz + b) * TILE + sz * t;
      for (const list of [this.built, this.things]) {
        const i = this.at(list, x, z);
        if (!i || this.volumes[i].keep === OPEN || out.includes(i)) continue;
        const top = this.top(i, x, z);
        if (top > t * this.slope + 0.15 && top > this.volumes[i].keep + WORTH) out.push(i);
      }
    }
    this.hiders.set(key, out);
    return out;
  }

  // --- Couloir ----------------------------------------------------------------------------------

  /** `spots` : autres places à ne pas perdre de vue. `see` : place d'un point du sol à l'écran, de -1 à 1. */
  update(driver: Driver | null, spots: readonly Vec2[], yaw: number, see: (x: number, z: number) => Vec2, dt: number): void {
    if (this.city.skyline.list.map((b) => b.asset()).join() !== this.key) this.rebuild();
    this.clock += dt;
    if (driver && this.clock >= this.next) { this.next = this.clock + EVERY; this.sweep(driver, spots, yaw, see); }
    let changed = false;
    for (const i of this.moving) {
      const v = this.volumes[i], near = !!driver && v.near > this.clock, down = near || (!!driver && v.until > this.clock);
      const t = Math.min(1, Math.max(0, v.t + (down ? dt : -dt) / MOVE)), s = Math.min(1, Math.max(0, v.s + (near ? dt : -dt) / MOVE));
      if (t !== v.t || s !== v.s) {
        v.t = t; v.s = s;
        const ease = (k: number) => k * k * (3 - 2 * k), floor = v.keep + (Math.min(v.keep, SILL) - v.keep) * ease(s), k = ease(t);
        this.heights[i] = v.tree ? LEAVES + k : t <= 0 ? OPEN : v.from + (floor - v.from) * k;
        changed = true;
      }
      if (t <= 0 && !down) this.moving.delete(i);
    }
    if (changed) this.cuts.needsUpdate = true;
    // 2 : un objet manque aussi dans l'ombre.
    U.uLowOn.value = this.gone.size ? 2 : this.moving.size ? 1 : 0;
    this.list();
    if (this.caps) this.caps.visible = this.moving.size > 0;
  }
  private rebuild(): void {
    const ids = [...this.gone.keys()];
    this.gone.clear(); this.moving.clear(); this.hiders.clear();
    this.heights.fill(OPEN);
    this.collect();
    this.tie();
    this.knock(ids);
    this.cuts.needsUpdate = true;
  }

  private sweep(p: Driver, spots: readonly Vec2[], yaw: number, see: (x: number, z: number) => Vec2): void {
    const { map } = this, turn = ((Math.round(((yaw - Math.PI / 4) / (2 * Math.PI)) * TURNS) % TURNS) + TURNS) % TURNS, until = this.clock + HOLD;
    this.fresh = FRESH;
    const clear = (x: number, z: number) => { for (const i of this.hiding(Math.floor(x / TILE), Math.floor(z / TILE), turn)) { this.volumes[i].until = until; this.moving.add(i); } };
    const road = (x: number, z: number) => { const cx = Math.floor(x), cz = Math.floor(z); return cx < 0 || cz < 0 || cx >= map.width || cz >= map.depth || map.ground[cz * map.width + cx] === 'route'; };
    const inView = (x: number, z: number) => { const s = see(x, z); return Math.abs(s.x) < EARLY && Math.abs(s.z) < EARLY; };
    /** Une tranche de rue. Faux : hors de l'image. */
    const slice = (x: number, z: number, ux: number, uz: number): boolean => {
      for (let k = -HALF; k <= HALF; k += TILE) { const a = x + uz * k, b = z - ux * k; if (road(a, b)) clear(a, b); }
      return inView(x, z);
    };
    const speed = Math.hypot(p.vx, p.vz), moving = speed > 1, ux = moving ? p.vx / speed : Math.sin(p.heading), uz = moving ? p.vz / speed : Math.cos(p.heading);

    // La voiture, où qu'elle soit, et les deux secondes qui viennent si elle garde son virage.
    for (let a = 0; a < 8; a++) clear(p.x + Math.cos(a * 0.785) * AROUND, p.z + Math.sin(a * 0.785) * AROUND);
    clear(p.x, p.z);
    const s = Math.sin(p.heading), c = Math.cos(p.heading), vx = Math.sin(yaw), vz = Math.cos(yaw);
    for (const a of [-2, 0, 2]) for (const b of [-0.9, 0, 0.9]) for (let t = 0; t < GROUND_FLOOR / this.slope; t += 0.25) {
      const x = p.x + a * s + b * c + vx * t, z = p.z + a * c - b * s + vz * t, i = this.at(this.built, x, z);
      if (i && this.top(i, x, z) > t * this.slope + 0.1) { this.volumes[i].near = until; this.moving.add(i); }
    }
    for (const curve of [0, 1]) {
      let x = p.x, z = p.z, h = Math.atan2(ux, uz);
      for (let t = 0; t < SOON; t += 0.1) {
        h += p.spin * curve * 0.1 * Math.exp(-t);
        x += Math.sin(h) * speed * 0.1; z += Math.cos(h) * speed * 0.1;
        for (const k of [-1.5, 0, 1.5]) clear(x + Math.cos(h) * k, z - Math.sin(h) * k);
      }
    }
    for (let k = TILE; k <= BEHIND; k += TILE) slice(p.x - ux * k, p.z - uz * k, ux, uz);
    for (const s of spots) clear(s.x, s.z);

    // Les arbres : seulement celui dont le feuillage passe devant la voiture, ou devant l'endroit où elle sera d'ici deux secondes.
    const hidden = (x: number, z: number) => {
      for (const t of this.trees) {
        const v = this.volumes[t.i], dx = v.x - x, dz = v.z - z, along = Math.min(t.high / this.slope, Math.max(t.low / this.slope, dx * vx + dz * vz));
        if (Math.hypot(dx - vx * along, dz - vz * along) < t.r + TREE_SIDE) { v.until = until; this.moving.add(t.i); }
      }
    };
    for (const a of [-1.8, 0, 1.8]) hidden(p.x + a * s, p.z + a * c);
    for (const curve of [0, 1]) {
      let x = p.x, z = p.z, h = Math.atan2(ux, uz);
      for (let t = 0; moving && t < TREE_SOON; t += 0.1) {
        h += p.spin * curve * 0.1 * Math.exp(-t);
        x += Math.sin(h) * speed * 0.1; z += Math.cos(h) * speed * 0.1;
        hidden(x, z);
      }
    }

    // La rue, jusqu'au bord de l'image ; et l'entrée des rues qui la croisent d'ici là.
    const start = this.laneAt(p.x, p.z, ux, uz), { lanes } = map.roads;
    if (!start) return;
    const seen = new Set<number>(), after = (id: number) => (start.way > 0 ? lanes[id].next : this.before.get(id) ?? []);
    const walk = (id: number, from: number, gone: number, budget: number): void => {
      if (seen.has(id) || seen.size > 90) return;
      seen.add(id);
      const l = lanes[id], pts = start.way > 0 ? l.points : [...l.points].reverse();
      let skip = start.way > 0 ? from : from < 0 ? 0 : l.length - from, left = budget, out = 0, dx = ux, dz = uz;
      if (from < 0) skip = 0;
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i], n = Math.hypot(b.x - a.x, b.z - a.z);
        if (n < 1e-6) continue;
        dx = (b.x - a.x) / n; dz = (b.z - a.z) / n;
        for (let k = 0; k < n; k += TILE) {
          if (skip > 0) { skip -= TILE; continue; }
          left -= TILE; gone += TILE;
          if (slice(a.x + dx * k, a.z + dz * k, dx, dz)) out = 0; else out += TILE;
          if (left <= 0 || (out > 8 && gone > speed * SOON)) return;
        }
      }
      // Tout droit : la suite de la rue. Les autres : seulement ce que l'on peut atteindre bientôt.
      const list = after(id).map((q) => { const e = lanes[q].points, a = start.way > 0 ? e[0] : e[e.length - 1], b = start.way > 0 ? e[e.length - 1] : e[0], m = Math.hypot(b.x - a.x, b.z - a.z) || 1; return { q, straight: ((b.x - a.x) * dx + (b.z - a.z) * dz) / m }; })
        .sort((a, b) => b.straight - a.straight);
      list.forEach(({ q, straight }, i) => walk(q, -1, gone, i === 0 && straight > 0.8 ? left : Math.min(left, Math.max(BRANCH, speed * SOON - gone + 14))));
    };
    walk(start.lane, start.at, 0, 260);
  }

  dispose(): void {
    U.uLowOn.value = 0;
    this.caps?.geometry.dispose();
    this.capMaterial.dispose();
    this.index.dispose();
    this.cuts.dispose();
  }
}
