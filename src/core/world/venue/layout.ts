/**
 * Plan du dedans d'un lieu : le rez-de-chaussée d'un immeuble sans palier. Propriétaire : dev-monde. Pur, calculé une fois.
 *
 * `plans.json`, en cases, la façade en bas (+Z) : le lieu tourne ensuite avec son bâtiment. at, size : coin et dimensions du dedans dans l'emprise du
 * modèle. door : case de la porte, sur la façade. back : case de la porte de derrière. rooms : [pièce, x, z, largeur, profondeur]. doors : [sens du
 * passage, x, z]. furniture : [modèle, x, z, quarts de tour, butin]. counters : [nom, usage, place du client, place et regard de l'employé] ;
 * usage vide : il ne vend que des cadeaux (`GIFTS`).
 * spots : [usage, x, z, regard]. shops : [nom, x, z, largeur, profondeur, rideau, standing] ; sans elles, tout le lieu est la boutique `salle`.
 * Un lieu à étages (l'hôtel, `tower` du quartier) : ascenseur et escalier prennent deux cases au milieu de chaque petit côté, ne rien y mettre.
 * Les identifiants et l'ordre des meubles d'une boutique sont figés. Tout ce qui n'est ni pièce ni porte est un mur.
 */
import { ASSETS, VENUES } from '../../../data';
import { cellCenter, INSIDE, inRect, rectCenter } from '../../query';
import type {
  AssetId, BuildingPlacement, Cell, CellRect, CoverLevel, Furniture, FurnitureLoot, HomeDef, HomeLevel, InteriorLayout, ModuleId, QuarterTurn, SheetLayout, TowerDef, Vec2, VenueLayout,
  VenueShop, VenueUse,
} from '../../types';
import { keepLayout } from '../home/interior';
import { ontoMap } from '../sheet';
import plans from './plans.json';

type Box = [x: number, z: number, w: number, d: number];
interface Plan {
  at?: [number, number]; size: [number, number]; door: number; back?: number;
  rooms: [ModuleId, ...Box][];
  doors: ['x' | 'z', number, number][];
  furniture: [AssetId, number, number, QuarterTurn, FurnitureLoot?][];
  counters: [string, VenueUse | null, [number, number], [number, number, number] | null][];
  spots: [VenueLayout['spots'][number]['use'], number, number, number][];
  shops?: [string, ...Box, Box | null, HomeLevel?][];
}
/** Meuble entre un employé et son client : guichet, kiosque. On se voit et on se parle par-dessus, quelle que soit la hauteur de son toit ou de ses barreaux. */
const servesOver = ({ counters }: Plan, x: number, z: number, w: number, d: number): boolean => counters.some(([, , [cx, cz], clerk]) => {
  if (!clerk) return false;
  const steps = 2 * Math.max(Math.abs(clerk[0] - cx), Math.abs(clerk[1] - cz));
  return Array.from({ length: steps + 1 }, (_, i) => ({ x: cx + 0.5 + ((clerk[0] - cx) * i) / steps, z: cz + 0.5 + ((clerk[1] - cz) * i) / steps })).some((p) => p.x > x && p.x < x + w && p.z > z && p.z < z + d);
});
const PLANS = plans as unknown as Record<string, Plan>;
export const hasPlan = (id: string): boolean => id in PLANS;

/** Où l'on se tient dehors, en mètres depuis l'emprise du bâtiment. */
const STEP = 0.8, YARD = 1;

/** Le dedans d'un lieu, posé sur son bâtiment. */
export function venueTower(b: BuildingPlacement): TowerDef {
  const { at: [ax, az] = [1, 1], size: [W, D], door, back } = PLANS[b.id], { cx, cz, w, d } = b.rect, flip = b.rot % 2 === 1, A = flip ? d : w, B = flip ? w : d;
  const turned = b.rot * (Math.PI / 2) + (b.angle ?? 0), sin = Math.sin(turned), cos = Math.cos(turned), middle = { x: cx + w / 2, z: cz + d / 2 };
  /** Du modèle, façade vers +Z, à la carte. */
  const place = (x: number, z: number): Vec2 => { const dx = x - A / 2, dz = z - B / 2; return { x: middle.x + dx * cos + dz * sin, z: middle.z - dx * sin + dz * cos }; };
  const tower: TowerDef = {
    id: b.id, venue: true, floors: 0, flats: 0, open: '', level: VENUES[b.id].level, rect: { cx: Math.round(cx), cz: Math.round(cz), w: (flip ? D : W) + 2, d: (flip ? W : D) + 2 },
    center: place(ax + W / 2, az + D / 2), angle: b.angle ?? 0, side: b.rot, door: place(ax + door + 0.5, B + STEP),
  };
  if (back !== undefined) tower.yard = place(ax + back + 0.5, -YARD);
  return tower;
}

/** Un rectangle du plan, façade en bas, tourné vers la vraie façade. */
function turnedBox({ rect, side }: Pick<TowerDef, 'rect' | 'side'>, [W, D]: readonly [number, number]) {
  return (x: number, z: number, w = 1, d = 1): CellRect => {
    const [u, v, a, b] = ([[x, z, w, d], [z, W - x - w, d, w], [W - x - w, D - z - d, w, d], [D - z - d, x, d, w]] as const)[side];
    return { cx: rect.cx + 1 + u, cz: rect.cz + 1 + v, w: a, d: b };
  };
}
/** De la case écrite dans `plans.json` à celle de la nappe. */
export const planCells = (tower: TowerDef) => { const box = turnedBox(tower, PLANS[tower.id].size); return (x: number, z: number): Cell => { const { cx, cz } = box(x, z); return { cx, cz }; }; };

