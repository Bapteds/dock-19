/** Boucles de la conduite : moteurs par famille, glissades, frottement, vent et marche arrière. */
import { rand, Sketch } from './dsp';
import { motor } from './city-loops';
import type { LoopDef } from './kit';

/** Petit quatre cylindres : clair, pressé, un peu nasillard. */
const compact = () => motor(62, 124, 0.0004, (s, at, i) => {
  const g = [1, 0.8, 0.93, 0.74][i % 4]! * rand(0.93, 1.07);
  s.tone({ at, from: 245, to: 192, sweep: 0.003, gain: 0.5 * g, decay: 0.0042 });
  s.tone({ at, from: 540, to: 450, sweep: 0.003, gain: 0.42 * g, decay: 0.0027 });
  s.noise({ at, gain: 0.42 * g, attack: 0.0005, decay: 0.0028, filter: 'bp', from: 1350, q: 0.9 });
  s.noise({ at: at + 0.003, gain: 0.14, attack: 0.002, decay: 0.003, filter: 'bp', from: 3300, q: 0.8 });
});
/** Sportive : serré, métallique, râpeux dans les tours. */
const race = () => motor(90, 180, 0.0002, (s, at, i) => {
  const g = [1, 0.62, 0.9, 0.7, 0.96, 0.58][i % 6]! * rand(0.95, 1.05);
  s.tone({ at, from: 250, to: 176, sweep: 0.003, gain: 0.6 * g, decay: 0.005 });
  s.tone({ at, from: 610, to: 500, sweep: 0.002, gain: 0.5 * g, decay: 0.0026 });
  s.noise({ at, gain: 0.6 * g, attack: 0.0004, decay: 0.0022, filter: 'bp', from: 1750, q: 1 });
});
/** Gros huit cylindres au pas boiteux : police et tout-terrain. */
const eight = () => motor(58, 120, 0.0006, (s, at, i) => {
  const g = [1, 0.42, 0.86, 0.95, 0.38, 0.9, 0.56, 0.74][i % 8]! * rand(0.93, 1.07);
  s.tone({ at, from: 162, to: 98, sweep: 0.005, gain: 0.75 * g, decay: 0.0095 });
  s.tone({ at, from: 330, to: 255, sweep: 0.004, gain: 0.36 * g, decay: 0.005 });
  s.noise({ at, gain: 0.42 * g, attack: 0.0005, decay: 0.004, filter: 'bp', from: 680, q: 0.8 });
});
/** Petit diesel : claquement sec par-dessus un ronron. */
const van = () => motor(45, 92, 0.0009, (s, at, i) => {
  const g = [1, 0.78, 0.92, 0.7][i % 4]! * rand(0.9, 1.1);
  s.tone({ at, from: 158, to: 108, sweep: 0.005, gain: 0.62 * g, decay: 0.008 });
  s.tone({ at, from: 300, to: 262, gain: 0.32 * g, decay: 0.005 });
  s.noise({ at, gain: 0.36 * g, attack: 0.0006, decay: 0.004, filter: 'bp', from: 640, q: 0.8 });
  s.noise({ at: at + 0.001, gain: 0.46 * g, decay: 0.0014, filter: 'bp', from: 2350, q: 1.5 });
});
/** Bus : moteur à l'arrière, sous son capot, et le ventilateur qui brasse. */
const coach = () => motor(34, 72, 0.001, (s, at, i) => {
  const g = [1, 0.82, 0.92, 0.78, 0.96, 0.8][i % 6]! * rand(0.93, 1.07);
  s.tone({ at, from: 120, to: 76, sweep: 0.008, gain: 0.8 * g, decay: 0.014 });
  s.tone({ at, from: 228, to: 196, gain: 0.34 * g, decay: 0.009 });
  s.noise({ at, gain: 0.3 * g, attack: 0.002, decay: 0.008, filter: 'bp', from: 410, q: 0.8 });
  if (i % 2) s.noise({ at, gain: 0.16, attack: 0.012, decay: 0.012, filter: 'bp', from: 1500, q: 0.7 });
});

