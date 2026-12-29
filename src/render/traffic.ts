/**
 * Circulation instanciée : tous les véhicules, tous modèles confondus, en un appel de dessin par passe.
 * Roues, phares et feux sont calculés par la carte graphique. La lumière au sol est peinte : aucune lumière dynamique,
 * sauf celles des gyrophares, prises dans la réserve commune de `fx.ts`.
 */
import {
  AdditiveBlending, BackSide, BatchedMesh, BufferAttribute, BufferGeometry, Color, DataTexture, DoubleSide, FloatType, Group, Matrix4,
  MeshLambertMaterial, NearestFilter, PlaneGeometry, RGBAFormat, ShaderMaterial, Vector3, type OrthographicCamera,
} from 'three';
import type { AssetId } from '../core/types';
import { ASSETS } from '../data';
import type { Library, Part } from './assets';
import type { Fx } from './fx';
import { InstanceBuffer } from './instances';
import type { Rgb } from './marks';
import { bodySwatch, nearestSwatch, swatchOf } from './paint';
import { COMMON_GLSL, HOLE_GLSL, patchMaterial, REFLECT_LAYER, U } from './shared';

export interface TrafficVehicle {
  /** Stable d'une image à l'autre : il porte l'angle des roues. */
  id: number;
  model: AssetId;
  x: number; z: number;
  /** Posée sur le plateau d'une dépanneuse : hauteur en mètres. */
  y?: number;
  /** Pente sous les roues, en mètres par mètre vers l'avant : sur la rampe d'un pont. */
  slope?: number;
  /** Pente du faisceau des phares : il reste au-dessus d'une rampe qui se redresse. */
  beam?: number;
  /** Même angle que la simulation : 0 = +Z. */
  heading: number;
  /** m/s, négatif en marche arrière. */
  speed: number;
  /** Angle des roues avant en radians, positif vers la gauche du conducteur (même sens que `heading`). */
  steer?: number;
  /** Absent : déduit du ralentissement. */
  braking?: boolean;
  /** Phares et feux de position. Vrai par défaut. */
  lights?: boolean;
  siren?: boolean;
  /** Portière du conducteur et porte arrière : 0 fermée, 1 ouverte. L'ouverture est animée ici. */
  door?: number; rear?: number;
  /** Liseré de camp, ou blanc au survol. */
  rim?: Rgb;
  /** Épaisseur du liseré, en pixels. */
  ink?: number;
  /** Éclairage propre de la carrosserie, pour la voiture du joueur la nuit. */
  lit?: number;
  /** Taxi avec un client : le toit s'arrête derrière le lanternon, on voit la banquette. */
  open?: boolean;
  /** Brûlée : carrosserie noire, tout est éteint. */
  burnt?: boolean;
  /** Dégâts, de 0 (neuve) à 1 : la carrosserie se couvre de traces noires. */
  wear?: number;
  /** Déjà dessinée par le décor (voiture garée) : seulement son liseré. */
  outlineOnly?: boolean;
  /** Accélération sentie, en m/s² : vers l'avant, puis vers la gauche. La caisse plonge, se cabre et penche. */
  push?: number; side?: number;
  /** Couleur de la carrosserie, `#rrggbb`. Absente : couleur du modèle. */
  tint?: string;
}

const MAX_VEHICLES = 64;
/** Un liseré est une instance de plus. */
const MAX_SLOTS = MAX_VEHICLES + 24;
/** Texels de données par instance. */
const TEXELS = 5;
/** Ouvertures, en radians. */
const DOOR = 1.05, REAR = 1.75;
/** Caisse sur ses ressorts : penchant et plongée au plus, en radians, atteints à `PULL` m/s² ; raideur et amorti. Un peu forcés : on la voit d'en haut. */
const LEAN = 0.105, DIVE = 0.075, PULL = 11, SPRING = 150, DAMP = 13;
const WHITE: Rgb = [1, 0.84, 0.56];
const RED: Rgb = [1, 0.06, 0.03];
const BLUE: Rgb = [0.14, 0.34, 1], AMBER: Rgb = [1, 0.46, 0.05];
/** Gyrophares orange, allumés sans sirène quand elle travaille. */
const AMBER_LAMPS = new Set<AssetId>(['depanneuse']);

