/**
 * Chefs de quartier (`EnemyData.boss`). Propriétaire : dev-ia. Aucun ne fuit, et chacun finit au contact.
 *
 * `leader` : le Doyen et les autres chefs du Cercle. Derrière leurs gardes, à portée de voix du joueur, ils avancent avec eux et donnent les ordres
 * (`coordination.ts`). Il ne leur reste que deux gardes : ils y vont eux-mêmes.
 * `contact` : tous les chefs quand plus personne ne les couvre, ou quand le joueur ne les a pas vus depuis longtemps.
 *
 * Notes d'un chef : `contact` (il y va, pour de bon), `vuA` (vu par l'équipe pour la dernière fois), `placeA`, `pousseA`, `escorte` (il a eu plus de deux gardes).
 */
import { ENEMIES, GANGS, GEAR } from '../../data';
import { distance, headingTo } from '../query';
import type { Unit, Vec2 } from '../types';
import { findPath } from '../world';
import { type AiUnit, type Brain, act, alliesOf, beside, covered, goTo, inTown, num, pickCover, sees, setPoint, setTask, tooFar } from './common';
import { coordinates, guardsOf } from './coordination';
import { advance, easiest, reload, shootFrom, type Situation, type Tactic } from './fight';
import { eyeOf, inView } from './eye';
import { everyMetre } from './habit';
import { alarm, pending } from './perception';

// Réglages de structure, sans clé dans `src/data`.
/** Sa place : ni sous le nez du joueur, ni hors de son écran. */
const STAND = { min: 12, max: 20, seat: 17 };
/** Un bond avec ses gardes, et le temps entre deux. Ils ne suivent pas : il part quand même au bout de `wait`. */
const STEP = { length: 8, pause: 1.5, wait: 4, near: 6 };
/** Plus loin que cela, il ne sert à rien : il court d'une traite, ses gardes autour de lui. */
const FAR = { from: 26, run: 20 };
/** Gardes restants à partir desquels il vient lui-même. */
const LAST_GUARDS = 2;
/** Assez près pour rester et tirer ; entre deux poussées, il tire pendant ce temps. */
const TOUCH = 7, VOLLEY = 2.5;
/** Personne ne l'a vu depuis ce temps alors que sa rue se joue : il vient. */
const UNSEEN = 60;

export const isDistrictChief = (u: Unit): boolean => u.faction === 'gang' && u.enemy !== null && ENEMIES[u.enemy].boss;
/** Au Cercle, pendant la prise de sa rue : lui, et ceux qui le gardent. */
export const comesIn = (b: Brain, u: AiUnit): boolean => inTown(b) && b.mission.kind === 'prise' && coordinates(u.gang) && b.mission.streetId === u.ai.streetId
  && (isDistrictChief(u) || typeof u.ai.memo.garde === 'number');
/** Il n'attend plus personne. */
export function atLast(b: Brain, u: AiUnit): boolean {
  if (u.ai.memo.contact === true) return true;
  const men = alliesOf(b, u).filter((o) => o.ai.mode !== 'fuite');
  const guards = men.filter((o) => o.enemy === 'garde_corps').length;
  // Entré avec deux gardes, les autres attendent une place : il ne lui en reste pas deux, il en a deux.
  if (guards > LAST_GUARDS) u.ai.memo.escorte = true;
  const left = !men.length || (coordinates(u.gang) && guards <= LAST_GUARDS && (u.ai.memo.escorte === true || men.length <= LAST_GUARDS));
  if (left) u.ai.memo.contact = true;
  return left;
}

/**
 * Un chef qui entre dans une prise en cours, ou qui s'y trouve, sait tout de suite de quel côté on se bat, et ses gardes avec lui : il n'attend pas chez lui
 * qu'on vienne le voir.
 */
function callChief(b: Brain, u: AiUnit, eye: Unit): void {
  // Au Cercle seulement : ailleurs, un chef seul en alerte chargerait sans les siens, et la rue tomberait avec lui.
  if (!coordinates(u.gang)) return;
  for (const o of [u, ...guardsOf(b, u)]) {
    if (o.ai.mode === 'combat' || o.ai.mode === 'fuite' || o.vehicleId !== null) continue;
    // Où est le joueur, pas de quoi tirer à travers un mur : il lui faut toujours le voir.
    o.ai.lastSeen = { unitId: eye.id, pos: { ...eye.pos }, at: b.now };
    o.ai.memo.pretA = null;
    alarm(b, o, 0);
    if (pending(o)) o.ai.memo.alerteA = b.now;
  }
}

/** À chaque pas, pendant une prise : un chef que personne ne trouve sort de son coin. */
export function stepChiefs(b: Brain): void {
  const { mission } = b;
  if (!inTown(b) || mission.kind !== 'prise') return;
  const eye = eyeOf(b);
  if (!eye) return;
  for (const u of b.units) {
    if (!isDistrictChief(u) || u.ai.streetId !== mission.streetId) continue;
    callChief(b, u, eye);
    if (u.visible || typeof u.ai.memo.vuA !== 'number' || u.ai.memo.vuDe !== mission.sortie!.actionStartedAt) {
      u.ai.memo.vuA = b.now;
      u.ai.memo.vuDe = mission.sortie!.actionStartedAt;
      continue;
    }
    if (b.now - num(u, 'vuA') < UNSEEN) continue;
    if (b.ctx.state.time.tick % 20) continue;
    u.ai.memo.contact = true;
    if (u.ai.mode === 'combat') continue;
    // Où il est, sans quoi l'alerte retombe aussitôt et l'arrête. Il n'en tire pas mieux : il lui faut toujours le voir.
    u.ai.lastSeen = { unitId: eye.id, pos: { ...eye.pos }, at: b.now };
    setPoint(u, 'bruit', eye.pos);
    alarm(b, u, 0);
  }
}

