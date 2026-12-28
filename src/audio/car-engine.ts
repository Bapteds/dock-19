/** Moteur d'une voiture : régime, rapports et caractère du modèle. Tout est compté en part de la vitesse maximale de sa fiche. */
import type { Vehicle, VehicleId } from '../core/types';
import { TRAFFIC, VEHICLES, type VehicleData } from '../data';
import { rand } from './dsp';
import { LoopVoice, type Engine } from './engine';
import type { LoopId } from './sounds';
import type { Space } from './space';

export const finite = (n: number | undefined, or = 0): number => (typeof n === 'number' && Number.isFinite(n) ? n : or);
export const clamp = (n: number, min: number, max: number): number => Math.max(min, Math.min(max, n));
export const specOf = (id: VehicleId): VehicleData => VEHICLES[id] ?? VEHICLES.voiture_a;

export interface Character {
  loop: LoopId;
  /** Vitesse de lecture au ralenti, et au moment de passer le rapport. */
  idle: number; top: number;
  /** Fin de chaque rapport, en part de la vitesse maximale. Le dernier la dépasse un peu : à fond, le moteur ne passe plus rien. */
  gears: readonly number[];
  /** Coupure pendant le passage, et temps pour monter dans les tours, en secondes. */
  shift: number; climb: number;
  level: number;
  /** Ouverture du timbre, 1 = berline. */
  bright: number;
  /** Part du niveau gardée au ralenti, pied levé. Absent : 1. */
  hush?: number;
  /** Crépite au lever de pied. */
  pops?: boolean;
}
const FOUR = [0.22, 0.42, 0.67, 1.05], FIVE = [0.2, 0.37, 0.57, 0.8, 1.05], SIX = [0.17, 0.31, 0.46, 0.63, 0.82, 1.05], TRUCK = [0.13, 0.27, 0.46, 0.71, 1.05];
const CHARACTERS: Record<VehicleId, Character> = {
  voiture_a: { loop: 'moteur', idle: 0.58, top: 1.35, gears: FOUR, shift: 0.2, climb: 0.16, level: 0.9, bright: 0.75 },
  voiture_c: { loop: 'moteur_compacte', idle: 0.62, top: 1.75, gears: FIVE, shift: 0.13, climb: 0.09, level: 0.85, bright: 1.25 },
  // Un taxi est un diesel : il claque au ralenti.
  taxi: { loop: 'moteur_fourgon', idle: 0.72, top: 1.5, gears: FOUR, shift: 0.2, climb: 0.16, level: 0.85, bright: 1 },
  voiture_luxe: { loop: 'moteur_luxe', idle: 0.45, top: 1.5, gears: FIVE, shift: 0.12, climb: 0.1, level: 1.05, bright: 1.15, pops: true },
  voiture_sport: { loop: 'moteur_sport', idle: 0.45, top: 1.7, gears: SIX, shift: 0.08, climb: 0.07, level: 1.1, bright: 1.5, pops: true },
  // Les quatre du Salon. Berline : on ne l'entend qu'en appuyant. Cabriolet : rond, il chante. 4 x 4 : gros couple, bas. Course : tout dans les tours.
  voiture_luxe_berline: { loop: 'moteur_feutre', idle: 0.42, top: 1.2, gears: SIX, shift: 0.16, climb: 0.15, level: 1, bright: 0.6, hush: 0.3 },
  voiture_luxe_cabriolet: { loop: 'moteur_rond', idle: 0.45, top: 1.55, gears: FIVE, shift: 0.1, climb: 0.08, level: 1.05, bright: 1.3, pops: true },
  voiture_luxe_4x4: { loop: 'moteur_gros', idle: 0.5, top: 1.2, gears: FIVE, shift: 0.2, climb: 0.18, level: 1.1, bright: 0.65 },
  voiture_luxe_course: { loop: 'moteur_course', idle: 0.42, top: 1.65, gears: SIX, shift: 0.05, climb: 0.045, level: 1.1, bright: 1.7, pops: true },
  voiture_tout_terrain: { loop: 'moteur_v8', idle: 0.5, top: 1.2, gears: FOUR, shift: 0.22, climb: 0.17, level: 1, bright: 0.8 },
  voiture_police: { loop: 'moteur_v8', idle: 0.6, top: 1.65, gears: FIVE, shift: 0.12, climb: 0.1, level: 1, bright: 1.2 },
  voiture_b: { loop: 'moteur_fourgon', idle: 0.55, top: 1.2, gears: FOUR, shift: 0.28, climb: 0.22, level: 0.95, bright: 0.8 },
  ambulance: { loop: 'moteur_fourgon', idle: 0.62, top: 1.4, gears: FIVE, shift: 0.22, climb: 0.18, level: 0.95, bright: 0.9 },
  fourgon_intervention: { loop: 'moteur_lourd', idle: 0.72, top: 1.5, gears: FIVE, shift: 0.25, climb: 0.2, level: 1, bright: 0.85 },
  camion: { loop: 'moteur_lourd', idle: 0.5, top: 1.12, gears: TRUCK, shift: 0.38, climb: 0.3, level: 1.1, bright: 0.7 },
  camion_pompiers: { loop: 'moteur_lourd', idle: 0.56, top: 1.3, gears: TRUCK, shift: 0.32, climb: 0.26, level: 1.15, bright: 0.8 },
  fourgon_blinde: { loop: 'moteur_lourd', idle: 0.62, top: 1.25, gears: FOUR, shift: 0.34, climb: 0.28, level: 1.05, bright: 0.65 },
  depanneuse: { loop: 'moteur_lourd', idle: 0.66, top: 1.38, gears: FOUR, shift: 0.3, climb: 0.24, level: 1, bright: 0.8 },
  bus: { loop: 'moteur_bus', idle: 0.6, top: 1.35, gears: [0.27, 0.58, 1.05], shift: 0.3, climb: 0.34, level: 1.1, bright: 0.65 },
};
export const characterOf = (id: VehicleId): Character => CHARACTERS[id] ?? CHARACTERS.voiture_a;

