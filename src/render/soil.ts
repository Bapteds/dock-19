/**
 * Ce qu'il y a entre les rues et les murs : pelouses, allées, cours dallées, graviers, dalles de béton du Port.
 * Une petite texture dit la matière de chaque demi-mètre, le dessin se fait dans le shader : net à toutes les distances, un seul appel.
 */
import { Color, MeshLambertMaterial, RGBAFormat, UnsignedByteType, type DataTexture, type IUniform, type Texture } from 'three';
import { boundsOf, cellAt, cellIndex, groundAt, inMap, onPlacement, rectCenter, untilt } from '../core/query';
import { CELL_KINDS, GROUND_KINDS, type BuildingPlacement, type GroundKind, type MapDef, type MapObject, type Vec2 } from '../core/types';
import type { Zones } from './district';
import { ROAD_CORNERS } from '../core/world';
import { sendRows, Torus, torusTexture, type Sector } from './sectors';
import { patchMaterial, seeded } from './shared';

/** Points par mètre. */
const RES = 2;
/** Trottoir derrière la bordure d'un coin. */
const WALK = 2;
const GRASS = 0, GRAVEL = 1, SLAB = 2, CONCRETE = 3, EARTH = -1, SAND = -2;
const WALL = CELL_KINDS.indexOf('mur');
type Soil = typeof GRASS | typeof GRAVEL | typeof SLAB | typeof CONCRETE | typeof EARTH | typeof SAND;

/** Bruit lisse à grandes mailles, pour casser les limites entre deux matières. */
function patches(size: number, seed: number): (x: number, z: number) => number {
  const rand = seeded(seed), N = 64, grid = Float32Array.from({ length: N * N }, rand);
  const g = (i: number, j: number) => grid[(j & 63) * N + (i & 63)];
  return (x, z) => {
    const u = x / size + 100, v = z / size + 100, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, s = a * a * (3 - 2 * a), t = b * b * (3 - 2 * b);
    return (g(i, j) * (1 - s) + g(i + 1, j) * s) * (1 - t) + (g(i, j + 1) * (1 - s) + g(i + 1, j + 1) * s) * t;
  };
}

/** Ce qui est posé près d'un morceau : lui et ses huit voisins. */
export interface Around { buildings: readonly BuildingPlacement[]; objects: readonly MapObject[] }

/** Matière de chaque point du sol nu, d'après le quartier et ce qui est posé dessus. Peinte morceau par morceau. */
export class Soils {
  readonly texture: DataTexture;
  private readonly torus: Torus;
  private readonly data: Uint8Array;
  private wide = patches(9, 5);
  private fine = patches(3.1, 17);
  private lawn = patches(17, 23);
  private beds: Bed[];
  constructor(private map: MapDef, private zones: Zones, beds: Bed[]) {
    this.torus = new Torus(map, RES);
    this.data = new Uint8Array(this.torus.size ** 2 * 4);
    this.texture = torusTexture(this.data, this.torus.size, RGBAFormat, UnsignedByteType, true);
    this.beds = beds;
  }

