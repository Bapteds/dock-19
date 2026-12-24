/**
 * V4. Ciel, température, sol mouillé, abri. Propriétaire : dev-sauvegarde. Pur et sans tirage, sauf `stepClimate`, qui fait
 * seulement monter et sécher `city.weather.wet`. Pour `crime`, `npc`, `crowd`, le rendu, l'interface et le son.
 */
import { CITY } from '../../data';
import city from '../../data/city.json';
import { clamp } from '../query';
import type { DayPhase, GameState, SimContext, Sky, WeatherId } from '../types';
import { clockOf } from './clock';
import { blendWeather, daylightOf, rainOf, read, type Curve } from './rhythm';

const C = CITY.climate;
/** Clés ajoutées pendant la vague 3 : lues ici seulement, leur sens est à côté de chaque usage. */
const { hours, next: NEXT, spell, drying: DRYING, soak: SOAK, washFrom, lampsRamp, lampsUnder } = city.climate;
/** Fois plus de chances à cette heure. Absent : pareil toute la journée. */
const HOURS = hours as unknown as Partial<Record<WeatherId, Curve>>;
const SPELL = spell as Record<WeatherId, number[]> as Record<WeatherId, [number, number]>;
const between = (hour: number, [from, to]: readonly [number, number]) => (from <= to ? hour >= from && hour < to : hour >= from || hour < to);

export function dayPhase(now: number): DayPhase {
  const { hour } = clockOf(now), { aube, crepuscule } = C.phases;
  if (between(hour, aube)) return 'aube';
  if (between(hour, crepuscule)) return 'crepuscule';
  return hour >= aube[1] && hour < crepuscule[0] ? 'jour' : 'nuit';
}

/** Chances de passer de ce temps à cet autre, à cette heure : brume à l'aube, orage en fin de journée, jamais sorti d'un ciel bleu. */
export function nextWeight(state: GameState, from: WeatherId, to: WeatherId): number {
  const curve = HOURS[to], follows: Partial<Record<WeatherId, number>> = NEXT[from];
  return CITY.weather.types[to].weight * (follows[to] ?? 1) * (curve ? read(curve, clockOf(state.time.now).hour) : 1);
}
/** Durée de ce temps, en secondes. Une averse et un orage passent vite. */
export const spellOf = (id: WeatherId): [number, number] => SPELL[id];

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
/** Part d'une trace de dehors que la pluie efface par seconde. 0 au sec et dans la brume (`washFrom`), le plus vite sous l'averse. */
export function washRate(state: GameState): number {
  return C.wash * clamp((rainOf(state) - washFrom) / (1 - washFrom), 0, 1);
}
/** Il pleut assez pour s'abriter : porte, abribus, auvent. */
export function needsShelter(state: GameState): boolean {
  return rainOf(state) >= C.shelterAt;
}

/**
 * Éclairage public, enseignes et fenêtres. S'allume et s'éteint peu à peu en `lampsRamp` heure, à partir des heures de `lamps`.
 * De jour, un ciel d'orage les rallume : `lampsUnder` = lumière où tout est allumé, puis où tout est éteint.
 */
function lampsOf(state: GameState, hour: number): number {
  const [on, off] = C.lamps, [dark, clear] = lampsUnder;
  const byHour = between(hour, [on, off]) ? Math.min(1, ((hour - on + 24) % 24) / lampsRamp, ((off - hour + 24) % 24) / lampsRamp) : 0;
  return Math.max(byHour, clamp((clear - daylightOf(state)) / (clear - dark), 0, 1));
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

/** Fois `1 / dryTime` : le soleil et la chaleur sèchent vite, la nuit et la brume presque pas. */
function dryingOf(state: GameState): number {
  const { base, sun, perDegree, from, mist } = DRYING;
  return (base + sun * daylightOf(state) + perDegree * Math.max(0, temperatureOf(state) - from))
    * (1 - mist * blendWeather(state, (id) => C.mist[id]));
}
/** Un pas, après `stepWeather` : le sol se mouille et sèche, le moment du jour s'annonce. */
export function stepClimate(ctx: SimContext): void {
  const { state, dt } = ctx, { city, time } = state, rain = rainOf(state), { wet } = city.weather;
  // La brume humidifie sans tremper : elle ne dépasse pas `rain × soak`.
  const cap = Math.min(1, rain * SOAK);
  city.weather.wet = wet < cap ? Math.min(cap, wet + (rain * dt) / C.wetTime) : Math.max(cap, wet - (dt * dryingOf(state)) / C.dryTime);
  const phase = dayPhase(time.now);
  if (city.memo.moment === phase) return;
  city.memo.moment = phase;
  ctx.emit({ type: 'day_phase', phase, day: clockOf(time.now).day });
}
