/**
 * Voies, virages, passages et trottoirs des rues en ligne, ajoutés APRÈS ceux de la vieille ville : ses numéros ne bougent pas.
 * Propriétaire : dev-monde. Le long véhicule choisit seul la largeur de ses virages à droite : on l'essaie sur le sol déjà peint.
 */
import { ASSETS, ROAD_KINDS as RULES, TRAFFIC } from '../../../data';
import type { GateDef, Lane, LaidJunction, RoadNetwork, Vec2, WalkGraph } from '../../types';
import { beside, cross, dirAt, dot, ease, fillet, gapOf, lineOf, meet, plus, pointOn, right, smooth, sub, unit } from './curve';
import { along, behind, laidJunction, WALK, type Arm, type Knot, type Road } from './knots';
/** Deux feux plus près que cela vont ensemble, en mètres. */
const TOGETHER = (RULES as typeof RULES & { lightsTogether: number }).lightsTogether;

/** Deux bouts de voie se touchent à moins de cette distance. */
const TOUCH = 1.3;
/** Virage à gauche, au plus ; et ce qu'on ajoute au rayon du coin pour tourner à droite sans le mordre. */
const LEFT = 14, PAST_KERB = 1.5;
/** « Tout droit » jusqu'à cet angle. */
const AHEAD = 0.85;
const LONGEST = 'bus';
/** Points de carrosserie hors de la chaussée au-delà desquels un virage est refusé aux longs véhicules. Et courbe la plus serrée, en radians par mètre. */
const REFUSED = 6, TIGHTEST = 0.22;
/** Essais du virage large : longueur de l'élan, poussée au-delà du coin. */
const PUSHES = [[7, 3], [9, 6], [10.5, 9], [10.5, 12], [10.5, 14], [12, 17]] as const;

/** Une voie qui arrive ou qui part. `file` : 0 le long du trottoir, puis vers le milieu. */
interface Seat { lane: Lane; arm: Arm; file: number; files: number; off: number; width: number }

