/**
 * Ce qu'il y a entre les rues et les murs : pelouses, allées, cours dallées, graviers, dalles de béton du Port.
 * Une petite texture dit la matière de chaque demi-mètre, le dessin se fait dans le shader : net à toutes les distances, un seul appel.
 */
import { Color, MeshLambertMaterial, RGBAFormat, UnsignedByteType, type DataTexture, type IUniform, type Texture } from 'three';
import { boundsOf, cellAt, cellIndex, groundAt, inMap, onPlacement, rectCenter, untilt } from '../core/query';
import { CELL_KINDS, GROUND_KINDS, type BuildingPlacement, type GroundKind, type LaidStreet, type MapDef, type MapObject, type Vec2 } from '../core/types';
import type { Zones } from './district';
import { ROAD_CORNERS } from '../core/world';
import { LAND_GLSL, fill, near as nearLine, boxOf, overlaps, type Box, type Grid, type Land, type TerrainKind } from './land';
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

/** Points calculés autour du morceau : l'adoucissement ne laisse pas de couture entre deux morceaux. */
const RIM = 4;
/** Matières qui se fondent l'une dans l'autre. Dalles et béton gardent leur bord net. */
const SOFT = 2;

/** Sol d'un terrain tracé au net. Les autres sont de l'herbe, de la terre ou des champs. */
const AREA: Partial<Record<TerrainKind, Soil>> = { place: SLAB, quai: CONCRETE, parking: CONCRETE, sport: GRAVEL, plage: SAND };

