/** Personnages : clones animés, arme en main, contour de camp, chutes et portage. */
import {
  AnimationClip, AnimationMixer, BackSide, BoxGeometry, CapsuleGeometry, Color, Group, InstancedMesh, LoopOnce, LoopRepeat,
  Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, NoBlending, Quaternion, SkinnedMesh, Vector3, type AnimationAction,
  type BufferGeometry, type Object3D,
} from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { angleDelta } from '../core/query';
import { TICK_DT, type AssetId, type Faction, type HeldWeaponId, type MissionState, type Unit } from '../core/types';
import { ASSETS, WEAPONS } from '../data';
import type { Library } from './assets';
import { Merger } from './city';
import { CIVIL, POLICE, RIVAL, TEAM, type Rgb } from './marks';
import { patchMaterial, REFLECT_LAYER, U } from './shared';

const FACTION: Record<Faction, Rgb> = { equipe: TEAM, gang: RIVAL, police: POLICE, civil: CIVIL };
/** Place de l'arme dans l'os `WristR`, mesurée par blender-personnages. */
const GRIP = new Matrix4().compose(new Vector3(-0.02, 0.09, -0.03), new Quaternion(-0.5, 0.5, 0.5, 0.5), new Vector3(1, 1, 1));
/** Vitesse au sol des clips à timeScale 1, en m/s. */
const PACE = { m: { Walk: 1.37, Run: 3.1, Run_Shoot: 3.1, long_walk: 1.37, long_run: 3.1, carry: 0.97 }, f: { Walk: 1.1, Run: 2.5, Run_Shoot: 2.5, long_walk: 1.1, long_run: 2.5, carry: 0.97 } } as const;
const ONCE = new Set(['Death', 'HitRecieve', 'HitRecieve_2', 'reload', 'crouch_reload', 'Sword_Slash', 'Punch_Right', 'Punch_Left', 'Roll']);
const UPPER = /^(Torso|Chest|Neck|Head|Shoulder|UpperArm|LowerArm|Wrist|Index|Middle|Ring|Pinky|Thumb)/;
const MAX_REFLECTED = 10;
/**
 * Dessinés après les halos (6) et avant la pluie (8) : aucune lueur ne passe devant un homme.
 * Matière pleine malgré `transparent`, qui ne sert qu'à choisir ce rang. Alpha 0 : `post.ts` n'y ajoute pas de lueur.
 */
const OVER_HALOS = { transparent: true, blending: NoBlending } as const;
const PEOPLE_ORDER = 6.5;
/** Au-delà, l'ombre douce au sol suffit. */
const MAX_SHADOWS = 14;
/** Vue de très loin : ni l'ombre portée ni le reflet d'un homme ne se lisent, ces dessins sont économisés. */
const FAR_VIEW = 70;

/** Pose à prendre tant qu'un clip manque au pack. */
const INSTEAD: Record<string, string> = {
  long_aim: 'Idle_Gun_Pointing', crouch_long_aim: 'crouch_aim', long_walk: 'Walk', long_run: 'Run_Shoot', carried: 'Death',
};
/** Origine de `carried` par rapport à l'os `UpperArmL` du porteur : sa gauche, le haut, l'avant. */
const LOAD = new Vector3(0.14, 0.2, 0.1);

/** Jambes et bassin d'un clip, buste et bras d'un autre. */
function combine(clips: Map<string, AnimationClip>, lower: string, upper: string, name: string): void {
  const low = clips.get(lower), high = clips.get(upper);
  if (!low || !high) return;
  const tracks = [...low.tracks.filter((t) => !UPPER.test(t.name)), ...high.tracks.filter((t) => UPPER.test(t.name))];
  clips.set(name, new AnimationClip(name, lower === 'crouch' ? high.duration : low.duration, tracks));
}

export interface ActorInput {
  id: number;
  model: string;
  faction: Faction;
  x: number; z: number; heading: number;
  clip: string;
  /** m/s, pour caler les pas. */
  speed: number;
  weapon: HeldWeaponId;
  visible: boolean;
  carriedBy: number | null;
  emphasis: number;
  /** Tombé : le corps ne bouge plus. */
  down: boolean;
  /** Allongé sur un lit à cette hauteur, tête vers l'arrière ; `bend` = angle du dossier, en radians. */
  lying?: { y: number; bend: number };
  /** Durée voulue d'un clip joué une fois. */
  duration: number;
}

