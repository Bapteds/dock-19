/** Boucles de la ville entière : moteurs, pneus, foule, météo, quartiers, alarmes. */
import { midi, rand, Sketch } from './dsp';
import type { LoopDef } from './kit';

type Pulse = (s: Sketch, at: number, index: number) => void;
/** Suite d'explosions régulières : `perSecond` à vitesse de lecture 1. Le nombre est un multiple du cycle des cylindres. */
export function motor(perSecond: number, count: number, uneven: number, pulse: Pulse): Float32Array<ArrayBuffer> {
  const seconds = count / perSecond;
  const s = new Sketch(seconds + 0.15, 22050);
  for (let i = 0; i < count; i++) pulse(s, i / perSecond + rand(0, uneven), i);
  return s.fold(seconds, 0.12);
}
function petrol(): Float32Array<ArrayBuffer> {
  return motor(55, 112, 0.0006, (s, at, i) => {
    const g = [1, 0.84, 0.95, 0.78][i % 4]! * rand(0.92, 1.08);
    s.tone({ at, from: 170, to: 122, sweep: 0.004, gain: 0.55 * g, decay: 0.006 });
    s.tone({ at, from: 345, to: 290, sweep: 0.004, gain: 0.3 * g, decay: 0.004 });
    s.noise({ at, gain: 0.5 * g, attack: 0.0006, decay: 0.0035, filter: 'bp', from: 780, q: 0.8 });
    s.noise({ at: at + 0.004, gain: 0.13, attack: 0.003, decay: 0.004, filter: 'bp', from: 2300, q: 0.8 });
  });
}
/** Diesel : plus lent, plus grave, avec son cognement. */
function diesel(): Float32Array<ArrayBuffer> {
  return motor(38, 78, 0.0012, (s, at, i) => {
    const g = [1, 0.7, 0.88, 0.76, 0.95, 0.68][i % 6]! * rand(0.9, 1.1);
    s.tone({ at, from: 128, to: 84, sweep: 0.006, gain: 0.7 * g, decay: 0.01 });
    s.tone({ at, from: 236, to: 205, gain: 0.35 * g, decay: 0.006 });
    s.noise({ at, gain: 0.45 * g, attack: 0.0006, decay: 0.005, filter: 'bp', from: 520, q: 0.8 });
    s.noise({ at: at + 0.001, gain: 0.34 * g, decay: 0.0018, filter: 'bp', from: 1900, q: 1.4 });
  });
}
/** Gros cylindres : feulement irrégulier. */
function sport(): Float32Array<ArrayBuffer> {
  return motor(72, 144, 0.0004, (s, at, i) => {
    const g = [1, 0.55, 0.9, 0.7, 0.5, 1, 0.62, 0.82][i % 8]! * rand(0.94, 1.06);
    s.tone({ at, from: 205, to: 138, sweep: 0.004, gain: 0.65 * g, decay: 0.0065 });
    s.tone({ at, from: 420, to: 330, sweep: 0.003, gain: 0.35 * g, decay: 0.0035 });
    s.noise({ at, gain: 0.38 * g, attack: 0.0005, decay: 0.003, filter: 'bp', from: 1050, q: 0.8 });
  });
}
/** Pneus sur chaussée mouillée. */
function tyres(): Float32Array<ArrayBuffer> {
  const s = new Sketch(6, 32000);
  s.noise({ gain: 0.8, hold: 7, decay: 1, filter: 'bp', from: 1500, q: 0.5 });
  s.noise({ gain: 0.3, hold: 7, decay: 1, filter: 'bp', from: 5200, q: 0.6 });
  s.noise({ gain: 0.5, hold: 7, decay: 1, filter: 'lp', from: 260, q: 0.6 });
  return s.loop(0.8, 0.1);
}

