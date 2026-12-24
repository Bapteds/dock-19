/**
 * Sons du téléphone. Calculés seulement si `PHONE_OPEN`. Tout reste entre la pluie (grave et très aiguë) et loin des sirènes (430 à
 * 580 Hz). Sonneries sans mélodie : un timbre et un rythme chacune, donc ni air connu, ni marque.
 */
import { rand, Sketch } from './dsp';
import { clack, def, thud, type LoopDef, type SoundDef } from './kit';

/** Sur le joueur : sans écho, hauteur fixe. Sous les alertes, qui valent 5. */
const tel = (seconds: number, gain: number, draw: SoundDef['draw'], gap = 0.06): SoundDef =>
  def(seconds, gain, draw, { rate: 32000, variants: 1, wet: 0, jitter: 0, gap, priority: 3 });

/** Un tour de boucle, son silence compris : le raccord tombe dans le silence. */
const cycle = (seconds: number, draw: (s: Sketch) => void): LoopDef => ({
  rate: 32000, channels: 1, draw() {
    const s = new Sketch(seconds, 32000);
    draw(s);
    return s.finish(0.9).data;
  },
});

/** Bip rond : presque un sinus, attaque douce. */
function beep(s: Sketch, at: number, f: number, gain: number, hold: number, decay = 0.02): void {
  s.tone({ at, from: f, gain, attack: 0.008, hold, decay });
  s.tone({ at, from: f * 2, gain: gain * 0.18, attack: 0.008, hold: hold * 0.7, decay: decay * 0.7 });
}
/** Dans l'écouteur : une seule note, un peu creuse, comme sur une ligne. */
function line(s: Sketch, at: number, gain: number, hold: number): void {
  s.tone({ at, from: 400, gain, attack: 0.012, hold, decay: 0.014 });
  s.tone({ at, from: 800, gain: gain * 0.35, attack: 0.012, hold, decay: 0.014 });
}
/** Moteur du vibreur sur la coque. Les harmoniques passent dans un petit haut-parleur, le grave seul s'y perdrait. */
function buzz(s: Sketch, at: number, gain: number, hold: number): void {
  s.tone({ at, from: 120, to: 172, sweep: 0.03, gain, attack: 0.02, hold, decay: 0.022, shape: 'scie' });
  s.tone({ at, from: 240, to: 345, sweep: 0.03, gain: gain * 0.5, attack: 0.02, hold, decay: 0.02, shape: 'triangle' });
  s.noise({ at, gain: gain * 0.3, attack: 0.02, hold, decay: 0.02, filter: 'bp', from: 900, q: 1.5 });
}
function cloth(s: Sketch, at: number, gain: number, from: number, to: number): void {
  s.noise({ at, gain, attack: 0.035, hold: 0.02, decay: 0.028, filter: 'bp', from, to, sweep: 0.07, q: 0.9 });
}

