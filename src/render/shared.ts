/**
 * Ce que tous les matériaux partagent : carte de lumière, découpe des murs qui cachent l'équipe,
 * brume au bord du quartier. Les matériaux Three.js sont complétés par injection.
 */
import {
  Color, DataTexture, LinearFilter, RepeatWrapping, RGBAFormat, UnsignedByteType, Vector2, Vector3, Vector4,
  type IUniform, type Material, type Texture,
} from 'three';
import { SPAN } from './sectors';

/** Débord du décor autour de la carte jouable, en mètres : plus que ce que montre la caméra posée sur le bord. */
export const MARGIN = 170;
/** La brume du lointain, en mètres après le bord de la carte. */
const HAZE_FROM = 105, HAZE_TO = 160;
export const EDGE_FADE = `smoothstep(${HAZE_FROM}., ${HAZE_TO}., `;
/** Points par mètre du plein des bâtiments (`skyline.ts`). */
export const SOLID_RES = 4;
/** Calque vu par la passe de reflet, en plus du calque 0. */
export const REFLECT_LAYER = 1;

/** Points par mètre du plan des volumes que l'on abaisse en voiture (`lower.ts`). */
export const LOW_RES = 2;
/** `aObj` des arbres : un objet (moins de 0,5), à part des autres pour la coupe de `lower.ts`, qui range leur hauteur 1 000 plus haut. */
export const TREE = 0.2;
export const isTree = (asset: string): boolean => asset.startsWith('arbre') || asset === 'corniche_palmier' || asset === 'cypres';

