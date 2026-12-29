/**
 * Manières de se battre propres à un gang ou à un chef. Chacune rend faux pour laisser la main au comportement commun.
 * Dockers : la meute avance d'un bloc, puis tire. Famille : loin, patiente, recule par moitiés. Petites frappes : rien ici.
 */
import { AI, ENEMIES, GANGS, GEAR, POLICE } from '../../data';
import { estimateHit } from '../combat';
import { distance, headingTo, inRect } from '../query';
import type { Unit, Vec2 } from '../types';
import {
  type AiUnit, type Brain, act, alliesOf, bark, beside, covered, dig, fightingAllies, goTo, num, pickCover, profile, randomSpot, sees, setTask,
  tooFar, tune,
} from './common';
import { advance, easiest, pinned, reload, retreat, shootFrom, type Situation, type Tactic } from './fight';
import { atLast, contact, isDistrictChief, leader } from './chief';
import { coordinated, coordinates, guardsOf, isGuard, moves } from './coordination';
import { eyeOf } from './eye';
import { recoils, swarm } from './habit';
import { alarm } from './perception';
import { findPath } from '../world';

// Réglages de structure, sans clé dans `src/data`.
/** Un garde du corps reste à cette distance de son chef, et se place à la moitié devant lui. */
const GUARD_RADIUS = 4;
/** Part de la meute à rassembler avant le bond suivant. */
const PACK_SHARE = 0.6;

export const isForeman = (u: Unit): boolean => u.enemy === 'contremaitre';
export const isGodfather = (u: Unit): boolean => u.enemy === 'capo';
/** Chef de la V2 : ne lâche pas tant qu'un des siens tient. Celui des petites frappes garde ses habitudes. */
export const isBigBoss = (u: Unit): boolean => u.enemy !== null && ENEMIES[u.enemy].boss && u.gang !== 'frappes';

export function bossOf(b: Brain, u: AiUnit): AiUnit | null {
  return alliesOf(b, u).find((o) => isBigBoss(o) && o.ai.mode !== 'fuite') ?? null;
}
function toward(from: Vec2, to: Vec2, d: number, turn = 0): Vec2 {
  const h = headingTo(from, to) + turn;
  return beside(from, from.x + Math.sin(h) * d, from.z + Math.cos(h) * d);
}
/** Tout le monde a la même horloge : le groupe bouge et tire ensemble, sans se parler. */
function beat(b: Brain): number {
  return Math.floor(b.now / AI.patrolPause[0]) % 2;
}

/** Entrée en scène, une seule fois. */
export function engageBoss(b: Brain, u: AiUnit): void {
  if (u.enemy === null || !ENEMIES[u.enemy].boss || u.ai.memo.engage === true) return;
  u.ai.memo.engage = true;
  b.ctx.emit({ type: 'boss_engaged', unitId: u.id, districtId: b.ctx.map.streets[u.ai.streetId].districtId, pos: { ...u.pos } });
  if (!isForeman(u)) return;
  // Coup de sifflet : toute la rue l'entend, et la meute se forme autour de lui.
  u.ai.memo.siffletA = b.now + AI.patrolPause[1];
  u.ai.memo.barkA = null;
  bark(b, u, 'renforts');
  for (const o of alliesOf(b, u)) {
    if (o.ai.mode === 'fuite') continue;
    o.ai.memo.bruitA = b.now;
    alarm(b, o, AI.thinkInterval);
  }
}
const whistling = (b: Brain, boss: AiUnit | null) => boss !== null && b.now < num(boss, 'siffletA');

// ---------------------------------------------------------------------------
// Dockers
// ---------------------------------------------------------------------------

/** Ceux qui se battent, chef à part. Le premier est la tête : un fusil à pompe, toujours le même tant qu'il tient. */
function packOf(b: Brain, u: AiUnit): AiUnit[] {
  const pack = [u, ...fightingAllies(b, u)].filter((o) => !isBigBoss(o));
  const rank = (o: AiUnit) => { const p = profile(o); return p.melee ? 2 : p.closeRange ? 0 : 1; };
  return pack.sort((p, q) => rank(p) - rank(q) || p.id - q.id);
}
const within = (pack: AiUnit[], p: Vec2, radius: number) => pack.filter((o) => distance(o.pos, p) <= radius).length;

