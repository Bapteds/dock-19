/** Marqueurs au sol et boucliers : un seul maillage instancié, formes tracées dans le shader. */
import { DoubleSide, PlaneGeometry, ShaderMaterial } from 'three';
import { InstanceBuffer } from './instances';
import { COMMON_GLSL, U } from './shared';

export const SHAPE = {
  ring: 0, shadow: 1, dash: 2, cell: 3, target: 4, shield: 5, arc: 6, area: 7, blood: 8, scorch: 9, zone: 10, wedge: 12,
  /** Anneau à quatre crans, anneau pointillé, rectangle arrondi (`param` = voile intérieur). */
  notched: 11, dotted: 13, box: 14,
  /** Visée : réticule (`param` 1 = tir impossible), croix d'un obstacle, trait (`param` 1 = pointillé), butée, arc de mêlée (`param` = demi-angle). */
  reticle: 15, cross: 16, beam: 17, bar: 18, sector: 19,
  /** Vie du personnage (`param` = part qui reste), coup reçu (`param` = demi-angle), ouverture d'une façade : debout, comme le bouclier. */
  gauge: 20, blow: 21, pane: 22,
  /** Pas de porte : seuil côté porte et chevron qui y mène (`param` 1 = vu à travers un mur, en pointillé). */
  doorstep: 23,
  /** Sur une façade, debout : impact de balle, vitre brisée, porte forcée. */
  hole: 24, shatter: 25, gap: 26,
} as const;

export type Rgb = readonly [number, number, number];
export const TEAM: Rgb = [0.09, 1, 0.26];
export const RIVAL: Rgb = [1, 0.21, 0.015];
/** Un civil qui se bat : rouge clair, sans rien de l'orange du gang. */
export const FOE: Rgb = [1, 0.1, 0.13];
export const POLICE: Rgb = [0.05, 0.25, 1];
export const CIVIL: Rgb = [0.5, 0.55, 0.6];
export const GOLD: Rgb = [1, 0.7, 0.22];
/** Le personnage du joueur : ivoire. Aucun camp, aucun quartier et aucun passant n'a ce liseré. */
export const HERO: Rgb = [0.78, 0.73, 0.62];

