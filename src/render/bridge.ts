/**
 * Ponts et échangeurs : rampes pleines, tablier, parapets et culées, tirés de `LaidStreet.pont`. Rien à modéliser : un pont est une rue.
 * Un maillage par pont, vu seulement de près. Quand le joueur passe dessous, ce qui le cache s'efface comme un toit.
 */
import { BufferAttribute, BufferGeometry, DoubleSide, Group, Mesh, MeshLambertMaterial, Vector3 } from 'three';
import type { LaidStreet, MapDef, Vec2 } from '../core/types';
import { groundAt } from '../core/query';
import { clearSpan, DECK, deckHeight, profileOf } from '../core/world/deck';
import type { Library } from './assets';
import { patchMaterial, U } from './shared';
import { INK } from './streets';

const STEP = 3, PARAPET = 0.85, THICK = 0.32, SLAB = 0.75;
/** `aObj` d'un pont : ni un bâtiment abaissé au volant, ni un objet. */
const OBJ = 9000;

interface Bucket { pos: number[]; nor: number[]; uv: number[]; obj: number[]; index: number[] }

/** Points de la rue tous les `STEP` mètres au plus, avec la droite de chacun. */
function rowOf(s: LaidStreet, at: number): { p: Vec2; r: Vec2 } {
  let left = at;
  for (let i = 1; i < s.path.length; i++) {
    const a = s.path[i - 1], b = s.path[i], len = Math.hypot(b.x - a.x, b.z - a.z);
    if (left > len && i < s.path.length - 1) { left -= len; continue; }
    const dx = (b.x - a.x) / len, dz = (b.z - a.z) / len;
    return { p: { x: a.x + dx * left, z: a.z + dz * left }, r: { x: -dz, z: dx } };
  }
  return { p: s.path[0], r: { x: 1, z: 0 } };
}

/** Piles : deux colonnes sous le tablier, jamais sur une chaussée ; et une dans le terre-plein de l'autoroute franchie. */
function piersOf(map: MapDef, s: LaidStreet, open: number, shut: number): { at: number; off: number }[] {
  const out: { at: number; off: number }[] = [], [l, r] = s.curb, spot = (at: number, off: number): Vec2 => { const { p, r: n } = rowOf(s, at); return { x: p.x + n.x * off, z: p.z + n.z * off }; };
  const free = (p: Vec2) => [[0, 0], [1.3, 0], [-1.3, 0], [0, 1.3], [0, -1.3]].every(([x, z]) => !['route', 'trottoir', 'eau'].includes(groundAt(map, p.x + x, p.z + z)));
  let last = -Infinity;
  for (let at = open + 4; at < shut - 4; at += 1) {
    if (at - last < 11) continue;
    const row = [l + 1.3, r - 1.3].filter((off) => free(spot(at, off)));
    if (row.length === 2) { for (const off of row) out.push({ at, off }); last = at; }
  }
  // Milieu des autoroutes d'en dessous.
  for (const o of map.laid.streets) if (o !== s && !o.pont && o.median?.kind === 'glissiere') for (let at = open + 2; at < shut - 2; at += 0.5) {
    const c = spot(at, 0), mid = (o.median.edges[0] + o.median.edges[1]) / 2;
    if (o.path.some((b, i) => { if (!i) return false; const a = o.path[i - 1], len = Math.hypot(b.x - a.x, b.z - a.z), dx = (b.x - a.x) / len, dz = (b.z - a.z) / len, t = (c.x - a.x) * dx + (c.z - a.z) * dz; return t >= 0 && t <= len && Math.abs((c.z - a.z) * dx - (c.x - a.x) * dz - mid) < 0.3; })) { for (const off of [l + 1.3, r - 1.3]) out.push({ at, off }); at += 6; }
  }
  return out;
}

