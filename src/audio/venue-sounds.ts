/** Sons des lieux de tous les jours : LAGON, la Galerie, caisses, rideaux, port. Calculés en tout dernier, comme les immeubles. */
import { around, midi, rand, Sketch } from './dsp';
import { bell, clack, coins, def, thud, type LoopDef, type SoundDef } from './kit';

/** Une lame du rideau qui passe dans ses rails. */
function slat(s: Sketch, at: number, gain: number, f: number): void {
  s.noise({ at, gain, attack: 0.003, decay: 0.014, filter: 'bp', from: f, q: 1.5 });
  s.modes(at, [[rand(430, 600), gain * 0.35, 0.022], [rand(1150, 1500), gain * 0.2, 0.012]], 0.05);
}

export const VENUE_SOUNDS = {
  /** Le lecteur de la caisse : court et doux. Plus grave que tous les signaux de l'interface. */
  caisse_bip: def(0.16, 0.12, (s) => {
    s.tone({ from: 1245, gain: 0.8, attack: 0.003, hold: 0.055, decay: 0.012 });
    s.tone({ from: 2490, gain: 0.12, attack: 0.003, hold: 0.05, decay: 0.01 });
  }, { variants: 1, rate: 22050, priority: 0, wet: 0.5, jitter: 0.012, gap: 0.12 }),
  /** On paie : le tiroir, la monnaie, puis le ticket. */
  caisse_paie: def(1.25, 0.34, (s) => {
    s.tone({ from: 1245, gain: 0.32, attack: 0.003, hold: 0.05, decay: 0.012 });
    clack(s, 0.16, 1300, 0.6);
    thud(s, 0.19, 130, 0.5, 0.035);
    s.noise({ at: 0.17, gain: 0.3, attack: 0.04, decay: 0.03, filter: 'bp', from: 1250, q: 1 });
    coins(s, 0.33, 4, 0.2);
    for (let i = 0; i < 9; i++) s.noise({ at: 0.66 + i * 0.034, gain: 0.2, attack: 0.002, hold: 0.012, decay: 0.004, filter: 'bp', from: 2900, q: 3 });
    s.noise({ at: 1.02, gain: 0.35, attack: 0.004, decay: 0.014, filter: 'hp', from: 3200 });
  }, { variants: 2, rate: 32000, priority: 3, wet: 0.2, gap: 0.4 }),
  /** Le rideau descend, de plus en plus vite, et touche le sol. */
  rideau_baisse: def(2.1, 0.4, (s) => {
    for (let i = 0, t = 0; i < 30; i++, t += 0.062 - i * 0.0009) slat(s, t, rand(0.35, 0.7), 1250 + i * 22);
    thud(s, 1.47, 82, 1, 0.07);
    s.modes(1.47, [[176, 0.6, 0.09], [302, 0.4, 0.07], [525, 0.25, 0.04]], 0.05);
    clack(s, 1.72, 1700, 0.4);
  }, { variants: 2, rate: 32000, priority: 2, wet: 0.5, gap: 0.18 }),
  /** Il remonte : un cran, un effort régulier, et la butée en haut. */
  rideau_leve: def(1.9, 0.36, (s) => {
    clack(s, 0, 1600, 0.6);
    for (let i = 0, t = 0.14; i < 28; i++, t += 0.036 + i * 0.0006) slat(s, t, rand(0.3, 0.62), 1750 - i * 16);
    s.noise({ at: 0.14, gain: 0.16, attack: 0.1, hold: 0.9, decay: 0.08, filter: 'bp', from: 300, to: 460, sweep: 1, q: 2 });
    thud(s, 1.4, 120, 0.6, 0.04);
    s.modes(1.4, [[240, 0.35, 0.06], [470, 0.22, 0.04]], 0.05);
  }, { variants: 2, rate: 32000, priority: 2, wet: 0.5, gap: 0.18 }),
  /** On le force : la barre mord, la tôle hurle et se plie, les lames arrachées retombent. Ni régulier, ni roulant comme un rideau qu'on manœuvre. */
  rideau_force: def(1.7, 0.85, (s) => {
    thud(s, 0, 74, 1.2, 0.08);
    s.modes(0, [[205, 0.8, 0.1], [367, 0.7, 0.08], [713, 0.55, 0.06], [1490, 0.35, 0.035]], 0.06);
    s.noise({ gain: 1, hold: 0.006, decay: 0.05, filter: 'bp', from: 1700, to: 600, sweep: 0.05, q: 0.6 });
    for (const [at, f, g] of [[0.16, 1180, 0.8], [0.37, 1560, 0.6]] as const) {
      s.noise({ at, gain: g, attack: 0.03, hold: 0.13, decay: 0.035, filter: 'bp', from: f, to: f * 1.45, sweep: 0.16, q: 11 });
      s.tone({ at, from: f * 0.5, to: f * 0.74, sweep: 0.16, gain: g * 0.3, attack: 0.02, hold: 0.12, decay: 0.03, shape: 'scie' });
    }
    s.drive(1.5);
    thud(s, 0.62, 92, 1.1, 0.07);
    s.modes(0.62, [[240, 0.8, 0.12], [431, 0.6, 0.1], [905, 0.4, 0.05]], 0.05);
    s.crack(0.62, 0.8, 0.0012);
    for (let i = 0; i < 9; i++) slat(s, 0.7 + rand(0, 1) ** 1.6 * 0.6, rand(0.15, 0.5), rand(1200, 2300));
  }, { variants: 2, rate: 32000, priority: 4, wet: 0.8, gap: 0.25 }),
  /** Trois notes qui descendent : le lieu va fermer. */
  annonce_lieu: def(3, 0.24, (s) => {
    for (const [i, n] of [76, 72, 67].entries()) bell(s, i * 0.42, n, 0.7, 0.42, 0.5);
  }, { variants: 1, rate: 22050, priority: 4, wet: 0.8, jitter: 0, gap: 4 }),
  /** Porte de verre qui s'efface toute seule. */
  porte_vitree: def(1, 0.26, (s) => {
    s.noise({ gain: 0.5, attack: 0.14, hold: 0.3, decay: 0.08, filter: 'bp', from: 620, to: 900, sweep: 0.4, q: 0.9 });
    s.tone({ from: 148, to: 190, sweep: 0.4, gain: 0.22, attack: 0.1, hold: 0.32, decay: 0.05, shape: 'triangle' });
    thud(s, 0.6, 118, 0.55, 0.035);
  }, { variants: 2, rate: 22050, priority: 2, wet: 0.4, gap: 0.3 }),
  /** Le quai prend ou quitte son service. */
  sirene_port: def(3.6, 0.2, (s) => {
    for (const [f, g] of [[196, 0.5], [294, 0.35], [392, 0.14]] as const) {
      s.tone({ from: f * 0.9, to: f, sweep: 0.2, gain: g, attack: 0.18, hold: 1.7, decay: 0.22, shape: 'scie' });
    }
    s.noise({ gain: 0.08, attack: 0.2, hold: 1.7, decay: 0.2, filter: 'bp', from: 900, q: 0.8 });
  }, { variants: 1, rate: 16000, priority: 1, wet: 1.2, jitter: 0, gap: 6 }),
  /** Le bras de la barrière en bout de course. En bas, il retombe dans sa fourche et vibre. */
  barriere_haut: def(0.4, 0.34, (s) => {
    thud(s, 0, 150, 0.8, 0.03);
    clack(s, 0.01, 1100, 0.4);
  }, { variants: 1, rate: 22050, priority: 1, wet: 0.4, gap: 0.3 }),
  barriere_bas: def(0.8, 0.38, (s) => {
    thud(s, 0, 112, 0.9, 0.04);
    s.modes(0, [[318, 0.5, 0.1], [540, 0.3, 0.07], [1270, 0.14, 0.03]], 0.04);
    clack(s, 0.1, 900, 0.22);
    clack(s, 0.19, 950, 0.1);
  }, { variants: 1, rate: 22050, priority: 1, wet: 0.4, gap: 0.3 }),
  /** Un seul bip de recul, posé sur le camion à chaque fois : il le suit. */
  recul_bip: def(0.42, 0.12, (s) => { s.tone({ from: 1180, gain: 0.8, attack: 0.008, hold: 0.32, decay: 0.012 }); },
    { variants: 1, rate: 16000, priority: 1, wet: 0.5, jitter: 0, gap: 0.3 }),
  /** Treuil de la grue : il prend la charge, tourne et bloque. */
  treuil: def(2.6, 0.24, (s) => {
    s.tone({ from: 74, to: 112, sweep: 0.5, gain: 0.5, attack: 0.2, hold: 1.5, decay: 0.12, shape: 'scie' });
    s.noise({ gain: 0.4, attack: 0.2, hold: 1.5, decay: 0.12, filter: 'bp', from: 340, to: 520, sweep: 0.6, q: 2.2 });
    for (let i = 0; i < 22; i++) clack(s, 0.2 + i * around(0.074, 0.08), rand(700, 1000), 0.14);
    thud(s, 1.95, 74, 1, 0.09);
  }, { variants: 2, rate: 16000, priority: 1, wet: 0.7, gap: 3 }),
} satisfies Record<string, SoundDef>;

