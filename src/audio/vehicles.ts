/** Moteurs et pneus des véhicules proches, et leurs bruits ponctuels. Les sirènes : `sirens.ts`. */
import { blendWeather, rainOf } from '../core/city/rhythm';
import type { EventOf, GameEvent, GameState, MapDef, Vec2, Vehicle, VehicleId, WeatherId } from '../core/types';
import { playerUnit } from '../core/player';
import { V4_OPEN, vehicleById } from '../core/query';
import { TRAFFIC } from '../data';
import { characterOf, clamp, EngineVoice, finite, specOf } from './car-engine';
import { LoopVoice, Quota, type Engine, type PlayOptions } from './engine';
import { RoadSounds, type Heard } from './road';
import type { SoundId } from './sounds';
import type { Space } from './space';

/**
 * Moteurs entendus à la fois. Avec les deux voix de roulement et les trois de `road.ts`, dix boucles au plus : autant qu'avant
 * la nouvelle conduite.
 */
const HEARD = 5;
const ENGINE_RANGE = 55;
const TYRE_RANGE = 45;
/** Tous les autres moteurs ensemble ne dépassent pas ce niveau : une avenue pleine reste un fond, et s'efface encore quand je conduis. */
const OTHERS_CAP = 0.2, OTHERS_CAP_DRIVING = 0.1;
const EVENT_RANGE = 70;

/** Vitesse de choc, en m/s : en dessous on frôle, au-dessus la tôle plie. */
const IMPACT = { light: 3, hard: 8 };
const KNOCKED: readonly (readonly [RegExp, SoundId])[] = [
  [/poubelle|benne|corbeille|baril|boite|distributeur/, 'renverse_poubelle'],
  [/cone|plot|balise|sac|carton/, 'renverse_cone'],
  [/panneau|poteau|barrage|barriere|piquet|parcmetre|borne|lanterne|grillage/, 'renverse_panneau'],
  [/cloture|palissade|haie|palette|cagette|caisse|etal|terrasse|chaise|table|banc/, 'renverse_cloture'],
];

const isHeavy = (id: VehicleId) => finite(specOf(id).mass, 1.3) >= 3.5 && id !== 'ambulance';
/** Part de l'eau sous les pneus. En V4, c'est le sol mouillé qui compte, et une chaussée sèche gronde. */
const WET: Record<WeatherId, number> = { pluie: 1, averse: 1.35, brume: 0.75, accalmie: 0.6, degage: 0, nuages: 0.1, orage: 1.35 };

const running = (v: Vehicle) => v.mode === 'circule' || v.mode === 'fuite' || v.mode === 'conduit';
const placed = (p: Vec2 | undefined): p is Vec2 => p != null && Number.isFinite(p.x + p.z);

/** Allure entendue pendant « Passer le trajet », m/s. */
const CRUISE = 10;

export class VehicleSounds {
  /** 0 à 1 : circulation alentour, pour la rumeur de la ville. */
  density = 0;
  private readonly voices: EngineVoice[] = [];
  private readonly tyres: LoopVoice;
  private readonly dryTyres: LoopVoice;
  private readonly road: RoadSounds;
  /** La voiture où se trouve le joueur, conducteur ou passager. */
  private mine: Vehicle | null = null;
  private wasBraking = false;
  private readonly horns = new Quota(2, 0.55);
  private readonly skids = new Quota(2, 1);
  private readonly crashes = new Quota(3, 1.5);
  private readonly knocks = new Quota(4, 5);

  constructor(private readonly engine: Engine, private readonly space: Space) {
    for (let i = 0; i < HEARD; i++) this.voices.push(new EngineVoice(engine));
    this.tyres = new LoopVoice(engine, 'pneus', engine.ambience, 0.15);
    this.dryTyres = new LoopVoice(engine, 'pneus_secs', engine.ambience, 0.15);
    this.road = new RoadSounds(engine, space);
  }

  /** `state` null : pause, planque ou bilan, tout s'éteint en douceur. */
  update(dt: number, state: GameState | null, map: MapDef | null, cruise = false): void {
    let vehicles = (state?.traffic.vehicles ?? []).filter((v) => placed(v.pos));
    const seat = state ? playerUnit(state)?.vehicleId ?? null : null;
    this.mine = seat === null ? null : vehicles.find((v) => v.id === seat && running(v)) ?? null;
    if (cruise) {
      // Trajet passé en accéléré : la rue saute d'une image à l'autre. Il reste la voiture, à une allure tranquille.
      this.mine = this.mine && { ...this.mine, speed: CRUISE, slip: 0, hold: 0, braking: false, mode: 'circule' };
      vehicles = this.mine ? [this.mine] : [];
    }
    const heard = this.updateEngines(dt, vehicles);
    this.road.update(dt, heard, this.mine, state, map);
    this.punctuate(heard);
    const wet = !state ? 0 : V4_OPEN ? state.city.weather.wet * (0.7 + 0.65 * rainOf(state)) : blendWeather(state, (id) => WET[id]);
    this.updateTyres(vehicles, wet, state && V4_OPEN ? 1 - state.city.weather.wet : 0);
    const around = vehicles.reduce((n, v) => n + (running(v) ? 1 : 0), 0);
    this.density += (Math.min(1, around / 25) - this.density) * (1 - Math.exp(-dt / 2));
  }

