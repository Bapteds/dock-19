/**
 * V4. Réseau à pied de la ville : trottoirs, passages piétons, ruelles, cours et portes. Propriétaire : dev-monde.
 * Tiré de la carte seule (cases, sols, dalles), donc jamais faux ni sauvegardé. Ne sert qu'à l'itinéraire affiché : les
 * unités marchent toujours avec `findPath`.
 */
import { rectDistance } from '../query';
import type { Cell, MapDef, NavGraph, Vec2, WayId } from '../types';
import { slotCells } from './garages';
import { walkableLine, type Floor } from './geometry';

/** Plus long tronçon droit, en mètres. */
const REACH = 48;
/** Hors du réseau (sur la chaussée), nombre de nœuds proposés. */
const NEAREST = 8;
/** Marge du tri des tronçons : les nœuds sont à une demi-case des coins, pas dessus. */
const SLACK = 0.05;
const DIAGONALS = [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const;

interface Foot {
  graph: NavGraph;
  /** Où l'itinéraire a le droit de passer : ni chaussée hors des passages, ni intérieur, ni eau. */
  strict: Floor;
  /** Tout ce qui se marche dehors, chaussée comprise. */
  loose: Floor;
  /** Nœud de chaque porte. */
  doors: Map<string, number>;
}
const known = new WeakMap<MapDef, Foot>();

/**
 * Le graphe à pied, complet : rien à lui ajouter, `graphOf(map, 'pied')` peut le rendre tel quel.
 *
 *   { nodes: Vec2[], links: { to, cost, wayId }[][] }      `links[i]` : les tronçons qui partent de `nodes[i]`
 *
 * - `nodes` : d'abord une porte par entrée de `map.entrances`, dans le même ordre (`nodes[i]` = `map.entrances[i].pos`), puis
 *   les coins où un piéton tourne. Un trajet est une suite de nœuds : la relier par des droites suffit, aucune ne coupe un mur.
 * - `links` : dans les deux sens. `cost` = longueur en mètres. `wayId` = voie suivie, null dans une ruelle ou une cour.
 * - La chaussée ne se traverse que par les passages piétons.
 *
 * Départ et arrivée quelconques : `walkAccess(map, from, to)` puis `walkAccess(map, to)` donnent les nœuds par où entrer et sortir,
 * avec leur distance à ajouter au coût. `direct` vrai : aucun nœud à prendre, on va tout droit.
 * Calculé au premier appel (environ 80 ms), puis gardé : l'appeler au chargement. Même objet à chaque fois, à ne pas modifier.
 */
export function walkLinks(map: MapDef): NavGraph {
  return footOf(map).graph;
}

/**
 * `nodes` : nœuds du graphe joignables en ligne droite depuis `p`, et leur distance. Sur la chaussée : les plus proches. Dans un
 * bâtiment : ses portes. Vide seulement si rien n'est à portée. `direct` : `to` se rejoint tout droit, sans le graphe.
 */
export function walkAccess(map: MapDef, p: Vec2, to?: Vec2): { nodes: { to: number; cost: number }[]; direct: boolean } {
  const { graph, strict, loose, doors } = footOf(map);
  const all = graph.nodes.map((n, i) => ({ to: i, cost: Math.hypot(n.x - p.x, n.z - p.z) }));
  const house = map.buildings.find((b) => rectDistance(p, b.rect) === 0);
  if (house) {
    const own = map.entrances.filter((e) => e.buildingId === house.id && e.kind !== 'fenetre').map((e) => all[doors.get(e.id)!]);
    if (own.length) return { nodes: own, direct: false };
  }
  const near = all.filter((n) => n.cost <= REACH).sort((a, b) => a.cost - b.cost);
  const at = foothold(strict, p);
  if (at) {
    const nodes = near.filter((n) => clear(strict, at, graph.nodes[n.to]));
    if (nodes.length) return { nodes, direct: !!to && clear(strict, at, to) };
  }
  const off = foothold(loose, p) ?? p;
  const out = near.filter((n) => clear(loose, off, graph.nodes[n.to]));
  return { nodes: (out.length ? out : near).slice(0, NEAREST), direct: !!to && clear(loose, off, to) };
}

const clear = (floor: Floor, a: Vec2, b: Vec2) => walkableLine(floor, a.x, a.z, b.x, b.z);
const isFree = (f: Floor, x: number, z: number) => x >= 0 && z >= 0 && x < f.w && z < f.d && f.cells[z * f.w + x] === 0;
/** Le point s'il a la place d'un homme, sinon le centre de sa case ; null hors du réseau. */
function foothold(f: Floor, p: Vec2): Vec2 | null {
  const { cx, cz }: Cell = { cx: Math.floor(p.x), cz: Math.floor(p.z) };
  if (!isFree(f, cx, cz)) return null;
  const roomy = [-0.3, 0.3].every((dx) => [-0.3, 0.3].every((dz) => isFree(f, Math.floor(p.x + dx), Math.floor(p.z + dz))));
  return roomy ? p : { x: cx + 0.5, z: cz + 0.5 };
}

function footOf(map: MapDef): Foot {
  let foot = known.get(map);
  if (!foot) known.set(map, (foot = build(map)));
  return foot;
}

function build(map: MapDef): Foot {
  const { width: w, depth: d } = map;
  const loose: Floor = { w, d, cells: Uint8Array.from(map.cells, (kind, i) => (kind === 'libre' && map.ground[i] !== 'interieur' ? 0 : 1)) };
  const strict: Floor = { w, d, cells: loose.cells.map((code, i) => (map.ground[i] === 'route' ? 1 : code)) };
  // Passages piétons : leurs dalles, y compris devant les rues barrées, que `roads.crosswalks` ignore.
  for (const { asset, rect: r } of map.tiles) {
    if (!asset.endsWith('_passage')) continue;
    for (let z = r.cz; z < r.cz + r.d; z++) for (let x = r.cx; x < r.cx + r.w; x++) strict.cells[z * w + x] = loose.cells[z * w + x];
  }
  slotCells(map, (x, z) => { strict.cells[z * w + x] = 1; });

  // Un plus court chemin ne tourne qu'aux coins des obstacles : ce sont les nœuds, au centre de la case libre du coin.
  const nodes: Vec2[] = map.entrances.map((e) => ({ ...e.pos }));
  const doors = new Map(map.entrances.map((e, i) => [e.id, i]));
  /** Côtés de l'obstacle autour de chaque nœud : (dx, dz) vers la case pleine. */
  const corners: (readonly [number, number])[][] = nodes.map(() => []);
  for (let z = 0; z < d; z++) {
    for (let x = 0; x < w; x++) {
      if (!isFree(strict, x, z)) continue;
      const solid = DIAGONALS.filter(([dx, dz]) => isFree(strict, x + dx, z) && isFree(strict, x, z + dz) && !isFree(strict, x + dx, z + dz));
      if (!solid.length) continue;
      nodes.push({ x: x + 0.5, z: z + 0.5 });
      corners.push(solid);
    }
  }
  const from = nodes.map((p) => foothold(strict, p) ?? p);
  /** Un plus court chemin qui tourne ici longe l'obstacle : il ne va ni droit dessus, ni droit à l'opposé. */
  const turns = (i: number, ux: number, uz: number) => i < map.entrances.length || corners[i].some(([cx, cz]) => ux * cx * uz * cz <= SLACK);
  const wayOf = (a: Vec2, b: Vec2): WayId | null => {
    const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
    return map.ways.find((way) => rectDistance(mid, way.band) === 0)?.id ?? null;
  };
  const links: NavGraph['links'] = nodes.map(() => []);
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const dx = nodes[j].x - nodes[i].x, dz = nodes[j].z - nodes[i].z, cost = Math.hypot(dx, dz);
      if (cost > REACH || !turns(i, dx / cost, dz / cost) || !turns(j, dx / cost, dz / cost) || !clear(strict, from[i], from[j])) continue;
      const wayId = wayOf(nodes[i], nodes[j]);
      links[i].push({ to: j, cost, wayId });
      links[j].push({ to: i, cost, wayId });
    }
  }
  return { graph: { nodes, links }, strict, loose, doors };
}
