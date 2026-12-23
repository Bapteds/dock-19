/**
 * Rythme de la ville : combien de monde et de voitures selon l'heure, pluie et lumière du moment.
 * Tout est pur, sans tirage, continu dans le temps. Pour `crowd`, `traffic`, `world`, `npc` et le rendu.
 */
import { CITY } from '../../data';
import type { GameState, WeatherId } from '../types';
import { clockOf } from './clock';

/** [heure, part du plein]. Entre deux heures : ligne droite. La dernière rejoint la première, le lendemain. */
type Curve = readonly (readonly [hour: number, share: number])[];
/** 1 = le nombre de la V2 (`DISTRICTS[].walkers`), atteint en journée. La ville ne se vide jamais. */
const CROWD_HOURS: Curve = [[3, 0.35], [5, 0.4], [7.5, 0.85], [9, 1], [19, 1], [22, 0.8], [0.5, 0.55]];
/** 1 = le nombre de la V2 (`DISTRICTS[].traffic`), atteint aux heures de pointe. */
const TRAFFIC_HOURS: Curve = [[3, 0.35], [5, 0.45], [7.5, 1], [9.5, 0.9], [16, 0.9], [18, 1], [20, 0.85], [23, 0.6], [1, 0.45]];
/** 0 : sec. 1 : averse. */
const RAIN: Record<WeatherId, number> = { pluie: 0.6, averse: 1, brume: 0.15, accalmie: 0 };
/** Part de la lumière du jour qui traverse les nuages. Le ciel n'est jamais dégagé. */
const SKY: Record<WeatherId, number> = { pluie: 0.75, averse: 0.6, brume: 0.7, accalmie: 0.9 };
/** Le jour, il pleut plus souvent et la brume est rare. Multiplie `CITY.weather.types[].weight`. */
const DAY_WEIGHTS: Record<WeatherId, number> = { pluie: 1.4, averse: 1.4, brume: 0.35, accalmie: 0.7 };

function read(curve: Curve, hour: number): number {
  // Heures écoulées depuis chaque repère : le plus récent est celui qui précède.
  let at = 0;
  const since = (i: number) => (hour - curve[i][0] + 24) % 24;
  for (let i = 1; i < curve.length; i++) if (since(i) < since(at)) at = i;
  const [from, a] = curve[at], [to, b] = curve[(at + 1) % curve.length];
  return a + (b - a) * (since(at) / ((to - from + 24) % 24));
}

/** Le personnage est en ville. Sinon l'heure ne change rien : balades et missions de la V2 gardent leurs chiffres. */
const lived = (state: GameState): boolean => state.mission?.sortie?.player === true;

/** Part des passants voulus à cette heure, 0 à 1. Se multiplie avec `weatherMult(state, 'walkersMult')`. 1 hors sortie du personnage. */
export function crowdDensity(state: GameState): number {
  return lived(state) ? read(CROWD_HOURS, clockOf(state.time.now).hour) : 1;
}
/** Part des voitures voulues à cette heure, 0 à 1. 1 hors sortie du personnage. */
export function trafficDensity(state: GameState): number {
  return lived(state) ? read(TRAFFIC_HOURS, clockOf(state.time.now).hour) : 1;
}

/** Valeur du temps qu'il fait, mélangée pendant un passage. */
export function blendWeather(state: GameState, values: (id: WeatherId) => number): number {
  const { current, next, changesAt } = state.city.weather;
  const from = values(current);
  const t = (state.time.now - changesAt) / CITY.weather.transition;
  return t <= 0 ? from : from + (values(next) - from) * Math.min(1, t);
}
/** Force de la pluie, 0 (sec) à 1 (averse). Couvre le bruit d'un cambriolage. */
export function rainOf(state: GameState): number {
  return blendWeather(state, (id) => RAIN[id]);
}
/** Lumière du ciel sous les nuages, 0 en pleine nuit, 0,9 au plus. `clockOf().light` sans la météo. */
export function daylightOf(state: GameState): number {
  return clockOf(state.time.now).light * blendWeather(state, (id) => SKY[id]);
}

/** Chances du temps suivant à cette heure. Une balade de la V2 garde les siennes. */
export function weatherWeight(state: GameState, id: WeatherId): number {
  const day = !clockOf(state.time.now).night && state.mission?.sortie?.player !== false;
  return CITY.weather.types[id].weight * (day ? DAY_WEIGHTS[id] : 1);
}
