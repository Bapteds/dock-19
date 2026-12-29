/** Création des unités et des objets de mission, toujours sur des cases libres et accessibles. */
import { AI, ASSETS, COMBAT, ENEMIES, GANGS, MISSIONS, STREETS, type SquadData } from '../../data';
import { createAiState } from '../ai';
import { createUnit } from '../combat';
import { createItem, enemyStats, manStats, reserveMult } from '../economy';
import { distance, headingTo, inRect, isActive, itemById, manById, newId, rectCenter } from '../query';
import {
  type AccessoryId, type AiRole, type AssetId, type CellRect, type EnemyId, type EntityId, type GangId, type Faction, type HeldWeaponId,
  type MissionState, type QuarterTurn, type SimContext, type StreetId, type Unit, type Vec2,
} from '../types';
import { civicSpot } from './civicplan';
import { findPath, freeSpot, lineOfSight } from './geometry';
import { DISTRICT_PLAN } from './plan';
import { heldBack, holdBack, noteGone } from './reserve';

/** V3. Homme d'une mission à distance jouée en temps réel (`manId` null) : il aide, mais il n'est pas de la sortie du joueur. */
export const isGuest = (u: Unit): boolean => u.faction === 'equipe' && u.manId === null;
/** Téléphone. Homme du clan encore en route vers le joueur : voir `arrivals.ts`. */
export const isComing = (u: Unit): boolean => u.memo.venue !== undefined;
/** Venu par téléphone (`memo.appele`), il se débrouille : rentrer ne l'attend pas. Sauf s'il porte quelqu'un, ou si on le porte. */
export const isOnHisOwn = (u: Unit): boolean => isComing(u) || (u.memo.appele === true && u.carrying === null && u.carriedBy === null);
/** Équipe de la sortie encore debout. */
export const ownTeam = (mission: MissionState): Unit[] => mission.units.filter((u) => u.faction === 'equipe' && isActive(u) && !isGuest(u));

/** D'où mesurer une arrivée : l'équipe debout, sinon là où ses hommes sont tombés. Vide si plus personne n'est là. */
export function teamOrFallen(mission: MissionState): Unit[] {
  const up = ownTeam(mission);
  return up.length ? up : mission.units.filter((u) => u.faction === 'equipe' && u.life === 'a_terre' && !isGuest(u));
}

function addUnit(ctx: SimContext, mission: MissionState, unit: Unit): Unit {
  mission.units.push(unit);
  ctx.emit({ type: 'unit_spawned', unitId: unit.id, faction: unit.faction, pos: { ...unit.pos } });
  return unit;
}

/** Point de référence de l'accessibilité : tout doit pouvoir rejoindre la sortie. */
function anchor(ctx: SimContext, mission: MissionState): Vec2 {
  // Lieu public (V4) : tout se rejoint à l'intérieur, rien ne mène dehors.
  if (mission.sortie?.civic) return civicSpot(mission.sortie.civic, 'sortie').pos;
  return rectCenter(mission.sortie ? ctx.map.hideout.entrance : ctx.map.streets[mission.streetId].playerSpawn);
}

/** Une voiture couvre ce point, même en marche : celles-là ne sont pas dans la grille. */
function underCar(ctx: SimContext, p: Vec2): boolean {
  return ctx.state.traffic.vehicles.some((v) => {
    const { size } = ASSETS[v.model];
    const sin = Math.sin(v.heading), cos = Math.cos(v.heading), dx = p.x - v.pos.x, dz = p.z - v.pos.z;
    const margin = COMBAT.move.separation / 2;
    return Math.abs(dx * sin + dz * cos) < size[2] / 2 + margin && Math.abs(dx * cos - dz * sin) < size[0] / 2 + margin;
  });
}

