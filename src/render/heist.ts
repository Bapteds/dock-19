/** Les trois gros coups : wagons fouillés, porte de la salle des coffres, casiers et lots. Ce sont des conteneurs ; ici, à quoi chacun ressemble. */
import { Matrix4, Vector3 } from 'three';
import { cellCenter, isUpstairs, rectCenter, turnOf } from '../core/query';
import type { AssetId, ContainerKind, GameState, LootContainer, MapDef, MapObject, Vec2 } from '../core/types';
import { isVault } from '../core/player/heist';
import { ontoPlan, sheetOf } from '../core/world';
import type { Library } from './assets';
import type { Merger, Placed } from './city';

/** Un lot par vitrine : pris, il disparaît et la vitrine reste. La première est déjà un meuble des maisons. */
const LOTS = ['vitrine_art', 'vitrine_art_vase', 'vitrine_art_bronze', 'vitrine_art_horloge'] as const satisfies readonly AssetId[];
const STANDS: Partial<Record<ContainerKind, readonly AssetId[]>> = { wagon: ['caisse_contrebande'], casier_banque: ['banque_casiers'], lot_encheres: LOTS };
/** Montrés le temps que les vrais arrivent. */
const MEANWHILE: Partial<Record<ContainerKind, AssetId>> = { wagon: 'caisse_contrebande', casier_banque: 'coffre_fort', lot_encheres: 'vitrine_art' };
/** Le mur de casiers est peu profond : recul vers la paroi, en mètres. */
const BACK = 0.35;
export const isHeistBox = ({ kind }: LootContainer): boolean => kind in STANDS;

/** Porte coulissante du wagon, dans son repère : moitié de sa largeur, bas, haut et façade, en mètres. */
const DOOR = { half: 1.2, low: 1.1, high: 3.42, face: 1.47 };
/** D'un wagon à la caisse qu'on fouille devant lui. */
const BESIDE = 5;
/** Rangs de la palette : `noir`, `tuile`, `metal_fonce`. */
const INK = { trou: 0, porte: 18, fer: 25 };

/** Angle qui met le dos d'un meuble au mur de sa case, sur une nappe. Sans mur derrière : l'axe du bâtiment. */
function backed(state: GameState, map: MapDef, at: Vec2): number {
  const on = sheetOf(state, map);
  if (!on || !isUpstairs(at)) return 0;
  const p = ontoPlan(on.tower, at), cx = Math.floor(p.x), cz = Math.floor(p.z), wall = (x: number, z: number) => on.plan.walls.some((c) => c.cx === cx + x && c.cz === cz + z);
  const side = ([[0, -1], [-1, 0], [0, 1], [1, 0]] as const).findIndex(([x, z]) => wall(x, z));
  return on.tower.angle + Math.max(0, side) * (Math.PI / 2);
}

export class Heists {
  private wagons: MapObject[];
  constructor(private map: MapDef) { this.wagons = map.objects.filter((o) => o.asset === 'fonderies_wagon'); }

  /** Les modèles des coups ne se chargent que là où il y a de quoi prendre. Rend combien sont arrivés : le décor est à refaire quand ce nombre change. */
  fetch(lib: Library, boxes: readonly LootContainer[]): number {
    let here = 0;
    for (const kind of ['casier_banque', 'lot_encheres'] as const) if (boxes.some((b) => b.kind === kind)) {
      lib.fetch(STANDS[kind]!);
      for (const id of STANDS[kind]!) if (lib.has(id)) here++;
    }
    return here;
  }

  /** Le wagon que cette caisse vide, et de quel côté elle est. */
  private wagonOf(at: Vec2): { x: number; z: number; turn: number } | null {
    let best: { x: number; z: number; turn: number } | null = null, near = BESIDE;
    for (const o of this.wagons) {
      const c = rectCenter(o.rect), d = Math.hypot(c.x - at.x, c.z - at.z), turn = turnOf(o);
      if (d >= near) continue;
      near = d;
      best = { ...c, turn: (at.x - c.x) * Math.sin(turn) + (at.z - c.z) * Math.cos(turn) < 0 ? turn + Math.PI : turn };
    }
    return best;
  }

  /** `open` : de 0, fermé, à 1. Null : le décor le montre déjà. */
  place(state: GameState, lib: Library, box: LootContainer, open: number): Placed | null {
    // La porte ronde est un meuble du lieu : elle s'ouvre dans `home.ts`.
    if (isVault(state, this.map, box)) return null;
    const { x, z } = cellCenter(box.cell), models = STANDS[box.kind];
    // Le rang du lot choisit sa vitrine : le même lot garde la sienne.
    const own = models?.[state.mission!.containers.filter((b) => b.kind === box.kind).indexOf(box) % models.length], asset = own && lib.has(own) ? own : MEANWHILE[box.kind] ?? (box.kind as AssetId);
    const rotY = box.kind === 'wagon' ? this.wagonOf({ x, z })?.turn ?? 0 : backed(state, this.map, cellCenter(box.cell));
    // Un casier s'ouvre sur ce qu'il contient, puis se vide.
    const taken = box.kind === 'lot_encheres' ? box.opened : box.kind === 'casier_banque' && open >= 1, back = asset === 'banque_casiers' ? BACK : 0;
    return { asset, x: x - Math.sin(rotY) * back, z: z - Math.cos(rotY) * back, rotY, open, without: taken ? 'objet' : undefined };
  }

  /** La porte d'un wagon glisse le long de sa paroi et découvre le noir du dedans. */
  slide(merger: Merger, box: LootContainer, open: number): void {
    const w = box.kind === 'wagon' && open > 0 ? this.wagonOf(cellCenter(box.cell)) : null;
    if (!w) return;
    const m = new Matrix4().makeRotationY(w.turn).setPosition(w.x, 0, w.z), { half, low, high, face } = DOOR, gone = 2 * half * open;
    slab(merger, m, [-half, low, face], [-half + gone, high, face + 0.02], INK.trou);
    slab(merger, m, [-half + gone, low, face + 0.04], [half + gone, high, face + 0.1], INK.porte);
    for (const y of [low + 0.35, high - 0.45]) slab(merger, m, [-half + gone + 0.05, y, face + 0.1], [half + gone - 0.05, y + 0.1, face + 0.13], INK.fer);
  }
}

const V = new Vector3();
/** Une boîte droite d'une seule teinte, sans dos : elle est contre une paroi. */
function slab(merger: Merger, m: Matrix4, [x0, y0, z0]: readonly number[], [x1, y1, z1]: readonly number[], ink: number): void {
  const out = merger.palette, u = ((ink % 8) + 0.5) / 8, v = (Math.floor(ink / 8) + 0.5) / 8;
  const quad = (n: readonly number[], ...points: readonly number[][]) => {
    const base = out.pos.length / 3;
    for (const p of points) {
      V.fromArray(p).applyMatrix4(m); out.pos.push(V.x, V.y, V.z);
      V.fromArray(n).transformDirection(m); out.nor.push(V.x, V.y, V.z);
      out.uv.push(u, v); out.obj.push(0);
    }
    out.index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  quad([0, 0, 1], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]);
  quad([0, 1, 0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]);
  quad([1, 0, 0], [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]);
  quad([-1, 0, 0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]);
}
