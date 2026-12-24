/** Météo : un temps stable, puis un passage de `CITY.weather.transition` secondes vers le suivant. */
import { CITY } from '../../data';
import { WEATHER_IDS, type GameState, type SimContext, type WeatherId } from '../types';
import { V4_OPEN } from '../query';
import { nextWeight, spellOf } from './climate';
import { blendWeather, weatherWeight } from './rhythm';

/** Ciel dégagé, nuages et orage attendent l'ouverture de la V4. */
const V3_WEATHER = WEATHER_IDS.slice(0, 4);

/** Hors transition, `next` vaut `current` : le temps suivant n'est tiré qu'au début du passage. */
export function stepWeather(ctx: SimContext): void {
  const { state, rng } = ctx;
  const { weather } = state.city;
  const { now } = state.time;
  if (now < weather.changesAt) return;
  if (weather.next === weather.current) {
    const weights = Object.fromEntries(
      (V4_OPEN ? WEATHER_IDS : V3_WEATHER).filter((id) => id !== weather.current).map((id) => [id, V4_OPEN ? nextWeight(state, weather.current, id) : weatherWeight(state, id)]),
    ) as Record<WeatherId, number>;
    weather.next = rng.weighted(weights);
    ctx.emit({ type: 'weather_changed', from: weather.current, to: weather.next });
  }
  if (now < weather.changesAt + CITY.weather.transition) return;
  weather.current = weather.next;
  weather.changesAt = now + rng.range(...(V4_OPEN ? spellOf(weather.current) : CITY.weather.duration));
}

/** Effet du temps qu'il fait, mélangé pendant une transition. 1 = pluie normale, et toujours 1 en mission du menu. Pour `ai`, `combat`, `traffic`, `crowd`. */
export function weatherMult(state: GameState, key: 'sightMult' | 'noiseMult' | 'gripMult' | 'walkersMult'): number {
  if (state.mission && !state.mission.sortie) return 1;
  return blendWeather(state, (id) => CITY.weather.types[id][key]);
}
