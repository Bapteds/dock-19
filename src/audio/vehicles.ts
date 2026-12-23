/** Moteurs, pneus et sirènes des véhicules proches, et leurs bruits ponctuels. */
import type { GameEvent, GameState, Vec2, Vehicle, VehicleId, WeatherId } from '../core/types';
import { vehicleById } from '../core/query';
import { TRAFFIC, VEHICLES } from '../data';
import { rand } from './dsp';
import { LoopVoice, Quota, type Engine, type PlayOptions } from './engine';
import type { LoopId, SoundId } from './sounds';
import type { Space } from './space';

/** Moteurs entendus à la fois ; les deux voix en plus laissent finir le fondu de ceux qui s'éloignent. */
const HEARD = 6;
const SLOTS = 8;
const ENGINE_RANGE = 55;
const ENGINE_REACH = 9;
const TYRE_RANGE = 45;
/** Six moteurs ensemble ne dépassent pas ce niveau : une avenue pleine reste un fond. */
const ENGINE_CAP = 0.24;
const EVENT_RANGE = 70;

const HEAVY: readonly VehicleId[] = ['camion', 'bus', 'fourgon_blinde', 'fourgon_intervention'];
const isHeavy = (id: VehicleId) => HEAVY.includes(id);
const engineOf = (id: VehicleId): LoopId => (isHeavy(id) ? 'moteur_lourd' : id === 'voiture_luxe' ? 'moteur_luxe' : 'moteur');
/** Vitesse où l'on passe le rapport suivant, en m/s. */
const GEARS = { light: [4.5, 8.5, 13.5, 24], heavy: [2.5, 5, 8.5, 16] };
/** Part de l'eau sous les pneus. */
const WET: Record<WeatherId, number> = { pluie: 1, averse: 1.35, brume: 0.75, accalmie: 0.6, degage: 0, nuages: 0.1, orage: 1.35 };

const running = (v: Vehicle) => v.mode === 'circule' || v.mode === 'fuite' || v.mode === 'conduit';

class EngineVoice {
  readonly loop: LoopVoice;
  vehicleId: number | null = null;
  private gear = 0;
  private revs = 0.6;
  private throttle = 0.3;
  private speed = 0;
  level = 0;
  pan = 0;
  cutoff = 1000;
  rate = 1;

  constructor(engine: Engine) {
    this.loop = new LoopVoice(engine, 'moteur', engine.ambience);
  }
  take(v: Vehicle, pan: number): void {
    this.vehicleId = v.id;
    this.speed = Math.abs(v.speed);
    this.gear = 0;
    this.throttle = 0.3;
    this.revs = 0;
    this.loop.use(engineOf(v.model), pan, 1000);
  }
  release(): void {
    this.vehicleId = null;
    this.level = 0;
    this.loop.set(0, this.pan, this.cutoff, this.rate);
  }

  /** Calcule le son sans l'appliquer : le niveau est encore à partager entre toutes les voix. */
  follow(v: Vehicle, dt: number, space: Space): void {
    const speed = Math.abs(v.speed);
    const gears = isHeavy(v.model) ? GEARS.heavy : GEARS.light;
    const smooth = this.speed + (speed - this.speed) * (1 - Math.exp(-dt / 0.12));
    const push = dt > 0 ? (smooth - this.speed) / dt / VEHICLES[v.model].acceleration : 0;
    this.speed = smooth;
    while (this.gear < gears.length - 1 && smooth > gears[this.gear]!) this.gear++;
    // Rétrograde plus bas qu'il n'est monté : pas d'hésitation au seuil.
    while (this.gear > 0 && smooth < gears[this.gear - 1]! * 0.75) this.gear--;
    const load = Math.min(1, smooth / gears[this.gear]!);
    const revs = 0.6 + load * (v.model === 'voiture_luxe' ? 1.15 : 0.95);
    this.revs = this.revs === 0 ? revs : this.revs + (revs - this.revs) * (1 - Math.exp(-dt / 0.16));
    const wanted = v.braking ? 0 : Math.max(0, Math.min(1, 0.3 + push * 0.7));
    this.throttle += (wanted - this.throttle) * (1 - Math.exp(-dt / 0.2));

    const place = space.place(v.pos, ENGINE_REACH, false);
    this.pan = place.pan;
    this.level = 0.5 * place.gain * (0.45 + 0.55 * this.throttle) * (0.6 + 0.4 * load) * (v.role === 'equipe' ? 1.5 : 1);
    this.cutoff = Math.min(place.cutoff, 1100 + 2600 * this.throttle + 1700 * load);
    // Chaque voiture a son timbre ; une voiture abîmée tousse.
    this.rate = this.revs * (1 + ((v.id * 7) % 9 - 4) * 0.018) * space.doppler(v.pos, v.heading, v.speed);
    if (v.hp < VEHICLES[v.model].hp * TRAFFIC.damage.smokeAt) {
      this.rate *= rand(0.94, 1.04);
      if (Math.random() < 0.12) this.level *= 0.35;
    }
  }
}

