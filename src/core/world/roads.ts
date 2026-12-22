/**
 * Voies, croisements, passages piétons, dalles, feux et trottoirs, tous tirés des bandes de `plan.ts`.
 * Propriétaire : dev-monde. Rien n'est posé à la main : changer une bande suffit.
 */
import { TRAFFIC } from '../../data';
import type { AssetId, CellRect, Crosswalk, Junction, Lane, QuarterTurn, RoadNetwork, Vec2 } from '../types';
import { BANLIEUE_LANES_END, CITY_SIZE, CLOSED_ROADS, LANE_SPEED, LIGHTS, MID_CROSSINGS, ROADS, type RoadPlan } from './plan';

const SIDEWALK = 3;
type Side = 'n' | 's' | 'w' | 'e';
const SIDES: readonly Side[] = ['n', 's', 'w', 'e'];

/** Rencontre d'une bande nord-sud et d'une ou deux bandes est-ouest (Conteneurs et Docks se font face). */
interface Crossing {
  rect: CellRect;
  z: RoadPlan;
  xs: RoadPlan[];
  /** Route qui part de chaque côté. */
  arms: Partial<Record<Side, RoadPlan>>;
  /** Décor de la V1 : déjà dallé. */
  old: boolean;
}

const start = (r: RoadPlan) => (r.axis === 'x' ? r.band.cx : r.band.cz);
/** Bout des voies : les rues de la Banlieue s'arrêtent à l'avenue ouest. */
const end = (r: RoadPlan) => (r.kind === 'rue_v1' ? BANLIEUE_LANES_END + ROADS[0].band.w
  : r.axis === 'x' ? r.band.cx + r.band.w : r.band.cz + r.band.d);
/** Largeur de chaussée. */
const roadway = (r: RoadPlan) => (r.axis === 'x' ? r.band.d : r.band.w) - 2 * SIDEWALK;
const closed = (r: RoadPlan) => CLOSED_ROADS.includes(r.id);

const X_ROADS = ROADS.filter((r) => r.axis === 'x');
const Z_ROADS = ROADS.filter((r) => r.axis === 'z');

const CROSSINGS: Crossing[] = [];
for (const z of Z_ROADS) {
  const x0 = z.band.cx, x1 = x0 + z.band.w;
  for (const x of X_ROADS) {
    if (start(x) > x1 || end(x) < x0) continue;
    const known = CROSSINGS.find((c) => c.z === z && c.rect.cz === x.band.cz);
    const c: Crossing = known ?? {
      rect: { cx: x0, cz: x.band.cz, w: z.band.w, d: x.band.d }, z, xs: [], arms: {}, old: x.kind === 'rue_v1',
    };
    if (!known) {
      CROSSINGS.push(c);
      if (c.rect.cz > start(z)) c.arms.n = z;
      if (c.rect.cz + c.rect.d < end(z)) c.arms.s = z;
    }
    c.xs.push(x);
    if (start(x) < x0) c.arms.w = x;
    if (end(x) > x1) c.arms.e = x;
  }
}

/** Passage piéton de ce côté du croisement. */
function crossingWalk(c: Crossing, side: Side): CellRect {
  const { cx, cz, w, d } = c.rect;
  switch (side) {
    case 'n': return { cx: cx + SIDEWALK, cz, w: w - 2 * SIDEWALK, d: SIDEWALK };
    case 's': return { cx: cx + SIDEWALK, cz: cz + d - SIDEWALK, w: w - 2 * SIDEWALK, d: SIDEWALK };
    case 'w': return { cx, cz: cz + SIDEWALK, w: SIDEWALK, d: d - 2 * SIDEWALK };
    case 'e': return { cx: cx + w - SIDEWALK, cz: cz + SIDEWALK, w: SIDEWALK, d: d - 2 * SIDEWALK };
  }
}

/** Morceaux d'une route entre les croisements donnés, du plus petit au plus grand. */
function stretches(r: RoadPlan, crossings: readonly Crossing[]): { from: number; to: number; before: Crossing | null; after: Crossing | null }[] {
  const along = crossings.filter((c) => c.z === r || c.xs.includes(r))
    .map((c) => (r.axis === 'x' ? { c, a: c.rect.cx, b: c.rect.cx + c.rect.w } : { c, a: c.rect.cz, b: c.rect.cz + c.rect.d }))
    .sort((p, q) => p.a - q.a);
  const list = [];
  let from = start(r);
  let before: Crossing | null = null;
  for (const { c, a, b } of along) {
    if (a > from) list.push({ from, to: a, before, after: c });
    from = b;
    before = c;
  }
  if (end(r) > from) list.push({ from, to: end(r), before, after: null });
  return list;
}

