/** Heure de la ville, déduite de `time.now`. Pure : pour tous les modules, le rendu et l'interface. */
import { CLOCK } from '../../data';
import type { Clock } from '../types';

/** Heures de jour et de nuit dans une journée de 24 h. */
const DAY_HOURS = CLOCK.nightStartsAt - CLOCK.dayStartsAt;
const NIGHT_HOURS = 24 - DAY_HOURS;
const DAY_TIME = CLOCK.dayLength * CLOCK.dayShare;
const NIGHT_TIME = CLOCK.dayLength - DAY_TIME;

/** Secondes de jeu entre le début du jour (7 h) et `hour`. Le jour et la nuit ne s'écoulent pas à la même vitesse. */
function sinceDawn(hour: number): number {
  const h = (hour - CLOCK.dayStartsAt + 24) % 24;
  return h < DAY_HOURS ? (h / DAY_HOURS) * DAY_TIME : DAY_TIME + ((h - DAY_HOURS) / NIGHT_HOURS) * NIGHT_TIME;
}
/** Une partie commence à `startHour`, le jour 0. */
const OFFSET = sinceDawn(CLOCK.startHour);

export function clockOf(now: number): Clock {
  const t = (((now + OFFSET) % CLOCK.dayLength) + CLOCK.dayLength) % CLOCK.dayLength;
  const night = t >= DAY_TIME;
  const raw = CLOCK.dayStartsAt + (night ? DAY_HOURS + ((t - DAY_TIME) / NIGHT_TIME) * NIGHT_HOURS : (t / DAY_TIME) * DAY_HOURS);
  const hour = raw % 24;
  // Compté depuis minuit : la fin de nuit appartient déjà au jour suivant.
  const day = Math.floor((now + OFFSET) / CLOCK.dayLength) + (raw >= 24 ? 1 : 0);
  // Aube et soir : une rampe de `dawn` heures de chaque côté de la bascule.
  const ramp = (edge: number, sign: number) => {
    const d = ((hour - edge + 36) % 24) - 12;
    return Math.min(1, Math.max(0, 0.5 + (sign * d) / (2 * CLOCK.dawn)));
  };
  const light = hour > 1 && hour < 13 ? ramp(CLOCK.dayStartsAt, 1) : ramp(CLOCK.nightStartsAt, -1);
  return { day, hour, night, light };
}

/** V4. Prochain instant de `time.now` où il sera `hour` heure. `now` si c'est maintenant. Pour les horaires des habitants et des cibles. */
export function nextHour(now: number, hour: number): number {
  const t = (((now + OFFSET) % CLOCK.dayLength) + CLOCK.dayLength) % CLOCK.dayLength;
  return now + ((sinceDawn(hour) - t + CLOCK.dayLength) % CLOCK.dayLength);
}

/** Durée en secondes de jeu. */
export const days = (n: number): number => n * CLOCK.dayLength;
