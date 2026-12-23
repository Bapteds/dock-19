/**
 * Ce que tous les matériaux partagent : carte de lumière, découpe des murs qui cachent l'équipe,
 * brume au bord du quartier. Les matériaux Three.js sont complétés par injection.
 */
import {
  Color, DataTexture, LinearFilter, RepeatWrapping, RGBAFormat, UnsignedByteType, Vector2, Vector4,
  type IUniform, type Material, type Texture,
} from 'three';

/** Débord du décor autour de la carte jouable, en mètres. */
export const MARGIN = 48;
/** Calque vu par la passe de reflet, en plus du calque 0. */
export const REFLECT_LAYER = 1;

/** Aléatoire d'affichage, indépendant de la simulation. */
export function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const EMPTY = new DataTexture(new Uint8Array(4), 1, 1);
EMPTY.needsUpdate = true;

export const U = {
  uTime: { value: 0 },
  uLight: { value: EMPTY as Texture },
  /** x0, z0, 1/largeur, 1/profondeur */
  uLightRect: { value: new Vector4(0, 0, 1, 1) },
  /** r : zone à révéler, g : intérieur (pas de pluie), b : part du Port, a : part du Centre-ville. */
  uReveal: { value: EMPTY as Texture },
  uMapRect: { value: new Vector4(0, 0, 1, 1) },
  /** Décalage au sol, par mètre de hauteur, du point caché derrière un fragment. */
  uShift: { value: new Vector2() },
  /** 1 dans la vue, 0 dans le reflet. */
  uCut: { value: 1 },
  /** Personnage du joueur : x, z, présence, rayon du trou percé dans ce qui le cache. */
  uHero: { value: new Vector4(0, 0, 0, 0.9) },
  uFog: { value: new Color('#0d1524') },
  uDayFog: { value: new Color('#3c4857') },
  uFogPort: { value: new Color('#10232a') },
  uFogCentre: { value: new Color('#19162c') },
  /** Voile sur toute l'image, 0 sous la pluie ordinaire. */
  uHaze: { value: 0 },
  /** Épaisseur de la nappe de brume, 1 sous la pluie ordinaire. */
  uMist: { value: 1 },
  uNoise: { value: EMPTY as Texture },
  /** Mètres par pixel d'écran. */
  uPx: { value: 0.02 },
  /** 0 : il ne pleut pas, 1 : pluie ordinaire, au-delà : averse. */
  uRain: { value: 1 },
  /** Sol de l'infirmerie : x0, z0, x1, z1. */
  uClinic: { value: new Vector4(0, 0, 0, 0) },
  /** Jour : 0 en pleine nuit, 1 en plein jour couvert. */
  uDay: { value: 0 },
  /** Part des lumières de la ville, 1 la nuit : lampadaires, enseignes, fenêtres. */
  uLamps: { value: 1 },
  /** Emprise de la maison ouverte, x0, z0, x1, z1 : aucune goutte devant. Vide : x1 < x0. */
  uDry: { value: new Vector4(0, 0, -1, -1) },
  /** Bâtiment ouvert : son numéro (`aObj`), hauteur où il est tranché. Rien au-dessus n'est dessiné. */
  uHome: { value: new Vector2(-9, 99) },
} satisfies Record<string, IUniform>;

