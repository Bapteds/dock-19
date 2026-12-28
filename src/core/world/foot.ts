/**
 * V4. Réseau à pied de la ville : trottoirs, passages piétons, ruelles, cours et portes. Propriétaire : dev-monde.
 * Tiré de la carte seule (cases, sols, dalles), donc jamais faux ni sauvegardé. Ne sert qu'à l'itinéraire affiché : les
 * unités marchent toujours avec `findPath`.
 */
import { cellIndex, inRect, onPlacement, rectCenter, tilt, wayGap } from '../query';
import { CELL_KINDS, GROUND_KINDS, type Cell, type CellRect, type MapDef, type NavGraph, type Vec2, type WayId } from '../types';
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
  const house = map.buildings.find((b) => onPlacement(b, p));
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
const isFree = (f: Floor, x: number, z: number) => x >= f.x0 && z >= f.z0 && x < f.x0 + f.w && z < f.z0 + f.d && f.cells[(z - f.z0) * f.w + x - f.x0] === 0;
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

/** Depuis que toutes les rues sont en ligne, plus aucun coin de la ville ne se lit case par case. */
const NOWHERE: CellRect = { cx: 0, cz: 0, w: 0, d: 0 };
function build(map: MapDef): Foot {
  const { x0, z0, width: w, depth: d } = map, free = CELL_KINDS.indexOf('libre'), indoors = GROUND_KINDS.indexOf('interieur'), road = GROUND_KINDS.indexOf('route');
  const loose: Floor = { x0, z0, w, d, cells: new Uint8Array(w * d) }, strict: Floor = { x0, z0, w, d, cells: new Uint8Array(w * d) };
  for (let i = 0; i < w * d; i++) {
    const code = map.cells[i] === free && map.ground[i] !== indoors ? 0 : 1;
    loose.cells[i] = code;
    strict.cells[i] = map.ground[i] === road ? 1 : code;
  }
  // Passages piétons : leurs dalles, y compris devant les rues barrées, que `roads.crosswalks` ignore.
  for (const { asset, rect: r, angle } of map.tiles) {
    if (!asset.endsWith('_passage')) continue;
    if (angle) {
      const c = rectCenter(r), far = Math.hypot(r.w, r.d) / 2 + 1;
      for (let z = Math.floor(c.z - far); z <= c.z + far; z++) for (let x = Math.floor(c.x - far); x <= c.x + far; x++) {
        if (onPlacement({ rect: r, angle }, { x: x + 0.5, z: z + 0.5 }, 0.5)) strict.cells[cellIndex(map, x, z)] = loose.cells[cellIndex(map, x, z)];
      }
      continue;
    }
    for (let z = r.cz; z < r.cz + r.d; z++) for (let x = r.cx; x < r.cx + r.w; x++) strict.cells[cellIndex(map, x, z)] = loose.cells[cellIndex(map, x, z)];
  }
  slotCells(map, (x, z) => { strict.cells[cellIndex(map, x, z)] = 1; });

  // Un plus court chemin ne tourne qu'aux coins des obstacles : ce sont les nœuds, au centre de la case libre du coin.
  const nodes: Vec2[] = map.entrances.map((e) => ({ ...e.pos }));
  const doors = new Map(map.entrances.map((e, i) => [e.id, i]));
  /** Côtés de l'obstacle autour de chaque nœud : (dx, dz) vers la case pleine. */
  const corners: (readonly [number, number])[][] = nodes.map(() => []);
  // Seulement dans la vieille ville : une courbe en cases a un coin à chaque marche. Ailleurs, les lignes des trottoirs suffisent.
  const o = NOWHERE;
  for (let z = o.cz; z < o.cz + o.d; z++) {
    for (let x = o.cx; x < o.cx + o.w; x++) {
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
  // Cadre de chaque voie, un peu large : la distance exacte ne se mesure que dedans.
  const frames = map.ways.map((way) => {
    const box = { way, x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity };
    const grow = (xa: number, za: number, xb: number, zb: number) => { box.x0 = Math.min(box.x0, xa - 0.01); box.z0 = Math.min(box.z0, za - 0.01); box.x1 = Math.max(box.x1, xb + 0.01); box.z1 = Math.max(box.z1, zb + 0.01); };
    if (way.lines) for (const l of way.lines) for (const p of l.points) grow(p.x - l.half, p.z - l.half, p.x + l.half, p.z + l.half);
    else grow(way.band.cx, way.band.cz, way.band.cx + way.band.w, way.band.cz + way.band.d);
    return box;
  });
  const wayOf = (a: Vec2, b: Vec2): WayId | null => {
    const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
    return frames.find((f) => mid.x >= f.x0 && mid.x <= f.x1 && mid.z >= f.z0 && mid.z <= f.z1 && wayGap(f.way, mid) === 0)?.way.id ?? null;
  };
  const links: NavGraph['links'] = nodes.map(() => []);
  const old = nodes.map((p) => inRect(p, o));
  for (let i = 0; i < nodes.length; i++) {
    if (!old[i]) continue;
    for (let j = i + 1; j < nodes.length; j++) {
      if (!old[j]) continue;
      const dx = nodes[j].x - nodes[i].x, dz = nodes[j].z - nodes[i].z, cost = Math.hypot(dx, dz);
      if (cost > REACH || !turns(i, dx / cost, dz / cost) || !turns(j, dx / cost, dz / cost) || !clear(strict, from[i], from[j])) continue;
      const wayId = wayOf(nodes[i], nodes[j]);
      links[i].push({ to: j, cost, wayId });
      links[j].push({ to: i, cost, wayId });
    }
  }
  joinLines(map, nodes, links, strict, from, wayOf);
  return { graph: { nodes, links }, strict, loose, doors };
}

/** Autour d'une porte ou d'un coin de bâtiment, les lignes de trottoir les plus proches : combien, et jusqu'où, en mètres. */
const TIES = 6, TIE_REACH = 40;
/** Hors de la vieille ville : lignes des trottoirs et passages (`map.walk`), coins des bâtiments, et leurs liens avec les portes et la vieille ville. */
function joinLines(map: MapDef, nodes: Vec2[], links: NavGraph['links'], strict: Floor, from: Vec2[], wayOf: (a: Vec2, b: Vec2) => WayId | null): void {
  const o = NOWHERE, { walk } = map, first = nodes.length, rank = new Int32Array(walk.nodes.length).fill(-1);
  const link = (a: number, b: number, wayId: WayId | null) => {
    if (links[a].some((l) => l.to === b)) return;
    const cost = Math.hypot(nodes[a].x - nodes[b].x, nodes[a].z - nodes[b].z);
    links[a].push({ to: b, cost, wayId });
    links[b].push({ to: a, cost, wayId });
  };
  const add = (p: Vec2): number => { links.push([]); from.push(foothold(strict, p) ?? p); return nodes.push({ x: p.x, z: p.z }) - 1; };
  walk.nodes.forEach((p, i) => { if (!inRect(p, o)) rank[i] = add(p); });
  walk.links.forEach((list, a) => { for (const { to } of list) if (to > a && rank[a] >= 0 && rank[to] >= 0) link(rank[a], rank[to], wayOf(walk.nodes[a], walk.nodes[to])); });
  // Rangés par carrés : on ne compare que ce qui est proche.
  const cells = new Map<string, number[]>(), key = (x: number, z: number) => `${Math.floor(x / TIE_REACH)},${Math.floor(z / TIE_REACH)}`;
  const put = (i: number) => { const k = key(nodes[i].x, nodes[i].z), l = cells.get(k); if (l) l.push(i); else cells.set(k, [i]); };
  for (let i = first; i < nodes.length; i++) put(i);
  const tie = (i: number) => {
    const p = nodes[i], near: { to: number; gap: number }[] = [];
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (const to of cells.get(key(p.x + dx * TIE_REACH, p.z + dz * TIE_REACH)) ?? []) {
      const gap = Math.hypot(nodes[to].x - p.x, nodes[to].z - p.z);
      if (to !== i && gap <= TIE_REACH) near.push({ to, gap });
    }
    let left = TIES;
    for (const { to } of near.sort((a, b) => a.gap - b.gap)) {
      if (!left) break;
      if (clear(strict, from[i], from[to])) { link(i, to, null); left--; }
    }
  };
  // Coins des bâtiments, un pas dehors : on en fait le tour jusqu'à la porte de derrière.
  const corners: number[] = [];
  for (const b of map.buildings) {
    const { cx, cz, w, d } = b.rect;
    if (inRect(rectCenter(b.rect), o)) continue;
    for (const [x, z] of [[cx - 1, cz - 1], [cx + w + 1, cz - 1], [cx - 1, cz + d + 1], [cx + w + 1, cz + d + 1]]) {
      const p = tilt(b, { x, z });
      if (foothold(strict, p)) corners.push(add(p));
    }
  }
  for (const i of corners) put(i);
  for (const i of corners) tie(i);
  map.entrances.forEach((e, i) => { if (!inRect(e.pos, o)) tie(i); });
  leaveGardens(map, nodes, links, strict, from, add, link);
  // À la limite : tout ce qui est à moins de 40 m du bord, des deux côtés.
  const edge = (p: Vec2) => Math.min(Math.abs(p.x - o.cx), Math.abs(p.x - o.cx - o.w), Math.abs(p.z - o.cz), Math.abs(p.z - o.cz - o.d)) < TIE_REACH;
  for (let i = 0; i < first; i++) if (inRect(nodes[i], o) && edge(nodes[i])) tie(i);
}

/** Jusqu'où l'on cherche la sortie d'un jardin clos ou d'une cour, en cases visitées. */
const YARD = 12000;
/**
 * Une haie, une clôture ou une maison voisine cache le trottoir : aucune ligne droite n'y mène. On sort alors case par case, par le passage,
 * jusqu'au réseau, et le chemin tendu devient des nœuds. Sans cela, l'adresse n'aurait aucun trait à suivre.
 */
function leaveGardens(map: MapDef, nodes: Vec2[], links: NavGraph['links'], strict: Floor, from: Vec2[], add: (p: Vec2) => number, link: (a: number, b: number, wayId: WayId | null) => void): void {
  const main = new Set<number>(), seen = new Uint8Array(nodes.length);
  for (let i = 0; i < seen.length; i++) {
    if (seen[i]) continue;
    const group = [i];
    seen[i] = 1;
    for (let k = 0; k < group.length; k++) for (const { to } of links[group[k]!]!) if (!seen[to]) { seen[to] = 1; group.push(to); }
    if (group.length > main.size) { main.clear(); for (const n of group) main.add(n); }
  }
  const at = (p: Vec2) => cellIndex(map, Math.floor(p.x), Math.floor(p.z)), goals = new Map<number, number>();
  const join = (i: number) => { main.add(i); if (foothold(strict, nodes[i]!)) goals.set(at(nodes[i]!), i); };
  for (const i of [...main]) join(i);
  const w = strict.w, back = new Int32Array(w * strict.d).fill(-1), middle = (i: number): Vec2 => ({ x: (i % w) + strict.x0 + 0.5, z: Math.floor(i / w) + strict.z0 + 0.5 });
  for (let door = 0; door < map.entrances.length; door++) {
    if (main.has(door) || !foothold(strict, nodes[door]!)) continue;
    const queue = [at(nodes[door]!)];
    let end = -1;
    back[queue[0]!] = queue[0]!;
    for (let k = 0; k < queue.length && queue.length < YARD; k++) {
      const i = queue[k]!, { x, z } = middle(i);
      if (goals.has(i)) { end = i; break; }
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const next = i + dx + dz * w;
        if (isFree(strict, Math.floor(x) + dx, Math.floor(z) + dz) && back[next] < 0) { back[next] = i; queue.push(next); }
      }
    }
    if (end >= 0) {
      const path = [end];
      while (back[path[0]!] !== path[0]) path.unshift(back[path[0]!]!);
      let last = door;
      const goal = goals.get(end)!, pass = [door];
      for (let k = 1; k < path.length; k++) {
        // Tant que la ligne reste libre, on avance ; sinon on tourne à la case d'avant.
        if (clear(strict, from[last]!, middle(path[k]!))) continue;
        const turn = add(middle(path[k - 1]!));
        link(last, turn, null);
        pass.push(turn);
        last = turn;
      }
      link(last, goal, null);
      for (const n of pass) join(n);
    }
    for (const i of queue) back[i] = -1;
  }
}