const VOWELS = [[700, 1200], [450, 1750], [330, 2100], [480, 900], [350, 800], [600, 1500]] as const;
/** Rumeur de conversations : des phrases sans mots, plus ou moins loin. */
function crowd(): Float32Array<ArrayBuffer> {
  const seconds = 13;
  const s = new Sketch(seconds + 1, 16000);
  for (let person = 0; person < 14; person++) {
    const woman = person % 2 === 0;
    const pitch = woman ? rand(175, 235) : rand(95, 140);
    const near = rand(0.25, 1) ** 1.5;
    let t = rand(0, 3);
    while (t < seconds - 0.1) {
      const syllables = Math.floor(rand(4, 14));
      for (let i = 0; i < syllables && t < seconds - 0.05; i++) {
        const [a, b] = VOWELS[Math.floor(rand(0, VOWELS.length))]!;
        const k = woman ? 1.15 : 1;
        const melody = pitch * (1 + 0.18 * Math.sin(i * 1.3)) * (1 - (0.12 * i) / syllables);
        const hold = rand(0.03, 0.1);
        s.voice({
          at: t, gain: near * rand(0.5, 1), attack: 0.02, hold, decay: 0.022, from: melody * 1.04, to: melody * 0.96,
          formants: [[a * k, a * k * 0.95, 1, 5], [b * k, b * k * 1.05, 0.45, 7]], breath: 0.18,
        });
        t += hold + rand(0.07, 0.13);
      }
      t += rand(0.5, 2.8);
    }
  }
  return s.fold(seconds, 0.09);
}
/** Course en désordre et souffles, sous les cris. */
function stampede(): Float32Array<ArrayBuffer> {
  const seconds = 7;
  const s = new Sketch(seconds + 1, 22050);
  for (let i = 0; i < 150; i++) {
    const at = rand(0, seconds);
    const g = rand(0.2, 1) ** 1.4;
    s.tone({ at, from: 150, to: 82, sweep: 0.012, gain: 0.4 * g, decay: 0.014, attack: 0.002 });
    s.noise({ at, gain: 0.6 * g, attack: 0.002, decay: 0.012, filter: 'bp', from: rand(700, 1500), q: 0.8 });
    s.noise({ at: at + 0.012, gain: 0.2 * g, attack: 0.01, decay: 0.02, filter: 'bp', from: 3200, q: 0.7 });
  }
  for (let i = 0; i < 16; i++) {
    const f = i % 2 ? rand(260, 420) : rand(150, 230);
    s.voice({
      at: rand(0, seconds), gain: rand(0.2, 0.6), attack: 0.03, hold: rand(0.05, 0.2), decay: 0.05, from: f * 0.9, to: f * 1.15, sweep: 0.1,
      formants: [[780, 700, 1, 5], [1350, 1250, 0.5, 7]], breath: 0.35, rough: 0.05,
    });
  }
  return s.fold(seconds, 0.09);
}

