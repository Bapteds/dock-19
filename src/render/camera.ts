/** Caméra orthographique isométrique, tous les mouvements amortis. */
import { Matrix4, OrthographicCamera, Vector3 } from 'three';
import type { Vec2 } from '../core/types';
import { clamp } from '../core/query';
import { U } from './shared';

const ELEVATION = (43 * Math.PI) / 180;
const DISTANCE = 130;
const ZOOM_MIN = 11;
const ZOOM_MAX = 62;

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
  private quarter = 0;
  private yaw = Math.PI / 4;
  private width = 1;
  private height = 1;
  private trauma = 0;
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
    this.goalView = clamp(this.goalView * Math.exp(-clamp(steps, -4, 4) * 0.14), ZOOM_MIN, ZOOM_MAX);
  }
  setView(view: number): void { this.goalView = clamp(view, ZOOM_MIN, ZOOM_MAX); }
  /** dx > 0 : la vue part vers la droite ; dy > 0 : vers le bas de l'écran. */
  pan(dx: number, dy: number): void {
    const m = this.view / this.height;
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    const v = (dy * m) / Math.sin(ELEVATION);
    this.goal.x = clamp(this.goal.x + dx * m * c + v * s, 0, this.bounds.width);
    this.goal.z = clamp(this.goal.z - dx * m * s + v * c, 0, this.bounds.depth);
  }
  focus(pos: Vec2, instant = false): void {
    this.goal.x = clamp(pos.x, 0, this.bounds.width);
    this.goal.z = clamp(pos.z, 0, this.bounds.depth);
    if (instant) Object.assign(this.target, this.goal);
  }
  drift(dx: number, dz: number): void { this.focus({ x: this.goal.x + dx, z: this.goal.z + dz }); }
  shake(amount: number): void { this.trauma = Math.min(1, this.trauma + amount); }

  update(dt: number): void {
    this.time += dt;
    const k = 1 - Math.exp(-dt * 11);
    this.target.x += (this.goal.x - this.target.x) * k;
    this.target.z += (this.goal.z - this.target.z) * k;
    this.view += (this.goalView - this.view) * (1 - Math.exp(-dt * 9));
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
    if (this.trauma > 0) {
      const a = this.trauma * this.trauma * 0.32 * (this.view / 26), t = this.time * 38;
      cam.position.addScaledVector(this.right, a * Math.sin(t * 1.13 + 1)).addScaledVector(this.up, a * Math.sin(t * 1.71));
      cam.updateMatrixWorld();
    }
    U.uShift.value.set(-this.dir.x / this.dir.y, -this.dir.z / this.dir.y);
  }

  /** Point du sol sous une position normalisée (-1 à 1). */
  ground(nx: number, ny: number): Vec2 {
    const p = new Vector3(nx, ny, -1).unproject(this.camera);
    const t = p.y / this.dir.y;
    return { x: p.x - this.dir.x * t, z: p.z - this.dir.z * t };
  }
}
