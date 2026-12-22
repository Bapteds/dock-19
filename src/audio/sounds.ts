/** Recettes de tous les sons ponctuels. Une entrée = un son, tiré en plusieurs variantes. */
import type { RarityId, WeaponId } from '../core/types';
import { around, midi, rand, Sketch } from './dsp';

export interface SoundDef {
  seconds: number;
  /** Nombre de versions calculées. */
  variants: number;
  rate: number;
  /** Niveau dans le mixage. Les tampons ont tous une crête de 0,9. */
  gain: number;
  /** 0 = décor, 5 = vital. Une voix plus faible est coupée d'abord. */
  priority: number;
  /** Envoi vers la réverbération de rue. */
  wet: number;
  /** Variation de hauteur à chaque lecture. */
  jitter: number;
  /** Secondes minimales entre deux départs. */
  gap: number;
  draw(s: Sketch): void;
}

const def = (seconds: number, gain: number, draw: SoundDef['draw'], rest: Partial<SoundDef> = {}): SoundDef => ({
  seconds, gain, draw, variants: 2, rate: 44100, priority: 2, wet: 0.15, jitter: 0.04, gap: 0.03, ...rest,
});
/** Interface : sans réverbération, hauteur fixe. */
const ui = (seconds: number, gain: number, draw: SoundDef['draw'], gap = 0.06): SoundDef =>
  def(seconds, gain, draw, { rate: 32000, variants: 1, wet: 0, jitter: 0, gap, priority: 4 });

/** Note de cloche feutrée, commune à l'interface et aux récompenses. */
function bell(s: Sketch, at: number, note: number, gain: number, decay: number, bright = 1): void {
  const f = midi(note);
  s.tone({ at, from: f, gain, decay, attack: 0.003, fm: { ratio: 2, index: 0.7 * bright, decay: decay * 0.3 } });
  s.tone({ at, from: f * 2.003, gain: gain * 0.25 * bright, decay: decay * 0.6, attack: 0.002 });
}
function brass(s: Sketch, at: number, notes: readonly number[], gain: number, hold: number, decay: number): void {
  for (const n of notes) {
    s.tone({ at, from: midi(n) * 0.985, to: midi(n), sweep: 0.03, gain, attack: 0.03, hold, decay, shape: 'scie' });
    s.tone({ at, from: midi(n) * 1.004, gain: gain * 0.5, attack: 0.05, hold, decay, shape: 'triangle' });
  }
}
function clack(s: Sketch, at: number, f: number, gain: number): void {
  s.crack(at, gain * 0.7, 0.0006);
  s.noise({ at, gain: gain * 0.8, decay: 0.006, filter: 'bp', from: around(f, 0.08), q: 1.5 });
  s.modes(at, [[f * 0.72, gain * 0.35, 0.012], [f * 1.61, gain * 0.25, 0.008]], 0.06);
}
function coins(s: Sketch, at: number, count: number, gain: number): void {
  for (let i = 0; i < count; i++) {
    const t = at + i * 0.045 + rand(0, 0.02);
    const f = rand(3600, 5200);
    s.modes(t, [[f, gain, 0.05], [f * 1.51, gain * 0.6, 0.035], [f * 2.1, gain * 0.3, 0.02]]);
  }
}
function thud(s: Sketch, at: number, f: number, gain: number, decay: number): void {
  s.tone({ at, from: f * 2, to: f, sweep: 0.02, gain, decay });
  s.noise({ at, gain: gain * 0.7, decay: decay * 0.4, filter: 'lp', from: 900, to: 250, sweep: 0.03 });
}
/** Souffle de voix, sans mot : bruit et ton passés dans deux formants. */
function grunt(s: Sketch, at: number, pitch: number, gain: number, length: number): void {
  for (const [f, g] of [[620, 1], [1150, 0.5]] as const) {
    s.noise({ at, gain: gain * g, attack: 0.012, hold: length * 0.4, decay: length * 0.3, filter: 'bp', from: f * 1.15, to: f * 0.8, sweep: length, q: 5 });
  }
  s.tone({ at, from: pitch * 1.25, to: pitch * 0.8, sweep: length * 0.6, gain: gain * 0.4, attack: 0.012, hold: length * 0.3, decay: length * 0.25, shape: 'scie' });
}

/** `weight` : 1 en marche, plus en course. */
function footstep(s: Sketch, weight: number): void {
  s.tone({ from: around(150, 0.12), to: around(78, 0.1), sweep: 0.012, gain: 0.5 * weight, decay: 0.014, attack: 0.002 });
  s.noise({ gain: 0.6, attack: 0.002, decay: 0.009, filter: 'bp', from: around(950, 0.2), to: 500, sweep: 0.02, q: 0.8 });
  // Eau : bouffée douce, puis une ou deux gouttes qui retombent.
  s.noise({ at: 0.012, gain: 0.3 * weight, attack: 0.012, decay: around(0.02, 0.3), filter: 'bp', from: around(3400, 0.2), to: 2000, sweep: 0.05, q: 0.7 });
  for (let i = 0; i < 2; i++) {
    const f = rand(1300, 2400);
    s.tone({ at: rand(0.05, 0.12), from: f, to: f * 1.4, sweep: 0.015, gain: rand(0.02, 0.09), decay: 0.006 });
  }
}

