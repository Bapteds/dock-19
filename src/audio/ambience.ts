/** Météo, rumeur, heures, néons, feux, orage, alarmes et sirènes de scène : tout ce qui dure, réglé d'après l'état. */
import type { Frame } from '../app/api';
import { clockOf } from '../core/city/clock';
import { V4_OPEN, inRect, rectCenter, vehicleById } from '../core/query';
import type { EntityId, GameState, MapDef, StreetDef, Vec2, WeatherId } from '../core/types';
import { ASSETS, CITY, POLICE } from '../data';
import { Alarm } from './alarm';
import { Districts } from './district';
import { rand } from './dsp';
import { LoopVoice, type Engine } from './engine';
import { DayBeds, NO_HOURS, hoursAt, type Fauna } from './hours';
import type { Space } from './space';
import { Storm } from './storm';

const SIREN_START = 150;
const SIREN_NEAR = 26;
const FIRE_VOICES = 3;

/**
 * Mélange de chaque temps. `storm` : fréquence du tonnerre, 1 = pluie ordinaire. V4 : `thunder`, un vrai orage (`storm.ts`) ;
 * `leaves`, le vent dans les arbres ; `birds` et `insects`, ce que ce temps laisse chanter.
 */
interface Sky { rain: number; drops: number; downpour: number; wind: number; storm: number; fog: number; thunder: number; leaves: number; birds: number; insects: number }
const SKIES: Record<WeatherId, Sky> = {
  pluie: { rain: 1, drops: 1, downpour: 0, wind: 0.35, storm: 1, fog: 0, thunder: 0, leaves: 0, birds: 0.3, insects: 0 },
  averse: { rain: 1.2, drops: 1.25, downpour: 1, wind: 0.8, storm: 3, fog: 0, thunder: 0, leaves: 0, birds: 0, insects: 0 },
  brume: { rain: 0.12, drops: 0.35, downpour: 0, wind: 0.2, storm: 0, fog: 1, thunder: 0, leaves: 0, birds: 0.35, insects: 0 },
  // Il ne pleut plus : les gouttières s'égouttent encore.
  accalmie: { rain: 0, drops: 0.28, downpour: 0, wind: 0.5, storm: 0.1, fog: 0, thunder: 0, leaves: 0.2, birds: 0.6, insects: 0.2 },
  // V4. Dégagé : presque pas de vent, tout ce qui chante chante. Nuages : le vent dans les arbres. Orage : rafales et tonnerre.
  degage: { rain: 0, drops: 0, downpour: 0, wind: 0.06, storm: 0, fog: 0, thunder: 0, leaves: 0.08, birds: 1, insects: 1 },
  nuages: { rain: 0, drops: 0, downpour: 0, wind: 0.55, storm: 0, fog: 0, thunder: 0, leaves: 1, birds: 0.8, insects: 0.5 },
  orage: { rain: 1.05, drops: 1.1, downpour: 0.8, wind: 1.5, storm: 0, fog: 0, thunder: 1, leaves: 0.5, birds: 0, insects: 0 },
};
function skyOf(state: GameState | null): Sky {
  if (!state) return SKIES.pluie;
  const { current, next, changesAt } = state.city.weather;
  const t = Math.max(0, Math.min(1, (state.time.now - changesAt) / CITY.weather.transition));
  const a = SKIES[current], b = SKIES[next];
  const mix = (key: keyof Sky) => a[key] + (b[key] - a[key]) * t;
  const sky = {
    rain: mix('rain'), drops: mix('drops'), downpour: mix('downpour'), wind: mix('wind'), storm: mix('storm'), fog: mix('fog'),
    thunder: mix('thunder'), leaves: mix('leaves'), birds: mix('birds'), insects: mix('insects'),
  };
  if (V4_OPEN) {
    // Le tonnerre annonce l'orage, plus l'averse ; les gouttières s'égouttent tant que le sol n'a pas séché.
    sky.storm *= 0.25;
    sky.drops = Math.max(sky.drops, 0.26 * Math.max(0, (state.city.weather.wet - 0.25) / 0.75));
  } else sky.leaves = 0;
  return sky;
}
const NOON = 12;

