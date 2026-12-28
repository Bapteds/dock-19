/**
 * Foule instanciée : poses cuites au démarrage à partir des personnages et des clips, un appel de dessin par modèle
 * dans l'image, un dans le reflet, un dans l'ombre. Aucun os n'est calculé pendant la partie.
 */
import {
  AnimationClip, AnimationMixer, BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Group, InstancedBufferAttribute,
  InstancedBufferGeometry, Matrix4, Mesh, Quaternion, Vector3, type Object3D, type OrthographicCamera, type SkinnedMesh,
} from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { Library } from './assets';
import { FAR_VIEW, sexOf } from './characters';
import { SHAPE, type Marks } from './marks';
import { REFLECT_LAYER } from './shared';
import { PEOPLE_ORDER, PoseTexture, skinDepth, skinMaterial } from './skin';
import type { SlimAsk, SlimBack } from './slim';

export type CrowdAnim = 'attente' | 'marche' | 'course' | 'panique' | 'mains_levees' | 'accroupi' | 'filme'
  | 'assis' | 'discute' | 'fume' | 'telephone' | 'salue';

export interface CrowdPerson {
  /** Stable d'une image à l'autre : c'est lui qui porte la cadence et les fondus. */
  id: number;
  /** Identifiant d'un personnage du manifeste : `passant_1`, `passante_2`... Inconnu : remplacé par un modèle présent. */
  model: string;
  x: number; z: number;
  /** Même angle que la simulation : 0 = +Z, π/2 = +X. */
  heading: number;
  anim: CrowdAnim;
  /** m/s : cale les pas sur le sol. */
  speed: number;
  /** Couleur des vêtements, `#rrggbb`. Absente : couleurs du modèle. */
  tint?: string;
}

/** Personnes affichées à la fois par modèle. */
const PER_MODEL = 96;
/** Modèles différents, au plus. */
const MAX_MODELS = 12;
const FPS = 20;
/** Gestes lents, interpolés : moins de poses à garder. */
const SLOW_FPS = 8;
/** Vue plus haute que cela, en mètres : modèle allégé. */
const NEAR_VIEW = 34;
const LIGHT_TRIS = 1500;
const BLEND = 0.22;

type Pose = 'libre' | 'levees' | 'tete' | 'telephone';
/** Clip du pack, geste des bras ajouté, vitesse au sol du clip pour un homme et une femme. */
interface Recipe { clip: string; arms: Pose; pace?: { m: number; f: number }; slow?: boolean; /** Tant que le clip manque. */ instead?: { clip: string; arms: Pose } }
const RECIPES: Record<CrowdAnim, Recipe> = {
  attente: { clip: 'Idle_Neutral', arms: 'libre' },
  marche: { clip: 'Walk', arms: 'libre', pace: { m: 1.37, f: 1.1 } },
  course: { clip: 'Run', arms: 'libre', pace: { m: 3.1, f: 2.5 } },
  panique: { clip: 'Run', arms: 'tete', pace: { m: 3.1, f: 2.5 } },
  mains_levees: { clip: 'hands_up', arms: 'libre', slow: true, instead: { clip: 'Idle_Neutral', arms: 'levees' } },
  accroupi: { clip: 'crouch', arms: 'tete' },
  filme: { clip: 'film', arms: 'libre', slow: true, instead: { clip: 'Idle_Neutral', arms: 'telephone' } },
  assis: { clip: 'sit', arms: 'libre', slow: true, instead: { clip: 'crouch', arms: 'libre' } },
  discute: { clip: 'talk', arms: 'libre', slow: true },
  fume: { clip: 'smoke', arms: 'libre', slow: true },
  telephone: { clip: 'phone', arms: 'libre', slow: true, instead: { clip: 'Idle_Neutral', arms: 'telephone' } },
  salue: { clip: 'Wave', arms: 'libre' },
};
const ANIMS = Object.keys(RECIPES) as CrowdAnim[];
/** Direction du bras puis de l'avant-bras, x vers l'extérieur. */
const ARMS: Record<Exclude<Pose, 'libre'>, { upper: [number, number, number]; fore: [number, number, number]; both: boolean }> = {
  levees: { upper: [0.8, 0.45, 0.15], fore: [0.12, 1, 0.1], both: true },
  tete: { upper: [0.7, 0.6, 0.35], fore: [-0.62, 0.7, -0.2], both: true },
  telephone: { upper: [0.1, -0.25, 0.9], fore: [-0.25, 0.75, 0.6], both: false },
};

