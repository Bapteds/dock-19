/**
 * Personnages : clones animés, arme en main, contour de camp, chutes et portage.
 * Les squelettes restent propres à chaque homme ; le dessin se fait par modèle (`skin.ts`), corps et contours ensemble.
 */
import {
  AnimationClip, AnimationMixer, BatchedMesh, BoxGeometry, CapsuleGeometry, Color, DynamicDrawUsage, Group,
  BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, LoopOnce, LoopRepeat, Matrix4, Mesh, MeshLambertMaterial, NoBlending,
  Quaternion, Vector3, type AnimationAction, type BufferGeometry, type Camera, type Material, type Object3D, type SkinnedMesh,
} from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { type AssetId, type Faction, type HeldWeaponId, type MissionState, type Unit } from '../core/types';
import { ASSETS, WEAPONS } from '../data';
import type { Library } from './assets';
import { Puppet, type HeroPose } from './avatar';
import { Merger } from './city';
import { CIVIL, FOE, HERO, POLICE, RIVAL, TEAM, type Rgb } from './marks';
import { patchMaterial, REFLECT_LAYER, U } from './shared';
import { clothes, PEOPLE_ORDER, PoseTexture, rigidAttributes, skinDepth, skinMaterial } from './skin';

const FACTION: Record<Faction, Rgb> = { equipe: TEAM, gang: RIVAL, police: POLICE, civil: CIVIL };
/** Place de l'arme dans l'os `WristR`, mesurée par blender-personnages. */
const GRIP = new Matrix4().compose(new Vector3(-0.02, 0.09, -0.03), new Quaternion(-0.5, 0.5, 0.5, 0.5), new Vector3(1, 1, 1));
/** Vitesse au sol des clips à timeScale 1, en m/s. */
const PACE = { m: { Walk: 1.37, Run: 3.1, Run_Shoot: 3.1, long_walk: 1.37, long_run: 3.1, carry: 0.97, shield_walk: 0.8, shield_aim: 0.8 }, f: { Walk: 1.1, Run: 2.5, Run_Shoot: 2.5, long_walk: 1.1, long_run: 2.5, carry: 0.97 } } as const;
const ONCE = new Set(['Death', 'HitRecieve', 'HitRecieve_2', 'reload', 'crouch_reload', 'Sword_Slash', 'Punch_Right', 'Punch_Left', 'Roll']);
const UPPER = /^(Torso|Chest|Neck|Head|Shoulder|UpperArm|LowerArm|Wrist|Index|Middle|Ring|Pinky|Thumb)/;
const MAX_REFLECTED = 10;
const HELD = (Object.keys(WEAPONS) as HeldWeaponId[]).filter((id) => WEAPONS[id].asset);
const RIGHT = /^(Shoulder|UpperArm|LowerArm|Wrist|Index|Middle|Ring|Pinky|Thumb).*R(_|\.|$)/;
/** Place du bouclier dans l'os `WristL`, calée sur le clip `shield_walk`. */
const SHIELD = new Matrix4().compose(new Vector3(-0.58, 0.1, 0.1), new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), -Math.PI / 2), new Vector3(1, 1, 1));
/** Tenues si sombres que le contour doit tout faire. */
const DARK = new Set(['intervention_1', 'joueur_sombre']);
/**
 * Dessinés après les halos (6) et avant la pluie (8) : aucune lueur ne passe devant un homme.
 * Matière pleine malgré `transparent`, qui ne sert qu'à choisir ce rang. Alpha 0 : `post.ts` n'y ajoute pas de lueur.
 */
const OVER_HALOS = { transparent: true, blending: NoBlending } as const;
/** Au-delà, l'ombre douce au sol suffit. */
const MAX_SHADOWS = 14;
/** Vue de très loin : ni l'ombre portée ni le reflet d'un homme ne se lisent, ces dessins sont économisés. */
export const FAR_VIEW = 70;
/** Hommes affichés à la fois, au plus : une ligne de la texture de poses chacun. */
const MAX_ACTORS = 96;
const MAX_WEAPONS = 96;

