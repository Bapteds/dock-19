/** Traces de pneus : une réserve de segments posés au sol, un seul appel de dessin. L'effacement est fait par la carte graphique. */
import { DoubleSide, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, ShaderMaterial } from 'three';
import { COMMON_GLSL, U } from './shared';

const MOST = 900;
/** Longueur d'un segment et durée d'une trace, en mètres et en secondes. */
const STEP = 0.35, LIFE = 14;
interface Tip { x: number; z: number; a: number; seen: number }

export class Skids {
  readonly mesh: Mesh;
  private geometry = new InstancedBufferGeometry();
  private ends = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(DynamicDrawUsage);
  private ink = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(DynamicDrawUsage);
  private tips = new Map<string, Tip>();
  private next = 0;
  private count = 0;
  private born = -1e3;
  private time = 0;
  private uNow = { value: 0 };

  constructor() {
    const base = new PlaneGeometry(1, 1);
    this.geometry.index = base.index;
    this.geometry.setAttribute('position', base.attributes.position);
    this.geometry.setAttribute('iEnds', this.ends);
    this.geometry.setAttribute('iInk', this.ink);
    this.mesh = new Mesh(this.geometry, new ShaderMaterial({
      uniforms: { ...U, uNow: this.uNow }, transparent: true, depthWrite: false, side: DoubleSide,
      vertexShader: `attribute vec4 iEnds; attribute vec4 iInk; uniform float uNow; varying vec2 vQ; varying float vA; varying vec3 vW;
      void main() { vec2 d = iEnds.zw - iEnds.xy, u = d / max(length(d), 1e-4), p = mix(iEnds.xy - u * .03, iEnds.zw + u * .03, position.y + .5) + vec2(u.y, -u.x) * position.x * iInk.w;
        vQ = position.xy * 2.; vA = mix(iInk.x, iInk.y, position.y + .5) * (1. - smoothstep(${(LIFE * 0.5).toFixed(1)}, ${LIFE.toFixed(1)}, uNow - iInk.z)); vW = vec3(p.x, .062, p.y);
        gl_Position = vA < .004 ? vec4(2., 2., 2., 1.) : projectionMatrix * viewMatrix * vec4(vW, 1.); }`,
      fragmentShader: `${COMMON_GLSL} varying vec2 vQ; varying float vA; varying vec3 vW;
      void main() { float g = texture2D(uNoise, vW.xz * .9).g; gl_FragColor = vec4(vec3(.004, .004, .005), vA * smoothstep(1., .55, abs(vQ.x)) * (.65 + .5 * g) * mix(1., .55, uWet)); }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1.5;
    this.mesh.visible = false;
  }

  /** Une roue qui glisse, à chaque image. `strength` 0 : elle adhère, la trace s'arrête. */
  wheel(key: string, x: number, z: number, width: number, strength: number): void {
    const tip = this.tips.get(key);
    if (strength <= 0.02) { if (tip) this.tips.delete(key); return; }
    if (!tip || Math.hypot(x - tip.x, z - tip.z) > 3) { this.tips.set(key, { x, z, a: 0, seen: this.time }); return; }
    tip.seen = this.time;
    if (Math.hypot(x - tip.x, z - tip.z) < STEP) return;
    const i = this.next;
    this.next = (i + 1) % MOST;
    this.count = Math.max(this.count, i + 1);
    this.ends.setXYZW(i, tip.x, tip.z, x, z);
    this.ink.setXYZW(i, tip.a, strength, this.time, width);
    for (const a of [this.ends, this.ink]) { a.addUpdateRange(i * 4, 4); a.needsUpdate = true; }
    this.born = this.time;
    Object.assign(tip, { x, z, a: strength });
  }
  update(dt: number): void {
    this.time += dt;
    this.uNow.value = this.time;
    this.geometry.instanceCount = this.count;
    this.mesh.visible = this.count > 0 && this.time - this.born < LIFE;
    if (!this.mesh.visible) this.count = this.next = 0;
    for (const [k, t] of this.tips) if (this.time - t.seen > 0.3) this.tips.delete(k);
  }
  clear(): void { this.tips.clear(); this.count = this.next = 0; }
  dispose(): void { this.geometry.dispose(); (this.mesh.material as ShaderMaterial).dispose(); }
}