  private updateEngines(dt: number, vehicles: readonly Vehicle[]): Heard[] {
    const near: { v: Vehicle; score: number }[] = [];
    for (const v of vehicles) {
      if (!running(v)) continue;
      const d = this.space.distance(v.pos), mine = v === this.mine;
      if (d > ENGINE_RANGE && !mine) continue;
      const held = this.voices.some((x) => x.vehicleId === v.id);
      // Notre voiture passe devant ; une voix déjà prise ne se cède pas pour un mètre.
      near.push({ v, score: mine ? -1 : (d - (held ? 4 : 0)) * (v.role === 'equipe' ? 0.2 : 1) });
    }
    near.sort((a, b) => a.score - b.score);
    const chosen = near.slice(0, HEARD).map((n) => n.v);
    for (const voice of this.voices) if (voice.vehicleId === null || !chosen.some((v) => v.id === voice.vehicleId)) voice.release();
    let power = 0;
    const heard: Heard[] = [];
    for (const v of chosen) {
      let voice = this.voices.find((x) => x.vehicleId === v.id);
      if (!voice) {
        voice = this.voices.find((x) => x.vehicleId === null && x.loop.idle) ?? this.voices.find((x) => x.gone);
        if (!voice) continue;
        voice.take(v, this.space.pan(v.pos));
      }
      voice.follow(v, dt, this.space, this.mine);
      if (v !== this.mine) {
        // Fondu au bord de la portée.
        voice.level *= clamp((ENGINE_RANGE - this.space.distance(v.pos)) / 12, 0, 1);
        power += voice.level ** 2;
      }
      heard.push({ v, voice });
    }
    const share = Math.min(1, (this.mine ? OTHERS_CAP_DRIVING : OTHERS_CAP) / Math.sqrt(power + 1e-9));
    for (const { v, voice } of heard) voice.loop.set(Math.max(0.001, voice.level * (v === this.mine ? 1 : share)), voice.pan, voice.cutoff, voice.rate);
    return heard;
  }

  /** Petits bruits de ma voiture : échappement au lever de pied, freins à air à l'arrêt. */
  private punctuate(heard: readonly Heard[]): void {
    const own = heard.find((h) => h.v === this.mine);
    if (!own) { this.wasBraking = false; return; }
    const { v, voice } = own, speed = Math.abs(finite(v.speed));
    if (voice.lifted && characterOf(v.model).pops) this.at('petarade', v.pos);
    if (v.braking && speed > 2) this.wasBraking = true;
    if (speed < 0.3 && this.wasBraking) {
      this.wasBraking = false;
      if (finite(specOf(v.model).mass, 1.3) >= 7) this.at('freins_air', v.pos);
    } else if (!v.braking) this.wasBraking = false;
  }

  /** Une seule voix pour tous les pneus : leur somme est un souffle, placé là où ça roule le plus. */
  private updateTyres(vehicles: readonly Vehicle[], wet: number, dry: number): void {
    let power = 0, pan = 0, nearest = TYRE_RANGE;
    for (const v of vehicles) {
      const speed = Math.abs(finite(v.speed)), mine = v === this.mine;
      const d = mine ? 6 : this.space.distance(v.pos);
      if (speed < 1 || d > TYRE_RANGE || v.mode === 'epave') continue;
      const at = mine ? this.space.aboard(v.pos) : this.space.place(v.pos, 7, false);
      const p = (at.gain * Math.min(mine ? 1.8 : 1.4, speed / 11) ** 1.3 * Math.min(1, (TYRE_RANGE - d) / 12)) ** 2;
      power += p;
      pan += p * at.pan;
      nearest = Math.min(nearest, d);
    }
    if (power < 1e-6) {
      this.tyres.set(0);
      return this.dryTyres.set(0);
    }
    const level = Math.min(0.2, 0.26 * Math.sqrt(power)), cutoff = 1200 + 9000 * Math.exp(-nearest / 14);
    this.tyres.set(level * wet, pan / power, cutoff);
    this.dryTyres.set(level * 0.85 * dry, pan / power, cutoff);
  }

