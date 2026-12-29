/**
 * Ce que voient et entendent les habitants : champ de vision coupé par les murs, icône au-dessus de la tête, cercles de
 * bruit. Le texte des répliques est à l'interface. Deux appels de dessin en tout.
 */
import { BufferAttribute, BufferGeometry, CanvasTexture, DoubleSide, DynamicDrawUsage, Group, Mesh, PlaneGeometry, ShaderMaterial, SRGBColorSpace, Vector3 } from 'three';
import type { Frame } from '../app/api';
import { sightTo } from '../core/npc/senses';
import { fromHome, homeById, inHome, sheetOf, stopsShot } from '../core/world';
import type { EntityId, GameEvent, GameState, HomeDef, MapDef, Mind, Unit, Vec2 } from '../core/types';
import { isUpstairs, rectCenter, toCell } from '../core/query';
import { NPC } from '../data';
import { InstanceBuffer } from './instances';
import { FOE, SHAPE, type Marks, type Rgb } from './marks';
import { COMMON_GLSL, U } from './shared';

const CALM: Rgb = [0.62, 0.74, 0.9], WARY: Rgb = [1, 0.66, 0.16], ALERT: Rgb = [1, 0.2, 0.13], YIELD: Rgb = [0.8, 0.86, 0.9], SLEEP: Rgb = [0.5, 0.62, 0.82];
const COLOR: Record<Mind['mode'], Rgb> = { calme: CALM, mefiant: WARY, alerte: ALERT };

/** Dessins de l'atlas, dans l'ordre des cases. */
const GLYPHS = ['doute', 'alerte', 'dort', 'appelle', 'obeit', 'frappe', 'fuit', 'cache', 'maison', 'habitant', 'alarme'] as const;
type Glyph = (typeof GLYPHS)[number];
const CELL = 64;