interface Wheel { x: number; y: number; z: number; r: number; front: boolean }
interface Shape {
  geometry: number; radius: number; length: number; width: number;
  heads: Vector3[]; tails: Vector3[]; sirens: { at: Vector3; blue: boolean }[];
}
interface State { roll: number; rollPace: number; pitch: number; pitchPace: number; spin: number; steer: number; door: number; rear: number; speed: number; brake: number; seen: number; tint: Color | null; tintKey: string | undefined }

/** Morceaux d'un maillage qui ne se touchent pas : rang du morceau de chaque sommet. */
function islands(part: Part): number[] {
  const ids = new Map<string, number>(), parent: number[] = [], weld: number[] = [];
  for (let i = 0; i < part.pos.length; i += 3) {
    const key = `${Math.round(part.pos[i] * 500)},${Math.round(part.pos[i + 1] * 500)},${Math.round(part.pos[i + 2] * 500)}`;
    let id = ids.get(key);
    if (id === undefined) { id = parent.length; ids.set(key, id); parent.push(id); }
    weld.push(id);
  }
  const root = (i: number): number => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  for (let i = 0; i < part.index.length; i += 3) {
    const a = root(weld[part.index[i]]);
    parent[root(weld[part.index[i + 1]])] = a;
    parent[root(weld[part.index[i + 2]])] = a;
  }
  return weld.map(root);
}

/** Modèle sans nœuds `roue_*` : un pneu est un morceau rond posé au sol, sa jante tient dedans. */
function findWheels(part: Part): { wheels: Wheel[]; of: Int8Array } {
  const island = islands(part);
  const boxes = new Map<number, number[]>();
  island.forEach((id, i) => {
    let b = boxes.get(id);
    if (!b) boxes.set(id, (b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity, 0]));
    for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], part.pos[i * 3 + k]); b[k + 3] = Math.max(b[k + 3], part.pos[i * 3 + k]); }
    b[6]++;
  });
  const wheels: (Wheel & { box: number[] })[] = [];
  for (const b of boxes.values()) {
    const h = b[4] - b[1], d = b[5] - b[2];
    if (b[1] < 0.03 && h > 0.45 && h < 1.3 && Math.abs(h - d) < 0.06 && b[3] - b[0] < 0.5 && b[6] > 40) {
      wheels.push({ x: (b[0] + b[3]) / 2, y: (b[1] + b[4]) / 2, z: (b[2] + b[5]) / 2, r: h / 2, front: b[2] > 0, box: b });
    }
  }
  const owner = new Map<number, number>();
  for (const [id, b] of boxes) {
    const w = wheels.findIndex(({ box }) => b[0] > box[0] - 0.05 && b[3] < box[3] + 0.05 && b[1] >= box[1] && b[4] <= box[4] && b[2] >= box[2] && b[5] <= box[5]);
    if (w >= 0) owner.set(id, w);
  }
  return { wheels, of: Int8Array.from(island, (id) => owner.get(id) ?? -1) };
}

/** Normales moyennées par position : le liseré reste fermé aux arêtes. */
function smooth(pos: number[], nor: number[]): number[] {
  const sums = new Map<string, Vector3>(), keys: string[] = [];
  for (let i = 0; i < pos.length; i += 3) {
    const key = `${Math.round(pos[i] * 200)},${Math.round(pos[i + 1] * 200)},${Math.round(pos[i + 2] * 200)}`;
    keys.push(key);
    const s = sums.get(key) ?? new Vector3();
    s.x += nor[i]; s.y += nor[i + 1]; s.z += nor[i + 2];
    sums.set(key, s);
  }
  for (const s of sums.values()) s.normalize();
  return keys.flatMap((k) => sums.get(k)!.toArray());
}

export class Traffic {
  readonly group = new Group();
  private mesh: BatchedMesh | null = null;
  private shapes = new Map<string, Shape>();
  private states = new Map<number, State>();
  private data = new Float32Array(MAX_SLOTS * TEXELS * 4);
  private texture = new DataTexture(this.data, TEXELS, MAX_SLOTS, RGBAFormat, FloatType);
  private pools: InstanceBuffer;
  private poolMaterial: ShaderMaterial;
  private body: MeshLambertMaterial;
  private mark = 0;
  private shown = 0;

