/** Dans un bâtiment ou un lieu public, la mini-carte montre le plan : les pièces déjà vues, et toujours la sortie. */
import { pinToEdge, toMap } from '../../core/nav';
import { cellCenter, civicOf, distance, inRect, onPlacement, rectCenter, rectDistance } from '../../core/query';
import type { Cell, CellRect, CivicRoomId, GameState, HomeDef, MapView, ModuleId, SheetLayout, TowerDef, Vec2, VenueUse } from '../../core/types';
import { civicLayout, floorName, floorOf, fromHome, homeById, inHome, interiorOf, ontoMap, ontoPlan, sheetLayout, sheetOf, streetHomesOf, towerById, venueById } from '../../core/world';
import { HOMES } from '../../data';
import { siteName } from '../places';
import { store } from '../store';
import { HOME_NAMES } from '../text';
import { C } from './base';
import { isCurtained } from '../../core/world/venue/facts';
import { label, mark, widthOf, type Look, type Sign } from './marks';

type G = CanvasRenderingContext2D;
/** Pièces des lieux publics. Celles des maisons ont leur nom dans `homes.json`. */
const CIVIC_ROOMS: Record<CivicRoomId, string> = {
  accueil: 'Accueil', bureaux: 'Bureaux', interrogatoire: 'Interrogatoire', garde_a_vue: 'Garde à vue', salle_audience: 'Salle d\'audience', attente: 'Salle d\'attente',
  cellules: 'Cellules', refectoire: 'Réfectoire', cour: 'Cour', parloir: 'Parloir', atelier_prison: 'Atelier', infirmerie_prison: 'Infirmerie', poste_garde: 'Poste de garde',
};
interface Layout {
  /** Clé dans `nav.rooms` : la maison, le lieu public, ou l'étage, `<immeuble>/<étage>`. */
  key: string;
  rooms: { name: string; rect: CellRect }[];
  doors: { cell: Cell }[];
}
export interface Inside {
  /** null pour la prison, qui n'a pas de bâtiment. */
  buildingId: string | null;
  name: string;
  /** Murs compris. */
  rect: CellRect;
  /** Pièce unique, sans plan. */
  room: CellRect | null;
  layout: Layout | null;
  exits: { pos: Vec2; window: boolean; /** À la place de « Sortie 12 m ». */ name?: string }[];
  /** Étage d'un immeuble, 0 = le hall. Le plan est droit dans son repère : `place` le pose sur la carte, tourné comme les murs, `back` fait l'inverse. */
  floor?: number;
  /** Une maison des quartiers neufs : ni hall ni étages. */
  house?: true;
  place?: (p: Vec2) => Vec2;
  back?: (p: Vec2) => Vec2;
  /** Ascenseur et escalier : leur cage. Échelle : devant sa fenêtre. */
  ways?: { rect: CellRect; sign: Sign }[];
  /** Lieu de tous les jours : ses comptoirs, chacun avec son usage. Fermé : on le dit sous la carte. */
  venueId?: string;
  counters?: { pos: Vec2; look: Pick<Look, 'icon' | 'sign'> }[];
}
/** Pièces d'un lieu : ni logement ni palier. Les autres gardent leur nom de `homes.json`. */
const VENUE_ROOMS: Partial<Record<ModuleId, string>> = { entree: 'Accueil', salon: 'Salle', salle_a_manger: 'Salle', galerie: 'Salle', boutique: 'Magasin', chambre: 'Soins', salle_de_bain: 'Vestiaire' };
/** Le signe d'un comptoir : ce qu'on y fait. */
const COUNTERS: Record<VenueUse, Pick<Look, 'icon' | 'sign'>> = {
  manger: { sign: 'couverts' }, danser: { sign: 'musique' }, entrainer: { sign: 'haltere' }, laver: { icon: 'valide' }, soigner: { icon: 'soigner' }, chambre: { sign: 'lit' },
  acheter: { sign: 'sac' }, voiture: { icon: 'volant' }, blanchir: { icon: 'argent' }, epave: { icon: 'pieces' }, telephone: { icon: 'telephone' },
};
/** Le dedans d'un lieu : boutiques, comptoirs, sorties. Un rideau baissé ne montre pas d'ouverture. */
function venuePlan(s: GameState, tower: TowerDef, plan: SheetLayout): Inside {
  const { shops, counters } = plan.venue!, several = shops.length > 1;
  const nameOf = (r: CellRect, module: ModuleId): string => (several && shops.find((x) => inRect(rectCenter(r), x.home.interior))?.name) || (several && module === 'galerie' ? 'Allée' : VENUE_ROOMS[module] ?? HOMES.modules[module].name);
  const shafts: Inside['ways'] = [{ rect: plan.lift.rect, sign: 'ascenseur' }, { rect: plan.stairs.rect, sign: 'escalier' }];
  return {
    buildingId: tower.id, venueId: tower.id, name: venueById(store.api.map, tower.id)?.name ?? 'Lieu', rect: plan.rect, room: null, floor: 0,
    place: (p) => ontoMap(tower, p), back: (p) => ontoPlan(tower, p),
    layout: { key: `${tower.id}/0`, rooms: plan.rooms.map((r) => ({ name: nameOf(r.rect, r.module), rect: r.rect })), doors: [...plan.doors, ...shops.filter((x) => !isCurtained(s, x)).flatMap((x) => x.shutter.map((cell) => ({ cell })))] },
    exits: [...(plan.exit ? [{ pos: plan.exit.at, window: false, name: 'Sortie' }] : []), ...(plan.back ? [{ pos: plan.back.at, window: false, name: 'Derrière' }] : [])],
    ways: shafts.filter((x) => x.rect.w > 0), counters: counters.map((c) => ({ pos: c.pos, look: COUNTERS[c.use] })),
  };
}
/** Une maison des quartiers neufs : son plan est à part comme un étage, mais on la lit comme une autre maison. */
function housePlan(s: GameState, tower: TowerDef, plan: SheetLayout): Inside {
  const home = plan.flats[0]?.home, key = `${tower.id}/0`, exits: Inside['exits'] = plan.exit ? [{ pos: plan.exit.at, window: false }] : [];
  if (home && seesWindow(s, key, home, plan.rooms)) exits.push({ pos: fromHome(store.api.map, home, cellCenter(home.window)), window: true });
  return {
    buildingId: tower.id, name: HOME_NAMES[tower.level], rect: plan.rect, room: null, floor: 0, house: true, exits,
    place: (p) => ontoMap(tower, p), back: (p) => ontoPlan(tower, p),
    layout: { key, rooms: plan.rooms.map((r) => ({ name: HOMES.modules[r.module].name, rect: r.rect })), doors: plan.doors },
  };
}
/** La fenêtre est une sortie aussi : dès qu'il en vient, ou qu'il a vu la pièce où elle donne. */
const seesWindow = (s: GameState, key: string, home: HomeDef, rooms: readonly { rect: CellRect }[]): boolean =>
  s.homes.active?.enteredBy === 'fenetre' || rooms.some((r, i) => (s.nav.rooms[key] ?? []).includes(i) && rectDistance(cellCenter(home.window), r.rect) < 1);
