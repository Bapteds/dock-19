/**
 * Visée du personnage : ce que le tir ou le coup rencontrera, et comment le montrer. La cible et la chance
 * viennent de `directAim`, la fonction du tir lui-même ; les murs de `stopsShot`, les carrosseries de leurs dimensions.
 */
import type { Frame } from '../app/api';
import { directAim, steadiness, type DirectAim } from '../core/combat/direct';
import { areHostile, clamp, distance } from '../core/query';
import type { MapDef, Unit, Vec2, Vehicle } from '../core/types';
import { stopsShot } from '../core/world';
import { ASSETS, COMBAT, WEAPONS, type WeaponData } from '../data';
import type { HeroPose } from './avatar';
import { shown } from './characters';
import { SHAPE, type Marks, type Rgb } from './marks';
import { U } from './shared';

/** `libre` : rien à toucher, mais à portée. `loin` : trop loin. `obstacle` : quelque chose arrête la balle avant. */
export type AimState = 'cible' | 'libre' | 'loin' | 'obstacle';
const FREE: Rgb = [0.86, 0.95, 1], LOCK: Rgb = [1, 0.2, 0.12], OFF: Rgb = [0.5, 0.56, 0.64], STOP: Rgb = [1, 0.5, 0.12];
/** Départ et pas du rayon : ceux d'une balle dans `combat/attack.ts`. */
const RAY_START = 1.5, RAY_STEP = 0.2;
/** Demi-largeur d'un corps sous le curseur, en mètres, et sa hauteur. */
const BODY = 0.42, TALL = 1.8;

const rangeOf = (u: Unit, w: WeaponData) => (w.melee ? w.rangeMax : w.rangeMax * (1 + u.stats.mods.portee));
/** Sans une cartouche, il reste les poings, comme dans la simulation. */
export const armOf = (u: Unit): WeaponData => (!WEAPONS[u.weapon.id].melee && u.weapon.ammo + u.weapon.reserve <= 0 ? WEAPONS.poings : WEAPONS[u.weapon.id]);

/**
 * Le curseur est sur la poitrine d'un homme : le sol, derrière lui, est un mètre plus loin. On rend alors ses pieds.
 * `g` : point du sol sous le curseur. Une soustraction par homme, pas de projection.
 */
export function onBody(frame: Frame, g: Vec2): Vec2 {
  const { mission, crowd } = frame.state, { x: sx, y: sz } = U.uShift.value, long = sx * sx + sz * sz;
  let best = BODY, found: Vec2 | null = null;
  const test = (p: Vec2, tall: number) => {
    const dx = g.x - p.x, dz = g.z - p.z;
    if (Math.abs(dx) > 3 || Math.abs(dz) > 3) return;
    const h = clamp((dx * sx + dz * sz) / long, 0, tall), d = Math.hypot(dx - sx * h, dz - sz * h);
    if (d < best) { best = d; found = p; }
  };
  for (const u of mission?.units ?? []) {
    if (u.faction === 'equipe' || u.life !== 'actif' || !u.visible || u.vehicleId !== null) continue;
    test(shown(u, frame.alpha), u.crouched ? 1.15 : TALL);
  }
  for (const w of crowd.walkers) test(shown(w, frame.alpha), TALL);
  return found ? { x: (found as Vec2).x, z: (found as Vec2).z } : g;
}

/** Distance où le rayon entre dans une carrosserie, ou l'infini. */
function toCar(v: Vehicle, alpha: number, from: Vec2, dx: number, dz: number): number {
  const p = shown(v, alpha), [w, , l] = ASSETS[v.model].size, s = Math.sin(p.heading), c = Math.cos(p.heading), ox = from.x - p.x, oz = from.z - p.z;
  let near = 0, far = Infinity;
  for (const [o, d, half] of [[ox * s + oz * c, dx * s + dz * c, l / 2], [ox * c - oz * s, dx * c - dz * s, w / 2]]) {
    if (Math.abs(d) < 1e-9) { if (Math.abs(o) > half) return Infinity; continue; }
    const a = (-half - o) / d, b = (half - o) / d;
    near = Math.max(near, Math.min(a, b)); far = Math.min(far, Math.max(a, b));
  }
  return near <= far ? near : Infinity;
}

export class Aim {
  state: AimState = 'libre';
  chance = 0;
  /** Présence de la ligne et du réticule, de 0 à 1. */
  private show = 0;
  private strong = 0;
  private lock = 0;

  /** `at` : point visé au sol. `cursor` : endroit du sol sous le curseur, où se dessine le réticule. */
  update(frame: Frame, map: MapDef, hero: HeroPose | null, at: Vec2 | null, cursor: Vec2 | null, yaw: number, realDt: number, marks: Marks, over: Marks): void {
    const on = frame.view.control === 'direct' && !!hero?.direct && !!at;
    const k = 1 - Math.exp(-realDt / 0.06);
    this.show = on ? this.show + (1 - this.show) * k : 0;
    if (!on || !hero || !at || !cursor) { this.strong = this.lock = 0; return; }
    this.strong += ((hero.ready ? 1 : 0) - this.strong) * k;
    const { unit: u } = hero, w = armOf(u), range = rangeOf(u, w), from = { x: hero.x, z: hero.z };
    const gap = Math.max(0.01, distance(from, at)), dx = (at.x - from.x) / gap, dz = (at.z - from.z) / gap;
    const shot = directAim(frame.state, map, u);
    const walker = shot.walkerId === null ? null : frame.state.crowd.walkers.find((p) => p.id === shot.walkerId);
    const prey = shot.target ?? walker, target = prey ? shown(prey, frame.alpha) : null;
    if (w.melee) this.melee(frame, hero, range, target, cursor, yaw, marks, over);
    else this.gun(frame, map, hero, range, shot, target, from, cursor, gap, dx, dz, yaw, marks, over);
    this.lock += ((this.state === 'cible' ? 1 : 0) - this.lock) * k;
  }

