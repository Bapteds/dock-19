/** Boucles de la V4 : moments du jour, temps sec, curieux sur un trottoir, bulletin de la radio, tribunal, prison, secours. */
import { rand, Sketch } from './dsp';
import type { LoopDef } from './kit';
import { speaker } from './life-loops';

/** Pose un fond continu, au raccord fondu, sous une boucle d'événements déjà repliée. `rms` : son niveau à lui. */
function under(events: Float32Array<ArrayBuffer>, seconds: number, rate: number, rms: number, draw: (s: Sketch) => void): Float32Array<ArrayBuffer> {
  const s = new Sketch(seconds + 1, rate);
  draw(s);
  const bed = s.loop(1, rms);
  for (let i = 0; i < events.length; i++) events[i]! += bed[i % bed.length]!;
  return events;
}
/** Phrase de merle : cinq ou six notes flûtées, puis un gazouillis serré. */
export function blackbird(s: Sketch, at: number, gain: number): void {
  const f = rand(1750, 2250);
  let t = at;
  for (let n = Math.floor(rand(4, 7)); n > 0; n--) {
    const from = f * rand(0.82, 1.35), hold = rand(0.05, 0.16);
    s.tone({ at: t, from, to: from * rand(0.86, 1.2), sweep: 0.05, gain, attack: 0.018, hold, decay: 0.022 });
    s.tone({ at: t, from: from * 2, to: from * 2.1, sweep: 0.05, gain: gain * 0.1, attack: 0.02, hold, decay: 0.018 });
    t += hold + rand(0.05, 0.13);
  }
  for (let k = 0; k < 4; k++, t += 0.045) s.tone({ at: t, from: rand(3600, 4900), to: rand(3300, 5200), sweep: 0.012, gain: gain * 0.3, attack: 0.005, hold: 0.012, decay: 0.01 });
}
/** Choeur de l'aube : merles qui se répondent d'un toit à l'autre, petits oiseaux au loin. */
function dawnChorus(): Float32Array<ArrayBuffer> {
  const seconds = 19, s = new Sketch(seconds + 3, 22050);
  for (let i = 0; i < 11; i++) blackbird(s, (i * seconds) / 11 + rand(0, 0.9), rand(0.18, 1) ** 1.4);
  for (let i = 0; i < 15; i++) {
    let t = rand(0, seconds);
    const f = rand(3500, 5400), g = rand(0.05, 0.2);
    for (let k = Math.floor(rand(3, 9)); k > 0; k--, t += rand(0.07, 0.15)) s.tone({ at: t, from: f, to: f * rand(0.8, 1.2), sweep: 0.02, gain: g, attack: 0.006, hold: 0.014, decay: 0.012 });
  }
  return s.fold(seconds, 0.055);
}

