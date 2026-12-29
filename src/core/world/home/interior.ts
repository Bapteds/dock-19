/**
 * Plan d'un intérieur : pièces, cloisons, portes et meubles, à leur vraie place sur la carte. Propriétaire : dev-monde.
 * Pur et gardé en mémoire : la graine vient de l'identifiant du bâtiment, jamais de `ctx.rng`. Grille, chemins, vues et
 * rendu lisent le même plan. Changer ce fichier change toutes les maisons : le faire avant qu'on y joue, pas après.
 */
import { ASSETS, HOMES, type ModulePiece } from '../../../data';
import { createRng, seedRng } from '../../rng';
import type { AssetId, Cell, CellRect, Furniture, HomeDef, HomeLevel, InteriorLayout, ModuleId, QuarterTurn } from '../../types';

/** Plus petit côté d'une pièce, et de celle où l'on entre. */
const MIN_SIDE = 2;
const MIN_FIRST = 3;

/**
 * Portes déplacées sous celle du modèle après que les plans ont servi. Le plan reste tiré avec l'ancienne (`cx`) : mêmes pièces,
 * mêmes numéros de meubles, qui sont dans les sauvegardes. `aside` : le meuble qui était derrière la nouvelle, et sa place. Comptés
 * depuis le coin de l'intérieur.
 */
const MOVED: Record<string, { cx: number; aside: { index: number; cz: number } }> = { tour_b_1: { cx: 6, aside: { index: 20, cz: 9 } } };

const cached = new Map<string, InteriorLayout>();
/** `grand` : grand appartement du dernier étage. Donné une fois, par `sheet.ts`, qui est toujours le premier à demander le plan d'un appartement. */
export function layoutOf(home: HomeDef, grand = false): InteriorLayout {
  let layout = cached.get(home.id);
  if (!layout) {
    const moved = MOVED[home.id], { cx, cz } = home.interior;
    layout = build(moved ? { ...home, door: { ...home.door, cx: cx + moved.cx } } : home, grand);
    if (moved) layout.furniture[moved.aside.index].rect.cz = cz + moved.aside.cz;
    cached.set(home.id, layout);
  }
  return layout;
}

/** Boutique d'un lieu : son plan est dessiné, pas tiré. Donné une fois, par `venue/layout.ts`. */
export const keepLayout = (layout: InteriorLayout): void => { cached.set(layout.homeId, layout); };

function seedOf(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return h | 0;
}
const has = (r: CellRect, x: number, z: number) => x >= r.cx && z >= r.cz && x < r.cx + r.w && z < r.cz + r.d;
/** Case de l'intérieur juste derrière une ouverture du mur extérieur. */
function inside(r: CellRect, c: Cell): Cell {
  return { cx: Math.max(r.cx, Math.min(r.cx + r.w - 1, c.cx)), cz: Math.max(r.cz, Math.min(r.cz + r.d - 1, c.cz)) };
}

interface Cut { axis: 'x' | 'z'; at: number; from: number; to: number }

