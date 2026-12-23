import type { Vec2 } from '../core/types';
import type { LoopVoice } from './engine';
import type { Space } from './space';

/** Alarme d'un lieu ou d'une voiture : forte d'abord, puis elle laisse la place au combat. */
export class Alarm {
  private left = 0;
  private age = 0;
  constructor(private readonly loop: LoopVoice, private readonly level: number, private readonly reach: number) {}
  private pos: Vec2 = { x: 0, z: 0 };
  ring(pos: Vec2, seconds: number): void {
    this.pos = pos;
    this.left = seconds;
    this.age = 0;
  }
  get ringing(): boolean {
    return this.left > 0;
  }
  move(pos: Vec2): void {
    this.pos = pos;
  }
  stop(): void {
    this.left = 0;
  }
  update(gameDt: number, space: Space, audible: boolean): void {
    this.left = Math.max(0, this.left - gameDt);
    this.age += gameDt;
    if (!audible || this.left <= 0) return this.loop.set(0);
    const place = space.place(this.pos, this.reach);
    const settle = 0.4 + 0.6 * Math.exp(-Math.max(0, this.age - 2) / 2);
    this.loop.set(this.level * settle * place.gain * Math.min(1, this.left / 0.5), place.pan, Math.min(9000, place.cutoff));
  }
}
