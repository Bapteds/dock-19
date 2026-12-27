/**
 * Ce qu'il y a entre les rues et les murs : pelouses, allées, cours dallées, graviers, dalles de béton du Port.
 * Une petite texture dit la matière de chaque demi-mètre, le dessin se fait dans le shader : net à toutes les distances, un seul appel.
 */
import { Color, DataTexture, LinearFilter, MeshLambertMaterial, RGBAFormat, UnsignedByteType, Vector4, type IUniform, type Texture } from 'three';
import { rectCenter } from '../core/query';
import type { MapDef, Vec2 } from '../core/types';
import type { Zones } from './district';
import { ROAD_CORNERS } from '../core/world';
import { MARGIN, patchMaterial, seeded } from './shared';

/** Points par mètre. */
const RES = 2;
/** Trottoir derrière la bordure d'un coin. */
const WALK = 2;
const GRASS = 0, GRAVEL = 1, SLAB = 2, CONCRETE = 3, EARTH = -1;
type Soil = typeof GRASS | typeof GRAVEL | typeof SLAB | typeof CONCRETE | typeof EARTH;

/** Bruit lisse à grandes mailles, pour casser les limites entre deux matières. */
function patches(size: number, seed: number): (x: number, z: number) => number {
  const rand = seeded(seed), N = 64, grid = Float32Array.from({ length: N * N }, rand);
  const g = (i: number, j: number) => grid[(j & 63) * N + (i & 63)];
  return (x, z) => {
    const u = x / size + 100, v = z / size + 100, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, s = a * a * (3 - 2 * a), t = b * b * (3 - 2 * b);
    return (g(i, j) * (1 - s) + g(i + 1, j) * s) * (1 - t) + (g(i, j + 1) * (1 - s) + g(i + 1, j + 1) * s) * t;
  };
}

