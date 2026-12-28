/** Sons des immeubles : ascenseur, escalier, échelle, portes, voisins derrière un mur, gardien. Calculés en tout dernier : on n'y entre jamais dès l'ouverture du jeu. */
import { around, midi, rand, Sketch } from './dsp';
import { bell, clack, def, thud, type LoopDef, type SoundDef } from './kit';
import { speaker } from './life-loops';

/** Une syllabe à travers une cloison : les consonnes n'y passent pas, il reste la hauteur et la voyelle. */
function hum(s: Sketch, at: number, f: number, to: number, seconds: number, gain: number, open: boolean): void {
  s.voice({
    at, gain, attack: 0.022, hold: seconds * 0.6, decay: seconds * 0.2, from: f, to, sweep: seconds * 0.5,
    formants: [[open ? 620 : 380, open ? 540 : 430, 1, 3], [open ? 1050 : 850, 900, 0.3, 4]], breath: 0.06, rough: 0.012,
  });
}

export const TOWER_SOUNDS = {
  // --- Ascenseur -----------------------------------------------------------------
  /** Bouton, puis le relais qui colle dans la machinerie. */
  ascenseur_appel: def(0.7, 0.26, (s) => {
    clack(s, 0, 2100, 0.6);
    clack(s, 0.09, 1500, 0.35);
    thud(s, 0.3, 92, 0.8, 0.045);
    s.modes(0.3, [[318, 0.3, 0.05], [742, 0.16, 0.03]]);
  }, { variants: 2, rate: 22050, priority: 3, wet: 0.3, jitter: 0.02, gap: 0.5 }),
  /** Panneaux qui coulissent : roulement sourd, puis la butée. */
  ascenseur_portes: def(1.15, 0.24, (s) => {
    s.noise({ gain: 0.55, attack: 0.12, hold: 0.42, decay: 0.05, filter: 'bp', from: 420, to: 640, sweep: 0.4, q: 1.1 });
    s.noise({ gain: 0.16, attack: 0.1, hold: 0.44, decay: 0.05, filter: 'bp', from: 2100, to: 2700, sweep: 0.4, q: 2 });
    for (let i = 0; i < 7; i++) clack(s, 0.1 + i * around(0.07, 0.15), rand(900, 1400), rand(0.04, 0.12));
    thud(s, 0.62, 105, 1, 0.045);
    s.modes(0.62, [[268, 0.4, 0.06], [596, 0.22, 0.04], [1240, 0.1, 0.025]]);
  }, { variants: 2, rate: 22050, priority: 3, wet: 0.35, jitter: 0.03, gap: 0.35 }),
  /** Une seule cloche, ronde : l'étage est là. Aucun signal de l'interface n'a cette note tenue. */
  ascenseur_sonnette: def(1.6, 0.26, (s) => {
    bell(s, 0, 79, 0.8, 0.26, 0.8);
    s.tone({ from: midi(91), gain: 0.12, attack: 0.002, decay: 0.12 });
  }, { variants: 1, rate: 32000, priority: 4, wet: 0.4, jitter: 0, gap: 0.6 }),

  // --- Escalier et échelle ----------------------------------------------------------
  /** Semelle sur une marche de béton : claquement sec, creux de la cage. L'écho vient du lieu. */
  pas_escalier: def(0.28, 0.34, (s) => {
    s.crack(0, 0.35, 0.0012);
    s.tone({ from: around(190, 0.1), to: around(104, 0.08), sweep: 0.01, gain: 0.7, decay: 0.022, attack: 0.0015 });
    s.noise({ gain: 0.55, attack: 0.001, decay: 0.011, filter: 'bp', from: around(1250, 0.2), to: 700, sweep: 0.02, q: 0.9 });
    s.noise({ at: around(0.07, 0.2), gain: 0.2, attack: 0.008, decay: 0.016, filter: 'bp', from: around(2100, 0.2), q: 0.8 });
  }, { variants: 7, rate: 22050, priority: 2, wet: 0.7, jitter: 0.06, gap: 0.05 }),
  /** Pied sur un barreau : le tube sonne, toute l'échelle tremble. */
  echelon: def(0.75, 0.3, (s) => {
    const f = around(410, 0.07);
    s.crack(0, 0.4, 0.0009);
    s.modes(0, [[f, 0.6, 0.09], [f * 2.32, 0.42, 0.07], [f * 4.1, 0.24, 0.045], [f * 6.3, 0.1, 0.03]], 0.02);
    thud(s, 0, 118, 0.55, 0.03);
    for (let i = 0; i < 3; i++) clack(s, rand(0.04, 0.22), rand(1500, 2600), rand(0.04, 0.12));
  }, { variants: 6, rate: 32000, priority: 3, wet: 0.3, jitter: 0.04, gap: 0.08 }),

  // --- Portes ----------------------------------------------------------------------
  /** Porte de l'immeuble : gâche électrique, grand battant vitré, groom qui souffle, puis le pêne. */
  porte_immeuble: def(1.9, 0.36, (s) => {
    clack(s, 0, 1150, 0.9);
    s.tone({ at: 0.01, from: 118, gain: 0.22, attack: 0.004, hold: 0.09, decay: 0.012, shape: 'scie' });
    thud(s, 0.13, 140, 0.4, 0.035);
    s.noise({ at: 0.2, gain: 0.26, attack: 0.18, hold: 0.42, decay: 0.09, filter: 'bp', from: 900, to: 480, sweep: 0.5, q: 0.9 });
    thud(s, 1.08, 68, 1.1, 0.075);
    s.modes(1.08, [[176, 0.45, 0.09], [353, 0.28, 0.07], [811, 0.14, 0.05]]);
    clack(s, 1.12, 980, 0.6);
  }, { variants: 2, rate: 22050, priority: 4, wet: 0.45, jitter: 0.02, gap: 0.6 }),
  /** Porte d'appartement : pleine, lourde, joint qui se décolle. Rien du bois léger d'une maison. */
  porte_appartement: def(1.25, 0.3, (s) => {
    clack(s, 0, 1420, 0.65);
    clack(s, 0.055, 960, 0.8);
    s.noise({ at: 0.09, gain: 0.35, attack: 0.05, decay: 0.05, filter: 'bp', from: 520, to: 340, sweep: 0.1, q: 1.2 });
    for (let i = 0; i < 9; i++) s.noise({ at: 0.18 + i * 0.045 + rand(0, 0.01), gain: rand(0.05, 0.14), attack: 0.008, decay: 0.014, filter: 'bp', from: 300 + i * 9, q: 8 });
    thud(s, 0.82, 84, 0.7, 0.05);
    s.modes(0.82, [[168, 0.3, 0.05], [322, 0.16, 0.035]]);
  }, { variants: 3, rate: 22050, priority: 3, wet: 0.35, jitter: 0.03, gap: 0.4 }),

  // --- Voisins et gardien ------------------------------------------------------------
  /** Poing contre la cloison, de l'autre côté. */
  toc_mur: def(0.95, 0.5, (s) => {
    for (const [t, g] of [[0, 0.8], [0.19, 1], [0.38, 0.9]] as const) {
      thud(s, t, around(88, 0.03), g, 0.035);
      s.modes(t, [[196, 0.45 * g, 0.035], [388, 0.2 * g, 0.022]], 0.04);
    }
  }, { variants: 3, rate: 22050, priority: 4, wet: 0.2, jitter: 0.03, gap: 0.8 }),
  /** Il proteste derrière son mur : trois syllabes qui descendent. */
  voix_mur_plainte: def(1.1, 0.4, (s) => {
    const f = rand(128, 150);
    hum(s, 0, f * 1.25, f * 1.4, 0.12, 0.9, true);
    hum(s, 0.2, f * 1.4, f * 1.15, 0.11, 0.8, false);
    hum(s, 0.38, f * 1.3, f * 0.8, 0.34, 1, true);
  }, { variants: 4, rate: 16000, priority: 4, wet: 0.15, jitter: 0.05, gap: 0.8 }),
  /** Le gardien salue : deux syllabes, la seconde posée plus haut. */
  dit_bonjour: def(0.75, 0.3, (s) => {
    const f = rand(150, 170);
    s.voice({ gain: 0.8, attack: 0.016, hold: 0.07, decay: 0.03, from: f, to: f * 0.96, formants: [[520, 760, 1, 3.5], [1400, 1500, 0.45, 5]], breath: 0.05 });
    s.voice({ at: 0.16, gain: 1, attack: 0.018, hold: 0.17, decay: 0.05, from: f * 1.2, to: f * 1.42, sweep: 0.12, formants: [[430, 900, 1, 3.5], [1160, 1700, 0.45, 5]], breath: 0.05 });
  }, { variants: 3, rate: 22050, priority: 3, wet: 0.2, jitter: 0.04, gap: 1 }),
} satisfies Record<string, SoundDef>;

