/**
 * Le téléphone dans sa main : l'objet, sa place et la lueur de l'écran. La posture est dans `avatar.ts` (`Puppet.lift`).
 * Appelé à chaque image seulement si `PHONE_OPEN`. Rangé, `pose.phone` est null : rien n'est dessiné ni calculé.
 * Deux appels de dessin : la coque et l'écran. La lueur sur son visage est un terme du matériau des personnages (`U.uPhone`).
 */
import {
  BufferAttribute, BufferGeometry, DoubleSide, ExtrudeGeometry, Group, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, NoBlending,
  PlaneGeometry, Quaternion, Shape, Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Frame } from '../app/api';
import { phoneGlow } from '../core/phone/read';
import { PHONE_OPEN } from '../core/query';
import type { Model } from './assets';
import type { HeroPose } from './avatar';
import type { Fx } from './fx';
import type { Rgb } from './marks';
import { patchMaterial, U } from './shared';
import { PEOPLE_ORDER } from './skin';

/** Coques, dans l'ordre de `settings.shell` : celles de `ui/phone/phone.css`, l'ardoise éclaircie pour se voir contre ses cheveux. */
export const SHELLS = ['#9aa8bd', '#c9a356', '#b23a30', '#e8dfca'] as const;
/** Presque deux fois plus grand que nature : à la hauteur de vue du jeu, un vrai ferait sept pixels, sous des doigts aussi longs que lui. */
const WIDE = 0.155, TALL = 0.3, THICK = 0.022;
/** Lueur de l'écran, et son éclat la nuit puis en plein jour. */
const LIGHT: Rgb = [0.5, 0.78, 1.15];
const BRIGHT = { night: 1.15, day: 1.35 };

/**
 * Du téléphone (x à droite de l'écran, y vers le haut, z vers celui qui regarde) à l'os `WristR` : il repose dans la paume (-Z),
 * le haut penché du côté du pouce (-X). Tenu par le tiers du bas, il dépasse des doigts.
 */
const TILT = 0.45;
export const GRIP_TURN = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(
  new Vector3(-Math.cos(TILT), -Math.sin(TILT), 0), new Vector3(-Math.sin(TILT), Math.cos(TILT), 0), new Vector3(0, 0, -1),
));
export const GRIP_AT = new Vector3(-0.082, 0.17, -0.045);
const GRIP = new Matrix4().compose(GRIP_AT, GRIP_TURN, new Vector3(1, 1, 1));