interface Track { row: number; frames: number; duration: number; pace: number }
interface State {
  person: CrowdPerson; phase: number; anim: CrowdAnim; seen: number;
  /** De 0 à 1 : personne n'apparaît ni ne disparaît d'un coup. */
  presence: number;
  from: number; blend: number; tint: Color | null; tintKey: string | undefined;
}

const q1 = new Quaternion(), q2 = new Quaternion(), a3 = new Vector3(), b3 = new Vector3(), d3 = new Vector3();
/** Tourne un os pour que son enfant parte dans la direction voulue. */
function aim(bone: Object3D, child: Object3D, dir: readonly [number, number, number], side: number): void {
  a3.setFromMatrixPosition(bone.matrixWorld);
  b3.setFromMatrixPosition(child.matrixWorld).sub(a3).normalize();
  q1.setFromUnitVectors(b3, d3.set(dir[0] * side, dir[1], dir[2]).normalize()).multiply(bone.getWorldQuaternion(q2));
  bone.quaternion.copy(bone.parent!.getWorldQuaternion(q2).invert().multiply(q1));
  bone.updateWorldMatrix(false, true);
}
function pose(body: Object3D, kind: Pose): void {
  if (kind === 'libre') return;
  const { upper, fore, both } = ARMS[kind];
  for (const s of both ? ['L', 'R'] : ['R']) {
    const u = body.getObjectByName(`UpperArm${s}`), l = body.getObjectByName(`LowerArm${s}`), w = body.getObjectByName(`Wrist${s}`);
    if (!u || !l || !w) continue;
    const side = Math.sign(a3.setFromMatrixPosition(u.matrixWorld).x) || 1;
    aim(u, l, upper, side);
    aim(l, w, fore, side);
  }
}

/** 1 = haut, 0,5 = bas, 0 = peau, tête et pieds. */
function clothes(mesh: SkinnedMesh): BufferAttribute {
  const { color, skinIndex, skinWeight } = mesh.geometry.attributes;
  const names = mesh.skeleton.bones.map((b) => b.name);
  const out = new Float32Array(skinIndex.count);
  for (let i = 0; i < out.length; i++) {
    let best = 0;
    for (let k = 1; k < 4; k++) if (skinWeight.getComponent(i, k) > skinWeight.getComponent(i, best)) best = k;
    const bone = names[skinIndex.getComponent(i, best)] ?? '';
    const r = color.getX(i), g = color.getY(i), b = color.getZ(i);
    const skin = r > 0.4 && Math.abs(g / r - 0.675) < 0.05 && Math.abs(b / r - 0.39) < 0.05;
    if (skin || /^(Head|Neck|Foot|PT)/.test(bone)) continue;
    out[i] = /^(UpperLeg|LowerLeg|Hips)/.test(bone) ? 0.5 : 1;
  }
  return new BufferAttribute(out, 1);
}

/** Ce que `slim.ts` attend : places, puis normales et couleurs. */
function toSlim(id: string, g: BufferGeometry): SlimAsk {
  const { position: p, normal: n, color: c } = g.attributes, pos = new Float32Array(p.count * 3), attrs = new Float32Array(p.count * 6);
  for (let i = 0, a = 0, b = 0; i < p.count; i++) {
    pos[a++] = p.getX(i); pos[a++] = p.getY(i); pos[a++] = p.getZ(i);
    attrs[b++] = n.getX(i); attrs[b++] = n.getY(i); attrs[b++] = n.getZ(i); attrs[b++] = c.getX(i); attrs[b++] = c.getY(i); attrs[b++] = c.getZ(i);
  }
  return { id, index: Uint32Array.from(g.index!.array), pos, attrs, tris: LIGHT_TRIS };
}
/** Même maillage, moins de triangles : sommets et attributs d'origine, indices réduits puis tassés. */
function lightened(g: BufferGeometry, { index, remap, count }: SlimBack): BufferGeometry {
  const out = new BufferGeometry(), total = g.attributes.position.count;
  for (const [name, a] of Object.entries(g.attributes)) {
    const Kind = a.array.constructor as new (length: number) => Float32Array;
    const b = new BufferAttribute(new Kind(count * a.itemSize), a.itemSize, a.normalized);
    for (let i = 0; i < total; i++) if (remap[i] < count) for (let k = 0; k < a.itemSize; k++) b.setComponent(remap[i], k, a.getComponent(i, k));
    out.setAttribute(name, b);
  }
  out.setIndex(new BufferAttribute(count > 65535 ? index : Uint16Array.from(index), 1));
  return out;
}

