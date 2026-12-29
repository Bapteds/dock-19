/**
 * Habitude `coordonne` du Cercle (`GangData.habit`). Propriétaire : dev-ia. Aucun effet, aucun tirage, pour un gang qui ne la porte pas.
 *
 * Peu nombreux, ils bougent à tour de rôle : une paire se déplace pendant que les autres tiennent et tirent, puis on échange. Jamais tous à la fois.
 * Un temps par mission (`coord_ph`), le même pour tous :
 *   garde    -> chacun tient son abri, personne ne contourne de lui-même ;
 *   annonce  -> un mot, et la paire s'accroupit sans tirer : c'est le moment de la voir et de se tourner ;
 *   bouge    -> la paire court sur le côté. Pas de côté praticable, dans une rue étroite ou courbe : elle avance d'un bond vers l'équipe ;
 *   desordre -> un de la paire est tombé, cloué, ou nez à nez avec l'équipe : tous se terrent quelques secondes.
 * Le Doyen reste derrière ses gardes et donne le rythme. S'il tombe, c'est fini jusqu'au bout de la prise : chacun se bat pour soi.
 *
 * Notes de la mission : `coord_de` (la prise), `coord_ph`, `coord_a` (fin du temps en cours), `coord_qui` (la paire), `coord_x`, `coord_z` (l'ennemi visé),
 * `coord_vers_x`, `coord_vers_z` (où elle va, absents pour un bond), `coord_chef`, `coord_fini_<rue>`. D'un homme : `coordA`, son dernier tour.
 */
import { AI, COMBAT, ENEMIES, GANGS } from '../../data';
import { distance, headingTo, inRect, isActive, toCell } from '../query';
import type { StreetId, Vec2 } from '../types';
import { coverAgainst, isWalkable, lineOfSight } from '../world';
import {
  type AiUnit, type Brain, act, alliesOf, bark, beside, contested, covered, dig, find, inFire, inTown, knownThreats, num, outOfAmmo, pathCost, pickCover,
  profile, sees, setPoint, setTask, tooFar, travelling, visibleTarget,
} from './common';
import { advance, easiest, pinned, reload, shootFrom, type Situation, type Tactic } from './fight';

// Réglages de structure, sans clé dans `src/data`.
/** Deux bougent. À trois ou deux, un seul : il en reste toujours autant pour tenir. */
const PAIR = 2;
/** Gardes autour du chef : ils ne quittent pas leur place. */
export const GUARDS = 4;
/** Entre deux tours, en secondes : sous les ordres du chef, ou sans lui. */
const REST = { led: 2.5, alone: 3.5 };
/** Un seul est prêt depuis ce temps : il part seul plutôt que d'attendre encore. */
const PATIENCE = 3;
/** Du mot au départ. Assez pour lever la tête et les trouver. */
const WARN = 1.4;
/** Un déplacement dure au plus ce temps. */
const MOVE_MAX = 11;
/** Coupés dans leur mouvement, ou privés de chef : personne ne bouge pendant ce temps. */
const DISARRAY = 6;
/** Un ennemi en vue à cette distance de la paire l'arrête. Son chemin et son but passent au large. */
const CUT = 5, WIDE = 7;
/** Lancés, ils courent sous le feu : il en faut plus pour les clouer qu'un homme à l'abri. Part du seuil de panique. */
const NAILED = 0.85;
/** Le côté : angles depuis l'axe de tir et distances de l'ennemi. */
const TURNS = [Math.PI / 2, Math.PI / 3, (Math.PI * 3) / 4];
const REACH = [9, 11, 13];
/** Trajet trop long, ou vu presque de bout en bout : ce n'est pas un contournement. Un peu vu, si : les autres tirent, et l'équipe peut les couper. */
const ROUTE = { max: 42, seen: 0.85, tries: 8 };
/** Les deux restent ensemble. */
const TOGETHER = 4;
/** Plus près que cela, plus de bond : on tient. */
const NEAR = 10;

type Phase = 'garde' | 'annonce' | 'bouge' | 'desordre';

