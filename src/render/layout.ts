/** Forme des rues, telle que la carte la donne (`ROAD_SHAPES`, `ROAD_CORNERS`, voies) : aucune largeur n'est écrite ici. */
import { rectCenter } from '../core/query';
import type { MapDef, Vec2 } from '../core/types';
import { ASSETS } from '../data';
import { ROAD_CORNERS, ROAD_SHAPES } from '../core/world';
import { MARGIN } from './shared';
import { TRACK_SHAPES } from '../core/traffic/piste';
import type { StreetPlan, StreetShape } from './streets';

/** Ouverture la plus petite d'un coin que la carte ne décrit pas : un bout de rue. */
const TIGHT = 2;

export function streetPlan(map: MapDef): StreetPlan {
  const streets = ROAD_SHAPES.map((r): StreetShape => {
    const { cx, cz, w, d } = r.band, alongX = r.axis === 'x', mid = (alongX ? d : w) / 2, base = (alongX ? cz : cx) + mid;
    // La carte compte depuis le bord nord ou ouest. À droite de celui qui va vers +x : le sud ; vers +z : l'ouest.
    const off = (v: number) => (alongX ? v - mid : mid - v);
    const pair = (a: number, b: number): [number, number] => [Math.min(off(a), off(b)), Math.max(off(a), off(b))];
    const at = (v: number): Vec2 => (alongX ? { x: v, z: base } : { x: base, z: v });
    const start = alongX ? cx : cz, end = start + (alongX ? w : d), size = alongX ? map.width : map.depth;
    // Une rue qui touche le bord continue dehors ; `s` compte depuis ce premier point.
    const first = start <= 0 ? -MARGIN : start, last = end >= size ? size + MARGIN : end;
    const reach = (a: number, b: number): [number, number] => [(a <= 0 ? first : a) - first, (b >= size ? last : b) - first];
    const spans = new Map<string, [number, number]>();
    for (const l of map.roads.lanes) {
      const p = l.points[0], q = l.points[l.points.length - 1], a = alongX ? p.x : p.z, b = alongX ? q.x : q.z, side = alongX ? p.z : p.x;
      if (l.junction !== null || Math.abs(side - (alongX ? q.z : q.x)) > 0.1 || Math.min(a, b) < start - 1 || Math.max(a, b) > end + 1) continue;
      if (!r.lanes.some((o) => Math.abs((alongX ? cz : cx) + o.at - side) < 0.1)) continue;
      spans.set(`${Math.min(a, b)}:${Math.max(a, b)}`, reach(Math.min(a, b), Math.max(a, b)));
    }
    const walk: [number, number] = alongX ? [r.walk[0], r.walk[1]] : [r.walk[1], r.walk[0]];
    const quay = map.water.some((b) => alongX && Math.abs(b.cz - cz - d) < 0.1 && b.cx < cx + w && b.cx + b.w > cx);
    return {
      id: r.id, path: [at(first), at(last)], curb: pair(...r.roadway), walk, bare: [false, quay], spans: [...spans.values()],
      lanes: r.lanes.map((l) => ({ at: off(l.at), width: l.width, dir: l.dir })), parking: [],
      median: r.median ? { edges: pair(r.median.from, r.median.to), parts: r.median.parts.map(([a, b]) => reach(a, b)) } : null,
      turn: r.turn ? pair(...r.turn) : null,
    };
  });
  if (import.meta.env.DEV) streets.push(...trackStreets());
  return {
    asphalt: (p) => map.ground[Math.floor(p.z) * map.width + Math.floor(p.x)] === 'route',
    bays: baysOf(map), works: worksOf(map), crossings: crossingsOf(map), streets, lanes: map.roads.lanes, crosswalks: map.roads.crosswalks,
    lights: new Set(map.roads.junctions.filter((j) => j.control === 'feux').map((j) => j.id)),
    radius: (apex) => ROAD_CORNERS.find((c) => Math.hypot(c.at.x - apex.x, c.at.z - apex.z) < 0.5)?.r ?? TIGHT,
  };
}