class Kind {
  readonly tracks = {} as Record<CrowdAnim, Track>;
  readonly mesh: Mesh;
  readonly mirror: Mesh;
  private full: InstancedBufferGeometry;
  private light: InstancedBufferGeometry;
  private attrs: InstancedBufferAttribute[];
  private place = new InstancedBufferAttribute(new Float32Array(PER_MODEL * 4), 4);
  private pose = new InstancedBufferAttribute(new Float32Array(PER_MODEL * 4), 4);
  private tint = new InstancedBufferAttribute(new Float32Array(PER_MODEL * 4), 4);
  private owned: BufferGeometry | null = null;
  readonly base: BufferGeometry;
  private n = 0;

  constructor(source: BufferGeometry, cloth: BufferAttribute, material: Mesh['material'], depth: Mesh['customDepthMaterial']) {
    const base = new BufferGeometry();
    base.index = source.index;
    for (const name of ['position', 'normal', 'color', 'skinIndex', 'skinWeight']) base.setAttribute(name, source.attributes[name]);
    base.setAttribute('aCloth', cloth);
    this.base = base;
    this.attrs = [this.place, this.pose, this.tint];
    // Le modèle allégé arrive un peu après (`slim.ts`) : d'ici là, l'entier sert partout.
    this.full = this.light = this.instanced(base);
    this.mesh = new Mesh(this.full, material);
    this.mirror = new Mesh(this.light, material);
    this.mirror.layers.set(REFLECT_LAYER);
    this.mesh.receiveShadow = this.mirror.receiveShadow = true;
    this.mesh.customDepthMaterial = depth;
    for (const m of [this.mesh, this.mirror]) { m.frustumCulled = false; m.matrixAutoUpdate = false; m.renderOrder = PEOPLE_ORDER; }
  }
  private instanced(g: BufferGeometry): InstancedBufferGeometry {
    const out = new InstancedBufferGeometry();
    out.index = g.index;
    for (const [name, a] of Object.entries(g.attributes)) out.setAttribute(name, a);
    (['iPlace', 'iPose', 'iTint'] as const).forEach((name, i) => out.setAttribute(name, this.attrs[i].setUsage(DynamicDrawUsage)));
    return out;
  }
  slim(back: SlimBack): void {
    this.owned = lightened(this.base, back);
    this.light = this.instanced(this.owned);
    this.mirror.geometry = this.light;
  }
  begin(): void { this.n = 0; }
  push(p: CrowdPerson, a: number, b: number, mix: number, presence: number, tint: Color | null): void {
    if (this.n >= PER_MODEL) return;
    this.place.setXYZW(this.n, p.x, p.z, p.heading, 1);
    this.pose.setXYZW(this.n, a, b, mix, presence);
    if (tint) this.tint.setXYZW(this.n, tint.r, tint.g, tint.b, 1); else this.tint.setXYZW(this.n, 1, 1, 1, 0);
    this.n++;
  }
  end(view: number): void {
    const far = view > FAR_VIEW;
    this.mesh.geometry = view > NEAR_VIEW ? this.light : this.full;
    this.mesh.castShadow = !far;
    this.full.instanceCount = this.light.instanceCount = this.n;
    this.mesh.visible = this.n > 0;
    this.mirror.visible = this.n > 0 && !far;
    if (!this.n) return;
    for (const a of this.attrs) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * a.itemSize); a.needsUpdate = true; }
  }
  dispose(): void { this.full.dispose(); this.light.dispose(); this.owned?.dispose(); }
}

