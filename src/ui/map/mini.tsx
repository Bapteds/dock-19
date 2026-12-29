/** Mini-carte : où il est, dans quel sens il regarde, où est la planque. */
import { useEffect, useRef } from 'preact/hooks';
import { districtNear, headingOnMap, districtOf, exitAhead, flatOf, stepOf, fromMap, pinToEdge, toMap } from '../../core/nav';
import { clamp, distance, districtAt, rectDistance, wayAt } from '../../core/query';
import { onMotorway } from '../../core/world/deck';
import type { DistrictId, GameState, MapView, Vec2 } from '../../core/types';
import type { Frame } from '../../app/api';
import { CITY, DISTRICTS, NAV } from '../../data';
import { hero } from '../direct';
import { toggleMap } from '../input';
import { keyLabel } from '../keyboard';
import { activeTeam, selected } from '../orders';
import { store, useGame, useLocal } from '../store';
import { goToSubject, sendThere } from './act';
import { C } from './base';
import { targetOf, type Blip } from './blips';
import { brush, crests, Field, ground, landNames, lasting, route, searchZone, slide, tripOf, wayNames, type Point } from './draw';
import { terrainAt } from './land';
import { cost, onFrame, placeOf, shownBlips, whereIAm } from './loop';
import { arrow, gaze, mark, plant, stamp, widthOf } from './marks';
import { drawExits, drawPlan, insideOf, planSpan, roomAt, type Inside } from './plan';
import { zoneName } from '../text';
import { floorName, floorOf, isVenueOpen, sheetOf } from '../../core/world';

/** Quartier de l'équipe, ou de la planque. null : hors quartier. */
export function currentDistrict(s: GameState): DistrictId | null {
  const { map } = store.api;
  const lead = s.mission && (hero(s) ?? selected()[0] ?? activeTeam()[0]);
  return lead ? districtAt(map, lead.pos) : map.streets[s.mission?.streetId ?? map.hideout.streetId].districtId;
}
/** Mètres écrits sans trembler : à 5 près au-delà de 30. */
export const meters = (d: number): string => `${d > 995 ? (d / 1000).toFixed(1).replace('.', ',') + ' km' : `${d > 30 ? Math.round(d / 5) * 5 : Math.round(d)} m`}`;

/** Sur un pont ou une autoroute, entre deux quartiers : le plus proche, à moins de tant de mètres. */
const BESIDE = 150;
/** Repères accrochés au bord, au plus. */
const PINS = 5;
/** Mètres gagnés ou perdus par seconde, en part de l'écart, quand le zoom change. */
const ZOOM_EASE = 2.2, WIDEN = 0.8;
interface Hit extends Point { blip: Blip }

/** État du dessin, gardé d'une image à l'autre. */
interface Live { span: number; view: MapView | null; hits: Hit[] }

