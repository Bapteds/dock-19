/**
 * Sommation du gang, en ville. Un homme seul, les mains vides, qui n'a frappé personne : le garde lui dit de partir, puis
 * ceux qui ont de quoi frapper le chassent, et on ne tire que s'il s'entête. Une arme sortie, un coup ou des hommes armés
 * avec lui, et il n'y a pas de sommation. Exception : au tout premier braquage de l'épicerie, un débutant y a droit même armé ou
 * accompagné, tant que personne de son côté n'a tiré ni frappé.
 *
 * Notes d'un garde : `dehorsFin` = fin de sa patience, `dehorsMax` = heure où s'éloigner ne la prolonge plus. Il est alors
 * `mefiant`, jamais `combat` : il ne tire pas. `perception.ts` donne l'alerte une fois la patience passée.
 */
import { AI, MISSIONS, WEAPONS } from '../../data';
import { cellCenter, distance, inRect, toCell } from '../query';
import type { MissionKind, MissionState, SimContext, Unit } from '../types';
import { isWalkable } from '../world';
import { type AiUnit, type Brain, act, alliesOf, attacked, bark, beside, face, hold, inTown, num, setPoint } from './common';
import { shotAt } from './arrest';
import { isFeudEnemy } from './feud';

// Réglages de structure, sans clé dans `src/data`.
/** Un compagnon armé aussi près de lui : ce n'est plus un homme seul. */
const ESCORT = 14;
/** Deux gardes viennent à cette distance de lui, les autres le regardent depuis leur poste. */
const HANDS = 2, FACE_OFF = 3.5;
/** Pour prendre la rue, il suffit d'y marcher. Voler ou défendre, c'est déjà s'attaquer au gang. */
const MILD: ReadonlySet<MissionKind> = new Set(['sortie', 'racket', 'prise'] as const);

const { leaveTime, beatTime, patience, memory } = AI.warning;

/** Le premier braquage de l'épicerie : pendant, puis le temps d'en ressortir par devant. */
function firstHeist(ctx: SimContext, mission: MissionState): boolean {
  const { heist, time } = ctx.state;
  if (mission.kind === 'braquage') return heist.done === 0 && heist.availableAt === 0;
  // `availableAt` vaut la fin du braquage plus son délai.
  return heist.done <= 1 && time.now < heist.availableAt - MISSIONS.braquage.cooldown + memory
    && mission.sortie?.actions.filter((a) => a.kind === 'braquage').length === 1;
}
/** Cet homme du gang lui laisse-t-il une chance ? */
export function spares(b: Brain, u: AiUnit, o: Unit): boolean {
  const { boss, mission } = b;
  if (!boss || boss.life !== 'actif' || u.faction !== 'gang' || !inTown(b)) return false;
  const first = u.ai.streetId === b.ctx.map.heist.streetId && firstHeist(b.ctx, mission) && o.faction === 'equipe' && [boss, ...b.friends].every((f) => b.now - shotAt(f) >= memory);
  if (!first && (o !== boss || !b.yields)) return false;
  if (u.ai.mode === 'combat' || u.ai.memo.hostile === true || attacked(b, u) || isFeudEnemy(b, u, o)) return false;
  if (first) return !alliesOf(b, u).some((a) => a.ai.mode === 'combat' && a.ai.lastSeen !== null);
  if (!MILD.has(mission.kind) && mission.streetId === u.ai.streetId) return false;
  if (b.ctx.map.sites.some((site) => !site.towerId && inRect(o.pos, site.interior))) return false;
  if (b.friends.some((f) => f.weapon.id !== 'poings' && distance(f.pos, o.pos) <= ESCORT)) return false;
  return !alliesOf(b, u).some((a) => a.ai.mode === 'combat' && a.ai.lastSeen?.unitId === o.id);
}
/** Il l'a prié de partir et attend. */
export function warning(b: Brain, u: AiUnit): boolean {
  return b.now < num(u, 'dehorsFin', -Infinity) && b.boss !== null && spares(b, u, b.boss);
}
/**
 * Pour `combat` : l'équipe ne tire pas d'elle-même sur cet homme. Il patiente ou, au premier braquage, n'a encore rien fait :
 * une balle, même pour un homme d'une rue voisine, ôterait la mise en garde. Dès qu'il frappe ou se bat, on lui répond.
 */
