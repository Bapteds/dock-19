/**
 * Des rues écrites aux rues posées : largeurs, voies, croisements. Aucune case ici, aucune voie de circulation : `lay.ts` et `lanes.ts`.
 * Propriétaire : dev-monde. Une erreur d'écriture arrête tout de suite, avec le nom de la rue.
 */
import { ROAD_KINDS as RULES } from '../../../data';
import type { JunctionArm, JunctionDef, LaidJunction, LaidStreet, StreetLine, Vec2 } from '../../types';
import { cross, dirAt, dot, fillet, gapOf, lineOf, meet, plus, pointOn, right, smooth, sub, tangent, unit, type Line } from './curve';

/** Passage piéton, son retrait dans l'arrondi, et ligne d'arrêt sans passage : comme dans la vieille ville. */
export const WALK = 3;
const TUCK = 2, BARE = 1;
/** Un bras se lit tout droit sur cette distance. */
const STRAIGHT = 14;
/** Écart admis entre le bout d'une rue et le centre de son croisement : une bretelle part du bord de l'autoroute, à 15 m de son milieu. */
const SLACK = 17;

export interface Road {
  def: StreetLine;
  line: Line;
  shape: LaidStreet;
  speed: number;
  heavy: boolean;
  /** Ligne du piéton de chaque côté, en mètres après le bord de la chaussée ; null : personne n'y marche. */
  foot: [number | null, number | null];
  /** Milieu du passage piéton de chaque bout, en mètres depuis le début ; null : aucun. */
  passages: [number | null, number | null];
}
/** Un bras de croisement, vu depuis le centre vers l'extérieur : `out` droit devant, `R` sa largeur à droite, `L` à gauche. */
export interface Arm {
  road: Road; end: 0 | 1; def: JunctionArm;
  base: Vec2; out: Vec2;
  L: number; R: number; walkL: number; walkR: number; footL: number | null; footR: number | null;
  /** Jusqu'où va le croisement sur cette rue, puis sa ligne d'arrêt. */
  mouth: number; stop: number;
}
/** Bord de chaussée entre deux bras voisins, du premier vers le second ; et lignes du piéton à ses deux bouts. */
export interface Rim { from: Arm; to: Arm; kerb: Vec2[]; radius: number }
export interface Knot { def: JunctionDef; center: Vec2; arms: Arm[]; rims: Rim[]; outline: Vec2[]; island: number; ring: number }

const fail = (what: string): never => { throw new Error(`Rue mal écrite : ${what}`); };

export function roadOf(def: StreetLine): Road {
  const base = RULES.kinds[def.kind] ?? fail(`${def.id}, sorte inconnue ${def.kind}`);
  if (def.points.length < 2) fail(`${def.id} n'a pas deux points`);
  const line = smooth(def.points), [f, b] = def.lanes ?? base.lanes, lw = def.laneWidth ?? base.laneWidth, gap = def.median ?? base.median;
  const half = ((f + b) * lw + gap) / 2, kind = def.medianKind ?? base.medianKind ?? 'peint', park = def.parking ?? 'aucun';
  const left = park === 'gauche' || park === 'deux' ? RULES.parking : 0, off = park === 'droite' || park === 'deux' ? RULES.parking : 0;
  const walk = def.walk ?? base.walk, verge = def.verge ?? base.verge;
  const lanes: LaidStreet['lanes'] = [
    ...Array.from({ length: b }, (_, i) => ({ at: -half + lw * (i + 0.5), width: lw, dir: -1 as const })),
    ...Array.from({ length: f }, (_, i) => ({ at: half - lw * (f - i - 0.5), width: lw, dir: 1 as const })),
  ];
  // Personne ne marche au bord d'une autoroute ni d'une bretelle.
  const fast = def.kind === 'autoroute' || def.kind === 'bretelle', foot = (k: 0 | 1) => (fast ? null : walk[k] >= 1.5 ? Math.min(1, walk[k] / 2) : verge[k] >= 1.5 ? 1 : null);
  return {
    def, line, speed: def.speed ?? base.speed, heavy: def.heavy ?? base.heavy, foot: [foot(0), foot(1)], passages: [null, null],
    shape: {
      id: def.id, name: def.name, kind: def.kind, path: line.points, length: line.length, curb: [-half - left, half + off], walk: [walk[0], walk[1]], verge: [verge[0], verge[1]], lanes,
      parking: [...(left ? [[-half - left, -half] as [number, number]] : []), ...(off ? [[half, half + off] as [number, number]] : [])],
      median: gap > 0 && f && b ? { edges: [-half + lw * b, half - lw * f], kind } : null,
      mouth: [0, line.length], stops: [0, line.length], through: [0, line.length], pont: def.pont ? [...def.pont] : null,
    },
  };
}

