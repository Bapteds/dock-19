/**
 * Le personnage encaisse : sa vie en anneau à ses pieds, et d'où vient chaque coup. Rien en plein écran.
 */
import type { Vec2 } from '../core/types';
import { angleDelta, clamp } from '../core/query';
import { GOLD, SHAPE, TEAM, type Marks, type Rgb } from './marks';

const RED: Rgb = [1, 0.09, 0.05], TRACK: Rgb = [0.012, 0.014, 0.02];
/** Durée de l'arc du côté de l'attaquant, en secondes. */
const BLOW_TIME = 0.75;
/** Deux coups du même côté rallument le même arc. */
const SAME_SIDE = 0.6;
const MAX_BLOWS = 4;
/** La part perdue reste rouge un instant avant de disparaître. */
const LAG_HOLD = 0.35;

const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/** Vert, ambre à mi-vie, rouge sous un quart. */
export function lifeColor(life: number): Rgb {
  return life > 0.5 ? mix(GOLD, TEAM, clamp((life - 0.5) / 0.22, 0, 1)) : mix(RED, GOLD, clamp((life - 0.24) / 0.16, 0, 1));
}

export class Hurt {
  /** Vie affichée, et vie d'avant le dernier coup : 0 à 1. */
  private life = -1;
  private lag = 1;
  private hold = 0;
  private time = 0;
  private blows: { angle: number; t: number; power: number }[] = [];

  clear(): void { this.life = -1; this.blows = []; }

  /** `from` : direction de l'attaquant, null si le coup ne vient de nulle part (feu, chute). `power` : 0 à 1. */
  hit(from: Vec2 | null, power: number): void {
    this.hold = LAG_HOLD;
    if (!from) return;
    const angle = Math.atan2(from.x, from.z);
    const same = this.blows.find((b) => Math.abs(angleDelta(b.angle, angle)) < SAME_SIDE);
    if (same) Object.assign(same, { angle, t: 0, power: Math.max(power, same.power * 0.8) });
    else this.blows.push({ angle, t: 0, power });
    if (this.blows.length > MAX_BLOWS) this.blows.shift();
  }

  /** `life` : part de vie qui reste. */
  update(life: number, dt: number): void {
    if (this.life < 0) this.life = this.lag = life;
    this.time += dt;
    this.life += (life - this.life) * (1 - Math.exp(-dt * 14));
    this.hold = Math.max(0, this.hold - dt);
    if (this.lag < this.life) this.lag = this.life;
    else if (this.hold <= 0) this.lag += (this.life - this.lag) * (1 - Math.exp(-dt * 5));
    for (const b of this.blows) b.t += dt / BLOW_TIME;
    this.blows = this.blows.filter((b) => b.t < 1);
  }

  /** `yaw` : angle de la caméra, l'anneau se vide toujours depuis le haut de l'écran. */
  draw(marks: Marks, p: Vec2, yaw: number, strong: boolean): void {
    const life = clamp(this.life, 0, 1), c = lifeColor(life), low = life < 0.3;
    // Presque à terre : l'anneau respire, lentement.
    const breath = low ? 0.9 + 0.1 * Math.sin(this.time * 4.2) : 1;
    // Un disque sans bord : seul l'anneau compte la vie.
    marks.add(SHAPE.shadow, p.x, 0.074, p.z, 1.15, 1.15, 0, c, (strong ? 0.6 : 0.36) * (low ? 1.35 : 1));
    marks.add(SHAPE.gauge, p.x, 0.0755, p.z, 1.24, 1.24, yaw, TRACK, 0.85, 1);
    if (this.lag > life + 0.004) marks.add(SHAPE.gauge, p.x, 0.0765, p.z, 1.24, 1.24, yaw, [1, 0.3, 0.24], 0.95, this.lag);
    marks.add(SHAPE.gauge, p.x, 0.0775, p.z, 1.24, 1.24, yaw, c, breath, life);
  }
  blow(marks: Marks, p: Vec2): void {
    for (const b of this.blows) {
      // Il part du corps et s'arrête vite : la direction se lit avant qu'il ne pâlisse.
      const out = 1 - (1 - Math.min(1, b.t * 4)) ** 3, size = 1.9 + 0.75 * out;
      marks.add(SHAPE.blow, p.x, 0.081, p.z, size, size, b.angle, RED, (1 - b.t * b.t) * (0.75 + 0.25 * b.power), 0.8 + 0.25 * b.power);
    }
  }
}