/** Rejoint un point du groupe, à couvert si possible. Vrai si un ordre est parti. */
function joinAt(b: Brain, u: AiUnit, at: Vec2, radius: number, spots: Vec2[]): boolean {
  const spot = pickCover(b, u, at, spots, { accept: (p) => distance(p, at) <= radius });
  setTask(u, 'bond');
  if (spot && act(b, u, { type: 'couvrir', to: spot })) return true;
  const to = randomSpot(b, at, radius / 2, false);
  if (to && act(b, u, { type: 'aller', to, run: true })) return true;
  setTask(u, null);
  return false;
}
/** Tire de sa place, arrose si la cible se cache, et ne part jamais seul à sa poursuite. */
function volley({ b, u, target, focus, near, threats }: Situation): void {
  const prey = easiest(b, u, threats) ?? target;
  if (prey && estimateHit(b.ctx.state, b.ctx.map, u, prey).inRange) {
    act(b, u, { type: 'tirer', targetId: prey.id });
    return;
  }
  if (u.order?.type === 'supprimer') return;
  // Jamais sur un simple bruit : les tirs des copains en feraient un écho sans fin.
  if (threats.length && near <= profile(u).range && b.now >= num(u, 'decideA') && sees(b, u, focus)) {
    u.ai.memo.decideA = b.now + AI.patrolPause[0];
    if (b.ctx.rng.chance(tune(u).suppressChance) && act(b, u, { type: 'supprimer', at: { ...focus } })) return;
  }
  dig(b, u);
}

/** La meute : la tête bondit quand les autres ont suivi, tout le monde tire entre deux bonds. */
export const pack: Tactic = (s) => {
  const { b, u, target, focus, near, spots } = s;
  const radius = GANGS[u.gang!].groupRadius;
  const who = profile(u);
  const group = packOf(b, u);
  const boss = bossOf(b, u);
  const lead = group[0];
  if (!who.melee && (reload(b, u, target, spots) || retreat(b, u, focus, spots))) return true;

  if (who.melee && target && near <= AI.coverSearchRadius && (group.length === 1 || within(group, u.pos, radius) > 1)) {
    act(b, u, { type: 'tirer', targetId: target.id });
    return true;
  }
  if (whistling(b, boss)) {
    if (distance(u.pos, boss!.pos) > radius && joinAt(b, u, boss!.pos, radius, spots)) return true;
    volley(s);
    return true;
  }
  if (lead !== u) {
    const o = lead.order;
    const rally = o && (o.type === 'couvrir' || o.type === 'aller') ? o.to : lead.pos;
    if (distance(u.pos, rally) > radius && !tooFar(b, u, rally) && joinAt(b, u, rally, radius, spots)) return true;
    volley(s);
    return true;
  }
  const ready = within(group, u.pos, radius * 1.5) >= group.length * PACK_SHARE;
  if (ready || typeof u.ai.memo.attendA !== 'number') u.ai.memo.attendA = b.now + AI.patrolPause[1];
  const go = ready || b.now >= num(u, 'attendA');
  if (go && beat(b) === 0 && near > who.range && !tooFar(b, u, u.pos)) advance(b, u, focus, spots);
  else volley(s);
  return true;
};

/** Le Contremaître : siffle, laisse passer ses hommes devant, et charge quand il n'en reste plus. */
export const foreman: Tactic = (s) => {
  const { b, u, target, focus, near, spots } = s;
  if (reload(b, u, target, spots)) return true;
  const men = fightingAllies(b, u);
  if (!men.length) {
    if (b.now < num(u, 'siffletA') && alliesOf(b, u).some((o) => o.ai.mode !== 'fuite')) { volley(s); return true; }
    // Dernier debout : il ne se cache plus.
    if (target) act(b, u, { type: 'tirer', targetId: target.id });
    else if (goTo(b, u, focus, true)) return false;
    return true;
  }
  if (whistling(b, u)) {
    const spot = covered(b, u, focus) ? null : pickCover(b, u, u.pos, spots);
    if (!spot || !act(b, u, { type: 'couvrir', to: spot })) volley(s);
    return true;
  }
  const centre = men.reduce((c, o) => ({ x: c.x + o.pos.x / men.length, z: c.z + o.pos.z / men.length }), { x: 0, z: 0 });
  const behind = toward(beside(u.pos, centre.x, centre.z), focus, -GUARD_RADIUS);
  const radius = GANGS[u.gang!].groupRadius;
  if (near > profile(u).range && distance(u.pos, behind) > radius && !tooFar(b, u, behind) && joinAt(b, u, behind, radius, spots)) return true;
  volley(s);
  return true;
};

