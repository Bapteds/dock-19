/** Au plus près, ce que sont les bâtiments connus : une teinte par genre, leurs portes, leur nom. Un lieu inconnu reste gris et muet. */
import { fromMap, isDistrictKnown, isPlaceKnown, districtOf, toMap } from '../../core/nav';
import { V4_OPEN, inRect, rectCenter, onPlacement, untilt } from '../../core/query';
import type { BuildingPlacement, CellRect, GameState, MapDef, MapView } from '../../core/types';
import { store } from '../store';
import { HOME_NAMES, v3Open } from '../text';
import { C, type Level } from './base';
import { buildingOfService } from './blips';
import { inWorld, visible, type Field, aslant } from './draw';
import { describe } from './facts';
import { label, widthOf } from './marks';

type G = CanvasRenderingContext2D;
type Kind = 'toi' | 'public' | 'commerce' | 'logement' | 'autre';
/** Discrètes : la carte dit d'abord à qui sont les rues. */
const TINTS: Record<Kind, string> = { toi: '#22553a', public: '#25405f', commerce: '#453d38', logement: '#333b50', autre: C.bati };

/** Ce qu'on voit d'un bâtiment sans rien en savoir de plus. */
const GENRES: [string, string, Kind][] = [
  ['maison', 'Maison', 'logement'], ['villa', 'Villa', 'logement'], ['immeuble', 'Immeuble', 'logement'], ['tour', 'Immeuble', 'logement'], ['boutique', 'Boutique', 'commerce'],
  ['casino', 'Casino', 'commerce'], ['hangar', 'Hangar', 'autre'], ['entrepot', 'Entrepôt', 'autre'], ['local', 'Local vide', 'autre'], ['bureau', 'Bureaux', 'autre'], ['relais', 'Relais', 'autre'],
];
const genreOf = (b: BuildingPlacement) => GENRES.find(([key]) => b.asset.startsWith(key));

interface Door { rect: CellRect; main: boolean }
interface House { b: BuildingPlacement; kind: Kind; doors: Door[] }

const cut = new WeakMap<MapDef, Map<string, Door[]>>();
/** Une encoche dans le mur, en face du point où l'on se tient pour entrer. */
function doorsOf(map: MapDef, id: string): Door[] {
  let all = cut.get(map);
  if (!all) {
    cut.set(map, (all = new Map()));
    for (const e of map.entrances) {
      const b = map.buildings.find((x) => x.id === e.buildingId);
      if (!b) continue;
      const { cx, cz, w, d } = b.rect, main = e.kind === 'principale', wide = main ? 1.4 : 0.8, deep = main ? 0.45 : 0.25, { x, z } = untilt(b, e.pos);
      // Le mur dont il est le plus loin, vers l'extérieur.
      const out = [cz - z, z - cz - d, cx - x, x - cx - w], side = out.indexOf(Math.max(...out));
      const along = (at: number, from: number, size: number) => Math.min(from + size - wide, Math.max(from, at - wide / 2));
      const rect = side < 2 ? { cx: along(x, cx, w), cz: side ? cz + d - deep : cz, w: wide, d: deep } : { cx: side === 3 ? cx + w - deep : cx, cz: along(z, cz, d), w: deep, d: wide };
      const list = all.get(b.id);
      if (list) list.push({ rect, main }); else all.set(b.id, [{ rect, main }]);
    }
  }
  return all.get(id) ?? [];
}
function kindOf(s: GameState, map: MapDef, b: BuildingPlacement): Kind {
  const { id } = b, relay = map.relays.find((r) => r.buildingId === id), street = relay?.streetId ?? b.businessLot, open = v3Open(map);
  if (id === map.hideout.buildingId || (street && s.streets[street].owner === 'joueur')) return 'toi';
  if (open && map.properties.some((p) => p.buildingId === id && (s.estate.list[p.id]?.tenure ?? 'aucune') !== 'aucune')) return 'toi';
  const services = open ? map.services.filter((x) => buildingOfService(map, x.id) === id) : [];
  if ((V4_OPEN && map.civics.some((c) => c.buildingId === id)) || services.some((x) => x.kind === 'hopital')) return 'public';
  const venue = open ? map.venues?.find((v) => v.id === id) : undefined;
  if (venue) return venue.kind === 'hopital' ? 'public' : 'commerce';
  if (services.length || id === map.heist.buildingId || map.shops.some((x) => x.buildingId === id) || map.sites.some((x) => x.buildingId === id && x.id === 'bijouterie')) return 'commerce';
  return genreOf(b)?.[2] ?? (map.towers.some((t) => t.id === id && t.house) ? 'logement' : 'autre');
}

