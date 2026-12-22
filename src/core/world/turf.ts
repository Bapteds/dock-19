/** Territoire : zones de retour (planque et relais), quartiers et chefs, gangs qui changent de rue. */
import { DISTRICTS, ENEMIES, STREETS, type SquadData } from '../../data';
import { isActive, openRelays, rectDistance } from '../query';
import type {
  CellRect, DistrictId, EnemyId, GameState, GangId, MissionState, Pose, SimContext, StreetId,
} from '../types';
import { CITY } from './city';
import { DISTRICT_PLAN } from './plan';
import { squadList } from './spawn';

// ---------------------------------------------------------------------------
// Zones de retour
// ---------------------------------------------------------------------------

export interface Base { streetId: StreetId; relay: boolean; entrance: CellRect; homeZone: CellRect; vehicleSpawn: Pose }

/** La planque, puis les relais des rues tenues. */
export function openBases(state: GameState): Base[] {
  const { hideout } = CITY;
  return [
    { streetId: hideout.streetId, relay: false, entrance: hideout.entrance, homeZone: hideout.homeZone, vehicleSpawn: hideout.vehicleSpawn },
    ...openRelays(state, CITY).map((r) => ({
      streetId: r.streetId, relay: true, entrance: r.entrance, homeZone: r.homeZone, vehicleSpawn: r.vehicleSpawn,
    })),
  ];
}

const sameRect = (a: CellRect, b: CellRect) => a.cx === b.cx && a.cz === b.cz && a.w === b.w && a.d === b.d;

/** Base de la zone de retour actuelle. La planque si son relais vient d'être perdu. */
export function currentBase(state: GameState, mission: MissionState): Base {
  const bases = openBases(state);
  return bases.find((b) => sameRect(b.homeZone, mission.exitZone)) ?? bases[0];
}

/** Mètres entre l'équipe debout et ce rectangle. */
export function teamGap(mission: MissionState, r: CellRect): number {
  let gap = Infinity;
  for (const u of mission.units) if (u.faction === 'equipe' && isActive(u)) gap = Math.min(gap, rectDistance(u.pos, r));
  return gap;
}

/** `exitZone` suit l'équipe : la zone ouverte la plus proche. Relais perdu : la suivante, sans punition. */
export function stepExit(ctx: SimContext, mission: MissionState): void {
  let best: Base | null = null, gap = Infinity;
  for (const base of openBases(ctx.state)) {
    const d = teamGap(mission, base.homeZone);
    if (d < gap) { best = base; gap = d; }
  }
  if (best && !sameRect(best.homeZone, mission.exitZone)) mission.exitZone = { ...best.homeZone };
}

// ---------------------------------------------------------------------------
// Quartiers
// ---------------------------------------------------------------------------

const districtOf = (streetId: StreetId): DistrictId => STREETS[streetId].district;

/** Part du délai entre deux contre-attaques. */
export function attackDelayMult(state: GameState, streetId: StreetId): number {
  const id = districtOf(streetId);
  return state.districts[id].controlled ? DISTRICTS[id].controlledAttackMult : 1;
}

/** Rue du joueur depuis cet instant. */
export function noteCapture(ctx: SimContext, streetId: StreetId): void {
  const id = districtOf(streetId);
  const district = ctx.state.districts[id];
  if (DISTRICT_PLAN[id].bossStreet === streetId) district.bossBeaten = true;
  if (district.bossBeaten && !district.controlled) {
    district.controlled = true;
    ctx.emit({ type: 'district_controlled', districtId: id });
  }
  if (ctx.map.relays.some((r) => r.streetId === streetId)) ctx.emit({ type: 'relay_opened', streetId });
}

/** Rue perdue : le quartier échappe au clan avec la dernière. */
export function noteLoss(ctx: SimContext, streetId: StreetId): void {
  const { state } = ctx;
  const id = districtOf(streetId);
  if (!state.districts[id].controlled || DISTRICT_PLAN[id].streets.some((s) => state.streets[s].owner === 'joueur')) return;
  state.districts[id].controlled = false;
  ctx.emit({ type: 'district_lost', districtId: id });
}

// ---------------------------------------------------------------------------
// Gangs
// ---------------------------------------------------------------------------

/** Gang du quartier, quel que soit celui qui tient la rue aujourd'hui. */
export const nativeGang = (streetId: StreetId): GangId => DISTRICT_PLAN[districtOf(streetId)].gang;

/** Un homme simple de ce gang, tiré dans sa première rue. */
function simpleMan(ctx: SimContext, gang: GangId): EnemyId {
  const plan = Object.values(DISTRICT_PLAN).find((d) => d.gang === gang)!;
  const pool = Object.fromEntries(Object.entries(STREETS[plan.streets[0]].gang).filter(([id]) => !ENEMIES[id as EnemyId].boss));
  return ctx.rng.weighted(pool as Record<EnemyId, number>);
}

export function gangSquad(ctx: SimContext, gang: GangId, count: number): EnemyId[] {
  return Array.from({ length: count }, () => simpleMan(ctx, gang));
}

/**
 * Hommes d'un groupe de cette rue. Le chef battu ne revient pas. Rue passée à un autre gang : même taille, avec ses
 * hommes simples. Aucun tirage tant que la rue est à son gang d'origine.
 */
export function streetSquad(ctx: SimContext, streetId: StreetId, squad: SquadData, mult = 1): EnemyId[] {
  const { state } = ctx;
  const { gang } = state.streets[streetId];
  const native = gang === nativeGang(streetId);
  const list = squadList(squad, mult)
    .filter((id) => !ENEMIES[id].boss || (native && !state.districts[districtOf(streetId)].bossBeaten));
  return native ? list : gangSquad(ctx, gang, list.length);
}

/** Fin d'une guerre : `city` passe après `world`, on la lit donc au pas suivant. */
export function stepClashes(ctx: SimContext): void {
  const { state } = ctx;
  for (const e of ctx.lastEvents) {
    if (e.type !== 'clash_ended') continue;
    const street = state.streets[e.streetId];
    if (street.owner !== 'gang' || street.gang === e.winner) continue;
    street.gang = e.winner;
    const front = state.mission?.sortie?.fronts[e.streetId];
    if (!front || !state.mission) continue;
    front.deployed = false;
    front.refillAt = state.mission.elapsed;
  }
}
