/** Pas calés sur le déplacement réel : ni horloge propre, ni pas en pause ou contre un mur. L'allure règle le niveau. */
import type { Frame } from '../app/api';
import { inRect } from '../core/query';
import { PLAYER_ID, TICK_DT, type EntityId, type EventOf, type GameState, type Unit, type Vec2 } from '../core/types';
import type { Engine } from './engine';
import type { SoundId } from './sounds';
import type { Space } from './space';

/** Mètres par pas : ceux des animations de marche et de course, mêlées entre ces deux vitesses comme dans le rendu. */
const STRIDE_WALK = 0.915;
const STRIDE_RUN = 1.24;
const BLEND_FROM = 2.4;
const BLEND_TO = 4.6;
/** Entre la marche (2,6 m/s) et la course (4,9 m/s) des hommes. */
const RUN_SPEED = 3.6;
const MIN_SPEED = 0.3;
/** Au-delà, c'est une apparition ou un transport, pas un homme qui court. */
const MAX_SPEED = 9;
/** Seuls les plus proches s'entendent : six hommes feraient un troupeau. */
const HEARD = 3;
const REACH = 9;
const SILENT_AT = 24;
/** Habitants : assez près pour savoir de quelle pièce ils viennent. */
const RESIDENTS_HEARD = 2;
const RESIDENT_RANGE = 14;
/** Court : à deux pièces, il ne reste qu'un choc sourd. */
const RESIDENT_REACH = 3;
/** Un peu plus que l'écart entre deux pas annoncés (`npc/mind.ts`). */
const TOLD_FOR = 0.65;

/** V4. Sous ce niveau d'eau, une semelle ne chasse plus rien. */
const DRY_BELOW = 0.35;

type Gait = 'accroupi' | 'marche' | 'course';
/** Niveau du personnage : c'est l'allure de `player.json`, `noise`, rendue à l'oreille. Mesuré, voir le contrôle hors ligne. */
const PLAYER_GAIN: Record<Gait, number> = { accroupi: 1.3, marche: 1.6, course: 2.4 };
const SOUND: Record<'rue' | 'sec' | 'maison', Record<Gait, SoundId>> = {
  sec: { accroupi: 'pas_discret', marche: 'pas_sec', course: 'pas_sec_course' },
  rue: { accroupi: 'pas_discret', marche: 'pas', course: 'pas_course' },
  maison: { accroupi: 'pas_discret', marche: 'pas_maison', course: 'pas_maison_course' },
};

interface Walker { unit: Unit; speed: number; distance: number; mine: boolean }

const isPlayer = (unit: Unit) => unit.manId === PLAYER_ID;
function strideOf(speed: number): number {
  const t = Math.max(0, Math.min(1, (speed - BLEND_FROM) / (BLEND_TO - BLEND_FROM)));
  return STRIDE_WALK + (STRIDE_RUN - STRIDE_WALK) * t * t * (3 - 2 * t);
}
/** Le personnage court quand le joueur le demande : un blessé qui court reste bruyant, un homme rapide qui marche non. */
function gaitOf(state: GameState, unit: Unit, speed: number): Gait {
  if (unit.crouched) return 'accroupi';
  if (isPlayer(unit) && unit.order === null) return state.player.intent.run && !state.player.intent.aiming ? 'course' : 'marche';
  return speed > RUN_SPEED ? 'course' : 'marche';
}

export class Steps {
  /** Part du pas en cours, 0 à 1, par homme. */
  private readonly phases = new Map<EntityId, number>();

  /** Habitants dont la simulation annonce chaque pas : jusqu'à quand se fier à elle plutôt qu'à la foulée. */
  private readonly told = new Map<EntityId, number>();

  private wet = 1;

  constructor(private readonly engine: Engine, private readonly space: Space) {}

  reset(): void {
    this.phases.clear();
    this.told.clear();
  }

