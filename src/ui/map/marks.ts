/** Symboles des cartes : dessinés une fois dans une petite image, puis recopiés. Seule la flèche du joueur est dorée. */
import { glyph } from '../glyphs';
import type { IconId } from '../icons';
import { C } from './base';

export type Shape = 'rond' | 'triangle' | 'carre' | 'auto' | 'barre' | 'losange' | 'icone' | 'alerte' | 'drapeau' | 'repere';
export interface Look {
  shape: Shape; color: string;
  icon?: IconId; /** À la place d'`icon` : un signe d'immeuble. */ sign?: Sign; text?: string; size?: number; hollow?: boolean;
  /** Le tour seul : ce qui est dessiné dessous reste lisible. */
  ring?: boolean;
  /** Icône sombre sur fond plein : la planque, et elle seule. */
  solid?: boolean;
}
export type Sign = 'immeuble' | 'ascenseur' | 'escalier' | 'echelle' | 'panier' | 'sac' | 'couverts' | 'musique' | 'haltere' | 'lit' | 'pompe' | 'banque' | 'ancre';
/** Signes propres à la carte, sur une grille de 24. */
const SIGNS: Record<Sign, string> = {
  immeuble: 'M5 22V2h14v20M2 22h20M10 22v-5h4v5M9 6.500h1M14 6.500h1M9 11.500h1M14 11.500h1',
  ascenseur: 'M3 2h18v20H3zM8 10l4-4 4 4M8 14l4 4 4-4',
  escalier: 'M2 21h5v-5h5v-5h5V6h5',
  echelle: 'M7 2v20M17 2v20M7 6h10M7 10.500h10M7 15h10M7 19.500h10',
  panier: 'M1 4h4l3 12h11l3-9H6M9 21h.500M18 21h.500',
  sac: 'M4 8h16l1 14H3zM8 11V6a4 4 0 0 1 8 0v5',
  couverts: 'M7 2v20M3 2v5a4 4 0 0 0 8 0V2M17 22V2c4 2 4 9 0 12',
  musique: 'M9 18V4l11-2v14M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0M20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  haltere: 'M7 12h10M6 6v12M18 6v12M2 9v6M22 9v6',
  lit: 'M2 4v17M2 17h20v4M22 17v-3a4 4 0 0 0-4-4H10v7M6 12h.500',
  pompe: 'M3 22V3h10v19M1 22h14M3 10h10M13 13h3v5a2 2 0 0 0 4 0V9l-4-4',
  banque: 'M2 9l10-7 10 7zM5 12v6M12 12v6M19 12v6M2 22h20',
  ancre: 'M12 7v15M12 7a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5M7 11h10M3 14c0 5 4 8 9 8s9-3 9-8',
};
type G = CanvasRenderingContext2D;
export const FONT = '"Barlow Condensed", "Arial Narrow", sans-serif';
/** Demi-côté d'un symbole, en pixels d'écran avant `u`. */
export const HALF = 13;

