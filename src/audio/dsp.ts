/**
 * Synthèse hors temps réel : chaque son est dessiné une fois dans un tableau, puis rejoué.
 * Aucun oscillateur ne tourne pendant la partie, et l'attaque est précise à l'échantillon.
 */

/** Bruit blanc commun à toutes les recettes, calculé une seule fois. */
const NOISE_SIZE = 1 << 17;
let noiseTable: Float32Array | null = null;
function whiteNoise(): Float32Array {
  if (!noiseTable) {
    noiseTable = new Float32Array(NOISE_SIZE);
    for (let i = 0; i < NOISE_SIZE; i++) noiseTable[i] = Math.random() * 2 - 1;
  }
  return noiseTable;
}

export const rand = (min: number, max: number) => min + Math.random() * (max - min);
/** Variation relative : `around(100, 0.1)` donne 90 à 110. */
export const around = (value: number, spread: number) => value * rand(1 - spread, 1 + spread);
export const midi = (note: number) => 440 * 2 ** ((note - 69) / 12);

export type Shape = 'sinus' | 'triangle' | 'carre' | 'scie';
const WAVE_SIZE = 4096;
const waves = new Map<string, Float32Array>();
/** Une période, en somme d'harmoniques limitée : pas de repliement. */
function waveTable(shape: Shape, maxHarmonic: number): Float32Array {
  const top = shape === 'sinus' ? 1 : Math.max(1, Math.min(9, maxHarmonic));
  const key = shape + top;
  let table = waves.get(key);
  if (!table) {
    table = new Float32Array(WAVE_SIZE + 1);
    for (let i = 0; i <= WAVE_SIZE; i++) {
      const p = (2 * Math.PI * i) / WAVE_SIZE;
      let v = 0;
      for (let h = 1; h <= top; h += shape === 'scie' ? 1 : 2) {
        if (shape === 'triangle') v += ((h % 4 === 1 ? 1 : -1) * Math.sin(h * p)) / (h * h);
        else v += Math.sin(h * p) / h;
      }
      table[i] = v * (shape === 'carre' ? 1.1 : shape === 'scie' ? 0.6 : shape === 'triangle' ? 0.81 : 1);
    }
    waves.set(key, table);
  }
  return table;
}

export interface NoiseLayer {
  at?: number;
  gain: number;
  /** Montée en secondes. */
  attack?: number;
  /** Durée du plateau avant la chute. */
  hold?: number;
  /** Constante de temps de la chute : -8,7 dB à chaque `decay`. */
  decay: number;
  filter?: 'lp' | 'hp' | 'bp';
  /** Fréquence de coupure au départ, puis valeur visée. */
  from?: number;
  to?: number;
  sweep?: number;
  q?: number;
}
export interface ToneLayer {
  at?: number;
  gain: number;
  attack?: number;
  hold?: number;
  decay: number;
  from: number;
  to?: number;
  sweep?: number;
  shape?: Shape;
  /** Modulation de fréquence : rapport et indice, l'indice chute avec `fmDecay`. */
  fm?: { ratio: number; index: number; decay: number };
  vibrato?: { rate: number; depth: number };
}

/** Voix : source glottique passée dans des formants. Cris, rires, rumeur de foule, chiens. */
export interface VoiceLayer {
  at?: number;
  gain: number;
  attack: number;
  hold: number;
  decay: number;
  from: number;
  to?: number;
  sweep?: number;
  /** [fréquence au départ, à la fin, niveau, Q]. */
  formants: readonly (readonly [number, number, number, number])[];
  /** Part de souffle, 0 à 1. */
  breath?: number;
  /** Tremblement irrégulier de la hauteur, en fraction. */
  rough?: number;
}

export class Sketch {
  readonly data: Float32Array<ArrayBuffer>;
  readonly rate: number;

  constructor(seconds: number, rate: number) {
    this.rate = rate;
    this.data = new Float32Array(Math.max(1, Math.ceil(seconds * rate)));
  }