export const PHONE_SOUNDS = {
  tel_sort: tel(0.32, 0.2, (s) => { cloth(s, 0, 0.8, 700, 1900); beep(s, 0.13, 1050, 0.4, 0.012, 0.018); }),
  tel_range: tel(0.3, 0.2, (s) => { cloth(s, 0, 0.8, 1900, 600); thud(s, 0.13, 190, 0.45, 0.018); }),
  /** Doigt sur le verre : plus mat et plus bas que le clic des menus. */
  tel_touche: tel(0.06, 0.17, (s) => {
    s.tone({ from: 880, to: 620, sweep: 0.008, gain: 1, attack: 0.002, decay: 0.008 });
    s.noise({ gain: 0.25, attack: 0.001, decay: 0.004, filter: 'bp', from: 2100, q: 1 });
  }, 0.03),
  tel_allume: tel(0.5, 0.12, (s) => { beep(s, 0, 700, 0.6, 0.05, 0.03); beep(s, 0.12, 1050, 0.8, 0.07, 0.05); }),
  tel_eteint: tel(0.5, 0.12, (s) => { beep(s, 0, 1050, 0.7, 0.05, 0.03); beep(s, 0.12, 700, 0.7, 0.07, 0.05); }),
  tel_batterie: tel(0.45, 0.14, (s) => { beep(s, 0, 780, 0.8, 0.03, 0.02); beep(s, 0.2, 780, 0.8, 0.03, 0.02); }, 5),

  /** Reçu : deux gouttes rapprochées, la seconde plus basse. Envoyé : un souffle qui monte. */
  tel_recu: tel(0.5, 0.17, (s) => { beep(s, 0, 1620, 0.8, 0.012, 0.028); beep(s, 0.1, 1290, 0.9, 0.015, 0.05); }, 0.4),
  tel_recu_vibre: tel(0.4, 0.2, (s) => buzz(s, 0, 0.8, 0.2), 0.4),
  tel_envoye: tel(0.3, 0.16, (s) => {
    s.noise({ gain: 0.7, attack: 0.06, decay: 0.03, filter: 'bp', from: 900, to: 3000, sweep: 0.09, q: 2 });
    beep(s, 0.09, 1290, 0.35, 0.006, 0.02);
  }, 0.2),

  /** Il compose : trois points brefs, puis la ligne sonne (`tel_attente`). */
  tel_compose: tel(0.4, 0.13, (s) => { [620, 760, 690].forEach((f, i) => beep(s, i * 0.1, f, 0.8, 0.025, 0.012)); }),
  tel_decroche: tel(0.16, 0.2, (s) => { clack(s, 0, 1500, 0.8); s.noise({ at: 0.02, gain: 0.18, attack: 0.01, hold: 0.04, decay: 0.02, filter: 'bp', from: 1300, q: 0.8 }); }),
  /** Raccroché : le déclic, puis la ligne qui retombe. */
  tel_fin: tel(0.6, 0.12, (s) => { clack(s, 0, 1200, 0.7); line(s, 0.08, 0.7, 0.09); line(s, 0.28, 0.5, 0.09); }),
  /** Un appel refusé : une seule note sourde. */
  tel_refuse: tel(0.25, 0.2, (s) => { s.tone({ from: 640, to: 330, sweep: 0.03, gain: 1, attack: 0.004, hold: 0.02, decay: 0.03 }); }),
  tel_sans_reponse: tel(1.5, 0.11, (s) => { for (const t of [0, 0.42, 0.84]) line(s, t, 0.8, 0.2); }, 1),
  /** Ligne écoutée : quelques craquements secs dans un souffle étroit. */
  tel_gresille: def(0.9, 0.24, (s) => {
    s.noise({ gain: 0.16, attack: 0.05, hold: 0.55, decay: 0.05, filter: 'bp', from: 1700, q: 0.9 });
    for (let i = 0; i < 16; i++) s.noise({ at: rand(0.03, 0.7), gain: rand(0.3, 1), decay: rand(0.0008, 0.003), filter: 'bp', from: rand(1200, 3000), q: 1.4 });
  }, { rate: 22050, variants: 4, wet: 0, jitter: 0, gap: 0.8, priority: 2 }),
  tel_photo: tel(0.2, 0.18, (s) => { clack(s, 0, 2100, 0.8); clack(s, 0.07, 1500, 0.6); }),
} satisfies Record<string, SoundDef>;

export const PHONE_LOOPS = {
  /** Pouls : deux fois deux bips égaux. */
  tel_sonnerie_pouls: cycle(2.5, (s) => { for (const t of [0, 0.15, 0.5, 0.65]) beep(s, t, 1240, 0.8, 0.05, 0.022); }),
  /** Verre : deux coups espacés qui résonnent. Partiels d'une lame, pas d'une cloche. */
  tel_sonnerie_verre: cycle(3, (s) => {
    for (const [t, g] of [[0, 1], [0.7, 0.75]] as const) {
      s.tone({ at: t, from: 1480, gain: 0.8 * g, attack: 0.003, decay: 0.16 });
      s.tone({ at: t, from: 1487, gain: 0.3 * g, attack: 0.003, decay: 0.2 });
      s.tone({ at: t, from: 1480 * 2.76, gain: 0.14 * g, attack: 0.002, decay: 0.035 });
    }
  }),
  /** Bois : des coups secs qui se resserrent. */
  tel_sonnerie_bois: cycle(2.6, (s) => {
    [0, 0.26, 0.45, 0.58, 0.67, 0.75].forEach((t, i) => {
      s.modes(t, [[930, 0.7 + 0.05 * i, 0.03], [2310, 0.4, 0.014], [3700, 0.12, 0.006]], 0.004);
      s.noise({ at: t, gain: 0.2, attack: 0.001, decay: 0.004, filter: 'bp', from: 1900, q: 1 });
    });
  }),
  /** Souffle : deux sifflements qui montent, un peu tremblés. */
  tel_sonnerie_souffle: cycle(2.9, (s) => {
    for (const [t, g] of [[0, 0.8], [0.55, 1]] as const) {
      s.tone({ at: t, from: 880, to: 1700, sweep: 0.16, gain: 0.8 * g, attack: 0.05, hold: 0.2, decay: 0.035, vibrato: { rate: 13, depth: 0.018 } });
      s.noise({ at: t, gain: 0.35 * g, attack: 0.05, hold: 0.2, decay: 0.03, filter: 'bp', from: 880, to: 1700, sweep: 0.16, q: 9 });
    }
  }),
  tel_vibreur: cycle(1.9, (s) => { buzz(s, 0, 0.8, 0.34); buzz(s, 0.55, 0.8, 0.34); }),
  /** On attend qu'il décroche. */
  tel_attente: cycle(3, (s) => line(s, 0.5, 0.8, 1)),
} satisfies Record<string, LoopDef>;
export type PhoneLoopId = keyof typeof PHONE_LOOPS;
