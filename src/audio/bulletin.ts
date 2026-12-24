/**
 * Radio de la V4 : indicatif, puis le journal parlé. Dans une maison dont le poste est allumé, à 7 h, 12 h et 19 h et dès qu'une
 * nouvelle paraît ; à la planque, seulement quand une nouvelle paraît. Le texte est à l'écran, la voix n'en donne que le ton.
 */
import type { Frame } from '../app/api';
import { clockOf } from '../core/city/clock';
import { V4_OPEN } from '../core/query';
import type { GameEvent } from '../core/types';
import { rand } from './dsp';
import { LoopVoice, type Engine, type Placement } from './engine';
import type { HomeSounds } from './home';
import type { Space } from './space';

const AT_HOURS = [7, 12, 19];
const JINGLE = 1.5;
/** Deux nouvelles de suite tiennent dans le même bulletin. */
const REST = 25;
/** Le poste de la planque, au fond de la pièce. */
const HIDEOUT: Placement = { gain: 0.5, pan: -0.35, cutoff: 3200, wet: 0.4 };

export class Bulletin {
  /** 0 à 1 : la musique du jeu baisse sous la voix. */
  speaking = 0;
  private readonly voice: LoopVoice;
  private left = 0;
  /** Secondes depuis l'indicatif. */
  private age = 0;
  private rest = 0;
  private pending = false;
  private hour: number | null = null;

  constructor(private readonly engine: Engine, private readonly space: Space, private readonly home: HomeSounds) {
    this.voice = new LoopVoice(engine, 'nouvelles', engine.world, 0.12);
  }
  reset(): void {
    this.left = this.rest = 0;
    this.pending = false;
    this.hour = null;
  }
  /** Vrai si l'événement est traité ici. */
  onEvent(e: GameEvent): boolean {
    if (e.type !== 'news_published') return false;
    if (e.news.source === 'radio') this.pending = true;
    else this.engine.play('journal');
    return true;
  }

  /** `dt` nul en pause. */
  update(dt: number, frame: Frame | null, rush: boolean): void {
    const state = frame?.state ?? null;
    const set = this.home.radio > 0, free = state?.phase === 'planque' && state.player.status.kind === 'libre';
    this.rest = Math.max(0, this.rest - dt);
    if (state && V4_OPEN) {
      const { hour } = clockOf(state.time.now), before = this.hour;
      this.hour = hour;
      if (set && before !== null && AT_HOURS.some((h) => before < h && hour >= h && hour - before < 1)) this.pending = true;
    }
    if (rush || (!set && !free)) this.pending = false;
    const at = set ? this.space.place(this.home.radioAt, 9) : HIDEOUT;
    if (this.pending && this.left <= 0 && this.rest <= 0 && dt > 0) {
      this.pending = false;
      this.left = JINGLE + rand(8, 12);
      this.rest = this.left + REST;
      this.engine.play('indicatif', { at });
    }
    if (!set && !free) this.left = 0;
    const talking = this.left > 0 && dt > 0;
    this.age = this.left > 0 ? this.age + dt : 0;
    this.left = Math.max(0, this.left - dt);
    this.home.bulletin = talking && set ? 1 : 0;
    this.speaking = talking ? 0.6 : 0;
    this.voice.set(talking && this.age > JINGLE - 0.2 ? 0.62 * at.gain : 0, at.pan, Math.min(5000, at.cutoff));
  }
}
