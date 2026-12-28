/**
 * Meubles du hall et des paliers d'un immeuble, selon son standing. Propriétaire : dev-monde. Pur : le même décor à chaque visite.
 * Rien ici ne barre un passage : sur un palier, seuls les abris arrêtent, et la case d'en face reste libre. L'ascenseur, les escaliers et les portes sont dessinés par le rendu.
 */
import { ASSETS } from '../../../data';
import { cellCenter } from '../../query';
import type { AssetId, Cell, Furniture, QuarterTurn, SheetLayout, TowerDef, Vec2 } from '../../types';

/** Repère du plan : `u` le long du palier, `v` en travers ; `front` : la rue est du côté des grands `v`. Voir `sheet.ts`. */
export interface PlanFrame { flip: boolean; W: number; D: number; cell: (u: number, v: number) => Cell; front: boolean }
/** Vers où regarde un meuble : +v, -v, +u, -u. */
type Look = 1 | -1 | 2 | -2;
type Piece = [asset: AssetId, u: number, v: number, look: Look];

/** Cabine et escalier, en cases le long du palier. Comme dans `sheet.ts`. */
const SHAFT = 2;
/** Demi-largeur libre le long des lignes droites d'un hall, en mètres : en fuite, on court d'une porte à l'autre sans regarder. */
const LANE = 0.8;

/** Cases prises par un meuble, dans le repère du palier. */
function spanOf([asset, u, v, look]: Piece): { u0: number; v0: number; u1: number; v1: number } {
  const size = ASSETS[asset].cells.map((n) => Math.max(1, n)), [w, d] = Math.abs(look) === 2 ? [size[1], size[0]] : size;
  return { u0: u, v0: v, u1: u + w, v1: v + d };
}
/** Le segment passe à moins de `LANE` de ce rectangle. */
function crosses([a, b, c, d]: Lane, o: ReturnType<typeof spanOf>): boolean {
  const n = Math.ceil(Math.hypot(c - a, d - b) * 4);
  for (let i = 0; i <= n; i++) {
    const x = a + ((c - a) * i) / n, y = b + ((d - b) * i) / n;
    if (Math.hypot(Math.max(o.u0 - x, 0, x - o.u1), Math.max(o.v0 - y, 0, y - o.v1)) < LANE) return true;
  }
  return false;
}
type Lane = [u: number, v: number, u2: number, v2: number];
/** Toutes les lignes droites entre la porte de la rue, l'ascenseur, l'escalier et la porte de la cour. */
function lanesOf({ W, D, front }: PlanFrame, yard: boolean): Lane[] {
  const street = front ? D - 0.5 : 0.5, half = Math.floor(D / 2), ends = [[SHAFT + 0.5, half], [W - SHAFT - 0.5, half], [Math.floor(W / 2) + 0.5, street], ...(yard ? [[W - 1.5, D - street]] : [])];
  return ends.flatMap(([a, b], i) => ends.slice(i + 1).map(([c, d]): Lane => [a, b, c, d]));
}