/** Midi : couverts, assiettes et verres, par les fenêtres et aux terrasses. */
function lunch(): Float32Array<ArrayBuffer> {
  const seconds = 16, s = new Sketch(seconds + 1, 22050);
  for (let i = 0; i < 64; i++) {
    const at = rand(0, seconds), g = rand(0.12, 1) ** 1.6;
    // Couvert sur porcelaine : souvent deux ou trois touches de suite.
    for (let k = Math.floor(rand(1, 4)), t = at; k > 0; k--, t += rand(0.09, 0.2)) {
      s.modes(t, [[rand(1900, 2900), 0.5 * g, 0.035], [rand(3600, 5200), 0.32 * g, 0.022], [rand(700, 1000), 0.22 * g, 0.016]]);
    }
    if (i % 9 === 0) s.modes(rand(0, seconds), [[2790, 0.5 * g, 0.16], [5230, 0.25 * g, 0.09]], 0.05);
  }
  return under(s.fold(seconds, 0.045), seconds, 22050, 0.005, (b) => b.noise({ gain: 1, hold: 18, decay: 1, filter: 'bp', from: 900, q: 0.5 }));
}
/** Crépuscule : martinets en bande, qui passent et repassent au-dessus des toits. */
function swifts(): Float32Array<ArrayBuffer> {
  const seconds = 21, s = new Sketch(seconds + 2, 22050);
  for (let pass = 0; pass < 6; pass++) {
    const at = (pass * seconds) / 6 + rand(0, 1.6), near = rand(0.3, 1);
    for (let bird = 0; bird < 4; bird++) {
      const t = at + rand(0, 0.7), f = rand(4300, 5300), long = rand(0.35, 0.7);
      // Cri roulé : une note hachée très vite, qui descend en s'éloignant.
      for (let k = 0; k < long / 0.021; k++) {
        const x = k / (long / 0.021);
        s.tone({ at: t + k * 0.021, from: f * (1.05 - 0.14 * x), gain: near * 0.5 * Math.sin(Math.PI * Math.min(1, x + 0.06)), attack: 0.004, hold: 0.006, decay: 0.004 });
      }
    }
  }
  return s.fold(seconds, 0.04);
}
/** Nuit sèche : trois grillons, chacun son tempo. */
function crickets(): Float32Array<ArrayBuffer> {
  const seconds = 12, s = new Sketch(seconds + 0.5, 22050);
  for (const [f, every, g, start] of [[4180, 0.5, 0.8, 0], [4460, 0.6, 0.45, 0.21], [3920, 0.75, 0.3, 0.37]] as const) {
    for (let t = start; t < seconds - 0.01; t += every) {
      for (let k = 0; k < 3; k++) s.tone({ at: t + k * 0.034 + rand(0, 0.002), from: f, gain: g * [0.7, 1, 0.9][k]!, attack: 0.005, hold: 0.012, decay: 0.004 });
    }
  }
  return s.fold(seconds, 0.045);
}
/** Temps couvert : le vent dans les platanes et les bâches. */
function leaves(): Float32Array<ArrayBuffer> {
  const seconds = 17, s = new Sketch(seconds + 4, 16000);
  for (let i = 0; i < 9; i++) {
    const at = (i * seconds) / 9 + rand(0, 0.9), g = rand(0.35, 1);
    s.noise({ at, gain: g, attack: rand(0.5, 1.1), hold: rand(0.1, 0.6), decay: rand(0.3, 0.5), filter: 'bp', from: rand(2300, 3100), to: rand(3300, 4200), sweep: 0.8, q: 0.55 });
    s.noise({ at: at + 0.1, gain: 0.4 * g, attack: 0.7, hold: 0.2, decay: 0.4, filter: 'bp', from: 520, q: 0.8 });
  }
  return under(s.fold(seconds, 0.068), seconds, 16000, 0.018, (b) => b.noise({ gain: 1, hold: 19, decay: 1, filter: 'bp', from: 2600, q: 0.5 }));
}
/** Pneus sur chaussée sèche : un grondement mat, sans le chuintement de l'eau. */
function dryTyres(): Float32Array<ArrayBuffer> {
  const s = new Sketch(6.4, 16000);
  s.noise({ gain: 0.9, hold: 7, decay: 1, filter: 'bp', from: 620, q: 0.6 });
  s.noise({ gain: 0.16, hold: 7, decay: 1, filter: 'bp', from: 2100, q: 0.6 });
  s.noise({ gain: 0.7, hold: 7, decay: 1, filter: 'lp', from: 210, q: 0.6 });
  return s.loop(0.8, 0.1);
}