/** Une sirène : approche à la vitesse d'arrivée prévue, se tait une fois sur place, repart quand c'est fini. */
class Siren {
  private mode: 'aucune' | 'approche' | 'sur_place' | 'depart' = 'aucune';
  private distance = SIREN_START;
  private speed = 5;
  private timer = 0;
  private origin: Vec2 = { x: 0, z: 0 };
  /** L'origine y glisse : changer de rue ou arriver ne fait pas sauter le son d'une oreille à l'autre. */
  private target: Vec2 = { x: 0, z: 0 };
  private dir: Vec2 = { x: 1, z: 0 };

  constructor(private readonly loop: LoopVoice) {}

  /** Par l'avenue, du côté d'une des entrées de la police. */
  approach(street: StreetDef, seconds: number): void {
    const entry = street.policeSpawns[Math.floor(Math.random() * street.policeSpawns.length)];
    if (!entry) return;
    const centre = middle(street.policeSpawns);
    const length = Math.hypot(entry.x - centre.x, entry.z - centre.z) || 1;
    this.dir = { x: (entry.x - centre.x) / length, z: (entry.z - centre.z) / length };
    this.target = entry;
    if (this.mode === 'aucune') {
      this.distance = SIREN_START;
      this.origin = entry;
    }
    this.speed = Math.max(4, (this.distance - SIREN_NEAR) / Math.max(4, seconds));
    this.timer = 0;
    this.mode = 'approche';
  }
  /** L'équipe a changé de rue pendant l'approche : même côté, nouvelle rue. */
  follow(street: StreetDef): void {
    if (this.mode !== 'approche' || !street.policeSpawns.length) return;
    const side = (p: Vec2) => p.x * this.dir.x + p.z * this.dir.z;
    this.target = street.policeSpawns.reduce((a, b) => (side(b) > side(a) ? b : a));
  }
  arrive(pos: Vec2): void {
    if (this.mode === 'aucune') this.origin = pos;
    this.target = pos;
    this.timer = 0;
    this.mode = 'sur_place';
  }
  leave(): void {
    if (this.mode === 'aucune' || this.mode === 'depart') return;
    this.distance = Math.max(this.distance, SIREN_NEAR);
    this.timer = 0;
    this.mode = 'depart';
  }
  stop(): void {
    this.mode = 'aucune';
  }

  /** `quiet` : pause, ou de vraies voitures portent déjà la sirène. */
  update(dt: number, space: Space, quiet: boolean): void {
    let level = 0;
    let rate = 1;
    this.timer += dt;
    const slide = 1 - Math.exp(-dt / 1.2);
    this.origin = {
      x: this.origin.x + (this.target.x - this.origin.x) * slide,
      z: this.origin.z + (this.target.z - this.origin.z) * slide,
    };
    if (this.mode === 'approche') {
      this.distance = Math.max(SIREN_NEAR, this.distance - this.speed * dt);
      level = 1;
      rate = this.distance > SIREN_NEAR ? 1.02 : 1;
      // Personne n'est venu : la voiture cherche ailleurs.
      if (this.distance <= SIREN_NEAR && this.timer > 60) this.leave();
    } else if (this.mode === 'sur_place') {
      this.distance = Math.max(0, this.distance - 14 * dt);
      level = Math.max(0, Math.min(1, (5.5 - this.timer) / 1.5));
    } else if (this.mode === 'depart') {
      this.distance += 13 * dt;
      level = Math.min(1, this.timer) * Math.max(0, 1 - (this.distance - 110) / 90);
      rate = 0.97;
      if (level <= 0 && this.distance > 110) this.mode = 'aucune';
    }
    const pos = { x: this.origin.x + this.dir.x * this.distance, z: this.origin.z + this.dir.z * this.distance };
    const d = space.distance(pos);
    const wall = space.skyline(pos);
    this.loop.set((quiet ? 0 : level) * wall.gain * (24 / (24 + d)), space.pan(pos), Math.min(wall.cutoff * 1.5, Math.max(600, 7000 * Math.exp(-d / 60))), rate);
  }
}