// ---------------------------------------------------------------------------
// La Famille
// ---------------------------------------------------------------------------

/** Ennemi vu à l'instant le plus proche. */
function pressure({ b, u, threats, near, target }: Situation): number {
  let d = target ? near : Infinity;
  for (const t of threats) if (b.now - t.at <= AI.patrolPause[0]) d = Math.min(d, distance(t.pos, u.pos));
  return d;
}
/** Recule d'un abri, sans tourner le dos plus longtemps qu'il ne faut. */
function withdraw(b: Brain, u: AiUnit, focus: Vec2, spots: Vec2[], step = AI.coverSearchRadius): boolean {
  if (b.now < num(u, 'retraitA')) return false;
  const now = distance(u.pos, focus);
  const { area } = b.ctx.map.streets[u.ai.streetId];
  const spot = pickCover(b, u, toward(u.pos, focus, -step), spots, {
    sight: focus, accept: (p) => distance(p, focus) > now + 2 && inRect(p, area) && !tooFar(b, u, p),
  });
  u.ai.memo.retraitA = b.now + (spot ? AI.patrolPause[1] : AI.patrolPause[0]);
  if (!spot || !act(b, u, { type: 'couvrir', to: spot })) return false;
  bark(b, u, 'couverture');
  setTask(u, 'repli');
  return true;
}
const CLOSE = AI.sightRange / 2;

/** Soldat : tient sa place de loin ; si l'équipe s'approche, une moitié recule pendant que l'autre tire. */
export const family: Tactic = (s) => {
  const { b, u, focus, spots } = s;
  const turn = beat(b) === u.id % 2 || !fightingAllies(b, u).length;
  return turn && !pinned(u) && pressure(s) < CLOSE && withdraw(b, u, focus, spots);
};

/** Tireur : un abri lointain avec vue, et il n'en bouge que si on l'approche. */
export const marksman: Tactic = (s) => {
  const { b, u, target, focus, spots, threats } = s;
  const { range } = profile(u);
  if (pressure(s) < CLOSE && withdraw(b, u, focus, spots, AI.coverSearchRadius * 1.5)) return true;
  if (reload(b, u, target, spots)) return true;
  const prey = easiest(b, u, threats);
  if (!prey && b.now >= num(u, 'decideA')) {
    u.ai.memo.decideA = b.now + AI.patrolPause[1];
    if (!covered(b, u, focus) || !sees(b, u, focus)) {
      const spot = pickCover(b, u, u.pos, spots, {
        sight: focus, accept: (p) => { const d = distance(p, focus); return d >= CLOSE && d <= range && !tooFar(b, u, p) && sees(b, { ...u, pos: p }, focus); },
      });
      if (spot && distance(spot, u.pos) > 0.5 && act(b, u, { type: 'couvrir', to: spot })) {
        setTask(u, 'repli');
        return true;
      }
    }
  }
  shootFrom(b, u, prey);
  return true;
};

/** Garde du corps : entre son chef et le danger. Sans chef, un soldat comme un autre. */
export const bodyguard: Tactic = (s) => {
  const { b, u, target, focus, spots, threats } = s;
  const boss = bossOf(b, u);
  if (!boss) return family(s);
  const guards = coordinates(u.gang) ? guardsOf(b, boss) : [u, ...alliesOf(b, u).filter((o) => o.enemy === 'garde_corps')].sort((p, q) => p.id - q.id);
  const fan = (guards.indexOf(u) - (guards.length - 1) / 2) * (Math.PI / 4);
  const o = boss.order;
  const at = o && (o.type === 'couvrir' || (o.type === 'aller' && coordinates(u.gang))) ? o.to : boss.pos;
  // Au Cercle, le chef reste derrière : aucun garde plus loin du joueur que lui.
  const eye = coordinates(u.gang) ? eyeOf(b)?.pos ?? focus : null, ahead = eye ? distance(at, eye) - 1 : Infinity;
  const late = eye !== null && distance(u.pos, eye) > ahead && b.now >= num(u, 'devantA');
  if (distance(u.pos, at) > GUARD_RADIUS || late) {
    if (eye) u.ai.memo.devantA = b.now + AI.patrolPause[0];
    const spot = pickCover(b, u, at, spots, { sight: focus, accept: (p) => distance(p, at) <= GUARD_RADIUS && (!eye || distance(p, eye) < ahead) });
    if (spot && act(b, u, { type: 'couvrir', to: spot })) return true;
    if (act(b, u, { type: 'aller', to: toward(at, eye ?? focus, GUARD_RADIUS / 2, fan), run: true })) return true;
  }
  if (!reload(b, u, target, spots)) shootFrom(b, u, easiest(b, u, threats));
  return true;
};