export class Marks {
  private buffer: InstanceBuffer;
  private material: ShaderMaterial;
  /** `over` : par-dessus la ville et la pluie, pour ce que le joueur ne doit jamais perdre de vue. */
  constructor(over = false) {
    this.material = new ShaderMaterial({
      uniforms: U, transparent: true, depthWrite: false, depthTest: !over, side: DoubleSide,
      vertexShader: `${COMMON_GLSL}
      attribute vec3 iPos; attribute vec3 iSize; attribute vec4 iCol; attribute vec2 iShape;
      varying vec2 vQ; varying vec2 vS; varying vec4 vC; varying vec2 vK;
      void main() {
        vQ = position.xy * 2.; vS = iSize.xy; vC = iCol; vK = iShape;
        float c = cos(iSize.z), s = sin(iSize.z);
        vec3 p;
        if (abs(iShape.x - 5.) < .5 || abs(iShape.x - 22.) < .5 || iShape.x > 23.5) p = iPos + vec3(c, 0., -s) * position.x * iSize.x + vec3(0., 1., 0.) * position.y * iSize.y;
        else p = iPos + vec3(c, 0., -s) * position.x * iSize.x + vec3(s, 0., c) * position.y * iSize.y;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
      }`,
      fragmentShader: `${COMMON_GLSL}
      varying vec2 vQ; varying vec2 vS; varying vec4 vC; varying vec2 vK;
      float line(float d, float w) { return smoothstep(w + uPx, w, abs(d)); }
      void main() {
        int k = int(vK.x + .5);
        vec2 m = vQ * vS * .5;
        float r = vS.x * (k == 11 ? .41 : .5), d = length(m), a = 0., px = max(uPx * .72, .013);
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
        else if (k == 6) { float an = fract(atan(m.x, -m.y) / 6.28318 + .5); a = line(d - (r - px * 2.5), px * 1.7) * (an < vK.y ? 1. : .16); }
        else if (k == 7) a = line(d - (r - px * 2.), px * 1.4) + smoothstep(r + .01, r, d) * (.10 + .06 * sin(uTime * 5.));
        else if (k == 8 || k == 9) {
          float n = texture2D(uNoise, m * .23 + vK.y).r - .5, n2 = texture2D(uNoise, m * .9 + vK.y).a - .5;
          a = smoothstep(.02, -.16, length(vQ) - .72 + n * .9 + n2 * .3);
          if (k == 8) col *= .35 + .4 * smoothstep(-.1, .3, n);
        }
        else if (k == 10) {
          float stripes = smoothstep(.45, .5, abs(fract((m.x + m.y) * .5 - uTime * .35) - .5) * 1.0 + .02);
          float inner = smoothstep(-2.2, 0., edge);
          a = line(edge + px * 2.5, px * 1.2) + inner * .11 + stripes * inner * .10;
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
        else if (k == 15 || k == 16 || k == 18) {
          // Un filet sombre autour du trait : lisible sur un néon comme sur le bitume.
          float w = uPx * .7, sd;
          vec2 q = abs(m);
          if (k == 15) {
            float inner = r * (vK.y > .5 ? .62 : .46);
            vec2 t = q.x < q.y ? q : q.yx;
            sd = max(t.x - w, max(inner - t.y, t.y - r));
            if (vK.y < .5) sd = min(sd, d - uPx * 1.3);
          } else if (k == 16) { vec2 t = vec2(abs(q.x - q.y), q.x + q.y) * .7071; sd = max(t.x - w * 1.3, t.y - r); }
          else sd = max(q.y - w * 1.2, q.x - r);
          a = smoothstep(uPx * 2.1, uPx * .4, sd) * .55;
          float ink = smoothstep(uPx * .6, -uPx * .4, sd);
          col *= ink; a = max(a, ink);
        }
        else if (k == 17) {
          float along = m.y + vS.y * .5;
          a = smoothstep(1., .35, abs(vQ.x)) * (vK.y > .5 ? step(fract(along / (uPx * 12.)), .45) : smoothstep(0., 1.2, along));
        }
        else if (k == 19) {
          float an = abs(atan(m.x, m.y)), side = smoothstep(vK.y + .02, vK.y - .02, an);
          a = side * (line(d - (r - px * 2.), px * 1.4) + smoothstep(r * .15, r, d) * step(d, r) * .15);
          a += smoothstep(px * 1.6, px * .4, abs(an - vK.y) * d) * step(d, r) * smoothstep(r * .3, r, d) * .55;
        }
        else if (k == 20) {
          float an = fract(atan(m.x, -m.y) / 6.28318 + .5), w = max(uPx * 1.5, .038);
          a = line(d - (r - w - uPx), w) * (an < vK.y ? 1. : 0.);
        }
        else if (k == 21) {
          float side = max(0., 1. - abs(atan(m.x, m.y)) / vK.y), w = max(uPx * 3.4, .12) * sqrt(side);
          a = line(d - (r - max(uPx * 4.2, .13)), w) * smoothstep(0., .12, side);
        }
        else if (k == 22) {
          vec2 q = abs(m) - vS * .5 + .06; float sd = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - .06;
          a = line(sd + px * 2., px * 1.2) + step(sd, 0.) * vK.y;
        }
        else if (k == 23) {
          // Un filet sombre autour, comme le réticule : lisible de jour sur un trottoir clair.
          float w = max(uPx * 1.5, .055), y = m.y - vS.y * .5 + .14, x = abs(m.x);
          float sill = max(abs(y) - w, x - vS.x * .5 + .1);
          float chevron = max(abs(y + .34 + x * .7) * .82 - w, x - vS.x * .27);
          float sd = min(sill, chevron);
          float ink = smoothstep(uPx * .6, -uPx * .4, sd);
          a = max(smoothstep(uPx * 2.4, uPx * .4, sd) * .6, ink) * (vK.y > .5 ? step(fract((m.x + m.y) / (uPx * 7.)), .6) : 1.);
          col *= ink;
        }
        else if (k == 24) {
          // Trou noir, éclat clair autour.
          float n = texture2D(uNoise, m * 1.7 + vK.y).r - .5, q = length(vQ) + n * .5;
          a = smoothstep(.8, .55, q) * .8; col = mix(vec3(.30, .29, .27) * (.35 + .65 * uDay), col, smoothstep(.42, .28, q));
        }
        else if (k == 25) {
          // Étoile d'éclats : le noir du trou, des fêlures claires.
          float an = atan(m.x, m.y) + vK.y * 6.283, ray = abs(fract(an * 1.432) - .5) * 2.;
          float star = .42 + .5 * pow(ray, 2.) * (.6 + .4 * hash12(vec2(floor(an * 1.432), 3.)));
          float q = length(vQ);
          a = smoothstep(star + .03, star - .03, q) * .94;
          float crack = smoothstep(.10, .0, abs(ray - 1.)) * smoothstep(1., .5, q) * step(star, q);
          a = max(a, crack * .5); col = mix(col, vec3(.45, .5, .55) * (.3 + .7 * uDay), crack);
        }
        else if (k == 26) a = smoothstep(0., -.03, edge) * .92;
        a = clamp(a, 0., 1.) * vC.a;
        if (a < .004) discard;
        gl_FragColor = vec4(col, a);
      }`,
    });
    this.buffer = new InstanceBuffer(new PlaneGeometry(1, 1), this.material, over ? 32 : 1024, { iPos: 3, iSize: 3, iCol: 4, iShape: 2 });
    this.buffer.mesh.renderOrder = over ? 9 : 2;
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