function build(map: MapDef, s: LaidStreet): BufferGeometry {
  const g: Bucket = { pos: [], nor: [], uv: [], obj: [], index: [] }, [up, , , down] = s.pont!, [open, shut] = clearSpan(s.pont!), [l, r] = s.curb;
  const quad = (a: Vector3, b: Vector3, c: Vector3, d: Vector3, ink: number, n: Vector3, obj = OBJ) => {
    const base = g.pos.length / 3;
    for (const v of [a, b, c, d]) { g.pos.push(v.x, v.y, v.z); g.nor.push(n.x, n.y, n.z); g.uv.push(((ink % 8) + 0.5) / 8, (Math.floor(ink / 8) + 0.5) / 8); g.obj.push(obj); }
    // Face vue du côté de `n`, dans un sens comme dans l'autre.
    const flip = b.clone().sub(a).cross(c.clone().sub(a)).dot(n) < 0;
    g.index.push(...(flip ? [base, base + 2, base + 1, base, base + 3, base + 2] : [base, base + 1, base + 2, base, base + 2, base + 3]));
  };
  const cuts = [...new Set([up, open, shut, down, ...Array.from({ length: Math.ceil((down - up) / STEP) }, (_, i) => up + i * STEP)])].sort((a, b) => a - b);
  const v = (at: number, off: number, y: number) => { const { p, r: n } = rowOf(s, at); return new Vector3(p.x + n.x * off, y, p.z + n.z * off); };
  const UP = new Vector3(0, 1, 0), high = (at: number) => profileOf(s.pont!, at) ?? 0;
  // Un parapet ne commence pas d'un coup : il monte avec la rampe.
  const rail = (y: number) => Math.min(PARAPET, y * 2.5);
  for (let i = 1; i < cuts.length; i++) {
    const a = cuts[i - 1], b = cuts[i], ya = high(a), yb = high(b), under = a >= open - 0.01 && b <= shut + 0.01, { r: n } = rowOf(s, (a + b) / 2), side = new Vector3(n.x, 0, n.z), back = side.clone().negate();
    const flat = (from: number, to: number, lift: number, ink: number, obj?: number) => quad(v(a, from, ya + lift), v(b, from, yb + lift), v(b, to, yb + lift), v(a, to, ya + lift), ink, UP, obj);
    const wall = (off: number, low: (y: number) => number, top: number, ink: number, out: Vector3) => quad(v(a, off, low(ya)), v(b, off, low(yb)), v(b, off, yb + top * rail(yb)), v(a, off, ya + top * rail(ya)), ink, out);
    flat(l, r, 0.02, INK.bitume, OBJ + 1);
    // Rives et milieu : les mêmes traits qu'au sol.
    const fast = s.kind === 'autoroute', mid0 = s.median && s.median.kind !== 'peint' ? s.median.edges : null;
    for (const [off, k] of [[l, 1], [r, -1]]) { const at = off + k * (fast ? 0.5 : 0.42), half = fast ? 0.13 : 0.05; flat(at - half, at + half, 0.035, fast ? INK.marquage : INK.beton); }
    if (mid0) {
      const [m0, m1] = mid0, c = (m0 + m1) / 2;
      flat(m0, m1, 0.06, INK.trottoir);
      for (const [off, k] of [[m0, -1], [m1, 1]]) flat(off + k * 0.24 - 0.08, off + k * 0.24 + 0.08, 0.035, INK.marquage);
      for (const [k, out] of [[-1, back], [1, side]] as const) quad(v(a, c + k * 0.32, ya), v(b, c + k * 0.32, yb), v(b, c + k * 0.13, yb + 0.85), v(a, c + k * 0.13, ya + 0.85), INK.beton, out);
      flat(c - 0.13, c + 0.13, 0.85, INK.beton_clair);
    }
    const lanes = [...s.lanes].sort((p, q) => p.at - q.at);
    for (let k = 1; k < lanes.length; k++) {
      const mid = (lanes[k - 1].at + lanes[k - 1].width / 2 + lanes[k].at - lanes[k].width / 2) / 2;
      if (mid0 && lanes[k - 1].dir !== lanes[k].dir) continue;
      if (lanes[k - 1].dir !== lanes[k].dir || i % 2) flat(mid - 0.07, mid + 0.07, 0.035, INK.marquage);
    }
    for (const [k, out, inner] of [[-1, back, side], [1, side, back]] as const) {
      const edge = k < 0 ? l : r, far = edge + k * THICK;
      wall(far, (y) => (under ? y - SLAB : -0.1), 1, INK.beton, out);
      wall(edge, (y) => y, 1, INK.beton_clair, inner);
      quad(v(a, edge, ya + rail(ya)), v(b, edge, yb + rail(yb)), v(b, far, yb + rail(yb)), v(a, far, ya + rail(ya)), INK.trottoir, UP);
    }
    if (under) quad(v(a, l, ya - SLAB), v(b, l, yb - SLAB), v(b, r, yb - SLAB), v(a, r, ya - SLAB), INK.gris_fonce, UP.clone().negate());
  }
  // Culées : là où l'on commence à passer dessous.
  for (const [at, k] of [[open, 1], [shut, -1]] as const) {
    const { r: n } = rowOf(s, at), face = new Vector3(n.z * k, 0, -n.x * k), y = high(at);
    quad(v(at, l - THICK, -0.1), v(at, r + THICK, -0.1), v(at, r + THICK, y), v(at, l - THICK, y), INK.gris, face);
  }
  for (const { at, off } of piersOf(map, s, open, shut)) {
    const { r: n } = rowOf(s, at), y = high(at) - SLAB, f = { x: n.z, z: -n.x };
    // Fût à huit pans, chapiteau sous le tablier.
    for (const [r0, y0, y1, ink] of [[0.55, -0.1, y - 0.5, INK.beton], [0.95, y - 0.5, y, INK.beton_clair]] as const) for (let i = 0; i < 8; i++) {
      const c = (k: number, h: number) => { const a = ((i + k) * Math.PI) / 4 + Math.PI / 8, q = v(at, off, h); return new Vector3(q.x + (n.x * Math.cos(a) + f.x * Math.sin(a)) * r0, h, q.z + (n.z * Math.cos(a) + f.z * Math.sin(a)) * r0); }, m = ((i + 0.5) * Math.PI) / 4 + Math.PI / 8;
      quad(c(0, y0), c(1, y0), c(1, y1), c(0, y1), ink, new Vector3(n.x * Math.cos(m) + f.x * Math.sin(m), 0, n.z * Math.cos(m) + f.z * Math.sin(m)));
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(g.pos), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(g.nor), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(g.uv), 2));
  geometry.setAttribute('aObj', new BufferAttribute(new Float32Array(g.obj), 1));
  geometry.setIndex(g.index);
  geometry.computeBoundingSphere();
  return geometry;
}
/** Mètres sur lesquels un pont s'efface autour du joueur, et vitesse, en parts par seconde. */
const FADE = 13, SOFT = 4;

