/**
 * Mini-carte permanente et grande carte (M). Le fond est dessiné une fois ; les repères, dix fois par seconde.
 * On ne montre que ce que l'équipe voit ou sait. L'orientation est fixe : le nord en haut.
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import { cellCenter, distance, districtAt, inRect, isActive, rectCenter } from '../core/query';
import type { DistrictId, GameState, MapDef, MissionState, ServiceKind, SiteId, StreetId, Unit, Vec2, Vehicle } from '../core/types';
import { BUSINESS, CITY, DISTRICTS, GANGS, SHOPS, STREETS } from '../data';
import { aboard, isOurs, moveTo } from './cars';
import { glyph } from './glyphs';
import { Icon, type IconId } from './icons';
import { REMOTE_NAMES, SERVICE_NAMES, targetName, v3Open, clock, reputationName } from './text';
import { Team, draftTarget, draftTargets, inTrouble, pickTarget, targetPos } from './remote';
import { hero } from './direct';
import { toggleMap } from './input';
import { keyLabel } from './keyboard';
import { activeTeam, selected, team } from './orders';
import { EVENT_ICONS, actionSpot, businessIn, crew, siteName } from './places';
import { managementKey, store, useGame, useLocal } from './store';

const C = {
  fond: '#12161e', eau: '#12343b', bord: '#4d7f88', bati: '#2b313c', trottoir: '#363d49', rue: '#59616e', avenue: '#737c8a',
  equipe: '#4fdc85', gang: '#ff8a4f', police: '#69b0ff', coup: '#ffd45c', accent: '#d9ba7d', danger: '#ff6a62', texte: '#f1ebdd', noir: '#0b0d12',
} as const;
/** Pixels par mètre du fond. */
const BASE = 5;
/** Mètres montrés en largeur par la mini-carte. */
const SPAN = 84;
/** Secondes de mission où un ennemi perdu de vue reste sur la carte, en s'effaçant. */
const FADE = 3;
/** Mètres où l'équipe remarque une voiture de police, un barrage ou le fourgon blindé. */
export const NOTICE = 60;
/** Hommes plus proches que ça, en mètres : un seul rond avec le nombre, sur la grande carte. */
const HUDDLE = 9;

// --- Fond ------------------------------------------------------------------------------

let base: HTMLCanvasElement | null = null;
function background(map: MapDef): HTMLCanvasElement {
  if (base) return base;
  base = document.createElement('canvas');
  base.width = map.width * BASE;
  base.height = map.depth * BASE;
  const g = base.getContext('2d')!;
  g.scale(BASE, BASE);
  g.fillStyle = C.fond;
  g.fillRect(0, 0, map.width, map.depth);
  for (let z = 0; z < map.depth; z++) {
    // Les cases voisines de même sol en une seule bande : ni joints, ni milliers de rectangles.
    for (let x = 0; x < map.width;) {
      const kind = map.ground[z * map.width + x];
      let end = x + 1;
      while (end < map.width && map.ground[z * map.width + end] === kind) end++;
      const color = kind === 'route' ? C.rue : kind === 'trottoir' || kind === 'place' ? C.trottoir : null;
      if (color) { g.fillStyle = color; g.fillRect(x, z, end - x, 1.05); }
      x = end;
    }
  }
  // Les avenues sont les voies les plus rapides.
  const fast = Math.max(...map.roads.lanes.map((l) => l.speed));
  g.strokeStyle = C.avenue;
  g.lineWidth = 5.6;
  for (const lane of map.roads.lanes) {
    if (lane.speed < fast) continue;
    g.beginPath();
    lane.points.forEach((p, i) => (i ? g.lineTo(p.x, p.z) : g.moveTo(p.x, p.z)));
    g.stroke();
  }
  for (const r of map.water) {
    g.fillStyle = C.eau;
    g.fillRect(r.cx, r.cz, r.w, r.d);
    g.fillStyle = C.bord;
    g.fillRect(r.cx, r.cz, r.w, 0.6);
  }
  g.fillStyle = C.bati;
  for (const b of map.buildings) g.fillRect(b.rect.cx + 0.3, b.rect.cz + 0.3, b.rect.w - 0.6, b.rect.d - 0.6);
  return base;
}

// --- Ce que l'équipe sait -----------------------------------------------------------------

