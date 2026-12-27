/** Bassins du Port : une nappe noire à y = -1,2 qui étire le reflet de la ville. */
import { BufferAttribute, BufferGeometry, Color, Mesh, ShaderMaterial, type IUniform } from 'three';
import type { CellRect, MapDef } from '../core/types';
import { COMMON_GLSL, MARGIN, U } from './shared';

export const WATER_Y = -1.2;
/** Au-delà de MARGIN, la nappe continue en brume unie jusqu'à cette distance de la carte : plus que ce que voit la caméra. */
const FAR = 140;

/** La carte, plus `by` mètres tout autour. */
export const around = (map: MapDef, by: number): CellRect => ({ cx: map.x0 - by, cz: map.z0 - by, w: map.width + by * 2, d: map.depth + by * 2 });

/** Bassins prolongés hors de la carte quand ils en touchent le bord. */
export function basins(map: MapDef): CellRect[] {
  const all = around(map, MARGIN), x1 = map.x0 + map.width, z1 = map.z0 + map.depth;
  return map.water.map(({ cx, cz, w, d }) => {
    const a = cx <= map.x0 ? all.cx : cx, b = cz <= map.z0 ? all.cz : cz;
    return { cx: a, cz: b, w: (cx + w >= x1 ? all.cx + all.w : cx + w) - a, d: (cz + d >= z1 ? all.cz + all.d : cz + d) - b };
  });
}
/** Ce qui reste de `whole` une fois les trous retirés. */
export function without(whole: CellRect, holes: CellRect[]): CellRect[] {
  let rest = [whole];
  for (const h of holes) {
    rest = rest.flatMap((r) => {
      const x0 = Math.max(r.cx, h.cx), x1 = Math.min(r.cx + r.w, h.cx + h.w), z0 = Math.max(r.cz, h.cz), z1 = Math.min(r.cz + r.d, h.cz + h.d);
      if (x0 >= x1 || z0 >= z1) return [r];
      return [
        { cx: r.cx, cz: r.cz, w: r.w, d: z0 - r.cz }, { cx: r.cx, cz: z1, w: r.w, d: r.cz + r.d - z1 },
        { cx: r.cx, cz: z0, w: x0 - r.cx, d: z1 - z0 }, { cx: x1, cz: z0, w: r.cx + r.w - x1, d: z1 - z0 },
      ].filter((p) => p.w > 0 && p.d > 0);
    });
  }
  return rest;
}
/** Rectangles à plat, en un maillage. `uv` de 0 à 1 sur `whole`. */
export function flat(rects: CellRect[], y: number, whole: CellRect): BufferGeometry {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], index: number[] = [];
  for (const r of rects) {
    const n = pos.length / 3;
    for (const [i, j] of [[0, 0], [0, 1], [1, 1], [1, 0]]) {
      const x = r.cx + i * r.w, z = r.cz + j * r.d;
      pos.push(x, y, z); nor.push(0, 1, 0); uv.push((x - whole.cx) / whole.w, 1 - (z - whole.cz) / whole.d);
    }
    index.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setAttribute('aObj', new BufferAttribute(new Float32Array(pos.length / 3), 1));
  g.setIndex(index);
  return g;
}

export function water(map: MapDef, mirror: Record<string, IUniform>): Mesh | null {
  const rects = basins(map);
  if (!rects.length) return null;
  // Le large passe 2 m sous le bord du sol, plus haut : pas de fente entre les deux.
  const offshore = without(around(map, FAR), [around(map, MARGIN - 2)]);
  const material = new ShaderMaterial({
    uniforms: { ...U, ...mirror, uDeep: { value: new Color('#0e2a30') } },
    vertexShader: 'varying vec3 vW; void main() { vW = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.); }',
    fragmentShader: `${COMMON_GLSL}
    uniform sampler2D uMirror; uniform mat4 uMirrorMat; uniform vec2 uMirrorUp, uMirrorRight; uniform float uMirrorOn; uniform vec3 uDeep;
    varying vec3 vW;
    void main() {
      vec2 p = vW.xz;
      if (outside(p) > 44.) { gl_FragColor = vec4(fogged(uDeep, vW), 1.); return; }
      vec2 a = texture2D(uNoise, p * vec2(.11, .19) + vec2(uTime * .010, uTime * .006)).ra - .5;
      vec2 b = texture2D(uNoise, p * vec2(.30, .52) - vec2(uTime * .021, -uTime * .013)).ar - .5;
      vec2 w = a * .8 + b * .55;
      vec3 l = lightAt(p).rgb, refl = vec3(0.);
      if (uMirrorOn > .5) {
        // La caméra du reflet est rangée sous y = 0 : la même projection vaut pour la nappe, plus basse.
        vec2 uv = (uMirrorMat * vec4(vW, 1.)).xy; float jitter = ign(gl_FragCoord.xy), sum = 0.;
        for (int i = 0; i < 6; i++) {
          float k = (float(i) + jitter) / 6., f = 1. - k * .7;
          refl += min(texture2D(uMirror, uv + uMirrorUp * ((k - .35) * 2.2 + w.y * 1.6) + uMirrorRight * w.x * 1.3).rgb, vec3(2.4)) * f; sum += f;
        }
        refl /= sum;
      } else refl = l * .3 + mix(fogOf(zoneAt(p)), uMirrorSky, uDay);
      float crest = smoothstep(0., .50, w.x + w.y), fine = smoothstep(.16, .34, b.x - a.y);
      vec3 c = uDeep * (.55 + .30 * crest) * (1. + 3.2 * uDay * uSkyUp.g) + refl * (.34 + .16 * crest);
      c += (l * .12 + vec3(.52, .91, .74) * .004) * fine;
      gl_FragColor = vec4(fogged(c, vW), 1.);
    }`,
  });
  const mesh = new Mesh(flat([...rects, ...offshore], WATER_Y, rects[0]), material);
  mesh.matrixAutoUpdate = false;
  return mesh;
}