export class Crowd {
  readonly group = new Group();
  private kinds = new Map<string, Kind | null>();
  private states = new Map<number, State>();
  private poses: PoseTexture;
  private rows = 0;
  private material;
  private depth;
  private mark = 0;
  private spare: string | null;

  /** Modèles en train d'être cuits, le premier d'abord. */
  private oven: { id: string; steps: Generator<void, Kind> }[] = [];
  private slimmer: Worker | null = null;

  constructor(private lib: Library) {
    const longest = ANIMS.reduce((n, a) => n + Math.max(...(['m', 'f'] as const).map((s) => this.framesOf(this.recipeOf(s, a).clip, a))), 0);
    this.poses = new PoseTexture(Math.max(1, longest * MAX_MODELS));
    this.material = skinMaterial('crowd', { value: this.poses.texture });
    this.depth = skinDepth('crowd', { value: this.poses.texture });
    const civil = [...lib.characters.keys()].filter((id) => id.startsWith('passant'));
    this.spare = civil[0] ?? lib.characters.keys().next().value ?? null;
    // Un modèle qui n'arrive pas d'ici garde son corps entier : plus lourd de loin, jamais absent.
    this.slimmer = new Worker(new URL('./slim.ts', import.meta.url), { type: 'module' });
    this.slimmer.onmessage = ({ data }: MessageEvent<SlimBack>) => this.kinds.get(data.id)?.slim(data);
    for (const id of civil.slice(0, MAX_MODELS)) if (this.usable(id)) this.oven.push({ id, steps: this.bake(id) });
  }

  /** Cuit les passants petit à petit, pendant le menu. Celui dont on a besoin avant se finit d'un coup. */
  warm(budget: number): void {
    const start = performance.now();
    while (this.oven.length && performance.now() - start < budget) {
      const { id, steps } = this.oven[0], { done, value } = steps.next();
      if (!done) continue;
      this.oven.shift();
      this.serve(id, value);
      // La texture des poses part en une fois, quand tout y est.
      if (!this.oven.length) this.poses.commit();
    }
  }
  private serve(id: string, k: Kind): void {
    this.kinds.set(id, k);
    this.group.add(k.mesh, k.mirror);
    const ask = toSlim(id, k.base);
    this.slimmer?.postMessage(ask, [ask.index.buffer, ask.pos.buffer, ask.attrs.buffer]);
  }
  private usable(id: string): boolean { return this.lib.characters.has(id) && this.lib.clips[sexOf(id)].size > 0; }

  private recipeOf(sex: 'm' | 'f', anim: CrowdAnim): { clip: AnimationClip | null; arms: Pose } {
    const set = this.lib.clips[sex], { clip, arms, instead } = RECIPES[anim], found = set.get(clip);
    if (found) return { clip: found, arms };
    return { clip: (instead && set.get(instead.clip)) ?? set.get('Idle_Neutral') ?? null, arms: instead?.arms ?? 'libre' };
  }
  private framesOf(clip: AnimationClip | null, anim: CrowdAnim): number {
    return clip ? Math.max(2, Math.round(clip.duration * (RECIPES[anim].slow ? SLOW_FPS : FPS))) : 0;
  }

  /** Cuit un modèle au premier usage, environ 20 ms. Ceux des passants le sont pendant le menu (`warm`). */
  private kind(id: string): Kind | null {
    const known = this.kinds.get(id);
    if (known !== undefined) return known;
    const at = this.oven.findIndex((o) => o.id === id);
    if (at < 0 && (!this.usable(id) || [...this.kinds.values()].filter(Boolean).length + this.oven.length >= MAX_MODELS)) { this.kinds.set(id, null); return null; }
    const steps = at < 0 ? this.bake(id) : this.oven.splice(at, 1)[0].steps;
    for (;;) {
      const { done, value } = steps.next();
      if (!done) continue;
      this.serve(id, value);
      this.poses.commit();
      return value;
    }
  }