/** Curieux derrière un ruban, voisins sur le pas de la porte : des voix basses, presque sans timbre. */
function whispers(): Float32Array<ArrayBuffer> {
  const seconds = 14, s = new Sketch(seconds + 1, 16000);
  for (let person = 0; person < 8; person++) {
    const woman = person % 2 === 0, k = woman ? 1.15 : 1, pitch = woman ? rand(165, 200) : rand(88, 118), near = rand(0.35, 1);
    let t = rand(0, 2.5);
    while (t < seconds - 0.1) {
      for (let i = Math.floor(rand(3, 9)); i > 0 && t < seconds - 0.05; i--) {
        const [a, b] = ([[420, 1500], [350, 1900], [480, 950], [380, 820], [560, 1300]] as const)[Math.floor(rand(0, 5))]!, hold = rand(0.05, 0.13);
        s.voice({
          at: t, gain: near * rand(0.5, 1), attack: 0.03, hold, decay: 0.03, from: pitch * rand(0.96, 1.06), to: pitch * 0.94,
          formants: [[a * k, a * k * 0.95, 1, 4], [b * k, b * k * 1.04, 0.5, 6]], breath: 0.62,
        });
        // Consonnes sifflées : c'est à elles qu'on reconnaît des gens qui parlent bas.
        if (Math.random() < 0.3) s.noise({ at: t, gain: 0.22 * near, attack: 0.02, hold: 0.02, decay: 0.02, filter: 'bp', from: rand(4200, 5800), q: 1.2 });
        t += hold + rand(0.08, 0.15);
      }
      t += rand(0.5, 2.2);
    }
  }
  return s.fold(seconds, 0.09);
}
/** Voix du journal parlé : débit régulier, phrases qui retombent. Aucun mot, le texte est à l'écran. */
function newsreader(): Float32Array<ArrayBuffer> {
  const seconds = 13, s = new Sketch(seconds + 0.6, 16000);
  let t = 0.1;
  while (t < seconds - 0.7) {
    const count = Math.floor(rand(9, 17)), top = rand(132, 148);
    for (let i = 0; i < count && t < seconds - 0.2; i++) {
      const [a, b] = ([[700, 1200], [450, 1750], [330, 2100], [480, 900], [350, 800], [600, 1500]] as const)[Math.floor(rand(0, 6))]!;
      const f = top * (1 - (0.3 * i) / count) * (i % 4 === 0 ? 1.12 : 1), hold = rand(0.045, 0.09);
      if (Math.random() < 0.4) s.noise({ at: t - 0.03, gain: 0.3, attack: 0.008, hold: 0.015, decay: 0.012, filter: 'bp', from: rand(2300, 3000), q: 1 });
      s.voice({ at: t, gain: 1, attack: 0.014, hold, decay: 0.018, from: f * 1.03, to: f * 0.97, formants: [[a, a * 0.95, 1, 5], [b, b * 1.05, 0.6, 7], [2600, 2600, 0.25, 8]], breath: 0.08, rough: 0.012 });
      t += hold + rand(0.05, 0.085);
    }
    t += rand(0.28, 0.5);
  }
  return speaker(s.fold(seconds, 0.3), 16000).map((v) => v * 0.34 + rand(-0.006, 0.006));
}

