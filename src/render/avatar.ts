/**
 * Le personnage du joueur à l'écran. `Hero` : place prédite, direction des jambes, geste du buste. `Puppet` : squelette en
 * deux couches, jambes d'un côté, buste de l'autre, à partir des mêmes clips que tout le monde.
 */
import {
  AnimationClip, LoopRepeat, Matrix4, Quaternion, Vector3, type AnimationAction, type AnimationMixer, type Interpolant, type KeyframeTrack, type Object3D,
} from 'three';
import type { Frame } from '../app/api';
import { isPhoneOut } from '../core/phone/read';
import { createPredictor, playerUnit } from '../core/player';
import { intentOf } from '../core/player/move';
import { angleDelta, clamp } from '../core/query';
import type { MapDef, Unit, Vec2 } from '../core/types';
import { WEAPONS } from '../data';
import { GRIP_AT, GRIP_TURN } from './phone';

/** Os du buste : le reste (bassin, jambes, pieds) suit la marche. */
const UPPER = /^(Torso|Chest|Neck|Head|Shoulder|UpperArm|LowerArm|Wrist|Index|Middle|Ring|Pinky|Thumb)/;
const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** Part du chemin à faire en `dt` pour un temps de réponse de `time` secondes. */
const ease = (dt: number, time: number) => 1 - Math.exp(-dt / time);

// --- Place et gestes -------------------------------------------------------------------------

/** Un écart de plus de tant de mètres entre la vitesse et le trajet affiché est un saut : il est étalé. */
const JOLT = 0.012;
const JOLT_TIME = 0.07;
/** Après un tir ou un coup, il garde la garde haute pendant ce temps. */
const ALERT = 0.7;

/** Gestes qui prennent les deux mains : le téléphone attend. */
const BUSY = new Set<Unit['action']>(['soigne', 'fouille', 'porte', 'lance', 'panique', 'recharge']);

export interface Gesture { clip: string; /** 0 à 1. */ at: number }
export interface HeroPose {
  unit: Unit;
  x: number; z: number;
  /** Regard et arme. */
  heading: number;
  /** Bassin et jambes. */
  legs: number;
  /** Trajet réel au sol, m/s. */
  vx: number; vz: number; speed: number;
  /** Arme levée. */
  ready: boolean;
  crouch: number;
  /** Il pivote sur place : petits pas. */
  turning: boolean;
  upper: string;
  gesture: Gesture | null;
  /** Téléphone en main : il lit l'écran, ou le tient à l'oreille. Null : rangé, l'arme est là. */
  phone: 'regarde' | 'appelle' | null;
  /** Conduit au clavier : les pas et la visée viennent d'ici. Sinon, il suit un ordre comme les autres. */
  direct: boolean;
}

export class Hero {
  pose: HeroPose | null = null;
  private predictor = createPredictor();
  private offset: Vec2 = { x: 0, z: 0 };
  private seen: { x: number; z: number; vx: number; vz: number } | null = null;
  /** Dernière direction demandée. */
  private way: Vec2 = { x: 0, z: 0 };
  private turning = false;
  private crouch = 0;
  private alert = 0;
  private gesture: { clip: string; t: number; time: number } | null = null;
  private side = false;

  clear(): void { this.pose = this.seen = this.gesture = null; this.alert = 0; }

  /** Repart de zéro, prédiction comprise. */
  renew(): void { this.clear(); this.predictor = createPredictor(); }

  /** Tir : l'arme sort du repos et reste levée un moment. */
  fired(clip: string | null): void {
    this.alert = ALERT;
    if (clip) this.gesture = { clip, t: 0, time: 0.42 };
  }
  struck(blade: boolean, interval: number): void {
    this.alert = ALERT;
    this.side = !this.side;
    // Le coup est déjà porté dans la simulation : le geste démarre lancé.
    this.gesture = { clip: blade ? 'Sword_Slash' : this.side ? 'Punch_Left' : 'Punch_Right', t: 0.12, time: Math.min(0.66, interval) };
  }