/** Range l'équipe dans `zone`. `home` : zone de retour d'où personne ne doit déborder. */
export function spawnTeam(ctx: SimContext, mission: MissionState, manIds: EntityId[], zone: CellRect, heading: number, home?: CellRect): void {
  const { state } = ctx;
  // Une case sur deux, pour ne pas partir serrés, en colonnes d'est en ouest.
  const rows = Math.ceil(zone.d / 2);
  const cols = Math.min(Math.ceil(manIds.length / rows), Math.ceil(zone.w / 2));
  const east = Math.min(zone.w - 0.5, Math.max(zone.w / 2 + 0.5, 2 * cols - 1.5));
  const north = Math.floor((zone.d - 2 * (rows - 1)) / 2) + 0.5;
  // Un lampadaire ne bloque pas sa case, mais personne ne part dedans.
  const poles = ctx.map.objects.filter((o) => ASSETS[o.asset].cover === 'aucune');
  const fits = home && ((p: Vec2) => inRect(p, home) && !underCar(ctx, p) && !poles.some((o) => inRect(p, o.rect)));
  manIds.forEach((manId, i) => {
    const man = manById(state, manId);
    if (!man) return;
    const wanted = { x: zone.cx + east - 2 * Math.floor(i / rows), z: zone.cz + north + 2 * (i % rows) };
    const weapon = itemById(state, man.equipment.arme);
    const accessory = itemById(state, man.equipment.accessoire);
    const unit = createUnit(ctx, {
      faction: 'equipe', manId, enemy: null, name: man.name, model: man.model,
      pos: freeSpot(state, ctx.map, wanted, anchor(ctx, mission), fits), heading,
      stats: manStats(state, manId),
      weapon: weapon ? (weapon.base as HeldWeaponId) : 'poings',
      accessory: accessory ? (accessory.base as AccessoryId) : null,
      dropItem: null, ai: null,
    });
    // Armurerie de la planque : plus de cartouches au départ.
    unit.weapon.reserve = Math.round(unit.weapon.reserve * reserveMult(state));
    addUnit(ctx, mission, unit);
  });
}

/** Le chef d'un quartier porte son vrai nom, dans sa rue seulement. Ailleurs, ou envoyé par un autre gang : le nom de son métier. */
export function nameFor(enemy: EnemyId, gang: GangId, streetId: StreetId): string {
  const id = STREETS[streetId].district, plan = DISTRICT_PLAN[id];
  const atHome = plan.boss === enemy && plan.gang === gang && plan.bossStreet === streetId;
  return (atHome ? GANGS[gang].bossNames?.[id] : undefined) ?? ENEMIES[enemy].name;
}

export function spawnEnemy(
  ctx: SimContext, mission: MissionState, enemy: EnemyId, role: AiRole, wanted: Vec2, home: Vec2 | null, lookAt: Vec2,
  streetId: StreetId = mission.streetId, gang: GangId = ctx.state.streets[streetId].gang,
): Unit {
  const { state, rng } = ctx;
  const data = ENEMIES[enemy];
  const pos = freeSpot(state, ctx.map, wanted, anchor(ctx, mission));
  const weapon = rng.weighted(data.weapons as Record<HeldWeaponId, number>);
  const drops = !data.boss && weapon !== 'poings' && rng.chance(data.dropChance);
  return addUnit(ctx, mission, createUnit(ctx, {
    faction: data.faction, gang: data.faction === 'gang' ? gang : null, manId: null, enemy, name: data.boss ? nameFor(enemy, gang, streetId) : data.name, model: rng.pick(data.models),
    pos, heading: headingTo(pos, lookAt),
    stats: enemyStats(enemy, state), weapon, accessory: data.accessory,
    dropItem: drops ? createItem(ctx, weapon, null) : null,
    ai: createAiState(ctx, role, home ?? pos, streetId),
  }));
}

/** Liste des archétypes d'un groupe, multipliée puis arrondie (au moins un homme). */
export function squadList(squad: SquadData, mult = 1): EnemyId[] {
  const list: EnemyId[] = [];
  for (const id of Object.keys(squad) as EnemyId[]) {
    const n = Math.round((squad[id] ?? 0) * mult);
    for (let i = 0; i < n; i++) list.push(id);
  }
  if (!list.length) {
    const first = (Object.keys(squad) as EnemyId[])[0];
    if (first) list.push(first);
  }
  return list;
}

// ---------------------------------------------------------------------------
// Ville : hors de vue, et jamais trop de monde
// ---------------------------------------------------------------------------

/** Aucun homme debout ne voit ce point. */
export function isHidden(ctx: SimContext, mission: MissionState, p: Vec2): boolean {
  return !mission.units.some((u) => u.faction === 'equipe' && isActive(u)
    && distance(u.pos, p) <= COMBAT.vision.range && lineOfSight(ctx.state, ctx.map, u.pos, p));
}

/** Première case libre et cachée près d'un des points, dans l'ordre. */
export function hiddenSpot(ctx: SimContext, mission: MissionState, points: readonly Vec2[]): Vec2 | null {
  for (const p of points) {
    if (!isHidden(ctx, mission, p)) continue;
    // La case demandée peut être prise : on vérifie aussi celle qui est trouvée.
    const spot = freeSpot(ctx.state, ctx.map, p, anchor(ctx, mission));
    if (isHidden(ctx, mission, spot)) return spot;
  }
  return null;
}