export const SOUNDS = {
  // --- Tirs ------------------------------------------------------------------
  // Le corps est saturé d'abord, l'attaque est posée par-dessus : elle reste la crête du son.
  /** Claquement clair, corps court, culasse. */
  tir_pistolet: def(0.5, 1, (s) => {
    s.noise({ gain: 1.5, decay: around(0.032, 0.15), filter: 'bp', from: around(2300, 0.1), to: 800, sweep: 0.03, q: 0.8 });
    s.tone({ from: around(260, 0.08), to: 92, sweep: 0.02, gain: 0.6, decay: 0.045, attack: 0.0004 });
    s.noise({ at: 0.012, gain: 0.2, decay: 0.08, filter: 'bp', from: 1500, to: 600, sweep: 0.08, q: 0.6 });
    s.drive(1.9);
    s.crack(0, 1, around(0.0009, 0.15));
    s.noise({ gain: 0.85, decay: 0.01, filter: 'hp', from: 1900 });
    clack(s, around(0.058, 0.1), 2900, 0.13);
  }, { variants: 5, priority: 5, wet: 0.42, jitter: 0.035, gap: 0.02 }),
  /** Détonation large et grave, longue queue. */
  tir_fusil_pompe: def(0.95, 1.3, (s) => {
    s.noise({ gain: 2.1, hold: 0.012, decay: around(0.075, 0.12), filter: 'lp', from: 6500, to: 700, sweep: 0.07, q: 0.7 });
    s.noise({ gain: 0.9, decay: 0.05, filter: 'bp', from: 1300, to: 500, sweep: 0.05, q: 0.7 });
    s.tone({ from: around(170, 0.08), to: 52, sweep: 0.035, gain: 0.85, decay: 0.1, attack: 0.0006 });
    s.noise({ at: 0.03, gain: 0.3, decay: 0.19, filter: 'bp', from: 900, to: 330, sweep: 0.15, q: 0.6 });
    s.drive(2.2);
    s.crack(0, 1.1, around(0.0018, 0.15));
    s.noise({ gain: 0.8, decay: 0.022, filter: 'hp', from: 1000 });
  }, { variants: 4, priority: 5, wet: 0.55, jitter: 0.03, gap: 0.02 }),
  /** Très court, plus haut, avec le cliquetis du mécanisme. */
  tir_pm: def(0.26, 0.8, (s) => {
    s.noise({ gain: 1.5, decay: around(0.019, 0.2), filter: 'bp', from: around(3100, 0.12), to: 1250, sweep: 0.02, q: 1 });
    s.tone({ from: around(340, 0.1), to: 135, sweep: 0.014, gain: 0.55, decay: 0.024, attack: 0.0004 });
    s.drive(1.7);
    s.crack(0, 1, around(0.0006, 0.2));
    s.noise({ gain: 0.85, decay: 0.007, filter: 'hp', from: 2800 });
    clack(s, around(0.034, 0.12), 4100, 0.24);
    clack(s, around(0.066, 0.12), 3300, 0.14);
  }, { variants: 7, priority: 5, wet: 0.3, jitter: 0.045, gap: 0.02 }),
  /** Bois sec, puis choc mou. */
  coup_batte: def(0.4, 0.85, (s) => {
    s.crack(0, 0.8, 0.0014);
    s.modes(0, [[430, 0.9, 0.03], [1010, 0.7, 0.018], [1840, 0.45, 0.01], [2900, 0.2, 0.006]], 0.05);
    s.noise({ gain: 0.8, decay: 0.012, filter: 'bp', from: 1500, q: 0.8 });
    thud(s, 0.003, 78, 1, 0.07);
    s.drive(1.5);
  }, { variants: 4, priority: 5, wet: 0.25 }),
  coup_poing: def(0.25, 0.6, (s) => {
    thud(s, 0, 95, 1, 0.045);
    s.noise({ gain: 0.7, decay: 0.014, filter: 'bp', from: 1100, q: 0.8 });
    s.drive(1.4);
  }, { variants: 3, priority: 4 }),
  souffle_batte: def(0.32, 0.32, (s) => {
    s.noise({ gain: 1, attack: 0.09, decay: 0.05, filter: 'bp', from: 350, to: 1500, sweep: 0.12, q: 1.6 });
  }, { variants: 3, wet: 0.05 }),
  arme_vide: def(0.12, 0.4, (s) => { clack(s, 0, 2300, 1); clack(s, 0.028, 1500, 0.4); }, { wet: 0.08, priority: 4 }),

  // --- Impacts et balles -------------------------------------------------------
  impact_corps: def(0.22, 0.6, (s) => {
    thud(s, 0, 105, 1, 0.04);
    s.noise({ gain: 0.9, decay: 0.022, filter: 'bp', from: 1300, to: 500, sweep: 0.02, q: 1 });
    s.noise({ at: 0.014, gain: 0.35, decay: 0.03, filter: 'bp', from: 2600, q: 1.2 });
  }, { variants: 4, priority: 4, wet: 0.08 }),
  impact_couverture: def(0.35, 0.42, (s) => {
    const f = rand(620, 1150);
    s.crack(0, 0.7, 0.0007);
    s.noise({ gain: 0.9, decay: 0.012, filter: 'bp', from: 3000, q: 0.8 });
    s.modes(0, [[f, 0.5, 0.05], [f * 1.83, 0.45, 0.035], [f * 3.07, 0.3, 0.025], [f * 4.6, 0.2, 0.015]]);
    thud(s, 0, 170, 0.5, 0.03);
  }, { variants: 5, wet: 0.2 }),
  impact_mur: def(0.42, 0.42, (s) => {
    s.crack(0, 0.8, 0.0009);
    s.noise({ gain: 1.2, decay: 0.016, filter: 'bp', from: 2100, to: 900, sweep: 0.02, q: 0.7 });
    thud(s, 0, 190, 0.5, 0.025);
    for (let i = 0; i < 9; i++) s.noise({ at: rand(0.03, 0.3), gain: rand(0.05, 0.2), decay: 0.004, filter: 'bp', from: rand(1800, 5000), q: 2 });
  }, { variants: 5, wet: 0.2 }),
  impact_sol: def(0.3, 0.36, (s) => {
    s.crack(0, 0.6, 0.0008);
    s.noise({ gain: 1, decay: 0.01, filter: 'bp', from: 1700, q: 0.8 });
    // Bitume mouillé : petite gerbe.
    s.noise({ at: 0.008, gain: 0.45, attack: 0.01, decay: 0.045, filter: 'hp', from: 3200 });
  }, { variants: 4, wet: 0.12 }),
  ricochet: def(0.55, 0.26, (s) => {
    s.crack(0, 0.7, 0.0006);
    const f = rand(2600, 3600);
    s.tone({ from: f, to: f * 0.42, sweep: 0.2, gain: 0.6, attack: 0.004, decay: 0.1, vibrato: { rate: rand(28, 45), depth: 0.03 } });
    s.noise({ gain: 0.7, decay: 0.09, filter: 'bp', from: f, to: f * 0.45, sweep: 0.2, q: 9 });
  }, { variants: 4, wet: 0.35, gap: 0.12 }),
  /** Balle qui passe : claquement, puis souffle descendant. */
  balle_passe: def(0.24, 0.5, (s) => {
    s.crack(0, 1, 0.0004);
    s.noise({ gain: 0.7, decay: 0.005, filter: 'hp', from: 4000 });
    s.noise({ at: 0.002, gain: 1.1, attack: 0.008, decay: 0.032, filter: 'bp', from: rand(4600, 6000), to: 1300, sweep: 0.05, q: 3.5 });
  }, { variants: 5, priority: 4, wet: 0.1, gap: 0.05 }),
  douille: def(0.5, 0.17, (s) => {
    const f = rand(4300, 5600);
    let t = 0;
    for (let i = 0, hop = rand(0.1, 0.14), g = 1; i < 5; i++, hop *= 0.58, g *= 0.55) {
      s.modes(t, [[f, g, 0.022], [f * 1.47, g * 0.7, 0.016], [f * 2.2, g * 0.3, 0.01]], 0.02);
      t += hop;
    }
  }, { variants: 5, priority: 0, wet: 0.12, jitter: 0.08 }),
  douille_cartouche: def(0.35, 0.2, (s) => {
    for (const [t, g] of [[0, 1], [0.11, 0.5], [0.17, 0.25]] as const) {
      s.modes(t, [[1250, g, 0.012], [2300, g * 0.5, 0.008], [610, g * 0.6, 0.014]], 0.08);
    }
  }, { variants: 3, priority: 0 }),

  // --- Rechargement ------------------------------------------------------------
  pompe: def(0.34, 0.42, (s) => {
    s.noise({ gain: 0.3, attack: 0.03, decay: 0.025, filter: 'bp', from: 1700, q: 1.2 });
    clack(s, 0.055, 1500, 1);
    s.noise({ at: 0.12, gain: 0.3, attack: 0.03, decay: 0.025, filter: 'bp', from: 2200, q: 1.2 });
    clack(s, 0.185, 1900, 1.1);
    s.tone({ at: 0.185, from: 220, to: 130, gain: 0.5, decay: 0.02 });
  }, { variants: 3, priority: 3, wet: 0.14 }),
  chargeur_sort: def(0.22, 0.34, (s) => {
    clack(s, 0, 2600, 0.7);
    s.noise({ at: 0.02, gain: 0.4, attack: 0.04, decay: 0.03, filter: 'bp', from: 2600, to: 1400, sweep: 0.06, q: 1.5 });
  }, { priority: 3, wet: 0.08 }),
  chargeur_entre: def(0.2, 0.42, (s) => {
    s.noise({ gain: 0.25, attack: 0.03, decay: 0.012, filter: 'bp', from: 1800, q: 1.5 });
    clack(s, 0.045, 1700, 1);
    s.tone({ at: 0.045, from: 260, to: 150, gain: 0.6, decay: 0.018 });
  }, { priority: 3, wet: 0.08 }),
  culasse: def(0.22, 0.42, (s) => { clack(s, 0, 2100, 0.6); clack(s, 0.075, 3000, 1); }, { priority: 3, wet: 0.1 }),
  cartouche: def(0.14, 0.32, (s) => {
    clack(s, 0, 1500, 0.5);
    clack(s, 0.045, 2300, 0.9);
  }, { variants: 3, priority: 3, wet: 0.08, jitter: 0.07 }),

  // --- Hommes --------------------------------------------------------------------
  touche_equipe: def(0.4, 0.55, (s) => { grunt(s, 0, 125, 1, 0.16); thud(s, 0, 70, 0.7, 0.07); }, { variants: 4, priority: 5, wet: 0.08, jitter: 0.09, gap: 0.12 }),
  touche_autre: def(0.35, 0.34, (s) => { grunt(s, 0, 140, 1, 0.13); }, { variants: 4, priority: 3, jitter: 0.12, gap: 0.12 }),
  chute: def(0.6, 0.6, (s) => {
    thud(s, 0.02, 68, 1, 0.07);
    thud(s, 0.15, 88, 0.6, 0.05);
    s.noise({ gain: 0.3, attack: 0.03, hold: 0.08, decay: 0.05, filter: 'bp', from: 1600, to: 700, sweep: 0.1, q: 0.8 });
    s.noise({ at: 0.03, gain: 0.25, attack: 0.01, decay: 0.07, filter: 'hp', from: 3000 });
  }, { variants: 3, priority: 4, wet: 0.12 }),
  /** Un des nôtres tombe : deux battements graves. */
  alerte_chute: ui(1.4, 0.7, (s) => {
    for (const [t, g] of [[0, 1], [0.24, 0.7]] as const) s.tone({ at: t, from: 95, to: 46, sweep: 0.04, gain: g, decay: 0.12 });
    for (const n of [50, 51]) s.tone({ from: midi(n), gain: 0.28, attack: 0.02, hold: 0.2, decay: 0.28, shape: 'triangle' });
  }, 0.4),
  mort_equipe: ui(3, 0.7, (s) => {
    for (const [r, g, d] of [[0.5, 0.5, 0.8], [1, 1, 0.65], [1.19, 0.5, 0.5], [2.01, 0.3, 0.35], [2.74, 0.15, 0.2]] as const) {
      s.tone({ from: midi(50) * r, gain: g, decay: d, attack: 0.004 });
    }
  }, 0.5),
  soin: def(0.7, 0.3, (s) => {
    for (const t of [0, 0.2, 0.42]) s.noise({ at: t, gain: rand(0.6, 1), attack: 0.05, decay: 0.035, filter: 'bp', from: rand(1800, 2600), to: 3200, sweep: 0.08, q: 1 });
  }, { priority: 3, wet: 0.05 }),
  soigne: def(0.9, 0.35, (s) => { bell(s, 0, 65, 0.8, 0.16); bell(s, 0.11, 72, 0.9, 0.2); }, { variants: 1, jitter: 0, priority: 4, wet: 0.1 }),
  tissu: def(0.35, 0.3, (s) => {
    s.noise({ gain: 1, attack: 0.06, decay: 0.05, filter: 'bp', from: 900, to: 1900, sweep: 0.1, q: 0.8 });
    thud(s, 0.13, 100, 0.4, 0.04);
  }),
  fouille: def(0.8, 0.28, (s) => {
    for (let i = 0; i < 7; i++) {
      const t = rand(0, 0.6);
      if (i % 2) clack(s, t, rand(900, 2600), rand(0.2, 0.6));
      else s.noise({ at: t, gain: rand(0.3, 0.7), attack: 0.03, decay: 0.03, filter: 'bp', from: rand(1100, 2400), q: 1 });
    }
  }, { variants: 3, wet: 0.08 }),
  sifflet: def(0.6, 0.36, (s) => {
    const f = rand(1750, 2050);
    s.tone({ from: f, to: f * 1.35, sweep: 0.05, gain: 0.8, attack: 0.02, hold: 0.09, decay: 0.03 });
    s.tone({ at: 0.2, from: f * 1.4, to: f * 0.95, sweep: 0.12, gain: 0.8, attack: 0.02, hold: 0.15, decay: 0.04 });
    s.noise({ gain: 0.14, attack: 0.02, hold: 0.3, decay: 0.05, filter: 'bp', from: f * 1.2, q: 3 });
  }, { priority: 3, wet: 0.5, gap: 1.5 }),

  /** Talon amorti, semelle, puis un peu d'eau chassée. */
  pas: def(0.2, 0.1, (s) => footstep(s, 1), { variants: 8, rate: 32000, priority: 0, wet: 0.06, jitter: 0.07, gap: 0.05 }),
  pas_course: def(0.24, 0.15, (s) => footstep(s, 1.6), { variants: 8, rate: 32000, priority: 0, wet: 0.08, jitter: 0.07, gap: 0.05 }),

  // --- Molotov ---------------------------------------------------------------------
  lancer: def(0.4, 0.34, (s) => {
    s.noise({ gain: 1, attack: 0.08, decay: 0.07, filter: 'bp', from: 500, to: 1300, sweep: 0.1, q: 1.2 });
    s.noise({ at: 0.05, gain: 0.4, attack: 0.05, decay: 0.09, filter: 'lp', from: 500 });
  }),
  bris_verre: def(0.8, 0.62, (s) => {
    s.crack(0, 0.8, 0.0008);
    s.noise({ gain: 1.1, decay: 0.03, filter: 'hp', from: 3200 });
    for (let i = 0; i < 26; i++) {
      const t = rand(0, 0.1) + rand(0, 0.7) ** 2;
      s.modes(t, [[rand(2800, 8500), rand(0.1, 0.4) * (1 - t), rand(0.012, 0.05)]]);
    }
  }, { variants: 3, priority: 4, wet: 0.25 }),
  embrasement: def(1.5, 0.75, (s) => {
    s.noise({ gain: 1.4, attack: 0.07, hold: 0.06, decay: 0.24, filter: 'lp', from: 250, to: 1300, sweep: 0.1, q: 0.8 });
    s.tone({ from: 85, to: 38, sweep: 0.2, gain: 0.9, attack: 0.03, decay: 0.2 });
    s.noise({ at: 0.06, gain: 0.35, attack: 0.1, decay: 0.25, filter: 'bp', from: 2800, to: 1200, sweep: 0.3, q: 0.7 });
    s.drive(1.4);
  }, { priority: 4, wet: 0.3 }),

  // --- Rue -------------------------------------------------------------------------
  portieres: def(0.9, 0.5, (s) => {
    for (const [t, g] of [[0.05, 1], [0.34, 0.8], [0.52, 0.6]] as const) {
      thud(s, t, 82, g, 0.06);
      clack(s, t + 0.012, 1300, g * 0.4);
    }
  }, { priority: 3, wet: 0.35, gap: 0.5 }),
  /** Porte de la planque : pêne, puis battant de métal, étouffé. */
  porte: def(0.8, 0.3, (s) => {
    clack(s, 0, 1400, 0.4);
    s.noise({ at: 0.05, gain: 0.12, attack: 0.12, hold: 0.05, decay: 0.05, filter: 'bp', from: 380, to: 520, sweep: 0.2, q: 5 });
    thud(s, 0.32, 74, 1, 0.07);
    s.modes(0.32, [[236, 0.3, 0.09], [521, 0.16, 0.06]]);
    clack(s, 0.36, 1050, 0.3);
  }, { priority: 3, wet: 0.2, gap: 0.5 }),
  freinage: def(1.1, 0.34, (s) => {
    const f = rand(850, 1050);
    s.noise({ gain: 0.8, attack: 0.12, hold: 0.35, decay: 0.08, filter: 'bp', from: f * 1.25, to: f * 0.85, sweep: 0.4, q: 9 });
    s.noise({ gain: 0.5, attack: 0.05, hold: 0.45, decay: 0.09, filter: 'hp', from: 3000 });
    thud(s, 0.62, 60, 0.6, 0.08);
  }, { priority: 3, wet: 0.3, gap: 0.4 }),
  tonnerre: def(6, 0.5, (s) => {
    let t = rand(0, 0.15);
    for (let i = 0; i < 9; i++) {
      s.noise({ at: t, gain: rand(0.4, 1) * (1 - i / 12), attack: rand(0.02, 0.2), decay: rand(0.25, 0.75), filter: 'lp', from: rand(180, 420), to: 70, sweep: 0.6, q: 0.7 });
      t += rand(0.12, 0.5);
    }
    s.drive(1.3);
  }, { rate: 16000, wet: 0.2, jitter: 0.12, gap: 20, priority: 1 }),

  // --- Fouille de conteneurs -----------------------------------------------------------
  ouvre_caisse_enregistreuse: def(1, 0.5, (s) => {
    clack(s, 0, 1500, 0.8);
    s.modes(0.03, [[2637, 0.8, 0.16], [5274, 0.35, 0.09], [7900, 0.15, 0.05]], 0.002);
    s.noise({ at: 0.06, gain: 0.35, attack: 0.05, decay: 0.03, filter: 'bp', from: 1500, q: 1 });
    coins(s, 0.17, 5, 0.25);
  }, { variants: 1, priority: 4 }),
  ouvre_coffre_fort: def(1.3, 0.65, (s) => {
    for (const t of [0, 0.07, 0.14]) clack(s, t, 2500, 0.35);
    thud(s, 0.27, 62, 1.1, 0.1);
    s.modes(0.27, [[310, 0.5, 0.12], [742, 0.3, 0.08], [1190, 0.2, 0.05]]);
    s.noise({ at: 0.42, gain: 0.25, attack: 0.15, hold: 0.1, decay: 0.09, filter: 'bp', from: 420, to: 640, sweep: 0.2, q: 7 });
  }, { variants: 1, priority: 4, wet: 0.2 }),
  ouvre_caisse: def(0.6, 0.5, (s) => {
    s.crack(0, 0.6, 0.0016);
    s.modes(0, [[330, 0.8, 0.035], [710, 0.6, 0.025], [1290, 0.3, 0.015]], 0.06);
    s.noise({ at: 0.04, gain: 0.4, attack: 0.04, decay: 0.05, filter: 'bp', from: 900, to: 1700, sweep: 0.1, q: 2 });
    thud(s, 0.2, 120, 0.5, 0.04);
  }, { priority: 4 }),

  // --- Interface ---------------------------------------------------------------------------
  survol: ui(0.05, 0.09, (s) => { s.tone({ from: 1500, gain: 1, decay: 0.006 }); }, 0.05),
  clic: ui(0.09, 0.26, (s) => {
    s.crack(0, 0.3, 0.0008);
    s.tone({ from: 1150, to: 760, sweep: 0.01, gain: 1, decay: 0.013 });
  }, 0.04),
  valide: ui(0.4, 0.28, (s) => { bell(s, 0, 69, 0.8, 0.06); bell(s, 0.065, 74, 1, 0.08); }),
  refus: ui(0.32, 0.36, (s) => {
    for (const t of [0, 0.095]) {
      s.tone({ at: t, from: 175, to: 145, sweep: 0.04, gain: 1, attack: 0.003, hold: 0.025, decay: 0.022, shape: 'carre' });
    }
  }, 0.15),
  ouvre: ui(0.25, 0.2, (s) => { s.noise({ gain: 1, attack: 0.05, decay: 0.03, filter: 'bp', from: 600, to: 2000, sweep: 0.06, q: 1.3 }); clack(s, 0.07, 1700, 0.35); }),
  ferme: ui(0.22, 0.2, (s) => { s.noise({ gain: 1, attack: 0.03, decay: 0.03, filter: 'bp', from: 2000, to: 600, sweep: 0.05, q: 1.3 }); clack(s, 0.05, 1100, 0.35); }),
  argent: ui(0.6, 0.32, (s) => { clack(s, 0, 1600, 0.5); coins(s, 0.03, 4, 0.6); }, 0.12),
  recolte: ui(0.9, 0.38, (s) => {
    // Billets comptés, puis pièces.
    for (let i = 0; i < 6; i++) s.noise({ at: i * 0.036, gain: 0.55, attack: 0.004, decay: 0.009, filter: 'bp', from: 2600 + i * 220, q: 1 });
    coins(s, 0.2, 7, 0.5);
    bell(s, 0.24, 77, 0.45, 0.13);
  }, 0.15),
  equipe: ui(0.3, 0.32, (s) => { clack(s, 0, 1700, 0.7); clack(s, 0.08, 2600, 1); }),
  demonte: ui(0.6, 0.34, (s) => { for (const [t, f] of [[0, 1500], [0.09, 2300], [0.16, 1100], [0.27, 3100], [0.34, 1900]] as const) clack(s, t, f, 1 - t); }),
  relance: ui(0.8, 0.34, (s) => {
    for (let i = 0, t = 0; i < 9; i++, t += 0.025 + i * 0.007) clack(s, t, 2100 + (i % 3) * 260, 0.6);
    bell(s, 0.46, 74, 0.6, 0.09);
  }),
  amelioration: ui(1.5, 0.46, (s) => {
    for (const t of [0, 0.15]) { thud(s, t, 120, 0.8, 0.03); s.modes(t, [[1480, 0.4, 0.05], [2630, 0.25, 0.035]]); }
    [62, 69, 74, 77].forEach((n, i) => bell(s, 0.3 + i * 0.06, n, 0.6, 0.26));
  }, 0.2),
  jalon: ui(2.8, 0.55, (s) => {
    brass(s, 0, [50, 57], 0.3, 0.1, 0.07);
    brass(s, 0.22, [53, 60], 0.3, 0.1, 0.07);
    brass(s, 0.44, [50, 57, 62, 65, 69], 0.24, 0.55, 0.32);
    s.tone({ at: 0.44, from: 90, to: midi(38), sweep: 0.05, gain: 0.7, decay: 0.35 });
    [74, 77, 81, 86].forEach((n, i) => bell(s, 0.5 + i * 0.085, n, 0.28, 0.4));
  }, 0.6),
  jalon_recu: ui(1.4, 0.45, (s) => { coins(s, 0, 6, 0.3); [65, 69, 72, 77].forEach((n, i) => bell(s, 0.05 + i * 0.07, n, 0.6, 0.24)); }),
  progres: ui(0.9, 0.36, (s) => { bell(s, 0, 74, 0.7, 0.12); bell(s, 0.1, 81, 0.8, 0.18); }, 0.3),
  recrue: ui(1.1, 0.42, (s) => { brass(s, 0, [50, 57], 0.35, 0.08, 0.06); brass(s, 0.18, [55, 62], 0.35, 0.2, 0.15); }),
  depart: ui(1.3, 0.42, (s) => { brass(s, 0, [57, 60], 0.3, 0.1, 0.08); brass(s, 0.24, [50, 53], 0.35, 0.25, 0.2); }, 0.4),
  alarme: ui(1.5, 0.42, (s) => {
    for (const t of [0, 0.36, 0.72]) {
      s.tone({ at: t, from: midi(74), gain: 0.7, attack: 0.006, hold: 0.09, decay: 0.05, shape: 'carre' });
      s.tone({ at: t + 0.14, from: midi(68), gain: 0.7, attack: 0.006, hold: 0.09, decay: 0.05, shape: 'carre' });
    }
  }, 1),
  repere: ui(1.1, 0.5, (s) => {
    brass(s, 0, [50, 56, 62], 0.4, 0.09, 0.18);
    s.tone({ from: 110, to: 48, sweep: 0.05, gain: 0.8, decay: 0.12 });
  }, 5),
  telephone: ui(0.7, 0.24, (s) => {
    for (const t of [0, 0.13, 0.26]) { s.tone({ at: t, from: 941, gain: 0.5, hold: 0.06, decay: 0.008 }); s.tone({ at: t, from: 1336, gain: 0.5, hold: 0.06, decay: 0.008 }); }
  }, 1),
  police_monte: ui(1.8, 0.5, (s) => {
    [435, 580, 435].forEach((f, i) => s.tone({ at: i * 0.17, from: f, gain: 0.35, attack: 0.01, hold: 0.12, decay: 0.02, shape: 'carre' }));
    s.tone({ from: 73, gain: 0.8, attack: 0.02, hold: 0.4, decay: 0.25, shape: 'scie' });
  }, 1),
  police_baisse: ui(1.4, 0.36, (s) => { bell(s, 0, 69, 0.6, 0.15); bell(s, 0.16, 65, 0.6, 0.15); bell(s, 0.32, 62, 0.8, 0.24); }, 1),
  pause: ui(0.35, 0.3, (s) => { s.tone({ from: 420, to: 150, sweep: 0.06, gain: 1, attack: 0.004, decay: 0.07 }); }),
  reprise: ui(0.35, 0.3, (s) => { s.tone({ from: 160, to: 430, sweep: 0.05, gain: 1, attack: 0.004, hold: 0.04, decay: 0.05 }); }),
  ordre: ui(0.12, 0.17, (s) => { s.tone({ from: 640, gain: 0.8, decay: 0.012 }); s.tone({ at: 0.035, from: 880, gain: 1, decay: 0.014 }); }, 0.08),
  mission: ui(2.2, 0.5, (s) => {
    s.tone({ from: 120, to: midi(26), sweep: 0.08, gain: 1, decay: 0.4 });
    brass(s, 0, [38, 45, 50], 0.35, 0.3, 0.35);
  }),
  victoire: ui(3.4, 0.58, (s) => {
    brass(s, 0, [53, 57, 60], 0.25, 0.16, 0.08);
    brass(s, 0.3, [55, 58, 62], 0.25, 0.16, 0.08);
    brass(s, 0.6, [50, 57, 62, 66, 69], 0.24, 0.9, 0.4);
    s.tone({ at: 0.6, from: 100, to: midi(38), sweep: 0.05, gain: 0.8, decay: 0.45 });
    [74, 78, 81].forEach((n, i) => bell(s, 0.7 + i * 0.1, n, 0.25, 0.45));
  }, 1),
  repli: ui(2.2, 0.48, (s) => { brass(s, 0, [50, 57], 0.35, 0.18, 0.1); brass(s, 0.34, [48, 55, 60], 0.3, 0.5, 0.3); }, 1),
  defaite: ui(3.6, 0.58, (s) => {
    [[57, 60, 64], [55, 58, 62], [50, 53, 57]].forEach((c, i) => brass(s, i * 0.45, c.map((n) => n - 5), 0.27, i === 2 ? 0.8 : 0.24, i === 2 ? 0.45 : 0.12));
    s.tone({ at: 0.9, from: 70, to: 36, sweep: 0.3, gain: 0.9, decay: 0.5 });
  }, 1),

  // --- Butin : chaque rareté ajoute une couche ------------------------------------------------
  butin_commun: ui(0.4, 0.3, (s) => { clack(s, 0, 1500, 0.35); bell(s, 0.02, 65, 0.9, 0.07, 0.5); }, 0.15),
  butin_inhabituel: ui(0.8, 0.36, (s) => { clack(s, 0, 1500, 0.3); bell(s, 0.02, 65, 0.8, 0.11, 0.7); bell(s, 0.11, 72, 0.9, 0.16, 0.8); }, 0.15),
  butin_rare: ui(1.5, 0.43, (s) => {
    [65, 69, 72, 77].forEach((n, i) => bell(s, i * 0.075, n, 0.7 + i * 0.08, 0.2 + i * 0.05));
    s.tone({ from: midi(41), gain: 0.4, decay: 0.25, attack: 0.01 });
  }, 0.15),
  butin_epique: ui(2.6, 0.52, (s) => {
    s.noise({ gain: 0.25, attack: 0.28, decay: 0.05, filter: 'bp', from: 900, to: 5000, sweep: 0.2, q: 1.5 });
    [62, 65, 69, 74, 77].forEach((n, i) => bell(s, i * 0.06, n, 0.45, 0.2));
    [50, 57, 65, 69, 76].forEach((n) => bell(s, 0.33, n, 0.5, 0.6));
    s.tone({ at: 0.33, from: 110, to: midi(38), sweep: 0.06, gain: 1, decay: 0.4 });
    [81, 84, 88, 93].forEach((n, i) => bell(s, 0.45 + i * 0.09, n, 0.2, 0.35));
  }, 0.3),
  butin_legendaire: ui(5, 0.68, (s) => {
    s.noise({ gain: 0.35, attack: 0.55, decay: 0.04, filter: 'bp', from: 500, to: 6500, sweep: 0.4, q: 1.3 });
    [50, 57, 62, 65, 69, 74, 77, 81].forEach((n, i) => bell(s, i * 0.07, n, 0.25 + i * 0.03, 0.2));
    s.crack(0.6, 0.5, 0.002);
    s.tone({ at: 0.6, from: 150, to: midi(26), sweep: 0.09, gain: 1.4, decay: 0.7 });
    brass(s, 0.6, [50, 57, 62, 66, 69, 76], 0.17, 1, 0.6);
    [62, 66, 69, 74, 78].forEach((n) => bell(s, 0.6, n, 0.35, 1));
    for (let i = 0; i < 14; i++) bell(s, 0.85 + i * 0.13, [81, 86, 90, 93, 98][(i * 3) % 5]!, 0.2 * (1 - i / 18), 0.35);
  }, 0.5),
} satisfies Record<string, SoundDef>;