function atlas(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = CELL * GLYPHS.length; canvas.height = CELL;
  const c = canvas.getContext('2d')!;
  c.lineCap = c.lineJoin = 'round';
  const lines = (...paths: number[][]) => () => {
    for (const p of paths) { c.beginPath(); c.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.stroke(); }
  };
  const draw: Record<Glyph, () => void> = {
    doute: () => { c.beginPath(); c.arc(32, 22, 10, Math.PI * 1.05, Math.PI * 2.3); c.quadraticCurveTo(32, 33, 32, 40); c.stroke(); lines([32, 52, 32, 52.1])(); },
    alerte: lines([32, 12, 32, 38], [32, 52, 32, 52.1]),
    dort: lines([20, 18, 44, 18, 20, 46, 44, 46]),
    appelle: () => { c.beginPath(); c.arc(46, 18, 32, Math.PI * 0.62, Math.PI * 0.98); c.stroke(); lines([14, 14, 22, 22], [36, 46, 46, 50], [15, 19, 21, 25], [36, 50, 42, 53])(); },
    obeit: () => { lines([18, 12, 18, 54])(); c.beginPath(); c.moveTo(18, 14); c.lineTo(48, 18); c.lineTo(42, 27); c.lineTo(48, 36); c.lineTo(18, 34); c.closePath(); c.stroke(); c.fillStyle = c.strokeStyle; c.fill(); },
    frappe: lines([16, 16, 48, 48], [48, 16, 16, 48]),
    fuit: lines([16, 16, 32, 32, 16, 48], [34, 16, 50, 32, 34, 48]),
    maison: lines([12, 32, 32, 13, 52, 32], [19, 29, 19, 51, 45, 51, 45, 29], [32, 51, 32, 40]),
    habitant: () => { c.beginPath(); c.arc(32, 21, 9, 0, 7); c.stroke(); c.beginPath(); c.arc(32, 54, 17, Math.PI, 0); c.closePath(); c.stroke(); c.fillStyle = c.strokeStyle; c.fill(); },
    alarme: () => { c.beginPath(); c.moveTo(14, 44); c.quadraticCurveTo(20, 38, 20, 28); c.arc(32, 26, 12, Math.PI, 0); c.quadraticCurveTo(44, 38, 50, 44); c.closePath(); c.stroke(); lines([32, 53, 32, 53.1])(); },
    cache: () => { c.beginPath(); c.ellipse(32, 32, 20, 12, 0, 0, 7); c.stroke(); lines([32, 32, 32, 32.1], [16, 50, 48, 14])(); },
  };
  GLYPHS.forEach((id, i) => {
    c.save();
    c.translate(i * CELL, 0);
    // Un cerne sombre d'abord : lisible sur un néon comme sur un mur clair.
    c.strokeStyle = 'rgba(6,9,15,.8)'; c.lineWidth = 15; draw[id]();
    c.strokeStyle = '#fff'; c.lineWidth = 6.5; draw[id]();
    c.restore();
  });
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Côté d'une page de cases retenues, une puissance de deux : plus large que tout ce qu'un cône atteint. */
const PAGE = 64;
const CONES = 10, RAYS = 44, STEP = 0.25;
/** Un champ de vision ne se montre que près du personnage. */
const NEAR = 20;
/** Distance où un bagarreur n'a plus de cône. */
const BRAWL = 5;
const NOISE_TIME = 0.75;

interface Noise { x: number; z: number; radius: number; t: number; color: Rgb; strong: number; /** Bruit d'un habitant, tracé par-dessus les murs. */ through: 'pas' | 'porte' | null }

export class Minds {
  readonly group = new Group();
  private texture = atlas();
  private icons: InstanceBuffer;
  private iconMaterial: ShaderMaterial;
  private coneMaterial: ShaderMaterial;
  private walls = new Int32Array(PAGE * PAGE * 2).fill(-1);
  private cellX = new Int32Array(PAGE * PAGE * 2);
  private cellZ = new Int32Array(PAGE * PAGE * 2);
  private stamp = 0;
  private cones: Mesh<BufferGeometry, ShaderMaterial>;
  private uRight = { value: new Vector3() };
  private uUp = { value: new Vector3() };
  private noises: Noise[] = [];
  /** Sursaut de l'icône quand l'état change. */
  private pops = new Map<EntityId, number>();

  constructor(private map: MapDef) {
    this.iconMaterial = new ShaderMaterial({
      uniforms: { ...U, uRight: this.uRight, uUp: this.uUp, uAtlas: { value: this.texture } }, transparent: true, depthTest: false, depthWrite: false,
      vertexShader: `${COMMON_GLSL} attribute vec4 iAt; attribute vec4 iCol; attribute vec2 iWhat; uniform vec3 uRight, uUp; varying vec2 vQ; varying vec4 vC; varying vec2 vK;
      void main() { vQ = position.xy * 2.; vC = iCol; vK = iWhat; float s = iAt.w * uPx;
        gl_Position = projectionMatrix * viewMatrix * vec4(iAt.xyz + (uRight * position.x + uUp * (position.y + .5)) * s, 1.); }`,
      // Glyphe au centre ; autour, un arc fin : le doute qui monte ou l'appel qui avance.
      fragmentShader: `uniform sampler2D uAtlas; varying vec2 vQ; varying vec4 vC; varying vec2 vK;
      void main() {
        // Lu partout puis masqué : dans une branche, le bord de la case prendrait la mauvaise finesse de texture.
        vec2 q = vQ / .66 * .5 + .5;
        vec4 g = step(max(abs(q.x - .5), abs(q.y - .5)), .5) * texture2D(uAtlas, vec2((vK.x + q.x) / ${GLYPHS.length}., q.y));
        vec3 col = vC.rgb * g.rgb; float a = g.a, d = length(vQ), w = fwidth(d);
        if (vK.y >= 0.) {
          float band = smoothstep(.09 + w, .09, abs(d - .86)), ink = smoothstep(.045 + w, .045, abs(d - .86));
          float on = step(fract(atan(vQ.x, vQ.y) / 6.28318 + 1.), vK.y);
          col = mix(col, vC.rgb * ink * mix(.25, 1., on), band); a = max(a, band * mix(.45, .95, on));
        }
        a *= vC.a; if (a < .01) discard;
        gl_FragColor = vec4(col, a);
      }`,
    });
    this.icons = new InstanceBuffer(new PlaneGeometry(1, 1), this.iconMaterial, 48, { iAt: 4, iCol: 4, iWhat: 2 });
    this.icons.mesh.renderOrder = 9.5;

    this.coneMaterial = new ShaderMaterial({
      uniforms: U, transparent: true, depthWrite: false, side: DoubleSide,
      vertexShader: 'attribute vec4 aTone; attribute vec2 aAt; varying vec4 vC; varying vec2 vA; void main() { vC = aTone; vA = aAt; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }',
      // `vA` : distance à l'œil puis écart à l'axe, de 0 à 1.
      fragmentShader: `varying vec4 vC; varying vec2 vA;
      void main() { float far = 1. - vA.x, side = abs(vA.y), w = fwidth(vA.y);
        float a = .13 * pow(max(far, 0.), .9) + .4 * smoothstep(1. - w * 2.2, 1. - w * .6, side) * far;
        gl_FragColor = vec4(vC.rgb, a * vC.a); }`,
    });
    const g = new BufferGeometry(), n = CONES * (RAYS + 1) * 2;
    for (const [name, size] of [['position', 3], ['aTone', 4], ['aAt', 2]] as const) g.setAttribute(name, new BufferAttribute(new Float32Array(n * size), size).setUsage(DynamicDrawUsage));
    const index: number[] = [];
    for (let k = 0; k < CONES; k++) for (let i = 0; i < RAYS; i++) { const o = (k * (RAYS + 1) + i) * 2; index.push(o, o + 1, o + 3, o, o + 3, o + 2); }
    g.setIndex(index);
    this.cones = new Mesh(g, this.coneMaterial);
    this.cones.frustumCulled = false;
    this.cones.renderOrder = 1.9;
    this.group.add(this.icons.mesh, this.cones);
  }

  /** Repère flottant, valable une image. */
  icon(glyph: Glyph, x: number, y: number, z: number, px: number, c: Rgb, a: number): void {
    this.extra.push([x, y, z, px, c[0], c[1], c[2], a, GLYPHS.indexOf(glyph), -1]);
  }
  private extra: number[][] = [];

  clear(): void { this.noises = []; this.pops.clear(); this.sides.clear(); }

  /** Côté où l'icône s'écarte du personnage, gardé tant qu'ils sont l'un devant l'autre. */
  private sides = new Map<EntityId, number>();
  /** Au contact, l'icône d'un autre tomberait sur la tête du personnage : écart à prendre vers la droite de l'écran, en mètres. */
  private aside(id: EntityId, x: number, y: number, z: number, hero: Vec2 | null): number {
    if (!hero) return 0;
    const px = U.uPx.value, r = this.uRight.value, u = this.uUp.value, dx = x - hero.x, dz = z - hero.z;
    const across = dx * r.x + dz * r.z, above = dx * u.x + dz * u.z + (y - 1.75) * u.y, close = 1 - Math.abs(above) / (52 * px);
    if (close <= 0) { this.sides.delete(id); return 0; }
    const side = Math.abs(across) > 0.15 || !this.sides.has(id) ? (across < 0 ? -1 : 1) : this.sides.get(id)!;
    this.sides.set(id, side);
    return side * Math.max(0, 25 * px * Math.min(1, close * 2.5) - side * across);
  }

  react(event: GameEvent, frame: Frame): void {
    if (event.type === 'mind_changed' && event.mode !== 'calme') this.pops.set(event.unitId, 1);
    if (event.type !== 'noise_made' || event.radius < 0.5) return;
    const { state } = frame, unit = state.mission?.units.find((u) => u.id === event.unitId);
    if (event.cause === 'pas') {
      // Quelqu'un qui rentre, qu'on ne voit pas encore : la simulation ne le dit que dans ce cas.
      if (unit?.faction !== 'equipe') {
        if (unit && !unit.visible) this.noises.push({ x: event.pos.x, z: event.pos.z, radius: event.radius, t: 0, color: WARY, strong: 0.62, through: 'pas' });
        return;
      }
      // Ses propres pas ne se montrent que si quelqu'un peut les entendre.
      const heard = state.mission!.units.some((u) => state.npc.minds[u.id] && u.life === 'actif' && Math.hypot(u.pos.x - event.pos.x, u.pos.z - event.pos.z) < event.radius + 8);
      if (!heard && !state.homes.active) return;
    }
    if (this.noises.length > 14) this.noises.shift();
    const theirs = event.cause === 'cri' && unit?.faction !== 'equipe';
    this.noises.push({ x: event.pos.x, z: event.pos.z, radius: event.radius, t: 0, color: theirs ? ALERT : [0.86, 0.84, 0.76], strong: event.cause === 'pas' ? 0.3 : 0.8, through: event.cause === 'porte' && unit && unit.faction !== 'equipe' ? 'porte' : null });
  }

  /** `place` : où l'unité est dessinée. `lying` : elle est couchée, l'icône descend. */
  update(frame: Frame | null, dt: number, right: Vector3, up: Vector3, hero: (Vec2 & { crouch: number }) | null, place: (u: Unit) => { x: number; z: number; heading: number; lying?: unknown }, marks: Marks, over: Marks, /** Lieu ouvert au public : dix champs de vision calmes l'un sur l'autre blanchissent le sol, ils restent à peine visibles. */ busy = false): void {
    this.uRight.value.copy(right); this.uUp.value.copy(up);
    this.icons.begin();
    this.stamp = (this.stamp + 1) & 0x3fffff;
    for (const e of this.extra) this.icons.push(...e);
    this.extra.length = 0;
    let cones = 0;
    const mission = frame?.state.mission;
    if (frame && mission) {
      const { minds } = frame.state.npc, { now } = frame.state.time, def = homeById(this.map, frame.state.homes.active?.homeId ?? null);
      // Jusqu'où l'on verrait le personnage, là où il est : la nuit et l'ombre raccourcissent les cônes.
      const home = frame.state.homes.active?.enteredBy ? def : null, indoor = !!hero && !!home && inHome(this.map, home, hero);
      const low = !!hero && hero.crouch > 0.5, sight = (p: Vec2, inside: boolean) => sightTo(frame.state, this.map, p, low, inside);
      // Dans la maison et dehors : la lumière n'y est pas la même, un cône s'arrête plus tôt dans la rue noire.
      const out = !hero ? 0 : indoor ? sight(home!.doorOutside, true) : sight(hero, false), inside = !hero || !home ? 0 : sight(indoor ? hero : fromHome(this.map, home, rectCenter(home.interior)), true);
      for (const u of mission.units) {
        const mind = minds[u.id];
        if (!mind || u.life !== 'actif' || u.vehicleId !== null || (isUpstairs(u.pos) && u.pos.level !== hero?.level)) continue;
        if (!u.visible) {
          // Derrière un mur, on l'entend téléphoner : sans ce signe, on ne saurait pas qu'il faut courir le faire taire.
          if (!mind.call || !hero || Math.hypot(hero.x - u.pos.x, hero.z - u.pos.z) > NEAR) continue;
          const [ring, tone, part] = this.look(mind, now);
          this.icons.push(u.pos.x, 2.05, u.pos.z, 26, tone[0], tone[1], tone[2], 0.8, GLYPHS.indexOf(ring!), part);
          continue;
        }
        const p = place(u), pop = this.pops.get(u.id) ?? 0;
        if (pop > 0) this.pops.set(u.id, Math.max(0, pop - dt * 3));
        const [glyph, color, fill] = this.look(mind, now);
        if (glyph) {
          const calm = glyph === 'dort' ? 0.55 + 0.25 * Math.sin(U.uTime.value * 1.8 + u.id) : 1;
          // Couché, il a les pieds à son point d'attache et la tête derrière.
          const back = p.lying ? 1.5 : 0;
          const x = p.x - Math.sin(p.heading) * back, z = p.z - Math.cos(p.heading) * back, y = p.lying ? 1 : u.crouched || glyph === 'cache' ? 1.55 : glyph === 'obeit' ? 2.3 : glyph === 'frappe' ? 1.88 : 2.05;
          const off = this.aside(u.id, x, y, z, hero);
          this.icons.push(x + right.x * off, y, z + right.z * off, (glyph === 'dort' ? 22 : 26) * (1 + 0.45 * pop * pop), color[0], color[1], color[2], calm, GLYPHS.indexOf(glyph), fill);
        }
        const looking = !mind.asleep && mind.reaction !== 'obeir' && mind.reaction !== 'faire_semblant' && mind.reaction !== 'se_cacher';
        // Au corps à corps, il ne cherche plus personne : son cône couvrirait le sol où se lisent les coups.
        const brawl = mind.reaction === 'se_battre' && hero && Math.hypot(hero.x - p.x, hero.z - p.z) < BRAWL;
        if (looking && !brawl && cones < CONES && hero && Math.hypot(hero.x - p.x, hero.z - p.z) < NEAR) this.cone(cones++, frame, { x: p.x, z: p.z, heading: u.heading, level: u.pos.level }, home, inside, out, COLOR[mind.mode], mind.mode !== 'calme' ? 0.9 : busy ? 0.14 : 0.55);
      }
    }
    this.icons.end();
    this.cones.visible = cones > 0;
    if (cones) {
      this.cones.geometry.setDrawRange(0, cones * RAYS * 6);
      for (const a of Object.values(this.cones.geometry.attributes) as BufferAttribute[]) a.needsUpdate = true;
    }
    for (const n of this.noises) {
      n.t += dt / NOISE_TIME;
      const k = 1 - (1 - Math.min(1, n.t)) ** 3, size = n.radius * 2 * (0.25 + 0.75 * k);
      if (n.t >= 1) continue;
      const a = n.strong * (1 - n.t * n.t);
      (n.through ? over : marks).add(SHAPE.ring, n.x, 0.082, n.z, size, size, 0, n.color, a, 0);
      // Un pas : une tache à l'endroit du pied, sous un cercle fin. La porte, elle, n'a que son grand cercle.
      if (n.through === 'pas') over.add(SHAPE.shadow, n.x, 0.083, n.z, 1.1, 1.1, 0, n.color, 0.75 * (1 - n.t));
    }
    if (this.noises.length && this.noises[0].t >= 1) this.noises = this.noises.filter((n) => n.t < 1);
  }

  private look(mind: Mind, now: number): [Glyph | null, Rgb, number] {
    if (mind.asleep) return ['dort', SLEEP, -1];
    if (mind.call) return ['appelle', ALERT, Math.min(1, Math.max(0, (now - mind.call.startedAt) / Math.max(0.1, mind.call.endsAt - mind.call.startedAt)))];
    const doubt = Math.min(1, mind.suspicion / NPC.suspicion.alerteAt);
    if (mind.mode === 'mefiant') return ['doute', WARY, doubt];
    // Encore calme, mais quelque chose l'intrigue : le doute se remplit avant qu'il ne bouge.
    if (mind.mode === 'calme') return mind.suspicion > 4 ? ['doute', CALM, doubt] : [null, CALM, -1];
    switch (mind.reaction) {
      // Il fait semblant : le joueur voit la même chose, à lui de rester sur ses gardes.
      case 'obeir': case 'faire_semblant': return ['obeit', YIELD, mind.demand ? mind.demand.progress : -1];
      case 'se_battre': return ['frappe', FOE, -1];
      case 'fuir': return ['fuit', ALERT, -1];
      case 'se_cacher': return ['cache', WARY, -1];
      default: return ['alerte', ALERT, -1];
    }
  }

  /**
   * Cette case arrête-t-elle le regard ? Dix champs de vision la relisent des centaines de fois par image, et à un étage chaque lecture coûte cher :
   * la réponse est gardée le temps d'une image. Une page pour la rue, une pour l'étage.
   * `cx`, `cz` : la case, dans la grille tournée de l'immeuble à un étage. `x`, `z` : le vrai point.
   */
  private stops(state: GameState, cx: number, cz: number, x: number, z: number, level: number | undefined): boolean {
    const i = (level ? PAGE * PAGE : 0) + (cz & (PAGE - 1)) * PAGE + (cx & (PAGE - 1)), key = cx * 32 + (level ?? 0), known = this.walls[i];
    if (known >> 1 === this.stamp && this.cellX[i] === key && this.cellZ[i] === cz) return (known & 1) === 1;
    const stop = stopsShot(state, this.map, toCell({ x, z, level }));
    this.walls[i] = this.stamp * 2 + (stop ? 1 : 0); this.cellX[i] = key; this.cellZ[i] = cz;
    return stop;
  }

  private cone(slot: number, { state }: Frame, eye: Vec2 & { heading: number }, home: HomeDef | null, inside: number, out: number, c: Rgb, a: number): void {
    const g = this.cones.geometry.attributes, pos = g.position.array as Float32Array, tone = g.aTone.array as Float32Array, at = g.aAt.array as Float32Array;
    const half = (NPC.vision.angleDeg * Math.PI) / 360, reach = Math.max(inside, out), sure = home ? Math.min(inside, out) : out;
    // Le même passage que `ontoPlan`, sans objet à chaque pas.
    const tower = isUpstairs(eye) ? sheetOf(state, this.map)?.tower ?? null : null, cos = tower ? Math.cos(tower.angle) : 1, sin = tower ? Math.sin(tower.angle) : 0;
    const left = tower ? tower.rect.cx + tower.rect.w / 2 : 0, top = tower ? tower.rect.cz + tower.rect.d / 2 : 0;
    for (let i = 0; i <= RAYS; i++) {
      const off = (i / RAYS) * 2 - 1, angle = eye.heading + off * half, dx = Math.sin(angle), dz = Math.cos(angle);
      let d = 0.4;
      for (; d < reach; d += STEP) {
        const x = eye.x + dx * d, z = eye.z + dz * d;
        if (d > sure && d > (home && inHome(this.map, home, { x, z, level: eye.level }) ? inside : out)) break;
        let px = x, pz = z;
        if (tower) { const ax = x - tower.center.x, az = z - tower.center.z; px = left + ax * cos - az * sin; pz = top + ax * sin + az * cos; }
        if (this.stops(state, Math.floor(px), Math.floor(pz), x, z, eye.level)) break;
      }
      d = Math.min(d, reach);
      const o = (slot * (RAYS + 1) + i) * 2;
      for (const [k, r] of [[0, 0.3], [1, d]]) {
        pos.set([eye.x + dx * r, 0.052, eye.z + dz * r], (o + k) * 3);
        tone.set([c[0], c[1], c[2], a], (o + k) * 4);
        at.set([r / reach, off], (o + k) * 2);
      }
    }
  }

  dispose(): void {
    this.icons.dispose();
    this.cones.geometry.dispose();
    this.iconMaterial.dispose();
    this.coneMaterial.dispose();
    this.texture.dispose();
  }
}