export class Bridges {
  readonly group = new Group();
  private spans: { street: LaidStreet; mesh: Mesh<BufferGeometry, MeshLambertMaterial> | null; x: number; z: number; reach: number }[];
  private material: MeshLambertMaterial;
  /** Place du joueur au sol, et part effacée. */
  private veil = { value: new Vector3() };

  constructor(private map: MapDef, lib: Library) {
    this.spans = map.laid.streets.filter((s) => s.pont).map((street) => {
      const { p } = rowOf(street, (street.pont![1] + street.pont![2]) / 2);
      return { street, mesh: null, x: p.x, z: p.z, reach: (street.pont![3] - street.pont![0]) / 2 };
    });
    this.material = patchMaterial(new MeshLambertMaterial({ map: lib.palette, side: DoubleSide }), 'city', { uDeck: this.veil });
    const patch = this.material.onBeforeCompile;
    this.material.onBeforeCompile = (shader, gl) => {
      patch.call(this.material, shader, gl);
      shader.fragmentShader = shader.fragmentShader
        .replace('void main() {', 'uniform vec3 uDeck;\nvoid main() {')
        .replace('#include <color_fragment>', '#include <color_fragment>\nif (vObj > 9000.5) diffuseColor.rgb *= .9 + .16 * texture2D(uNoise, vW.xz * .31).g;')
        .replace('#include <opaque_fragment>', `
          // La chaussée d'un pont est éclairée par ses lampes comme celle d'en bas.
          outgoingLight += diffuseColor.rgb * lightAt(vW.xz).rgb * .7 * max(inverseTransformDirection(normal, viewMatrix).y, 0.);
          if (uDeck.z > 0. && uCut > .5 && vW.y > 2.) diffuseColor.a = min(diffuseColor.a, 1. - .82 * uDeck.z * smoothstep(${FADE}., ${FADE * 0.6}, length(vW.xz + uShift * vW.y - uDeck.xy)));
          #include <opaque_fragment>`);
    };
    this.material.customProgramCacheKey = () => 'clan-pont';
  }

  /** `eye` : milieu de l'image, `view` : ce qu'elle montre, en mètres. `hero` : le joueur, s'il est au sol. */
  update(eye: Vec2, view: number, hero: Vec2 | null, dt: number): void {
    for (const s of this.spans) {
      const on = Math.hypot(s.x - eye.x, s.z - eye.z) < s.reach + view + 30;
      if (on && !s.mesh) {
        s.mesh = new Mesh(build(this.map, s.street), this.material);
        s.mesh.castShadow = s.mesh.receiveShadow = true;
        s.mesh.matrixAutoUpdate = false;
        this.group.add(s.mesh);
      }
      if (!s.mesh) continue;
      s.mesh.visible = on;
      // Loin derrière : il sera reconstruit au retour.
      if (Math.hypot(s.x - eye.x, s.z - eye.z) > s.reach + view + 160) { this.group.remove(s.mesh); s.mesh.geometry.dispose(); s.mesh = null; }
    }
    const v = this.veil.value, { x, y } = U.uShift.value;
    // Ce qui le cache est plus haut, sur le rayon qui va de lui à la caméra.
    const under = !!hero && !hero.level && [0, 2.5, DECK - 1, DECK + PARAPET].some((h) => (deckHeight(this.map, { x: hero.x - x * h, z: hero.z - y * h }) ?? 0) > Math.max(2.4, h - 1.6));
    if (hero) { v.x = hero.x; v.y = hero.z; }
    v.z = Math.max(0, Math.min(1, v.z + (under ? dt : -dt) * SOFT));
  }
}