/** Pose à prendre tant qu'un clip manque au pack. */
const INSTEAD: Record<string, string> = {
  long_aim: 'Idle_Gun_Pointing', crouch_long_aim: 'crouch_aim', long_walk: 'Walk', long_run: 'Run_Shoot', carried: 'Death',
  shield_aim: 'shield_walk', shield_walk: 'Walk', crouch_treat: 'Interact',
};
/** Origine de `carried` par rapport à l'os `UpperArmL` du porteur : sa gauche, le haut, l'avant. */
const LOAD = new Vector3(0.14, 0.2, 0.1);

/** Jambes et bassin d'un clip, buste et bras d'un autre. */
function combine(clips: Map<string, AnimationClip>, lower: string, upper: string, name: string, part = UPPER): void {
  const low = clips.get(lower), high = clips.get(upper);
  if (!low || !high) return;
  const tracks = [...low.tracks.filter((t) => !part.test(t.name)), ...high.tracks.filter((t) => part.test(t.name))];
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
  /** Penché à la fenêtre d'une voiture : côté (1 = gauche du véhicule) et cap du véhicule. */
  leaning?: { side: 1 | -1; heading: number };
  /** Assis dans une voiture ouverte : hauteur de ses pieds. */
  aboard?: number;
  /** À bord : `sans`, la carrosserie les cache et elles passeraient sous le plancher ; `courtes`, les pieds sont posés dessus. */
  legs?: 'sans' | 'courtes';
  /** Bouclier au bras gauche. */
  shield?: boolean;
  /** Durée voulue d'un clip joué une fois. */
  duration: number;
  /** Vêtements teints à la couleur de son gang, en lumière linéaire. */
  dye?: Rgb;
  /** Personnage du joueur : liseré à lui. */
  hero?: boolean;
  /** Civil qui se bat : liseré rouge tant que cela dure. */
  foe?: boolean;
  /** Sur lui, et outil en main à la place de l'arme. */
  gear?: { bag: 'sac_dos' | 'sac_butin' | null; /** Remplissage, de 0 à 1. */ fill: number; masked: boolean; tool: Tool | null };
  /** Personnage du joueur debout : jambes et buste séparés, `clip` ne sert plus. */
  puppet?: HeroPose;
}

/** Portés sur le corps ou tenus pendant une effraction. */
const GEAR = ['sac_dos', 'sac_butin', 'masque', 'outil_pied_de_biche', 'outil_perceuse', 'trousse_crochets', 'sac_repas'] as const satisfies readonly AssetId[];
export type Tool = 'outil_pied_de_biche' | 'outil_perceuse' | 'trousse_crochets' | 'sac_repas';

class Actor {
  readonly root = new Group();
  readonly body: Object3D;
  /** Squelette seul : la peau est dessinée par `Batch`. Null pour une forme simple. */
  skin: SkinnedMesh | null = null;
  readonly wrist: Object3D | null = null;
  readonly left: Object3D | null = null;
  readonly shoulder: Object3D | null = null;
  readonly hips: Object3D | null = null;
  readonly head: Object3D | null = null;
  readonly chest: Object3D | null = null;
  readonly mixer: AnimationMixer | null = null;
  readonly sex: 'm' | 'f';
  readonly rim = new Color();
  /** Le liseré de son camp. */
  readonly calm = new Color();
  readonly outlined: boolean;
  /** Éclat d'un coup, vers 0. Négatif : rouge, pour le personnage du joueur. */
  hit = 0;
  fade = 0;
  /** Présence du liseré d'un civil qui se bat, de 0 à 1. */
  foe = 0;
  row = 0;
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
  puppet: Puppet | null = null;
  readonly hand = new Matrix4();

