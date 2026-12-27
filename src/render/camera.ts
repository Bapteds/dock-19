/** Caméra orthographique isométrique, tous les mouvements amortis. */
import { Matrix4, OrthographicCamera, Vector3 } from 'three';
import type { Vec2 } from '../core/types';
import { clamp } from '../core/query';
import { U } from './shared';

const ELEVATION = (43 * Math.PI) / 180;
const DISTANCE = 130;
const ZOOM_MIN = 11;
const ZOOM_MAX = 62;
/** En ville, on recule assez pour voir les trois rues. */
export const CITY_ZOOM_MAX = 84;
/** Suivi : temps de réponse en secondes, vitesse maximale en m/s, jeu toléré en part de la hauteur visible. */
const FOLLOW_TIME = 0.5;
const FOLLOW_SPEED = 34;
const FOLLOW_SLACK = 0.055;
/** Aller-retour vers l'objectif : départ, arrivée, retour, fin, en secondes. */
const TOUR = [0.15, 0.95, 1.35, 2.2] as const;
/** Recul au milieu du trajet : la rue défile moins vite. */
const TOUR_VIEW = 9;
/** Personnage du joueur : retard de la vue, en secondes. */
const TRACK_TIME = 0.09;
/** Avance vers le curseur : temps de réponse. */
const LEAD_TIME = 0.24;
/** Vue réglée sur la situation : elle s'élargit vite, se resserre sans hâte. Temps de réponse, en secondes. */
const WIDEN_TIME = 0.45, NARROW_TIME = 1.3;
const ease = (t: number) => { const k = clamp(t, 0, 1); return k * k * k * (k * (k * 6 - 15) + 10); };

export class IsoCamera {
  readonly camera = new OrthographicCamera(-1, 1, 1, -1, 1, 340);
  /** Hauteur visible, en mètres. */
  view = 26;
  readonly target = { x: 8, z: 9 };
  /** Du sol vers la caméra. */
  readonly dir = new Vector3();
  readonly right = new Vector3();
  readonly up = new Vector3();
  private goal = { x: 8, z: 9 };
  private goalView = 26;
  private zoomMax = ZOOM_MAX;
  private quarter = 0;
  private yaw = Math.PI / 4;
  private width = 1;
  private height = 1;
  private trauma = 0;
  private velocity = { x: 0, z: 0 };
  /** Vrai quand le suivi conduit `target` : `goal` ne sert plus. */
  private following = false;
  /** Recul en plus quand on suit une voiture lancée, en mètres. */
  private speedView = 0;
  private tour: { from: Vec2; to: Vec2; t: number } | null = null;
  private widerGoal = 0;
  /** Suivi serré du personnage : où il était, avance et retard affichés, écart de départ et part déjà résorbée. Null : pas de suivi. */
  private tracked: { x: number; z: number; lead: Vec2; late: Vec2; from: Vec2; join: number; time: number } | null = null;
  /** Recul d'un tir, en mètres à l'écran. */
  private punch = { x: 0, z: 0 };
  /** Décalage de l'image par les secousses, à ne pas compter dans la visée. */
  private jolt = new Vector3();
  private time = 0;
  private basis = new Matrix4();

  constructor(private bounds: { width: number; depth: number }) {}

  resize(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
  }
  get aspect(): number { return this.width / this.height; }

