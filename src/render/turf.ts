/**
 * À qui est la rue, vu dans la rue : étendards pendus aux lampadaires, blason peint au sol et lueur la nuit, à la couleur du gang ou du joueur.
 * Un seul appel de dessin pour toute la ville, rien au-delà de `FAR`. Quand la rue change de mains, les étendards s'enroulent puis retombent à la nouvelle couleur.
 */
import { CanvasTexture, Color, DoubleSide, PlaneGeometry, ShaderMaterial } from 'three';
import { inRect, rectCenter } from '../core/query';
import type { GameState, GangId, MapDef, StreetId, Vec2 } from '../core/types';
import { ASSETS, GANGS } from '../data';
import { InstanceBuffer } from './instances';
import { TEAM, type Rgb } from './marks';
import { COMMON_GLSL, U } from './shared';

/** Les trois premiers gangs n'ont pas de couleur dans leurs données : celles de la carte (`ui/map/base.ts`). */
const FIRST: Readonly<Record<string, string>> = { frappes: '#f0703c', dockers: '#3fc3d6', famille: '#c274e8' };
const DEEP = 0.5;
const known = new Map<GangId, Rgb>();
/**
 * Matière à la couleur d'un gang, en lumière linéaire. Plus sombre et plus franche que la teinte voulue : l'exposition de l'image (`post.ts`)
 * éclaircit tout, et une rouille posée telle quelle vire au jaune.
 */
export function gangColor(id: GangId): Rgb {
  let c = known.get(id);
  if (!c) { const k = new Color(GANGS[id].color ?? FIRST[id] ?? '#f0703c'); const m = Math.max(k.r, k.g, k.b), deep = (v: number) => m * (v / m) ** 1.12 * DEEP; known.set(id, (c = [deep(k.r), deep(k.g), deep(k.b)])); }
  return c;
}
const CRESTS = ['batte', 'crochet', 'chapeau', 'toi', 'engrenage', 'losange', 'anneau'] as const;
/** Blasons de la carte (`ui/icons.tsx`), sur 24 ; `toi` : un toit. Vrai : au trait. */
const GLYPHS: Record<(typeof CRESTS)[number], [string, boolean]> = {
  batte: ['M20.5 2.2c1.5.3 1.8 1.5 1 2.8L10 16.5 5.7 20.2l-2-2L7.5 14 18.5 2.8c.6-.5 1.3-.7 2-.6zM2 20l2-1 1.2 1.2L4 22z', false],
  crochet: ['M10 2v4M7 6h6v3M13 9c5 2 6 6 4 9.500-2.500 4-9 4-11 0-.8-1.600-1-3-.8-4.500L8 16', true],
  chapeau: ['M2 17c2-2 4-2.500 5-3L8.500 5c1.500-1.500 2.500 0 3.500 0s2-1.500 3.500 0L17 14c1 .5 3 1 5 3-3 2.500-17 2.500-20 0zM7.500 11.500v1.800h9v-1.800z', false],
  engrenage: ['M9.9 5.5L9.9 2L14.1 2L14.1 5.5L16.6 6.9L19.6 5.2L21.7 8.8L18.7 10.6L18.7 13.4L21.7 15.2L19.6 18.8L16.6 17.1L14.1 18.5L14.1 22L9.9 22L9.9 18.5L7.4 17.1L4.4 18.8L2.3 15.2L5.3 13.4L5.3 10.6L2.3 8.8L4.4 5.2L7.4 6.9zM12 9.4a2.6 2.6 0 1 1 0 5.2a2.6 2.6 0 1 1 0-5.2z', true],
  losange: ['M7 4h10l5 6-10 11L2 10zM2 10h20', true],
  anneau: ['M10.1 17.5A6 6 0 1 1 13.3 14.4M13.9 6.5A6 6 0 1 1 10.7 9.6', true],
  toi: ['M12 2.500 22 11h-3v10h-5v-6h-4v6H5V11H2z', false],
};
function atlas(): CanvasTexture {
  const size = 128, canvas = document.createElement('canvas');
  canvas.width = size * CRESTS.length; canvas.height = size;
  const g = canvas.getContext('2d')!;
  g.fillStyle = g.strokeStyle = '#fff'; g.lineWidth = 2.6; g.lineCap = g.lineJoin = 'round';
  CRESTS.forEach((id, i) => {
    const [d, line] = GLYPHS[id], k = (size * 0.86) / 24;
    g.setTransform(k, 0, 0, k, (i + 0.07) * size, 0.07 * size);
    const p = new Path2D(d);
    if (line) g.stroke(p); else g.fill(p);
  });
  const t = new CanvasTexture(canvas);
  t.generateMipmaps = true;
  return t;
}

