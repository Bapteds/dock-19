/**
 * Nappes d'étage : l'intérieur d'un immeuble où l'on monte. Propriétaire : dev-monde.
 * Un seul étage existe à la fois (`homes.sheet`). Son plan est droit dans son propre repère, puis posé sur l'immeuble avec son vrai angle :
 * les gens y ont leur vraie place sur la carte, et seule une petite grille à part tourne avec les murs. Qui s'y trouve porte `pos.level = INSIDE + étage` : la rue
 * ne le voit pas, ne le touche pas et ne le bloque pas, et lui non plus. Même règle que les ponts (`apart`).
 * Pur et gardé en mémoire : la graine vient de l'identifiant du logement, `<immeuble>/<étage>/<porte>`.
 */
import { CELL_KINDS } from '../types';
import type { AddedObject, Cell, CellRect, FloorSheet, Furniture, GameState, HomeDef, MapDef, SheetLayout, TowerDef, Vec2 } from '../types';
import { cellCenter, INSIDE } from '../query';
import { furnishHall, furnishLanding } from './home/decor';
import { layoutOf } from './home/interior';
import { venueSheet } from './venue/layout';

/** Largeur du palier, et de la cabine ou de l'escalier à chacun de ses bouts. */
const LANDING = 2, SHAFT = 2;
/** Palier de secours : ses cases contre l'escalier, prises sur la rangée côté cour. */
const RESCUE = 3;
/** Où l'on se tient dans la cour, en mètres depuis le mur. */
const YARD = 1;
const DOORS = 'abcd';

/** Un point du plan à sa vraie place sur la carte. */
export function ontoMap(t: Pick<TowerDef, 'rect' | 'center' | 'angle'>, p: Vec2): Vec2 {
  const dx = p.x - t.rect.cx - t.rect.w / 2, dz = p.z - t.rect.cz - t.rect.d / 2, c = Math.cos(t.angle), s = Math.sin(t.angle);
  return { x: t.center.x + dx * c + dz * s, z: t.center.z - dx * s + dz * c };
}
/** Le contraire. */
export function ontoPlan(t: Pick<TowerDef, 'rect' | 'center' | 'angle'>, p: Vec2): Vec2 {
  const dx = p.x - t.center.x, dz = p.z - t.center.z, c = Math.cos(t.angle), s = Math.sin(t.angle);
  return { x: t.rect.cx + t.rect.w / 2 + dx * c - dz * s, z: t.rect.cz + t.rect.d / 2 + dx * s + dz * c };
}

export const floorOf = (p: Vec2): number | null => ((p.level ?? 0) >= INSIDE ? p.level! - INSIDE : null);
export const towerById = (map: MapDef, id: string | null | undefined): TowerDef | null => map.towers.find((t) => t.id === id) ?? null;
/** « Hall », « 1er étage », « 2e étage ». */
export const floorName = (floor: number): string => (floor === 0 ? 'Hall' : floor < 0 ? `Sous-sol ${-floor}` : `${floor}${floor === 1 ? 'er' : 'e'} étage`);

const layouts = new Map<string, SheetLayout>();
let dressed: { stamp: string; plan: SheetLayout } | null = null;
/** Plan d'un étage, 0 = le hall. Le même à chaque visite. `added` : objets posés par le joueur, comptés comme des meubles. */
export function sheetLayout(tower: TowerDef, floor: number, added: Readonly<Record<string, AddedObject[]>> = {}): SheetLayout {
  const key = `${tower.id}/${floor}`;
  let plan = layouts.get(key);
  if (!plan) layouts.set(key, (plan = build(tower, floor)));
  const more = plan.flats.flatMap((f) => added[f.id] ?? []);
  if (!more.length) return plan;
  const stamp = `${key}:${more.map((o) => o.id).join()}`;
  if (dressed?.stamp !== stamp) dressed = { stamp, plan: { ...plan, furniture: [...plan.furniture, ...more.map((o, i): Furniture => ({ index: plan.furniture.length + i, asset: o.asset, rect: o.rect, rot: o.rot, cover: o.cover, loot: null }))] } };
  return dressed.plan;
}

/** Repère du plan : `u` le long du palier, `v` en travers. `front` : la rue est du côté des grands `v`. */
function frameOf({ rect, side }: Pick<TowerDef, 'rect' | 'side'>) {
  const r: CellRect = { cx: rect.cx + 1, cz: rect.cz + 1, w: rect.w - 2, d: rect.d - 2 }, flip = side % 2 === 1, W = flip ? r.d : r.w, D = flip ? r.w : r.d;
  const cell = (u: number, v: number): Cell => (flip ? { cx: r.cx + v, cz: r.cz + u } : { cx: r.cx + u, cz: r.cz + v });
  return { r, flip, W, D, cell, front: side < 2 };
}
/** Au pied de l'échelle de secours, dans la cour. La porte de derrière du hall donne au même endroit. */
export function yardOf(tower: Pick<TowerDef, 'rect' | 'center' | 'angle' | 'side'>): Vec2 {
  const { W, D, cell, front, flip } = frameOf(tower), p = cellCenter(cell(W - 2, front ? -1 : D)), out = (front ? -1 : 1) * (0.5 + YARD);
  return ontoMap(tower, flip ? { x: p.x + out, z: p.z } : { x: p.x, z: p.z + out });
}