class Actor {
  readonly root = new Group();
  readonly body: Object3D;
  readonly mesh: Mesh | null = null;
  readonly outline: Mesh | null = null;
  readonly wrist: Object3D | null = null;
  readonly shoulder: Object3D | null = null;
  readonly hips: Object3D | null = null;
  readonly mixer: AnimationMixer | null = null;
  readonly sex: 'm' | 'f';
  readonly uRim = { value: new Color() };
  readonly uHit = { value: 0 };
  readonly uFade = { value: 0 };
  readonly uWidth = { value: 0.02 };
  current = '';
  action: AnimationAction | null = null;
  input!: ActorInput;
  seen = 0;
  /** Projection visuelle, en mètres. */
  knock = new Vector3();
  knockGoal = new Vector3();
  hop = 0;
  /** Recul d'une arme longue, de 1 à 0 : son clip de visée ne contient pas de tir. */
  kick = 0;
  oneShot: { clip: string; left: number } | null = null;
  readonly hand = new Matrix4();
  onScreen = true;

  constructor(readonly model: string, lib: Library, fallbackGeometry: BufferGeometry, faction: Faction) {
    this.sex = model === 'policier_2' || model.startsWith('passante') ? 'f' : 'm';
    const source = lib.characters.get(model);
    const color = FACTION[faction];
    this.uRim.value.setRGB(color[0], color[1], color[2]).multiplyScalar(faction === 'civil' ? 0.12 : 0.55);
    const material = patchMaterial(new MeshLambertMaterial({ vertexColors: !!source, ...OVER_HALOS }), 'char', { uRim: this.uRim, uHit: this.uHit, uFade: this.uFade });
    if (source && lib.clips[this.sex].size) {
      this.body = clone(source.scene);
      let found: SkinnedMesh | null = null;
      this.body.traverse((o) => { if ((o as SkinnedMesh).isSkinnedMesh) found ??= o as SkinnedMesh; });
      const mesh = found as unknown as SkinnedMesh;
      mesh.material = material;
      this.mesh = mesh;
      const ink = new MeshBasicMaterial({ ...OVER_HALOS, opacity: 0, side: BackSide, color: new Color(color[0], color[1], color[2]).multiplyScalar(0.95) });
      const { uWidth, uFade } = this;
      ink.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, { uWidth, uFade });
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nattribute vec3 aSmooth; uniform float uWidth;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += aSmooth * uWidth;')
          // Reculé de 30 cm : seule la silhouette dépasse, pas les plis du corps.
          .replace('#include <project_vertex>', '#include <project_vertex>\ngl_Position.z += .0018;');
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform float uFade;')
          .replace('#include <map_fragment>', 'if (uFade < .6) discard;');
      };
      ink.customProgramCacheKey = () => 'clan-ink';
      if (faction !== 'civil') {
        const outline = new SkinnedMesh(mesh.geometry, ink);
        outline.position.copy(mesh.position);
        outline.quaternion.copy(mesh.quaternion);
        outline.scale.copy(mesh.scale);
        mesh.parent!.add(outline);
        outline.bind(mesh.skeleton, mesh.bindMatrix);
        outline.frustumCulled = false;
        outline.renderOrder = PEOPLE_ORDER;
        this.outline = outline;
      } else ink.dispose();
      this.wrist = this.body.getObjectByName('WristR') ?? null;
      this.shoulder = this.body.getObjectByName('UpperArmL') ?? null;
      this.hips = this.body.getObjectByName('Body') ?? null;
      this.mixer = new AnimationMixer(this.body);
    } else {
      material.color.setRGB(color[0] * 0.4 + 0.15, color[1] * 0.4 + 0.15, color[2] * 0.4 + 0.15);
      this.body = new Group();
      const mesh = new Mesh(fallbackGeometry, material);
      mesh.position.y = 0.9;
      this.body.add(mesh);
      this.mesh = mesh;
    }
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = PEOPLE_ORDER;
    this.root.add(this.body);
  }

  play(clips: Map<string, AnimationClip>, wanted: string, speed: number, duration: number): void {
    if (!this.mixer) return;
    const spare = INSTEAD[wanted];
    const name = clips.has(wanted) ? wanted : spare && clips.has(spare) ? spare : clips.has('Idle_Neutral') ? 'Idle_Neutral' : [...clips.keys()][0];
    const clip = clips.get(name)!;
    if (name !== this.current) {
      const next = this.mixer.clipAction(clip);
      next.reset();
      next.setLoop(ONCE.has(name) ? LoopOnce : LoopRepeat, Infinity);
      next.clampWhenFinished = true;
      next.enabled = true;
      if (!ONCE.has(name) && !name.includes('Shoot')) next.time = ((this.input.id * 0.618) % 1) * clip.duration;
      // Corps déjà au sol quand il apparaît (partie rechargée), ou reposé par son porteur : il ne retombe pas.
      if (name === 'Death' && (this.current === '' || this.current === 'carried')) next.time = clip.duration - 0.001;
      next.play();
      if (this.action) next.crossFadeFrom(this.action, name === 'Death' ? 0.1 : 0.2, false);
      this.action = next;
      this.current = name;
    }
    const pace = (PACE[this.sex] as Record<string, number>)[name];
    // Bornes larges : au-delà, les pieds glissent (une femme marche à 2,6 m/s, soit 2,4 fois son clip).
    // Un porteur arrêté ne marche pas sur place.
    if (name === 'carry' && speed <= 0.05) this.action!.timeScale = 0;
    else if (pace && speed > 0.05) this.action!.timeScale = Math.min(2.6, Math.max(0.3, speed / pace));
    else this.action!.timeScale = ONCE.has(name) && duration > 0 ? clip.duration / duration : 1;
  }

  /** Relève le buste, après l'animation de l'image. */
  recline(angle: number): void {
    this.body.getObjectByName('Abdomen')?.rotateX(angle);
  }

  dispose(): void {
    this.mixer?.stopAllAction();
    (this.mesh?.material as MeshLambertMaterial | undefined)?.dispose();
    (this.outline?.material as MeshBasicMaterial | undefined)?.dispose();
    const skeleton = (this.mesh as SkinnedMesh | null)?.skeleton;
    skeleton?.dispose();
    this.root.removeFromParent();
  }
}