/** L'étage ouvert : palier, logements, et par où en partir. */
function floorPlan(s: GameState): Inside | null {
  const open = sheetOf(s, store.api.map);
  if (!open) return null;
  const { plan, tower, sheet: { floor } } = open;
  if (plan.venue) return venuePlan(s, tower, plan);
  if (tower.house) return housePlan(s, tower, plan);
  const flats = plan.flats.filter((f) => f.open);
  // Les pièces d'un logement ont leur nom ; le reste est à tout le monde.
  const nameOf = (r: CellRect, i: number, module: keyof typeof HOMES.modules) => (flats.some((f) => inRect(rectCenter(r), f.home.interior)) ? HOMES.modules[module].name : i === 0 ? (floor ? 'Palier' : 'Hall') : 'Palier de secours');
  const at = (cell: Cell): CellRect => ({ ...cell, w: 1, d: 1 });
  return {
    buildingId: tower.id, name: floorName(floor), rect: plan.rect, room: null, floor,
    place: (p) => ontoMap(tower, p), back: (p) => ontoPlan(tower, p),
    // Toutes les portes du palier se ressemblent : rien ne dit lesquelles s'ouvrent.
    layout: { key: `${tower.id}/${floor}`, rooms: plan.rooms.map((r, i) => ({ name: nameOf(r.rect, i, r.module), rect: r.rect })), doors: [...plan.doors, ...plan.shut.map((x) => ({ cell: x.door }))] },
    exits: [...(plan.exit ? [{ pos: plan.exit.at, window: false, name: 'Rue' }] : []), ...(plan.back ? [{ pos: plan.back.at, window: false, name: 'Cour' }] : [])],
    ways: [{ rect: plan.lift.rect, sign: 'ascenseur' }, { rect: plan.stairs.rect, sign: 'escalier' }, ...(plan.ladder ? [{ rect: at(plan.ladder.cell), sign: 'echelle' as const }] : [])],
  };
}
/** Le bâtiment où il se trouve, null dehors. */
export function insideOf(s: GameState, p: Vec2): Inside | null {
  if (floorOf(p) !== null) return floorPlan(s);
  const { map } = store.api, civic = civicOf(s), place = civic && map.civics.find((c) => c.id === civic);
  if (place) {
    const { rooms, doors } = civicLayout(place.id);
    return {
      buildingId: place.buildingId, name: place.name, rect: place.rect, room: rooms.length ? null : place.interior, exits: [{ pos: cellCenter(place.door), window: false }],
      layout: rooms.length ? { key: place.id, rooms: rooms.map((r) => ({ name: CIVIC_ROOMS[r.room], rect: r.rect })), doors } : null,
    };
  }
  const id = s.homes.active?.enteredBy != null ? s.homes.active.homeId : null;
  const home = id ? homeById(map, id) : streetHomesOf(map).find((h) => inHome(map, h, p)) ?? null;
  // `towerId` : le bâtiment d'une maison des quartiers neufs, d'une boutique de lieu ou d'un appartement, posé de biais. Leur plan est à part, dans son propre repère.
  const shellOf = home && map.buildings.find((b) => b.id === (home.towerId ?? home.id)), walls = shellOf && onPlacement(shellOf, p) ? shellOf.rect : null, tower = home?.towerId === undefined ? null : towerById(map, home.towerId);
  if (walls && tower) return tower.house ? housePlan(s, tower, sheetLayout(tower, 0)) : null;
  if (home && walls) {
    const exits = [{ pos: cellCenter(home.door), window: false }];
    const plan = interiorOf(map, home.id);
    if (seesWindow(s, home.id, home, plan?.rooms ?? [])) exits.push({ pos: cellCenter(home.window), window: true });
    return { buildingId: home.id, name: home.kind === 'commerce' ? 'Boutique' : HOME_NAMES[home.level], rect: walls, room: null, layout: plan && { key: home.id, rooms: plan.rooms.map((r) => ({ name: HOMES.modules[r.module].name, rect: r.rect })), doors: plan.doors }, exits };
  }
  // Un coup du dehors n'est pas une pièce, et celui d'un immeuble a le plan de son lieu.
  const { heist, sites } = map;
  const plain = [{ ...heist, name: 'Épicerie de nuit' }, ...sites.filter((x) => !x.outdoor && !x.towerId).map((x) => ({ ...x, name: siteName(x.id) }))].find((x) => inRect(p, x.interior));
  const shell = plain && map.buildings.find((b) => b.id === plain.buildingId)?.rect;
  if (!plain || !shell) return null;
  return { buildingId: plain.buildingId, name: plain.name, rect: shell, room: plain.interior, layout: null, exits: doorways(plain.doors) };
}
/** Une porte large tient sur plusieurs cases voisines : une seule sortie, en son milieu. */
function doorways(cells: Cell[]): Inside['exits'] {
  const groups: Cell[][] = [];
  for (const c of cells) {
    const near = groups.find((g) => g.some((o) => Math.abs(o.cx - c.cx) + Math.abs(o.cz - c.cz) === 1));
    if (near) near.push(c); else groups.push([c]);
  }
  return groups.map((g) => ({ pos: { x: g.reduce((n, c) => n + c.cx + 0.5, 0) / g.length, z: g.reduce((n, c) => n + c.cz + 0.5, 0) / g.length }, window: false }));
}
/** Mètres montrés en largeur : la maison tient, avec un peu de rue autour. La prison, trop grande, défile avec lui. */
export const planSpan = ({ rect }: Inside): number => Math.min(32, Math.max(13, Math.hypot(rect.w, rect.d) * 1.15));

