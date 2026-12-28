/**
 * Meubles du hall et des paliers d'un immeuble, selon son standing. Propriétaire : dev-monde. Pur : le même décor à chaque visite.
 * Rien ici ne barre un passage : sur un palier, seuls les abris arrêtent, et la case d'en face reste libre. L'ascenseur, les escaliers et les portes sont dessinés par le rendu.
 */
import { ASSETS } from '../../../data';
import { cellCenter } from '../../query';
import type { AssetId, Cell, Furniture, QuarterTurn, SheetLayout, TowerDef, Vec2 } from '../../types';

/** Repère du plan : `u` le long du palier, `v` en travers ; `front` : la rue est du côté des grands `v`. Voir `sheet.ts`. */
export interface PlanFrame { flip: boolean; W: number; D: number; cell: (u: number, v: number) => Cell; front: boolean }
/** Vers où regarde un meuble : +v, -v, +u. */
type Look = 1 | -1 | 2;

/** Cabine et escalier, en cases le long du palier. Comme dans `sheet.ts`. */
const SHAFT = 2;

function placer(f: PlanFrame, out: SheetLayout) {
  const rotOf = (look: Look): QuarterTurn => look === 2 ? (f.flip ? 0 : 1) : (f.flip ? (look > 0 ? 1 : 3) : look > 0 ? 0 : 2);
  /** `u`, `v` : coin de l'emprise du côté des petits nombres, demi-case permise. `w` cases le long du palier, `d` en travers, l'inverse s'il regarde vers +u. */
  return (asset: AssetId, u: number, v: number, look: Look): void => {
    const size = ASSETS[asset].cells.map((n) => Math.max(1, n)), [w, d] = look === 2 ? [size[1], size[0]] : size, { cx, cz } = f.cell(u, v), { cover } = ASSETS[asset];
    out.furniture.push({
      index: out.furniture.length, asset, rect: f.flip ? { cx, cz, w: d, d: w } : { cx, cz, w, d }, rot: rotOf(look), cover: cover as Furniture['cover'], loot: null,
    });
  };
}

/** Hall : boîtes et comptoir contre le mur du fond, face à la porte. `up` : du plan à la carte. */
export function furnishHall(tower: TowerDef, f: PlanFrame, out: SheetLayout, up: (p: Vec2) => Vec2): void {
  const { W, D, cell, front } = f, put = placer(f, out), mid = Math.floor(W / 2), rich = tower.level === 'aise' || tower.level === 'luxe', poor = tower.level === 'modeste';
  // `k` : rangées depuis le mur du fond. `deep` : profondeur du meuble.
  const row = (k: number, deep = 1) => (front ? k : D - k - deep), street: Look = front ? 1 : -1, rear: Look = front ? -1 : 1;
  const boxes = Math.max(1, mid - 4);
  put(rich ? 'imm_boites_luxe' : poor ? 'imm_boites_modeste' : 'imm_boites_ancien', boxes, row(0), street);
  if (rich) put('imm_banc_hall', boxes + 2, row(0), street); else put('banc_public', boxes + 2, row(0), street);
  const a = cellCenter(cell(boxes, row(1))), b = cellCenter(cell(boxes + 1, row(1)));
  out.hall = { boxes: up({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }), guard: null };
  if (tower.guard) {
    const at = mid + 1;
    put('imm_comptoir_gardien', at, row(1), street);
    const p = cellCenter(cell(at, row(0))), q = cellCenter(cell(at, row(1))), pos = up(p), to = up(q);
    out.hall.guard = { pos, heading: Math.atan2(to.x - pos.x, to.z - pos.z) };
  }
  // Tapis dans l'axe de la porte ; il n'est pas dans la grille.
  if (rich) put('imm_tapis_hall', mid - 0.5, row(D - 5, 4), street);
  const plant: AssetId = poor ? 'plante' : 'imm_grande_plante';
  put(plant, 0, row(0), street);
  put(plant, W - 1, row(D - 1), rear);
  if (!poor) { put('imm_applique', mid - 2, row(D - 1), rear); put('imm_applique', mid + 2, row(D - 1), rear); put('imm_applique', boxes + 3, row(0), street); }
  if (!rich) put('imm_tableau_affichage', mid + 3, row(D - 1), rear);
  if (poor) return;
  // Au milieu : deux fauteuils face à face, leur table basse, une banquette sur le côté s'il y a la place, puis une plante ou une statue. Deux cases libres devant la cabine et l'escalier, trois dans l'axe
  // de la porte, deux devant les boîtes et le comptoir.
  const first = SHAFT + 2, last = W - SHAFT - 3, half = Math.floor(D / 2), big = mid - first >= 8;
  const lounge = (u: number) => { put('fauteuil', u, half - 2, 1); put('imm_table_basse', u, half - 1, 2); put('fauteuil', u, half + 1, -1); if (u > first) put('imm_banc_hall', u - 1, half - 1, 2); };
  if (mid - 2 >= first) lounge(Math.floor((first + mid - 2) / 2));
  if (big) lounge(Math.floor((mid + 2 + last) / 2));
  const tall: AssetId = tower.level === 'luxe' ? 'statue' : 'imm_grande_plante';
  // Hall étroit : la rangée de l'escalier reste libre.
  put(tall, mid + 2, last >= mid + 2 ? half : row(D - 3), street);
  if (big) put(tall, mid - 2, half, street);
}

