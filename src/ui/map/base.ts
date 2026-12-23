/** Couleurs, échelles et fond de la carte, dessiné une fois à partir de `MapDef`. */
import type { MapDef } from '../../core/types';

export const C = {
  fond: '#12161e', eau: '#12343b', bord: '#4d7f88', bati: '#2b313c', trottoir: '#363d49', rue: '#59616e', avenue: '#737c8a',
  equipe: '#4fdc85', gang: '#ff8a4f', police: '#69b0ff', coup: '#ffd45c', accent: '#d9ba7d', danger: '#ff6a62', texte: '#f1ebdd', noir: '#0b0d12',
} as const;
/** Pixels par mètre du fond. */
export const BASE = 5;
/** Mètres montrés en largeur par la mini-carte. */
export const SPAN = 84;
/** Secondes de mission où un ennemi perdu de vue reste sur la carte, en s'effaçant. */
export const FADE = 3;
/** Mètres où l'équipe remarque une voiture de police, un barrage ou le fourgon blindé. */
export const NOTICE = 60;
/** Hommes plus proches que ça, en mètres : un seul rond avec le nombre, sur la grande carte. */
export const HUDDLE = 9;


let base: HTMLCanvasElement | null = null;
export function background(map: MapDef): HTMLCanvasElement {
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
