/**
 * Le chef d'une rue. Sa rue ne se prend qu'une fois lui à terre : il entre donc toujours, et l'équipe peut toujours le trouver.
 * Tout est noté dans `memo`, effacé au début de l'action suivante, sauf `chef_tombe_<rue>`.
 */
import { AI, ENEMIES, STREETS } from '../../data';
import { distance, isActive, isUpstairs, rectCenter, unitById } from '../query';
import { PLAYER_ID, type EnemyId, type GameEvent, type GameState, type MissionState, type SimContext, type StreetId, type Unit, type Vec2 } from '../types';
import { findPath } from './geometry';
import { isPatrol } from './patrol';
import { DISTRICT_PLAN } from './plan';
import { removeUnits } from './population';
import { type Held, heldBack, holdBack } from './reserve';
import { hiddenSpot, isHidden, nameFor, otherEntries, rankEntries } from './spawn';

/** Il ne vient pas sans ces gardes. Secondes d'attente avant qu'on lui fasse une place, puis avant qu'il entre de toute façon. */
export const CHIEF_GUARDS = 2;
export const ROOM_AFTER = 20;
const FORCE_AFTER = 60;
/** Introuvable depuis ces secondes, il vient ; il change d'entrée même sous les yeux de l'équipe au bout de `MOVE_AFTER`. */
const COME_AFTER = 60, MOVE_AFTER = 120;
/** Pas entre deux regards : un chemin se cherche. Mètres entre le bout du chemin et lui. */
const LOOK_EVERY = 20, REACHED = 2;

export const CHIEF_NOTES = ['chef', 'chef_vient', 'chef_pv', 'chef_attend', 'chef_loin'];

export const isChief = (enemy: EnemyId | null | undefined): boolean => !!enemy && ENEMIES[enemy].boss;
const fellKey = (id: StreetId) => `chef_tombe_${id}`;
const standing = (mission: MissionState): Unit[] => mission.units.filter((u) => u.faction === 'equipe' && isActive(u));

/** Le chef que cette rue doit encore opposer : sa rue, son gang, jamais battu. */
function dueChief(state: GameState, id: StreetId): EnemyId | null {
  const { boss, bossStreet, gang } = DISTRICT_PLAN[STREETS[id].district], street = state.streets[id];
  return boss && bossStreet === id && STREETS[id].gang[boss] && street.owner === 'gang' && street.gang === gang
    && !state.districts[STREETS[id].district].bossBeaten ? boss : null;
}
/** Tombé, même loin d'une prise : son corps disparaît, pas la note. */
export function noteFall(state: GameState, mission: MissionState, e: Extract<GameEvent, { type: 'unit_down' | 'unit_died' }>): void {
  const u = unitById(state, e.unitId);
  if (u?.ai && isChief(u.enemy) && u.enemy === dueChief(state, u.ai.streetId)) mission.memo[fellKey(u.ai.streetId)] = true;
}

/** Le chef encore à battre dans cette rue. `unit` null : pas encore entré, ou reparti. */
export function chiefOf(state: GameState, mission: MissionState, id: StreetId): { enemy: EnemyId; unit: Unit | null; name: string } | null {
  const enemy = dueChief(state, id);
  if (!enemy || mission.memo[fellKey(id)] === true) return null;
  // Entre deux étages d'un immeuble, il est toujours là.
  const his = [...mission.units, ...(state.homes.trips?.map((t) => t.unit) ?? [])].filter((u) => u.enemy === enemy && u.ai?.streetId === id);
  const unit = his.find(isActive) ?? null;
  if (!unit && his.some((u) => u.life === 'a_terre' || u.life === 'mort')) return null;
  return { enemy, unit, name: unit?.name ?? nameFor(enemy, state.streets[id].gang, id) };
}

/** Garnison déjà sortie, et lui nulle part : enfui, ou resté dehors. Il reviendra, blessé comme il l'était. */
export function missChief(ctx: SimContext, mission: MissionState): void {
  const { memo, streetId } = mission, chief = chiefOf(ctx.state, mission, streetId);
  if (!chief) return;
  if (chief.unit) {
    if (chief.unit.hp < chief.unit.stats.maxHp) memo.chef_pv = chief.unit.hp;
    return;
  }
  const held = heldBack(mission, streetId);
  if (held.some((h) => h.enemy === chief.enemy)) return;
  const hp = mission.units.filter((u) => u.enemy === chief.enemy && u.ai?.streetId === streetId).pop()?.hp ?? memo.chef_pv;
  holdBack(mission, streetId, [{ enemy: chief.enemy, hp: typeof hp === 'number' ? hp : null }, ...held]);
  // La débandade des autres ne le concerne plus.
  mission.sortie!.fronts[streetId].gangMorale = AI.gangMoraleStart;
}

/** Trop de monde pour tous : lui, ses gardes du corps, puis les autres dans l'ordre. */
export function chiefFirst(men: readonly Held[]): Held[] {
  const chief = men.find((h) => isChief(h.enemy));
  if (!chief) return [...men];
  const rest = men.filter((h) => h !== chief), close = rest.filter((h) => h.enemy === 'garde_corps').slice(0, CHIEF_GUARDS);
  return [chief, ...close, ...rest.filter((h) => !close.includes(h))];
}

/** Il attend dehors : depuis combien de secondes. */
export const waitedFor = (mission: MissionState): number => mission.elapsed - Number(mission.memo.chef_attend ??= mission.elapsed);
export const isLate = (mission: MissionState): boolean => waitedFor(mission) >= ROOM_AFTER;