  /** Une fois par image, avant la caméra. `pace` : durée d'animation, plus courte pendant un arrêt sur un coup. */
  update(frame: Frame | null, map: MapDef, realDt: number, pace: number): HeroPose | null {
    const unit = frame && playerUnit(frame.state);
    const seen = unit ? this.predictor.update(frame!.state, map, frame!.alpha, realDt) : null;
    if (!frame || !unit || !seen || unit.life === 'parti') { this.clear(); return null; }
    const { state } = frame, held = isPhoneOut(state), intent = held ? intentOf(state) : state.player.intent, dt = state.time.paused ? 0 : realDt;
    const direct = unit.life === 'actif' && unit.vehicleId === null && unit.order === null;

    // Ce que la vitesse n'explique pas est un saut (coin de mur, poussée) : le corps le rattrape en douceur.
    const old = this.pose, was = this.seen, o = this.offset, v = seen.velocity;
    if (was && direct && realDt > 0) {
      const ex = seen.pos.x - was.x - ((v.x + was.vx) / 2) * dt, ez = seen.pos.z - was.z - ((v.z + was.vz) / 2) * dt;
      const e = Math.hypot(ex, ez), free = JOLT + 0.3 * Math.hypot(v.x - was.vx, v.z - was.vz) * dt;
      if (e > 1.5) o.x = o.z = 0;
      else if (e > free) { o.x -= ex * (1 - free / e); o.z -= ez * (1 - free / e); }
      const still = intent.move.x === 0 && intent.move.z === 0;
      if (!still) this.way = { x: intent.move.x, z: intent.move.z };
      // Touche lâchée au milieu d'un pas : la simulation l'arrête quelques centimètres plus tôt que l'image. Il ne recule
      // pas pour autant ; l'écart reste jusqu'à ce qu'il reparte.
      if (still && old) {
        const back = (seen.pos.x + o.x - old.x) * this.way.x + (seen.pos.z + o.z - old.z) * this.way.z;
        if (back < 0 && back > -0.3) { o.x -= back * this.way.x; o.z -= back * this.way.z; }
      }
      const keep = (still && Math.hypot(o.x, o.z) < 0.2 ? 1 : Math.exp(-realDt / JOLT_TIME)) * Math.min(1, 0.4 / Math.max(1e-6, Math.hypot(o.x, o.z)));
      o.x *= keep; o.z *= keep;
    } else o.x = o.z = 0;
    this.seen = { x: seen.pos.x, z: seen.pos.z, vx: v.x, vz: v.z };
    const x = seen.pos.x + o.x, z = seen.pos.z + o.z;

    let vx = old?.vx ?? 0, vz = old?.vz ?? 0;
    if (old && dt > 0) {
      // Les pieds suivent le trajet affiché : contre un mur, il ne court pas sur place.
      const k = ease(dt, 0.045), gap = Math.hypot(x - old.x, z - old.z) < 1.5;
      vx += ((gap ? (x - old.x) / dt : 0) - vx) * k;
      vz += ((gap ? (z - old.z) / dt : 0) - vz) * k;
    }
    const speed = Math.hypot(vx, vz);

    this.alert = Math.max(0, this.alert - dt);
    const melee = WEAPONS[unit.weapon.id].melee;
    const ready = direct && (intent.aiming || intent.attack || this.alert > 0 || unit.action === 'vise' || unit.action === 'tire');
    this.crouch += ((unit.crouched || (direct && intent.crouch) ? 1 : 0) - this.crouch) * ease(dt, 0.08);

    const heading = seen.heading;
    let legs = old?.legs ?? heading, goal = legs, quick = 0.075;
    if (speed > 0.4) {
      this.turning = false;
      const way = Math.atan2(vx, vz), off = angleDelta(heading, way);
      // Course sans tirer : les jambes vont tout droit, le buste se tourne autant qu'il peut. Sinon le bassin s'ouvre à
      // moitié vers la marche, et les clips de côté et de recul font le reste, sans jamais retourner les jambes.
      goal = !direct || (intent.run && !intent.crouch && !ready) ? way : heading + 0.6 * Math.sin(2 * off);
      quick = 0.09;
    } else {
      const off = Math.abs(angleDelta(legs, heading));
      if (off > (ready ? 0.55 : 0.85)) this.turning = true;
      else if (off < 0.12) this.turning = false;
      if (this.turning) goal = heading;
      quick = 0.11;
    }
    legs += angleDelta(legs, goal) * ease(dt, quick);

    if (this.gesture && (this.gesture.t += pace) >= this.gesture.time) this.gesture = null;
    let gesture: Gesture | null = this.gesture && { clip: this.gesture.clip, at: this.gesture.t / this.gesture.time };
    const working = unit.actionTotal > 0 && unit.actionLeft > 0 ? 1 - unit.actionLeft / unit.actionTotal : -1;
    if (working >= 0 && unit.action === 'recharge') gesture = { clip: 'reload', at: working };

    const { call } = state.phone, phone = !held || gesture || BUSY.has(unit.action) ? null
      : call && (call.stage !== 'sonne' || call.direction === 'sortant') ? 'appelle' : 'regarde';

    this.pose = {
      unit, x, z, heading, legs, vx, vz, speed, ready, crouch: this.crouch, turning: this.turning, gesture, phone, direct,
      upper: phone ? (speed > 0.6 ? 'pas' : 'Idle_Neutral') : upperFor(unit, ready, melee, speed, intent.run),
    };
    return this.pose;
  }
}

