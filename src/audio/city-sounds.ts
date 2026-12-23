/** Sons ponctuels de la ville entière : nouvelles armes, véhicules, foule, conteneurs, lointains des quartiers. */
import { around, midi, rand, type Sketch } from './dsp';
import { bell, brass, clack, coins, def, thud, ui, type SoundDef } from './kit';

/** Panneau de tôle : creux et mat, sans la résonance claire d'une poubelle. */
export function sheet(s: Sketch, at: number, gain: number, f = rand(150, 230)): void {
  s.modes(at, [[f, gain, 0.05], [f * 1.7, gain * 0.7, 0.04], [f * 2.9, gain * 0.5, 0.03], [f * 5.3, gain * 0.25, 0.018]], 0.05);
}
export function glass(s: Sketch, at: number, count: number, gain: number, spread: number): void {
  for (let i = 0; i < count; i++) {
    const t = rand(0, 1) ** 2 * spread;
    s.modes(at + t, [[rand(2700, 8200), gain * rand(0.2, 1) * (1 - (0.7 * t) / spread), rand(0.01, 0.045)]]);
  }
}
/** Deux notes tenues, comme les deux trompes d'une voiture. */
function hornNote(s: Sketch, at: number, f: number, ratio: number, hold: number): void {
  for (const [r, g] of [[1, 0.5], [ratio, 0.42]] as const) {
    s.tone({ at, from: f * r * 0.98, to: f * r, sweep: 0.01, gain: g, attack: 0.012, hold, decay: 0.018, shape: 'scie' });
    s.tone({ at, from: f * r * 3, gain: g * 0.22, attack: 0.012, hold, decay: 0.014, shape: 'carre' });
  }
}
const AH = [[850, 780, 1, 6], [1350, 1250, 0.7, 8], [2900, 2800, 0.35, 9]] as const;
const HE = [[560, 620, 1, 6], [1900, 1700, 0.6, 9], [2700, 2600, 0.3, 9]] as const;
const OH = [[520, 450, 1, 6], [950, 850, 0.6, 8], [2500, 2400, 0.2, 9]] as const;