/** `shafts` : ascenseur, escalier et porte de la cour d'un lieu à étages. */
export function venueSheet(tower: TowerDef, shafts?: Pick<SheetLayout, 'lift' | 'stairs' | 'back'>): SheetLayout {
  const plan = PLANS[tower.id], data = VENUES[tower.id], { rect, side } = tower, r: CellRect = { cx: rect.cx + 1, cz: rect.cz + 1, w: rect.w - 2, d: rect.d - 2 };
  const [W, D] = plan.size;
  const box = turnedBox(tower, plan.size);
  const cell = (x: number, z: number): Cell => { const { cx, cz } = box(x, z); return { cx, cz }; };
  const up = (x: number, z: number): Vec2 => ({ ...ontoMap(tower, cellCenter(cell(x, z))), level: INSIDE });
  const look = (turn: number): number => ((turn + side) * Math.PI) / 2 + tower.angle, turned = (rot: QuarterTurn): QuarterTurn => ((rot + side) % 4) as QuarterTurn;
  const across = (axis: 'x' | 'z'): 'x' | 'z' => (side % 2 ? (axis === 'x' ? 'z' : 'x') : axis);

  const rooms = plan.rooms.map(([module, ...b]) => ({ module, rect: box(...b) })), doors = plan.doors.map(([axis, x, z]) => ({ cell: cell(x, z), axis: across(axis) }));
  const walls: Cell[] = [];
  for (let cz = r.cz; cz < r.cz + r.d; cz++) for (let cx = r.cx; cx < r.cx + r.w; cx++) {
    if (!rooms.some((o) => inRect(cellCenter({ cx, cz }), o.rect)) && !doors.some((o) => o.cell.cx === cx && o.cell.cz === cz)) walls.push({ cx, cz });
  }
  const furniture = plan.furniture.map(([asset, x, z, rot, loot = null], index): Furniture => {
    const [w, d] = ASSETS[asset].cells.map((n) => Math.max(1, n)), flat = rot % 2 === 1;
    return { index, asset, rect: box(x, z, flat ? d : w, flat ? w : d), rot: turned(rot), cover: servesOver(plan, x, z, flat ? d : w, flat ? w : d) ? 'basse' : ASSETS[asset].cover as CoverLevel, loot };
  });
  const exit = { cell: cell(plan.door, D), at: up(plan.door, D - 1) }, nowhere = { rect: { ...exit.cell, w: 0, d: 0 }, at: exit.at };

  const shops = (plan.shops ?? [['salle', 0, 0, W, D, null] as [string, ...Box, null, HomeLevel?]]).map(([id, x, z, w, d, curtain, level = data.level]): VenueShop => {
    const interior = box(x, z, w, d), shutter: Cell[] = [], whole = curtain === null;
    if (curtain) for (let i = 0; i < curtain[2]; i++) for (let j = 0; j < curtain[3]; j++) shutter.push(cell(curtain[0] + i, curtain[1] + j));
    const door = whole ? exit.cell : shutter[Math.floor(shutter.length / 2)];
    // Devant le rideau, du côté de l'allée : la case d'en face, hors de la boutique.
    const outside = whole ? exit.at : { ...ontoMap(tower, cellCenter(beyond(interior, door))), level: INSIDE };
    const home: HomeDef = {
      id: `${tower.id}/0/${id}`, kind: 'commerce', level, streetId: null, interior, door, doorOutside: outside, window: door, windowOutside: tower.door, towerId: tower.id, floor: 0,
    };
    const has = (o: CellRect) => inRect(rectCenter(o), interior), of = <T>(list: readonly T[], where: (item: T) => Vec2) => list.filter((item) => inRect(where(item), interior));
    const layout: InteriorLayout = {
      homeId: home.id, level: home.level, rooms: rooms.filter((o) => has(o.rect)), walls: of(walls, cellCenter), doors: of(doors, (o) => cellCenter(o.cell)),
      furniture: furniture.filter((f) => has(f.rect)).map((f, index) => ({ ...f, index })), spots: [],
    };
    keepLayout(layout);
    return { id, name: data.shops?.[id] ?? data.name, home, shutter };
  });
  const venue: VenueLayout = {
    counters: plan.counters.map(([id, use, [x, z], clerk]) => ({ id, use: use ?? 'acheter', pos: up(x, z), clerk: clerk && { pos: up(clerk[0], clerk[1]), heading: look(clerk[2]) } })),
    shops, spots: plan.spots.map(([use, x, z, turn]) => ({ use, pos: up(x, z), heading: look(turn) })),
  };
  const out: SheetLayout = { towerId: tower.id, floor: 0, rect, interior: r, rooms, walls, doors, furniture, lift: nowhere, stairs: nowhere, exit, flats: [], shut: [], venue, ...(tower.floors > 0 && shafts) };
  if (plan.back !== undefined) out.back = { cell: cell(plan.back, -1), at: up(plan.back, 0) };
  return out;
}
/** La case de l'autre côté du rideau. */
function beyond(shop: CellRect, c: Cell): Cell {
  if (c.cx < shop.cx) return { cx: c.cx - 1, cz: c.cz };
  if (c.cx >= shop.cx + shop.w) return { cx: c.cx + 1, cz: c.cz };
  return { cx: c.cx, cz: c.cz < shop.cz ? c.cz - 1 : c.cz + 1 };
}
