/** Dessin partagé par les deux cartes. Toute position passe par `toMap` : le repère du monde lui-même en est tiré. */
import { alongRoute, districtOf, exitsOf, isDistrictKnown, isPlaceKnown, nextExit, timeLeft, toMap } from '../../core/nav';
import { V4_OPEN, rectCenter } from '../../core/query';
import { beside, lineOf, nearest, pointOn, ROAD_ENDS } from '../../core/world';
import { landOf } from './land';
import type { CellRect, DistrictId, GameState, GangId, MapDef, MapObject, MapView, StreetId, Vec2, WayDef } from '../../core/types';
import { DISTRICTS, GANGS, STREETS } from '../../data';
import { glyph } from '../glyphs';
import { store } from '../store';
import { C, GANG_COLORS, GANG_INKS, chunksIn, isMain, type Level } from './base';
import { CRESTS } from './blips';
import { FONT, dpr, label, stamp, widthOf } from './marks';

type G = CanvasRenderingContext2D;
export interface Point { x: number; y: number }
export interface Box extends Point { w: number; h: number }
export const overlap = (a: Box, b: Box): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Ajuste le canvas et rend son pinceau, en pixels d'écran. `w`, `h` : taille gardée, jamais relue à chaque image. */
export function brush(canvas: HTMLCanvasElement, w: number, h: number): G {
  const d = dpr(), cw = Math.round(w * d), ch = Math.round(h * d);
  if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
  const g = canvas.getContext('2d', { alpha: false })!;
  g.setTransform(d, 0, 0, d, 0, 0);
  return g;
}
/** Dessine en mètres, dans le repère du monde, puis revient aux pixels. */
export function inWorld(g: G, view: MapView, paint: () => void): void {
  const o = toMap(view, { x: 0, z: 0 }), x = toMap(view, { x: 1, z: 0 }), z = toMap(view, { x: 0, z: 1 });
  g.save();
  g.transform(x.x - o.x, x.y - o.y, z.x - o.x, z.y - o.y, o.x, o.y);
  paint();
  g.restore();
}