  noise(layer: NoiseLayer): this {
    const { data, rate } = this;
    const table = whiteNoise();
    const { at = 0, gain, attack = 0, hold = 0, decay, filter, from = 1000, to = from, sweep = 0.05, q = 0.7 } = layer;
    const start = Math.max(0, Math.floor(at * rate));
    const end = Math.min(data.length, start + Math.ceil((attack + hold + decay * 8) * rate));
    const attackN = attack * rate;
    const holdN = attackN + hold * rate;
    const fall = Math.exp(-1 / (decay * rate));
    let cursor = Math.floor(Math.random() * NOISE_SIZE);
    let env = 1;
    let ic1 = 0, ic2 = 0, a1 = 0, a2 = 0, a3 = 0;
    const k = 1 / q;
    for (let i = start; i < end; i++) {
      const n = i - start;
      if (filter && (n & 15) === 0) {
        const cut = Math.min(rate * 0.45, to + (from - to) * Math.exp(-n / rate / sweep));
        const g = Math.tan((Math.PI * cut) / rate);
        a1 = 1 / (1 + g * (g + k));
        a2 = g * a1;
        a3 = g * a2;
      }
      let v = table[cursor]!;
      cursor = (cursor + 1) & (NOISE_SIZE - 1);
      if (filter) {
        const v3 = v - ic2;
        const v1 = a1 * ic1 + a2 * v3;
        const v2 = ic2 + a2 * ic1 + a3 * v3;
        ic1 = 2 * v1 - ic1;
        ic2 = 2 * v2 - ic2;
        v = filter === 'lp' ? v2 : filter === 'bp' ? v1 * k : v - k * v1 - v2;
      }
      let e = env;
      if (n < attackN) e = n / attackN;
      else if (n >= holdN) env *= fall;
      data[i]! += v * e * gain;
    }
    return this;
  }

  tone(layer: ToneLayer): this {
    const { data, rate } = this;
    const { at = 0, gain, attack = 0.001, hold = 0, decay, from, to = from, sweep = 0.03, shape = 'sinus', fm, vibrato } = layer;
    const start = Math.max(0, Math.floor(at * rate));
    const end = Math.min(data.length, start + Math.ceil((attack + hold + decay * 8) * rate));
    const attackN = attack * rate;
    const holdN = attackN + hold * rate;
    const fall = Math.exp(-1 / (decay * rate));
    const glide = Math.exp(-1 / (sweep * rate));
    let extra = from - to;
    let env = 1, phase = 0, modPhase = 0;
    // L'indice est donné en radians, la phase est comptée en tours.
    let index = (fm?.index ?? 0) / (2 * Math.PI);
    const sine = waveTable('sinus', 1);
    const wave = waveTable(shape, Math.floor((rate * 0.45) / Math.max(from, to)));
    const indexFall = fm ? Math.exp(-1 / (fm.decay * rate)) : 1;
    for (let i = start; i < end; i++) {
      const n = i - start;
      let f = to + extra;
      extra *= glide;
      if (vibrato) f *= 1 + vibrato.depth * Math.sin((2 * Math.PI * vibrato.rate * n) / rate);
      phase += f / rate;
      phase -= Math.floor(phase);
      let p = phase;
      if (fm) {
        modPhase += (f * fm.ratio) / rate;
        modPhase -= Math.floor(modPhase);
        p += index * sine[(modPhase * WAVE_SIZE) | 0]!;
        index *= indexFall;
        p -= Math.floor(p);
      }
      const x = p * WAVE_SIZE;
      const k = x | 0;
      const v = wave[k]! + (wave[k + 1]! - wave[k]!) * (x - k);
      let e = env;
      if (n < attackN) e = n / attackN;
      else if (n >= holdN) env *= fall;
      data[i]! += v * e * gain;
    }
    return this;
  }

  voice(layer: VoiceLayer): this {
    const { data, rate } = this;
    const table = whiteNoise();
    const { at = 0, gain, attack, hold, decay, from, to = from, sweep = 0.1, formants, breath = 0.15, rough = 0.02 } = layer;
    const start = Math.max(0, Math.floor(at * rate));
    const length = attack + hold + decay * 7;
    const end = Math.min(data.length, start + Math.ceil(length * rate));
    const attackN = attack * rate;
    const holdN = attackN + hold * rate;
    const fall = Math.exp(-1 / (decay * rate));
    const glide = Math.exp(-1 / (sweep * rate));
    const bands = formants.map(([a, b, level, q]) => ({ a, b, level, k: 1 / q, ic1: 0, ic2: 0, a1: 0, a2: 0, a3: 0 }));
    let cursor = Math.floor(Math.random() * NOISE_SIZE);
    let extra = from - to, env = 1, phase = 0, wobble = 0;
    for (let i = start; i < end; i++) {
      const n = i - start;
      if ((n & 15) === 0) {
        wobble = wobble * 0.9 + (Math.random() - 0.5) * rough;
        const t = Math.min(1, n / rate / (attack + hold + decay));
        for (const b of bands) {
          const g = Math.tan((Math.PI * Math.min(rate * 0.45, b.a + (b.b - b.a) * t)) / rate);
          b.a1 = 1 / (1 + g * (g + b.k));
          b.a2 = g * b.a1;
          b.a3 = g * b.a2;
        }
      }
      const step = ((to + extra) * (1 + wobble)) / rate;
      extra *= glide;
      phase += step;
      if (phase >= 1) phase -= 1;
      // Dent de scie au front arrondi : pas de repliement audible.
      let saw = 2 * phase - 1;
      if (phase < step) { const x = phase / step; saw -= x + x - x * x - 1; }
      else if (phase > 1 - step) { const x = (phase - 1) / step; saw -= x * x + x + x + 1; }
      const v = saw * (1 - breath) + table[cursor]! * breath;
      cursor = (cursor + 1) & (NOISE_SIZE - 1);
      let sum = 0;
      for (const b of bands) {
        const v3 = v - b.ic2;
        const v1 = b.a1 * b.ic1 + b.a2 * v3;
        const v2 = b.ic2 + b.a2 * b.ic1 + b.a3 * v3;
        b.ic1 = 2 * v1 - b.ic1;
        b.ic2 = 2 * v2 - b.ic2;
        sum += v1 * b.k * b.level;
      }
      let e = env;
      if (n < attackN) e = n / attackN;
      else if (n >= holdN) env *= fall;
      data[i]! += sum * e * gain;
    }
    return this;
  }

