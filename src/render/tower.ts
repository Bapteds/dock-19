/** Immeuble à étages vu de la rue : son échelle de secours contre le mur du fond, et ses fenêtres selon qui est chez lui. */
import { distance, rectCenter, turnOf } from '../core/query';
import { presentAt } from '../core/npc';
import { isAsleep } from '../core/npc/residents';
import type { AssetId, BuildingPlacement, GameState, MapDef, TowerDef, Vec2 } from '../core/types';
import { ontoMap, ontoPlan, sheetLayout } from '../core/world';
import type { Library } from './assets';
import type { Placed } from './city';
import { U } from './shared';

/** Hauteur du rez-de-chaussée et d'un étage de chaque modèle, en mètres. */
const STOREYS: Partial<Record<AssetId, readonly [ground: number, storey: number]>> = {
  corniche_immeuble_a: [3.5, 2.8], affaires_tour_a: [5.2, 3.2], affaires_tour_c: [5.2, 3.23], immeuble_c: [4.1, 2.62], vieille_immeuble_a: [3.9, 2.85],
  terrasses_tour_a: [3.9, 2.7], terrasses_barre_a: [3.3, 2.7], terrasses_immeuble_a: [3.4, 2.7],
};
const COMMON = [3.5, 2.8] as const;
/** Hauteurs dessinées dans les modèles de l'échelle : on les étire à celles de l'immeuble. */
const START = 3.9, FLIGHT = 2.8;
/** Moitié de sa largeur, distance de son milieu au mur, et ce que le vrai mur laisse au bord de l'emprise. */
const STEP_BACK = 0.6, HALF = 2, OFF = 0.7, EDGE = 1.1;
export const LADDER: readonly AssetId[] = ['imm_secours_depart', 'imm_secours_etage', 'imm_secours_haut'];

/** Vers la rue, dans le repère du plan. */
const FRONT = [{ x: 0, z: 1 }, { x: 1, z: 0 }, { x: 0, z: -1 }, { x: -1, z: 0 }] as const;
const towerOf = (map: MapDef, b: BuildingPlacement): TowerDef | undefined => map.towers.find((t) => t.id === b.id && !t.venue && !t.house);
/** Modèles que ce bâtiment attend en plus du sien. */
export const ladderNeeds = (map: MapDef, b: BuildingPlacement): readonly AssetId[] => (towerOf(map, b)?.yard ? LADDER : []);

/** Le mur le plus avancé que rencontre une droite tirée de dehors, à trois hauteurs : distance au milieu du bâtiment. */
function wallOut(lib: Library, b: BuildingPlacement, from: Vec2, dir: Vec2, heights: readonly number[], span: readonly number[]): number {
  const c = rectCenter(b.rect), a = turnOf(b), cos = Math.cos(a), sin = Math.sin(a);
  const local = (x: number, z: number) => ({ x: x * cos - z * sin, z: x * sin + z * cos });
  const o = local(from.x - c.x, from.z - c.z), d = local(dir.x, dir.z);
  let best = -Infinity;
  for (const part of lib.model(b.asset).parts) {
    if (part.neon) continue;
    const { pos, index } = part, m = part.pivot.elements;
    // `along` : le long du mur. `out` : vers dehors.
    const at = (i: number) => {
      const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], wx = m[0] * x + m[4] * y + m[8] * z + m[12] - o.x, wz = m[2] * x + m[6] * y + m[10] * z + m[14] - o.z;
      return { along: wx * d.z - wz * d.x, y: m[1] * x + m[5] * y + m[9] * z + m[13], out: wx * d.x + wz * d.z };
    };
    for (let i = 0; i < index.length; i += 3) {
      const p = at(index[i]), q = at(index[i + 1]), r = at(index[i + 2]);
      for (const y of heights) for (const s of span) {
        const u = (q.along - s) * (r.y - y) - (r.along - s) * (q.y - y), v = (r.along - s) * (p.y - y) - (p.along - s) * (r.y - y), w = (p.along - s) * (q.y - y) - (q.along - s) * (p.y - y);
        if ((u < 0 || v < 0 || w < 0) && (u > 0 || v > 0 || w > 0)) continue;
        const sum = u + v + w;
        if (Math.abs(sum) > 1e-9) best = Math.max(best, (u * p.out + v * q.out + w * r.out) / sum);
      }
    }
  }
  return best;
}

