/**
 * Le pays sous la ville : mer, rivière, terrains nommés et bouts de route, lus dans `src/data/quartiers/`. Propriétaire : dev-monde.
 * Les tracés sont des polygones fermés, en mètres sur la carte. Les cases `eau`, `sable`, `terre`... en viennent, jamais l'inverse.
 */
import { QUARTERS } from '../../data';
import type { CellRect, GroundKind, Vec2 } from '../types';
import { inPolygon } from './lines/curve';

export type TerrainKind = 'parc' | 'place' | 'quai' | 'plage' | 'parking' | 'sport' | 'jardin' | 'champ' | 'bois' | 'friche' | 'marais' | 'colline' | 'carriere';
/** Un espace nommé où rien n'est bâti d'office : à remplir, pas à boucher. */
export interface Terrain { id: string; name: string; kind: TerrainKind; /** Fichier où il est écrit. */ quarter: string; points: Vec2[] }
/** `mer`, `riviere`, ou l'id d'un plan d'eau fermé : étang, mare, bassin. */
export interface Shore { id: 'mer' | 'riviere' | (string & {}); name: string; points: Vec2[] }
/** Bout d'une rue au bord de la carte, fermé. `street` : la rue, dont le dernier point est ce bout. */
export interface RoadEnd { street: string; kind: 'tunnel' | 'peage'; name: string }

type Dot = [x: number, z: number];
/** Champs de plus que `QuarterData`, écrits dans les mêmes fichiers. */
interface Written {
  terrains?: { id: string; name: string; kind: TerrainKind; points: Dot[] }[];
  shores?: { id: Shore['id']; name: string; points: Dot[] }[];
  ends?: RoadEnd[];
}
const written = QUARTERS.map((q) => ({ id: q.id, own: q as unknown as Written })), dots = (list: Dot[]): Vec2[] => list.map(([x, z]) => ({ x, z }));

export const TERRAINS: readonly Terrain[] = written.flatMap(({ id, own }) => (own.terrains ?? []).map((t) => ({ ...t, quarter: id, points: dots(t.points) })));
export const SHORES: readonly Shore[] = written.flatMap(({ own }) => (own.shores ?? []).map((s) => ({ ...s, points: dots(s.points) })));
export const ROAD_ENDS: readonly RoadEnd[] = written.flatMap(({ own }) => own.ends ?? []);
{
  const seen = new Set<string>();
  for (const t of TERRAINS) {
    if (seen.has(t.id) || t.points.length < 3) throw new Error(`Terrain mal écrit ou en double : ${t.id}`);
    seen.add(t.id);
  }
}

/** Ce qu'on a sous les pieds. Absent : de l'herbe. */
const SOIL: Partial<Record<TerrainKind, GroundKind>> = { place: 'place', quai: 'quai', plage: 'sable', parking: 'cour', sport: 'cour', champ: 'terre', friche: 'terre', carriere: 'terre' };

/** Chaque case dont le centre est dans ce polygone. */
export function cellsInside(points: readonly Vec2[], visit: (cx: number, cz: number) => void): void {
  const xs = points.map((p) => p.x), zs = points.map((p) => p.z), z0 = Math.floor(Math.min(...zs)), z1 = Math.ceil(Math.max(...zs));
  for (let z = z0; z < z1; z++) {
    // Traversées de la ligne du milieu de la rangée : l'intérieur est entre la première et la deuxième, la troisième et la quatrième...
    const cuts: number[] = [], line = z + 0.5;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const a = points[i], b = points[j];
      if (a.z > line !== b.z > line) cuts.push(((b.x - a.x) * (line - a.z)) / (b.z - a.z) + a.x);
    }
    cuts.sort((a, b) => a - b);
    for (let k = 0; k + 1 < cuts.length; k += 2) for (let x = Math.max(Math.floor(Math.min(...xs)), Math.ceil(cuts[k] - 0.5)); x + 0.5 < cuts[k + 1]; x++) visit(x, z);
  }
}
/** Sol des terrains, du plus grand au plus petit : une place garde ses pavés au milieu d'un parc. */
export function layTerrains(put: (cx: number, cz: number, kind: GroundKind) => void): void {
  const area = (p: readonly Vec2[]) => Math.abs(p.reduce((n, a, i) => { const b = p[(i + 1) % p.length]; return n + a.x * b.z - b.x * a.z; }, 0));
  for (const t of [...TERRAINS].sort((a, b) => area(b.points) - area(a.points))) cellsInside(t.points, (x, z) => put(x, z, SOIL[t.kind] ?? 'herbe'));
}

/**
 * L'eau en rectangles, pour qui n'a pas besoin du bord exact (sons, reflets, corps jeté à l'eau) : d'abord le bassin de la vieille ville, à
 * sa vraie place, puis des bandes entièrement dans l'eau. Le vrai bord est `SHORES`.
 */
export function waterRects(wet: (cx: number, cz: number) => boolean, map: CellRect, basin: CellRect): CellRect[] {
  const SIDE = 4, out: CellRect[] = [basin], open = new Map<string, CellRect>();
  const full = (x: number, z: number) => { for (let i = 0; i < SIDE; i++) for (let j = 0; j < SIDE; j++) if (!wet(x + i, z + j)) return false; return true; };
  for (let z = map.cz; z + SIDE <= map.cz + map.d; z += SIDE) {
    const next = new Map<string, CellRect>();
    for (let x = map.cx; x + SIDE <= map.cx + map.w; x += SIDE) {
      const from = x;
      while (x + SIDE <= map.cx + map.w && full(x, z)) x += SIDE;
      if (x === from) continue;
      const key = `${from}:${x}`, above = open.get(key);
      if (above) { above.d += SIDE; next.set(key, above); } else { const r = { cx: from, cz: z, w: x - from, d: SIDE }; out.push(r); next.set(key, r); }
    }
    open.clear();
    for (const [k, r] of next) open.set(k, r);
  }
  return out;
}
export const inTerrain = (t: Terrain, p: Vec2): boolean => inPolygon(t.points, p.x, p.z);