export const districtKnown = (id: DistrictId): boolean => { const s = store.api.getState(); return s === null || isDistrictKnown(s, id); };
/** Vrai si le rectangle peut toucher le cadre. */
export function visible(view: MapView, r: { x: number; z: number; w: number; d: number }): boolean {
  const c = toMap(view, { x: r.x + r.w / 2, z: r.z + r.d / 2 }), far = (Math.hypot(r.w, r.d) / 2) * view.scale;
  return c.x > -far && c.y > -far && c.x < view.width + far && c.y < view.height + far;
}
/** Le sol d'une rue à prendre : la bande de la vieille ville, ou la vraie forme d'une rue neuve, trottoirs compris. */
interface Turf { x: number; z: number; w: number; d: number; path: Path2D }
let turf: { map: MapDef; of: Map<StreetId, Turf> } | null = null;
function turfOf(map: MapDef, id: StreetId): Turf {
  if (turf?.map !== map) turf = { map, of: new Map() };
  let t = turf.of.get(id);
  if (t) return t;
  const { band, districtId } = map.streets[id], path = new Path2D(), lines = map.districts.find((d) => d.id === districtId)?.contour ? map.ways.find((w) => w.name === STREETS[id].name)?.lines : undefined;
  const own = map.laid.streets.filter((s) => lines?.some((l) => l.street === s.id) && districtOf(map, pointOn(lineOf(s.path), s.length / 2)) === districtId), at: Vec2[] = [], tips = own.map((s) => [s.path[0]!, s.path[s.path.length - 1]!]);
  own.forEach((s, n) => {
    // Un bout qui touche un autre morceau de la même rue va jusqu'à lui ; les autres s'arrêtent au croisement.
    const joined = (p: Vec2) => tips.some((o, i) => i !== n && o.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 1)), line = lineOf(s.path), a = joined(tips[n]![0]!) ? 0 : s.mouth[0], b = joined(tips[n]![1]!) ? line.length : s.mouth[1];
    const ring = [...beside(line, s.curb[0] - s.walk[0], a, b), ...beside(line, s.curb[1] + s.walk[1], a, b).reverse()];
    ring.forEach((p, i) => (i ? path.lineTo(p.x, p.z) : path.moveTo(p.x, p.z)));
    path.closePath();
    at.push(...ring);
  });
  if (at.length) {
    const xs = at.map((p) => p.x), zs = at.map((p) => p.z), x = Math.min(...xs), z = Math.min(...zs);
    t = { x, z, w: Math.max(...xs) - x, d: Math.max(...zs) - z, path };
  } else { path.rect(band.cx, band.cz, band.w, band.d); t = { x: band.cx, z: band.cz, w: band.w, d: band.d, path }; }
  turf.of.set(id, t);
  return t;
}
export function ground(g: G, s: GameState, view: MapView, level: Level): void {
  const { map } = store.api;
  g.fillStyle = C.vide;
  g.fillRect(0, 0, view.width, view.height);
  inWorld(g, view, () => {
    for (const c of chunksIn(map, level, view.scale, (id) => isDistrictKnown(s, id), (r) => visible(view, r))) g.drawImage(c.image, c.x, c.z, c.w, c.d);
    // La prison est posée sur le bassin : le fond, tiré des bâtiments, ne la connaît pas.
    if (V4_OPEN) for (const c of map.civics) {
      if (c.buildingId !== null || !visible(view, { x: c.rect.cx, z: c.rect.cz, w: c.rect.w, d: c.rect.d }) || !isPlaceKnown(s, c.id)) continue;
      g.fillStyle = C.arete;
      g.fillRect(c.rect.cx, c.rect.cz, c.rect.w, c.rect.d);
      g.fillStyle = C.bati;
      g.fillRect(c.interior.cx - 0.5, c.interior.cz - 0.5, c.interior.w + 1, c.interior.d + 1);
    }
    // Un quartier neuf porte en léger la couleur de son gang, puis celle du joueur quand il le contrôle. Les rues à prendre sont dessus, plus fortes.
    map.districts.forEach((d, n) => {
      const land = d.contour && d.gang && d.streetIds.length && isDistrictKnown(s, d.id) ? landOf(map).districts[n] : null;
      if (!land || !visible(view, { x: land.x0, z: land.z0, w: land.x1 - land.x0, d: land.z1 - land.z0 })) return;
      g.globalAlpha = 0.1;
      g.fillStyle = s.districts[d.id].controlled ? C.equipe : GANG_COLORS[d.gang!];
      g.fill(land.path);
    });
    // Qui tient la rue, et les hachures d'une rue disputée.
    const clash = s.city.clash, m = s.mission;
    for (const id of map.streetIds) {
      const street = s.streets[id];
      if (!isDistrictKnown(s, map.streets[id].districtId)) continue;
      const land = turfOf(map, id);
      if (!visible(view, land)) continue;
      const mine = street.owner === 'joueur', color = mine ? C.equipe : GANG_COLORS[street.gang];
      g.globalAlpha = mine ? 0.42 : 0.4;
      g.fillStyle = color;
      g.fill(land.path);
      const taking = m?.streetId === id && (m.kind === 'prise' || m.kind === 'defense'), war = clash?.streetId === id;
      if (!street.attack?.warned && !taking && !war) { g.globalAlpha = 1; continue; }
      g.save();
      g.clip(land.path);
      g.globalAlpha = 0.9;
      g.strokeStyle = war && clash ? GANG_COLORS[clash.attacker] : mine ? GANG_COLORS[street.gang] : C.equipe;
      // Trait et écart constants à l'écran.
      const gap = 11 / view.scale;
      g.lineWidth = 3.2 / view.scale;
      g.beginPath();
      for (let v = -land.d; v < land.w; v += gap) { g.moveTo(land.x + v, land.z + land.d); g.lineTo(land.x + v + land.d, land.z); }
      g.stroke();
      g.restore();
    }
    g.globalAlpha = 1;
  });
}
/** La couronne d'un chef encore debout, sur une grille de 24. */
export const CROWN = 'M3 19V6l5 5 4-7 4 7 5-5v13z';
/** La rue où se tient le chef du quartier, tant qu'il n'est pas battu. */
export const chiefIn = (s: GameState, id: StreetId): boolean => { const d = store.api.map.districts.find((o) => o.bossStreet === id); return !!d && !s.districts[d.id].bossBeaten; };
/** L'emblème du gang, sur la zone à prendre, et une couronne si son chef y est encore. */
const crown = new Path2D(CROWN);
export function crests(g: G, s: GameState, view: MapView, size: number, field: Field): void {
  const { map } = store.api;
  for (const id of map.streetIds) {
    const street = s.streets[id];
    if (street.owner === 'joueur' || !isDistrictKnown(s, map.streets[id].districtId)) continue;
    const p = toMap(view, rectCenter(map.streets[id].captureZone));
    if (p.x < -size || p.y < -size || p.x > view.width + size || p.y > view.height + size) continue;
    const ink = GANG_INKS[street.gang], image = glyph(CRESTS[GANGS[street.gang].crest]!, ink);
    if (!image) continue;
    g.beginPath();
    g.arc(p.x, p.y, size * 0.72, 0, Math.PI * 2);
    g.fillStyle = 'rgb(11 13 18 / .88)';
    g.fill();
    g.strokeStyle = ink;
    g.lineWidth = 1;
    g.stroke();
    g.drawImage(image, p.x - size / 2, p.y - size / 2, size, size);
    field.take(p.x, p.y, size * 0.7);
    if (!chiefIn(s, id)) continue;
    const k = Math.max(0.42, size / 34);
    g.save();
    g.translate(p.x - 12 * k, p.y - size * 0.72 - 19 * k);
    g.scale(k, k);
    g.lineWidth = 5;
    g.lineJoin = 'round';
    g.strokeStyle = C.noir;
    g.fillStyle = ink;
    g.stroke(crown);
    g.fill(crown);
    g.restore();
    field.take(p.x, p.y - size * 0.72 - 9 * k, 9 * k);
  }
}