/** Étendard, peinture au sol, mât, lueur. */
const CLOTH = 0, PAINT = 1, MAST = 2, GLOW = 3;
/** Distance au-delà de laquelle rien n'est dessiné, étendards par rue, et rayon où l'on cherche ses lampadaires. */
const FAR = 135, PER_STREET = 9, REACH = 62;
/** Durée du changement de couleur, en secondes. */
const SWAP = 1.6;
const WIDE = 1.15, TALL = 2.15, TOP = 4.5;
const QUARTER = Math.PI / 2;
/** Au-delà de cet écart avec la caméra, en radians, les étendards changent de quart ; et leur vitesse, par seconde. Entre les deux, ils ne bougent pas. */
const SLACK = 1.05, SWING = 3.5;
/** Pente de la caméra à pied (43 degrés). */
const RISE = 0.93;
/** `spin` : léger écart de pose, pour que tous ne soient pas au cordeau. `sides` : côté du mât où il pend, par quart de caméra ; 0 = pas encore cherché. */
interface Post { x: number; z: number; spin: number; mast: boolean; sides: number[] }
interface Block { x: number; z: number; w: number; d: number; angle: number; h: number }
interface Street { id: StreetId; center: Vec2; posts: Post[]; paint: Vec2[]; shown: string; gang: GangId; mine: boolean; t: number }

/** Du point, le regard vers la caméra bute-t-il sur un mur ou un arbre ? `rise` : hauteur gagnée par mètre au sol. */
function hidden(blocks: readonly Block[], x: number, y: number, z: number, yaw: number, rise: number): boolean {
  for (const b of blocks) {
    const reach = (b.h - y) / rise, far = Math.hypot(b.x - x, b.z - z) - Math.hypot(b.w, b.d) / 2;
    if (far > reach) continue;
    const c = Math.cos(b.angle), s = Math.sin(b.angle);
    for (let k = 0.6; k < reach; k += 0.6) {
      const dx = x + Math.sin(yaw) * k - b.x, dz = z + Math.cos(yaw) * k - b.z;
      if (Math.abs(dx * c - dz * s) < b.w / 2 && Math.abs(dx * s + dz * c) < b.d / 2) return true;
    }
  }
  return false;
}

export class Turf {
  private buffer: InstanceBuffer;
  private material: ShaderMaterial;
  private crest = { value: atlas() };
  private streets: Street[];
  private blocks: Block[];
  /** Quart de caméra suivi, et angle montré. */
  private quarter = 0; private facing = Math.PI / 4;