/** Ajouté à l'`aObj` d'un bâtiment pendant ce fondu : version simple qui part, vrai modèle qui arrive. */
export const SWAP = { out: 0.15, in: 0.3 } as const;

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
  /** Coin de la carte, puis 1/côté des textures qui se répètent (`sectors.ts`) : lumière, plein, matière du sol. */
  uLightRect: { value: new Vector4(0, 0, 1, 1) },
  /** r : zone à révéler, g : intérieur (pas de pluie), b : part du Port, a : part du Centre-ville. */
  uReveal: { value: EMPTY as Texture },
  /** Cadre de `uReveal`, qui suit la caméra : x0, z0, 1/largeur, 1/profondeur. */
  uMapRect: { value: new Vector4(0, 0, 1, 1) },
  /** Bords de la carte : x0, z0, x1, z1. */
  uWorld: { value: new Vector4(0, 0, 1, 1) },
  /** Décalage au sol, par mètre de hauteur, du point caché derrière un fragment. */
  uShift: { value: new Vector2() },
  /** 1 dans la vue, 0 dans le reflet. */
  uCut: { value: 1 },
  /** Personnage du joueur : x, z, présence, rayon du trou percé dans ce qui le cache (arbre, voiture, meuble). */
  uHero: { value: new Vector4(0, 0, 0, 0.9) },
  /** Ouverture dans les bâtiments qui le cachent, lui ou sa voiture : x, z, rayon. 0 : rien n'est ouvert. */
  uBreach: { value: new Vector3() },
  /** 1 là où un bâtiment sans intérieur est plein, dans le cadre de `uLightRect`. */
  uSolid: { value: EMPTY as Texture },
  /** Fond uni de ce plein, vu par une ouverture. */
  uSlate: { value: new Color() },
  uFog: { value: new Color('#0d1524') },
  uDayFog: { value: new Color('#3c4857') },
  uFogPort: { value: new Color('#10232a') },
  uFogCentre: { value: new Color('#19162c') },
  /** Voile sur toute l'image, 0 sous la pluie ordinaire. */
  uHaze: { value: 0 },
  /** Épaisseur de la nappe de brume, 1 sous la pluie ordinaire. */
  uMist: { value: 1 },
  uNoise: { value: EMPTY as Texture },
  /** Écran du téléphone en main : place, puis force de sa lueur sur les corps tout proches. 0 : rangé, rien n'est calculé. */
  uPhone: { value: new Vector4(0, 0, 0, 0) },
  /** Vers où il regarde. */
  uPhoneTo: { value: new Vector3(0, 1, 0) },
  /** Mètres par pixel d'écran. */
  uPx: { value: 0.02 },
  /** 0 : il ne pleut pas, 1 : pluie ordinaire, au-delà : averse. */
  uRain: { value: 1 },
  /** Sol de l'infirmerie : x0, z0, x1, z1. */
  uClinic: { value: new Vector4(0, 0, 0, 0) },
  // Écrits par `sky.ts`. En pleine nuit, chacun vaut ce qui est écrit ici.
  /** Jour : 0 en pleine nuit, 1 en plein jour, couvert ou non. */
  uDay: { value: 0 },
  /** Force du soleil direct, 0 à 1. */
  uSun: { value: 0 },
  /** Lumière du ciel sur ce qui regarde en haut, puis en bas. */
  uSkyUp: { value: new Color().setRGB(0.160, 0.205, 0.320) },
  uSkyDown: { value: new Color().setRGB(0.075, 0.085, 0.118) },
  /** Ciel vu dans une flaque. */
  uMirrorSky: { value: new Color('#0d1524') },
  /** Part de la lumière au sol qui vient des lampes de la ville. */
  uLamps: { value: 1 },
  /** Lampadaires et fenêtres allumés (0 à 1, l'un après l'autre), éclat des enseignes, part des fenêtres qui restent allumées le jour. */
  uGlow: { value: new Vector4(1, 1, 1, 0.26) },
  /** Ciel pris par les vitres éteintes. */
  uGlass: { value: 0 },
  /** Sol : 0 sec, 1 trempé. */
  uWet: { value: 1 },
  /** Les ponts, vus de dessus (`bridge.ts`) : hauteur du tablier, 255 pour `BRIDGE_TOP`, puis présence ; et leur cadre, comme `uMapRect`. */
  uBridge: { value: new DataTexture(new Uint8Array(4), 1, 1) as Texture }, uBridgeRect: { value: new Vector4(1e6, 1e6, 1, 1) },
  /** Éclat de la nappe de brume et de l'image finale. */
  uMistGain: { value: 2.3 },
  uExposure: { value: 1.3 },
  /** Part des volets fermés : Banlieue, Port, Centre-ville. */
  uShut: { value: new Vector3() },
  /** Bâtiments où une lumière reste allumée jour et nuit : x0, z0, x1, z1. */
  uLit: { value: Array.from({ length: 4 }, () => new Vector4(0, 0, -1, -1)) },
  /** Immeuble dont on connaît les habitants : son numéro (`aObj`), hauteur du rez-de-chaussée, d'un étage, et logements connus, un bit chacun (étage x 2, + 1 côté rue). */
  /** Bâtiment ouvert : son milieu, le cosinus et le sinus de son biais, et la moitié de son emprise, façades comprises. 0 : aucun. */
  uOpenAt: { value: new Vector4(0, 0, 1, 0) },
  uOpenHalf: { value: new Vector2() },
  /** Part des fenêtres allumées : bureaux, logements, commerces, lieux de nuit. Voir `hours.ts`. */
  uHours: { value: new Vector4(1, 1, 1, 1) },
  uTower: { value: new Vector4(-9, 3.5, 2.8, 0) },
  /** Direction de la rue, place de son milieu dans cette direction, et logements où l'on veille. */
  uTowerAt: { value: new Vector4(0, 1, 0, 0) },
  /** Intérieur ouvert : ses lampes restent allumées en plein jour. */
  uInside: { value: new Vector4(0, 0, -1, -1) },
  /** Emprise de la maison ouverte, x0, z0, x1, z1 : aucune goutte devant. Vide : x1 < x0. */
  uDry: { value: new Vector4(0, 0, -1, -1) },
  /** Bâtiment ouvert : son numéro (`aObj`), hauteur où il est tranché. Rien au-dessus n'est dessiné. */
  uHome: { value: new Vector2(-9, 99) },
  /** 1 dans un étage de biais : sa dalle couvre tout, le fond des murs coupés ne doit pas dépasser autour. */
  uBare: { value: 0 },
  /** Au volant, écrits par `lower.ts` : numéro du bâtiment (rg) et de l'objet (ba) de chaque point du sol, hauteur où chacun est coupé. */
  uLowMap: { value: EMPTY as Texture },
  uLow: { value: EMPTY as Texture },
  /** 0 : tout est entier, 1 : des volumes sont abaissés, 2 : des objets renversés manquent aussi. */
  uLowOn: { value: 0 },
  /** Vrai modèle qui remplace une version simple à l'image : de 0 à 1, l'un se fond dans l'autre. Voir `SWAP`. */
  uSwap: { value: 0 },
  /** Au volant : place de la voiture, et rayon où un mât qui passe devant devient presque transparent. 0 : aucun. */
  uRide: { value: new Vector3(0, 0, 0) },
} satisfies Record<string, IUniform>;

