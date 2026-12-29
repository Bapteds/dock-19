/**
 * La maison qu'on observe : un filet ambre autour d'elle, puis sa porte, ses habitants et sa fenêtre s'éclairent un à un,
 * au rythme de ce que la simulation a découvert. Le bâtiment en vue est le seul gardé en mémoire : un appel de dessin.
 */
import { BackSide, BufferAttribute, BufferGeometry, Mesh, Ray, ShaderMaterial, Vector3 } from 'three';
import type { Frame } from '../app/api';
import { interactionsOf } from '../core/player';
import { cellCenter, rectCenter, turnOf } from '../core/query';
import { HOME_FACTS, type HomeDef, type MapDef, type Vec2 } from '../core/types';
import { homeById, homeFacts, homeState, isHouse, ontoMap, towerById } from '../core/world';
import type { Library } from './assets';
import { Merger } from './city';
import type { Fx } from './fx';
import { LID } from './home';
import { GOLD, SHAPE, type Marks, type Rgb } from './marks';
import type { Minds } from './minds';
import { COMMON_GLSL, U } from './shared';

/** Lecture de l'action proposée et des faits connus, en secondes : ils changent lentement. */
const READ_EVERY = 0.15;
/** Fin de l'observation : tout reste allumé un moment. */
const DONE_HOLD = 2.6;
/** Entre deux choses qui s'allument quand plusieurs sont déjà connues. */
const STAGGER = 0.28;
const LIT: Rgb = [1, 0.78, 0.36], GONE: Rgb = [0.46, 0.5, 0.58], ALARM: Rgb = [1, 0.2, 0.13];
/** Ordre des découvertes de la simulation : qui habite là, qui est là, l'alarme, le butin. */
const [WHO, NOW, GUARD, LOOT] = HOME_FACTS.map((_, i) => i);

/** Un mur plus loin que cela n'est pas celui de la porte. En mètres, depuis un mètre dehors. */
const PORCH = 4.5;
interface Opening { x: number; z: number; nx: number; nz: number }
/** Ce que le filet entoure, au sol : le bâtiment, ou à l'étage le seul logement. */
interface Ground { x: number; y: number; z: number; w: number; d: number; turn: number }

const ease = (t: number) => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); };

export class Lookout {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  private uShow = { value: 0 };
  private drawn = '';
  private wait = 0;
  private home: HomeDef | null = null;
  /** `on` : observation en cours. Sinon, la maison est seulement proposée. */
  private on = false;
  private hold = 0;
  private show = 0;
  private watching = 0;
  /** Clarté de chaque découverte, dans l'ordre de `HOME_FACTS`. */
  private lit: number[] = HOME_FACTS.map(() => 0);
  private known = 0;
  private people: { here: boolean }[] = [];
  private alarm = false;