  /** Résonances d'un objet frappé : [fréquence, niveau, constante de chute]. */
  modes(at: number, list: readonly (readonly [number, number, number])[], spread = 0.03): this {
    for (const [f, gain, decay] of list) this.tone({ at, from: around(f, spread), gain, decay, attack: 0.0005 });
    return this;
  }

  /** Front d'onde : montée instantanée, creux, retour. C'est lui qui rend un tir sec. */
  crack(at: number, gain: number, seconds: number): this {
    const start = Math.floor(at * this.rate);
    const n = Math.max(3, Math.round(seconds * this.rate));
    for (let i = 0; i < n && start + i < this.data.length; i++) {
      this.data[start + i]! += gain * (1 - (2 * i) / (n - 1)) * (i === 0 ? 0.6 : 1);
    }
    return this;
  }

  /** Saturation douce, pour densifier. */
  drive(amount: number): this {
    const { data } = this;
    const norm = 1 / Math.tanh(amount);
    for (let i = 0; i < data.length; i++) data[i] = Math.tanh(data[i]! * amount) * norm;
    return this;
  }

  /** Retire le continu, borne la crête à `peak`, adoucit la fin. */
  finish(peak: number): this {
    const { data, rate } = this;
    const r = 1 - (2 * Math.PI * 18) / rate;
    let x1 = 0, y1 = 0, max = 1e-6;
    for (let i = 0; i < data.length; i++) {
      const x = data[i]!;
      y1 = x - x1 + r * y1;
      x1 = x;
      data[i] = y1;
      max = Math.max(max, Math.abs(y1));
    }
    const k = peak / max;
    const fade = Math.min(data.length, Math.floor(rate * 0.012));
    for (let i = 0; i < data.length; i++) {
      const left = data.length - 1 - i;
      data[i]! *= left < fade ? (k * left) / fade : k;
    }
    return this;
  }

  /** Boucle faite d'événements : ce qui dépasse `seconds` retombe sur le début. Raccord exact, sans bosse de niveau. */
  fold(seconds: number, rms: number): Float32Array<ArrayBuffer> {
    const { data } = this;
    const length = Math.min(data.length, Math.round(seconds * this.rate));
    const out = data.slice(0, length);
    for (let i = length; i < data.length; i++) out[i % length]! += data[i]!;
    let sum = 0, mean = 0;
    for (const v of out) mean += v / length;
    for (let i = 0; i < length; i++) { out[i]! -= mean; sum += out[i]! ** 2; }
    const k = rms / Math.sqrt(sum / length + 1e-12);
    for (let i = 0; i < length; i++) out[i]! *= k;
    return out;
  }

  /** Rend la boucle inaudible : la queue est fondue sur le début. Raccourcit de `seconds`. */
  loop(seconds: number, rms: number): Float32Array<ArrayBuffer> {
    const { data } = this;
    const fade = Math.floor(seconds * this.rate);
    const out = data.slice(0, data.length - fade);
    let sum = 0;
    for (let i = 0; i < fade; i++) {
      const t = (i / fade) * (Math.PI / 2);
      out[i] = data[i]! * Math.sin(t) + data[out.length + i]! * Math.cos(t);
    }
    for (const v of out) sum += v * v;
    const k = rms / Math.sqrt(sum / out.length + 1e-12);
    for (let i = 0; i < out.length; i++) out[i]! *= k;
    return out;
  }
}
