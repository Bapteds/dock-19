/** Boucles de la V3 : ville de jour, intérieur, radio, perceuse, alarme de maison. */
import { midi, rand, Sketch } from './dsp';
import type { LoopDef } from './kit';

/** Jour : avenue plus dense que la nuit, chaussée proche, oiseaux dans les gouttières. */
function daytime(): Float32Array<ArrayBuffer> {
  const s = new Sketch(17, 16000);
  s.noise({ gain: 0.6, hold: 18, decay: 1, filter: 'bp', from: 340, q: 0.5 });
  s.noise({ gain: 0.16, hold: 18, decay: 1, filter: 'bp', from: 1500, q: 0.5 });
  for (let i = 0; i < 7; i++) {
    s.noise({ at: 0.5 + i * 2.1 + rand(0, 0.9), gain: rand(0.3, 0.6), attack: rand(0.6, 1.1), decay: 0.45, filter: 'bp', from: rand(500, 900), to: 380, sweep: 1, q: 0.8 });
  }
  for (let i = 0; i < 9; i++) {
    let t = rand(0.5, 15);
    const f = rand(3300, 4700), near = rand(0.03, 0.12);
    for (let k = Math.floor(rand(2, 7)); k > 0; k--, t += rand(0.08, 0.2)) {
      s.tone({ at: t, from: f, to: f * rand(0.8, 1.25), sweep: 0.02, gain: near, attack: 0.006, hold: 0.012, decay: 0.012 });
    }
  }
  return s.loop(1.5, 0.09);
}

/** Pièce fermée : réfrigérateur, tuyau, pendule qu'on devine. */
function room(): Float32Array<ArrayBuffer> {
  const seconds = 14;
  const s = new Sketch(seconds + 1, 11025);
  s.noise({ gain: 0.5, hold: 16, decay: 1, filter: 'lp', from: 170, q: 0.6 });
  // Nombre entier de périodes : le raccord ne s'entend pas.
  for (const [f, g] of [[100, 0.16], [150, 0.05], [200, 0.08], [300, 0.03]] as const) s.tone({ from: f, gain: g, hold: 16, decay: 1 });
  for (let i = 0; i < seconds; i++) s.modes(i + 0.5, [[i % 2 ? 1500 : 1750, 0.05, 0.008], [2900, 0.025, 0.005]], 0.01);
  for (let i = 0; i < 3; i++) s.modes(rand(1, 12), [[rand(240, 420), 0.12, 0.05]]);
  return s.loop(1, 0.06);
}