/** Le Parrain : recule d'abri en abri, et disparaît une fois dans sa fumée. */
export const godfather: Tactic = (s) => {
  const { b, u, target, focus, near, spots, threats } = s;
  const { memo } = u.ai;
  if (u.hp <= u.stats.maxHp * (GANGS[u.gang!].bossSmokeAt ?? 0) && u.accessory === 'fumigene' && u.accessoryUses > 0 && memo.fume !== true) {
    if (u.order?.type === 'lancer') return true;
    if (typeof memo.fumeA !== 'number') {
      const reach = Math.min(near / 2, GEAR.accessories.fumigene.throwRange / 2);
      if (act(b, u, { type: 'lancer', at: toward(u.pos, focus, reach) })) {
        memo.fumeA = b.now;
        return true;
      }
    }
    // Lancée, ou refusée : dans les deux cas il part maintenant, et loin.
    memo.fume = true;
    memo.retraitA = 0;
    if (withdraw(b, u, focus, spots, AI.coverSearchRadius * 2)) return true;
  }
  const exposed = threats.some((t) => b.now - t.at <= AI.thinkInterval * 2 && !covered(b, u, t.pos) && sees(b, u, t.pos));
  if ((exposed || pressure(s) < profile(u).range * 0.6) && withdraw(b, u, focus, spots)) return true;
  if (reload(b, u, target, spots)) return true;
  if (exposed && b.now >= num(u, 'decideA')) {
    memo.decideA = b.now + AI.patrolPause[0];
    const spot = pickCover(b, u, u.pos, spots, { accept: (p) => distance(p, focus) >= near - 2 && !tooFar(b, u, p) });
    if (spot && distance(spot, u.pos) > 0.5 && act(b, u, { type: 'couvrir', to: spot })) {
      setTask(u, 'repli');
      return true;
    }
  }
  shootFrom(b, u, easiest(b, u, threats));
  return true;
};

export function tacticOf(b: Brain, u: AiUnit): Tactic | undefined {
  // Le Doyen avance derrière ses gardes, les autres vont à tour de rôle.
  if (coordinates(u.gang)) return isDistrictChief(u) ? leader : isGuard(b, u) && !moves(b, u) ? bodyguard : coordinated;
  if (isForeman(u)) return foreman;
  if (isDistrictChief(u) && atLast(b, u)) return contact;
  if (isGodfather(u)) return godfather;
  if (recoils(u.gang)) return swarm;
  if (u.gang === 'dockers') return pack;
  if (u.gang !== 'famille') return undefined;
  return u.enemy === 'garde_corps' ? bodyguard : u.enemy === 'tireur' ? marksman : family;
}

// ---------------------------------------------------------------------------
// Unité d'intervention
// ---------------------------------------------------------------------------

/** Écart entre deux boucliers, recul des tireurs, longueur d'un bond, distance où la ligne s'arrête. */
const LINE_GAP = 1.4;
const SUPPORT_BACK = 2;
const LINE_STEP = 4;
const LINE_STOP = 8;
/** Temps pour que la fumée se déploie, et avant d'en relancer une. */
const SMOKE_DELAY = 2;
const SMOKE_AGAIN = 15;

const isRaider = (u: Unit) => u.enemy === 'intervention' || u.enemy === 'intervention_bouclier';
const usesSmoke = POLICE.levels.some((l) => l.smoke && (l.squad.intervention ?? 0) > 0);