  *load(sector: Sector, around: Around): Generator<void> {
    const { map, zones, wide, fine, lawn } = this, { rect } = sector, W = rect.w * RES, D = rect.d * RES, soil = new Int8Array(W * D).fill(EARTH);
    const cell = (x: number, z: number) => (inMap(map, x, z) ? cellIndex(map, Math.floor(x), Math.floor(z)) : -1);
    const kind = (c: number): GroundKind => (c < 0 ? 'herbe' : GROUND_KINDS[map.ground[c]]);
    // Distance aux murs, en mètres, plafonnée : trottoir de propreté au pied des immeubles.
    const REACH = 4, near = new Uint8Array(rect.w * rect.d).fill(REACH);
    for (const b of around.buildings) {
      if (/^(maison|villa)/.test(b.asset)) continue;
      const o = boundsOf(b), { cx, cz, w, d } = b.rect;
      for (let z = Math.max(rect.cz, Math.floor(o.z0) - REACH); z < Math.min(rect.cz + rect.d, Math.ceil(o.z1) + REACH); z++) for (let x = Math.max(rect.cx, Math.floor(o.x0) - REACH); x < Math.min(rect.cx + rect.w, Math.ceil(o.x1) + REACH); x++) {
        const p = untilt(b, { x: x + 0.5, z: z + 0.5 }), gap = Math.max(0, Math.round(Math.max(cx - p.x, p.x - cx - w, cz - p.z, p.z - cz - d) + 0.5)), i = (z - rect.cz) * rect.w + x - rect.cx;
        if (gap < near[i]) near[i] = gap;
      }
    }
    yield;
    for (let j = 0; j < D; j++) {
      for (let i = 0; i < W; i++) {
        const x = rect.cx + (i + 0.5) / RES, z = rect.cz + (j + 0.5) / RES, c = cell(x, z), { port, centre } = zones.at(x, z);
        const wall = near[(j >> 1) * rect.w + (i >> 1)], g = kind(c), n = wide(x, z), f = fine(x, z);
        let s: Soil;
        if (g === 'herbe') s = n + f * 0.3 > 1.02 ? EARTH : GRASS;
        else if (g === 'terre') s = n + f * 0.4 > 0.92 ? GRAVEL : EARTH;
        else if (g === 'sable') s = SAND;
        else if (g === 'quai' || port > 0.5) {
          // Béton partout, sauf des bandes de cailloux et d'herbe folle loin des façades.
          s = CONCRETE;
          if (wall > 2 && n + f * 0.25 > 0.86) s = n > 0.8 ? GRASS : GRAVEL;
        } else if (centre > 0.5) s = wall <= 2 ? SLAB : lawn(x, z) + f * 0.12 > 0.5 ? GRASS : lawn(x, z) > 0.36 ? GRAVEL : SLAB;
        else s = wall <= 1 ? SLAB : n + f * 0.3 > 0.98 ? EARTH : GRASS;
        soil[j * W + i] = s;
      }
      if (j % 40 === 39) yield;
    }

    /** Rectangle tourné : `at` au milieu, `d` son grand axe, demi-longueur et demi-largeur. */
    const slab = (at: Vec2, d: Vec2, long: number, wide: number, s: Soil, only?: (now: number) => boolean) => {
      const a = Math.abs(d.x) * long + Math.abs(d.z) * wide, b = Math.abs(d.z) * long + Math.abs(d.x) * wide;
      for (let j = Math.max(0, Math.floor((at.z - b - rect.cz) * RES)); j <= Math.min(D - 1, Math.floor((at.z + b - rect.cz) * RES)); j++) {
        for (let i = Math.max(0, Math.floor((at.x - a - rect.cx) * RES)); i <= Math.min(W - 1, Math.floor((at.x + a - rect.cx) * RES)); i++) {
          const x = rect.cx + (i + 0.5) / RES - at.x, z = rect.cz + (j + 0.5) / RES - at.z;
          if (Math.abs(x * d.x + z * d.z) > long || Math.abs(z * d.x - x * d.z) > wide) continue;
          if (!only || only(soil[j * W + i])) soil[j * W + i] = s;
        }
      }
    };
    const close = (p: Vec2, by: number) => p.x > rect.cx - by && p.z > rect.cz - by && p.x < rect.cx + rect.w + by && p.z < rect.cz + rect.d + by;
    const yard = (p: Vec2) => { const c = cell(p.x, p.z), g = kind(c); return c >= 0 && (g === 'cour' || g === 'quai' || g === 'herbe') && map.cells[c] !== WALL; };
    /** Allée droite depuis `p` jusqu'à la rue. Rien si elle bute sur un mur. */
    const drive = (p: Vec2, d: Vec2, half: number, s: Soil, max: number): boolean => {
      let far = 0;
      while (far < max && yard({ x: p.x + d.x * far, z: p.z + d.z * far })) far += 0.5;
      const g = kind(cell(p.x + d.x * far, p.z + d.z * far));
      if (far >= max || (g !== 'trottoir' && g !== 'route')) return false;
      slab({ x: p.x + (d.x * far) / 2, z: p.z + (d.z * far) / 2 }, d, far / 2, half, s);
      return true;
    };
    // Autour des locaux et de l'épicerie de Banlieue : du gravier, on y décharge.
    for (const b of around.buildings) {
      if (!/^(local_vide|epicerie|relais|bien_)/.test(b.asset) || zones.at(b.rect.cx, b.rect.cz).port > 0.5) continue;
      const a = b.angle ?? 0;
      slab(rectCenter(b.rect), { x: Math.cos(a), z: -Math.sin(a) }, b.rect.w / 2 + 2, b.rect.d / 2 + 2, GRAVEL, (s) => s === GRASS || s === EARTH);
    }
    for (const p of map.properties) for (const g of p.garageSlots) {
      const d = { x: Math.sin(g.heading), z: Math.cos(g.heading) };
      if (!close(g.pos, 20) || kind(cell(g.pos.x, g.pos.z)) !== 'cour') continue;
      slab(g.pos, d, 2.75, 1.5, GRAVEL);
      if (!drive(g.pos, d, 1.5, GRAVEL, 14)) drive(g.pos, { x: -d.x, z: -d.z }, 1.5, GRAVEL, 14);
    }
    for (const e of map.entrances) {
      if (e.kind === 'fenetre' || !close(e.pos, 20)) continue;
      // `heading` regarde la porte : l'allée part dans l'autre sens.
      const d = { x: -Math.sin(e.heading), z: -Math.cos(e.heading) }, g = kind(cell(e.pos.x, e.pos.z));
      if (g !== 'cour' && g !== 'herbe') continue;
      slab(e.pos, d, 1, 1, SLAB);
      drive(e.pos, d, 0.75, SLAB, 16);
    }
    // Angles de rue : ce qui reste de cour derrière le trottoir arrondi est planté.
    for (const p of this.beds) if (close(p, 2)) slab(p, { x: 1, z: 0 }, 1, 1, GRASS);
    // Pied des arbres.
    for (const o of around.objects) if (o.asset.startsWith('arbre')) slab(rectCenter(o.rect), { x: 1, z: 0 }, 1.5, 1.5, GRASS, (s) => s !== CONCRETE);

    const { data, torus } = this, box = torus.box(sector);
    for (let j = 0; j < D; j++) for (let i = 0; i < W; i++) {
      const s = soil[j * W + i], o = torus.index(box[0] + i, box[1] + j) * 4;
      data[o] = data[o + 1] = data[o + 2] = data[o + 3] = 0;
      if (s === SAND) data[o] = data[o + 1] = 255; else if (s >= 0) data[o + s] = 255;
    }
    sendRows(this.texture, torus, box, 4);
  }
  dispose(): void { this.texture.dispose(); }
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
  vec4 w = texture2D(uSoil, (p - uLightRect.xy) * uLightRect.zw);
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
  // Sable : écrit comme herbe et gravier à la fois.
  k = smoothstep(.72 - e, .72 + e, min(w.r, w.g) + ragged * .3);
  c = mix(c, mix(${rgb('#8d7c5c')}, ${rgb('#a8956f')}, texture2D(uNoise, p * .17).b) * (.78 + .34 * grit), k); soft = mix(soft, .8, k);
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
export function groundMaterial(palette: Texture | null, mirror: Record<string, IUniform>, soil: Texture | null): MeshLambertMaterial {
  const material = patchMaterial(new MeshLambertMaterial({ map: palette }), 'ground', mirror), patch = material.onBeforeCompile;
  material.onBeforeCompile = (shader, gl) => {
    patch.call(material, shader, gl);
    let f = shader.fragmentShader;
    f = swap(f, 'void main() {', `${soil ? 'uniform sampler2D uSoil;' : ''}\n${GLSL}\nvoid main() {`);
    f = swap(f, '#include <map_fragment>', `#include <map_fragment>\n${soil ? BASE : PLANTED}`);
    f = swap(f, 'if (vObj > .5) {\n    vec2 slab', 'puddle *= 1. - soft;\n  if (vObj > .5 && vObj < 1.5) {\n    vec2 slab');
    f = swap(f, 'outgoingLight += refl * wet * film;', 'outgoingLight += refl * wet * film * (1. - soft);');
    if (!soil) {
      // Au-delà de 1, `vObj` n'est plus « combien c'est dallé » mais une matière.
      f = swap(f, '- vObj * .05', '- min(vObj, 1.) * .05');
      f = swap(f, 'mix(1., .72, vObj)', 'mix(1., .72, min(vObj, 1.))');
    }
    shader.fragmentShader = f;
    if (soil) Object.assign(shader.uniforms, { uSoil: { value: soil } });
  };
  material.customProgramCacheKey = () => (soil ? 'clan-sol' : 'clan-rue');
  return material;
}

export type Bed = Vec2 & { a: number };
/** Points plantés derrière les trottoirs d'angle : cour libre, à l'écart des objets et des portes. `a` : sens de l'arrondi. */
export function cornerBeds(map: MapDef): Bed[] {
  const out: Bed[] = [];
  for (const { at, u, v, r } of ROAD_CORNERS) {
    const center = { x: at.x + u * r, z: at.z + v * r }, back = r - WALK - 1;
    for (const k of back > 1.5 ? [0.2, 0.5, 0.8] : [0.5]) {
      const t = (k * Math.PI) / 2, reach = Math.max(back, 0), x = center.x - u * Math.cos(t) * reach + (back < 0 ? u * -back : 0), z = center.z - v * Math.sin(t) * reach + (back < 0 ? v * -back : 0);
      const free = [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9], [0, 0]].every(([dx, dz]) => ['cour', 'quai', 'trottoir'].includes(groundAt(map, x + dx, z + dz)) && cellAt(map, x + dx, z + dz) === 'libre');
      if (!free || groundAt(map, x, z) === 'trottoir') continue;
      if (map.objects.some((o) => onPlacement(o, { x, z }, 1))) continue;
      if (map.entrances.some((e) => Math.hypot(e.pos.x - x, e.pos.z - z) < 2.6)) continue;
      out.push({ x, z, a: Math.atan2(-v * Math.cos(t), -u * Math.sin(t)) });
    }
  }
  return out;
}