let list: House[] = [], listAt = -1e9, listFor: GameState | null = null;
/** Les bâtiments connus, relus deux fois par seconde. */
function houses(s: GameState): House[] {
  const now = performance.now(), { map } = store.api;
  if (now - listAt < 500 && listFor === s) return list;
  listAt = now;
  if (listFor !== s) names.clear();
  listFor = s;
  return (list = map.buildings.flatMap((b) => {
    const doors = doorsOf(map, b.id);
    return doors.length && isDistrictKnown(s, districtOf(map, rectCenter(b.rect))) && isPlaceKnown(s, b.id) ? [{ b, kind: kindOf(s, map, b), doors }] : [];
  }));
}
export function drawHouses(g: G, s: GameState, view: MapView, level: Level): void {
  const seen = houses(s).filter((x) => visible(view, { x: x.b.rect.cx, z: x.b.rect.cz, w: x.b.rect.w, d: x.b.rect.d })), inset = level === 2 ? 0.4 : 0.5;
  inWorld(g, view, () => {
    for (const { b, kind } of seen) aslant(g, b, () => {
      const r = b.rect;
      g.fillStyle = TINTS[kind];
      g.fillRect(r.cx + inset, r.cz + inset, r.w - 2 * inset, r.d - 2 * inset);
    });
    if (level < 2) return;
    g.fillStyle = C.contour;
    for (const { b, doors } of seen) aslant(g, b, () => {
      for (const { rect: r, main } of doors) {
        g.globalAlpha = main ? 0.85 : 0.4;
        g.fillRect(r.cx, r.cz, r.w, r.d);
      }
    });
    g.globalAlpha = 1;
  });
}

const names = new Map<string, { at: number; text: string }>();
/** Le nom que donne la fiche, ou le genre du bâtiment s'il n'en a pas. */
function nameOf(s: GameState, b: BuildingPlacement): string {
  const now = performance.now(), old = names.get(b.id);
  if (old && now - old.at < 1000) return old.text;
  const { title } = describe(s, { kind: 'batiment', id: b.id }, rectCenter(b.rect));
  const text = title === 'Bâtiment' || (Object.values(HOME_NAMES) as string[]).includes(title) ? genreOf(b)?.[1] ?? (title === 'Bâtiment' ? '' : 'Maison') : title;
  names.set(b.id, { at: now, text });
  return text;
}
/** Coupe en deux lignes aussi égales que possible. */
function split(text: string): string[] {
  const words = text.split(' ');
  let best = [text], long = Infinity;
  for (let i = 1; i < words.length; i++) {
    const two = [words.slice(0, i).join(' '), words.slice(i).join(' ')], size = Math.max(...two.map((x) => x.length));
    if (size < long) { long = size; best = two; }
  }
  return best;
}
/** Le nom de chaque bâtiment, dedans, s'il y tient. `done` : ceux dont un repère a déjà dit le nom. */
export function houseNames(g: G, s: GameState, view: MapView, size: number, field: Field, done: ReadonlySet<string>): void {
  for (const { b, kind } of houses(s)) {
    if (done.has(b.id)) continue;
    const c = toMap(view, rectCenter(b.rect));
    if (c.x < 0 || c.y < 0 || c.x > view.width || c.y > view.height) continue;
    const name = nameOf(s, b), genre = genreOf(b)?.[1] ?? '';
    for (const lines of [[name], split(name), [genre]]) {
      const wide = Math.max(...lines.map((x) => widthOf(g, x, size))), step = size * 1.08, tall = step * lines.length;
      if (!wide || c.x < wide / 2 + 4 || c.x > view.width - wide / 2 - 4 || ![-1, 1].every((x) => [-1, 1].every((y) => onPlacement(b, fromMap(view, c.x + (x * wide) / 2, c.y + (y * tall) / 2))))) continue;
      if (!field.text(c.x, c.y, wide, tall)) continue;
      lines.forEach((x, i) => label(g, x, c.x, c.y + (i - (lines.length - 1) / 2) * step, size, kind === 'toi' ? '#bff3d1' : '#d8d2c3'));
      break;
    }
  }
}