/** Rues de la piste d'essai : aucune tant qu'elle n'est pas posée. */
const trackStreets = (): StreetShape[] => TRACK_SHAPES.map((t) => {
  const length = t.path.reduce((n, p, i) => (i ? n + Math.hypot(p.x - t.path[i - 1].x, p.z - t.path[i - 1].z) : 0), 0);
  return { ...t, median: null, spans: [[6, length - 6]] };
});

/** Une place par voiture posée hors de la chaussée, et son accès : le trottoir le plus proche, sans mur entre les deux. */
function baysOf(map: MapDef): StreetPlan['bays'] {
  const ground = (p: Vec2) => {
    const i = Math.floor(p.z) * map.width + Math.floor(p.x);
    return p.x < 0 || p.z < 0 || p.x >= map.width || p.z >= map.depth || map.cells[i] === 'mur' ? null : map.ground[i];
  };
  return map.objects.flatMap((o) => {
    if (ASSETS[o.asset].category !== 'vehicule') return [];
    const at = rectCenter(o.rect), kind = ground(at), d = [{ x: 0, z: 1 }, { x: 1, z: 0 }, { x: 0, z: -1 }, { x: -1, z: 0 }][o.rot];
    if (kind !== 'cour' && kind !== 'quai') return [];
    const long = o.rot % 2 ? o.rect.w : o.rect.d, wide = (o.rot % 2 ? o.rect.d : o.rect.w) + 0.5;
    let best: { far: number; to: Vec2; wide: number } | null = null;
    for (const [v, half, across] of [[d, long / 2, wide], [{ x: -d.x, z: -d.z }, long / 2, wide], [{ x: -d.z, z: d.x }, wide / 2, long], [{ x: d.z, z: -d.x }, wide / 2, long]] as const) {
      for (let far = half; far < half + 9; far += 0.5) {
        const p = { x: at.x + v.x * far, z: at.z + v.z * far }, g = ground(p);
        if (g === 'cour' || g === 'quai') continue;
        if ((g === 'trottoir' || g === 'route') && (!best || far - half < best.far)) best = { far: far - half, to: p, wide: across };
        break;
      }
    }
    return [{ at, d, long, wide, paved: kind === 'quai', lead: best && { to: best.to, wide: best.wide } }];
  });
}

/** Un chantier : au moins quatre murets alignés, proches, sur le même trottoir. */
function worksOf(map: MapDef): StreetPlan['works'] {
  const walls = map.objects.filter((o) => o.asset === 'muret' && map.ground[o.rect.cz * map.width + o.rect.cx] === 'trottoir'), out: StreetPlan['works'] = [];
  for (const alongX of [true, false]) {
    const rows = new Map<number, [number, number][]>();
    for (const { rect: r } of walls) {
      if (alongX ? r.w < r.d : r.d < r.w) continue;
      const key = alongX ? r.cz : r.cx, a = alongX ? r.cx : r.cz;
      rows.set(key, [...(rows.get(key) ?? []), [a, a + (alongX ? r.w : r.d)]]);
    }
    for (const [key, row] of rows) {
      row.sort((a, b) => a[0] - b[0]);
      for (let i = 0; i < row.length;) {
        let j = i;
        while (j + 1 < row.length && row[j + 1][0] - row[j][1] <= 6) j++;
        const p = (v: number): Vec2 => (alongX ? { x: v, z: key + 0.5 } : { x: key + 0.5, z: v });
        if (j - i >= 3) out.push({ from: p(row[i][0] - 0.6), to: p(row[j][1] + 0.6), wide: 1 });
        i = j + 1;
      }
    }
  }
  return out;
}

/** Plus de trajets que cela se croisent : un grand carrefour. La carte en a quatre, les trois de la Grande Avenue et le long carrefour de l'avenue Centrale. */
const GREAT = 16;

function crossingsOf(map: MapDef): StreetPlan['crossings'] {
  return map.roads.junctions.map(({ id, rect }) => ({ junction: id, rect, medal: map.roads.lanes.filter((l) => l.junction === id).length > GREAT }));
}
