/** Fuite vers un bord de la carte, avec une autre sortie si la première est bouchée. */
import { AI } from '../../data';
import { cellCenter, distance } from '../query';
import type { Cell, CellRect, MapDef, Vec2 } from '../types';
import { findPath, isWalkable } from '../world';
import { type AiUnit, type Brain, act, bark, getPoint, isStuck, num, setPoint, setTask, unstick } from './common';

/** Bords de l'aire, une case sur deux : ils ne dépendent que de la carte, donc calculés une fois. */
let edges: { map: MapDef; area: CellRect; cells: { cell: Cell; yard: boolean }[] } | null = null;
function edgesOf(map: MapDef, area: CellRect): { cell: Cell; yard: boolean }[] {
  const { cx, cz, w, d } = area;
  if (edges && edges.map === map && edges.area.cx === cx && edges.area.cz === cz && edges.area.w === w && edges.area.d === d) return edges.cells;
  const cells: { cell: Cell; yard: boolean }[] = [];
  const add = (x: number, z: number) => {
    if (x >= 0 && z >= 0 && x < map.width && z < map.depth && map.cells[z * map.width + x] === 'libre') {
      cells.push({ cell: { cx: x, cz: z }, yard: map.ground[z * map.width + x] === 'cour' });
    }
  };
  for (let x = cx; x < cx + w; x += 2) {
    add(x, cz);
    add(x, cz + d - 1);
  }
  for (let z = cz; z < cz + d; z += 2) {
    add(cx, z);
    add(cx + w - 1, z);
  }
  edges = { map, area: { ...area }, cells };
  return cells;
}

/** Points de sortie : cases libres du bord de la zone, une sur deux, hors des cours si possible. */
function exits(b: Brain): Vec2[] {
  const { state, map } = b.ctx;
  const street: Vec2[] = [];
  const yards: Vec2[] = [];
  for (const { cell, yard } of edgesOf(map, b.mission.area)) {
    if (isWalkable(state, map, cell)) (yard ? yards : street).push(cellCenter(cell));
  }
  return street.length ? street : yards;
}

function pickExit(b: Brain, u: AiUnit, dangers: Vec2[]): Vec2 | null {
  const old = getPoint(u, 'sortie');
  const failures = num(u, 'fuites');
  const scored = exits(b)
    .filter((p) => !old || distance(p, old) > AI.coverSearchRadius)
    .map((p) => ({
      p,
      // Près de soi, loin du danger.
      score: distance(p, u.pos) - dangers.reduce((sum, d) => sum + distance(p, d), 0) / Math.max(1, dangers.length),
    }))
    .sort((s, t) => s.score - t.score);
  // Après des échecs, on descend dans la liste.
  for (const { p } of scored.slice(failures, failures + 4)) {
    if (findPath(b.ctx.state, b.ctx.map, u.pos, p)) return p;
  }
  return null;
}

export function startFlee(b: Brain, u: AiUnit, dangers: Vec2[]): void {
  u.ai.mode = u.faction === 'civil' ? 'panique' : 'fuite';
  setTask(u, null);
  bark(b, u, u.faction === 'civil' ? 'panique' : 'fuite');
  run(b, u, dangers);
}
function run(b: Brain, u: AiUnit, dangers: Vec2[]): void {
  const exit = pickExit(b, u, dangers);
  setPoint(u, 'sortie', exit);
  if (exit) act(b, u, { type: 'fuir', to: exit });
  else unstick(b, u);
}
export function thinkFlee(b: Brain, u: AiUnit, dangers: Vec2[]): void {
  if (isStuck(u)) {
    const failures = num(u, 'fuites') + 1;
    u.ai.memo.fuites = failures > 8 ? 0 : failures;
    // Une fois sur deux un pas de côté, sinon une autre sortie.
    if (failures % 2) unstick(b, u);
    else run(b, u, dangers);
  } else if (u.order?.type !== 'fuir' && !(u.order?.type === 'aller' && u.path.length)) {
    run(b, u, dangers);
  }
}