// --- Noms ------------------------------------------------------------------------------------

/** Place déjà prise à l'écran : des disques, assez justes pour un texte penché. */
export class Field {
  private spots: { x: number; y: number; r: number }[] = [];
  /** `boxes` : ce que l'écran pose par-dessus la carte. Rien ne s'écrit dessous. */
  constructor(private boxes: readonly Box[] = []) {}
  free(x: number, y: number, r: number): boolean {
    return this.spots.every((o) => Math.hypot(o.x - x, o.y - y) >= o.r + r) && this.boxes.every((o) => Math.hypot(Math.max(o.x - x, 0, x - o.x - o.w), Math.max(o.y - y, 0, y - o.y - o.h)) >= r);
  }
  take(x: number, y: number, r: number): void { this.spots.push({ x, y, r }); }
  /** Un texte de `width`, penché de `turn`. Le prend s'il est libre. */
  text(x: number, y: number, width: number, size: number, turn = 0): boolean {
    const r = size * 0.55, n = Math.max(1, Math.ceil(width / size)), c = Math.cos(turn), sn = Math.sin(turn), at: [number, number][] = [];
    for (let i = 0; i <= n; i++) { const v = (i / n - 0.5) * Math.max(0, width - size * 0.6); at.push([x + v * c, y + v * sn]); }
    if (!at.every(([px, py]) => this.free(px, py, r))) return false;
    for (const [px, py] of at) this.take(px, py, r);
    return true;
  }
}