  constructor(readonly model: string, lib: Library, faction: Faction) {
    this.sex = sexOf(model);
    const source = lib.characters.get(model);
    const color = FACTION[faction];
    this.outlined = faction !== 'civil' && !!source;
    this.rim.setRGB(color[0], color[1], color[2]).multiplyScalar(faction === 'civil' ? 0.12 : DARK.has(model) ? 1.1 : 0.55);
    this.calm.copy(this.rim);
    if (source && lib.clips[this.sex].size) {
      this.body = clone(source.scene);
      this.body.traverse((o) => { if ((o as SkinnedMesh).isSkinnedMesh) this.skin ??= o as SkinnedMesh; });
      this.wrist = this.body.getObjectByName('WristR') ?? null;
      this.left = this.body.getObjectByName('WristL') ?? null;
      this.shoulder = this.body.getObjectByName('UpperArmL') ?? null;
      this.hips = this.body.getObjectByName('Body') ?? null;
      this.head = this.body.getObjectByName('Head') ?? null;
      this.chest = this.body.getObjectByName('Chest') ?? null;
      this.mixer = new AnimationMixer(this.body);
    } else this.body = new Group();
    this.root.add(this.body);
  }

  /** Jambes et buste séparés ; faux si le modèle n'a pas de squelette. */
  mime(clips: Map<string, AnimationClip>, pose: HeroPose, dt: number, realDt: number): boolean {
    if (!this.mixer) return false;
    if (!this.puppet) { this.mixer.stopAllAction(); this.puppet = new Puppet(this.body, this.mixer, clips); }
    this.puppet.pose(pose, dt, realDt);
    return true;
  }
  /** Retour aux clips entiers. */
  unmime(): void {
    if (!this.puppet) return;
    this.puppet.release();
    this.puppet = this.action = null;
    this.current = 'debout';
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
    if ((name === 'carry' || name === 'shield_walk' || name === 'shield_aim') && speed <= 0.05) this.action!.timeScale = 0;
    else if (pace && speed > 0.05) this.action!.timeScale = Math.min(2.6, Math.max(0.3, speed / pace));
    else this.action!.timeScale = ONCE.has(name) && duration > 0 ? clip.duration / duration : 1;
  }

  /** Relève le buste, après l'animation de l'image. */
  recline(angle: number): void {
    this.body.getObjectByName('Abdomen')?.rotateX(angle);
  }

  private tucked: ActorInput['legs'];
  /** Jambes de quelqu'un à bord. Les clips ne touchent pas à l'échelle des os : elle est rendue quand il descend. */
  tuck(legs: ActorInput['legs']): void {
    if (legs === this.tucked) return;
    this.tucked = legs;
    for (const side of ['L', 'R']) {
      this.body.getObjectByName(`UpperLeg${side}`)?.scale.setScalar(legs === 'sans' ? 0.01 : 1);
      this.body.getObjectByName(`LowerLeg${side}`)?.scale.set(1, legs === 'courtes' ? 0.45 : 1, 1);
    }
  }

  /** Recopie la pose de l'image dans la texture commune. */
  bake(poses: PoseTexture, m: Matrix4): void {
    if (this.skin) poses.write(this.row, this.skin, m);
    else poses.set(this.row, 0, m.copy(this.body.matrixWorld).multiply(RAISE));
  }

  dispose(): void {
    this.mixer?.stopAllAction();
    this.root.removeFromParent();
  }
}
const FOE_RIM = new Color().setRGB(FOE[0], FOE[1], FOE[2]).multiplyScalar(0.62);
/** Sac à dos, et sac de sport en travers des reins. */
const BACKPACK = new Matrix4().makeTranslation(0, -0.047, -0.121), DUFFEL = new Matrix4().makeRotationZ(0.35).setPosition(0, -0.16, -0.24);
const THICK = new Vector3();
const LEAN = new Vector3(), HIP = new Vector3(0, 0.95, 0);
const RAISE = new Matrix4().makeTranslation(0, 0.9, 0);
const WOMEN = new Set(['policier_2', 'secouriste_1', 'avocat_1']);
export const sexOf = (model: string): 'm' | 'f' => (WOMEN.has(model) || model.startsWith('passante') ? 'f' : 'm');