/** Entre deux abris du palier, en cases. */
const APART = 3;
/** Palier : `middle` = première de ses deux rangées. `doors` : place `u` de chaque porte et côté du palier. */
export function furnishLanding(tower: TowerDef, f: PlanFrame, out: SheetLayout, middle: number, doors: readonly { u: number; side: number }[], gap: { u: number; side: number } | null): void {
  const { W, D, front } = f, put = placer(f, out), rich = tower.level === 'aise' || tower.level === 'luxe', poor = tower.level === 'modeste', { floor } = out;
  const look = (side: number): Look => (side ? -1 : 1), row = (side: number) => (side ? middle + 1 : middle);
  for (const d of doors) put(rich ? 'imm_paillasson_b' : 'imm_paillasson_a', d.u, row(d.side), look(d.side));
  // Le long des murs, entre les portes : ni devant l'ascenseur, ni devant l'escalier.
  const free = [0, 1].flatMap((side) => Array.from({ length: W - 4 }, (_, i) => ({ u: i + 2, side }))
    .filter((s) => s.u > 2 && s.u < W - 3 && ![...doors, ...(gap ? [gap] : [])].some((d) => d.side === s.side && Math.abs(d.u - s.u) < 1)));
  const take = (side: number, asset: AssetId, wide = 1, fits: (u: number) => boolean = () => true): void => {
    const run = free.findIndex((s) => s.side === side && fits(s.u) && Array.from({ length: wide }, (_, k) => k).every((k) => free.some((o) => o.side === side && o.u === s.u + k)));
    if (run < 0) return;
    const { u } = free[run];
    put(asset, u + (wide - 1) / 2, row(side), look(side));
    for (let i = free.length - 1; i >= 0; i--) if (free[i].side === side && free[i].u >= u && free[i].u < u + wide) free.splice(i, 1);
  };
  const near = floor % 2;
  // Deux cases libres devant la cabine, l'escalier, la fenêtre de secours et chaque porte : rien au sol dans ces colonnes, d'un mur à l'autre.
  const clear = (u: number) => u >= SHAFT + 2 && u < W - SHAFT - 2 && ![...doors, ...(gap ? [gap] : [])].some((d) => d.u === u);
  // Deux abris au plus, un de chaque côté, jamais face à face : on passe toujours entre les deux. Palier étroit : un seul.
  const shields: number[] = [];
  for (const side of [near, 1 - near]) {
    const spots = free.filter((s) => s.side === side && clear(s.u) && shields.every((u) => Math.abs(u - s.u) >= APART));
    const spot = side === near ? spots[0] : spots[spots.length - 1];
    if (!spot) continue;
    put(rich && side !== near ? 'statue' : 'commode_a', spot.u, row(side), look(side));
    shields.push(spot.u);
    free.splice(free.indexOf(spot), 1);
  }
  if (!poor) take(near, 'imm_applique');
  take(near, 'imm_plante_palier', 1, clear);
  if (!rich) { take(1 - near, 'imm_compteur'); if (floor % 3 !== 1) take(1 - near, 'imm_velo_mur', 2); } else take(1 - near, 'imm_applique');
  if (out.ladder) put('imm_fenetre_secours', W - 2, front ? 0 : D - 1, front ? 1 : -1);
}
