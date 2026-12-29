/** Grande carte (Tab ou M) : elle s'ouvre sur lui, se déplace, cherche, filtre, et envoie quelqu'un. */
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Frame } from '../../app/api';
import { districtOf, fromMap, headingOnMap, isDistrictKnown, isFullyKnown, pinToEdge, toMap } from '../../core/nav';
import { clamp, distance, inMap, inRect, intoMap } from '../../core/query';
import { onMotorway } from '../../core/world/deck';
import { MAP_FILTER_IDS, MARKER_ICONS, type DistrictId, type GameState, type MapFilterId, type MapView, type MarkerIcon, type Vec2 } from '../../core/types';
import { DISTRICTS, GANGS, NAV, STREETS } from '../../data';
import { hero } from '../direct';
import { Icon, type IconId } from '../icons';
import { toggleMap } from '../input';
import { keyName } from '../keyboard';
import { News, news } from '../news';
import { Button, whyNot } from '../parts';
import { BringCar } from '../phone/bring';
import { advice } from '../places';
import { Team, canWatch, inTrouble, pickTarget, prepareTeam, whyNoTeam } from '../remote';
import { Reputation } from '../reputation';
import { managementKey, store, useGame, useLocal } from '../store';
import { money, v3Open } from '../text';
import { SCALE_NAMES } from '../scale';
import { followers, goThere, goToSubject, sendMen, sendThere } from './act';
import { C, GANG_COLORS, GANG_INKS, LEVELS, levelOf } from './base';
import { CRESTS, MARKER_LOOK, targetOf, titleOf, type Blip, type Subject } from './blips';
import { CROWN, Field, brush, crests, districtNames, endNames, exitSigns, gangsKnown, ground, landNames, lasting, outline, overlap, remaining, route, searchZone, slide, tally, tripOf, wayNames, type Box, type Point } from './draw';
import { chiefOf, describe, find, goalOf, underPoint, type Facts, type Found } from './facts';
import { drawHouses, houseNames } from './houses';
import { landOf } from './land';
import { cost, frameLoop, onFrame, placeOf, refresh, shownBlips, whereIAm } from './loop';
import { arrow, label, mark, plant, widthOf } from './marks';
import { meters } from './mini';
import { insideOf } from './plan';

const [CITY, AREA, STREET] = LEVELS;
const MAX_SCALE = STREET * 1.7;
/** Millisecondes de la pulsation à l'ouverture. */
const PULSE = 1800;
/** Pixels par seconde au clavier. */
const PAN = 900;

/** La vue : gardée tant que la carte est ouverte. `to` : là où elle glisse. */
const cam = { center: { x: 0, z: 0 } as Vec2, scale: AREA, to: null as { center: Vec2; scale: number } | null, pulse: -1e9, fresh: false, whole: false, /** 1 : nord en haut ; 0 : comme la caméra. */ north: 0 };
let view: MapView | null = null;
let hits: (Point & { blip: Blip })[] = [];
/** Repères hors du cadre, accrochés au bord. Un clic y mène la vue. */
interface Pin extends Point { blip: Blip; pos: Vec2; text: string; textX: number; textY: number; box: Box }
let pins: Pin[] = [];
/** Au bord, au plus. La planque et la destination passent d'abord. */
const PINS = 6;
/** L'aide et les boutons posés sur la carte : ni repère ni nom dessous. */
let covers: Box[] = [];
let hovered: Subject | null = null;
const held = new Set<string>();

interface Card { subject: Subject; at: Vec2 }
let openCard: ((c: Card | null) => void) | null = null, cardOpen = false;
let dropTip: (() => void) | null = null;
let focusSearch: (() => void) | null = null;

/** À l'ouverture : jusqu'où il peut être du centre, en part de la demi-carte. */
const AWAY = 0.6;
/**
 * Le cadrage d'ouverture. Au milieu de la ville, il est au centre. Près du bord, la vue glisse vers la ville pour ne pas montrer
 * du vide, sans jamais l'éloigner de plus de `AWAY` du centre. Yaw, taille et échelle sont ceux du premier dessin.
 */