export function layLanes(net: RoadNetwork, walk: WalkGraph, wide: Map<number, number>, roads: readonly Road[], knots: readonly Knot[], onRoad: (p: Vec2) => boolean): LaidJunction[] {
  const { lanes, junctions, crosswalks, gates } = net;
  const add = (raw: Vec2[], more: Partial<Lane> & Pick<Lane, 'speed' | 'heavy'>): Lane => {
    const points = unhook(raw);
    const lane: Lane = { id: lanes.length, points, length: lineOf(points).length, next: [], opposite: null, junction: null, stopAt: null, entry: false, phase: 0, ...more };
    lanes.push(lane);
    return lane;
  };
  const arriving = new Map<Arm, Seat[]>(), leaving = new Map<Arm, Seat[]>(), armAt = new Map<string, Arm>();
  knots.forEach((k) => k.arms.forEach((a) => { armAt.set(`${a.road.shape.id}:${a.end}`, a); arriving.set(a, []); leaving.set(a, []); }));

  const loose: { lane: Lane; end: 'debut' | 'fin'; tied: boolean }[] = [];
  for (const road of roads) {
    const { shape, line, speed, heavy, def } = road, [from, to] = shape.stops;
    if (shape.kind === 'chemin') continue;
    const n = Math.max(1, Math.round((to - from) / RULES.piece)), cut = (i: number) => from + ((to - from) * i) / n, center = (shape.curb[0] + shape.curb[1]) / 2;
    const own = shape.lanes.map(({ at, dir, width }) => {
      const same = shape.lanes.filter((l) => l.dir === dir).sort((a, b) => Math.abs(b.at - center) - Math.abs(a.at - center)), files = same.length, file = same.findIndex((l) => l.at === at);
      const list = Array.from({ length: n }, (_, i) => {
        const points = beside(line, at, cut(i), cut(i + 1));
        const deck = shape.pont && cut(i + 1) > shape.pont[0] && cut(i) < shape.pont[3] ? { level: 1 as const } : {};
        return add(dir > 0 ? points : points.reverse(), { speed, heavy, street: shape.id, beside: null, ...deck, ...(shape.kind === 'autoroute' ? { fast: true as const } : {}) });
      });
      if (dir < 0) list.reverse();
      list.forEach((l, i) => { if (list[i + 1]) l.next.push(list[i + 1].id); });
      const first = armAt.get(`${shape.id}:${dir > 0 ? 0 : 1}`), last = armAt.get(`${shape.id}:${dir > 0 ? 1 : 0}`), tail = list[list.length - 1];
      if (first) leaving.get(first)!.push({ lane: list[0], arm: first, file, files, off: Math.abs(at), width });
      else loose.push({ lane: list[0], end: 'debut', tied: !!(dir > 0 ? def.raccord?.debut : def.raccord?.fin) });
      if (last) {
        arriving.get(last)!.push({ lane: tail, arm: last, file, files, off: Math.abs(at), width });
        tail.stopAt = junctions.length + knots.findIndex((k) => k.arms.includes(last));
        tail.phase = last.def.phase ?? 0;
        if (last.def.yields) tail.yields = true;
      } else loose.push({ lane: tail, end: 'fin', tied: !!(dir > 0 ? def.raccord?.fin : def.raccord?.debut) });
      return { list, dir, file };
    });
    // Voie d'en face, et voie voisine de même sens, morceau par morceau.
    const [f, b] = [own.filter((o) => o.dir > 0), own.filter((o) => o.dir < 0)];
    if (f.length === 1 && b.length === 1 && shape.median?.kind !== 'plante' && shape.median?.kind !== 'glissiere') {
      f[0].list.forEach((l, i) => { const o = b[0].list[n - 1 - i]; l.opposite = o.id; o.opposite = l.id; });
    }
    for (const side of [f, b]) for (const o of side) {
      const near = side.find((p) => p.file === o.file + 1) ?? side.find((p) => p.file === o.file - 1);
      if (near) o.list.forEach((l, i) => { l.beside = near.list[i].id; });
    }
  }
  // Raccords : bout à bout, voie à voie. Le reste sort de la carte.
  for (const { lane, end, tied } of loose) {
    if (!tied) { if (end === 'debut') lane.entry = true; continue; }
    const p = end === 'debut' ? lane.points[0] : tipOf(lane);
    const mate = lanes.filter((o) => o !== lane && o.junction === null && gapOf(end === 'debut' ? tipOf(o) : o.points[0], p) < TOUCH)
      .sort((a, c) => gapOf(end === 'debut' ? tipOf(a) : a.points[0], p) - gapOf(end === 'debut' ? tipOf(c) : c.points[0], p))[0];
    if (!mate) throw new Error(`Rue mal écrite : ${lane.street}, voie sans suite à son raccord (${p.x.toFixed(1)} ; ${p.z.toFixed(1)})`);
    const [a, c] = end === 'debut' ? [mate, lane] : [lane, mate];
    if (!a.next.includes(c.id)) a.next.push(c.id);
    c.entry = false;
  }

  const laid: LaidJunction[] = [];
  const cycle = TRAFFIC.lights.green + TRAFFIC.lights.orange + TRAFFIC.lights.allRed;
  for (const k of knots) {
    const id = junctions.length, phases = k.def.control === 'feux' ? Math.max(2, ...k.arms.map((a) => (a.def.phase ?? 0) + 1)) : 2;
    const edge = [...k.outline, ...k.arms.flatMap((a) => [along(a, a.stop, a.R), along(a, a.stop, -a.L)])], xs = edge.map((p) => p.x), zs = edge.map((p) => p.z), x0 = Math.min(...xs), z0 = Math.min(...zs);
    junctions.push({ id, rect: { cx: x0, cz: z0, w: Math.max(...xs) - x0, d: Math.max(...zs) - z0 }, control: k.def.control, phases, offset: (id * 11) % (phases * cycle) });
    laid.push(laidJunction(k, id));
    // Deux carrefours à feux collés passent au vert ensemble dans leur rue commune : la file de l'un ne bouche pas l'autre.
    const now = junctions[id], late = (phase: number, n: number) => (phase ? n - phase : 0) * cycle;
    if (now.control === 'feux') for (const [o, before] of knots.slice(0, id).entries()) {
      if (junctions[o].control !== 'feux' || Math.hypot(before.center.x - k.center.x, before.center.z - k.center.z) > TOGETHER) continue;
      const mine = k.arms.find((a) => before.arms.some((b) => b.def.street === a.def.street)), its = mine && before.arms.find((b) => b.def.street === mine.def.street);
      if (mine && its) now.offset = (junctions[o].offset + late(its.def.phase ?? 0, junctions[o].phases) - late(mine.def.phase ?? 0, phases) + phases * cycle) % (phases * cycle);
    }
    const into = new Map<Arm, Lane[]>(k.arms.map((a) => [a, []])), rights: { turn: Lane; a: Seat; b: Seat }[] = [];
    for (const from of k.arms) {
      const others = k.arms.filter((a) => a !== from && leaving.get(a)!.length), inward = { x: -from.out.x, z: -from.out.z };
      const bend = (a: Arm) => Math.atan2(cross(inward, a.out), dot(inward, a.out));
      const ahead = others.filter((a) => Math.abs(bend(a)) < AHEAD).sort((a, b) => Math.abs(bend(a)) - Math.abs(bend(b)))[0];
      for (const a of arriving.get(from)!) {
        const pairs = others.flatMap((to) => leaving.get(to)!.map((b) => ({ b, turn: bend(to), straight: to === ahead })));
        const file = (b: Seat) => b.file === Math.min(a.file, b.files - 1), one = a.files === 1;
        let go = k.ring ? pairs.filter((p) => file(p.b)) : pairs.filter((p) => (p.straight ? file(p.b) : p.turn > 0 ? a.file === 0 : a.file === a.files - 1 || one));
        // On ne franchit pas la glissière d'une autoroute : on la quitte et on la prend par la droite, ou on file tout droit.
        if ([from, ...others].some((o) => o.road.shape.kind === 'autoroute')) go = pairs.filter((p) => file(p.b) && (p.straight || (p.turn > 0 && p.turn < 1.6 && a.file === 0)));
        if (!go.length) go = pairs.filter((p) => file(p.b));
        for (const { b, turn, straight } of go) {
          const path = k.ring ? ringPath(k, a, b, onRoad) : crossing(a, b, straight, turn, k, onRoad);
          const { speed, heavy } = a.lane, slow = Math.abs(turn) < 0.35 && !k.ring ? Math.min(speed, b.lane.speed) : k.ring ? RULES.ringSpeed : Math.abs(turn) < 0.9 ? RULES.rampSpeed : RULES.turnSpeed;
          const lane = add(path, { speed: slow, heavy: heavy && b.lane.heavy, junction: id, ...(a.lane.fast && b.lane.fast ? { fast: true as const } : {}) });
          lane.next.push(b.lane.id);
          a.lane.next.push(lane.id);
          into.get(b.arm)!.push(lane);
          if (!k.ring && turn > 0.4) rights.push({ turn: lane, a, b });
        }
      }
      if (arriving.get(from)!.some((s) => !s.lane.next.length)) throw new Error(`Rue mal écrite : ${from.road.shape.id} arrive au croisement ${k.def.id} sans pouvoir en repartir`);
    }
    for (const { turn, a, b } of rights) {
      if (!turn.heavy) continue;
      let best = { points: turn.points, out: overrun(turn, lanes[b.lane.id], a.lane, onRoad) };
      const from = tipOf(a.lane), to = b.lane.points[0], u = dirOut(a.lane), v = dirIn(b.lane);
      for (const [near, push] of PUSHES) {
        if (best.out <= 0) break;
        const points = swing(from, u, to, v, near, push);
        if (!points) break;
        const out = overrun({ ...turn, points }, lanes[b.lane.id], a.lane, onRoad);
        if (out < best.out && !kinked(points)) best = { points, out };
      }
      // Aucun tracé ne passe : les longs véhicules iront ailleurs, s'ils le peuvent.
      if (best.out > REFUSED && a.lane.next.some((id) => id !== turn.id && lanes[id].heavy)) { turn.heavy = false; continue; }
      if (best.points === turn.points) continue;
      const own = add(best.points, { speed: turn.speed, heavy: true, junction: id });
      own.next.push(...turn.next);
      wide.set(turn.id, own.id);
      into.get(b.arm)!.push(own);
    }
    for (const a of k.arms) {
      const s = a.road.passages[a.end];
      if (s === null) continue;
      const { curb } = a.road.shape, d = dirAt(a.road.line, s), at = pointOn(a.road.line, s, (curb[0] + curb[1]) / 2), w = curb[1] - curb[0];
      crosswalks.push({
        rect: { cx: at.x - w / 2, cz: at.z - WALK / 2, w, d: WALK }, angle: Math.atan2(d.x, d.z), phase: a.def.phase ?? 0,
        lanes: [...arriving.get(a)!.map(({ lane }) => ({ lane: lane.id, at: lane.length })), ...into.get(a)!.map((lane) => ({ lane: lane.id, at: lane.length - WALK }))],
      });
      passages.set(a, crosswalks.length - 1);
    }
  }
  layWalks(walk, roads, knots);
  passages.clear();
  // Portes de la ville : tout début de voie au bord. Les cours et les tunnels s'y ajoutent dans les données des quartiers.
  gates.length = 0;
  for (const l of lanes) if (l.entry) gates.push({ id: `bord:${l.id}`, kind: 'bord', lane: l.id, at: 0 } satisfies GateDef);
  return laid;
}
const passages = new Map<Arm, number>();

