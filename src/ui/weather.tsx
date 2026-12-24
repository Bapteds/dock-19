/** Le jour, l'heure, le temps qu'il fait et la température, sur une ligne. */
import { clockOf, temperatureOf } from '../core/city';
import { V4_OPEN } from '../core/query';
import type { GameState, WeatherId } from '../core/types';
import { CITY } from '../data';
import { Icon, type IconId } from './icons';
import { useGame } from './store';
import { hourOf } from './text-v4';

const SKIES: Record<WeatherId, IconId> = { pluie: 'meteo', averse: 'meteo', brume: 'brume', accalmie: 'nuage', degage: 'soleil', nuages: 'nuage', orage: 'orage' };
const skyKey = (s: GameState): string => {
  if (!V4_OPEN) return '';
  const { night, day } = clockOf(s.time.now);
  return `${s.city.weather.current}|${Math.round(temperatureOf(s))}|${night}|${day}`;
};
export function Sky() {
  const s = useGame(skyKey);
  if (!V4_OPEN) return null;
  const { current } = s.city.weather, { name } = CITY.weather.types[current], degrees = Math.round(temperatureOf(s));
  return (
    <span class="ciel" title={name}>
      <Icon id={current === 'degage' && clockOf(s.time.now).night ? 'lune' : SKIES[current]} /><span class="chiffre">{degrees}°</span><span class="sr"> {name}</span>
    </span>
  );
}
export function Day() {
  const s = useGame((x) => (V4_OPEN ? clockOf(x.time.now).day : 0));
  return V4_OPEN ? <small class="jour">Jour {clockOf(s.time.now).day + 1}</small> : null;
}
/** Hors du personnage : à la planque, et quand on donne des ordres. En ville, `Watch` porte déjà l'heure. */
export function DayLine() {
  const s = useGame((x) => (V4_OPEN ? hourOf(clockOf(x.time.now).hour) : ''));
  if (!V4_OPEN) return null;
  return <p class="montre-ligne jour-ligne"><Day /><b class="chiffre">{hourOf(clockOf(s.time.now).hour)}</b><Sky /></p>;
}