export class Ambience {
  private readonly rain: LoopVoice;
  private readonly drops: LoopVoice;
  private readonly downpour: LoopVoice;
  private readonly wind: LoopVoice;
  private readonly city: LoopVoice;
  private readonly neon: LoopVoice;
  private readonly day: LoopVoice;
  private readonly leaves: LoopVoice;
  private readonly beds: DayBeds;
  private readonly storm: Storm;
  private hour: number | null = null;
  /** Fait nuit, au dernier passage : le clocher marque le changement. */
  private night: boolean | null = null;
  private readonly fires: { loop: LoopVoice; fireId: EntityId | null }[] = [];
  private readonly sirens: Siren[];
  private readonly districts: Districts;
  private readonly siteAlarm: Alarm;
  private readonly carAlarm: Alarm;
  private alarmCar: EntityId | null = null;
  private clock = rand(0, 100);
  private neonSpots: Vec2[] | null = null;
  private thunderIn = rand(50, 160);
  private policeLevel = 0;

  constructor(private readonly engine: Engine, private readonly space: Space) {
    this.rain = new LoopVoice(engine, 'pluie', engine.ambience, 0.5);
    this.drops = new LoopVoice(engine, 'gouttes', engine.ambience, 0.5);
    this.downpour = new LoopVoice(engine, 'averse', engine.ambience, 0.5);
    this.wind = new LoopVoice(engine, 'vent', engine.ambience, 0.5);
    this.city = new LoopVoice(engine, 'ville', engine.ambience, 0.8);
    this.day = new LoopVoice(engine, 'jour', engine.ambience, 0.8);
    this.leaves = new LoopVoice(engine, 'feuilles', engine.ambience, 0.6);
    this.beds = new DayBeds(engine);
    this.storm = new Storm(engine);
    this.districts = new Districts(engine, space);
    this.siteAlarm = new Alarm(new LoopVoice(engine, 'alarme_magasin', engine.world, 0.05), 0.95, 26);
    this.carAlarm = new Alarm(new LoopVoice(engine, 'alarme_voiture', engine.world, 0.05), 0.6, 14);
    this.neon = new LoopVoice(engine, 'neon', engine.ambience, 0.25);
    for (let i = 0; i < FIRE_VOICES; i++) this.fires.push({ loop: new LoopVoice(engine, 'feu', engine.world), fireId: null });
    this.sirens = [new Siren(new LoopVoice(engine, 'sirene_a', engine.world)), new Siren(new LoopVoice(engine, 'sirene_b', engine.world))];
  }

  /** Autre partie, ou retour au menu. */
  reset(): void {
    this.night = this.hour = null;
    this.policeLevel = 0;
    this.storm.reset();
    for (const siren of this.sirens) siren.stop();
    this.stopAlarms();
  }
  stopAlarms(): void {
    this.siteAlarm.stop();
    this.carAlarm.stop();
    this.alarmCar = null;
  }
  /** Bijouterie : sonne jusqu'à la police et un peu au-delà. */
  alarmStarted(pos: Vec2, duration: number): void {
    this.siteAlarm.ring(pos, duration + 30);
  }
  carAlarmStarted(vehicleId: EntityId, pos: Vec2): void {
    this.alarmCar = vehicleId;
    this.carAlarm.ring(pos, 11);
  }
  policeArrived(pos: Vec2): void {
    this.sirens.slice(0, Math.max(1, this.policeLevel)).forEach((s) => s.arrive(pos));
  }

