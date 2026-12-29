/** Pluie, éclaboussures, brume, halos et cônes des lampadaires. Tout se passe dans les shaders. */
import {
  AdditiveBlending, ConeGeometry, DoubleSide, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh,
  PlaneGeometry, ShaderMaterial, Vector3, type BufferGeometry, type IUniform,
} from 'three';
import type { MapDef } from '../core/types';
import type { Halo } from './city';
import { overlapsRect as overlaps } from './land';
import { COMMON_GLSL, REFLECT_LAYER, seeded, U } from './shared';

const HEIGHT = 15;
/** Côté de la nappe de brume, centrée sur la caméra : plus que ce qu'elle voit. */
const MIST = 420;
/** Hauteur de la nappe, en mètres. */
export const MIST_Y = 1.15;
/** Couleur de la brume en un point, et sa force. `water` : où commence l'eau du Port, en z. */
export const mistGLSL = (water = 9999): string => /* glsl */ `
vec4 mistAt(vec3 at) {
  vec2 p = at.xz;
  float a = texture2D(uNoise, p * .011 + vec2(uTime * .0045, uTime * .002)).b;
  float b = texture2D(uNoise, p * .027 - vec2(uTime * .006, -uTime * .003)).r;
  float m = smoothstep(.42, .95, a * .65 + b * .45);
  vec3 l = lightAt(p).rgb;
  vec2 z = zoneAt(p);
  vec3 c = fogOf(z) * uMistGain + l * .34;
  // Basse et plus épaisse sur l'eau du Port, légère au Centre-ville.
  m = mix(m, 1., clamp(uMist - 1., 0., 1.) * .55) * uMist * (1. + z.x * (.15 + .5 * smoothstep(-6., 8., p.y - ${water.toFixed(1)})) - z.y * .3);
  return vec4(fogged(c, at), min(m * .34, .8) * (1. - maskAt(p).g));
}`;

function instanced(base: BufferGeometry, count: number, name: string, size: number, fill: (i: number, out: Float32Array) => void): InstancedBufferGeometry {
  const g = new InstancedBufferGeometry();
  g.index = base.index;
  for (const [k, v] of Object.entries(base.attributes)) g.setAttribute(k, v);
  const data = new Float32Array(count * size);
  for (let i = 0; i < count; i++) fill(i, data);
  g.setAttribute(name, new InstancedBufferAttribute(data, size));
  g.instanceCount = count;
  return g;
}

export class Weather {
  readonly group = new Group();
  private rainGeometry: InstancedBufferGeometry;
  private splashGeometry: InstancedBufferGeometry;
  private mist: Mesh;
  private haloMesh: Mesh | null = null;
  private coneMesh: Mesh | null = null;
  private uCenter = { value: new Vector3() };
  private uSize = { value: 40 };
  private uRight = { value: new Vector3() };
  private uUp = { value: new Vector3() };
  private uView = { value: new Vector3() };
  private haloMaterial: ShaderMaterial;
  private coneMaterial: ShaderMaterial;