  private *bake(id: string): Generator<void, Kind> {
    const model = this.lib.characters.get(id)!, sex = sexOf(id);
    const body = clone(model.scene);
    let skin: SkinnedMesh | null = null;
    body.traverse((o) => { if ((o as SkinnedMesh).isSkinnedMesh) skin ??= o as SkinnedMesh; });
    const mesh = skin as unknown as SkinnedMesh;
    const kind = new Kind(mesh.geometry, clothes(mesh), this.material, this.depth);
    const mixer = new AnimationMixer(body);
    const m = new Matrix4();
    // Ses lignes sont prises d'avance : deux modèles peuvent se cuire en même temps.
    let next = this.rows;
    this.rows += ANIMS.reduce((n, a) => n + this.framesOf(this.recipeOf(sex, a).clip, a), 0);
    for (const anim of ANIMS) {
      yield;
      const made = this.recipeOf(sex, anim), clip = made.clip!, frames = this.framesOf(clip, anim);
      mixer.stopAllAction();
      mixer.clipAction(clip).reset().play();
      for (let f = 0; f < frames; f++) {
        mixer.setTime((f / frames) * clip.duration);
        body.updateMatrixWorld(true);
        pose(body, made.arms);
        this.poses.write(next + f, mesh, m);
      }
      kind.tracks[anim] = { row: next, frames, duration: clip.duration, pace: RECIPES[anim].pace?.[sex] ?? 0 };
      next += frames;
    }
    mixer.uncacheRoot(body);
    return kind;
  }

  /** `dt` : 0 en pause. Une personne absente de la liste s'efface en un quart de seconde. */
  update(list: readonly CrowdPerson[], dt: number, camera: OrthographicCamera, view: number, marks: Marks): void {
    this.mark++;
    for (const p of list) {
      let s = this.states.get(p.id);
      if (!s) {
        s = { person: p, phase: (p.id * 0.618) % 1, anim: p.anim, seen: 0, presence: 0, from: 0, blend: 1, tint: null, tintKey: undefined };
        this.states.set(p.id, s);
      }
      s.person = p;
      s.seen = this.mark;
      if (s.tintKey !== p.tint) { s.tintKey = p.tint; s.tint = p.tint ? new Color(p.tint) : null; }
    }
    for (const k of this.kinds.values()) k?.begin();
    const e = camera.matrixWorldInverse.elements;
    for (const [id, s] of this.states) {
      const p = s.person;
      s.presence = Math.min(1, s.presence + (s.seen === this.mark ? dt : -dt) * 4);
      if (s.presence <= 0 && s.seen !== this.mark) { this.states.delete(id); continue; }
      const kind = this.kind(p.model) ?? (this.spare ? this.kind(this.spare) : null);
      if (!kind) continue;
      let track = kind.tracks[s.anim];
      if (s.anim !== p.anim) {
        s.from = track.row + (Math.floor(s.phase * track.frames) % track.frames);
        s.blend = 0;
        s.anim = p.anim;
        track = kind.tracks[s.anim];
      }
      const rate = track.pace && p.speed > 0.05 ? Math.min(2.6, Math.max(0.3, p.speed / track.pace)) : 1;
      s.phase = (s.phase + (dt * rate) / track.duration) % 1;
      s.blend = Math.min(1, s.blend + dt / BLEND);
      // Hors du cadre, un corps et son ombre comprises : rien à dessiner.
      const cx = e[0] * p.x + e[4] + e[8] * p.z + e[12], cy = e[1] * p.x + e[5] + e[9] * p.z + e[13];
      if (cx < camera.left - 2.5 || cx > camera.right + 2.5 || cy < camera.bottom - 2.5 || cy > camera.top + 2.5) continue;
      const at = s.phase * track.frames, f = Math.floor(at) % track.frames;
      if (s.blend < 1) kind.push(p, s.from, track.row + f, s.blend * s.blend * (3 - 2 * s.blend), s.presence, s.tint);
      else kind.push(p, track.row + f, track.row + ((f + 1) % track.frames), at - Math.floor(at), s.presence, s.tint);
      marks.add(SHAPE.shadow, p.x, 0.05, p.z, 1.25, 1.25, 0, [0, 0, 0.01], 0.6 * s.presence);
    }
    for (const k of this.kinds.values()) k?.end(view);
  }

  dispose(): void {
    this.slimmer?.terminate();
    for (const k of this.kinds.values()) k?.dispose();
    this.material.dispose();
    this.depth.dispose();
    this.poses.dispose();
  }
}