/** Hauteur où est coupé le volume au-dessus de ce point : bâtiment, ou objet. 99 : entier. */
export const LOW_GLSL = /* glsl */ `
uniform highp sampler2D uLowMap, uLow; uniform float uLowOn; uniform vec4 uLightRect;
float lowAt(vec2 p, bool built) {
  ivec2 at = ivec2(mod(floor((p - uLightRect.xy) * ${LOW_RES}.), ${LOW_RES * SPAN}.));
  vec4 id = texelFetch(uLowMap, at, 0) * 255.;
  int i = int((built ? id.r + id.g * 256. : id.b + id.a * 256.) + .5);
  return i == 0 ? 99. : texelFetch(uLow, ivec2(i, 0), 0).r;
}
`;

/** Hauteur écrite 255 dans `uBridge`, en mètres. */
export const BRIDGE_TOP = 6;

export const COMMON_GLSL = /* glsl */ `
${LOW_GLSL}
uniform float uSwap, uBare, uTime, uCut, uPx, uRain, uHaze, uMist, uDay, uSun, uLamps, uGlass, uWet, uMistGain;
uniform sampler2D uLight, uReveal, uNoise, uSolid, uBridge;
uniform vec4 uBridgeRect, uMapRect, uWorld, uClinic, uHero, uDry, uInside, uGlow, uLit[4], uTower, uTowerAt, uHours, uOpenAt;
uniform vec2 uOpenHalf;
uniform vec2 uShift, uHome;
uniform vec3 uRide, uFog, uFogPort, uFogCentre, uDayFog, uSkyUp, uSkyDown, uMirrorSky, uShut, uBreach, uSlate;
vec4 lightAt(vec2 p) {
  vec4 l = texture2D(uLight, (clamp(p, uWorld.xy + .2, uWorld.zw - .2) - uLightRect.xy) * uLightRect.zw);
  // Sous un toit, les lampes restent allumées en plein jour.
  float inside = step(uInside.x, p.x) * step(uInside.y, p.y) * step(p.x, uInside.z) * step(p.y, uInside.w);
  if (uLamps < .85) inside = max(inside, smoothstep(.5, .9, texture2D(uReveal, clamp((p - uMapRect.xy) * uMapRect.zw, 0., 1.)).g));
  return vec4(l.rgb * mix(uLamps, max(uLamps, .85), inside), l.a);
}
vec4 maskAt(vec2 p) {
  vec2 q = (p - uMapRect.xy) * uMapRect.zw;
  if (q.x < 0. || q.y < 0. || q.x > 1. || q.y > 1.) return vec4(0.);
  return texture2D(uReveal, q);
}
/** Le rayon de la vue passe-t-il, plus loin que \`p\`, par le corps debout en \`at\` ? Distance à ce corps, 99 s'il est devant \`p\`. */
float gapTo(vec3 p, vec2 at) {
  // \`t\` : hauteur où le rayon en est le plus près.
  vec2 g = p.xz + uShift * p.y - at;
  float t = dot(g, uShift) / dot(uShift, uShift);
  return t < p.y - .2 ? length(g - uShift * clamp(t, .1, 1.6)) : 99.;
}
/** Au volant, part effacée de ce qui passe devant la voiture : plus haut qu'elle et au même endroit de l'écran, c'est devant. */
float veil(vec3 p) { return uRide.z > 0. && p.y > 1.9 ? .74 * smoothstep(uRide.z, uRide.z * .7, length(p.xz + uShift * (p.y - .8) - uRide.xy)) : 0.; }
/** Part effacée d'une source de lumière accrochée à un mur ouvert. */
/** Tient au bâtiment dont on voit l'intérieur : une applique ne brille pas sans son mur. */
bool onOpen(vec2 p) { vec2 e = p - uOpenAt.xy; return all(lessThan(abs(vec2(e.x * uOpenAt.z - e.y * uOpenAt.w, e.x * uOpenAt.w + e.y * uOpenAt.z)), uOpenHalf)); }
float opened(vec3 p) { return max(max(smoothstep(.2, .5, maskAt(p.xz + uShift * p.y).r), step(gapTo(p, uBreach.xy), uBreach.z)), uLowOn > .5 ? step(lowAt(p.xz, true), p.y) : 0.) * (1. - veil(p)) + veil(p); }
/** Bâtiment sans intérieur, vu de dessus par une ouverture. */
bool solidAt(vec2 p) {
  ivec2 at = ivec2(mod(floor((p - uLightRect.xy) * ${SOLID_RES}.), ${SOLID_RES * SPAN}.));
  return texelFetch(uSolid, ivec2(at.x >> 2, at.y), 0)[at.x & 3] > .5;
}
/** Quartier : part du Port et du Centre-ville. Hors du cadre, celui du bord. */
vec2 zoneAt(vec2 p) { return texture2D(uReveal, clamp((p - uMapRect.xy) * uMapRect.zw, .003, .997)).ba; }
/** Tablier au-dessus ou au-dessous de \`p\` : sa hauteur, et 1 s'il y en a un. */
vec2 bridgeAt(vec2 p) {
  vec2 q = (p - uBridgeRect.xy) * uBridgeRect.zw;
  return q.x < 0. || q.y < 0. || q.x > 1. || q.y > 1. ? vec2(0.) : texture2D(uBridge, q).rg * vec2(${BRIDGE_TOP}., 1.);
}
/** 1 à l'abri sous un pont : la pluie n'y tombe pas. */
float shelter(vec3 p) { vec2 b = bridgeAt(p.xz); return smoothstep(.35, .75, b.y) * smoothstep(2.4, 3.4, b.x - p.y); }
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
float hash12(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
/** 1 sur le carrelage de l'infirmerie : propre et mat, sans taches ni reflets. */
float clinic(vec3 p) { return p.y < .2 && p.x > uClinic.x && p.z > uClinic.y && p.x < uClinic.z && p.z < uClinic.w ? 1. : 0.; }
float outside(vec2 p) {
  vec2 d = max(uWorld.xy - p, p - uWorld.zw);
  return length(max(d, 0.));
}
/** Le jour, un seul lointain pour toute la carte. */
vec3 fogOf(vec2 z) { return mix(uFog * (1. - z.x - z.y) + uFogPort * z.x + uFogCentre * z.y, uDayFog, uDay); }
vec3 fogged(vec3 c, vec3 p) {
  float f = max(${EDGE_FADE}outside(p.xz)) * .97, uHaze * (.55 + .45 * smoothstep(9., 0., p.y)));
  return f > 0. ? mix(c, fogOf(zoneAt(p.xz)) * (1. + uHaze), f) : c;
}
vec3 ambient(vec3 n) {
  float up = n.y * .5 + .5;
  return mix(uSkyDown, uSkyUp, up);
}
/** Le ciel prend une pointe de la teinte du quartier, surtout la nuit. Le jour, il n'entre pas sous un toit. */
vec3 skyLight(vec3 n, vec3 p) {
  vec4 m = texture2D(uReveal, clamp((p.xz - uMapRect.xy) * uMapRect.zw, .003, .997));
  vec3 sky = mix(ambient(n), mix(vec3(.11, .11, .13), vec3(.24, .26, .31), n.y * .5 + .5), uDay * smoothstep(.5, .9, m.g) * step(p.y, 2.7));
  return sky * (1. + (1. - .6 * uDay) * (m.b * vec3(-.20, .12, .06) + m.a * vec3(.20, .04, .02)));
}
/** Une lampe de la ville est-elle allumée ? Chacune à son tour. */
float lampOn(vec2 p) { float h = hash12(floor(p / 9.) + 3.) * .8; return smoothstep(h, h + .2, uGlow.x); }
/** Pénombre d'un lieu ouvert : sous un demi, l'ombre de la carte de lumière couvre aussi le ciel et le soleil (voir \`toneOf\`). */
float duskIn(vec3 p, vec3 n) { return onOpen(p.xz) ? min(1., lightAt(p.xz + n.xz * .9).a * 2.) : 1.; }
vec3 cityLight(vec3 p, vec3 n) {
  vec4 l = lightAt(p.xz + n.xz * .9);
  float up = max(n.y, 0.);
  float h = mix(1., .10, smoothstep(1.5, 9., p.y));
  return l.rgb * (up > .5 && p.y > 3.2 ? .22 : mix(.75, 1., up)) * h + skyLight(n, p) * mix(.55, 1., l.a);
}
`;