export const CITY_SOUNDS = {
  // --- Armes ------------------------------------------------------------------
  /** Plus plein que le pistolet-mitrailleur, moins de mécanique, queue de rue. */
  tir_fusil_assaut: def(0.55, 1.05, (s) => {
    s.noise({ gain: 1.8, decay: around(0.036, 0.15), filter: 'bp', from: around(2000, 0.1), to: 620, sweep: 0.03, q: 0.7 });
    s.tone({ from: around(215, 0.08), to: 68, sweep: 0.022, gain: 0.8, decay: 0.055, attack: 0.0004 });
    s.noise({ at: 0.018, gain: 0.26, decay: 0.09, filter: 'bp', from: 1100, to: 420, sweep: 0.09, q: 0.6 });
    s.drive(2.3);
    s.crack(0, 1.1, around(0.0007, 0.15));
    s.noise({ gain: 0.9, decay: 0.012, filter: 'hp', from: 2300 });
    clack(s, around(0.05, 0.1), 2300, 0.12);
  }, { variants: 6, priority: 5, wet: 0.48, jitter: 0.03, gap: 0.02 }),
  /** Claquement supersonique, détonation, puis la rue qui la renvoie. */
  tir_precision: def(1.7, 1.4, (s) => {
    s.noise({ gain: 2.2, hold: 0.006, decay: around(0.06, 0.1), filter: 'lp', from: 7500, to: 600, sweep: 0.05, q: 0.7 });
    s.tone({ from: around(190, 0.06), to: 44, sweep: 0.04, gain: 1, decay: 0.13, attack: 0.0004 });
    s.noise({ at: 0.03, gain: 0.32, decay: 0.24, filter: 'bp', from: 760, to: 260, sweep: 0.2, q: 0.6 });
    s.drive(2.4);
    for (const [t, g] of [[0.17, 0.34], [0.31, 0.2], [0.5, 0.11]] as const) {
      s.noise({ at: t + rand(0, 0.02), gain: g, attack: 0.004, decay: 0.06, filter: 'bp', from: 1000, to: 420, sweep: 0.08, q: 0.6 });
    }
    s.crack(0, 1.3, around(0.0006, 0.1));
    s.noise({ gain: 1, decay: 0.014, filter: 'hp', from: 2600 });
  }, { variants: 3, priority: 5, wet: 0.65, jitter: 0.02, gap: 0.02 }),
  /** Rond et lourd, sans culasse après le coup. */
  tir_revolver: def(0.75, 1.15, (s) => {
    s.noise({ gain: 1.8, hold: 0.004, decay: around(0.05, 0.12), filter: 'bp', from: around(1500, 0.1), to: 520, sweep: 0.04, q: 0.6 });
    s.tone({ from: around(200, 0.06), to: 62, sweep: 0.03, gain: 0.95, decay: 0.08, attack: 0.0005 });
    s.noise({ at: 0.02, gain: 0.26, decay: 0.13, filter: 'bp', from: 950, to: 380, sweep: 0.12, q: 0.6 });
    s.drive(2.1);
    s.crack(0, 1.1, around(0.0013, 0.12));
    s.noise({ gain: 0.75, decay: 0.014, filter: 'hp', from: 1500 });
  }, { variants: 4, priority: 5, wet: 0.5, jitter: 0.03, gap: 0.02 }),
  verrou: def(0.5, 0.42, (s) => {
    clack(s, 0, 1900, 0.7);
    s.noise({ at: 0.05, gain: 0.3, attack: 0.05, decay: 0.03, filter: 'bp', from: 2400, to: 1500, sweep: 0.06, q: 1.4 });
    clack(s, 0.15, 1300, 0.9);
    s.noise({ at: 0.22, gain: 0.3, attack: 0.05, decay: 0.03, filter: 'bp', from: 1500, to: 2500, sweep: 0.06, q: 1.4 });
    clack(s, 0.33, 2200, 1);
  }, { priority: 3, wet: 0.12 }),
  barillet: def(0.42, 0.36, (s) => {
    for (let i = 0; i < 7; i++) clack(s, 0.022 * i + 0.0025 * i * i, 3000, 0.35);
    clack(s, 0.29, 1700, 1);
  }, { priority: 3, wet: 0.08 }),
  souffle_lame: def(0.2, 0.26, (s) => {
    s.noise({ gain: 1, attack: 0.045, decay: 0.025, filter: 'bp', from: 1600, to: 4800, sweep: 0.05, q: 2.2 });
  }, { variants: 3, priority: 3, wet: 0.05 }),
  coup_couteau: def(0.24, 0.5, (s) => {
    s.noise({ gain: 0.6, attack: 0.012, decay: 0.012, filter: 'bp', from: 4200, to: 2200, sweep: 0.02, q: 1.6 });
    thud(s, 0.022, 120, 0.9, 0.03);
    s.noise({ at: 0.026, gain: 0.7, attack: 0.006, decay: 0.028, filter: 'bp', from: 1500, to: 650, sweep: 0.03, q: 1.6 });
  }, { variants: 3, priority: 4, wet: 0.06 }),
  fumigene: def(3.2, 0.36, (s) => {
    s.crack(0, 0.5, 0.0015);
    thud(s, 0, 150, 0.7, 0.03);
    s.noise({ at: 0.02, gain: 0.7, attack: 0.05, hold: 1.1, decay: 0.32, filter: 'bp', from: 5200, to: 2900, sweep: 0.9, q: 0.7 });
    s.noise({ at: 0.02, gain: 0.35, attack: 0.1, hold: 0.9, decay: 0.35, filter: 'lp', from: 700, q: 0.7 });
  }, { variants: 1, priority: 3, wet: 0.2, rate: 32000 }),

  // --- Impacts --------------------------------------------------------------------
  impact_vehicule: def(0.42, 0.6, (s) => {
    s.crack(0, 0.9, 0.0008);
    s.noise({ gain: 1.1, decay: 0.01, filter: 'bp', from: 2600, q: 0.8 });
    sheet(s, 0, 0.7);
    s.noise({ at: 0.004, gain: 0.35, decay: 0.05, filter: 'bp', from: 420, q: 1.2 });
    if (Math.random() < 0.35) glass(s, 0.015, 7, 0.2, 0.25);
  }, { variants: 6, priority: 3, wet: 0.18 }),
  /** Plaque épaisse : claque grave, sonnerie brève et sourde. */
  impact_bouclier: def(0.38, 0.62, (s) => {
    s.crack(0, 0.8, 0.0012);
    thud(s, 0, 135, 0.9, 0.05);
    s.modes(0, [[415, 0.7, 0.06], [980, 0.5, 0.045], [1630, 0.35, 0.03]], 0.04);
    s.noise({ gain: 0.7, decay: 0.012, filter: 'bp', from: 1700, q: 0.8 });
  }, { variants: 4, priority: 4, wet: 0.15 }),

  // --- Véhicules --------------------------------------------------------------------
  klaxon_court: def(0.42, 0.3, (s) => hornNote(s, 0, 415, 1.26, 0.2), { rate: 32000, variants: 1, priority: 2, wet: 0.35, jitter: 0.02, gap: 0.12 }),
  klaxon_double: def(0.62, 0.3, (s) => { hornNote(s, 0, 415, 1.26, 0.08); hornNote(s, 0.2, 415, 1.26, 0.2); }, { rate: 32000, variants: 1, priority: 2, wet: 0.35, jitter: 0.02, gap: 0.12 }),
  klaxon_gros: def(0.95, 0.36, (s) => {
    hornNote(s, 0, 185, 1.335, 0.55);
    s.noise({ gain: 0.12, attack: 0.02, hold: 0.55, decay: 0.03, filter: 'bp', from: 900, q: 0.8 });
  }, { rate: 32000, variants: 1, priority: 2, wet: 0.4, jitter: 0.02, gap: 0.2 }),
  crissement: def(0.95, 0.42, (s) => {
    const f = rand(900, 1150);
    s.noise({ gain: 1, attack: 0.03, hold: 0.32, decay: 0.09, filter: 'bp', from: f * 1.3, to: f * 0.88, sweep: 0.25, q: 12 });
    s.noise({ gain: 0.55, attack: 0.03, hold: 0.28, decay: 0.08, filter: 'bp', from: f * 2.1, to: f * 1.5, sweep: 0.25, q: 9 });
    // Pneu sur chaussée mouillée.
    s.noise({ gain: 0.35, attack: 0.03, hold: 0.36, decay: 0.09, filter: 'hp', from: 2800 });
  }, { variants: 4, rate: 32000, priority: 2, wet: 0.3, jitter: 0.06, gap: 0.15 }),
  choc_leger: def(0.5, 0.7, (s) => {
    thud(s, 0, 95, 0.9, 0.05);
    sheet(s, 0, 0.8);
    s.noise({ gain: 0.9, decay: 0.025, filter: 'bp', from: 1300, to: 600, sweep: 0.03, q: 0.8 });
    for (let i = 0; i < 4; i++) clack(s, rand(0.05, 0.3), rand(900, 2400), rand(0.05, 0.2));
  }, { variants: 3, priority: 3, wet: 0.25, gap: 0.12 }),
  choc_fort: def(1.3, 0.95, (s) => {
    thud(s, 0, 62, 1.3, 0.11);
    sheet(s, 0, 1, 130);
    sheet(s, 0.035, 0.7, 210);
    s.noise({ gain: 1.6, hold: 0.015, decay: 0.07, filter: 'bp', from: 1500, to: 480, sweep: 0.07, q: 0.6 });
    s.drive(1.9);
    s.crack(0, 0.7, 0.002);
    glass(s, 0.03, 24, 0.22, 0.75);
    for (let i = 0; i < 7; i++) clack(s, rand(0.12, 0.8), rand(700, 2200), rand(0.05, 0.25));
  }, { variants: 3, priority: 4, wet: 0.4, gap: 0.12 }),
  explosion: def(3.2, 1.5, (s) => {
    s.noise({ gain: 2.4, attack: 0.002, hold: 0.05, decay: 0.2, filter: 'lp', from: 5200, to: 260, sweep: 0.13, q: 0.7 });
    s.tone({ from: 125, to: 31, sweep: 0.09, gain: 1.3, decay: 0.3, attack: 0.001 });
    // Grave audible aussi sur de petites enceintes.
    s.noise({ gain: 1, attack: 0.004, decay: 0.15, filter: 'bp', from: 420, to: 170, sweep: 0.2, q: 0.8 });
    s.noise({ at: 0.12, gain: 0.5, attack: 0.08, decay: 0.5, filter: 'lp', from: 900, to: 180, sweep: 0.5, q: 0.7 });
    s.drive(2.4);
    s.crack(0, 1.1, 0.003);
    for (let i = 0; i < 16; i++) {
      const t = 0.35 + rand(0, 1) ** 1.4 * 1.9;
      if (i % 3) clack(s, t, rand(600, 2600), rand(0.03, 0.14));
      else sheet(s, t, rand(0.03, 0.12), rand(180, 420));
    }
    glass(s, 0.12, 26, 0.14, 1.1);
  }, { variants: 2, priority: 5, wet: 0.6, jitter: 0.03, gap: 0.08 }),
  renverse: def(0.7, 0.7, (s) => {
    thud(s, 0, 82, 1.2, 0.07);
    sheet(s, 0.004, 0.6, 165);
    s.noise({ gain: 0.7, decay: 0.03, filter: 'bp', from: 850, q: 0.8 });
    thud(s, 0.24, 72, 0.6, 0.06);
  }, { variants: 3, priority: 4, wet: 0.2, gap: 0.1 }),
  portiere: def(0.4, 0.54, (s) => {
    clack(s, 0, 1500, 0.35);
    thud(s, 0.13, 88, 1, 0.05);
    sheet(s, 0.13, 0.3, 190);
    clack(s, 0.145, 1250, 0.4);
  }, { variants: 3, priority: 3, wet: 0.18, gap: 0.1 }),
  /** Démarreur, puis le moteur prend. */
  demarreur: def(1.25, 0.5, (s) => {
    for (let i = 0; i < 9; i++) {
      s.noise({ at: i * 0.062, gain: 0.7, attack: 0.012, decay: 0.012, filter: 'bp', from: 620 + i * 14, q: 2.5 });
      s.tone({ at: i * 0.062, from: 170 + i * 4, to: 140, gain: 0.35, attack: 0.008, decay: 0.014, shape: 'scie' });
    }
    for (let i = 0, t = 0.56; i < 34; i++, t += 0.0155 + i * 0.00022) {
      const g = Math.min(1, i / 3) * (1 - i / 38);
      s.tone({ at: t, from: 185, to: 125, sweep: 0.004, gain: 0.6 * g, decay: 0.007 });
      s.noise({ at: t, gain: 0.6 * g, decay: 0.004, filter: 'bp', from: 800, q: 0.8 });
    }
  }, { variants: 1, rate: 32000, priority: 3, wet: 0.15, gap: 0.3 }),
  crochetage: def(0.5, 0.26, (s) => {
    for (let i = 0; i < 6; i++) clack(s, rand(0, 0.38), rand(2400, 4300), rand(0.2, 0.7));
    s.noise({ at: rand(0.05, 0.2), gain: 0.35, attack: 0.03, decay: 0.02, filter: 'bp', from: 3300, q: 4 });
  }, { variants: 4, priority: 3, wet: 0.05, jitter: 0.08 }),

  // --- Foule ----------------------------------------------------------------------------
  cri_femme: def(1, 0.36, (s) => {
    const f = rand(560, 760);
    s.voice({ gain: 1, attack: 0.025, hold: rand(0.12, 0.42), decay: 0.07, from: f * 0.75, to: f * rand(1.05, 1.25), sweep: 0.05, formants: AH, breath: 0.22, rough: 0.035 });
  }, { variants: 6, rate: 32000, priority: 3, wet: 0.4, jitter: 0.07, gap: 0.09 }),
  cri_homme: def(0.9, 0.36, (s) => {
    const f = rand(250, 360);
    s.voice({ gain: 1, attack: 0.02, hold: rand(0.1, 0.32), decay: 0.07, from: f * 0.8, to: f * rand(0.95, 1.2), sweep: 0.05, formants: Math.random() < 0.5 ? AH : HE, breath: 0.25, rough: 0.045 });
  }, { variants: 6, rate: 32000, priority: 3, wet: 0.4, jitter: 0.07, gap: 0.09 }),
  aboiement: def(0.7, 0.32, (s) => {
    const f = rand(330, 460);
    for (const [t, g] of [[0, 1], [0.27, 0.8]] as const) {
      s.voice({ at: t, gain: g, attack: 0.008, hold: 0.04, decay: 0.03, from: f * 1.35, to: f * 0.7, sweep: 0.05, formants: [[700, 520, 1, 4], [1500, 1100, 0.7, 5]], breath: 0.4, rough: 0.12 });
    }
  }, { variants: 3, rate: 32000, priority: 1, wet: 0.4, jitter: 0.08, gap: 1 }),
  /** « Hé ! » de rue, sans mot : salut, dispute, terrasse. */
  interpellation: def(0.6, 0.2, (s) => {
    const f = rand(135, 210);
    s.voice({ gain: 1, attack: 0.02, hold: rand(0.05, 0.14), decay: 0.05, from: f, to: f * rand(0.8, 1.25), sweep: 0.08, formants: Math.random() < 0.5 ? HE : OH, breath: 0.2 });
  }, { variants: 5, rate: 22050, priority: 0, wet: 0.35, jitter: 0.1, gap: 1 }),

  // --- Lointains des quartiers ------------------------------------------------------------
  /** Un train passe derrière la rue de la Gare. */
  train: def(7, 0.3, (s) => {
    s.noise({ gain: 0.7, attack: 2.4, hold: 1, decay: 0.7, filter: 'lp', from: 330, q: 0.7 });
    for (let i = 0; i < 9; i++) {
      const g = 0.6 * Math.sin((Math.PI * (i + 1)) / 10);
      for (const d of [0, 0.13]) { thud(s, 0.5 + i * 0.58 + d, 115, g, 0.03); s.noise({ at: 0.5 + i * 0.58 + d, gain: g * 0.5, decay: 0.02, filter: 'bp', from: 900, q: 1 }); }
    }
  }, { variants: 1, rate: 16000, priority: 0, wet: 0.35, jitter: 0.06, gap: 20 }),
  volet: def(0.9, 0.24, (s) => {
    s.noise({ gain: 0.4, attack: 0.16, hold: 0.1, decay: 0.05, filter: 'bp', from: 620, to: 840, sweep: 0.2, q: 14 });
    thud(s, 0.42, 130, 0.9, 0.04);
    clack(s, 0.43, 900, 0.5);
  }, { priority: 0, wet: 0.4, gap: 3, rate: 32000 }),
  corne_brume: def(4.6, 0.42, (s) => {
    for (const [r, g] of [[1, 0.6], [1.006, 0.4], [1.498, 0.22]] as const) s.tone({ from: 86 * r, to: 88 * r, sweep: 0.3, gain: g, attack: 0.35, hold: 2, decay: 0.32, shape: 'scie' });
    s.noise({ gain: 0.1, attack: 0.5, hold: 1.8, decay: 0.3, filter: 'bp', from: 420, q: 1 });
  }, { variants: 1, rate: 22050, priority: 0, wet: 0.8, jitter: 0.02, gap: 12 }),
  conteneur: def(2.4, 0.34, (s) => {
    thud(s, 0, 58, 1, 0.14);
    s.modes(0, [[112, 0.9, 0.28], [187, 0.7, 0.24], [296, 0.5, 0.18], [523, 0.3, 0.1], [870, 0.15, 0.06]], 0.06);
    s.noise({ gain: 0.6, decay: 0.05, filter: 'bp', from: 700, q: 0.7 });
    s.modes(0.33, [[121, 0.35, 0.2], [201, 0.3, 0.15]], 0.06);
  }, { variants: 3, rate: 22050, priority: 0, wet: 0.8, gap: 3 }),
  /** Câble et poulie d'une grue. */
  grincement: def(2, 0.2, (s) => {
    const f = rand(420, 640);
    s.tone({ from: f, to: f * 1.35, sweep: 0.6, gain: 0.45, attack: 0.35, hold: 0.5, decay: 0.12, shape: 'triangle', vibrato: { rate: 9, depth: 0.025 } });
    s.noise({ gain: 0.6, attack: 0.3, hold: 0.6, decay: 0.12, filter: 'bp', from: f * 2, to: f * 2.7, sweep: 0.6, q: 16 });
  }, { variants: 3, rate: 22050, priority: 0, wet: 0.8, gap: 4 }),

  // --- Conteneurs ------------------------------------------------------------------------------
  ouvre_vitrine_bijoux: def(1.4, 0.7, (s) => {
    s.crack(0, 0.9, 0.0009);
    thud(s, 0, 160, 0.6, 0.03);
    s.noise({ gain: 1.2, decay: 0.035, filter: 'hp', from: 3000 });
    glass(s, 0, 34, 0.42, 0.7);
    // Chaînes et bagues ramassées.
    for (let i = 0; i < 8; i++) s.modes(rand(0.55, 1.05), [[rand(4800, 7600), rand(0.08, 0.2), 0.03]]);
  }, { variants: 2, priority: 4, wet: 0.2 }),
  ouvre_caisse_contrebande: def(1.1, 0.55, (s) => {
    // Pied-de-biche : le bois grince, les clous lâchent, le couvercle tombe.
    s.noise({ gain: 0.6, attack: 0.16, hold: 0.06, decay: 0.03, filter: 'bp', from: 480, to: 900, sweep: 0.15, q: 11 });
    for (const t of [0.24, 0.31, 0.36]) { s.crack(t, 0.6, 0.0014); s.modes(t, [[540, 0.5, 0.025], [1220, 0.35, 0.015]], 0.1); }
    thud(s, 0.6, 105, 1, 0.05);
    s.modes(0.6, [[290, 0.6, 0.04], [640, 0.4, 0.025]], 0.06);
  }, { priority: 4 }),
  ouvre_caisse_fonds: def(1.2, 0.6, (s) => {
    clack(s, 0, 1300, 0.8);
    clack(s, 0.1, 1700, 0.8);
    thud(s, 0.26, 74, 1, 0.08);
    s.modes(0.26, [[260, 0.6, 0.1], [618, 0.4, 0.07], [1050, 0.2, 0.04]]);
    // Liasses.
    for (let i = 0; i < 9; i++) s.noise({ at: 0.5 + i * 0.045, gain: 0.4, attack: 0.004, decay: 0.01, filter: 'bp', from: 2400 + i * 160, q: 1 });
  }, { variants: 1, priority: 4, wet: 0.15 }),

  // --- Annonces ------------------------------------------------------------------------------------
  evenement: ui(1, 0.3, (s) => { bell(s, 0, 69, 0.7, 0.12, 0.8); bell(s, 0.14, 68, 0.6, 0.16, 0.8); }, 1),
  appel: ui(1.5, 0.5, (s) => {
    for (const t of [0, 0.5]) {
      for (let i = 0; i < 9; i++) s.modes(t + i * 0.034, [[1180, 0.5, 0.02], [1490, 0.45, 0.02], [2960, 0.15, 0.012]], 0.002);
    }
  }, 1.5),
  chef: ui(2.6, 0.64, (s) => {
    brass(s, 0, [38, 44, 50], 0.36, 0.16, 0.12);
    brass(s, 0.36, [37, 43, 49, 55], 0.34, 0.6, 0.35);
    s.tone({ at: 0.36, from: 120, to: midi(25), sweep: 0.08, gain: 1, decay: 0.4 });
  }, 3),
  relais: ui(1.3, 0.4, (s) => { clack(s, 0, 1500, 0.5); coins(s, 0.02, 2, 0.2); [62, 69, 74].forEach((n, i) => bell(s, 0.18 + i * 0.09, n, 0.6, 0.2)); }, 0.5),
} satisfies Record<string, SoundDef>;
