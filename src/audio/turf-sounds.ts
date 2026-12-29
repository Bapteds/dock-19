/** Sons de la vie des quartiers : taxi, repli d'un gang, bonjour rendu, cadeau. Calculés en dernier. Aucune parole : seulement l'intonation. */
import { around, rand, type Sketch } from './dsp';
import { bell, clack, def, thud, type SoundDef } from './kit';
import { mute } from './life-sounds';

/** Un appel lancé de loin, gorge ouverte : ce n'est pas une syllabe parlée, c'est un cri d'homme. */
function shout(s: Sketch, at: number, from: number, to: number, seconds: number, gain: number): void {
  s.voice({
    at, gain, attack: 0.03, hold: seconds * 0.6, decay: seconds * 0.17, from, to, sweep: seconds * 0.5,
    formants: [[690, 560, 1, 4], [1180, 900, 0.55, 5], [2500, 2350, 0.2, 6]], breath: 0.22, rough: 0.035,
  });
}
/** Des semelles qui s'éloignent en courant : de plus en plus faibles, de plus en plus sourdes. */
function flight(s: Sketch, at: number, seconds: number, every: number, gain: number): void {
  for (let t = 0; t < seconds; t += every * rand(0.88, 1.12)) {
    const left = (1 - t / seconds) ** 1.4;
    s.noise({ at: at + t, gain: gain * left, attack: 0.002, decay: 0.012, filter: 'bp', from: 380 + 900 * left, q: 0.8 });
    s.tone({ at: at + t, from: around(140, 0.1), to: 80, sweep: 0.012, gain: gain * 0.6 * left, decay: 0.018 });
  }
}

export const TURF_SOUNDS = {
  /** Le drapeau du compteur s'abat, et le compteur tinte : la course commence, ou elle est finie. */
  taxi_compteur: def(0.9, 0.17, (s) => {
    clack(s, 0, 1500, 0.8);
    thud(s, 0.01, 170, 0.3, 0.02);
    bell(s, 0.09, 88, 0.55, 0.16, 0.7);
  }, { variants: 1, rate: 32000, priority: 3, wet: 0.05, jitter: 0, gap: 0.5 }),
  /** « On recule » : un appel qui retombe, lancé deux fois, repris plus loin par les autres, et des pas qui s'en vont. Tout descend, tout s'éloigne. */
  cri_repli: def(3.1, 0.36, (s) => {
    const f = rand(250, 280);
    shout(s, 0, f, f * 1.08, 0.13, 0.75);
    shout(s, 0.2, f * 1.22, f * 0.74, 0.46, 1);
    shout(s, 0.86, f * 1.16, f * 0.68, 0.42, 0.85);
    shout(s, 1.22, f * 0.98, f * 0.62, 0.38, 0.4);
    shout(s, 1.6, f * 1.1, f * 0.66, 0.36, 0.22);
    s.drive(1.25);
    flight(s, 0.55, 2.3, 0.15, 0.4);
    flight(s, 0.68, 2, 0.17, 0.28);
  }, { variants: 2, rate: 22050, priority: 4, wet: 0.7, jitter: 0.03, gap: 3 }),
  /** Ceux qui couvraient partent à leur tour : une seule reprise. */
  cri_repli_suite: def(1.7, 0.3, (s) => {
    const f = rand(225, 250);
    shout(s, 0, f * 1.18, f * 0.7, 0.4, 1);
    flight(s, 0.3, 1.3, 0.155, 0.4);
  }, { variants: 2, rate: 22050, priority: 3, wet: 0.7, jitter: 0.04, gap: 2.5 }),
  /** « Vas-y, je couvre » : un seul coup de voix, sec, qui monte. Un ordre, pas une peur. */
  cri_bond: def(0.5, 0.28, (s) => {
    const f = rand(225, 250);
    shout(s, 0, f * 0.92, f * 1.2, 0.13, 1);
    s.drive(1.2);
  }, { variants: 3, rate: 22050, priority: 3, wet: 0.5, jitter: 0.05, gap: 0.8 }),
  /** Le groupe se défait : des voix surprises qui sautent vers le haut, sans ensemble, et des pas sur place. */
  cri_desordre: def(1.6, 0.32, (s) => {
    const f = rand(235, 265);
    shout(s, 0, f * 0.95, f * 1.5, 0.2, 1);
    shout(s, 0.17, f * 1.3, f * 1.05, 0.12, 0.6);
    shout(s, 0.42, f * 0.8, f * 1.28, 0.24, 0.75);
    shout(s, 0.61, f * 1.2, f * 1.62, 0.12, 0.45);
    for (let i = 0; i < 7; i++) s.noise({ at: 0.3 + rand(0, 0.9), gain: rand(0.12, 0.3), attack: 0.002, decay: 0.014, filter: 'bp', from: rand(500, 1200), q: 0.8 });
  }, { variants: 2, rate: 22050, priority: 4, wet: 0.6, jitter: 0.04, gap: 2 }),
  /** Il est content de le voir : deux notes qui montent et s'ouvrent. */
  salut_chaud: def(0.75, 0.17, (s) => {
    const f = rand(196, 216);
    mute(s, 0, f * 0.94, f * 1.02, 0.11, 0.7, true);
    mute(s, 0.16, f * 1.08, f * 1.36, 0.25, 0.9, true);
  }, { variants: 3, rate: 22050, priority: 3, wet: 0.12, jitter: 0.04, gap: 0.3 }),
  /** Un petit paquet passe d'une main à l'autre. */
  cadeau_papier: def(0.6, 0.2, (s) => {
    for (let t = 0; t < 0.36; t += rand(0.03, 0.07)) s.noise({ at: t, gain: rand(0.3, 0.8), attack: 0.004, decay: rand(0.008, 0.022), filter: 'bp', from: rand(1800, 4200), q: 0.9 });
    thud(s, 0.38, 190, 0.3, 0.018);
  }, { variants: 3, rate: 22050, priority: 3, wet: 0.08, gap: 0.3 }),
  /** Le cadeau plaît : une surprise, puis un merci qui s'ouvre. Plus long et plus haut qu'un bonjour. */
  merci_chaud: def(1.2, 0.18, (s) => {
    const f = rand(200, 220);
    mute(s, 0, f * 1.05, f * 1.5, 0.24, 0.8, true);
    mute(s, 0.42, f * 1.2, f * 1.12, 0.1, 0.7, true);
    mute(s, 0.57, f * 1.12, f * 1.38, 0.28, 0.9, true);
  }, { variants: 3, rate: 22050, priority: 3, wet: 0.12, jitter: 0.04, gap: 0.3 }),
  /** Il a reconnu l'objet volé : un temps, puis deux sons bas qui tombent. */
  merci_froid: def(1, 0.18, (s) => {
    const f = rand(172, 188);
    mute(s, 0, f, f * 0.94, 0.1, 0.6, false, 0.014);
    mute(s, 0.3, f * 0.95, f * 0.7, 0.3, 0.85, false, 0.016);
  }, { variants: 3, rate: 22050, priority: 3, wet: 0.08, jitter: 0.04, gap: 0.3 }),
  /** Il répond parce qu'il le faut : un son bas, court, bouche fermée. */
  salut_froid: def(0.45, 0.16, (s) => {
    const f = rand(168, 184);
    mute(s, 0, f, f * 0.8, 0.17, 0.8, false, 0.014);
  }, { variants: 3, rate: 22050, priority: 3, wet: 0.08, jitter: 0.04, gap: 0.3 }),
} satisfies Record<string, SoundDef>;

export const isTurfSound = (id: string): boolean => id in TURF_SOUNDS;