/** Le logement d'une maison des quartiers neufs (`TowerDef.house`) : son plan entier, au ras du sol. */
export const houseId = (towerId: string): string => `${towerId}/0/maison`;
const windows = new Map<string, Vec2>();
/** Sous sa fenêtre, dans la rue. Donné une fois par `city.ts`, qui seul connaît le sol autour. */
export const placeWindow = (towerId: string, at: Vec2): void => { windows.set(towerId, at); };

function build(tower: TowerDef, floor: number): SheetLayout {
  const { rect } = tower, frame = frameOf(tower), { r, flip, W, D, cell, front } = frame, mats: { u: number; side: number }[] = [], grand = !!tower.grand && floor === tower.floors, count = grand ? 2 : tower.flats;
  const area = (u: number, v: number, w: number, d: number): CellRect => { const c = cell(u, v); return flip ? { ...c, w: d, d: w } : { ...c, w, d }; };
  const up = (p: Vec2): Vec2 => ({ ...ontoMap(tower, p), level: INSIDE + floor });
  const middle = Math.floor((D - LANDING) / 2), walls: Cell[] = [];
  // Rangée côté cour : 0 pour `a` et `c`, 1 pour `b` et `d`.
  const rear = front ? 0 : 1, rescue = tower.yard ? RESCUE + 1 : 0, wayOut = { cell: cell(W - 2, front ? -1 : D), at: up(cellCenter(cell(W - 2, front ? 0 : D - 1))) };
  const at = (u: number): Vec2 => { const a = cellCenter(cell(u, middle)), b = cellCenter(cell(u, middle + LANDING - 1)); return up({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }); };
  const base = {
    towerId: tower.id, floor, rect, interior: r, lift: { rect: area(0, middle, SHAFT, LANDING), at: at(SHAFT) }, stairs: { rect: area(W - SHAFT, middle, SHAFT, LANDING), at: at(W - SHAFT - 1) },
  };
  const out: SheetLayout = { ...base, exit: null, rooms: [], walls, doors: [], furniture: [], flats: [], shut: [] };
  if (tower.venue && floor === 0) return venueSheet(tower, { lift: base.lift, stairs: base.stairs, back: wayOut });
  if (tower.house) {
    // Les mêmes murs, meubles et habitants qu'une maison de l'ancienne ville. Sa porte et sa fenêtre donnent dans la rue : on y passe par `home/active.ts`.
    const mid = Math.floor(W / 2), door = cell(mid, front ? D : -1), windowOutside = windows.get(tower.id)!, w = ontoPlan(tower, windowOutside);
    const window = { cx: Math.max(rect.cx, Math.min(rect.cx + rect.w - 1, Math.floor(w.x))), cz: Math.max(rect.cz, Math.min(rect.cz + rect.d - 1, Math.floor(w.z))) };
    const home: HomeDef = { id: houseId(tower.id), kind: 'logement', level: tower.level, streetId: null, interior: r, door, doorOutside: tower.door, window, windowOutside, towerId: tower.id, floor: 0 };
    const { rooms, walls: inner, doors, furniture } = layoutOf(home), exit = { cell: door, at: up(cellCenter(cell(mid, front ? D - 1 : 0))) }, nowhere = { rect: { ...door, w: 0, d: 0 }, at: exit.at };
    return { ...base, lift: nowhere, stairs: nowhere, exit, rooms, walls: inner, doors, furniture, flats: [{ id: home.id, home, open: true }], shut: [] };
  }
  if (floor === 0) {
    const mid = Math.floor(W / 2), v = front ? D : -1, inner = cellCenter(cell(mid, front ? D - 1 : 0));
    out.exit = { cell: cell(mid, v), at: up(inner) };
    if (tower.yard) out.back = wayOut;
    out.rooms.push({ module: 'entree', rect: r });
    furnishHall(tower, frame, out, up);
    return out;
  }
  out.rooms.push({ module: 'entree', rect: area(0, middle, W, LANDING) });
  const deep = [middle - 1, D - middle - LANDING - 1], perSide = Math.ceil(count / 2);
  for (let side = 0; side < 2; side++) for (let u = 0; u < W; u++) walls.push(cell(u, side ? middle + LANDING : middle - 1));
  if (rescue) {
    const v0 = rear ? middle + LANDING + 1 : 0, gap = cell(W - RESCUE, rear ? middle + LANDING : middle - 1);
    out.ladder = wayOut;
    out.rooms.push({ module: 'entree', rect: area(W - RESCUE, v0, RESCUE, deep[rear]) });
    for (let v = 0; v < deep[rear]; v++) walls.push(cell(W - rescue, v0 + v));
    walls.splice(walls.findIndex((c) => c.cx === gap.cx && c.cz === gap.cz), 1);
    out.doors.push({ cell: gap, axis: flip ? 'x' : 'z' });
  }
  for (let i = 0; i < count; i++) {
    // Dernier étage d'un immeuble de standing : le grand appartement, porte `a`, prend toute la rangée côté rue.
    const side = grand ? (i ? rear : 1 - rear) : i % 2, k = Math.floor(i / 2), n = side ? count - perSide : perSide, long = side === rear ? W - rescue : W;
    const wide = Math.floor((long - (n - 1)) / n), u0 = k * (wide + 1), w = k === n - 1 ? long - u0 : wide;
    const v0 = side ? middle + LANDING + 1 : 0, d = deep[side], flat = area(u0, v0, w, d);
    if (k > 0) for (let v = 0; v < d; v++) walls.push(cell(u0 - 1, v0 + v));
    // La porte évite la cabine et l'escalier ; la fenêtre lui fait face, sur le mur de l'immeuble.
    const du = Math.max(SHAFT, Math.min(W - SHAFT - 1, u0 + Math.floor(w / 2))), door = cell(du, side ? middle + LANDING : middle - 1), window = cell(du, side ? D : -1);
    mats.push({ u: du, side });
    const id = `${tower.id}/${floor}/${DOORS[i]}`, open = tower.doors ? tower.doors.includes(`${floor}/${DOORS[i]}`) : tower.open.includes(DOORS[i]);
    const landing = cellCenter(cell(du, side ? middle + LANDING - 1 : middle));
    const home: HomeDef = {
      id, kind: 'logement', level: grand && !i ? 'luxe' : tower.level, streetId: null, interior: flat, door, doorOutside: up(landing), window, windowOutside: ontoMap(tower, cellCenter(window)),
      towerId: tower.id, floor,
    };
    out.flats.push({ id, home, open });
    if (!open) {
      const o = side ? -1 : 1;
      out.shut.push({ id, rect: flat, door, out: flip ? { x: o, z: 0 } : { x: 0, z: o } });
      continue;
    }
    const inside = layoutOf(home, grand), n0 = out.furniture.length;
    out.rooms.push(...inside.rooms);
    walls.push(...inside.walls);
    out.doors.push(...inside.doors, { cell: door, axis: flip ? 'x' : 'z' });
    out.furniture.push(...inside.furniture.map((f) => ({ ...f, index: n0 + f.index })));
    const w0 = walls.findIndex((c) => c.cx === door.cx && c.cz === door.cz);
    walls.splice(w0, 1);
  }
  furnishLanding(tower, frame, out, middle, mats, rescue ? { u: W - RESCUE, side: rear } : null);
  return out;
}