/** Bande de terre le long d'une rue de campagne, ou chemin. */
interface Strip { street: LaidStreet; box: Box; reach: number }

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
  private strips: Strip[];
  /** Terrains, du plus grand au plus petit. */
  private layers: Land['terrains'];
  constructor(private map: MapDef, private zones: Zones, beds: Bed[], private land: Land) {
    this.layers = [...land.terrains].sort((a, b) => b.size - a.size);
    this.strips = map.laid.streets.filter((t) => t.kind === 'chemin' || t.verge[0] > 0 || t.verge[1] > 0).map((street) => {
      const reach = Math.max(street.walk[0] - street.curb[0] + street.verge[0], street.curb[1] + street.walk[1] + street.verge[1]) + 2;
      return { street, box: boxOf(street.path, reach), reach };
    });
    this.torus = new Torus(map, RES);
    this.data = new Uint8Array(this.torus.size ** 2 * 4);
    this.texture = torusTexture(this.data, this.torus.size, RGBAFormat, UnsignedByteType, true);
    this.beds = beds;
  }

  *load(sector: Sector, around: Around): Generator<void> {
    const { map, zones, wide, fine, lawn } = this, { rect } = sector, W = rect.w * RES, D = rect.d * RES, soil = new Int8Array(W * D).fill(EARTH), old = map.origin;
    // Bas-côtés et chemins : tirés du tracé, pas des cases d'un mètre. `track` : part de gravier, 0 à 1. `aside` : la case est à eux.
    const FW = W + RIM * 2, FD = D + RIM * 2, grid: Grid = { x: rect.cx + (0.5 - RIM) / RES, z: rect.cz + (0.5 - RIM) / RES, step: 1 / RES, w: FW, h: FD };
    const track = new Float32Array(FW * FD), aside = new Uint8Array(FW * FD), here: Box = { x0: rect.cx - 3, z0: rect.cz - 3, x1: rect.cx + rect.w + 3, z1: rect.cz + rect.d + 3 };
    for (const { street: t, box, reach } of this.strips) {
      if (!overlaps(box, here)) continue;
      const path = t.kind === 'chemin', road = path ? 0 : Math.max(t.walk[0] - t.curb[0], t.curb[1] + t.walk[1]), end = path ? Math.max(-t.curb[0], t.curb[1]) - 0.15 : reach - 2 - 0.5;
      // Une longue rue se lit par bouts, pour ne jamais tenir l'image.
      for (let from = 0; from + 1 < t.path.length; from += 6) {
        nearLine(t.path.slice(from, from + 7), false, grid, reach, (o, d) => {
          aside[o] = 1;
          // Le bord se perd dans l'herbe ; au milieu d'un chemin, l'herbe revient entre les roues.
          const v = Math.min(1, Math.max(0, (end - d) / 0.9 + 0.5)) * (path ? 0.62 + 0.38 * Math.min(1, Math.abs(d - 0.05) / 0.6) : Math.max(0.55, 1 - Math.max(0, d - road - 1) * 0.2));
          if (v > track[o]) track[o] = v;
        });
        yield;
      }
    }
    const cell = (x: number, z: number) => (inMap(map, x, z) ? cellIndex(map, Math.floor(x), Math.floor(z)) : -1);
    const kind = (c: number): GroundKind => (c < 0 ? 'herbe' : GROUND_KINDS[map.ground[c]]);
    // Distance aux murs, en mètres, plafonnée : trottoir de propreté au pied des immeubles.
    const REACH = 4, near = new Uint8Array(rect.w * rect.d).fill(REACH), /** Dalles posées de biais : distance à leur bord, 0,5 sur le bord. */ stone = new Float32Array(W * D);
    for (const b of around.buildings) {
      if (/^(maison|villa)/.test(b.asset)) continue;
      const o = boundsOf(b), { cx, cz, w, d } = b.rect;
      for (let z = Math.max(rect.cz, Math.floor(o.z0) - REACH); z < Math.min(rect.cz + rect.d, Math.ceil(o.z1) + REACH); z++) for (let x = Math.max(rect.cx, Math.floor(o.x0) - REACH); x < Math.min(rect.cx + rect.w, Math.ceil(o.x1) + REACH); x++) {
        const p = untilt(b, { x: x + 0.5, z: z + 0.5 }), gap = Math.max(0, Math.round(Math.max(cx - p.x, p.x - cx - w, cz - p.z, p.z - cz - d) + 0.5)), i = (z - rect.cz) * rect.w + x - rect.cx;
        if (gap < near[i]) near[i] = gap;
      }
      yield;
    }
    yield;
    // Places, quais, parkings, terrains de jeu et plages : le tracé, au net. 0,5 sur le bord, un mètre de part et d'autre.
    // Du plus grand au plus petit, comme la marche (`layTerrains`) : une pelouse posée sur un fond pavé l'efface.
    const paved: Partial<Record<Soil, Float32Array>> = {}, gap = new Float32Array(FW * FD), into = new Uint8Array(FW * FD);
    for (const t of this.layers) {
      // Le sable déborde sur l'herbe, de rien à 5 m, par langues : jamais l'inverse, un trottoir n'a pas de vide à son bord.
      const as = AREA[t.kind], under = Object.values(paved), spill = as === SAND ? 5 : 0, by = 1 + spill;
      if (!overlaps(spill ? boxOf(t.edge, by) : t.box, here) || (as === undefined && !under.length)) continue;
      const all = as === undefined ? null : (paved[as] ??= new Float32Array(FW * FD));
      const i0 = Math.max(0, Math.floor((t.box.x0 - by - grid.x) * RES)), i1 = Math.min(FW - 1, Math.ceil((t.box.x1 + by - grid.x) * RES)), j0 = Math.max(0, Math.floor((t.box.z0 - by - grid.z) * RES)), j1 = Math.min(FD - 1, Math.ceil((t.box.z1 + by - grid.z) * RES));
      for (let j = j0; j <= j1; j++) { gap.fill(by, j * FW + i0, j * FW + i1 + 1); into.fill(0, j * FW + i0, j * FW + i1 + 1); }
      nearLine(t.edge, true, grid, by, (o, d) => { if (d < gap[o]) gap[o] = d; });
      fill(t.edge, grid, (o) => { into[o] = 1; });
      for (let j = j0; j <= j1; j++) for (let i = i0, o = j * FW + i0; i <= i1; i++, o++) {
        const own = 0.5 + (into[o] ? gap[o] : -gap[o]) / 2;
        if (own > 0) for (const p of under) if (p !== all && p[o] > 1 - own) p[o] = 1 - own;
        if (!all || own <= -spill / 2) continue;
        const x = grid.x + i * grid.step, z = grid.z + j * grid.step, far = spill && own < 1 ? Math.max(0, wide(x, z) * 1.3 - 0.25) * 4 + fine(x, z) - 0.2 : 0, sum = Math.min(1, own + Math.max(0, far) / 2);
        if (sum > all[o]) all[o] = sum;
      }
      yield;
    }
    const areas = Object.values(paved), flat = (o: number) => { for (const p of areas) if (p[o] > 0) return true; return false; };
    /** Pourtour du morceau, seulement la nature : elle seule est adoucie. */
    const rim = new Int8Array(FW * FD).fill(EARTH);
    for (let j = -RIM; j < D + RIM; j++) {
      const row = j < 0 || j >= D;
      for (let i = -RIM; i < W + RIM; i++) {
        const x = rect.cx + (i + 0.5) / RES, z = rect.cz + (j + 0.5) / RES, c = cell(x, z), g = kind(c), o = (j + RIM) * FW + i + RIM;
        if (row || i < 0 || i >= W) { rim[o] = g === 'terre' && !flat(o) && !aside[o] && !this.land.field(x, z) ? EARTH : GRASS; continue; }
        const town = x > old.cx - 4 && x < old.cx + old.w + 4 && z > old.cz - 4;
        let s: Soil;
        if (g === 'herbe' || (!town && (flat(o) || g === 'sable' || g === 'place' || g === 'quai')) || (g === 'terre' && (aside[o] || this.land.field(x, z)))) s = GRASS;
        // Sous une chaussée peinte par-dessus, l'herbe : le bord d'une rue ne montre jamais de terre en escalier.
        else if ((g === 'route' || g === 'trottoir') && !town) s = GRASS;
        else if (g === 'terre') s = town && wide(x, z) + fine(x, z) * 0.4 > 0.92 ? GRAVEL : EARTH;
        else if (g === 'sable') s = SAND;
        else {
          const { port, centre } = zones.at(x, z), wall = near[(j >> 1) * rect.w + (i >> 1)];
          if (g === 'quai' || port > 0.5) {
            // Béton partout, sauf des bandes de cailloux et d'herbe folle loin des façades.
            const n = wall > 2 ? wide(x, z) : 0;
            s = n + (wall > 2 ? fine(x, z) * 0.25 : 0) > 0.86 ? (n > 0.8 ? GRASS : GRAVEL) : CONCRETE;
          } else if (centre > 0.5) s = wall <= 2 ? SLAB : lawn(x, z) + fine(x, z) * 0.12 > 0.5 ? GRASS : lawn(x, z) > 0.36 ? GRAVEL : SLAB;
          else s = wall <= 1 ? SLAB : town && wide(x, z) + fine(x, z) * 0.3 > 0.98 ? EARTH : GRASS;
        }
        soil[j * W + i] = s;
      }
      if (j % 20 === 19) yield;
    }

    /** Rectangle tourné : `at` au milieu, `d` son grand axe, demi-longueur et demi-largeur. */
    const slab = (at: Vec2, d: Vec2, long: number, wide: number, s: Soil, only?: (now: number) => boolean) => {
      const a = Math.abs(d.x) * long + Math.abs(d.z) * wide + 1, b = Math.abs(d.z) * long + Math.abs(d.x) * wide + 1;
      for (let j = Math.max(0, Math.floor((at.z - b - rect.cz) * RES)); j <= Math.min(D - 1, Math.floor((at.z + b - rect.cz) * RES)); j++) {
        for (let i = Math.max(0, Math.floor((at.x - a - rect.cx) * RES)); i <= Math.min(W - 1, Math.floor((at.x + a - rect.cx) * RES)); i++) {
          const x = rect.cx + (i + 0.5) / RES - at.x, z = rect.cz + (j + 0.5) / RES - at.z;
          const inner = Math.min(long - Math.abs(x * d.x + z * d.z), wide - Math.abs(z * d.x - x * d.z));
          if (s === SLAB && inner > -1) stone[j * W + i] = Math.max(stone[j * W + i], Math.min(1, 0.5 + inner / 2));
          if (inner < 0 || s === SLAB) continue;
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

    yield;
    // Herbe et gravier se fondent sur un mètre et demi, puis le tracé des chemins passe dessus.
    for (let j = 0; j < D; j++) for (let i = 0; i < W; i++) rim[(j + RIM) * FW + i + RIM] = soil[j * W + i];
    const parts: Float32Array[] = [];
    for (let k = 0; k < SOFT; k++) {
      const p = new Float32Array(rim.length);
      for (let i = 0; i < p.length; i++) p[i] = rim[i] === k || rim[i] === SAND ? 1 : 0;
      yield* melt(p, FW, FD, 2);
      parts.push(p);
    }
    const { data, torus } = this, box = torus.box(sector);
    for (let j = 0; j < D; j++) for (let i = 0; i < W; i++) {
      const s = soil[j * W + i], q = (j + RIM) * FW + i + RIM, o = torus.index(box[0] + i, box[1] + j) * 4, t = s === SLAB || s === CONCRETE ? 0 : track[q];
      const sand = paved[SAND]?.[q] ?? 0, yard = paved[GRAVEL]?.[q] ?? 0;
      data[o] = 255 * Math.max(sand, parts[GRASS][q] * (1 - t) * (1 - yard)); data[o + 1] = 255 * Math.max(sand, parts[GRAVEL][q], t, yard);
      data[o + 2] = s === SLAB ? 255 : 255 * Math.max(stone[j * W + i], paved[SLAB]?.[q] ?? 0); data[o + 3] = s === CONCRETE ? 255 : 255 * (paved[CONCRETE]?.[q] ?? 0);
      if (i === W - 1 && j % 50 === 49) yield;
    }
    sendRows(this.texture, torus, box, 4);
  }
  dispose(): void { this.texture.dispose(); }
}

/** Flou de `r` points, deux passes dans chaque sens. */
function* melt(f: Float32Array, w: number, h: number, r: number): Generator<void> {
  const temp = new Float32Array(f.length), n = r * 2 + 1;
  for (let pass = 0; pass < 2; pass++) for (const [count, length, step, next] of [[h, w, 1, w], [w, h, w, 1]]) {
    for (let k = 0; k < count; k++) {
      const at = k * next;
      let sum = f[at] * r;
      for (let i = 0; i <= r; i++) sum += f[at + i * step];
      for (let i = 0; i < length; i++) {
        temp[at + i * step] = sum / n;
        sum += f[at + Math.min(length - 1, i + r + 1) * step] - f[at + Math.max(0, i - r) * step];
      }
    }
    f.set(temp);
    yield;
  }
}

const rgb = (hex: string): string => { const c = new Color(hex); return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`; };

const GLSL = /* glsl */ `
/** 1 sur ce qui boit l'eau : ni flaque ni reflet. */
float soft = 0.;
/** Grain de l'herbe : deux trames tournées l'une par rapport à l'autre, qui ne retombent jamais ensemble. */
float tufts(vec2 p) { return texture2D(uNoise, p * .061).a * .5 + texture2D(uNoise, mat2(.8, .6, -.6, .8) * p * .0893).r * .5; }
/** Gazon de ville : presque uni. Tondu en bandes dans les parcs. */
vec3 grassAt(vec2 p) {
  vec4 m = biomeAt(p);
  float b = texture2D(uNoise, mat2(.6, -.8, .8, .6) * p * .9).g;
  vec3 g = mix(${rgb('#31482f')}, ${rgb('#47603c')}, smoothstep(.15, .85, m.b * .8 + tufts(p) * .2));
  g = mix(g, ${rgb('#5d6440')}, .55 * smoothstep(.62, .9, m.a) * (1. - m.g));
  float band = smoothstep(.42, .58, abs(fract(dot(p, vec2(.94, .34)) / 7.) - .5) * 2.);
  g *= 1. + (band - .5) * .13 * m.g * smoothstep(.5, .12, uPx);
  // Usée près des chantiers et des parkings : la terre perce.
  g = mix(g, ${rgb('#4b4335')}, smoothstep(.36, .12, m.r + (tufts(p) - .5) * .5) * .85);
  return g * (.86 + .28 * b);
}
/** Écart au joint le plus proche d'un dallage de côté \`s\`, un rang sur deux décalé. */
float jointAt(vec2 p, float s) {
  vec2 q = p / s; q.x += mod(floor(q.y), 2.) * .5;
  vec2 e = (.5 - abs(fract(q) - .5)) * s;
  return smoothstep(max(.03, uPx * 1.2), 0., min(e.x, e.y));
}`;

/** Ce qui ne dépend que du grand paysage : prés, sous-bois, champs, plages. */
const COUNTRY = /* glsl */ `
uniform sampler2D uPlots;
/** Prairie : hautes herbes couchées par le vent, coins secs. Lande sur la côte : bruyère, ajoncs et terre claire. */
vec3 meadowAt(vec2 p) {
  vec4 m = biomeAt(p);
  float t = tufts(p), blade = texture2D(uNoise, vec2(dot(p, vec2(.8, .6)) * 1.7, dot(p, vec2(-.6, .8)) * .5)).g;
  vec3 g = mix(${rgb('#3b4b31')}, ${rgb('#5e6641')}, smoothstep(.1, .9, m.b * .75 + t * .25));
  g = mix(g, ${rgb('#7b7350')}, .7 * smoothstep(.55, .95, m.a + (t - .5) * .3));
  float moor = smoothstep(.6, .9, m.r + (t - .5) * .25), heather = smoothstep(.46, .6, texture2D(uNoise, p * .0713 + .3).a * .6 + m.a * .4);
  g = mix(g, mix(mix(${rgb('#55573a')}, ${rgb('#6f6a4a')}, t), mix(${rgb('#4f4646')}, ${rgb('#6a5a60')}, blade), heather * .85), moor);
  g = mix(g, mix(${rgb('#4f4536')}, ${rgb('#64573f')}, t), smoothstep(.4, .14, m.r + (t - .5) * .55) * .9);
  return g * (.74 + .5 * blade * mix(1., .8, moor));
}
/** Feuilles mortes, mousse et humus. */
vec3 litterAt(vec2 p) {
  float a = texture2D(uNoise, p * .057).r, b = texture2D(uNoise, p * 1.3).g;
  return mix(mix(${rgb('#2a2a1e')}, ${rgb('#46402b')}, a), ${rgb('#33422a')}, smoothstep(.4, .7, biomeAt(p).b)) * (.62 + .66 * b);
}
/** Cinq cultures : blé, colza, labour, jeunes pousses, prairie fauchée. */
vec3 cropAt(vec2 p, vec4 plot) {
  float a = plot.r * 3.14159265 , kind = floor(plot.g * 255. + .5), k = mod(kind, 5.), u = dot(p, vec2(-sin(a), cos(a))), along = dot(p, vec2(cos(a), sin(a)));
  float grain = texture2D(uNoise, p * .8).g, patchy = biomeAt(p).a, wide = k < .5 ? 1.1 : k < 1.5 ? 1.3 : k < 2.5 ? 1.7 : k < 3.5 ? 2.2 : 5.;
  float row = abs(fract((u + (texture2D(uNoise, vec2(along * .02, u * .01)).r - .5) * .5) / wide) - .5) * 2., near = smoothstep(.55, .12, uPx / wide);
  vec3 top = k < .5 ? ${rgb('#8f8054')} : k < 1.5 ? ${rgb('#85834a')} : k < 2.5 ? ${rgb('#5b4938')} : k < 3.5 ? ${rgb('#546b44')} : ${rgb('#66724a')};
  vec3 low = k < .5 ? ${rgb('#77663c')} : k < 1.5 ? ${rgb('#56603a')} : k < 2.5 ? ${rgb('#362b22')} : k < 3.5 ? ${rgb('#4b3f2e')} : ${rgb('#5c6b3f')};
  vec3 c = mix(low, top, mix(.55, smoothstep(.15, .7, row), near)) * (.74 + .3 * grain + .3 * (patchy - .5));
  // Passages de roues du tracteur, tous les 18 m.
  float rut = abs(abs(fract(u / 18.) - .5) * 18. - .9);
  return mix(c, low * .8, smoothstep(.35, .2, rut) * .7);
}`;
const BASE = /* glsl */ `
{
  vec2 p = vW.xz;
  vec4 look = lookAt(p);
#ifdef SHORE
  float sea = depthAt(p, look);
  if (sea > 0.) discard;
#else
  float sea = -40.;
#endif
  vec4 w = texture2D(uSoil, (clamp(p, uWorld.xy + .3, uWorld.zw - .3) - uLightRect.xy) * uLightRect.zw);
  float ragged = texture2D(uNoise, p * .31).r - .5, grit = texture2D(uNoise, p * .77 + .2).g, e = max(.06, uPx * 1.5);
  float centre = zoneAt(p).y;
  // Terre battue par défaut.
  vec3 c = mix(${rgb('#3d3a31')}, ${rgb('#4c4a3c')}, texture2D(uNoise, p * .11).r) * (.75 + .5 * grit);
  soft = .75;
  float country = smoothstep(.3, .7, look.r + ragged * .3), speck = hash12(floor(p * 9.)), k = smoothstep(.5 - e, .5 + e, w.r + ragged * .5);
  if (k > 0.) { c = mix(c, country < .01 ? grassAt(p) : country > .99 ? meadowAt(p) : mix(grassAt(p), meadowAt(p), country), k); soft = mix(soft, .94, k); }
  // Un champ prend toute sa parcelle ; ses bords, un mètre d'herbe folle.
  vec2 bent = p + (vec2(texture2D(uNoise, p * .13).r, texture2D(uNoise, p * .13 + .5).a) - .5) * 2.4;
  vec4 plot = texture2D(uPlots, landUv(bent));
  if (plot.b > .5) { c = cropAt(p, plot); soft = .92; }
  k = smoothstep(.42, .58, look.g + ragged * .35 + (texture2D(uNoise, p * .031).r - .5) * .4) * (1. - step(.5, plot.b));
  if (k > 0.) { c = mix(c, litterAt(p), k); soft = mix(soft, .94, k); }
  // Gravier en ville, terre tassée à la campagne.
  k = smoothstep(.5 - e * 1.6, .5 + e * 1.6, w.g * (1. - step(.5, min(w.r, w.g))) + ragged * .55);
  vec3 stones = mix(${rgb('#716e68')}, mix(${rgb('#6a5c45')}, ${rgb('#85765a')}, texture2D(uNoise, p * .09).r), country);
  c = mix(c, stones * (.66 + .34 * grit + .22 * (speck - .5) * smoothstep(.06, .02, uPx)), k); soft = mix(soft, .7, k);
  // Sable : écrit comme herbe et gravier à la fois.
  k = smoothstep(.5 - e * 2., .5 + e * 2., min(w.r, w.g) + ragged * .45 + (grit - .5) * .35);
  // Plage : elle monte de l'eau, large et inégale. Ailleurs, la rive est boueuse.
  float beach = smoothstep(.6, .85, look.b) * (1. - smoothstep(.3, .6, look.a)), deep = -sea + ragged * 3. + (texture2D(uNoise, p * .023).r - .5) * 12.;
  k = max(k, beach * smoothstep(23., 20., deep));
  float pond = pondAt(look), mud = (1. - pond) * (1. - beach) * (1. - smoothstep(.3, .6, look.a)) * smoothstep(3.2, .4, -sea + ragged * 2.);
  c = mix(c, mix(${rgb('#77736b')}, ${rgb('#4a4433')}, smoothstep(.2, .4, look.b)) * (.7 + .5 * grit), mud * .9);
  c = mix(c, mix(${rgb('#8d7c5c')}, ${rgb('#a8956f')}, texture2D(uNoise, p * .17).b) * (.78 + .34 * grit), k); soft = mix(soft, .8, k);
  // Béton : grandes dalles, reprises plus sombres.
  k = smoothstep(.5 - e, .5 + e, w.a + ragged * .06);
  vec2 slab = floor(p / 4.);
  c = mix(c, mix(${rgb('#5b616c')}, ${rgb('#6e7075')}, hash12(slab)) * (.86 + .1 * step(.8, hash12(slab + 7.)) + .12 * grit) * (1. - .45 * jointAt(p + vec2(0., .01), 4.)), k); soft = mix(soft, .08, k);
  // Dallage : bord net, liseré clair.
  k = smoothstep(.5 - .02, .5 + .02, w.b);
  vec3 stone = mix(${rgb('#6a6c70')}, ${rgb('#877c6a')}, centre * .8) * (.84 + .26 * hash12(floor(p / .8))) * (1. - .4 * jointAt(p, .8));
  stone = mix(stone, ${rgb('#8f9092')}, smoothstep(.05, .03, abs(w.b - .56)) * .55);
  c = mix(c, stone, k); soft = mix(soft, .12, k);
#ifdef SHORE
  // Étang : herbe grasse, puis une bande de terre humide, la même tout autour. Elle passe sur ce que la ville a dallé.
  if (pond > 0. && sea > -8.) {
    float in_ = -sea + ragged * 1.1, damp = smoothstep(1.5, .8, in_);
    vec3 lush = mix(grassAt(p), meadowAt(p), .55 * country) * mix(vec3(.72, .84, .66), vec3(1.), smoothstep(1.6, 5., in_));
    vec3 earth = mix(${rgb('#5a4c36')}, ${rgb('#3a3226')}, smoothstep(.9, .1, in_)) * (.72 + .5 * grit);
    c = mix(c, lush, pond * smoothstep(6.2, 3.4, in_ + ragged * 2.)); c = mix(c, earth, pond * damp);
    soft = mix(soft, mix(.94, .55, damp), pond * smoothstep(6.2, 3.4, in_));
  }
#endif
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
} else if (vObj > 1.5) { float country = smoothstep(.3, .7, lookAt(vW.xz).r); diffuseColor.rgb = country < .01 ? grassAt(vW.xz) : mix(grassAt(vW.xz), meadowAt(vW.xz), country); soft = .94; }`;

/** Remplace un passage du shader commun. S'il a changé, le sol reste juste, seulement plus luisant. */
function swap(source: string, from: string, to: string): string {
  if (!source.includes(from)) console.warn('Sol : passage du shader introuvable', from.slice(0, 40));
  return source.replace(from, to);
}

/** Matière mouillée du sol. Avec `soil`, le sol nu ; sans, les rues peintes avec la palette. */
export function groundMaterial(palette: Texture | null, mirror: Record<string, IUniform>, soil: Texture | null, land: Land, shore = false): MeshLambertMaterial {
  const material = patchMaterial(new MeshLambertMaterial({ map: palette }), 'ground', mirror), patch = material.onBeforeCompile;
  material.onBeforeCompile = (shader, gl) => {
    patch.call(material, shader, gl);
    let f = shader.fragmentShader;
    f = swap(f, 'void main() {', `${shore ? '#define SHORE\n' : ''}${soil ? 'uniform sampler2D uSoil;' : ''}\n${LAND_GLSL}\n${GLSL}\n${COUNTRY}\nvoid main() {`);
    f = swap(f, '#include <map_fragment>', `#include <map_fragment>\n${soil ? BASE : PLANTED}`);
    f = swap(f, 'if (vObj > .5) {\n    vec2 slab', 'puddle *= 1. - soft;\n  if (vObj > .5 && vObj < 1.5) {\n    vec2 slab');
    f = swap(f, 'outgoingLight += refl * wet * film;', 'outgoingLight += refl * wet * film * (1. - soft);');
    if (!soil) {
      // Au-delà de 1, `vObj` n'est plus « combien c'est dallé » mais une matière.
      f = swap(f, '- vObj * .05', '- min(vObj, 1.) * .05');
      f = swap(f, 'mix(1., .72, vObj)', 'mix(1., .72, min(vObj, 1.))');
    }
    shader.fragmentShader = f;
    Object.assign(shader.uniforms, land.uniforms, soil ? { uSoil: { value: soil } } : {});
  };
  material.customProgramCacheKey = () => (soil ? (shore ? 'clan-rive' : 'clan-sol') : 'clan-rue');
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