  /** `dt` réel ; `gameDt` nul en pause. `walled` : dans un lieu public. `rush` : le temps file (peine en accéléré). */
  update(
    dt: number, gameDt: number, frame: Frame | null, listener: Vec2, tension: number,
    around: { sirens: number; density: number; walled: boolean; rush: boolean },
  ): void {
    const { space, engine } = this;
    const { walled, rush } = around;
    const indoor = !walled && frame !== null
      && (inRect(listener, frame.map.hideout.interior) || inRect(listener, frame.map.heist.interior)
        || frame.map.sites.some((site) => !site.outdoor && !site.towerId && inRect(listener, site.interior)));
    const clock = frame && clockOf(frame.state.time.now);
    const light = clock?.light ?? 0;
    const sky = skyOf(frame?.state ?? null);
    const wide = Math.min(1.5, Math.max(0.7, space.halfWidth / 14));
    this.rain.set(0.15 * sky.rain * (indoor ? 0.6 : 1), 0, indoor ? 1500 : 13000);
    // De près on distingue les gouttes, de loin on entend la ville.
    this.drops.set((sky.drops * (indoor ? 0.14 : 0.3)) / wide, 0, indoor ? 2200 : 16000);
    this.downpour.set(0.2 * sky.downpour * (indoor ? 0.6 : 1), 0, indoor ? 900 : 9000);
    // Rafales lentes : deux ondes sans rapport simple.
    this.clock += dt;
    const gust = 0.5 + 0.28 * Math.sin(this.clock * 0.37) + 0.22 * Math.sin(this.clock * 0.93 + 1);
    this.wind.set(0.2 * sky.wind * (0.35 + 0.65 * gust) * (indoor ? 0.4 : 1), 0, 350 + 1100 * gust);
    this.leaves.set(0.24 * sky.leaves * (0.45 + 0.55 * gust) * (indoor ? 0.35 : 1), 0, indoor ? 700 : 9000);
    const hours = V4_OPEN && clock ? hoursAt(clock.hour) : NO_HOURS;
    // Au creux de la nuit la rumeur baisse ; à midi elle laisse la place aux tables.
    this.city.set(0.12 * wide * (indoor ? 0.5 : 1) * (1 + 0.4 * around.density) * (1 - 0.3 * hours.nuit));
    this.day.set(0.16 * light * (indoor ? 0.5 : 1) * (1 - 0.35 * hours.aube - 0.3 * hours.soir), 0, indoor ? 900 : 14000);
    const fauna: Fauna = { birds: sky.birds, insects: sky.insects, tables: 1 - 0.6 * Math.min(1, sky.rain) };

    const playing = frame !== null && frame.state.phase === 'mission' && !frame.state.time.paused;
    this.districts.update(dt, frame, listener, indoor || space.sheltered, sky.fog, light, tension < 0.5 && !walled && !rush && !(frame?.state.time.paused ?? false), hours, fauna);
    this.beds.update(hours, fauna, this.districts.weights, indoor || space.sheltered);
    this.siteAlarm.update(gameDt, space, playing);
    if (this.alarmCar !== null) {
      const car = frame && vehicleById(frame.state, this.alarmCar);
      if (car) this.carAlarm.move(car.pos);
    }
    this.carAlarm.update(gameDt, space, playing);

    this.thunderIn -= dt * sky.storm;
    if (frame) this.storm.update(frame.state.time.now, sky.thunder, indoor || walled || space.sheltered, tension, rush);
    if (this.thunderIn <= 0) {
      this.thunderIn = rand(110, 300);
      engine.play('tonnerre', {
        gain: rand(0.35, 0.8) * (1 - 0.4 * tension),
        at: { gain: 1, pan: rand(-0.5, 0.5), cutoff: indoor || space.sheltered ? 500 : 3000, wet: 1 },
      });
    }
    // Midi : l'angélus. Aube et soir : deux coups, comme en V3.
    if (clock && V4_OPEN) {
      if (this.hour !== null && this.hour < NOON && clock.hour >= NOON && clock.hour - this.hour < 1 && !rush) {
        engine.play('angelus', { at: { gain: 0.6, pan: 0.2, cutoff: indoor || walled || space.sheltered ? 600 : 2200, wet: 1.4 } });
      }
      this.hour = clock.hour;
    }
    if (clock && clock.night !== this.night) {
      if (this.night !== null && playing && !rush) engine.play('cloche_ville', { at: { gain: 0.7, pan: 0.2, cutoff: space.sheltered ? 600 : 1800, wet: 1.4 } });
      this.night = clock.night;
    }

    this.updateNeon(frame, light);
    this.updateFires(frame?.state ?? null);
    this.updatePolice(frame);
    for (const siren of this.sirens) siren.update(gameDt, space, around.sirens > 0 || (frame?.state.time.paused ?? false));
  }