// ---------------------------------------------------------------------------
// Voies
// ---------------------------------------------------------------------------

function lengthOf(points: readonly Vec2[]): number {
  let n = 0;
  for (let i = 1; i < points.length; i++) n += Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z);
  return n;
}

/** Arc en 5 points d'un bout de voie à l'autre ; le coin est le point où les deux axes se coupent. */
function arc(a: Vec2, b: Vec2, fromX: boolean): Vec2[] {
  const k = fromX ? { x: b.x, z: a.z } : { x: a.x, z: b.z };
  return [0, 0.25, 0.5, 0.75, 1].map((t) => {
    const u = 1 - t;
    return { x: u * u * a.x + 2 * u * t * k.x + t * t * b.x, z: u * u * a.z + 2 * u * t * k.z + t * t * b.z };
  });
}

export function buildRoads(): RoadNetwork {
  const lanes: Lane[] = [];
  /** Une rue fermée ne fait pas un croisement : l'avenue passe tout droit. */
  const real = CROSSINGS.filter((c) => !c.xs.every(closed));
  const cycle = 2 * (TRAFFIC.lights.green + TRAFFIC.lights.orange + TRAFFIC.lights.allRed);
  const junctions: Junction[] = real.map((c, id) => ({
    id, rect: { ...c.rect },
    control: LIGHTS.some(([x, z]) => z === c.z.id && c.xs.some((r) => r.id === x)) ? 'feux' : 'priorite',
    offset: (id * 11) % cycle,
  }));
  const add = (lane: Omit<Lane, 'id' | 'length' | 'next'>): Lane => {
    const full: Lane = { ...lane, id: lanes.length, length: lengthOf(lane.points), next: [] };
    lanes.push(full);
    return full;
  };

  const arriving: Lane[][] = real.map(() => []);
  const leaving: Lane[][] = real.map(() => []);
  const axisOf = new Map<Lane, 'x' | 'z'>();
  for (const r of ROADS) {
    if (closed(r)) continue;
    for (const s of stretches(r, real)) {
      const pair = r.lanes.map(({ at, dir }) => {
        const side = (r.axis === 'x' ? r.band.cz : r.band.cx) + at;
        const point = (v: number): Vec2 => (r.axis === 'x' ? { x: v, z: side } : { x: side, z: v });
        const [origin, target] = dir > 0 ? [s.before, s.after] : [s.after, s.before];
        const lane = add({
          points: dir > 0 ? [point(s.from), point(s.to)] : [point(s.to), point(s.from)],
          speed: LANE_SPEED[r.kind], heavy: r.heavy, opposite: null, junction: null,
          stopAt: target ? real.indexOf(target) : null, entry: !origin,
        });
        axisOf.set(lane, r.axis);
        if (target) arriving[real.indexOf(target)].push(lane);
        if (origin) leaving[real.indexOf(origin)].push(lane);
        return lane;
      });
      pair[0].opposite = pair[1].id;
      pair[1].opposite = pair[0].id;
    }
  }
  real.forEach((_, j) => {
    for (const from of arriving[j]) {
      for (const to of leaving[j]) {
        if (from.opposite === to.id) continue;
        const a = from.points[from.points.length - 1], b = to.points[0];
        const straight = axisOf.get(from) === axisOf.get(to);
        const turn = add({
          points: straight ? [{ ...a }, { ...b }] : arc(a, b, axisOf.get(from) === 'x'),
          speed: straight ? Math.min(from.speed, to.speed) : LANE_SPEED.virage, heavy: from.heavy && to.heavy,
          opposite: null, junction: j, stopAt: null, entry: false,
        });
        turn.next.push(to.id);
        from.next.push(turn.id);
      }
    }
  });

  const walks = [
    ...CROSSINGS.flatMap((c) => SIDES.filter((s) => c.arms[s]).map((s) => crossingWalk(c, s))),
    ...MID_CROSSINGS.map(midWalk),
  ];
  const crosswalks: Crosswalk[] = [];
  for (const rect of walks) {
    const crossed = lanes.flatMap((lane) => {
      const at = reaches(lane, rect);
      return at === null ? [] : [{ lane: lane.id, at }];
    });
    if (crossed.length) crosswalks.push({ rect, lanes: crossed });
  }
  return { lanes, junctions, crosswalks };
}

function midWalk({ road, cx }: { road: string; cx: number }): CellRect {
  const r = ROADS.find((p) => p.id === road)!;
  return { cx, cz: r.band.cz + SIDEWALK, w: SIDEWALK, d: roadway(r) };
}