function framed(p: Vec2, v: MapView): Vec2 {
  const { map } = store.api, COLS = 14, ROWS = 10;
  const spots = Array.from({ length: COLS * ROWS }, (_, i) => fromMap({ ...v, center: { x: 0, z: 0 } }, ((i % COLS) + 0.5) * v.width / COLS, (Math.floor(i / COLS) + 0.5) * v.height / ROWS));
  /** Part de la vue où il y a quelque chose à voir. L'eau compte peu. */
  const full = (c: Vec2) => spots.reduce((n, o) => {
    const x = c.x + o.x, z = c.z + o.z;
    return !inMap(map, x, z) ? n : n + (map.water.some((r) => inRect({ x, z }, r)) ? 0.4 : 1);
  }, 0) / spots.length;
  let best = p, top = -Infinity;
  for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) {
    const c = fromMap({ ...v, center: p }, v.width / 2 * (1 + (i / 4) * AWAY), v.height / 2 * (1 + (j / 4) * AWAY));
    // À peu de chose près, il reste au centre.
    const score = full(c) - 0.1 * Math.hypot(i / 4, j / 4);
    if (score > top + 1e-9) { top = score; best = c; }
  }
  return best;
}
/** C ou le bouton : lui, au centre exactement, même s'il y a du vide autour. */
export function recenterMap(): void {
  const s = store.api.getState();
  if (!s) return;
  cam.to = { center: { ...whereIAm(s, 1).pos }, scale: Math.max(cam.scale, AREA) };
  cam.pulse = performance.now();
}
const DIRS: Record<string, Point> = {
  KeyW: { x: 0, y: -1 }, ArrowUp: { x: 0, y: -1 }, KeyS: { x: 0, y: 1 }, ArrowDown: { x: 0, y: 1 },
  KeyA: { x: -1, y: 0 }, ArrowLeft: { x: -1, y: 0 }, KeyD: { x: 1, y: 0 }, ArrowRight: { x: 1, y: 0 },
};
/** Touches de la grande carte ouverte. Vrai : la touche est à elle, personne d'autre ne doit la lire. */
export function mapKey(e: KeyboardEvent): boolean {
  if (DIRS[e.code]) { held.add(e.code); e.preventDefault(); return true; }
  if (e.code === 'Equal' || e.code === 'NumpadAdd') zoomBy(1.35);
  else if (e.code === 'Minus' || e.code === 'NumpadSubtract') zoomBy(1 / 1.35);
  else if (e.code === 'KeyC') { if (!e.repeat) { store.sound('clic'); recenterMap(); } }
  else if (e.code === 'KeyV') { if (!e.repeat) { store.sound('clic'); wholeMap(); } }
  else if (e.code === 'KeyF' || e.code === 'Slash') { e.preventDefault(); focusSearch?.(); }
  else if (e.code === 'Escape' && cardOpen) openCard?.(null);
  else if (store.api.settings.keys.camera_gauche.includes(e.code)) { if (!e.repeat) store.api.renderer.rotateCamera(-1); }
  else if (store.api.settings.keys.camera_droite.includes(e.code)) { if (!e.repeat) store.api.renderer.rotateCamera(1); }
  // Ni les ordres, ni les onglets, ni la caméra dessous.
  else return /^(Key|Digit|Numpad\d)/.test(e.code) && !store.api.settings.keys.carte.includes(e.code) && !store.api.settings.keys.pause.includes(e.code);
  return true;
}
export const mapKeyUp = (code: string): void => { held.delete(code); };
/** Le plus loin : la ville entière dans le cadre, nord en haut. */
const fitting = (w: number, h: number): number => Math.min(CITY, w / store.api.map.width, h / store.api.map.depth) * 0.985;
const lowest = (): number => (view ? fitting(view.width, view.height) : CITY);
const middle = (): Vec2 => { const { x0, z0, width, depth } = store.api.map; return { x: x0 + width / 2, z: z0 + depth / 2 }; };
/** V ou le bouton : la ville entière, ou le retour à lui si elle y est déjà. */
export function wholeMap(): void {
  if (!view) return;
  if ((cam.to ?? cam).scale < lowest() * 1.05) { recenterMap(); return; }
  cam.to = { center: middle(), scale: lowest() };
}
/** En dessous, en pixels par mètre, on regarde la ville entière : seulement les grands traits et les grands noms. */
const FAR = CITY / 2;
function zoomBy(k: number, x?: number, y?: number): void {
  if (!view) return;
  const from = cam.to ?? cam, scale = clamp(from.scale * k, lowest(), MAX_SCALE);
  // Le point sous le curseur ne bouge pas.
  const v = { ...view, center: from.center, scale: from.scale }, px = x ?? view.width / 2, py = y ?? view.height / 2;
  const p = fromMap(v, px, py), q = fromMap({ ...v, scale }, px, py);
  const center = { x: from.center.x + p.x - q.x, z: from.center.z + p.z - q.z };
  // En s'éloignant, la ville revient dans le cadre : tout au bout, on la voit en entier.
  const pull = k < 1 ? clamp((CITY - scale) / Math.max(1e-6, CITY - lowest()), 0, 1) ** 2 : 0;
  cam.to = { scale, center: inTown({ x: center.x + (middle().x - center.x) * pull, z: center.z + (middle().z - center.z) * pull }) };
}
const inTown = (p: Vec2): Vec2 => intoMap(store.api.map, p);
function drag(dx: number, dy: number): void {
  if (!view) return;
  const a = fromMap(view, 0, 0), b = fromMap(view, dx, dy);
  cam.to = null;
  cam.center = inTown({ x: cam.center.x - (b.x - a.x), z: cam.center.z - (b.z - a.z) });
}
function lookAt(p: Vec2, scale = Math.max(cam.scale, AREA * 1.3)): void { cam.to = { center: view ? framed(inTown(p), { ...view, scale }) : inTown(p), scale }; }

// --- Dessin ------------------------------------------------------------------------------------

