/**
 * Gestes des trois gros coups : fouiller un wagon, ouvrir la salle des coffres, vider un casier, prendre un lot. Ce sont des conteneurs, comme les
 * caisses de l'entrepôt : tant que `world/sites.ts` n'en pose pas, rien ne se propose.
 * La salle : une porte posée comme un `coffre_fort` sur la nappe de la banque, `openTime` = `ACTIONS.coffre_banque.doorTime`. Il faut y rester à
 * `doorMen`, lui compris ; ce qui est fait reste fait.
 */
import { ACTIONS, PLAYER } from '../../data';
import { giveOrder } from '../combat';
import { endOrder, failOrder } from '../combat/state';
import { cellCenter, distance, isActive, isUpstairs, toCell } from '../query';
import type { ContainerKind, GameState, LootContainer, MapDef, RejectReason, SimContext, Unit, Vec2 } from '../types';
import { apart, isWalkable } from '../world';
import { intentOf, isHeld, playerUnit } from './move';

const PRIZES: ReadonlySet<ContainerKind> = new Set<ContainerKind>(['wagon', 'casier_banque', 'lot_encheres']);
/** Mètres entre la porte et celui qui aide à l'ouvrir. */
const HELPS = 4;
/** Places à côté du personnage, en mètres : ni trop près ni trop loin pour que l'homme y reste. Et pas entre deux appels. */
const BESIDE = [1.7, 2.3], CALL_STEPS = 10;

/** Ce qu'on vient prendre dans un gros coup. */
export const isPrize = ({ kind }: LootContainer): boolean => PRIZES.has(kind);
/** La porte de la salle des coffres. */
export function isVault(state: GameState, map: MapDef, box: LootContainer): boolean {
  const { sheet } = state.homes;
  return box.kind === 'coffre_fort' && !!sheet && isUpstairs(cellCenter(box.cell)) && map.sites.some((s) => s.id === 'coffre_banque' && s.towerId === sheet.towerId);
}
/** Seul, il n'y arrive pas. null : ils sont assez nombreux devant, ou son homme le suit et va arriver. */
export function checkVault(state: GameState, unit: Unit, box: LootContainer): RejectReason | null {
  return isManned(state, unit, box) || (follows(state) && canWait(state, unit)) ? null : 'equipe_invalide';
}
/** Assez nombreux devant la porte en ce moment. */
function isManned(state: GameState, unit: Unit, box: LootContainer): boolean {
  const at = cellCenter(box.cell), men = apart(unit.pos, at) ? [] : helpers(state, unit).filter((u) => distance(u.pos, at) <= HELPS);
  return men.length + 1 >= ACTIONS.coffre_banque.doorMen;
}
const follows = ({ mission }: GameState): boolean => (mission!.sortie?.squad?.id ?? 'suivre') === 'suivre';
/** Ceux qui peuvent aider : debout, à pied, les mains vides, à son étage. */
const helpers = (state: GameState, unit: Unit): Unit[] => state.mission!.units.filter((u) => u !== unit && u.faction === 'equipe' && isActive(u) && u.vehicleId === null && u.carrying === null && !apart(u.pos, unit.pos));
/** Encore assez de monde en ville pour que ça vaille la peine d'attendre, même si l'autre est redescendu ou dans l'escalier. */
const canWait = ({ mission, homes }: GameState, unit: Unit): boolean =>
  [...mission!.units, ...(homes.trips ?? []).map((t) => t.unit)].filter((u) => u !== unit && u.faction === 'equipe' && isActive(u) && u.carrying === null).length + 1 >= ACTIONS.coffre_banque.doorMen;

/**
 * Ouverture en pause : la porte, celui qu'on attend (null : personne à cet étage), et s'il est déjà en chemin. `before` : rien n'a
 * commencé, son homme n'est pas encore en place. null : rien n'attend. Pure, pour l'interface.
 */
export function vaultPause(state: GameState): { box: LootContainer; man: Unit | null; coming: boolean; before: boolean } | null {
  const id = state.player.memo.salle, box = id === undefined ? undefined : state.mission?.containers.find((b) => b.id === id && !b.opened);
  const unit = box && playerUnit(state);
  if (!box || !unit) return null;
  const at = cellCenter(box.cell), [man = null] = helpers(state, unit).filter((u) => distance(u.pos, at) > HELPS).sort((a, b) => distance(a.pos, at) - distance(b.pos, at));
  const end = man?.path.at(-1);
  return { box, man, coming: !!end && distance(end, at) <= HELPS, before: state.player.memo.salleAvant === true };
}

/**
 * L'autre s'éloigne ou tombe : l'ouverture se met en pause, sans rien perdre, et reprend seule dès qu'ils sont de nouveau assez nombreux. Bouger ou
 * faire autre chose l'arrête. Demandée avant que l'autre soit en place, elle attend de même, à l'ordre : la touche encore tenue en arrivant ne l'annule pas.
 * Une fois le danger passé, son homme revient de lui-même à la porte. `threat` : on se bat encore près d'eux.
 */