/** Buste au repos ou en garde. `pas` : il balance avec la marche. */
function upperFor(u: Unit, ready: boolean, melee: boolean, speed: number, run: boolean): string {
  const { twoHanded } = WEAPONS[u.weapon.id];
  if (u.action === 'soigne' || u.action === 'fouille') return 'Interact';
  if (ready) return melee ? 'Idle_Sword' : twoHanded ? 'long_aim' : 'Idle_Gun_Pointing';
  if (speed > 0.6 && !(twoHanded && !run)) return 'pas';
  return twoHanded ? 'Idle_Gun' : melee && u.weapon.id !== 'batte' ? 'Idle_Neutral' : melee ? 'Idle_Sword' : 'Idle_Gun';
}

// --- Squelette en deux couches ------------------------------------------------------------------

/**
 * Pas des clips. `x`, `z` : trajet du corps pendant un cycle, en mètres, x vers sa gauche. `shift` : décalage qui pose le
 * même pied au même moment que `Run`. Mesurés sur les pieds de `animations_m.glb`.
 */
const STEPS: Record<string, { x: number; z: number; shift: number }> = {
  Walk: { x: 0, z: 1.83, shift: 0.69 }, Run: { x: 0, z: 2.48, shift: 0 }, Run_Back: { x: 0, z: -2.5, shift: 0.94 },
  Run_Left: { x: 2.48, z: 0, shift: 0.5 }, Run_Right: { x: -2.48, z: 0, shift: 0 },
};
/** Répartition de la torsion du buste, du ventre à la poitrine : elle s'enroule au lieu de casser. */
const TWIST = [['Abdomen', 0.4], ['Torso', 0.35], ['Chest', 0.25]] as const;
const UP = new Vector3(0, 1, 0);
/** Hauteur perdue en marchant accroupi. Les genoux plient d'autant. */
const SQUAT = 0.27;
const TOUCHED = ['Body', 'Abdomen', 'Torso', 'Chest', 'UpperLegL', 'LowerLegL', 'UpperLegR', 'LowerLegR'] as const;

/**
 * Téléphone en main. Place par rapport à la tête, à sa droite, au-dessus, devant ; puis vers où regardent l'écran (`face`) et le haut
 * de l'appareil (`top`), et de quel côté part le coude. Un peu à droite : de dos, il dépasse de l'épaule.
 */