export class Characters {
  readonly group = new Group();
  private actors = new Map<number, Actor>();
  private weapons = new Map<HeldWeaponId, { mesh: InstancedMesh; muzzle: Matrix4; ejection: Matrix4 }>();
  private capsule = new CapsuleGeometry(0.28, 1.2, 4, 10);
  private mark = 0;
  /** Retirés de la scène, libérés à l'image suivante : leurs programmes servent encore aux nouveaux venus. */
  private leaving: Actor[] = [];

  constructor(private lib: Library) {
    for (const set of [lib.clips.m, lib.clips.f]) {
      combine(set, 'crouch', 'reload', 'crouch_reload');
      combine(set, 'crouch', 'Idle_Gun_Pointing', 'crouch_aim');
      combine(set, 'Walk', 'long_aim', 'long_walk');
      combine(set, 'Run_Shoot', 'long_aim', 'long_run');
    }
    for (const id of ['pistolet', 'fusil_pompe', 'pm', 'batte'] as const) {
      const asset = WEAPONS[id].asset as AssetId;
      const merger = new Merger(lib);
      merger.add({ asset, x: 0, z: 0, rotY: 0 });
      const geometry = Merger.geometry(merger.palette) ?? new BoxGeometry(...ASSETS[asset].size);
      const mesh = new InstancedMesh(geometry, patchMaterial(new MeshLambertMaterial({ map: lib.palette, ...OVER_HALOS }), 'prop'), 48);
      mesh.renderOrder = PEOPLE_ORDER;
      mesh.count = 0;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      const nodes = lib.model(asset).nodes;
      this.weapons.set(id, { mesh, muzzle: nodes.get('bouche') ?? new Matrix4(), ejection: nodes.get('ejection') ?? new Matrix4() });
    }
  }

  begin(): void { this.mark++; }

  set(input: ActorInput): void {
    let a = this.actors.get(input.id);
    if (a && a.model !== input.model) { a.dispose(); this.actors.delete(input.id); a = undefined; }
    if (!a) {
      a = new Actor(input.model, this.lib, this.capsule, input.faction);
      this.actors.set(input.id, a);
      this.group.add(a.root);
    }
    a.input = input;
    a.seen = this.mark;
  }