function paint(canvas: HTMLCanvasElement, w: number, h: number, frame: Frame, card: Card | null): void {
  const { state: s, alpha } = frame, { renderer, settings, map } = store.api, now = performance.now();
  const dx = [...held].reduce((n, c) => n + DIRS[c]!.x, 0), dy = [...held].reduce((n, c) => n + DIRS[c]!.y, 0);
  if (dx || dy) dropTip?.();
  if (dx || dy) drag(-dx * PAN * frame.realDt, -dy * PAN * frame.realDt);
  if (cam.to) {
    const k = 1 - Math.exp(-frame.realDt * 16);
    cam.center = { x: cam.center.x + (cam.to.center.x - cam.center.x) * k, z: cam.center.z + (cam.to.center.z - cam.center.z) * k };
    cam.scale += (cam.to.scale - cam.scale) * k;
    if (Math.abs(cam.to.scale / cam.scale - 1) < 0.002 && distance(cam.to.center, cam.center) * cam.scale < 0.5) { Object.assign(cam, cam.to); cam.to = null; }
  }
  const me = whereIAm(s, alpha);
  if (cam.whole && w && h) { cam.whole = cam.fresh = false; cam.scale = fitting(w, h); cam.center = middle(); cam.north = 1; }
  // La ville entière se lit nord en haut : elle n'est pas carrée, et rien n'y suit plus la caméra. La carte tourne en douceur d'un sens à l'autre.
  const side = Math.atan2(Math.sin(renderer.cameraYaw()), Math.cos(renderer.cameraYaw())), up = settings.map.northUp || (cam.to ?? cam).scale < FAR ? 1 : 0;
  cam.north = cam.fresh ? up : Math.abs(up - cam.north) < 0.002 ? up : cam.north + (up - cam.north) * (1 - Math.exp(-frame.realDt * 12));
  const yaw = side * (1 - cam.north);
  if (cam.fresh && w && h) { cam.fresh = false; cam.center = framed(me.pos, { center: me.pos, scale: cam.scale, yaw, width: w, height: h }); }
  view = { center: cam.center, scale: cam.scale, yaw, width: w, height: h };
  const level = levelOf(view.scale), u = 1.12, g = brush(canvas, w, h), field = new Field(covers);
  g.imageSmoothingQuality = 'high';
  ground(g, s, view, level);
  if (level) drawHouses(g, s, view, level);
  const inside = me.there ? insideOf(s, me.pos) : null;
  if (inside) outline(g, view, inside.buildingId ?? inside.rect, C.toi, 2);
  if (hovered?.kind === 'batiment') outline(g, view, hovered.id, C.contour, 2);
  if (card?.subject.kind === 'batiment') outline(g, view, card.subject.id, C.contour, 2.5);
  searchZone(g, s, view, u);
  const far = view.scale < FAR;
  if (level < 2) crests(g, s, view, far ? 13 : 20, field);
  const at = toMap(view, me.pos);
  if (me.there) field.take(at.x, at.y, 25);
  const floor = inside && (inside.venueId || inside.house ? inside.name : inside.floor === undefined ? `${inside.name}, rez-de-chaussée` : `Immeuble, ${inside.floor ? inside.name : 'hall'}`);
  if (floor && !field.text(at.x, at.y + 28, widthOf(g, floor, 14), 14)) field.take(at.x, at.y + 28, 14);

  // D'abord les places des repères, puis les noms autour.
  const shown: (Point & { blip: Blip })[] = [], away: { b: Blip; p: Point; pos: Vec2 }[] = [];
  for (const b of [...shownBlips(s)].sort((a, c) => c.rank - a.rank)) {
    if (b.close && view.scale < FAR) continue;
    if (b.level > level && !(b.level === level + 1 && b.rank >= 4 && view.scale > CITY * 1.25)) continue;
    const pos = placeOf(b, alpha), p = toMap(view, pos);
    if (b.pin && (p.x < EDGE || p.y < EDGE || p.x > w - EDGE || p.y > h - EDGE || covers.some((o) => overlap(o, { x: p.x - 9, y: p.y - 9, w: 18, h: 18 })))) { away.push({ b, p, pos }); continue; }
    // La planque passe à côté de la flèche, jamais dessous.
    if (b.key === 'planque' && me.there) {
      const dx = p.x - at.x, dy = p.y - at.y, d = Math.hypot(dx, dy);
      if (d < BESIDE) { p.x = at.x + (d > 1 ? dx / d : 0) * BESIDE; p.y = at.y + (d > 1 ? dy / d : -1) * BESIDE; }
    }
    if (p.x < -20 || p.y < -20 || p.x > w + 20 || p.y > h + 20) continue;
    // Le drapeau ne chasse pas l'icône du lieu où il mène : il se plante au-dessus.
    if (b.rank < 7 && shown.some((o) => o.blip.key !== 'but' && Math.hypot(o.x - p.x, o.y - p.y) < 17 * u)) continue;
    shown.push({ ...p, blip: b });
    field.take(p.x, p.y, 10 * u);
  }
  // La destination dit toujours son nom, au plus près, et le garde avant les noms des rues.
  const but = shown.find((o) => o.blip.key === 'but'), name = but && goalOf(s, me.pos)?.name, host = but && shown.find((o) => o !== but && Math.hypot(o.x - but.x, o.y - but.y) < 15 * u);
  const titles: (Point & { text: string; size: number; color: string })[] = [], told = new Set<Blip>();
  /** Un nom qui doit se lire : dessous, à côté ou dessus, là où il y a de la place. */
  const entitle = (foot: Point, text: string, size: number, color: string, rise: number) => {
    const wide = widthOf(g, text, size), side = wide / 2 + 20;
    const spots: Point[] = [{ x: foot.x, y: foot.y + 20 }, { x: foot.x + side, y: foot.y }, { x: foot.x - side, y: foot.y }, { x: foot.x, y: foot.y - rise }, { x: foot.x + side, y: foot.y + 20 }, { x: foot.x - side, y: foot.y + 20 }, { x: foot.x, y: foot.y + 38 }];
    const inFrame = (p: Point) => p.x > wide / 2 + 4 && p.x < w - wide / 2 - 4 && p.y > 10 && p.y < h - 10;
    titles.push({ ...(spots.find((p) => inFrame(p) && field.text(p.x, p.y, wide, size)) ?? spots.find(inFrame) ?? spots[0]!), text, size, color });
  };
  if (but && name) {
    Object.assign(but, plant(but, host ? [host] : [], u));
    entitle(host ?? but, name, 14.5, C.contour, host ? 42 : 34);
    told.add(but.blip);
    if (host) told.add(host.blip);
    field.take(but.x + 5 * u, but.y - 8 * u, 8 * u);
  }
  pins = pinned(g, s, away, me.pos, u);
  // Un lieu au ras du cadre laisse la place au repère du bord. Un homme, lui, se montre toujours.
  for (let i = shown.length - 1; i >= 0; i--) if (!shown[i]!.blip.body && shown[i]!.blip.rank < 7 && pins.some((p) => overlap(p.box, { x: shown[i]!.x - 9, y: shown[i]!.y - 9, w: 18, h: 18 }))) shown.splice(i, 1);
  for (const p of pins) { field.take(p.x, p.y, 11 * u); if (p.text) field.text(p.textX, p.textY, widthOf(g, p.text, 13), 13); }
  // Celui qui vient dit toujours son nom et son temps, à tous les zooms.
  for (const o of shown) {
    if (!o.blip.note || told.has(o.blip)) continue;
    entitle(o, titleOf(o.blip), 14, '#bff3d1', 21);
    told.add(o.blip);
  }
  // La planque dit son nom à tous les zooms ; l'épicerie, tant qu'elle n'a pas été braquée.
  for (const o of shown) {
    if (told.has(o.blip) || !(o.blip.key === 'planque' || (advice(s) === 'epicerie' && o.blip.key === `coup${map.heist.buildingId}`))) continue;
    entitle(o, o.blip.label.split(',')[0]!, 13.5, o.blip.color === C.equipe ? '#bff3d1' : C.texte, 21);
    told.add(o.blip);
  }
  route(g, s, view, me.pos, u);
  // De loin, peu de noms : quartiers, autoroutes et sorties. Les avenues, puis les rues, arrivent en s'approchant.
  if (far) {
    districtNames(g, s, view, 13.5, field, true, true);
    exitSigns(g, view, 11, field);
    endNames(g, view, 11.5, field);
    wayNames(g, s, view, 12, field, 420, 2);
    landNames(g, s, view, 12, field, true);
  } else if (level === 0) {
    districtNames(g, s, view, 16, field, true);
    exitSigns(g, view, 12, field);
    endNames(g, view, 12, field);
    wayNames(g, s, view, 13, field, 420, view.scale < CITY ? 1 : 0, 0.9);
    landNames(g, s, view, 13, field);
  } else {
    districtNames(g, s, view, 17, field, false);
    exitSigns(g, view, 13, field);
    endNames(g, view, 13, field);
    wayNames(g, s, view, level === 1 ? 14 : 16, field, 380);
    landNames(g, s, view, 14, field);
  }
  for (const o of shown.reverse()) {
    const { blip: b } = o;
    g.globalAlpha = b.alpha ?? 1;
    mark(g, b, o.x, o.y, u, b.heading === undefined && !(b.body && b.shape === 'auto') ? 0 : headingOnMap(view, b.body?.heading ?? b.heading ?? 0), b.ratio);
    g.globalAlpha = 1;
  }
  hits = shown;
  // Les noms des lieux : tous dans la rue, les plus utiles dans le quartier.
  const named = new Set<string>(), written: (Point & { text: string })[] = titles.slice();
  const naming = ({ subject: x }: Blip) => { const id = x?.kind === 'batiment' ? x.id : x?.kind === 'civique' ? map.civics.find((c) => c.id === x.id)?.buildingId : null; if (id) named.add(id); };
  told.forEach(naming);
  if (inside?.buildingId) named.add(inside.buildingId);
  for (const o of [...shown].reverse()) {
    const { blip: b } = o, min = level === 2 ? 1 : level === 1 ? 4 : 9;
    const text = b.label.split(',')[0]!;
    if (b.rank < min || told.has(b) || text === inside?.name) continue;
    // Un lieu et le coup qu'on y fait portent le même nom : une fois suffit.
    if (written.some((x) => x.text === text && Math.hypot(x.x - o.x, x.y - o.y) < 130)) { naming(b); continue; }
    const width = widthOf(g, text, 13), x = clamp(o.x, width / 2 + 4, w - width / 2 - 4), y = o.y + (o.y > h - 34 ? -19 : 19) * (b.size && b.size > 1.1 ? 1.12 : 1);
    if (!field.text(x, y, width, 13)) continue;
    // Le nom d'un policier perdu de vue s'efface avec lui.
    g.globalAlpha = b.alpha ?? 1;
    label(g, text, x, y, 13, b.color === C.equipe ? '#bff3d1' : C.texte);
    g.globalAlpha = 1;
    written.push({ x, y, text });
    naming(b);
  }
  if (level === 2) houseNames(g, s, view, 13, field, named);
  for (const x of titles) label(g, x.text, x.x, x.y, x.size, x.color, 'center', 700);
  for (const p of pins) {
    mark(g, p.blip, p.x, p.y, u, p.blip.body && p.blip.shape === 'auto' ? headingOnMap(view, p.blip.body.heading) : 0, p.blip.ratio);
    if (p.text) label(g, p.text, p.textX, p.textY, 13, p.blip.color === C.equipe ? '#bff3d1' : C.texte, 'center', 700);
  }
  const age = now - cam.pulse;
  if (age < PULSE) {
    for (const late of [0, 0.33]) {
      const t = age / PULSE * 1.5 - late;
      if (t <= 0 || t >= 1) continue;
      g.beginPath();
      g.arc(at.x, at.y, 14 + t * 62, 0, Math.PI * 2);
      g.strokeStyle = me.there ? C.toi : C.equipe;
      g.globalAlpha = (1 - t) * 0.9;
      g.lineWidth = 3;
      g.stroke();
    }
    g.globalAlpha = 1;
  }
  if (me.there) {
    arrow(g, at.x, at.y, 1.35, headingOnMap(view, me.heading));
    if (floor) label(g, floor, at.x, at.y + 28, 14, C.contour);
  }
}