function paint(canvas: HTMLCanvasElement, size: number, frame: Frame, live: Live): void {
  const { state: s, alpha } = frame, { renderer, settings } = store.api;
  const me = whereIAm(s, alpha), u = clamp(size / 220, 0.86, 1.22);
  const inside = me.there ? insideOf(s, me.pos) : null;
  const { foot, car, carSpeed, motorway, motorwaySpeed } = NAV.zoom, fast = !inside && me.driving && onMotorway(store.api.map, me.pos);
  // Sur autoroute, elle s'ouvre avec la vitesse : on voit la sortie venir.
  const wide = inside ? planSpan(inside) : foot + (me.driving ? clamp(0.25 + me.speed / carSpeed, 0, 1) * (car - foot) : 0) + (fast ? clamp(me.speed / motorwaySpeed, 0, 1) * (motorway - car) : 0);
  const ease = fast || live.span > car + 4 ? WIDEN : ZOOM_EASE;
  // Entrer ou sortir change de plan : pas de zoom à travers le mur.
  live.span = !live.span || (live.span < foot * 0.8) !== (inside !== null) ? wide : live.span + (wide - live.span) * Math.min(1, frame.realDt * ease);
  const view: MapView = { center: me.pos, scale: size / live.span, yaw: settings.map.northUp ? 0 : renderer.cameraYaw(), width: size, height: size };
  live.view = view;
  live.hits = [];
  const g = brush(canvas, size, size), front = headingOnMap(view, me.heading);
  g.imageSmoothingQuality = 'medium';
  if (inside) {
    drawPlan(g, s, view, inside, me.pos, u);
    gaze(g, size / 2, size / 2, u, front);
    if (inside.floor !== undefined) route(g, s, view, me.pos, u);
    blipsOn(g, view, u, arrange(g, s, view, u, alpha, inside), live);
    drawExits(g, view, inside, me.pos, u);
  } else {
    ground(g, s, view, view.scale > 1.9 ? 1 : 0);
    searchZone(g, s, view, u);
    if (me.there) gaze(g, size / 2, size / 2, u, front);
    const field = new Field(), plan = arrange(g, s, view, u, alpha, null);
    field.take(size / 2, size / 2, 17 * u);
    for (const p of plan.pins) { field.take(p.x, p.y, 10 * u); field.take(p.x, p.textY, 8 * u); }
    field.take(plan.north.x, plan.north.y, 9 * u);
    for (const h of plan.near) if (h.blip.key === 'but') field.take(h.x + 5 * u, h.y - 8 * u, 9 * u);
    for (const h of plan.near) if (h.blip.rank > 3) field.take(h.x, h.y, 8 * u);
    for (const n of plan.notes) field.text(n.x, n.y, widthOf(g, n.text, 10.5 * u), 10.5 * u);
    crests(g, s, view, 15 * u, field);
    route(g, s, view, me.pos, u);
    // De plus loin, seulement les grandes rues.
    wayNames(g, s, view, 10.5 * u, field, size, live.span < (car + motorway) / 2 ? 0 : 1, 0.82);
    landNames(g, s, view, 10 * u, field);
    blipsOn(g, view, u, plan, live);
  }
  if (me.there) arrow(g, size / 2, size / 2, u, front);
}