/** Tous les hommes d'un même modèle. Ordre des instances : corps du plus proche au plus lointain, puis contours. */
class Batch {
  readonly mesh: Mesh;
  private geometry = new InstancedBufferGeometry();
  private fx = new InstancedBufferAttribute(new Float32Array(MAX_ACTORS * 2 * 4), 4);
  private rim = new InstancedBufferAttribute(new Float32Array(MAX_ACTORS * 2 * 3), 3);
  private tint = new InstancedBufferAttribute(new Float32Array(MAX_ACTORS * 2 * 3), 3);
  private dye = new InstancedBufferAttribute(new Float32Array(MAX_ACTORS * 2 * 4), 4);
  private bodies: { a: Actor; shadow: boolean; mirror: boolean }[] = [];
  private shadows = 0;
  private mirrored = 0;

  constructor(source: BufferGeometry, private real: boolean, material: Material, depth: Material) {
    const g = this.geometry;
    g.index = source.index;
    for (const [name, a] of Object.entries(source.attributes)) g.setAttribute(name, a);
    for (const [name, a] of [['iFx', this.fx], ['iRim', this.rim], ['iTint', this.tint], ['iDye', this.dye]] as const) g.setAttribute(name, a.setUsage(DynamicDrawUsage));
    const mesh = this.mesh = new Mesh(g, material);
    mesh.customDepthMaterial = depth;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    mesh.renderOrder = PEOPLE_ORDER;
    mesh.layers.enable(REFLECT_LAYER);
    // Une même réserve, lue plus ou moins loin selon la passe.
    mesh.onBeforeShadow = () => { g.instanceCount = this.shadows; };
    mesh.onAfterShadow = () => { g.instanceCount = this.total; };
    mesh.onBeforeRender = (_gl, _scene, camera: Camera) => { g.instanceCount = camera.layers.isEnabled(0) ? this.total : this.mirrored; };
  }
  private total = 0;

  begin(): void { this.bodies.length = 0; }
  add(a: Actor, shadow: boolean, mirror: boolean): void { this.bodies.push({ a, shadow, mirror }); }
  end(): void {
    const { bodies } = this;
    this.shadows = this.mirrored = 0;
    let n = 0;
    const push = (a: Actor, ink: number) => {
      this.fx.setXYZW(n, a.row, a.hit, a.fade, ink);
      this.rim.setXYZ(n, a.rim.r, a.rim.g, a.rim.b);
      // Forme simple : la couleur du camp, faute de mieux.
      const c = FACTION[a.input.faction];
      if (this.real) this.tint.setXYZ(n, 1, 1, 1); else this.tint.setXYZ(n, c[0] * 0.4 + 0.15, c[1] * 0.4 + 0.15, c[2] * 0.4 + 0.15);
      const dye = a.input.dye;
      if (dye) this.dye.setXYZW(n, dye[0], dye[1], dye[2], 1); else this.dye.setXYZW(n, 0, 0, 0, 0);
      n++;
    };
    for (const b of bodies) {
      push(b.a, 0);
      if (b.shadow) this.shadows = n;
      if (b.mirror) this.mirrored = n;
    }
    for (const { a } of bodies) if ((a.outlined || a.foe > 0.05) && a.input.visible) push(a, U.uPx.value * (a.outlined ? 1 : a.foe) * (1.05 + (a.foe > 0 ? 0.3 : 0) + a.input.emphasis * 0.7 + (a.input.hero ? 0.25 : 0) + (DARK.has(a.model) ? 0.35 : 0)));
    this.total = this.geometry.instanceCount = n;
    this.mesh.visible = n > 0;
    if (!n) return;
    for (const a of [this.fx, this.rim, this.tint, this.dye]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, n * a.itemSize);
      a.needsUpdate = true;
    }
  }
  dispose(): void { this.geometry.dispose(); }
}

const BAG = new Vector3();