/** Trou de rayon `radius` autour de `at`, dans ce qui passe devant. */
const holeAt = (at: string, radius: string, when = ''): string => `
if (uCut > .5 && ${radius} > .01 && vW.y > .3${when}) {
  float d = gapTo(vW, ${at}), cover = clamp((d - ${radius}) / clamp(fwidth(d), 1e-4, .2) + .5, 0., 1.);
  if (cover <= 0.) discard;
  diffuseColor.a = min(diffuseColor.a, cover);
  cutEdge = max(cutEdge, smoothstep(${radius} + .22, ${radius}, d));
}
`;
/** Trou autour du personnage du joueur, dans les voitures et les meubles. */
export const HOLE_GLSL = holeAt('uHero.xy', '(uHero.w * uHero.z)');

/** Découpe : le fragment cache-t-il quelqu'un ? Un bâtiment (`vObj` > 0,5) ne s'ouvre au personnage que s'il le cache vraiment ; un objet s'efface. */
const CUT_GLSL = /* glsl */ `
float cutEdge = 0.;
if (vObj > .6) {
  float part = fract(vObj + .01), grain = ign(gl_FragCoord.xy);
  if (part > .1 && (part < .24 ? grain < uSwap : grain >= uSwap)) discard;
}
if (abs(vObj - uHome.x) < .5 && vW.y > uHome.y) discard;
if (uLowOn > .5) {
  // Un mur mitoyen est pile entre deux terrains : on lit un peu en dedans.
  vec3 ln = normalize(cross(dFdx(vW), dFdy(vW)) + 1e-9) * (gl_FrontFacing ? 1. : -1.);
  float low = lowAt(vW.xz - ln.xz * (vObj > .5 ? .07 : 0.), vObj > .5);
  // Une cime couvre aussi ce qui est posé dessous (conteneur, abribus) : ce qu'on y lit ne vaut que pour l'arbre, voir TREE.
  if (vObj > .1 && vObj < .5) {
    // Son feuillage devient une trame ; le tronc reste. Une seule couche de feuilles : ni fond noir, ni grain qui s'ajoute.
    float thin = low > 500. ? low - 1000. : 0., leaf = step(diffuseColor.r * 1.05, diffuseColor.g) * step(1.2, vW.y);
    if (thin * leaf > .01) { if (!gl_FrontFacing) discard; diffuseColor.a = min(diffuseColor.a, 1. - .65 * thin); }
    low = 99.;
  } else if (low > 500.) low = 99.;
  if (vW.y > low && (vObj > -.5 || low < 0.)) discard;
}
if (uCut > .5 && vObj > -.5 && vW.y > (vObj > .5 ? 1. : 2.6)) {
  float reveal = maskAt(vW.xz + uShift * vW.y).r;
  // Bord net au pixel près : la couverture alpha du multi-échantillonnage le lisse, sans grain.
  float cover = clamp((.5 - reveal) / max(fwidth(reveal), 1e-4) + .5, 0., 1.), tree = step(.1, vObj) * step(vObj, .5);
  // Un arbre est tramé, jamais coupé en souche.
  cover = max(cover, .3 * tree);
  if (cover <= 0.) discard;
  diffuseColor.a = min(diffuseColor.a, cover);
  cutEdge = smoothstep(.16, .46, reveal) * (1. - tree);
}
// Mâts, feux et leurs lampes : la couverture du multi-échantillonnage les rend transparents, sans grain ni tri.
if (vObj < .1 && uRide.z > 0.) diffuseColor.a = min(diffuseColor.a, 1. - veil(vW));
${holeAt('uBreach.xy', 'uBreach.z', ' && vObj > .5')}
// Haie, clôture, wagon, arbre : ce qui est entre lui et la caméra s'efface doucement jusqu'au sol, sans bord ni trou. Le dedans, noir, part en entier.
if (uCut > .5 && uHero.z > .01 && vObj < .5 && vW.y > .04 && dot(uHero.xy - vW.xz, normalize(uShift)) > (gl_FrontFacing ? .1 : -3.)) {
  vec2 g = vW.xz + uShift * vW.y - uHero.xy;
  float near = uHero.z * smoothstep(uHero.w * 2.1, uHero.w * .9, length(g - uShift * clamp(dot(g, uShift) / dot(uShift, uShift), .1, 1.6)));
  if (!gl_FrontFacing && near > .02) discard;
  diffuseColor.a = min(diffuseColor.a, 1. - .84 * near);
}`;

