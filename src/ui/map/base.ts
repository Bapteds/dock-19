/** Couleurs et fond des cartes, tiré de `MapDef`. Le fond est dessiné une fois par quartier et par niveau de détail, puis gardé. */
import { NAV } from '../../data';
import type { CellRect, DistrictId, GangId, MapDef, WayDef } from '../../core/types';

/**
 * Une couleur, un sens. L'or n'est qu'à lui : ni un lieu, ni un bien, ni un trait. Tout ce qui est neutre est ivoire ou gris,
 * et se reconnaît à sa forme.
 */
export const C = {
  vide: '#0c0e13', fond: '#151922', bati: '#2b313d', arete: '#475061', trottoir: '#2f3541', route: '#4b5362', eau: '#12333b', bord: '#3f6a74',
  toi: '#f2be4e', contour: '#fff8e8', equipe: '#4fdc85', police: '#69b0ff', danger: '#ff6a62', gang: '#ff8a4f',
  texte: '#f1ebdd', doux: '#aaa598', gris: '#8f97a5', noir: '#0b0d12',
} as const;
/** Une teinte par gang, loin l'une de l'autre et loin du vert, du bleu et de l'or. L'emblème et les hachures disent la même chose. */
export const GANG_COLORS: Record<GangId, string> = { frappes: '#f0703c', dockers: '#3fc3d6', famille: '#c274e8' };

/** Mètres où l'équipe remarque une voiture de police, un barrage ou le fourgon blindé. */
export const NOTICE = 60;

/** Pixels par mètre à l'écran où commence chaque niveau : ville, quartier, rue. */
export const LEVELS = NAV.zoom.levels;
export type Level = 0 | 1 | 2;
export const levelOf = (scale: number): Level => (scale < Math.sqrt(LEVELS[0]! * LEVELS[1]!) ? 0 : scale < Math.sqrt(LEVELS[1]! * LEVELS[2]!) ? 1 : 2);

/** Pixels par mètre du fond, par niveau : nets sur un écran Retina. */
const DENSITY = [5, 9, 16] as const;
/** Mètres dessinés autour de chaque quartier : deux morceaux tournés se touchent sans fente. */
const BLEED = 1;
/** Une grande rue : ce qu'on connaît d'un quartier où l'on n'est jamais allé. */
export const isMain = (w: WayDef): boolean => w.kind === 'avenue' || w.kind === 'quai' || (w.streetId === null && w.kind === 'rue');

interface Chunk { image: HTMLCanvasElement; x: number; z: number; w: number; d: number }
const chunks = new Map<string, Chunk>();
export function chunk(map: MapDef, id: DistrictId, level: Level, known: boolean): Chunk {
  const key = `${id}${level}${known}`;
  let c = chunks.get(key);
  if (!c) chunks.set(key, (c = paint(map, extent(map, id), level, known)));
  return c;
}
/** Le quartier, étendu jusqu'à ses voisins et aux bords : les morceaux couvrent toute la ville, sans bande vide entre eux. */
function extent(map: MapDef, id: DistrictId): CellRect {
  const me = map.districts.find((d) => d.id === id)!.rect, others = map.districts.filter((d) => d.id !== id).map((d) => d.rect);
  const inX = others.filter((o) => o.cx < me.cx + me.w && o.cx + o.w > me.cx), inZ = others.filter((o) => o.cz < me.cz + me.d && o.cz + o.d > me.cz);
  const right = Math.min(map.width, ...inZ.map((o) => o.cx).filter((v) => v >= me.cx + me.w)), low = Math.min(map.depth, ...inX.map((o) => o.cz).filter((v) => v >= me.cz + me.d));
  const cx = inZ.some((o) => o.cx < me.cx) ? me.cx : 0, cz = inX.some((o) => o.cz < me.cz) ? me.cz : 0;
  return { cx, cz, w: right - cx, d: low - cz };
}
/** Un morceau par appel, vrai quand tout est prêt : à faire au calme, pour que la carte s'ouvre d'un coup. */
export function warmUp(map: MapDef, known: (id: DistrictId) => boolean): boolean {
  for (const level of [1, 0, 2] as const) {
    for (const d of map.districts) {
      if (chunks.has(`${d.id}${level}${known(d.id)}`)) continue;
      chunk(map, d.id, level, known(d.id));
      return false;
    }
  }
  return true;
}

function paint(map: MapDef, rect: CellRect, level: Level, known: boolean): Chunk {
  const k = DENSITY[level], x0 = rect.cx - BLEED, z0 = rect.cz - BLEED, w = rect.w + 2 * BLEED, d = rect.d + 2 * BLEED;
  const image = document.createElement('canvas');
  image.width = w * k;
  image.height = d * k;
  const g = image.getContext('2d')!;
  g.setTransform(k, 0, 0, k, -x0 * k, -z0 * k);
  const box = (r: CellRect, color: string, inset = 0) => { g.fillStyle = color; g.fillRect(r.cx + inset, r.cz + inset, r.w - 2 * inset, r.d - 2 * inset); };
  box({ cx: 0, cz: 0, w: map.width, d: map.depth }, C.fond);
  for (const r of map.water) {
    box(r, C.eau);
    box({ ...r, d: 0.5 }, C.bord);
  }
  // Quartier inconnu : ses grandes rues seulement, à leur vraie largeur.
  const shown = known ? null : map.ways.filter(isMain).map((w) => w.band);
  const kindAt = (x: number, z: number) => (!shown || shown.some((r) => x >= r.cx && x < r.cx + r.w && z >= r.cz && z < r.cz + r.d) ? map.ground[z * map.width + x] : null);
  // Les cases voisines de même sol en une seule bande.
  for (let z = Math.max(0, z0); z < Math.min(map.depth, z0 + d); z++) {
    for (let x = Math.max(0, x0), end = Math.min(map.width, x0 + w); x < end;) {
      const kind = kindAt(x, z);
      let to = x + 1;
      while (to < end && kindAt(to, z) === kind) to++;
      const color = kind === 'route' ? C.route : kind === 'trottoir' || kind === 'place' || kind === 'quai' ? C.trottoir : null;
      if (color) { g.fillStyle = color; g.fillRect(x, z, to - x, 1.04); }
      x = to;
    }
  }
  if (!known) return { image, x: x0, z: z0, w, d };
  if (level) {
    // Passages piétons : là où l'itinéraire traverse.
    g.fillStyle = 'rgb(241 235 221 / .34)';
    for (const { asset, rect: r } of map.tiles) {
      if (!asset.endsWith('_passage')) continue;
      const along = r.w < r.d;
      for (let v = 0.5; v < (along ? r.d : r.w) - 0.4; v += 1.2) {
        if (along) g.fillRect(r.cx + 0.4, r.cz + v, r.w - 0.8, 0.55); else g.fillRect(r.cx + v, r.cz + 0.4, 0.55, r.d - 0.8);
      }
    }
  }
  for (const b of map.buildings) {
    box(b.rect, C.arete, 0.15);
    box(b.rect, C.bati, level === 2 ? 0.4 : 0.5);
  }
  return { image, x: x0, z: z0, w, d };
}
