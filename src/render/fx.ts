/** Effets de combat : particules, traçantes, douilles, taches, lumières brèves. Réserves fixes. */
import {
  BoxGeometry, Color, CustomBlending, Group, InstancedMesh, Matrix4, MeshLambertMaterial, OneFactor,
  OneMinusSrcAlphaFactor, PlaneGeometry, PointLight, Quaternion, ShaderMaterial, Vector3, type IUniform,
} from 'three';
import type { Vec2 } from '../core/types';
import { InstanceBuffer } from './instances';
import { SHAPE, type Marks, type Rgb } from './marks';
import { patchMaterial, REFLECT_LAYER, U } from './shared';

interface Particle {
  x: number; y: number; z: number; vx: number; vy: number; vz: number;
  life: number; max: number; size: number; grow: number; r: number; g: number; b: number; a: number;
  /** 1 = lumière ajoutée, 0 = matière opaque. */
  add: number; kind: number; gravity: number; drag: number;
}
interface Beam { ax: number; ay: number; az: number; bx: number; by: number; bz: number; life: number; max: number; w: number }
interface Casing { p: Vector3; v: Vector3; q: Quaternion; spin: number; life: number }
interface Decal { level: number; shape: number; x: number; z: number; size: number; goal: number; rot: number; color: Rgb; a: number; seed: number }
interface Flash { x: number; y: number; z: number; c: Rgb; power: number; life: number; max: number; range: number }
export interface LightRequest { x: number; y: number; z: number; c: Rgb; power: number; range: number }

const MAX_PARTICLES = 520;
const CASINGS = 40;
const DECALS = 90;
/** Avec la lune, cela fait six lumières dynamiques. */
const LIGHTS = 5;
/** Panache d'usine : durée d'une bouffée en secondes, montée et dérive en mètres, sens du vent, éclat de nuit et de jour. */
export const PLUME = { count: 26, life: 17, rise: 13, drift: 30, wind: { x: 0.93, z: -0.37 }, dense: 0.62, night: 0.13, day: 0.72 } as const;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

export class Fx {
  readonly group = new Group();
  private particles: Particle[] = [];
  private beams: Beam[] = [];
  private casings: Casing[] = [];
  private decals: Decal[] = [];
  private level = 0;
  private flashes: Flash[] = [];
  private requests: LightRequest[] = [];
  private lights: PointLight[] = [];
  private quads: InstanceBuffer;
  private lines: InstanceBuffer;
  private brass: InstancedMesh;
  private materials: ShaderMaterial[] = [];
  readonly uRight: IUniform<Vector3> = { value: new Vector3() };
  readonly uUp: IUniform<Vector3> = { value: new Vector3() };
  readonly uView: IUniform<Vector3> = { value: new Vector3() };