export const coordinates = (gang: AiUnit['gang']): boolean => gang !== null && GANGS[gang].habit === 'coordonne';
/** Il se bat pour sa rue avec les siens : ses déplacements se décident ici. */
export const inStep = (b: Brain, u: AiUnit): boolean => coordinates(u.gang) && inTown(b) && b.mission.streetId === u.ai.streetId && contested(b, u.ai.streetId);
const lost = (b: Brain, streetId: StreetId): boolean => b.mission.memo[`coord_fini_${streetId}`] === true;
/** Vrai tant que le groupe se coordonne encore. */
export const drilled = (b: Brain, u: AiUnit): boolean => inStep(b, u) && !lost(b, u.ai.streetId);
const isChief = (u: AiUnit): boolean => u.enemy !== null && ENEMIES[u.enemy].boss;
/** Les gardes d'un chef du Cercle, toujours les mêmes tant qu'ils tiennent. */
export function guardsOf(b: Brain, chief: AiUnit): AiUnit[] {
  return alliesOf(b, chief).filter((o) => o.enemy === 'garde_corps' && o.ai.mode !== 'fuite').sort((p, q) => p.id - q.id).slice(0, GUARDS);
}
const chiefOf = (b: Brain, u: AiUnit): AiUnit | null => alliesOf(b, u).find((o) => isChief(o) && o.ai.mode !== 'fuite') ?? null;
export function isGuard(b: Brain, u: AiUnit): boolean {
  const chief = u.enemy === 'garde_corps' ? chiefOf(b, u) : null;
  return chief !== null && guardsOf(b, chief).includes(u);
}

const phaseOf = (b: Brain): Phase => (b.mission.memo.coord_ph as Phase | undefined) ?? 'garde';
const pairIds = (b: Brain): number[] => String(b.mission.memo.coord_qui ?? '').split(',').filter((s) => s !== '').map(Number);
const moves = (b: Brain, u: AiUnit): boolean => pairIds(b).includes(u.id);

function enter(b: Brain, phase: Phase, seconds: number): void {
  Object.assign(b.mission.memo, { coord_ph: phase, coord_a: b.now + seconds });
}
function clear(b: Brain): void {
  for (const key of Object.keys(b.mission.memo)) if (key.startsWith('coord_') && !key.startsWith('coord_fini_')) delete b.mission.memo[key];
}

/** À chaque pas, après le moral et avant les réflexions. */
export function stepCoordination(b: Brain): void {
  const { mission } = b;
  const { memo, streetId } = mission;
  if (!inTown(b)) return;
  const men = b.units.filter((u) => u.faction === 'gang' && inStep(b, u) && u.vehicleId === null && u.ai.memo.renfort === undefined);
  if (!men.length) {
    if (memo.coord_de !== undefined) clear(b);
    return;
  }
  const start = mission.sortie!.actionStartedAt ?? 0;
  if (memo.coord_de !== start) {
    // Les mêmes hommes face à une équipe revenue : un chef tombé ne se relève pas pour autant.
    if (!mission.sortie!.fronts[streetId].deployed) delete memo[`coord_fini_${streetId}`];
    clear(b);
    memo.coord_de = start;
    enter(b, 'garde', REST.alone);
  }
  if (lost(b, streetId)) {
    if (phaseOf(b) === 'desordre' && b.now >= Number(memo.coord_a)) enter(b, 'garde', 0);
    return;
  }
  const chief = men.find(isChief) ?? null;
  if (chief) memo.coord_chef = chief.id;
  else if (typeof memo.coord_chef === 'number' && !b.active.some((u) => u.id === memo.coord_chef)) {
    memo[`coord_fini_${streetId}`] = true;
    scatter(b, men);
    return;
  }

  const phase = phaseOf(b);
  const pair = pairIds(b).map((id) => find(b, id)).filter((u): u is AiUnit => u !== null && u.ai !== null);
  if ((phase === 'annonce' || phase === 'bouge') && isCut(b, pair)) {
    scatter(b, men);
    return;
  }
  if (phase === 'bouge' && pair.every((u) => !u.ai.memo.tache && !travelling(u))) {
    // En place. À l'autre paire, après un temps.
    swap(b, pair, chief);
    return;
  }
  // Au repos, un essai toutes les demi-secondes.
  if (b.now < Number(memo.coord_a) || (phase === 'garde' && b.ctx.state.time.tick % 10)) return;
  if (phase === 'annonce') depart(b, pair);
  else if (phase === 'bouge') swap(b, pair, chief);
  else if (phase === 'desordre') enter(b, 'garde', 0);
  else announce(b, men.filter((u) => u.ai.mode === 'combat' && !isChief(u) && !(chief && isGuard(b, u))));
}
const rest = (chief: AiUnit | null): number => (chief ? REST.led : REST.alone);
function swap(b: Brain, pair: AiUnit[], chief: AiUnit | null): void {
  for (const u of pair) u.ai.memo.coordA = b.now;
  delete b.mission.memo.coord_qui;
  enter(b, 'garde', rest(chief));
}
/** Un des deux est tombé, les deux sont cloués, ou l'équipe leur barre le passage. */
function isCut(b: Brain, pair: AiUnit[]): boolean {
  if (pair.length < pairIds(b).length || pair.some((u) => !isActive(u) || u.ai.mode === 'fuite')) return true;
  if (pair.every((u) => u.stress >= COMBAT.stress.panicThreshold * NAILED)) return true;
  return phaseOf(b) === 'bouge' && pair.some((u) => {
    const foe = visibleTarget(b, u);
    return foe !== null && distance(foe.pos, u.pos) <= CUT && u.ai.memo.tache === 'flanc';
  });
}
function scatter(b: Brain, men: AiUnit[]): void {
  const crier = men.find((u) => moves(b, u)) ?? men[0];
  for (const u of men) {
    if (moves(b, u)) u.ai.memo.coordA = b.now;
    setTask(u, null);
    setPoint(u, 'suite', null);
    u.ai.memo.trajet = null;
    u.ai.nextThinkTick = b.ctx.state.time.tick;
  }
  delete b.mission.memo.coord_qui;
  crier.ai.memo.barkA = null;
  bark(b, crier, 'desordre');
  enter(b, 'desordre', DISARRAY);
}

