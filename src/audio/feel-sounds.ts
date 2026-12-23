/** Sons du ressenti : habitant qui rentre, coup reçu, chef blessé, prise d'une rue. Tous sobres, sans attaque sèche ni aigu. */
import { around, midi, rand, type Sketch } from './dsp';
import { clack, def, thud, ui, type SoundDef } from './kit';
import { creak } from './life-sounds';

/** Note soufflée, douce au départ : ni la cloche des récompenses, ni le cuivre des alertes. */
function hum(s: Sketch, at: number, note: number, gain: number, hold: number, decay: number): void {
  s.tone({ at, from: midi(note), gain, attack: 0.025, hold, decay, shape: 'triangle' });
  s.tone({ at, from: midi(note) * 2.004, gain: gain * 0.22, attack: 0.03, hold: hold * 0.6, decay: decay * 0.7 });
}

export const FEEL_SOUNDS = {
  // --- Un habitant rentre ----------------------------------------------------------
  /** Pêne, battant qui grince, puis la porte se referme : aucune autre porte du jeu ne fait les trois. */
  porte_habitant: def(1.45, 0.65, (s) => {
    clack(s, 0, 1250, 0.75);
    thud(s, 0.012, 165, 0.45, 0.03);
    creak(s, 0.14, rand(400, 470), 0.5, 0.5);
    thud(s, 0.86, 98, 1, 0.06);
    s.modes(0.86, [[205, 0.5, 0.06], [390, 0.3, 0.035]]);
    clack(s, 0.89, 1050, 0.5);
  }, { variants: 3, priority: 5, wet: 0.2, jitter: 0.03, gap: 0.8 }),
  /** Pas lourd derrière une cloison : talon puis semelle, sans claquement. Les pas du chef sont un seul choc, plus clair. */
  pas_etouffe: def(0.34, 0.3, (s) => {
    for (const [t, g] of [[0, 1], [around(0.1, 0.1), 0.55]] as const) {
      s.tone({ at: t, from: around(185, 0.06), to: around(88, 0.06), sweep: 0.018, gain: g, attack: 0.005, decay: 0.032 });
      s.noise({ at: t, gain: 0.5 * g, attack: 0.006, decay: 0.02, filter: 'lp', from: 420, to: 180, sweep: 0.03 });
    }
    if (Math.random() < 0.4) creak(s, 0.09, rand(290, 350), 0.1, 0.16);
  }, { variants: 8, rate: 22050, priority: 3, wet: 0.16, jitter: 0.05, gap: 0.2 }),

  // --- Le chef encaisse ----------------------------------------------------------------
  /** Court et sourd, sans claquement : un coup donné, lui, claque. */
  coup_recu: def(0.3, 0.5, (s) => {
    s.tone({ from: around(290, 0.06), to: around(98, 0.05), sweep: 0.026, gain: 1, attack: 0.003, decay: 0.045 });
    // Une part au-dessus de 150 Hz : le reste se perd dans un haut-parleur d'ordinateur portable.
    s.tone({ from: 330, to: 205, sweep: 0.03, gain: 0.45, attack: 0.004, decay: 0.032 });
    s.noise({ gain: 0.55, attack: 0.003, decay: 0.028, filter: 'lp', from: 520, to: 170, sweep: 0.03 });
    s.drive(1.7);
  }, { variants: 4, rate: 32000, priority: 5, wet: 0.03, jitter: 0.05, gap: 0.16 }),
  /** Deux coups feutrés, le second plus faible. */
  battement: ui(0.42, 0.26, (s) => {
    for (const [t, g] of [[0, 1], [0.17, 0.62]] as const) {
      s.tone({ at: t, from: 140, to: 78, sweep: 0.03, gain: g, attack: 0.008, decay: 0.04 });
      s.tone({ at: t, from: 215, to: 165, sweep: 0.03, gain: 0.4 * g, attack: 0.008, decay: 0.03 });
    }
    s.drive(1.5);
  }, 0.4),

  // --- Prise d'une rue --------------------------------------------------------------------
  /** Ça commence : deux notes qui montent. */
  prise_debut: ui(0.95, 0.24, (s) => { hum(s, 0, 57, 0.7, 0.07, 0.07); hum(s, 0.15, 62, 0.9, 0.12, 0.12); }, 1),
  /** C'est gagné : les deux mêmes, puis l'accord s'ouvre. */
  prise_fin: ui(1.7, 0.3, (s) => {
    hum(s, 0, 57, 0.6, 0.07, 0.07);
    hum(s, 0.15, 62, 0.7, 0.07, 0.08);
    for (const n of [62, 66, 69]) hum(s, 0.32, n, 0.42, 0.3, 0.2);
  }, 1),
  /** Ils arrivent : deux frappes graves, note qui descend. */
  renforts: ui(1, 0.3, (s) => {
    for (const [t, n] of [[0, 56], [0.17, 53]] as const) { thud(s, t, 105, 0.55, 0.04); hum(s, t, n, 0.75, 0.08, 0.09); }
  }, 2),
} satisfies Record<string, SoundDef>;