interface Pin extends Hit { text: string; textX: number; textY: number }
/** Le temps d'arrivée, à côté du point de celui qui vient. */
interface Note extends Point { text: string }
interface Arrangement { near: Hit[]; pins: Pin[]; north: Point; notes: Note[] }
/** Où va chaque repère, avant de dessiner : les noms de rue se rangent autour. */
function arrange(g: CanvasRenderingContext2D, s: GameState, view: MapView, u: number, alpha: number, inside: Inside | null): Arrangement {
  // Un étage ne montre que les siens, et la rue ne montre pas les étages.
  const floor = inside?.floor ?? null, { width: size } = view, edge = 11 * u, away: { b: Blip; p: Point; far: number }[] = [], put: Point[] = [];
  const list = [...shownBlips(s)].filter((b) => b.mini && floorOf(b.body?.pos ?? b.pos) === floor && (!inside || b.body || b.pin)).sort((a, b) => b.rank - a.rank);
  const inFrame: Hit[] = [];
  for (const b of list) {
    const pos = placeOf(b, alpha), p = toMap(view, pos);
    if (p.x < edge || p.y < edge || p.x > size - edge || p.y > size - edge) {
      if (b.pin && !inside) away.push({ b, p, far: distance(view.center, pos) });
      else if (p.x > -edge && p.y > -edge && p.x < size + edge && p.y < size + edge && !b.pin) inFrame.push({ ...p, blip: b });
      continue;
    }
    // Deux lieux l'un sur l'autre : le plus important reste. Un homme ou un ennemi se montre toujours.
    if (!b.body && b.rank < 7 && put.some((o) => Math.hypot(o.x - p.x, o.y - p.y) < 13 * u)) continue;
    if (b.key !== 'but') put.push(p);
    inFrame.push({ ...p, blip: b });
  }
  const but = inFrame.find((h) => h.blip.key === 'but');
  if (but) Object.assign(but, plant(but, inFrame.filter((h) => h !== but), u));
  // Le nord, puis les repères hors champ : du plus important au plus lointain, sans se couvrir.
  const north = toMap(view, { x: view.center.x, z: view.center.z - 1e4 }), n = pinToEdge(view, north, 10 * u);
  const taken: Point[] = [n], pins: Pin[] = [];
  const least = 31 * u;
  for (const { b, p, far } of away.slice(0, PINS)) {
    const at = slide(view, pinToEdge(view, p, edge + 3 * u), (q) => taken.every((o) => Math.hypot(o.x - q.x, o.y - q.y) >= least), 14);
    if (!at) continue;
    taken.push(at);
    // La destination a déjà ses mètres de trajet dessous : un second nombre, à vol d'oiseau, dirait le contraire.
    const low = at.y > size - 26 * u, text = b.key === 'but' ? '' : b.note || meters(far), half = widthOf(g, text, 10.5 * u) / 2 + 3 * u;
    pins.push({ ...at, blip: b, text, textX: clamp(at.x, half, size - half), textY: at.y + (low ? -14 : 14.5) * u });
  }
  const notes = inFrame.filter((h) => h.blip.note).map((h) => noteAt(g, h, size, u, [n, ...pins.flatMap((p) => [p, { x: p.textX, y: p.textY }])]));
  return { near: inFrame.reverse(), pins, north: n, notes };
}
/** Sous le point de celui qui vient, sinon à côté ou dessus : jamais sur un repère du bord ni sur ses mètres. */
function noteAt(g: CanvasRenderingContext2D, h: Hit, size: number, u: number, taken: readonly Point[]): Note {
  const text = h.blip.note!, half = widthOf(g, text, 10.5 * u) / 2 + 3 * u, side = half + 8 * u;
  const spots: Point[] = [{ x: clamp(h.x, half, size - half), y: h.y + 14.5 * u }, { x: h.x + side, y: h.y }, { x: h.x - side, y: h.y }, { x: clamp(h.x, half, size - half), y: h.y - 14 * u }];
  const free = (p: Point) => p.x >= half && p.x <= size - half && p.y > 7 * u && p.y < size - 7 * u && taken.every((o) => Math.abs(o.x - p.x) > half + 11 * u || Math.abs(o.y - p.y) > 13 * u);
  return { ...(spots.find(free) ?? spots[0]!), text };
}
function blipsOn(g: CanvasRenderingContext2D, view: MapView, u: number, { near, pins, north: n, notes }: Arrangement, live: Live): void {
  for (const h of near) one(g, view, h.blip, h.x, h.y, u, live);
  g.beginPath();
  g.arc(n.x, n.y, 8.2 * u, 0, Math.PI * 2);
  g.fillStyle = 'rgb(11 13 18 / .82)';
  g.fill();
  stamp(g, 'N', n.x, n.y + 0.5 * u, 12.5 * u, C.texte, 700);
  for (const p of pins) {
    one(g, view, p.blip, p.x, p.y, u, live);
    if (p.text) stamp(g, p.text, p.textX, p.textY, 10.5 * u, p.blip.note ? '#bff3d1' : C.texte);
  }
  for (const o of notes) stamp(g, o.text, o.x, o.y, 10.5 * u, '#bff3d1');
}
function one(g: CanvasRenderingContext2D, view: MapView, b: Blip, x: number, y: number, u: number, live: Live): void {
  g.globalAlpha = b.alpha ?? 1;
  mark(g, b, x, y, u, b.heading === undefined && !(b.body && b.shape === 'auto') ? 0 : headingOnMap(view, b.body?.heading ?? b.heading ?? 0), b.ratio);
  g.globalAlpha = 1;
  live.hits.push({ x, y, blip: b });
}