/** Berline de luxe : douze petites poussées égales, rien de sec. Tout est rond et bas, le reste se devine. */
const hushed = () => motor(84, 168, 0.0001, (s, at, i) => {
  const g = [1, 0.92, 0.97, 0.9, 0.98, 0.93][i % 6]! * rand(0.97, 1.03);
  s.tone({ at, from: 132, to: 104, sweep: 0.006, gain: 0.7 * g, attack: 0.002, decay: 0.009 });
  s.tone({ at, from: 252, to: 226, gain: 0.26 * g, attack: 0.0015, decay: 0.006 });
  s.noise({ at, gain: 0.12 * g, attack: 0.002, decay: 0.006, filter: 'bp', from: 520, q: 0.7 });
});
/** Cabriolet : rond et chantant, la note de l'échappement passe devant le mécanique. */
const mellow = () => motor(76, 152, 0.0003, (s, at, i) => {
  const g = [1, 0.7, 0.94, 0.66, 0.97, 0.76, 0.9, 0.7][i % 8]! * rand(0.95, 1.05);
  s.tone({ at, from: 226, to: 172, sweep: 0.004, gain: 0.7 * g, attack: 0.001, decay: 0.0078 });
  s.tone({ at, from: 452, to: 385, sweep: 0.003, gain: 0.46 * g, attack: 0.0008, decay: 0.0048 });
  s.noise({ at, gain: 0.22 * g, attack: 0.0008, decay: 0.003, filter: 'bp', from: 940, q: 0.9 });
});
/** 4 x 4 de luxe : gros poumons sous un capot épais. Moins boiteux que le huit cylindres de la police, et plus bas. */
const massive = () => motor(50, 104, 0.0005, (s, at, i) => {
  const g = [1, 0.6, 0.9, 0.82, 0.58, 0.94, 0.7, 0.8][i % 8]! * rand(0.94, 1.06);
  s.tone({ at, from: 124, to: 70, sweep: 0.007, gain: 0.9 * g, decay: 0.013 });
  s.tone({ at, from: 238, to: 188, sweep: 0.005, gain: 0.42 * g, decay: 0.008 });
  s.noise({ at, gain: 0.3 * g, attack: 0.001, decay: 0.006, filter: 'bp', from: 430, q: 0.8 });
});
/** Course : explosions très serrées, le timbre part dans l'aigu. */
const shriek = () => motor(118, 236, 0.0001, (s, at, i) => {
  const g = [1, 0.74, 0.95, 0.7, 0.9][i % 5]! * rand(0.96, 1.04);
  s.tone({ at, from: 320, to: 236, sweep: 0.0025, gain: 0.5 * g, decay: 0.0038 });
  s.tone({ at, from: 830, to: 700, sweep: 0.002, gain: 0.5 * g, decay: 0.0021 });
  s.noise({ at, gain: 0.52 * g, attack: 0.0003, decay: 0.0017, filter: 'bp', from: 2350, q: 1.1 });
});