interface Hold { at: Vector3; face: Vector3; top: Vector3; elbow: Vector3 }
const READ: Hold = { at: new Vector3(0.14, -0.15, 0.42), face: new Vector3(-0.1, 0.92, -0.38), top: new Vector3(0, 0.4, 0.9), elbow: new Vector3(0.6, -1, -0.05) };
const EAR: Hold = { at: new Vector3(0.165, 0.05, 0.07), face: new Vector3(-1, 0.1, 0.1), top: new Vector3(0, 0.85, -0.5), elbow: new Vector3(0.75, -0.8, 0.35) };
/** Durées, en secondes : lever, ranger, ranger pour viser, passer de l'écran à l'oreille. */
const LIFT = 0.32, DROP = 0.24, DROP_FAST = 0.1, TO_EAR = 0.36;
/** Le clip `film` referme les doigts sur un appareil. */
const FINGERS = /^(Index|Middle|Ring|Pinky|Thumb)\dR$/;

const halves = new WeakMap<Map<string, AnimationClip>, Map<string, AnimationClip>>();
function half(clips: Map<string, AnimationClip>, name: string, upper: boolean): AnimationClip | null {
  let set = halves.get(clips);
  if (!set) halves.set(clips, (set = new Map()));
  const key = `${name}${upper ? '+' : '-'}`;
  let clip = set.get(key);
  const source = clips.get(name);
  if (!clip && source) set.set(key, (clip = new AnimationClip(key, source.duration, source.tracks.filter((t) => UPPER.test(t.name) === upper))));
  return clip ?? null;
}

/** `waist` : bassin et ventre du clip d'origine, pour le buste. */
interface Layer { action: AnimationAction; weight: number; goal: number; free: number; waist: Interpolant[] }

export class Puppet {
  private lower = new Map<string, Layer>();
  private upper = new Map<string, Layer>();
  private phase = 0;
  private local = { x: 0, z: 0 };
  private step = 0;
  private kick = 0;
  private bones = new Map<string, Object3D>();
  private kept = new Map<Object3D, { p: Vector3; q: Quaternion }>();
  private ankles: { thigh: Object3D; shin: Object3D; foot: Object3D; length: number; at: Vector3 }[] = [];
  private gesture = '';
  /** Bras levé, et part du chemin vers l'oreille, de 0 à 1. */
  private held = 0;
  private ear = 0;
  private arm: { upper: Object3D; lower: Object3D; wrist: Object3D; neck: Object3D; head: Object3D; fingers: { bone: Object3D; q: Quaternion }[] } | null = null;

  constructor(private body: Object3D, private mixer: AnimationMixer, private clips: Map<string, AnimationClip>) {
    for (const name of [...TOUCHED, 'FootL', 'FootR']) {
      const b = body.getObjectByName(name);
      if (b) this.bones.set(name, b);
    }
  }

  recoil(power: number): void { this.kick = Math.max(this.kick, power); }

  /** Rend le squelette aux animations ordinaires. */
  release(): void {
    this.restore();
    for (const set of [this.lower, this.upper]) {
      for (const l of set.values()) l.action.stop();
      set.clear();
    }
  }

