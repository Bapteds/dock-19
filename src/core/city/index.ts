/**
 * Météo, événements de rue, guerre des gangs. Propriétaire : dev-sauvegarde.
 * Seul module à écrire dans `state.city`. Contrat complet : docs/ARCHITECTURE.md, « Vie de la ville ».
 */
import { CITY } from '../../data';
import type { CityCommand, CityState, GameState, RejectReason, SimContext } from '../types';
import { V4_OPEN, civicOf } from '../query';
import { leaveClash, stepClash } from './clash';
import { PERIOD, RETRY, stepDismissed, townMission } from './common';
import { applyAnswer, checkAnswer, leaveEvents, stepEvents, sweepEvents } from './events';
import { stepClimate } from './climate';
import { stepNews } from './news';
import { stepWeather } from './weather';

export { weatherMult } from './weather';
/** V3. Heure, nuit et lumière. */
export { clockOf, days, nextHour } from './clock';
/** V3. Foule et circulation selon l'heure, pluie et lumière du moment. */
export { crowdDensity, daylightOf, rainOf, trafficDensity } from './rhythm';
/** V4. Ciel, température, sol, abri. `skyOf` : tout d'un coup, pour le rendu, l'interface et le son. */
export { dayPhase, needsShelter, skyOf, smellMult, temperatureOf, washRate } from './climate';
/** V4. Journal et radio. */
export { publishNews } from './news';

/** `now` : heure de la partie, pour qu'une ancienne sauvegarde ne reçoive pas tout en retard d'un coup. */
export function newCity(now: number): CityState {
  return {
    weather: { current: 'pluie', next: 'pluie', changesAt: now + CITY.weather.duration[1], wet: 1 },
    events: [], nextEventAt: now + CITY.events.firstDelay, clash: null, nextClashAt: now + CITY.clash.interval[1], news: [], memo: {},
  };
}

/** Mission du menu : le temps de la ville s'arrête, sans un seul tirage. Le combat se joue comme en V1. */
function freeze(city: CityState, dt: number): void {
  city.weather.changesAt += dt;
  freezeStreets(city, dt);
}
/** V4. Dans un lieu public aussi : ni événement ni guerre de gangs, tout reprend à la sortie avec le même délai. Le temps qu'il fait continue. */
function freezeStreets(city: CityState, dt: number): void {
  city.nextEventAt += dt;
  city.nextClashAt += dt;
  if (city.clash) {
    city.clash.startedAt += dt;
    city.clash.endsAt += dt;
  }
}

/** Un pas, après `world` (V4 : et `contracts`), avant `property` et `economy`. */
export function stepCity(ctx: SimContext): void {
  stepTown(ctx);
  const { mission } = ctx.state;
  // En dernier : le journal lit les événements de tout le pas, ceux de la ville compris.
  if (V4_OPEN) stepNews(ctx, mission !== null && !mission.sortie);
}
function stepTown(ctx: SimContext): void {
  const { state } = ctx;
  const { city, time } = state;
  sweepEvents(state);
  const mission = townMission(state);
  if (city.memo.sortie !== undefined && city.memo.sortie !== mission?.id) {
    leaveEvents(ctx);
    leaveClash(state);
    delete city.memo.partants;
    delete city.memo.sortie;
  }
  if (state.mission && !state.mission.sortie) {
    freeze(city, ctx.dt);
    return;
  }
  stepWeather(ctx);
  if (V4_OPEN) stepClimate(ctx);
  if (mission && city.memo.sortie === undefined) {
    city.memo.sortie = mission.id;
    // Rien ne tombe sur l'équipe au moment où elle passe la porte.
    city.nextEventAt = Math.max(city.nextEventAt, time.now + RETRY);
  }
  if (civicOf(state) !== null) {
    freezeStreets(city, ctx.dt);
    return;
  }
  // Le délai entre deux événements se compte en balade : ni à la planque, ni pendant une action.
  if (mission?.kind !== 'sortie') city.nextEventAt += ctx.dt;
  if (time.tick % PERIOD) return;
  if (mission) {
    stepEvents(ctx, mission);
    stepDismissed(ctx, mission);
  }
  stepClash(ctx);
}

export function checkCityCommand(state: GameState, command: CityCommand): RejectReason | null {
  return checkAnswer(state, command);
}
export function applyCityCommand(ctx: SimContext, command: CityCommand): RejectReason | null {
  return applyAnswer(ctx, command);
}