export const COMMON_GLSL = /* glsl */ `
uniform float uTime, uCut, uPx, uRain, uHaze, uMist, uDay, uLamps;
uniform sampler2D uLight, uReveal, uNoise;
uniform vec4 uLightRect, uMapRect, uClinic, uHero, uDry;
uniform vec2 uShift, uHome;
uniform vec3 uFog, uFogPort, uFogCentre, uDayFog;
vec4 lightAt(vec2 p) {
  vec4 l = texture2D(uLight, (p - uLightRect.xy) * uLightRect.zw);
  // Dans une maison ouverte, les lampes restent allumées en plein jour.
  float inside = step(uDry.x, p.x) * step(uDry.y, p.y) * step(p.x, uDry.z) * step(p.y, uDry.w);
  return vec4(l.rgb * mix(uLamps, max(uLamps, .85), inside), l.a);
}
vec4 maskAt(vec2 p) {
  vec2 q = (p - uMapRect.xy) * uMapRect.zw;
  if (q.x < 0. || q.y < 0. || q.x > 1. || q.y > 1.) return vec4(0.);
  return texture2D(uReveal, q);
}
/** Quartier : part du Port et du Centre-ville. Hors de la carte, celui du bord. */
vec2 zoneAt(vec2 p) { return texture2D(uReveal, clamp((p - uMapRect.xy) * uMapRect.zw, .003, .997)).ba; }
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
float hash12(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
/** 1 sur le carrelage de l'infirmerie : propre et mat, sans taches ni reflets. */
float clinic(vec3 p) { return p.y < .2 && p.x > uClinic.x && p.z > uClinic.y && p.x < uClinic.z && p.z < uClinic.w ? 1. : 0.; }
float outside(vec2 p) {
  vec2 size = 1. / uMapRect.zw;
  vec2 d = max(uMapRect.xy - p, p - uMapRect.xy - size);
  return length(max(d, 0.));
}
/** Le jour, un ciel d'orage : gris bleu sombre, le même sur toute la carte. */
vec3 fogOf(vec2 z) { return mix(uFog * (1. - z.x - z.y) + uFogPort * z.x + uFogCentre * z.y, uDayFog, uDay); }
vec3 fogged(vec3 c, vec3 p) {
  float f = max(smoothstep(2., 40., outside(p.xz)) * .97, uHaze * (.55 + .45 * smoothstep(9., 0., p.y)));
  return f > 0. ? mix(c, fogOf(zoneAt(p.xz)) * (1. + uHaze), f) : c;
}
vec3 ambient(vec3 n) {
  float up = n.y * .5 + .5;
  return mix(mix(vec3(.075, .085, .118), vec3(.160, .205, .320), up), mix(vec3(.170, .190, .230), vec3(.385, .455, .565), up), uDay);
}
/** Le ciel prend une pointe de la teinte du quartier. */
vec3 skyLight(vec3 n, vec2 p) { vec2 z = zoneAt(p); return ambient(n) * (1. + z.x * vec3(-.20, .12, .06) + z.y * vec3(.20, .04, .02)); }
vec3 cityLight(vec3 p, vec3 n) {
  vec4 l = lightAt(p.xz + n.xz * .9);
  float up = max(n.y, 0.);
  float h = mix(1., .10, smoothstep(1.5, 9., p.y));
  return l.rgb * (up > .5 && p.y > 3.2 ? .22 : mix(.75, 1., up)) * h + skyLight(n, p.xz) * mix(.55, 1., l.a);
}
`;

/** Trou autour du personnage du joueur, dans ce qui passe devant lui : murs, voitures. */
export const HOLE_GLSL = /* glsl */ `
if (uCut > .5 && uHero.z > .01 && vW.y > .3) {
  // Le rayon de la vue passe-t-il, plus loin, par le corps du personnage ? \`t\` : hauteur où il en est le plus près.
  vec2 g = vW.xz + uShift * vW.y - uHero.xy;
  float t = dot(g, uShift) / dot(uShift, uShift), hole = uHero.w * uHero.z;
  float d = length(g - uShift * clamp(t, .1, 1.6));
  if (t < vW.y - .2) {
    float cover = clamp((d - hole) / max(fwidth(d), 1e-4) + .5, 0., 1.);
    if (cover <= 0.) discard;
    diffuseColor.a = min(diffuseColor.a, cover);
    cutEdge = max(cutEdge, smoothstep(hole + .22, hole, d));
  }
}
`;

