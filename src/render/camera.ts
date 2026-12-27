/** Caméra orthographique isométrique, tous les mouvements amortis. */
import { Matrix4, OrthographicCamera, Vector3 } from 'three';
import type { Vec2 } from '../core/types';
import { clamp } from '../core/query';
import { U } from './shared';

/** Hauteur de la vue au-dessus de l'horizon : à pied, puis en voiture. */
const ELEVATION = (43 * Math.PI) / 180, DRIVE_ELEVATION = (67 * Math.PI) / 180;
/** Passage de l'une à l'autre, en secondes. */
const TILT_TIME = 1.1;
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

/**
 * Au volant. La voiture reste à cette part du chemin entre le milieu et le bord de l'image, du côté opposé à sa course ; elle y est
 * tout à fait au-delà de `LEAD_PACE` m/s environ. L'avance est un ressort sans rebond : `LEAD_RIDE`, en secondes.
 */
const LEAD_SHARE = 0.58, LEAD_PACE = 5, LEAD_RIDE = 0.45;
/** Hauteur visible à l'arrêt et au plus. Entre les deux : ce qu'il faut pour voir `SIGHT` secondes de route, plus `SIGHT_MORE` mètres. */
const DRIVE_VIEW = 30, DRIVE_VIEW_MAX = 126, SIGHT = 2.5, SIGHT_MORE = 4;
/** Elle recule d'avance, sur la vitesse atteinte dans `AHEAD` secondes à cette accélération ; vite, puis revient sans hâte. En secondes. */
const AHEAD = 0.75, BACK_TIME = 0.32, CLOSE_TIME = 1.9;
/** Caméra qui suit : temps de réponse, retard, et vitesse maximale en rad/s. Elle s'éveille entre ces deux vitesses, en m/s. */
const TURN_TIME = 0.6, TURN_LAG = 0.2, TURN_MAX = Math.PI / 2, TURN_FROM = 15 / 3.6, TURN_FULL = 24 / 3.6;
/** Au départ, elle passe derrière la voiture sans attendre qu'elle roule : temps de réponse, vitesse maximale en rad/s, écart où elle y est. */
const PLACE_TIME = 0.28, PLACE_MAX = 4.2, PLACED = 0.06;
/** Tournée à la main, elle reste ainsi avant de reprendre sa place. */
const TURN_HOLD = 2.5;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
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
  /** Vue aérienne imposée, nord en haut, pour photographier la carte (`CityRenderer.aerial`). Le jeu ne s'en sert pas. */
  air: { x: number; z: number; view: number; lift: number } | null = null;

  constructor(private bounds: { x0: number; z0: number; width: number; depth: number }) {}
  /** La vue ne quitte pas la carte. */
  private onMap(axis: 'x' | 'z', v: number): number { const { x0, z0, width, depth } = this.bounds; return axis === 'x' ? clamp(v, x0, x0 + width) : clamp(v, z0, z0 + depth); }

  resize(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
  }
  get aspect(): number { return this.width / this.height; }

  rotate(direction: 1 | -1): void {
    if (this.free !== null) { this.free -= (direction * Math.PI) / 2; this.freeHold = TURN_HOLD; } else this.quarter -= direction;
  }
  zoom(delta: number): void {
    // Accepte des crans (±1) comme des deltas de molette bruts (±100).
    const steps = Math.abs(delta) > 10 ? delta / 100 : delta;
    if (this.riding) { this.wheelView = clamp((this.wheelView ?? this.driveView) * Math.exp(-clamp(steps, -4, 4) * 0.14), ZOOM_MIN, DRIVE_VIEW_MAX); return; }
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
    const v = (dy * m) / this.dir.y;
    this.release();
    this.goal.x = this.onMap('x', this.goal.x + dx * m * c + v * s);
    this.goal.z = this.onMap('z', this.goal.z - dx * m * s + v * c);
  }
  /** La vue s'arrête où elle est, sans élan. */
  private release(): void {
    if (this.following || this.tour || this.tracked || this.driven) Object.assign(this.goal, this.target);
    this.following = false;
    this.tracked = this.driven = null;
    this.tour = null;
    this.widerGoal = 0;
    this.velocity.x = this.velocity.z = 0;
  }
  focus(pos: Vec2, instant = false): void {
    this.release();
    this.goal.x = this.onMap('x', pos.x);
    this.goal.z = this.onMap('z', pos.z);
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
      this.driven = null;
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
      this.target[axis] = this.onMap(axis, pos[axis] + t.late[axis] + t.lead[axis] + t.from[axis] * left);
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

  // --- Au volant ---------------------------------------------------------------------------

  /** Dans une voiture : la vue plonge, et la molette ne vaut que pour ce trajet. */
  private riding = false;
  private tilt = 0;
  /** Hauteur de vue réglée par la vitesse, et celle de la molette, qui passe avant. */
  private driveView = DRIVE_VIEW;
  private wheelView: number | null = null;
  /** Temps pendant lequel le changement de hauteur reste lent, après être monté ou descendu. */
  private settle = 0;
  /** Avance de la vue sur la voiture, son élan, vitesse lissée, celle de l'image d'avant et accélération. */
  private driven: { lead: Vec2; pace: Vec2; speed: number; last: number; push: number } | null = null;
  /** Angle libre de la caméra qui suit, sa vitesse, et le temps avant qu'elle reprenne la main. Null : quarts de tour. */
  private free: number | null = null;
  private spin = 0;
  private freeHold = 0;
  private placed = false;
  private waiting = false;
  private home = 8;

  get driving(): boolean { return this.riding; }
  /** Part de la vue de conduite, de 0 à 1. */
  get dive(): number { return ease(this.tilt); }
  /** Pente de la plongée en voiture : ce que l'on abaisse ne dépend pas du passage en cours. */
  static readonly driveSlope = Math.tan(DRIVE_ELEVATION);

  ride(on: boolean): void {
    if (on === this.riding) return;
    this.riding = on;
    this.settle = 1.5;
    this.wheelView = null;
    if (on) { this.driveView = Math.max(this.view, DRIVE_VIEW); return; }
    // À pied : la vue repart de sa hauteur et se resserre d'elle-même, sauf si la molette avait choisi avant de monter.
    if (!this.manual) this.goalView = clamp(this.view, ZOOM_MIN, this.zoomMax);
    this.speedView = this.widerGoal = 0;
    this.turnAlone(false);
  }
  /** `false` : retour au quart de tour le plus proche. */
  private turnAlone(on: boolean): void {
    if (on === (this.free !== null)) return;
    if (on) { this.free = this.yaw; this.spin = this.freeHold = 0; this.placed = this.waiting = false; return; }
    this.quarter = Math.round((this.yaw - Math.PI / 4) / (Math.PI / 2));
    this.free = null;
    this.home = 2.6;
  }

  /**
   * Accompagne la voiture. `pos` et `vel` viennent de l'image, déjà sans marches : la voiture ne quitte jamais sa place à l'écran d'un
   * coup, seule l'avance est lissée. Tout suit la vitesse au sol, jamais le nez. `turn` : la caméra tourne derrière elle.
   */
  drive(pos: Vec2, vel: Vec2, dt: number, turn: { on: boolean; still: boolean; heading: number }): void {
    if (this.tour || dt <= 0) return;
    let d = this.driven;
    if (!d) {
      const lead = { x: this.target.x - pos.x, z: this.target.z - pos.z };
      this.following = false;
      this.tracked = null;
      this.widerGoal = 0;
      d = this.driven = { lead, pace: { x: 0, z: 0 }, speed: Math.hypot(vel.x, vel.z), last: Math.hypot(vel.x, vel.z), push: 0 };
    }
    const speed = Math.hypot(vel.x, vel.z), ux = speed > 0.01 ? vel.x / speed : 0, uz = speed > 0.01 ? vel.z / speed : 0;
    // Direction à l'écran, et distance au sol du milieu au bord de l'ovale inscrit dans l'image, pour 1 m de hauteur de vue.
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw), slope = Math.sin(DRIVE_ELEVATION);
    const sx = ux * c - uz * s, sy = -(ux * s + uz * c) * slope, wide = this.aspect / 2;
    const oval = speed > 0.01 ? 1 / Math.hypot(sx / wide, sy / 0.5) : 0.6;
    const near = 1 - Math.exp(-((speed / LEAD_PACE) ** 1.5)), length = LEAD_SHARE * oval * this.view * near;
    const goal = { x: ux * length, z: uz * length }, w = 2 / LEAD_RIDE, x = w * dt, decay = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
    for (const axis of ['x', 'z'] as const) {
      const change = d.lead[axis] - goal[axis], temp = (d.pace[axis] + w * change) * dt;
      d.pace[axis] = (d.pace[axis] - w * temp) * decay;
      d.lead[axis] = goal[axis] + (change + temp) * decay;
      this.target[axis] = this.onMap(axis, pos[axis] + d.lead[axis]);
    }
    Object.assign(this.goal, this.target);

    // Le point où elle sera dans `SIGHT` secondes doit tenir dans l'image, là où est vraiment la vue, retard compris.
    d.push += (clamp((speed - d.last) / dt, 0, 15) - d.push) * (1 - Math.exp(-dt / 0.12));
    d.last = speed;
    d.speed += (speed - d.speed) * (1 - Math.exp(-dt / (speed > d.speed ? 0.05 : CLOSE_TIME)));
    const reach = SIGHT * (d.speed + d.push * AHEAD) + SIGHT_MORE * Math.min(1, speed / 4), qx = pos.x + ux * reach - this.target.x, qz = pos.z + uz * reach - this.target.z;
    const need = speed > 1 ? Math.max(Math.abs(qx * c - qz * s) / wide, Math.abs(qx * s + qz * c) * slope * 2) : 0, view = Math.min(DRIVE_VIEW_MAX, Math.pow(DRIVE_VIEW ** 6 + need ** 6, 1 / 6));
    this.driveView += (view - this.driveView) * (1 - Math.exp(-dt / (view > this.driveView ? BACK_TIME : CLOSE_TIME)));

    this.turnAlone(turn.on);
    if (this.free === null) return;
    this.freeHold = Math.max(0, this.freeHold - dt);
    if (this.freeHold > 0) { this.spin = 0; return; }
    // Un arrêt la rend de nouveau libre de se replacer, dès que la voiture repart en avant.
    if (this.placed && speed < 0.3) this.waiting = true;
    if (this.waiting && speed > 0.8 && !turn.still) this.placed = this.waiting = false;
    if (!this.placed) {
      const off = wrap((speed > TURN_FROM ? Math.atan2(vel.x, vel.z) : turn.heading) + Math.PI - this.free);
      this.placed = Math.abs(off) < PLACED;
      const rate = turn.still ? 0 : clamp(off / PLACE_TIME, -PLACE_MAX, PLACE_MAX);
      this.spin += (rate - this.spin) * (1 - Math.exp(-dt / 0.1));
      this.free += this.spin * dt;
      return;
    }
    const awake = turn.still ? 0 : clamp((speed - TURN_FROM) / (TURN_FULL - TURN_FROM), 0, 1);
    const off = wrap(Math.atan2(vel.x, vel.z) + Math.PI - this.free), rate = clamp(off / TURN_TIME, -TURN_MAX, TURN_MAX) * awake;
    this.spin += (rate - this.spin) * (1 - Math.exp(-dt / TURN_LAG));
    this.free += this.spin * dt;
  }

  /** Amène la vue vers `pos` sans à-coup, même si `pos` saute d'un homme à l'autre. */
  follow(pos: Vec2, dt: number, wider = 0): void {
    if (this.tour || dt <= 0) return;
    this.widerGoal = this.manual ? 0 : wider;
    if (!this.following) { this.velocity.x = this.velocity.z = 0; this.following = true; this.tracked = this.driven = null; }
    // Petits pas et tirs sur place ne font pas bouger l'image.
    const slack = this.view * FOLLOW_SLACK;
    const dx = pos.x - this.target.x, dz = pos.z - this.target.z, d = Math.hypot(dx, dz);
    const k = d > slack ? (d - slack) / d : 0;
    this.spring('x', this.onMap('x', this.target.x + dx * k), dt);
    this.spring('z', this.onMap('z', this.target.z + dz * k), dt);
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
  hold(): void { this.widerGoal = 0; if (this.driven) this.driven.pace.x = this.driven.pace.z = 0; if (this.following || this.tracked) this.release(); }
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
    this.settle = Math.max(0, this.settle - dt);
    const height = this.riding ? this.wheelView ?? this.driveView : this.goalView;
    this.view += (height + wide + this.speedView - this.view) * (1 - Math.exp(-dt * (9 + (this.driven ? 9 * Math.min(1, this.driven.speed / 6) : 0) - 6.5 * Math.min(1, this.settle) * (this.driven ? Math.max(0, 1 - this.driven.speed / 6) : 1))));
    this.home += (8 - this.home) * (1 - Math.exp(-dt * 0.8));
    const goalYaw = Math.PI / 4 + (this.quarter * Math.PI) / 2;
    if (this.free === null) this.yaw += (goalYaw - this.yaw) * (1 - Math.exp(-dt * this.home));
    else this.yaw += (this.free - this.yaw) * (this.freeHold > 0 ? 1 - Math.exp(-dt * 8) : 1 - Math.exp(-dt * 20));
    this.trauma = Math.max(0, this.trauma - dt * 2.6);

    this.tilt = clamp(this.tilt + (this.riding ? dt : -dt) / TILT_TIME, 0, 1);
    const { air } = this;
    if (air) { this.target.x = air.x; this.target.z = air.z; this.view = air.view; this.yaw = this.trauma = 0; }
    const lift = air ? air.lift : ELEVATION + (DRIVE_ELEVATION - ELEVATION) * ease(this.tilt), ce = Math.cos(lift);
    this.dir.set(Math.sin(this.yaw) * ce, Math.sin(lift), Math.cos(this.yaw) * ce);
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
    this.driveView = DRIVE_VIEW;
    this.free = null;
    this.speedView = this.spin = punch.x = punch.z = 0;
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
