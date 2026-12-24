/** Tonnerre de l'orage : l'éclair vient du rendu, le bruit suit, en retard selon la distance. Près, il claque ; loin, il roule. */
import { lastBolt } from '../render/sky';
import type { Engine } from './engine';

const SOUND_SPEED = 340;
/** En mètres. L'éclair le plus vif est le plus proche. */
const CLOSEST = 150;
const FAR = 2600;
const NEAR = 750;
/** `lastBolt` : force la plus faible. */
const DIM = 0.55;

interface Clap { heard: number; distance: number; side: number }

export class Storm {
  private last: number | null = null;
  private coming: Clap[] = [];

  constructor(private readonly engine: Engine) {}

  reset(): void {
    this.last = null;
    this.coming = [];
  }
  /** `now` : `time.now`. En pause il ne bouge pas, le tonnerre attend. `rush` : le temps file, on n'entend rien. */
  update(now: number, thunder: number, indoor: boolean, tension: number, rush: boolean): void {
    if (this.last === null || rush || now < this.last) {
      this.last = now;
      this.coming = [];
      return;
    }
    const bolt = thunder > 0.05 && now > this.last ? lastBolt(now, thunder) : null;
    if (bolt && bolt.at > this.last) {
      const distance = CLOSEST + (FAR - CLOSEST) * Math.min(1, (1 - bolt.force) / (1 - DIM));
      this.coming.push({ heard: bolt.at + distance / SOUND_SPEED, distance, side: Math.sin(bolt.at * 7.3) });
    }
    this.last = now;
    for (const c of this.coming) if (c.heard <= now) this.clap(c, indoor, tension);
    this.coming = this.coming.filter((c) => c.heard > now);
  }
  private clap({ distance, side }: Clap, indoor: boolean, tension: number): void {
    const near = distance < NEAR, calm = 1 - 0.4 * tension;
    const gain = near ? 1 - 0.45 * (distance / NEAR) : 0.95 - 0.5 * ((distance - NEAR) / (FAR - NEAR));
    if (near && !indoor) this.engine.duck(0.35, 0.8);
    this.engine.play(near ? 'foudre' : 'roulement', {
      gain: gain * calm * (indoor ? 0.7 : 1),
      at: { gain: 1, pan: side * 0.6, cutoff: indoor ? 420 : near ? 9000 - 7 * distance : 2600 - 0.6 * distance, wet: 1 },
    });
  }
}