const dirOut = (l: Lane): Vec2 => unit(sub(l.points[l.points.length - 1], l.points[l.points.length - 2]));
const dirIn = (l: Lane): Vec2 => unit(sub(l.points[1], l.points[0]));
/** Sans points confondus, et avec un bout droit gardé avant une courbe. */
function tidy(points: Vec2[]): Vec2[] {
  const out = [points[0]];
  for (const p of points.slice(1)) {
    const q = out[out.length - 1], len = gapOf(p, q);
    if (len < 0.2) continue;
    if (len > 6) { const d = unit(sub(p, q)); out.push(plus(q, d, 2), plus(p, d, -2)); }
    out.push(p);
  }
  out[out.length - 1] = points[points.length - 1];
  return out;
}
const tipOf = (l: Lane) => l.points[l.points.length - 1];
function turnPath(a: Seat, b: Seat, straight: boolean, turn: number, k: Knot, p: Vec2, u: Vec2, q: Vec2, v: Vec2): Vec2[] {
  const x = meet(p, u, q, { x: -v.x, z: -v.z });
  if (x && x.s > 1 && x.t > 1 && !(straight && Math.abs(turn) < 0.12)) {
    const rim = k.rims.find((r) => r.to === a.arm && r.from === b.arm), most = turn > 0 && rim ? Math.max(5, rim.radius + a.width / 2 + PAST_KERB) : LEFT;
    return smooth([[p.x, p.z], [x.at.x, x.at.z, straight ? 60 : most], [q.x, q.z]]).points;
  }
  return gapOf(p, q) < 0.5 ? [p, q] : ease(p, u, q, v, 0.38, Math.max(6, Math.ceil(gapOf(p, q) / 2)));
}
/** Combien de fois une voiture qui suit ce tracé sort de la chaussée, d'un côté ou de l'autre. */
function spill(points: readonly Vec2[], onRoad: (p: Vec2) => boolean): number {
  const path = lineOf(tidy([...points]));
  let out = 0;
  for (let s = 0.5; s < path.length; s += 0.5) { const p = pointOn(path, s), n = right(dirAt(path, s)); for (const w of [-1.1, 0, 1.1]) if (!onRoad(plus(p, n, w))) out++; }
  return out;
}
/**
 * Entrées possibles dans un croisement : au bout de la voie, ou plus près du centre en suivant d'abord la courbe de la rue. `sign` : -1 pour
 * une voie qui arrive, 1 pour une voie qui part. `p` : où l'on quitte la courbe, `d` : direction vers l'extérieur.
 */