/** Découpe : le fragment cache-t-il un point du sol à montrer ? */
const CUT_GLSL = /* glsl */ `
float cutEdge = 0.;
if (abs(vObj - uHome.x) < .5 && vW.y > uHome.y) discard;
if (uCut > .5 && vObj > -.5 && vW.y > (vObj > .5 ? 1. : 2.6)) {
  float reveal = maskAt(vW.xz + uShift * vW.y).r;
  // Bord net au pixel près : la couverture alpha du multi-échantillonnage le lisse, sans grain.
  float cover = clamp((.5 - reveal) / max(fwidth(reveal), 1e-4) + .5, 0., 1.);
  if (cover <= 0.) discard;
  diffuseColor.a = cover;
  cutEdge = smoothstep(.16, .46, reveal);
}
${HOLE_GLSL}`;

/**
 * `home` : meubles. `shell` : murs et sols d'un intérieur, `aObj` dit la matière.
 * 0 mur, 1 parquet, 2 carrelage, 3 moquette, 4 marbre, 5 béton, 6 tranche d'un mur coupé.
 */
export type PatchKind = 'city' | 'neon' | 'char' | 'ground' | 'prop' | 'propNeon' | 'home' | 'shell';

const HEAD: Partial<Record<PatchKind, string>> = {
  /** Voir `skin.ts`. `vFx` : coup reçu, présence, contour. */
  char: 'varying vec3 vRim, vFx, vTint;',
  ground: `
uniform sampler2D uMirror; uniform mat4 uMirrorMat; uniform vec2 uMirrorUp, uMirrorRight; uniform float uMirrorOn;
vec2 ripples(vec2 p) {
  vec2 g = vec2(0.);
  for (int i = 0; i < 2; i++) {
    vec2 q = p * (i == 0 ? 1.3 : 2.1) + float(i) * 7.7;
    vec2 c = floor(q), f = fract(q) - .5;
    float h = hash12(c + float(i) * 31.);
    float t = fract(uTime * (.8 + h * .5) + h * 9.);
    vec2 o = (vec2(hash12(c + 3.1), hash12(c + 8.3)) - .5) * .5;
    float d = length(f - o), r = t * .46;
    float w = smoothstep(.09, 0., abs(d - r)) * (1. - t) * step(d, .48);
    g += normalize(f - o + 1e-4) * w * sin((d - r) * 60.);
  }
  return g;
}`,
};

