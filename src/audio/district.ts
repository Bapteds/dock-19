/** Couleur sonore de chaque quartier : nappes qui se fondent d'un quartier à l'autre, et bruits lointains. */
import type { Frame } from '../app/api';
import { V4_OPEN, districtAt, rectCenter } from '../core/query';
import type { DistrictLook, MapDef, Vec2 } from '../core/types';
import { rand } from './dsp';
import { LoopVoice, type Engine } from './engine';
import { MOMENTS, type Fauna, type Hours } from './hours';
import type { SoundId } from './sounds';
import type { Space } from './space';

/** Constante de temps du passage d'un quartier à l'autre : complet en six secondes environ. */
const BLEND = 2;
const WATER_RANGE = 60;
const CLUB_RANGE = 75;

/**
 * `day` : poids de jour, au lieu de `weight` la nuit. `hours` (V4) s'y ajoute selon le moment. `needs` (V4) : l'oiseau se tait
 * sous la pluie.
 */
interface Far { sound: SoundId; weight: number; day: number; gain: number; cutoff: number; hours?: Partial<Hours>; needs?: keyof Fauna }
const LOOKS: readonly DistrictLook[] = ['banlieue', 'port', 'centre'];
const FAR: Record<DistrictLook, { every: [number, number]; sounds: Far[] }> = {
  banlieue: { every: [14, 34], sounds: [
    { sound: 'aboiement', weight: 5, day: 2, gain: 0.45, cutoff: 1500 }, { sound: 'volet', weight: 3, day: 2, gain: 0.7, cutoff: 3000, hours: { aube: 5, soir: 6 } },
    { sound: 'train', weight: 2, day: 2, gain: 0.8, cutoff: 1800 },
    { sound: 'moineaux', weight: 0, day: 5, gain: 0.8, cutoff: 9000, needs: 'birds' }, { sound: 'pigeon', weight: 0, day: 3, gain: 0.7, cutoff: 3000, needs: 'birds' }, { sound: 'marteau', weight: 0, day: 1, gain: 0.5, cutoff: 2200, hours: { matin: 5 } },
    { sound: 'merle', weight: 0, day: 0, gain: 0.8, cutoff: 7000, hours: { aube: 12, soir: 3 }, needs: 'birds' }, { sound: 'sonnette_velo', weight: 0, day: 0, gain: 0.7, cutoff: 7000, hours: { matin: 4 } },
    { sound: 'terrasse', weight: 0, day: 0, gain: 0.5, cutoff: 3500, hours: { midi: 9 }, needs: 'tables' }, { sound: 'chouette', weight: 0, day: 0, gain: 0.9, cutoff: 3000, hours: { nuit: 5 }, needs: 'insects' },
  ] },
  port: { every: [9, 24], sounds: [
    { sound: 'conteneur', weight: 4, day: 5, gain: 0.55, cutoff: 1600 }, { sound: 'grincement', weight: 4, day: 4, gain: 0.6, cutoff: 2600 },
    { sound: 'corne_brume', weight: 2, day: 1, gain: 0.55, cutoff: 1100 }, { sound: 'recul', weight: 0, day: 3, gain: 0.3, cutoff: 1600, hours: { matin: 5 } },
    { sound: 'mouette', weight: 0, day: 0, gain: 0.8, cutoff: 6000, hours: { aube: 14, matin: 7, midi: 9, soir: 8 }, needs: 'birds' },
  ] },
  centre: { every: [8, 20], sounds: [
    { sound: 'klaxon_court', weight: 5, day: 5, gain: 0.22, cutoff: 1000 }, { sound: 'klaxon_double', weight: 2, day: 3, gain: 0.2, cutoff: 900 },
    { sound: 'interpellation', weight: 3, day: 3, gain: 0.6, cutoff: 2200 }, { sound: 'pigeon', weight: 0, day: 3, gain: 0.6, cutoff: 3000, needs: 'birds' },
    { sound: 'marteau', weight: 0, day: 3, gain: 0.55, cutoff: 2200, hours: { matin: 5 } }, { sound: 'recul', weight: 0, day: 2, gain: 0.55, cutoff: 2000, hours: { aube: 8 } },
    { sound: 'rideau_fer', weight: 0, day: 0, gain: 0.75, cutoff: 3200, hours: { aube: 12, soir: 11 } }, { sound: 'merle', weight: 0, day: 0, gain: 0.7, cutoff: 6000, hours: { aube: 8 }, needs: 'birds' },
    { sound: 'terrasse', weight: 0, day: 0, gain: 0.9, cutoff: 6000, hours: { midi: 22 }, needs: 'tables' }, { sound: 'sonnette_velo', weight: 0, day: 0, gain: 0.7, cutoff: 7000, hours: { matin: 5 } },
  ] },
};