/** Gomme sur chaussée sèche : plusieurs plaintes qui se chevauchent, jamais une note fixe. */
function dryslide(): Float32Array<ArrayBuffer> {
  const s = new Sketch(4.6, 32000);
  s.noise({ gain: 0.2, hold: 6, decay: 1, filter: 'bp', from: 560, q: 0.7 });
  for (let t = -0.2; t < 4.6; t += rand(0.12, 0.2)) {
    const f = rand(880, 1190), hold = rand(0.14, 0.32), at = Math.max(0, t);
    s.noise({ at, gain: rand(0.7, 1), attack: 0.05, hold, decay: 0.05, filter: 'bp', from: f * rand(0.96, 1.12), to: f, sweep: 0.12, q: 14 });
    s.noise({ at, gain: rand(0.25, 0.45), attack: 0.05, hold, decay: 0.05, filter: 'bp', from: f * 2.06, q: 12 });
  }
  return s.loop(0.6, 0.1);
}
/** Chaussée mouillée : l'eau chassée siffle, la gomme ne chante presque plus. */
function wetslide(): Float32Array<ArrayBuffer> {
  const s = new Sketch(4.6, 32000);
  s.noise({ gain: 0.42, hold: 6, decay: 1, filter: 'hp', from: 2700 });
  s.noise({ gain: 0.6, hold: 6, decay: 1, filter: 'bp', from: 1500, q: 0.8 });
  s.noise({ gain: 0.4, hold: 6, decay: 1, filter: 'lp', from: 320, q: 0.7 });
  for (let i = 0; i < 46; i++) s.noise({ at: rand(0, 4.4), gain: rand(0.2, 0.7), attack: 0.012, decay: 0.022, filter: 'bp', from: rand(1100, 3200), q: 1.4 });
  return s.loop(0.6, 0.1);
}
/** Herbe et terre : roulement sourd, mottes et brins. Aucun cri de gomme. */
function softslide(): Float32Array<ArrayBuffer> {
  const s = new Sketch(4.6, 22050);
  s.noise({ gain: 0.8, hold: 6, decay: 1, filter: 'lp', from: 260, q: 0.7 });
  s.noise({ gain: 0.45, hold: 6, decay: 1, filter: 'bp', from: 720, q: 0.6 });
  s.noise({ gain: 0.12, hold: 6, decay: 1, filter: 'bp', from: 3400, q: 0.7 });
  for (let i = 0; i < 130; i++) s.noise({ at: rand(0, 4.5), gain: rand(0.3, 1) ** 1.5, attack: 0.001, decay: rand(0.005, 0.014), filter: 'bp', from: rand(320, 1300), q: 1.5 });
  return s.loop(0.6, 0.1);
}
/** Tôle contre un mur : râpe rugueuse et quelques fréquences qui chantent. */
function grind(): Float32Array<ArrayBuffer> {
  const s = new Sketch(3.6, 32000);
  s.noise({ gain: 0.32, hold: 5, decay: 1, filter: 'bp', from: 620, q: 1.2 });
  for (const [f, g] of [[1370, 0.35], [2230, 0.28], [3410, 0.16]] as const) s.noise({ gain: g, hold: 5, decay: 1, filter: 'bp', from: f, q: 22 });
  for (let t = 0; t < 3.55; t += rand(0.01, 0.028)) s.noise({ at: t, gain: rand(0.25, 0.9), attack: 0.001, decay: rand(0.004, 0.012), filter: 'bp', from: rand(900, 2900), q: 0.9 });
  return s.loop(0.5, 0.1);
}
/** Air sur la carrosserie, avec ses rafales. */
function airflow(): Float32Array<ArrayBuffer> {
  const s = new Sketch(8, 16000);
  s.noise({ gain: 0.8, hold: 9, decay: 1, filter: 'bp', from: 430, q: 0.5 });
  s.noise({ gain: 0.34, hold: 9, decay: 1, filter: 'bp', from: 1500, q: 0.5 });
  for (let i = 0; i < 16; i++) s.noise({ at: rand(0, 7), gain: rand(0.2, 0.5), attack: rand(0.12, 0.3), decay: rand(0.08, 0.2), filter: 'bp', from: rand(300, 700), q: 0.8 });
  return s.loop(0.8, 0.1);
}
/** Pignons droits de la marche arrière. Une seconde juste, donc sans raccord. */
function whine(): Float32Array<ArrayBuffer> {
  const rate = 22050, out = new Float32Array(rate);
  for (let i = 0; i < rate; i++) {
    const w = (2 * Math.PI * i) / rate;
    out[i] = 0.12 * (Math.sin(560 * w) + 0.45 * Math.sin(1120 * w) + 0.2 * Math.sin(1680 * w)) * (1 + 0.3 * Math.sin(28 * w));
  }
  return out;
}

export const CAR_LOOPS = {
  moteur_compacte: { rate: 22050, channels: 1, draw: compact },
  moteur_sport: { rate: 22050, channels: 1, draw: race },
  moteur_v8: { rate: 22050, channels: 1, draw: eight },
  moteur_feutre: { rate: 22050, channels: 1, draw: hushed },
  moteur_rond: { rate: 22050, channels: 1, draw: mellow },
  moteur_gros: { rate: 22050, channels: 1, draw: massive },
  moteur_course: { rate: 22050, channels: 1, draw: shriek },
  moteur_fourgon: { rate: 22050, channels: 1, draw: van },
  moteur_bus: { rate: 22050, channels: 1, draw: coach },
  glisse_sec: { rate: 32000, channels: 1, draw: dryslide },
  glisse_mouille: { rate: 32000, channels: 1, draw: wetslide },
  glisse_herbe: { rate: 22050, channels: 1, draw: softslide },
  frottement: { rate: 32000, channels: 1, draw: grind },
  vent_route: { rate: 16000, channels: 2, draw: airflow },
  recul: { rate: 22050, channels: 1, draw: whine },
} satisfies Record<string, LoopDef>;