/** Nom de la voie et du quartier où il est, ou de la pièce. */
export function whereText(s: GameState, p: Vec2): { title: string; detail: string } {
  const { map } = store.api, inside = hero(s) && insideOf(s, p);
  if (inside?.venueId && !isVenueOpen(s, inside.venueId)) return { title: inside.name, detail: 'Fermé' };
  if (inside?.floor !== undefined) return { title: inside.name, detail: roomAt(inside, p) ?? (inside.house ? 'Maison' : 'Immeuble') };
  if (inside) return { title: inside.name, detail: roomAt(inside, p) ?? 'Rez-de-chaussée' };
  const id = districtOf(map, p);
  // En pleine nature, le nom du bois ou du champ ; sinon la rue la plus proche.
  const land = terrainAt(map, p)?.name, road = wayAt(map, p, id === null ? 14 : 45)?.name, zone = id === null ? land ?? zoneName(districtNear(map, p, BESIDE)) : zoneName(id);
  return { title: road ?? land ?? zone, detail: zone };
}
/** À l'étage ou devant l'immeuble : ce qu'il faut faire pour s'approcher de la destination. */
function stepText(s: GameState, left: number): { what: string; where: string } | null {
  const { map } = store.api, { target } = s.nav, step = stepOf(s, map);
  if (!step || !target) return null;
  const up = step.floor === null ? '' : floorName(step.floor);
  switch (step.what) {
    case 'ascenseur': return { what: 'Ascenseur', where: up };
    case 'sortir': return { what: 'Sors', where: sheetOf(s, map)?.tower.venue ? 'dans la rue' : sheetOf(s, map)?.tower.house ? 'de la maison' : 'de l\'immeuble' };
    case 'entrer': return left < DOORSTEP ? { what: 'Entre, puis', where: up } : null;
    case null: return target.type === 'batiment' && flatOf(map, target.buildingId) ? { what: 'Porte', where: target.buildingId.slice(-1).toUpperCase() } : null;
  }
}
/** L'immeuble est tout près : on dit déjà l'étage. En mètres. */
const DOORSTEP = 60;
export function MiniMap() {
  const read = (s: GameState) => {
    const me = whereIAm(s, 1), p = me.pos, text = whereText(s, p), trip = tripOf(s, p), own = trip?.exit && trip.exit.left < NAV.exit.tell ? trip.exit : null;
    // Sans itinéraire, la prochaine sortie est une information ; avec, c'est la sienne, ou rien.
    const next = own ?? (!trip && me.driving && onMotorway(store.api.map, p) ? exitAhead(store.api.map, p, me.heading) : null);
    const step = stepText(s, trip?.left ?? 0);
    if (step) return { ...text, left: '', time: '', what: step.what, exit: step.where, in: trip ? meters(trip.left) : '', kind: 'a-prendre' };
    return { ...text, what: 'Sortie', left: trip ? meters(trip.left) : '', time: trip?.car ? lasting(trip.seconds) : '', exit: next?.name ?? '', in: next ? meters(next.left) : '', kind: !own ? 'plus-tard' : own.left < NAV.exit.soon ? 'proche' : 'a-prendre' };
  };
  const s = useGame((x) => Object.values(read(x)).join('|'));
  const { settings } = store.api;
  useLocal(() => `${settings.map.hidden}${settings.map.size}`);
  const { title, detail, left, time, what, exit, in: ahead, kind } = read(s), { hidden, size } = settings.map, { current, next, changesAt } = s.city.weather;
  const weather = CITY.weather.types[s.time.now >= changesAt ? next : current].name;
  return (
    <div class={`mini mini-${size} ${hidden ? 'cachee' : ''}`} data-hud>
      {exit && <p class={`mini-sortie ${kind}`} aria-live="polite"><svg viewBox="0 0 24 24" aria-hidden="true"><path d={what === 'Ascenseur' ? 'M7 10l5-5 5 5M7 14l5 5 5-5' : 'M7 22V10M7 14c0-4 3-6 8-6h2M13 3l5 5-5 5'} /></svg><span>{what} <b>{exit}</b></span><b class="chiffre">{ahead}</b></p>}
      {!hidden && <MiniCanvas />}
      <p class="mini-pied" title={`${weather}. ${keyLabel('carte')} : grande carte. ${keyLabel('mini_carte')} : ${hidden ? 'montrer' : 'cacher'} la mini-carte`}>
        <span><b>{title}</b>{detail !== title && <small>{detail}</small>}</span>
        {left && <b class="chiffre" aria-label={`Destination à ${left}${time && `, environ ${time}`}`}>{left}{time && <small>{time}</small>}</b>}
      </p>
    </div>
  );
}
function MiniCanvas() {
  const ref = useRef<HTMLCanvasElement>(null), live = useRef<Live>({ span: 0, view: null, hits: [] });
  useEffect(() => {
    const canvas = ref.current!;
    let size = canvas.clientWidth;
    const watch = new ResizeObserver(() => { size = canvas.clientWidth; });
    watch.observe(canvas);
    const stop = onFrame((frame) => {
      // Sous la grande carte, elle ne se voit pas.
      if (!size || store.local.mapOpen) return;
      const at = performance.now();
      paint(canvas, size, frame, live.current);
      cost.mini = performance.now() - at;
    });
    return () => { watch.disconnect(); stop(); };
  }, []);
  const at = (e: MouseEvent): Vec2 | null => (live.current.view ? fromMap(live.current.view, e.offsetX, e.offsetY) : null);
  const look = (e: MouseEvent) => { const p = at(e); if (p) store.api.renderer.focusOn(p); };
  return (
    <canvas
      ref={ref} role="img" aria-label="Mini-carte"
      onPointerDown={(e) => {
        const p = at(e), s = store.api.getState();
        if (!p || !s) return;
        if (e.button === 2) {
          if (e.shiftKey || (s.phase === 'mission' && !hero(s))) { sendThere(p, e.shiftKey); return; }
          const hit = live.current.hits.findLast((h) => Math.hypot(h.x - e.offsetX, h.y - e.offsetY) < 13);
          if (hit?.blip.subject && targetOf(s, hit.blip.subject)) goToSubject(s, hit.blip.subject, hit.blip.pos);
          else goToSubject(s, { kind: 'point', pos: p }, p);
          return;
        }
        if (e.button) return;
        // À la planque, la petite carte ouvre la grande. En pause, elle déplace la vue.
        if (s.phase === 'planque') { toggleMap(); return; }
        store.sound('clic');
        look(e);
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => { if (e.buttons === 1 && store.api.getState()?.phase === 'mission') look(e); }}
    />
  );
}

/** Au centre de l'écran, un instant, quand il change de quartier. */
const BANNER = 2400;
let banner: { id: number; name: string; note: string; until: number } | null = null, lastSeen: { state: GameState; district: DistrictId | null } | null = null, serial = 0;
/** Appelé à chaque image : le quartier doit être quitté pour de bon, pas frôlé. */
export function watchDistrict(s: GameState): void {
  const u = hero(s);
  if (!u) { lastSeen = null; return; }
  const { map } = store.api, id = districtOf(map, u.pos);
  if (!lastSeen || lastSeen.state !== s) { lastSeen = { state: s, district: id }; return; }
  if (id === lastSeen.district) return;
  // Il sort de la ville : pas d'annonce. Il y revient par le même quartier : non plus.
  if (id === null) return;
  if (lastSeen.district === null) { lastSeen.district = id; return; }
  // La limite passe au milieu d'une rue : on attend qu'il soit vraiment de l'autre côté.
  const old = map.districts.find((d) => d.id === lastSeen!.district);
  if (old && !old.contour && rectDistance(u.pos, old.rect) < 4) return;
  lastSeen.district = id;
  banner = { id: ++serial, name: DISTRICTS[id].name, note: fresh === id ? 'Quartier découvert' : '', until: performance.now() + BANNER };
  fresh = null;
  store.notify();
  setTimeout(() => store.notify(), BANNER + 20);
}
let fresh: DistrictId | null = null;
export const discovered = (id: DistrictId): void => { fresh = id; };
export function DistrictBanner() {
  useLocal(() => (banner && performance.now() < banner.until ? banner.id : 0));
  if (!banner || performance.now() >= banner.until || store.local.mapOpen) return null;
  return <p class="quartier-annonce" key={banner.id} aria-live="polite"><b>{banner.name}</b>{banner.note && <small>{banner.note}</small>}</p>;
}