export class VehicleSounds {
  /** Sirènes portées par de vraies voitures : les sirènes de scène se taisent. */
  sirens = 0;
  /** 0 à 1 : circulation alentour, pour la rumeur de la ville. */
  density = 0;
  private readonly voices: EngineVoice[] = [];
  private readonly tyres: LoopVoice;
  private readonly sirenVoices: { loop: LoopVoice; vehicleId: number | null }[];
  private readonly horns = new Quota(2, 0.55);
  private readonly skids = new Quota(2, 1);
  private readonly crashes = new Quota(3, 1.5);

  constructor(private readonly engine: Engine, private readonly space: Space) {
    for (let i = 0; i < SLOTS; i++) this.voices.push(new EngineVoice(engine));
    this.tyres = new LoopVoice(engine, 'pneus', engine.ambience, 0.15);
    this.sirenVoices = (['sirene_a', 'sirene_b'] as const).map((id) => ({ loop: new LoopVoice(engine, id, engine.world), vehicleId: null }));
  }

  /** `state` null : pause, planque ou bilan, tout s'éteint en douceur. */
  update(dt: number, state: GameState | null): void {
    const vehicles = state?.traffic.vehicles ?? [];
    this.updateEngines(dt, vehicles);
    this.updateTyres(vehicles, state ? WET[state.city.weather.current] : 0);
    this.updateSirens(vehicles);
    const around = vehicles.reduce((n, v) => n + (running(v) ? 1 : 0), 0);
    this.density += (Math.min(1, around / 25) - this.density) * (1 - Math.exp(-dt / 2));
  }

  private updateEngines(dt: number, vehicles: readonly Vehicle[]): void {
    const near: { v: Vehicle; score: number }[] = [];
    for (const v of vehicles) {
      if (!running(v)) continue;
      const d = this.space.distance(v.pos);
      if (d > ENGINE_RANGE) continue;
      const held = this.voices.some((x) => x.vehicleId === v.id);
      // Notre voiture passe devant ; une voix déjà prise ne se cède pas pour un mètre.
      near.push({ v, score: (d - (held ? 4 : 0)) * (v.role === 'equipe' ? 0.2 : 1) });
    }
    near.sort((a, b) => a.score - b.score);
    const chosen = near.slice(0, HEARD).map((n) => n.v);
    for (const voice of this.voices) {
      if (voice.vehicleId === null) voice.release();
      else if (!chosen.some((v) => v.id === voice.vehicleId)) voice.release();
    }
    let power = 0;
    const active: EngineVoice[] = [];
    for (const v of chosen) {
      let voice = this.voices.find((x) => x.vehicleId === v.id);
      if (!voice) {
        voice = this.voices.find((x) => x.vehicleId === null && x.loop.idle);
        if (!voice) continue;
        voice.take(v, this.space.pan(v.pos));
      }
      voice.follow(v, dt, this.space);
      // Fondu au bord de la portée.
      voice.level *= Math.min(1, (ENGINE_RANGE - this.space.distance(v.pos)) / 12);
      power += voice.level ** 2;
      active.push(voice);
    }
    const share = Math.min(1, ENGINE_CAP / Math.sqrt(power + 1e-9));
    for (const voice of active) voice.loop.set(Math.max(0.001, voice.level * share), voice.pan, voice.cutoff, voice.rate);
  }

  /** Une seule voix pour tous les pneus : leur somme est un souffle, placé là où ça roule le plus. */
  private updateTyres(vehicles: readonly Vehicle[], wet: number): void {
    let power = 0, pan = 0, nearest = TYRE_RANGE;
    for (const v of vehicles) {
      const speed = Math.abs(v.speed);
      const d = this.space.distance(v.pos);
      if (speed < 1 || d > TYRE_RANGE || v.mode === 'epave') continue;
      const p = (this.space.place(v.pos, 7, false).gain * Math.min(1.4, speed / 11) ** 1.3 * Math.min(1, (TYRE_RANGE - d) / 12)) ** 2;
      power += p;
      pan += p * this.space.pan(v.pos);
      nearest = Math.min(nearest, d);
    }
    if (power < 1e-6) return this.tyres.set(0);
    this.tyres.set(Math.min(0.2, 0.26 * Math.sqrt(power)) * wet, pan / power, 1200 + 9000 * Math.exp(-nearest / 14));
  }