const CODE = Object.fromEntries(CELL_KINDS.map((kind, i) => [kind, i])) as Record<string, number>;
/** Cases d'un étage, dans l'ordre des lignes de `tower.rect`. `shut` : portes fermées, pleines comme un mur. */
export function sheetCells(plan: SheetLayout, shut: readonly Cell[] = []): Uint8Array {
  const { rect: o } = plan, cells = new Uint8Array(o.w * o.d).fill(CODE.mur);
  const fill = (b: CellRect, code: number) => { for (let z = b.cz; z < b.cz + b.d; z++) for (let x = b.cx; x < b.cx + b.w; x++) cells[(z - o.cz) * o.w + x - o.cx] = code; };
  // Logements fermés : pleins. On n'y entre pas, on n'y voit pas.
  for (const { rect } of plan.rooms) fill(rect, CODE.libre);
  for (const { cell } of plan.doors) fill({ ...cell, w: 1, d: 1 }, CODE.libre);
  for (const c of plan.walls) fill({ ...c, w: 1, d: 1 }, CODE.mur);
  // Rideau levé : la boutique est ouverte sur l'allée.
  for (const { shutter } of plan.venue?.shops ?? []) for (const c of shutter) fill({ ...c, w: 1, d: 1 }, CODE.libre);
  for (const c of shut) fill({ ...c, w: 1, d: 1 }, CODE.mur);
  for (const f of plan.furniture) if (f.cover !== 'aucune') fill(f.rect, CODE[f.cover]);
  fill(plan.lift.rect, CODE.mur);
  fill(plan.stairs.rect, CODE.mur);
  return cells;
}

/** L'étage ouvert en ce moment, ou null. */
export function sheetOf(state: GameState, map: MapDef): { sheet: FloorSheet; tower: TowerDef; plan: SheetLayout } | null {
  const sheet = state.homes.sheet, tower = sheet && towerById(map, sheet.towerId);
  return sheet && tower ? { sheet, tower, plan: sheetLayout(tower, sheet.floor, state.homes.added) } : null;
}
