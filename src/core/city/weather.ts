/** Météo : un temps stable, puis un passage de `CITY.weather.transition` secondes vers le suivant. */
import { CITY } from '../../data';
import { WEATHER_IDS, type GameState, type SimContext, type WeatherId } from '../types';

/** Hors transition, `next` vaut `current` : le temps suivant n'est tiré qu'au début du passage. */
export function stepWeather(ctx: SimContext): void {
  const { state, rng } = ctx;
  const { weather } = state.city;
  const { now } = state.time;
  if (now < weather.changesAt) return;
  if (weather.next === weather.current) {
    const weights = Object.fromEntries(
      WEATHER_IDS.filter((id) => id !== weather.current).map((id) => [id, CITY.weather.types[id].weight]),
    ) as Record<WeatherId, number>;
    weather.next = rng.weighted(weights);
    ctx.emit({ type: 'weather_changed', from: weather.current, to: weather.next });
  }
  if (now < weather.changesAt + CITY.weather.transition) return;
  weather.current = weather.next;
  weather.changesAt = now + rng.range(...CITY.weather.duration);
}

/** Effet du temps qu'il fait, mélangé pendant une transition. 1 = pluie normale, et toujours 1 en mission du menu. Pour `ai`, `combat`, `traffic`, `crowd`. */
export function weatherMult(state: GameState, key: 'sightMult' | 'noiseMult' | 'gripMult' | 'walkersMult'): number {
  if (state.mission && !state.mission.sortie) return 1;
  const { current, next, changesAt } = state.city.weather;
  const from = CITY.weather.types[current][key];
  const t = (state.time.now - changesAt) / CITY.weather.transition;
  return t <= 0 ? from : from + (CITY.weather.types[next][key] - from) * Math.min(1, t);
}
