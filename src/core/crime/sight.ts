/**
 * Qui a vraiment vu l'équipe agir. Personne ne l'a vue : ni recherche, ni nom au dossier. Un bruit entendu amène la police sur
 * le lieu, jamais sur quelqu'un. Même portée que les yeux de `ai` : distance, météo et murs, rien d'autre. Un coup de feu fait tourner
 * les têtes de plus loin (`cases.shotSight`).
 */
import { AI, CRIME } from '../../data';
import { weatherMult } from '../city';
import { V4_OPEN, distance, isActive, unitById, vehicleById } from '../query';
import { PLAYER_ID, type CaseFile, type EntityId, type GameEvent, type GameState, type Memo, type SimContext, type Unit, type Vec2 } from '../types';
import { lineOfSight } from '../world';
import { HEARD, SHOT_SIGHT, num, outing } from './common';

/** Visé d'aussi près, il est la cible, pas un témoin. */
const TARGETED = 1.5;
const key = (id: EntityId) => `temoin_${id}`;

/**
 * Passants, habitants et policiers qui voient ce point. Les gangs ne parlent pas à la police, et ceux que le téléphone a fait venir
 * (`memo.visite` : ami, livreur, acheteur) non plus.
 */
export function watchers({ state, map }: SimContext, pos: Vec2, isTarget: (id: EntityId, at: Vec2) => boolean, reach: number = AI.sightRange): EntityId[] {
  const range = reach * weatherMult(state, 'sightMult');
  const sees = (at: Vec2) => distance(at, pos) <= range && lineOfSight(state, map, at, pos);
  const walkers = state.crowd.walkers.filter((w) => w.action !== 'cache' && !isTarget(w.id, w.pos) && sees(w.pos));
  const units = (state.mission?.units ?? []).filter((u) => (u.faction === 'police' || (u.faction === 'civil' && !isTarget(u.id, u.pos)))
    && u.memo.visite === undefined && isActive(u) && state.npc.minds[u.id]?.asleep !== true && sees(u.pos));
  return [...walkers, ...units].map((o) => o.id);
}

/** D'ici, on voit ce point : même portée et mêmes murs que `watchers`. */
export const eyesOn = ({ state, map }: SimContext, from: Vec2, to: Vec2): boolean => (from.level ?? 0) === (to.level ?? 0) && distance(from, to) <= AI.sightRange * weatherMult(state, 'sightMult') && lineOfSight(state, map, from, to);

/** L'équipe agit : d'où, et contre qui. null : ce n'est pas elle, ou cela ne se voit pas. */
function actOf(state: GameState, e: GameEvent): { at: Vec2; isTarget: (id: EntityId, at: Vec2) => boolean; reach?: number } | null {
  const ours = (id: EntityId | null): Unit | null => { const u = unitById(state, id); return u?.faction === 'equipe' ? u : null; };
  switch (e.type) {
    case 'shot': {
      if (e.faction !== 'equipe') return null;
      const hit = new Set(e.impacts.map((i) => i.unitId));
      // Une arme discrète ne fait lever la tête à personne.
      return { at: e.from, isTarget: (id, at) => id === e.targetId || hit.has(id) || distance(at, e.aim) <= TARGETED, reach: Math.max(AI.sightRange, SHOT_SIGHT * Math.min(1, e.noise)) };
    }
    case 'melee': { const by = ours(e.attackerId); return by && { at: by.pos, isTarget: (id) => id === e.targetId }; }
    // `unit_died` n'est pas un acte : mort sur le coup, `unit_down` vient de passer ; plus tard, le coupable est peut-être déjà loin.
    case 'unit_down': {
      if (e.killerFaction !== 'equipe' || e.faction === 'equipe') return null;
      return { at: ours(e.killerId)?.pos ?? e.pos, isTarget: (id) => id === e.unitId };
    }
    case 'unit_run_over': { const by = ours(e.driverId); return by && !ours(e.unitId) ? { at: vehicleById(state, e.vehicleId)?.pos ?? by.pos, isTarget: (id) => id === e.unitId } : null; }
    case 'vehicle_hit': { const by = ours(e.attackerId); return by && { at: by.pos, isTarget: () => false }; }
    default: return null;
  }
}

/** Les actes de ce pas que quelqu'un a vus, et qui les a vus. null : la règle ne s'applique pas (V4 fermée, mission du menu). */
export function noteSights(ctx: SimContext, events: readonly GameEvent[]): ReadonlySet<GameEvent> | null {
  const { state } = ctx, { memo } = state.crime, now = Math.round(state.time.now);
  if (!V4_OPEN || !outing(state)) return null;
  const seen = new Set<GameEvent>();
  for (const e of events) {
    // Il change de corps, pas de mémoire.
    if (e.type === 'walker_promoted' && memo[key(e.walkerId)] !== undefined) memo[key(e.unitId)] = memo[key(e.walkerId)];
    const act = actOf(state, e), by = act ? watchers(ctx, act.at, act.isTarget, act.reach) : [];
    if (!by.length) continue;
    seen.add(e);
    for (const id of by) memo[key(id)] = now;
  }
  return seen;
}
/** Il vient de voir l'équipe agir, à ce pas (`noteSights`). */
export const seesNow = ({ crime, time }: GameState, id: EntityId): boolean => crime.memo[key(id)] === Math.round(time.now);