const REACH = 9;
/** Pied levé, le moteur débraie presque : part du régime gardée. */
const COASTING = 0.4;

export class EngineVoice {
  readonly loop: LoopVoice;
  vehicleId: number | null = null;
  /** Quand la voix a été rendue : trois dixièmes plus tard, il n'en reste rien. */
  freeSince = -Infinity;
  private gear = 0;
  private revs = 0;
  private throttle = 0.3;
  private speed = 0;
  private cut = 0;
  /** Ralentissement lissé, m/s². Négatif quand la voiture accélère. */
  slowing = 0;
  /** Vrai à l'image où le pied se lève dans les tours. */
  lifted = false;
  level = 0;
  pan = 0;
  cutoff = 1000;
  rate = 1;

  constructor(private readonly engine: Engine) {
    this.loop = new LoopVoice(engine, 'moteur', engine.ambience);
  }
  take(v: Vehicle, pan: number): void {
    this.vehicleId = v.id;
    this.speed = Math.abs(finite(v.speed));
    this.gear = this.revs = this.cut = this.slowing = 0;
    this.throttle = 0.3;
    this.loop.use(characterOf(v.model).loop, pan, 1000);
  }
  release(): void {
    if (this.vehicleId !== null) this.freeSince = this.engine.ctx.currentTime;
    this.vehicleId = null;
    this.level = 0;
    this.loop.set(0, this.pan, this.cutoff, this.rate);
  }
  get gone(): boolean {
    return this.vehicleId === null && (this.loop.idle || this.engine.ctx.currentTime - this.freeSince > 0.3);
  }