  private updateSirens(vehicles: readonly Vehicle[]): void {
    const loud = vehicles.filter((v) => v.siren && v.mode !== 'epave')
      .sort((a, b) => this.space.distance(a.pos) - this.space.distance(b.pos));
    this.sirens = loud.length;
    for (const voice of this.sirenVoices) {
      if (voice.vehicleId !== null && !loud.some((v) => v.id === voice.vehicleId)) voice.vehicleId = null;
    }
    for (const v of loud.slice(0, this.sirenVoices.length)) {
      if (this.sirenVoices.some((x) => x.vehicleId === v.id)) continue;
      const free = this.sirenVoices.find((x) => x.vehicleId === null && x.loop.idle);
      if (free) {
        free.vehicleId = v.id;
        free.loop.use(free === this.sirenVoices[0] ? 'sirene_a' : 'sirene_b', this.space.pan(v.pos), 3000);
      }
    }
    for (const { loop, vehicleId } of this.sirenVoices) {
      const v = loud.find((x) => x.id === vehicleId);
      if (!v) { loop.set(0); continue; }
      const d = this.space.distance(v.pos);
      // Arrêtée, elle reste mais laisse parler le combat.
      const moving = Math.min(1, 0.45 + Math.abs(v.speed) / 6);
      const wall = this.space.wall(v.pos);
      loop.set(0.85 * moving * wall.gain * (22 / (22 + d)), this.space.pan(v.pos), Math.min(wall.cutoff * 1.5, Math.max(700, 7500 * Math.exp(-d / 60))), this.space.doppler(v.pos, v.heading, v.speed));
    }
  }

  private at(sound: SoundId, pos: Vec2, options: PlayOptions = {}, reach?: number): void {
    this.engine.play(sound, { ...options, at: this.space.place(pos, reach) });
  }
  /** Vrai si l'événement est traité ici. `battle` de 0 à 1 : les klaxons s'effacent sous la fusillade. */
  onEvent(e: GameEvent, state: GameState, battle: number): boolean {
    const now = this.engine.ctx.currentTime;
    const calm = 1 - 0.6 * battle;
    switch (e.type) {
      case 'horn': {
        if (this.space.distance(e.pos) > EVENT_RANGE || !this.horns.take(now)) return true;
        const v = vehicleById(state, e.vehicleId);
        const heavy = v ? isHeavy(v.model) : false;
        // Chaque voiture garde sa note.
        const pitch = 1 + ((e.vehicleId * 5) % 7 - 3) * 0.045;
        this.at(heavy ? 'klaxon_gros' : Math.random() < 0.4 ? 'klaxon_double' : 'klaxon_court', e.pos, { pitch, gain: calm }, 12);
        return true;
      }
      case 'skid':
        if (e.force > 0.05 && this.skids.take(now)) this.at('crissement', e.pos, { gain: (0.3 + 0.7 * Math.min(1, e.force)) * calm, pitch: 0.92 + 0.16 * Math.min(1, e.force) });
        return true;
      case 'vehicle_crashed': {
        if (!this.crashes.take(now)) return true;
        const force = Math.max(0, Math.min(1, e.force));
        if (force > 0.5) { this.at('choc_fort', e.pos, { gain: 0.55 + 0.45 * force }, 18); this.engine.duck(0.35 * force); }
        else this.at('choc_leger', e.pos, { gain: 0.35 + 1.1 * force });
        return true;
      }
      case 'vehicle_burning': this.at('embrasement', e.pos, { gain: 0.8 }); return true;
      case 'vehicle_exploded': {
        const place = this.space.place(e.pos, 30);
        this.engine.play('explosion', { at: place });
        this.engine.duck(0.35 + 0.5 * place.gain, 0.7);
        return true;
      }
      case 'unit_run_over': this.at('renverse', e.pos, { gain: Math.min(1, 0.4 + e.speed / 14) }); return true;
      case 'vehicle_boarded':
        this.at('portiere', e.pos, { delay: 0.05 * e.seat });
        if (e.seat === 0) this.at('demarreur', e.pos, { delay: 0.35, pitch: isHeavy(vehicleById(state, e.vehicleId)?.model ?? 'voiture_a') ? 0.75 : 1 });
        return true;
      case 'vehicle_left': case 'driver_fled': this.at('portiere', e.pos); return true;
      case 'vehicle_stored': this.engine.play('porte'); return true;
      default: return false;
    }
  }
}