/**
 * Places libres pour `wanted` arrivants. La place de l'équipe complète est toujours gardée : un renfort ou un homme
 * relevé ne fait jamais dépasser `maxUnits`. `push` : hors de vue, passants et fuyards du gang laissent la leur, puis les
 * hommes au calme des rues sans action. V3 : avec les hommes d'une mission à distance, l'équipe peut dépasser `squadMax` ;
 * demander alors hommes et ennemis ensemble, les habitants d'une maison ne sont jamais poussés dehors. V4 : toujours 0 dans un
 * lieu public. Ni la ville, ni une équipe à distance n'y entre ; `justice` y crée les siens sans demander.
 */
export function roomFor(ctx: SimContext, mission: MissionState, wanted: number, push = true): number {
  if (mission.sortie?.civic) return 0;
  // Téléphone. Un ami venu aider n'a pas sa place dans l'équipe : la sienne se compte en plus.
  const inTeam = (u: Unit) => u.faction === 'equipe' && (u.memo.visite === undefined || u.manId !== null);
  const others = mission.units.filter((u) => !inTeam(u) && isActive(u));
  // Entre deux étages d'un immeuble, ils comptent encore : ils vont revenir.
  const away = ctx.state.homes.trips?.map((t) => t.unit) ?? [], team = [...mission.units, ...away].filter((u) => inTeam(u) && isActive(u)).length;
  const room = MISSIONS.sortie.maxUnits - Math.max(MISSIONS.squadMax, team) - others.length - away.filter((u) => !inTeam(u)).length;
  if (room >= wanted || !push) return Math.min(room, wanted);
  const idle = (u: Unit) => ((u.enemy === 'passant' && u.ai?.reportIn === null) || (u.faction === 'gang' && u.ai?.mode === 'fuite') ? 1
    : u.faction === 'gang' && u.ai?.mode === 'calme' && u.ai.streetId !== mission.streetId ? 2 : 0);
  const leaving = others.filter((u) => idle(u) && isHidden(ctx, mission, u.pos))
    .sort((a, b) => idle(a) - idle(b)).slice(0, wanted - room);
  if (leaving.length) {
    noteGone(ctx.state, mission, leaving);
    mission.units = mission.units.filter((u) => !leaving.includes(u));
  }
  return Math.min(room + leaving.length, wanted);
}

/** Entrées de secours, de la plus proche à la plus lointaine : la rue entière peut être sous les yeux de l'équipe. */
export function otherEntries(ctx: SimContext, near: Vec2): Vec2[] {
  return ctx.map.streetIds.flatMap((id) => {
    const s = ctx.map.streets[id];
    return [...s.reinforcementSpawns, ...s.policeSpawns, ...s.enemySpawns, ...s.civilianSpawns];
  }).sort((a, b) => distance(a, near) - distance(b, near));
}

/** Entrées comparées pour un groupe, et pas entre deux regards sur leur chemin, en mètres. */
const COMPARED = 16, GLANCE = 1;
/** Aucun chemin. Fini : deux entrées sans chemin se comparent encore. */
const NO_WAY = Number.MAX_SAFE_INTEGER;

/** Distance à laquelle un homme parti de `from` apparaît à l'équipe en marchant vers elle, et longueur de son chemin. */
function approach(ctx: SimContext, team: readonly Unit[], from: Vec2): { seenAt: number; length: number } {
  if (!team.length) return { seenAt: 0, length: NO_WAY };
  const { state, map } = ctx, gap = (p: Vec2) => team.reduce((min, u) => Math.min(min, distance(u.pos, p)), Infinity);
  const goal = team.reduce((a, b) => (distance(b.pos, from) < distance(a.pos, from) ? b : a)).pos;
  let last = from, length = 0, seenAt: number | null = null;
  for (const next of findPath(state, map, from, goal) ?? []) {
    const leg = distance(last, next);
    for (let d = 0; d < leg && seenAt === null; d += GLANCE) {
      const p = { x: last.x + ((next.x - last.x) * d) / leg, z: last.z + ((next.z - last.z) * d) / leg };
      if (team.some((u) => distance(u.pos, p) <= COMBAT.vision.range && lineOfSight(state, map, u.pos, p))) seenAt = gap(p);
    }
    length += leg;
    last = next;
  }
  return { seenAt: seenAt ?? 0, length: length || NO_WAY };
}

