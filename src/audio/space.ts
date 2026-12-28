/** Oreille du joueur : point du sol au centre de l'écran, orientation et zoom de la caméra. */
import type { Renderer } from '../app/api';
import { inRect, rectDistance } from '../core/query';
import type { FloorSheet, HomeDef, MapDef, SheetLayout, TowerDef, Vec2 } from '../core/types';
import { floorOf, inHome, ontoPlan, toHome } from '../core/world';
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
/** La rue entendue d'un immeuble : à travers la porte du hall, du palier sans fenêtre, par les fenêtres d'un appartement. */
const LOBBY = { gain: 0.45, cutoff: 1100 }, LANDING = { gain: 0.3, cutoff: 700 }, WINDOW = { gain: 0.48, cutoff: 1300 };
/** Un étage plus haut ou plus bas : la dalle. */
const SLAB = { gain: 0.42, cutoff: 620 };
/** Hauteur d'un étage, en mètres. */
const STOREY = 3;
/** Au-dessus des toits, plus rien ne cache une sirène : ce qu'on en retrouve au quatrième. */
const SKY = { gain: 0.85, cutoff: 2600, floors: 4 };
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
  /** Vrai quand le personnage est dans la maison ou l'appartement ouvert. */
  inside = false;
  private map: MapDef | null = null;
  private home: HomeDef | null = null;
  /** Étage d'immeuble où il se trouve. */
  private open: { sheet: FloorSheet; tower: TowerDef; plan: SheetLayout } | null = null;
  /** Logement de l'étage où il se trouve ; null : le palier. */
  private flat: string | null = null;

  /** Intérieur ouvert, null sinon. */
  setRoom(map: MapDef | null, home: HomeDef | null, inside: boolean): void {
    this.map = map;
    this.home = home;
    this.inside = inside;
  }
  /** Étage ouvert, null sinon. `me` : le personnage. */
  setFloor(open: Space['open'], me: Vec2 | null): void {
    this.open = open;
    this.flat = open && me ? this.flatAt(me) : null;
  }
  /** Étage du personnage dans un immeuble, 0 = le hall ; null ailleurs. */
  get floor(): number | null {
    return this.open?.sheet.floor ?? null;
  }
  /** Un toit au-dessus de lui : maison, appartement ou parties communes. */
  get sheltered(): boolean {
    return this.inside || this.open !== null;
  }
  /** Lieu ouvert à tous où il se trouve (`TowerDef.venue`), au rez-de-chaussée. Ses boutiques donnent sur l'allée : une seule grande pièce. */
  get venue(): string | null {
    return this.open?.tower.venue && this.open.sheet.floor === 0 ? this.open.tower.id : null;
  }
  /** Logement où il se trouve, null sur le palier ou dehors. */
  get flatAtEar(): string | null {
    return this.flat;
  }
  /** Étage d'un point ; null : dehors. Une place recopiée sans son étage, entre les murs de l'immeuble, est à celui du personnage. */
  private floorAt(pos: Vec2): number | null {
    const floor = floorOf(pos), { tower, sheet } = this.open!;
    if (floor !== null) return floor;
    // Niveau écrit : la rue ou un pont, pas un oubli.
    if (pos.level !== undefined) return null;
    if (Math.abs(pos.x - tower.center.x) + Math.abs(pos.z - tower.center.z) > tower.rect.w + tower.rect.d) return null;
    return inRect(ontoPlan(tower, pos), tower.rect) ? sheet.floor : null;
  }
  /** Logement de l'étage ouvert où tombe ce point, null pour le palier. */
  flatAt(pos: Vec2): string | null {
    if (!this.open || this.venue) return null;
    const p = ontoPlan(this.open.tower, pos);
    return this.open.plan.flats.find((f) => inRect(p, f.home.interior))?.id ?? null;
  }
  /** Chez quelqu'un : la maison ouverte, ou un logement de cet étage. */
  indoors(pos: Vec2): boolean {
    if (this.open) return this.floorAt(pos) === this.open.sheet.floor && this.flatAt(pos) !== null;
    return this.home !== null && inHome(this.map!, this.home, pos);
  }
  /** Carrelage du hall ou du palier. */
  tiled(pos: Vec2): boolean {
    return this.open !== null && this.floorAt(pos) === this.open.sheet.floor && this.flatAt(pos) === null;
  }
  /** Ce qu'un mur retire à un son venu de `pos`. */
  wall(pos: Vec2): { gain: number; cutoff: number } {
    if (this.open) return this.floorWall(this.open, pos);
    if (!this.home || this.indoors(pos) === this.inside) return OPEN;
    return !this.indoors(pos) && rectDistance(toHome(this.map!, this.home, pos), this.home.interior) < WALL_DEPTH ? OPEN : WALL;
  }
  private floorWall({ tower, plan, sheet }: NonNullable<Space['open']>, pos: Vec2): { gain: number; cutoff: number } {
    const floor = this.floorAt(pos), near = (p: Vec2) => Math.hypot(p.x - pos.x, p.z - pos.z) < WALL_DEPTH;
    if (floor === null) return this.flat ? WINDOW : sheet.floor > 0 ? LANDING : near(tower.door) ? OPEN : LOBBY;
    const gap = Math.abs(floor - sheet.floor);
    if (gap) return { gain: SLAB.gain / gap, cutoff: SLAB.cutoff / Math.sqrt(gap) };
    const there = this.flatAt(pos);
    if (there === this.flat) return OPEN;
    // Sur le seuil, on entend des deux côtés. D'un logement à l'autre, jamais.
    const door = there && this.flat ? null : plan.flats.find((f) => f.id === (there ?? this.flat))?.home.doorOutside;
    return door && near(door) ? OPEN : WALL;
  }
  /** Comme `wall`, pour une sirène : plus on est haut, moins la ville la cache. */
  skyline(pos: Vec2): { gain: number; cutoff: number } {
    const wall = this.wall(pos), up = Math.min(1, (this.floor ?? 0) / SKY.floors) * (this.flat ? 1 : 0.7);
    if (!up || this.floorAt(pos) !== null) return wall;
    return { gain: wall.gain + (SKY.gain - wall.gain) * up, cutoff: wall.cutoff + (SKY.cutoff - wall.cutoff) * up };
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
    const floor = this.open && this.floorAt(pos), storeys = this.open ? Math.abs((floor ?? 0) - this.open.sheet.floor) : 0;
    return Math.hypot(pos.x - this.x, pos.z - this.z, this.halfWidth * 0.4 + storeys * STOREY);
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