const ALBEDO: Partial<Record<PatchKind, string>> = {
  // Corps : faces avant. Contour : faces arrière du corps gonflé. Un seul appel de dessin pour les deux.
  char: `
  if (gl_FrontFacing == (vFx.z > 0.) || (vFx.z > 0. && vFx.y < .6)) discard;
  if (vFx.y < 1. && ign(gl_FragCoord.xy) > vFx.y) discard;
  diffuseColor.rgb *= vTint;`,
  city: `
  { float wall = step(uPx * .25, fwidth(vW.y));
    float g = texture2D(uNoise, vec2(vW.x + vW.z, mix(vW.x - vW.z, vW.y, wall)) * .21).r;
    float streak = mix(.5, texture2D(uNoise, vec2((vW.x + vW.z) * .55, vW.y * .05)).r, wall);
    diffuseColor.rgb *= mix(.72 + .40 * g + .16 * streak, .56 + .04 * g, clinic(vW));
    if (!gl_FrontFacing) diffuseColor.rgb *= .16; }`,
  ground: `
  vec4 n1 = texture2D(uNoise, vW.xz * .043);
  vec4 n2 = texture2D(uNoise, vW.xz * .37 + .3);
  float puddle = smoothstep(.535, .60, n1.b + (n2.r - .5) * .10 - vObj * .05);
  diffuseColor.rgb *= .62 + .5 * n2.g + .35 * (n1.r - .5);
  if (vObj > .5) {
    vec2 slab = abs(fract(vW.xz) - .5);
    float joint = smoothstep(.5 - max(.022, uPx * 1.1), .5, max(slab.x, slab.y));
    diffuseColor.rgb *= (1. - .42 * joint) * (.86 + .28 * hash12(floor(vW.xz)));
  }
  diffuseColor.rgb *= mix(.78, .38, puddle);`,
  shell: `
  { float kind = floor(vObj + .5), g = texture2D(uNoise, vW.xz * .31).g, thin = max(.012, uPx * .7);
    vec2 p = vW.xz;
    if (kind < .5) {
      // Soubassement plus sombre, filet clair au-dessus.
      float along = vW.x + vW.z;
      diffuseColor.rgb *= mix(.66, 1., smoothstep(.84, .86, vW.y)) * (.94 + .12 * texture2D(uNoise, vec2(along * .2, vW.y * .3)).r);
      diffuseColor.rgb *= 1. - .35 * smoothstep(.12, .02, vW.y);
    } else if (kind < 1.5) {
      float row = floor(p.y / .24), at = p.x / 1.7 + hash12(vec2(row, 3.)) * 7.;
      float joint = max(smoothstep(.12 - thin, .12, abs(fract(p.y / .24) - .5) * .24), smoothstep(.85 - thin, .85, abs(fract(at) - .5) * 1.7));
      diffuseColor.rgb *= (.80 + .30 * hash12(vec2(row, floor(at)))) * (.92 + .16 * texture2D(uNoise, vec2(p.x * .12, p.y * 1.3)).r) * (1. - .34 * joint);
    } else if (kind < 2.5) {
      vec2 c = floor(p * 2.), q = abs(fract(p * 2.) - .5) * .5;
      diffuseColor.rgb *= (.90 + .14 * mod(c.x + c.y, 2.)) * (1. - .30 * smoothstep(.25 - thin, .25, max(q.x, q.y)));
    } else if (kind < 3.5) diffuseColor.rgb *= .82 + .34 * g;
    else if (kind < 4.5) {
      vec2 q = abs(fract(p) - .5);
      float vein = smoothstep(.035, .0, abs(texture2D(uNoise, p * .13).r - .5)) * .5;
      diffuseColor.rgb *= (.90 + .12 * hash12(floor(p)) + .30 * vein) * (1. - .30 * smoothstep(.5 - thin, .5, max(q.x, q.y)));
    } else if (kind < 5.5) diffuseColor.rgb *= .80 + .36 * texture2D(uNoise, p * .12).r;
  }`,
};

const PROP_LIT = `
  vec3 wn = inverseTransformDirection(normal, viewMatrix);
  outgoingLight += diffuseColor.rgb * (cityLight(vW, wn) * 1.05 + .05);
  outgoingLight += pow(1. - abs(normal.z), 3.) * lightAt(vW.xz + wn.xz * 1.2).rgb * .10;`;

