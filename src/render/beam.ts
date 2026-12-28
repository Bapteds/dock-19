/**
 * Phare : deux faisceaux opposés qui balaient la nuit, en un seul maillage additif. Aucune lumière dynamique ; le halo de la lanterne passe
 * par `fx.glow`, plus fort quand un faisceau vient vers la caméra.
 */
import { AdditiveBlending, BufferAttribute, BufferGeometry, DoubleSide, Group, type IUniform, Mesh, ShaderMaterial, Vector3 } from 'three';
import { rectCenter } from '../core/query';
import type { MapDef } from '../core/types';
import type { Fx } from './fx';
import { U } from './shared';

/** Phares : hauteur de la lanterne, par modèle, en mètres. */
const LIGHTHOUSES: Partial<Record<string, number>> = { cote_phare: 19.1 };
/** Portée d'un faisceau en mètres, durée d'un tour en secondes. */
const LENGTH = 150, LAP = 18;

export class Beams {
  readonly group = new Group();
  private readonly lamps: { at: Vector3; turn: IUniform<number>; mesh: Mesh }[];

  constructor(map: MapDef, view: IUniform<Vector3>) {
    const g = new BufferGeometry(), pos: number[] = [], index: number[] = [];
    // x : d'un bord à l'autre ; y : de la lanterne au bout ; z : sens du faisceau.
    for (const side of [1, -1]) { const n = pos.length / 3; pos.push(-1, 0, side, 1, 0, side, 1, 1, side, -1, 1, side); index.push(n, n + 1, n + 2, n, n + 2, n + 3); }
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setIndex(index);
    this.lamps = map.buildings.filter((b) => LIGHTHOUSES[b.asset]).map((b, i) => {
      const c = rectCenter(b.rect), at = new Vector3(c.x, LIGHTHOUSES[b.asset]!, c.z), turn = { value: i };
      const mesh = new Mesh(g, new ShaderMaterial({
        transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
        uniforms: { uNoise: U.uNoise, uTime: U.uTime, uLamps: U.uLamps, uView: view, uAt: { value: at }, uTurn: turn },
        vertexShader: `uniform vec3 uView, uAt; uniform float uTurn; varying vec3 vP; varying vec3 vQ;
        void main() { float wide = mix(.8, 11., position.y); vQ = vec3(position.x * wide, position.y, wide); float a = uTurn; vec3 d = vec3(sin(a) * position.z, -.05, cos(a) * position.z);
          vec3 s = normalize(cross(d, uView)); vP = uAt + d * (1.2 + position.y * ${LENGTH}.) + s * vQ.x;
          gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); }`,
        // Un cœur net et des bords doux ; la bruine y passe. La largeur est redivisée ici : deux triangles déforment un trapèze.
        fragmentShader: `uniform sampler2D uNoise; uniform float uTime, uLamps; varying vec3 vP; varying vec3 vQ;
        void main() { float x = abs(vQ.x) / vQ.z, across = pow(max(0., 1. - x), 1.6) + .5 * pow(max(0., 1. - x * 2.4), 2.);
          float dust = .75 + .5 * texture2D(uNoise, vP.xz * .021 + uTime * .012).r;
          gl_FragColor = vec4(vec3(1., .9, .68) * across * pow(1. - vQ.y, 1.35) * smoothstep(0., .02, vQ.y) * dust * uLamps * .42, 1.); }`,
      }));
      mesh.frustumCulled = false;
      mesh.renderOrder = 6;
      this.group.add(mesh);
      return { at, turn, mesh };
    });
  }

  /** `sight` : ce que voit la caméra autour de `target`, en mètres. */
  update(target: { x: number; z: number }, sight: number, fx: Fx, dir: Vector3): void {
    const shift = U.uShift.value, lit = U.uLamps.value;
    for (const { at, turn, mesh } of this.lamps) {
      const far = Math.hypot(at.x + shift.x * at.y - target.x, at.z + shift.y * at.y - target.z);
      mesh.visible = lit > 0.02 && far < sight + LENGTH;
      if (!mesh.visible) continue;
      turn.value = ((U.uTime.value / LAP) * Math.PI * 2) % (Math.PI * 2);
      // Face à nous, dans un sens ou dans l'autre : un éclat bref.
      const facing = Math.abs(Math.sin(turn.value) * dir.x + Math.cos(turn.value) * dir.z) / Math.max(1e-3, Math.hypot(dir.x, dir.z)), flash = facing ** 24;
      fx.glow(at.x, at.y, at.z, 11 + 6 * flash, [1, 0.86, 0.6], lit * (0.36 + 0.24 * flash));
      fx.glow(at.x, at.y, at.z, 3.4 + 2 * flash, [1, 0.95, 0.82], lit * (0.7 + 0.3 * flash));
    }
  }
}
