/** Création des unités et des objets de mission, toujours sur des cases libres et accessibles. */
import { AI, ASSETS, ENEMIES, type SquadData } from '../../data';
import { createAiState } from '../ai';
import { createUnit } from '../combat';
import { createItem, enemyStats, manStats } from '../economy';
import { distance, headingTo, isActive, itemById, manById, newId, rectCenter } from '../query';
import type {
  AccessoryId, AiRole, AssetId, CellRect, EnemyId, EntityId, Faction, HeldWeaponId, MissionState, QuarterTurn,
  SimContext, Unit, Vec2,
} from '../types';
import { freeSpot } from './geometry';

function addUnit(ctx: SimContext, mission: MissionState, unit: Unit): Unit {
  mission.units.push(unit);
  ctx.emit({ type: 'unit_spawned', unitId: unit.id, faction: unit.faction, pos: { ...unit.pos } });
  return unit;
}

/** Point de référence de l'accessibilité : tout doit pouvoir rejoindre la sortie. */
function anchor(ctx: SimContext, mission: MissionState): Vec2 {
  return rectCenter(ctx.map.streets[mission.streetId].playerSpawn);
}

export function spawnTeam(ctx: SimContext, mission: MissionState, manIds: EntityId[], zone: CellRect, heading: number): void {
  const { state } = ctx;
  manIds.forEach((manId, i) => {
    const man = manById(state, manId);
    if (!man) return;
    // Une case sur deux, pour ne pas partir serrés.
    const rows = Math.max(1, Math.floor(zone.d / 2));
    const wanted = {
      x: Math.min(zone.cx + zone.w - 0.5, zone.cx + zone.w / 2 + 0.5 - 2 * Math.floor(i / rows)),
      z: zone.cz + 1.5 + 2 * (i % rows),
    };
    const weapon = itemById(state, man.equipment.arme);
    const accessory = itemById(state, man.equipment.accessoire);
    addUnit(ctx, mission, createUnit(ctx, {
      faction: 'equipe', manId, enemy: null, name: man.name, model: man.model,
      pos: freeSpot(state, ctx.map, wanted, anchor(ctx, mission)), heading,
      stats: manStats(state, manId),
      weapon: weapon ? (weapon.base as HeldWeaponId) : 'poings',
      accessory: accessory ? (accessory.base as AccessoryId) : null,
      dropItem: null, ai: null,
    }));
  });
}

export function spawnEnemy(
  ctx: SimContext, mission: MissionState, enemy: EnemyId, role: AiRole, wanted: Vec2, home: Vec2 | null, lookAt: Vec2,
): Unit {
  const { state, rng } = ctx;
  const data = ENEMIES[enemy];
  const pos = freeSpot(state, ctx.map, wanted, anchor(ctx, mission));
  const weapon = rng.weighted(data.weapons as Record<HeldWeaponId, number>);
  const drops = !data.boss && weapon !== 'poings' && rng.chance(data.dropChance);
  return addUnit(ctx, mission, createUnit(ctx, {
    faction: data.faction, manId: null, enemy, name: data.name, model: rng.pick(data.models),
    pos, heading: headingTo(pos, lookAt),
    stats: enemyStats(enemy), weapon, accessory: data.accessory,
    dropItem: drops ? createItem(ctx, weapon, null) : null,
    ai: createAiState(ctx, role, home ?? pos),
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

/** Fait arriver un groupe par `entryCount` côtés. */
export function spawnGroup(
  ctx: SimContext, mission: MissionState, squad: EnemyId[], role: AiRole, spawns: readonly Vec2[],
  entryCount: number, home: Vec2, faction: 'gang' | 'police',
): void {
  if (!squad.length || !spawns.length) return;
  const entries = pickEntries(ctx, mission, spawns, Math.max(1, entryCount));
  squad.forEach((enemy, i) => { spawnEnemy(ctx, mission, enemy, role, entries[i % entries.length], home, home); });
  ctx.emit({ type: 'reinforcements_arrived', faction, count: squad.length, pos: { ...entries[0] } });
}

/** Pose un objet s'il ne tombe sur personne et sur aucun conteneur. */
export function addProp(ctx: SimContext, mission: MissionState, asset: AssetId, slot: { rect: CellRect; rot: QuarterTurn }): boolean {
  const { rect, rot } = slot;
  const covers = (p: Vec2, margin: number) => p.x > rect.cx - margin && p.x < rect.cx + rect.w + margin
    && p.z > rect.cz - margin && p.z < rect.cz + rect.d + margin;
  const used = mission.props.some((p) => p.rect.cx === rect.cx && p.rect.cz === rect.cz)
    || mission.units.some((u) => (u.life === 'actif' || u.life === 'a_terre') && covers(u.pos, 0.5))
    || mission.containers.some((c) => covers({ x: c.cell.cx + 0.5, z: c.cell.cz + 0.5 }, 0));
  if (used) return false;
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