const LIT: Record<PatchKind, string> = {
  city: `
  vec3 wn = inverseTransformDirection(normal, viewMatrix);
  outgoingLight += diffuseColor.rgb * cityLight(vW, wn);
  outgoingLight *= mix(.6, 1., smoothstep(0., 1.4, vW.y + step(.5, wn.y)));
  outgoingLight += wn.y > .4 ? vec3(.010, .014, .022) * texture2D(uNoise, vW.xz * .12).b * 1.6 * (1. - clinic(vW)) : vec3(0.);
  outgoingLight *= 1. - .94 * cutEdge;`,
  prop: PROP_LIT,
  home: `${PROP_LIT}
  outgoingLight *= 1. - .8 * cutEdge;`,
  shell: `
  vec3 wn = inverseTransformDirection(normal, viewMatrix);
  outgoingLight += diffuseColor.rgb * cityLight(vW, wn) * 1.1;
  outgoingLight *= 1. - .8 * cutEdge;`,
  neon: `
  float sat = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b)) - min(outgoingLight.r, min(outgoingLight.g, outgoingLight.b));
  float tube = smoothstep(.84, .94, sat);
  // Ampoule de lampadaire : ambre, en hauteur, hors d'un bâtiment. Le jour elle s'éteint, dans le reflet aussi.
  vec3 hue = outgoingLight;
  float bulb = step(vObj, .5) * step(4.6, vW.y) * step(hue.g, hue.r) * step(hue.r * .2, hue.g) * step(hue.b, hue.r * .6);
  tube *= 1. - uDay * bulb;
  // Lettres en relief : seule la face brille, la tranche reste sombre et sépare les traits.
  vec3 gn = normalize(cross(dFdx(vW), dFdy(vW)));
  float edgeOn = min(vObj, 1.) * tube * step(.5, max(abs(gn.x), abs(gn.y)));
  outgoingLight *= 1. - .86 * edgeOn;
  // Sous l'orage, une fenêtre sur quatre reste allumée. Tirée par pan de façade, pour qu'une fenêtre ne soit jamais coupée en deux.
  float awake = (1. - tube) * (1. - bulb) * step(.74, hash12(floor(vec2(vW.x + vW.z, vW.y * 1.02) / 3.) + 11.)) * step(vW.y, 40.) * step(hue.b, hue.r * 1.02);
  float buzz = step(.985, hash12(vec2(floor(uTime * 14.), floor(vW.x * .1) + floor(vW.z * .1) * 7.)));
  outgoingLight *= mix(.85, 2.0, tube) * (1. - .55 * buzz * tube) * (1. - .94 * cutEdge) * mix(1., mix(mix(.07, .62, awake), .9, tube), uDay);
  // Une fenêtre éteinte est du verre gris qui prend le ciel.
  outgoingLight += vec3(.055, .070, .092) * (1. - tube) * (1. - awake) * uDay * (1. - cutEdge);`,
  propNeon: `
  // Vert de la palette : poussé au-delà du blanc, il virait au turquoise. On lui ôte du bleu, il reste le vert de l'équipe.
  float green = step(outgoingLight.r * 3., outgoingLight.g) * step(outgoingLight.b * 2., outgoingLight.g);
  outgoingLight *= mix(vec3(1.8), vec3(1.5, 1.15, .62), green);`,
  char: `
  vec3 wn = inverseTransformDirection(normal, viewMatrix);
  float rim = pow(1. - clamp(normal.z, 0., 1.), 2.6);
  outgoingLight += diffuseColor.rgb * (cityLight(vW, wn) * 1.25 + .22 + .22 * max(normal.z, 0.));
  // Coup : éclair blanc. Négatif, c'est le personnage du joueur qui l'encaisse : rouge.
  float ache = max(0., -vFx.x);
  outgoingLight = mix(outgoingLight, vec3(1.15, .05, .035) * (.45 + .55 * max(normal.z, 0.)), min(ache, .68));
  outgoingLight += vRim * rim * .45 + vec3(1., .85, .75) * max(vFx.x, 0.);
  // Encre du contour : la couleur du camp, sans éclairage.
  if (vFx.z > 0.) outgoingLight = vRim * 1.7273;
  diffuseColor.a = 0.;`,
  ground: `
  vec4 lm = lightAt(vW.xz);
  float grain = n2.g;
  outgoingLight += diffuseColor.rgb * (lm.rgb * 1.15 + skyLight(vec3(0., 1., 0.), vW.xz) * mix(.45, 1., lm.a));
  vec2 rip = puddle * uRain * ripples(vW.xz);
  vec3 refl = vec3(0.);
  if (uMirrorOn > .5) {
    vec2 uv = (uMirrorMat * vec4(vW, 1.)).xy;
    float spread = mix(1.9, .10, puddle);
    vec2 wob = (n2.ra - .5) * mix(.55, .05, puddle) + rip * .22;
    float jitter = ign(gl_FragCoord.xy);
    float sum = 0.;
    for (int i = 0; i < 7; i++) {
      float k = (float(i) + jitter) / 7.;
      float w = 1. - k * .75;
      vec2 o = uMirrorUp * ((k - .28) * spread * 2. + wob.y) + uMirrorRight * (wob.x + (fract(jitter * 7. + float(i) * .618) - .5) * spread * .16);
      refl += min(texture2D(uMirror, uv + o).rgb, vec3(2.2)) * w; sum += w;
    }
    refl /= sum;
  } else {
    refl = lm.rgb * .30 + fogOf(zoneAt(vW.xz));
  }
  float wet = mix(.30 + .25 * smoothstep(.35, .75, grain), .82, puddle) * mix(1., .72, vObj);
  // Le mur du quai ne reflète pas comme le sol.
  wet *= mix(.12, 1., step(.5, inverseTransformDirection(normal, viewMatrix).y));
  outgoingLight += refl * wet;
  outgoingLight += lm.rgb * (rip.x + rip.y) * .10 * puddle + lm.rgb * pow(grain, 6.) * .14;`,
};