/** Averse : nappe dense, plus basse que la pluie ordinaire. */
function downpour(): Float32Array<ArrayBuffer> {
  const s = new Sketch(6.4, 32000);
  s.noise({ gain: 0.8, hold: 7, decay: 1, filter: 'bp', from: 2600, q: 0.4 });
  s.noise({ gain: 0.7, hold: 7, decay: 1, filter: 'lp', from: 520, q: 0.6 });
  for (let i = 0; i < 320; i++) s.noise({ at: rand(0, 6.3), gain: rand(0.2, 0.9) ** 1.5, decay: rand(0.002, 0.006), filter: 'bp', from: rand(900, 4500), q: 2 });
  return s.loop(0.8, 0.1);
}
function wind(): Float32Array<ArrayBuffer> {
  const s = new Sketch(11, 11025);
  s.noise({ gain: 0.8, hold: 12, decay: 1, filter: 'bp', from: 330, q: 1.1 });
  s.noise({ gain: 0.3, hold: 12, decay: 1, filter: 'bp', from: 760, q: 2.5 });
  return s.loop(1.5, 0.1);
}
/** Clapotis contre le quai, et la poche d'air qui avale. */
function water(): Float32Array<ArrayBuffer> {
  const seconds = 12;
  const s = new Sketch(seconds + 3, 22050);
  for (let i = 0; i < 9; i++) {
    const at = (i * seconds) / 9 + rand(0, 0.5);
    s.noise({ at, gain: rand(0.4, 0.9), attack: rand(0.25, 0.5), decay: 0.28, filter: 'bp', from: rand(500, 800), to: 330, sweep: 0.5, q: 0.7 });
    s.noise({ at: at + 0.2, gain: rand(0.08, 0.2), attack: 0.2, decay: 0.2, filter: 'bp', from: 2400, q: 0.6 });
    for (let k = 0; k < 4; k++) {
      const f = rand(240, 620);
      s.tone({ at: at + rand(0.2, 1), from: f, to: f * rand(1.3, 1.8), sweep: 0.03, gain: rand(0.1, 0.35), attack: 0.006, decay: rand(0.015, 0.035) });
    }
  }
  return s.fold(seconds, 0.09);
}
/** Port : groupe électrogène lointain, drisses qui tintent, coque qui travaille. */
function harbour(): Float32Array<ArrayBuffer> {
  const s = new Sketch(14.5, 22050);
  s.noise({ gain: 0.5, hold: 16, decay: 1, filter: 'lp', from: 190, q: 0.7 });
  for (const [f, g] of [[98, 0.1], [147, 0.07], [196, 0.05], [294, 0.03]] as const) s.tone({ from: f, gain: g, hold: 16, decay: 1 });
  for (let i = 0; i < 16; i++) s.modes(1 + rand(0, 12), [[rand(1700, 2300), rand(0.03, 0.1), 0.09], [rand(3600, 4300), 0.03, 0.05]]);
  for (let i = 0; i < 3; i++) s.noise({ at: 1.5 + i * 4 + rand(0, 1), gain: 0.35, attack: 0.5, hold: 0.3, decay: 0.25, filter: 'bp', from: 210, to: 280, sweep: 0.6, q: 9 });
  return s.loop(1.5, 0.09);
}
/** Banlieue : haies, gouttière qui coule, poste de télévision derrière un volet. */
function suburb(): Float32Array<ArrayBuffer> {
  const s = new Sketch(13, 16000);
  s.noise({ gain: 0.5, hold: 14, decay: 1, filter: 'bp', from: 620, q: 0.6 });
  for (let i = 0; i < 70; i++) {
    const f = rand(700, 1500);
    s.tone({ at: rand(0.2, 12.4), from: f, to: f * 1.35, sweep: 0.015, gain: rand(0.06, 0.25), attack: 0.003, decay: rand(0.008, 0.02) });
  }
  for (let t = 1; t < 11; t += rand(0.12, 0.24)) {
    if (Math.random() < 0.3) { t += rand(0.4, 1.2); continue; }
    s.voice({ at: t, gain: 0.55, attack: 0.02, hold: 0.06, decay: 0.03, from: rand(105, 150), formants: [[430, 390, 1, 4], [820, 780, 0.2, 5]], breath: 0.1 });
  }
  return s.loop(1.2, 0.08);
}
/** Centre-ville : ventilations, avenue au loin. */
function downtown(): Float32Array<ArrayBuffer> {
  const s = new Sketch(12, 11025);
  s.noise({ gain: 0.7, hold: 14, decay: 1, filter: 'bp', from: 290, q: 0.6 });
  s.noise({ gain: 0.25, hold: 14, decay: 1, filter: 'bp', from: 1100, q: 0.6 });
  for (const [f, g] of [[118, 0.07], [236, 0.05], [354, 0.02]] as const) s.tone({ from: f, gain: g, hold: 14, decay: 1 });
  for (let i = 0; i < 4; i++) s.noise({ at: 0.8 + i * 2.5 + rand(0, 0.8), gain: rand(0.35, 0.6), attack: 0.9, decay: 0.5, filter: 'bp', from: rand(450, 700), to: 350, sweep: 1.2, q: 0.9 });
  return s.loop(1.5, 0.09);
}
/** Musique d'un club derrière ses murs, en ré mineur comme la musique du jeu. */
function club(): Float32Array<ArrayBuffer> {
  const beat = 60 / 112;
  const seconds = beat * 16;
  const s = new Sketch(seconds + 1.5, 16000);
  const roots = [38, 38, 34, 36];
  const chords = [[62, 65, 69], [62, 65, 69], [62, 65, 70], [60, 64, 67]];
  for (let b = 0; b < 16; b++) {
    const at = b * beat;
    const root = roots[b >> 2]!;
    s.tone({ at, from: 150, to: 54, sweep: 0.025, gain: 1, decay: 0.09 });
    s.noise({ at: at + beat / 2, gain: 0.14, decay: 0.02, filter: 'bp', from: 2600, q: 0.8 });
    if (b % 2) s.noise({ at, gain: 0.35, decay: 0.05, filter: 'bp', from: 1100, q: 0.8 });
    for (const [off, n] of [[0.5, 0], [0.75, 0], [b % 4 === 3 ? 0.25 : 0.5, 12]] as const) {
      s.tone({ at: at + off * beat, from: midi(root + n + 12), gain: 0.35, attack: 0.006, hold: 0.06, decay: 0.06, shape: 'triangle' });
    }
    if (b % 4 === 0) for (const n of chords[b >> 2]!) s.tone({ at: at + beat * 0.5, from: midi(n), gain: 0.14, attack: 0.01, hold: beat * 0.8, decay: 0.12, shape: 'scie' });
  }
  return s.fold(seconds, 0.11);
}
/** Cloche électrique de magasin. */
function shopAlarm(): Float32Array<ArrayBuffer> {
  const s = new Sketch(1.4, 32000);
  for (let i = 0; i < 26; i++) s.modes(i / 26, [[1740, 0.6, 0.05], [2790, 0.45, 0.035], [4210, 0.3, 0.02], [870, 0.2, 0.05]], 0.001);
  return s.fold(1, 0.14);
}
function carAlarm(): Float32Array<ArrayBuffer> {
  const s = new Sketch(1.5, 22050);
  for (const at of [0, 0.5]) for (const f of [430, 545]) s.tone({ at, from: f, gain: 0.5, attack: 0.01, hold: 0.24, decay: 0.012, shape: 'scie' });
  return s.fold(1, 0.14);
}

export const CITY_LOOPS = {
  moteur: { rate: 22050, channels: 1, draw: petrol },
  moteur_lourd: { rate: 22050, channels: 1, draw: diesel },
  moteur_luxe: { rate: 22050, channels: 1, draw: sport },
  pneus: { rate: 32000, channels: 1, draw: tyres },
  foule: { rate: 16000, channels: 2, draw: crowd },
  panique: { rate: 22050, channels: 2, draw: stampede },
  averse: { rate: 32000, channels: 2, draw: downpour },
  vent: { rate: 11025, channels: 2, draw: wind },
  eau: { rate: 22050, channels: 1, draw: water },
  port: { rate: 22050, channels: 2, draw: harbour },
  banlieue: { rate: 16000, channels: 2, draw: suburb },
  centre: { rate: 11025, channels: 2, draw: downtown },
  club: { rate: 16000, channels: 1, draw: club },
  alarme_magasin: { rate: 32000, channels: 1, draw: shopAlarm },
  alarme_voiture: { rate: 22050, channels: 1, draw: carAlarm },
} satisfies Record<string, LoopDef>;