  constructor(map: MapDef) {
    const rand = seeded(5);
    const seeds = (i: number, out: Float32Array) => { for (let k = 0; k < 4; k++) out[i * 4 + k] = rand(); };
    const local: Record<string, IUniform> = { ...U, uCenter: this.uCenter, uSize: this.uSize, uRight: this.uRight, uUp: this.uUp, uView: this.uView };
    const additive = { transparent: true, depthWrite: false, blending: AdditiveBlending } as const;

    this.rainGeometry = instanced(new PlaneGeometry(1, 1), 2900, 'seed', 4, seeds);
    const rain = new Mesh(this.rainGeometry, new ShaderMaterial({
      uniforms: local, ...additive, side: DoubleSide,
      vertexShader: `${COMMON_GLSL}
      attribute vec4 seed; uniform vec3 uCenter, uRight; uniform float uSize; varying vec3 vC; varying vec2 vQ;
      /** La goutte passe-t-elle, à l'écran, devant l'intérieur ouvert ? Du sol jusqu'en haut des murs du fond. */
      bool dry(vec3 p) {
        for (int i = 0; i < 4; i++) {
          vec2 g = p.xz + uShift * (p.y - min(p.y, float(i) * .85));
          // Dans la cour d'une prison, le masque dit ce qui a un toit.
          if (g.x > uDry.x && g.y > uDry.y && g.x < uDry.z && g.y < uDry.w && maskAt(g).g > .5) return true;
        }
        return false;
      }
      void main() {
        float fall = fract(seed.z - uTime * (1.15 + seed.w * .4));
        vec2 xz = uCenter.xz + (fract(seed.xy - uCenter.xz / uSize) - .5) * uSize;
        float y = fall * ${HEIGHT}.;
        vec3 wind = normalize(vec3(.10, -1., .05));
        float len = .65 + seed.w * .7;
        vec3 p = vec3(xz.x, y, xz.y) + uRight * position.x * max(.012, uPx * .85) - wind * position.y * len;
        p.xz -= wind.xz * y * -1.;
        vec4 m = maskAt(xz); vec4 l = lightAt(xz);
        float h = 1. - smoothstep(3., 13., y);
        vC = (vec3(.11, .15, .22) + l.rgb * h * .55) * (1. - m.g) * min(uRain, 1.25) * .62 * (1. + .25 * uDay);
        vQ = position.xy;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
        vec3 mid = vec3(xz.x + wind.x * y, y, xz.y + wind.z * y), end = wind * len * .5;
        // Sous un pont, rien ne tombe : la goutte s'arrête au tablier.
        if (m.g > .5 || shelter(mid) > .5 || (uDry.z > uDry.x && (dry(mid - end) || dry(mid) || dry(mid + end)))) gl_Position = vec4(2., 2., 2., 1.);
      }`,
      fragmentShader: 'varying vec3 vC; varying vec2 vQ; void main() { gl_FragColor = vec4(vC * (1. - abs(vQ.y) * 2.), 1.); }',
    }));

    const flat = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.splashGeometry = instanced(flat, 1100, 'seed', 4, seeds);
    const splash = new Mesh(this.splashGeometry, new ShaderMaterial({
      uniforms: local, ...additive,
      vertexShader: `${COMMON_GLSL}
      attribute vec4 seed; uniform vec3 uCenter; uniform float uSize; varying vec3 vC; varying vec2 vQ; varying float vT;
      void main() {
        float t = uTime * (2.0 + seed.w) + seed.z * 10.;
        float id = floor(t); vT = fract(t);
        vec2 r = fract(seed.xy + vec2(hash12(vec2(id, seed.x * 91.)), hash12(vec2(seed.y * 57., id))));
        vec2 xz = uCenter.xz + (fract(r - uCenter.xz / uSize) - .5) * uSize;
        vec4 m = maskAt(xz);
        // Sur un pont, elle éclate sur le tablier.
        vec2 deck = bridgeAt(xz); float ground = deck.y > .5 ? deck.x + .1 : .07;
        float s = max(.05 + vT * .24, uPx * 3.);
        vQ = position.xz * 2.;
        vC = (vec3(.10, .13, .19) + lightAt(xz).rgb * .8) * (1. - vT) * uRain;
        gl_Position = projectionMatrix * viewMatrix * vec4(xz.x + position.x * s, ground, xz.y + position.z * s, 1.);
        if (m.g > .5) gl_Position = vec4(2., 2., 2., 1.);
      }`,
      fragmentShader: `varying vec3 vC; varying vec2 vQ; varying float vT;
      void main() { float d = length(vQ); float a = smoothstep(.45, .1, abs(d - .62)) + smoothstep(.35, 0., d) * (1. - vT); gl_FragColor = vec4(vC * a * .75, 1.); }`,
    }));

    const mistPlane = new PlaneGeometry(MIST, MIST).rotateX(-Math.PI / 2);
    const mist = new Mesh(mistPlane, new ShaderMaterial({
      uniforms: local, transparent: true, depthWrite: false,
      vertexShader: 'varying vec3 vW; void main() { vW = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.); }',
      fragmentShader: `${COMMON_GLSL}
      varying vec3 vW;
      ${mistGLSL(Math.min(9999, ...map.water.filter((r) => overlaps(r, map.origin)).map((r) => r.cz)))}
      void main() { gl_FragColor = mistAt(vW); }`,
    }));
    mist.position.y = MIST_Y;
    this.mist = mist;
    mist.renderOrder = 4;
    rain.renderOrder = 8;
    splash.renderOrder = 3;
    for (const m of [rain, splash, mist]) { m.frustumCulled = false; this.group.add(m); }

    this.haloMaterial = new ShaderMaterial({
      uniforms: local, ...additive, depthTest: true,
      // Une source découpée avec son mur s'éteint avec lui. Le jour, les enseignes gardent leur halo, pas les lampadaires.
      vertexShader: `${COMMON_GLSL} attribute vec4 iPos; attribute vec4 iCol; uniform vec3 uRight, uUp, uView; varying vec2 vQ; varying vec3 vC;
      void main() { vQ = position.xy * 2.; vC = iCol.rgb * iCol.a * mix(pow(uGlow.z, 2.5), lampOn(iPos.xz) * (1. - .5 * uDay), step(.2, iCol.a)) * (1. - uCut * opened(iPos.xyz)) * (onOpen(iPos.xz) ? 0. : 1.);
        vec3 p = iPos.xyz + uView * .9 + (uRight * position.x + uUp * position.y) * iPos.w * 2.;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
      fragmentShader: `varying vec2 vQ; varying vec3 vC;
      void main() { float d = length(vQ); float a = pow(max(0., 1. - d), 2.6); gl_FragColor = vec4(vC * a, 1.); }`,
    });
    this.coneMaterial = new ShaderMaterial({
      uniforms: local, ...additive, side: DoubleSide,
      vertexShader: `${COMMON_GLSL} attribute vec4 iPos; attribute vec4 iCol; varying float vH; varying vec3 vC; varying vec3 vN; varying vec3 vP;
      void main() { vH = position.y; vC = iCol.rgb * lampOn(iPos.xz) * (1. - .8 * uDay) * (1. - uCut * opened(iPos.xyz)); vN = normalize(vec3(position.x, 0., position.z) + 1e-5);
        vP = vec3(iPos.x + position.x * 3.3, iPos.y * (position.y), iPos.z + position.z * 3.3);
        gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); }`,
      fragmentShader: `${COMMON_GLSL} uniform vec3 uView; varying float vH; varying vec3 vC; varying vec3 vN; varying vec3 vP;
      void main() { float f = pow(max(1e-4, abs(dot(vN, normalize(vec3(uView.x, 0., uView.z))))), 1.8);
        float n = texture2D(uNoise, vec2(vP.x + vP.z, vP.y - uTime * .25) * .12).r;
        gl_FragColor = vec4(vC * f * pow(max(vH, 0.), 1.6) * .05 * (.6 + .8 * n), 1.); }`,
    });
  }

  setHalos(halos: Halo[]): void {
    for (const m of [this.haloMesh, this.coneMesh]) if (m) { this.group.remove(m); m.geometry.dispose(); }
    const make = (list: Halo[], base: BufferGeometry, material: ShaderMaterial, strength: number): Mesh => {
      const g = instanced(base, list.length, 'iPos', 4, (i, out) => out.set([list[i].x, list[i].y, list[i].z, list[i].size], i * 4));
      const col = new Float32Array(list.length * 4);
      list.forEach((h, i) => col.set([h.r, h.g, h.b, strength * (h.cone || h.lamp ? 0.75 : 0.1)], i * 4));
      g.setAttribute('iCol', new InstancedBufferAttribute(col, 4));
      const mesh = new Mesh(g, material);
      mesh.frustumCulled = false;
      this.group.add(mesh);
      return mesh;
    };
    this.haloMesh = make(halos, new PlaneGeometry(1, 1), this.haloMaterial, 0.6);
    this.haloMesh.layers.enable(REFLECT_LAYER);
    this.haloMesh.renderOrder = 6;
    this.coneMesh = make(halos.filter((h) => h.cone), new ConeGeometry(1, 1, 20, 1, true).translate(0, 0.5, 0), this.coneMaterial, 1);
    this.coneMesh.renderOrder = 5;
  }

  /** `mirror` : la caméra du reflet voit les halos par en dessous. */
  update(center: { x: number; z: number }, view: number, aspect: number, right: Vector3, up: Vector3, dir: Vector3, high: boolean): void {
    this.uCenter.value.set(center.x, 0, center.z);
    this.mist.position.x = center.x; this.mist.position.z = center.z;
    this.uSize.value = view * Math.max(1.5, aspect) * 1.25;
    this.uRight.value.copy(right);
    this.uUp.value.copy(up);
    this.uView.value.copy(dir);
    const rain = Math.min(1.7, U.uRain.value), many = Math.max(1, rain);
    this.rainGeometry.instanceCount = rain < 0.02 ? 0 : (high ? 1700 : 700) * many;
    this.splashGeometry.instanceCount = rain < 0.02 ? 0 : Math.min(1100, (high ? 700 : 250) * many);
  }
  setBasis(right: Vector3, up: Vector3, dir: Vector3): void {
    this.uRight.value.copy(right);
    this.uUp.value.copy(up);
    this.uView.value.copy(dir);
  }
  dispose(): void {
    this.group.traverse((o) => {
      const m = o as Mesh;
      if (m.isMesh) { m.geometry.dispose(); (m.material as ShaderMaterial).dispose(); }
    });
  }
}