  constructor(private lib: Library) {
    this.texture.minFilter = this.texture.magFilter = NearestFilter;
    this.body = this.bodyMaterial();
    this.poolMaterial = new ShaderMaterial({
      uniforms: U, transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
      vertexShader: `${COMMON_GLSL} attribute vec4 iAt; attribute vec4 iShape; attribute vec3 iCol; varying vec2 vQ; varying vec3 vC, vW; varying float vK;
      void main() { vQ = position.xy * 2.; vC = iCol; vK = iShape.z; float c = cos(iAt.z), s = sin(iAt.z);
        vW = vec3(iAt.x, .068 + iAt.w + iShape.w * position.y * iShape.y, iAt.y) + vec3(c, 0., -s) * position.x * iShape.x + vec3(s, 0., c) * position.y * iShape.y;
        gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.); }`,
      // 0 : faisceaux des phares, 1 : lueur ronde. Le grain du bitume mouillé accroche la lumière.
      fragmentShader: `${COMMON_GLSL} varying vec2 vQ; varying vec3 vC, vW; varying float vK;
      void main() { float a;
        if (vK < .5) { float t = vQ.y * .5 + .5, w = .16 + .62 * t;
          float l = (abs(vQ.x) - .26 * (1. - t * .6)) / max(w, .1);
          a = smoothstep(0., .07, t) * pow(max(0., 1. - t), 1.6) * exp(-l * l * 3.2) * smoothstep(1., .7, abs(vQ.x)); }
        else a = pow(max(0., 1. - length(vQ)), 1.8);
        vec4 n = texture2D(uNoise, vW.xz * .37 + .3); float wet = smoothstep(.5, .62, texture2D(uNoise, vW.xz * .043).b);
        a *= (1. - .9 * uDay) * (.45 + .75 * n.g) * mix(1., .6, wet) * (1. - smoothstep(105., 160., outside(vW.xz)));
        gl_FragColor = vec4(vC * a, 1.); }`,
    });
    this.pools = new InstanceBuffer(new PlaneGeometry(1, 1), this.poolMaterial, MAX_VEHICLES * 4, { iAt: 4, iShape: 4, iCol: 3 });
    this.pools.mesh.renderOrder = 2.5;
    this.group.add(this.pools.mesh);
    this.build((Object.keys(ASSETS) as AssetId[]).filter((id) => ASSETS[id].category === 'vehicule' || id === 'chien'));
  }