function approaches(seat: Seat, sign: 1 | -1, center: Vec2): { lead: Vec2[]; p: Vec2; d: Vec2 }[] {
  const { arm, lane } = seat, tip = sign < 0 ? tipOf(lane) : lane.points[0], own = sign < 0 ? dirOut(lane) : dirIn(lane);
  const list = [{ lead: [] as Vec2[], p: tip, d: { x: own.x * sign, z: own.z * sign } }], off = seat.off * sign;
  if (gapOf(along(arm, 0), center) > 1 || gapOf(along(arm, arm.stop, off), tip) > 1) return list;
  const lead: Vec2[] = [];
  for (let t = arm.stop - 2; t > 1; t -= 2) {
    const p = along(arm, t, off);
    lead.push(p);
    list.push({ lead: [...lead], p, d: unit(sub(along(arm, t + 0.5), along(arm, t - 0.5))) });
  }
  return list;
}
/** Sans les petits retours en arrière que laisse une courbe serrée décalée : une voie ne revient jamais sur ses pas. */
function unhook(points: Vec2[]): Vec2[] {
  const out = [...points];
  for (let i = 1; i < out.length - 1; ) if (dot(sub(out[i], out[i - 1]), sub(out[i + 1], out[i])) < 0) { out.splice(i, 1); i = Math.max(1, i - 1); } else i++;
  return out;
}
/** Ce que coûte un angle vif, en débordements. */
const SHARP = 1000;
/** Un angle vif dans un tracé : la voiture y pivoterait sur place. */
const angular = (points: readonly Vec2[]) => points.some((p, i) => i > 0 && i < points.length - 1 && dot(unit(sub(p, points[i - 1])), unit(sub(points[i + 1], p))) < 0.86);
/** Le virage tout simple s'il tient sur la chaussée ; sinon celui qui en sort le moins, après avoir suivi la courbe des deux rues. */
function crossing(a: Seat, b: Seat, straight: boolean, turn: number, k: Knot, onRoad: (p: Vec2) => boolean): Vec2[] {
  const from = approaches(a, -1, k.center), to = approaches(b, 1, k.center);
  let best: Vec2[] | null = null, least = Infinity;
  for (let n = 0; n < from.length + to.length - 1; n++) for (let i = Math.max(0, n - to.length + 1); i <= Math.min(n, from.length - 1); i++) {
    const f = from[i], g = to[n - i], middle = turnPath(a, b, straight, turn, k, f.p, { x: -f.d.x, z: -f.d.z }, g.p, g.d);
    const points = n ? tidy([tipOf(a.lane), ...f.lead, ...middle, ...[...g.lead].reverse(), b.lane.points[0]]) : middle, out = spill(points, onRoad) + (angular(points) ? SHARP : 0);
    if (out < least && (!n || !kinked(points))) { best = points; least = out; }
    if (!least) return best!;
  }
  return best!;
}
/** Autour d'un rond-point : à droite vers l'anneau, le tour, à droite pour en sortir. */
function ringPath(k: Knot, a: Seat, b: Seat, onRoad: (p: Vec2) => boolean): Vec2[] {
  const R = (k.ring + k.island) / 2, r = RULES.roundabout.join;
  const side = (seat: Seat, sign: 1 | -1) => {
    // Le point d'après sur l'anneau : l'arc doit y entrer, ou en sortir, dans le sens de la marche.
    const around = (p: Vec2) => { const g = Math.atan2(p.z - k.center.z, p.x - k.center.x) - sign * 0.15; return { x: k.center.x + Math.cos(g) * R, z: k.center.z + Math.sin(g) * R }; };
    let best: { arc: Vec2[]; touch: Vec2; lead: Vec2[] } | null = null, least = Infinity;
    for (const { p: point, d, lead } of approaches(seat, -sign as 1 | -1, k.center)) {
      const away = dot(sub(point, k.center), right(d)), square = (R + r) ** 2 - (Math.abs(away) + r) ** 2;
      if (best && square < 1) continue;
      const t = Math.sqrt(Math.max(1, square)), o = plus(plus(k.center, d, t), right(d), away + -sign * r);
      const touch = plus(k.center, unit(sub(o, k.center)), R), start = plus(o, right(d), sign * r), u = unit(sub(start, o)), v = unit(sub(touch, o)), h = Math.acos(Math.max(-1, Math.min(1, dot(u, v)))) / 2;
      if (best && dot(sub(start, point), d) > 0.2) continue;
      const apex = plus(o, unit(plus(u, v)), r / Math.cos(h)), arc = fillet(apex, unit(sub(start, apex)), unit(sub(touch, apex)), gapOf(apex, start)), way = tidy([...lead, point, ...arc]), out = spill(way, onRoad) + (angular([plus(way[0], d, 3), ...way]) || angular([...arc.slice(-2), around(arc[arc.length - 1])]) ? SHARP : 0);
      if (out < least) { best = { arc, touch, lead }; least = out; }
      if (!least) break;
    }
    return best!;
  };
  const p = tipOf(a.lane), q = b.lane.points[0], i = side(a, 1), j = side(b, -1), angle = (c: Vec2) => Math.atan2(c.z - k.center.z, c.x - k.center.x), full = 2 * Math.PI;
  const round = (((angle(i.touch) - angle(j.touch)) % full) + full) % full;
  // La sortie est juste à droite de l'entrée : on tourne au coin, sans aller jusqu'à l'anneau.
  if (round > full * 0.93) return crossing(a, b, false, 1, k, onRoad);
  const n = Math.max(1, Math.ceil((R * round) / 2)), first = angle(i.touch);
  const ring = Array.from({ length: n - 1 }, (_, m) => { const g = first - (round * (m + 1)) / n; return { x: k.center.x + Math.cos(g) * R, z: k.center.z + Math.sin(g) * R }; });
  return tidy([p, ...i.lead, ...i.arc, ...ring, ...[...j.arc].reverse(), ...[...j.lead].reverse(), q]);
}
/** Virage à droite d'un bus : il avance dans le croisement, se déporte, puis se rabat. */
function swing(a: Vec2, u: Vec2, b: Vec2, v: Vec2, near: number, push: number): Vec2[] | null {
  const x = meet(a, u, b, { x: -v.x, z: -v.z });
  if (!x || x.s < 1 || x.t < 1) return null;
  const s = Math.min(x.s, near), t = Math.min(x.t, near), p = plus(x.at, u, -s), q = plus(x.at, v, t), c = plus(x.at, u, push), d = plus(q, v, -2);
  const out = Array.from({ length: 17 }, (_, i) => {
    const f = i / 16, o = 1 - f, w = [o * o * o, 3 * o * o * f, 3 * o * f * f, f * f * f];
    return { x: w[0] * p.x + w[1] * c.x + w[2] * d.x + w[3] * q.x, z: w[0] * p.z + w[1] * c.z + w[2] * d.z + w[3] * q.z };
  });
  return tidy([a, ...out, b]);
}
/** Un tracé qui se retourne sur lui-même : aucun volant ne le suit. */
function kinked(points: readonly Vec2[]): boolean {
  for (let i = 1; i < points.length - 1; i++) {
    const a = unit(sub(points[i], points[i - 1])), b = unit(sub(points[i + 1], points[i])), len = (gapOf(points[i], points[i - 1]) + gapOf(points[i + 1], points[i])) / 2;
    if (Math.abs(Math.atan2(cross(a, b), dot(a, b))) > TIGHTEST * Math.max(1, len)) return true;
  }
  return false;
}
/** Combien un bus qui prend ce virage déborde de la chaussée. L'arrière suit l'avant comme dans `flow.advance`. */
export function overrun(turn: Pick<Lane, 'points'>, after: Lane, before: Lane, onRoad: (p: Vec2) => boolean): number {
  const [w, , l] = ASSETS[LONGEST].size, base = l * 0.8, back = base - l / 2;
  const path = lineOf(tidy([...before.points.slice(-3), ...turn.points.slice(1), ...after.points.slice(1, 8)])), h0 = dirAt(path, 0);
  let heading = Math.atan2(h0.x, h0.z), pos = plus(path.points[0], h0, -l / 2), out = 0;
  for (let s = 0; s <= path.length; s += 0.5) {
    const f = pointOn(path, s), rx = pos.x - Math.sin(heading) * back, rz = pos.z - Math.cos(heading) * back;
    heading = Math.atan2(f.x - rx, f.z - rz);
    const d = { x: Math.sin(heading), z: Math.cos(heading) }, n = right(d);
    pos = plus(f, d, -l / 2);
    if (s < 6) continue;
    for (const i of [-0.46, -0.25, 0, 0.25, 0.46]) for (const j of [-1, 1]) if (!onRoad(plus(plus(pos, d, i * l), n, j * (w / 2 - 0.15)))) out++;
  }
  return out;
}

