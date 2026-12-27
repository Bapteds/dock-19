/** Ce que la route fait entendre : glissade, tôle contre un mur, vent, marche arrière. Trois voix en tout. */
import { worldAround } from '../core/traffic/bump';
import { groundAt } from '../core/query';
import type { GameState, MapDef, SimContext, Vec2, Vehicle } from '../core/types';
import { clamp, finite, specOf, type EngineVoice } from './car-engine';
import { LoopVoice, type Engine, type Placement } from './engine';
import type { LoopId } from './sounds';
import type { Space } from './space';

/** m/s de côté : en dessous le pneu travaille sans crier, au-dessus il hurle. */
const SLIP = { from: 1.2, full: 7 };
/** Le vent se lève à 80 km/h et souffle à plein à 140. */
const WIND = { from: 80 / 3.6, full: 140 / 3.6 };
/** La conduite sort la caisse du mur à chaque pas : on la décale d'autant de chaque côté pour savoir si elle le longe, en mètres. */
const NUDGE = 0.07;
/** `cour` : seul sol meuble de la carte d'aujourd'hui. Les autres noms sont prêts pour la grande carte. */
const SOFT: ReadonlySet<string> = new Set(['cour', 'herbe', 'terre', 'sable', 'gravier', 'champ']);
const onSoftGround = (map: MapDef | null, p: Vec2): boolean => map !== null && SOFT.has(groundAt(map, p.x, p.z));
const ease = (n: number): number => { const t = clamp(n, 0, 1); return t * t * (3 - 2 * t); };

export interface Heard { v: Vehicle; voice: EngineVoice }

export class RoadSounds {
  private readonly slide: LoopVoice;
  private readonly rub: LoopVoice;
  private readonly air: LoopVoice;
  private slideId: LoopId = 'glisse_sec';
  private slideLevel = 0;
  private airId: LoopId = 'vent_route';
  private touched = 0;
  private along = false;
  private lastTick = -1;

  constructor(private readonly engine: Engine, private readonly space: Space) {
    this.slide = new LoopVoice(engine, 'glisse_sec', engine.ambience, 0.05);
    this.rub = new LoopVoice(engine, 'frottement', engine.ambience, 0.05);
    this.air = new LoopVoice(engine, 'vent_route', engine.ambience, 0.25);
  }

  get rubbing(): boolean {
    return this.touched > 0.06;
  }

  update(dt: number, heard: readonly Heard[], mine: Vehicle | null, state: GameState | null, map: MapDef | null): void {
    this.updateSlide(dt, heard, mine, state ? finite(state.city.weather.wet) : 0, map);
    this.updateRub(dt, state, map, mine);
    this.updateAir(mine);
  }