export function isPatient(ctx: SimContext, mission: MissionState, u: Unit): boolean {
  if (!mission.sortie || u.faction !== 'gang' || u.ai === null || u.ai.mode === 'combat' || u.order?.type === 'tirer') return false;
  const { dehorsFin, hostile } = u.ai.memo;
  return firstHeist(ctx, mission) || (hostile !== true && typeof dehorsFin === 'number' && ctx.state.time.now < dehorsFin);
}
/** Il lui tourne le dos et s'en va. */
function leaving(b: Brain, u: AiUnit, o: Unit): boolean {
  const { x, z } = b.ctx.state.player.velocity;
  return Math.hypot(x, z) > 0.5 && x * (o.pos.x - u.pos.x) + z * (o.pos.z - u.pos.z) > 0;
}

/**
 * Il vient de le voir. Vrai tant qu'il patiente. La rue n'a qu'une patience : qui arrive reprend celle des autres, et
 * revenir sitôt parti n'en donne pas une neuve.
 */
export function warn(b: Brain, u: AiUnit, o: Unit, dt: number): boolean {
  if (!spares(b, u, o)) return false;
  const { memo } = u.ai;
  const recent = (x: AiUnit) => b.now - num(x, 'dehorsFin', -Infinity) < memory;
  if (!recent(u)) {
    memo.dehorsFin = b.now + leaveTime + beatTime;
    memo.dehorsMax = b.now + (leaveTime + beatTime) * patience;
    for (const a of alliesOf(b, u)) {
      if (!recent(a) || num(a, 'dehorsFin') >= num(u, 'dehorsFin')) continue;
      memo.dehorsFin = num(a, 'dehorsFin');
      memo.dehorsMax = num(a, 'dehorsMax');
    }
    if (b.now < num(u, 'dehorsFin')) bark(b, u, 'repere');
    u.ai.nextThinkTick = b.ctx.state.time.tick;
  } else if (b.now < num(u, 'dehorsFin') && leaving(b, u, o)) memo.dehorsFin = Math.min(num(u, 'dehorsMax'), num(u, 'dehorsFin') + dt);
  if (b.now >= num(u, 'dehorsFin')) return false;
  setPoint(u, 'bruit', o.pos);
  memo.bruitA = b.now;
  memo.veille = false;
  memo.guetA = null;
  if (u.ai.mode === 'calme') u.ai.mode = 'mefiant';
  return true;
}

/** Une réflexion du garde qui patiente : il va vers lui, puis le frappe s'il a de quoi. */
export function thinkWarning(b: Brain, u: AiUnit): void {
  const boss = b.boss!, d = distance(u.pos, boss.pos);
  const away = leaving(b, u, boss);
  if (!away && boss.vehicleId === null && WEAPONS[u.weapon.id].melee && b.now >= num(u, 'dehorsFin') - beatTime) {
    act(b, u, { type: 'tirer', targetId: boss.id });
    return;
  }
  const closer = alliesOf(b, u).filter((o) => warning(b, o) && distance(o.pos, boss.pos) < d).length;
  if (!away && closer < HANDS && d > FACE_OFF + 1) {
    const cell = toCell(beside(boss.pos, boss.pos.x + ((u.pos.x - boss.pos.x) / d) * FACE_OFF, boss.pos.z + ((u.pos.z - boss.pos.z) / d) * FACE_OFF));
    if (isWalkable(b.ctx.state, b.ctx.map, cell) && act(b, u, { type: 'aller', to: cellCenter(cell), run: false })) return;
  }
  if (d > FACE_OFF + 1) face(b, u, boss.pos);
  else hold(b, u);
}
