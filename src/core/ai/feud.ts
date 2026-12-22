/**
 * Bagarres sans le joueur, écrites par `city` : règlement de comptes, descente, guerre des gangs, agressions.
 * Relu dans l'état à chaque pas : une partie rechargée en plein milieu continue pareil.
 */
import { AI } from '../../data';
import { distance, isActive } from '../query';
import type { EntityId, SimContext, Unit, Vec2 } from '../types';
import { type AiUnit, type Brain, contested, find, num, tune } from './common';
import { startFlee } from './flee';

export interface Feud {
  /** Son camp et celui d'en face. */
  mine: readonly EntityId[];
  theirs: readonly EntityId[];
  /** Son camp vient au contact, l'autre l'attend. */
  attacks: boolean;
  /** Il s'en prend à un civil : il chasse qui s'approche. */
  bully: boolean;
  /** Avant cet instant, on se toise et personne ne tire. */
  truceUntil: number;
}
/** Le face-à-face laisse à l'équipe le temps d'arriver, ou de s'éloigner. Réglage de structure. */
const STANDOFF = 20;

const ids = (text: unknown): EntityId[] => (typeof text === 'string' && text ? text.split(',').map(Number) : []);

/** `byId` : pour reconnaître une victime civile. */
export function readFeuds(ctx: SimContext, byId: ReadonlyMap<EntityId, Unit>): ReadonlyMap<EntityId, Feud> {
  const feuds = new Map<EntityId, Feud>();
  const { city, mission } = ctx.state;
  if (!mission?.sortie) return feuds;
  const add = (mine: EntityId[], theirs: EntityId[], attacks: boolean, bully = false, truceUntil = 0) => {
    for (const id of mine) feuds.set(id, { mine, theirs, attacks, bully, truceUntil });
  };
  for (const e of city.events) {
    if (e.memo.fini === true || typeof e.memo.camp !== 'number' || e.memo.camp >= e.unitIds.length) continue;
    const first = e.unitIds.slice(0, e.memo.camp);
    const second = e.unitIds.slice(e.memo.camp);
    if (e.kind === 'reglement' || e.kind === 'descente') {
      const truce = e.kind === 'reglement' ? e.startedAt + STANDOFF : 0;
      add(first, second, e.kind === 'descente', false, truce);
      add(second, first, false, false, truce);
    } else if (byId.get(second[0])?.faction !== 'civil') add(second, first, false, true);
  }
  if (city.clash?.live) {
    const attackers = ids(city.memo.clash_att);
    const defenders = ids(city.memo.clash_def);
    add(attackers, defenders, true);
    add(defenders, attackers, false);
  }
  return feuds;
}

/** L'équipe s'en est prise à lui ou aux siens il y a peu. */
export function provoked(b: Brain, u: AiUnit): boolean {
  return b.now - num(u, 'equipeA', -Infinity) < AI.police.loseTrackAfter;
}
/** Un tir ou un coup de l'équipe : tout son camp le sait. */
export function provokeCamp(b: Brain, u: AiUnit): void {
  u.ai.memo.equipeA = b.now;
  for (const id of b.feuds.get(u.id)?.mine ?? []) {
    const o = find(b, id);
    if (o?.ai) o.ai.memo.equipeA = b.now;
  }
}
export function isFeudEnemy(b: Brain, u: AiUnit, o: Unit): boolean {
  const feud = b.feuds.get(u.id);
  return !!feud && feud.theirs.includes(o.id) && !inTruce(b, u);
}
export function inTruce(b: Brain, u: AiUnit): boolean {
  return b.now < (b.feuds.get(u.id)?.truceUntil ?? 0) && !provoked(b, u);
}
/** Occupé par sa bagarre, il laisse passer l'équipe tant qu'elle ne s'en mêle pas. */
export function busyElsewhere(b: Brain, u: AiUnit, d: number): boolean {
  // Un agent venu pour un gang reste sur cette affaire, même après la bagarre, tant que personne n'est recherché.
  if (u.faction === 'police') return u.ai.memo.descente === true && b.ctx.state.police.level === 0 && !provoked(b, u);
  const feud = b.feuds.get(u.id);
  return !!feud && !feud.bully && d > AI.coverSearchRadius && !provoked(b, u) && !contested(b, u.ai.streetId);
}
/** Homme debout du camp d'en face le plus proche. */
export function feudGoal(b: Brain, u: AiUnit): Vec2 | null {
  let best: Unit | null = null;
  for (const id of b.feuds.get(u.id)?.theirs ?? []) {
    const o = find(b, id);
    if (o && o.faction !== 'civil' && isActive(o) && o.ai?.mode !== 'fuite'
      && (!best || distance(o.pos, u.pos) < distance(best.pos, u.pos))) best = o;
  }
  return best && { ...best.pos };
}

/** Un petit camp compte ses hommes debout, pas le moral de la rue : la bagarre finit toujours. À chaque pas. */
export function stepFeuds(b: Brain): void {
  for (const u of b.units) {
    const feud = b.feuds.get(u.id);
    if (!feud || feud.bully) continue;
    if (u.faction === 'police') u.ai.memo.descente = true;
    if (u.faction !== 'gang' || u.ai.mode === 'fuite') continue;
    let standing = 0;
    for (const id of feud.mine) {
      const o = find(b, id);
      if (o && isActive(o) && o.ai?.mode !== 'fuite') standing++;
    }
    if (typeof u.ai.memo.lacheA !== 'number') {
      if ((standing / feud.mine.length) * 100 < tune(u).gangBreakThreshold) u.ai.memo.lacheA = b.now + b.ctx.rng.range(0, AI.thinkInterval * 2);
    } else if (b.now >= u.ai.memo.lacheA) startFlee(b, u, u.ai.lastSeen ? [u.ai.lastSeen.pos] : []);
  }
}