/** Matière de chaque point du sol nu, d'après le quartier et ce qui est posé dessus. */
export function soilMap(map: MapDef, zones: Zones): DataTexture {
  const W = (map.width + MARGIN * 2) * RES, D = (map.depth + MARGIN * 2) * RES;
  const soil = new Int8Array(W * D).fill(EARTH), wide = patches(9, 5), fine = patches(3.1, 17), lawn = patches(17, 23);
  const cell = (x: number, z: number) => (x < 0 || z < 0 || x >= map.width || z >= map.depth ? -1 : Math.floor(z) * map.width + Math.floor(x));

  // Distance aux murs, en mètres, plafonnée : trottoir de propreté au pied des immeubles.
  const REACH = 4, near = new Uint8Array(map.width * map.depth).fill(REACH);
  for (const b of map.buildings) {
    const { cx, cz, w, d } = b.rect, garden = /^(maison|villa)/.test(b.asset);
    for (let z = Math.max(0, cz - REACH); z < Math.min(map.depth, cz + d + REACH); z++) for (let x = Math.max(0, cx - REACH); x < Math.min(map.width, cx + w + REACH); x++) {
      const gap = Math.max(cx - x, x - cx - w + 1, cz - z, z - cz - d + 1, 0), o = z * map.width + x;
      if (!garden) near[o] = Math.min(near[o], gap);
    }
  }
  for (let j = 0; j < D; j++) for (let i = 0; i < W; i++) {
    const x = (i + 0.5) / RES - MARGIN, z = (j + 0.5) / RES - MARGIN, c = cell(x, z), { port, centre } = zones.at(x, z);
    const wall = c < 0 ? REACH : near[c], g = c < 0 ? 'cour' : map.ground[c], n = wide(x, z), f = fine(x, z);
    let s: Soil;
    if (g === 'quai' || port > 0.5) {
      // Béton partout, sauf des bandes de cailloux et d'herbe folle loin des façades.
      s = CONCRETE;
      if (wall > 2 && n + f * 0.25 > 0.86) s = n > 0.8 ? GRASS : GRAVEL;
      if (c < 0 && lawn(x, z) > 0.5) s = GRAVEL;
    } else if (centre > 0.5) {
      s = wall <= 2 ? SLAB : lawn(x, z) + f * 0.12 > 0.5 ? GRASS : lawn(x, z) > 0.36 ? GRAVEL : SLAB;
      if (c < 0) s = lawn(x, z) > 0.34 ? GRASS : SLAB;
    } else {
      s = wall <= 1 ? SLAB : n + f * 0.3 > 0.98 ? EARTH : GRASS;
    }
    soil[j * W + i] = s;
  }

  const paint = (x0: number, z0: number, x1: number, z1: number, s: Soil, only?: (now: number) => boolean) => {
    for (let j = Math.max(0, Math.round((z0 + MARGIN) * RES)); j < Math.min(D, Math.round((z1 + MARGIN) * RES)); j++) {
      for (let i = Math.max(0, Math.round((x0 + MARGIN) * RES)); i < Math.min(W, Math.round((x1 + MARGIN) * RES)); i++) if (!only || only(soil[j * W + i])) soil[j * W + i] = s;
    }
  };
  const yard = (p: Vec2) => { const c = cell(p.x, p.z); return c >= 0 && (map.ground[c] === 'cour' || map.ground[c] === 'quai') && map.cells[c] !== 'mur'; };
  /** Allée droite depuis `p` jusqu'à la rue. Rien si elle bute sur un mur. */
  const drive = (p: Vec2, dx: number, dz: number, half: number, s: Soil, max: number): boolean => {
    let far = 0;
    while (far < max && yard({ x: p.x + dx * far, z: p.z + dz * far })) far += 0.5;
    const c = cell(p.x + dx * far, p.z + dz * far);
    if (far >= max || c < 0 || (map.ground[c] !== 'trottoir' && map.ground[c] !== 'route')) return false;
    const q = { x: p.x + dx * far, z: p.z + dz * far }, a = half * Math.abs(dz), b = half * Math.abs(dx);
    paint(Math.min(p.x, q.x) - a, Math.min(p.z, q.z) - b, Math.max(p.x, q.x) + a, Math.max(p.z, q.z) + b, s);
    return true;
  };
  // Autour des locaux et de l'épicerie de Banlieue : du gravier, on y décharge.
  for (const b of map.buildings) {
    if (!/^(local_vide|epicerie|relais|bien_)/.test(b.asset) || zones.at(b.rect.cx, b.rect.cz).port > 0.5) continue;
    paint(b.rect.cx - 2, b.rect.cz - 2, b.rect.cx + b.rect.w + 2, b.rect.cz + b.rect.d + 2, GRAVEL, (s) => s === GRASS || s === EARTH);
  }
  for (const p of map.properties) for (const g of p.garageSlots) {
    const dx = Math.sin(g.heading), dz = Math.cos(g.heading), c = cell(g.pos.x, g.pos.z);
    if (c < 0 || map.ground[c] !== 'cour') continue;
    const [a, b] = Math.abs(dx) > 0.7 ? [2.75, 1.5] : [1.5, 2.75];
    paint(g.pos.x - a, g.pos.z - b, g.pos.x + a, g.pos.z + b, GRAVEL);
    if (!drive(g.pos, Math.round(dx), Math.round(dz), 1.5, GRAVEL, 14)) drive(g.pos, -Math.round(dx), -Math.round(dz), 1.5, GRAVEL, 14);
  }
  for (const e of map.entrances) {
    if (e.kind === 'fenetre') continue;
    // `heading` regarde la porte : l'allée part dans l'autre sens.
    const dx = -Math.round(Math.sin(e.heading)), dz = -Math.round(Math.cos(e.heading)), c = cell(e.pos.x, e.pos.z);
    if (c < 0 || map.ground[c] !== 'cour' || Math.abs(dx) + Math.abs(dz) !== 1) continue;
    paint(e.pos.x - 1, e.pos.z - 1, e.pos.x + 1, e.pos.z + 1, SLAB);
    drive(e.pos, dx, dz, 0.75, SLAB, 16);
  }
  // Angles de rue : ce qui reste de cour derrière le trottoir arrondi est planté.
  for (const p of cornerBeds(map)) paint(p.x - 1, p.z - 1, p.x + 1, p.z + 1, GRASS);
  // Pied des arbres.
  for (const o of map.objects) {
    if (!o.asset.startsWith('arbre')) continue;
    const { x, z } = rectCenter(o.rect), r = 1.5;
    paint(x - r, z - r, x + r, z + r, GRASS, (s) => s !== CONCRETE);
  }

  const data = new Uint8Array(W * D * 4);
  soil.forEach((s, o) => { if (s >= 0) data[o * 4 + s] = 255; });
  const tex = new DataTexture(data, W, D, RGBAFormat, UnsignedByteType);
  tex.magFilter = tex.minFilter = LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

const rgb = (hex: string): string => { const c = new Color(hex); return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`; };

const GLSL = /* glsl */ `
/** 1 sur ce qui boit l'eau : ni flaque ni reflet. */
float soft = 0.;
vec3 grassAt(vec2 p) {
  float a = texture2D(uNoise, p * .061).r, b = texture2D(uNoise, p * .9 + .4).g, c = texture2D(uNoise, p * .23).a;
  vec3 g = mix(${rgb('#2f4236')}, ${rgb('#4a5c42')}, smoothstep(.25, .8, a * .6 + c * .4));
  return g * (.74 + .52 * b);
}
/** Écart au joint le plus proche d'un dallage de côté \`s\`, un rang sur deux décalé. */
float jointAt(vec2 p, float s) {
  vec2 q = p / s; q.x += mod(floor(q.y), 2.) * .5;
  vec2 e = (.5 - abs(fract(q) - .5)) * s;
  return smoothstep(max(.03, uPx * 1.2), 0., min(e.x, e.y));
}`;

const BASE = /* glsl */ `
{
  vec2 p = vW.xz;
  vec4 w = texture2D(uSoil, (p - uSoilRect.xy) * uSoilRect.zw);
  float ragged = texture2D(uNoise, p * .31).r - .5, grit = texture2D(uNoise, p * .77 + .2).g, e = max(.06, uPx * 1.5);
  float centre = zoneAt(p).y;
  // Terre battue par défaut.
  vec3 c = mix(${rgb('#3d3a31')}, ${rgb('#4c4a3c')}, texture2D(uNoise, p * .11).r) * (.75 + .5 * grit);
  soft = .75;
  float k = smoothstep(.5 - e, .5 + e, w.g + ragged * .5);
  float speck = hash12(floor(p * 9.));
  c = mix(c, ${rgb('#716e68')} * (.66 + .34 * grit + .22 * (speck - .5) * smoothstep(.06, .02, uPx)), k); soft = mix(soft, .7, k);
  k = smoothstep(.5 - e, .5 + e, w.r + ragged * .5);
  c = mix(c, grassAt(p), k); soft = mix(soft, .94, k);
  // Béton : grandes dalles, reprises plus sombres.
  k = smoothstep(.5 - e, .5 + e, w.a + ragged * .22);
  vec2 slab = floor(p / 4.);
  c = mix(c, mix(${rgb('#5b616c')}, ${rgb('#6e7075')}, hash12(slab)) * (.86 + .1 * step(.8, hash12(slab + 7.)) + .12 * grit) * (1. - .45 * jointAt(p + vec2(0., .01), 4.)), k); soft = mix(soft, .08, k);
  // Dallage : bord net, liseré clair.
  k = smoothstep(.5 - .02, .5 + .02, w.b);
  vec3 stone = mix(${rgb('#6a6c70')}, ${rgb('#877c6a')}, centre * .8) * (.84 + .26 * hash12(floor(p / .8))) * (1. - .4 * jointAt(p, .8));
  stone = mix(stone, ${rgb('#8f9092')}, smoothstep(.2, .1, abs(w.b - .62)) * .55);
  c = mix(c, stone, k); soft = mix(soft, .12, k);
  diffuseColor.rgb = c;
}`;
/** Terre-pleins : même herbe, sans joints de dalles. */
const PLANTED = /* glsl */ `
// Seule la peinture est à cette hauteur : voir \`Y\` dans streets.ts.
paint = step(.0094, vW.y) * step(vW.y, .012);
if (vObj > 2.5) {
  // Pavés : teinte de la palette, grisée, joints sombres. De loin il ne reste que la teinte.
  float near = smoothstep(.12, .03, uPx), stone = hash12(floor(vec2(vW.x / .42 + mod(floor(vW.z / .42), 2.) * .5, vW.z / .42)));
  diffuseColor.rgb = mix(diffuseColor.rgb, ${rgb('#4f525a')}, .5) * mix(.86, .8 + .34 * stone, near) * (1. - .42 * near * jointAt(vW.xz, .42));
  soft = .12;
} else if (vObj > 1.5) { diffuseColor.rgb = grassAt(vW.xz); soft = .94; }`;

/** Remplace un passage du shader commun. S'il a changé, le sol reste juste, seulement plus luisant. */
function swap(source: string, from: string, to: string): string {
  if (!source.includes(from)) console.warn('Sol : passage du shader introuvable', from.slice(0, 40));
  return source.replace(from, to);
}

/** Matière mouillée du sol. Avec `soil`, le sol nu ; sans, les rues peintes avec la palette. */
export function groundMaterial(palette: Texture | null, mirror: Record<string, IUniform>, soil: Texture | null, map: MapDef): MeshLambertMaterial {
  const material = patchMaterial(new MeshLambertMaterial({ map: palette }), 'ground', mirror), patch = material.onBeforeCompile;
  const rect: IUniform = { value: new Vector4(-MARGIN, -MARGIN, 1 / (map.width + MARGIN * 2), 1 / (map.depth + MARGIN * 2)) };
  material.onBeforeCompile = (shader, gl) => {
    patch.call(material, shader, gl);
    let f = shader.fragmentShader;
    f = swap(f, 'void main() {', `${soil ? 'uniform sampler2D uSoil; uniform vec4 uSoilRect;' : ''}\n${GLSL}\nvoid main() {`);
    f = swap(f, '#include <map_fragment>', `#include <map_fragment>\n${soil ? BASE : PLANTED}`);
    f = swap(f, 'if (vObj > .5) {\n    vec2 slab', 'puddle *= 1. - soft;\n  if (vObj > .5 && vObj < 1.5) {\n    vec2 slab');
    f = swap(f, 'outgoingLight += refl * wet * film;', 'outgoingLight += refl * wet * film * (1. - soft);');
    if (!soil) {
      // Au-delà de 1, `vObj` n'est plus « combien c'est dallé » mais une matière.
      f = swap(f, '- vObj * .05', '- min(vObj, 1.) * .05');
      f = swap(f, 'mix(1., .72, vObj)', 'mix(1., .72, min(vObj, 1.))');
    }
    shader.fragmentShader = f;
    if (soil) Object.assign(shader.uniforms, { uSoil: { value: soil }, uSoilRect: rect });
  };
  material.customProgramCacheKey = () => (soil ? 'clan-sol' : 'clan-rue');
  return material;
}

/** Points plantés derrière les trottoirs d'angle : cour libre, à l'écart des objets et des portes. `a` : sens de l'arrondi. */
export function cornerBeds(map: MapDef): (Vec2 & { a: number })[] {
  const out: (Vec2 & { a: number })[] = [];
  for (const { at, u, v, r } of ROAD_CORNERS) {
    const center = { x: at.x + u * r, z: at.z + v * r }, back = r - WALK - 1;
    for (const k of back > 1.5 ? [0.2, 0.5, 0.8] : [0.5]) {
      const t = (k * Math.PI) / 2, reach = Math.max(back, 0), x = center.x - u * Math.cos(t) * reach + (back < 0 ? u * -back : 0), z = center.z - v * Math.sin(t) * reach + (back < 0 ? v * -back : 0);
      const free = [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9], [0, 0]].every(([dx, dz]) => {
        const c = Math.floor(z + dz) * map.width + Math.floor(x + dx);
        return (map.ground[c] === 'cour' || map.ground[c] === 'quai' || map.ground[c] === 'trottoir') && map.cells[c] === 'libre';
      });
      const c = Math.floor(z) * map.width + Math.floor(x);
      if (!free || map.ground[c] === 'trottoir') continue;
      if (map.objects.some((o) => x > o.rect.cx - 1 && x < o.rect.cx + o.rect.w + 1 && z > o.rect.cz - 1 && z < o.rect.cz + o.rect.d + 1)) continue;
      if (map.entrances.some((e) => Math.hypot(e.pos.x - x, e.pos.z - z) < 2.6)) continue;
      out.push({ x, z, a: Math.atan2(-v * Math.cos(t), -u * Math.sin(t)) });
    }
  }
  return out;
}
