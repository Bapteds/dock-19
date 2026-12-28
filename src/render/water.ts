/** Mer, rivière et bassins : une nappe noire à y = -1,2 qui étire le reflet de la ville. */
import { BufferAttribute, BufferGeometry, Color, Mesh, ShaderMaterial, type IUniform } from 'three';
import type { CellRect, MapDef } from '../core/types';
import { LAND_GLSL, type Land } from './land';
import { COMMON_GLSL, MARGIN, U } from './shared';

export const WATER_Y = -1.2;
/** Au-delà de MARGIN, la nappe continue en brume unie jusqu'à cette distance de la carte : plus que ce que voit la caméra. */
const FAR = MARGIN + 60;

/** La carte, plus `by` mètres tout autour. */
export const around = (map: MapDef, by: number): CellRect => ({ cx: map.x0 - by, cz: map.z0 - by, w: map.width + by * 2, d: map.depth + by * 2 });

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

/**
 * La nappe s'arrête au bord dessiné par `land.ts`. Ce qu'on voit entre le sol et l'eau (talus, plage, mur de quai, falaise) est calculé
 * dans le shader : le rayon de la vue descend sous le sol jusqu'à toucher la rive ou l'eau. Aucun maillage, un seul appel.
 */
export function water(map: MapDef, mirror: Record<string, IUniform>, land: Land, wet: CellRect[]): Mesh | null {
  if (!wet.length) return null;
  // Le large passe 2 m sous le bord du sol, plus haut : pas de fente entre les deux.
  const offshore = without(around(map, FAR), [around(map, MARGIN - 2)]);
  const c = (hex: string) => ({ value: new Color(hex) });
  const material = new ShaderMaterial({
    uniforms: { ...U, ...mirror, ...land.uniforms, uDeep: c('#0e2a30'), uShoal: c('#2c4a48'), uSand: c('#8d7c5c'), uMud: c('#453f30'), uTurf: c('#3b4a32'), uStone: c('#5b5f66'), uRock: c('#6d675e') },
    vertexShader: 'varying vec3 vW; void main() { vW = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.); }',
    fragmentShader: `${COMMON_GLSL}${LAND_GLSL}
    uniform sampler2D uMirror; uniform mat4 uMirrorMat; uniform vec2 uMirrorUp, uMirrorRight; uniform float uMirrorOn; uniform vec3 uDeep, uShoal, uSand, uMud, uTurf, uStone, uRock;
    varying vec3 vW;
    float sandAt(vec2 p) { vec4 k = lookAt(p); return smoothstep(.6, .85, k.b) * (1. - smoothstep(.35, .55, k.a)); }
    /** Part de plage alentour, sur une quarantaine de mètres : la teinte passe d'une plage à un quai sans ligne. */
    float broadAt(vec2 p) {
      float s = 0.;
      for (int i = 0; i < 8; i++) { float a = float(i) * 2.4 + .4, r = 5. + float(i) * 2.6; s += sandAt(p + vec2(cos(a), sin(a)) * r); }
      return smoothstep(0., .8, s / 8.);
    }
    void main() {
      vec2 p = vW.xz;
      if (outside(p) > ${MARGIN - 4}.) { gl_FragColor = vec4(fogged(uDeep, vW), 1.); return; }
      // Point du sol où entre le rayon ; à la hauteur y, il est en g - uShift * y.
      vec2 g = p + uShift * vW.y;
      vec4 look = lookAt(g);
      float drop = dropAt(look), wall = smoothstep(.35, .55, look.a), beach = smoothstep(.6, .85, look.b) * (1. - wall), cliff = smoothstep(.4, .2, look.b) * (1. - wall), pond = pondAt(look);
      float d0 = texture2D(uShore, landUv(g)).r, sway = depthAt(g, look) - d0, depth = d0;
      if (d0 < 24.) {
        // Largeur du talus : un mur est droit, une plage descend sur 12 m.
        float wide = mix(mix(mix(mix(3.6, 2.4, pond), 12., beach), 1.6, cliff), .06, wall), hit = -1., y = 0.; vec2 q = g;
        for (int i = 0; i <= 10; i++) {
          y = -drop * float(i) / 10.; q = g - uShift * y;
          depth = texture2D(uShore, landUv(q)).r + sway;
          float jag = cliff * (texture2D(uNoise, vec2(q.x + q.y, y) * .11).r - .5) * 2.6;
          if (y < -(drop + .5) * smoothstep(0., wide, depth + jag) - .001) { hit = float(i); break; }
        }
        if (hit > -.5) {
          float n = texture2D(uNoise, q * .33).g, down = -y / drop;
          vec3 c = mix(uTurf, uMud, max(smoothstep(.1, .6, down + (n - .5) * .5), pond)) * mix(1., mix(1.05, .6, smoothstep(.3, 1., down)), pond);
          c = mix(c, mix(uSand, uSand * .52, smoothstep(.45, .85, down)), beach);
          // Falaise : bancs de roche couchés, pieds mouillés.
          float bed = texture2D(uNoise, vec2((q.x - q.y) * .02, y * .33)).r, crack = texture2D(uNoise, vec2((q.x + q.y) * .21, y * .05)).g;
          c = mix(c, uRock * (.45 + .55 * bed + .45 * (crack - .5)) * mix(1., .5, smoothstep(.75, 1., down)), cliff);
          // Quai : assises de pierre, bord clair, trace d'algue.
          float course = smoothstep(.06, .02, abs(fract(y / .4) - .5) * .4 - .16);
          c = mix(c, uStone * (.62 + .2 * n) * (1. - .2 * course) * mix(1., .55, smoothstep(.5, .8, down)) + .05 * step(down, .12), wall);
          c *= (.8 + .4 * n) * (skyLight(vec3(0., .7, .7), vec3(q.x, y, q.y)) + lightAt(q).rgb * .8 + vec3(1., .94, .84) * uSun * .8);
          gl_FragColor = vec4(fogged(c, vec3(q.x, 0., q.y)), 1.);
          return;
        }
        p = q;
      }
      // Deux houles de sens différents, tordues par de grands remous : aucun carreau de texture ne se lit, de près ni de haut.
      vec4 vast = texture2D(uNoise, p * .0057 + uTime * .0005);
      vec2 bend = p + (vec2(vast.r, vast.a) - .5) * 34., turned = mat2(.788, .616, -.616, .788) * bend;
      float calm = smoothstep(.05, .17, uPx);
      vec2 a = (texture2D(uNoise, bend * vec2(.071, .127) + vec2(uTime * .008, uTime * .005)).ra + texture2D(uNoise, turned * vec2(.113, .179) - uTime * .006).ar) * .62 - .62;
      vec2 b = (texture2D(uNoise, turned * vec2(.29, .47) - vec2(uTime * .021, -uTime * .013)).ar - .5) * (1. - .75 * calm);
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
      // L'eau garde son bleu-vert sous un ciel gris ou orangé : le reflet terne prend sa teinte, à clarté égale. Néons et coques gardent la leur.
      float top = max(refl.r, max(refl.g, refl.b)), dull = 1. - smoothstep(.45, .8, (top - min(refl.r, min(refl.g, refl.b))) / max(top, .001));
      // Un couchant est vif lui aussi : ce qui a la couleur du ciel est du ciel.
      dull = max(dull, smoothstep(.96, .99, dot(normalize(refl + 1e-5), normalize(uMirrorSky + 1e-5))));
      refl = mix(refl, dot(refl, vec3(.2126, .7152, .0722)) * vec3(.36, 1.14, 1.2), dull * mix(.6, .85, smoothstep(0., .2, uDay)));
      float broad = depth < 27. ? broadAt(p + (vec2(vast.a, vast.r) - .5) * 14.) : 0.;
      float crest = smoothstep(0., .50, w.x + w.y), fine = smoothstep(.16, .34, b.x - a.y);
      // Haut-fond plus clair, puis le large ; grandes traînées de vent.
      vec3 body = mix(uShoal, uDeep, smoothstep(0., mix(6., 26., broad), depth)) * mix(1.12, .62, smoothstep(8., 110., depth)) * (.9 + .2 * vast.r);
      // Bord d'étang : le fond se voit, terre et vase.
      body = mix(body, mix(uMud * .8, uShoal, .35), pond * smoothstep(3.4, .2, depth + (vast.r - .5)) * .75);
      vec3 c = body * (.55 + .30 * crest) * (1. + 3.2 * uDay * uSkyUp.g) + refl * (.34 + .16 * crest);
      c += (l * .12 + vec3(.52, .91, .74) * .004) * fine * smoothstep(.42, .62, vast.b);
      // Écume : une ligne au bord, des vagues qui montent sur la plage et au pied des falaises.
      float open = max(broad, cliff), lace = texture2D(uNoise, p * .45 + uTime * .01).g, roll = sin(depth * .75 + uTime * .7 + texture2D(uNoise, p * .02).r * 9.);
      float foam = smoothstep(.75, .3, depth * .45 + lace) * .6 * (1. - wall) + open * (smoothstep(.6, .98, roll) * smoothstep(15., 1., depth) + .7 * smoothstep(1.6, .2, depth)) * smoothstep(.3, .6, lace);
      c = mix(c, vec3(.5, .56, .58) * (uSkyUp * 1.6 + l * .5 + .02), clamp(foam, 0., 1.) * mix(.8, .15, pond));
      gl_FragColor = vec4(fogged(c, vec3(p.x, vW.y, p.y)), 1.);
    }`,
  });
  const mesh = new Mesh(flat([...wet, ...offshore], WATER_Y, wet[0]), material);
  mesh.matrixAutoUpdate = false;
  return mesh;
}
