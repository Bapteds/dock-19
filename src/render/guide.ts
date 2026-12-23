/** La bonne porte : un pas de porte doré devant l'entrée où mène l'itinéraire, seulement quand le joueur en est proche. */
import type { Frame } from '../app/api';
import { entrancesOf, targetPos } from '../core/nav';
import { clamp, distance } from '../core/query';
import type { BuildingPlacement, EntranceDef, MapDef, Vec2 } from '../core/types';
import { ASSETS, NAV } from '../data';
import { GOLD, SHAPE, type Marks } from './marks';
import { U } from './shared';

/** Il se lève sur ces derniers mètres avant `NAV.entranceRange`, puis suit avec ce temps de réponse, en secondes. */
const FADE_RANGE = 5, FADE_TIME = 0.22;
/** Pendant un combat, il ne reste qu'un repère pâle. */
const FIGHT = 0.4;
/** Largeur et profondeur, et recul du milieu par rapport au mur, en mètres. */
const WIDTH = 1.5, DEPTH = 1.2, OFF_WALL = 0.9;

interface Door { id: string; building: BuildingPlacement; x: number; z: number; /** Droit vers le mur. */ heading: number }

/** Le milieu du marqueur et son sens : perpendiculaire à la façade, même si la porte n'est pas au milieu du bâtiment. */
function doorOf(map: MapDef, e: EntranceDef): Door | null {
  const building = map.buildings.find((b) => b.id === e.buildingId);
  if (!building) return null;
  const { cx, cz, w, d } = building.rect;
  const dx = clamp(e.pos.x, cx, cx + w) - e.pos.x, dz = clamp(e.pos.z, cz, cz + d) - e.pos.z, gap = Math.hypot(dx, dz);
  if (gap < 0.05) return { id: e.id, building, x: e.pos.x, z: e.pos.z, heading: e.heading };
  const back = Math.max(0, OFF_WALL - gap) / gap;
  return { id: e.id, building, x: e.pos.x - dx * back, z: e.pos.z - dz * back, heading: Math.atan2(dx, dz) };
}

export class Guide {
  /** Gardée le temps de s'éteindre, une fois la destination atteinte ou changée. */
  private door: Door | null = null;
  private show = 0;
  private veil = 0;
  constructor(private map: MapDef) {}

  clear(): void { this.door = null; this.show = 0; }

  /** `at` : le joueur dehors, à pied ou au volant ; null s'il n'est pas en ville. `dir` : du sol vers la caméra. */
  update(frame: Frame | null, at: Vec2 | null, fighting: boolean, dir: { x: number; y: number; z: number }, realDt: number): void {
    const next = frame && at ? this.wanted(frame) : null;
    if (next && next.id !== this.door?.id && this.show < 0.02) { this.door = doorOf(this.map, next); this.show = this.veil = 0; }
    const near = next && at && next.id === this.door?.id ? clamp((NAV.entranceRange - distance(at, next.pos)) / FADE_RANGE, 0, 1) : 0;
    const k = 1 - Math.exp(-realDt / FADE_TIME);
    this.show += (near * (fighting ? FIGHT : 1) - this.show) * k;
    if (this.show < 0.004 && near === 0) { this.clear(); return; }
    if (this.door) this.veil += ((this.hidden(this.door, dir) ? 1 : 0) - this.veil) * k;
  }

  /** L'entrée visée. Un point, un homme ou un repère n'ont pas de porte. */
  private wanted({ state }: Frame): EntranceDef | null {
    const target = state.nav.target;
    if (target?.type !== 'batiment') return null;
    // La porte que `nav` a retenue, pour que la carte et la scène montrent toujours la même.
    const pos = targetPos(state, this.map, target);
    return pos && (entrancesOf(this.map, target.buildingId).find((e) => distance(e.pos, pos) < 0.01) ?? null);
  }

  /** Un bâtiment passe-t-il entre la porte et la caméra ? */
  private hidden(door: Door, dir: { x: number; y: number; z: number }): boolean {
    const sx = dir.x / dir.y, sz = dir.z / dir.y;
    return this.map.buildings.some(({ asset, rect: r }) => {
      // Hauteurs où le rayon est au-dessus de l'emprise.
      let low = 0, high = ASSETS[asset].size[1];
      for (const [p, s, a, b] of [[door.x, sx, r.cx, r.cx + r.w], [door.z, sz, r.cz, r.cz + r.d]]) {
        if (Math.abs(s) < 1e-4) { if (p <= a || p >= b) return false; continue; }
        const u = (a - p) / s, v = (b - p) / s;
        low = Math.max(low, Math.min(u, v));
        high = Math.min(high, Math.max(u, v));
      }
      return high - low > 0.3;
    });
  }

  draw(marks: Marks, over: Marks): void {
    const { door: d, show } = this;
    if (!d || show < 0.01) return;
    const day = U.uDay.value;
    marks.add(SHAPE.shadow, d.x, 0.057, d.z, 3.2, 3.2, 0, GOLD, 0.13 * show * (1 - 0.5 * day));
    marks.add(SHAPE.doorstep, d.x, 0.078, d.z, WIDTH, DEPTH, d.heading, GOLD, 0.85 * show);
    // Derrière un mur, le contour seul, pâle : on sait où est la porte sans la croire sur la façade d'en face.
    if (this.veil > 0.02) over.add(SHAPE.doorstep, d.x, 0.078, d.z, WIDTH, DEPTH, d.heading, GOLD, 0.42 * show * this.veil, 1);
  }
}