// --- Choisir ---------------------------------------------------------------------------------

/** Désigne la paire et son chemin, et le dit. Sans effet si personne ne peut bouger pour l'instant. */
function announce(b: Brain, men: AiUnit[]): void {
  const most = men.length >= 2 * PAIR ? PAIR : men.length >= 2 ? 1 : 0;
  const heavy = (u: AiUnit) => Number(u.enemy === 'tireur' || u.enemy === 'mitrailleur');
  const able = men.filter((u) => !pinned(u) && !outOfAmmo(u) && u.action !== 'recharge' && !u.ai.memo.tache)
    .sort((p, q) => num(p, 'coordA') - num(q, 'coordA') || heavy(p) - heavy(q) || p.id - q.id);
  const count = b.now - Number(b.mission.memo.coord_a) >= PATIENCE ? Math.min(most, able.length) : most;
  if (!count || able.length < count) return;
  const pair = able.slice(0, count), lead = pair[0], stay = men.filter((u) => !pair.includes(u));
  const threats = knownThreats(b, lead);
  const mid = stay.reduce((c, u) => ({ x: c.x + u.pos.x / stay.length, z: c.z + u.pos.z / stay.length }), { x: 0, z: 0 });
  const focus = threats.map((t) => t.pos).sort((p, q) => distance(p, mid) - distance(q, mid))[0];
  if (!focus) return;
  // On ne contourne que si quelqu'un garde l'ennemi en vue pendant ce temps.
  const to = stay.some((u) => sees(b, u, focus)) ? sideOf(b, lead, focus, mid, threats.map((t) => t.pos)) : null;
  // Un bond n'a de sens que loin de tous : de près, chacun s'arrêterait aussitôt pour tirer.
  if (!to && (tooFar(b, lead, lead.pos) || pair.some((u) => threats.some((t) => distance(t.pos, u.pos) <= NEAR)))) return;
  Object.assign(b.mission.memo, { coord_qui: pair.map((u) => u.id).join(), coord_x: focus.x, coord_z: focus.z });
  if (to) Object.assign(b.mission.memo, { coord_vers_x: to.x, coord_vers_z: to.z });
  else for (const key of ['coord_vers_x', 'coord_vers_z']) delete b.mission.memo[key];
  for (const u of men) u.ai.nextThinkTick = b.ctx.state.time.tick;
  // Le côté, c'est celui qui part qui le dit ; le bond, c'est celui qui couvre.
  const crier = to ? lead : stay[0];
  crier.ai.memo.barkA = null;
  bark(b, crier, to ? 'contourne' : 'bond');
  enter(b, 'annonce', WARN);
}