export type SoundId = keyof typeof SOUNDS;
export const SOUND_IDS = Object.keys(SOUNDS) as SoundId[];

export const SHOT_SOUND: Record<Exclude<WeaponId, 'batte' | 'couteau'>, SoundId> = {
  pistolet: 'tir_pistolet', fusil_pompe: 'tir_fusil_pompe', pm: 'tir_pm',
  // Provisoire, dev-son leur donne une voix.
  fusil_assaut: 'tir_pm', precision: 'tir_fusil_pompe', revolver: 'tir_pistolet',
};
export const LOOT_SOUND: Record<RarityId, SoundId> = {
  commun: 'butin_commun', inhabituel: 'butin_inhabituel', rare: 'butin_rare',
  epique: 'butin_epique', legendaire: 'butin_legendaire',
};

// ---------------------------------------------------------------------------
// Boucles : un ou deux canaux, raccord fondu.
// ---------------------------------------------------------------------------

export interface LoopDef { rate: number; channels: 1 | 2; draw(): Float32Array<ArrayBuffer> }

function rainBed(): Float32Array<ArrayBuffer> {
  const s = new Sketch(7.5, 32000);
  s.noise({ gain: 0.5, hold: 8, decay: 1, filter: 'bp', from: 5200, q: 0.5 });
  s.noise({ gain: 0.7, hold: 8, decay: 1, filter: 'lp', from: 900, q: 0.6 });
  for (let i = 0; i < 260; i++) s.noise({ at: rand(0, 7.4), gain: rand(0.1, 0.7) ** 1.5, decay: rand(0.002, 0.007), filter: 'bp', from: rand(1800, 7500), q: 2.5 });
  return s.loop(0.8, 0.1);
}
/** Gouttes proches, sur tôle et dans les flaques. Longueur différente du fond : jamais la même combinaison. */
function rainDrops(): Float32Array<ArrayBuffer> {
  const s = new Sketch(11.3, 32000);
  for (let i = 0; i < 95; i++) {
    const at = rand(0, 11);
    const f = rand(900, 2600);
    if (i % 3) s.tone({ at, from: f, to: f * 1.5, sweep: 0.02, gain: rand(0.05, 0.4), decay: rand(0.006, 0.018) });
    else s.modes(at, [[f * 0.6, rand(0.1, 0.4), 0.02], [f * 1.4, rand(0.05, 0.2), 0.012]]);
  }
  return s.loop(0.5, 0.03);
}
function city(): Float32Array<ArrayBuffer> {
  const s = new Sketch(14, 8000);
  s.noise({ gain: 1, hold: 15, decay: 1, filter: 'lp', from: 130, q: 0.6 });
  s.noise({ gain: 0.25, hold: 15, decay: 1, filter: 'bp', from: 420, q: 0.6 });
  // Voitures au loin.
  for (let i = 0; i < 4; i++) s.noise({ at: 1 + i * 3 + rand(0, 1), gain: rand(0.3, 0.6), attack: 1.2, decay: 0.6, filter: 'bp', from: rand(300, 500), to: 260, sweep: 1.5, q: 0.9 });
  return s.loop(1.5, 0.1);
}
function neon(): Float32Array<ArrayBuffer> {
  const s = new Sketch(5.7, 22050);
  for (const [f, g] of [[100, 0.5], [200, 0.35], [300, 0.3], [500, 0.16], [900, 0.1], [1700, 0.06]] as const) s.tone({ from: f, gain: g, hold: 7, decay: 1 });
  for (let burst = 0; burst < 4; burst++) {
    const t = rand(0.3, 5);
    for (let i = 0; i < 12; i++) s.noise({ at: t + rand(0, 0.25), gain: rand(0.3, 1.3), decay: rand(0.001, 0.004), filter: 'bp', from: rand(2500, 6000), q: 1.5 });
  }
  return s.loop(0.2, 0.1);
}
function fire(): Float32Array<ArrayBuffer> {
  const s = new Sketch(4.9, 32000);
  s.noise({ gain: 0.7, hold: 6, decay: 1, filter: 'lp', from: 320, q: 0.7 });
  s.noise({ gain: 0.16, hold: 6, decay: 1, filter: 'bp', from: 1500, q: 0.6 });
  for (let i = 0; i < 120; i++) s.noise({ at: rand(0, 4.8), gain: rand(0.1, 1.1) ** 2, decay: rand(0.001, 0.006), filter: 'bp', from: rand(1200, 6000), q: 1.4 });
  return s.loop(0.5, 0.11);
}
/** Deux tons à la française ; les notes durent un nombre entier de périodes. */
function siren(low: number, high: number): Float32Array<ArrayBuffer> {
  const s = new Sketch(1.1, 22050);
  for (const [at, f] of [[0, low], [0.55, high]] as const) {
    s.tone({ at: at + 0.004, from: f, gain: 0.7, attack: 0.012, hold: 0.5, decay: 0.006, shape: 'carre' });
    s.tone({ at: at + 0.004, from: f * 2.005, gain: 0.2, attack: 0.012, hold: 0.5, decay: 0.006, shape: 'scie' });
  }
  return s.loop(0.0001, 0.16);
}