/**
 * Un pas de préparation, avant que `rankEntries` ne serve : le chemin d'une entrée, puis d'une autre au pas suivant. Rien n'est retenu ni décidé
 * ici, seuls les tronçons de `geometry` sont déjà cherchés le moment venu : le classement est le même, sans tout chercher au même pas.
 */
const PREPARED = 40;
let nearby: { map: SimContext['map']; streetId: StreetId; list: Vec2[] } | null = null;
export function prepareEntries(ctx: SimContext, mission: MissionState, streetId: StreetId): void {
  const { tick } = ctx.state.time, street = ctx.map.streets[streetId];
  if (nearby?.map !== ctx.map || nearby.streetId !== streetId) {
    nearby = { map: ctx.map, streetId, list: [...new Set([...street.enemySpawns, ...street.reinforcementSpawns, ...otherEntries(ctx, rectCenter(street.captureZone))])].slice(0, PREPARED) };
  }
  const p = nearby.list[tick % nearby.list.length], team = teamOrFallen(mission);
  if (team.length) approach(ctx, team, p);
}

/**
 * Entrées de la meilleure à la pire : hors de vue et à plus de `AI.sightRange` de l'équipe, d'abord celles d'où on voit venir
 * l'homme de loin. Celles de la rue (`own`) passent devant, dans l'ordre : elle garde son front. Puis le chemin le plus court.
 * S'il n'y a rien d'assez loin, la plus lointaine.
 */
export function rankEntries(ctx: SimContext, mission: MissionState, own: readonly Vec2[], centre: Vec2): Vec2[] {
  const team = teamOrFallen(mission), { sightRange } = AI;
  const gap = (p: Vec2) => team.reduce((min, u) => Math.min(min, distance(u.pos, p)), Infinity);
  const free = [...new Set([...own, ...otherEntries(ctx, centre)])].filter((p) => isHidden(ctx, mission, p)).map((p) => ({ p, gap: gap(p) }));
  const far = free.filter((e) => e.gap >= sightRange);
  const seen = far.slice(0, COMPARED).map(({ p }) => ({ p, home: own.includes(p), ...approach(ctx, team, p) }));
  const clear = (e: (typeof seen)[number]) => e.seenAt >= sightRange / 2 && e.length <= sightRange * 2;
  const good = seen.filter(clear);
  return [
    ...good.filter((e) => e.home), ...good.filter((e) => !e.home).sort((a, b) => a.length - b.length),
    ...seen.filter((e) => !clear(e)).sort((a, b) => b.seenAt - a.seenAt || a.length - b.length),
    ...far.slice(COMPARED), ...free.filter((e) => e.gap < sightRange).sort((a, b) => b.gap - a.gap),
  ].map((e) => e.p);
}

/** Arrivée en ville : incomplète si la ville est pleine. Faux si personne n'a pu entrer : à retenter. */
function spawnHiddenGroup(
  ctx: SimContext, mission: MissionState, squad: EnemyId[], role: AiRole, spawns: readonly Vec2[],
  entryCount: number, home: Vec2, faction: 'gang' | 'police',
): boolean {
  // V3. Renfort d'une rue attaquée : comme sa garnison, jamais à bout portant.
  const ranked = faction === 'gang' && mission.kind === 'prise' ? rankEntries(ctx, mission, ctx.rng.shuffle(spawns), home) : null;
  const usable = ranked ? [] : spawns.filter((p) => isHidden(ctx, mission, p));
  const entries = usable.length ? pickEntries(ctx, mission, usable, Math.max(1, entryCount)) : [];
  const open = ranked ? [] : [...usable.filter((p) => !entries.includes(p)), ...otherEntries(ctx, home)];
  // Jamais dans le dos de l'équipe s'il y a plus loin : elle doit les voir venir.
  const team = mission.units.filter((u) => u.faction === 'equipe' && isActive(u));
  const close = (p: Vec2) => team.some((u) => distance(u.pos, p) < AI.sightRange);
  const spare = ranked ?? [...open.filter((p) => !close(p)), ...open.filter(close)];
  if (!hiddenSpot(ctx, mission, [...entries, ...spare])) return false;
  const room = roomFor(ctx, mission, squad.length);
  let first: Vec2 | null = null;
  let count = 0;
  for (let i = 0; i < room; i++) {
    const own = entries.length ? [entries[i % entries.length], ...entries] : [];
    const spot = hiddenSpot(ctx, mission, [...own, ...spare]);
    if (!spot) break;
    spawnEnemy(ctx, mission, squad[i], role, spot, home, home);
    first ??= spot;
    count++;
  }
  if (!first) return false;
  // Pas de place pour tous : les autres attendent dehors, `stepGarrison` et `stepWave` les font entrer.
  if (faction === 'gang' && (mission.kind === 'prise' || mission.kind === 'defense') && count < squad.length) {
    holdBack(mission, mission.streetId, [...heldBack(mission, mission.streetId), ...squad.slice(count).map((enemy) => ({ enemy, hp: null }))]);
  }
  ctx.emit({ type: 'reinforcements_arrived', faction, count, pos: { ...first } });
  return true;
}