function tinted(g: BufferGeometry, c: Rgb): BufferGeometry {
  const n = g.attributes.position.count, list = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) list.set(c, i * 3);
  g.setAttribute('color', new BufferAttribute(list, 3));
  g.deleteAttribute('uv');
  return g.index ? g.toNonIndexed() : g;
}
function shellShape(): BufferGeometry {
  const w = WIDE / 2, h = TALL / 2, r = 0.02, s = new Shape();
  s.moveTo(-w + r, -h).lineTo(w - r, -h).quadraticCurveTo(w, -h, w, -h + r).lineTo(w, h - r).quadraticCurveTo(w, h, w - r, h)
    .lineTo(-w + r, h).quadraticCurveTo(-w, h, -w, h - r).lineTo(-w, -h + r).quadraticCurveTo(-w, -h, -w + r, -h);
  const body = new ExtrudeGeometry(s, { depth: THICK, bevelEnabled: false, curveSegments: 3 }).translate(0, 0, -THICK / 2);
  // Un seul objectif, rond et centré : aucune marque ne le porte ainsi.
  const eye = new ExtrudeGeometry(new Shape().absarc(0, h - 0.042, 0.02, 0, Math.PI * 2, false), { depth: 0.006, bevelEnabled: false, curveSegments: 5 }).translate(0, 0, -THICK / 2 - 0.006);
  const g = mergeGeometries([tinted(body, [1, 1, 1]), tinted(eye, [0.06, 0.07, 0.09])]);
  g.setAttribute('aObj', new BufferAttribute(new Float32Array(g.attributes.position.count), 1));
  return g;
}
/** Aplats de l'écran : x, y, largeur, hauteur en part de l'écran, couleur. Le dernier passe devant. */
function screenShape(rects: readonly (readonly [number, number, number, number, Rgb])[]): BufferGeometry {
  const w = WIDE - 0.02, h = TALL - 0.036;
  // Une façade noire déborde un peu de la coque : elle détache l'appareil d'un sol clair, d'un liseré ou d'une joue.
  const edge = tinted(new PlaneGeometry(WIDE + 0.018, TALL + 0.018).translate(0, 0, THICK / 2 + 0.0005), INK);
  return mergeGeometries([edge, ...rects.map(([x, y, a, b, c], i) => tinted(new PlaneGeometry(a * w, b * h).translate(x * w, y * h, THICK / 2 + 0.001 + i * 0.0004), c))]);
}
const PAGE: Rgb = [0.1, 0.52, 1.25], INK: Rgb = [0.01, 0.02, 0.04], TILE: Rgb = [0.95, 1.1, 1.25], BRASS: Rgb = [1.25, 0.72, 0.16];
/** Une conversation : bandeau sombre, une bulle reçue à gauche, une envoyée à droite. */
const home = () => screenShape([[0, 0, 1, 1, PAGE], [0, 0.42, 1, 0.16, INK], [-0.14, 0.15, 0.62, 0.2, TILE], [0.14, -0.2, 0.62, 0.2, BRASS]]);
const calling = () => screenShape([[0, 0, 1, 1, PAGE], [0, 0.16, 0.5, 0.27, TILE], [0, -0.3, 0.72, 0.16, [0.25, 1.15, 0.5]]]);

export class HeldPhone {
  /** Déjà dans la scène. Vide ou caché : aucun appel de dessin. */
  readonly group = new Group();
  private parts: { shell: Mesh<BufferGeometry, MeshLambertMaterial>; screen: Mesh<BufferGeometry, MeshBasicMaterial>; home: BufferGeometry; call: BufferGeometry } | null = null;
  private place = new Matrix4();

  /** Bâti au chargement : la première sortie ne compile rien. */
  constructor() {
    this.group.visible = this.group.matrixAutoUpdate = false;
    if (PHONE_OPEN) this.build();
  }
  private build() {
    // Même rang que les hommes : après les halos, avant la pluie.
    const over = { vertexColors: true, transparent: true, blending: NoBlending } as const;
    const shell = new Mesh(shellShape(), patchMaterial(new MeshLambertMaterial(over), 'prop'));
    const screen = new Mesh<BufferGeometry, MeshBasicMaterial>(home(), new MeshBasicMaterial({ ...over, side: DoubleSide, forceSinglePass: true }));
    for (const m of [shell, screen]) {
      m.renderOrder = PEOPLE_ORDER;
      m.frustumCulled = false;
      this.group.add(m);
    }
    return (this.parts = { shell, screen, home: screen.geometry, call: calling() });
  }