  constructor() {
    const blend = {
      transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
    } as const;
    const uniforms = { ...U, uRight: this.uRight, uUp: this.uUp, uView: this.uView };
    const sprite = new ShaderMaterial({
      ...blend, uniforms,
      vertexShader: `attribute vec4 iPos; attribute vec4 iCol; attribute vec3 iKind; uniform vec3 uRight, uUp, uView;
      varying vec2 vQ; varying vec4 vC; varying vec3 vK;
      void main() { vQ = position.xy * 2.; vC = iCol; vK = iKind;
        float c = cos(iKind.z), s = sin(iKind.z); vec2 q = mat2(c, s, -s, c) * position.xy;
        gl_Position = projectionMatrix * viewMatrix * vec4(iPos.xyz + uView * max(.25, iPos.w * .62 - .3) + (uRight * q.x + uUp * q.y) * iPos.w, 1.); }`,
      fragmentShader: `uniform sampler2D uNoise; varying vec2 vQ; varying vec4 vC; varying vec3 vK;
      void main() { float d = length(vQ), a;
        if (vK.y < .5) a = pow(max(0., 1. - d), 2.);
        else if (vK.y < 1.5) a = smoothstep(1., .25, d + (texture2D(uNoise, vQ * .16 + vK.z).r - .5) * .9);
        else if (vK.y < 2.5) a = smoothstep(1., .55, d);
        else { float s = abs(vQ.x * vQ.y); a = clamp(pow(max(0., 1. - d), 3.) * 2. + smoothstep(.06, 0., s) * pow(max(0., 1. - d), 1.4), 0., 1.6); }
        a *= vC.a; if (a < .003) discard;
        gl_FragColor = vec4(vC.rgb * a, min(a, 1.) * (1. - vK.x)); }`,
    });
    const streak = new ShaderMaterial({
      ...blend, uniforms,
      vertexShader: `attribute vec3 iA; attribute vec3 iB; attribute vec2 iW; uniform vec3 uView; varying vec2 vQ; varying float vA;
      void main() { vQ = vec2(position.x * 2., position.y + .5); vA = iW.y; vec3 d = iB - iA;
        vec3 s = normalize(cross(d + 1e-4, uView));
        gl_Position = projectionMatrix * viewMatrix * vec4(iA + d * vQ.y + s * position.x * iW.x + uView * .2, 1.); }`,
      fragmentShader: `varying vec2 vQ; varying float vA;
      void main() { float a = pow(max(0., 1. - abs(vQ.x)), 1.5) * pow(max(0., vQ.y), 1.2) * vA; gl_FragColor = vec4(vec3(5., 3.4, 1.5) * a, 0.); }`,
    });
    this.materials.push(sprite, streak);
    this.quads = new InstanceBuffer(new PlaneGeometry(1, 1), sprite, MAX_PARTICLES + 900, { iPos: 4, iCol: 4, iKind: 3 });
    this.lines = new InstanceBuffer(new PlaneGeometry(1, 1), streak, 64, { iA: 3, iB: 3, iW: 2 });
    this.quads.mesh.renderOrder = 7;
    this.quads.mesh.layers.enable(REFLECT_LAYER);
    this.lines.mesh.renderOrder = 7;
    this.lines.mesh.layers.enable(REFLECT_LAYER);
    this.brass = new InstancedMesh(new BoxGeometry(0.03, 0.03, 0.075), patchMaterial(new MeshLambertMaterial({ color: new Color('#e0a84a') }), 'prop'), CASINGS);
    this.brass.count = 0;
    this.brass.frustumCulled = false;
    this.group.add(this.quads.mesh, this.lines.mesh, this.brass);
    for (let i = 0; i < LIGHTS; i++) {
      const l = new PointLight('#fff', 0, 9, 1.4);
      l.layers.enable(REFLECT_LAYER);
      this.lights.push(l);
      this.group.add(l);
    }
  }