/** Salle d'audience : grand volume, ventilation, horloge lente, bois qui travaille. */
function courtroom(): Float32Array<ArrayBuffer> {
  const seconds = 16, s = new Sketch(seconds + 2, 16000);
  // L'horloge du mur : un battement grave par seconde, que la salle renvoie.
  for (let i = 0; i < seconds; i++) for (const [d, g] of [[0, 1], [0.07, 0.3], [0.15, 0.14]] as const) {
    s.modes(i + 0.3 + d, [[i % 2 ? 640 : 760, 0.3 * g, 0.03], [i % 2 ? 1500 : 1720, 0.12 * g, 0.014]], 0.01);
  }
  for (let i = 0; i < 4; i++) s.noise({ at: rand(0, seconds), gain: 0.12, attack: 0.05, decay: 0.05, filter: 'bp', from: rand(1800, 3000), q: 0.8 });
  return under(s.fold(seconds, 0.022), seconds, 16000, 0.045, (b) => {
    b.noise({ gain: 0.5, hold: 18, decay: 1, filter: 'lp', from: 150, q: 0.6 });
    b.noise({ gain: 0.16, hold: 18, decay: 1, filter: 'bp', from: 620, q: 0.5 });
  });
}
/** Coursive : ventilation, tubes fluorescents, tuyaux, métal au loin dans du béton. */
function cellBlock(): Float32Array<ArrayBuffer> {
  const seconds = 18, s = new Sketch(seconds + 3, 16000);
  for (let i = 0; i < 5; i++) {
    const at = (i * seconds) / 5 + rand(0, 2), g = rand(0.15, 0.5), f = rand(190, 340);
    for (const [d, k] of [[0, 1], [0.13, 0.4], [0.29, 0.2]] as const) s.modes(at + d, [[f, g * k, 0.4], [f * 2.31, 0.5 * g * k, 0.28], [f * 4.1, 0.2 * g * k, 0.12]], 0.02);
  }
  for (let i = 0; i < 7; i++) { const f = rand(900, 1500); s.tone({ at: rand(0, seconds), from: f, to: f * 1.4, sweep: 0.015, gain: 0.12, attack: 0.003, decay: 0.02 }); }
  return under(s.fold(seconds, 0.03), seconds, 16000, 0.045, (b) => {
    b.noise({ gain: 0.6, hold: 20, decay: 1, filter: 'lp', from: 135, q: 0.7 });
    b.noise({ gain: 0.22, hold: 20, decay: 1, filter: 'bp', from: 410, q: 1.6 });
    // Nombre entier de périodes sur la boucle : le raccord ne s'entend pas.
    for (const [f, g] of [[50, 0.05], [100, 0.09], [200, 0.045], [300, 0.03], [500, 0.018]] as const) b.tone({ from: f, gain: g, hold: 20, decay: 1 });
  });
}

/** Deux tons tenus, `each` secondes chacun. L'écart et le tempo disent quel véhicule arrive. */
function twoTone(low: number, high: number, each: number, deep: number): Float32Array<ArrayBuffer> {
  const s = new Sketch(each * 2 + 0.05, 22050);
  for (const [at, f] of [[0, low], [each, high]] as const) {
    s.tone({ at: at + 0.004, from: f, gain: 0.7, attack: 0.014, hold: each - 0.05, decay: 0.006, shape: 'carre' });
    s.tone({ at: at + 0.004, from: f * 2.005, gain: 0.2, attack: 0.014, hold: each - 0.05, decay: 0.006, shape: 'scie' });
    if (deep) s.tone({ at: at + 0.004, from: f / 2, gain: deep, attack: 0.02, hold: each - 0.055, decay: 0.006, shape: 'scie' });
  }
  return s.fold(each * 2, 0.16);
}

export const TOWN_LOOPS = {
  aube: { rate: 22050, channels: 2, draw: dawnChorus },
  midi: { rate: 22050, channels: 2, draw: lunch },
  martinets: { rate: 22050, channels: 2, draw: swifts },
  grillons: { rate: 22050, channels: 2, draw: crickets },
  feuilles: { rate: 16000, channels: 2, draw: leaves },
  pneus_secs: { rate: 16000, channels: 1, draw: dryTyres },
  murmure: { rate: 16000, channels: 2, draw: whispers },
  nouvelles: { rate: 16000, channels: 1, draw: newsreader },
  tribunal: { rate: 16000, channels: 2, draw: courtroom },
  prison: { rate: 16000, channels: 2, draw: cellBlock },
  /** Ambulance : grand écart, rapide. Pompiers : petit écart, lent et grave. La police garde `sirene_a` et `sirene_b`. */
  sirene_samu: { rate: 22050, channels: 1, draw: () => twoTone(435, 651, 0.46, 0) },
  sirene_pompiers: { rate: 22050, channels: 1, draw: () => twoTone(435, 488, 1.15, 0.4) },
} satisfies Record<string, LoopDef>;

