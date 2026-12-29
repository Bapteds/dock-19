/**
 * Places de garage au pied d'un bien, cherchées une fois à la construction de la carte. Propriétaire : dev-monde.
 * À part de `garages.ts` : `city.ts` s'en sert pendant que le reste du jeu se charge. Ici, rien que des données et `query`.
 */
import { ASSETS, ESTATE } from '../../data';
import { cellAt, groundAt, tilt, untilt } from '../query';
import type { CellRect, GroundKind, MapDef, Pose, PropertyDef, Vec2 } from '../types';
import { quarterPlanOf } from './quarters';

/** Place d'une voiture, portières et pare-chocs compris, en mètres. */
export const WIDTH = 2, LENGTH = 5;
/** Entre deux voitures, contre un mur, et passage laissé à pied le long d'elle. */
const GAP = 0.5, WALL = 0.1, PATH = 0.9;
/** Ce qui peut dépasser du coin du bâtiment. */
const PAST = 3;
/** Le plus loin du mur, dans un jardin. */
const YARD = 6;
/** Libre autour d'une porte, et autour d'un panneau, d'une lanterne ou d'un point d'arrêt. */
const DOOR = 1.4, THING = 0.7;
/** Largeur d'un passant, de part et d'autre de sa ligne. */
const BODY = 0.35;
/** Devant la façade, de part et d'autre de la porte : le rendu y pose un panneau et une lanterne. */
const PORCH = 2.4;
/** Mètres de décalage par mètre de hauteur, vue de départ (45°, 43° au-dessus du sol), et poids des quatre vues. */
const SHIFT = 0.758, VIEWS = [[-1, -1, 3], [1, -1, 1], [1, 1, 1], [-1, 1, 1]] as const;
/** Part de sa hauteur où un bâtiment cache vraiment : les toits sont en pente. */
const ROOF = 0.8;
const FRONT = [{ x: 0, z: 1 }, { x: 1, z: 0 }, { x: 0, z: -1 }, { x: -1, z: 0 }] as const;

interface Box { x0: number; z0: number; x1: number; z1: number }
const boxOf = (x: number, z: number, w: number, d: number): Box => ({ x0: x - w / 2, z0: z - d / 2, x1: x + w / 2, z1: z + d / 2 });
const rectBox = (r: CellRect): Box => ({ x0: r.cx, z0: r.cz, x1: r.cx + r.w, z1: r.cz + r.d });
const touch = (a: Box, b: Box, gap: number) => a.x0 < b.x1 + gap && b.x0 < a.x1 + gap && a.z0 < b.z1 + gap && b.z0 < a.z1 + gap;
/** Lignes que suivent les passants, coupées tous les demi-mètres. */
let walks: { map: MapDef; points: Vec2[] } | null = null;
function walkLines(map: MapDef): Vec2[] {
  if (walks?.map === map) return walks.points;
  const points: Vec2[] = [], { nodes, links } = map.walk;
  links.forEach((list, from) => {
    for (const { to } of list) if (to > from) {
      const a = nodes[from], b = nodes[to], n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) * 2));
      for (let i = 0; i <= n; i++) points.push({ x: a.x + ((b.x - a.x) * i) / n, z: a.z + ((b.z - a.z) * i) / n });
    }
  });
  walks = { map, points };
  return points;
}
/** Bien plus que ce que la recherche d'une place atteint depuis les murs, en mètres. */
const NEARBY = 60;
const near = (p: Vec2, b: Box) => Math.hypot(Math.max(b.x0 - p.x, 0, p.x - b.x1), Math.max(b.z0 - p.z, 0, p.z - b.z1));

/**
 * Places au pied d'un bien « garage » : hors de la chaussée, des portes et du mobilier, avec de quoi passer à pied, et en vue si
 * possible. Un trottoir, le passage des piétons, une porte de derrière ou une ruelle bouchée : seulement s'il ne reste rien d'autre.
 * Une fois par bien, à la construction de la carte : `map.entrances` doit être rempli.
 */