export class Characters {
  readonly group = new Group();
  private actors = new Map<number, Actor>();
  private weapons = new Map<HeldWeaponId | 'bouclier' | (typeof GEAR)[number], { geometry: number; muzzle: Matrix4; ejection: Matrix4 }>();
  /** Toutes les armes tenues, un seul appel de dessin. */
  private arsenal: BatchedMesh;
  private held: number[] = [];
  private mark = 0;
  private batches = new Map<string, Batch>();
  private poses = new PoseTexture(MAX_ACTORS);
  private rows: number[] = Array.from({ length: MAX_ACTORS }, (_, i) => MAX_ACTORS - 1 - i);
  private material = skinMaterial('actor', { value: this.poses.texture });
  private depth = skinDepth('actor', { value: this.poses.texture });
  private spare: BufferGeometry | null = null;

  constructor(private lib: Library) {
    for (const set of [lib.clips.m, lib.clips.f]) {
      combine(set, 'crouch', 'reload', 'crouch_reload');
      combine(set, 'crouch', 'Idle_Gun_Pointing', 'crouch_aim');
      combine(set, 'crouch', 'Interact', 'crouch_treat');
      combine(set, 'Walk', 'long_aim', 'long_walk');
      combine(set, 'Run_Shoot', 'long_aim', 'long_run');
      combine(set, 'shield_walk', 'Idle_Gun_Pointing', 'shield_aim', RIGHT);
    }
    const geometries = [...HELD, 'bouclier' as const, ...GEAR].map((id) => {
      const asset = id in WEAPONS ? WEAPONS[id as HeldWeaponId].asset as AssetId : id as AssetId;
      const merger = new Merger(lib);
      merger.add({ asset, x: 0, z: 0, rotY: 0 });
      let geometry = Merger.geometry(merger.palette);
      if (!geometry) {
        geometry = new BoxGeometry(...ASSETS[asset].size);
        geometry.setAttribute('aObj', new InstancedBufferAttribute(new Float32Array(geometry.attributes.position.count), 1));
      }
      return { id, geometry, nodes: lib.model(asset).nodes };
    });
    const sum = (f: (g: BufferGeometry) => number) => geometries.reduce((n, g) => n + f(g.geometry), 0);
    this.arsenal = new BatchedMesh(
      MAX_WEAPONS, sum((g) => g.attributes.position.count), sum((g) => g.index!.count),
      patchMaterial(new MeshLambertMaterial({ map: lib.palette, ...OVER_HALOS }), 'prop'),
    );
    this.arsenal.renderOrder = PEOPLE_ORDER;
    this.arsenal.frustumCulled = this.arsenal.perObjectFrustumCulled = this.arsenal.sortObjects = false;
    for (const { id, geometry, nodes } of geometries) {
      this.weapons.set(id, { geometry: this.arsenal.addGeometry(geometry), muzzle: nodes.get('bouche') ?? new Matrix4(), ejection: nodes.get('ejection') ?? new Matrix4() });
      geometry.dispose();
    }
    for (let i = 0; i < MAX_WEAPONS; i++) {
      this.held.push(this.arsenal.addInstance(0));
      this.arsenal.setVisibleAt(i, false);
    }
    this.group.add(this.arsenal);
  }

  private batchOf(a: Actor): Batch {
    const key = a.skin ? a.model : '';
    let b = this.batches.get(key);
    if (!b) {
      let source = a.skin?.geometry;
      if (!source) {
        source = this.spare = new CapsuleGeometry(0.28, 1.2, 4, 10);
        for (const [name, attr] of Object.entries(rigidAttributes(source.attributes.position.count))) source.setAttribute(name, attr);
        source.setAttribute('aSmooth', source.attributes.normal);
        source.setAttribute('aCloth', new BufferAttribute(new Float32Array(source.attributes.position.count), 1));
      } else if (!source.attributes.aCloth) source.setAttribute('aCloth', clothes(a.skin!));
      this.batches.set(key, (b = new Batch(source, !!a.skin, this.material, this.depth)));
      this.group.add(b.mesh);
    }
    return b;
  }