const known = new Map<string, Placed[]>();
/** L'échelle, posée contre le mur du fond : un départ étiré au rez-de-chaussée, une volée par étage, un repos en haut. */
export function ladderOf(map: MapDef, lib: Library, b: BuildingPlacement, obj: number): Placed[] {
  const t = towerOf(map, b);
  if (!t?.yard || !lib.ready([b.asset, ...LADDER])) return [];
  let list = known.get(t.id);
  if (!list) {
    const [ground, storey] = STOREYS[b.asset] ?? COMMON, f = FRONT[t.side], out = { x: -f.x, z: -f.z }, mid = rectCenter(t.rect), foot = ontoPlan(t, t.yard);
    // En face de la fenêtre du palier, sans dépasser du coin de l'immeuble.
    const across = (p: Vec2) => (out.x ? p.z - mid.z : p.x - mid.x), room = (out.x ? t.rect.d : t.rect.w) / 2 - EDGE - HALF, side = Math.max(-room, Math.min(room, across(foot)));
    const spot = (deep: number): Vec2 => ontoMap(t, out.x ? { x: mid.x + out.x * deep, z: mid.z + side } : { x: mid.x + side, z: mid.z + out.z * deep });
    const from = spot(0), to = spot(1), dir = { x: to.x - from.x, z: to.z - from.z }, half = (out.x ? t.rect.w : t.rect.d) / 2;
    const found = wallOut(lib, b, from, dir, [ground + storey * 0.5, ground + storey * 1.5], [-1.5, 0, 1.5]), wall = found > half - 3 && found < half + 1 ? found : half - EDGE / 2;
    const c = spot(wall + OFF), rotY = Math.atan2(dir.x, dir.z), y = b.y ?? 0;
    // Haut de la tour en retrait : l'échelle recule avec le mur et repart de la terrasse.
    const place = (i: number) => {
      const here = wallOut(lib, b, from, dir, [ground + storey * (i - 0.5)], [-1.5, 0, 1.5]);
      return here < wall - STEP_BACK && here > half - 4 ? spot(here + OFF) : c;
    };
    list = [{ asset: 'imm_secours_depart', x: c.x, y, z: c.z, rotY, tall: ground / START }];
    for (let i = 1; i <= t.floors; i++) list.push({ asset: i < t.floors ? 'imm_secours_etage' : 'imm_secours_haut', ...place(i), y: y + ground + storey * (i - 1), rotY, tall: i < t.floors ? storey / FLIGHT : 1 });
    known.set(t.id, list);
  }
  return list.map((p) => ({ ...p, obj }));
}

/** On n'y regarde pas plus souvent : quelqu'un rentre ou se couche, il n'y a pas d'urgence. Secondes. */
const LOOK_EVERY = 1;
/** Plus loin, les fenêtres restent tirées au sort comme ailleurs. */
const LOOK_AT = 160;
let looked = -9, watched = '';
/** Les fenêtres de l'immeuble le plus proche disent qui est là et éveillé. Un logement qui ne s'ouvre pas garde ses fenêtres au hasard. */
export function lightFlats(map: MapDef, state: GameState | null, focus: Vec2 | null, rank: (id: string) => number): void {
  if (!map.towers.length || !focus || Math.abs(U.uTime.value - looked) < LOOK_EVERY) return;
  looked = U.uTime.value;
  const t = state && map.towers.reduce<TowerDef | null>((a, b) => (!b.venue && !b.house && (!a || distance(b.center, focus) < distance(a.center, focus)) ? b : a), null);
  if (!t || distance(t.center, focus) > LOOK_AT) { if (watched) U.uTower.value.x = -9; watched = ''; return; }
  const f = FRONT[t.side], a = ontoMap(t, { x: 0, z: 0 }), e = ontoMap(t, f), dir = { x: e.x - a.x, z: e.z - a.z }, mid = rectCenter(t.rect);
  const [ground, storey] = STOREYS[map.buildings.find((b) => b.id === t.id)!.asset] ?? COMMON;
  let sure = 0, lit = 0;
  for (let floor = 1; floor <= Math.min(12, t.floors); floor++) for (const { home, open, id } of sheetLayout(t, floor).flats) {
    if (!open) continue;
    const c = rectCenter(home.interior), bit = 2 ** ((floor - 1) * 2 + ((c.x - mid.x) * f.x + (c.z - mid.z) * f.z > 0 ? 1 : 0));
    if (Math.floor(sure / bit) % 2 === 0) sure += bit;
    if (Math.floor(lit / bit) % 2 === 0 && presentAt(state!, id).some((r) => !isAsleep(r, state!.time.now))) lit += bit;
  }
  watched = t.id;
  U.uTower.value.set(rank(t.id), ground, storey, sure);
  U.uTowerAt.value.set(dir.x, dir.z, t.center.x * dir.x + t.center.z * dir.z, lit);
}