  rotate(direction: 1 | -1): void { this.quarter -= direction; }
  zoom(delta: number): void {
    // Accepte des crans (±1) comme des deltas de molette bruts (±100).
    const steps = Math.abs(delta) > 10 ? delta / 100 : delta;
    if (this.led) {
      // Première molette de la sortie : elle part de ce qui est affiché, puis la situation ne touche plus à la vue.
      this.goalView += this.speedView;
      this.speedView = this.widerGoal = 0;
      this.led = false;
      this.manual = true;
    }
    this.goalView = clamp(this.goalView * Math.exp(-clamp(steps, -4, 4) * 0.14), ZOOM_MIN, this.zoomMax);
  }
  setView(view: number): void { this.goalView = clamp(view, ZOOM_MIN, this.zoomMax); }
  /** La situation du personnage règle la hauteur de vue, jusqu'à la première molette de la sortie. */
  private led = false;
  private manual = false;
  /** Nouvelle sortie, ou mission sans lui : la molette n'a encore rien dit. */
  reset(): void { this.led = this.manual = false; }
  /** Hauteur de vue voulue par la situation, à chaque image. Sans effet après un geste du joueur. */
  suit(view: number, dt: number): void {
    if (this.manual) return;
    this.led = true;
    this.goalView += (clamp(view, ZOOM_MIN, this.zoomMax) - this.goalView) * (1 - Math.exp(-dt / (view > this.goalView ? WIDEN_TIME : NARROW_TIME)));
  }
  setCity(city: boolean): void {
    this.zoomMax = city ? CITY_ZOOM_MAX : ZOOM_MAX;
    this.setView(this.goalView);
  }
  /** dx > 0 : la vue part vers la droite ; dy > 0 : vers le bas de l'écran. */
  pan(dx: number, dy: number): void {
    const m = this.view / this.height;
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    const v = (dy * m) / Math.sin(ELEVATION);
    this.release();
    this.goal.x = clamp(this.goal.x + dx * m * c + v * s, 0, this.bounds.width);
    this.goal.z = clamp(this.goal.z - dx * m * s + v * c, 0, this.bounds.depth);
  }
  /** La vue s'arrête où elle est, sans élan. */
  private release(): void {
    if (this.following || this.tour || this.tracked) Object.assign(this.goal, this.target);
    this.following = false;
    this.tracked = null;
    this.tour = null;
    this.widerGoal = 0;
    this.velocity.x = this.velocity.z = 0;
  }
  focus(pos: Vec2, instant = false): void {
    this.release();
    this.goal.x = clamp(pos.x, 0, this.bounds.width);
    this.goal.z = clamp(pos.z, 0, this.bounds.depth);
    if (instant) Object.assign(this.target, this.goal);
  }
  drift(dx: number, dz: number): void { this.focus({ x: this.goal.x + dx, z: this.goal.z + dz }); }
  get touring(): boolean { return this.tour !== null; }
  /** Montre `to`, puis revient sur `from`. */
  startTour(from: Vec2, to: Vec2): void {
    this.release();
    this.tour = { from: { ...from }, to: { ...to }, t: 0 };
  }
  endTour(): void { if (this.tour) this.release(); }
  /**
   * Garde le personnage à sa place dans l'image, avec `lead` mètres d'avance vers le curseur. Le retard est calculé pour
   * une cible qui avance droit : il ne dépend pas de la durée de l'image, donc rien ne tremble. En prenant la suite d'un
   * autre mode, la vue garde son écart et le perd en douceur.
   */
  track(pos: Vec2, lead: Vec2, dt: number): void {
    if (this.tour || dt <= 0) return;
    let t = this.tracked;
    if (!t || Math.hypot(pos.x - t.x, pos.z - t.z) > 3) {
      const from = { x: this.target.x - pos.x, z: this.target.z - pos.z };
      this.following = false;
      this.widerGoal = 0;
      t = this.tracked = { x: pos.x, z: pos.z, lead: { x: 0, z: 0 }, late: { x: 0, z: 0 }, from, join: 0, time: clamp(0.45 + Math.hypot(from.x, from.z) * 0.04, 0.45, 1.1) };
    }
    t.join = Math.min(1, t.join + dt / t.time);
    const k = 1 - Math.exp(-dt / LEAD_TIME), keep = Math.exp(-dt / TRACK_TIME), left = 1 - ease(t.join);
    for (const axis of ['x', 'z'] as const) {
      const lag = ((pos[axis] - t[axis]) / dt) * TRACK_TIME;
      t.late[axis] = (t.late[axis] + lag) * keep - lag;
      t.lead[axis] += (lead[axis] - t.lead[axis]) * k;
      t[axis] = pos[axis];
      this.target[axis] = clamp(pos[axis] + t.late[axis] + t.lead[axis] + t.from[axis] * left, 0, axis === 'x' ? this.bounds.width : this.bounds.depth);
    }
    Object.assign(this.goal, this.target);
  }
  /** L'arme du joueur recule : la vue part à l'opposé du tir et revient aussitôt. */
  kick(dx: number, dz: number, amount: number): void {
    this.punch.x -= dx * amount;
    this.punch.z -= dz * amount;
    const l = Math.hypot(this.punch.x, this.punch.z);
    if (l > 0.4) { this.punch.x *= 0.4 / l; this.punch.z *= 0.4 / l; }
  }

  /** Amène la vue vers `pos` sans à-coup, même si `pos` saute d'un homme à l'autre. */
  follow(pos: Vec2, dt: number, wider = 0): void {
    if (this.tour || dt <= 0) return;
    this.widerGoal = this.manual ? 0 : wider;
    if (!this.following) { this.velocity.x = this.velocity.z = 0; this.following = true; this.tracked = null; }
    // Petits pas et tirs sur place ne font pas bouger l'image.
    const slack = this.view * FOLLOW_SLACK;
    const dx = pos.x - this.target.x, dz = pos.z - this.target.z, d = Math.hypot(dx, dz);
    const k = d > slack ? (d - slack) / d : 0;
    this.spring('x', clamp(this.target.x + dx * k, 0, this.bounds.width), dt);
    this.spring('z', clamp(this.target.z + dz * k, 0, this.bounds.depth), dt);
    Object.assign(this.goal, this.target);
  }
  /** Ressort amorti sans dépassement. */
  private spring(axis: 'x' | 'z', goal: number, dt: number): void {
    const w = 2 / FOLLOW_TIME, x = w * dt, decay = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
    const limit = FOLLOW_SPEED * FOLLOW_TIME;
    const change = clamp(this.target[axis] - goal, -limit, limit);
    const aim = this.target[axis] - change;
    const temp = (this.velocity[axis] + w * change) * dt;
    this.velocity[axis] = (this.velocity[axis] - w * temp) * decay;
    this.target[axis] = aim + (change + temp) * decay;
  }
  /** Fige la vue sur place, par exemple en pause. */
  hold(): void { this.widerGoal = 0; if (this.following || this.tracked) this.release(); }
  shake(amount: number): void { this.trauma = Math.min(1, this.trauma + amount); }