/** `weight` : 3 autoroute, 2 avenue, 1 autre grande rue, 0 le reste. `room` : mètres où la voie est assez droite pour un nom. */
interface Anchor { way: WayDef; pos: Vec2; room: number; weight: number; /** Un mètre plus loin sur la voie. */ next: Vec2 }
const anchors = new WeakMap<MapDef, Anchor[]>();
/** Mètres entre deux noms possibles d'une même rue, et ce dont une courbe peut s'écarter de son nom. */
const APART = 90, APART_FAST = 200, BOW = 4;
/** Où écrire le nom de chaque voie : au milieu de ses tronçons, jamais sur un croisement. La plus importante d'abord. */
function anchorsOf(map: MapDef): Anchor[] {
  let list = anchors.get(map);
  if (list) return list;
  list = [];
  const ramps = new Set(map.laid.streets.filter((s) => s.kind === 'bretelle').map((s) => s.id));
  for (const way of map.ways) {
    const weight = way.kind === 'autoroute' ? 3 : way.kind === 'avenue' ? 2 : isMain(map, way) ? 1 : 0;
    // Rue en ligne : une fois par bout de rue, là où elle est assez droite pour son nom. Une bretelle n'en a pas.
    if (way.lines) {
      for (const { points, street } of way.lines) {
        if (ramps.has(street)) continue;
        const line = lineOf(points), n = Math.max(1, Math.round(line.length / (weight === 3 ? APART_FAST : APART)));
        for (let i = 0; i < n; i++) {
          const s = (line.length * (i + 0.5)) / n, pos = pointOn(line, s), most = Math.min(s, line.length - s) - 4;
          let half = Math.min(most, 6);
          for (; half + 4 <= most; half += 4) {
            const a = pointOn(line, s - half - 4), b = pointOn(line, s + half + 4);
            if (Math.hypot((a.x + b.x) / 2 - pos.x, (a.z + b.z) / 2 - pos.z) > BOW * (weight === 3 ? 2 : 1)) break;
          }
          const back = pointOn(line, Math.max(0, s - half)), front = pointOn(line, Math.min(line.length, s + half)), len = Math.hypot(front.x - back.x, front.z - back.z) || 1;
          if (half > 3) list.push({ way, pos, weight, next: { x: pos.x + (front.x - back.x) / len, z: pos.z + (front.z - back.z) / len }, room: 2 * half });
        }
      }
      continue;
    }
    const { cx, cz, w, d } = way.band, along = way.axis === 'x', from = along ? cx : cz, to = from + (along ? w : d), mid = along ? cz + d / 2 : cx + w / 2;
    const cuts = map.ways.filter((o) => o !== way && !o.lines && o.axis !== way.axis && o.band.cx < cx + w && o.band.cx + o.band.w > cx && o.band.cz < cz + d && o.band.cz + o.band.d > cz)
      .map((o) => (along ? [o.band.cx, o.band.cx + o.band.w] : [o.band.cz, o.band.cz + o.band.d]) as [number, number]).sort((a, b) => a[0] - b[0]);
    let at = from;
    for (const [a, b] of [...cuts, [to, to] as [number, number]]) {
      if (a - at > 6) { const m = (at + a) / 2; list.push({ way, weight, pos: along ? { x: m, z: mid } : { x: mid, z: m }, next: along ? { x: m + 1, z: mid } : { x: mid, z: m + 1 }, room: a - at }); }
      at = Math.max(at, b);
    }
  }
  // Un nom de rue ne s'écrit pas sur le pont qui passe au-dessus d'elle.
  const under = map.laid.streets.filter((s) => s.pont).map((s) => ({ name: s.name, line: lineOf(s.path), reach: s.curb[1] - s.curb[0] }));
  list = list.filter((a) => under.every(({ name, line, reach }) => a.way.name === name || nearest(line, a.pos).gap >= reach));
  list.sort((a, b) => b.weight - a.weight || b.room - a.room);
  anchors.set(map, list);
  return list;
}
/**
 * Noms des voies, le long de la rue, toujours lisibles de gauche à droite. `apart` : pixels entre deux fois le même nom.
 * `least` : seulement les voies de ce poids ou plus (3 autoroutes, 2 avenues, 1 grandes rues, 0 toutes).
 */