  /** `gameDt` nul en pause. `battle` de 0 à 1 : les pas s'effacent sous la fusillade. `wet` de 0 à 1 : eau au sol. */
  update(gameDt: number, frame: Frame, battle: number, wet: number): void {
    this.wet = wet;
    const { state } = frame;
    const { mission } = state;
    if (state.phase !== 'mission' || !mission || gameDt <= 0) return;

    const team: Walker[] = [], residents: Walker[] = [];
    for (const unit of mission.units) {
      const mine = unit.faction === 'equipe';
      // Dans un immeuble, qui marche à cet étage s'entend : policier sur le palier, homme du gang.
      const intruder = !mine && this.space.floor !== null && (unit.faction === 'police' || unit.faction === 'gang') && (this.space.tiled(unit.pos) || this.space.indoors(unit.pos));
      if ((!mine && !intruder && unit.ai?.role !== 'habitant') || unit.life !== 'actif' || unit.carriedBy !== null || unit.vehicleId !== null) continue;
      const speed = Math.hypot(unit.pos.x - unit.prevPos.x, unit.pos.z - unit.prevPos.z) / TICK_DT;
      if (speed <= MIN_SPEED || speed >= MAX_SPEED) continue;
      const distance = this.space.distance(unit.pos);
      if (mine) team.push({ unit, speed, distance: isPlayer(unit) ? -1 : distance, mine });
      else if (distance < RESIDENT_RANGE) residents.push({ unit, speed, distance, mine });
    }
    for (const list of [team, residents]) {
      list.sort((a, b) => a.distance - b.distance);
      const heard = list === team ? HEARD : RESIDENTS_HEARD;
      list.forEach((walker, rank) => {
        const { unit, speed } = walker;
        // Premier pas tout de suite, mais décalé d'un homme à l'autre : ils ne marchent pas au pas.
        const before = this.phases.get(unit.id) ?? 0.5 + ((unit.id * 0.37) % 0.5);
        const phase = before + (speed * gameDt) / strideOf(speed);
        this.phases.set(unit.id, phase % 1);
        if (phase >= 1 && rank < heard) this.play(frame, walker, rank, battle);
      });
    }
  }

  /** Pas annoncé par la simulation : il tombe avec son cercle au sol. */
  onNoise(e: EventOf<'noise_made'>, unit: Unit, battle: number): void {
    this.told.set(unit.id, this.engine.ctx.currentTime + TOLD_FOR);
    this.muffled(unit, e.pos, battle);
  }
  /** Un habitant marche dans la maison. La distance s'entend au niveau et aux aigus, le côté à l'oreille. */
  private muffled(unit: Unit, pos: Vec2, battle: number): void {
    const at = this.space.whereabouts(pos, RESIDENT_REACH);
    at.cutoff = Math.min(at.cutoff, 1500 * Math.exp(-this.space.distance(pos) / 9));
    this.engine.play('pas_etouffe', { at, gain: 1 - 0.6 * battle, pitch: 1 + ((unit.id * 7) % 5 - 2) * 0.03 });
  }

  private play(frame: Frame, { unit, speed, mine }: Walker, rank: number, battle: number): void {
    const { alpha, map, state } = frame;
    const pos: Vec2 = {
      x: unit.prevPos.x + (unit.pos.x - unit.prevPos.x) * alpha,
      z: unit.prevPos.z + (unit.pos.z - unit.prevPos.z) * alpha,
    };
    const near = 1 - this.space.distance(pos) / SILENT_AT;
    if (near <= 0) return;
    const at = this.space.place(pos, REACH);
    at.gain *= Math.min(1, near * 2);
    const gait = gaitOf(state, unit, speed);
    const home = this.space.indoors(pos), tiled = this.space.tiled(pos);
    if (!mine && !this.space.venue && (home || this.space.inside)) {
      if ((this.told.get(unit.id) ?? 0) <= this.engine.ctx.currentTime) this.muffled(unit, pos, battle);
      return;
    }
    const dry = inRect(pos, map.hideout.interior) || inRect(pos, map.heist.interior);
    const gain = !mine ? (this.space.venue ? 0.45 : 0.9) : isPlayer(unit) ? PLAYER_GAIN[gait] : rank === 0 ? 1 : 0.65;
    // En séchant, il reste des flaques : un pas sur deux, puis sur dix.
    const splash = !tiled && (this.wet >= 1 || Math.random() < (this.wet - DRY_BELOW) / (1 - DRY_BELOW) + 0.05 * Math.sign(this.wet));
    // Hall et palier : rien n'amortit le pas, il revient des murs.
    if (tiled) at.wet *= 4;
    this.engine.play(SOUND[home ? 'maison' : splash ? 'rue' : 'sec'][gait], {
      at,
      gain: gain * (1 - 0.6 * battle),
      // Chacun son poids ; sur un sol sec, il ne reste que le talon.
      pitch: 1 + ((unit.id * 7) % 5 - 2) * 0.035,
      cutoff: dry ? 1300 : 20000,
    });
  }
}