/** À cette distance du bord, en pixels, un repère s'y accroche. */
const EDGE = 20;
/** Entre la flèche et la planque, en pixels. */
const BESIDE = 36;
/** La place des repères hors du cadre : sur le bord, du côté où ils sont, avec leur nom et leur distance. */
function pinned(g: CanvasRenderingContext2D, s: GameState, away: { b: Blip; p: Point; pos: Vec2 }[], from: Vec2, u: number): Pin[] {
  const out: Pin[] = [], v = view!;
  const goal = away.some((x) => x.b.key === 'but') ? goalOf(s, from) : null, home = away.find((x) => x.b.key === 'planque');
  for (const { b, p, pos } of away) {
    if (out.length >= PINS) break;
    // Il va à la planque : un seul repère pour les deux.
    if (b.key === 'but' && home && distance(home.pos, pos) < 14) continue;
    const far = meters(b.key === 'but' && goal ? goal.left : distance(from, pos)), name = b.key === 'but' ? goal?.name ?? '' : b.text ? '' : b.label.split(',')[0]!;
    const long = `${name} ${far}`, text = b.note ? titleOf(b) : name && widthOf(g, long, 13) < 190 ? long : far, half = Math.max(12 * u, widthOf(g, text, 13) / 2 + 4);
    const lay = (q: Point) => {
      const low = q.y > v.height - 46, textX = clamp(q.x, half + 4, v.width - half - 4), left = Math.min(q.x - 12 * u, textX - half), right = Math.max(q.x + 12 * u, textX + half);
      return { textX, textY: q.y + (low ? -21 : 21), box: { x: left, y: q.y - (low ? 31 : 13), w: right - left, h: 44 } };
    };
    const edge = pinToEdge(v, p, EDGE + 2);
    const at = slide(v, edge, (q) => { const { box } = lay(q); return covers.every((o) => !overlap(o, box)) && out.every((o) => !overlap(o.box, box)); }, 90);
    if (at) out.push({ x: at.x, y: at.y, blip: b, pos, text, ...lay(at) });
  }
  return out;
}

// --- Écran -------------------------------------------------------------------------------------