  /** `dt` d'animation : 0 en pause. */
  end(dt: number, realDt: number, focus: { x: number; z: number }, visibleRadius: number, view: number): void {
    for (const a of this.leaving) a.dispose();
    this.leaving = [];
    for (const [id, a] of this.actors) {
      if (a.seen !== this.mark) { a.root.removeFromParent(); this.leaving.push(a); this.actors.delete(id); }
    }
    const counts = new Map<HeldWeaponId, number>();
    const order = [...this.actors.values()].sort((p, q) => Number(p.input.carriedBy !== null) - Number(q.input.carriedBy !== null));
    const near: { a: Actor; d: number }[] = [];
    const m = new Matrix4();
    for (const a of order) {
      const i = a.input;
      a.uFade.value = Math.min(1, Math.max(0, a.uFade.value + (i.visible ? realDt * 5 : -realDt * 3)));
      const d = Math.hypot(i.x - focus.x, i.z - focus.z);
      a.root.visible = a.uFade.value > 0.02 && d < visibleRadius;
      a.uHit.value = Math.max(0, a.uHit.value - realDt * 7);
      if (a.oneShot && (a.oneShot.left -= dt) <= 0) a.oneShot = null;
      if (!a.root.visible) continue;
      const clip = a.oneShot && !i.down ? a.oneShot.clip : i.clip;
      a.play(this.lib.clips[a.sex], clip, i.speed, a.oneShot ? 0 : i.duration);
      if (!i.down) a.knockGoal.set(0, 0, 0);
      a.knock.lerp(a.knockGoal, 1 - Math.exp(-dt * 9));
      a.hop = Math.max(0, a.hop - dt * 2.4);
      const carrier = i.carriedBy === null ? null : this.actors.get(i.carriedBy);
      const borne = !!carrier?.root.visible && a.current === 'carried' && carrier.current === 'carry';
      // Les secousses suivent les appuis du porteur, déjà animé à cette image.
      if (borne) { a.action!.timeScale = 0; a.action!.time = carrier.action!.time; }
      a.mixer?.update(dt);

      if (carrier?.root.visible && carrier.shoulder) this.carry(a, carrier);
      else {
        a.body.position.set(0, 0, 0);
        a.kick = Math.max(0, a.kick - dt * 7);
        a.body.rotation.set(-0.07 * a.kick, 0, 0);
        a.body.position.z = -0.07 * a.kick;
        a.root.position.set(i.x + a.knock.x, Math.sin(a.hop * Math.PI) * 0.35, i.z + a.knock.z);
        a.root.rotation.set(0, i.heading, 0);
        if (i.lying) {
          // Sur le dos : la pose debout, basculée, respire encore.
          a.root.position.y = i.lying.y;
          a.body.rotation.x = -Math.PI / 2;
          a.recline(i.lying.bend);
        }
        if (!a.mixer && i.down) { a.body.rotation.x = -Math.PI / 2; a.body.position.y = 0.3; }
      }
      a.root.updateMatrixWorld(true);
      a.uWidth.value = U.uPx.value * (1.6 + i.emphasis * 1);
      if (a.outline) a.outline.visible = i.visible;
      near.push({ a, d });

      const w = this.weapons.get(i.weapon);
      if (w && a.uFade.value > 0.6 && i.carriedBy === null) {
        if (a.wrist) a.hand.multiplyMatrices(a.wrist.matrixWorld, GRIP);
        else a.hand.copy(a.root.matrixWorld).multiply(m.makeTranslation(-0.3, 1.2, 0.35));
        const n = counts.get(i.weapon) ?? 0;
        if (n < 48) w.mesh.setMatrixAt(n, a.hand);
        counts.set(i.weapon, n + 1);
      }
    }
    for (const [id, w] of this.weapons) {
      w.mesh.count = Math.min(48, counts.get(id) ?? 0);
      w.mesh.visible = w.mesh.count > 0;
      if (w.mesh.count) w.mesh.instanceMatrix.needsUpdate = true;
    }
    const far = view > FAR_VIEW;
    near.sort((p, q) => p.d - q.d);
    near.forEach(({ a }, i) => {
      if (!far && i < MAX_REFLECTED) a.mesh?.layers.enable(REFLECT_LAYER); else a.mesh?.layers.disable(REFLECT_LAYER);
      if (a.mesh) a.mesh.castShadow = !far && i < MAX_SHADOWS;
    });
  }

  /** Sur l'épaule gauche du porteur : l'os `Body` de `carried` est à l'origine du personnage. */
  private carry(a: Actor, carrier: Actor): void {
    const heading = carrier.root.rotation.y;
    const p = new Vector3().setFromMatrixPosition(carrier.shoulder!.matrixWorld);
    const c = Math.cos(heading), s = Math.sin(heading);
    a.root.position.set(p.x + LOAD.x * c + LOAD.z * s, p.y + LOAD.y, p.z - LOAD.x * s + LOAD.z * c);
    a.root.rotation.set(0, heading, 0);
    a.body.position.set(0, 0, 0);
    // Sans le clip `carried`, la pose de mort est retournée pour tenir sur l'épaule.
    if (a.current === 'carried') a.body.rotation.set(0, 0, 0);
    else a.body.rotation.set(-0.35, 0, Math.PI, 'YXZ');
    a.root.updateMatrixWorld(true);
    if (!a.hips) return;
    // Recale pour que l'os `Body` tombe exactement sur l'épaule.
    const hips = a.root.worldToLocal(new Vector3().setFromMatrixPosition(a.hips.matrixWorld));
    a.body.position.sub(hips);
  }

