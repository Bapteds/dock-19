/** Traces au sol et aux murs, vêtements tachés. La pluie efface celles de dehors, quelqu'un finit par réparer le reste. */
import { CRIME, WEAPONS } from '../../data';
import { washRate } from '../city';
import { peopleNear, personOf, tell } from '../npc';
import { playerUnit } from '../player/move';
import { atHome } from '../property/keys';
import { distance, inRect, isActive, isUpstairs, newId, unitById } from '../query';
import { PLAYER_ID, type EntityId, type GameState, type SimContext, type Trace, type TraceKind, type Vec2 } from '../types';
import { lineOfSight } from '../world';
import { gap, homeAt, setLodging, strangerUnit } from './place';
import { addStep, inSight, inline, lastAct, linkClue, outing, personIdOf, putClue, range } from './common';

const T = CRIME.traces;
/** Pas entre deux passages : usure, puis regards des passants. */
const FADE = 20, NOTICE = 60, LOOK = 20;
/** Réparées par quelqu'un ; les autres ne font que s'effacer. */
const FIXED: ReadonlySet<TraceKind> = new Set<TraceKind>(['vitre', 'porte', 'impact', 'epave']);

/** `placeId` : maison, bâtiment ou appartement. Un appartement donne l'immeuble dans `buildingId` et le logement dans `homeId`. */
export function addTraceAt(ctx: SimContext, kind: TraceKind, pos: Vec2, heading: number, placeId: string | null, caseId: EntityId | null): void {
  const { state, map } = ctx, { crime, time } = state;
  // Au même endroit, une trace neuve remplace l'ancienne.
  const same = crime.traces.find((t) => t.kind === kind && gap(t.pos, pos) < T.sameSpot);
  if (same) { same.strength = 1; same.at = time.now; same.caseId ??= caseId; return; }
  const trace: Trace = {
    id: newId(state), kind, pos: { ...pos }, heading, buildingId: placeId, outside: !isUpstairs(pos) && homeAt(map, pos) === null, at: time.now, strength: 1,
    fixedAt: FIXED.has(kind) ? time.now + range(ctx, T.fixAfter) : null, caseId,
  };
  setLodging(map, trace, placeId);
  crime.traces.push(trace);
  ctx.emit({ type: 'trace_added', trace: { ...trace, pos: { ...trace.pos } } });
  while (crime.traces.length > T.max) remove(ctx, crime.traces[0]);
}
function remove(ctx: SimContext, trace: Trace): void {
  const { crime } = ctx.state;
  crime.traces = crime.traces.filter((t) => t !== trace);
  delete crime.memo[`vu_${trace.id}`];
  ctx.emit({ type: 'trace_removed', traceId: trace.id });
}

export function stepTraces(ctx: SimContext): void {
  const { state } = ctx, { crime, time } = state;
  if (crime.traces.length && time.tick % FADE === 0) {
    const wash = washRate(state), dt = FADE * ctx.dt;
    for (const t of [...crime.traces]) {
      t.strength -= (T.fadePerSecond[t.kind] + (t.outside ? wash : 0)) * dt;
      // Tant que la police est là, personne ne nettoie.
      const kept = t.caseId !== null && crime.calls.some((c) => c.caseId === t.caseId);
      if (t.strength <= 0 || (t.fixedAt !== null && time.now >= t.fixedAt && !kept)) remove(ctx, t);
    }
    if (time.tick % NOTICE === 0) notice(ctx);
  }
}
/** Un habitant qui passe à côté la remarque : le quartier en parle. Un seul par passage, une fois par trace. */
function notice(ctx: SimContext): void {
  const { state } = ctx, { crime } = state;
  const fresh = crime.traces.find((t) => crime.memo[`vu_${t.id}`] !== true && t.outside && inSight(state, t.pos) && peopleNear(state, t.pos, T.noticeRange).length > 0);
  if (!fresh) return;
  crime.memo[`vu_${fresh.id}`] = true;
  const who = peopleNear(state, fresh.pos, T.noticeRange)[0];
  tell(ctx, { kind: 'suspect', personIds: [who.id], pos: fresh.pos, weight: T.tellWeight, aboutPlayer: false, subjectId: null, caseId: fresh.caseId });
}

/** Impacts et douilles : quelques-uns seulement, jamais un par balle. */
export function readShots(ctx: SimContext): void {
  if (!outing(ctx.state)) return;
  for (const e of [...ctx.events]) {
    if (e.type === 'shot') {
      const wall = e.impacts.find((i) => i.surface === 'mur' || i.surface === 'couverture');
      if (wall && ctx.rng.chance(T.impactChance)) addTraceAt(ctx, 'impact', wall.to, Math.atan2(e.from.x - wall.to.x, e.from.z - wall.to.z), null, null);
      if (ctx.rng.chance(T.shellChance)) addTraceAt(ctx, 'douille', e.from, 0, null, null);
    } else if (e.type === 'melee' && e.hit && e.damage > 0 && WEAPONS[e.weapon].melee) {
      const by = unitById(ctx.state, e.attackerId), victim = unitById(ctx.state, e.targetId);
      // À mains nues, il faut que l'autre tombe.
      if (by?.manId === PLAYER_ID && victim && (e.weapon !== 'poings' || !isActive(victim))) stain(ctx);
    }
  }
}