/**
 * Distance où la voie atteint le passage. Une voie qui part du passage n'y figure pas : c'est la voie d'avant, qui
 * s'arrête à son bord, qui attend.
 */
function reaches(lane: Lane, r: CellRect): number | null {
  let done = 0;
  for (let i = 1; i < lane.points.length; i++) {
    const a = lane.points[i - 1], b = lane.points[i];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const steps = Math.ceil(len * 4);
    for (let k = 0; k <= steps; k++) {
      const x = a.x + ((b.x - a.x) * k) / steps, z = a.z + ((b.z - a.z) * k) / steps;
      if (x < r.cx || z < r.cz || x > r.cx + r.w || z > r.cz + r.d) continue;
      const at = done + (len * k) / steps;
      return at > 0 ? at : null;
    }
    done += len;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Dalles
// ---------------------------------------------------------------------------

type Put = (asset: AssetId, cx: number, cz: number, rot: QuarterTurn) => void;

/** Remplit de `from` à `to` avec des morceaux de 4 m, puis un de 2 m. */
function run(put: Put, axis: 'x' | 'z', from: number, to: number, side: number, long: AssetId, short: AssetId, rot: QuarterTurn): void {
  for (let v = from; v < to;) {
    const step = to - v >= 4 ? 4 : 2;
    const asset = step === 4 ? long : short;
    if (axis === 'x') put(asset, v, side, rot); else put(asset, side, v, rot);
    v += step;
  }
}

/** Routes et trottoirs hors de la Banlieue, qui garde ses dalles. */
export function layRoads(put: Put): void {
  const isQuay = (r: RoadPlan) => r.id === 'quai_brumes';
  for (const r of ROADS) {
    if (r.kind === 'rue_v1') continue;
    const wide = r.kind === 'avenue';
    const [long, short]: [AssetId, AssetId] = wide ? ['avenue_droite', 'avenue_bout'] : ['route_droite', 'route_bout'];
    const near = r.axis === 'x' ? r.band.cz : r.band.cx;
    const rot = (r.axis === 'x' ? 0 : 1) as QuarterTurn;
    for (const s of stretches(r, CROSSINGS)) {
      if (r.id === 'avenue_ouest' && s.from < 90) continue;
      let from = s.from;
      for (const m of MID_CROSSINGS) {
        if (m.road !== r.id || m.cx < s.from || m.cx >= s.to) continue;
        run(put, r.axis, from, m.cx, near + SIDEWALK, long, short, rot);
        put(wide ? 'avenue_passage' : 'route_passage', m.cx, near + SIDEWALK, 0);
        from = m.cx + SIDEWALK;
      }
      run(put, r.axis, from, s.to, near + SIDEWALK, long, short, rot);
      run(put, r.axis, s.from, s.to, near, 'trottoir', 'trottoir_bout', rot);
      if (!isQuay(r)) run(put, r.axis, s.from, s.to, near + SIDEWALK + roadway(r), 'trottoir', 'trottoir_bout', (rot + 2) as QuarterTurn);
    }
    // Bord du quai, d'une traite : 2 m de dalle ; le premier rang du trottoir reste en béton nu.
    if (isQuay(r)) run(put, 'x', start(r), end(r), r.band.cz + r.band.d - 2, 'quai', 'quai', 0);
  }
  for (const c of CROSSINGS) {
    if (c.old) continue;
    const { cx, cz, w, d } = c.rect;
    const x = c.xs[0];
    const wideX = roadway(x) === 12, wideZ = roadway(c.z) === 12;
    put(wideX && wideZ ? 'croisement_avenue' : wideX || wideZ ? 'croisement_mixte' : 'route_croisement',
      cx + SIDEWALK, cz + SIDEWALK, wideX && !wideZ ? 1 : 0);
    for (const side of SIDES) {
      const arm = c.arms[side];
      if (arm) {
        const walk = crossingWalk(c, side);
        put(roadway(arm) === 12 ? 'avenue_passage' : 'route_passage', walk.cx, walk.cz, side === 'n' || side === 's' ? 1 : 0);
      } else if (side === 's' && isQuay(x)) continue;
      else if (side === 'n' || side === 's') {
        run(put, 'x', cx, cx + w, side === 'n' ? cz : cz + d - SIDEWALK, 'trottoir', 'trottoir_bout', side === 'n' ? 0 : 2);
      } else run(put, 'z', cz, cz + d, side === 'w' ? cx : cx + w - SIDEWALK, 'trottoir', 'trottoir_bout', side === 'w' ? 1 : 3);
    }
    const { n, s, w: west, e } = c.arms;
    const far = cx + w - SIDEWALK, low = cz + d - SIDEWALK;
    if (n && west) put('trottoir_coin', cx, cz, 0);
    if (n && e) put('trottoir_coin', far, cz, 3);
    if (s && e) put('trottoir_coin', far, low, 2);
    if (s && west) put('trottoir_coin', cx, low, 1);
  }
}

/**
 * Un mât par arrivée de voie. Le bras part toujours à droite des lampes : le mât est donc à gauche du conducteur,
 * au coin du croisement le plus proche de lui. `rot` 0 ou 2 : voie est-ouest ; 1 ou 3 : voie nord-sud.
 */
export function layLights(put: Put): void {
  for (const c of CROSSINGS) {
    if (!LIGHTS.some(([x, z]) => z === c.z.id && c.xs.some((r) => r.id === x))) continue;
    const { cx, cz, w, d } = c.rect;
    const near = SIDEWALK - 1;
    if (c.arms.w) put('feu_tricolore', cx + near, cz + near, 0);
    if (c.arms.s) put('feu_tricolore', cx + near, cz + d - SIDEWALK, 1);
    if (c.arms.e) put('feu_tricolore', cx + w - SIDEWALK, cz + d - SIDEWALK, 2);
    if (c.arms.n) put('feu_tricolore', cx + w - SIDEWALK, cz + near, 3);
  }
}

/** Mâts d'éclairage au bord de la chaussée, en quinconce. `at` : première case essayée ; `place` décale si elle est prise. */
export function layLamps(place: (asset: AssetId, cx: number, cz: number, rot: QuarterTurn, axis: 'x' | 'z') => void): void {
  for (const r of ROADS) {
    if (r.kind === 'rue_v1') continue;
    const near = (r.axis === 'x' ? r.band.cz : r.band.cx) + SIDEWALK - 1;
    const far = near + roadway(r) + 1;
    for (const s of stretches(r, CROSSINGS)) {
      for (let v = s.from + 4, i = 0; v < s.to - 2; v += i % 2 ? 9 : 7, i++) {
        const side = i % 2 ? far : near;
        const [cx, cz] = r.axis === 'x' ? [v, side] : [side, v];
        if (cx < 94 && cz < 90) continue;
        const rot = ((r.axis === 'x' ? 0 : 1) + (i % 2 ? 2 : 0)) as QuarterTurn;
        const port = cz >= 108;
        // Un projecteur du Port éclaire deux fois plus loin qu'un lampadaire.
        if (port && i % 4 > 1) continue;
        place(port ? 'projecteur' : 'lampadaire', cx, cz, rot, r.axis);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Trottoirs, pour les longs trajets à pied
// ---------------------------------------------------------------------------

export interface WalkGraph { nodes: Vec2[]; links: { to: number; cost: number }[][] }

/** Un point au milieu du trottoir à chaque coin de rue et à chaque bout de rue, relié aux suivants des mêmes trottoirs. */
export function buildWalkGraph(): WalkGraph {
  const nodes: Vec2[] = [];
  const links: WalkGraph['links'] = [];
  const middle = (from: number, size: number) => [from + 1.5, from + size - 1.5];
  const node = (x: number, z: number): number => {
    const known = nodes.findIndex((n) => n.x === x && n.z === z);
    if (known >= 0) return known;
    links.push([]);
    return nodes.push({ x, z }) - 1;
  };
  const chain = (ids: number[]) => {
    for (let i = 1; i < ids.length; i++) {
      const a = ids[i - 1], b = ids[i];
      const cost = Math.hypot(nodes[a].x - nodes[b].x, nodes[a].z - nodes[b].z);
      links[a].push({ to: b, cost });
      links[b].push({ to: a, cost });
    }
  };
  const meets = (x: RoadPlan, z: RoadPlan) => z.band.cx <= x.band.cx + x.band.w && z.band.cx + z.band.w >= x.band.cx;
  for (const r of X_ROADS) {
    const xs = Z_ROADS.filter((z) => meets(r, z)).flatMap((z) => middle(z.band.cx, z.band.w));
    if (r.band.cx === 0) xs.push(1.5);
    if (r.band.cx + r.band.w === CITY_SIZE.width) xs.push(CITY_SIZE.width - 1.5);
    xs.sort((a, b) => a - b);
    for (const z of middle(r.band.cz, r.band.d)) chain(xs.map((x) => node(x, z)));
  }
  for (const r of Z_ROADS) {
    const zs = [1.5, ...X_ROADS.filter((x) => meets(x, r)).flatMap((x) => middle(x.band.cz, x.band.d))];
    const sorted = [...new Set(zs)].sort((a, b) => a - b);
    for (const x of middle(r.band.cx, r.band.w)) chain(sorted.map((z) => node(x, z)));
  }
  return { nodes, links };
}