  private want(set: Map<string, Layer>, name: string, goal: number): void {
    if (goal <= 0.001) return;
    let l = set.get(name);
    if (!l) {
      const clip = half(this.clips, name, set === this.upper);
      if (!clip) return;
      const action = this.mixer.clipAction(clip);
      action.reset().setLoop(LoopRepeat, Infinity).play();
      // Le temps de chaque clip est posé à la main : jambes et bras restent en phase.
      action.timeScale = 0;
      const waist = set !== this.upper ? [] : ['Body.quaternion', 'Abdomen.quaternion'].flatMap((id) => {
        const t = this.clips.get(name)!.tracks.find((q) => q.name === id) as (KeyframeTrack & { createInterpolant(): Interpolant }) | undefined;
        return t ? [t.createInterpolant()] : [];
      });
      set.set(name, (l = { action, weight: set.size ? 0 : 1, goal: 0, free: Math.random() * clip.duration, waist }));
    }
    l.goal += goal;
  }
  /** Poids vers leur but, puis somme ramenée à 1. */
  private settle(set: Map<string, Layer>, k: number): void {
    let sum = 0;
    for (const l of set.values()) sum += l.goal;
    let total = 0;
    for (const l of set.values()) { l.weight += (l.goal / Math.max(1e-3, sum) - l.weight) * k; total += l.weight; }
    for (const [name, l] of set) {
      if (l.goal === 0 && l.weight < 0.004) { l.action.stop(); set.delete(name); continue; }
      l.action.setEffectiveWeight(l.weight / Math.max(1e-3, total));
      l.goal = 0;
    }
  }

  private restore(): void {
    for (const [b, { p, q }] of this.kept) { b.position.copy(p); b.quaternion.copy(q); }
    this.kept.clear();
  }

  /** `realDt` : le téléphone se sort aussi en pause. */
  pose(h: HeroPose, dt: number, realDt: number): void {
    this.restore();
    if (!this.ankles.length) this.calibrate();

    // Trajet vu par le bassin : x à gauche, z devant.
    const s = Math.sin(h.legs), c = Math.cos(h.legs), k = ease(dt, 0.05);
    this.local.x += (h.vx * c - h.vz * s - this.local.x) * k;
    this.local.z += (h.vx * s + h.vz * c - this.local.z) * k;
    const settled = h.phone || this.held > 0 ? realDt : dt;
    const { x, z } = this.local, speed = Math.hypot(x, z);
    this.step += ((h.turning ? 1 : 0) - this.step) * ease(dt, 0.07);
    const moving = smooth(0.12, 0.9, speed), n = 1 / Math.max(0.05, Math.abs(x) + Math.abs(z));
    // À petite vitesse, on mêle la pose debout : les pas raccourcissent au lieu de ralentir.
    const reach = moving * clamp(0.3 + speed * 0.17, 0.4, 1), run = smooth(2.4, 4.6, speed);
    const ahead = Math.max(0, z) * n, near = moving * (1 - 0.35 * h.crouch);
    const gait: [string, number][] = [
      ['Walk', ahead * (1 - run) * near], ['Run', ahead * run * reach], ['Run_Back', Math.max(0, -z) * n * reach],
      ['Run_Left', Math.max(0, x) * n * reach], ['Run_Right', Math.max(0, -x) * n * reach],
    ];
    let sx = 0, sz = 0, used = 0;
    for (const [name, w] of gait) { this.want(this.lower, name, w); sx += STEPS[name].x * w; sz += STEPS[name].z * w; used += w; }
    const march = this.step * (1 - moving) * 0.38;
    this.want(this.lower, 'Walk', march);
    const rest = Math.max(0, 1 - used - march), kneel = h.crouch * (1 - moving);
    this.want(this.lower, 'crouch', rest * kneel);
    this.want(this.lower, !h.phone && (h.ready || WEAPONS[h.unit.weapon.id].asset) ? 'Idle_Gun' : 'Idle_Neutral', rest * (1 - kneel));
    this.settle(this.lower, ease(settled, 0.07));
    // Cadence : distance parcourue sur longueur du pas, donc le pied posé ne glisse pas.
    const stride = Math.max(0.5, Math.hypot(sx, sz));
    this.phase = (this.phase + dt * Math.max(Math.min(2.7, speed / stride) * moving, 1.5 * this.step)) % 1;

    if (h.gesture) this.want(this.upper, h.gesture.clip, 1);
    else if (h.upper === 'pas') { this.want(this.upper, 'Walk', 1 - run); this.want(this.upper, 'Run', run); }
    else this.want(this.upper, h.upper, 1);
    const fresh = h.gesture && h.gesture.clip !== this.gesture;
    this.gesture = h.gesture?.clip ?? '';
    this.settle(this.upper, fresh ? 0.75 : ease(settled, h.ready || h.gesture ? 0.035 : 0.11));

    for (const set of [this.lower, this.upper]) for (const [name, l] of set) {
      const { duration } = l.action.getClip(), beat = STEPS[name];
      if (beat) l.action.time = ((this.phase + beat.shift) % 1) * duration;
      else if (h.gesture?.clip === name) l.free = l.action.time = Math.min(0.999, h.gesture.at) * duration;
      else l.action.time = l.free = (l.free + dt) % duration;
    }
    this.mixer.update(0);

    // --- Après l'animation : genoux pliés, torsion du buste, recul de l'arme.
    for (const name of TOUCHED) { const b = this.bones.get(name); if (b) this.kept.set(b, { p: b.position.clone(), q: b.quaternion.clone() }); }
    const squat = SQUAT * h.crouch * (1 - kneel);
    const root = this.bones.get('Body');
    if (root) root.position.y -= squat;
    this.body.updateWorldMatrix(true, true);
    this.stretch();
    this.straighten();

    this.kick = Math.max(0, this.kick - dt * 6.5);
    let twist = angleDelta(h.legs, h.heading);
    // En course, le buste ne se dévisse pas : il lâche la visée quand elle passe derrière lui.
    const far = Math.abs(twist);
    if (far > 1.25) twist = Math.sign(twist) * 1.25 * (h.ready ? 1 : smooth(Math.PI, 2, far));
    const lean = h.crouch * (1 - kneel) * 0.38;
    TOP.set(Math.cos(h.heading), 0, -Math.sin(h.heading));
    for (const [name, part] of TWIST) {
      const b = this.bones.get(name);
      if (!b) continue;
      spin(b, UP, twist * part);
      if (name === 'Abdomen' && lean > 0.01) spin(b, TOP, lean);
      if (name === 'Chest') spin(b, TOP, -lean * 0.8 - 0.2 * this.kick * this.kick);
    }
    if (h.phone || this.held > 0) this.lift(h, h.legs + twist, realDt);
  }