  private spawn(p: Partial<Particle> & { x: number; y: number; z: number; life: number; size: number }): void {
    if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
    this.particles.push({ vx: 0, vy: 0, vz: 0, max: p.life, grow: 0, r: 1, g: 1, b: 1, a: 1, add: 1, kind: 0, gravity: 0, drag: 0, ...p });
  }
  light(r: LightRequest): void { this.requests.push(r); }
  /** Lueur valable une image. */
  glow(x: number, y: number, z: number, size: number, c: Rgb, a: number): void {
    this.glows.push([x, y, z, size, c[0], c[1], c[2], a]);
  }
  private glows: number[][] = [];
  private clouds: number[][] = [];
  /** Point plein et brillant, valable une image : lampe d'un feu, téléphone, cigarette. */
  dot(x: number, y: number, z: number, size: number, c: Rgb, a = 1): void {
    this.glows.push([x, y, z, size, c[0], c[1], c[2], a, 2]);
  }
  /** Fumigène : bouffées qui tournent sur place, calculées sans mémoire. À appeler à chaque image, pause comprise. */
  cloud(id: number, x: number, z: number, radius: number, strength: number): void {
    const t = U.uTime.value, count = Math.round(16 + radius * 5);
    for (let i = 0; i < count; i++) {
      const h = (i * 0.618 + id * 0.137) % 1, r = Math.sqrt((i + 0.5) / count) * radius * 0.86;
      const a = i * 2.4 + t * (0.05 + 0.06 * h) * (i % 2 ? 1 : -1), breath = 0.5 + 0.5 * Math.sin(t * (0.35 + h * 0.4) + i);
      const y = 0.5 + h * 1.9 * (1 - 0.5 * (r / radius)) + breath * 0.35, k = 0.24 + 0.09 * h;
      this.clouds.push([x + Math.cos(a) * r, y, z + Math.sin(a) * r, (1.9 + h * 1.5 + breath * 0.3) * (0.5 + 0.5 * strength), k, k * 1.05, k * 1.14, 0.5 * strength, i * 1.7]);
    }
  }
  /**
   * Panache d'usine : bouffées qui montent, s'élargissent et partent au vent, calculées sans mémoire. À chaque image, si elle est en vue.
   * Claire le jour ; la nuit, seulement un peu plus que le ciel.
   */
  plume(id: number, x: number, y: number, z: number): void {
    const t = U.uTime.value / PLUME.life + id * 0.37, k = PLUME.night + (PLUME.day - PLUME.night) * U.uDay.value;
    for (let i = 0; i < PLUME.count; i++) {
      const turn = t + i / PLUME.count, age = turn - Math.floor(turn), seed = (Math.floor(turn) * 0.618 + i * 0.377 + id * 0.21) % 1, sway = Math.sin(seed * 40 + age * 5) * 1.6 * age;
      // La chaleur la porte d'abord, puis le vent la couche.
      const rise = PLUME.rise * (1 - (1 - age) ** 1.7), gone = PLUME.drift * age ** 1.35;
      this.clouds.push([x + PLUME.wind.x * gone - PLUME.wind.z * sway, y + rise, z + PLUME.wind.z * gone + PLUME.wind.x * sway, 3.4 + 12 * age ** 0.8 + seed * 1.8, k, k * 1.01, k * 1.05,
        PLUME.dense * Math.min(1, age * 14) * (1 - age) ** 1.25, seed * 9 + age * 0.7]);
    }
  }
  /** Fumée d'un moteur touché. `dark` : de la vapeur grise à la fumée noire. */
  smoke(x: number, y: number, z: number, dark: number, dt: number): void {
    if (Math.random() > dt * (7 + 12 * dark)) return;
    const k = 0.26 - 0.22 * dark;
    this.spawn({
      x: x + rnd(-0.3, 0.3), y, z: z + rnd(-0.3, 0.3), vx: rnd(0.1, 0.5), vy: rnd(0.9, 1.6), vz: rnd(-0.1, 0.3),
      life: rnd(1.1, 2), size: rnd(0.4, 0.7), grow: 1.1, r: k, g: k, b: k * 1.1, a: 0.24 + 0.24 * dark, add: 0, kind: 1,
    });
  }
  /** Éclats de vitre. */
  glass(x: number, y: number, z: number, count: number): void {
    for (let i = 0; i < count; i++) {
      this.spawn({ x, y, z, vx: rnd(-2.4, 2.4), vy: rnd(0.8, 3.2), vz: rnd(-2.4, 2.4), life: rnd(0.5, 1), size: rnd(0.05, 0.11), r: 0.75, g: 1.05, b: 1.25, a: 0.9, kind: 2, gravity: 9 });
    }
  }
  /** Gerbe d'eau sous des roues qui glissent. */
  spray(x: number, z: number, count: number): void {
    for (let i = 0; i < count; i++) {
      this.spawn({ x: x + rnd(-0.8, 0.8), y: 0.15, z: z + rnd(-0.8, 0.8), vx: rnd(-1.4, 1.4), vy: rnd(0.5, 1.8), vz: rnd(-1.4, 1.4), life: rnd(0.3, 0.7), size: 0.3, grow: 1.4, r: 0.3, g: 0.34, b: 0.4, a: 0.22, add: 0, kind: 1, drag: 2 });
    }
  }
  /** Gomme qui brûle sous une roue qui glisse, ou eau chassée sur sol mouillé. `drift` : vitesse de la roue au sol. À chaque image. */
  tyre(x: number, z: number, strength: number, wet: number, drift: Vec2, dt: number): void {
    if (Math.random() > dt * (16 + 26 * strength)) return;
    const k = 0.42 - 0.2 * wet, a = (0.2 + 0.2 * strength) * (1 - 0.45 * wet);
    this.spawn({
      x: x + rnd(-0.15, 0.15), y: 0.16, z: z + rnd(-0.15, 0.15), vx: drift.x * 0.22 + rnd(-0.5, 0.5), vy: rnd(0.35, 0.9 + wet), vz: drift.z * 0.22 + rnd(-0.5, 0.5),
      life: rnd(0.5, 1.1) * (1 - 0.35 * wet), size: rnd(0.4, 0.65), grow: 1.7 * (0.6 + 0.6 * strength), r: k, g: k * 1.02, b: k * 1.07, a, add: 0, kind: 1, drag: 1.6,
    });
  }
  /** Voiture qui explose : boule de feu, débris, colonne noire. */
  blast(x: number, z: number, radius: number): void {
    this.explode(x, z, radius);
    this.glass(x, 1, z, 26);
    this.spawn({ x, y: 1.2, z, life: 0.16, size: radius * 1.7, r: 4, g: 2.4, b: 1 });
    for (let i = 0; i < 26; i++) {
      const a = rnd(0, 6.28), v = rnd(0.5, 3.5);
      this.spawn({ x, y: rnd(0.5, 1.6), z, vx: Math.cos(a) * v, vy: rnd(2, 5), vz: Math.sin(a) * v, life: rnd(0.45, 1), size: rnd(0.8, 1.7), grow: 1, r: 3, g: 0.95, b: 0.16, a: 0.6, drag: 2, kind: 1 });
    }
    for (let i = 0; i < 16; i++) {
      const a = rnd(0, 6.28), v = rnd(4, 9);
      this.spawn({ x, y: 0.8, z, vx: Math.cos(a) * v, vy: rnd(3, 7), vz: Math.sin(a) * v, life: rnd(0.8, 1.4), size: rnd(0.12, 0.28), r: 0.03, g: 0.03, b: 0.03, add: 0, kind: 2, gravity: 11 });
      this.spawn({ x: x + rnd(-1, 1), y: rnd(1, 2.5), z: z + rnd(-1, 1), vx: rnd(-0.4, 0.8), vy: rnd(1, 2.4), vz: rnd(-0.4, 0.6), life: rnd(1.6, 3), size: rnd(1, 1.8), grow: 1.2, r: 0.045, g: 0.045, b: 0.05, a: 0.5, add: 0, kind: 1, drag: 0.4 });
    }
    this.flashes.push({ x, y: 2.5, z, c: [1, 0.55, 0.22], power: 60, life: 0.45, max: 0.45, range: 24 });
  }