  /** `hand` : os `WristR` à cette image, ou null. `dash` : à bord, sa place sur le tableau de bord. */
  update(frame: Frame | null, pose: HeroPose | null, _realDt: number, hand: Matrix4 | null = null, dash: Matrix4 | null = null, fx: Fx | null = null): void {
    const at = dash ?? hand;
    if (!frame || !pose?.phone || !at) { if (this.group.visible) this.clear(); return; }
    const { shell, screen, home: idle, call } = this.parts ?? this.build(), { phone } = frame.state;
    if (dash) this.place.copy(dash); else this.place.multiplyMatrices(at, GRIP);
    this.group.matrix.copy(this.place);
    this.group.matrixWorldNeedsUpdate = this.group.visible = true;

    const day = U.uDay.value, glow = phoneGlow(frame.state);
    shell.material.color.set(SHELLS[phone.settings.shell % SHELLS.length]);
    screen.geometry = phone.call ? call : idle;
    screen.material.color.setScalar(glow > 0 ? BRIGHT.night + (BRIGHT.day - BRIGHT.night) * day : 0.03);

    const e = this.place.elements, light = U.uPhone.value;
    light.set(e[12] + e[8] * 0.02, e[13] + e[9] * 0.02, e[14] + e[10] * 0.02, dash ? 0 : glow * (1 - 0.85 * day) * (pose.phone === 'appelle' ? 0.35 : 1));
    U.uPhoneTo.value.set(e[8], e[9], e[10]);
    if (fx && glow > 0 && day < 0.95) fx.glow(light.x + e[8] * 0.06, light.y + e[9] * 0.06, light.z + e[10] * 0.06, dash ? 1.5 : 0.8, LIGHT, glow * (1 - day) * (dash ? 0.34 : pose.phone === 'appelle' ? 0.08 : 0.17));
  }
  /** Autre partie, autre sortie : rien ne reste en main. */
  clear(): void {
    this.group.visible = false;
    U.uPhone.value.w = 0;
  }
}

/**
 * À bord, personne n'est dessiné : le téléphone est posé à plat sur le tableau de bord, vu à travers le pare-brise. Les vitres du
 * jeu sont pleines : il est donc dessiné à fleur du verre. Rend sa place dans la voiture. À garder : la carrosserie est parcourue.
 */
export function dashOf(model: Model, length: number): Matrix4 {
  const seat = model.nodes.get('siege_1'), x = seat ? seat.elements[12] * 0.35 : 0, from = seat ? seat.elements[14] : 0;
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  /** Peau de la carrosserie au point (x, v) : vue de dessus (`up` = y, v = z) ou de face (`up` = z, v = y). */
  const skin = (up: 'y' | 'z', v: number): { at: number; n: Vector3 } => {
    const best = { at: 0, n: new Vector3(0, 1, 0) }, on = up === 'y' ? 'z' : 'y';
    for (const p of model.parts) for (let i = 0; i < p.index.length; i += 3) {
      [a, b, c].forEach((q, k) => q.fromArray(p.pos, p.index[i + k] * 3).applyMatrix4(p.pivot));
      const d = (b[on] - c[on]) * (a.x - c.x) + (c.x - b.x) * (a[on] - c[on]);
      if (Math.abs(d) < 1e-7) continue;
      const s = ((b[on] - c[on]) * (x - c.x) + (c.x - b.x) * (v - c[on])) / d, t = ((c[on] - a[on]) * (x - c.x) + (a.x - c.x) * (v - c[on])) / d;
      if (s < 0 || t < 0 || s + t > 1) continue;
      const at = s * a[up] + t * b[up] + (1 - s - t) * c[up];
      if (at <= best.at) continue;
      best.at = at;
      best.n.crossVectors(b.sub(a), c.sub(a)).normalize();
      if (best.n[up] < 0) best.n.negate();
    }
    return best;
  };
  const roof = skin('y', from).at, hood = skin('y', length / 2 - 0.4).at, goal = hood + (roof - hood) * 0.42;
  let y = 0, z = from + 0.2, n: Vector3;
  // Cabine de camion, pare-brise droit : contre la vitre, sous le bord du toit. Sinon, à mi-pente.
  if (hood > 1.8) { y = hood - 0.55; ({ at: z, n } = skin('z', y)); }
  else {
    ({ at: y, n } = skin('y', z));
    while (z < length / 2 - 0.15 && y > goal) ({ at: y, n } = skin('y', (z += 0.03)));
  }
  const side = new Vector3(-1, 0, 0), along = new Vector3().crossVectors(n, side).normalize();
  side.crossVectors(along, n).normalize();
  return new Matrix4().makeBasis(side, along, n).setPosition(x + n.x * 0.03, y + n.y * 0.03, z + n.z * 0.03);
}