  /** Le bras droit porte le téléphone devant ses yeux ou à son oreille, par-dessus n'importe quel pas. */
  private lift(h: HeroPose, facing: number, dt: number): void {
    this.held = clamp(this.held + (h.phone ? dt / LIFT : -dt / (h.ready || h.gesture ? DROP_FAST : DROP)), 0, 1);
    const goal = h.phone ? Number(h.phone === 'appelle') : this.ear, step = dt / TO_EAR;
    this.ear = this.held === 0 ? 0 : clamp(goal, this.ear - step, this.ear + step);
    const arm = (this.arm ??= this.findArm());
    if (!arm || this.held === 0) return;
    const w = smooth(0, 1, this.held), e = smooth(0, 1, this.ear), { upper, lower, wrist, neck, head } = arm;
    for (const b of [upper, lower, wrist, neck, head, ...arm.fingers.map((f) => f.bone)]) this.kept.set(b, { p: b.position.clone(), q: b.quaternion.clone() });

    const s = Math.sin(facing), c = Math.cos(facing);
    const world = (out: Vector3, v: Vector3) => out.set(-c * v.x + s * v.z, v.y, s * v.x + c * v.z);
    const between = (out: Vector3, a: Vector3, b: Vector3) => world(out, H.lerpVectors(a, b, e));
    // Il baisse les yeux vers l'écran, ou penche la tête vers l'appareil.
    const spot = head.getWorldPosition(new Vector3());
    TOP.set(c, 0, -s);
    spin(neck, TOP, 0.14 * w * (1 - e));
    spin(head, TOP, 0.2 * w * (1 - e));
    spin(head, TOP.set(s, 0, c), 0.13 * w * e);

    // De l'écran à l'oreille, la main contourne la joue.
    spot.add(between(A, READ.at, EAR.at)).add(world(A, H.set(0.09 * Math.sin(Math.PI * e), 0, 0)));
    const turn = facingOf(READ, world, new Quaternion()).slerp(facingOf(EAR, world, new Quaternion()), e).multiply(Q.copy(GRIP_TURN).invert());
    spot.sub(A.copy(GRIP_AT).applyQuaternion(turn));

    const shoulder = upper.getWorldPosition(new Vector3()), elbow = lower.getWorldPosition(new Vector3()), hand = wrist.getWorldPosition(new Vector3());
    const a = elbow.distanceTo(shoulder), b = hand.distanceTo(elbow), line = spot.sub(shoulder), reach = clamp(line.length(), Math.abs(a - b) + 0.01, a + b - 0.002);
    line.normalize();
    const pole = between(new Vector3(), READ.elbow, EAR.elbow);
    pole.addScaledVector(line, -pole.dot(line)).normalize();
    const along = (a * a - b * b + reach * reach) / (2 * reach), out = Math.sqrt(Math.max(0, a * a - along * along));
    const bent = new Vector3().addScaledVector(line, along).addScaledVector(pole, out), end = new Vector3().addScaledVector(line, reach);
    aim(upper, elbow.sub(shoulder), B.copy(bent));
    lower.getWorldPosition(elbow); wrist.getWorldPosition(hand);
    aim(lower, hand.sub(elbow), B.subVectors(end, bent));
    wrist.quaternion.copy(lower.getWorldQuaternion(Q).invert().multiply(turn));
    for (const bone of [upper, lower, wrist]) { Q.copy(bone.quaternion); bone.quaternion.copy(this.kept.get(bone)!.q).slerp(Q, w); }
    for (const f of arm.fingers) f.bone.quaternion.slerp(f.q, w);
  }
  private findArm(): Puppet['arm'] {
    const [upper, lower, wrist, neck, head] = ['UpperArmR', 'LowerArmR', 'WristR', 'Neck', 'Head'].map((n) => this.body.getObjectByName(n));
    if (!upper || !lower || !wrist || !neck || !head) return null;
    const fingers = (this.clips.get('film')?.tracks ?? []).flatMap((t) => {
      const [name, what] = t.name.split('.'), bone = what === 'quaternion' && FINGERS.test(name) ? this.body.getObjectByName(name) : undefined;
      return bone ? [{ bone, q: new Quaternion().fromArray(t.values) }] : [];
    });
    return { upper, lower, wrist, neck, head, fingers };
  }