type Shape = 'rond' | 'triangle' | 'carre' | 'auto' | 'barre' | 'losange' | 'icone' | 'alerte' | 'drapeau';
interface Blip {
  pos: Vec2; shape: Shape; color: string; label: string;
  icon?: IconId; text?: string; heading?: number; alpha?: number; size?: number; hollow?: boolean;
  /** Le tour seul : ce qui est dessiné dessous reste lisible. */
  ring?: boolean;
  /** Part du temps restant, en arc. */
  ratio?: number;
  /** Hors de la mini-carte : reste collé au bord. */
  pin?: boolean;
  /** Seulement sur la grande carte. */
  bigOnly?: boolean;
}
interface Seen { pos: Vec2; at: number; police: boolean }
let memory = { mission: -1, seen: new Map<number, Seen>() };
const CRESTS: Record<string, IconId> = { batte: 'batte', crochet: 'crochet', chapeau: 'chapeau' };
const knownVan = new Map<number, { pos: Vec2; heading: number }>();

/** Ennemis vus, et ceux qu'on vient de perdre de vue. */
function sightings(m: MissionState): Seen[] {
  if (memory.mission !== m.id) { memory = { mission: m.id, seen: new Map() }; knownVan.clear(); }
  for (const u of m.units) {
    if (u.faction !== 'gang' && u.faction !== 'police') continue;
    if (!isActive(u) || u.vehicleId !== null) memory.seen.delete(u.id);
    else if (u.visible) memory.seen.set(u.id, { pos: { ...u.pos }, at: m.elapsed, police: u.faction === 'police' });
  }
  for (const [id, x] of memory.seen) if (m.elapsed - x.at > FADE) memory.seen.delete(id);
  return [...memory.seen.values()];
}
const near = (squad: Unit[], p: Vec2, d: number): boolean => squad.some((u) => distance(u.pos, p) <= d);

