/** Pas mouillés de l'équipe, calés sur le déplacement réel : ni horloge propre, ni pas en pause ou contre un mur. */
import type { Frame } from '../app/api';
import { inRect } from '../core/query';
import { TICK_DT, type EntityId, type Unit, type Vec2 } from '../core/types';
import type { Engine } from './engine';
import type { Space } from './space';

/** Mètres par pas : ceux des animations de marche et de course. */
const STRIDE_WALK = 0.91;
const STRIDE_RUN = 1.24;
/** Entre la marche (2,6 m/s) et la course (4,9 m/s). */
const RUN_SPEED = 3.6;
const MIN_SPEED = 0.3;
/** Au-delà, c'est une apparition ou un transport, pas un homme qui court. */
const MAX_SPEED = 9;
/** Seuls les plus proches s'entendent : six hommes feraient un troupeau. */
const HEARD = 3;
const REACH = 9;
const SILENT_AT = 24;

interface Walker { unit: Unit; speed: number; distance: number }

export class Steps {
  /** Part du pas en cours, 0 à 1, par homme. */
  private readonly phases = new Map<EntityId, number>();

  constructor(private readonly engine: Engine, private readonly space: Space) {}

  reset(): void {
    this.phases.clear();
  }

  /** `gameDt` nul en pause. `battle` de 0 à 1 : les pas s'effacent sous la fusillade. */
  update(gameDt: number, frame: Frame, battle: number): void {
    const { mission, phase } = frame.state;
    if (phase !== 'mission' || !mission || gameDt <= 0) return;

    const walkers: Walker[] = [];
    for (const unit of mission.units) {
      if (unit.faction !== 'equipe' || unit.life !== 'actif' || unit.carriedBy !== null || unit.vehicleId !== null) continue;
      const speed = Math.hypot(unit.pos.x - unit.prevPos.x, unit.pos.z - unit.prevPos.z) / TICK_DT;
      if (speed > MIN_SPEED && speed < MAX_SPEED) walkers.push({ unit, speed, distance: this.space.distance(unit.pos) });
    }
    walkers.sort((a, b) => a.distance - b.distance);

    walkers.forEach(({ unit, speed }, rank) => {
      const run = speed > RUN_SPEED;
      // Premier pas tout de suite, mais décalé d'un homme à l'autre : ils ne marchent pas au pas.
      const before = this.phases.get(unit.id) ?? 0.5 + ((unit.id * 0.37) % 0.5);
      const phase = before + (speed * gameDt) / (run ? STRIDE_RUN : STRIDE_WALK);
      this.phases.set(unit.id, phase % 1);
      if (phase < 1 || rank >= HEARD) return;
      this.play(frame, unit, run, rank, battle);
    });
  }

  private play(frame: Frame, unit: Unit, run: boolean, rank: number, battle: number): void {
    const { alpha, map } = frame;
    const pos: Vec2 = {
      x: unit.prevPos.x + (unit.pos.x - unit.prevPos.x) * alpha,
      z: unit.prevPos.z + (unit.pos.z - unit.prevPos.z) * alpha,
    };
    const near = 1 - this.space.distance(pos) / SILENT_AT;
    if (near <= 0) return;
    const at = this.space.place(pos, REACH);
    at.gain *= Math.min(1, near * 2);
    const dry = inRect(pos, map.hideout.interior) || inRect(pos, map.heist.interior);
    this.engine.play(run ? 'pas_course' : 'pas', {
      at,
      gain: (rank === 0 ? 1 : 0.65) * (unit.crouched ? 0.5 : 1) * (1 - 0.6 * battle),
      // Chacun son poids ; sur un sol sec, il ne reste que le talon.
      pitch: 1 + ((unit.id * 7) % 5 - 2) * 0.035,
      cutoff: dry ? 1300 : 20000,
    });
  }
}