export function garageSlotsOf(map: MapDef, def: PropertyDef): Pose[] {
  const total = ESTATE.kinds[def.kind].cars, house = map.buildings.find((b) => b.id === def.buildingId);
  if (!house || !total) return [];
  const { rect: r, rot } = house, mid = { x: r.cx + r.w / 2, z: r.cz + r.d / 2 };
  // Une place se cherche à quelques mètres des murs : ce qui est plus loin ne compte pas.
  // Tout se calcule dans le repère du bâtiment : `inn` y amène un point de la carte, `out` l'en ramène. Sans biais, rien ne bouge.
  const inn = (p: Vec2): Vec2 => untilt(house, p), out = (p: Vec2): Vec2 => tilt(house, p), turned = house.angle ?? 0;
  const boxed = (o: { rect: CellRect; angle?: number }): Box => {
    if (!turned) return rectBox(o.rect);
    const { cx, cz, w, d } = o.rect, at = [[cx, cz], [cx + w, cz], [cx, cz + d], [cx + w, cz + d]].map(([x, z]) => inn(tilt(o, { x, z })));
    return { x0: Math.min(...at.map((p) => p.x)), z0: Math.min(...at.map((p) => p.z)), x1: Math.max(...at.map((p) => p.x)), z1: Math.max(...at.map((p) => p.z)) };
  };
  // Les maisons des quartiers neufs ont un jardin ou une place autour d'elles.
  const garden = house.origin === false && quarterPlanOf(house.id), grounds: readonly GroundKind[] = garden ? ['cour', 'quai', 'trottoir', 'place', 'terre', 'herbe'] : ['cour', 'quai', 'trottoir'];
  const around = rectBox(r), local = (b: Box, reach = NEARBY) => touch(around, b, reach), atLocal = (p: Vec2) => near(p, around) < NEARBY;
  const objects = map.objects.map(boxed).filter((b) => local(b));
  const open = (b: Box): boolean => {
    if (turned) {
      const nx = Math.ceil((b.x1 - b.x0) * 2), nz = Math.ceil((b.z1 - b.z0) * 2);
      for (let i = 0; i <= nx; i++) for (let k = 0; k <= nz; k++) {
        const p = out({ x: b.x0 + 0.05 + ((b.x1 - b.x0 - 0.1) * i) / nx, z: b.z0 + 0.05 + ((b.z1 - b.z0 - 0.1) * k) / nz });
        if (cellAt(map, p.x, p.z) !== 'libre' || !grounds.includes(groundAt(map, p.x, p.z))) return false;
      }
      return !objects.some((o) => touch(b, o, 0));
    }
    for (let z = Math.floor(b.z0 + 0.01); z < b.z1 - 0.01; z++) for (let x = Math.floor(b.x0 + 0.01); x < b.x1 - 0.01; x++) {
      if (cellAt(map, x, z) !== 'libre' || !grounds.includes(groundAt(map, x, z))) return false;
    }
    return !objects.some((o) => touch(b, o, 0));
  };
  const door = inn(def.door), doors = [door, ...map.services.map((s) => inn(s.pos))], back: Vec2[] = [];
  // Sa propre fenêtre ne sert plus une fois le bien acheté.
  for (const e of map.entrances) if (e.kind !== 'fenetre' || e.buildingId !== def.buildingId) (e.kind === 'principale' || e.kind === 'service' ? doors : back).push(inn(e.pos));
  const paved = (b: Box) => [[b.x0, b.z0], [b.x1, b.z0], [b.x0, b.z1], [b.x1, b.z1]]
    .filter(([x, z]) => { const p = out({ x, z }); return groundAt(map, p.x, p.z) === 'trottoir'; }).length;
  const things = [def.sign.pos, ...map.walkSpots.map((s) => s.pos)].map(inn).filter(atLocal);
  const lines = walkLines(map).map(inn).filter((p) => near(p, rectBox(r)) < LENGTH + PAST);
  const ahead = FRONT[rot], porch = boxOf(door.x, door.z, ahead.x ? 1.4 : 2 * PORCH, ahead.x ? 2 * PORCH : 1.4);
  // Bâtiments pris pour des blocs pleins : assez pour savoir de quel côté on verra la voiture.
  const tall = map.buildings.map((b) => ({ ...boxed(b), top: ASSETS[b.asset].size[1] * ROOF })).filter((b) => local(b, NEARBY + b.top * SHIFT));
  // Les quatre vues, dans le même repère.
  const views = VIEWS.map(([x, z, weight]) => [x * Math.cos(turned) - z * Math.sin(turned), x * Math.sin(turned) + z * Math.cos(turned), weight] as const);
  const hidden = (x: number, z: number, sx: number, sz: number) => tall.some((b) => {
    for (let h = 0.5; 0.8 + h < b.top; h += 0.5) {
      const px = x - sx * h * SHIFT, pz = z - sz * h * SHIFT;
      if (px > b.x0 && px < b.x1 && pz > b.z0 && pz < b.z1) return true;
    }
    return false;
  });

  const found: { pose: Pose; box: Box; cost: number; side: number }[] = [];
  const search = (wall: number) => FRONT.forEach((f, side) => {
    const span = f.x ? r.d : r.w, deep = f.x ? r.w : r.d;
    for (const along of [true, false]) {
      // Le long du mur, ou nez vers le dehors.
      const wide = along ? LENGTH : WIDTH, thick = along ? WIDTH : LENGTH, end = span / 2 - wide / 2 + PAST;
      for (let k = -end; k <= end + 1e-6; k += 0.5) {
        const reach = deep / 2 + wall + thick / 2, x = mid.x + f.x * reach + (f.x ? 0 : k), z = mid.z + f.z * reach + (f.x ? k : 0);
        const box = f.x ? boxOf(x, z, thick, wide) : boxOf(x, z, wide, thick);
        const lane = boxOf(x + f.x * (thick + PATH) / 2, z + f.z * (thick + PATH) / 2, f.x ? PATH : wide, f.x ? wide : PATH);
        if (!open(box) || touch(box, porch, 0) || doors.some((p) => near(p, box) < DOOR) || things.some((p) => near(p, box) < THING)) continue;
        let cost = 0.04 * Math.hypot(x - door.x, z - door.z) + (along ? 0 : 0.3) + (open(lane) ? 0 : 6) + (back.some((p) => near(p, box) < DOOR) ? 6 : 0)
          + 1.5 * paved(box) + (lines.some((p) => near(p, box) < BODY) ? 5 : 0) + 0.35 * Math.max(0, Math.abs(k) + wide / 2 - span / 2);
        for (const [sx, sz, weight] of views) for (const e of [-1.6, 0, 1.6]) {
          const [px, pz] = (f.x !== 0) === along ? [x, z + e] : [x + e, z];
          if (hidden(px, pz, sx, sz)) cost += weight * 0.4;
        }
        const nose = along ? (f.x ? ahead.z || 1 : ahead.x || 1) : 0;
        const heading = along ? (f.x ? (nose > 0 ? 0 : Math.PI) : (nose * Math.PI) / 2) : (side * Math.PI) / 2;
        found.push({ pose: { pos: out({ x, z }), heading: heading + turned }, box, cost, side: side * 2 + (along ? 0 : 1) });
      }
    }
  });
  const chosen: typeof found = [];
  const choose = () => {
    while (chosen.length < total) {
      let best: (typeof found)[number] | null = null, least = Infinity;
      for (const c of found) {
        if (chosen.some((o) => touch(o.box, c.box, GAP))) continue;
        // Rangées ensemble : même mur, même sens.
        const cost = c.cost + (chosen.length && !chosen.some((o) => o.side === c.side) ? 1 : 0);
        if (cost < least) { least = cost; best = c; }
      }
      if (!best) break;
      chosen.push(best);
    }
  };
  search(WALL);
  choose();
  // Il en manque : un passage de 2 m suffit, collé au mur. Personne ne perd une place parce qu'un trottoir a rétréci.
  if (chosen.length < total) { search(0); choose(); }
  // Une maison des quartiers neufs a un jardin : la dernière voiture se range un peu plus loin du mur.
  if (garden) for (let wall = 1; wall <= YARD && chosen.length < total; wall++) { search(wall); choose(); }
  return chosen.map((c) => c.pose);
}
