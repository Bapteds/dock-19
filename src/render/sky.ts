/**
 * Le ciel : couleur et direction de la lumière, ombres, brume, pluie, sol mouillé, éclairs, éclairage de la ville.
 * Tout vient de `city.skyOf`. En pleine nuit, chaque valeur est exactement celle de la V3 : la nuit garde son image.
 */
import { Color, DirectionalLight, Vector3, type WebGLRenderer } from 'three';
import { litAt } from './hours';
import { clockOf, daylightOf, rainOf, skyOf } from '../core/city';
import { V4_OPEN } from '../core/query';
import type { GameState, WeatherId } from '../core/types';
import { CITY } from '../data';
import { REFLECT_LAYER, U } from './shared';

/** Réglages d'image de chaque temps : nappe de brume, voile général. */
const AIR: Record<WeatherId, { mist: number; haze: number }> = {
  pluie: { mist: 1, haze: 0 }, averse: { mist: 1.1, haze: 0.05 }, brume: { mist: 2, haze: 0.26 }, accalmie: { mist: 0.7, haze: 0 },
  degage: { mist: 0.12, haze: 0 }, nuages: { mist: 0.35, haze: 0 }, orage: { mist: 1.2, haze: 0.06 },
};
/** De la pluie de la simulation (0,6 : pluie, 1 : averse) à celle de l'image, 1 pour une pluie ordinaire. */
const rainDrawn = (r: number): number => (r <= 0.6 ? r / 0.6 : 1 + (r - 0.6) * 1.75);

type Rgb = readonly [number, number, number];
/** Ciel dégagé à une heure donnée : soleil (couleur, force), lumière d'en haut, d'en bas, lointain. Valeurs linéaires. */
interface Key { at: number; sun: Rgb; power: number; up: Rgb; down: Rgb; fog: Rgb }
const linear = (hex: string): Rgb => { const c = new Color(hex); return [c.r, c.g, c.b]; };
const key = (at: number, sun: string, power: number, up: Rgb, down: Rgb, fog: string): Key => ({ at, sun: linear(sun), power, up, down, fog: linear(fog) });
const NIGHT_UP: Rgb = [0.160, 0.205, 0.320], NIGHT_DOWN: Rgb = [0.075, 0.085, 0.118];
/** Fond gris-bleu d'un bâtiment sans intérieur, vu par une ouverture. */
const SLATE_NIGHT = new Color('#141d2b'), SLATE_DAY = new Color('#36434f');
const MOON = '#8fb2ff', MOON_POWER = 0.95, MOON_AT = new Vector3(-34, 62, 26);
const KEYS: readonly Key[] = [
  key(5.6, '#ff9a80', 0, NIGHT_UP, NIGHT_DOWN, '#0d1524'),
  // Aube : fraîche et pâle. Ciel bleu à peine rosé, puis un soleil doré très clair, ombres bleues.
  key(6.4, '#ffb4a2', 0.25, [0.32, 0.35, 0.50], [0.16, 0.16, 0.22], '#7d80a4'),
  key(6.8, '#ffbb9c', 2.4, [0.37, 0.40, 0.56], [0.19, 0.19, 0.26], '#a29fc0'),
  key(7.5, '#ffc582', 5.2, [0.39, 0.46, 0.63], [0.21, 0.22, 0.28], '#b0b2ce'),
  key(8.6, '#ffcfa4', 4.2, [0.42, 0.50, 0.68], [0.23, 0.23, 0.27], '#a3afc2'),
  key(10.5, '#ffeccd', 5.0, [0.45, 0.53, 0.68], [0.28, 0.27, 0.26], '#a4bbcd'),
  key(13, '#fff3dc', 5.5, [0.47, 0.56, 0.71], [0.31, 0.29, 0.27], '#a6c1d4'),
  key(16, '#ffe9c4', 5.0, [0.45, 0.52, 0.66], [0.28, 0.26, 0.25], '#acb9c2'),
  // Crépuscule : orange franc sur tout ce que le soleil touche, violet dans les ombres seulement, puis partout après le coucher.
  key(17.4, '#ffc684', 5.4, [0.44, 0.43, 0.54], [0.27, 0.23, 0.23], '#c9a184'),
  key(18.3, '#ff9a4a', 9.8, [0.50, 0.39, 0.46], [0.27, 0.19, 0.20], '#d08a5c'),
  key(18.9, '#ff8038', 8.4, [0.44, 0.32, 0.44], [0.25, 0.16, 0.20], '#b86a55'),
  key(19.3, '#ff6c38', 4.2, [0.38, 0.28, 0.45], [0.20, 0.13, 0.20], '#7d4a68'),
  // Le relais de la lune, sans saut : `MOON_BACK`.
  key(19.8, '#ff6c38', 0.45, [0.27, 0.24, 0.38], [0.13, 0.11, 0.16], '#3f2f48'),
  key(20.3, '#ff5f38', 0, NIGHT_UP, NIGHT_DOWN, '#0d1524'),
];
/** Le soleil ne descend jamais plus bas : les ombres resteraient sans fin. */
const LOWEST = 0.33, HIGHEST = 1.08;
/** Il se couche au sud-ouest : à l'ouest pile, il n'éclairerait que des façades dos à la vue. Part gardée de son cap de la simulation. */
const SETTING = 0.6;
/** Entre ces deux heures, la lune laisse la place au soleil, puis revient. */
const MOON_GONE = [5.7, 6.4] as const, MOON_BACK = [19.5, 20.4] as const;
/** Lumière de la simulation à midi sous une pluie ordinaire : avant la V4, l'image y est en plein jour. */
const FULL_DAY = 0.75;
/** Tubes éteints : la couleur du verre reste. */
const SIGN_OFF = 0.13;
/** Jour, en secondes : les ampoules s'allument l'une après l'autre, puis les enseignes, puis les fenêtres. */
const BULBS = 4, SIGNS = 7, WINDOWS = 22;
/** Un éclair est possible une fois par tranche de tant de secondes. */
const BOLT_EVERY = 8;

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const mix3 = (a: Rgb, b: Rgb, t: number): Rgb => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const gain = (c: Rgb, k: number): Rgb => [c[0] * k, c[1] * k, c[2] * k];
const luma = (c: Rgb) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
const hash = (n: number) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };

/** Instant du dernier éclair avant `now`, null s'il n'y en a pas eu depuis longtemps. Même réponse pour l'image et pour le son. */
export function lastBolt(now: number, thunder: number): { at: number; force: number } | null {
  for (let i = Math.floor(now / BOLT_EVERY), k = 0; k < 2; i--, k++) {
    if (hash(i) > thunder * 0.62) continue;
    const at = (i + 0.1 + 0.8 * hash(i + 0.5)) * BOLT_EVERY;
    if (at <= now) return { at, force: 0.55 + 0.45 * hash(i + 0.25) };
  }
  return null;
}
/** Deux battements, le second plus faible, puis plus rien. */
function flash(now: number, thunder: number): number {
  const bolt = thunder > 0.05 ? lastBolt(now, thunder) : null;
  if (!bolt) return 0;
  const t = now - bolt.at, beat = (from: number, length: number) => (t < from ? 0 : Math.exp(-(t - from) / length));
  return t > 1.2 ? 0 : bolt.force * Math.min(1, beat(0, 0.07) + 0.6 * beat(0.17, 0.16));
}

export class Sky {
  readonly light = new DirectionalLight(MOON, MOON_POWER);
  /** Vers le soleil ou la lune, longueur comprise : c'est là que se place la source. */
  private from = MOON_AT.clone();
  private fog = new Color();
  private mirror = new Color();
  private lastNow: number | null = null;
  private lamps = { bulbs: 1, signs: 1, windows: 1 };

  constructor() {
    const { light } = this;
    light.castShadow = true;
    light.shadow.mapSize.set(2048, 2048);
    light.shadow.bias = -0.0006;
    light.shadow.normalBias = 0.05;
    light.layers.enable(REFLECT_LAYER);
  }

  /** `state` null : le menu, toujours une nuit de pluie. */
  update(state: GameState | null, realDt: number): void {
    const now = state?.time.now ?? null;
    // Partie chargée, peine passée, horloge avancée : l'image saute avec elle.
    const snap = this.lastNow === null || now === null || now < this.lastNow || now - this.lastNow > 5;
    this.lastNow = now;
    this.air(state, realDt, snap);
    if (state && V4_OPEN) this.living(state, realDt, snap); else this.plain(state, realDt);
  }

