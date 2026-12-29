/** Sons ponctuels de la V3 : allures, serrures, portes, meubles, téléphone, répliques, équipe, argent sale, lointains du jour. */
import { glass, sheet } from './city-sounds';
import { around, midi, rand, type Sketch } from './dsp';
import { bell, brass, clack, coins, def, thud, ui, type SoundDef } from './kit';

/** Semelle sur parquet : talon, corps creux de la lame, sans eau. */
function floorStep(s: Sketch, weight: number): void {
  s.tone({ from: around(165, 0.1), to: around(92, 0.08), sweep: 0.012, gain: 0.7 * weight, decay: 0.02, attack: 0.002 });
  s.modes(0.001, [[around(230, 0.12), 0.3 * weight, 0.03], [around(410, 0.12), 0.16 * weight, 0.018]]);
  s.noise({ gain: 0.42, attack: 0.002, decay: 0.008, filter: 'bp', from: around(1100, 0.2), to: 600, sweep: 0.02, q: 0.8 });
  s.noise({ at: around(0.045, 0.2), gain: 0.16, attack: 0.008, decay: 0.012, filter: 'bp', from: around(1700, 0.2), q: 0.8 });
}
/** Battant qui tourne : le bois frotte par à-coups. */
export function creak(s: Sketch, at: number, f: number, seconds: number, gain: number): void {
  const steps = Math.max(3, Math.round(seconds / 0.035));
  for (let i = 0; i < steps; i++) {
    s.noise({ at: at + i * 0.035 + rand(0, 0.01), gain: gain * rand(0.4, 1), attack: 0.006, decay: 0.012, filter: 'bp', from: f * (1 + (0.35 * i) / steps), q: 9 });
  }
}
function cloth(s: Sketch, at: number, gain: number, f = 1300): void {
  s.noise({ at, gain, attack: 0.05, decay: 0.045, filter: 'bp', from: around(f, 0.2), to: f * 1.7, sweep: 0.1, q: 0.8 });
}
/** Billets comptés au pouce. */
function notes(s: Sketch, at: number, count: number, gain: number): void {
  for (let i = 0; i < count; i++) s.noise({ at: at + i * around(0.04, 0.12), gain: gain * rand(0.7, 1), attack: 0.004, decay: 0.009, filter: 'bp', from: 2300 + i * 130, q: 1 });
}

/**
 * Une syllabe de trompette bouchée : la réplique est écrite à l'écran, le son n'en donne que l'intonation.
 * `open` : la sourdine s'ouvre, comme une bouche.
 */
export function mute(s: Sketch, at: number, from: number, to: number, seconds: number, gain: number, open: boolean, rough = 0.008): void {
  const [a, b] = open ? [430, 1050] : [760, 420];
  s.voice({
    at, gain, attack: 0.016, hold: seconds * 0.55, decay: seconds * 0.16, from, to, sweep: seconds * 0.45,
    formants: [[a, b, 1, 3.5], [a * 2.7, b * 2.1, 0.45, 5]], breath: 0.05, rough,
  });
}
const line = (gain: number, seconds: number, draw: SoundDef['draw'], rest: Partial<SoundDef> = {}): SoundDef =>
  def(seconds, gain, draw, { rate: 22050, variants: 4, priority: 3, wet: 0.12, jitter: 0.06, gap: 0.25, ...rest });