const sprites = new Map<string, HTMLCanvasElement>();
export function dpr(): number { return Math.min(2, devicePixelRatio || 1); }
/** Le drapeau se plante au-dessus de l'icône du lieu qu'il désigne : ni elle ni son nom ne sont couverts. `others` : repères voisins. */
export function plant(at: { x: number; y: number }, others: Iterable<{ x: number; y: number }>, u: number): { x: number; y: number } {
  for (const o of others) if (Math.hypot(o.x - at.x, o.y - at.y) < 15 * u) return { x: o.x, y: o.y - 8.5 * u };
  return at;
}
/** `turn` : angle de l'avant sur la carte, 0 = vers le haut, pour une voiture ou un barrage. `ratio` : temps restant, en arc. */
export function mark(g: G, b: Look, x: number, y: number, u: number, turn = 0, ratio?: number): void {
  const key = `${b.shape}${b.color}${b.icon ?? b.sign ?? ''}${b.text ?? ''}${b.size ?? 1}${b.hollow ? 'h' : ''}${b.ring ? 'r' : ''}${b.solid ? 's' : ''}|${u.toFixed(2)}|${dpr()}`;
  const half = HALF * u * Math.max(1, b.size ?? 1) * (b.shape === 'drapeau' ? 1.3 : 1);
  let s = sprites.get(key);
  if (!s) {
    s = document.createElement('canvas');
    s.width = s.height = Math.ceil(half * 2 * dpr());
    const c = s.getContext('2d')!;
    c.scale(s.width / (half * 2), s.width / (half * 2));
    c.translate(half, half);
    // L'icône se décode après coup : on la redemande au prochain dessin.
    if (paint(c, b, u)) { if (sprites.size > 400) sprites.clear(); sprites.set(key, s); }
  }
  if (turn) {
    g.save();
    g.translate(x, y);
    g.rotate(turn);
    g.drawImage(s, -half, -half, half * 2, half * 2);
    g.restore();
  } else g.drawImage(s, x - half, y - half, half * 2, half * 2);
  if (ratio === undefined) return;
  g.strokeStyle = b.color;
  g.lineWidth = 2 * u;
  g.beginPath();
  g.arc(x, y, 7.4 * u, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, Math.max(0, ratio)));
  g.stroke();
}
/** Faux si une icône n'est pas encore prête. */
function paint(g: G, b: Look, u: number): boolean {
  const r = 5 * u * (b.size ?? 1);
  let ready = true;
  g.lineJoin = 'round';
  g.fillStyle = b.hollow ? C.noir : b.color;
  g.strokeStyle = b.hollow ? b.color : C.noir;
  g.lineWidth = 1.5 * u;
  const shape = (...points: [number, number][]) => {
    g.beginPath();
    points.forEach(([px, py], i) => (i ? g.lineTo(px * r, py * r) : g.moveTo(px * r, py * r)));
    g.closePath();
    g.stroke();
    g.fill();
    if (b.hollow) g.stroke();
  };
  const disc = (radius: number) => { g.beginPath(); g.arc(0, 0, radius, 0, Math.PI * 2); };
  const stamp = (icon: IconId, color: string, size: number) => {
    const image = glyph(icon, color);
    if (image) g.drawImage(image, -size / 2, -size / 2, size, size); else ready = false;
  };
  switch (b.shape) {
    case 'rond': disc(r); g.stroke(); if (!b.ring) g.fill(); if (b.hollow) g.stroke(); break;
    case 'triangle': shape([0, -1.1], [1.05, 0.85], [-1.05, 0.85]); break;
    case 'carre': shape([-0.85, -0.85], [0.85, -0.85], [0.85, 0.85], [-0.85, 0.85]); break;
    case 'losange': shape([0, -1.3], [1.15, 0], [0, 1.3], [-1.15, 0]); break;
    case 'barre': shape([-1.6, -0.4], [1.6, -0.4], [1.6, 0.4], [-1.6, 0.4]); break;
    // Un capot arrondi : la pointe reste à la flèche du joueur.
    case 'auto': shape([-0.75, 1.4], [0.75, 1.4], [0.75, -0.8], [0.45, -1.4], [-0.45, -1.4], [-0.75, -0.8]); break;
    case 'drapeau': shape([-0.2, 0], [-0.2, -2.5], [1.8, -1.8], [0.2, -1.1], [0.2, 0]); break;
    // Repère du joueur : une goutte qui montre le point exact.
    case 'repere':
      g.beginPath();
      g.arc(0, -r * 0.55, r * 1.45, Math.PI * 0.8, Math.PI * 2.2);
      g.lineTo(0, r * 1.9);
      g.closePath();
      g.fillStyle = b.color;
      g.strokeStyle = C.noir;
      g.stroke();
      g.fill();
      g.translate(0, -r * 0.55);
      if (b.icon) stamp(b.icon, C.noir, r * 1.9);
      break;
    case 'icone': {
      const side = 15 * u * (b.size ?? 1);
      g.fillStyle = b.solid ? b.color : C.noir;
      g.strokeStyle = b.solid ? C.noir : b.color;
      g.lineWidth = u;
      g.beginPath();
      g.roundRect(-side / 2, -side / 2, side, side, 2.5 * u);
      g.fill();
      g.stroke();
      if (b.sign) {
        g.scale(side * 0.03, side * 0.03);
        g.translate(-12, -12);
        g.strokeStyle = b.color;
        g.lineWidth = 2.6;
        g.lineCap = 'round';
        g.stroke(new Path2D(SIGNS[b.sign]));
      } else stamp(b.icon!, b.solid ? C.noir : b.color, side * 0.78);
      break;
    }
    case 'alerte': disc(8.6 * u); g.fillStyle = C.noir; g.fill(); break;
  }
  const text = b.shape === 'alerte' ? '!' : b.text;
  if (text) {
    g.fillStyle = b.shape === 'alerte' ? b.color : C.noir;
    g.font = `700 ${(b.shape === 'alerte' ? 12 : 10.5) * u}px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 0, 0.6 * u);
  }
  return ready;
}

/** Ce qu'il a devant lui : un court cône doré, à dessiner sous les repères. Peint une fois, puis tourné. */
let beam: { key: string; image: HTMLCanvasElement } | null = null;
export function gaze(g: G, x: number, y: number, u: number, turn: number): void {
  const far = 42 * u, half = 0.42, wide = far * Math.sin(half), key = `${u.toFixed(2)}|${dpr()}`;
  if (beam?.key !== key) {
    const image = document.createElement('canvas'), d = dpr();
    image.width = Math.ceil(wide * 2 * d);
    image.height = Math.ceil(far * d);
    const c = image.getContext('2d')!;
    c.scale(d, d);
    c.translate(wide, far);
    const light = c.createRadialGradient(0, 0, 8 * u, 0, 0, far);
    light.addColorStop(0, 'rgb(255 214 120 / .55)');
    light.addColorStop(0.65, 'rgb(255 214 120 / .27)');
    light.addColorStop(1, 'rgb(255 214 120 / 0)');
    c.beginPath();
    c.moveTo(0, -6 * u);
    c.arc(0, 0, far, -Math.PI / 2 - half, -Math.PI / 2 + half);
    c.closePath();
    c.fillStyle = light;
    c.fill();
    beam = { key, image };
  }
  g.save();
  g.translate(x, y);
  g.rotate(turn);
  g.drawImage(beam.image, -wide, -far, wide * 2, far);
  g.restore();
}
/** La flèche du joueur : or, contour clair, ombre nette. Une longue pointe, une queue courte et plate. `turn` : angle sur la carte. */
export function arrow(g: G, x: number, y: number, u: number, turn: number): void {
  g.save();
  g.translate(x, y);
  g.rotate(turn);
  g.scale(u, u);
  g.beginPath();
  g.moveTo(0, -14.5);
  g.lineTo(6.8, 6.8);
  g.lineTo(0, 5);
  g.lineTo(-6.8, 6.8);
  g.closePath();
  g.lineJoin = 'round';
  g.strokeStyle = 'rgb(6 7 10 / .8)';
  g.lineWidth = 6.4;
  g.stroke();
  g.strokeStyle = C.contour;
  g.lineWidth = 3.2;
  g.stroke();
  g.fillStyle = C.toi;
  g.fill();
  g.restore();
}
/** Texte à contour sombre, lisible sur tout. */
export function label(g: G, text: string, x: number, y: number, size: number, color: string = C.texte, align: CanvasTextAlign = 'center', weight: number | string = 600): void {
  g.font = `${weight} ${size}px ${FONT}`;
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.lineWidth = size * 0.28;
  g.strokeStyle = 'rgb(8 9 13 / .88)';
  g.strokeText(text, x, y);
  g.fillStyle = color;
  g.fillText(text, x, y);
}
/** Un nom centré, dessiné une fois puis recopié : cerner un texte à chaque image coûte cher. Pour les noms de rue et de lieu. */
const stamps = new Map<string, HTMLCanvasElement>();
const STAMPS = 160;
export function stamp(g: G, text: string, x: number, y: number, size: number, color: string = C.texte, weight: number | string = 600): void {
  const d = dpr(), key = `${text}|${size.toFixed(1)}|${color}|${weight}|${d}`;
  let c = stamps.get(key);
  if (!c) {
    // La police arrive encore : ne pas garder un nom écrit avec une autre.
    if (document.fonts.status !== 'loaded') { label(g, text, x, y, size, color, 'center', weight); return; }
    if (stamps.size >= STAMPS) stamps.delete(stamps.keys().next().value!);
    c = document.createElement('canvas');
    const own = c.getContext('2d')!;
    own.font = `${weight} ${size}px ${FONT}`;
    c.width = Math.ceil((own.measureText(text).width + size) * d);
    c.height = Math.ceil(size * 1.9 * d);
    own.scale(d, d);
    label(own, text, c.width / d / 2, c.height / d / 2, size, color, 'center', weight);
    stamps.set(key, c);
  }
  g.drawImage(c, x - c.width / d / 2, y - c.height / d / 2, c.width / d, c.height / d);
}
/** Largeur d'un texte, mesurée une fois. */
const widths = new Map<string, number>();
export function widthOf(g: G, text: string, size: number, weight = 600): number {
  const key = `${weight}|${text}`;
  let w = widths.get(key);
  if (w === undefined) {
    // Tant que la police n'est pas là, la mesure serait fausse.
    if (!document.fonts.check(`${weight} 20px "Barlow Condensed"`)) return text.length * size * 0.42;
    g.font = `${weight} 100px ${FONT}`;
    if (widths.size > 600) widths.clear();
    widths.set(key, (w = g.measureText(text).width / 100));
  }
  return w * size;
}
