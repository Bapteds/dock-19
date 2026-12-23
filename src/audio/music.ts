/**
 * Musique générative en ré mineur. Aucune séquence enregistrée : accords tirés de proche en proche,
 * phrases de piano entrecoupées de longs silences, percussions qui n'entrent qu'avec la tension.
 */
import { rand } from './dsp';
import type { Engine } from './engine';

interface Chord { bass: number; tones: readonly number[]; next: readonly number[] }
const CALM: readonly Chord[] = [
  { bass: 38, tones: [53, 57, 60, 64], next: [1, 2, 3, 5] }, // Dm9
  { bass: 34, tones: [53, 57, 62, 65], next: [2, 3, 5] }, // Bbmaj7
  { bass: 31, tones: [53, 58, 62, 69], next: [0, 3, 4] }, // Gm9
  { bass: 40, tones: [55, 58, 62, 64], next: [4] }, // Em7b5
  { bass: 33, tones: [55, 58, 61, 64], next: [0, 0, 1] }, // A7b9
  { bass: 36, tones: [52, 57, 60, 65], next: [1, 2, 0] }, // F/C
];
/** Presque immobile, pédale de ré : l'inconfort vient des frottements. */
const TENSE: readonly Chord[] = [
  { bass: 38, tones: [50, 53, 57], next: [1, 2] },
  { bass: 38, tones: [51, 55, 58], next: [0, 2] },
  { bass: 38, tones: [50, 53, 56], next: [0, 1] },
];
const SCALE = [62, 64, 65, 67, 69, 72, 74, 76, 77];
const BASS_STEPS = [0, 0, 0, 1, 3, 7, 12, -2];
const LOOKAHEAD = 0.2;

const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)]!;

export class Music {
  /** 0 = planque, 1 = fusillade avec la police. */
  tension = 0;
  /** Le chef est blessé : son battement remplace celui de la musique. */
  hush = false;
  private next = 0;
  private step = 0;
  private bar = 0;
  private stepSeconds = 0.25;
  private calmIndex = 0;
  private tenseIndex = 0;
  private degree = 4;
  /** Mesures restantes de la phrase, ou de silence si négatif. */
  private phrase = -2;
  private ostinato: (number | null)[] = [];
  private hats: number[] = [];

  constructor(private readonly engine: Engine) {}

  update(dt: number, target: number): void {
    // Monte vite, redescend lentement.
    this.tension += (target - this.tension) * (1 - Math.exp(-dt / (target > this.tension ? 1.6 : 9)));
    const now = this.engine.ctx.currentTime;
    if (this.next < now) this.next = now + 0.06;
    while (this.next < now + LOOKAHEAD) {
      this.playStep(this.next);
      this.next += this.stepSeconds;
      this.step = (this.step + 1) % 16;
      if (this.step === 0) this.bar++;
    }
  }

  private newBar(t: number): void {
    const { tension } = this;
    this.stepSeconds = 15 / (58 + 46 * tension);
    if (this.phrase === 0) this.phrase = -Math.floor(rand(2, 6));
    else if (this.phrase === -1) this.phrase = Math.floor(rand(2, 5));
    else this.phrase += this.phrase > 0 ? -1 : 1;

    if (this.bar % 4 === 0 || !this.ostinato.length) {
      this.ostinato = Array.from({ length: 8 }, (_, i) => (i === 0 || Math.random() < 0.62 ? pick(BASS_STEPS) : null));
      this.ostinato[0] = 0;
      this.hats = Array.from({ length: 16 }, (_, i) => (i % 4 === 2 ? 0.9 : Math.random() < 0.35 ? rand(0.2, 0.6) : 0));
    }
    if (this.bar % 2 !== 0) return;

    // Nouvel accord toutes les deux mesures ; parfois la nappe se tait.
    const tense = tension > 0.42;
    if (tense) this.tenseIndex = pick(TENSE[this.tenseIndex]!.next);
    else this.calmIndex = pick(CALM[this.calmIndex]!.next);
    const chord = tense ? TENSE[this.tenseIndex]! : CALM[this.calmIndex]!;
    if (Math.random() < 0.86) {
      const skip = Math.random() < 0.5 ? Math.floor(rand(0, chord.tones.length)) : -1;
      chord.tones.forEach((n, i) => {
        if (i !== skip) this.engine.note('nappe', n, t + rand(0, 0.4), 0.11 + 0.05 * tension, (i - 1.5) * 0.3, 900 + 1500 * tension);
      });
    }
    if (tension < 0.5 && Math.random() < 0.75) this.engine.note('basse', chord.bass, t, 0.26, 0, 900);
  }

  private playStep(t: number): void {
    const { step, tension, engine } = this;
    if (step === 0) this.newBar(t);

    if (tension < 0.45) {
      if (this.phrase > 0 && step % 2 === 0 && Math.random() < (step % 4 === 0 ? 0.42 : 0.2)) {
        this.degree = Math.max(0, Math.min(SCALE.length - 1, this.degree + pick([-2, -1, -1, 1, 1, 2, 3, -3])));
        const chord = CALM[this.calmIndex]!;
        let n = SCALE[this.degree]!;
        // Sur les temps forts, on se pose sur une note de l'accord.
        if (step % 8 === 0) n = [...SCALE].sort((a, b) => near(a, n, chord) - near(b, n, chord))[0]!;
        engine.note('piano', n, t + rand(0, 0.025), rand(0.12, 0.24), rand(-0.25, 0.25), 2600, 0.4);
        if (Math.random() < 0.15) engine.note('piano', n - 12, t + rand(0.01, 0.04), 0.1, 0, 1800, 0.3);
      }
    } else if (step === 6 && Math.random() < 0.22) {
      engine.note('piano', pick([50, 51, 56, 57]), t, 0.22, rand(-0.4, 0.4), 1500, 0.6);
    }

    // Battement, puis pulsation.
    const beat = Math.max(0, Math.min(1, (tension - 0.22) / 0.3));
    if (beat > 0 && !this.hush && (step === 0 || step === 3 || (tension > 0.7 && step === 8))) {
      engine.note('coeur', 38, t, beat * (step === 3 ? 0.26 : 0.42), 0, 2000);
    }
    const drive = Math.max(0, Math.min(1, (tension - 0.45) / 0.25));
    const bass = this.ostinato[step >> 1];
    if (drive > 0 && step % 2 === 0 && bass != null) engine.note('basse', 38 + bass, t, drive * 0.27, 0, 500 + 900 * tension);
    const hats = Math.max(0, Math.min(1, (tension - 0.58) / 0.2));
    if (hats > 0 && this.hats[step]) engine.note('balai', 60, t, hats * this.hats[step]! * 0.1, 0.2, 12000);
    if (tension > 0.78 && this.bar % 4 === 3 && step >= 10 && Math.random() < 0.7) {
      engine.note('tom', 45 - (step - 10), t, rand(0.18, 0.32), rand(-0.4, 0.4), 3000, 0.15);
    }
  }
}

/** Écart à la mélodie, plus une pénalité hors de l'accord. */
function near(candidate: number, wanted: number, chord: Chord): number {
  return Math.abs(candidate - wanted) + (chord.tones.some((c) => (c - candidate) % 12 === 0) ? 0 : 6);
}