/** Treuil et câbles : ronflement plein, sifflement du réducteur que de petits haut-parleurs rendent aussi, un galet qui tape à chaque tour. */
function winch(): Float32Array<ArrayBuffer> {
  const seconds = 2.4, s = new Sketch(seconds, 11025);
  // Nombre entier de périodes, sans montée : le raccord ne s'entend pas.
  for (const [f, g] of [[50, 0.4], [100, 0.6], [150, 0.24], [200, 0.28], [300, 0.2], [425, 0.2], [625, 0.16], [937.5, 0.07]] as const) s.tone({ from: f, gain: g, attack: 0, hold: 3, decay: 1 });
  for (let i = 0; i < 8; i++) s.modes(i * 0.3 + 0.02, [[240, 0.5 * around(1, 0.2), 0.025], [560, 0.25, 0.015]], 0.03);
  const air = new Sketch(seconds + 0.3, 11025).noise({ gain: 1, hold: 3, decay: 1, filter: 'bp', from: 620, q: 0.6 }).loop(0.3, 0.07);
  for (let i = 0; i < s.data.length; i++) s.data[i]! += air[i % air.length]!;
  return s.fold(seconds, 0.12);
}
/** Hall au repos : gaine d'aération, tube qui grésille à peine, une conduite de temps en temps. */
function lobby(): Float32Array<ArrayBuffer> {
  const seconds = 15, s = new Sketch(seconds + 1.2, 11025);
  s.noise({ gain: 0.7, hold: 18, decay: 1, filter: 'lp', from: 210, q: 0.6 });
  s.noise({ gain: 0.09, hold: 18, decay: 1, filter: 'bp', from: 1150, q: 0.7 });
  for (const [f, g] of [[100, 0.07], [200, 0.045], [400, 0.02]] as const) s.tone({ from: f, gain: g, hold: 18, decay: 1 });
  for (const t of [3.1, 3.42, 9.6]) s.modes(t, [[rand(290, 380), 0.13, 0.12], [rand(700, 860), 0.05, 0.07]]);
  return s.loop(1.2, 0.05);
}
/** Télévision du voisin : un présentateur, un jingle, des rires. Le mur ne laisse que le bas. */
function telly(): Float32Array<ArrayBuffer> {
  const seconds = 16, rate = 8000, s = new Sketch(seconds + 1.5, rate);
  const talk = (from: number, to: number, f: number) => {
    for (let t = from; t < to;) {
      for (let i = Math.floor(rand(4, 9)); i > 0 && t < to; i--) {
        const long = rand(0.07, 0.15);
        hum(s, t, f * rand(0.9, 1.25), f * rand(0.85, 1.15), long, rand(0.6, 1), Math.random() < 0.5);
        t += long + rand(0.03, 0.07);
      }
      t += rand(0.25, 0.6);
    }
  };
  talk(0.2, 5.4, 118);
  talk(8.2, 12.6, 196);
  [57, 61, 64, 69].forEach((n, i) => s.tone({ at: 6 + i * 0.17, from: midi(n), gain: 0.55, attack: 0.01, hold: 0.12, decay: i === 3 ? 0.3 : 0.06, shape: 'triangle' }));
  for (let i = 0; i < 26; i++) { const f = rand(170, 330); s.voice({ at: 13 + rand(0, 1.7), gain: rand(0.1, 0.35), attack: 0.02, hold: 0.05, decay: 0.03, from: f * 1.1, to: f * 0.9, formants: [[700, 620, 1, 4]], breath: 0.35 }); }
  return speaker(s.fold(seconds, 0.3), rate).map((v) => v * 0.3);
}
/** Deux personnes derrière une cloison : l'une demande, l'autre répond, puis un silence. */
function behindWall(): Float32Array<ArrayBuffer> {
  const seconds = 19, s = new Sketch(seconds + 1, 8000);
  let who = 0;
  for (let t = 0.3; t < seconds - 2;) {
    const f = who ? rand(188, 206) : rand(108, 122), count = Math.floor(rand(3, 10));
    for (let i = 0; i < count; i++) {
      const long = rand(0.07, 0.17), fall = 1.12 - (0.24 * i) / count;
      hum(s, t, f * fall * rand(0.94, 1.1), f * fall * rand(0.9, 1.06), long, rand(0.55, 1) * (who ? 0.8 : 1), Math.random() < 0.55);
      t += long + rand(0.03, 0.08);
    }
    who = 1 - who;
    t += Math.random() < 0.3 ? rand(1.4, 2.6) : rand(0.25, 0.7);
  }
  return s.fold(seconds, 0.08);
}

export const TOWER_LOOPS = {
  ascenseur_moteur: { rate: 11025, channels: 1, draw: winch },
  hall: { rate: 11025, channels: 2, draw: lobby },
  tele_mur: { rate: 8000, channels: 1, draw: telly },
  voix_mur: { rate: 8000, channels: 1, draw: behindWall },
} satisfies Record<string, LoopDef>;
export const isTower = (id: string): boolean => id in TOWER_SOUNDS || id in TOWER_LOOPS;