function blips(s: GameState): Blip[] {
  const { map } = store.api;
  const m = s.mission;
  const out: Blip[] = [];
  const now = s.time.now;
  // Cibles possibles de l'équipe en préparation : dessous, pour laisser lire l'icône du lieu.
  if (store.local.mapOpen) for (const t of draftTargets(s)) {
    const pos = targetPos(t);
    if (pos) out.push({ pos, shape: 'rond', color: C.coup, hollow: true, ring: t.type === 'rue', size: t.type === 'rue' ? 2 : 1.5, bigOnly: true, label: `Choisir : ${targetName(map, t)}` });
  }
  // Lieux.
  for (const id of map.streetIds) {
    const b = businessIn(s, id);
    const lot = map.buildings.find((x) => x.businessLot === id);
    if (b && lot) out.push({ pos: rectCenter(lot.rect), shape: 'icone', icon: 'ville', color: C.texte, label: BUSINESS.types[b].name });
  }
  for (const shop of map.shops) {
    const { status, callUntil } = s.shops[shop.id];
    const paying = status === 'protege';
    out.push({ pos: shop.door, shape: 'icone', icon: 'argent', color: paying ? C.equipe : '#a3abb8', size: 0.8, bigOnly: !paying, label: `${SHOPS[shop.id].name}${paying ? ', il paie' : ''}` });
    if (callUntil !== null) out.push({ pos: shop.door, shape: 'alerte', color: C.gang, label: `${SHOPS[shop.id].name} : il appelle`, pin: true });
  }
  for (const site of map.sites) {
    if (!s.unlocks.includes(site.id)) continue;
    const wait = s.sites[site.id].availableAt - now;
    out.push({ pos: rectCenter(site.interior), shape: 'losange', color: C.coup, hollow: wait > 0, label: `${siteName(site.id)}${wait > 0 ? `, dans ${clock(wait)}` : ''}` });
  }
  const heist = s.heist.availableAt - now;
  out.push({ pos: rectCenter(map.heist.interior), shape: 'losange', color: C.coup, hollow: heist > 0, label: `Épicerie de nuit${heist > 0 ? `, dans ${clock(heist)}` : ''}` });
  for (const r of map.relays) {
    const open = s.streets[r.streetId].owner === 'joueur';
    out.push({ pos: rectCenter(r.entrance), shape: 'icone', icon: 'planque', color: open ? C.equipe : '#7d8796', size: 0.85, bigOnly: !open, label: `${open ? 'Relais' : 'Relais fermé'}, ${STREETS[r.streetId].name}` });
  }
  out.push({ pos: rectCenter(map.hideout.entrance), shape: 'icone', icon: 'planque', color: C.equipe, size: 1.2, label: 'Planque', pin: true });

  const { indic_x: x, indic_z: z } = s.city.memo;
  if (typeof x === 'number' && typeof z === 'number') out.push({ pos: { x, z }, shape: 'icone', icon: 'stock', color: C.coup, label: 'La caisse de l\'indic', pin: true });
  for (const e of s.city.events) {
    if (e.memo.fini === true) continue;
    out.push({ pos: e.pos, shape: 'alerte', color: C.accent, label: CITY.events.types[e.kind].name, ratio: (e.endsAt - now) / Math.max(1, e.endsAt - e.startedAt), pin: true });
  }
  if (v3Open(map)) for (const x of map.services) {
    out.push({ pos: x.pos, shape: 'icone', icon: SERVICE_ICONS[x.kind], color: C.accent, size: 0.85, label: SERVICE_NAMES[x.kind](x.fenceId) });
  }
  if (v3Open(map)) for (const p of map.properties) {
    const { tenure } = s.estate.list[p.id]!, own = tenure !== 'aucune';
    out.push({ pos: p.door, shape: 'rond', color: own ? C.equipe : C.accent, hollow: !own, size: 0.62, bigOnly: !own, label: `${p.name}${own ? ', à toi' : ', à vendre'}` });
  }
  const target = draftTarget(), aimed = target && targetPos(target);
  if (aimed) out.push({ pos: aimed, shape: 'drapeau', color: C.accent, label: targetName(map, target) });
  for (const x of s.remote.missions) {
    if (x.live || x.memo.fini === true) continue;
    const bad = x.alert !== null;
    out.push({ pos: x.pos, shape: 'rond', color: bad ? C.danger : C.equipe, text: bad ? '!' : String(x.manIds.length), size: 1.1, pin: bad, label: `${REMOTE_NAMES[x.kind]}, ${targetName(map, x.target)}` });
  }
  if (!m) return out;

  const squad = activeTeam();
  for (const v of s.traffic.vehicles) {
    const crew = aboard(m, v);
    if (v.mode === 'epave') continue;
    if (v.role === 'fourgon_blinde') {
      if (near(squad, v.pos, NOTICE)) knownVan.set(v.id, { pos: { ...v.pos }, heading: v.heading });
      const last = knownVan.get(v.id);
      if (last) out.push({ ...last, shape: 'auto', color: C.coup, label: 'Fourgon blindé', size: 1.2, hollow: !near(squad, v.pos, NOTICE) });
    } else if (v.role === 'police') {
      if (near(squad, v.pos, NOTICE)) out.push({ pos: v.pos, heading: v.heading, shape: 'auto', color: C.police, label: 'Voiture de police', alpha: v.siren ? 0.35 + 0.65 * blink() : 1 });
    } else if (isOurs(m, v) && !crew.length) {
      out.push({ pos: v.pos, heading: v.heading, shape: 'auto', color: C.equipe, hollow: true, label: v.role === 'livraison' ? 'La camionnette' : 'Ta voiture', pin: true });
    }
  }
  for (const p of m.props) {
    if (p.asset === 'barrage_police' && near(squad, rectCenter(p.rect), NOTICE)) out.push({ pos: rectCenter(p.rect), shape: 'barre', heading: p.rot * (Math.PI / 2), color: C.police, label: 'Barrage' });
  }
  for (const e of sightings(m)) {
    const alpha = 1 - (m.elapsed - e.at) / FADE;
    out.push(e.police ? { pos: e.pos, shape: 'carre', color: C.police, alpha, label: 'Police' } : { pos: e.pos, shape: 'triangle', color: C.gang, alpha, label: 'Ennemi' });
  }
  const goal = m.kind === 'sortie' || m.kind === 'fourgon' ? null : actionSpot(m);
  if (goal) out.push({ pos: goal, shape: 'drapeau', color: C.texte, label: m.kind === 'livraison' ? 'À livrer ici' : 'Objectif', pin: true });
  if (!m.sortie) out.push({ pos: rectCenter(m.exitZone), shape: 'icone', icon: 'fuir', color: C.texte, label: 'Sortie', pin: true });

  // L'équipe, toujours au-dessus.
  const done = new Set<number>();
  for (const v of s.traffic.vehicles) {
    const crew = aboard(m, v);
    if (!crew.length) continue;
    crew.forEach((u) => done.add(u.id));
    out.push({ pos: v.pos, heading: v.heading, shape: 'auto', color: C.equipe, size: 1.35, text: String(crew.length), label: crew.map((u) => u.name).join(', '), pin: true });
  }
  team(m).forEach((u, i) => {
    if (done.has(u.id) || u.life === 'mort' || u.life === 'parti') return;
    const group = team(m).filter((o) => !done.has(o.id) && isActive(o) && isActive(u) && distance(o.pos, u.pos) < HUDDLE);
    if (isActive(u) && group.length > 1) {
      group.forEach((o) => done.add(o.id));
      const pos = { x: group.reduce((n, o) => n + o.pos.x, 0) / group.length, z: group.reduce((n, o) => n + o.pos.z, 0) / group.length };
      out.push({ pos, shape: 'rond', color: C.equipe, size: 1.25, text: String(group.length), label: group.map((o) => o.name).join(', '), pin: true });
      return;
    }
    const down = u.life === 'a_terre';
    out.push({ pos: u.pos, shape: 'rond', color: down ? C.danger : C.equipe, text: down ? '!' : undefined, size: down ? 1.2 : 0.9, label: `${u === hero(s) ? 'Toi' : `${i + 1}. ${u.name}`}${down ? ', à terre' : ''}`, pin: true });
  });
  return out;
}
const SERVICE_ICONS: Record<ServiceKind, IconId> = { receleur: 'main', boutique: 'gilet', concessionnaire: 'volant', avocat: 'influence', hopital: 'soigner' };
const blink = (): number => (Math.sin(performance.now() / 160) + 1) / 2;

