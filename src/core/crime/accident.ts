/**
 * Accident pendant un essai de voiture : le vendeur, passager du joueur, est blessé ou meurt sans que personne n'ait voulu lui faire de mal.
 * Ce n'est pas un crime : ni dossier, ni recherche, ni inspecteur. L'ambulance l'emmène, la police fait un constat, le journal en parle.
 * S'il a été visé, frappé ou menacé avant, ou si la voiture a été attaquée, l'affaire reste un crime (`open.fallen`).
 *
 * Notes dans `crime.memo`, effacées au départ de l'ambulance : `accident_<unité>` = l'appel de l'ambulance (0 : pas encore partie),
 * `accidentvu_<unité>` = des passants ont vu qui conduisait, `accidentcorps_<corps>` = ce corps est celui d'un accident.
 */
import { CRIME } from '../../data';
import { publishNews } from '../city';
import { removeBody } from '../npc';
import { isUpstairs, placeAt, streetAt, unitById, vehicleById } from '../query';
import type { EmergencyCall, EntityId, EventOf, GameState, SimContext, Unit, Vec2 } from '../types';
import { num, personIdOf } from './common';
import { callEmergency, carryOff } from './emergency';
import { gap } from './place';
import { watchers } from './sight';
import { addTraceAt } from './traces';

const E = CRIME.emergency;
const KEY = 'accident_', SEEN = 'accidentvu_', BODY = 'accidentcorps_';

/** Le joueur ou un autre s'en est pris à lui : `npc` l'a noté (`menace`), ou cela vient d'arriver. Un choc de voiture n'est pas une menace. */
function isTargeted({ state, events }: SimContext, u: Unit): boolean {
  return u.memo.menace !== undefined || events.some((e) => (e.type === 'unit_hit' && e.unitId === u.id && e.attackerId !== null && unitById(state, e.attackerId)?.vehicleId === null)
    || (e.type === 'shot' && (e.targetId === u.id || e.impacts.some((i) => i.unitId === u.id))));
}
/** Il tombe pendant l'essai, sans coupable et sans intention. */
export const isAccident = (ctx: SimContext, u: Unit, e: EventOf<'unit_died'> | EventOf<'unit_down'>): boolean =>
  u.memo.essai === 'assis' && (e.killerFaction === null || e.killerFaction === 'civil') && !isUpstairs(u.pos) && !isTargeted(ctx, u);
/** Ce corps est déjà pris en charge : inutile de rappeler les secours. */
export const isAccidentBody = ({ crime }: GameState, bodyId: EntityId): boolean => crime.memo[BODY + bodyId] !== undefined;

/** Blessé puis mort : un seul accident. */
export function openAccident(ctx: SimContext, u: Unit, dead: boolean): void {
  const { state } = ctx, { memo } = state.crime;
  if (dead) addTraceAt(ctx, 'sang', u.pos, u.heading, null, null);
  if (memo[KEY + u.id] !== undefined) return;
  const car = vehicleById(state, u.vehicleId), by = watchers(ctx, car?.pos ?? u.pos, (id) => id === u.id);
  if (by.length) memo[SEEN + u.id] = true;
  // Celui qui a tout vu appelle. Sinon, le bruit suffit : on ne sait pas qui a prévenu.
  const who = by.map((id) => personIdOf(state, unitById(state, id)) ?? state.crowd.walkers.find((w) => w.id === id)?.personId ?? null).find((id) => id !== null) ?? null;
  memo[KEY + u.id] = send(ctx, u.pos, u, who);
}
/** L'ambulance pour lui, une voiture de police pour le constat. Rend l'appel de l'ambulance, 0 si aucune n'est libre. */
function send(ctx: SimContext, pos: Vec2, u: Unit | null, who: string | null): EntityId {
  const { crime } = ctx.state, known = new Set(crime.calls.map((c) => c.id));
  callEmergency(ctx, 'ambulance', pos, null, who);
  callEmergency(ctx, 'police', pos, null, who);
  // Un constat : pas de ruban (`responseTo`). Pas `bruit_` : les agents soupçonneraient le conducteur (`ai/scene.ts`).
  for (const c of crime.calls) if (c.kind === 'police' && !known.has(c.id)) crime.memo[`constat_${c.id}`] = true;
  const call = crime.calls.find((c) => c.kind === 'ambulance' && c.status !== 'repart' && gap(c.pos, pos) < E.stopRange);
  if (call && u?.life === 'a_terre') call.patientId ??= u.id;
  return call?.id ?? 0;
}

/** Juste après les secours : l'ambulance qui repart emmène le blessé ou le corps. */
export function stepAccidents(ctx: SimContext): void {
  const { state } = ctx, { memo } = state.crime;
  for (const key of Object.keys(memo)) if (key.startsWith(KEY)) {
    const id = Number(key.slice(KEY.length)), u = unitById(state, id), body = state.npc.bodies.find((b) => b.unitId === id) ?? null, at = u?.pos ?? body?.pos ?? null;
    if (body && !body.byPlayer) {
      memo[BODY + body.id] = id;
      // Personne n'est à rechercher pour ce mort, même trouvé après la sortie (`world/police.ts`).
      body.byOther = true;
    }
    const call = state.crime.calls.find((c) => c.id === num(memo, key));
    if (call && call.status !== 'repart') continue;
    if (!call && num(memo, key) === 0 && at) { memo[key] = send(ctx, at, u, null); continue; }
    settle(ctx, id, u, call ?? null, at);
  }
}
function settle(ctx: SimContext, id: EntityId, u: Unit | null, call: EmergencyCall | null, at: Vec2 | null): void {
  const { state, map, rng } = ctx, { memo } = state.crime, body = state.npc.bodies.find((b) => b.unitId === id) ?? null, seen = memo[SEEN + id] === true;
  let dead = u?.life === 'mort' || body !== null || Object.keys(memo).some((k) => k.startsWith(BODY) && memo[k] === id);
  if (body) {
    // Emporté ailleurs entre-temps : l'ambulance repart sans lui.
    if (state.player.bodyId !== body.id && body.vehicleId === null && (!call || gap(body.pos, call.pos) <= CRIME.cases.mergeRange)) removeBody(ctx, body.id);
  } else if (u?.life === 'mort') u.life = 'parti';
  else if (u?.life !== 'actif' && !dead) {
    carryOff(ctx, u);
    dead = !rng.chance(E.surviveChance);
  }
  for (const k of Object.keys(memo)) if (k === KEY + id || k === SEEN + id || (k.startsWith(BODY) && memo[k] === id)) delete memo[k];
  const pos = call?.pos ?? at, streetId = pos && streetAt(map, pos), place = pos ? placeAt(map, pos) : 'En ville';
  // `ville` et pas `crime` : le journal y ajoute parfois un coupable imaginaire.
  publishNews(ctx, {
    kind: 'ville', caseId: null, streetId: streetId ?? null, name: null, source: rng.chance(0.5) ? 'journal' : 'radio',
    body: `Accident pendant l'essai d'une voiture, ${place[0].toLowerCase()}${place.slice(1)}. ${dead ? 'Le vendeur est mort' : "Le vendeur est blessé, il va s'en sortir"}. La police a fait un constat, sans ouvrir d'enquête.${
      seen ? " Des passants ont vu qui conduisait : il pourra être entendu, il n'est pas recherché." : ''}`,
  });
}