/** LAGON : 118 à la minute, basse ronde, accords clairs. Rien de la boucle du casino. Aigus compris : dehors, un filtre les retire. */
function lagoon(): Float32Array<ArrayBuffer> {
  const beat = 60 / 118, seconds = beat * 16, s = new Sketch(seconds + 1.5, 32000);
  const roots = [33, 41, 36, 31], chords = [[64, 67, 72], [65, 69, 72], [64, 67, 71], [62, 67, 71]];
  for (let b = 0; b < 16; b++) {
    const at = b * beat, bar = b >> 2, root = roots[bar]!;
    s.tone({ at, from: 140, to: 48, sweep: 0.03, gain: 1, decay: 0.1 });
    s.crack(at, 0.12, 0.0008);
    if (b % 2) {
      s.noise({ at, gain: 0.3, decay: 0.045, filter: 'bp', from: 1400, q: 0.7 });
      s.noise({ at: at + 0.012, gain: 0.2, decay: 0.03, filter: 'hp', from: 3500 });
    }
    s.noise({ at: at + beat / 2, gain: 0.17, attack: 0.002, decay: 0.035, filter: 'hp', from: 6500 });
    for (let q = 0; q < 4; q++) s.noise({ at: at + (q * beat) / 4, gain: q % 2 ? 0.05 : 0.08, decay: 0.01, filter: 'hp', from: 7500 });
    for (const [off, up] of [[0.5, 12], [0.75, 12], [b % 4 === 2 ? 0.25 : 0.5, 24]] as const) {
      s.tone({ at: at + off * beat, from: midi(root + up), gain: 0.36, attack: 0.006, hold: 0.08, decay: 0.05, shape: 'triangle' });
    }
    for (const off of b % 2 ? [0.5] : [0.25, 0.75]) for (const n of chords[bar]!) {
      s.tone({ at: at + off * beat, from: midi(n), gain: 0.11, attack: 0.004, hold: 0.05, decay: 0.1, shape: 'triangle' });
      s.tone({ at: at + off * beat, from: midi(n + 12) * 1.002, gain: 0.05, attack: 0.003, decay: 0.09 });
    }
    // Quelques notes claires au-dessus, une mesure sur deux.
    if (bar % 2) bell(s, at + beat * 0.5, chords[bar]![(b * 2) % 3]! + 12, 0.1, 0.16, 0.8);
  }
  return s.fold(seconds, 0.11);
}
/** Fontaine de la Galerie : nappe fine et gouttes, rien du clapotis du quai. */
function fountain(): Float32Array<ArrayBuffer> {
  const seconds = 6, s = new Sketch(seconds + 1, 22050);
  s.noise({ gain: 0.32, hold: 9, decay: 1, filter: 'bp', from: 2100, q: 0.5 });
  s.noise({ gain: 0.2, hold: 9, decay: 1, filter: 'bp', from: 780, q: 0.8 });
  for (let i = 0; i < 90; i++) {
    const f = rand(620, 1500);
    s.tone({ at: rand(0, seconds), from: f, to: f * rand(1.2, 1.6), sweep: 0.02, gain: rand(0.05, 0.28), attack: 0.003, decay: rand(0.008, 0.02) });
  }
  return s.loop(0.8, 0.09);
}

/** Petit moteur électrique de barrière : ronron du secteur et roues dentées. */
function gateMotor(): Float32Array<ArrayBuffer> {
  const rate = 22050, out = new Float32Array(rate);
  for (let i = 0; i < rate; i++) {
    const w = (2 * Math.PI * i) / rate, teeth = 1 + 0.35 * Math.sin(23 * w);
    out[i] = 0.13 * (0.7 * Math.sin(100 * w) + 0.5 * Math.sin(200 * w) + teeth * (0.55 * Math.sin(410 * w) + 0.28 * Math.sin(820 * w) + 0.12 * Math.sin(1640 * w)));
  }
  return out;
}

export const VENUE_LOOPS = {
  barriere_moteur: { rate: 22050, channels: 1, draw: gateMotor },
  lagon: { rate: 32000, channels: 1, draw: lagoon },
  fontaine: { rate: 22050, channels: 1, draw: fountain },
} satisfies Record<string, LoopDef>;

export const isVenueSound = (id: string): boolean => id in VENUE_SOUNDS || id in VENUE_LOOPS;
