/**
 * V4. Ciel, température, sol mouillé, abri. Propriétaire : dev-sauvegarde. Pur et sans tirage, sauf `stepClimate`, qui fait
 * seulement monter et sécher `city.weather.wet`. Pour `crime`, `npc`, `crowd`, le rendu, l'interface et le son.
 */
import { CITY } from '../../data';
import type { DayPhase, GameState, SimContext, Sky } from '../types';
import { clockOf } from './clock';
import { blendWeather, daylightOf, rainOf } from './rhythm';

const C = CITY.climate;
const between = (hour: number, [from, to]: readonly [number, number]) => (from <= to ? hour >= from && hour < to : hour >= from || hour < to);

export function dayPhase(now: number): DayPhase {
  const { hour } = clockOf(now), { aube, crepuscule } = C.phases;
  if (between(hour, aube)) return 'aube';
  if (between(hour, crepuscule)) return 'crepuscule';
  return hour >= aube[1] && hour < crepuscule[0] ? 'jour' : 'nuit';
}

/** En degrés : froid à `coldestAt`, chaud à `warmestAt`, corrigé par le temps qu'il fait. */
export function temperatureOf(state: GameState): number {
  const { hour } = clockOf(state.time.now), { night, day, coldestAt, warmestAt } = C.temperature;
  const up = (warmestAt - coldestAt + 24) % 24, since = (hour - coldestAt + 24) % 24;
  const t = since < up ? since / up : 1 - (since - up) / (24 - up);
  return night + (day - night) * (0.5 - Math.cos(Math.PI * t) / 2) + blendWeather(state, (id) => C.warmth[id]);
}
/** Vitesse à laquelle un corps se remarque à l'odeur : 1 au frais, `smell.max` au plus. Multiplie le temps qui passe. */
export function smellMult(state: GameState): number {
  const { warmAt, perDegree, max } = C.smell;
  return Math.min(max, 1 + Math.max(0, temperatureOf(state) - warmAt) * perDegree);
}
/** Part d'une trace de dehors que la pluie efface par seconde. 0 au sec. */
export function washRate(state: GameState): number {
  return C.wash * rainOf(state);
}
/** Il pleut assez pour s'abriter : porte, abribus, auvent. */
export function needsShelter(state: GameState): boolean {
  return rainOf(state) >= C.shelterAt;
}

/** Éclairage public et fenêtres : allumé la nuit, plus tôt sous un gros nuage. */
function lampsOf(state: GameState, hour: number): number {
  const [on, off] = C.lamps;
  return between(hour, [on, off]) || daylightOf(state) < 0.35 ? 1 : 0;
}

export function skyOf(state: GameState): Sky {
  const { now } = state.time, { hour } = clockOf(now), { wet } = state.city.weather;
  const up = hour >= 7 && hour < 19, arc = ((hour - (up ? 7 : 19) + 24) % 24) / 12;
  return {
    phase: dayPhase(now), light: daylightOf(state),
    // Se lève à l'est (+X), passe au sud (+Z), se couche à l'ouest.
    sun: { height: Math.sin(Math.PI * arc), heading: Math.PI * (0.5 - arc) },
    clouds: blendWeather(state, (id) => C.clouds[id]), rain: rainOf(state), mist: blendWeather(state, (id) => C.mist[id]),
    thunder: blendWeather(state, (id) => C.thunder[id]), wet, lamps: lampsOf(state, hour), temperature: temperatureOf(state),
  };
}

/** Un pas, après `stepWeather` : le sol se mouille et sèche, le moment du jour s'annonce. */
export function stepClimate(ctx: SimContext): void {
  const { state, dt } = ctx, { city, time } = state, rain = rainOf(state);
  city.weather.wet = Math.min(1, Math.max(0, city.weather.wet + (rain > 0.05 ? (rain * dt) / C.wetTime : -dt / C.dryTime)));
  const phase = dayPhase(time.now);
  if (city.memo.moment === phase) return;
  city.memo.moment = phase;
  ctx.emit({ type: 'day_phase', phase, day: clockOf(time.now).day });
}