/**
 * `home` : meubles. `shell` : murs et sols d'un intérieur, `aObj` dit la matière.
 * 0 mur, 1 parquet, 2 carrelage, 3 moquette, 4 marbre, 5 béton, 6 tranche d'un mur coupé.
 */
export type PatchKind = 'city' | 'neon' | 'char' | 'ground' | 'prop' | 'propNeon' | 'home' | 'shell';

const HEAD: Partial<Record<PatchKind, string>> = {
  /** Place dans le repère du plan : le carrelage suit les murs, même de biais. Donnée par `home.ts`. */
  shell: 'varying vec2 vPlan;',
  /** Voir `skin.ts`. `vFx` : coup reçu, présence, contour. */
  char: 'varying vec3 vRim, vFx, vTint; uniform vec4 uPhone; uniform vec3 uPhoneTo;',
  ground: `
uniform sampler2D uMirror; uniform mat4 uMirrorMat; uniform vec2 uMirrorUp, uMirrorRight; uniform float uMirrorOn;
/** 1 sur la peinture de la chaussée : elle reste lisible, même sous l'eau. */
float paint = 0.;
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
  // En séchant, les flaques rétrécissent et le bitume s'éclaircit par plaques.
  float dryness = 1. - uWet, film = smoothstep(0., .45, uWet + (n1.r - .5) * .5 * dryness);
  float puddle = smoothstep(.535, .60, n1.b + (n2.r - .5) * .10 - vObj * .05 - .13 * dryness) * smoothstep(0., .1, uWet);
  float roof = shelter(vW); film *= 1. - roof; puddle *= 1. - roof;
  diffuseColor.rgb *= .62 + .5 * n2.g + .35 * (n1.r - .5);
  if (vObj > .5) {
    vec2 slab = abs(fract(vW.xz) - .5);
    float joint = smoothstep(.5 - max(.022, uPx * 1.1), .5, max(slab.x, slab.y));
    diffuseColor.rgb *= (1. - .42 * joint) * (.86 + .28 * hash12(floor(vW.xz)));
  }
  diffuseColor.rgb *= mix(1.4, mix(mix(.78, .38, puddle), 1., paint), film);`,
  shell: `
  { float kind = floor(vObj + .5), g = texture2D(uNoise, vPlan * .31).g, thin = max(.012, uPx * .7);
    vec2 p = vPlan;
    if (kind < .5) {
      // Soubassement plus sombre, filet clair au-dessus.
      float along = vPlan.x + vPlan.y;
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
  outgoingLight += pow(1. - abs(normal.z), 3.) * lightAt(vW.xz + wn.xz * 1.2).rgb * .10;
  outgoingLight *= duskIn(vW, wn);`;

const LIT: Record<PatchKind, string> = {
  city: `
  vec3 wn = inverseTransformDirection(normal, viewMatrix);
  outgoingLight += diffuseColor.rgb * cityLight(vW, wn);
  outgoingLight *= mix(.6, 1., smoothstep(0., 1.4, vW.y + step(.5, wn.y)));
  outgoingLight += wn.y > .4 && (vObj < .1 || vObj > .5) && abs(vObj - 9001.) > .5 ? vec3(.010, .014, .022) * texture2D(uNoise, vW.xz * .12).b * 1.6 * (1. - clinic(vW)) : vec3(0.);
  // Dedans, un bâtiment fermé n'a rien à montrer : un fond uni, pas un vide.
  if (!gl_FrontFacing && solidAt(vW.xz)) outgoingLight = uSlate;
  outgoingLight = mix(outgoingLight, uSlate * .3, .94 * cutEdge);`,
  prop: PROP_LIT,
  home: `${PROP_LIT}
  outgoingLight *= 1. - .8 * cutEdge;`,
  shell: `
  vec3 wn = inverseTransformDirection(normal, viewMatrix);
  outgoingLight += diffuseColor.rgb * cityLight(vW, wn) * 1.1;
  outgoingLight *= duskIn(vW, wn);
  outgoingLight *= 1. - .8 * cutEdge;`,
  neon: `
  float sat = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b)) - min(outgoingLight.r, min(outgoingLight.g, outgoingLight.b));
  float tube = smoothstep(.84, .94, sat);
  // Ampoule de lampadaire : ambre, en hauteur, hors d'un bâtiment. Le jour elle s'éteint, dans le reflet aussi.
  vec3 hue = outgoingLight;
  float bulb = step(vObj, .5) * step(4.6, vW.y) * step(hue.g, hue.r) * step(hue.r * .2, hue.g) * step(hue.b, hue.r * .6);
  // Ampoule blanche du Quartier d'affaires : pâle et froide, elle aussi hors d'un bâtiment.
  float pale = step(vObj, .5) * step(3., vW.y) * step(sat, .55) * step(hue.r, hue.b);
  // Ampoule de porche, marquée à la lecture du modèle (findBulbs) : elle ne s'éteint pas avec les fenêtres.
  pale = max(pale, step(.7, fract(vMapUv.x * 8.)));
  bulb = max(bulb, pale);
  float burning = lampOn(vW.xz);
  tube *= mix(1., burning, bulb);
  // Lettres en relief : seule la face brille, la tranche reste sombre et sépare les traits.
  vec3 gn = normalize(cross(dFdx(vW), dFdy(vW)));
  // La tranche est marquée à la lecture du modèle (markEdges) : l'enseigne se lit pareil quel que soit le côté où le bâtiment regarde.
  float edgeOn = min(vObj, 1.) * tube * step(fract(vMapUv.x * 8.), .3);
  outgoingLight *= 1. - .86 * edgeOn;
  // Le jour, quelques fenêtres restent allumées. Tirées par pan de façade, pour qu'une fenêtre ne soit jamais coupée en deux.
  vec2 pane = floor(vec2(vW.x + vW.z, vW.y * 1.02) / 3.);
  float window = (1. - tube) * (1. - bulb), turn = hash12(pane + 5.) * .85;
  float awake = window * step(1. - uGlow.w, hash12(pane + 11.)) * step(vW.y, vObj > .6 ? 200. : 40.) * step(hue.b, hue.r * 1.02);
  // L'usage du bâtiment est la hauteur dans la case de palette (hours.ts). Hors d'un bâtiment, tout suit la nuit.
  float use = fract(vMapUv.y * 8.), hours = use < .35 ? uHours.x : use < .6 ? uHours.y : use < .8 ? uHours.z : uHours.w;
  float open = vObj > .5 ? smoothstep(turn, turn + .04, hours) : smoothstep(turn, turn + .15, uGlow.y);
  // Lumière restée allumée chez quelqu'un qui ne répond plus.
  for (int i = 0; i < 4; i++) if (vW.x > uLit[i].x && vW.z > uLit[i].y && vW.x < uLit[i].z && vW.z < uLit[i].w) { open = max(open, step(.45, hash12(pane + 23.))); }
  // Immeuble où l'on monte : une fenêtre éclairée veut dire que quelqu'un y est.
  if (abs(vObj - uTower.x) < .5 && vW.y > uTower.y) {
    float bit = exp2(floor((vW.y - uTower.y) / uTower.z) * 2. + step(uTowerAt.z, dot(vW.xz, uTowerAt.xy)));
    if (mod(floor(uTower.w / bit + .001), 2.) > .5) {
      float here = step(.5, mod(floor(uTowerAt.w / bit + .001), 2.));
      open = here * smoothstep(.05, .3, uGlow.y) * step(.3, hash12(pane + 31.));
      awake *= here;
    }
  }
  float buzz = step(.985, hash12(vec2(floor(uTime * 14.), floor(vW.x * .1) + floor(vW.z * .1) * 7.)));
  outgoingLight *= mix(.85, 2.0, max(tube, pale)) * (1. - .55 * buzz * tube) * (1. - .94 * cutEdge) * mix(mix(mix(mix(.07, .62, awake), mix(1., .32, uDay), open), uGlow.z, tube), mix(.07, 1., burning), bulb);
  // Une fenêtre éteinte est du verre gris qui prend le ciel.
  outgoingLight += uSkyUp * .155 * (1. - tube) * (1. - awake) * (1. - open * window) * uGlass * (1. - cutEdge);
  // Quartier qui a peur du joueur : volets fermés, une lame claire sur deux.
  float shut = window * step(.5, vObj) * step(abs(gn.y), .5) * step(hash12(pane + 41.), dot(vec3(1. - zoneAt(vW.xz).x - zoneAt(vW.xz).y, zoneAt(vW.xz)), uShut));
  if (shut > .5) {
    float slat = smoothstep(.12, .3, abs(fract(vW.y * 6.) - .5)), wide = smoothstep(.17, .04, fwidth(vW.y * 6.));
    outgoingLight = vec3(.135, .125, .115) * mix(.8, .45 + .75 * slat, wide) * (cityLight(vW, gn) + .5 * uSun) * (1. - .94 * cutEdge);
  }`,
  propNeon: `
  // Vert de la palette : poussé au-delà du blanc, il virait au turquoise. On lui ôte du bleu, il reste le vert de l'équipe.
  float green = step(outgoingLight.r * 3., outgoingLight.g) * step(outgoingLight.b * 2., outgoingLight.g);
  outgoingLight *= mix(vec3(1.8), vec3(1.5, 1.15, .62), green);`,
  char: `
  vec3 wn = inverseTransformDirection(normal, viewMatrix);
  float rim = pow(1. - clamp(normal.z, 0., 1.), 2.6);
  outgoingLight += diffuseColor.rgb * (cityLight(vW, wn) * 1.25 + .22 + .22 * max(normal.z, 0.));
  // Lueur du téléphone sur son visage, sa main et sa poitrine : une lampe qui n'existe que pour les personnages.
  if (uPhone.w > 0.) {
    vec3 toward = uPhone.xyz - vW; float far = length(toward); toward /= max(far, 1e-3);
    outgoingLight += (diffuseColor.rgb * .85 + .06) * vec3(.62, .92, 1.3) * uPhone.w * 1.8 * smoothstep(.95, .12, far)
      * (.25 + .75 * max(dot(wn, toward), 0.)) * smoothstep(-.1, .6, dot(-toward, uPhoneTo));
  }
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
  outgoingLight += diffuseColor.rgb * (lm.rgb * 1.15 + skyLight(vec3(0., 1., 0.), vW) * mix(.45, 1., lm.a));
  vec2 rip = puddle * uRain * ripples(vW.xz);
  vec3 refl = vec3(0.);
  if (film < .01) refl = vec3(0.);
  // De jour, le sol mouillé fonce et ne rend qu'un peu de ciel : aucune façade ne s'y voit.
  else if (uMirrorOn > .5 && uDay < .98) {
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
    refl = mix(refl / sum, uMirrorSky, smoothstep(.2, .9, uDay));
  } else {
    refl = lm.rgb * .30 + mix(fogOf(zoneAt(vW.xz)), uMirrorSky, uDay);
  }
  float wet = mix(.30 + .25 * smoothstep(.35, .75, grain), .82, puddle) * mix(1., .72, vObj);
  wet *= mix(1., mix(.34, .14, puddle), uDay) * mix(1., .4, paint);
  // Le mur du quai ne reflète pas comme le sol.
  wet *= mix(.12, 1., step(.5, inverseTransformDirection(normal, viewMatrix).y));
  outgoingLight += refl * wet * film;
  outgoingLight += lm.rgb * (rip.x + rip.y) * .10 * puddle + lm.rgb * pow(grain, 6.) * .14 * film;
  if (uBare < .5 && uCut > .5 && (maskAt(vW.xz).r > .3 || gapTo(vW + vec3(0., 9., 0.) - vec3(uShift.x, 0., uShift.y) * 9., uBreach.xy) < uBreach.z + .3) && solidAt(vW.xz)) outgoingLight = uSlate;`,
};

/** La matière du sol mouillé, pour ce qui n'est pas le sol : le tablier des ponts. Sans la coupe des bâtiments. */
export const WET = { head: HEAD.ground!, albedo: ALBEDO.ground!, lit: LIT.ground.slice(0, LIT.ground.indexOf('if (uBare < .5')) };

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
