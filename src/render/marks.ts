/** Marqueurs au sol et boucliers : un seul maillage instancié, formes tracées dans le shader. */
import { DoubleSide, PlaneGeometry, ShaderMaterial } from 'three';
import { InstanceBuffer } from './instances';
import { COMMON_GLSL, U } from './shared';

export const SHAPE = {
  ring: 0, shadow: 1, dash: 2, cell: 3, target: 4, shield: 5, arc: 6, area: 7, blood: 8, scorch: 9, zone: 10, wedge: 12,
  /** Anneau à quatre crans, anneau pointillé, rectangle arrondi (`param` = voile intérieur). */
  notched: 11, dotted: 13, box: 14,
} as const;

export type Rgb = readonly [number, number, number];
export const TEAM: Rgb = [0.09, 1, 0.26];
export const RIVAL: Rgb = [1, 0.21, 0.015];
export const POLICE: Rgb = [0.05, 0.25, 1];
export const CIVIL: Rgb = [0.5, 0.55, 0.6];
export const GOLD: Rgb = [1, 0.7, 0.22];

export class Marks {
  private buffer: InstanceBuffer;
  private material: ShaderMaterial;
  constructor() {
    this.material = new ShaderMaterial({
      uniforms: U, transparent: true, depthWrite: false, side: DoubleSide,
      vertexShader: `${COMMON_GLSL}
      attribute vec3 iPos; attribute vec3 iSize; attribute vec4 iCol; attribute vec2 iShape;
      varying vec2 vQ; varying vec2 vS; varying vec4 vC; varying vec2 vK;
      void main() {
        vQ = position.xy * 2.; vS = iSize.xy; vC = iCol; vK = iShape;
        float c = cos(iSize.z), s = sin(iSize.z);
        vec3 p;
        if (abs(iShape.x - 5.) < .5) p = iPos + vec3(c, 0., -s) * position.x * iSize.x + vec3(0., 1., 0.) * position.y * iSize.y;
        else p = iPos + vec3(c, 0., -s) * position.x * iSize.x + vec3(s, 0., c) * position.y * iSize.y;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
      }`,
      fragmentShader: `${COMMON_GLSL}
      varying vec2 vQ; varying vec2 vS; varying vec4 vC; varying vec2 vK;
      float line(float d, float w) { return smoothstep(w + uPx, w, abs(d)); }
      void main() {
        int k = int(vK.x + .5);
        vec2 m = vQ * vS * .5;
        float r = vS.x * (k == 11 ? .41 : .5), d = length(m), a = 0., px = max(uPx * 1.1, .02);
        vec3 col = vC.rgb;
        float edge = max(abs(m.x) - vS.x * .5, abs(m.y) - vS.y * .5);
        if (k == 0) a = line(d - (r - px * 2.), px) + smoothstep(r, 0., d) * vK.y;
        else if (k == 1) a = smoothstep(1., .15, length(vQ));
        else if (k == 2) { float u = fract((m.y + vS.y * .5) / .55 - uTime * 1.4); a = smoothstep(.62, .52, u) * smoothstep(1., .5, abs(vQ.x)); }
        else if (k == 3) a = line(edge + px * 1.5, px) + .16;
        else if (k == 4) { float pulse = r * (.62 + .2 * sin(uTime * 6.)); a = line(d - pulse, px * 1.2) + smoothstep(.14, .08, d) + line(d - r * .95, px * .6) * .5; }
        else if (k == 5) {
          vec2 q = vQ; q.y += .1; float w = mix(.86, .0, smoothstep(.1, -1., q.y) * smoothstep(.1, -1., q.y));
          float sd = max(abs(q.x) - w, q.y - .85);
          a = smoothstep(.06, 0., sd) * (vK.y > .5 || q.x < 0. ? .85 : .16) + smoothstep(.10, .02, abs(sd)) * .9;
        }
        else if (k == 6) { float an = fract(atan(m.x, -m.y) / 6.28318 + .5); a = line(d - (r - px * 2.5), px * 2.) * (an < vK.y ? 1. : .16); }
        else if (k == 7) a = line(d - (r - px * 2.), px * 1.4) + smoothstep(r + .01, r, d) * (.10 + .06 * sin(uTime * 5.));
        else if (k == 8 || k == 9) {
          float n = texture2D(uNoise, m * .23 + vK.y).r - .5, n2 = texture2D(uNoise, m * .9 + vK.y).a - .5;
          a = smoothstep(.02, -.16, length(vQ) - .72 + n * .9 + n2 * .3);
          if (k == 8) col *= .35 + .4 * smoothstep(-.1, .3, n);
        }
        else if (k == 10) {
          float stripes = smoothstep(.45, .5, abs(fract((m.x + m.y) * .5 - uTime * .35) - .5) * 1.0 + .02);
          float inner = smoothstep(-2.2, 0., edge);
          a = line(edge + px * 2.5, px * 1.8) + inner * .16 + stripes * inner * .20;
        }
        else if (k == 12) { float t = vQ.y * .5 + .5; a = smoothstep(0., .1, (1. - t) * .9 - abs(vQ.x)) * step(0., t); }
        else if (k == 11) {
          float cut = min(abs(m.x), abs(m.y));
          a = line(d - (r - px * 2.), px * 1.3) * smoothstep(r * .10, r * .16, cut) + smoothstep(r, 0., d) * vK.y;
          a += (1. - smoothstep(r * .07, r * .07 + uPx, cut)) * step(r * .82, d) * step(d, r * 1.22);
        }
        else if (k == 13) a = line(d - (r - px * 2.), px * 1.25) * smoothstep(.30, .36, abs(fract(atan(m.x, m.y) * 1.5915494 ) - .5) + .1) + smoothstep(r, 0., d) * vK.y;
        else if (k == 14) {
          vec2 q = abs(m) - vS * .5 + .45; float sd = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - .45;
          a = line(sd + px * 2., px * 1.3) + step(sd, 0.) * vK.y;
        }
        a = clamp(a, 0., 1.) * vC.a;
        if (a < .004) discard;
        gl_FragColor = vec4(col, a);
      }`,
    });
    this.buffer = new InstanceBuffer(new PlaneGeometry(1, 1), this.material, 1024, { iPos: 3, iSize: 3, iCol: 4, iShape: 2 });
    this.buffer.mesh.renderOrder = 2;
  }
  get mesh() { return this.buffer.mesh; }
  begin(): void { this.buffer.begin(); }
  end(): void { this.buffer.end(); }
  add(shape: number, x: number, y: number, z: number, w: number, h: number, rot: number, c: Rgb, a: number, param = 0): void {
    this.buffer.push(x, y, z, w, h, rot, c[0], c[1], c[2], a, shape, param);
  }
  /** Trait pointillé de a vers b, animé dans le sens de la marche. */
  path(ax: number, az: number, bx: number, bz: number, width: number, c: Rgb, a: number): void {
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 0.05) return;
    this.add(SHAPE.dash, (ax + bx) / 2, 0.08, (az + bz) / 2, width, len, Math.atan2(bx - ax, bz - az), c, a);
  }
  dispose(): void { this.buffer.dispose(); this.material.dispose(); }
}
