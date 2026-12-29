/** Territoire : zones de retour (planque et relais), quartiers et chefs, gangs qui changent de rue. */
import { DISTRICTS, ENEMIES, STREETS, type SquadData } from '../../data';
import { hideoutsOf } from '../property';
import { openRelays, rectDistance, nearestStreet } from '../query';
import type {
  CellRect, DistrictId, EnemyId, GameState, GangId, MissionState, Pose, SimContext, StreetId,
} from '../types';
import { CITY } from './city';
import { DISTRICT_PLAN } from './plan';
import { holdBack } from './reserve';
import { isComing, isOnHisOwn, ownTeam, squadList } from './spawn';

// ---------------------------------------------------------------------------
// Zones de retour
// ---------------------------------------------------------------------------

/** `propertyId` : bien du joueur qui sert de planque (V3). Il compte comme un relais : on y part, on y rentre. */
export interface Base { propertyId: string | null; /** Sa rue à prendre, ou la plus proche. */ streetId: StreetId; relay: boolean; entrance: CellRect; homeZone: CellRect; vehicleSpawn: Pose }

/** La planque, les relais des rues tenues, puis les biens qui servent de planque. Même rue : la première de la liste. */
export function openBases(state: GameState): Base[] {
  const { hideout } = CITY;
  return [
    { propertyId: null, streetId: hideout.streetId, relay: false, entrance: hideout.entrance, homeZone: hideout.homeZone, vehicleSpawn: hideout.vehicleSpawn },
    ...openRelays(state, CITY).map((r) => ({
      propertyId: null, streetId: r.streetId, relay: true, entrance: r.entrance, homeZone: r.homeZone, vehicleSpawn: r.vehicleSpawn,
    })),
    ...hideoutsOf(state).flatMap((id): Base[] => {
      const p = CITY.properties.find((o) => o.id === id);
      if (!p) return [];
      // Le trottoir devant la porte, sans sortir de la zone de retour.
      const entrance = { cx: Math.max(p.homeZone.cx, Math.floor(p.door.x) - 1), cz: Math.max(p.homeZone.cz, Math.floor(p.door.z) - 1), w: 3, d: 3 };
      return [{ propertyId: id, streetId: p.streetId ?? nearestStreet(CITY, p.door), relay: true, entrance, homeZone: p.homeZone, vehicleSpawn: p.vehicleSpawn }];
    }),
  ];
}

const sameRect = (a: CellRect, b: CellRect) => a.cx === b.cx && a.cz === b.cz && a.w === b.w && a.d === b.d;

/** Base de la zone de retour actuelle. La planque si son relais vient d'être perdu. */
export function currentBase(state: GameState, mission: MissionState): Base {
  const bases = openBases(state);
  return bases.find((b) => sameRect(b.homeZone, mission.exitZone)) ?? bases[0];
}

/** Mètres entre l'équipe debout et ce rectangle. `skip` : ceux qui ne comptent pas. */
export function teamGap(mission: MissionState, r: CellRect, skip = isComing): number {
  let gap = Infinity;
  for (const u of ownTeam(mission)) if (!skip(u)) gap = Math.min(gap, rectDistance(u.pos, r));
  return gap;
}

/** `exitZone` suit l'équipe, sans ceux venus par téléphone : la zone ouverte la plus proche. Relais perdu : la suivante, sans punition. */
export function stepExit(ctx: SimContext, mission: MissionState): void {
  let best: Base | null = null, gap = Infinity;
  for (const base of openBases(ctx.state)) {
    const d = teamGap(mission, base.homeZone, isOnHisOwn);
    // Deux zones se touchent (un bien à côté de la planque) : on garde celle d'où il est parti.
    if (d < gap || (d === gap && sameRect(base.homeZone, mission.exitZone))) { best = base; gap = d; }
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

/** Le joueur tient toutes les rues à prendre de ce quartier. Ce n'est pas `controlled`, qui dit que le chef est battu. */
export const isWhollyHeld = (state: GameState, streetId: StreetId): boolean => DISTRICT_PLAN[districtOf(streetId)].streets.every((s) => state.streets[s].owner === 'joueur');
export const sameDistrict = (a: StreetId, b: StreetId): boolean => districtOf(a) === districtOf(b);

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
export const nativeGang = (streetId: StreetId): GangId => DISTRICT_PLAN[districtOf(streetId)].gang!;

/** Un homme simple de ce gang, tiré dans la première rue de son quartier : celui de `streetId` s'il est à lui, sinon le premier qu'il tient. */
function simpleMan(ctx: SimContext, gang: GangId, streetId?: StreetId): EnemyId {
  const here = streetId === undefined ? null : DISTRICT_PLAN[districtOf(streetId)], plan = here?.gang === gang ? here : Object.values(DISTRICT_PLAN).find((d) => d.gang === gang && d.streets.length > 0)!;
  const pool = Object.fromEntries(Object.entries(STREETS[plan.streets[0]].gang).filter(([id]) => !ENEMIES[id as EnemyId].boss));
  return ctx.rng.weighted(pool as Record<EnemyId, number>);
}

/** `streetId` : la rue visée. Un gang qui tient deux quartiers y envoie les hommes de celui-là. */
export function gangSquad(ctx: SimContext, gang: GangId, count: number, streetId?: StreetId): EnemyId[] {
  return Array.from({ length: count }, () => simpleMan(ctx, gang, streetId));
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
  return native ? list : gangSquad(ctx, gang, list.length, streetId);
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
    holdBack(state.mission, e.streetId, []);
    front.refillAt = state.mission.elapsed;
  }
}