export const LIFE_SOUNDS = {
  // --- Pas ---------------------------------------------------------------------
  /** Accroupi : la semelle se pose à plat, presque rien. */
  pas_discret: def(0.2, 0.05, (s) => {
    s.noise({ gain: 0.8, attack: 0.016, decay: 0.018, filter: 'lp', from: around(620, 0.2), to: 260, sweep: 0.03 });
    s.noise({ at: 0.03, gain: 0.22, attack: 0.02, decay: 0.016, filter: 'bp', from: around(1700, 0.25), q: 0.7 });
  }, { variants: 8, rate: 22050, priority: 0, wet: 0.02, jitter: 0.09, gap: 0.08 }),
  pas_maison: def(0.22, 0.12, (s) => floorStep(s, 1), { variants: 8, rate: 32000, priority: 1, wet: 0.12, jitter: 0.07, gap: 0.05 }),
  pas_maison_course: def(0.26, 0.2, (s) => { floorStep(s, 1.6); s.modes(0.004, [[118, 0.5, 0.05]], 0.08); },
    { variants: 8, rate: 32000, priority: 1, wet: 0.16, jitter: 0.07, gap: 0.05 }),

  // --- Serrure et porte -----------------------------------------------------------
  /** L'aiguille entre dans la bonne zone : repère discret, à l'oreille. */
  cran_serrure: def(0.06, 0.14, (s) => { s.crack(0, 0.4, 0.0005); s.modes(0, [[2350, 0.5, 0.006], [3900, 0.3, 0.004]]); },
    { variants: 4, priority: 4, wet: 0, jitter: 0.03, gap: 0.12 }),
  /** Réussi : déclic net et note claire. */
  goupille: def(0.4, 0.4, (s) => {
    clack(s, 0, 2500, 1);
    s.modes(0.004, [[1174, 0.55, 0.07], [2349, 0.3, 0.05]], 0.002);
  }, { priority: 5, wet: 0.05, jitter: 0.005 }),
  /** Raté : l'outil ripe, sans note. */
  crochet_rate: def(0.4, 0.42, (s) => {
    s.noise({ gain: 0.9, attack: 0.008, decay: 0.05, filter: 'bp', from: 3000, to: 1100, sweep: 0.05, q: 5 });
    clack(s, 0.07, 620, 0.9);
    thud(s, 0.07, 140, 0.5, 0.03);
  }, { variants: 3, priority: 5, wet: 0.05 }),
  serrure_ouverte: def(0.5, 0.42, (s) => {
    clack(s, 0, 1700, 0.7);
    s.noise({ at: 0.02, gain: 0.3, attack: 0.05, decay: 0.03, filter: 'bp', from: 1300, to: 2100, sweep: 0.07, q: 2 });
    clack(s, 0.13, 1050, 1);
    thud(s, 0.13, 150, 0.6, 0.03);
  }, { priority: 4, wet: 0.08 }),
  cle: def(0.75, 0.32, (s) => {
    for (let i = 0; i < 6; i++) clack(s, i * 0.026, 3300 - i * 130, rand(0.2, 0.45));
    clack(s, 0.33, 1900, 0.6);
    clack(s, 0.47, 1100, 1);
    thud(s, 0.47, 150, 0.4, 0.025);
  }, { priority: 3, wet: 0.08 }),
  porte_bois: def(0.95, 0.26, (s) => {
    clack(s, 0, 1300, 0.7);
    creak(s, 0.1, rand(360, 460), 0.5, 0.35);
    thud(s, 0.68, 120, 0.25, 0.04);
  }, { variants: 3, priority: 3, wet: 0.15, gap: 0.3 }),
  porte_refermee: def(0.6, 0.3, (s) => {
    creak(s, 0, 430, 0.18, 0.25);
    thud(s, 0.24, 95, 1, 0.05);
    s.modes(0.24, [[205, 0.35, 0.05], [390, 0.2, 0.03]]);
    clack(s, 0.265, 1200, 0.5);
  }, { priority: 3, wet: 0.15, gap: 0.3 }),
  /** Épaule contre la porte : elle tremble dans son cadre. */
  coup_porte: def(0.5, 0.6, (s) => {
    thud(s, 0, 72, 1.1, 0.07);
    s.modes(0, [[165, 0.8, 0.06], [310, 0.5, 0.04], [640, 0.25, 0.02]], 0.08);
    s.noise({ gain: 0.5, decay: 0.02, filter: 'bp', from: 800, q: 0.8 });
    for (let i = 0; i < 4; i++) clack(s, rand(0.04, 0.2), rand(1100, 2200), rand(0.08, 0.25));
  }, { variants: 4, priority: 4, wet: 0.25, gap: 0.4 }),
  /** Le bâti éclate, le battant cogne le mur. */
  porte_forcee: def(1.1, 0.95, (s) => {
    thud(s, 0, 66, 1.2, 0.08);
    s.noise({ gain: 1.2, hold: 0.008, decay: 0.045, filter: 'bp', from: 1500, to: 500, sweep: 0.05, q: 0.6 });
    s.modes(0, [[240, 0.7, 0.05], [530, 0.6, 0.035], [1180, 0.4, 0.02]], 0.1);
    s.drive(1.7);
    s.crack(0, 0.9, 0.0016);
    for (let i = 0; i < 9; i++) {
      const t = 0.02 + rand(0, 1) ** 2 * 0.4;
      s.crack(t, rand(0.1, 0.45), 0.001);
      s.modes(t, [[rand(700, 1900), rand(0.08, 0.3), 0.012]], 0.1);
    }
    thud(s, 0.26, 105, 0.8, 0.05);
    s.modes(0.26, [[190, 0.4, 0.05]]);
  }, { priority: 5, wet: 0.4, gap: 0.5 }),
  /** Le cadre plie sous le levier. */
  force_fenetre: def(0.55, 0.34, (s) => {
    creak(s, 0, rand(620, 800), 0.26, 0.7);
    s.crack(0.3, 0.5, 0.001);
    s.modes(0.3, [[900, 0.4, 0.02], [2100, 0.25, 0.012]], 0.08);
    glass(s, 0.3, 3, 0.12, 0.1);
  }, { variants: 4, priority: 3, wet: 0.12, gap: 0.4 }),
  fenetre_forcee: def(1, 0.6, (s) => {
    s.crack(0, 0.7, 0.0009);
    thud(s, 0, 170, 0.6, 0.03);
    s.noise({ gain: 0.7, decay: 0.025, filter: 'hp', from: 3000 });
    glass(s, 0, 15, 0.4, 0.4);
    s.noise({ at: 0.35, gain: 0.35, attack: 0.12, hold: 0.06, decay: 0.03, filter: 'bp', from: 700, to: 1050, sweep: 0.12, q: 4 });
    thud(s, 0.58, 140, 0.7, 0.035);
  }, { priority: 4, wet: 0.2, gap: 0.5 }),
  outil: def(0.45, 0.42, (s) => {
    clack(s, 0, 1500, 1);
    s.modes(0, [[870, 0.4, 0.05], [2140, 0.3, 0.035]]);
    creak(s, 0.06, 540, 0.2, 0.6);
  }, { variants: 4, priority: 3, wet: 0.15, gap: 0.3 }),

  // --- Fouille ------------------------------------------------------------------------
  /** Une main cherche : à répéter tant que la fouille dure. */
  fouille_mains: def(0.62, 0.18, (s) => {
    for (let i = 0; i < 4; i++) {
      const t = rand(0, 0.32);
      if (Math.random() < 0.45) clack(s, t, rand(700, 2100), rand(0.15, 0.45));
      else cloth(s, t, rand(0.3, 0.6), rand(1000, 2000));
    }
  }, { variants: 8, priority: 2, wet: 0.06, jitter: 0.1, gap: 0.3 }),
  fouille_tissu: def(0.55, 0.17, (s) => {
    cloth(s, 0, 0.9);
    cloth(s, rand(0.14, 0.24), 0.7, 1700);
    if (Math.random() < 0.6) s.modes(rand(0.1, 0.3), [[rand(2500, 3300), 0.2, 0.03], [rand(4100, 5000), 0.1, 0.02]]);
  }, { variants: 6, priority: 2, wet: 0.05, jitter: 0.1, gap: 0.3 }),
  tiroir: def(0.6, 0.38, (s) => {
    s.noise({ gain: 0.6, attack: 0.08, hold: 0.06, decay: 0.03, filter: 'bp', from: 520, to: 860, sweep: 0.12, q: 1.6 });
    thud(s, 0.21, 145, 0.9, 0.035);
    for (let i = 0; i < 4; i++) clack(s, rand(0.2, 0.38), rand(1300, 3000), rand(0.1, 0.3));
  }, { variants: 3, priority: 3, wet: 0.1 }),
  placard: def(0.7, 0.36, (s) => {
    clack(s, 0, 1000, 0.7);
    creak(s, 0.05, 560, 0.16, 0.25);
    for (let i = 0; i < 6; i++) s.modes(rand(0.16, 0.5), [[rand(1900, 3400), rand(0.1, 0.35), 0.05], [rand(4000, 6200), rand(0.05, 0.15), 0.03]]);
  }, { variants: 3, priority: 3, wet: 0.1 }),
  penderie: def(0.7, 0.32, (s) => {
    clack(s, 0, 900, 0.5);
    for (let i = 0; i < 4; i++) s.modes(0.1 + i * around(0.07, 0.3), [[rand(2300, 3000), 0.3, 0.025], [rand(3900, 4700), 0.15, 0.018]]);
    cloth(s, 0.12, 0.8);
    cloth(s, 0.34, 0.6, 1700);
  }, { variants: 3, priority: 3, wet: 0.08 }),
  appareils: def(0.55, 0.36, (s) => {
    clack(s, 0, 1900, 0.8);
    s.noise({ at: 0.05, gain: 0.4, attack: 0.05, decay: 0.03, filter: 'bp', from: 2400, q: 1.5 });
    clack(s, 0.2, 1200, 0.9);
    thud(s, 0.26, 180, 0.5, 0.03);
  }, { variants: 3, priority: 3, wet: 0.08 }),
  papiers: def(0.65, 0.3, (s) => {
    for (let i = 0; i < 7; i++) s.noise({ at: rand(0, 0.45), gain: rand(0.3, 0.8), attack: 0.02, decay: 0.022, filter: 'bp', from: rand(2300, 4600), q: 0.8 });
    clack(s, 0.02, 1100, 0.4);
  }, { variants: 3, priority: 3, wet: 0.06 }),
  prend_bijou: def(0.4, 0.24, (s) => {
    for (let i = 0; i < 5; i++) s.modes(i * 0.035 + rand(0, 0.02), [[rand(4300, 7200), rand(0.2, 0.6), 0.03]]);
    cloth(s, 0.14, 0.45);
  }, { variants: 3, priority: 3, wet: 0.04 }),
  prend_appareil: def(0.4, 0.3, (s) => { clack(s, 0, 1300, 0.6); cloth(s, 0.05, 0.6, 900); thud(s, 0.17, 155, 0.8, 0.03); }, { variants: 3, priority: 3, wet: 0.04 }),
  prend_objet: def(0.4, 0.26, (s) => { cloth(s, 0, 0.9, 1100); thud(s, 0.15, 170, 0.5, 0.03); }, { variants: 3, priority: 3, wet: 0.04 }),
  prend_art: def(0.55, 0.32, (s) => {
    s.modes(0, [[380, 0.6, 0.05], [790, 0.35, 0.035]], 0.05);
    cloth(s, 0.08, 0.7, 900);
    thud(s, 0.28, 120, 0.7, 0.04);
  }, { variants: 2, priority: 3, wet: 0.05 }),
  billets: def(0.5, 0.26, (s) => notes(s, 0, 8, 0.8), { variants: 3, priority: 3, wet: 0.03 }),

  // --- Alarme, radio, téléphone ----------------------------------------------------------
  /** Centrale armée : elle compte avant de sonner. */
  bip_alarme: def(0.13, 0.17, (s) => { s.tone({ from: 2090, gain: 1, attack: 0.003, hold: 0.06, decay: 0.008 }); }, { variants: 1, priority: 4, wet: 0.05, jitter: 0, gap: 0.15 }),
  alarme_coupee: def(0.5, 0.3, (s) => {
    clack(s, 0, 1700, 0.8);
    s.tone({ at: 0.06, from: 2090, gain: 0.5, attack: 0.003, hold: 0.07, decay: 0.01 });
    s.tone({ at: 0.18, from: 1395, gain: 0.6, attack: 0.003, hold: 0.12, decay: 0.03 });
  }, { variants: 1, priority: 5, wet: 0.05, jitter: 0 }),
  bouton_radio: def(0.35, 0.22, (s) => {
    clack(s, 0, 1500, 0.9);
    s.noise({ at: 0.02, gain: 0.5, attack: 0.01, hold: 0.05, decay: 0.04, filter: 'bp', from: 1900, to: 1000, sweep: 0.08, q: 1.2 });
  }, { priority: 3, wet: 0.05 }),
  combine_tombe: def(0.7, 0.45, (s) => {
    for (const [t, g] of [[0, 1], [0.13, 0.55], [0.21, 0.35], [0.26, 0.2]] as const) { clack(s, t, 1250, g); s.modes(t, [[560, g * 0.5, 0.025], [1130, g * 0.3, 0.015]], 0.05); }
  }, { priority: 4, wet: 0.12 }),
  /** L'appel est passé, la police est prévenue : tonalité, puis une note grave. */
  appel_abouti: ui(1.5, 0.46, (s) => {
    for (const t of [0, 0.17]) s.tone({ at: t, from: 440, gain: 0.45, attack: 0.004, hold: 0.09, decay: 0.012 });
    brass(s, 0.38, [38, 44], 0.42, 0.25, 0.22);
  }, 1.5),

  // --- Répliques -----------------------------------------------------------------------------
  /** Méfiant : une question, la fin monte. */
  dit_doute: line(0.34, 0.7, (s) => {
    const f = rand(195, 235);
    mute(s, 0, f, f * 0.94, 0.1, 0.7, false);
    mute(s, 0.15, f * 0.96, f * 1.5, 0.26, 1, true);
  }),
  /** Il a vu : une attaque haute, puis il insiste. */
  dit_alerte: line(0.44, 0.75, (s) => {
    const f = rand(265, 310);
    mute(s, 0, f * 1.45, f * 1.1, 0.16, 1, true);
    mute(s, 0.23, f, f * 1.12, 0.08, 0.75, false);
    mute(s, 0.34, f * 1.1, f * 1.3, 0.17, 0.9, true);
  }, { priority: 4 }),
  dit_peur: line(0.36, 0.8, (s) => {
    const f = rand(330, 380);
    for (let i = 0; i < 4; i++) mute(s, i * around(0.12, 0.12), f * (1 + 0.09 * i), f * (1.12 + 0.09 * i), 0.09, 0.7 + 0.1 * i, i % 2 === 1, 0.05);
  }),
  dit_colere: line(0.46, 0.7, (s) => {
    const f = rand(165, 195);
    mute(s, 0, f * 1.25, f, 0.11, 1, true, 0.03);
    mute(s, 0.17, f * 1.3, f * 0.72, 0.24, 1, true, 0.03);
    s.drive(1.8);
  }, { priority: 4 }),
  dit_soumis: line(0.28, 0.8, (s) => {
    const f = rand(235, 270);
    for (const [t, k] of [[0, 1], [0.14, 0.9], [0.28, 0.75]] as const) mute(s, t, f * k, f * k * 0.9, 0.12, 0.8, false, 0.02);
  }),
  dit_soulage: line(0.2, 0.7, (s) => { const f = rand(200, 230); mute(s, 0, f * 1.12, f * 0.7, 0.38, 0.8, false); }),
  /** Quelqu'un parle bas au téléphone. */
  dit_telephone: line(0.3, 1, (s) => {
    const f = rand(215, 245);
    let t = 0;
    for (let i = 0; i < 6; i++) {
      const long = rand(0.05, 0.11);
      mute(s, t, f * rand(0.88, 1.18), f * rand(0.88, 1.1), long, rand(0.6, 1), i % 2 === 0, 0.015);
      t += long + rand(0.035, 0.06);
    }
  }, { variants: 6, gap: 0.4 }),
  /** Méfiance éveillée : deux notes pincées, pour le joueur seul. */
  mefiance: ui(0.85, 0.24, (s) => { bell(s, 0, 62, 0.8, 0.09, 0.6); bell(s, 0.09, 63, 0.9, 0.13, 0.6); }, 2.5),

  // --- Corps, armes, tenue ----------------------------------------------------------------------
  corps_pose: def(0.6, 0.4, (s) => { cloth(s, 0, 0.7, 800); thud(s, 0.12, 62, 1, 0.08); thud(s, 0.22, 80, 0.45, 0.05); }, { priority: 3, wet: 0.1 }),
  coffre_voiture: def(0.6, 0.55, (s) => { thud(s, 0.04, 78, 1, 0.07); sheet(s, 0.04, 0.5, 170); clack(s, 0.06, 1200, 0.6); }, { priority: 3, wet: 0.25 }),
  corps_decouvert: ui(1.8, 0.5, (s) => {
    brass(s, 0, [44, 50, 51], 0.32, 0.22, 0.3);
    s.tone({ from: 90, to: 41, sweep: 0.08, gain: 0.8, decay: 0.25 });
  }, 3),
  degaine: def(0.3, 0.42, (s) => { cloth(s, 0, 0.7); clack(s, 0.1, 1900, 0.8); clack(s, 0.15, 2700, 0.5); }, { variants: 3, priority: 3, wet: 0.05 }),
  degaine_lame: def(0.36, 0.28, (s) => {
    cloth(s, 0, 0.6);
    s.noise({ at: 0.07, gain: 0.5, attack: 0.03, decay: 0.03, filter: 'bp', from: 3600, to: 6000, sweep: 0.05, q: 5 });
  }, { priority: 3, wet: 0.05 }),
  vetement: def(0.75, 0.28, (s) => {
    cloth(s, 0, 0.9);
    cloth(s, 0.18, 0.7, 900);
    for (let i = 0; i < 18; i++) s.noise({ at: 0.36 + i * 0.013, gain: 0.32, decay: 0.004, filter: 'bp', from: 1900 + i * 110, q: 2 });
  }, { priority: 3, wet: 0.03 }),
  menottes: def(0.8, 0.7, (s) => {
    for (const start of [0, 0.36]) {
      for (let i = 0; i < 6; i++) clack(s, start + i * 0.021, 2700, 0.35);
      clack(s, start + 0.15, 1700, 1);
      s.modes(start + 0.15, [[2950, 0.3, 0.05]]);
    }
  }, { variants: 1, priority: 5, wet: 0.12 }),
  arrestation: ui(2, 0.5, (s) => { brass(s, 0, [50, 53], 0.33, 0.16, 0.12); brass(s, 0.32, [44, 47, 50], 0.33, 0.45, 0.3); }, 1),
  /** Deux bips calmes d'un moniteur, puis une note tiède. */
  hopital: ui(2.4, 0.4, (s) => {
    for (const t of [0, 0.8]) s.tone({ at: t, from: 932, gain: 0.35, attack: 0.004, hold: 0.09, decay: 0.02 });
    [50, 57, 65].forEach((n) => s.tone({ at: 0.3, from: midi(n), gain: 0.22, attack: 0.35, hold: 0.4, decay: 0.3, shape: 'triangle' }));
  }, 1),
  cellule: ui(2, 0.6, (s) => {
    s.noise({ gain: 0.35, attack: 0.25, hold: 0.1, decay: 0.03, filter: 'bp', from: 480, to: 760, sweep: 0.2, q: 7 });
    thud(s, 0.45, 60, 1, 0.12);
    s.modes(0.45, [[142, 0.6, 0.25], [331, 0.45, 0.2], [607, 0.3, 0.14], [1190, 0.15, 0.07]]);
    clack(s, 0.74, 1100, 0.8);
  }, 1),

  // --- Équipe, repérage, argent -------------------------------------------------------------------
  equipe_part: ui(1.2, 0.36, (s) => { thud(s, 0, 95, 0.7, 0.05); clack(s, 0.015, 1300, 0.5); brass(s, 0.16, [50, 57], 0.28, 0.08, 0.07); brass(s, 0.32, [53, 60], 0.3, 0.16, 0.14); }),
  /** Talkie-walkie : souffle, trois notes pressées, souffle. Aucune autre alerte n'a ce grain. */
  alerte_equipe: ui(1.3, 0.52, (s) => {
    s.noise({ gain: 0.5, attack: 0.004, hold: 0.05, decay: 0.012, filter: 'bp', from: 1900, q: 0.8 });
    for (const [i, n] of [77, 77, 82].entries()) s.tone({ at: 0.12 + i * 0.15, from: midi(n), gain: 0.55, attack: 0.004, hold: i === 2 ? 0.2 : 0.07, decay: 0.012, shape: 'triangle' });
    s.noise({ at: 0.7, gain: 0.4, attack: 0.004, hold: 0.04, decay: 0.03, filter: 'bp', from: 1500, q: 0.8 });
    s.tone({ at: 0.12, from: 73, gain: 0.45, attack: 0.02, hold: 0.35, decay: 0.15, shape: 'scie' });
  }, 1.5),
  /** Un fait noté : crayon, puis une note feutrée. */
  note_carnet: ui(1.05, 0.3, (s) => {
    for (const t of [0, 0.09, 0.17]) s.noise({ at: t, gain: 0.5, attack: 0.02, decay: 0.018, filter: 'bp', from: rand(3000, 4200), q: 1.4 });
    bell(s, 0.27, 69, 0.8, 0.13, 0.7);
  }, 0.3),
  vente: ui(1.35, 0.4, (s) => { notes(s, 0, 11, 0.55); thud(s, 0.5, 150, 0.6, 0.03); coins(s, 0.54, 4, 0.35); bell(s, 0.58, 74, 0.4, 0.13); }, 0.2),
  blanchi: ui(1.6, 0.28, (s) => { coins(s, 0, 4, 0.25); bell(s, 0.12, 65, 0.5, 0.18, 0.6); bell(s, 0.24, 72, 0.5, 0.24, 0.6); }, 2),
  soupcon: ui(2, 0.44, (s) => {
    for (const t of [0, 0.2]) { thud(s, t, 130, 0.8, 0.035); clack(s, t, 900, 0.4); }
    brass(s, 0.4, [45, 51], 0.36, 0.3, 0.25);
  }, 2),
  achat_bien: ui(2, 0.5, (s) => {
    for (let i = 0; i < 7; i++) s.modes(i * 0.05 + rand(0, 0.02), [[rand(2600, 4600), rand(0.2, 0.45), 0.05]]);
    brass(s, 0.38, [50, 57, 62, 66], 0.24, 0.4, 0.3);
    [74, 78, 81].forEach((n, i) => bell(s, 0.42 + i * 0.08, n, 0.28, 0.3));
  }, 0.5),
  sonnette: ui(1.7, 0.26, (s) => { bell(s, 0, 76, 0.8, 0.2, 0.8); bell(s, 0.3, 72, 0.8, 0.28, 0.8); }, 1),

  // --- Lointains du jour ----------------------------------------------------------------------------
  moineaux: def(1.8, 0.16, (s) => {
    for (let t = 0; t < 1.5; t += rand(0.09, 0.28)) {
      const f = rand(3600, 5200);
      s.tone({ at: t, from: f, to: f * rand(0.75, 1.3), sweep: 0.02, gain: rand(0.2, 1), attack: 0.006, hold: 0.012, decay: 0.012 });
    }
  }, { variants: 5, rate: 22050, priority: 0, wet: 0.3, jitter: 0.08, gap: 2 }),
  pigeon: def(1.6, 0.16, (s) => {
    const f = rand(390, 450);
    for (const [t, long] of [[0, 0.12], [0.24, 0.4], [0.76, 0.16]] as const) {
      s.tone({ at: t, from: f * 0.94, to: f, sweep: 0.05, gain: 0.8, attack: 0.04, hold: long, decay: 0.05, vibrato: { rate: 24, depth: 0.03 } });
    }
  }, { variants: 3, rate: 22050, priority: 0, wet: 0.3, gap: 3 }),
  /** Chantier au loin. */
  marteau: def(1.9, 0.2, (s) => {
    for (let i = 0, t = 0; i < 5; i++, t += around(0.32, 0.06)) { s.modes(t, [[1650, 0.6, 0.04], [2720, 0.35, 0.03]], 0.02); thud(s, t, 190, 0.7, 0.03); }
  }, { variants: 3, rate: 22050, priority: 0, wet: 0.7, gap: 3 }),
  /** Camion de livraison qui recule. */
  recul: def(3.2, 0.14, (s) => { for (let i = 0; i < 4; i++) s.tone({ at: i * 0.78, from: 1180, gain: 0.8, attack: 0.008, hold: 0.32, decay: 0.012 }); },
    { variants: 1, rate: 22050, priority: 0, wet: 0.5, jitter: 0.03, gap: 6 }),
  /** Clocher : le jour se lève, ou la nuit tombe. */
  cloche_ville: def(7, 0.3, (s) => {
    for (const t of [0, 1.7]) {
      for (const [r, g, d] of [[0.5, 0.5, 1.5], [1, 0.8, 1], [1.19, 0.45, 0.8], [1.5, 0.3, 0.6], [2, 0.35, 0.5], [2.66, 0.15, 0.25]] as const) {
        s.tone({ at: t, from: midi(57) * r, gain: g, attack: 0.004, decay: d });
      }
    }
  }, { variants: 1, rate: 16000, priority: 1, wet: 0.8, jitter: 0, gap: 30 }),
} satisfies Record<string, SoundDef>;
