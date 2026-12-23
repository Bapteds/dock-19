/** Dessin d'une carte sur son canvas : fond, rues, repères. */
import { rectCenter } from '../../core/query';
import type { GameState, Vec2 } from '../../core/types';
import { GANGS, STREETS } from '../../data';
import { hero } from '../direct';
import { glyph } from '../glyphs';
import type { IconId } from '../icons';
import { store } from '../store';
import { BASE, C, SPAN, background } from './base';
import { CRESTS, blink, blips, type Blip } from './blips';

/** Coin haut gauche en mètres, et pixels par mètre. */
export interface View { x: number; z: number; k: number; w: number; h: number }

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
export function mark(g: CanvasRenderingContext2D, b: Blip, x: number, y: number, u: number): void {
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
export function draw(canvas: HTMLCanvasElement, big: boolean): { view: View; hits: Hit[] } | null {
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