  constructor(private map: MapDef, private lib: Library) {
    const material = new ShaderMaterial({
      uniforms: { ...U, uShow: this.uShow }, side: BackSide, transparent: true, depthWrite: false,
      // Enveloppe gonflée, faces arrière, un peu reculée : la silhouette dépasse, pas le détail des façades. Là où le mur
      // est ouvert sur le personnage, seul le filet au sol reste.
      vertexShader: `${COMMON_GLSL} attribute vec3 aSmooth; varying vec3 vW;
      void main() { vW = position + aSmooth * uPx * 2.2; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.); gl_Position.z += .012; }`,
      fragmentShader: `${COMMON_GLSL} uniform float uShow; varying vec3 vW;
      void main() { if (opened(vW) > .5) discard; gl_FragColor = vec4(vec3(1.15, .74, .2), uShow); }`,
    });
    this.mesh = new Mesh(new BufferGeometry(), material);
    this.mesh.renderOrder = 6.2;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  clear(): void { this.home = null; this.on = false; this.show = this.hold = this.watching = 0; this.forget(); }
  private forget(): void { this.lit.fill(0); this.known = 0; this.people = []; this.alarm = false; }

  update(frame: Frame | null, dt: number): void {
    if ((this.wait -= dt) <= 0) { this.wait = READ_EVERY; this.read(frame); }
    this.hold = Math.max(0, this.hold - dt);
    const wanted = this.home !== null && (this.on || this.hold > 0 || this.offered), live = wanted && this.ground !== null;
    this.show += ((live ? 1 : 0) - this.show) * (1 - Math.exp(-dt * (live ? 9 : 6)));
    this.watching += ((this.on || this.hold > 0 ? 1 : 0) - this.watching) * (1 - Math.exp(-dt * 6));
    for (let i = 0; i < this.lit.length; i++) {
      // Une découverte attend que la précédente soit bien allumée.
      if (i < this.known && (i === 0 || this.lit[i - 1] > STAGGER)) this.lit[i] = Math.min(1, this.lit[i] + dt / 0.6);
    }
    if (!wanted && this.show < 0.02) { this.show = 0; this.home = null; this.forget(); }
    this.mesh.visible = this.wrapped && this.show > 0.02;
    this.uShow.value = this.show * (this.watching > 0.5 ? 0.95 : 0.72);
  }
  private offered = false;

  /** Ce que la touche « Agir » propose, ou ce qui est en cours : jamais une règle d'ici. */
  private read(frame: Frame | null): void {
    const state = frame?.state, { map } = this;
    this.offered = false;
    if (!state?.mission?.sortie?.player || state.homes.active) { this.on = false; this.hold = 0; return; }
    const { scoutingId } = state.homes;
    let id = scoutingId;
    if (id === null) {
      // Elle vient de tout livrer : ses lumières restent un instant.
      if (this.on && this.home && homeState(state, this.home.id).scouted >= 1) { this.hold = DONE_HOLD; this.facts(frame!, this.home); }
      this.on = false;
      if (this.hold > 0) return;
      for (const i of interactionsOf(state)) if (i.command.type === 'scout_home' && i.command.homeId !== null && i.reason === null) { id = i.command.homeId; break; }
      this.offered = id !== null;
    } else this.on = true;
    if (id === null) return;
    if (id !== this.home?.id) {
      // L'ancienne s'éteint avant que la nouvelle ne prenne le filet.
      if (this.home && this.show > 0.1 && !this.on) { this.offered = false; return; }
      this.home = homeById(map, id);
      this.show = 0;
      this.forget();
    }
    if (this.home) this.wrap(this.home);
    if (this.on && this.home) this.facts(frame!, this.home);
  }
  private facts({ state }: Frame, home: HomeDef): void {
    const f = homeFacts(state, home.id);
    if (!f) return;
    this.known = Math.floor(f.scouted * HOME_FACTS.length + 1e-6);
    this.people = (f.residents ?? []).map((r) => ({ here: f.present?.includes(r.id) ?? false }));
    this.alarm = f.alarm ?? false;
  }

  /**
   * Prépare ce qui se dessine. Le bâtiment se cherche par celui qui porte le logement : une maison des quartiers neufs et un appartement ont leur propre identifiant.
   * Introuvable : rien ne se dessine. Modèle encore en route : rien non plus, et on réessaie ; la forme de secours est bien plus grosse que la maison. À l'étage, l'immeuble est ouvert : pas d'enveloppe, le filet entoure le logement, posé sur son plafond.
   */
  private wrap(home: HomeDef): void {
    if (this.drawn === home.id) return;
    this.drawn = home.id;
    this.wrapped = false;
    this.ground = this.front = this.side = null;
    const tower = towerById(this.map, home.towerId), b = this.map.buildings.find((q) => q.id === (home.towerId ?? home.id));
    if (!b) return;
    if (!this.lib.ready([b.asset])) { this.drawn = ''; return; }
    // Un logement sur sa nappe est décrit dans le repère du plan, qui tourne avec le bâtiment.
    const at = (p: Vec2): Vec2 => (tower ? ontoMap(tower, p) : p), door = at(cellCenter(home.door)), window = at(cellCenter(home.window));
    if (tower && !isHouse(home)) {
      const r = home.interior;
      this.ground = { ...at(rectCenter(r)), y: LID, w: r.w, d: r.d, turn: tower.angle };
      this.front = this.opening(door, home.doorOutside, [], []);
      this.side = this.opening(window, home.windowOutside, [], []);
      return;
    }
    const c = rectCenter(b.rect), y = b.y ?? 0, merger = new Merger(this.lib);
    this.ground = { ...c, y, w: b.rect.w, d: b.rect.d, turn: b.angle ?? 0 };
    merger.add({ asset: b.asset, x: c.x, y, z: c.z, rotY: turnOf(b) });
    const { pos, nor, index } = merger.palette, sums = new Map<string, Vector3>(), keys: string[] = [];
    for (let i = 0; i < pos.length; i += 3) {
      const key = `${Math.round(pos[i] * 100)},${Math.round(pos[i + 1] * 100)},${Math.round(pos[i + 2] * 100)}`, s = sums.get(key);
      keys.push(key);
      if (s) s.set(s.x + nor[i], s.y + nor[i + 1], s.z + nor[i + 2]); else sums.set(key, new Vector3(nor[i], nor[i + 1], nor[i + 2]));
    }
    for (const s of sums.values()) s.normalize();
    const smooth = new Float32Array(pos.length);
    keys.forEach((k, i) => sums.get(k)?.toArray(smooth, i * 3));
    this.front = this.opening(door, home.doorOutside, pos, index);
    this.side = this.opening(window, home.windowOutside, pos, index);
    this.wrapped = true;
    this.mesh.geometry.dispose();
    const g = this.mesh.geometry = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('aSmooth', new BufferAttribute(smooth, 3));
    g.setIndex(new BufferAttribute(new Uint32Array(index), 1));
  }

  /** `right`, `dir` : droite de l'écran, et du sol vers la caméra. */
  draw(marks: Marks, over: Marks, fx: Fx, minds: Minds, right: Vector3, dir: Vector3): void {
    const { home, show, ground: c, front, side } = this;
    if (!home || show < 0.02 || !c || !front || !side) return;
    // Le pied des murs : le filet se referme au sol.
    marks.add(SHAPE.box, c.x, c.y + 0.07, c.z, c.w + 0.3, c.d + 0.3, c.turn, GOLD, show * (0.6 + 0.3 * this.watching), 0.03 * this.watching);
    if (this.watching < 0.05) return;
    const w = this.watching * show, [who, now, guard, loot] = [WHO, NOW, GUARD, LOOT].map((i) => ease(this.lit[i]) * w);
    const step = 25 * U.uPx.value;
    this.pane(over, fx, front, 0, 1.06, 2.1, who, dir);
    this.pane(over, fx, side, 0.95, 1.06, 1.15, guard, dir);
    if (this.alarm && guard > 0.02) {
      const at = 0.8 + (this.people.length + 0.5) * step, x = front.x + right.x * at, z = front.z + right.z * at;
      minds.icon('alarme', x, 0.9, z, 27, ALARM, guard);
    }
    // Ceux qui habitent là, à côté de la porte ; clairs s'ils sont chez eux en ce moment. Au-dessus, c'est l'étiquette de l'interface.
    this.people.forEach((p, i) => {
      const at = 0.8 + (i + 0.5) * step, seen = ease(this.lit[NOW] * 1.6 - i * 0.3) * now;
      if (seen < 0.02) return;
      minds.icon('habitant', front.x + right.x * at, 0.9, front.z + right.z * at, p.here ? 27 : 22, p.here ? LIT : GONE, seen * (p.here ? 1 : 0.6));
    });
    // Le butin connu : toute la maison est lue, le filet s'épaissit.
    if (loot > 0.02) marks.add(SHAPE.box, c.x, c.y + 0.071, c.z, c.w + 0.7, c.d + 0.7, c.turn, GOLD, 0.7 * loot, 0);
  }
  /** Porte et fenêtre, là où le mur se voit : sous un porche, il est plus loin que le bord de la maison. */
  private ground: Ground | null = null;
  /** L'enveloppe gardée est bien celle de cette maison. */
  private wrapped = false;
  private front: Opening | null = null;
  private side: Opening | null = null;
  private opening({ x, z }: Vec2, out: Vec2, pos: number[], index: number[]): Opening {
    const l = Math.hypot(out.x - x, out.z - z) || 1, nx = (out.x - x) / l, nz = (out.z - z) / l;
    // Premier mur rencontré en entrant, à hauteur d'épaule.
    const ray = new Ray(new Vector3(x + nx, 1.5, z + nz), new Vector3(-nx, 0, -nz)), [a, b, c, hit] = [0, 0, 0, 0].map(() => new Vector3());
    let deep = PORCH;
    for (let i = 0; i < index.length; i += 3) {
      if (ray.intersectTriangle(a.fromArray(pos, index[i] * 3), b.fromArray(pos, index[i + 1] * 3), c.fromArray(pos, index[i + 2] * 3), false, hit)) deep = Math.min(deep, hit.distanceTo(ray.origin));
    }
    const off = deep < PORCH ? 1.08 - deep : 0.58;
    return { x: x + nx * off, z: z + nz * off, nx, nz };
  }
  private pane(over: Marks, fx: Fx, o: Opening, y: number, w: number, h: number, k: number, dir: Vector3): void {
    if (k < 0.02) return;
    // Sur une façade cachée, on ne garde que son cadre, plus pâle.
    const seen = o.nx * dir.x + o.nz * dir.z > 0.05, a = seen ? k : k * 0.45;
    over.add(SHAPE.pane, o.x, y + h / 2, o.z, w, h, Math.atan2(o.nx, o.nz), LIT, a, seen ? 0.3 : 0.08);
    if (seen) fx.glow(o.x, y + h / 2, o.z, 2.6, [1, 0.62, 0.22], 0.3 * k);
  }

  dispose(): void { this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
