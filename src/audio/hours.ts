/**
 * Moments du jour à l'oreille (V4) : aube, midi, crépuscule, nuit. Chaque moment a un poids de 0 à 1 qui monte et descend en
 * glissant sur une demi-heure de jeu ou plus : deux moments voisins se croisent, il n'y a jamais de trou entre eux.
 */
import type { DistrictLook } from '../core/types';
import { LoopVoice, type Engine } from './engine';
import type { LoopId } from './sounds';

export const MOMENTS = ['aube', 'matin', 'midi', 'soir', 'nuit'] as const;
export type Moment = (typeof MOMENTS)[number];
export type Hours = Record<Moment, number>;

/** Heures : début et fin de la montée, début et fin de la descente. */
const SPANS: Record<Moment, readonly [number, number, number, number]> = {
  aube: [5, 6.2, 8, 9.2], matin: [7.6, 8.8, 11, 11.8], midi: [11.2, 12, 13.6, 14.6], soir: [17.4, 18.4, 20.2, 21.2], nuit: [20.2, 21.6, 4.6, 6],
};
const after = (hour: number, from: number) => (((hour - from) % 24) + 24) % 24;
export function hoursAt(hour: number): Hours {
  const weigh = ([a, b, c, d]: readonly [number, number, number, number]) => {
    const h = after(hour, a), up = after(b, a), hold = after(c, a), end = after(d, a);
    return h >= end ? 0 : h < up ? h / up : h <= hold ? 1 : (end - h) / (end - hold);
  };
  return Object.fromEntries(MOMENTS.map((m) => [m, weigh(SPANS[m])])) as Hours;
}
export const NO_HOURS: Hours = { aube: 0, matin: 0, midi: 0, soir: 0, nuit: 0 };

/** Ce que le temps qu'il fait laisse entendre, de 0 à 1. `tables` : les terrasses se vident sous la pluie. */
export interface Fauna { birds: number; insects: number; tables: number }

/** Une ambiance de quartier, ou la campagne. */
type Zone = DistrictLook | 'campagne';
interface Bed { loop: LoopId; moment: Moment; level: number; needs: keyof Fauna; cutoff: number; in: Record<Zone, number> }
const BEDS: readonly Bed[] = [
  { loop: 'aube', moment: 'aube', level: 0.5, needs: 'birds', cutoff: 14000, in: { banlieue: 1, port: 0.4, centre: 0.6, campagne: 1.2 } },
  { loop: 'midi', moment: 'midi', level: 0.52, needs: 'tables', cutoff: 9000, in: { banlieue: 0.6, port: 0.35, centre: 1, campagne: 0.1 } },
  { loop: 'martinets', moment: 'soir', level: 0.46, needs: 'birds', cutoff: 14000, in: { banlieue: 1, port: 0.6, centre: 0.8, campagne: 1 } },
  { loop: 'grillons', moment: 'nuit', level: 0.36, needs: 'insects', cutoff: 14000, in: { banlieue: 1, port: 0.3, centre: 0.12, campagne: 1.3 } },
];

export class DayBeds {
  private readonly voices: LoopVoice[];
  constructor(engine: Engine) {
    this.voices = BEDS.map((b) => new LoopVoice(engine, b.loop, engine.ambience, 0.8));
  }
  /** `districts` : part de chaque quartier, somme 1 au plus. */
  update(hours: Hours, fauna: Fauna, districts: Record<Zone, number>, indoor: boolean): void {
    BEDS.forEach((bed, i) => {
      const place = (Object.keys(bed.in) as Zone[]).reduce((sum, id) => sum + bed.in[id] * districts[id], 0);
      const level = bed.level * hours[bed.moment] * place * fauna[bed.needs];
      this.voices[i]!.set(level * (indoor ? 0.45 : 1), 0, indoor ? 1400 : bed.cutoff);
    });
  }
}