/** Une ancienne partie vient de s'ouvrir dans la grande ville : `nav.memo.agrandie`, posé par sa conversion. L'annonce tient tant que la carte est ouverte. */
let grown: GameState | null = null, asked: GameState | null = null;
/** Une image des cartes. La carte s'ouvre d'elle-même une seule fois, sur l'ensemble, dès que rien d'autre n'est devant. */
export function frameMaps(frame: Frame): void {
  const { state: s } = frame;
  if (asked !== s && s.nav.memo.agrandie !== undefined && !store.local.modals.length && !store.local.mapOpen && store.local.screen !== 'menu') {
    asked = grown = s;
    toggleMap();
  } else if (grown && !store.local.mapOpen) grown = null;
  frameLoop(frame);
}
export function BigMap() {
  const { mapOpen } = useLocal((l) => l.mapOpen);
  return mapOpen ? <BigMapBody /> : null;
}
let openedAt = 0;
/** Appelé par la touche : la mesure part de l'appui. */
export function mapOpening(): void {
  openedAt = performance.now();
  const s = store.api.getState();
  if (!s) return;
  const me = whereIAm(s, 1);
  Object.assign(cam, { center: { ...me.pos }, scale: onMotorway(store.api.map, me.pos) ? CITY / 1.5 : me.driving ? AREA / 1.6 : AREA, to: null, pulse: openedAt, fresh: true, whole: grown === s });
  held.clear();
  hovered = null;
  refresh();
}
function BigMapBody() {
  const [card, setCard] = useState<Card | null>(null), { mapTab } = useLocal((l) => l.mapTab);
  const open = v3Open(store.api.map), tab = open ? mapTab : 'ville', s = useGame((x) => inTrouble(x).length), bad = inTrouble(s).length;
  const cardRef = useRef<Card | null>(null);
  cardRef.current = card;
  useEffect(() => {
    openCard = setCard;
    cardOpen = card !== null;
    return () => { openCard = null; cardOpen = false; };
  }, [card]);
  return (
    <div class="grande-carte" onPointerDown={(e) => { if (e.target === e.currentTarget) toggleMap(); }}>
      <section aria-label="Carte de la ville">
        <View card={cardRef} setCard={setCard} team={tab === 'equipe'}>
          {grown && <p class="carte-annonce" role="status"><b>La ville s'est agrandie</b><span>Un nouveau quartier se découvre en y entrant.</span></p>}
          {card && <CardBox card={card} close={() => setCard(null)} show={setCard} />}
        </View>
        <aside>
          <header>{open ? <nav class="carte-onglets" aria-label="Carte et équipe">
            {(['ville', 'equipe'] as const).map((id) => <button type="button" key={id} aria-pressed={tab === id} onClick={() => { store.sound('clic'); setCard(null); store.set({ mapTab: id }); refresh(); }}>{id === 'ville' ? 'La ville' : 'L\'équipe'}{id === 'equipe' && bad > 0 && <b class="moins"> !</b>}</button>)}
          </nav> : <h2>La ville</h2>}<button type="button" class="rond" aria-label="Fermer la carte" onClick={toggleMap}><Icon id="fermer" /></button></header>
          <div class="carte-corps" key={tab}>{tab === 'equipe' ? <Team /> : <Town show={setCard} />}</div>
        </aside>
      </section>
    </div>
  );
}

function View({ card, setCard, team, children }: { card: { current: Card | null }; setCard: (c: Card | null) => void; team: boolean; children: preact.ComponentChildren }) {
  const canvas = useRef<HTMLCanvasElement>(null), box = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<{ facts: Facts; x: number; y: number } | null>(null);
  const grab = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  useEffect(() => {
    dropTip = () => setTip(null);
    const c = canvas.current!, wrap = box.current!;
    let w = 0, h = 0, first = true;
    const over = [...wrap.querySelectorAll<HTMLElement>('.grande-carte-aide, .carte-outils')];
    const measure = () => { w = wrap.clientWidth; h = wrap.clientHeight; covers = over.map((o) => ({ x: o.offsetLeft - 4, y: o.offsetTop - 4, w: o.offsetWidth + 8, h: o.offsetHeight + 8 })); };
    measure();
    const watch = new ResizeObserver(measure);
    [wrap, ...over].forEach((o) => watch.observe(o));
    const draw = (frame: Frame) => {
      paint(c, w, h, frame, card.current);
      const el = wrap.querySelector<HTMLElement>('.fiche-carte');
      if (el && card.current && view) {
        // La fiche suit son point, et reste dans le cadre.
        const p = toMap(view, card.current.at), bw = el.offsetWidth, bh = el.offsetHeight;
        const x = p.x + 22 + bw > w - 8 ? p.x - 22 - bw : p.x + 22;
        el.style.transform = `translate(${Math.round(clamp(x, 8, w - bw - 8))}px, ${Math.round(clamp(p.y - bh / 3, 8, Math.max(8, h - bh - 8)))}px)`;
      }
      if (first) { first = false; cost.open = performance.now() - openedAt; }
    };
    // Tout de suite : la carte est là dès la première image.
    if (store.frame) draw({ ...store.frame, realDt: 0 });
    const stop = onFrame(draw);
    const wheel = (e: WheelEvent) => { e.preventDefault(); setTip(null); zoomBy(Math.exp(-clamp(e.deltaY, -120, 120) * 0.0022), e.offsetX, e.offsetY); };
    c.addEventListener('wheel', wheel, { passive: false });
    return () => { stop(); watch.disconnect(); c.removeEventListener('wheel', wheel); view = null; dropTip = null; held.clear(); };
  }, []);
  const pinAt = (e: MouseEvent): Pin | undefined => pins.findLast(({ box: o }) => e.offsetX >= o.x && e.offsetY >= o.y && e.offsetX <= o.x + o.w && e.offsetY <= o.y + o.h);
  const hit = (e: MouseEvent): Card | null => {
    const s = store.api.getState();
    if (!view || !s) return null;
    const pin = pinAt(e);
    if (pin) return { subject: pin.blip.subject ?? { kind: 'point', pos: pin.pos }, at: pin.pos };
    // `hits` va du moins important au plus important.
    const near = hits.filter((o) => Math.hypot(o.x - e.offsetX, o.y - e.offsetY) < 14 && o.blip.subject).at(-1);
    if (near) return { subject: near.blip.subject!, at: near.blip.pos };
    const p = fromMap(view, e.offsetX, e.offsetY);
    return { subject: underPoint(s, p), at: p };
  };
  return (
    <div class="grande-carte-vue" ref={box}>
      <canvas
        ref={canvas} role="img" aria-label="Carte de la ville"
        onPointerDown={(e) => {
          const s = store.api.getState(), c = hit(e);
          if (!s || !c) return;
          setTip(null);
          if (e.button === 2) {
            const p = fromMap(view!, e.offsetX, e.offsetY);
            // Sans personnage, ou avec Majuscule : l'équipe y va toute seule, comme avant.
            if (s.phase === 'mission' && (e.shiftKey || !hero(s))) { sendThere(p, e.shiftKey); return; }
            if (goToSubject(s, c.subject, p)) setCard(null);
            return;
          }
          if (e.button > 1) return;
          e.preventDefault();
          grab.current = { x: e.clientX, y: e.clientY, moved: false };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const g = grab.current;
          if (g) {
            if (!g.moved && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 4) return;
            g.moved = true;
            drag(e.clientX - g.x, e.clientY - g.y);
            g.x = e.clientX;
            g.y = e.clientY;
            return;
          }
          const s = store.api.getState(), c = hit(e);
          hovered = c?.subject ?? null;
          e.currentTarget.style.cursor = pinAt(e) ? 'pointer' : '';
          setTip(s && c && c.subject.kind !== 'point' ? { facts: describe(s, c.subject, c.at), x: e.offsetX, y: e.offsetY } : null);
        }}
        onPointerUp={(e) => {
          const g = grab.current, s = store.api.getState();
          grab.current = null;
          if (!g || g.moved || e.button !== 0 || !s || !view) return;
          store.sound('clic');
          // Au bord : la vue glisse jusqu'à lui, sans rien ouvrir.
          const pin = pinAt(e);
          if (pin) { setCard(null); lookAt(pin.pos, cam.scale); return; }
          if (team && pickTarget(s, fromMap(view, e.offsetX, e.offsetY))) { refresh(); return; }
          setCard(hit(e));
        }}
        onPointerCancel={() => { grab.current = null; }}
        onPointerLeave={() => { hovered = null; setTip(null); }}
      />
      {tip && !grab.current && <Tip {...tip} />}
      {children}
      <Tools team={team && (store.api.getState()?.unlocks.includes('missions_equipe') ?? false)} />
    </div>
  );
}
/** Au survol : nom, à qui, état, ce qu'on peut y faire. */
function Tip({ facts: f, x, y }: { facts: Facts; x: number; y: number }) {
  const left = view !== null && x > view.width - 270, up = view !== null && y > view.height - 150;
  return (
    <div class="bulle-carte" style={{ left: `${x + (left ? -16 : 16)}px`, top: `${y + (up ? -12 : 14)}px`, transform: `translate(${left ? '-100%' : '0'}, ${up ? '-100%' : '0'})` }}>
      <b>{f.title}</b>{f.also && <span>{f.also}</span>}{f.owner && <small>{f.owner}</small>}
      {f.lines.slice(0, 3).map((l) => <span key={l}>{l}</span>)}
      {f.actions.length > 0 && <em>{f.actions.join(', ')}</em>}
    </div>
  );
}
/** En bas de la carte : l'échelle, le nord, recentrer, et les gestes. */
function Tools({ team }: { team: boolean }) {
  const { settings } = store.api, { northUp } = settings.map, needle = useRef<HTMLSpanElement>(null);
  useLocal(() => settings.map.northUp);
  useEffect(() => onFrame(() => { if (needle.current && view) needle.current.style.transform = `rotate(${(view.yaw * 180) / Math.PI}deg)`; }), []);
  const s = store.api.getState()!, solo = s.phase === 'mission' && !hero(s);
  return (
    <>
      <p class="grande-carte-aide">{team ? 'Clic : choisir la cible de ton équipe' : solo ? <><kbd>Clic droit</kbd> y envoyer l'équipe</> : <><kbd>Clic droit</kbd> itinéraire <kbd>Clic</kbd> détails et repère</>}</p>
      <div class="carte-outils">
        <button type="button" aria-label="Zoomer" title="Zoomer" onClick={() => zoomBy(1.6)}>+</button>
        <button type="button" aria-label="Dézoomer" title="Dézoomer" onClick={() => zoomBy(1 / 1.6)}>−</button>
        <button type="button" aria-pressed={northUp} title={northUp ? 'Nord en haut. Clic : comme la caméra' : 'Orientée comme la caméra. Clic : nord en haut'} onClick={() => { store.sound('clic'); setMap({ northUp: !northUp }); }}><span ref={needle} class="boussole">N<i /></span></button>
        <button type="button" title={`Toute la ville (${keyName('KeyV')})`} aria-label="Toute la ville" onClick={() => { store.sound('clic'); wholeMap(); }}><Icon id="carte" /></button>
        <button type="button" title={`Revenir à toi (${keyName('KeyC')})`} aria-label="Revenir à toi" onClick={() => { store.sound('clic'); recenterMap(); }}><Icon id="recentrer" /></button>
      </div>
    </>
  );
}
export function setMap(patch: Partial<typeof store.api.settings.map>): void {
  store.api.updateSettings({ map: { ...store.api.settings.map, ...patch } });
  // Changé carte ouverte : le jeu s'arrête ou repart tout de suite.
  if (patch.pause !== undefined && store.local.mapOpen && store.api.getState()?.phase === 'mission') { if (patch.pause) store.holdPause(); else store.dropPause(); }
  refresh();
  store.notify();
}

// --- La fiche d'un point ------------------------------------------------------------------------

function CardBox({ card, close, show }: { card: Card; close: () => void; show: (c: Card | null) => void }) {
  const s = useGame((x) => `${Math.floor(x.time.now)}${store.rev}${JSON.stringify(x.nav.target)}${x.nav.markers.length}`);
  const [placing, setPlacing] = useState(false);
  const { subject: x, at } = card, f = describe(s, x, at), own = x.kind === 'repere' ? s.nav.markers.find((k) => k.id === x.id) : undefined;
  useEffect(() => setPlacing(false), [card]);
  if (x.kind === 'repere' && !own) { queueMicrotask(close); return null; }
  const target = targetOf(s, x) ?? ({ type: 'point', pos: at } as const), current = s.nav.target !== null && JSON.stringify(s.nav.target) === JSON.stringify(target);
  const solo = s.phase === 'mission' && !hero(s), left = current ? remaining(s, whereIAm(s, 1).pos) : null;
  const men = followers(), full = s.nav.markers.length >= NAV.markersMax;
  return (
    <article class="fiche-carte" aria-label={f.title}>
      <header><h3>{f.title}</h3><button type="button" class="rond" aria-label="Fermer" onClick={() => { store.sound('ferme'); close(); }}><Icon id="fermer" /></button></header>
      {f.also && <p>{f.also}</p>}
      {f.owner && <p class="doux">{f.owner}</p>}
      {f.lines.map((l) => <p key={l}>{l}</p>)}
      {!!f.flats?.length && <div class="fiche-boutons">{f.flats.map((x) => <Button key={x.id} onClick={() => { store.sound('clic'); show({ ...card, subject: { kind: 'batiment', id: x.id } }); }}>{x.name}</Button>)}</div>}
      {f.actions.length > 0 && <p class="fiche-actions">{f.actions.join(', ')}</p>}
      {placing || own ? <MarkerForm key={own?.id ?? 'neuf'} id={own?.id ?? null} pos={own?.pos ?? at} icon={own?.icon ?? 'point'} note={own?.note ?? (x.kind === 'batiment' ? f.title.slice(0, NAV.noteMax) : '')} done={() => { refresh(); close(); }} /> : null}
      {!placing && (
        <div class="fiche-boutons">
          {solo ? <Button kind="plein" onClick={() => { sendThere(at, false); close(); }}>Y envoyer l'équipe</Button>
            : current ? <Button onClick={() => goThere(null)}>Arrêter le guidage{left !== null && `, ${meters(left)}`}</Button>
              : <Button kind="plein" onClick={() => { if (goThere(target)) close(); }}>{x.kind === 'homme' ? 'Le rejoindre' : target.type === 'homme' && x.kind !== 'equipe' ? 'Le suivre' : 'Y aller'}</Button>}
          {!solo && men.length > 0 && x.kind !== 'homme' && <Button onClick={() => { sendMen(at); close(); }}>Y envoyer mes hommes</Button>}
          {f.team && s.unlocks.includes('missions_equipe') && <Button why={whyNoTeam(s, f.team)} onClick={() => { prepareTeam(s, f.team!); show(null); refresh(); }}>Envoyer une équipe</Button>}
          {f.team && canWatch(s, f.team) && <Button onClick={() => { prepareTeam(s, f.team!, 'surveiller'); show(null); refresh(); }}>Faire surveiller</Button>}
          {x.kind === 'voiture' && <BringCar s={s} vehicleId={x.id} then={close} />}
          {!hero(s) && <Button onClick={() => { store.api.renderer.focusOn(at); toggleMap(); }}>Y amener la vue</Button>}
          {!own && x.kind !== 'homme' && x.kind !== 'equipe' && <Button why={full ? `${NAV.markersMax} repères au plus : retires-en un` : null} onClick={() => setPlacing(true)}>Poser un repère</Button>}
        </div>
      )}
    </article>
  );
}
function MarkerForm({ id, pos, icon: first, note: text, done }: { id: number | null; pos: Vec2; icon: MarkerIcon; note: string; done: () => void }) {
  const [icon, setIcon] = useState(first), input = useRef<HTMLInputElement>(null);
  const save = () => {
    store.sound('valide');
    store.dispatch({ type: 'set_marker', id, pos: { ...pos }, icon, note: input.current!.value });
    done();
  };
  return (
    <form class="repere-forme" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <div role="group" aria-label="Icône">{MARKER_ICONS.map((k) => <button type="button" key={k} aria-pressed={icon === k} title={MARKER_LOOK[k].name} aria-label={MARKER_LOOK[k].name} onClick={() => { store.sound('clic'); setIcon(k); }}><Icon id={MARKER_LOOK[k].icon} /></button>)}</div>
      <input ref={input} type="text" maxLength={NAV.noteMax} value={text} placeholder="Une note, si tu veux" aria-label="Note" onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') e.currentTarget.blur(); }} />
      <div class="fiche-boutons"><Button kind="plein" onClick={save}>{id === null ? 'Poser' : 'Enregistrer'}</Button>
        {id !== null && <Button onClick={() => { store.sound('ferme'); store.dispatch({ type: 'remove_marker', id }); done(); }}>Retirer</Button>}</div>
    </form>
  );
}

// --- La colonne ---------------------------------------------------------------------------------

/** Les mêmes signes que sur la carte. `icon` absent : un rond pour les hommes, un losange pour les coups. */
const FILTERS: Record<MapFilterId, { name: string; icon?: IconId; color: string }> = {
  equipe: { name: 'Équipe', color: C.equipe }, biens: { name: 'Biens', icon: 'planque', color: C.equipe }, cibles: { name: 'Cibles', color: C.texte },
  commerces: { name: 'Commerces', icon: 'argent', color: C.gris }, receleurs: { name: 'Receleurs', icon: 'main', color: C.texte }, garages: { name: 'Garages', icon: 'volant', color: C.texte },
  contrats: { name: 'Contrats', icon: 'tirer', color: C.texte }, police: { name: 'Police', icon: 'gyrophare', color: C.police },
};
/** La ville d'avant la V3 n'a ni receleur ni garage. */
const V2_FILTERS: MapFilterId[] = ['equipe', 'biens', 'cibles', 'commerces', 'police'];

function Town({ show }: { show: (c: Card) => void }) {
  const s = useGame((x) => `${managementKey(x)}${news(x).length}${JSON.stringify(x.nav.target)}${JSON.stringify(x.nav.markers)}${x.nav.districts.length}`);
  const { map, settings } = store.api, { filters } = settings.map;
  useLocal(() => JSON.stringify(settings.map));
  const go = (pos: Vec2, subject: Subject) => { lookAt(pos); show({ subject, at: pos }); };
  const from = whereIAm(s, 1).pos, goal = goalOf(s, from), trip = goal && tripOf(s, from);
  return (
    <>
      <Search s={s} go={go} />
      {goal && (
        <div class="carte-but">
          <span class="grandit"><b>{goal.name}</b><small>{trip ? `${trip.car ? 'En voiture' : 'À pied'}, ${lasting(trip.seconds)}` : 'Destination'}</small></span>
          <b class="chiffre">{meters(goal.left)}</b>
          <button type="button" class="rond" aria-label="Effacer la destination" onClick={() => goThere(null)}><Icon id="fermer" /></button>
        </div>
      )}
      <div class="carte-filtres" role="group" aria-label="Ce que la carte montre">
        {(v3Open(map) ? MAP_FILTER_IDS : V2_FILTERS).map((id) => (
          <button type="button" key={id} aria-pressed={filters[id]} title={`${filters[id] ? 'Cacher' : 'Montrer'} : ${FILTERS[id].name.toLowerCase()}`} onClick={() => { store.sound('clic'); setMap({ filters: { ...filters, [id]: !filters[id] } }); }}>
            <Sign id={id} />{FILTERS[id].name}
          </button>
        ))}
      </div>
      <Legend s={s} />
      {s.nav.markers.length > 0 && (
        <ul class="carte-reperes" aria-label="Tes repères">
          {s.nav.markers.map((k) => <li key={k.id}><button type="button" onClick={() => { store.sound('clic'); go(k.pos, { kind: 'repere', id: k.id }); }}><Icon id={MARKER_LOOK[k.icon].icon} /><span class="grandit">{k.note || MARKER_LOOK[k.icon].name}</span><small class="doux chiffre">{meters(distance(from, k.pos))}</small></button></li>)}
        </ul>
      )}
      <Districts s={s} here={districtOf(map, from)} />
      <News />
      <Display />
    </>
  );
}
function Sign({ id }: { id: MapFilterId }) {
  const { icon, color } = FILTERS[id];
  return <i class={`signe ${icon ? 'encadre' : id === 'equipe' ? 'rond-plein' : 'losange'}`} style={{ color }}>{icon && <Icon id={icon} />}</i>;
}
/** À qui sont les rues : les gangs qu'il a déjà rencontrés, lui, et une rue disputée. */
function Legend({ s }: { s: GameState }) {
  return (
    <ul class="carte-legende" aria-label="À qui sont les rues">
      {gangsKnown(s).map(({ id, held }) => (
        <li key={id} class={held ? '' : 'fini'} title={held ? `${GANGS[id].name} : ${held} rue${held > 1 ? 's' : ''}` : `${GANGS[id].name} : plus rien`}>
          <b style={{ color: GANG_INKS[id] }}><Icon id={CRESTS[GANGS[id].crest]!} /></b>{GANGS[id].name.replace(/^L(es?|a) /, '').replace(/^./, (c) => c.toUpperCase())}
        </li>
      ))}
      <li><i style={{ '--bande': C.equipe }} />À toi</li><li><i class="disputee" />Disputée</li>
    </ul>
  );
}
/** Les rues d'un quartier, une pastille chacune à la couleur de qui la tient, et la couronne de son chef : pleine, il est debout ; barrée, il est battu. */
function Streets({ s, id }: { s: GameState; id: DistrictId }) {
  const d = store.api.map.districts.find((o) => o.id === id);
  if (!d?.streetIds.length) return <small class="doux">Sans gang</small>;
  const beaten = s.districts[id].bossBeaten;
  return (
    <span class="rues" role="img" aria-label={`${tally(s, id)}${d.bossStreet ? beaten ? ', chef battu' : ', chef debout' : ''}`}>
      {d.gang && d.bossStreet && <svg viewBox="0 0 24 24" class={beaten ? 'battu' : ''} style={{ color: beaten ? C.gris : GANG_INKS[d.gang] }}><title>{beaten ? 'Chef battu' : `Chef debout : ${chiefOf(s, id) ?? ''}`}</title><path d={CROWN} />{beaten && <path class="barre" d="M2 22L22 3" />}</svg>}
      {d.streetIds.map((x) => <i key={x} title={`${STREETS[x].name} : ${s.streets[x].owner === 'joueur' ? 'à toi' : GANGS[s.streets[x].gang].name.replace(/^L/, 'l')}`} style={{ background: s.streets[x].owner === 'joueur' ? C.equipe : GANG_COLORS[s.streets[x].gang] }} />)}
    </span>
  );
}
/** Une ligne par quartier connu. Celui où il est, ou celui qu'on touche, s'ouvre ; un seul à la fois. Les inconnus tiennent en une ligne. */
function Districts({ s, here }: { s: GameState; here: DistrictId | null }) {
  const { map } = store.api, [open, setOpen] = useState<DistrictId | null>(here), [more, setMore] = useState(false);
  const known = map.districts.filter((d) => isDistrictKnown(s, d.id)), hidden = map.districts.filter((d) => !known.includes(d));
  const row = ({ id }: { id: DistrictId }) => {
    const seen = known.some((d) => d.id === id), ask = { type: 'buy_intel', districtId: id } as const, wide = open === id;
    return (
      <li key={id} class={wide ? 'ouvert' : ''}>
        <button type="button" aria-expanded={wide} onClick={() => {
          store.sound('clic');
          setOpen(wide ? null : id);
          if (wide || !view) return;
          const q = landOf(map).districts.find((d) => d.id === id);
          if (q) lookAt(q.mid, clamp(Math.min(view.width / (q.x1 - q.x0), view.height / (q.z1 - q.z0)) * 0.8, lowest(), AREA));
        }}><b class="grandit">{DISTRICTS[id].name}</b>{seen ? <Streets s={s} id={id} /> : <small class="doux">Inconnu</small>}</button>
        {wide && seen && map.districts.some((d) => d.id === id && d.streetIds.length) && <p class="doux">{tally(s, id)}{chiefOf(s, id) ? `. Chef : ${chiefOf(s, id)}` : s.districts[id].bossBeaten ? '. Chef battu' : ''}</p>}
        {wide && seen && <Reputation value={s.districts[id].reputation} />}
        {wide && !isFullyKnown(s, id) && <Button command={ask} why={whyNot(s, ask)} onClick={() => refresh()}>{seen ? 'Payer pour les lieux cachés' : 'Payer un informateur'} <b class="chiffre">{money(NAV.intelCost)}</b></Button>}
      </li>
    );
  };
  return (
    <ul class="carte-quartiers" aria-label="Les quartiers">
      {known.map(row)}
      {hidden.length > 0 && <li><button type="button" aria-expanded={more} onClick={() => { store.sound('clic'); setMore(!more); }}><span class="grandit doux">À découvrir</span><small class="doux">{hidden.length} quartier{hidden.length > 1 ? 's' : ''} {more ? '−' : '+'}</small></button></li>}
      {more && hidden.map(row)}
    </ul>
  );
}
function Search({ s, go }: { s: GameState; go: (pos: Vec2, subject: Subject) => void }) {
  const [text, setText] = useState(''), [pick, setPick] = useState(0), input = useRef<HTMLInputElement>(null);
  useEffect(() => { focusSearch = () => input.current?.focus(); return () => { focusSearch = null; }; }, []);
  const list: Found[] = text.trim() ? find(s, text, whereIAm(s, 1).pos) : [];
  const take = (f: Found | undefined) => { if (!f) { store.sound('refus'); return; } store.sound('clic'); setText(''); input.current?.blur(); go(f.pos, f.subject); };
  return (
    <div class="carte-recherche" role="search">
      <input
        ref={input} type="text" value={text} placeholder={`Chercher une rue, un lieu, un homme (${keyName('KeyF')})`} aria-label="Chercher sur la carte" autocomplete="off" spellcheck={false}
        onInput={(e) => { setText(e.currentTarget.value); setPick(0); }}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Escape') { if (text) setText(''); else input.current?.blur(); }
          else if (e.key === 'Enter') take(list[pick]);
          else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setPick(clamp(pick + (e.key === 'ArrowDown' ? 1 : -1), 0, Math.max(0, list.length - 1))); }
        }}
      />
      {text.trim() !== '' && (
        <ul>
          {list.map((f, i) => <li key={f.key}><button type="button" class={i === pick ? 'choisi' : ''} onPointerEnter={() => setPick(i)} onClick={() => take(f)}><Icon id={f.icon} /><span class="grandit"><b>{f.name}</b><small>{f.note}</small></span><small class="chiffre doux">{meters(distance(f.pos, whereIAm(s, 1).pos))}</small></button></li>)}
          {!list.length && <li class="doux">Rien de ce nom, ou pas encore découvert.</li>}
        </ul>
      )}
    </div>
  );
}
const SIZES = ['petite', 'moyenne', 'grande'] as const;
/** Réglages de la mini-carte. Repris tels quels dans la fenêtre des réglages. */
export function MapOptions() {
  const { settings } = store.api, m = settings.map;
  useLocal(() => JSON.stringify(settings.map));
  const set = (patch: Partial<typeof m>) => { store.sound('clic'); setMap(patch); };
  return (
    <>
      <div class="choix"><span>Mini-carte</span>
        {SIZES.map((x) => <Button key={x} pressed={!m.hidden && m.size === x} onClick={() => set({ size: x, hidden: false })}>{SCALE_NAMES[x]}</Button>)}
        <Button pressed={m.hidden} onClick={() => set({ hidden: true })}>Non</Button>
      </div>
      <div class="choix"><span>Haut de la carte</span>
        <Button pressed={!m.northUp} onClick={() => set({ northUp: false })}>Comme la vue</Button><Button pressed={m.northUp} onClick={() => set({ northUp: true })}>Nord</Button>
      </div>
      <div class="choix"><span>Carte ouverte</span>
        <Button pressed={m.pause} onClick={() => set({ pause: true })}>Jeu en pause</Button><Button pressed={!m.pause} onClick={() => set({ pause: false })}>Il continue</Button>
      </div>
    </>
  );
}
function Display() {
  return <details class="carte-reglages"><summary>Affichage</summary><MapOptions /></details>;
}