/** Boucliers en ligne devant, tireurs deux mètres derrière, fumée avant d'avancer. Sans bouclier debout : comme les autres. */
export const raid: Tactic = (s) => {
  const { b, u, target, spots, near } = s;
  if (!isRaider(u)) return false;
  const squad = [u, ...fightingAllies(b, u)].filter((o) => isRaider(o) && o.vehicleId === null).sort((p, q) => p.id - q.id);
  const shields = squad.filter((o) => o.enemy === 'intervention_bouclier');
  if (!shields.length) return false;
  if (reload(b, u, target, spots)) return true;
  const lead = shields[0];
  const plan = lead.ai.memo;
  // Une seule cible pour toute la ligne : la plus proche de la tête.
  const goal = s.threats.map((t) => t.pos).sort((p, q) => distance(p, lead.pos) - distance(q, lead.pos))[0] ?? s.focus;
  if (typeof plan.ligneX !== 'number' || b.now - num(lead, 'ligneA') > AI.police.loseTrackAfter) {
    plan.ligneX = lead.pos.x;
    plan.ligneZ = lead.pos.z;
    plan.ligneA = b.now;
  }
  let anchor = beside(lead.pos, num(lead, 'ligneX'), num(lead, 'ligneZ'));
  const slot = (o: AiUnit): Vec2 => {
    const front = shields.includes(o);
    const row = front ? shields : squad.filter((p) => !shields.includes(p));
    const h = headingTo(anchor, goal);
    const side = (row.indexOf(o) - (row.length - 1) / 2) * LINE_GAP;
    const back = front ? 0 : SUPPORT_BACK;
    return beside(anchor, anchor.x - Math.sin(h) * back + Math.cos(h) * side, anchor.z - Math.cos(h) * back - Math.sin(h) * side);
  };

  if (u.order?.type === 'lancer') return true;
  const gap = distance(anchor, goal);
  const reach = GEAR.accessories.fumigene.throwRange;
  if (usesSmoke && u.accessory === 'fumigene' && u.accessoryUses > 0 && gap > LINE_STEP * 1.5 && near <= reach * 2
    && b.now - num(lead, 'fumeA', -Infinity) > SMOKE_AGAIN) {
    plan.fumeA = b.now;
    if (act(b, u, { type: 'lancer', at: toward(u.pos, goal, Math.min(near / 2, reach * 0.9)) })) return true;
    // Refusée : la ligne n'attend pas une fumée qui ne viendra pas.
    plan.fumeA = b.now - SMOKE_DELAY;
  }
  if (u === lead && gap > LINE_STOP && b.now - num(lead, 'fumeA', -Infinity) >= SMOKE_DELAY) {
    const formed = shields.every((o) => distance(o.pos, slot(o)) <= LINE_GAP);
    if (formed || b.now - num(lead, 'ligneA') > AI.patrolPause[1]) {
      anchor = stepAlong(b, anchor, goal, Math.min(LINE_STEP, gap - LINE_STOP / 2));
      plan.ligneX = anchor.x;
      plan.ligneZ = anchor.z;
      plan.ligneA = b.now;
    }
  }
  const post = slot(u);
  if (distance(u.pos, post) > LINE_GAP && act(b, u, { type: 'aller', to: post, run: distance(u.pos, post) > LINE_STEP * 2 })) return true;
  if (!shields.includes(u) && u.order?.type !== 'supprimer' && b.now >= num(u, 'decideA')) {
    u.ai.memo.decideA = b.now + AI.patrolPause[0];
    // Appui : un tireur arrose pendant que la ligne marche.
    if (sees(b, u, goal) && b.ctx.rng.chance(AI.suppressChance) && act(b, u, { type: 'supprimer', at: { ...goal } })) return true;
  }
  if (u.order?.type !== 'supprimer') act(b, u, { type: 'attendre' });
  return true;
};
/** Point à `length` mètres sur le chemin de `from` à `to`. */
function stepAlong(b: Brain, from: Vec2, to: Vec2, length: number): Vec2 {
  let prev = from;
  for (const p of findPath(b.ctx.state, b.ctx.map, from, to) ?? []) {
    const leg = distance(prev, p);
    if (leg >= length) return toward(prev, p, length);
    length -= leg;
    prev = p;
  }
  return prev;
}