export function drawPlan(g: G, s: GameState, view: MapView, at: Inside, me: Vec2, u: number): void {
  const { layout, rect, place } = at, on = (p: Vec2) => toMap(view, place ? place(p) : p), here = at.back ? at.back(me) : me, seen = layout ? s.nav.rooms[layout.key] ?? [] : [];
  g.fillStyle = C.vide;
  g.fillRect(0, 0, view.width, view.height);
  const poly = (r: CellRect, inset = 0) => {
    g.beginPath();
    for (const [i, [x, z]] of [[r.cx + inset, r.cz + inset], [r.cx + r.w - inset, r.cz + inset], [r.cx + r.w - inset, r.cz + r.d - inset], [r.cx + inset, r.cz + r.d - inset]].entries()) {
      const p = on({ x: x!, z: z! });
      if (i) g.lineTo(p.x, p.y); else g.moveTo(p.x, p.y);
    }
    g.closePath();
  };
  poly(rect);
  g.fillStyle = '#1b1f28';
  g.fill();
  g.strokeStyle = C.arete;
  g.lineWidth = 2 * u;
  g.stroke();
  const rooms = layout ? layout.rooms.filter((_, i) => seen.includes(i)) : at.room ? [{ name: '', rect: at.room }] : [];
  for (const r of rooms) {
    poly(r.rect);
    g.fillStyle = inRect(here, r.rect) ? '#5d687a' : '#414a59';
    g.fill();
    g.strokeStyle = C.gris;
    g.lineWidth = 1.6 * u;
    g.stroke();
  }
  // Portes : une ouverture claire, seulement au bord d'une pièce vue.
  const touches = (p: Vec2) => rooms.some((r) => p.x > r.rect.cx - 1 && p.z > r.rect.cz - 1 && p.x < r.rect.cx + r.rect.w + 1 && p.z < r.rect.cz + r.rect.d + 1);
  g.lineCap = 'butt';
  for (const { cell } of layout?.doors ?? []) {
    const c = cellCenter(cell);
    if (!touches(c)) continue;
    poly({ cx: cell.cx, cz: cell.cz, w: 1, d: 1 }, 0.02);
    g.fillStyle = '#5d687a';
    g.fill();
  }
  for (const w of at.ways ?? []) {
    poly(w.rect, 0.08);
    g.fillStyle = '#2b3240';
    g.fill();
    g.strokeStyle = C.contour;
    g.lineWidth = 1.2 * u;
    g.stroke();
    const p = on(rectCenter(w.rect));
    mark(g, { shape: 'icone', sign: w.sign, color: C.contour, size: 0.95 }, p.x, p.y, u);
  }
  // Les comptoirs des pièces vues. Quatre caisses côte à côte : un signe sur deux au plus.
  const drawn: { x: number; y: number }[] = [];
  for (const c of at.counters ?? []) {
    const p = on(at.back ? at.back(c.pos) : c.pos);
    if (!touches(at.back ? at.back(c.pos) : c.pos) || drawn.some((o) => Math.hypot(o.x - p.x, o.y - p.y) < 22 * u)) continue;
    drawn.push(p);
    mark(g, { shape: 'icone', ...c.look, color: C.contour, size: 0.9 }, p.x, p.y, u);
  }
  const outs = at.exits.map((x) => pinToEdge(view, toMap(view, x.pos), 15 * u));
  for (const r of rooms) {
    if (!r.name) continue;
    const { name } = r, p = on(rectCenter(r.rect)), size = 10.5 * u;
    // Le nom de la pièce où il est passerait sous la flèche ou sous le trajet : la bande du dessous le donne.
    if ((at.place && inRect(here, r.rect)) || Math.hypot(p.x - view.width / 2, p.y - view.height / 2) < 20 * u || widthOf(g, name, size) > Math.max(r.rect.w, r.rect.d) * view.scale * 1.15) continue;
    if (drawn.some((o) => Math.abs(o.x - p.x) < widthOf(g, name, size) / 2 + 9 * u && Math.abs(o.y - p.y) < 14 * u)) continue;
    // Ni sous la sortie et ses mètres.
    if (outs.some((o) => Math.abs(o.x - p.x) < widthOf(g, name, size) / 2 + 24 * u && Math.abs(o.y - p.y) < 24 * u)) continue;
    label(g, name, p.x, p.y, size, C.texte);
  }
}
/** La sortie, accrochée au bord si elle est hors du cadre. */
export function drawExits(g: G, view: MapView, at: Inside, me: Vec2, u: number): void {
  for (const x of [...at.exits].reverse()) {
    const p = pinToEdge(view, toMap(view, x.pos), 15 * u), d = Math.round(distance(me, x.pos));
    mark(g, { shape: 'icone', icon: x.window ? 'retour' : 'fuir', color: C.contour, size: 1.15 }, p.x, p.y, u);
    const low = p.y > view.height - 34 * u;
    label(g, x.name ? `${x.name} ${d} m` : x.window ? 'Fenêtre' : `Sortie ${d} m`, Math.min(view.width - 24 * u, Math.max(24 * u, p.x)), p.y + (low ? -15 : 15) * u, 11 * u, C.contour);
  }
}
export const roomAt = (at: Inside, p: Vec2): string | null => {
  const q = at.back ? at.back(p) : p, r = at.layout?.rooms.find((x) => inRect(q, x.rect));
  return r?.name ?? null;
};