  hit(id: number, moving: boolean): void {
    const a = this.actors.get(id);
    if (!a) return;
    a.uHit.value = 0.55;
    if (!moving && !a.oneShot) a.oneShot = { clip: Math.random() < 0.5 ? 'HitRecieve' : 'HitRecieve_2', left: 0.32 };
  }
  recoil(id: number, power: number): void {
    const a = this.actors.get(id);
    if (a) a.kick = Math.max(a.kick, power);
  }
  throwBack(id: number, dx: number, dz: number, power: number): void {
    const a = this.actors.get(id);
    if (!a) return;
    a.knockGoal.set(dx * power, 0, dz * power);
    a.hop = Math.min(1, power);
  }
  /** Bouche du canon (ou douille) dans le monde ; faux si l'unité n'est pas affichée. */
  weaponPoint(id: number, weapon: HeldWeaponId, which: 'muzzle' | 'ejection', out: Vector3): boolean {
    const a = this.actors.get(id), w = this.weapons.get(weapon);
    if (!a || !w || !a.root.visible) return false;
    out.setFromMatrixPosition(new Matrix4().multiplyMatrices(a.hand, w[which]));
    return Number.isFinite(out.x);
  }
  dispose(): void {
    for (const a of [...this.leaving, ...this.actors.values()]) a.dispose();
    this.actors.clear();
    for (const w of this.weapons.values()) { w.mesh.geometry.dispose(); (w.mesh.material as MeshLambertMaterial).dispose(); w.mesh.dispose(); }
    this.capsule.dispose();
  }
}

/** Action de la simulation -> clip. */
export function clipFor(u: Unit, moving: boolean): string {
  if (u.carriedBy !== null) return 'carried';
  if (u.life === 'a_terre' || u.life === 'mort') return 'Death';
  const gun = !WEAPONS[u.weapon.id].melee;
  const long = u.weapon.id === 'fusil_pompe' || u.weapon.id === 'pm';
  const calm = gun ? 'Idle_Gun' : u.weapon.id === 'batte' ? 'Idle_Sword' : 'Idle_Neutral';
  if (u.carrying !== null || u.action === 'porte') return 'carry';
  switch (u.action) {
    case 'marche': return moving ? 'Walk' : u.crouched ? 'crouch' : calm;
    case 'course': return moving ? (gun && u.targetId !== null ? (long ? 'long_run' : 'Run_Shoot') : 'Run') : calm;
    case 'vise':
      if (long) return moving ? 'long_walk' : u.crouched ? 'crouch_long_aim' : 'long_aim';
      return moving ? 'Walk' : u.crouched ? 'crouch_aim' : gun ? 'Idle_Gun_Pointing' : calm;
    case 'tire':
      if (long) return moving ? 'long_run' : u.crouched ? 'crouch_long_aim' : 'long_aim';
      return moving ? 'Run_Shoot' : u.crouched ? 'crouch_aim' : 'Idle_Gun_Shoot';
    case 'recharge': return moving ? 'Walk' : u.crouched ? 'crouch_reload' : 'reload';
    case 'frappe': return u.weapon.id === 'batte' ? 'Sword_Slash' : 'Punch_Right';
    case 'lance': return 'Punch_Right';
    case 'soigne': case 'fouille': return 'Interact';
    case 'panique': return moving ? 'Run' : 'crouch';
    default: return moving ? 'Walk' : u.crouched ? 'crouch' : u.faction === 'civil' ? 'Idle_Neutral' : calm;
  }
}

/** Position affichée d'une unité, entre deux pas. */
export function shown(u: Unit, alpha: number): { x: number; z: number; heading: number; speed: number } {
  const dx = u.pos.x - u.prevPos.x, dz = u.pos.z - u.prevPos.z;
  const step = Math.hypot(dx, dz);
  // Une téléportation ne s'interpole pas.
  const k = step > 2 ? 1 : alpha;
  return {
    x: u.prevPos.x + dx * k, z: u.prevPos.z + dz * k,
    heading: u.prevHeading + angleDelta(u.prevHeading, u.heading) * alpha, speed: step > 2 ? 0 : step / TICK_DT,
  };
}

export function unitInMission(mission: MissionState, id: number | null): Unit | null {
  return id === null ? null : (mission.units.find((u) => u.id === id) ?? null);
}
