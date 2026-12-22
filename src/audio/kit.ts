/** Briques communes aux recettes : forme d'un son, cloches, cuivres, chocs, voix. */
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

export const def = (seconds: number, gain: number, draw: SoundDef['draw'], rest: Partial<SoundDef> = {}): SoundDef => ({
  seconds, gain, draw, variants: 2, rate: 44100, priority: 2, wet: 0.15, jitter: 0.04, gap: 0.03, ...rest,
});
/** Interface : sans réverbération, hauteur fixe. */
export const ui = (seconds: number, gain: number, draw: SoundDef['draw'], gap = 0.06): SoundDef =>
  def(seconds, gain, draw, { rate: 32000, variants: 1, wet: 0, jitter: 0, gap, priority: 4 });

/** Note de cloche feutrée, commune à l'interface et aux récompenses. */
export function bell(s: Sketch, at: number, note: number, gain: number, decay: number, bright = 1): void {
  const f = midi(note);
  s.tone({ at, from: f, gain, decay, attack: 0.003, fm: { ratio: 2, index: 0.7 * bright, decay: decay * 0.3 } });
  s.tone({ at, from: f * 2.003, gain: gain * 0.25 * bright, decay: decay * 0.6, attack: 0.002 });
}
export function brass(s: Sketch, at: number, notes: readonly number[], gain: number, hold: number, decay: number): void {
  for (const n of notes) {
    s.tone({ at, from: midi(n) * 0.985, to: midi(n), sweep: 0.03, gain, attack: 0.03, hold, decay, shape: 'scie' });
    s.tone({ at, from: midi(n) * 1.004, gain: gain * 0.5, attack: 0.05, hold, decay, shape: 'triangle' });
  }
}
export function clack(s: Sketch, at: number, f: number, gain: number): void {
  s.crack(at, gain * 0.7, 0.0006);
  s.noise({ at, gain: gain * 0.8, decay: 0.006, filter: 'bp', from: around(f, 0.08), q: 1.5 });
  s.modes(at, [[f * 0.72, gain * 0.35, 0.012], [f * 1.61, gain * 0.25, 0.008]], 0.06);
}
export function coins(s: Sketch, at: number, count: number, gain: number): void {
  for (let i = 0; i < count; i++) {
    const t = at + i * 0.045 + rand(0, 0.02);
    const f = rand(3600, 5200);
    s.modes(t, [[f, gain, 0.05], [f * 1.51, gain * 0.6, 0.035], [f * 2.1, gain * 0.3, 0.02]]);
  }
}
export function thud(s: Sketch, at: number, f: number, gain: number, decay: number): void {
  s.tone({ at, from: f * 2, to: f, sweep: 0.02, gain, decay });
  s.noise({ at, gain: gain * 0.7, decay: decay * 0.4, filter: 'lp', from: 900, to: 250, sweep: 0.03 });
}
/** Souffle de voix, sans mot : bruit et ton passés dans deux formants. */
export function grunt(s: Sketch, at: number, pitch: number, gain: number, length: number): void {
  for (const [f, g] of [[620, 1], [1150, 0.5]] as const) {
    s.noise({ at, gain: gain * g, attack: 0.012, hold: length * 0.4, decay: length * 0.3, filter: 'bp', from: f * 1.15, to: f * 0.8, sweep: length, q: 5 });
  }
  s.tone({ at, from: pitch * 1.25, to: pitch * 0.8, sweep: length * 0.6, gain: gain * 0.4, attack: 0.012, hold: length * 0.3, decay: length * 0.25, shape: 'scie' });
}

export interface LoopDef { rate: number; channels: 1 | 2; draw(): Float32Array<ArrayBuffer> }