export function stepVault(ctx: SimContext, unit: Unit, threat: () => boolean): void {
  const { state, map } = ctx, { memo } = state.player, { order } = unit;
  const drop = () => { delete memo.salle; delete memo.salleAvant; };
  if (!state.homes.sheet) { drop(); return; }
  if (memo.salleAvant === true && order?.type !== 'attendre') drop();
  const doors = state.mission!.containers.filter((b) => !b.opened && isVault(state, map, b));
  const working = order?.type === 'ramasser' ? doors.find((b) => b.id === order.containerId) : undefined;
  if (working && !isManned(state, unit, working)) {
    const started = unit.memo.act === 'fouille';
    if (started ? !canWait(state, unit) : checkVault(state, unit, working) !== null) { failOrder(ctx, unit, 'equipe_invalide'); return; }
    // Encore en chemin : il y va d'abord.
    if (!isAt(unit, working)) return;
    endOrder(unit);
    memo.salle = working.id;
    if (!started && !giveOrder(ctx, unit.id, { type: 'attendre' })) memo.salleAvant = true;
  } else if (order && memo.salleAvant !== true) drop();
  else if (memo.salle !== undefined) {
    const box = doors.find((b) => b.id === memo.salle), { move, attack, aiming } = intentOf(state), early = memo.salleAvant === true;
    const stop = () => { if (early) endOrder(unit); drop(); };
    // À l'ordre, c'est une touche nouvelle qui l'annule, comme pour tout ordre : voir `takesBack`.
    if (!box || !isAt(unit, box) || (!early && (move.x !== 0 || move.z !== 0)) || isHeld(state.player)) stop();
    else if (!canWait(state, unit)) { stop(); ctx.emit({ type: 'order_failed', unitId: unit.id, order: { type: 'ramasser', containerId: box.id }, reason: 'equipe_invalide' }); }
    else if (isManned(state, unit, box)) { if (!attack && !aiming && !giveOrder(ctx, unit.id, { type: 'ramasser', containerId: box.id })) drop(); return; }
  }
  if (state.time.tick % CALL_STEPS || (unit.order && memo.salleAvant !== true)) return;
  const { x, z } = state.player.velocity, box = Math.hypot(x, z) < 0.1 ? doors.find((b) => isAt(unit, b)) : undefined;
  if (box && !isManned(state, unit, box) && !threat()) callHelp(ctx, unit, box);
}
const isAt = (unit: Unit, box: LootContainer): boolean => { const at = cellCenter(box.cell); return !apart(unit.pos, at) && distance(unit.pos, at) <= PLAYER.interactDistance; };

/**
 * Le plus proche de ceux qui le suivent vient se mettre à côté de lui. Les hommes gardent d'eux-mêmes une place à quelques mètres du personnage : assez
 * pour le suivre, trop pour tenir la porte. Ni ceux qu'on vise encore, ni ceux à qui le joueur a donné un ordre.
 */
function callHelp(ctx: SimContext, unit: Unit, box: LootContainer): void {
  const { state, map } = ctx, { now } = state.time, at = cellCenter(box.cell);
  if (!follows(state) || now < Number(unit.memo.dangerUntil ?? 0)) return;
  const near = helpers(state, unit).filter((u) => distance(u.pos, at) <= HELPS).length;
  const free = helpers(state, unit).filter((u) => distance(u.pos, at) > HELPS && now >= Number(u.memo.dangerUntil ?? 0) && now >= Number(u.memo.secoursA ?? 0)
    && (u.order === null || (typeof u.memo.suite === 'string' && u.memo.suite.split('|')[0] === u.order.type)) && !(u.path.length && distance(u.path.at(-1)!, at) <= HELPS))
    .sort((a, b) => distance(a.pos, at) - distance(b.pos, at));
  for (const u of free.slice(0, Math.max(0, ACTIONS.coffre_banque.doorMen - 1 - near))) {
    const spots = BESIDE.flatMap((r) => Array.from({ length: 12 }, (_, i): Vec2 => ({ ...unit.pos, x: unit.pos.x + r * Math.sin((i * Math.PI) / 6), z: unit.pos.z + r * Math.cos((i * Math.PI) / 6) })))
      .filter((p) => distance(p, at) <= HELPS - 0.5 && isWalkable(state, map, toCell(p)) && !state.mission!.units.some((o) => o !== u && isActive(o) && !apart(o.pos, p) && distance(o.pos, p) < 1))
      .sort((a, b) => distance(a, u.pos) - distance(b, u.pos));
    for (const to of spots.slice(0, 4)) if (!giveOrder(ctx, u.id, { type: 'aller', to, run: true })) break;
  }
}
