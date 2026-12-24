/** Sons ponctuels de la V4 : heures du jour, suites d'un crime, secours, orage, radio, tribunal, prison. */
import { glass, sheet } from './city-sounds';
import { around, midi, rand, type Sketch } from './dsp';
import { brass, clack, def, thud, ui, type SoundDef } from './kit';
import { creak } from './life-sounds';
import { blackbird } from './town-loops';

/** Bitume sec : talon, puis semelle qui frotte. Aucune eau. */
function dryStep(s: Sketch, weight: number): void {
  s.tone({ from: around(190, 0.1), to: around(96, 0.1), sweep: 0.011, gain: 0.5 * weight, decay: 0.014, attack: 0.002 });
  s.noise({ gain: 0.7, attack: 0.001, decay: 0.007, filter: 'bp', from: around(1500, 0.2), to: 800, sweep: 0.015, q: 0.9 });
  s.noise({ at: around(0.04, 0.2), gain: 0.2 * weight, attack: 0.012, decay: 0.014, filter: 'bp', from: around(2300, 0.2), q: 0.7 });
}
/** Grosse cloche : partiels inégaux, le grave dure. */
function churchBell(s: Sketch, at: number, note: number, gain: number, long: number): void {
  for (const [r, g, d] of [[0.5, 0.5, 1.5], [1, 0.8, 1], [1.19, 0.45, 0.8], [1.5, 0.3, 0.6], [2, 0.35, 0.5], [2.66, 0.15, 0.25]] as const) {
    s.tone({ at, from: midi(note) * r, gain: gain * g, attack: 0.004, decay: d * long });
  }
}
/** Choc de métal dans un couloir de béton. */
function slam(s: Sketch, at: number, gain: number): void {
  thud(s, at, 64, gain, 0.12);
  s.modes(at, [[148, 0.6 * gain, 0.3], [337, 0.5 * gain, 0.24], [611, 0.35 * gain, 0.17], [1190, 0.2 * gain, 0.09], [2350, 0.1 * gain, 0.05]], 0.03);
}
function bark(s: Sketch, at: number, f: number, gain: number): void {
  s.voice({ at, gain, attack: 0.008, hold: 0.045, decay: 0.03, from: f * 1.35, to: f * 0.7, sweep: 0.05, formants: [[720, 520, 1, 4], [1550, 1100, 0.7, 5]], breath: 0.4, rough: 0.12 });
}
function knock(s: Sketch, at: number, gain: number): void {
  s.crack(at, 0.25 * gain, 0.0012);
  s.modes(at, [[205, gain, 0.03], [395, 0.6 * gain, 0.02], [820, 0.25 * gain, 0.012]], 0.05);
}

/** Lointain d'une heure ou d'un quartier : discret, jamais prioritaire. */
const far = (gain: number, seconds: number, draw: SoundDef['draw'], rest: Partial<SoundDef> = {}): SoundDef =>
  def(seconds, gain, draw, { rate: 22050, variants: 3, priority: 0, wet: 0.5, jitter: 0.05, gap: 3, ...rest });

