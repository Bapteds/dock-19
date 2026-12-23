/**
 * Déroulé simplifié d'une mission. Tout vient de la graine tirée au départ : l'alerte sait déjà ce qui arrivera, et passer
 * à côté de l'équipe sans rien y faire ne change rien. Aucune écriture ici, sauf `rebase`.
 *
 * Notes (`RemoteMission.memo`) : `graine` ; `chance` courante, celle affichée tant que rien n'a été joué sous les yeux du
 * joueur ; `t0`, `p0`, `opp0`, `vie_<i>` : point de départ des courbes ; `fige` : une scène a été jouée, plus personne ne
 * tombe tout seul ; `mort_<i>` ; `sauve_<i>` : relevé sur place après une victoire ; `feu` : la scène se joue pour de vrai ; `vu` : elle s'est jouée au moins une fois.
 */
import { MEN, REMOTE } from '../../../data';
import { clamp } from '../../query';
import { createRng, nextRandom, seedRng } from '../../rng';
import type { EntityId, RemoteMission, Rng } from '../../types';

// Réglages techniques : quand un homme tombe, en part de la durée où ça peut arriver.
const FALL: readonly [number, number] = [0.15, 0.85];

/** Un tirage par usage, toujours le même pour cette mission. */
const SALT = { issue: 1, ordre: 2, argent: 3, butin: 4, scene: 5, usure: 100, chute: 200 } as const;
const seedFor = (r: RemoteMission, salt: number): number => (Number(r.memo.graine) ^ Math.imul(salt, 0x9e3779b1)) | 0;
const roll = (r: RemoteMission, salt: number): number => nextRandom(seedRng(seedFor(r, salt)));
export function rngOf(r: RemoteMission, use: keyof typeof SALT): Rng {
  const state = seedRng(seedFor(r, SALT[use]));
  return createRng(() => state);
}
const num = (r: RemoteMission, key: string): number => Number(r.memo[key] ?? 0);

export interface Fall { index: number; at: number; dead: boolean }
export interface Plan { won: boolean; falls: Fall[] }

/**
 * Un seul nombre décide de tout : sous la chance affichée, c'est réussi ; tout en haut, des hommes tombent, et encore plus
 * haut il y a des morts. Chaque risque affiché est donc exactement celui qui est joué.
 */
export function planOf(r: RemoteMission): Plan {
  const u = roll(r, SALT.issue), won = u < num(r, 'chance');
  if (r.memo.fige === true) return { won, falls: [] };
  const { injury, death } = r.forecast, count = r.manIds.length;
  const hit = (risk: number, max: number) => {
    let n = 0;
    while (n < max && u >= 1 - risk ** (n + 1)) n++;
    return n;
  };
  // Une mission réussie a au moins un homme debout.
  const down = hit(injury, won ? count - 1 : count), dead = hit(death, down);
  const from = won ? 0 : failFrom(r);
  const order = rngOf(r, 'ordre').shuffle(r.manIds.map((_, i) => i));
  const falls = order.slice(0, down).map((index, n) => {
    const share = FALL[0] + (FALL[1] - FALL[0]) * roll(r, SALT.chute + index);
    return { index, at: from + (1 - from) * share, dead: n < dead };
  });
  return { won, falls };
}
/** Avancement où l'alerte part : avant, un échec ne se voit pas. */
function failFrom(r: RemoteMission): number {
  return clamp(1 - REMOTE.alertTime / Math.max(1, r.phaseEndsAt - num(r, 't0')), 0, 1);
}

export interface Moment { progress: number; opposition: number; health: number[]; dead: number[] }
/** Où ils en sont à `now` si personne ne s'en mêle. `plan` : à passer si on l'a déjà. */
export function momentOf(r: RemoteMission, now: number, plan = planOf(r)): Moment {
  const t0 = num(r, 't0'), t = r.phaseEndsAt > t0 ? clamp((now - t0) / (r.phaseEndsAt - t0), 0, 1) : 1;
  const fallen = plan.falls.filter((f) => f.at <= t);
  const wear = r.memo.fige === true ? 0 : r.forecast.injury * t;
  return {
    progress: num(r, 'p0') + (1 - num(r, 'p0')) * t,
    opposition: num(r, 'opp0') * (1 - t * (plan.won ? 1 : num(r, 'chance'))),
    health: r.manIds.map((_, i) => (fallen.some((f) => f.index === i) ? 0 : num(r, `vie_${i}`) * (1 - wear * roll(r, SALT.usure + i)))),
    dead: fallen.filter((f) => f.dead).map((f) => f.index),
  };
}

/** L'action commence : les courbes partent de là. */
export function begin(r: RemoteMission, now: number): void {
  Object.assign(r.memo, { t0: now, p0: 0, opp0: 1 });
  r.health.forEach((h, i) => { r.memo[`vie_${i}`] = h; });
}

/**
 * Le joueur s'en va après avoir vu se battre l'équipe : on repart de ce qu'il a vu. La chance suit le rapport de forces, et
 * le tirage reste celui du départ : si rien n'a bougé, l'issue est la même.
 */
export function rebase(r: RemoteMission, now: number): void {
  const plan = planOf(r), before = momentOf(r, now, plan);
  const sum = (list: readonly number[]) => list.reduce((a, b) => a + b, 0);
  const chance = num(r, 'chance');
  const strength = sum(r.health) / Math.max(Number.EPSILON, sum(before.health.map((h, i) => h || num(r, `vie_${i}`))));
  const odds = (chance / (1 - chance)) * strength * (before.opposition / Math.max(Number.EPSILON, r.opposition));
  Object.assign(r.memo, { chance: odds / (1 + odds), t0: now, p0: r.progress, opp0: r.opposition, fige: true });
  r.health.forEach((h, i) => { r.memo[`vie_${i}`] = h; });
}

export function moneyOf(r: RemoteMission): number {
  return rngOf(r, 'argent').int(...r.forecast.money);
}

export interface TeamFate { manId: EntityId; fate: 'mort' | 'blesse_grave' | 'blesse' | 'indemne' }
/** Ce qu'est devenu chacun. Même lecture que `economy/teams.ts`. */
export function teamFates(r: RemoteMission): TeamFate[] {
  return r.manIds.map((manId, i) => ({
    manId,
    fate: r.memo[`mort_${i}`] === true ? 'mort' : r.health[i] <= 0 ? (r.memo[`sauve_${i}`] === true ? 'blesse' : 'blesse_grave') : r.health[i] < MEN.injury.hpFractionLegere ? 'blesse' : 'indemne',
  }));
}