/** Petit haut-parleur : ni grave ni aigu, un peu saturé. */
export function speaker(data: Float32Array<ArrayBuffer>, rate: number): Float32Array<ArrayBuffer> {
  const low = 1 - Math.exp((-2 * Math.PI * 330) / rate), high = 1 - Math.exp((-2 * Math.PI * 3000) / rate);
  let a = 0, b = 0, c = 0;
  // Deux tours : les filtres sont déjà en régime au point de raccord.
  for (let turn = 0; turn < 2; turn++) {
    for (let i = 0; i < data.length; i++) {
      const x = data[i]!;
      if (turn === 0) { a += low * (x - a); b += low * (x - a - b); continue; }
      a += low * (x - a);
      b += low * (x - a - b);
      c += high * (Math.tanh(2.2 * (x - a - b)) - c);
      data[i] = c;
    }
  }
  return data;
}
/** Vieux jazz de nuit en ré mineur, seize mesures : contrebasse qui marche, balais, piano, trompette bouchée. */
function radio(): Float32Array<ArrayBuffer> {
  const rate = 16000, beat = 60 / 126, bars = 16;
  const s = new Sketch(bars * 4 * beat + 1.2, rate);
  // [basse, accord] par mesure : Dm, Gm, A7, Bb.
  const D = [38, [53, 57, 60]], G = [43, [53, 58, 62]], A = [45, [55, 58, 61]], B = [46, [53, 57, 62]];
  const form = [D, D, G, D, B, G, A, A, D, D, G, D, B, A, D, A] as [number, number[]][];
  const tune = [62, 65, 67, 69, 72, 74, 77];
  let degree = 3;
  form.forEach(([root, chord], bar) => {
    const t0 = bar * 4 * beat, next = form[(bar + 1) % bars]![0];
    const walk = [root, root + (bar % 2 ? 7 : 3), root + (bar % 2 ? 3 : 7), next + (Math.random() < 0.5 ? 1 : -1)];
    walk.forEach((n, i) => {
      const at = t0 + i * beat + rand(0, 0.008);
      s.tone({ at, from: midi(n), gain: 0.5, attack: 0.006, hold: 0.09, decay: 0.12, shape: 'triangle' });
      s.tone({ at, from: midi(n) * 3, gain: 0.14, attack: 0.004, decay: 0.06 });
      s.noise({ at, gain: 0.16, attack: 0.004, decay: i % 2 ? 0.045 : 0.018, filter: 'bp', from: 2700, q: 0.7 });
      if (i % 2) s.noise({ at: at + beat * 0.66, gain: 0.1, attack: 0.003, decay: 0.015, filter: 'bp', from: 2900, q: 0.8 });
    });
    for (const off of bar % 2 ? [0.66, 2.66] : [1.66]) {
      for (const n of chord) s.tone({ at: t0 + off * beat + rand(0, 0.012), from: midi(n), gain: 0.15, attack: 0.004, decay: 0.16, fm: { ratio: 1, index: 0.8, decay: 0.08 } });
    }
    // Trois mesures de phrase, une de silence.
    if (bar % 4 === 3) return;
    for (let k = 0; k < 4; k++) {
      if (Math.random() < 0.35) continue;
      degree = Math.max(0, Math.min(tune.length - 1, degree + Math.floor(rand(-2, 3))));
      const f = midi(tune[degree]!), hold = Math.random() < 0.3 ? 0.4 : 0.14;
      s.voice({
        at: t0 + (k + (Math.random() < 0.4 ? 0.66 : 0)) * beat, gain: 0.34, attack: 0.025, hold, decay: 0.06, from: f * 0.97, to: f, sweep: 0.03,
        formants: [[900, 1250, 1, 2.5], [2200, 2000, 0.4, 4]], breath: 0.05, rough: 0.006,
      });
    }
  });
  const seconds = bars * 4 * beat;
  // Le souffle du poste est posé après coup, sans raccord à soigner : il est déjà replié.
  return speaker(s.fold(seconds, 0.3), rate).map((v) => v * 0.36 + rand(-0.006, 0.006));
}

/** Perceuse : engrenage et moteur, qui peinent par vagues. */
function drill(): Float32Array<ArrayBuffer> {
  const seconds = 2.4, turns = 62;
  const s = new Sketch(seconds + 0.1, 22050);
  for (let i = 0; i < seconds * turns; i++) {
    const at = i / turns, load = 0.75 + 0.25 * Math.sin((2 * Math.PI * at) / 1.2);
    s.tone({ at, from: 310, to: 250, sweep: 0.004, gain: 0.5 * load, decay: 0.006 });
    s.noise({ at, gain: 0.5 * load, attack: 0.001, decay: 0.006, filter: 'bp', from: 1500, q: 1 });
    s.noise({ at: at + 0.006, gain: 0.3 * load, attack: 0.002, decay: 0.006, filter: 'bp', from: 3300, q: 1.6 });
  }
  return s.fold(seconds, 0.12);
}
/** Sirène d'intérieur : deux tons électroniques serrés, loin de la cloche de la bijouterie. */
function homeAlarm(): Float32Array<ArrayBuffer> {
  const s = new Sketch(0.7, 32000);
  for (const [at, f] of [[0, 1960], [0.15, 1480], [0.3, 1960], [0.45, 1480]] as const) {
    s.tone({ at, from: f, gain: 0.6, attack: 0.004, hold: 0.125, decay: 0.006, shape: 'carre' });
  }
  return s.fold(0.6, 0.13);
}

export const LIFE_LOOPS = {
  jour: { rate: 16000, channels: 2, draw: daytime },
  maison: { rate: 11025, channels: 2, draw: room },
  radio: { rate: 16000, channels: 1, draw: radio },
  perceuse: { rate: 22050, channels: 1, draw: drill },
  alarme_maison: { rate: 32000, channels: 1, draw: homeAlarm },
} satisfies Record<string, LoopDef>;
