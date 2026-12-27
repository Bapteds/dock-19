/**
 * Des rues écrites aux rues posées : largeurs, voies, croisements. Aucune case ici, aucune voie de circulation : `lay.ts` et `lanes.ts`.
 * Propriétaire : dev-monde. Une erreur d'écriture arrête tout de suite, avec le nom de la rue.
 */
import { ROAD_KINDS as RULES } from '../../../data';
import type { JunctionArm, JunctionDef, LaidJunction, LaidStreet, StreetLine, Vec2 } from '../../types';
import { dirAt, dot, fillet, gapOf, lineOf, meet, plus, pointOn, right, smooth, sub, tangent, unit, type Line } from './curve';

/** Passage piéton, son retrait dans l'arrondi, et ligne d'arrêt sans passage : comme dans la vieille ville. */
export const WALK = 3;
const TUCK = 2, BARE = 1;
/** Un bras se lit tout droit sur cette distance. */
const STRAIGHT = 14;
/** Écart admis entre le bout d'une rue et le centre de son croisement. */
const SLACK = 12;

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

export function knotOf(def: JunctionDef, roads: ReadonlyMap<string, Road>): Knot {
  const center = { x: def.center[0], z: def.center[1] }, C = RULES.corner;
  if (def.arms.length < 2) fail(`croisement ${def.id}, moins de deux rues`);
  const arms = def.arms.map((a) => armOf(roads.get(a.street) ?? fail(`croisement ${def.id}, rue inconnue ${a.street}`), a, center))
    .sort((p, q) => angleOf(p.out) - angleOf(q.out));
  const [outer, island] = def.ring ?? [0, 0];
  if (def.control === 'rond_point' && !(outer > island && island > 2)) fail(`rond-point ${def.id}, rayons absents ou faux`);

  const reaches = new Map<Arm, number[]>(arms.map((a) => [a, []]));
  const rims = arms.map((from, i): Rim => {
    const to = arms[(i + 1) % arms.length], round = sweep(from.out, to.out);
    const p = plus(from.base, right(from.out), from.R), q = plus(to.base, right(to.out), -to.L);
    const done = (kerb: Vec2[], a: number, b: number, radius: number): Rim => {
      reaches.get(from)!.push(a); reaches.get(to)!.push(b);
      return { from, to, kerb, radius };
    };
    if (outer) {
      // Du bras au cercle, le tour, puis du cercle au bras suivant.
      const r = def.radius ?? RULES.roundabout.corner;
      const side = (a: Arm, w: number, k: 1 | -1) => {
        const away = dot(sub(a.base, center), right(a.out)) + k * w, t = Math.sqrt(Math.max(0, (outer + r) ** 2 - (Math.abs(away) + r) ** 2)), o = plus(plus(center, a.out, t), right(a.out), away + k * r);
        const touch = plus(center, unit(sub(o, center)), outer), start = plus(o, right(a.out), -k * r);
        const u = unit(sub(start, o)), v = unit(sub(touch, o)), h = Math.acos(Math.max(-1, Math.min(1, dot(u, v)))) / 2;
        // Coin des deux tangentes : l'arc est celui d'un congé ordinaire.
        const apex = plus(o, unit(plus(u, v)), r / Math.cos(h));
        return { arc: fillet(apex, unit(sub(start, apex)), unit(sub(touch, apex)), gapOf(apex, start)), t: dot(sub(start, a.base), a.out), touch };
      };
      const a = side(from, from.R, 1), b = side(to, to.L, -1), free = sweep(sub(a.touch, center), sub(b.touch, center));
      if (free < Math.PI * 1.9 && free <= round) {
        const n = Math.max(1, Math.ceil((outer * free) / 2)), first = angleOf(sub(a.touch, center));
        const ring = Array.from({ length: n - 1 }, (_, k) => { const g = first + (free * (k + 1)) / n; return { x: center.x + Math.cos(g) * outer, z: center.z + Math.sin(g) * outer }; });
        return done([...a.arc, ...ring, ...[...b.arc].reverse()], a.t, b.t, r);
      }
    }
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
    const lead = (arm: Arm, off: number, edge: Vec2): Vec2[] => (gapOf(along(arm, arm.mouth, off), edge) > 0.4 ? [along(arm, arm.mouth, off)] : []);
    rim.kerb = [...lead(from, from.R, rim.kerb[0]), ...rim.kerb, ...lead(to, -to.L, rim.kerb[rim.kerb.length - 1])];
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
