/**
 * Météo, événements de rue, guerre des gangs. Propriétaire : dev-sauvegarde. Vide pour l'instant.
 * Seul module à écrire dans `state.city`. Contrat complet : docs/ARCHITECTURE.md, « Vie de la ville ».
 */
import { CITY } from '../../data';
import type { CityCommand, CityState, GameState, RejectReason, SimContext } from '../types';

/** `now` : heure de la partie, pour qu'une ancienne sauvegarde ne reçoive pas tout en retard d'un coup. */
export function newCity(now: number): CityState {
  return {
    weather: { current: 'pluie', next: 'pluie', changesAt: now + CITY.weather.duration[1] },
    events: [], nextEventAt: now + CITY.events.firstDelay, clash: null, nextClashAt: now + CITY.clash.interval[1], memo: {},
  };
}

/** Un pas, après `world` et avant `economy`. */
export function stepCity(_ctx: SimContext): void {}

/** Effet du temps qu'il fait, mélangé pendant une transition. 1 = pluie normale, et toujours 1 en mission du menu. Pour `ai`, `combat`, `traffic`, `crowd`. */
export function weatherMult(state: GameState, key: 'sightMult' | 'noiseMult' | 'gripMult' | 'walkersMult'): number {
  if (state.mission && !state.mission.sortie) return 1;
  const { current, next, changesAt } = state.city.weather;
  const from = CITY.weather.types[current][key];
  const t = (state.time.now - changesAt) / CITY.weather.transition;
  return t <= 0 ? from : from + (CITY.weather.types[next][key] - from) * Math.min(1, t);
}

export function checkCityCommand(state: GameState, command: CityCommand): RejectReason | null {
  return state.city.events.some((e) => e.id === command.eventId) ? 'pas_encore_disponible' : 'introuvable';
}
export function applyCityCommand(ctx: SimContext, command: CityCommand): RejectReason | null {
  return checkCityCommand(ctx.state, command);
}