/** Places prises à des passants, puis à des policiers à pied, loin de l'équipe et d'abord hors de sa vue. Rend le nombre d'hommes qui peuvent entrer. */
export function makeRoom(ctx: SimContext, mission: MissionState, room: number, need: number): number {
  const waited = waitedFor(mission);
  if (room >= need || waited < ROOM_AFTER) return room;
  const team = standing(mission), gap = (u: Unit) => team.reduce((min, t) => Math.min(min, distance(t.pos, u.pos)), Infinity);
  const cast = new Set(ctx.state.city.events.flatMap((e) => e.unitIds));
  const spare = mission.units.filter((u) => isActive(u) && u.vehicleId === null && u.carrying === null && u.carriedBy === null && !cast.has(u.id)
    && ((u.enemy === 'passant' && u.ai?.reportIn === null && u.memo.visite === undefined) || isPatrol(mission, u)))
    .map((u) => ({ u, gap: gap(u), seen: !isHidden(ctx, mission, u.pos) })).filter((o) => o.gap >= (o.seen ? AI.sightRange : AI.sightRange / 2))
    .sort((a, b) => Number(a.seen) - Number(b.seen) || Number(a.u.faction === 'police') - Number(b.u.faction === 'police') || b.gap - a.gap);
  const leaving = spare.slice(0, need - Math.max(0, room));
  removeUnits(mission, new Set(leaving.map((o) => o.u.id)));
  room = Math.max(0, room) + leaving.length;
  // Personne à renvoyer : il entre quand même, à quelques hommes au-dessus de la limite.
  return waited >= FORCE_AFTER ? Math.max(room, need) : room;
}

/** Aucune entrée cachée, et il attend depuis trop longtemps : la plus proche qui soit loin de l'équipe. */
export function openEntry(ctx: SimContext, mission: MissionState, near: Vec2): Vec2 | null {
  const team = standing(mission), all = otherEntries(ctx, near), gap = (p: Vec2) => team.reduce((min, u) => Math.min(min, distance(u.pos, p)), Infinity);
  return all.find((p) => gap(p) >= AI.sightRange && leads(ctx, p, near)) ?? null;
}
/** Le chemin mène vraiment jusque-là : il s'arrête au plus près quand le point est inaccessible. */
function leads(ctx: SimContext, from: Vec2, to: Vec2): boolean {
  const path = findPath(ctx.state, ctx.map, from, to), end = path?.length ? path[path.length - 1] : from;
  return path !== null && distance(end, to) <= REACHED;
}

/** Introuvable trop longtemps : il marche sur l'équipe. Sans chemin jusqu'à lui, il repart d'une entrée d'où l'on vient à pied. */
export function stepChief(ctx: SimContext, mission: MissionState): void {
  if (ctx.state.time.tick % LOOK_EVERY) return;
  const { memo, streetId } = mission, chief = chiefOf(ctx.state, mission, streetId)?.unit;
  const team = standing(mission), player = team.find((u) => u.manId === PLAYER_ID) ?? team[0];
  // Dans une voiture ou à un étage, il en redescend de lui-même.
  if (!chief?.ai || !player || chief.vehicleId !== null || !mission.units.includes(chief) || isUpstairs(chief.pos) || isUpstairs(player.pos)) return;
  const { ai } = chief, open = leads(ctx, player.pos, chief.pos);
  // Tant qu'il reste du temps à tenir, rien ne presse s'il attend chez lui.
  const found = open && ai.mode !== 'fuite' && (ai.mode === 'combat' || typeof memo.chef !== 'string' || distance(player.pos, chief.pos) <= AI.sightRange / 2);
  if (found) {
    delete memo.chef_loin;
    return;
  }
  const away = mission.elapsed - Number(memo.chef_loin ??= mission.elapsed);
  if (away < (ai.mode === 'fuite' ? MOVE_AFTER : COME_AFTER)) return;
  // `ai/chief.ts` l'envoie déjà au contact : on ne lui redonne pas d'ordre. `world` ne garde que le chef sans chemin, et le filet au bout de `MOVE_AFTER`.
  if (open && ai.memo.contact === true && away < MOVE_AFTER) return;
  if (ai.mode === 'fuite') {
    chief.order = null;
    mission.sortie!.fronts[streetId].gangMorale = AI.gangMoraleStart;
  }
  if (!open) {
    if (!isHidden(ctx, mission, chief.pos) && away < MOVE_AFTER) return;
    const { enemySpawns, reinforcementSpawns, captureZone } = ctx.map.streets[streetId];
    const entry = rankEntries(ctx, mission, [...enemySpawns, ...reinforcementSpawns], rectCenter(captureZone)).find((p) => leads(ctx, p, player.pos));
    const spot = entry ? hiddenSpot(ctx, mission, [entry]) : openEntry(ctx, mission, player.pos);
    if (!spot) return;
    Object.assign(chief, { pos: { ...spot }, prevPos: { ...spot }, path: [], order: null });
    delete memo.chef_loin;
    ctx.emit({ type: 'reinforcements_arrived', faction: 'gang', count: 1, pos: { ...spot } });
  }
  ai.role = 'assaut';
  ai.home = { x: player.pos.x, z: player.pos.z };
  if (ai.mode !== 'combat') ai.mode = 'calme';
  // Mêmes notes que la ronde de `ai/gang.ts` : le prochain point où aller, tout de suite.
  Object.assign(ai.memo, { butX: player.pos.x, butZ: player.pos.z, trajet: null, pauseA: null, rentre: false });
}
