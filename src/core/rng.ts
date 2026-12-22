/** Générateur à graine sfc32. Son état vit dans `GameState.rng`, donc dans la sauvegarde. */
import type { Rng, RngState } from './types';

export function seedRng(seed: number): RngState {
  // splitmix32 étale la graine sur les quatre mots.
  let s = seed | 0;
  const word = () => {
    s = (s + 0x9e3779b9) | 0;
    let t = s ^ (s >>> 16);
    t = Math.imul(t, 0x21f0aaad);
    t ^= t >>> 15;
    t = Math.imul(t, 0x735a2d97);
    return (t ^ (t >>> 15)) >>> 0;
  };
  return { a: word(), b: word(), c: word(), d: 1 };
}

/** Avance `state` et rend un réel dans [0, 1[. */
export function nextRandom(state: RngState): number {
  const t = (((state.a + state.b) | 0) + state.d) | 0;
  state.d = (state.d + 1) >>> 0;
  state.a = (state.b ^ (state.b >>> 9)) >>> 0;
  state.b = (state.c + (state.c << 3)) >>> 0;
  state.c = (((state.c << 21) | (state.c >>> 11)) + t) >>> 0;
  return (t >>> 0) / 4294967296;
}

/** `getState` est relu à chaque tirage : le générateur reste valable après un chargement. */
export function createRng(getState: () => RngState): Rng {
  const next = () => nextRandom(getState());
  const int = (min: number, max: number) => min + Math.floor(next() * (max - min + 1));
  return {
    next,
    int,
    range: (min, max) => min + next() * (max - min),
    chance: (probability) => next() < probability,
    pick: (list) => {
      if (!list.length) throw new Error('rng.pick : liste vide');
      return list[int(0, list.length - 1)];
    },
    weighted: <K extends string>(weights: Readonly<Record<K, number>>): K => {
      const keys = Object.keys(weights) as K[];
      let total = 0;
      for (const key of keys) total += weights[key];
      if (total <= 0) throw new Error('rng.weighted : poids nuls');
      let roll = next() * total;
      for (const key of keys) {
        roll -= weights[key];
        if (roll < 0) return key;
      }
      return keys[keys.length - 1];
    },
    shuffle: (list) => {
      const copy = [...list];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = int(0, i);
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    },
  };
}