/** Point à `t` mètres du croisement sur ce bras, décalé de `off` vers sa droite, en suivant la vraie courbe. */
export const along = (a: Arm, t: number, off = 0): Vec2 => (a.end ? pointOn(a.road.line, a.road.line.length - t, -off) : pointOn(a.road.line, t, off));

function armOf(road: Road, def: JunctionArm, center: Vec2): Arm {
  const { line, shape, foot } = road, end = def.end === 'fin' ? 1 : 0, tip = line.points[end ? line.points.length - 1 : 0];
  if (gapOf(tip, center) > SLACK) fail(`${shape.id}, bout « ${def.end} » à ${gapOf(tip, center).toFixed(1)} m de son croisement`);
  const t = Math.min(STRAIGHT, line.length / 2), there = end ? pointOn(line, line.length - t) : pointOn(line, t), way = dirAt(line, end ? line.length - t : t);
  const out = end ? { x: -way.x, z: -way.z } : way, k = end ? [1, 0] as const : [0, 1] as const;
  return {
    road, end, def, out, base: plus(there, out, -t),
    L: Math.abs(shape.curb[k[0]]), R: Math.abs(shape.curb[k[1]]), walkL: shape.walk[k[0]], walkR: shape.walk[k[1]], footL: foot[k[0]], footR: foot[k[1]], mouth: 0, stop: 0,
  };
}

const TURN = 2 * Math.PI;
const angleOf = (d: Vec2) => Math.atan2(d.z, d.x);
/** De `a` à `b` en tournant vers la droite, entre 0 et 2π. */
const sweep = (a: Vec2, b: Vec2) => (((angleOf(b) - angleOf(a)) % TURN) + TURN) % TURN || TURN;

/** Bord d'une rue vu depuis le croisement, tous les mètres. */
const BACK = 14;
const edgeOf = (a: Arm, off: number): Vec2[] => {
  // Et un peu au-delà du centre, tout droit : une avenue large coupe une petite rue de ce côté-là.
  const zero = along(a, 0, off), d = unit(sub(along(a, 1), along(a, 0)));
  return Array.from({ length: BACK + Math.floor(Math.min(45, a.road.line.length * 0.6)) }, (_, k) => (k < BACK ? plus(zero, d, k - BACK) : along(a, k - BACK, off)));
};
/** Sous cet écart, en mètres, une rue compte comme droite : son coin garde le calcul ordinaire. */
const STRAY = 2;
/** Part d'une rue qu'un seul croisement peut prendre : il en reste entre deux croisements proches. */
const HALF = 0.42;
/** Une rue s'écarte-t-elle de sa ligne droite avant d'avoir quitté le croisement ? */
const strays = (a: Arm, off: number) => [1, 5, 10, 16].some((t) => gapOf(along(a, t, off), plus(plus(a.base, a.out, t), right(a.out), off)) > STRAY);
/**
 * Coin entre deux rues dont l'une tourne dès le croisement : où leurs vrais bords se coupent, arrondi entre leurs vraies directions.
 * null : les rues sont droites, ou leurs bords ne se coupent pas ; le calcul ordinaire suffit.
 */
function curved(from: Arm, to: Arm): { kerb: Vec2[]; a: number; b: number; radius: number } | null {
  if (!strays(from, from.R) && !strays(to, -to.L)) return null;
  const f = edgeOf(from, from.R), g = edgeOf(to, -to.L), C = RULES.corner;
  let hit: [number, number] | null = null;
  for (let i = f.length - 1; i > 0 && !hit; i--) for (let j = g.length - 1; j > 0; j--) {
    const u = sub(f[i], f[i - 1]), v = sub(g[j], g[j - 1]), den = cross(u, v);
    if (Math.abs(den) < 1e-6) continue;
    const w = sub(g[j - 1], f[i - 1]), s = cross(w, v) / den, t = cross(w, u) / den;
    if (s >= 0 && s <= 1 && t >= 0 && t <= 1) { hit = [i - 1 + s - BACK, j - 1 + t - BACK]; break; }
  }
  const way = (a: Arm, t: number) => unit(sub(along(a, Math.max(0, t) + 2), along(a, Math.max(0, t - 0.5))));
  const straight = (): { kerb: Vec2[]; a: number; b: number; radius: number } | null => {
    // Presque en face : chaque bord suit sa rue jusqu'au milieu.
    if (Math.abs(Math.PI - sweep(from.out, to.out)) > 1.3) return null;
    const near = f.slice(BACK), far = g.slice(BACK), end = (list: Vec2[], other: Vec2[]) => { let best = 1, gap = Infinity; for (let i = 1; i < 14 && i < list.length; i++) { const d = Math.min(...other.slice(0, 14).map((q) => gapOf(q, list[i]))); if (d < gap - 0.05) { gap = d; best = i; } } return best; };
    const a = end(near, far) + 1, b = end(far, near) + 1;
    return { kerb: [near[a] ?? near[near.length - 1], far[b] ?? far[far.length - 1]], a, b, radius: 20 };
  };
  if (!hit) return straight();
  const [i, j] = hit, u = way(from, i), v = way(to, j), sharp = Math.acos(Math.max(-1, Math.min(1, dot(u, v)))), radius = Math.max(C.least, Math.min(C.most, C.radius * (sharp / (Math.PI / 2)) ** 1.5));
  const room = Math.min(from.road.line.length * HALF - i, to.road.line.length * HALF - j);
  if (room < 1.5) return null;
  const t = Math.min(sharp > 2.6 ? 6 : tangent(u, v, radius), 16, room), a = i + t, b = j + t;
  if (a < 0.5 || b < 0.5) return straight();
  if (a > from.road.line.length * 0.6 || b > to.road.line.length * 0.6) return null;
  const k = i + BACK, apex = plus(f[Math.floor(k)], sub(f[Math.min(f.length - 1, Math.floor(k) + 1)], f[Math.floor(k)]), k % 1), p = along(from, a, from.R), q = along(to, b, -to.L);
  return { kerb: Array.from({ length: 9 }, (_, n) => {
      // Vrai arc de cercle quand les deux bords sont droits.
      const h = n / 8, o = 1 - h, w = 2 * o * h * Math.sin(sharp / 2), all = o * o + w + h * h;
      return { x: (o * o * p.x + w * apex.x + h * h * q.x) / all, z: (o * o * p.z + w * apex.z + h * h * q.z) / all };
    }), a, b, radius };
}