  /** De jour, les enseignes sont éteintes ou presque. */
  private updateNeon(frame: Frame | null, light: number): void {
    if (!frame) return this.neon.set(0);
    this.neonSpots ??= fixedNeons(frame.map);
    let best: Vec2 | null = null;
    let bestDistance = 24;
    const consider = (pos: Vec2) => {
      const d = this.space.distance(pos);
      if (d < bestDistance) { best = pos; bestDistance = d; }
    };
    this.neonSpots.forEach(consider);
    for (const b of frame.map.buildings) {
      if (b.businessLot && Object.values(frame.state.businesses).some((x) => x.level > 0 && x.streetId === b.businessLot)) consider(rectCenter(b.rect));
    }
    if (best) this.neon.set(0.07 * (1 - 0.75 * light) * (1 - bestDistance / 24) ** 2, this.space.pan(best), 5000);
    else this.neon.set(0);
  }

  private updateFires(state: GameState | null): void {
    const live: { id: EntityId; pos: Vec2; timeLeft: number }[] = state?.phase === 'mission' ? [...(state.mission?.fires ?? [])] : [];
    if (state?.phase === 'mission') {
      for (const v of state.traffic.vehicles) if (v.burnLeft !== null && v.mode !== 'epave') live.push({ id: v.id, pos: v.pos, timeLeft: v.burnLeft + 0.6 });
    }
    for (const voice of this.fires) {
      if (voice.fireId !== null && !live.some((f) => f.id === voice.fireId)) voice.fireId = null;
    }
    for (const fire of live) {
      if (this.fires.some((v) => v.fireId === fire.id)) continue;
      const free = this.fires.find((v) => v.fireId === null);
      if (free) free.fireId = fire.id;
    }
    for (const voice of this.fires) {
      const fire = live.find((f) => f.id === voice.fireId);
      if (!fire) { voice.loop.set(0); continue; }
      const p = this.space.place(fire.pos, 9);
      voice.loop.set(0.75 * p.gain * Math.min(1, fire.timeLeft / 1.2), p.pan, p.cutoff);
    }
  }

  private updatePolice(frame: Frame | null): void {
    const mission = frame?.state.phase === 'mission' ? frame.state.mission : null;
    const level = mission ? frame!.state.police.level : 0;
    const street = mission ? frame!.map.streets[mission.streetId] : null;
    if (street) for (const siren of this.sirens) siren.follow(street);
    if (level === this.policeLevel) return;
    this.sirens.forEach((siren, i) => {
      if (street && level > i && this.policeLevel <= i) {
        // La seconde voiture suit de peu.
        const delay = POLICE.levels.find((l) => l.level === level)?.arrivalDelay ?? 20;
        siren.approach(street, delay * (1 + i * 0.15));
      } else if (level <= i) siren.leave();
    });
    this.policeLevel = level;
  }
}

function middle(points: readonly Vec2[]): Vec2 {
  const sum = points.reduce((a, p) => ({ x: a.x + p.x, z: a.z + p.z }), { x: 0, z: 0 });
  return { x: sum.x / points.length, z: sum.z / points.length };
}
function fixedNeons(map: MapDef): Vec2[] {
  return [...map.buildings, ...map.objects]
    .filter((o) => ASSETS[o.asset]?.attach.includes('neon'))
    .map((o) => rectCenter(o.rect));
}