  /** `own` : tir du joueur, un peu plus vif que les autres. */
  muzzle(p: Vector3, dir: Vector3, big: boolean, own = false): void {
    const s = (big ? 1.5 : 1) * (own ? 1.22 : 1);
    this.spawn({ x: p.x + dir.x * 0.15, y: p.y, z: p.z + dir.z * 0.15, life: 0.06, size: 1.25 * s, r: 5, g: 3.4, b: 1.5, kind: 3 });
    this.spawn({ x: p.x + dir.x * 0.4, y: p.y, z: p.z + dir.z * 0.4, life: 0.05, size: 0.6 * s, r: 4, g: 2.2, b: 0.8 });
    for (let i = 0; i < 3 * s; i++) {
      this.spawn({
        x: p.x + dir.x * 0.2, y: p.y, z: p.z + dir.z * 0.2, vx: dir.x * rnd(0.6, 2.4), vy: rnd(0.2, 0.7), vz: dir.z * rnd(0.6, 2.4),
        life: rnd(0.4, 0.9), size: 0.22, grow: 0.8, r: 0.32, g: 0.34, b: 0.4, a: 0.28, add: 0, kind: 1, drag: 2.5,
      });
    }
    this.flashes.push({ x: p.x, y: p.y + 0.3, z: p.z, c: [1, 0.72, 0.38], power: (big ? 9 : 5.5) * (own ? 1.5 : 1), life: 0.09, max: 0.09, range: own ? 12 : 10 });
  }
  /** Éclat bref là où la balle du joueur arrive. */
  impact(x: number, y: number, z: number, body: boolean): void {
    this.spawn({ x, y, z, life: 0.09, size: body ? 0.8 : 1.05, r: 4.4, g: body ? 2.6 : 3.3, b: body ? 1.7 : 1.6, kind: 3 });
    if (!body) this.flashes.push({ x, y: y + 0.2, z, c: [1, 0.75, 0.42], power: 2.6, life: 0.07, max: 0.07, range: 6 });
  }
  /** Coup encaissé par le personnage : un éclat rouge sur lui, plus petit que celui d'un tir. */
  hurt(x: number, y: number, z: number, power: number): void {
    this.spawn({ x, y, z, life: 0.16, size: 0.75 + 0.45 * power, r: 3.4, g: 0.22, b: 0.12, a: 0.85, kind: 3 });
    this.spawn({ x, y, z, life: 0.22, size: 1.1 + 0.4 * power, r: 1.1, g: 0.05, b: 0.03, a: 0.5 });
  }
  tracer(a: Vector3, b: Vector3, own = false): void {
    if (this.beams.length < 64) this.beams.push({ ax: a.x, ay: a.y, az: a.z, bx: b.x, by: b.y, bz: b.z, life: 0.11, max: 0.11, w: own ? 0.115 : 0.07 });
  }
  casing(p: Vector3, right: Vector3): void {
    if (this.casings.length >= CASINGS) this.casings.shift();
    this.casings.push({
      p: p.clone(), v: new Vector3(right.x * rnd(1, 2) + rnd(-0.3, 0.3), rnd(1.6, 2.6), right.z * rnd(1, 2) + rnd(-0.3, 0.3)),
      q: new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), rnd(0, 6)), spin: rnd(10, 25), life: 6,
    });
  }
  sparks(x: number, y: number, z: number, dx: number, dz: number, count: number): void {
    for (let i = 0; i < count; i++) {
      this.spawn({
        x, y, z, vx: -dx * rnd(0.5, 3) + rnd(-1.6, 1.6), vy: rnd(0.6, 3.6), vz: -dz * rnd(0.5, 3) + rnd(-1.6, 1.6),
        life: rnd(0.15, 0.4), size: 0.08, r: 4, g: 2.6, b: 1, gravity: 9, kind: 2,
      });
    }
    this.spawn({ x, y, z, life: 0.07, size: 0.55, r: 3, g: 2.2, b: 1.2 });
  }
  dust(x: number, y: number, z: number, count: number): void {
    for (let i = 0; i < count; i++) {
      this.spawn({ x, y, z, vx: rnd(-0.7, 0.7), vy: rnd(0.1, 0.9), vz: rnd(-0.7, 0.7), life: rnd(0.35, 0.8), size: 0.2, grow: 0.9, r: 0.26, g: 0.27, b: 0.3, a: 0.4, add: 0, kind: 1, drag: 2 });
    }
  }
  blood(x: number, y: number, z: number, dx: number, dz: number, count: number): void {
    for (let i = 0; i < count; i++) {
      this.spawn({
        x, y, z, vx: dx * rnd(0.4, 2.6) + rnd(-0.6, 0.6), vy: rnd(0.2, 1.8), vz: dz * rnd(0.4, 2.6) + rnd(-0.6, 0.6),
        life: rnd(0.25, 0.5), size: rnd(0.06, 0.13), r: 0.30, g: 0.015, b: 0.02, a: 0.9, add: 0, kind: 2, gravity: 8,
      });
    }
  }
  heal(x: number, z: number): void {
    for (let i = 0; i < 8; i++) {
      this.spawn({ x: x + rnd(-0.4, 0.4), y: rnd(0.2, 1), z: z + rnd(-0.4, 0.4), vy: rnd(0.5, 1.1), life: rnd(0.6, 1.1), size: 0.12, r: 0.3, g: 2.2, b: 0.8 });
    }
  }
  explode(x: number, z: number, radius: number): void {
    for (let i = 0; i < 34; i++) {
      const a = rnd(0, 6.28), v = rnd(0.5, radius * 1.8);
      this.spawn({ x, y: 0.2, z, vx: Math.cos(a) * v, vy: rnd(1, 4), vz: Math.sin(a) * v, life: rnd(0.3, 0.75), size: rnd(0.4, 0.9), r: 3.6, g: 1.3, b: 0.25, a: 0.7, drag: 2.5, gravity: 2 });
    }
    this.sparks(x, 0.3, z, 0, 0, 14);
    this.flashes.push({ x, y: 1.2, z, c: [1, 0.5, 0.18], power: 24, life: 0.3, max: 0.3, range: 14 });
    this.decal(SHAPE.scorch, x, z, radius * 1.9, [0.012, 0.011, 0.012], 0.85);
  }
  /** Un foyer entretenu : à appeler à chaque image. */
  fire(x: number, z: number, radius: number, strength: number, dt: number, y = 0): void {
    const count = Math.min(9, dt * 95 * radius * strength + Math.random());
    for (let i = 1; i <= count; i++) {
      const a = rnd(0, 6.28), d = Math.sqrt(Math.random()) * radius * 0.92, inner = 1 - d / radius;
      this.spawn({ x: x + Math.cos(a) * d, y: y + 0.1, z: z + Math.sin(a) * d, vy: rnd(0.9, 1.9) + inner, life: rnd(0.3, 0.65) + inner * 0.25, size: rnd(0.7, 1.35), grow: -1, r: 1.7, g: 0.42, b: 0.05, a: 0.42, kind: 1 });
    }
    if (Math.random() < dt * 9) this.spawn({ x: x + rnd(-1, 1) * radius * 0.5, y: 1.2, z: z + rnd(-1, 1) * radius * 0.5, vx: 0.3, vy: rnd(0.9, 1.5), life: 1.6, size: 0.6, grow: 1, r: 0.05, g: 0.05, b: 0.06, a: 0.35, add: 0, kind: 1 });
    this.light({ x, y: y + 1.1, z, c: [1, 0.45, 0.13], power: (8 + Math.sin(U.uTime.value * 23) * 2.5 + Math.sin(U.uTime.value * 37) * 2) * strength, range: radius * 5 });
    this.glow(x, y + 0.7, z, radius * 4, [1, 0.38, 0.08], 0.16 * strength);
  }
  trail(p: Vector3): void {
    this.spawn({ x: p.x, y: p.y, z: p.z, life: 0.28, size: 0.32, grow: -0.6, vy: 0.4, r: 3, g: 1.2, b: 0.2, a: 0.8 });
  }
  decal(shape: number, x: number, z: number, size: number, color: Rgb, a: number, grow = false): void {
    if (this.decals.length >= DECALS) this.decals.shift();
    this.decals.push({ level: this.level, shape, x, z, size: grow ? size * 0.25 : size, goal: size, rot: rnd(0, 6.28), color, a, seed: Math.random() });
  }
  /** Étage montré, 0 dans la rue. Une tache reste où elle est tombée ; ce qui volait encore n'y suit pas. */
  setLevel(level: number): void {
    if (level === this.level) return;
    this.level = level;
    this.casings = []; this.particles = []; this.beams = [];
  }
  clear(): void {
    this.decals = [];
    this.casings = [];
    this.particles = [];
    this.beams = [];
  }

  update(dt: number, marks: Marks, focus: { x: number; z: number }): void {
    this.quads.begin();
    this.lines.begin();
    let kept = 0;
    for (const p of this.particles) {
      p.life -= dt;
      if (p.life <= 0) continue;
      this.particles[kept++] = p;
      p.vy -= p.gravity * dt;
      const k = Math.exp(-p.drag * dt);
      p.vx *= k; p.vz *= k;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y < 0.03) { p.y = 0.03; p.vy *= -0.3; p.vx *= 0.5; p.vz *= 0.5; }
      p.size = Math.max(0.01, p.size + p.grow * dt);
      const t = p.life / p.max;
      this.quads.push(p.x, p.y, p.z, p.size, p.r, p.g, p.b, p.a * Math.min(1, t * 1.6), p.add, p.kind, p.kind === 3 ? p.x * 7 : p.max * 9);
    }
    this.particles.length = kept;
    for (const c of this.clouds) this.quads.push(c[0], c[1], c[2], c[3], c[4], c[5], c[6], c[7], 0, 1, c[8]);
    this.clouds.length = 0;
    for (const g of this.glows) this.quads.push(g[0], g[1], g[2], g[3], g[4], g[5], g[6], g[7], 1, g[8] ?? 0, 0);
    this.glows.length = 0;

    this.beams = this.beams.filter((b) => (b.life -= dt) > 0);
    for (const b of this.beams) {
      // La queue rattrape la tête : on lit la direction du tir.
      const t = 1 - b.life / b.max, s = Math.min(0.9, t);
      this.lines.push(b.ax + (b.bx - b.ax) * s, b.ay + (b.by - b.ay) * s, b.az + (b.bz - b.az) * s, b.bx, b.by, b.bz, Math.max(b.w, U.uPx.value * 3), 1 - t * 0.7);
    }
    this.quads.end();
    this.lines.end();

    this.casings = this.casings.filter((c) => (c.life -= dt) > 0);
    const m = new Matrix4(), one = new Vector3(1, 1, 1), turn = new Quaternion(), axis = new Vector3(1, 0, 0);
    this.casings.forEach((c, i) => {
      if (c.p.y > 0.02 || c.v.y > 0) {
        c.v.y -= 9.8 * dt;
        c.p.addScaledVector(c.v, dt);
        c.q.multiply(turn.setFromAxisAngle(axis, c.spin * dt));
        if (c.p.y < 0.02) {
          c.p.y = 0.02;
          c.v.set(c.v.x * 0.45, c.v.y < -1 ? -c.v.y * 0.35 : 0, c.v.z * 0.45);
          c.spin *= 0.4;
        }
      }
      this.brass.setMatrixAt(i, m.compose(c.p, c.q, one));
    });
    this.brass.count = this.casings.length;
    this.brass.visible = this.casings.length > 0;
    if (this.casings.length) this.brass.instanceMatrix.needsUpdate = true;

    for (const d of this.decals) {
      if (d.level !== this.level) continue;
      d.size += (d.goal - d.size) * Math.min(1, dt * 0.7);
      marks.add(d.shape, d.x, 0.055, d.z, d.size, d.size, d.rot, d.color, d.a, d.seed);
    }

    for (const f of this.flashes) {
      f.life -= dt;
      if (f.life > 0) this.requests.push({ x: f.x, y: f.y, z: f.z, c: f.c, power: (f.power * f.life) / f.max, range: f.range });
    }
    this.flashes = this.flashes.filter((f) => f.life > 0);
    const score = (r: LightRequest) => r.power / (1 + 0.004 * ((r.x - focus.x) ** 2 + (r.z - focus.z) ** 2));
    this.requests.sort((a, b) => score(b) - score(a));
    this.lights.forEach((l, i) => {
      const r = this.requests[i];
      l.intensity = r ? r.power : 0;
      if (!r) return;
      l.position.set(r.x, r.y, r.z);
      l.color.setRGB(r.c[0], r.c[1], r.c[2]);
      l.distance = r.range;
    });
    this.requests.length = 0;
  }

  dispose(): void {
    this.quads.dispose();
    this.lines.dispose();
    for (const m of this.materials) m.dispose();
    this.brass.geometry.dispose();
    (this.brass.material as MeshLambertMaterial).dispose();
    this.brass.dispose();
  }
}