export class Districts {
  /** Part de chaque ambiance ; `campagne` : hors quartier, sans nappe de ville. */
  readonly weights: Record<DistrictLook | 'campagne', number> = { banlieue: 0, port: 0, centre: 0, campagne: 0 };
  private readonly loops: Record<DistrictLook, LoopVoice>;
  private readonly water: LoopVoice;
  private readonly club: LoopVoice;
  private clubs: Vec2[] | null = null;
  private farIn = rand(6, 14);

  constructor(private readonly engine: Engine, private readonly space: Space) {
    const bed = (id: DistrictLook) => new LoopVoice(engine, id, engine.ambience, 0.3);
    this.loops = { banlieue: bed('banlieue'), port: bed('port'), centre: bed('centre') };
    this.water = new LoopVoice(engine, 'eau', engine.ambience, 0.3);
    this.club = new LoopVoice(engine, 'club', engine.ambience, 0.3);
  }

  /** `fog` de 0 à 1 : la corne de brume revient plus souvent. `light` de 0 à 1 : jour. `quiet` : ni combat ni pause, les lointains ont leur place. */
  update(dt: number, frame: Frame | null, listener: Vec2, indoor: boolean, fog: number, light: number, quiet: boolean, hours: Hours, fauna: Fauna): void {
    // Un quartier neuf emprunte les sons de son ambiance (`DistrictDef.look`).
    const zone = frame ? districtAt(frame.map, listener) : null, here = zone === null ? null : frame!.map.districts.find((d) => d.id === zone)!.look;
    const k = 1 - Math.exp(-dt / BLEND);
    const cutoff = indoor ? 700 : 20000;
    const level = { banlieue: 0.13, port: 0.19, centre: 0.17 };
    this.weights.campagne += ((frame && !here ? 1 : 0) - this.weights.campagne) * k;
    for (const id of LOOKS) {
      this.weights[id] += ((id === here ? 1 : 0) - this.weights[id]) * k;
      if (this.weights[id] < 0.002) this.weights[id] = 0;
      this.loops[id].set(level[id] * this.weights[id] * (indoor ? 0.6 : 1), 0, cutoff);
    }
    this.updateWater(frame?.map ?? null, listener, indoor);
    this.updateClub(frame?.map ?? null, indoor);

    if (!here || !quiet) return;
    // La ville de la V4 a plus à dire : ses lointains reviennent un peu plus souvent.
    this.farIn -= dt * (here === 'port' ? 1 + fog : 1) * (V4_OPEN ? 1.4 : 1);
    if (this.farIn > 0) return;
    const { every, sounds } = FAR[here];
    this.farIn = rand(...every);
    const weigh = (f: Far) => {
      const base = (f.weight + (f.day - f.weight) * light) * (f.sound === 'corne_brume' ? 1 + 4 * fog : 1);
      if (!V4_OPEN) return base;
      return (base + MOMENTS.reduce((sum, m) => sum + (f.hours?.[m] ?? 0) * hours[m], 0)) * (f.needs ? fauna[f.needs] : 1);
    };
    let roll = rand(0, sounds.reduce((sum, f) => sum + weigh(f), 0));
    const far = sounds.find((f) => (roll -= weigh(f)) <= 0) ?? sounds[0]!;
    this.engine.play(far.sound, {
      priority: 0, gain: far.gain * rand(0.6, 1) * (indoor ? 0.5 : 1),
      at: { gain: 1, pan: rand(-0.7, 0.7), cutoff: indoor ? 600 : far.cutoff, wet: 1.6 },
    });
  }

  private updateWater(map: MapDef | null, listener: Vec2, indoor: boolean): void {
    let best: Vec2 | null = null, gap = WATER_RANGE;
    for (const r of map?.water ?? []) {
      const p = { x: Math.max(r.cx, Math.min(r.cx + r.w, listener.x)), z: Math.max(r.cz, Math.min(r.cz + r.d, listener.z)) };
      const d = this.space.distance(p);
      if (d < gap) { best = p; gap = d; }
    }
    if (!best) return this.water.set(0);
    const place = this.space.place(best, 14);
    this.water.set(0.36 * place.gain * Math.min(1, (WATER_RANGE - gap) / 20), place.pan, indoor ? 700 : Math.max(1200, place.cutoff));
  }

  /** On l'entend à travers les murs : jamais d'aigus, même devant la porte. */
  private updateClub(map: MapDef | null, indoor: boolean): void {
    if (!map) return this.club.set(0);
    this.clubs ??= map.buildings.filter((b) => b.asset === 'casino').map((b) => rectCenter(b.rect));
    let best: Vec2 | null = null, gap = CLUB_RANGE;
    for (const p of this.clubs) {
      const d = this.space.distance(p);
      if (d < gap) { best = p; gap = d; }
    }
    if (!best) return this.club.set(0);
    this.club.set(0.3 * (16 / (16 + gap)) * Math.min(1, (CLUB_RANGE - gap) / 25), this.space.pan(best) * 0.8, indoor ? 180 : 260 + 700 * Math.exp(-gap / 22));
  }
}