// --- Meubles des appartements. Les maisons n'y ont pas droit : leurs numéros de meubles sont dans les sauvegardes. ---
const every = (asset: AssetId, from: HomeLevel = 'modeste'): ModulePiece['asset'] => {
  const levels = ['modeste', 'moyen', 'aise', 'luxe'] as const;
  return Object.fromEntries(levels.map((l) => [l, levels.indexOf(l) >= levels.indexOf(from) ? asset : null])) as ModulePiece['asset'];
};
const piece = (asset: ModulePiece['asset'], where: Where, chance = 1, loot: ModulePiece['loot'] = null, use: ModulePiece['use'] = null): FlatPiece => ({ asset, where, chance, loot, use });
/** `facade` : contre le mur de l'immeuble. */
type Where = ModulePiece['where'] | 'facade';
type FlatPiece = Omit<ModulePiece, 'where'> & { where: Where };
/** Avant les meubles de la pièce : le canapé d'angle prend la place de l'autre s'il tient. */
const FLAT_FIRST: Partial<Record<ModuleId, FlatPiece[]>> = { salon: [piece(every('imm_canape_angle', 'aise'), 'mur', 1, null, 'fauteuil')] };
/** Après. */
const FLAT_MORE: Partial<Record<ModuleId, FlatPiece[]>> = {
  salon: [piece(every('imm_baie_vitree', 'aise'), 'facade'), piece(every('imm_bar', 'luxe'), 'mur', 0.7)],
  salle_a_manger: [piece(every('imm_baie_vitree', 'aise'), 'facade'), piece(every('imm_bar', 'luxe'), 'mur', 0.5)],
  cuisine: [piece(every('imm_cuisine_ouverte', 'aise'), 'centre')],
  chambre_double: [piece(every('imm_baie_vitree', 'luxe'), 'facade')],
};
/** Plus petit salon, en cases, où un canapé d'angle laisse de la place au reste. */
const WIDE = 16;
/** Fouilles d'un appartement, au moins, et les meubles qu'on y ajoute s'il en manque. */
const LEAST = 3;
const SPARE: FlatPiece[] = [piece(every('commode_a'), 'mur', 1, 'rangement'), piece(every('armoire_a'), 'mur', 1, 'vetements'), piece(every('commode_a'), 'mur', 1, 'rangement')];
/** Grand appartement : toujours, dans la première pièce de la liste où cela tient, avant tout le reste. */
const GRAND: { piece: FlatPiece; rooms: ModuleId[] }[] = [
  { piece: piece(every('imm_grand_coffre'), 'mur', 1, 'coffre'), rooms: ['bureau', 'chambre_double', 'bibliotheque', 'galerie'] },
  { piece: piece(every('vitrine_art'), 'mur', 1, 'vitrine'), rooms: ['galerie', 'salon', 'salle_a_manger', 'entree'] },
  { piece: piece(every('imm_piano'), 'mur'), rooms: ['salon', 'salle_a_manger', 'galerie', 'bibliotheque'] },
  { piece: piece(every('imm_oeuvre'), 'accroche'), rooms: ['salon', 'galerie', 'bureau'] },
  { piece: piece(every('imm_grande_plante'), 'mur'), rooms: ['entree', 'salon', 'salle_a_manger'] },
];