/** Quelqu'un, dehors ou chez lui, est à portée d'oreille d'un coup de feu. */
export function hearers({ state }: SimContext, pos: Vec2, noise: number): EntityId[] {
  const reach = HEARD.range * Math.min(1, noise), near = (o: { pos: Vec2 }) => distance(o.pos, pos) <= reach;
  const units = (state.mission?.units ?? []).filter((u) => u.faction === 'civil' && u.ai?.role !== 'secours' && u.memo.visite === undefined
    && isActive(u) && state.npc.minds[u.id]?.asleep !== true && near(u));
  return [...state.crowd.walkers.filter(near), ...units].map((o) => o.id);
}
export function forgetSights(state: GameState): void {
  const { crime, time, mission, homes } = state;
  for (const k in crime.memo) if (k.startsWith(CALLER)) {
    const c = callerOf(state, Number(k.slice(CALLER.length)));
    // Tant que l'équipe est encore dans ce lieu, rien n'est fini.
    if (!mission || !c || ((c.venue === null || homes.sheet?.towerId !== c.venue) && time.now - c.at > 2 * CRIME.cases.witnessTime)) delete crime.memo[k];
  }
  for (const k in crime.memo) if (k.startsWith('temoin_') && (!mission || time.now - num(crime.memo, k) > 2 * CRIME.cases.witnessTime)) delete crime.memo[k];
}

const looked = (memo: Memo | undefined): boolean => memo !== undefined && (memo.vuVisage === true || memo.vuTenue !== undefined || memo.vuAuto !== undefined);
/** Ce qu'un témoin a distingué. Rien de vrai : une silhouette. */
export interface Look { face: boolean; outfit: boolean; car: boolean; /** Il a tout vu, au visage près. */ all?: boolean; /** Un homme de l'équipe dont il a vu le visage. */ man?: EntityId | null }
/**
 * Ce que sait quelqu'un au téléphone, ou celui qui travaille dans un lieu : gardé quand l'étage se referme sur lui, car `npc` l'oublie avant la fin
 * de son appel. Dans `crime.memo.appelant_<unité>`, en texte. `who` : son identifiant dans `npc`. `venue` : le lieu où il se trouve.
 */
export interface Caller { saw: boolean; look: Look; who: string | null; folk: string | null; venue: string | null; called: boolean; at: number }
const CALLER = 'appelant_';
export function callerOf({ crime }: GameState, id: EntityId): Caller | null {
  const text = crime.memo[CALLER + id];
  if (typeof text !== 'string') return null;
  const [flags, who, folk, venue, at] = text.split('|');
  return { saw: flags.includes('s'), look: { face: flags.includes('v'), outfit: flags.includes('t'), car: flags.includes('a') }, who: who || null, folk: folk || null, venue: venue || null, called: flags.includes('f'), at: Number(at) };
}
function keepCaller({ crime }: GameState, id: EntityId, c: Caller): void {
  crime.memo[CALLER + id] = [`${c.saw ? 's' : ''}${c.look.face ? 'v' : ''}${c.look.outfit ? 't' : ''}${c.look.car ? 'a' : ''}${c.called ? 'f' : ''}`, c.who ?? '', c.folk ?? '', c.venue ?? '', c.at].join('|');
}
/** Chaque pas, tant qu'ils sont là. */
export function noteCallers(state: GameState): void {
  const { npc, time } = state;
  for (const m of Object.values(npc.minds)) {
    const folk = typeof m.memo.lieu === 'string' ? m.memo.lieu : null, old = callerOf(state, m.unitId);
    if (!m.call && !old && (folk === null || !looked(m.memo))) continue;
    // On l'a fait taire : il ne dira rien.
    if (m.memo.tait === true && !old?.called) { delete state.crime.memo[CALLER + m.unitId]; continue; }
    keepCaller(state, m.unitId, {
      saw: old?.saw === true || sawIt(state, m.unitId), look: { face: m.memo.vuVisage === true, outfit: m.memo.vuTenue !== undefined, car: m.memo.vuAuto !== undefined },
      who: m.residentId, folk, venue: folk !== null && typeof npc.memo.ve_lieu === 'string' ? npc.memo.ve_lieu : old?.venue ?? null, called: old?.called === true, at: Math.round(time.now),
    });
  }
}
/** Son appel a abouti. */
export function markCalled(state: GameState, id: EntityId): void {
  const c = callerOf(state, id);
  if (c) keepCaller(state, id, { ...c, called: true });
}
/** Ceux de ce lieu qui ont vu l'équipe. */
export const sawInside = (state: GameState, venueId: string): Caller[] => Object.keys(state.crime.memo).flatMap((k) => {
  const c = k.startsWith(CALLER) ? callerOf(state, Number(k.slice(CALLER.length))) : null;
  return c?.saw && c.venue === venueId ? [c] : [];
});

/** Celui qui appelle a-t-il vu l'équipe, ou seulement entendu ? */
export function sawIt(state: GameState, id: EntityId): boolean {
  if (callerOf(state, id)?.saw) return true;
  if (typeof state.crime.memo[key(id)] === 'number' || looked(state.npc.minds[id]?.memo)) return true;
  if (looked(state.crowd.walkers.find((w) => w.id === id)?.memo)) return true;
  const last = unitById(state, id)?.ai?.lastSeen;
  return !!last && unitById(state, last.unitId)?.faction === 'equipe';
}

/** Son visage à lui était découvert, et c'était lui. Un de ses hommes sans cagoule peut être reconnu, il ne dit pas pour qui il travaille. */
export const showsFace = (state: GameState, manIds: readonly EntityId[]): boolean => !state.player.masked && manIds.includes(PLAYER_ID);
/** Le joueur agissait lui-même à visage découvert (`memo.visage`, noté à l'acte) : un témoin peut le reconnaître. */
export const bareFace = (file: CaseFile): boolean => file.memo.visage === true;