/** Trottoirs et accotements en lignes, coins et passages compris, à la suite de ceux de la vieille ville. */
function layWalks({ nodes, links }: WalkGraph, roads: readonly Road[], knots: readonly Knot[]): void {
  const node = (p: Vec2): number => { links.push([]); return nodes.push({ x: p.x, z: p.z }) - 1; };
  const link = (a: number, b: number, passage?: number) => {
    const cost = gapOf(nodes[a], nodes[b]);
    if (cost < 0.05) return;
    links[a].push({ to: b, cost, ...(passage === undefined ? {} : { passage }) });
    links[b].push({ to: a, cost, ...(passage === undefined ? {} : { passage }) });
  };
  const chain = (points: Vec2[], first?: number, last?: number) => {
    let at = first ?? node(points[0]);
    points.slice(1).forEach((p, i) => {
      const to = i === points.length - 2 && last !== undefined ? last : node(p);
      link(at, to);
      at = to;
    });
    return at;
  };
  /** Nœud du piéton à chaque bout de rue, côté gauche puis droit. */
  const tips = new Map<string, number>();
  for (const { shape, line, foot, passages: walks } of roads) for (const k of [0, 1] as const) {
    const off = foot[k];
    if (off === null) continue;
    const from = walks[0] ?? shape.mouth[0], to = walks[1] ?? shape.mouth[1], all = beside(line, shape.curb[k] + (k ? off : -off), from, to), few = [all[0]];
    for (const p of all.slice(1, -1)) if (gapOf(p, few[few.length - 1]) > 6 && gapOf(p, all[all.length - 1]) > 3) few.push(p);
    few.push(all[all.length - 1]);
    const start = node(few[0]);
    tips.set(`${shape.id}:0:${k}`, start);
    tips.set(`${shape.id}:1:${k}`, chain(few, start));
  }
  for (const { arms, rims } of knots) {
    /** Côté de la rue vu depuis le croisement : 1 à sa droite. */
    const tip = (a: Arm, side: 0 | 1) => tips.get(`${a.road.shape.id}:${a.end}:${a.end ? 1 - side : side}`);
    rims.forEach((first, i) => {
      const a = tip(first.from, 1);
      if (a === undefined) return;
      // Personne ne marche sur une bretelle : le trottoir passe devant elle et reprend de l'autre côté.
      const path: Vec2[] = [];
      let last = first;
      for (let n = 0; n < rims.length; n++) {
        last = rims[(i + n) % rims.length];
        const line = behind(last.kerb, last.from.footR ?? 1, last.to.footL ?? 1), half = Math.ceil(line.length / 2);
        path.push(...line.slice(last.from.footR === null ? half : 0, last.to.footL === null ? half : undefined));
        if (last.to.footL !== null) break;
      }
      const b = tip(last.to, 0);
      if (b === undefined || a === b) return;
      const few = path.filter((_, k) => k % 2 === 0 || path.length < 6);
      // Le passage est avant la bouche : le bord y revient d'abord.
      chain([nodes[a], ...few.filter((q) => gapOf(q, nodes[a]) > 1.5 && gapOf(q, nodes[b]) > 1.5), nodes[b]], a, b);
    });
    for (const a of arms) {
      const at = passages.get(a), l = tip(a, 0), r = tip(a, 1);
      if (at !== undefined && l !== undefined && r !== undefined) link(l, r, at);
    }
  }
  // L'intérieur d'une boucle de campagne n'a pas de passage peint : on y traverse au croisement, sinon personne n'en sortirait.
  const group = new Int32Array(nodes.length).fill(-1), fill = (start: number, id: number) => { const todo = [start]; group[start] = id; while (todo.length) for (const { to } of links[todo.pop()!]) if (group[to] !== id) { group[to] = id; todo.push(to); } };
  let ids = 0;
  for (let i = 0; i < nodes.length; i++) if (group[i] < 0) fill(i, ids++);
  for (const { arms } of knots) for (const a of arms) {
    const l = tips.get(`${a.road.shape.id}:${a.end}:0`), r = tips.get(`${a.road.shape.id}:${a.end}:1`);
    if (l !== undefined && r !== undefined && group[l] !== group[r]) { link(l, r); fill(r, group[l]); }
  }
}