function build(home: HomeDef, grand: boolean): InteriorLayout {
  const state = seedRng(seedOf(home.id));
  const rng = createRng(() => state);
  const { interior, level } = home;
  const entries = [inside(interior, home.door), inside(interior, home.window)];
  const target = HOMES.roomArea[level];

  // 1. Découpe : une cloison d'une case à la fois, jamais devant une ouverture.
  const rooms: CellRect[] = [], cuts: Cut[] = [];
  const split = (r: CellRect) => {
    const options: Cut[] = [];
    if (r.w * r.d > target) {
      for (const axis of ['x', 'z'] as const) {
        const start = axis === 'x' ? r.cx : r.cz, size = axis === 'x' ? r.w : r.d, other = axis === 'x' ? r.d : r.w;
        // On coupe en travers du plus long côté.
        if (size < other && Math.max(size, other) >= 2 * MIN_SIDE + 1) continue;
        for (let i = MIN_SIDE; i <= size - MIN_SIDE - 1; i++) {
          const at = start + i;
          if (entries.some((e) => has(r, e.cx, e.cz) && (axis === 'x' ? e.cx : e.cz) === at)) continue;
          // La pièce de la porte reste assez large pour un salon ou une boutique.
          const door = axis === 'x' ? entries[0].cx : entries[0].cz;
          if (has(r, entries[0].cx, entries[0].cz) && (door < at ? i : size - i - 1) < MIN_FIRST) continue;
          options.push({ axis, at, from: axis === 'x' ? r.cz : r.cx, to: axis === 'x' ? r.cz + r.d : r.cx + r.w });
        }
      }
    }
    if (!options.length) { rooms.push(r); return; }
    const mid = (c: Cut) => Math.abs(c.at + 0.5 - (c.axis === 'x' ? r.cx + r.w / 2 : r.cz + r.d / 2));
    // Proche du milieu, sans toujours y être.
    options.sort((a, b) => mid(a) - mid(b));
    const cut = options[rng.int(0, Math.min(options.length - 1, Math.max(0, Math.floor(options.length / 2))))];
    cuts.push(cut);
    if (cut.axis === 'x') {
      split({ ...r, w: cut.at - r.cx });
      split({ cx: cut.at + 1, cz: r.cz, w: r.cx + r.w - cut.at - 1, d: r.d });
    } else {
      split({ ...r, d: cut.at - r.cz });
      split({ cx: r.cx, cz: cut.at + 1, w: r.w, d: r.cz + r.d - cut.at - 1 });
    }
  };
  split({ ...interior });

  // 2. Une porte par cloison, entre deux pièces : tout se rejoint.
  const roomAt = (x: number, z: number) => rooms.findIndex((r) => has(r, x, z));
  const doors: InteriorLayout['doors'] = cuts.map(({ axis, at, from, to }) => {
    const spots: Cell[] = [];
    for (let i = from; i < to; i++) {
      const c = axis === 'x' ? { cx: at, cz: i } : { cx: i, cz: at };
      const a = axis === 'x' ? roomAt(at - 1, i) : roomAt(i, at - 1), b = axis === 'x' ? roomAt(at + 1, i) : roomAt(i, at + 1);
      if (a >= 0 && b >= 0) spots.push(c);
    }
    return { cell: rng.pick(spots), axis };
  });
  const isDoor = (x: number, z: number) => doors.some((d) => d.cell.cx === x && d.cell.cz === z);
  const walls: Cell[] = [];
  for (let z = interior.cz; z < interior.cz + interior.d; z++) {
    for (let x = interior.cx; x < interior.cx + interior.w; x++) if (roomAt(x, z) < 0 && !isDoor(x, z)) walls.push({ cx: x, cz: z });
  }

  // 3. Rôle de chaque pièce : celle de la porte d'abord, puis la plus petite, puis les autres dans l'ordre du plan.
  const plan = HOMES.plans[home.kind];
  const fits = (id: ModuleId, r: CellRect) => {
    const { min, max } = HOMES.modules[id], s = Math.min(r.w, r.d), l = Math.max(r.w, r.d);
    return s >= min[0] && l >= min[1] && s <= max[0] && l <= max[1];
  };
  const roles: (ModuleId | null)[] = rooms.map(() => null);
  const first = roomAt(entries[0].cx, entries[0].cz);
  const wanted = rooms.length >= 5 ? plan.bigDoor : plan.door;
  roles[first] = fits(wanted, rooms[first]) ? wanted : plan.door;
  const left = [...plan.rooms[level]];
  const open = rooms.map((_, i) => i).filter((i) => i !== first).sort((a, b) => rooms[b].w * rooms[b].d - rooms[a].w * rooms[a].d);
  // Les pièces les plus demandées prennent la place qui leur va ; une petite case devient une petite pièce.
  for (const id of [...left]) {
    const i = open.find((k) => roles[k] === null && fits(id, rooms[k]) && (id !== 'salle_de_bain' && id !== 'buanderie' && id !== 'dressing'));
    const small = [...open].reverse().find((k) => roles[k] === null && fits(id, rooms[k]));
    const pick = i ?? small;
    if (pick !== undefined) roles[pick] = id;
  }
  const spare = home.kind === 'commerce' ? 'reserve' : 'buanderie';
  const named = rooms.map((rect, i) => ({ module: roles[i] ?? (Math.min(rect.w, rect.d) >= 3 && home.kind === 'logement' ? 'chambre' : spare), rect }));

  // 4. Meubles : dos au mur, passages libres, et toujours un chemin partout.
  const furniture: Furniture[] = [];
  const spots: InteriorLayout['spots'] = [];
  const solid = new Set<number>();
  // Comptée depuis le bâtiment : juste partout sur la carte, positions négatives comprises.
  const key = (x: number, z: number) => (z - interior.cz + 1) * 1000 + x - interior.cx + 1;
  for (const w of walls) solid.add(key(w.cx, w.cz));
  const keep = new Set<number>();
  for (const c of [...entries, ...doors.flatMap(({ cell: { cx, cz }, axis }) => (
    axis === 'x' ? [{ cx: cx - 1, cz }, { cx: cx + 1, cz }] : [{ cx, cz: cz - 1 }, { cx, cz: cz + 1 }])), ...doors.map((d) => d.cell)]) keep.add(key(c.cx, c.cz));
  if (grand) for (const { piece: wanted, rooms: order } of GRAND) {
    const rank = (m: ModuleId) => (order.includes(m) ? order.indexOf(m) : order.length);
    [...named].sort((a, b) => rank(a.module) - rank(b.module)).some((room) => place(wanted, room.rect));
  }
  // Une maison des quartiers neufs, au ras du sol, a les meubles d'une maison.
  const flat = home.towerId !== undefined && home.floor !== 0;
  for (const room of named) {
    // Le canapé d'angle posé, l'autre n'a plus sa place.
    const seated = flat && room.rect.w * room.rect.d >= WIDE && (FLAT_FIRST[room.module] ?? []).filter((p) => place(p, room.rect)).length > 0;
    for (const item of HOMES.modules[room.module].pieces) if (!seated || item.use !== 'fauteuil') place(item, room.rect);
    if (flat) for (const item of FLAT_MORE[room.module] ?? []) place(item, room.rect);
  }
  // Un petit logement garde de quoi fouiller.
  if (flat) for (const item of SPARE) {
    if (furniture.filter((f) => f.loot).length >= LEAST) break;
    named.some((room) => place(item, room.rect));
  }
  if (!spots.length) spots.push({ pos: { x: entries[1].cx + 0.5, z: entries[1].cz + 0.5 }, heading: 0, use: 'travail' });
  return { homeId: home.id, level, rooms: named, walls, doors, furniture, spots };

  function place(piece: FlatPiece, room: CellRect): boolean {
    const asset = piece.asset[level];
    if (!asset || !rng.chance(piece.chance)) return false;
    for (const { rect, rot } of rng.shuffle(piece.where === 'centre' ? centred(asset, room) : along(asset, room))) {
      if (piece.where === 'facade' && !onFacade(rect, rot)) continue;
      if (piece.where === 'accroche') {
        if (!hangs(rect, rot) || furniture.some((f) => ASSETS[f.asset].size[1] > 1.3 && f.rect.cx === rect.cx && f.rect.cz === rect.cz)) continue;
      } else if (!canPut(asset, rect, rot, piece.loot !== null || piece.use !== null)) continue;
      const cover = piece.where === 'accroche' || ASSETS[asset].cover === 'mur' ? 'aucune' : ASSETS[asset].cover as Furniture['cover'];
      furniture.push({ index: furniture.length, asset, rect, rot, cover, loot: piece.loot });
      if (cover !== 'aucune') each(rect, (x, z) => { solid.add(key(x, z)); });
      if (piece.use) {
        const f = FACE[rot], c = standing(rect, rot, piece.use === 'lit');
        spots.push({ pos: { x: c.cx + 0.5, z: c.cz + 0.5 }, heading: Math.atan2(f.x, f.z), use: piece.use });
        // Réservée : aucun meuble posé ensuite ne la prend.
        keep.add(key(c.cx, c.cz));
      }
      return true;
    }
    return false;
  }
  /** Dos au mur de l'immeuble, celui de la fenêtre. */
  function onFacade(r: CellRect, rot: QuarterTurn): boolean {
    const f = FACE[rot], x = r.cx - f.x, z = r.cz - f.z;
    return f.x ? x === home.window.cx : z === home.window.cz;
  }
  /** Case libre où se tient celui qui s'en sert : devant le meuble, ou à côté d'un lit. Ni un passage ni la place d'un autre, si possible. */
  function standing(r: CellRect, rot: QuarterTurn, beside: boolean): Cell {
    const f = FACE[rot];
    const front = { cx: Math.floor(r.cx + r.w / 2 + f.x * (r.w / 2 + 0.5)), cz: Math.floor(r.cz + r.d / 2 + f.z * (r.d / 2 + 0.5)) };
    const free = [...(beside ? [] : [front]), ...around(r).map(([cx, cz]) => ({ cx, cz }))].filter((c) => isOpen(c.cx, c.cz));
    // `canPut` a vérifié qu'il en reste au moins une.
    return free.find((c) => !keep.has(key(c.cx, c.cz))) ?? free[0];
  }
  function isOpen(x: number, z: number): boolean {
    return has(interior, x, z) && !solid.has(key(x, z));
  }
  /** Vrai si le mur est plein derrière. */
  function hangs(r: CellRect, rot: QuarterTurn): boolean {
    const f = FACE[rot], x = r.cx - f.x, z = r.cz - f.z;
    return !isDoor(x, z) && !(x === home.door.cx && z === home.door.cz) && !(x === home.window.cx && z === home.window.cz);
  }
  function canPut(asset: AssetId, r: CellRect, rot: QuarterTurn, used: boolean): boolean {
    let ok = true;
    each(r, (x, z) => { ok &&= !solid.has(key(x, z)) && !furniture.some((f) => ASSETS[f.asset].cells[0] > 0 && has(f.rect, x, z) && f.asset !== 'tapis'); });
    if (!ok) return false;
    if (ASSETS[asset].cover === 'aucune') return true;
    each(r, (x, z) => { ok &&= !keep.has(key(x, z)); });
    if (!ok) return false;
    const f = FACE[rot], front: Cell[] = [];
    each(r, (x, z) => { if (!has(r, x + f.x, z + f.z)) front.push({ cx: x + f.x, cz: z + f.z }); });
    if (used && !front.some((c) => isOpen(c.cx, c.cz)) && !around(r).some(([x, z]) => isOpen(x, z))) return false;
    // Essai : tout ce qui est libre doit rester d'un seul tenant, et chaque meuble utile garder un accès.
    const added: number[] = [];
    each(r, (x, z) => { solid.add(key(x, z)); added.push(key(x, z)); });
    const reached = flood(), free = interior.w * interior.d - [...solid].length;
    const served = furniture.every((q) => q.loot === null || q.cover === 'aucune' || around(q.rect).some(([x, z]) => reached.has(key(x, z))));
    for (const k of added) solid.delete(k);
    return reached.size === free && served;
  }
  function flood(): Set<number> {
    const seen = new Set([key(entries[0].cx, entries[0].cz)]), queue = [entries[0]];
    for (const c of queue) {
      for (const f of FACE) {
        const x = c.cx + f.x, z = c.cz + f.z;
        if (isOpen(x, z) && !seen.has(key(x, z))) { seen.add(key(x, z)); queue.push({ cx: x, cz: z }); }
      }
    }
    return seen;
  }
  function along(asset: AssetId, room: CellRect): { rect: CellRect; rot: QuarterTurn }[] {
    const out: { rect: CellRect; rot: QuarterTurn }[] = [];
    for (const rot of [0, 1, 2, 3] as const) {
      const [w, d] = size(asset, rot);
      if (w > room.w || d > room.d) continue;
      if (rot % 2 === 0) for (let x = room.cx; x + w <= room.cx + room.w; x++) out.push({ rot, rect: { cx: x, cz: rot === 0 ? room.cz : room.cz + room.d - d, w, d } });
      else for (let z = room.cz; z + d <= room.cz + room.d; z++) out.push({ rot, rect: { cx: rot === 1 ? room.cx : room.cx + room.w - w, cz: z, w, d } });
    }
    return out;
  }
  function centred(asset: AssetId, room: CellRect): { rect: CellRect; rot: QuarterTurn }[] {
    const rot = room.w >= room.d ? 0 : 1, [w, d] = size(asset, rot);
    return w > room.w || d > room.d ? [] : [{ rot, rect: { cx: room.cx + Math.floor((room.w - w) / 2), cz: room.cz + Math.floor((room.d - d) / 2), w, d } }];
  }
}

const FACE = [{ x: 0, z: 1 }, { x: 1, z: 0 }, { x: 0, z: -1 }, { x: -1, z: 0 }];
function size(asset: AssetId, rot: QuarterTurn): [number, number] {
  const [w, d] = ASSETS[asset].cells.map((n) => Math.max(1, n));
  return rot % 2 ? [d, w] : [w, d];
}
function each(r: CellRect, visit: (x: number, z: number) => void): void {
  for (let z = r.cz; z < r.cz + r.d; z++) for (let x = r.cx; x < r.cx + r.w; x++) visit(x, z);
}
/** Cases qui touchent le rectangle par un côté. */
function around(r: CellRect): [number, number][] {
  const out: [number, number][] = [];
  for (let x = r.cx; x < r.cx + r.w; x++) out.push([x, r.cz + r.d], [x, r.cz - 1]);
  for (let z = r.cz; z < r.cz + r.d; z++) out.push([r.cx + r.w, z], [r.cx - 1, z]);
  return out;
}