export function patchMaterial<M extends Material>(mat: M, kind: PatchKind, extra: Record<string, IUniform> = {}): M {
  const cut = kind === 'city' || kind === 'neon', indoor = kind === 'home' || kind === 'shell';
  if (cut || indoor) mat.alphaToCoverage = true;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, U, extra);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aObj; varying vec3 vW; varying float vObj;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 vWp = vec4(transformed, 1.);
        #ifdef USE_BATCHING
          vWp = batchingMatrix * vWp;
        #endif
        #ifdef USE_INSTANCING
          vWp = instanceMatrix * vWp;
        #endif
        vW = (modelMatrix * vWp).xyz; vObj = aObj;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vW; varying float vObj;\n${COMMON_GLSL}\n${HEAD[kind] ?? ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${cut ? CUT_GLSL : indoor ? `float cutEdge = 0.;\n${kind === 'home' ? HOLE_GLSL : ''}` : ''}\n${ALBEDO[kind] ?? ''}`)
      .replace('#include <opaque_fragment>', `${LIT[kind]}\noutgoingLight = fogged(outgoingLight, vW);\n#include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => `clan-${kind}`;
  return mat;
}

/** Bruit répétable : r et b fractals, g grain fin, a indépendant. */
export function makeNoise(): DataTexture {
  const N = 256;
  const rand = seeded(77);
  const layer = (freqs: number[], gain: number): Float32Array => {
    const out = new Float32Array(N * N);
    let amp = 1;
    let total = 0;
    for (const f of freqs) {
      const grid = Float32Array.from({ length: f * f }, rand);
      for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; x++) {
          const u = (x / N) * f, v = (y / N) * f;
          const xi = Math.floor(u), yi = Math.floor(v);
          let a = u - xi, b = v - yi;
          a = a * a * (3 - 2 * a);
          b = b * b * (3 - 2 * b);
          const g = (i: number, j: number) => grid[((yi + j) % f) * f + ((xi + i) % f)];
          out[y * N + x] += amp * ((g(0, 0) * (1 - a) + g(1, 0) * a) * (1 - b) + (g(0, 1) * (1 - a) + g(1, 1) * a) * b);
        }
      }
      total += amp;
      amp *= gain;
    }
    return out.map((v) => Math.min(1, Math.max(0, (v / total - 0.5) * 1.5 + 0.5)));
  };
  const r = layer([5, 11, 23, 47, 97], 0.6);
  const g = layer([64, 128, 256], 0.9);
  const b = layer([4, 9, 19, 41], 0.5);
  const a = layer([7, 15, 31, 63], 0.6);
  const data = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) data.set([r[i] * 255, g[i] * 255, b[i] * 255, a[i] * 255], i * 4);
  const tex = new DataTexture(data, N, N, RGBAFormat, UnsignedByteType);
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.magFilter = LinearFilter;
  tex.minFilter = LinearFilter;
  tex.needsUpdate = true;
  return tex;
}
