/**
 * Sirènes des vrais véhicules, et de ceux qui sont en route sans être encore dans la scène. Le ton dit qui arrive : police,
 * ambulance (grand écart, rapide), pompiers (petit écart, lent). La distance s'entend au niveau, aux aigus et à l'écho des rues.
 */
import type { EmergencyCall, EmergencyKind, EntityId, GameState, MapDef, Vec2, Vehicle, VehicleId } from '../core/types';
import { HOME } from '../core/crime/bases';
import { nearestBase } from '../core/world';
import { LoopVoice, type Engine } from './engine';
import type { LoopId } from './sounds';
import type { Space } from './space';

const VOICES = 4;
const FADE_FROM = 210;
const FADE_TO = 300;
/** Arrêtés sur place, les secours coupent la leur ; la police la garde, plus bas. */
const RESCUE_HOLD = 2.5;

const TONE: Partial<Record<VehicleId, LoopId>> = { ambulance: 'sirene_samu', camion_pompiers: 'sirene_pompiers' };
const CALL_TONE: Partial<Record<EmergencyKind, LoopId>> = { ambulance: 'sirene_samu', pompiers: 'sirene_pompiers', police: 'sirene_a', inspecteur: 'sirene_a', technique: 'sirene_a' };
const REACH: Partial<Record<LoopId, number>> = { sirene_pompiers: 30 };

interface Source { key: string; loop: LoopId; pos: Vec2; level: number; rate: number }
interface Voice { loop: LoopVoice; key: string | null; id: LoopId }

export class Sirens {
  /** Voitures de police qui hurlent pour de vrai : les sirènes de scène se taisent. */
  police = 0;
  private readonly voices: Voice[] = [];
  private readonly stopped = new Map<EntityId, number>();
  /** Base de chaque appel en route, cherchée une seule fois. */
  private readonly starts = new Map<EntityId, ReturnType<typeof nearestBase>>();

  constructor(engine: Engine, private readonly space: Space) {
    for (let i = 0; i < VOICES; i++) this.voices.push({ loop: new LoopVoice(engine, 'sirene_a', engine.world, 0.2, true), key: null, id: 'sirene_a' });
  }

  /** `state` null : pause, planque ou bilan. */
  update(dt: number, state: GameState | null, map: MapDef | null): void {
    const vehicles = (state?.traffic.vehicles ?? []).filter((v) => v.siren && v.mode !== 'epave');
    this.police = vehicles.filter((v) => !TONE[v.model]).length;
    for (const id of this.stopped.keys()) if (!vehicles.some((v) => v.id === id)) this.stopped.delete(id);
    // Un même appel garde sa voix quand son véhicule entre dans la scène : le son glisse, il ne saute pas.
    const calls = state?.crime.calls ?? [];
    for (const id of this.starts.keys()) if (!calls.some((c) => c.id === id)) this.starts.delete(id);
    const sources = vehicles.map((v) => this.real(v, dt, calls.find((c) => c.vehicleId === v.id)));
    if (state && map) for (const call of calls) { const s = this.onTheWay(call, state, map); if (s) sources.push(s); }
    this.assign(sources.filter((s) => s.level > 0).sort((a, b) => this.space.distance(a.pos) - this.space.distance(b.pos)));
  }

  private real(v: Vehicle, dt: number, call: EmergencyCall | undefined): Source {
    const rescue = TONE[v.model], speed = Math.abs(v.speed);
    const still = speed < 0.5 ? (this.stopped.get(v.id) ?? 0) + dt : 0;
    this.stopped.set(v.id, still);
    const moving = Math.min(1, 0.45 + speed / 6);
    return {
      key: call ? `c${call.id}` : `v${v.id}`, loop: rescue ?? 'sirene_a', pos: v.pos, rate: this.space.doppler(v.pos, v.heading, v.speed),
      level: 0.85 * moving * (rescue && v.role === 'secours' ? Math.max(0, Math.min(1, RESCUE_HOLD + 1 - still)) : 1),
    };
  }
  /** Pas encore de véhicule : la sirène vient de sa base, la même que dans `crime/bases.ts`, et avance vers le lieu pour y être à l'heure prévue. */
  private onTheWay(call: EmergencyCall, state: GameState, map: MapDef): Source | null {
    const loop = CALL_TONE[call.kind];
    if (!loop || call.vehicleId !== null || call.status !== 'route') return null;
    const left = call.arrivesAt - state.time.now;
    if (left < 0) return null;
    let start = this.starts.get(call.id);
    if (start === undefined) this.starts.set(call.id, (start = nearestBase(map, HOME[call.kind], call.pos)));
    if (!start) return null;
    const { x, z } = call.pos, share = Math.min(1, left / Math.max(1, start.seconds));
    return { key: `c${call.id}`, loop, level: 0.85 * Math.min(1, left / 1.5), rate: 1.01, pos: { x: x + (start.pos.x - x) * share, z: z + (start.pos.z - z) * share, level: 0 } };
  }

  private assign(sources: Source[]): void {
    const { space } = this;
    for (const v of this.voices) if (v.key !== null && !sources.some((s) => s.key === v.key)) v.key = null;
    for (const s of sources.slice(0, VOICES)) {
      if (this.voices.some((v) => v.key === s.key)) continue;
      const free = this.voices.find((v) => v.key === null && v.loop.idle);
      if (!free) continue;
      free.key = s.key;
      // Deux voitures de police ne chantent pas à l'unisson.
      free.id = s.loop === 'sirene_a' && this.voices.some((v) => v !== free && v.key !== null && v.id === 'sirene_a') ? 'sirene_b' : s.loop;
      free.loop.use(free.id, space.pan(s.pos), 2000);
    }
    for (const voice of this.voices) {
      const s = sources.find((x) => x.key === voice.key);
      if (!s) { voice.loop.set(0); continue; }
      const d = space.distance(s.pos), wall = space.skyline(s.pos), reach = REACH[s.loop] ?? 22;
      const fade = Math.max(0, Math.min(1, (FADE_TO - d) / (FADE_TO - FADE_FROM)));
      voice.loop.echo(Math.min(0.55, d / 160));
      voice.loop.set(s.level * wall.gain * fade * (reach / (reach + d)), space.pan(s.pos), Math.min(wall.cutoff * 1.5, Math.max(700, 7500 * Math.exp(-d / 60))), s.rate);
    }
  }
}