export function wayNames(g: G, s: GameState, view: MapView, size: number, field: Field, apart: number, least = 0, alpha = 1): void {
  const { map } = store.api, done = new Map<string, Point[]>();
  g.globalAlpha = alpha;
  for (const { way, pos, room, next, weight } of anchorsOf(map)) {
    if (weight < least) break;
    const p = toMap(view, pos), width = widthOf(g, way.name, size);
    if (width > room * view.scale * 1.12 || p.x < -width / 3 || p.y < -width / 3 || p.x > view.width + width / 3 || p.y > view.height + width / 3) continue;
    if (!weight && !isDistrictKnown(s, districtOf(map, pos))) continue;
    // Deux morceaux d'avenue du même nom comptent pour une seule.
    const others = done.get(way.name) ?? [];
    if (others.some((o) => Math.hypot(o.x - p.x, o.y - p.y) < apart)) continue;
    const e = toMap(view, next);
    let turn = Math.atan2(e.y - p.y, e.x - p.x);
    if (turn > Math.PI / 2 + 0.01) turn -= Math.PI; else if (turn < -Math.PI / 2 + 0.01) turn += Math.PI;
    if (!field.text(p.x, p.y, width, size, turn)) continue;
    done.set(way.name, [...others, p]);
    g.save();
    g.translate(p.x, p.y);
    g.rotate(turn);
    stamp(g, way.name, 0, 0, size, way.streetId && s.streets[way.streetId].owner === 'joueur' ? '#bff3d1' : C.texte, weight === 3 ? 700 : 600);
    g.restore();
  }
  g.globalAlpha = 1;
}
/** Où écrire le nom d'un quartier : au milieu, sinon autour. */
const AROUND = [[0, 0], [0, -1], [0, 1], [-1, 0], [1, 0], [-1, -1], [1, 1], [1, -1], [-1, 1], [0, -2], [0, 2], [-2, 0], [2, 0], [-2, 1], [2, 1], [-2, -1], [2, -1], [-3, 0], [3, 0]] as const;
/** `far` : la ville entière à l'écran, le nom seul. `all` faux : seulement les quartiers inconnus. */
export function districtNames(g: G, s: GameState, view: MapView, size: number, field: Field, all: boolean, far = false): void {
  const { map } = store.api, { districts } = landOf(map);
  map.districts.forEach((d, i) => {
    const known = isDistrictKnown(s, d.id);
    if (!all && known) return;
    // Qui le tient, et ce qu'il en a déjà pris.
    const text = DISTRICTS[d.id].name, gangs = known ? [...new Set(d.streetIds.filter((x) => s.streets[x].owner !== 'joueur').map((x) => s.streets[x].gang))] : [];
    const held = d.streetIds.some((x) => s.streets[x].owner === 'joueur');
    const note = far ? '' : !known ? 'Quartier inconnu' : gangs.length ? gangs.map((x) => GANGS[x].name).join(' et ') : tally(s, d.id), more = !far && gangs.length && held ? tally(s, d.id) : '';
    const width = Math.max(widthOf(g, text, size * 1.35, 700), widthOf(g, note, size * 0.8), widthOf(g, more, size * 0.75)), m = toMap(view, districts[i]!.mid);
    if (m.x < -200 || m.y < -200 || m.x > view.width + 200 || m.y > view.height + 200) return;
    const p = AROUND.map(([x, y]) => ({ x: m.x + x * size * 2.6, y: m.y + y * size * 1.7 })).find((q) => field.text(q.x, q.y, width, size * (more ? 3.1 : far ? 1.5 : 2.4)));
    if (!p) return;
    label(g, text, p.x, p.y - (far ? 0 : size * 0.35), size * 1.35, known ? C.texte : C.doux, 'center', 700);
    if (note) label(g, note, p.x, p.y + size * 0.72, size * 0.8, gangs.length === 1 ? GANG_INKS[gangs[0]!] : C.doux);
    if (more) label(g, more, p.x, p.y + size * 1.6, size * 0.75, C.doux);
  });
}
/** Mètres carrés à partir desquels un bois ou un champ garde son nom sur la ville entière. */
const WIDE = 11000;
/** Mer, rivière, parcs et bois : leur nom, s'il tient dedans. En dernier : une rue passe avant. */
export function landNames(g: G, s: GameState, view: MapView, size: number, field: Field, far = false): void {
  const { map } = store.api, { water, terrains } = landOf(map), said = new Set<string>();
  for (const t of [...water, ...terrains]) {
    // De loin, l'eau et les grandes étendues seulement.
    if (!t.name || said.has(t.name) || (far && t.kind !== 'eau' && (t.x1 - t.x0) * (t.z1 - t.z0) < WIDE)) continue;
    const wet = t.kind === 'eau', p = toMap(view, t.mid);
    if (p.x < 0 || p.y < 8 || p.x > view.width || p.y > view.height - 8) continue;
    const width = widthOf(g, t.name, size);
    if ((!wet && width > (t.x1 - t.x0) * view.scale * 1.25) || p.x < width / 2 || p.x > view.width - width / 2 || !isDistrictKnown(s, districtOf(map, t.mid))) continue;
    if (!field.text(p.x, p.y, width, size)) continue;
    said.add(t.name);
    stamp(g, t.name, p.x, p.y, size, wet ? '#8fbecb' : '#a9bfa6', 'italic 500');
  }
}