  constructor(map: MapDef) {
    // Un arbre compte plus large que lui : la moitié d'un étendard caché ne se lit pas. `arbre` peut être dessiné en grand le long d'une avenue.
    this.blocks = [
      ...map.buildings.map((b): Block => ({ ...rectCenter(b.rect), w: b.rect.w - 1, d: b.rect.d - 1, angle: b.angle ?? 0, h: ASSETS[b.asset].size[1] })),
      ...map.objects.filter((o) => /^(arbre|cypres)|palmier/.test(o.asset)).map((o): Block => { const [w, h, d] = ASSETS[o.asset].size; return { ...rectCenter(o.rect), w: w + WIDE, d: d + WIDE, angle: 0, h: o.asset === 'arbre' ? ASSETS.arbre_avenue.size[1] : h }; }),
    ];
    this.streets = streetsOf(map, (p) => this.sideOf(p, Math.PI / 4, RISE) !== 0);
    this.material = new ShaderMaterial({
      uniforms: { ...U, uCrest: this.crest }, transparent: true, side: DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
      vertexShader: `${COMMON_GLSL}
      attribute vec3 iPos, iAcross, iUp; attribute vec4 iCol; attribute vec2 iKind;
      varying vec2 vQ; varying vec3 vP; varying vec4 vC; flat varying vec2 vK; varying vec3 vN;
      void main() {
        vQ = position.xy; vC = iCol; vK = iKind;
        vP = iPos + iAcross * position.x + iUp * position.y;
        vN = normalize(cross(iAcross, iUp));
        // L'étoffe bat un peu, le bas plus que le haut.
        if (iKind.x < .5) vP += vN * (.5 - position.y) * (.5 - position.y) * .22 * sin(uTime * 1.7 + iPos.x * .7 + iPos.z + position.x * 1.5);
        gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.);
      }`,
      fragmentShader: `${COMMON_GLSL}
      uniform sampler2D uCrest;
      varying vec2 vQ; varying vec3 vP; varying vec4 vC; flat varying vec2 vK; varying vec3 vN;
      float crest(vec2 q) { return any(greaterThan(abs(q), vec2(.5))) ? 0. : texture2D(uCrest, vec2((q.x + .5 + vK.y) / ${CRESTS.length}., q.y + .5)).a; }
      void main() {
        float night = 1. - uDay;
        if (vK.x > 2.5) { float d = length(vQ) * 2.; gl_FragColor = vec4(vC.rgb, vC.a * night * pow(max(0., 1. - d), 2.)); if (gl_FragColor.a < .004) discard; return; }
        vec3 n = vN * (gl_FrontFacing ? 1. : -1.), c = vC.rgb; float a = vC.a;
        if (vK.x < .5) {
          // Queue d'aronde, bande sombre en haut et liseré clair.
          if (vQ.y < -.5 + .13 * (1. - abs(vQ.x) * 2.)) discard;
          float sign = crest(vec2(vQ.x * 1.35, (vQ.y - .06) * ${(1.35 * TALL / WIDE).toFixed(3)}));
          c = mix(c, vec3(.86, .80, .68), max(sign, step(.42, abs(vQ.x)) * .8));
          c *= 1. - .6 * step(.455, vQ.y);
        } else if (vK.x < 1.5) {
          // Peinture au pochoir, usée par les pas.
          float d = length(vQ) * 2., ring = smoothstep(.80, .84, d) * smoothstep(.98, .94, d), worn = smoothstep(.22, .5, texture2D(uNoise, vP.xz * .31).r + .12);
          a *= max(ring, crest(vQ * 1.75)) * (.45 + .55 * worn);
          if (a < .01) discard;
          n = vec3(0., 1., 0.);
        }
        // Lumière retenue : trop forte, une rouille ou un bordeaux vire à l'orange.
        vec3 lit = c * (skyLight(n, vP) * .8 + lightAt(vP.xz).rgb * mix(.42, .15, uDay) + uDay * (.22 + .2 * max(n.y, .6)));
        // La nuit, la couleur se lit même entre deux lampadaires.
        if (vK.x < 1.5) lit += c * night * (vK.x < .5 ? .36 : .16);
        gl_FragColor = vec4(fogged(lit, vP), a);
      }`,
    });
    this.buffer = new InstanceBuffer(new PlaneGeometry(1, 1, 3, 4), this.material, 640, { iPos: 3, iAcross: 3, iUp: 3, iCol: 4, iKind: 2 });
    this.buffer.mesh.renderOrder = 1.5;
  }
  get mesh() { return this.buffer.mesh; }

  /** `yaw` : angle de la caméra autour de la ville. `rise` : sa pente. */
  update(state: GameState | null, focus: Vec2, yaw: number, rise: number, dt: number): void {
    const b = this.buffer, away = yaw - Math.PI / 4 - this.quarter * QUARTER;
    if (Math.abs(away) > SLACK) this.quarter = Math.round((yaw - Math.PI / 4) / QUARTER);
    this.facing += (Math.PI / 4 + this.quarter * QUARTER - this.facing) * (1 - Math.exp(-dt * SWING));
    b.begin();
    if (state?.mission) for (const s of this.streets) {
      const now = state.streets[s.id], mine = now.owner === 'joueur', key = mine ? 'toi' : now.gang;
      const near = Math.hypot(s.center.x - focus.x, s.center.z - focus.z) < FAR + REACH;
      if (s.shown !== key) {
        if (!s.shown || !near) s.t = 1; else s.t = 0;
        // Interrompu en route : la nouvelle couleur prend la suite.
        if (s.t === 1) { s.gang = now.gang; s.mine = mine; }
        s.shown = key;
      }
      if (s.t < 1) { s.t = Math.min(1, s.t + dt / SWAP); if (s.t >= 0.5) { s.gang = now.gang; s.mine = mine; } }
      if (near) this.draw(s, focus, rise, s.t < 1 ? Math.abs(1 - 2 * s.t) : 1);
    }
    b.end();
  }