  /** Calcule le son sans l'appliquer : le niveau est encore à partager entre toutes les voix. `mine` : la voiture où se trouve le joueur. */
  follow(v: Vehicle, dt: number, space: Space, mine: Vehicle | null): void {
    const c = characterOf(v.model), spec = specOf(v.model), own = mine === v;
    const signed = finite(v.speed), speed = Math.abs(signed), max = Math.max(1, finite(spec.maxSpeed, 15));
    const before = this.speed;
    this.speed += (speed - this.speed) * (1 - Math.exp(-dt / 0.12));
    if (dt > 0) this.slowing += ((before - this.speed) / dt - this.slowing) * (1 - Math.exp(-dt / 0.06));

    // Au clavier, le pied est connu. Sur les voies ou au clic, il se déduit de l'allure.
    const pedal = finite(v.input?.throttle), byHand = own && v.mode === 'conduit' && !v.goal;
    const backwards = signed < -0.2 || (byHand && pedal < 0 && signed < 0.3);
    let gas: number;
    if (byHand) gas = clamp(backwards ? -pedal : pedal, 0, 1);
    else gas = v.braking ? 0 : clamp(0.34 - (this.slowing / Math.max(0.5, finite(spec.civil?.acceleration, 4))) * 0.7, 0, 1);

    const limit = (gear: number) => c.gears[gear]! * max, last = c.gears.length - 1, was = this.gear;
    if (backwards) this.gear = 0;
    else {
      while (this.gear < last && this.speed > limit(this.gear) * (gas > 0.15 ? 1 : 1.2)) this.gear++;
      // Rétrograde plus bas qu'il n'est monté, sauf pied au plancher : la relance s'entend.
      while (this.gear > 0 && this.speed < limit(this.gear - 1) * (gas > 0.8 ? 0.88 : 0.72)) this.gear--;
    }
    if (this.gear > was && gas > 0.15) this.cut = c.shift;
    this.cut = Math.max(0, this.cut - dt);

    const wanted = this.cut > 0 ? 0.08 : gas;
    this.lifted = own && gas < 0.05 && this.throttle > 0.6 && this.revs > c.idle + (c.top - c.idle) * 0.6;
    this.throttle += (wanted - this.throttle) * (1 - Math.exp(-dt / (this.cut > 0 ? 0.03 : wanted > this.throttle ? 0.07 : 0.14)));
    if (this.lifted) this.throttle = Math.min(this.throttle, 0.55);
    const load = clamp(this.speed / (backwards ? Math.max(2, finite(spec.reverseSpeed, 4)) * 1.3 : limit(this.gear)), 0, 1.05);
    const range = c.top - c.idle, loose = clamp(finite(v.hold), 0, 1);
    // Au départ, l'embrayage patine : le moteur monte avant la voiture. Roues arrière lâchées, il s'emballe.
    const pulling = Math.max(load, 0.34 * gas) + 0.2 * loose * gas;
    const revs = c.idle + range * Math.min(1.08, pulling * (COASTING + (1 - COASTING) * (this.cut > 0 ? 1 : this.throttle)));
    this.revs = this.revs === 0 ? revs : this.revs + (revs - this.revs) * (1 - Math.exp(-dt / (revs > this.revs ? c.climb : c.climb * 1.7)));

    const place = own ? space.aboard(v.pos) : space.place(v.pos, REACH, false);
    const turning = clamp((this.revs - c.idle) / range, 0, 1);
    this.pan = place.pan;
    this.level = 0.5 * c.level * place.gain * (0.34 + 0.66 * this.throttle) * (0.6 + 0.4 * turning);
    if (c.hush !== undefined) this.level *= c.hush + (1 - c.hush) * Math.min(1, Math.max(this.throttle * 1.2, turning * 1.5));
    this.cutoff = Math.min(place.cutoff, (850 + 2900 * this.throttle + 2000 * turning) * c.bright);
    // Un rien d'écart entre deux voitures du même modèle, trop peu pour en changer le caractère.
    this.rate = this.revs * (1 + ((v.id * 7) % 9 - 4) * 0.006);
    if (!own) this.rate *= space.doppler(v.pos, finite(v.heading), signed) * (mine ? space.doppler(v.pos, finite(mine.heading), -finite(mine.speed)) : 1);
    // Une voiture abîmée tousse.
    if (v.hp < spec.hp * TRAFFIC.damage.smokeAt) {
      this.rate *= rand(0.94, 1.04);
      if (Math.random() < 0.12) this.level *= 0.35;
    }
  }
}