/** Péages et tunnels, au bord de la carte : la route s'arrête là. Écrits vers l'intérieur. */
export function endNames(g: G, view: MapView, size: number, field: Field): void {
  for (const e of ROAD_ENDS) {
    const path = store.api.map.laid.streets.find((x) => x.id === e.street)?.path, end = path?.[path.length - 1];
    if (!end) continue;
    const m = toMap(view, end), half = widthOf(g, e.name, size) / 2 + size * 0.6;
    if (m.x < -20 || m.y < -20 || m.x > view.width + 20 || m.y > view.height + 20) continue;
    const p = [1.4, -1.4, 2.6].map((k) => ({ x: Math.min(view.width - half, Math.max(half, m.x)), y: Math.min(view.height - size, Math.max(size, m.y + size * k)) })).find((q) => field.text(q.x, q.y, half * 2, size));
    if (p) stamp(g, e.name, p.x, p.y, size, '#d6cdb6');
  }
}
/** Les sorties d'autoroute, une par échangeur : les bretelles des deux sens portent le même nom. */
const signs = new WeakMap<MapDef, { name: string; pos: Vec2 }[]>();
const SAME = 420;
function signsOf(map: MapDef): { name: string; pos: Vec2 }[] {
  let list = signs.get(map);
  if (list) return list;
  const groups: { name: string; at: Vec2[] }[] = [];
  for (const e of exitsOf(map)) {
    if (e.node) continue;
    const own = groups.find((o) => o.name === e.name && o.at.some((p) => Math.hypot(p.x - e.at.x, p.z - e.at.z) < SAME));
    if (own) own.at.push(e.at); else groups.push({ name: e.name, at: [e.at] });
  }
  list = groups.map(({ name, at }) => ({ name, pos: { x: at.reduce((n, p) => n + p.x, 0) / at.length, z: at.reduce((n, p) => n + p.z, 0) / at.length } }));
  signs.set(map, list);
  return list;
}
/** Un petit panneau par sortie, de la teinte de l'autoroute. */
export function exitSigns(g: G, view: MapView, size: number, field: Field): void {
  for (const { name, pos } of signsOf(store.api.map)) {
    const text = `Sortie ${name}`, width = widthOf(g, text, size) + size * 0.9, m = toMap(view, pos), h = size * 1.5;
    if (m.x < -60 || m.y < -30 || m.x > view.width + 60 || m.y > view.height + 30) continue;
    const p = [[0, 0], [0, -1.7], [0, 1.7], [1, -1.2], [-1, -1.2], [1, 1.2], [-1, 1.2], [0, -3], [0, 3]].map(([x, y]) => ({ x: m.x + (x! * width) / 1.7, y: m.y + y! * size })).find((q) => q.x > width / 2 && q.x < view.width - width / 2 && q.y > h / 2 && q.y < view.height - h / 2 && field.text(q.x, q.y, width, h));
    if (!p) continue;
    g.beginPath();
    g.roundRect(p.x - width / 2, p.y - h / 2, width, h, 3);
    g.fillStyle = 'rgb(15 17 22 / .92)';
    g.fill();
    g.strokeStyle = C.autoroute;
    g.lineWidth = 1;
    g.stroke();
    g.font = `600 ${size}px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#e0d6bd';
    g.fillText(text, p.x, p.y + size * 0.05);
  }
}
export const tally = (s: GameState, id: DistrictId): string => {
  const streetIds = store.api.map.districts.find((d) => d.id === id)?.streetIds ?? [], held = streetIds.filter((x) => s.streets[x].owner === 'joueur').length;
  if (!streetIds.length) return 'Sans gang';
  return s.districts[id].controlled ? 'Contrôlé' : `${held} rue${held > 1 ? 's' : ''} sur ${streetIds.length} à toi`;
};

/** Les gangs dont il connaît au moins une rue, et le nombre de rues qu'il leur connaît. */
export function gangsKnown(s: GameState): { id: GangId; held: number }[] {
  const { map } = store.api, out = new Map<GangId, number>();
  for (const id of map.streetIds) {
    const { gang, owner } = s.streets[id];
    if (isDistrictKnown(s, map.streets[id].districtId)) out.set(gang, (out.get(gang) ?? 0) + (owner === 'joueur' ? 0 : 1));
  }
  return [...out].map(([id, held]) => ({ id, held }));
}

// --- Bord du cadre ------------------------------------------------------------------------------

/** Le long du bord, la place libre la plus proche. null s'il n'y en a pas à moins de `steps` pas. */
export function slide(view: MapView, p: Point, free: (q: Point) => boolean, steps: number): Point | null {
  const { width: w, height: h } = view, inset = Math.min(p.x, p.y, w - p.x, h - p.y);
  for (let step = 0; step < steps; step++) {
    for (const way of step ? [1, -1] : [1]) {
      const q = walk(p, way * step * 6, inset, w - inset, h - inset);
      if (free(q)) return q;
    }
  }
  return null;
}
/** Avance de `d` pixels sur le rectangle qui va de `lo` à `right` et `low`, dans le sens des aiguilles. */
function walk(p: Point, d: number, lo: number, right: number, low: number): Point {
  const a = right - lo, b = low - lo, turn = 2 * (a + b), eps = 0.5;
  let t = Math.abs(p.y - lo) < eps ? p.x - lo : Math.abs(p.x - right) < eps ? a + p.y - lo : Math.abs(p.y - low) < eps ? a + b + right - p.x : 2 * a + b + low - p.y;
  t = (((t + d) % turn) + turn) % turn;
  return t < a ? { x: lo + t, y: lo } : t < a + b ? { x: right, y: lo + t - a } : t < 2 * a + b ? { x: right - (t - a - b), y: low } : { x: lo, y: low - (t - 2 * a - b) };
}

// --- Trajet et recherche ------------------------------------------------------------------------

/** Mètres qui restent, null sans trajet. */
export function remaining(s: GameState, from: Vec2): number | null {
  const { route } = s.nav;
  return route ? alongRoute(route, from).left : null;
}
/** Ce qui reste : mètres, secondes, et la prochaine sortie d'autoroute à prendre. null sans trajet. */
export function tripOf(s: GameState, from: Vec2): { left: number; seconds: number; exit: { name: string; left: number } | null; car: boolean } | null {
  const { route: r } = s.nav;
  if (!r) return null;
  const { at, left } = alongRoute(r, from);
  return { left, seconds: timeLeft(r, at), exit: nextExit(r, at), car: r.mode === 'voiture' };
}
/** Une durée de trajet, sans fausse précision : « 40 s », « 1 min 20 », « 6 min ». */
export function lasting(seconds: number): string {
  if (seconds < 57) return `${Math.max(5, Math.round(seconds / 5) * 5)} s`;
  const t = Math.round(seconds / 10) * 10, m = Math.floor(t / 60);
  return m >= 5 || t % 60 === 0 ? `${Math.round(t / 60)} min` : `${m} min ${t % 60}`;
}
/** Ce qui reste du trajet : plein en voiture, pointillé à pied. */
export function route(g: G, s: GameState, view: MapView, from: Vec2, u: number): void {
  const r = s.nav.route;
  if (!r) return;
  const { index, point, gap } = alongRoute(r, from);
  const cut = r.mode === 'pied' ? -1 : r.walkFrom ?? r.points.length - 1;
  const ahead = r.points.slice(index + 1), wheels = r.mode === 'voiture' ? Math.max(0, cut - index) : 0;
  const start = gap > 1.5 ? [from, point] : [from];
  const stroke = (points: Vec2[], dashed: boolean) => {
    if (points.length < 2) return;
    g.beginPath();
    points.forEach((p, i) => { const q = toMap(view, p); if (i) g.lineTo(q.x, q.y); else g.moveTo(q.x, q.y); });
    g.lineCap = g.lineJoin = 'round';
    g.setLineDash([]);
    g.strokeStyle = 'rgb(8 9 13 / .75)';
    g.lineWidth = 6 * u;
    g.stroke();
    g.setLineDash(dashed ? [0.1, 5.6 * u] : []);
    g.strokeStyle = C.contour;
    g.lineWidth = 3.1 * u;
    g.stroke();
    g.setLineDash([]);
  };
  stroke([...start, ...ahead.slice(0, wheels)], r.mode === 'pied');
  if (r.mode === 'pied') { stroke([...start, ...ahead], true); return; }
  stroke(wheels ? ahead.slice(wheels - 1) : [...start, ...ahead], true);
}
/** Part de l'écart que la zone rattrape par seconde quand elle se recentre : elle glisse, sans sauter. */
const ZONE_EASE = 4;
/** Ce que les deux cartes montrent de la zone. Pas dessinée depuis `at` + une demi-seconde, ou autre partie : elle se pose tout de suite. */
let drawn: { state: GameState; at: number; x: number; z: number; r: number } | null = null;
function zoneNow(s: GameState, z: NonNullable<GameState['nav']['search']>): { center: Vec2; radius: number } {
  const at = performance.now(), { x, z: depth } = z.center;
  if (!drawn || drawn.state !== s || at - drawn.at > 500) drawn = { state: s, at, x, z: depth, r: z.radius };
  const k = 1 - Math.exp(-ZONE_EASE * (at - drawn.at) / 1000);
  Object.assign(drawn, { at, x: drawn.x + (x - drawn.x) * k, z: drawn.z + (depth - drawn.z) * k, r: drawn.r + (z.radius - drawn.r) * k });
  return { center: { x: drawn.x, z: drawn.z }, radius: drawn.r };
}
/** Où la police le cherche. */
export function searchZone(g: G, s: GameState, view: MapView, u: number): void {
  const z = s.nav.search;
  if (!z || !store.api.settings.map.filters.police) return;
  const { center, radius } = zoneNow(s, z), p = toMap(view, center), r = radius * view.scale;
  g.beginPath();
  g.arc(p.x, p.y, r, 0, Math.PI * 2);
  g.fillStyle = 'rgb(105 176 255 / .13)';
  g.fill();
  g.setLineDash([7 * u, 5 * u]);
  g.strokeStyle = 'rgb(105 176 255 / .85)';
  g.lineWidth = 1.6 * u;
  g.stroke();
  g.setLineDash([]);
}

// --- Aide -------------------------------------------------------------------------------------

/** Dessine dans le repère d'un bâtiment, droit ou en biais. À appeler dans `inWorld`. */
export function aslant(g: G, o: Pick<MapObject, 'rect' | 'angle'>, draw: () => void): void {
  if (!o.angle) return draw();
  const c = rectCenter(o.rect);
  g.save();
  g.translate(c.x, c.z); g.rotate(-o.angle); g.translate(-c.x, -c.z);
  draw();
  g.restore();
}
/** Un bâtiment entouré : sous la souris, ou celui où il se trouve. */
export function outline(g: G, view: MapView, at: string | CellRect, color: string, width: number): void {
  const b = typeof at === 'string' ? store.api.map.buildings.find((x) => x.id === at) : { rect: at };
  if (!b) return;
  const { rect } = b;
  inWorld(g, view, () => {
    g.strokeStyle = color;
    g.lineWidth = width / view.scale;
    aslant(g, b, () => g.strokeRect(rect.cx, rect.cz, rect.w, rect.d));
  });
}