  /**
   * Les clips de côté tournent le bassin et comptent sur leur propre buste pour revenir en face. Le ventre reprend donc
   * l'orientation prévue par le clip du buste : l'arme vise juste, quel que soit le pas.
   */
  private straighten(): void {
    const belly = this.bones.get('Abdomen'), hips = belly?.parent;
    if (!belly || !hips) return;
    MIX.set(0, 0, 0, 0);
    for (const l of this.upper.values()) {
      if (l.waist.length < 2 || l.weight < 0.01) continue;
      const [body, waist] = l.waist.map((w) => w.evaluate(l.action.time) as ArrayLike<number>);
      Q.set(body[0], body[1], body[2], body[3]).multiply(hips.quaternion).multiply(TURN.set(waist[0], waist[1], waist[2], waist[3]));
      const k = l.weight * (Q.dot(MIX) < 0 ? -1 : 1);
      MIX.set(MIX.x + Q.x * k, MIX.y + Q.y * k, MIX.z + Q.z * k, MIX.w + Q.w * k);
    }
    if (MIX.lengthSq() < 0.01) return;
    this.body.getWorldQuaternion(Q);
    hips.getWorldQuaternion(PARENT);
    belly.quaternion.copy(MIX.normalize().premultiply(Q).premultiply(PARENT.invert()));
  }