/** Au contact, de bond en bond, et il tire entre deux. Jamais un pas en arrière. */
export const contact: Tactic = ({ b, u, target, focus, near, spots, threats }) => {
  if (reload(b, u, target, spots)) return true;
  const prey = easiest(b, u, threats) ?? target;
  if (near <= TOUCH && !prey) return !goTo(b, u, focus, true);
  if (near > TOUCH && !tooFar(b, u, u.pos) && (!prey || b.now >= num(u, 'pousseA'))) {
    u.ai.memo.pousseA = b.now + VOLLEY + STEP.length / u.stats.speed;
    advance(b, u, focus, spots);
    return true;
  }
  shootFrom(b, u, prey);
  return true;
};

/** Il jette sa fumée devant lui, une fois : elle couvre l'avance des siens. */
function smoke({ b, u, focus, near }: Situation): boolean {
  if (u.order?.type === 'lancer') return true;
  if (u.accessory !== 'fumigene' || u.accessoryUses <= 0 || u.ai.memo.fume === true || u.hp > u.stats.maxHp * (GANGS[u.gang!].bossSmokeAt ?? 0)) return false;
  u.ai.memo.fume = true;
  const h = headingTo(u.pos, focus), r = Math.min(near / 2, GEAR.accessories.fumigene.throwRange / 2);
  return act(b, u, { type: 'lancer', at: beside(u.pos, u.pos.x + Math.sin(h) * r, u.pos.z + Math.cos(h) * r) });
}

export const leader: Tactic = (s) => {
  const { b, u, target, focus, spots, threats } = s;
  if (atLast(b, u)) return contact(s);
  if (smoke(s)) return true;
  if (reload(b, u, target, spots)) return true;
  const eye = eyeOf(b)?.pos ?? focus, away = distance(u.pos, eye);
  const bare = threats.some((t) => !covered(b, u, t.pos) && sees(b, u, t.pos));
  if ((away > STAND.max || away < STAND.min || bare || !inView(b, u.pos)) && b.now >= num(u, 'placeA') && place(s, eye, away)) return true;
  shootFrom(b, u, easiest(b, u, threats));
  return true;
};
/** Le bond suivant : vers le joueur s'il est loin, d'un pas en arrière s'il est trop près, sinon un meilleur abri à la même distance. */
function place({ b, u, focus, spots }: Situation, eye: Vec2, away: number): boolean {
  const { memo } = u.ai;
  const guards = guardsOf(b, u);
  const close = guards.filter((o) => distance(o.pos, u.pos) <= STEP.near).length * 2 >= guards.length;
  const rush = away > FAR.from, length = rush ? FAR.run : STEP.length;
  if (away > STAND.max && !rush && !close && b.now < num(u, 'placeA') + STEP.wait) return false;
  memo.placeA = b.now + STEP.pause;
  let at: Vec2 = u.pos;
  // À bonne distance mais derrière un mur : il se montre au premier endroit que l'équipe a sous les yeux.
  const seen = (p: Vec2) => inView(b, p), hidden = away <= STAND.max && away >= STAND.min && !seen(u.pos);
  if (away > STAND.max || hidden) {
    const path = findPath(b.ctx.state, b.ctx.map, u.pos, eye);
    if (!path) return false;
    const route = everyMetre([u.pos, ...path]);
    if (hidden) at = route.find((p) => seen(p) && distance(p, eye) >= STAND.min) ?? at;
    else at = route.slice(0, length + 1).find((p) => distance(p, eye) <= STAND.seat) ?? route[Math.min(length, route.length - 1)];
  } else if (away < STAND.min) {
    const h = headingTo(eye, u.pos);
    at = beside(u.pos, eye.x + Math.sin(h) * STAND.seat, eye.z + Math.cos(h) * STAND.seat);
  }
  const fits = (p: Vec2) => {
    const d = distance(p, eye);
    return !tooFar(b, u, p) && d >= STAND.min && (away > STAND.max ? d < away - 1 : d <= STAND.max);
  };
  const spot = pickCover(b, u, at, spots, { sight: eye, accept: (p) => fits(p) && seen(p) })
    ?? (hidden ? null : pickCover(b, u, at, spots, { sight: focus, accept: fits }));
  setTask(u, 'bond');
  if (spot && distance(spot, u.pos) > 0.5 && act(b, u, { type: 'couvrir', to: spot })) return true;
  // À découvert, seulement s'il est vraiment loin.
  if ((away > STAND.max + 2 || (hidden && distance(at, u.pos) > 0.5)) && act(b, u, { type: 'aller', to: at, run: true })) return true;
  setTask(u, null);
  return false;
}