  update(dt: number): void {
    this.time += dt;
    const k = 1 - Math.exp(-dt * 11);
    let wide = 0;
    if (this.tour) {
      const { from, to } = this.tour, [a, b, c, d] = TOUR;
      const t = (this.tour.t += Math.min(dt, 0.05));
      const s = t < c ? ease((t - a) / (b - a)) : 1 - ease((t - c) / (d - c));
      this.target.x = this.goal.x = from.x + (to.x - from.x) * s;
      this.target.z = this.goal.z = from.z + (to.z - from.z) * s;
      wide = TOUR_VIEW * 4 * s * (1 - s);
      if (t >= d) this.tour = null;
    } else {
      this.target.x += (this.goal.x - this.target.x) * k;
      this.target.z += (this.goal.z - this.target.z) * k;
    }
    this.speedView += (this.widerGoal - this.speedView) * (1 - Math.exp(-dt * 1.6));
    this.view += (this.goalView + wide + this.speedView - this.view) * (1 - Math.exp(-dt * 9));
    const goalYaw = Math.PI / 4 + (this.quarter * Math.PI) / 2;
    this.yaw += (goalYaw - this.yaw) * (1 - Math.exp(-dt * 8));
    this.trauma = Math.max(0, this.trauma - dt * 2.6);

    const ce = Math.cos(ELEVATION);
    this.dir.set(Math.sin(this.yaw) * ce, Math.sin(ELEVATION), Math.cos(this.yaw) * ce);
    const cam = this.camera;
    const halfH = this.view / 2, halfW = halfH * this.aspect;
    cam.left = -halfW; cam.right = halfW; cam.top = halfH; cam.bottom = -halfH;
    cam.updateProjectionMatrix();
    cam.position.set(this.target.x, 0, this.target.z).addScaledVector(this.dir, DISTANCE);
    cam.up.set(0, 1, 0);
    cam.lookAt(this.target.x, 0, this.target.z);
    cam.updateMatrixWorld();
    this.basis.extractRotation(cam.matrixWorld);
    this.right.setFromMatrixColumn(this.basis, 0);
    this.up.setFromMatrixColumn(this.basis, 1);
    const back = Math.exp(-dt * 13), { punch } = this, size = this.view / 26;
    punch.x *= back; punch.z *= back;
    this.jolt.set(punch.x * size, 0, punch.z * size);
    if (this.trauma > 0) {
      const a = this.trauma * this.trauma * 0.32 * size, t = this.time * 38;
      this.jolt.addScaledVector(this.right, a * Math.sin(t * 1.13 + 1)).addScaledVector(this.up, a * Math.sin(t * 1.71));
    }
    cam.position.add(this.jolt);
    cam.updateMatrixWorld();
    U.uShift.value.set(-this.dir.x / this.dir.y, -this.dir.z / this.dir.y);
  }

  /** Dernière place valide. */
  private safe = { x: 8, z: 9 };
  /** Vue devenue invalide : elle revient à sa dernière place valide, sans élan. Rend vrai si c'était le cas. */
  recover(): boolean {
    const { target, punch, safe } = this;
    if (Number.isFinite(target.x + target.z + this.view + this.yaw + punch.x + punch.z)) { Object.assign(safe, target); return false; }
    Object.assign(target, safe);
    this.release();
    Object.assign(this.goal, safe);
    this.view = this.goalView = 26;
    this.speedView = punch.x = punch.z = 0;
    this.yaw = Math.PI / 4 + (this.quarter * Math.PI) / 2;
    return true;
  }

  /** Sens et règle : `Renderer.cameraYaw`. */
  get angle(): number { return this.yaw; }

  /** Point du sol sous une position normalisée (-1 à 1), sans les secousses : elles ne dévient pas la visée. */
  ground(nx: number, ny: number): Vec2 {
    const p = new Vector3(nx, ny, -1).unproject(this.camera).sub(this.jolt);
    const t = p.y / this.dir.y;
    return { x: p.x - this.dir.x * t, z: p.z - this.dir.z * t };
  }
}