  private at(sound: SoundId, pos: Vec2, options: PlayOptions = {}, reach?: number): void {
    // Contre ma voiture, le son la suit : la caméra peut regarder trente mètres devant.
    const mine = this.mine && Math.hypot(pos.x - this.mine.pos.x, pos.z - this.mine.pos.z) < 6;
    this.engine.play(sound, { ...options, at: mine ? this.space.aboard(pos) : this.space.place(pos, reach) });
  }
  private crash(pos: Vec2, v: Vehicle | null | undefined, force: number, now: number): void {
    const spec = specOf(v?.model ?? 'voiture_a'), impact = force * finite(TRAFFIC.car.crashFull, 15);
    // Le long d'un mur, le frottement continu dit déjà tout.
    if (impact < IMPACT.light && v && v === this.mine && this.road.rubbing) return;
    if (!placed(pos) || !this.crashes.take(now)) return;
    // Une voiture lourde cogne plus bas.
    const pitch = clamp(1.1 - 0.05 * finite(spec.mass, 1.3), 0.75, 1.05);
    if (impact < IMPACT.light) return this.at('choc_frole', pos, { gain: 0.5 + impact / 6, pitch });
    if (impact < IMPACT.hard) return this.at('choc_leger', pos, { gain: 0.6 + 0.07 * (impact - IMPACT.light), pitch });
    const hard = clamp((impact - IMPACT.hard) / 7, 0, 1);
    this.at('choc_fort', pos, { gain: 0.75 + 0.35 * hard, pitch: pitch * (1 - 0.08 * hard) }, 18);
    this.engine.duck(0.35 + 0.25 * hard, 0.15);
  }
  private knock(e: EventOf<'object_knocked'>, now: number): void {
    const pos = e.at;
    if (!placed(pos) || this.space.distance(pos) > EVENT_RANGE || !this.knocks.take(now)) return;
    const model = String(e.modelId ?? ''), speed = clamp(Math.abs(finite(e.speed, 6)), 0, 30);
    const sound = KNOCKED.find(([name]) => name.test(model))?.[1] ?? 'renverse_cloture';
    this.at(sound, pos, { gain: 0.45 + 0.035 * speed, pitch: 0.96 + 0.006 * speed });
  }
  /** Vrai si l'événement est traité ici. `battle` de 0 à 1 : les klaxons s'effacent sous la fusillade. */
  onEvent(e: GameEvent, state: GameState, battle: number): boolean {
    const now = this.engine.ctx.currentTime;
    const calm = 1 - 0.6 * battle;
    switch (e.type) {
      // Moteur et portières ont déjà leur son : ici, ce qui n'appartient qu'au taxi.
      case 'taxi_changed':
        // Deux petits coups, toujours les mêmes : c'est le sien. On l'entend aussi de chez quelqu'un.
        if (e.stage === 'attend') this.at('klaxon_double', e.pos, { pitch: 1.16, gain: 0.55, delay: 0.5, priority: 3 }, 22);
        else if (e.stage === 'roule' || e.stage === 'arrive') this.engine.play('taxi_compteur', { delay: e.stage === 'roule' ? 0.7 : 0.1 });
        return true;
      case 'horn': {
        if (this.space.distance(e.pos) > EVENT_RANGE || !this.horns.take(now)) return true;
        const v = vehicleById(state, e.vehicleId);
        const heavy = v ? isHeavy(v.model) : false;
        // Chaque voiture garde sa note.
        const pitch = 1 + ((e.vehicleId * 5) % 7 - 3) * 0.045;
        this.at(heavy ? 'klaxon_gros' : Math.random() < 0.4 ? 'klaxon_double' : 'klaxon_court', e.pos, { pitch, gain: calm }, 12);
        return true;
      }
      case 'skid': {
        // Conduite libre : la glissade a déjà sa voix continue, tenue par `slip` et `hold`.
        const v = vehicleById(state, e.vehicleId);
        if (v?.mode === 'conduit' && v.slip !== undefined) return true;
        const force = clamp(finite(e.force), 0, 1);
        if (force > 0.05 && this.skids.take(now)) this.at('crissement', e.pos, { gain: (0.3 + 0.7 * force) * calm, pitch: 0.92 + 0.16 * force });
        return true;
      }
      case 'vehicle_crashed': this.crash(e.pos, vehicleById(state, e.vehicleId), clamp(finite(e.force), 0, 1), now); return true;
      case 'object_knocked': this.knock(e, now); return true;
      case 'vehicle_burning': this.at('embrasement', e.pos, { gain: 0.8 }); return true;
      case 'vehicle_exploded': {
        const place = this.space.place(e.pos, 30);
        this.engine.play('explosion', { at: place });
        this.engine.duck(0.35 + 0.5 * place.gain, 0.7);
        return true;
      }
      case 'unit_run_over': this.at('renverse', e.pos, { gain: Math.min(1, 0.4 + finite(e.speed) / 18) }); return true;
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
