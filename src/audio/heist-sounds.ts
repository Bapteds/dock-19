/** Sons des trois gros coups : train, salle des coffres, vente. Chaque durée suit le geste dessiné par `render/heist.ts` et `render/home.ts`. Aucune parole. */
import { around, rand } from './dsp';
import { clack, def, thud, type SoundDef } from './kit';
import { mute } from './life-sounds';

/** Secondes que met la porte ronde à tourner : `VAULT_TIME` de `render/home.ts`. */
const TURN = 2.2;

export const HEIST_SOUNDS = {
  /** Le loquet saute, la porte roule d'un trait sur son rail et cogne au bout. Une demi-seconde, comme à l'écran. */
  porte_wagon: def(1.3, 0.55, (s) => {
    clack(s, 0, 1300, 0.8);
    s.modes(0, [[290, 0.35, 0.05], [640, 0.2, 0.03]], 0.06);
    s.noise({ at: 0.03, gain: 0.55, attack: 0.09, hold: 0.24, decay: 0.05, filter: 'bp', from: 260, to: 520, sweep: 0.4, q: 1.1 });
    s.noise({ at: 0.05, gain: 0.16, attack: 0.1, hold: 0.2, decay: 0.04, filter: 'bp', from: 1500, to: 2300, sweep: 0.35, q: 5 });
    for (let t = 0.07; t < 0.43; t += 0.052) s.modes(t, [[around(410, 0.05), 0.28, 0.02], [around(980, 0.05), 0.14, 0.012]], 0.05);
    thud(s, 0.46, 66, 1.2, 0.1);
    s.modes(0.46, [[148, 0.7, 0.16], [263, 0.5, 0.12], [517, 0.3, 0.07], [905, 0.16, 0.04]], 0.05);
  }, { variants: 2, rate: 32000, priority: 4, wet: 0.45, gap: 0.2 }),
  /** Les verrous rentrent l'un après l'autre, puis la masse tourne : un grondement lent, un long soupir de gond, et l'arrêt sourd. */
  porte_coffre: def(3.4, 0.7, (s) => {
    for (const [i, t] of [0, 0.09, 0.17, 0.24].entries()) {
      thud(s, t, 120 - i * 6, 0.45, 0.03);
      s.modes(t, [[332, 0.3, 0.05], [781, 0.18, 0.03]], 0.05);
    }
    s.noise({ at: 0.3, gain: 0.5, attack: 0.6, hold: 0.5, decay: 0.32, filter: 'lp', from: 130, to: 260, sweep: 0.9, q: 1.2 });
    s.tone({ at: 0.3, from: 44, to: 58, sweep: 1, gain: 0.55, attack: 0.5, hold: 0.6, decay: 0.3 });
    s.noise({ at: 0.4, gain: 0.2, attack: 0.5, hold: 0.5, decay: 0.25, filter: 'bp', from: 330, to: 470, sweep: 1.1, q: 14 });
    s.noise({ at: 0.7, gain: 0.1, attack: 0.4, hold: 0.3, decay: 0.2, filter: 'bp', from: 700, to: 860, sweep: 0.8, q: 18 });
    thud(s, TURN, 48, 1.1, 0.16);
    s.modes(TURN, [[97, 0.5, 0.28], [214, 0.25, 0.18], [431, 0.12, 0.1]], 0.04);
  }, { variants: 1, rate: 32000, priority: 5, wet: 0.5, jitter: 0, gap: 2 }),
  /** Une vitrine qu'on ouvre sans la casser : la petite serrure, le verre qui pivote, et la pièce quitte son socle. */
  ouvre_lot: def(1, 0.28, (s) => {
    clack(s, 0, 3100, 0.5);
    s.noise({ at: 0.06, gain: 0.14, attack: 0.08, hold: 0.16, decay: 0.05, filter: 'bp', from: 1900, to: 2700, sweep: 0.3, q: 4 });
    s.modes(0.38, [[1420, 0.3, 0.13], [2310, 0.24, 0.1], [3760, 0.14, 0.06]], 0.03);
    s.noise({ at: 0.5, gain: 0.2, attack: 0.03, decay: 0.05, filter: 'bp', from: 850, q: 0.9 });
    thud(s, 0.54, 210, 0.22, 0.015);
  }, { variants: 3, rate: 32000, priority: 4, wet: 0.35, gap: 0.1 }),
  /** Celui qui mène la vente relance la salle : trois élans réguliers qui montent. L'intonation seulement. */
  vente_relance: def(1.5, 0.22, (s) => {
    const f = rand(150, 166);
    mute(s, 0, f, f * 1.12, 0.12, 0.75, true);
    mute(s, 0.27, f * 1.06, f * 1.2, 0.12, 0.8, true);
    mute(s, 0.58, f * 1.15, f * 1.46, 0.3, 1, true);
  }, { variants: 3, rate: 22050, priority: 1, wet: 0.75, jitter: 0.02, gap: 1.5 }),
  /** Adjugé : un coup de maillet sur du bois plein. */
  vente_maillet: def(0.6, 0.34, (s) => {
    s.crack(0, 0.4, 0.001);
    thud(s, 0, 190, 0.9, 0.035);
    s.modes(0, [[412, 0.7, 0.05], [905, 0.4, 0.03], [1630, 0.2, 0.015]], 0.03);
  }, { variants: 2, rate: 32000, priority: 1, wet: 0.75, jitter: 0.02, gap: 0.2 }),
} satisfies Record<string, SoundDef>;

export const isHeistSound = (id: string): boolean => id in HEIST_SOUNDS;
