/** Oreille du joueur : point du sol au centre de l'écran, orientation et zoom de la caméra. */
import type { Renderer } from '../app/api';
import { inRect, rectDistance } from '../core/query';
import type { CellRect, Vec2 } from '../core/types';
import type { Placement } from './engine';

type Project = Renderer['project'];
let probe: Project | null = null;

/**
 * À appeler une fois après la création du rendu : `connectCamera(renderer.project)`.
 * Sans cela, la gauche et la droite supposent la vue de départ, et le zoom est ignoré.
 */
export function connectCamera(project: Project | null): void {
  probe = project;
}

const DEFAULT_HALF_WIDTH = 14;
/** Un son qui traverse le mur d'une maison : il perd du niveau et ses aigus. */
const WALL = { gain: 0.55, cutoff: 1000 };
const OPEN = { gain: 1, cutoff: 20000 };
/** Porte et fenêtre sont dans le mur : on les entend des deux côtés. */
const WALL_DEPTH = 1.6;

export class Space {
  private x = 0;
  private z = 0;
  /** Direction du monde qui va vers la droite de l'écran. */
  private rightX = Math.SQRT1_2;
  private rightZ = -Math.SQRT1_2;
  /** Demi-largeur visible, en mètres. */
  halfWidth = DEFAULT_HALF_WIDTH;
  /** Vrai quand le personnage est dans la maison ouverte. */
  inside = false;
  private room: CellRect | null = null;

  /** Intérieur ouvert, null sinon. */
  setRoom(room: CellRect | null, inside: boolean): void {
    this.room = room;
    this.inside = inside;
  }
  indoors(pos: Vec2): boolean {
    return this.room !== null && inRect(pos, this.room);
  }
  /** Ce qu'un mur retire à un son venu de `pos`. */
  wall(pos: Vec2): { gain: number; cutoff: number } {
    if (!this.room || this.indoors(pos) === this.inside || (!this.indoors(pos) && rectDistance(pos, this.room) < WALL_DEPTH)) return OPEN;
    return WALL;
  }

  update(listener: Vec2): void {
    this.x = listener.x;
    this.z = listener.z;
    if (!probe) return;
    const o = probe(listener, 0);
    const a = probe({ x: listener.x + 1, z: listener.z }, 0);
    const b = probe({ x: listener.x, z: listener.z + 1 }, 0);
    if (!o || !a || !b) return;
    const dx = a.x - o.x, dz = b.x - o.x;
    const pixelsPerMeter = Math.hypot(dx, dz);
    if (!(pixelsPerMeter > 0.5)) return;
    this.rightX = dx / pixelsPerMeter;
    this.rightZ = dz / pixelsPerMeter;
    this.halfWidth = Math.min(80, innerWidth / 2 / pixelsPerMeter);
  }

  /** Distance à l'oreille, hauteur de la caméra comprise : dézoomer éloigne tout. */
  distance(pos: Vec2): number {
    return Math.hypot(pos.x - this.x, pos.z - this.z, this.halfWidth * 0.4);
  }
  /** Glissement de hauteur d'un véhicule qui approche ou s'éloigne, un peu forcé pour s'entendre. */
  doppler(pos: Vec2, heading: number, speed: number): number {
    const away = ((pos.x - this.x) * Math.sin(heading) + (pos.z - this.z) * Math.cos(heading)) * speed / this.distance(pos);
    return Math.max(0.85, Math.min(1.15, 1 - (1.4 * away) / 343));
  }
  pan(pos: Vec2): number {
    const side = (pos.x - this.x) * this.rightX + (pos.z - this.z) * this.rightZ;
    return Math.max(-0.8, Math.min(0.8, (side / this.halfWidth) * 0.7));
  }
  /** La voiture où l'on se trouve : la caméra recule et regarde loin devant avec la vitesse, sans que le moteur s'éloigne. */
  aboard(pos: Vec2): Placement {
    const at = this.place(pos, 14, false);
    // Caméra partie voir ailleurs : la voiture redevient un point de la rue.
    const near = Math.max(0, Math.min(1, (75 - this.distance(pos)) / 20));
    return { gain: at.gain + (Math.max(at.gain, 0.85) - at.gain) * near, pan: at.pan * (1 - 0.6 * near), cutoff: at.cutoff + (Math.max(at.cutoff, 12000) - at.cutoff) * near, wet: at.wet };
  }
  /** Comme `place`, gauche et droite plus marquées : pour un son qui doit dire d'où l'on vient. */
  whereabouts(pos: Vec2, reach: number): Placement {
    const at = this.place(pos, reach);
    at.pan = Math.max(-0.85, Math.min(0.85, at.pan * 1.8));
    return at;
  }
  /** `reach` : distance à laquelle le son a perdu la moitié de son niveau. `walls` faux : le bus du fond étouffe déjà. */
  place(pos: Vec2, reach = 14, walls = true): Placement {
    const wall = walls ? this.wall(pos) : OPEN;
    const far = Math.max(0, this.distance(pos) - DEFAULT_HALF_WIDTH * 0.4);
    return {
      gain: (wall.gain * reach) / (reach + far),
      pan: this.pan(pos),
      cutoff: Math.min(wall.cutoff, Math.max(700, 20000 * Math.exp(-far / 22))),
      wet: 1 + Math.min(1.5, far / 20),
    };
  }
}