// --- Vêtements -------------------------------------------------------------------------

function stain(ctx: SimContext): void {
  const { crime, player, time } = ctx.state;
  if (crime.stain) return;
  crime.stain = { outfit: player.outfit, at: time.now, caseId: null };
  ctx.emit({ type: 'stain_changed', stained: true });
}
export const isStained = ({ crime, player }: GameState): boolean => crime.stain !== null && crime.stain.outfit === player.outfit;

/** Relie la tache à l'affaire du moment, et l'oublie dès qu'il s'est changé. */
export function stepStain(ctx: SimContext): void {
  const { state } = ctx, { crime, player } = state, { stain: s } = crime;
  if (!s) return;
  if (s.outfit !== player.outfit) { clean(ctx); return; }
  if (s.caseId !== null) { if (state.time.tick % LOOK === 0) noticeStain(ctx, s.caseId); return; }
  const file = crime.cases.find((c) => c.byPlayer && Math.abs(lastAct(c) - s.at) < CRIME.cases.mergeTime && (c.kind === 'meurtre' || c.kind === 'agression'));
  if (!file) return;
  s.caseId = file.id;
  putClue(ctx, file, { kind: 'vetement', ref: s.outfit, label: 'Des vêtements tachés.', known: true });
}
/**
 * La police n'en sait rien tant que personne n'a rien remarqué. De près et à visage découvert : un agent le voit à coup sûr, un passant en
 * parle parfois, une seule chance par personne. `memo.tacheVue` : l'indice peut alors être relevé.
 */
function noticeStain(ctx: SimContext, caseId: EntityId): void {
  const { state, map, rng } = ctx, { crime, player } = state, me = outing(state) && playerUnit(state);
  const file = crime.cases.find((c) => c.id === caseId), clue = file?.clues.find((c) => c.kind === 'vetement');
  if (!file || !clue || !me || me.vehicleId !== null || player.masked || file.memo.tacheVue === true) return;
  const sees = (at: Vec2, range: number) => distance(at, me.pos) <= range && lineOfSight(state, map, at, me.pos);
  const noticed = (who: string | null, name: string) => {
    file.memo.tacheVue = true;
    linkClue(file, clue, `${inline(name)} a remarqué tes vêtements tachés`);
    addStep(ctx, file, 'indice', who, `${name} a remarqué tes vêtements tachés.`, true);
  };
  for (const u of state.mission?.units ?? []) {
    if (!isActive(u) || u.faction === 'equipe' || u.faction === 'gang') continue;
    if (u.enemy === 'agent' || u.enemy === 'inspecteur') { if (sees(u.pos, T.stainPolice)) { noticed(null, 'Un agent'); return; } continue; }
    if (u.ai?.role !== 'secours' && u.id !== file.memo.patient && tells(u.id, u.pos)) { const id = personIdOf(state, u); noticed(id, id ? u.name : strangerUnit(state, u.pos, u)); return; }
  }
  for (const w of state.crowd.walkers) if (tells(w.id, w.pos)) { const id = w.personId ?? null; noticed(id, (id && personOf(state, id)?.name) || 'Un passant'); return; }
  function tells(id: EntityId, at: Vec2): boolean {
    const key = `tache_${id}`;
    if (crime.memo[key] === true || !sees(at, T.stainRange)) return false;
    crime.memo[key] = true;
    return rng.chance(T.stainTell);
  }
}
/** Lavés ou changés : l'indice disparaît, sauf s'il a déjà été relevé. */
export function clean(ctx: SimContext): void {
  const { crime } = ctx.state, file = crime.cases.find((c) => c.id === crime.stain?.caseId);
  if (file) file.clues = file.clues.filter((c) => c.kind !== 'vetement' || c.collected);
  crime.stain = null;
  for (const key in crime.memo) if (key.startsWith('tache_')) delete crime.memo[key];
  ctx.emit({ type: 'stain_changed', stained: false });
}
/** À la planque, devant un de ses biens, ou dans son appartement. */
export function canWash(state: GameState, map: SimContext['map']): boolean {
  const unit = playerUnit(state);
  if (!unit) return state.phase === 'planque';
  if (isUpstairs(unit.pos)) return isActive(unit) && atHome(state) !== null;
  return isActive(unit) && (inRect(unit.pos, map.hideout.homeZone)
    || map.properties.some((p) => (state.estate.list[p.id]?.tenure ?? 'aucune') !== 'aucune' && (inRect(unit.pos, p.homeZone) || distance(unit.pos, p.door) < 2.5)));
}