  begin(): void { this.mark++; }
  /** Main droite de cet homme à cette image, s'il se voit. */
  handOf(id: number): Matrix4 | null {
    const a = this.actors.get(id);
    return a?.wrist && a.root.visible && a.fade > 0.6 ? a.wrist.matrixWorld : null;
  }
  clear(): void { for (const [id, a] of this.actors) this.remove(id, a); }

  set(input: ActorInput): void {
    // Personnage chargé à la demande : invisible le temps d'arriver, jamais une capsule.
    if (!this.lib.ready([input.model])) { this.lib.fetch([input.model]); return; }
    let a = this.actors.get(input.id);
    if (a && a.model !== input.model) { this.remove(input.id, a); a = undefined; }
    if (!a) {
      const row = this.rows.pop();
      if (row === undefined) return;
      a = new Actor(input.model, this.lib, input.faction);
      a.row = row;
      this.actors.set(input.id, a);
    }
    a.input = input;
    if (input.hero) a.rim.setRGB(HERO[0], HERO[1], HERO[2]);
    a.seen = this.mark;
  }

  private remove(id: number, a: Actor): void {
    a.dispose();
    this.rows.push(a.row);
    this.actors.delete(id);
  }

  /** `dt` d'animation : 0 en pause. */
  end(dt: number, realDt: number, focus: { x: number; z: number }, visibleRadius: number, view: number): void {
    for (const [id, a] of this.actors) if (a.seen !== this.mark) this.remove(id, a);
    let armed = 0;
    const order = [...this.actors.values()].sort((p, q) => Number(p.input.carriedBy !== null) - Number(q.input.carriedBy !== null));
    const near: { a: Actor; d: number }[] = [];
    const m = new Matrix4();
    for (const a of order) {
      const i = a.input;
      a.fade = Math.min(1, Math.max(0, a.fade + (i.visible ? realDt * 5 : -realDt * 3)));
      const d = Math.hypot(i.x - focus.x, i.z - focus.z);
      a.root.visible = a.fade > 0.02 && d < visibleRadius;
      a.hit = a.hit < 0 ? Math.min(0, a.hit + realDt * 4.2) : Math.max(0, a.hit - realDt * 7);
      if (i.foe || a.foe > 0) {
        a.foe = Math.min(1, Math.max(0, a.foe + (i.foe ? realDt * 6 : -realDt * 4)));
        a.rim.copy(a.calm).lerp(FOE_RIM, a.foe);
      }
      if (a.oneShot && (a.oneShot.left -= dt) <= 0) a.oneShot = null;
      if (!a.root.visible) continue;
      const clip = a.oneShot && !i.down ? a.oneShot.clip : i.clip;
      const mimed = !!i.puppet && !!a.mixer;
      if (!mimed) { a.unmime(); a.play(this.lib.clips[a.sex], clip, i.speed, a.oneShot ? 0 : i.duration); }
      if (!i.down) a.knockGoal.set(0, 0, 0);
      a.knock.lerp(a.knockGoal, 1 - Math.exp(-dt * 9));
      a.hop = Math.max(0, a.hop - dt * 2.4);
      const carrier = i.carriedBy === null ? null : this.actors.get(i.carriedBy);
      const borne = !!carrier?.root.visible && a.current === 'carried' && carrier.current === 'carry';
      // Les secousses suivent les appuis du porteur, déjà animé à cette image.
      if (borne) { a.action!.timeScale = 0; a.action!.time = carrier.action!.time; }
      if (mimed) {
        a.body.position.set(0, 0, 0);
        a.body.rotation.set(0, 0, 0);
        a.root.position.set(i.x, 0, i.z);
        a.root.rotation.set(0, i.puppet!.legs, 0);
        a.mime(this.lib.clips[a.sex], i.puppet!, dt, realDt);
      } else a.mixer?.update(dt);

      a.tuck(i.legs);
      if (mimed) a.kick = 0;
      else if (carrier?.root.visible && carrier.shoulder) this.carry(a, carrier);
      else {
        a.body.position.set(0, 0, 0);
        a.kick = Math.max(0, a.kick - dt * 7);
        a.body.rotation.set(-0.07 * a.kick, 0, 0);
        a.body.position.z = -0.07 * a.kick;
        a.root.position.set(i.x + a.knock.x, Math.sin(a.hop * Math.PI) * 0.35, i.z + a.knock.z);
        a.root.rotation.set(0, i.heading, 0);
        if (i.aboard !== undefined) a.root.position.y = i.aboard;
        if (i.lying) {
          // Sur le dos : la pose debout, basculée, respire encore.
          a.root.position.y = i.lying.y;
          a.body.rotation.x = -Math.PI / 2;
          a.recline(i.lying.bend);
        }
        if (i.leaning) {
          // Le bassin reste à la portière, le buste sort. L'axe suit la voiture, l'homme regarde sa cible.
          const { side, heading } = i.leaning, turn = heading - i.heading;
          LEAN.set(Math.sin(turn), 0, Math.cos(turn)).multiplyScalar(-side);
          a.body.quaternion.setFromAxisAngle(LEAN, 0.95);
          a.body.position.copy(HIP).applyQuaternion(a.body.quaternion).negate().add(HIP);
        }
        if (!a.mixer && i.down) { a.body.rotation.x = -Math.PI / 2; a.body.position.y = 0.3; }
      }
      a.root.updateMatrixWorld(true);
      a.bake(this.poses, m);
      near.push({ a, d });

      const plate = i.shield && a.left && !i.down && a.fade > 0.6 ? this.weapons.get('bouclier') : undefined;
      if (plate && armed < MAX_WEAPONS) {
        const slot = this.held[armed++];
        this.arsenal.setMatrixAt(slot, m.multiplyMatrices(a.left!.matrixWorld, SHIELD));
        this.arsenal.setGeometryIdAt(slot, plate.geometry);
        this.arsenal.setVisibleAt(slot, true);
      }
      const { gear } = i;
      if (gear && a.fade > 0.6 && a.head && a.chest) {
        const rest = this.restOf(a.model);
        if (gear.bag) this.wear(armed++, gear.bag, m.copy(a.chest.matrixWorld).multiply(rest.chest).multiply(gear.bag === 'sac_dos' ? BACKPACK : DUFFEL), 0.72 + 0.28 * gear.fill);
        if (gear.masked) this.wear(armed++, 'masque', m.copy(a.head.matrixWorld).multiply(rest.head), 1);
        // Le sac pend de sa main : il suit la main, jamais son inclinaison.
        if (gear.tool === 'sac_repas' && a.wrist) {
          BAG.setFromMatrixPosition(m.copy(a.wrist.matrixWorld).multiply(GRIP));
          this.wear(armed++, gear.tool, m.makeRotationY(i.heading).setPosition(BAG), 1);
        } else if (gear.tool && a.wrist) this.wear(armed++, gear.tool, m.copy(a.wrist.matrixWorld).multiply(GRIP), 1);
      }
      const w = gear?.tool ? undefined : this.weapons.get(i.weapon);
      if (w && a.fade > 0.6 && i.carriedBy === null) {
        if (a.wrist) a.hand.multiplyMatrices(a.wrist.matrixWorld, GRIP);
        else a.hand.copy(a.root.matrixWorld).multiply(m.makeTranslation(-0.3, 1.2, 0.35));
        if (armed < MAX_WEAPONS) {
          const slot = this.held[armed++];
          this.arsenal.setMatrixAt(slot, a.hand);
          this.arsenal.setGeometryIdAt(slot, w.geometry);
          this.arsenal.setVisibleAt(slot, true);
        }
      }
    }
    for (let k = armed; k < this.shownArms; k++) this.arsenal.setVisibleAt(this.held[k], false);
    this.shownArms = armed;
    this.arsenal.visible = armed > 0;
    const far = view > FAR_VIEW;
    near.sort((p, q) => p.d - q.d);
    for (const b of this.batches.values()) b.begin();
    near.forEach(({ a }, i) => this.batchOf(a).add(a, !far && i < MAX_SHADOWS, !far && i < MAX_REFLECTED));
    for (const b of this.batches.values()) b.end();
    if (near.length) this.poses.commit();
  }
  private shownArms = 0;
  /** `thick` : épaisseur, un sac se gonfle en se remplissant. */
  private wear(at: number, id: (typeof GEAR)[number], m: Matrix4, thick: number): void {
    if (at >= MAX_WEAPONS) return;
    this.arsenal.setMatrixAt(this.held[at], thick === 1 ? m : m.scale(THICK.set(1, 1, thick)));
    this.arsenal.setGeometryIdAt(this.held[at], this.weapons.get(id)!.geometry);
    this.arsenal.setVisibleAt(this.held[at], true);
  }
  /** Du modèle debout, bras écartés, vers ses os : place le sac et la cagoule quel que soit le squelette. */
  private rests = new Map<string, { head: Matrix4; chest: Matrix4 }>();
  private restOf(model: string): { head: Matrix4; chest: Matrix4 } {
    let r = this.rests.get(model);
    if (!r) {
      const { scene } = this.lib.characters.get(model)!;
      scene.updateMatrixWorld(true);
      const of = (name: string) => {
        const m = scene.getObjectByName(name)!.matrixWorld, p = new Vector3().setFromMatrixPosition(m);
        return m.clone().invert().multiply(new Matrix4().makeTranslation(p));
      };
      this.rests.set(model, (r = { head: of('Head').multiply(new Matrix4().makeTranslation(0, 0.128, 0)), chest: of('Chest') }));
    }
    return r;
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

  /** `own` : le coup est pour le personnage du joueur. */
  hit(id: number, moving: boolean, own = false): void {
    const a = this.actors.get(id);
    if (!a) return;
    a.hit = own ? -0.95 : 0.55;
    if (!moving && !a.oneShot) a.oneShot = { clip: Math.random() < 0.5 ? 'HitRecieve' : 'HitRecieve_2', left: 0.32 };
  }
  recoil(id: number, power: number): void {
    const a = this.actors.get(id);
    if (!a) return;
    a.kick = Math.max(a.kick, power);
    a.puppet?.recoil(power);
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
    for (const a of this.actors.values()) a.dispose();
    this.actors.clear();
    for (const b of this.batches.values()) b.dispose();
    (this.arsenal.material as Material).dispose();
    this.arsenal.dispose();
    this.material.dispose();
    this.depth.dispose();
    this.poses.dispose();
    this.spare?.dispose();
  }
}

/** Action de la simulation -> clip. */
export function clipFor(u: Unit, moving: boolean): string {
  if (u.carriedBy !== null) return 'carried';
  if (u.life === 'a_terre' || u.life === 'mort') return 'Death';
  const gun = !WEAPONS[u.weapon.id].melee;
  const long = WEAPONS[u.weapon.id].twoHanded;
  const calm = gun ? 'Idle_Gun' : u.weapon.id === 'batte' ? 'Idle_Sword' : 'Idle_Neutral';
  if (u.carrying !== null || u.action === 'porte') return 'carry';
  if (u.accessory === 'bouclier' && !['recharge', 'frappe', 'lance', 'soigne', 'fouille', 'panique'].includes(u.action)) {
    return u.action === 'vise' || u.action === 'tire' ? 'shield_aim' : 'shield_walk';
  }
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
    case 'frappe': return u.weapon.id === 'batte' || u.weapon.id === 'couteau' ? 'Sword_Slash' : 'Punch_Right';
    case 'lance': return 'Punch_Right';
    // Un secouriste s'accroupit près du blessé.
    case 'soigne': case 'fouille': return u.ai?.role === 'secours' && !moving ? 'crouch_treat' : 'Interact';
    case 'panique': return moving ? 'Run' : 'crouch';
    default: return moving ? 'Walk' : u.crouched ? 'crouch' : u.faction === 'civil' ? 'Idle_Neutral' : calm;
  }
}

export function unitInMission(mission: MissionState, id: number | null): Unit | null {
  return id === null ? null : (mission.units.find((u) => u.id === id) ?? null);
}