export const TOWN_SOUNDS = {
  // --- Pas au sec ---------------------------------------------------------------
  pas_sec: def(0.18, 0.09, (s) => dryStep(s, 1), { variants: 8, rate: 32000, priority: 0, wet: 0.08, jitter: 0.07, gap: 0.05 }),
  pas_sec_course: def(0.2, 0.14, (s) => dryStep(s, 1.6), { variants: 8, rate: 32000, priority: 0, wet: 0.1, jitter: 0.07, gap: 0.05 }),

  // --- Heures du jour --------------------------------------------------------------
  merle: far(0.2, 2.6, (s) => blackbird(s, 0, 1), { variants: 5 }),
  mouette: far(0.22, 2.2, (s) => {
    const f = rand(820, 980);
    for (let i = 0, t = 0; i < 5; i++, t += around(0.34, 0.12)) {
      s.voice({ at: t, gain: 1 - 0.13 * i, attack: 0.03, hold: 0.09, decay: 0.05, from: f * 1.05, to: f * (i ? 1.42 : 1.7), sweep: 0.07, formants: [[1500, 1900, 1, 3], [3100, 3400, 0.5, 5]], breath: 0.12, rough: 0.03 });
    }
  }, { variants: 4, wet: 0.7 }),
  /** Nuit sèche, en banlieue. */
  chouette: far(0.18, 2.8, (s) => {
    const f = rand(390, 430);
    s.tone({ from: f, to: f * 0.96, sweep: 0.2, gain: 0.9, attack: 0.08, hold: 0.3, decay: 0.07 });
    s.tone({ at: 1, from: f, gain: 0.5, attack: 0.05, hold: 0.06, decay: 0.05 });
    s.tone({ at: 1.3, from: f * 1.02, to: f * 0.9, sweep: 0.4, gain: 1, attack: 0.09, hold: 0.55, decay: 0.12, vibrato: { rate: 7, depth: 0.02 } });
  }, { variants: 2, wet: 0.9, gap: 8 }),
  /** Le magasin ouvre, ou ferme. */
  rideau_fer: far(0.26, 2, (s) => {
    for (let i = 0, t = 0; i < 26; i++, t += 0.05 - i * 0.0007) {
      s.noise({ at: t, gain: rand(0.4, 0.8), attack: 0.004, decay: 0.014, filter: 'bp', from: 1300 + i * 28, q: 1.6 });
      s.modes(t, [[rand(480, 620), 0.2, 0.02]], 0.05);
    }
    sheet(s, 1.12, 1, 175);
    thud(s, 1.12, 88, 0.9, 0.06);
  }, { variants: 2 }),
  sonnette_velo: far(0.13, 0.9, (s) => {
    for (const t of [0, 0.085, 0.17]) s.modes(t, [[2640, 0.7, 0.16], [5400, 0.3, 0.08]], 0.004);
  }, { variants: 2, wet: 0.35 }),
  /** Vaisselle qu'on pose, chaises, un rire : midi, de près. */
  terrasse: far(0.2, 1.4, (s) => {
    s.modes(0, [[2100, 0.6, 0.05], [4300, 0.4, 0.03], [820, 0.4, 0.02]]);
    s.modes(rand(0.1, 0.2), [[2500, 0.5, 0.05], [4900, 0.3, 0.03]]);
    glass(s, rand(0.3, 0.5), 3, 0.5, 0.12);
    s.noise({ at: rand(0.5, 0.7), gain: 0.35, attack: 0.05, hold: 0.06, decay: 0.03, filter: 'bp', from: 560, to: 700, sweep: 0.1, q: 7 });
  }, { variants: 4, wet: 0.3 }),
  /** Midi sonne : trois coups posés, puis la volée. */
  angelus: def(10.5, 0.32, (s) => {
    for (let i = 0; i < 3; i++) churchBell(s, i * 1.05, 62, 0.7, 0.7);
    for (let i = 0; i < 9; i++) churchBell(s, 3.7 + i * 0.62, i % 2 ? 62 : 57, 0.6, 0.55);
  }, { variants: 1, rate: 16000, priority: 1, wet: 0.8, jitter: 0, gap: 30 }),

  // --- Suites d'un crime --------------------------------------------------------------
  /** Un téléphone à cloche qui sonne dans le vide. Une sonnerie ; elles se répètent. */
  sonnerie_maison: def(2.3, 0.62, (s) => {
    s.noise({ gain: 0.05, attack: 0.01, hold: 1.5, decay: 0.03, filter: 'bp', from: 520, q: 2 });
    for (let i = 0; i < 38; i++) s.modes(i * 0.041, [[i % 2 ? 1310 : 1560, 0.5, 0.075], [i % 2 ? 2690 : 3190, 0.2, 0.04], [455, 0.16, 0.03]], 0.001);
    // Le timbre finit de vibrer.
    s.modes(1.56, [[1310, 0.4, 0.2], [1560, 0.35, 0.18]], 0.001);
  }, { variants: 1, rate: 22050, priority: 4, wet: 0.16, jitter: 0, gap: 2 }),
  /** Trois abois pressés, puis une plainte : un chien enfermé, pas un chien qu'on promène. */
  chien_inquiet: def(2.5, 0.42, (s) => {
    const f = rand(290, 340);
    for (const [t, g] of [[0, 1], [0.24, 0.85], [0.5, 1]] as const) bark(s, t, f * rand(0.96, 1.06), g);
    s.voice({ at: 0.98, gain: 0.55, attack: 0.12, hold: 0.42, decay: 0.12, from: 520, to: rand(760, 860), sweep: 0.28, formants: [[820, 1000, 1, 4], [1700, 1500, 0.4, 6]], breath: 0.1, rough: 0.02 });
  }, { variants: 3, rate: 22050, priority: 3, wet: 0.35, jitter: 0.05, gap: 1.5 }),
  sonnette_porte: def(1.7, 0.36, (s) => {
    for (const [t, f] of [[0, 659], [0.42, 523]] as const) s.modes(t, [[f, 0.9, 0.3], [f * 2.76, 0.25, 0.1], [f * 5.4, 0.1, 0.04]], 0.002);
  }, { variants: 1, rate: 22050, priority: 3, wet: 0.2, jitter: 0, gap: 1.2 }),
  toc_porte: def(0.9, 0.5, (s) => { for (const [t, g] of [[0, 0.8], [0.2, 1], [0.4, 0.9]] as const) knock(s, around(t, 0.06), g); }, { variants: 3, rate: 22050, priority: 3, wet: 0.22, gap: 0.5 }),
  /** Sobre : deux souffles qui tremblent. */
  sanglot: def(1.8, 0.2, (s) => {
    const f = rand(235, 275);
    for (const [t, long] of [[0, 0.22], [0.42, 0.12], [0.66, 0.3]] as const) {
      s.voice({ at: t, gain: 0.8, attack: 0.05, hold: long, decay: 0.07, from: f * 1.15, to: f * 0.82, sweep: long, formants: [[430, 390, 1, 4], [1250, 1100, 0.3, 6]], breath: 0.5, rough: 0.07 });
    }
  }, { variants: 4, rate: 22050, priority: 2, wet: 0.2, gap: 1 }),
  /** Glas : trois coups isolés, très espacés. L'angélus, lui, finit en volée. */
  glas: def(11.5, 0.34, (s) => { for (let i = 0; i < 3; i++) churchBell(s, i * 3.3, 50, 0.9, 1.2); }, { variants: 1, rate: 16000, priority: 1, wet: 0.8, jitter: 0, gap: 11 }),
  /** Radio d'un agent : souffle, voix écrasée, bip. */
  talkie: def(1.5, 0.24, (s) => {
    s.noise({ gain: 0.5, attack: 0.004, hold: 0.05, decay: 0.012, filter: 'bp', from: 2100, q: 0.8 });
    const f = rand(140, 175);
    for (let i = 0, t = 0.1; i < 6; i++, t += rand(0.12, 0.17)) s.voice({ at: t, gain: 0.9, attack: 0.01, hold: 0.06, decay: 0.02, from: f * rand(0.9, 1.15), to: f * 0.92, formants: [[rand(600, 900), 750, 1, 3], [rand(1500, 2100), 1700, 0.9, 4]], breath: 0.3, rough: 0.03 });
    s.noise({ at: 0.1, gain: 0.1, attack: 0.01, hold: 0.85, decay: 0.02, filter: 'bp', from: 2400, q: 0.8 });
    s.drive(2.6);
    s.tone({ at: 1.08, from: 1760, gain: 0.5, attack: 0.003, hold: 0.07, decay: 0.008 });
  }, { variants: 5, rate: 22050, priority: 2, wet: 0.2, gap: 1.2 }),
  /** Hayon, pieds qui se déplient, roulettes. */
  brancard: def(2, 0.4, (s) => {
    clack(s, 0, 1300, 0.7);
    s.modes(0.02, [[720, 0.4, 0.05], [1530, 0.25, 0.03]]);
    for (const t of [0.4, 0.47]) { clack(s, t, 1900, 0.8); s.modes(t, [[1080, 0.4, 0.06]], 0.05); }
    for (let i = 0, t = 0.62; i < 26; i++, t += around(0.046, 0.25)) s.noise({ at: t, gain: rand(0.2, 0.5), decay: 0.009, filter: 'bp', from: rand(900, 2100), q: 1.6 });
  }, { variants: 2, priority: 3, wet: 0.2, gap: 1 }),
  /** Lance des pompiers : l'eau arrive, puis tient. */
  lance_eau: def(5, 0.36, (s) => {
    thud(s, 0, 130, 0.6, 0.04);
    s.noise({ at: 0.05, gain: 0.9, attack: 0.5, hold: 2.8, decay: 0.25, filter: 'bp', from: 1500, to: 2500, sweep: 0.6, q: 0.5 });
    s.noise({ at: 0.1, gain: 0.5, attack: 0.7, hold: 2.6, decay: 0.3, filter: 'lp', from: 420, q: 0.7 });
  }, { variants: 1, rate: 22050, priority: 2, wet: 0.25, gap: 3 }),
  /** Journal jeté sur la table. */
  journal: ui(0.8, 0.26, (s) => {
    for (let i = 0; i < 6; i++) s.noise({ at: i * 0.045, gain: rand(0.3, 0.7), attack: 0.02, decay: 0.018, filter: 'bp', from: rand(1900, 3600), q: 0.8 });
    thud(s, 0.34, 150, 0.9, 0.035);
    s.noise({ at: 0.34, gain: 0.5, decay: 0.02, filter: 'bp', from: 1700, q: 0.7 });
  }, 8),
  /** Indicatif de la radio : quatre notes de vibraphone, dans un petit haut-parleur. */
  indicatif: def(1.7, 0.3, (s) => {
    [69, 74, 72, 77].forEach((n, i) => { s.tone({ at: i * 0.17, from: midi(n), gain: 0.7, attack: 0.003, decay: i === 3 ? 0.26 : 0.1, fm: { ratio: 2, index: 0.5, decay: 0.08 } }); });
    s.drive(1.5);
  }, { variants: 1, rate: 16000, priority: 3, wet: 0.08, jitter: 0, gap: 5 }),
  /** Quelqu'un veut se venger. Un souffle grave, une note qui frotte. */
  menace: ui(1.9, 0.42, (s) => {
    s.noise({ gain: 0.3, attack: 0.3, hold: 0.1, decay: 0.12, filter: 'bp', from: 380, to: 620, sweep: 0.3, q: 2 });
    brass(s, 0.3, [43, 44], 0.38, 0.4, 0.3);
  }, 3),

  // --- Orage -------------------------------------------------------------------------------
  /** Il tombe tout près : le ciel se déchire, puis tout tremble. */
  foudre: def(5.5, 0.95, (s) => {
    for (let i = 0, t = 0; i < 9; i++, t += rand(0.008, 0.05)) {
      s.crack(t, rand(0.35, 0.9), rand(0.0006, 0.002));
      s.noise({ at: t, gain: rand(0.5, 1.1), decay: rand(0.01, 0.03), filter: 'hp', from: rand(1100, 2600) });
    }
    s.noise({ at: 0.1, gain: 1.6, attack: 0.01, hold: 0.1, decay: 0.28, filter: 'lp', from: 1500, to: 190, sweep: 0.3, q: 0.7 });
    s.tone({ at: 0.12, from: 92, to: 40, sweep: 0.2, gain: 0.7, attack: 0.01, decay: 0.35 });
    s.drive(1.6);
    for (let i = 0, t = 0.7; i < 7; i++, t += rand(0.2, 0.5)) s.noise({ at: t, gain: rand(0.25, 0.55) * (1 - i / 9), attack: rand(0.04, 0.2), decay: rand(0.25, 0.5), filter: 'lp', from: rand(220, 480), to: 80, sweep: 0.5, q: 0.7 });
  }, { variants: 3, rate: 22050, wet: 0.35, jitter: 0.06, gap: 2, priority: 3 }),
  /** Au loin : il roule longtemps, sans attaque. */
  roulement: def(8, 0.62, (s) => {
    for (let i = 0, t = 0; i < 13; i++, t += rand(0.15, 0.6)) {
      s.noise({ at: t, gain: rand(0.35, 1) * Math.sin((Math.PI * (i + 1.5)) / 15), attack: rand(0.1, 0.4), decay: rand(0.3, 0.7), filter: 'lp', from: rand(150, 330), to: 75, sweep: 0.7, q: 0.7 });
    }
    s.drive(1.4);
  }, { variants: 3, rate: 11025, wet: 0.25, jitter: 0.1, gap: 2, priority: 2 }),

  // --- Tribunal ------------------------------------------------------------------------------
  maillet: def(1.5, 0.6, (s) => {
    for (const [t, g] of [[0, 1], [0.27, 0.85]] as const) {
      s.crack(t, 0.6 * g, 0.0012);
      s.modes(t, [[315, g, 0.045], [742, 0.65 * g, 0.03], [1430, 0.35 * g, 0.018]], 0.02);
      thud(s, t, 120, 0.7 * g, 0.04);
    }
  }, { variants: 2, priority: 5, wet: 0.7, jitter: 0.02, gap: 0.6 }),
  /** La salle réagit : les voix montent, puis se taisent. */
  brouhaha: def(3.6, 0.32, (s) => {
    for (let person = 0; person < 16; person++) {
      const woman = person % 2 === 0, pitch = woman ? rand(180, 240) : rand(100, 145);
      for (let t = rand(0, 0.7); t < 2.7; t += rand(0.13, 0.3)) {
        const g = rand(0.3, 0.9) * Math.sin((Math.PI * (t + 0.15)) / 3) ** 0.8;
        const a = rand(380, 720), b = rand(900, 1900);
        s.voice({ at: t, gain: g, attack: 0.025, hold: rand(0.04, 0.1), decay: 0.03, from: pitch * rand(0.95, 1.2), to: pitch * 0.95, formants: [[a, a * 0.95, 1, 5], [b, b * 1.04, 0.45, 7]], breath: 0.25 });
      }
    }
  }, { variants: 2, rate: 16000, priority: 3, wet: 0.6, gap: 2 }),
  toux: def(0.8, 0.24, (s) => {
    for (const [t, g] of [[0, 1], [0.24, 0.7]] as const) {
      s.voice({ at: t, gain: 0.7 * g, attack: 0.006, hold: 0.03, decay: 0.035, from: 190, to: 130, sweep: 0.05, formants: [[620, 520, 1, 3], [1400, 1200, 0.6, 4]], breath: 0.75, rough: 0.15 });
      s.noise({ at: t, gain: 0.5 * g, attack: 0.004, decay: 0.03, filter: 'bp', from: 1300, to: 900, sweep: 0.04, q: 1.2 });
    }
  }, { variants: 4, rate: 22050, priority: 1, wet: 0.75, jitter: 0.12, gap: 2 }),
  banc: def(0.9, 0.24, (s) => { creak(s, 0, rand(310, 430), 0.4, 0.7); thud(s, 0.5, 115, 0.5, 0.04); }, { variants: 4, rate: 22050, priority: 1, wet: 0.75, gap: 2 }),

  // --- Prison ----------------------------------------------------------------------------------
  /** Grille qui roule, qui claque, puis la clé. */
  grille: def(2.6, 0.6, (s) => {
    for (let i = 0; i < 13; i++) s.noise({ at: i * 0.045, gain: rand(0.25, 0.5), attack: 0.006, decay: 0.014, filter: 'bp', from: around(860, 0.15), q: 3 });
    slam(s, 0.66, 1);
    clack(s, 1.02, 1100, 0.6);
    clack(s, 1.17, 900, 0.8);
  }, { variants: 3, rate: 22050, priority: 3, wet: 0.8, jitter: 0.05, gap: 1.2 }),
  trousseau: def(1, 0.26, (s) => {
    for (let i = 0; i < 13; i++) s.modes(rand(0, 0.7), [[rand(3100, 5600), rand(0.2, 0.6), rand(0.02, 0.05)], [rand(6000, 7600), rand(0.05, 0.2), 0.02]]);
  }, { variants: 4, rate: 22050, priority: 1, wet: 0.7, jitter: 0.06, gap: 2 }),
  /** Le surveillant fait sa ronde : six pas ferrés qui s'éloignent. */
  ronde: def(4.2, 0.26, (s) => {
    for (let i = 0; i < 6; i++) {
      const t = i * 0.62, g = 1 - i * 0.12;
      s.crack(t, 0.3 * g, 0.0009);
      s.modes(t, [[230, 0.8 * g, 0.03], [610, 0.4 * g, 0.018], [1750, 0.2 * g, 0.01]], 0.05);
      s.noise({ at: t + 0.07, gain: 0.14 * g, attack: 0.008, decay: 0.014, filter: 'bp', from: 1800, q: 0.8 });
    }
  }, { variants: 2, rate: 22050, priority: 1, wet: 1, jitter: 0.04, gap: 4 }),
  /** Ouverture des portes : vibreur électrique. */
  vibreur: def(1.4, 0.3, (s) => {
    for (const [f, g] of [[100, 0.5], [200, 0.45], [300, 0.35], [700, 0.2]] as const) s.tone({ from: f, gain: g, attack: 0.01, hold: 0.95, decay: 0.012, shape: 'carre' });
    s.drive(1.6);
  }, { variants: 1, rate: 22050, priority: 3, wet: 0.7, jitter: 0, gap: 1.5 }),
  /** Alarme de la prison : une sirène mécanique qui monte et retombe, deux fois. */
  sirene_prison: def(9, 0.5, (s) => {
    for (const at of [0, 4.1]) {
      s.tone({ at, from: 190, to: 520, sweep: 0.75, gain: 0.7, attack: 0.3, hold: 1.7, decay: 0.02, shape: 'scie' });
      s.tone({ at: at + 2, from: 500, to: 180, sweep: 0.8, gain: 0.7, attack: 0.05, hold: 0.5, decay: 0.45, shape: 'scie' });
    }
  }, { variants: 1, rate: 22050, priority: 5, wet: 0.7, jitter: 0, gap: 8 }),
  /** Lime sur un barreau. */
  lime: def(1.3, 0.24, (s) => { for (let i = 0; i < 4; i++) s.noise({ at: i * 0.27, gain: i % 2 ? 0.7 : 1, attack: 0.07, hold: 0.06, decay: 0.02, filter: 'bp', from: i % 2 ? 3100 : 2500, to: i % 2 ? 2500 : 3300, sweep: 0.1, q: 3 }); }, { variants: 2, rate: 22050, priority: 3, wet: 0.5, gap: 0.8 }),
} satisfies Record<string, SoundDef>;
