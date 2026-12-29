/** Fenêtre d'une maison des quartiers neufs : le meilleur endroit d'un mur d'où l'on rejoint la porte à pied. Propriétaire : dev-monde. Pur, au chargement. */
import { cellAt, cellCenter, inMap, toCell } from '../../query';
import type { Cell, MapDef, TowerDef, Vec2 } from '../../types';
import { ontoMap } from '../sheet';

/** Mètres du milieu de la case du mur à celui qui est dessous. */
const OUT = 1.3;
/** Mètres autour de la porte où l'on cherche le chemin qui y mène, et cases laissées entre la fenêtre et la porte sur un même mur. */
const AROUND = 30, BESIDE = 3;
const FACE = [{ x: 0, z: 1 }, { x: 1, z: 0 }, { x: 0, z: -1 }, { x: -1, z: 0 }];

/** Cases où l'on va à pied depuis la porte, sans s'éloigner. */
function walked(map: MapDef, door: Vec2): Set<string> {
  const from = toCell(door), seen = new Set([`${from.cx},${from.cz}`]), queue: Cell[] = [from];
  for (const c of queue) {
    for (const f of FACE) {
      const n = { cx: c.cx + f.x, cz: c.cz + f.z }, key = `${n.cx},${n.cz}`;
      if (seen.has(key) || Math.max(Math.abs(n.cx - from.cx), Math.abs(n.cz - from.cz)) > AROUND || !inMap(map, n.cx, n.cz) || cellAt(map, n.cx, n.cz) !== 'libre') continue;
      seen.add(key);
      queue.push(n);
    }
  }
  return seen;
}
/** Derrière d'abord, puis sur les côtés, puis à l'écart de la porte. Au plus près du milieu du mur. */
export function windowSpot(map: MapDef, tower: TowerDef): Vec2 {
  const { rect: r, side } = tower, near = walked(map, tower.door);
  for (const turn of [2, 1, 3, 0]) {
    const f = FACE[(side + turn) % 4], long = f.x ? r.d : r.w, mid = Math.floor(long / 2);
    const along = Array.from({ length: long - 2 }, (_, i) => i + 1).filter((i) => turn || Math.abs(i - mid) >= BESIDE).sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid) || a - b);
    for (const i of along) {
      const wall = cellCenter(f.x ? { cx: f.x > 0 ? r.cx + r.w - 1 : r.cx, cz: r.cz + i } : { cx: r.cx + i, cz: f.z > 0 ? r.cz + r.d - 1 : r.cz });
      const at = ontoMap(tower, { x: wall.x + f.x * OUT, z: wall.z + f.z * OUT }), c = toCell(at);
      if (near.has(`${c.cx},${c.cz}`)) return at;
    }
  }
  throw new Error(`Quartier mal écrit : ${tower.id}, aucun mur d'où sortir par une fenêtre`);
}
