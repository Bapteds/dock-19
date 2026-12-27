/** Sons ponctuels de la conduite : frôlement, objets renversés, échappement, freins à air. */
import { around, rand } from './dsp';
import { clack, def, thud, type SoundDef } from './kit';

export const CAR_SOUNDS = {
  /** Aile qui touche à peine : râpe brève, ni grave ni verre. */
  choc_frole: def(0.3, 0.42, (s) => {
    s.noise({ gain: 0.8, attack: 0.008, hold: 0.04, decay: 0.028, filter: 'bp', from: 1900, to: 1100, sweep: 0.08, q: 1.1 });
    s.modes(0, [[320, 0.5, 0.025], [760, 0.3, 0.018]], 0.08);
  }, { variants: 3, priority: 2, wet: 0.15, gap: 0.2 }),

  // --- Objets légers : le métal creux roule, le plastique rebondit, la tôle sonne, le bois casse ------------
  renverse_poubelle: def(1.2, 0.62, (s) => {
    thud(s, 0, 120, 0.7, 0.05);
    for (const [t, g] of [[0, 1], [around(0.2, 0.1), 0.55], [around(0.37, 0.1), 0.4], [around(0.62, 0.1), 0.2]] as const) {
      s.modes(t, [[215, 0.8 * g, 0.11], [492, 0.7 * g, 0.09], [905, 0.5 * g, 0.06], [1560, 0.3 * g, 0.04]], 0.05);
      s.noise({ at: t, gain: 0.6 * g, decay: 0.012, filter: 'bp', from: 1500, q: 0.8 });
    }
    for (let i = 0; i < 9; i++) s.noise({ at: rand(0.05, 0.6), gain: rand(0.08, 0.25), attack: 0.004, decay: 0.02, filter: 'bp', from: rand(2200, 4200), q: 1 });
  }, { variants: 3, priority: 3, wet: 0.25, jitter: 0.06, gap: 0.08 }),
  renverse_cone: def(0.65, 0.5, (s) => {
    for (const [t, g] of [[0, 1], [around(0.19, 0.1), 0.45], [around(0.32, 0.1), 0.28], [around(0.41, 0.1), 0.16]] as const) {
      s.tone({ at: t, from: around(300, 0.06), to: 185, sweep: 0.012, gain: g, attack: 0.002, decay: 0.026 });
      s.noise({ at: t, gain: 0.6 * g, attack: 0.001, decay: 0.014, filter: 'bp', from: 720, q: 1.6 });
    }
  }, { variants: 3, priority: 3, wet: 0.15, jitter: 0.07, gap: 0.06 }),
  renverse_panneau: def(1.3, 0.56, (s) => {
    s.crack(0, 0.7, 0.001);
    for (const [t, g] of [[0, 1], [around(0.48, 0.08), 0.5], [around(0.6, 0.06), 0.25]] as const) {
      s.modes(t, [[328, 0.5 * g, 0.07], [1190, 0.6 * g, 0.16], [2680, 0.4 * g, 0.13], [4320, 0.2 * g, 0.07]], 0.02);
      s.noise({ at: t, gain: 0.5 * g, decay: 0.01, filter: 'bp', from: 2400, q: 0.8 });
    }
    s.tone({ from: 142, gain: 0.4, attack: 0.01, decay: 0.1, shape: 'triangle', vibrato: { rate: 17, depth: 0.12 } });
  }, { variants: 3, priority: 3, wet: 0.3, jitter: 0.04, gap: 0.08 }),
  renverse_cloture: def(1.1, 0.64, (s) => {
    thud(s, 0, 112, 0.6, 0.04);
    for (let i = 0; i < 6; i++) {
      const t = i ? rand(0.01, 0.12) : 0, g = i ? rand(0.4, 0.8) : 1;
      s.crack(t, 0.7 * g, rand(0.0008, 0.002));
      s.modes(t, [[rand(380, 560), 0.6 * g, 0.022], [rand(900, 1300), 0.4 * g, 0.014], [rand(1900, 2500), 0.2 * g, 0.008]], 0.08);
    }
    // Les planches retombent.
    for (let i = 0; i < 5; i++) { const t = rand(0.28, 0.8); s.modes(t, [[rand(290, 480), rand(0.15, 0.4), 0.026], [rand(700, 1000), 0.15, 0.014]], 0.08); }
  }, { variants: 4, priority: 3, wet: 0.2, jitter: 0.06, gap: 0.07 }),

  // --- Mécanique ---------------------------------------------------------------------------
  /** Pied levé dans les tours : l'échappement crépite. */
  petarade: def(0.5, 0.3, (s) => {
    for (let i = 0, t = 0.03; i < 4; i++, t += rand(0.05, 0.11)) {
      const g = rand(0.4, 1);
      s.tone({ at: t, from: 210, to: 105, sweep: 0.01, gain: g, attack: 0.0008, decay: 0.014 });
      s.noise({ at: t, gain: 0.8 * g, decay: 0.009, filter: 'bp', from: 900, q: 0.7 });
    }
  }, { variants: 4, priority: 1, wet: 0.35, jitter: 0.06, gap: 0.8 }),
  /** Freins à air d'un poids lourd qui vient de s'arrêter. */
  freins_air: def(0.7, 0.24, (s) => {
    s.noise({ gain: 1, attack: 0.008, hold: 0.13, decay: 0.07, filter: 'bp', from: 5200, to: 2600, sweep: 0.15, q: 0.6 });
    clack(s, 0.02, 1100, 0.4);
  }, { variants: 2, rate: 32000, priority: 1, wet: 0.25, jitter: 0.06, gap: 1.2 }),
} satisfies Record<string, SoundDef>;