  /** Le temps qu'il fait, sans à-coup : le passage suit l'horloge de la simulation, l'image suit le passage. */
  private air(state: GameState | null, realDt: number, snap: boolean): void {
    const w = state?.city.weather, from = AIR[w?.current ?? 'pluie'], to = AIR[w?.next ?? 'pluie'];
    const t = w ? clamp((state.time.now - w.changesAt) / CITY.weather.transition) : 0, s = t * t * (3 - 2 * t), k = snap ? 1 : 1 - Math.exp(-realDt * 1.5);
    // Une brume légère au lever du jour, quand le temps est clair.
    const dawn = state && V4_OPEN ? this.dawnMist(clockOf(state.time.now).hour) : 0;
    // La nappe de jour est claire : à force égale, elle effacerait la rue.
    const thin = state && V4_OPEN ? U.uDay.value : 0;
    const goals = { mist: Math.max(mix(from.mist, to.mist, s), dawn * 0.6), haze: Math.max(mix(from.haze, to.haze, s), dawn * 0.05) };
    U.uRain.value += ((state ? rainDrawn(rainOf(state)) : 1) - U.uRain.value) * k;
    U.uMist.value += (goals.mist * (1 - 0.45 * thin) - U.uMist.value) * k;
    U.uHaze.value += (goals.haze * (1 - 0.4 * thin) - U.uHaze.value) * k;
  }
  private dawnMist(hour: number): number { return smooth(5.8, 6.8, hour) * (1 - smooth(7.6, 9, hour)); }

  /** Avant la V4 : la nuit, ou un jour gris d'orage. */
  private plain(state: GameState | null, realDt: number): void {
    const goal = state ? Math.min(1, daylightOf(state) / FULL_DAY) : 0, day = U.uDay;
    day.value += (goal - day.value) * (Math.abs(goal - day.value) > 0.5 ? 1 : 1 - Math.exp(-realDt * 2));
    const d = day.value;
    this.lamps = { bulbs: 1 - d, signs: 1, windows: 1 - d };
    U.uGlow.value.set(1 - d, 1 - d, 1 - 0.1 * d, 0.26);
    U.uHours.value.setScalar(1 - d);
    U.uLamps.value = 1 - 0.8 * d;
    U.uGlass.value = d;
    U.uSun.value = 0;
    U.uWet.value = 1;
    U.uMistGain.value = 2.3;
    U.uExposure.value = 1.3 + 0.12 * d;
    U.uDayFog.value.set('#3c4857');
    this.fog.lerpColors(U.uFog.value, U.uDayFog.value, d);
    this.mirror.copy(this.fog);
    this.paint(mix3(NIGHT_UP, [0.385, 0.455, 0.565], d), mix3(NIGHT_DOWN, [0.170, 0.190, 0.230], d));
    this.light.color.lerpColors(new Color(MOON), new Color('#c9d2e0'), d);
    this.light.intensity = MOON_POWER - 0.35 * d;
    this.from.copy(MOON_AT);
  }