  private gun(
    frame: Frame, map: MapDef, hero: HeroPose, range: number, shot: DirectAim, target: Vec2 | null,
    from: Vec2, cursor: Vec2, gap: number, dx: number, dz: number, yaw: number, marks: Marks, over: Marks,
  ): void {
    const { state } = frame, cell = { cx: 0, cz: 0 };
    // Mur ou couverture haute, puis carrosserie.
    let stop = Infinity;
    for (let d = RAY_START; d < Math.min(gap, range); d += RAY_STEP) {
      cell.cx = Math.floor(from.x + dx * d); cell.cz = Math.floor(from.z + dz * d);
      if (stopsShot(state, map, cell)) { stop = d; break; }
    }
    for (const v of state.traffic.vehicles) {
      if (Math.abs(v.pos.x - from.x) > range + 6 || Math.abs(v.pos.z - from.z) > range + 6 || v.id === (shot.target?.vehicleId ?? -1)) continue;
      const d = toCar(v, frame.alpha, from, dx, dz);
      if (d > RAY_START && d < Math.min(gap, stop, range)) stop = d;
    }
    // Une cible retenue est à portée et en vue : la simulation l'a vérifié, coins compris.
    const wall = !target && stop < gap;
    this.state = target ? 'cible' : wall ? 'obstacle' : gap > range ? 'loin' : 'libre';
    this.chance = shot.hit?.chance ?? 0;
    const good = this.state === 'cible' || this.state === 'libre', color = this.state === 'cible' ? LOCK : good ? FREE : OFF;
    const end = wall ? Math.min(gap, stop) : Math.min(gap, range), px = U.uPx.value, s = this.show;

    // Ligne de tir : pleine jusqu'où la balle va, pointillée au-delà.
    const line = (a: number, b: number, alpha: number, dotted: number) => {
      if (b - a < 0.1) return;
      const m = (a + b) / 2;
      marks.add(SHAPE.beam, from.x + dx * m, 0.09, from.z + dz * m, Math.max(0.07, px * 3), b - a, Math.atan2(dx, dz), color, alpha, dotted);
    };
    line(0.75, end, s * (0.12 + 0.6 * this.strong), 0);
    line(end, gap, s * (0.1 + 0.3 * this.strong), 1);
    if (wall && end < gap) over.add(SHAPE.cross, from.x + dx * end, 0.1, from.z + dz * end, px * 20, px * 20, yaw, STOP, s * (0.35 + 0.65 * this.strong));
    else if (this.state === 'loin') over.add(SHAPE.bar, from.x + dx * end, 0.1, from.z + dz * end, px * 26, px * 14, Math.atan2(dx, dz), FREE, s * (0.35 + 0.6 * this.strong));
    this.reticle(over, cursor, yaw, color, good, hero.speed, 1 - steadiness(state, hero.unit));
    if (target) this.ring(marks, target, color, shot.hit ? shot.hit.chance : -1);
  }

  private melee(frame: Frame, hero: HeroPose, range: number, target: Vec2 | null, cursor: Vec2, yaw: number, marks: Marks, over: Marks): void {
    let near = 5;
    for (const u of frame.state.mission?.units ?? []) {
      if (u.life === 'actif' && u.visible && areHostile(hero.unit, u)) near = Math.min(near, distance(hero, u.pos));
    }
    this.state = target ? 'cible' : 'libre';
    this.chance = 0;
    // L'arc apparaît quand il lève le bras, ou quand un ennemi approche.
    const s = this.show * Math.max(this.strong, near < 5 ? 0.75 : 0), size = (range + 0.2) * 2;
    if (s > 0.02) marks.add(SHAPE.sector, hero.x, 0.085, hero.z, size, size, hero.heading, target ? LOCK : FREE, s * (target ? 1 : 0.7), (COMBAT.shield.angleDeg * Math.PI) / 180);
    this.reticle(over, cursor, yaw, target ? LOCK : FREE, true, 0, 0);
    if (target) this.ring(marks, target, LOCK, -1);
  }

  private reticle(over: Marks, at: Vec2, yaw: number, color: Rgb, good: boolean, speed: number, recoil: number): void {
    const px = U.uPx.value;
    // En marche ou juste après un tir, on vise moins bien : les branches s'écartent. Sur une cible, elles se resserrent.
    const size = px * (34 + Math.min(10, speed * 2.6) + 22 * recoil - 7 * this.lock);
    over.add(SHAPE.reticle, at.x, 0.1, at.z, size, size, yaw, color, this.show * (0.72 + 0.28 * Math.max(this.strong, this.lock)), good ? 0 : 1);
  }
  /** Aux pieds de la cible. L'arc se remplit avec la chance de toucher. */
  private ring(marks: Marks, p: Vec2, color: Rgb, chance: number): void {
    const a = this.show * (0.55 + 0.45 * this.strong);
    if (chance >= 0) marks.add(SHAPE.arc, p.x, 0.086, p.z, 1.62, 1.62, Math.PI, color, a, chance);
    else marks.add(SHAPE.dotted, p.x, 0.086, p.z, 1.5, 1.5, 0, color, a, 0);
  }
}
