/** Le pays autour des rues : eau, bois, champs, parcs et contours des quartiers, prêts à remplir. Tiré des tracés de la carte (`SHORES`, `TERRAINS`). */
import { SHORES, TERRAINS } from '../../core/world';
import { distance, inContour } from '../../core/query';
import type { DistrictId, MapDef, Vec2 } from '../../core/types';

export interface Shape { id: string; name: string; kind: string; points: Vec2[]; path: Path2D; x0: number; z0: number; x1: number; z1: number; /** Milieu, dans la forme. */ mid: Vec2 }
interface Raw { id: string; name: string; points: readonly Vec2[] }

/** Au cordeau : ni bois ni champ n'ont d'angle, un parking si. */
const RULED = new Set(['place', 'quai', 'parking', 'sport']);
/** Coins adoucis, comme le sol de la ville : quelques mètres à peine, deux quartiers voisins doivent rester collés. */
const SOFT = 12;
const rounded = (points: readonly Vec2[]): Vec2[] => {
  let list = [...points];
  for (const most of [SOFT, SOFT / 3]) list = list.flatMap((p, i) => {
    const q = list[(i + 1) % list.length]!, k = Math.min(0.25, most / Math.max(distance(p, q), 1e-6)), mix = (t: number): Vec2 => ({ x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t });
    return [mix(k), mix(1 - k)];
  });
  return list;
};
export const pathOf = (points: readonly Vec2[]): Path2D => { const p = new Path2D(); points.forEach((q, i) => (i ? p.lineTo(q.x, q.z) : p.moveTo(q.x, q.z))); p.closePath(); return p; };
/** Le point de la forme le plus loin de ses bords, sur une grille : là où un nom tient. */
export function heart(points: readonly Vec2[]): Vec2 {
  const xs = points.map((p) => p.x), zs = points.map((p) => p.z), x0 = Math.min(...xs), z0 = Math.min(...zs), w = Math.max(...xs) - x0, d = Math.max(...zs) - z0;
  let best = { x: x0 + w / 2, z: z0 + d / 2 }, room = -1;
  for (let i = 1; i < 16; i++) for (let j = 1; j < 16; j++) {
    const p = { x: x0 + (w * i) / 16, z: z0 + (d * j) / 16 };
    if (!inContour(points, p)) continue;
    // Un nom est large et bas : la place compte surtout sur les côtés.
    const gap = points.reduce((n, q) => Math.min(n, Math.hypot((q.x - p.x) * 0.6, q.z - p.z)), Infinity);
    if (gap > room) { room = gap; best = p; }
  }
  return best;
}
function shape(raw: Raw, kind: string, soft: boolean): Shape {
  const points = soft ? rounded(raw.points) : [...raw.points], xs = points.map((p) => p.x), zs = points.map((p) => p.z);
  return { id: raw.id, name: raw.name, kind, points, path: pathOf(points), x0: Math.min(...xs), z0: Math.min(...zs), x1: Math.max(...xs), z1: Math.max(...zs), mid: heart(points) };
}
interface Land { map: MapDef; water: Shape[]; terrains: Shape[]; districts: (Shape & { id: DistrictId })[] }
let land: Land | null = null;
export function landOf(map: MapDef): Land {
  if (land?.map === map) return land;
  const box = ({ cx, cz, w, d }: { cx: number; cz: number; w: number; d: number }): Vec2[] => [{ x: cx, z: cz }, { x: cx + w, z: cz }, { x: cx + w, z: cz + d }, { x: cx, z: cz + d }];
  const water = SHORES.map((r) => shape(r, 'eau', false));
  // Du plus grand au plus petit : un square reste visible dans son parc.
  const area = (s: Shape) => (s.x1 - s.x0) * (s.z1 - s.z0);
  const terrains = TERRAINS.map((r) => shape(r, r.kind, !RULED.has(r.kind))).sort((a, b) => area(b) - area(a));
  land = { map, water, terrains, districts: map.districts.map((d) => shape({ id: d.id, name: d.id, points: d.contour ?? box(d.rect) }, d.look, !!d.contour)) };
  return land;
}
/** Le lieu nommé où l'on est : le plus petit qui contient ce point. */
export function terrainAt(map: MapDef, p: Vec2): Shape | null {
  const { terrains } = landOf(map);
  for (let i = terrains.length - 1; i >= 0; i--) { const t = terrains[i]!; if (p.x >= t.x0 && p.x <= t.x1 && p.z >= t.z0 && p.z <= t.z1 && t.name && inContour(t.points, p)) return t; }
  return null;
}