  private living(state: GameState, realDt: number, snap: boolean): void {
    const sky = skyOf(state), { now } = state.time, { hour } = clockOf(now);
    const at = KEYS.findIndex((k) => k.at > hour), a = KEYS[at < 0 ? KEYS.length - 1 : Math.max(0, at - 1)], b = KEYS[at < 0 ? KEYS.length - 1 : at];
    const t = a === b ? 0 : clamp((hour - a.at) / (b.at - a.at));
    // Part du jour : 0 pile toute la nuit, 1 dès que le soleil est franchement levé.
    const day = smooth(5.6, 7.6, hour) * (1 - smooth(18.4, 20.3, hour));
    const bolt = state.time.paused ? 0 : flash(now, sky.thunder);

    // Nuages : le soleil se voile, le ciel perd sa couleur. Pluie et orage l'assombrissent.
    const cover = smooth(0.15, 0.92, sky.clouds), grey = 0.85 * smooth(0.3, 0.95, sky.clouds);
    const dark = 1 - 0.20 * Math.min(1, sky.rain * 1.5) - 0.12 * smooth(0.8, 1, sky.clouds) - 0.26 * sky.thunder;
    const passing = 1 - 0.4 * smooth(0.2, 0.5, sky.clouds) * (0.5 + 0.5 * Math.sin(now * 0.11) * Math.sin(now * 0.047 + 2));
    const veil = (c: Rgb, tone: Rgb): Rgb => gain(mix3(c, gain(tone, luma(c)), grey * day), mix(1, dark, day));
    const up = mix3(veil(mix3(a.up, b.up, t), [0.92, 1.02, 1.13]), [0.9, 1.0, 1.25], bolt * 0.62), down = mix3(veil(mix3(a.down, b.down, t), [0.94, 1.01, 1.1]), [0.4, 0.45, 0.6], bolt * 0.6);
    const fog = mix3(veil(mix3(a.fog, b.fog, t), [0.9, 1.02, 1.14]), [0.5, 0.58, 0.75], bolt * 0.35);
    // Un jour couvert garde une lumière du dessus, douce : sans elle, les volumes s'aplatissent.
    const sun = mix(a.power, b.power, t) * mix(1, 0.17, cover) * mix(1, passing, 1 - cover) * mix(1, dark, cover);
    const moon = MOON_POWER * (hour > 12 ? smooth(...MOON_BACK, hour) : 1 - smooth(...MOON_GONE, hour));

    const { light } = this;
    if (sun > moon) {
      const tone = mix3(a.sun, b.sun, t), pale = gain([0.93, 0.98, 1.06], luma(tone));
      const c = mix3(tone, pale, grey);
      light.color.setRGB(c[0], c[1], c[2]);
      light.intensity = sun;
      const lift = LOWEST + (HIGHEST - LOWEST) * (hour >= 7 && hour < 19 ? sky.sun.height : 0), flat = Math.cos(lift);
      // Avant 7 h et après 19 h, `sun` décrit déjà la lune : le soleil reste au bord du ciel.
      const heading = hour < 7 ? Math.PI / 2 : hour >= 19 ? (-Math.PI / 2) * SETTING : sky.sun.heading * (hour > 13 ? SETTING : 1);
      this.from.set(Math.sin(heading) * flat, Math.sin(lift), Math.cos(heading) * flat).multiplyScalar(90);
    } else {
      light.color.set(MOON);
      light.intensity = moon;
      this.from.copy(MOON_AT);
    }
    // Le soleil est cinq fois plus fort que la lune : le moindre défaut d'ombre se verrait en bandes sur la chaussée.
    light.shadow.bias = sun > moon ? -0.0011 : -0.0006;
    light.shadow.normalBias = sun > moon ? 0.14 : 0.05;
    light.intensity += bolt * 1.6;

    this.switchLamps(sky.lamps, realDt, snap);
    const { bulbs, signs, windows } = this.lamps;
    // Sous un ciel noir en plein jour, plus de fenêtres restent allumées.
    U.uGlow.value.set(bulbs, windows, mix(SIGN_OFF, 1, signs), 0.05 + 0.3 * (1 - dark));
    litAt(hour, windows * day, U.uHours.value);
    U.uLamps.value = bulbs * (1 - 0.45 * day * mix(1, 0.4, 1 - dark));
    U.uGlass.value = day;
    U.uDay.value = day;
    U.uSun.value = clamp(sun / 4.5) * day;
    const k = snap ? 1 : 1 - Math.exp(-realDt);
    U.uWet.value += (sky.wet - U.uWet.value) * k;
    U.uMistGain.value = mix(2.3, 1.12, day);
    U.uExposure.value = mix(1.3, 1.16, day);
    U.uDayFog.value.setRGB(fog[0], fog[1], fog[2]);
    this.fog.lerpColors(U.uFog.value, U.uDayFog.value, day);
    // Le bitume mouillé rend une part du ciel : à midi, tout le ciel le blanchirait.
    this.mirror.copy(this.fog).multiplyScalar(mix(1, 0.42, day));
    this.paint(up, down);
  }

  private switchLamps(on: number, realDt: number, snap: boolean): void {
    for (const [name, time] of [['bulbs', BULBS], ['signs', SIGNS], ['windows', WINDOWS]] as const) {
      const was = this.lamps[name], step = snap ? 1 : realDt / time;
      this.lamps[name] = was + Math.min(step, Math.max(-step, on - was));
    }
  }
  private paint(up: Rgb, down: Rgb): void {
    U.uSkyUp.value.setRGB(up[0], up[1], up[2]);
    U.uSkyDown.value.setRGB(down[0], down[1], down[2]);
    U.uMirrorSky.value.copy(this.mirror);
    U.uSlate.value.lerpColors(SLATE_NIGHT, SLATE_DAY, U.uDay.value);
  }

  /** Fond de l'image, puis celui du reflet. */
  clear(gl: WebGLRenderer, mirror: boolean): void { gl.setClearColor(mirror ? this.mirror : this.fog, 1); }

  /** Cadre l'ombre sur ce que montre la caméra. */
  frame(target: { x: number; z: number }, reach: number): void {
    const { light } = this, cam = light.shadow.camera, far = this.from.equals(MOON_AT) ? 150 : 190;
    if (Math.abs(cam.right - reach) > 0.5 || cam.far !== far) {
      cam.left = -reach; cam.right = reach; cam.top = reach; cam.bottom = -reach; cam.near = 1; cam.far = far;
      cam.updateProjectionMatrix();
    }
    // Calé sur la grille de l'ombre pour éviter le scintillement en déplacement.
    const texel = (reach * 2) / 1024, x = Math.round(target.x / texel) * texel, z = Math.round(target.z / texel) * texel;
    light.target.position.set(x, 0, z);
    light.position.set(x + this.from.x, this.from.y, z + this.from.z);
  }
  dispose(): void { this.light.shadow.dispose(); }
}