// --- Dessin ---------------------------------------------------------------------------------

/** Coin haut gauche en mètres, et pixels par mètre. */
interface View { x: number; z: number; k: number; w: number; h: number }

function streetsOn(g: CanvasRenderingContext2D, s: GameState, v: View, big: boolean, u: number): void {
  const { map } = store.api;
  const fighting = s.city.clash;
  for (const id of map.streetIds) {
    const street = s.streets[id];
    const { band, captureZone } = map.streets[id];
    const [x, y, w, h] = [(band.cx - v.x) * v.k, (band.cz - v.z) * v.k, band.w * v.k, band.d * v.k];
    if (x > v.w || y > v.h || x + w < 0 || y + h < 0) continue;
    const mine = street.owner === 'joueur';
    const war = street.attack?.warned || fighting?.streetId === id || (s.mission?.streetId === id && (s.mission.kind === 'prise' || s.mission.kind === 'defense'));
    g.globalAlpha = mine ? 0.35 : 0.3;
    g.fillStyle = mine ? C.equipe : C.gang;
    g.fillRect(x, y, w, h);
    if (war) {
      // Rue disputée : rayures qui pulsent.
      g.save();
      g.beginPath();
      g.rect(x, y, w, h);
      g.clip();
      g.globalAlpha = 0.3 + 0.4 * blink();
      g.strokeStyle = mine ? C.gang : fighting?.streetId === id ? '#ffd9b8' : C.equipe;
      g.lineWidth = 4 * u;
      g.beginPath();
      for (let d = -h; d < w; d += 13 * u) { g.moveTo(x + d, y + h); g.lineTo(x + d + h, y); }
      g.stroke();
      g.restore();
    }
    g.globalAlpha = 1;
    const c = rectCenter(captureZone);
    const px = (c.x - v.x) * v.k, py = (c.z - v.z) * v.k;
    if (!mine) stamp(g, CRESTS[GANGS[street.gang].crest]!, C.gang, px, py, (big ? 21 : 17) * u);
    if (!big) continue;
    g.font = `600 ${15.5 * u}px "Barlow Condensed", sans-serif`;
    g.textBaseline = 'middle';
    g.textAlign = 'left';
    const name = STREETS[id].name;
    // À côté de l'emblème, du côté où il y a la place.
    const width = g.measureText(name).width;
    const left = px + 15 * u + width > (band.cx + band.w - v.x) * v.k ? px - 15 * u - width : px + (mine ? -width / 2 : 15 * u);
    g.lineJoin = 'round';
    g.lineWidth = 3.5 * u;
    g.strokeStyle = C.noir;
    g.strokeText(name, left, py);
    g.fillStyle = C.texte;
    g.fillText(name, left, py);
  }
}
function stamp(g: CanvasRenderingContext2D, icon: IconId, color: string, x: number, y: number, size: number): void {
  const image = glyph(icon, color);
  if (image) g.drawImage(image, x - size / 2, y - size / 2, size, size);
}
function mark(g: CanvasRenderingContext2D, b: Blip, x: number, y: number, u: number): void {
  const r = 5.2 * u * (b.size ?? 1);
  g.save();
  g.translate(x, y);
  g.globalAlpha = b.alpha ?? 1;
  g.fillStyle = b.hollow ? C.noir : b.color;
  g.strokeStyle = b.hollow ? b.color : C.noir;
  g.lineWidth = 1.6 * u;
  const trace = (...points: [number, number][]) => {
    g.beginPath();
    points.forEach(([px, py], i) => (i ? g.lineTo(px * r, py * r) : g.moveTo(px * r, py * r)));
    g.closePath();
    g.stroke();
    g.fill();
    if (b.hollow) g.stroke();
  };
  const dot = (radius: number) => { g.beginPath(); g.arc(0, 0, radius, 0, Math.PI * 2); };
  switch (b.shape) {
    case 'rond': dot(r); g.stroke(); if (!b.ring) g.fill(); break;
    case 'triangle': trace([0, -1.05], [1, 0.8], [-1, 0.8]); break;
    case 'carre': trace([-0.85, -0.85], [0.85, -0.85], [0.85, 0.85], [-0.85, 0.85]); break;
    case 'losange': trace([0, -1.35], [1.2, 0], [0, 1.35], [-1.2, 0]); break;
    case 'barre': g.rotate(-(b.heading ?? 0)); trace([-1.5, -0.4], [1.5, -0.4], [1.5, 0.4], [-1.5, 0.4]); break;
    // Le nez pointu dit où va la voiture.
    case 'auto': g.save(); g.rotate(-(b.heading ?? 0)); trace([-0.75, -1.35], [0.75, -1.35], [0.75, 0.85], [0, 1.6], [-0.75, 0.85]); g.restore(); break;
    case 'drapeau': trace([-0.2, 0], [-0.2, -2.5], [1.8, -1.8], [0.2, -1.1], [0.2, 0]); break;
    case 'icone': {
      const side = 15 * u * (b.size ?? 1);
      g.fillStyle = C.noir;
      g.strokeStyle = b.color;
      g.lineWidth = u;
      g.fillRect(-side / 2, -side / 2, side, side);
      g.strokeRect(-side / 2, -side / 2, side, side);
      stamp(g, b.icon!, b.color, 0, 0, side * 0.8);
      break;
    }
    case 'alerte': {
      dot(8.5 * u);
      g.fillStyle = C.noir;
      g.fill();
      g.strokeStyle = b.color;
      g.lineWidth = 2.4 * u;
      g.beginPath();
      g.arc(0, 0, 7.6 * u, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, Math.max(0, b.ratio ?? 1)));
      g.stroke();
      break;
    }
  }
  const text = b.shape === 'alerte' ? '!' : b.text;
  if (text) {
    g.fillStyle = b.shape === 'alerte' ? b.color : C.noir;
    g.font = `700 ${(b.shape === 'alerte' ? 12.5 : 10.5) * u}px "Barlow Condensed", sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 0, 0.6 * u);
  }
  g.restore();
}

/** Coins de l'écran sur le sol. La caméra est orthographique : trois projections suffisent. */
function screenCorners(): Vec2[] {
  const { renderer } = store.api;
  const t = renderer.cameraTarget();
  const o = renderer.project(t, 0), x = renderer.project({ x: t.x + 1, z: t.z }, 0), z = renderer.project({ x: t.x, z: t.z + 1 }, 0);
  const [a, b, c, d] = [x.x - o.x, z.x - o.x, x.y - o.y, z.y - o.y];
  const det = a * d - b * c;
  if (Math.abs(det) < 1e-6) return [];
  return [[0, 0], [innerWidth, 0], [innerWidth, innerHeight], [0, innerHeight]].map(([px, py]) => {
    const dx = px! - o.x, dy = py! - o.y;
    return { x: t.x + (d * dx - b * dy) / det, z: t.z + (a * dy - c * dx) / det };
  });
}
interface Hit { x: number; y: number; label: string }
function draw(canvas: HTMLCanvasElement, big: boolean): { view: View; hits: Hit[] } | null {
  const s = store.api.getState();
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!s || !w || !h) return null;
  const { map, renderer } = store.api;
  const dpr = Math.min(2, devicePixelRatio);
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
  const g = canvas.getContext('2d')!;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  /** Taille des symboles : suit celle du texte de l'interface. */
  const u = (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16) / (big ? 14 : 17);
  const k = big ? w / map.width : w / SPAN;
  const me = big ? null : hero(s);
  const c = me?.pos ?? renderer.cameraTarget();
  const slide = (v: number, size: number, total: number) => Math.min(Math.max(v - size / 2, 0), Math.max(0, total - size));
  const v: View = { k, w, h, x: big ? 0 : slide(c.x, w / k, map.width), z: big ? 0 : slide(c.z, h / k, map.depth) };
  if (me) {
    // La vue s'arrête au bord de la ville, et c'est lui qui se décale. Dans un coin, elle le garde dans le rond.
    const dx = c.x - v.x - w / k / 2, dz = c.z - v.z - h / k / 2, far = Math.hypot(dx, dz), most = (w / 2 - 9 * u) / k;
    if (far > most) { v.x += dx * (1 - most / far); v.z += dz * (1 - most / far); }
  }
  g.fillStyle = C.fond;
  g.fillRect(0, 0, w, h);
  g.imageSmoothingQuality = 'high';
  g.drawImage(background(map), v.x * BASE, v.z * BASE, (w / k) * BASE, (h / k) * BASE, 0, 0, w, h);
  streetsOn(g, s, v, big, u);
  const hits: Hit[] = [];
  const edge = 9 * u;
  for (const b of blips(s)) {
    if (b.bigOnly && !big) continue;
    let x = (b.pos.x - v.x) * k, y = (b.pos.z - v.z) * k;
    const out = x < edge || y < edge || x > w - edge || y > h - edge;
    if (out && !b.pin && (x < -edge || y < -edge || x > w + edge || y > h + edge)) continue;
    if (out && b.pin) { x = Math.min(w - edge, Math.max(edge, x)); y = Math.min(h - edge, Math.max(edge, y)); }
    // La petite carte est ronde : un repère lointain se colle à son bord.
    const away = Math.hypot(x - w / 2, y - h / 2), rim = w / 2 - edge;
    if (!big && away > rim) {
      if (!b.pin) continue;
      x = w / 2 + ((x - w / 2) * rim) / away;
      y = h / 2 + ((y - h / 2) * rim) / away;
    }
    mark(g, b, x, y, u);
    hits.push({ x, y, label: b.label });
  }
  const corners = big ? screenCorners() : [];
  if (corners.length) {
    g.beginPath();
    corners.forEach((p, i) => (i ? g.lineTo((p.x - v.x) * k, (p.z - v.z) * k) : g.moveTo((p.x - v.x) * k, (p.z - v.z) * k)));
    g.closePath();
    g.strokeStyle = C.texte;
    g.globalAlpha = 0.75;
    g.lineWidth = 1.2 * u;
    g.stroke();
    g.globalAlpha = 1;
  }
  return { view: v, hits };
}

function MapCanvas({ big, onHover }: { big: boolean; onHover?: (label: string) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const last = useRef<ReturnType<typeof draw>>(null);
  useEffect(() => {
    let raf = 0, at = 0;
    const loop = (now: number) => {
      if (now - at >= 50 && ref.current) { at = now; last.current = draw(ref.current, big) ?? last.current; }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
  const at = (e: MouseEvent): Vec2 | null => {
    const v = last.current?.view;
    return v ? { x: v.x + e.offsetX / v.k, z: v.z + e.offsetY / v.k } : null;
  };
  const look = (e: MouseEvent) => { const p = at(e); if (p) store.api.renderer.focusOn(p); };
  return (
    <canvas
      ref={ref} class="carte-dessin" role="img" aria-label={big ? 'Carte de la ville' : 'Mini-carte'}
      onPointerDown={(e) => {
        if (e.button === 2) { const p = at(e); if (p) sendThere(p, e.shiftKey); return; }
        if (e.button) return;
        store.sound('clic');
        // On prépare une équipe : la carte sert à choisir la cible, elle reste ouverte.
        if (big && store.local.mapTab === 'equipe') { const p = at(e), s = store.api.getState(); if (p && s) pickTarget(s, p); return; }
        look(e);
        if (big) toggleMap(); else e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (e.buttons === 1 && !big) look(e);
        if (!onHover) return;
        const hit = [...(last.current?.hits ?? [])].reverse().find((x) => Math.hypot(x.x - e.offsetX, x.y - e.offsetY) < 14);
        onHover(hit?.label ?? '');
      }}
      onPointerLeave={() => onHover?.('')}
    />
  );
}
/** Clic droit sur la carte : l'équipe y va, à pied ou en voiture. */
function sendThere(p: Vec2, run: boolean): void {
  const s = store.api.getState();
  if (s?.phase !== 'mission') return;
  const units = crew();
  if (!units.length) return;
  store.sound('clic');
  moveTo(units, p, run);
  store.toast(`En route : ${STREETS[nearestStreet(p)].name}`);
}
function nearestStreet(p: Vec2): StreetId {
  const { map } = store.api;
  const gap = (id: StreetId) => { const r = map.streets[id].band; return Math.hypot(Math.max(r.cx - p.x, 0, p.x - r.cx - r.w), Math.max(r.cz - p.z, 0, p.z - r.cz - r.d)); };
  return [...map.streetIds].sort((a, b) => gap(a) - gap(b))[0]!;
}

// --- Coin de l'écran ---------------------------------------------------------------------------

/** Quartier de l'équipe, ou de la planque. */
export function currentDistrict(s: GameState): DistrictId {
  const { map } = store.api;
  const lead = s.mission && (selected()[0] ?? activeTeam()[0]);
  return lead ? districtAt(map, lead.pos) : map.streets[s.mission?.streetId ?? map.hideout.streetId].districtId;
}
export function MiniMap() {
  const s = useGame((x) => `${currentDistrict(x)}${x.city.weather.current}${x.city.weather.next}${x.time.now >= x.city.weather.changesAt}`);
  const { current, next, changesAt } = s.city.weather;
  const weather = CITY.weather.types[s.time.now >= changesAt ? next : current].name;
  // Un clic en planque ouvre la grande : la petite ne fait que situer.
  return (
    <div class="mini" data-hud title={`${DISTRICTS[currentDistrict(s)].name}, ${weather.toLowerCase()}. ${keyLabel('carte')} : carte et équipe`}>
      <MapCanvas big={false} />
    </div>
  );
}

interface NewsLine { key: string; icon: IconId; tone: string; title: string; detail: string; until: number; pos: Vec2 }
/** Ce qui se passe en ville et qu'on peut saisir ou ignorer. Du plus pressé au moins pressé. */
function news(s: GameState): NewsLine[] {
  const { map } = store.api;
  const out: NewsLine[] = [];
  for (const shop of map.shops) {
    const { callUntil } = s.shops[shop.id];
    if (callUntil !== null && callUntil > s.time.now) out.push({ key: shop.id, icon: 'alerte', tone: 'gang', title: `${SHOPS[shop.id].name} appelle`, detail: STREETS[shop.streetId].name, until: callUntil, pos: shop.door });
  }
  for (const e of s.city.events) {
    if (e.memo.fini !== true) out.push({ key: `e${e.id}`, icon: EVENT_ICONS[e.kind], tone: 'accent', title: CITY.events.types[e.kind].name, detail: STREETS[e.streetId].name, until: e.endsAt, pos: e.pos });
  }
  const { clash } = s.city;
  if (clash) out.push({ key: 'guerre', icon: 'tirer', tone: 'gang', title: `${GANGS[clash.attacker].name} attaquent`.replace(/^La Famille attaquent/, 'La Famille attaque'), detail: STREETS[clash.streetId].name, until: clash.endsAt, pos: rectCenter(map.streets[clash.streetId].captureZone) });
  return out.sort((a, b) => a.until - b.until);
}
const MAX_NEWS = 3;
/** `few` : personnage en ville, seulement le plus pressé. */
export function News({ few = false }: { few?: boolean }) {
  const s = useGame((x) => `${x.police.heat >= 1}${x.mission?.kind}${news(x).map((n) => n.key + Math.ceil(n.until - x.time.now)).join()}`);
  // En action ou recherché, la colonne est déjà pleine : la plus pressée seulement.
  const busy = s.phase === 'mission' && (s.mission?.kind !== 'sortie' || s.police.heat >= 1);
  const list = news(s).slice(0, busy || few ? 1 : MAX_NEWS);
  if (!list.length) return null;
  return (
    <ul class="nouvelles" aria-label="En ville">
      {list.map((n) => (
        <li key={n.key}>
          <button type="button" class={n.tone} title="Clic : voir. Clic droit : y aller" onClick={() => { store.sound('clic'); store.api.renderer.focusOn(n.pos); }}
            onContextMenu={(e) => sendThere(n.pos, e.shiftKey)}>
            <Icon id={n.icon} /><span><b>{n.title}</b><small>{n.detail}</small></span><b class="chiffre">{clock(n.until - s.time.now)}</b>
          </button>
        </li>
      ))}
    </ul>
  );
}

// --- Grande carte ---------------------------------------------------------------------------------

/** De -100 à +100, zéro au milieu. */
export function Reputation({ value }: { value: number }) {
  const v = Math.max(-100, Math.min(100, value));
  return (
    <span class="reputation">
      <span class="reputation-tete"><span class="doux">Réputation</span><span>{reputationName(v)} <b class="chiffre">{v > 0 ? '+' : v < 0 ? '−' : ''}{Math.abs(Math.round(v))}</b></span></span>
      <span class="balance" role="meter" aria-label="Réputation" aria-valuenow={Math.round(v)} aria-valuemin={-100} aria-valuemax={100}>
        <i class={v < 0 ? 'bas' : ''} style={{ left: `${v < 0 ? 50 + v / 2 : 50}%`, width: `${Math.abs(v) / 2}%` }} />
      </span>
    </span>
  );
}
const LEGEND: { shape: Shape; color: string; name: string; icon?: IconId; hollow?: boolean }[] = [
  { shape: 'rond', color: C.equipe, name: 'Tes hommes' }, { shape: 'auto', color: C.equipe, name: 'Ta voiture' },
  { shape: 'triangle', color: C.gang, name: 'Ennemi vu' }, { shape: 'carre', color: C.police, name: 'Police vue' },
  { shape: 'losange', color: C.coup, name: 'Gros coup' }, { shape: 'alerte', color: C.accent, name: 'Événement' },
  { shape: 'icone', icon: 'planque', color: C.equipe, name: 'Planque, relais' }, { shape: 'icone', icon: 'argent', color: '#a3abb8', name: 'Commerçant' },
  { shape: 'icone', icon: 'main', color: C.accent, name: 'Receleur' }, { shape: 'icone', icon: SERVICE_ICONS.boutique, color: C.accent, name: 'Boutique' },
  { shape: 'icone', icon: SERVICE_ICONS.hopital, color: C.accent, name: 'Hôpital' }, { shape: 'icone', icon: SERVICE_ICONS.avocat, color: C.accent, name: 'Avocat' },
  { shape: 'icone', icon: SERVICE_ICONS.concessionnaire, color: C.accent, name: 'Concessionnaire' }, { shape: 'rond', color: C.accent, name: 'Bien à vendre', hollow: true },
];
/** La ville d'avant la V3 n'a ni services ni biens. */
const V2_LEGEND = 8;
function Symbol({ item }: { item: (typeof LEGEND)[number] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let left = 20;
    const paint = () => {
      const c = ref.current;
      const g = c?.getContext('2d');
      if (!c || !g) return;
      g.clearRect(0, 0, 44, 44);
      mark(g, { ...item, pos: { x: 0, z: 0 }, label: '', heading: Math.PI }, 22, 22, 1.9);
      // L'icône se décode après coup.
      if (item.icon && !glyph(item.icon, item.color) && left-- > 0) setTimeout(paint, 60);
    };
    paint();
  }, []);
  return <canvas ref={ref} width="44" height="44" aria-hidden="true" />;
}
export function BigMap() {
  const { mapOpen } = useLocal((l) => l.mapOpen);
  return mapOpen ? <BigMapBody /> : null;
}
function BigMapBody() {
  const s = useGame((x) => `${managementKey(x)}${news(x).length}`);
  const [hover, setHover] = useState('');
  const { mapTab } = useLocal((l) => l.mapTab);
  const bad = inTrouble(s).length, open = v3Open(store.api.map);
  const tab = open ? mapTab : 'ville';
  const { map } = store.api;
  const mission = s.phase === 'mission';
  return (
    <div class="grande-carte" onPointerDown={(e) => { if (e.target === e.currentTarget) toggleMap(); }}>
      <section aria-label="Carte de la ville">
        <div class="grande-carte-vue" style={{ aspectRatio: `${map.width} / ${map.depth}` }}>
          <MapCanvas big onHover={setHover} />
          <p class="grande-carte-aide">{hover ? <b>{hover}</b> : tab === 'equipe' ? 'Clic : choisir la cible de ton équipe' : hero(s) ? 'Clic droit : y aller tout seul. Bouge pour reprendre la main' : mission ? <>Clic : y amener la vue. Clic droit : y envoyer l'équipe</> : 'Clic : y amener la vue'}</p>
        </div>
        <aside>
          <header>{open ? <nav class="carte-onglets" aria-label="Carte et équipe">
            {(['ville', 'equipe'] as const).map((id) => <button type="button" key={id} aria-pressed={tab === id} onClick={() => { store.sound('clic'); store.set({ mapTab: id }); }}>{id === 'ville' ? 'La ville' : 'L\'équipe'}{id === 'equipe' && bad > 0 && <b class="moins"> !</b>}</button>)}
          </nav> : <h2>La ville</h2>}<button type="button" class="rond" aria-label="Fermer la carte" onClick={toggleMap}><Icon id="fermer" /></button></header>
          <div class="carte-corps" key={tab}>{tab === 'equipe' ? <Team /> : <>
          {map.districts.map((d) => {
            const held = d.streetIds.filter((id) => s.streets[id].owner === 'joueur').length;
            const { controlled, reputation } = s.districts[d.id];
            return (
              <div class="quartier-ligne" key={d.id}>
                <h3>{DISTRICTS[d.id].name}<span class={held ? 'mieux' : 'doux'}>{controlled ? 'Contrôlé' : `${held} rue${held > 1 ? 's' : ''} sur ${d.streetIds.length}`}</span></h3>
                <Reputation value={reputation} />
              </div>
            );
          })}
          <News />
          <ul class="legende">{LEGEND.slice(0, open ? undefined : V2_LEGEND).map((l) => <li key={l.name}><Symbol item={l} />{l.name}</li>)}</ul>
          </>}</div>
        </aside>
      </section>
    </div>
  );
}
