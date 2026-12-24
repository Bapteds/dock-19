/** Dans un bâtiment ou un lieu public, la mini-carte montre le plan : les pièces déjà vues, et toujours la sortie. */
import { pinToEdge, toMap } from '../../core/nav';
import { cellCenter, civicOf, distance, inRect, rectCenter, rectDistance } from '../../core/query';
import type { Cell, CellRect, CivicRoomId, GameState, MapView, Vec2 } from '../../core/types';
import { civicLayout, interiorOf } from '../../core/world';
import { HOMES } from '../../data';
import { siteName } from '../places';
import { store } from '../store';
import { HOME_NAMES } from '../text';
import { C } from './base';
import { label, mark, widthOf } from './marks';

type G = CanvasRenderingContext2D;
/** Pièces des lieux publics. Celles des maisons ont leur nom dans `homes.json`. */
const CIVIC_ROOMS: Record<CivicRoomId, string> = {
  accueil: 'Accueil', bureaux: 'Bureaux', interrogatoire: 'Interrogatoire', garde_a_vue: 'Garde à vue', salle_audience: 'Salle d\'audience', attente: 'Salle d\'attente',
  cellules: 'Cellules', refectoire: 'Réfectoire', cour: 'Cour', parloir: 'Parloir', atelier_prison: 'Atelier', infirmerie_prison: 'Infirmerie', poste_garde: 'Poste de garde',
};
interface Layout {
  /** Clé dans `nav.rooms` : la maison, ou le lieu public. */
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
  exits: { pos: Vec2; window: boolean }[];
}
/** Le bâtiment où il se trouve, null dehors. */
export function insideOf(s: GameState, p: Vec2): Inside | null {
  const { map } = store.api, civic = civicOf(s), place = civic && map.civics.find((c) => c.id === civic);
  if (place) {
    const { rooms, doors } = civicLayout(place.id);
    return {
      buildingId: place.buildingId, name: place.name, rect: place.rect, room: rooms.length ? null : place.interior, exits: [{ pos: cellCenter(place.door), window: false }],
      layout: rooms.length ? { key: place.id, rooms: rooms.map((r) => ({ name: CIVIC_ROOMS[r.room], rect: r.rect })), doors } : null,
    };
  }
  const id = s.homes.active?.enteredBy != null ? s.homes.active.homeId : null;
  const home = map.homes.find((h) => (id ? h.id === id : inRect(p, h.interior)));
  if (home && inRect(p, map.buildings.find((b) => b.id === home.id)!.rect)) {
    const exits = [{ pos: cellCenter(home.door), window: false }];
    const plan = interiorOf(map, home.id), sill = cellCenter(home.window);
    // La fenêtre est une sortie aussi : dès qu'il en vient, ou qu'il a vu la pièce où elle donne.
    if (s.homes.active?.enteredBy === 'fenetre' || plan?.rooms.some((r, i) => (s.nav.rooms[home.id] ?? []).includes(i) && rectDistance(sill, r.rect) < 1)) exits.push({ pos: sill, window: true });
    return { buildingId: home.id, name: home.kind === 'commerce' ? 'Boutique' : HOME_NAMES[home.level], rect: map.buildings.find((b) => b.id === home.id)!.rect, room: null, layout: plan && { key: home.id, rooms: plan.rooms.map((r) => ({ name: HOMES.modules[r.module].name, rect: r.rect })), doors: plan.doors }, exits };
  }
  const { heist, sites } = map;
  const plain = [{ ...heist, name: 'Épicerie de nuit' }, ...sites.map((x) => ({ ...x, name: siteName(x.id) }))].find((x) => inRect(p, x.interior));
  if (!plain) return null;
  return { buildingId: plain.buildingId, name: plain.name, rect: map.buildings.find((b) => b.id === plain.buildingId)!.rect, room: plain.interior, layout: null, exits: doorways(plain.doors) };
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
  const { layout, rect } = at, seen = layout ? s.nav.rooms[layout.key] ?? [] : [];
  g.fillStyle = C.vide;
  g.fillRect(0, 0, view.width, view.height);
  const poly = (r: CellRect, inset = 0) => {
    g.beginPath();
    for (const [i, [x, z]] of [[r.cx + inset, r.cz + inset], [r.cx + r.w - inset, r.cz + inset], [r.cx + r.w - inset, r.cz + r.d - inset], [r.cx + inset, r.cz + r.d - inset]].entries()) {
      const p = toMap(view, { x: x!, z: z! });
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
    g.fillStyle = inRect(me, r.rect) ? '#5d687a' : '#414a59';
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
  const outs = at.exits.map((x) => pinToEdge(view, toMap(view, x.pos), 15 * u));
  for (const r of rooms) {
    if (!r.name) continue;
    const { name } = r, p = toMap(view, rectCenter(r.rect)), size = 10.5 * u;
    // Le nom de la pièce où il est passerait sous la flèche : la bande du dessous le donne.
    if (Math.hypot(p.x - view.width / 2, p.y - view.height / 2) < 20 * u || widthOf(g, name, size) > Math.max(r.rect.w, r.rect.d) * view.scale * 1.15) continue;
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
    label(g, x.window ? 'Fenêtre' : `Sortie ${d} m`, Math.min(view.width - 24 * u, Math.max(24 * u, p.x)), p.y + (low ? -15 : 15) * u, 11 * u, C.contour);
  }
}
export const roomAt = (at: Inside, p: Vec2): string | null => {
  const r = at.layout?.rooms.find((x) => inRect(p, x.rect));
  return r?.name ?? null;
};