/** Points d'arrivée : hors de vue de l'équipe si possible, puis le plus loin les uns des autres. */
function pickEntries(ctx: SimContext, mission: MissionState, spawns: readonly Vec2[], count: number): Vec2[] {
  const team = mission.units.filter((u) => u.faction === 'equipe' && isActive(u));
  const fromTeam = (p: Vec2) => team.reduce((min, u) => Math.min(min, distance(u.pos, p)), Infinity);
  const pool = ctx.rng.shuffle(spawns);
  let first = pool.find((p) => fromTeam(p) >= AI.sightRange);
  if (!first) first = pool.reduce((a, b) => (fromTeam(b) > fromTeam(a) ? b : a));
  const entries = [first];
  while (entries.length < Math.min(count, pool.length)) {
    const rest = pool.filter((p) => !entries.includes(p));
    const spread = (p: Vec2) => entries.reduce((min, e) => Math.min(min, distance(e, p)), fromTeam(p));
    entries.push(rest.reduce((a, b) => (spread(b) > spread(a) ? b : a)));
  }
  return entries;
}

/** Fait arriver un groupe par `entryCount` côtés. Faux seulement en ville, si personne n'a pu entrer. */
export function spawnGroup(
  ctx: SimContext, mission: MissionState, squad: EnemyId[], role: AiRole, spawns: readonly Vec2[],
  entryCount: number, home: Vec2, faction: 'gang' | 'police',
): boolean {
  if (!squad.length || !spawns.length) return true;
  if (mission.sortie) return spawnHiddenGroup(ctx, mission, squad, role, spawns, entryCount, home, faction);
  const entries = pickEntries(ctx, mission, spawns, Math.max(1, entryCount));
  squad.forEach((enemy, i) => { spawnEnemy(ctx, mission, enemy, role, entries[i % entries.length], home, home); });
  ctx.emit({ type: 'reinforcements_arrived', faction, count: squad.length, pos: { ...entries[0] } });
  return true;
}

/** Où créer l'équipage d'un véhicule : plus loin sur la chaussée, pour que sa place reste libre jusqu'à ce qu'il monte. */
export function crewSpot(pos: Vec2, heading: number): Vec2 {
  return { x: pos.x + Math.sin(heading) * 9, z: pos.z + Math.cos(heading) * 9 };
}

/** Pose un objet s'il ne tombe sur personne et sur aucun conteneur. */
export function addProp(ctx: SimContext, mission: MissionState, asset: AssetId, slot: { rect: CellRect; rot: QuarterTurn }): boolean {
  const { rect, rot } = slot;
  const covers = (p: Vec2, margin: number) => p.x > rect.cx - margin && p.x < rect.cx + rect.w + margin
    && p.z > rect.cz - margin && p.z < rect.cz + rect.d + margin;
  const used = mission.props.some((p) => p.rect.cx === rect.cx && p.rect.cz === rect.cz)
    || mission.units.some((u) => (u.life === 'actif' || u.life === 'a_terre') && covers(u.pos, 0.5))
    || mission.containers.some((c) => covers({ x: c.cell.cx + 0.5, z: c.cell.cz + 0.5 }, 0));
  if (used || (mission.sortie && !isHidden(ctx, mission, rectCenter(rect)))) return false;
  const id = newId(ctx.state);
  mission.props.push({ id, asset, rect: { ...rect }, rot, kind: ASSETS[asset].cover === 'haute' ? 'haute' : 'basse' });
  ctx.emit({ type: 'prop_added', propId: id, asset, pos: rectCenter(rect) });
  return true;
}

export function countFaction(mission: MissionState, faction: Faction): number {
  let n = 0;
  for (const u of mission.units) if (u.faction === faction && isActive(u)) n++;
  return n;
}