  /** Longueur du tibia et place de la cheville dans le pied, sur la pose de repos du modèle. */
  private calibrate(): void {
    this.body.updateWorldMatrix(true, true);
    const base = this.body.getWorldPosition(new Vector3()).y;
    for (const s of ['L', 'R']) {
      const thigh = this.bones.get(`UpperLeg${s}`), shin = this.bones.get(`LowerLeg${s}`), foot = this.bones.get(`Foot${s}`);
      if (!thigh || !shin || !foot) continue;
      const knee = shin.getWorldPosition(new Vector3()), way = new Vector3(0, 1, 0).applyQuaternion(shin.getWorldQuaternion(new Quaternion()));
      const length = way.y < -0.2 ? (knee.y - base - 0.1) / -way.y : 0.4;
      this.ankles.push({ thigh, shin, foot, length, at: foot.worldToLocal(knee.addScaledVector(way, length)) });
    }
  }

  /** Chaque jambe va de la hanche au pied posé, le genou devant : mélanger des clips ne décolle rien. */
  private stretch(): void {
    for (const { thigh, shin, foot, length, at } of this.ankles) {
      const hip = thigh.getWorldPosition(A), knee = shin.getWorldPosition(B), ankle = foot.localToWorld(C.copy(at));
      const upper = knee.distanceTo(hip), line = D.subVectors(ankle, hip), reach = clamp(line.length(), Math.abs(upper - length) + 0.01, upper + length - 0.002);
      line.normalize();
      const pole = E.subVectors(knee, hip).addScaledVector(line, -E.dot(line));
      if (pole.lengthSq() < 1e-5) pole.set(Math.sin(this.body.parent?.rotation.y ?? 0), 0, Math.cos(this.body.parent?.rotation.y ?? 0));
      pole.addScaledVector(line, -pole.dot(line)).normalize();
      const along = (upper * upper - length * length + reach * reach) / (2 * reach), out = Math.sqrt(Math.max(0, upper * upper - along * along));
      const bent = F.copy(hip).addScaledVector(line, along).addScaledVector(pole, out), end = G.copy(hip).addScaledVector(line, reach);
      aim(thigh, knee.sub(hip), H.subVectors(bent, hip));
      thigh.updateWorldMatrix(false, true);
      const now = I.set(0, 1, 0).applyQuaternion(shin.getWorldQuaternion(Q));
      aim(shin, now, H.subVectors(end, bent));
    }
  }
}

const A = new Vector3(), B = new Vector3(), C = new Vector3(), D = new Vector3(), E = new Vector3(), F = new Vector3(), G = new Vector3(), H = new Vector3(), I = new Vector3(), TOP = new Vector3();
const Q = new Quaternion(), MIX = new Quaternion(), TURN = new Quaternion(), PARENT = new Quaternion();
/** Orientation du téléphone dans le monde. */
function facingOf(hold: Hold, world: (out: Vector3, v: Vector3) => Vector3, out: Quaternion): Quaternion {
  const z = world(new Vector3(), hold.face).normalize(), y = world(new Vector3(), hold.top);
  y.addScaledVector(z, -y.dot(z)).normalize();
  return out.setFromRotationMatrix(new Matrix4().makeBasis(new Vector3().crossVectors(y, z), y, z));
}
/** Applique une rotation du monde à un os. */
function rotate(b: Object3D, turn: Quaternion): void {
  b.parent!.getWorldQuaternion(PARENT);
  b.quaternion.premultiply(PARENT).premultiply(turn).premultiply(PARENT.invert());
}
function spin(b: Object3D, axis: Vector3, angle: number): void { rotate(b, TURN.setFromAxisAngle(axis, angle)); }
function aim(b: Object3D, from: Vector3, to: Vector3): void { rotate(b, TURN.setFromUnitVectors(from.normalize(), to.normalize())); }