function placer(f: PlanFrame, out: SheetLayout) {
  const rotOf = (look: Look): QuarterTurn => look === 2 ? (f.flip ? 0 : 1) : look === -2 ? (f.flip ? 2 : 3) : (f.flip ? (look > 0 ? 1 : 3) : look > 0 ? 0 : 2);
  /** `u`, `v` : coin de l'emprise du côté des petits nombres, demi-case permise. `w` cases le long du palier, `d` en travers, l'inverse s'il regarde vers +u. */
  return (asset: AssetId, u: number, v: number, look: Look): void => {
    const size = ASSETS[asset].cells.map((n) => Math.max(1, n)), [w, d] = Math.abs(look) === 2 ? [size[1], size[0]] : size, { cx, cz } = f.cell(u, v), { cover } = ASSETS[asset];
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
  const boxes = Math.max(1, mid - 4), lanes = lanesOf(f, !!tower.yard), shaft = Math.floor(D / 2) - 1;
  // Cabine et escalier d'abord : rien dedans, ni tout contre.
  const taken: ReturnType<typeof spanOf>[] = [0, W - SHAFT].map((u) => ({ u0: u, v0: shaft, u1: u + SHAFT, v1: shaft + 2 }));
  put(rich ? 'imm_boites_luxe' : poor ? 'imm_boites_modeste' : 'imm_boites_ancien', boxes, row(0), street);
  if (rich) put('imm_banc_hall', boxes + 2, row(0), street); else put('banc_public', boxes + 2, row(0), street);
  const a = cellCenter(cell(boxes, row(1))), b = cellCenter(cell(boxes + 1, row(1)));
  out.hall = { boxes: up({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }), guard: null };
  if (tower.guard) {
    // Face à la porte, contre le mur du fond ; s'il y barre une ligne droite, près de la porte de la rue, dos au mur.
    const places: [at: number, behind: number, desk: number, look: Look][] = [[mid + 1, row(0), row(1), street], ...[1, W - 4, 2, W - 5].map((u): [number, number, number, Look] => [u, row(D - 1), row(D - 2), rear])];
    const free = places.find(([u, , v, look]) => !lanes.some((l) => crosses(l, spanOf(['imm_comptoir_gardien', u, v, look])))) ?? places[0], [at, behind, desk, look] = free;
    put('imm_comptoir_gardien', at, desk, look);
    const own = spanOf(['imm_comptoir_gardien', at, desk, look]);
    taken.push({ ...own, v0: Math.min(own.v0, behind), v1: Math.max(own.v1, behind + 1) });
    const p = cellCenter(cell(at, behind)), q = cellCenter(cell(at, desk)), pos = up(p), to = up(q);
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
  // Un ou deux salons : deux fauteuils face à face et leur table basse. Jamais sur une ligne droite entre deux passages, ni à moins de deux cases des boîtes et du
  // comptoir. Pas de place : sans la table, puis rien.
  const fits = (list: readonly Piece[]): boolean => list.every((piece) => {
    const o = spanOf(piece), low = front ? o.v0 : D - o.v1;
    return o.u0 >= 0 && o.u1 <= W && low >= 3 && low + (o.v1 - o.v0) <= D && !lanes.some((l) => crosses(l, o)) && !taken.some((t) => o.u0 < t.u1 + 1 && t.u0 < o.u1 + 1 && o.v0 < t.v1 + 1 && t.v0 < o.v1 + 1);
  });
  const add = (list: readonly Piece[]): void => { for (const piece of list) { put(...piece); taken.push(spanOf(piece)); } };
  const sets: ((u: number, v: number) => Piece[])[] = [
    (u, v) => [['fauteuil', u, v, 2], ['imm_table_basse', u + 1, v, 1], ['fauteuil', u + 3, v, -2]],
    (u, v) => [['fauteuil', u, v, 1], ['imm_table_basse', u, v + 1, 2], ['fauteuil', u, v + 3, -1]],
    (u, v) => [['fauteuil', u, v, 2], ['fauteuil', u + 2, v, -2]],
  ];
  /** Le premier salon qui tient, au plus près du milieu de ce côté du hall. */
  const lounge = (from: number, to: number): void => {
    const middle = (from + to) / 2, us = Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i), vs = Array.from({ length: D }, (_, v) => v);
    for (const set of sets) {
      const spots = us.flatMap((u) => vs.map((v) => set(u, v))).filter((list) => list.every((piece) => spanOf(piece).u1 <= to) && fits(list));
      const gap = (list: Piece[]) => Math.abs((list[0][1] + spanOf(list[list.length - 1]).u1) / 2 - middle) + Math.abs(list[0][2] - D / 2) / 2;
      if (spots.length) { add(spots.sort((a, b) => gap(a) - gap(b))[0]); return; }
    }
  };
  lounge(0, mid - 1);
  lounge(mid + 2, W);
  const tall: AssetId = tower.level === 'luxe' ? 'statue' : 'imm_grande_plante';
  for (const u of [mid + 3, mid - 3]) for (const v of [row(D - 2), row(D - 1)]) if (fits([[tall, u, v, street]])) { add([[tall, u, v, street]]); break; }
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