  private updateSlide(dt: number, heard: readonly Heard[], mine: Vehicle | null, wet: number, map: MapDef | null): void {
    let best = 0, place: Placement | null = null, rate = 1, id = this.slideId;
    for (const { v, voice } of heard) {
      const slip = Math.abs(finite(v.slip)), speed = Math.abs(finite(v.speed)), loose = clamp(finite(v.hold), 0, 1);
      const pace = Math.hypot(speed, slip), spec = specOf(v.model), own = v === mine;
      if (pace < 1.5) continue;
      const soft = onSoftGround(map, v.pos), heavy = clamp(finite(spec.mass, 1.3), 1, 10);
      const side = ease((slip - SLIP.from) / (SLIP.full - SLIP.from));
      // Roues arrière bloquées en ligne droite : elles crient déjà.
      const locked = 0.5 * loose * clamp(speed / 12, 0, 1);
      // Au-delà du freinage de la fiche, ce n'est plus un frein mais un choc.
      const brake = finite(spec.braking, 11), effort = voice.slowing / brake;
      const braking = v.braking && speed > 4 && effort < 1.8 ? 0.5 * ease((effort - 0.55) / 0.3) * clamp(speed / 10, 0.4, 1) : 0;
      let amount = Math.max(side, locked, braking);
      if (soft) amount = Math.max(amount * 0.9, own ? 0.35 * clamp(speed / 14, 0, 1) : 0);
      const at = own ? this.space.aboard(v.pos) : this.space.place(v.pos, 10, false);
      const level = amount * at.gain * (own ? 1 : 0.5);
      if (level <= best) continue;
      best = level;
      place = at;
      rate = (0.86 + 0.2 * clamp(pace / 20, 0, 1) + 0.08 * side) * (braking > side ? 0.9 : 1) * (1.05 - 0.035 * heavy);
      // Un sol qui sèche ne fait pas hésiter entre deux matières.
      const damp = wet > (this.slideId === 'glisse_mouille' ? 0.4 : 0.5);
      id = soft ? 'glisse_herbe' : damp ? 'glisse_mouille' : 'glisse_sec';
    }
    if (best > 0.01 && id !== this.slideId) { this.slideId = id; this.slide.change(id); }
    const target = best > 0.01 ? best * (this.slideId === 'glisse_sec' ? 0.95 : this.slideId === 'glisse_mouille' ? 1 : 0.9) : 0;
    this.slideLevel += (target - this.slideLevel) * (1 - Math.exp(-dt / (target > this.slideLevel ? 0.03 : 0.12)));
    if (!place) return this.slide.set(this.slideLevel < 0.004 ? 0 : this.slideLevel, 0, 4000, 1);
    this.slide.set(this.slideLevel, place.pan, Math.min(place.cutoff, 3500 + 9000 * best), rate);
  }

  private updateRub(dt: number, state: GameState | null, map: MapDef | null, mine: Vehicle | null): void {
    const speed = mine ? Math.hypot(finite(mine.speed), finite(mine.slip)) : 0;
    if (!mine || !state || !map || speed < 1.2) this.along = false;
    else if (state.time.tick !== this.lastTick) this.along = this.contact(state, map, mine);
    this.lastTick = state?.time.tick ?? -1;
    this.touched = this.along ? Math.min(0.2, this.touched + dt) : Math.max(0, this.touched - dt * 2);
    if (!mine || !this.rubbing) return this.rub.set(0);
    const at = this.space.aboard(mine.pos), force = clamp(speed / 14, 0, 1);
    this.rub.set(0.55 * at.gain * force ** 0.7, at.pan, 1800 + 5500 * force, 0.8 + 0.4 * force);
  }
  /** Vrai si la caisse longe un mur ou une autre voiture, avec les formes mêmes de la conduite. Les objets légers n'en sont pas. */
  private contact(state: GameState, map: MapDef, v: Vehicle): boolean {
    const { x, z } = v.pos, h = finite(v.heading), side = Math.cos(h) * NUDGE, ahead = Math.sin(h) * NUDGE;
    // Lecture seule : ce monde ne demande que l'état et la carte.
    const world = worldAround({ state, map } as SimContext, v);
    return [1, -1].some((k) => world.touch({ x: x + side * k, z: z - ahead * k, h }).depth > 0.01);
  }

  /** Vent dès 80 km/h, sifflement des pignons en marche arrière : jamais les deux, donc une seule voix. */
  private updateAir(mine: Vehicle | null): void {
    const speed = mine ? finite(mine.speed) : 0;
    let level = 0, id = this.airId, rate = 1, cutoff = 2000;
    if (mine && speed > WIND.from) {
      const force = clamp((speed - WIND.from) / (WIND.full - WIND.from), 0, 1);
      id = 'vent_route';
      level = 0.06 * Math.min(1, force * 8) + 0.5 * force;
      rate = 0.85 + 0.4 * force;
      cutoff = 900 + 5200 * force;
    } else if (mine && speed < -0.5) {
      const pace = clamp(-speed / Math.max(2, finite(specOf(mine.model).reverseSpeed, 4)), 0, 1.2);
      id = 'recul';
      level = 0.1 * Math.min(1, pace * 2);
      rate = 0.35 + 0.65 * pace;
    }
    if (level > 0 && id !== this.airId) { this.airId = id; this.air.change(id); }
    this.air.set(level, 0, cutoff, level > 0 ? rate : 1);
  }
}