/** Un endroit d'où l'ennemi est à découvert, par un chemin court, peu vu, et qui ne passe pas à côté de l'équipe. null : pas de côté ici. */
function sideOf(b: Brain, u: AiUnit, focus: Vec2, mid: Vec2, spots: Vec2[]): Vec2 | null {
  const { state, map } = b.ctx;
  const front = headingTo(focus, mid);
  const clear = (p: Vec2) => spots.every((s) => distance(s, p) >= WIDE);
  let best: Vec2 | null = null;
  let bestCost = Infinity;
  let tries = 0;
  for (const turn of TURNS) {
    // Le côté où il se trouve déjà d'abord.
    const near = [1, -1].map((side) => front + side * turn).sort((p, q) => gap(u, focus, p) - gap(u, focus, q));
    for (const h of near) for (const r of REACH) {
      const p = beside(focus, focus.x + Math.sin(h) * r, focus.z + Math.cos(h) * r);
      if (tries >= ROUTE.tries || !inRect(p, b.mission.area) || !isWalkable(state, map, toCell(p)) || inFire(b, p) || !clear(p) || tooFar(b, u, p)) continue;
      if (distance(p, u.pos) < TOGETHER || coverAgainst(state, map, focus, p) !== 'aucune' || !lineOfSight(state, map, p, focus)) continue;
      tries++;
      const route = pathCost(b, u.pos, p, focus);
      if (!route || route.exposed > ROUTE.seen || route.cost / (1 + route.exposed) > ROUTE.max) continue;
      // Un mètre à découvert en vaut trois à l'abri.
      const cost = (route.cost * (1 + 2 * route.exposed)) / (1 + route.exposed);
      if (cost >= bestCost) continue;
      best = p;
      bestCost = cost;
    }
  }
  return best;
}
const gap = (u: AiUnit, focus: Vec2, h: number): number => distance(u.pos, { x: focus.x + Math.sin(h) * REACH[0], z: focus.z + Math.cos(h) * REACH[0] });

/** Ils partent au même instant, au même endroit. */
function depart(b: Brain, pair: AiUnit[]): void {
  const { memo } = b.mission;
  const focus = focusOf(b);
  const to = typeof memo.coord_vers_x === 'number' ? { x: memo.coord_vers_x, z: Number(memo.coord_vers_z) } : null;
  enter(b, 'bouge', MOVE_MAX);
  for (const u of pair) {
    u.ai.memo.trajet = null;
    if (!to) {
      advance(b, u, focus, [focus]);
      continue;
    }
    // La seconde moitié, trouver un abri là-bas, est celle d'un contournement ordinaire (`fight`).
    if (!act(b, u, { type: 'aller', to: { ...to }, run: true })) continue;
    setPoint(u, 'suite', to);
    setTask(u, 'flanc');
  }
}
const focusOf = (b: Brain): Vec2 => ({ x: Number(b.mission.memo.coord_x), z: Number(b.mission.memo.coord_z) });

// --- Sa conduite ------------------------------------------------------------------------------

export const coordinated: Tactic = (s) => {
  const { b, u, target, focus, spots, threats } = s;
  if (!drilled(b, u) && phaseOf(b) !== 'desordre') return false;
  if (!inStep(b, u)) return false;
  const phase = phaseOf(b);
  if (phase === 'garde') return false;
  if (phase === 'desordre') {
    // Chacun pour soi : l'abri le plus proche, et on n'y tire que pour se défendre.
    if (!covered(b, u, focus) && u.order?.type !== 'couvrir') {
      const spot = pickCover(b, u, u.pos, spots);
      if (spot && act(b, u, { type: 'couvrir', to: spot })) return true;
    }
    if (u.order?.type !== 'couvrir') dig(b, u);
    return true;
  }
  if (moves(b, u)) {
    if (phase === 'annonce') dig(b, u);
    else if (!reload(b, u, target, spots)) shootFrom(b, u, easiest(b, u, threats));
    return true;
  }
  if (!reload(b, u, target, spots)) keepBusy(s);
  return true;
};
/** Ceux qui tiennent : ils tirent sur qui se découvre, sinon ils arrosent pour qu'on ne lève pas la tête. */
function keepBusy({ b, u, threats }: Situation): void {
  const prey = easiest(b, u, threats);
  if (prey && coverAgainst(b.ctx.state, b.ctx.map, prey.pos, u.pos) === 'aucune') {
    act(b, u, { type: 'tirer', targetId: prey.id });
    return;
  }
  if (u.order?.type === 'supprimer') return;
  // L'ennemi visé d'abord ; caché pour lui, un autre fait l'affaire.
  const at = [focusOf(b), ...threats.map((t) => t.pos)].find((p) => distance(u.pos, p) <= profile(u).range + COMBAT.suppress.radius && sees(b, u, p));
  if (threats.length && at && act(b, u, { type: 'supprimer', at: { ...at } })) return;
  shootFrom(b, u, prey);
}