  private draw(s: Street, focus: Vec2, rise: number, open: number): void {
    const b = this.buffer, [r, g, l] = s.mine ? MINE : gangColor(s.gang), sign = CRESTS.indexOf(s.mine ? 'toi' : GANGS[s.gang].crest), h = Math.max(0.04, TALL * open), q = ((this.quarter % 4) + 4) % 4;
    const far = (p: Vec2) => Math.hypot(p.x - focus.x, p.z - focus.z) > FAR;
    for (const p of s.paint) if (!far(p)) b.push(p.x, 0.062, p.z, 3.4, 0, 0, 0, 0, -3.4, r, g, l, 0.8 * open, PAINT, sign);
    for (const p of s.posts) {
      if (far(p)) continue;
      const turn = this.facing + p.spin, ax = Math.cos(turn), az = -Math.sin(turn), side = (p.sides[q] ||= this.sideOf(p, Math.PI / 4 + q * QUARTER, rise) || 1), out = side * (WIDE / 2 + 0.12), x = p.x + ax * out, z = p.z + az * out;
      b.push(p.x, 0.058, p.z, 9, 0, 0, 0, 0, -9, r, g, l, 0.26 * open, GLOW, 0);
      if (p.mast) for (const [mx, mz] of [[ax, az], [-az, ax]]) b.push(p.x, TOP / 2 + 0.05, p.z, mx * 0.09, 0, mz * 0.09, 0, TOP + 0.1, 0, 0.03, 0.032, 0.036, 1, MAST, 0);
      b.push(x, TOP - h / 2, z, ax * WIDE, 0, az * WIDE, 0, h, 0, r, g, l, 1, CLOTH, sign);
    }
  }
  /** Le côté du mât d'où il se voit : à droite d'abord, sinon à gauche. 0 : caché des deux côtés. */
  private sideOf(p: Vec2, yaw: number, rise: number): number {
    const near = this.blocks.filter((b) => Math.hypot(b.x - p.x, b.z - p.z) < 60), c = Math.cos(yaw) * (WIDE / 2 + 0.12), s = -Math.sin(yaw) * (WIDE / 2 + 0.12), y = TOP - TALL / 2;
    return [1, -1].find((k) => !hidden(near, p.x + c * k, y, p.z + s * k, yaw, rise)) ?? 0;
  }
  dispose(): void { this.buffer.dispose(); this.material.dispose(); this.crest.value.dispose(); }
}
/** Le vert de l'équipe, assourdi : une étoffe, pas un néon. */
const MINE: Rgb = [TEAM[0] * 0.6, TEAM[1] * 0.42, TEAM[2] * 0.7];

/**
 * Chaque lampadaire va à la rue la plus proche : ceux que `seen` voit depuis la caméra d'abord, neuf au plus.
 * Une rue où l'on en verrait moins de trois plante ses propres mâts, là où passent les gens.
 */
function streetsOf(map: MapDef, seen: (p: Vec2) => boolean): Street[] {
  const list = map.streetIds.map((id): Street => {
    const d = map.streets[id];
    return { id, center: rectCenter(d.captureZone), posts: [], paint: [rectCenter(d.captureZone), ...d.patrol.filter((_, i) => i % 2 === 0)], shown: '', gang: '', mine: false, t: 1 };
  });
  const found = new Map<Street, { post: Post; d: number }[]>(list.map((s) => [s, []]));
  for (const o of map.objects) {
    if (o.asset !== 'lampadaire' && o.asset !== 'candelabre_parvis') continue;
    const p = rectCenter(o.rect);
    let best: { s: Street; d: number } | null = null;
    for (const s of list) {
      const d = inRect(p, map.streets[s.id].band) ? 0 : Math.hypot(p.x - s.center.x, p.z - s.center.z);
      if (d < REACH && d < (best?.d ?? Infinity) && (d === 0 || inRect(p, map.streets[s.id].area))) best = { s, d };
    }
    if (best) found.get(best.s)!.push({ post: { ...p, spin: ((Math.abs(p.x * 7.3 + p.z * 3.1) % 1) - 0.5) * 0.3, mast: false, sides: [0, 0, 0, 0] }, d: Math.hypot(p.x - best.s.center.x, p.z - best.s.center.z) });
  }
  for (const [s, posts] of found) {
    for (const p of posts) if (!seen(p.post)) p.d += REACH * 2;
    s.posts = posts.sort((a, b) => a.d - b.d).slice(0, PER_STREET).map((p) => p.post);
    const clear = posts.filter((p) => p.d < REACH * 2).length, { civilianSpawns } = map.streets[s.id];
    if (clear < 3) s.posts.push(...civilianSpawns.filter(seen).slice(0, 5 - clear).map((p) => ({ x: p.x, z: p.z, spin: 0, mast: true, sides: [0, 0, 0, 0] })));
  }
  return list;
}