export const LOOPS = {
  pluie: { rate: 32000, channels: 2, draw: rainBed },
  gouttes: { rate: 32000, channels: 2, draw: rainDrops },
  ville: { rate: 8000, channels: 2, draw: city },
  neon: { rate: 22050, channels: 1, draw: neon },
  feu: { rate: 32000, channels: 1, draw: fire },
  sirene_a: { rate: 22050, channels: 1, draw: () => siren(435, 580) },
  sirene_b: { rate: 22050, channels: 1, draw: () => siren(425, 566) },
} satisfies Record<string, LoopDef>;
export type LoopId = keyof typeof LOOPS;
export const LOOP_IDS = Object.keys(LOOPS) as LoopId[];

// ---------------------------------------------------------------------------
// Notes de la musique, jouées à d'autres hauteurs par changement de vitesse.
// ---------------------------------------------------------------------------

export interface NoteDef { seconds: number; rate: number; /** Note MIDI d'origine. */ root: number; draw(s: Sketch): void }
export const NOTES = {
  piano: {
    seconds: 3.2, rate: 32000, root: 62, draw(s) {
      const f = midi(62);
      s.tone({ from: f, gain: 0.8, attack: 0.004, decay: 0.7, fm: { ratio: 1, index: 0.9, decay: 0.25 } });
      s.tone({ from: f * 1.003, gain: 0.35, attack: 0.004, decay: 0.55 });
      s.tone({ from: f * 7.02, gain: 0.06, decay: 0.04 });
    },
  },
  nappe: {
    seconds: 9, rate: 22050, root: 50, draw(s) {
      const f = midi(50);
      for (const [r, g] of [[0.996, 0.3], [1, 0.4], [1.0045, 0.3]] as const) s.tone({ from: f * r, gain: g, attack: 2.4, hold: 2, decay: 0.75, shape: 'triangle' });
      s.tone({ from: f * 2.002, gain: 0.12, attack: 3, hold: 1.2, decay: 0.7 });
      s.noise({ gain: 0.05, attack: 2.5, hold: 1.5, decay: 0.6, filter: 'bp', from: 700, q: 1 });
    },
  },
  basse: {
    seconds: 1.8, rate: 22050, root: 38, draw(s) {
      const f = midi(38);
      s.tone({ from: f, gain: 0.9, attack: 0.006, decay: 0.38 });
      s.tone({ from: f * 2, gain: 0.3, attack: 0.004, decay: 0.2, shape: 'triangle' });
      s.noise({ gain: 0.12, decay: 0.01, filter: 'bp', from: 900, q: 1 });
    },
  },
  coeur: {
    seconds: 0.6, rate: 22050, root: 38, draw(s) {
      s.tone({ from: 105, to: 47, sweep: 0.03, gain: 1, decay: 0.09 });
      s.noise({ gain: 0.2, decay: 0.012, filter: 'lp', from: 700 });
    },
  },
  balai: {
    seconds: 0.2, rate: 32000, root: 60, draw(s) {
      s.noise({ gain: 1, attack: 0.004, decay: 0.022, filter: 'hp', from: 5200 });
    },
  },
  tom: {
    seconds: 0.7, rate: 22050, root: 45, draw(s) {
      s.tone({ from: 150, to: 98, sweep: 0.04, gain: 1, decay: 0.1 });
      s.noise({ gain: 0.25, decay: 0.03, filter: 'bp', from: 600, q: 0.8 });
    },
  },
} satisfies Record<string, NoteDef>;
export type NoteId = keyof typeof NOTES;
export const NOTE_IDS = Object.keys(NOTES) as NoteId[];

/** Écho d'une rue bordée de façades : premières réflexions, puis traîne sombre et courte. */
export function streetImpulse(rate: number): [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>] {
  const side = (offset: number) => {
    const s = new Sketch(1.3, rate);
    for (const [t, g] of [[0.021, 0.5], [0.043, 0.42], [0.071, 0.3], [0.118, 0.24], [0.176, 0.14]] as const) {
      s.noise({ at: t + offset, gain: g, decay: 0.004, filter: 'lp', from: 4200 });
    }
    s.noise({ at: 0.02, gain: 0.16, attack: 0.02, decay: 0.17, filter: 'lp', from: 3600, to: 800, sweep: 0.3 });
    return s.finish(0.9).data;
  };
  return [side(0), side(0.0047)];
}
