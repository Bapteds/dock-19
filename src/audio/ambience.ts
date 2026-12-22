/** Pluie, rumeur, néons, feux, orage et sirènes : tout ce qui dure, réglé d'après l'état. */
import type { Frame } from '../app/api';
import { inRect, rectCenter } from '../core/query';
import type { EntityId, GameState, MapDef, StreetDef, Vec2 } from '../core/types';
import { ASSETS, POLICE } from '../data';
import { rand } from './dsp';
import { LoopVoice, type Engine } from './engine';
import type { Space } from './space';

const SIREN_START = 150;
const SIREN_NEAR = 26;
const FIRE_VOICES = 3;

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

  update(dt: number, space: Space): void {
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
    this.loop.set(level * (24 / (24 + d)), space.pan(pos), Math.max(600, 7000 * Math.exp(-d / 60)), rate);
  }
}

export class Ambience {
  private readonly rain: LoopVoice;
  private readonly drops: LoopVoice;
  private readonly city: LoopVoice;
  private readonly neon: LoopVoice;
  private readonly fires: { loop: LoopVoice; fireId: EntityId | null }[] = [];
  private readonly sirens: Siren[];
  private neonSpots: Vec2[] | null = null;
  private thunderIn = rand(50, 160);
  private policeLevel = 0;

  constructor(private readonly engine: Engine, private readonly space: Space) {
    this.rain = new LoopVoice(engine, 'pluie', engine.ambience, 0.5);
    this.drops = new LoopVoice(engine, 'gouttes', engine.ambience, 0.5);
    this.city = new LoopVoice(engine, 'ville', engine.ambience, 0.8);
    this.neon = new LoopVoice(engine, 'neon', engine.ambience, 0.25);
    for (let i = 0; i < FIRE_VOICES; i++) this.fires.push({ loop: new LoopVoice(engine, 'feu', engine.world), fireId: null });
    this.sirens = [new Siren(new LoopVoice(engine, 'sirene_a', engine.world)), new Siren(new LoopVoice(engine, 'sirene_b', engine.world))];
  }

  /** Autre partie, ou retour au menu. */
  reset(): void {
    this.policeLevel = 0;
    for (const siren of this.sirens) siren.stop();
  }
  policeArrived(pos: Vec2): void {
    this.sirens.slice(0, Math.max(1, this.policeLevel)).forEach((s) => s.arrive(pos));
  }

  /** `dt` réel ; `gameDt` nul en pause. */
  update(dt: number, gameDt: number, frame: Frame | null, listener: Vec2, tension: number): void {
    const { space, engine } = this;
    const indoor = frame !== null
      && (inRect(listener, frame.map.hideout.interior) || inRect(listener, frame.map.heist.interior));
    const wide = Math.min(1.5, Math.max(0.7, space.halfWidth / 14));
    this.rain.set(0.15 * (indoor ? 0.6 : 1), 0, indoor ? 1500 : 13000);
    // De près on distingue les gouttes, de loin on entend la ville.
    this.drops.set((indoor ? 0.14 : 0.3) / wide, 0, indoor ? 2200 : 16000);
    this.city.set(0.12 * wide * (indoor ? 0.5 : 1));

    this.thunderIn -= dt;
    if (this.thunderIn <= 0) {
      this.thunderIn = rand(110, 300);
      engine.play('tonnerre', {
        gain: rand(0.35, 0.8) * (1 - 0.4 * tension),
        at: { gain: 1, pan: rand(-0.5, 0.5), cutoff: indoor ? 500 : 3000, wet: 1 },
      });
    }

    this.updateNeon(frame);
    this.updateFires(frame?.state ?? null);
    this.updatePolice(frame);
    for (const siren of this.sirens) siren.update(gameDt, space);
  }

  private updateNeon(frame: Frame | null): void {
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
    if (best) this.neon.set(0.07 * (1 - bestDistance / 24) ** 2, this.space.pan(best), 5000);
    else this.neon.set(0);
  }

  private updateFires(state: GameState | null): void {
    const live = state?.phase === 'mission' ? (state.mission?.fires ?? []) : [];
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