  private bodyMaterial(): MeshLambertMaterial {
    const mat = patchMaterial(new MeshLambertMaterial({ map: this.lib.palette, side: DoubleSide, shadowSide: BackSide }), 'prop');
    const patch = mat.onBeforeCompile;
    mat.onBeforeCompile = (shader, gl) => {
      patch.call(mat, shader, gl);
      shader.uniforms.uCars = { value: this.texture };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
          attribute vec4 aWheel; attribute float aPart; attribute vec3 aSmooth; uniform highp sampler2D uCars; varying float vGlow, vBurnt, vLit, vOpen; varying vec3 vRest; varying vec4 vPaint, vInk;
          vec3 roll(vec3 v, float kind, float spin, float steer) {
            // 1 et 2 : roues avant et arrière. 3 : portière, 4 : porte arrière. 5 et 6 : pattes, en opposition.
            if (kind > 2.5 && kind < 4.5) { float c = cos(steer), s = sin(steer); return vec3(v.x * c + v.z * s, v.y, v.z * c - v.x * s); }
            if (kind > 4.5) spin = sin(spin * 1.6) * (kind > 5.5 ? -.55 : .55);
            float c = cos(spin), s = sin(spin); v = vec3(v.x, v.y * c - v.z * s, v.y * s + v.z * c);
            if (kind < 1.5) { c = cos(steer); s = sin(steer); v = vec3(v.x * c + v.z * s, v.y, v.z * c - v.x * s); }
            return v; }
          // Caisse : \`lean.x\` lève le nez, \`lean.y\` penche vers la droite. Autour du bas de caisse ; les roues restent au sol.
          vec3 sway(vec3 v, vec2 lean, float base) { v.y -= base; float c = cos(lean.x), s = sin(lean.x); v = vec3(v.x, v.y * c + v.z * s, v.z * c - v.y * s);
            c = cos(lean.y); s = sin(lean.y); v = vec3(v.x * c - v.y * s, v.y * c + v.x * s, v.z); v.y += base; return v; }`)
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
          int car = int(getIndirectIndex(gl_DrawID)); vec4 k1 = texelFetch(uCars, ivec2(0, car), 0), k2 = texelFetch(uCars, ivec2(1, car), 0), k3 = texelFetch(uCars, ivec2(2, car), 0); vec4 lean3 = texelFetch(uCars, ivec2(4, car), 0); vOpen = lean3.w; vec2 lean = lean3.xy; vLit = lean3.z; float body = aWheel.w > .5 && aWheel.w < 2.5 || aWheel.w > 4.5 ? 0. : 1.;
          vInk = vec4(texelFetch(uCars, ivec2(3, car), 0).rgb, k3.z); vBurnt = k3.w; vRest = position;
          float turn = aWheel.w < 2.5 ? k1.y : aWheel.w < 3.5 ? k3.x : k3.y;
          vec3 puffed = aSmooth;
          if (aWheel.w > .5) { objectNormal = roll(objectNormal, aWheel.w, k1.x, turn); puffed = roll(puffed, aWheel.w, k1.x, turn); }
          if (body > .5) { objectNormal = sway(objectNormal, lean, 0.); puffed = sway(puffed, lean, 0.); }
          vPaint = vec4(k2.rgb, aPart > .5 && aPart < 1.5 ? k2.a : 0.);
          // 2 : phares, 3 : feux arrière, 4 et 5 : gyrophare bleu et rouge, 6 : vitres du bus, lanternon. k1.w : 0 éteint, 1 allumé, 2 et 3 : éclat bleu ou rouge.
          float on = min(k1.w, 1.);
          vGlow = aPart < 1.5 ? -1. : aPart < 2.5 ? .25 + 2.6 * on : aPart < 3.5 ? .3 + .8 * on + 2.8 * k1.z
            : aPart < 4.5 ? (abs(k1.w - 2.) < .5 ? 4. : .35) : aPart < 5.5 ? (abs(k1.w - 3.) < .5 ? 4. : .35) : .22 + 1.05 * on;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          if (aWheel.w > .5) transformed = roll(transformed - aWheel.xyz, aWheel.w, k1.x, turn) + aWheel.xyz;
          if (body > .5) transformed = sway(transformed, lean, .38);
          transformed += puffed * k3.z;`)
        .replace('#include <project_vertex>', '#include <project_vertex>\ngl_Position.z += k3.z > 0. ? .0018 : 0.;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vGlow, vBurnt, vLit, vOpen; varying vec3 vRest; varying vec4 vPaint, vInk;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          // Carrosserie : faces avant. Liseré : faces arrière du même modèle, gonflé.
          if (gl_FrontFacing == (vInk.a > 0.)) discard;
          // Taxi occupé : ni toit ni vitres au-dessus de la banquette, et un creux sombre sous le client.
          if (vOpen > .5 && vRest.z < -.33 && vRest.y > 1.0) discard;
          // Pas de liseré dans le reflet : il bavait sur le bitume mouillé.
          if (vInk.a > 0. && uCut < .5) discard;
          float cutEdge = 0.;
          ${HOLE_GLSL}
          diffuseColor.rgb = mix(mix(diffuseColor.rgb, vPaint.rgb, vPaint.a), vec3(.011, .010, .010), step(.75, vBurnt) * .93);
          if (vOpen > .5 && vRest.y > .86 && vRest.z < -.33 && vRest.z > -1.5 && abs(vRest.x) < .80) diffuseColor.rgb = vec3(.022, .021, .024);
          // Abîmée : vBurnt va de 0 à 0,5. Des traces noires, de plus en plus larges.
          float scar = texture2D(uNoise, vec2(vRest.x + vRest.y * .8, vRest.z + vRest.y * .5) * .21).b, wear = step(vBurnt, .75) * vBurnt * 2.;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.020, .017, .015), smoothstep(.08, .2, wear) * .75 * smoothstep(.68 - .24 * wear, .74 - .24 * wear, scar));`)
        .replace('outgoingLight = fogged(', 'outgoingLight += diffuseColor.rgb * vec3(1., .95, .86) * vLit * (.35 + .65 * max(inverseTransformDirection(normal, viewMatrix).y, 0.));\nif (vGlow >= 0. && vBurnt < .5) outgoingLight = diffuseColor.rgb * vGlow;\noutgoingLight *= 1. - .8 * cutEdge;\nif (vInk.a > 0.) outgoingLight = vInk.rgb;\noutgoingLight = fogged(');
    };
    mat.customProgramCacheKey = () => 'clan-traffic';
    return mat;
  }

  private build(ids: AssetId[]): void {
    const made = ids.map((id) => ({ id, ...this.shape(id) }));
    const sum = (f: (g: BufferGeometry) => number) => made.reduce((n, m) => n + f(m.g), 0);
    const mesh = this.mesh = new BatchedMesh(MAX_SLOTS, sum((g) => g.attributes.position.count), sum((g) => g.index!.count), this.body);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = mesh.sortObjects = false;
    mesh.layers.enable(REFLECT_LAYER);
    for (const { id, g, shape } of made) {
      shape.geometry = mesh.addGeometry(g);
      this.shapes.set(id, shape);
      g.dispose();
    }
    for (let i = 0; i < MAX_SLOTS; i++) mesh.setVisibleAt(mesh.addInstance(0), false);
    this.group.add(mesh);
  }

  /** Fond un modèle en une géométrie : `aPart` dit ce que chaque sommet éclaire, `aWheel` autour de quoi il tourne. */
  private shape(id: AssetId): { g: BufferGeometry; shape: Shape } {
    const model = this.lib.model(id), [width, height, length] = ASSETS[id].size;
    const pos: number[] = [], nor: number[] = [], uv: number[] = [], wheel: number[] = [], part: number[] = [], index: number[] = [];
    const tint = this.lib.colors, lantern = model.nodes.get('neon');
    // Le tri se fait par couleur : rouge = feu arrière, blanc chaud = phare, le reste brille sans changer.
    const lampOf = (s: number, y: number, z: number): number => {
      const [r, g, b] = [tint[s * 3], tint[s * 3 + 1], tint[s * 3 + 2]];
      if (r > 0.6 && g < 0.2 && b < 0.2) return 3;
      return r > 0.8 && g > 0.7 && b > 0.5 && z > 0 && !(lantern && y > height - 0.4) ? 2 : 6;
    };
    const v = new Vector3(), at = (name: string) => { const m = model.nodes.get(name); return m ? new Vector3().setFromMatrixPosition(m) : null; };
    const swatch = swatchOf, paint = bodySwatch(model.parts);
    const gyros = [at('gyro_bleu'), at('gyro_rouge')];
    let radius = 0.33, legs = 0;
    const split = model.parts.some((p) => p.node?.startsWith('roue'));
    for (const p of model.parts) {
      const base = pos.length / 3;
      const found = split || p.neon ? null : findWheels(p);
      const hub = new Vector3().setFromMatrixPosition(p.pivot), own = p.node?.startsWith('roue') ?? false;
      const hinge = p.node === 'portiere' ? 3 : p.node === 'porte_arriere' ? 4 : p.node?.startsWith('pattes') ? (++legs % 2 ? 5 : 6) : 0;
      if (own) radius = Math.max(0.2, hub.y);
      else if (found?.wheels.length) radius = found.wheels[0].r;
      for (let i = 0; i < p.pos.length / 3; i++) {
        v.fromArray(p.pos, i * 3).applyMatrix4(p.pivot).toArray(pos, pos.length);
        let kind = p.neon ? lampOf(swatch(p, i), v.y, v.z) : swatch(p, i) === paint ? 1 : 0;
        if (p.neon && gyros[0] && gyros[1] && v.y > gyros[0].y - 0.2) kind = v.distanceTo(gyros[0]) < v.distanceTo(gyros[1]) ? 4 : 5;
        part.push(kind);
        v.fromArray(p.nor, i * 3).transformDirection(p.pivot).toArray(nor, nor.length);
        uv.push(p.uv[i * 2], p.uv[i * 2 + 1]);
        const w = found && found.of[i] >= 0 ? found.wheels[found.of[i]] : null;
        if (own) wheel.push(hub.x, hub.y, hub.z, hub.z > 0 ? 1 : 2);
        else if (hinge) wheel.push(hub.x, hub.y, hub.z, hinge);
        else if (w) wheel.push(w.x, w.y, w.z, w.front ? 1 : 2);
        else wheel.push(0, 0, 0, 0);
      }
      for (const i of p.index) index.push(base + i);
    }
    const g = new BufferGeometry();
    for (const [name, list, size] of [['position', pos, 3], ['aSmooth', smooth(pos, nor), 3], ['normal', nor, 3], ['uv', uv, 2], ['aWheel', wheel, 4], ['aPart', part, 1], ['aObj', part.map(() => 0), 1]] as const) {
      g.setAttribute(name, new BufferAttribute(new Float32Array(list), size));
    }
    g.setIndex(index);
    g.computeBoundingSphere();
    const heads = [at('phare_g'), at('phare_d')].map((p, i) => p ?? new Vector3((i ? -1 : 1) * width * 0.33, 0.65, length / 2));
    const tails = heads.map((h) => new Vector3(h.x, h.y + 0.1, -length / 2));
    const sirens = gyros.flatMap((p, i) => (p ? [{ at: p, blue: i === 0 }] : []));
    return { g, shape: { geometry: 0, radius, length, width, heads, tails, sirens } };
  }

  update(list: readonly TrafficVehicle[], dt: number, camera: OrthographicCamera, fx: Fx): void {
    const mesh = this.mesh;
    if (!mesh) return;
    this.mark++;
    this.pools.begin();
    const e = camera.matrixWorldInverse.elements;
    const m = new Matrix4(), v = new Vector3(), TILT = new Matrix4();
    let n = 0, cars = 0;
    for (const car of list) {
      const shape = this.shapes.get(car.model) ?? this.shapes.get('voiture_a');
      if (!shape) continue;
      let s = this.states.get(car.id);
      if (!s) this.states.set(car.id, (s = { roll: 0, rollPace: 0, pitch: 0, pitchPace: 0, spin: 0, steer: 0, door: car.door ?? 0, rear: car.rear ?? 0, speed: car.speed, brake: 0, seen: 0, tint: null, tintKey: undefined }));
      s.seen = this.mark;
      if (dt > 0) {
        s.spin = (s.spin + (car.speed * dt) / shape.radius) % (Math.PI * 2);
        s.steer += ((car.steer ?? 0) - s.steer) * (1 - Math.exp(-dt * 10));
        const slowing = car.braking ?? (Math.abs(car.speed) < 0.05 || (Math.abs(car.speed) - Math.abs(s.speed)) / dt < -0.8);
        s.brake += ((slowing ? 1 : 0) - s.brake) * (1 - Math.exp(-dt * 14));
        s.speed = car.speed;
        // Deux ressorts : la caisse part en retard, dépasse à peine, revient. Un choc ne la retourne pas.
        const pull = (a: number | undefined) => Math.max(-1.25, Math.min(1.25, (a ?? 0) / PULL)), h = Math.min(dt, 0.04) / 2;
        for (let k = 0; k < 2; k++) {
          s.rollPace += ((pull(car.side) * LEAN - s.roll) * SPRING - s.rollPace * DAMP) * h; s.roll += s.rollPace * h;
          s.pitchPace += ((pull(car.push) * DIVE - s.pitch) * SPRING - s.pitchPace * DAMP) * h; s.pitch += s.pitchPace * h;
        }
        const swing = 1 - Math.exp(-dt * 7);
        s.door += ((car.door ?? 0) - s.door) * swing;
        s.rear += ((car.rear ?? 0) - s.rear) * swing;
      }
      if (s.tintKey !== car.tint) { s.tintKey = car.tint; s.tint = car.tint ? new Color().fromArray(this.lib.colors, nearestSwatch(this.lib, car.tint) * 3) : null; }
      // Le faisceau porte à 11 m devant : marge en conséquence.
      const cx = e[0] * car.x + e[4] + e[8] * car.z + e[12], cy = e[1] * car.x + e[5] + e[9] * car.z + e[13];
      if (cars >= MAX_VEHICLES || cx < camera.left - 14 || cx > camera.right + 14 || cy < camera.bottom - 14 || cy > camera.top + 14) continue;
      const on = car.lights !== false && !car.burnt;
      let flash = 0;
      if (car.siren && !car.burnt) {
        const cycle = (U.uTime.value * 1.7 + (car.id % 7) * 0.17) % 1;
        const pulse = (t: number) => t < 0.12 || (t > 0.2 && t < 0.34);
        flash = pulse(cycle) ? 2 : pulse((cycle + 0.5) % 1) ? 3 : 0;
      }
      m.makeRotationY(car.heading);
      if (car.slope) m.multiply(TILT.makeRotationX(-Math.atan(car.slope)));
      m.setPosition(car.x, car.y ?? 0, car.z);
      const lift = car.y ?? 0, slope = car.slope ?? 0;
      const rim = car.rim;
      for (const ink of rim ? [0, U.uPx.value * (car.ink ?? 1.1)] : [0]) {
        if ((ink === 0 && car.outlineOnly) || n >= MAX_SLOTS) continue;
        mesh.setMatrixAt(n, m);
        mesh.setGeometryIdAt(n, shape.geometry);
        mesh.setVisibleAt(n, true);
        this.data.set([
          s.spin, s.steer, s.brake, flash || (on ? 1 : 0), s.tint?.r ?? 0, s.tint?.g ?? 0, s.tint?.b ?? 0, s.tint ? 1 : 0,
          -DOOR * s.door, -REAR * s.rear, ink, car.burnt ? 1 : Math.min(1, Math.max(0, car.wear ?? 0)) * 0.5, rim?.[0] ?? 0, rim?.[1] ?? 0, rim?.[2] ?? 0, 0,
          s.pitch, s.roll, car.lit ?? 0, car.open ? 1 : 0,
        ], n * TEXELS * 4);
        n++;
      }
      cars++;
      if (car.outlineOnly || car.model === 'chien') continue;

      const fxz = Math.sin(car.heading), fzz = Math.cos(car.heading);
      // Un phare ne brille que vers qui lui fait face.
      const toward = (fxz * e[2] + fzz * e[10]) * 1.36;
      if (on) {
        const reach = 11, mid = shape.length / 2 - 0.3 + reach / 2;
        this.pools.push(car.x + fxz * mid, car.z + fzz * mid, car.heading, lift + (car.beam ?? 0) * mid, 6.4, reach, 0, car.beam ?? 0, WHITE[0] * 0.3, WHITE[1] * 0.3, WHITE[2] * 0.3);
        for (const h of shape.heads) {
          v.copy(h).applyMatrix4(m);
          const a = (0.12 + 0.88 * Math.max(0, toward)) * (1 - 0.75 * U.uDay.value);
          fx.glow(v.x, v.y, v.z, 0.7, [WHITE[0] * 1.2, WHITE[1] * 1.2, WHITE[2] * 1.2], a);
          fx.glow(v.x, v.y, v.z, 2.6, WHITE, a * 0.2);
        }
      }
      // En plein jour, feux éteints, le freinage se voit quand même.
      const red = car.burnt ? 0 : (on ? 0.25 : 0) + s.brake * (car.lights === false ? (car.braking ? 0.6 : 0) : 0.75);
      if (red > 0.02) {
        const back = shape.length / 2 + 0.5;
        this.pools.push(car.x - fxz * back, car.z - fzz * back, car.heading, lift - slope * back, 4.2, 3.4, 1, slope, RED[0] * 0.24 * red, RED[1] * 0.24 * red, RED[2] * 0.24 * red);
        for (const t of shape.tails) {
          v.copy(t).applyMatrix4(m);
          fx.glow(v.x, v.y, v.z, 0.5 + red * 0.35, [RED[0], RED[1], RED[2]], red * (0.1 + 0.9 * Math.max(0, -toward)));
        }
      }
      if (flash) for (const g of shape.sirens) {
        const lit = flash === (g.blue ? 2 : 3);
        if (!lit) continue;
        const c = AMBER_LAMPS.has(car.model) ? AMBER : g.blue ? BLUE : RED;
        v.copy(g.at).applyMatrix4(m);
        fx.glow(v.x, v.y, v.z, 1.4, [c[0] * 5, c[1] * 5, c[2] * 5], 1);
        fx.glow(v.x, v.y + 0.2, v.z, 9, c, 0.22);
        fx.light({ x: v.x, y: v.y + 0.9, z: v.z, c, power: 9, range: 14 });
        this.pools.push(v.x, v.z, 0, lift, 13, 13, 1, 0, c[0] * 0.4, c[1] * 0.4, c[2] * 0.4);
      }
    }
    for (let i = n; i < this.shown; i++) mesh.setVisibleAt(i, false);
    this.shown = n;
    mesh.visible = n > 0;
    if (n) this.texture.needsUpdate = true;
    this.pools.end();
    if (this.states.size > list.length) for (const [id, s] of this.states) if (s.seen !== this.mark) this.states.delete(id);
  }

  dispose(): void {
    this.mesh?.dispose();
    this.body.dispose();
    this.pools.dispose();
    this.poolMaterial.dispose();
    this.texture.dispose();
  }
}
