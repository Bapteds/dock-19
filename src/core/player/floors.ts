/**
 * Le personnage dans un immeuble : ce qu'il a devant lui, son sens dans l'escalier et le bruit de ses pas. `world/home/tower.ts` le change d'étage.
 *
 * `player.memo.etage` : étage du pas d'avant. `player.memo.sens` : 1 s'il monte, -1 s'il descend, pour enchaîner les étages d'une même touche.
 */
import { PLAYER } from '../../data';
import { weatherMult } from '../city';
import { angleDelta, distance, headingTo, inRect, isUpstairs, rectCenter, rectDistance, unitById } from '../query';
import type { Cell, CellRect, Command, GameState, MapDef, SimContext, Unit, Vec2 } from '../types';
import { floorOf, ontoMap, ontoPlan, sheetOf } from '../world';
import { intentOf } from './move';

/** Demi-angle de ce qui est devant lui. */
const AHEAD = Math.PI / 3;
/** Mètres ajoutés à ce qu'il ne regarde pas : la porte devant lui passe avant l'escalier dans son dos. */
const BEHIND = 1.5;
/** Mètres entre deux passages aussi proches l'un que l'autre : porte, ascenseur, escalier, échelle. */
const STEP = 0.02;
/** Mètres du passage, à l'arrivée par l'escalier. */
const ARRIVAL = 2;

const one = (c: Cell): CellRect => ({ cx: c.cx, cz: c.cz, w: 1, d: 1 });

/** Dans l'escalier, l'étage suivant dans le même sens. En arrivant, on monte ; recherché, on descend. */
function heads(state: GameState): number {
  const { sens } = state.player.memo;
  return typeof sens === 'number' ? sens : state.police.level > 0 ? -1 : 1;
}

/** Distance qui classe une porte, une cabine ou un escalier de l'étage ouvert, selon ce qu'il regarde. null : ce n'en est pas une. */
export function passageGap(state: GameState, map: MapDef, unit: Unit, c: Command): number | null {
  const open = isUpstairs(unit.pos) ? sheetOf(state, map) : null;
  if (!open) return null;
  const { plan, tower, sheet } = open;
  let rect: CellRect | undefined, order = 0;
  if (c.type === 'enter_home') {
    const flat = plan.flats.find((f) => f.id === c.homeId);
    rect = flat && one(c.way === 'fenetre' ? flat.home.window : flat.home.door);
  } else if (c.type === 'take_floor') {
    switch (c.by) {
      case 'porte': rect = plan.exit ? one(plan.exit.cell) : undefined; break;
      case 'cour': rect = plan.back && one(plan.back.cell); break;
      case 'ascenseur': rect = plan.lift.rect; order = 1; break;
      case 'escalier': rect = plan.stairs.rect; order = c.floor !== null && (c.floor - sheet.floor) * heads(state) > 0 ? 2 : 2.5; break;
      case 'echelle': rect = plan.ladder && one(plan.ladder.cell); order = 3;
    }
  }
  if (!rect) return null;
  const turn = angleDelta(unit.heading, headingTo(unit.pos, ontoMap(tower, rectCenter(rect))));
  return rectDistance(ontoPlan(tower, unit.pos), rect) + (Math.abs(turn) > AHEAD ? BEHIND : 0) + order * STEP;
}

/** Logement vers lequel il est tourné, le premier que rencontre son regard. `open` : on peut y entrer. */
export function flatLookedAt(state: GameState, map: MapDef, unit: Unit, range: number, step: number): { id: string; open: boolean } | null {
  const open = sheetOf(state, map);
  if (!open) return null;
  const { plan, tower } = open;
  for (let d = 0; d <= range; d += step) {
    const p = ontoPlan(tower, { x: unit.pos.x + Math.sin(unit.heading) * d, z: unit.pos.z + Math.cos(unit.heading) * d });
    const flat = plan.flats.find((f) => inRect(p, one(f.home.door)) || inRect(p, f.home.interior));
    if (flat) return flat;
    if (!inRect(p, plan.interior)) return null;
  }
  return null;
}

/** Le blessé qu'il porte est à son étage : `combat` ne recopie que x et z. */
function level(unit: Unit | undefined | null, at: Vec2): void {
  if (!unit || unit.pos.level === at.level) return;
  if (at.level === undefined) delete unit.pos.level; else unit.pos.level = at.level;
  unit.prevPos = { ...unit.pos };
}

/** Un pas : retient d'où il vient. Par l'escalier, on entend ses pas à l'étage où il arrive, plus loin s'il court. */
export function stepFloor(ctx: SimContext, unit: Unit): void {
  const { state, map } = ctx, { memo } = state.player, floor = floorOf(unit.pos), from = typeof memo.etage === 'number' ? memo.etage : null;
  if (unit.carrying !== null) level(unitById(state, unit.carrying), unit.pos);
  if (floor === from) return;
  if (floor === null) { delete memo.etage; delete memo.sens; return; }
  memo.etage = floor;
  if (from === null) return;
  memo.sens = Math.sign(floor - from);
  const stairs = sheetOf(state, map)?.plan.stairs.at, { walk, run, crouch } = PLAYER.noise, intent = intentOf(state);
  if (!stairs || distance(stairs, unit.pos) > ARRIVAL) return;
  const radius = (intent.crouch ? crouch : intent.run ? run : walk) * weatherMult(state, 'noiseMult');
  if (radius >= 1) ctx.emit({ type: 'noise_made', pos: { ...unit.pos }, radius, unitId: unit.id, cause: 'pas' });
}