export function knotOf(def: JunctionDef, roads: ReadonlyMap<string, Road>): Knot {
  const center = { x: def.center[0], z: def.center[1] }, C = RULES.corner;
  if (def.arms.length < 2) fail(`croisement ${def.id}, moins de deux rues`);
  const arms = def.arms.map((a) => armOf(roads.get(a.street) ?? fail(`croisement ${def.id}, rue inconnue ${a.street}`), a, center))
    .sort((p, q) => angleOf(p.out) - angleOf(q.out));
  const [outer, island] = def.ring ?? [0, 0];
  if (def.control === 'rond_point' && !(outer > island && island > 2)) fail(`rond-point ${def.id}, rayons absents ou faux`);

  const reaches = new Map<Arm, number[]>(arms.map((a) => [a, []]));
  const ends = new Map<Rim, [number, number]>();
  const rims = arms.map((from, i): Rim => {
    const to = arms[(i + 1) % arms.length], round = sweep(from.out, to.out);
    const p = plus(from.base, right(from.out), from.R), q = plus(to.base, right(to.out), -to.L);
    const done = (kerb: Vec2[], a: number, b: number, radius: number): Rim => {
      reaches.get(from)!.push(a); reaches.get(to)!.push(b);
      const rim = { from, to, kerb, radius };
      ends.set(rim, [a, b]);
      return rim;
    };
    if (outer) {
      // Du bras au cercle, le tour, puis du cercle au bras suivant.
      const r = def.radius ?? RULES.roundabout.corner;
      const side = (a: Arm, w: number, k: 1 | -1) => {
        // La rue peut tourner juste avant l'anneau : on reprend le calcul avec sa vraie direction là où l'arc commence.
        let d = a.out, edge = plus(a.base, right(d), k * w), far = 0, o = edge;
        for (let turn = 0; turn < 5; turn++) {
          const away = dot(sub(edge, center), right(d)), t = Math.sqrt(Math.max(0, (outer + r) ** 2 - (Math.abs(away) + r) ** 2));
          o = plus(plus(center, d, t), right(d), away + k * r);
          far = turn ? far + dot(sub(plus(o, right(d), -k * r), edge), d) : t;
          if (turn === 4 || far < 2 || far > a.road.line.length * 0.6) break;
          edge = along(a, far, k * w); d = unit(sub(along(a, far + 1), along(a, far - 1)));
        }
        const touch = plus(center, unit(sub(o, center)), outer), start = plus(o, right(d), -k * r);
        const u = unit(sub(start, o)), v = unit(sub(touch, o)), h = Math.acos(Math.max(-1, Math.min(1, dot(u, v)))) / 2;
        // Coin des deux tangentes : l'arc est celui d'un congé ordinaire.
        const apex = plus(o, unit(plus(u, v)), r / Math.cos(h));
        return { arc: fillet(apex, unit(sub(start, apex)), unit(sub(touch, apex)), gapOf(apex, start)), t: far, touch };
      };
      const a = side(from, from.R, 1), b = side(to, to.L, -1), free = sweep(sub(a.touch, center), sub(b.touch, center));
      if (free < Math.PI * 1.9 && free <= round) {
        const n = Math.max(1, Math.ceil((outer * free) / 2)), first = angleOf(sub(a.touch, center));
        const ring = Array.from({ length: n - 1 }, (_, k) => { const g = first + (free * (k + 1)) / n; return { x: center.x + Math.cos(g) * outer, z: center.z + Math.sin(g) * outer }; });
        return done([...a.arc, ...ring, ...[...b.arc].reverse()], a.t, b.t, r);
      }
    }
    const own = curved(from, to);
    if (own) return done(own.kerb, own.a, own.b, own.radius);
    const x = meet(p, from.out, q, to.out), bend = Math.abs(Math.PI - round);
    if (!x || bend < 0.2) {
      // Presque en face : le bord file tout droit, ou s'élargit en douceur.
      const t = Math.abs(from.R - to.L) > 0.3 ? 8 : 1.5, a = plus(p, from.out, t), b = plus(q, to.out, t);
      return done([a, b], t, t, 20);
    }
    const sharp = Math.min(round, TURN - round), radius = def.radius ?? Math.max(C.least, Math.min(C.most, C.radius * (sharp / (Math.PI / 2)) ** 1.5));
    const t = tangent(from.out, to.out, radius);
    return done(fillet(x.at, from.out, to.out, t), x.s + t, x.t + t, radius);
  });

  for (const a of arms) {
    a.mouth = Math.max(BARE, ...reaches.get(a)!);
    const walked = !a.def.noWalk && a.footL !== null && a.footR !== null && a.walkL + a.walkR > 0;
    const line = Math.max(BARE, a.mouth - TUCK);
    a.stop = walked ? line + WALK : line;
    const { length } = a.road.line, at = (t: number) => (a.end ? length - t : t), { shape } = a.road;
    if (a.mouth > length * 0.75 || a.stop > length * 0.75) fail(`${shape.id} trop courte pour le croisement ${def.id} : ${length.toFixed(1)} m, il en prend ${Math.max(a.mouth, a.stop).toFixed(1)}`);
    shape.mouth[a.end] = at(a.mouth);
    shape.stops[a.end] = at(a.stop);
    if (shape.kind !== 'autoroute' || arms.filter((o) => o.road.shape.kind === 'autoroute').length < 2) shape.through[a.end] = at(a.mouth);
    a.road.passages[a.end] = walked ? at(line + WALK / 2) : null;
  }
  // Chaque bord va jusqu'à la bouche de ses deux rues, sur leur vraie courbe.
  for (const rim of rims) {
    const { from, to } = rim;
    const lead = (arm: Arm, off: number, reach: number, edge: Vec2): Vec2[] => {
      const out: Vec2[] = [];
      if (gapOf(along(arm, reach, off), edge) < 0.4) for (let t = arm.mouth; t > reach + 1; t -= 2) out.push(along(arm, t, off));
      return out.length || gapOf(along(arm, arm.mouth, off), edge) <= 0.4 ? out : [along(arm, arm.mouth, off)];
    };
    const [a, b] = ends.get(rim)!;
    const kerb = [...lead(from, from.R, a, rim.kerb[0]), ...rim.kerb, ...lead(to, -to.L, b, rim.kerb[rim.kerb.length - 1]).reverse()];
    // L'arc part de la tangente, la bouche est sur la vraie courbe : là où les deux ne se suivent pas, les points de trop s'en vont.
    const turned = (a: Vec2, b: Vec2, c: Vec2) => dot(unit(sub(b, a)), unit(sub(c, b))) < 0.5;
    while (kerb.length > 3 && turned(kerb[0], kerb[1], kerb[2])) kerb.splice(1, 1);
    while (kerb.length > 3 && turned(kerb[kerb.length - 3], kerb[kerb.length - 2], kerb[kerb.length - 1])) kerb.splice(-2, 1);
    rim.kerb = kerb;
  }
  return { def, center, arms, rims, outline: rims.flatMap((r) => r.kerb), island, ring: outer };
}

/** Une ligne parallèle au bord d'un croisement, `a` mètres derrière lui au départ, `b` à l'arrivée. */
export function behind(kerb: readonly Vec2[], a: number, b: number): Vec2[] {
  const l = lineOf([...kerb]);
  return kerb.map((p, i) => {
    const u = kerb[Math.max(0, i - 1)], v = kerb[Math.min(kerb.length - 1, i + 1)], d = unit(sub(v, u));
    return plus(p, right(d), -(a + ((b - a) * l.at[i]) / (l.length || 1)));
  });
}
export const laidJunction = (k: Knot, junction: number): LaidJunction => ({
  id: k.def.id, junction, center: k.center, outline: k.outline, island: k.island, arms: k.arms.map((a) => a.out),
  corners: k.rims.map((r) => ({ kerb: r.kerb, walk: [r.from.walkR, r.to.walkL] })),
});
