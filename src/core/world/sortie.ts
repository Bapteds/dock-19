/**
 * Ville ouverte : sortie libre depuis la planque, actions sur place, retour. Règles : docs/GDD.md, « Ville ouverte ».
 * Les habitants, les caisses et le nettoyage sont dans `population.ts`.
 */
import { ACTIONS, AI, ENEMIES, MISSIONS, STREETS } from '../../data';
import { giveOrder } from '../combat';
import { isManAvailable } from '../economy';
import { distance, inRect, isActive, isChiefDown, newId, rectCenter, rectDistance, streetAt, unitById, frontPoint } from '../query';
import { byWheel, storeVehicle, takeVehicle } from '../traffic';
import {
  PLAYER_ID, STREET_IDS,
  type ActionKind, type BuildingPlacement, type CellRect, type GameEvent, type GameState, type MissionOutcome, type MissionState, type Place, type Pose, type RejectReason,
  type SimContext, type StreetFront, type StreetId, type Unit, type Vec2, type WorldCommand,
} from '../types';
import { recallArrivals } from './arrivals';
import { unloadVan } from './prizes';
import { actionOver, isNewAction, settleAction, stepTriggers } from './actions';
import { CITY } from './city';
import {
  OBJECTIVES, captureStreet, goLoud, loseStreet, scheduleAttack, setStage, sweepLoot,
} from './missions';
import { recallTrips } from './home/trips';
import { leaveHome } from './home/active';
import { isPatrol } from './patrol';
import { homeWindow, windowFor } from './window';
import { populate, stepPopulation } from './population';
import { isTargeted } from './remote';
import { CHIEF_GUARDS, CHIEF_NOTES, chiefFirst, isChief, isLate, makeRoom, missChief, openEntry, stepChief } from './chief';
import { type Held, crowdExtra, heldBack, holdBack } from './reserve';
import { siteSpot } from './sites';
import { isAtShop } from './shops';
import { hiddenSpot, isGuest, ownTeam, prepareEntries, rankEntries, roomFor, spawnEnemy, spawnTeam, squadList, teamOrFallen } from './spawn';
import { type Base, currentBase, nativeGang, openBases, stepExit, streetSquad, teamGap } from './turf';

type SortieCommand = Extract<WorldCommand, { type: 'call_men' | 'send_home' | 'defend_now' }>;

const standingTeam = (mission: MissionState): Unit[] => ownTeam(mission);

// ---------------------------------------------------------------------------
// Départ et retour
// ---------------------------------------------------------------------------

/** `propertyId` : ce bien précis, même si une autre base est dans sa rue. Sinon, la première base de la rue. */
function startBase(state: GameState, streetId: StreetId, propertyId?: string): Base | null {
  return openBases(state).find((b) => (propertyId === undefined ? b.streetId === streetId : b.propertyId === propertyId)) ?? null;
}

/**
 * Planque, relais d'une rue tenue, ou bien qui sert de planque. Une voiture du garage part de la planque ou d'un bien, où
 * qu'elle dorme : on la lui amène. Jamais d'un relais.
 */
export function checkSortieStart(state: GameState, streetId: StreetId, vehicleId?: number, propertyId?: string): RejectReason | null {
  const base = startBase(state, streetId, propertyId);
  if (!base) return 'introuvable';
  return vehicleId === undefined || ((base.propertyId !== null || !base.relay) && state.garage.some((v) => v.id === vehicleId)) ? null : 'introuvable';
}

function newFront(): StreetFront {
  return { gangMorale: AI.gangMoraleStart, reinforcements: { left: 0, nextAt: null }, deployed: false, refillAt: null };
}

/**
 * V3. Sortie du personnage : lui et ceux qui le suivent. Même contrôles que `start_mission`, sans exiger d'homme.
 * `propertyId` : partir de ce bien, un de `property.hideoutsOf`. `streetId` ne compte alors plus.
 */
export function checkOuting(
  state: GameState, streetId: StreetId, followerIds: number[], vehicleId?: number, propertyId?: string,
): RejectReason | null {
  if (new Set(followerIds).size !== followerIds.length || followerIds.some((id) => !state.men.some((m) => m.id === id))) return 'equipe_invalide';
  if (followerIds.some((id) => !isManAvailable(state, id))) return 'homme_indisponible';
  return checkSortieStart(state, streetId, vehicleId, propertyId);
}
export function startOuting(ctx: SimContext, streetId: StreetId, followerIds: number[], vehicleId?: number, propertyId?: string): void {
  startSortie(ctx, [PLAYER_ID, ...followerIds], streetId, vehicleId, true, propertyId);
}

/** Un front par rue à prendre, au début d'une sortie. */
export const newFronts = (): Record<StreetId, StreetFront> => Object.fromEntries(STREET_IDS.map((id) => [id, newFront()]));
/** Sortie vide, partout la même : de la planque, ou d'un lieu public (`civics.ts`). `door` : point de départ. */
export function newSortie({ state, map }: SimContext, streetId: StreetId, door: Vec2, exitZone: CellRect, player: boolean): MissionState {
  return {
    id: newId(state), kind: 'sortie', streetId, stage: 'approche', elapsed: 0,
    sortie: {
      actionStartedAt: null, actions: [], notable: false, policeMet: false,
      fronts: newFronts(),
      shopId: null, vehicleId: null, dropoff: null, player, squad: null, civic: null,
    },
    area: homeWindow(map), exitZone, captureZone: null,
    units: [], containers: [], props: [], fires: [], smokes: [], objectives: [],
    reinforcements: { left: 0, nextAt: null }, gangMorale: AI.gangMoraleStart,
    loot: { money: 0, materials: 0, items: [] },
    outcome: null,
    memo: { lieu_x: door.x, lieu_z: door.z, tenue: 0, police_a: null, police_niveau: 0, passants: '' },
  };
}

export function startSortie(
  ctx: SimContext, manIds: number[], from: StreetId, vehicleId?: number, player = false, propertyId?: string,
): void {
  const { state, map } = ctx;
  const base = startBase(state, from, propertyId)!, { streetId } = base;
  const mission = newSortie(ctx, streetId, rectCenter(base.entrance), { ...base.homeZone }, player);
  state.mission = mission;
  state.police.unseenFor = Math.min(0, state.police.unseenFor);
  spawnTeam(ctx, mission, manIds, base.entrance, 0, base.homeZone);
  if (vehicleId !== undefined) driveOut(ctx, mission, vehicleId, base.propertyId ? base.vehicleSpawn : map.hideout.vehicleSpawn);
  populate(ctx, mission);
  ctx.emit({ type: 'mission_started', kind: 'sortie', streetId });
  ctx.emit({ type: 'mission_stage', stage: mission.stage });
}

/** L'équipe part à bord, le personnage ou le plus débrouillard au volant. Les hommes en trop restent devant la porte. Pas de place : à pied. */
function driveOut(ctx: SimContext, mission: MissionState, vehicleId: number, from: Pose): void {
  const crew = standingTeam(mission).sort(byWheel);
  takeVehicle(ctx, vehicleId, from, crew);
}

/** Retour (`extract`) ou équipe entière à terre. Une action en cours doit être finie avant. */
export function endSortie(ctx: SimContext, mission: MissionState, outcome: MissionOutcome): void {
  const sortie = mission.sortie!;
  leaveHome(ctx);
  // Ceux qui changeaient d'étage comptent au bilan.
  recallTrips(ctx);
  recallArrivals(ctx, mission);
  // Ses voitures laissées devant la planque ou un relais sont rangées, même si elle rentre à pied. Celle du retour d'abord.
  const homes = [mission.exitZone, ...openBases(ctx.state).map((b) => b.homeZone)];
  for (const zone of homes) {
    for (const v of ctx.state.traffic.vehicles) if (v.role === 'equipe' && inRect(v.pos, zone)) { unloadVan(ctx, v); storeVehicle(ctx, v); }
  }
  // Le personnage est tombé : ses hommes à terre s'en sortent, `economy` les compte blessés graves.
  const spared = isChiefDown(ctx.state);
  for (const u of mission.units) {
    // Les hommes d'une mission à distance ne rentrent pas avec lui : leur sort appartient à `combat/remote`.
    if (u.faction !== 'equipe' || isGuest(u)) continue;
    const home = inRect(u.pos, mission.exitZone);
    if (isActive(u) && home) leave(ctx, u);
    else if (u.life === 'a_terre' && !home && !spared) u.life = 'mort';
  }
  setStage(ctx, mission, 'terminee');
  mission.kind = 'sortie';
  const result = outcome === 'defaite' ? 'defaite' : sortie.actions.some((a) => a.outcome === 'victoire') ? 'victoire' : 'repli';
  mission.outcome = result;
  ctx.emit({ type: 'mission_ended', kind: 'sortie', streetId: mission.streetId, outcome: result, quiet: sortie.player || !sortie.notable });
}

function leave(ctx: SimContext, u: Unit): void {
  u.life = 'parti';
  ctx.emit({ type: 'unit_left', unitId: u.id, faction: u.faction, pos: { ...u.pos } });
}

/** Tout ce qui mérite un bilan au retour. */
export function noteEvents(ctx: SimContext, mission: MissionState, events: readonly GameEvent[]): void {
  const { sortie } = mission;
  if (!sortie) return;
  sortie.policeMet ||= mission.units.some((u) => isPatrol(mission, u));
  if (sortie.notable) return;
  const mine = (id: number | null) => unitById(ctx.state, id)?.faction === 'equipe';
  sortie.notable = sortie.policeMet || sortie.actionStartedAt !== null || events.some((e) => {
    switch (e.type) {
      case 'shot': return e.faction === 'equipe';
      case 'melee': return e.targetId !== null && mine(e.attackerId);
      case 'unit_hit': case 'unit_down': return e.faction === 'equipe';
      case 'search_finished': return true;
      case 'vehicle_boarded': return e.stolen && mine(e.unitId);
      default: return false;
    }
  });
}

// ---------------------------------------------------------------------------
// Commandes
// ---------------------------------------------------------------------------

export function checkSortieCommand(state: GameState, c: SortieCommand): RejectReason | null {
  const mission = state.mission;
  if (!mission?.sortie || mission.outcome) return 'mauvaise_phase';
  switch (c.type) {
    case 'call_men': {
      const { manIds } = c;
      const out = mission.units.filter((u) => u.faction === 'equipe' && !isGuest(u) && (u.life === 'actif' || u.life === 'a_terre')).length;
      if (!manIds.length || new Set(manIds).size !== manIds.length || out + manIds.length > MISSIONS.squadMax) return 'equipe_invalide';
      for (const id of manIds) {
        if (!state.men.some((m) => m.id === id)) return 'introuvable';
        // Déjà sorti, même rentré ou mort : la planque ne soigne pas pendant la sortie.
        if (!isManAvailable(state, id) || mission.units.some((u) => u.manId === id)) return 'homme_indisponible';
      }
      return null;
    }
    case 'send_home': {
      const units = standingTeam(mission);
      const going = units.filter((u) => c.unitIds.includes(u.id));
      if (!going.length || going.length !== c.unitIds.length) return 'introuvable';
      if (going.some((u) => !inRect(u.pos, mission.exitZone))) return 'hors_de_portee';
      // Le personnage rentre par `extract`, avec tout le monde.
      return going.length < units.length && !going.some((u) => u.manId === PLAYER_ID) ? null : 'equipe_invalide';
    }
    case 'defend_now': {
      const street = state.streets[c.streetId];
      if (street.owner !== 'joueur') return 'rue_non_tenue';
      if (!street.attack?.warned) return 'pas_encore_disponible';
      if (isTargeted(state, { type: 'rue', streetId: c.streetId }, 'defendre')) return 'deja_fait';
      if (mission.sortie.actionStartedAt !== null) return 'pas_au_calme';
      return inActionRange(mission, c.streetId) ? null : 'hors_de_portee';
    }
  }
}

export function applySortieCommand(ctx: SimContext, c: SortieCommand): void {
  const { state, map } = ctx;
  const mission = state.mission!;
  switch (c.type) {
    case 'call_men': {
      // Au relais si un homme y attend, sinon à la planque.
      const current = currentBase(state, mission);
      const { entrance, homeZone } = teamGap(mission, current.entrance) <= ACTIONS.relais.radius ? current : map.hideout;
      spawnTeam(ctx, mission, c.manIds, entrance, 0, homeZone);
      break;
    }
    case 'send_home':
      for (const u of mission.units) {
        if (!c.unitIds.includes(u.id)) continue;
        const carried = unitById(state, u.carrying);
        if (carried) leave(ctx, carried);
        leave(ctx, u);
      }
      break;
    case 'defend_now':
      // `stepSortie` lance la défense dès que l'heure est passée.
      state.streets[c.streetId].attack!.at = state.time.now;
      break;
  }
}

// ---------------------------------------------------------------------------
// Lieux
// ---------------------------------------------------------------------------

/** Un homme debout est autour de la zone de cette rue : il participe à la prise ou à la défense. */
export function inActionRange(mission: MissionState, streetId: StreetId): boolean {
  const centre = rectCenter(CITY.streets[streetId].captureZone);
  return standingTeam(mission).some((u) => distance(u.pos, centre) <= MISSIONS.sortie.actionRange);
}

/** Le local à business de cette rue. null : une rue des quartiers neufs n'en a pas, elle rapporte par son revenu, ses commerces et son relais. */
export function lotOf(streetId: StreetId): BuildingPlacement | null {
  return CITY.buildings.find((b) => b.businessLot === streetId) ?? null;
}

/** Récolter, ouvrir ou améliorer un business en ville : au calme, un homme debout devant le local. */
export function checkOnSite(state: GameState, streetId: StreetId): RejectReason | null {
  const mission = state.mission;
  if (!mission?.sortie || mission.outcome || mission.sortie.civic) return 'mauvaise_phase';
  const lot = lotOf(streetId);
  if (!lot) return 'introuvable';
  if (!standingTeam(mission).some((u) => rectDistance(u.pos, lot.rect) <= MISSIONS.sortie.interactDistance)) return 'hors_de_portee';
  return mission.kind === 'sortie' && mission.stage === 'approche' ? null : 'pas_au_calme';
}

/** Lieux où l'on peut agir pendant une sortie. Vide hors sortie. Pure : pour l'interface. */
export function placesOf(state: GameState): Place[] {
  const mission = state.mission;
  if (!mission?.sortie || mission.outcome || mission.sortie.civic) return [];
  const { heist, hideout, streets } = CITY;
  const team = standingTeam(mission);
  const door = { x: heist.doors[0].cx + 0.5, z: heist.doors[0].cz + 0.5 };
  const reach = MISSIONS.sortie.interactDistance;
  const places: Place[] = [
    { kind: 'planque', streetId: hideout.streetId, pos: rectCenter(hideout.entrance), near: team.some((u) => inRect(u.pos, hideout.homeZone)) },
    {
      kind: 'epicerie', streetId: heist.streetId, pos: door,
      near: team.some((u) => inRect(u.pos, heist.interior) || distance(u.pos, door) <= reach),
    },
  ];
  for (const streetId of CITY.streetIds) {
    const { owner, attack } = state.streets[streetId];
    if (owner === 'joueur') {
      const lot = lotOf(streetId);
      if (lot) places.push({
        kind: 'local', streetId, pos: frontPoint(lot, 1),
        near: team.some((u) => rectDistance(u.pos, lot.rect) <= reach),
      });
      if (attack?.warned) {
        places.push({ kind: 'rue', streetId, pos: rectCenter(streets[streetId].captureZone), near: inActionRange(mission, streetId) });
      }
    } else {
      const zone = streets[streetId].captureZone;
      places.push({ kind: 'rue', streetId, pos: rectCenter(zone), near: team.some((u) => inRect(u.pos, zone)) });
    }
  }
  for (const base of openBases(state)) {
    if (!base.relay) continue;
    places.push({ kind: 'relais', ...(base.propertyId ? { ref: base.propertyId } : {}), streetId: base.streetId, pos: rectCenter(base.entrance), near: team.some((u) => inRect(u.pos, base.homeZone)) });
  }
  for (const site of CITY.sites) {
    if (!state.unlocks.includes(site.id)) continue;
    const at = siteSpot(site);
    places.push({
      kind: 'site', ref: site.id, streetId: site.streetId, pos: at,
      near: team.some((u) => (!site.towerId && inRect(u.pos, site.interior)) || distance(u.pos, at) <= reach),
    });
  }
  if (state.unlocks.includes('racket')) {
    for (const shop of CITY.shops) places.push({ kind: 'commerce', ref: shop.id, streetId: shop.streetId, pos: { ...shop.door }, near: isAtShop(mission, shop) });
  }
  for (const e of state.city.events) {
    places.push({ kind: 'evenement', ref: String(e.id), streetId: e.streetId, pos: { ...e.pos }, near: team.some((u) => distance(u.pos, e.pos) <= reach) });
  }
  const { dropoff } = mission.sortie;
  if (mission.kind === 'livraison' && dropoff) {
    places.push({ kind: 'livraison', streetId: mission.streetId, pos: rectCenter(dropoff), near: team.some((u) => inRect(u.pos, dropoff)) });
  } else if (mission.kind === 'sortie' && state.unlocks.includes('livraison') && state.time.now >= state.jobs.deliveryAt) {
    const base = currentBase(state, mission);
    places.push({ kind: 'livraison', streetId: base.streetId, pos: { ...base.vehicleSpawn.pos }, near: teamGap(mission, base.homeZone) <= reach });
  }
  return places;
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

/** Notes d'une action, effacées au début de la suivante. */
const ACTION_NOTES = ['dispute', 'vague', 'vague_finie', 'braquage_a', 'alarme', 'sorti_de_zone', 'marche', 'parle', 'refus', 'vague_attend', ...CHIEF_NOTES];

/** `at` : lieu de l'action, pour celles de la V2. */
export function startAction(ctx: SimContext, mission: MissionState, kind: ActionKind, streetId: StreetId, at?: Vec2): void {
  const sortie = mission.sortie!;
  const { heist, streets } = ctx.map;
  mission.kind = kind;
  mission.streetId = streetId;
  mission.captureZone = kind === 'prise' || kind === 'defense' ? { ...streets[streetId].captureZone } : null;
  mission.objectives = OBJECTIVES[kind]();
  sortie.actionStartedAt = mission.elapsed;
  // Tout de suite : un retour dans la foulée doit montrer un bilan.
  sortie.notable = true;

  const { memo } = mission;
  for (const key of ACTION_NOTES) delete memo[key];
  memo.tenue = 0;
  const target = at ?? (kind === 'braquage' ? doorPos(heist.doors[0]) : rectCenter(streets[streetId].captureZone));
  memo.lieu_x = target.x;
  memo.lieu_z = target.z;

  const front = sortie.fronts[streetId];
  front.gangMorale = AI.gangMoraleStart;
  front.reinforcements = {
    left: kind === 'prise' ? STREETS[streetId].reinforcementWaves : kind === 'defense' ? MISSIONS.defense.waves : 0,
    nextAt: kind === 'defense' ? mission.elapsed + MISSIONS.reinforcementDelay : null,
  };
  ctx.emit({ type: 'action_started', kind, streetId });
  if (kind === 'defense') goLoud(ctx, mission);
}

/** Conséquences sur la rue ou l'épicerie, puis retour à la balade. Ni `outcome`, ni butin, ni hommes. */
export function endAction(ctx: SimContext, mission: MissionState, outcome: MissionOutcome): void {
  const { state, rng } = ctx;
  const sortie = mission.sortie!;
  const { streetId } = mission;
  const kind = mission.kind as ActionKind;
  const money = settleAction(ctx, mission, outcome);
  // Avant `street_lost` : `economy` y reconnaît une défense perdue et ne la compte pas deux fois.
  sortie.actions.push({
    kind, streetId, outcome, duration: mission.elapsed - (sortie.actionStartedAt ?? mission.elapsed), money, influence: 0, settled: false,
  });
  const front = sortie.fronts[streetId];
  front.reinforcements = { left: 0, nextAt: null };
  if (kind === 'braquage') {
    state.heist.availableAt = state.time.now + MISSIONS.braquage.cooldown;
    if (outcome === 'victoire') state.heist.done++;
  } else if (isNewAction(kind)) {
    Object.assign(sortie, { shopId: null, vehicleId: null, dropoff: null });
  } else if (outcome === 'victoire') {
    sweepLoot(ctx, mission);
    if (kind === 'prise') {
      captureStreet(ctx, streetId);
      front.deployed = false;
      front.refillAt = null;
    } else {
      const [min, max] = MISSIONS.defense.interval;
      scheduleAttack(ctx, streetId, rng.range(min, max));
      holdBack(mission, streetId, []);
      ctx.emit({ type: 'street_defended', streetId });
    }
  } else if (kind === 'defense') {
    loseStreet(ctx, streetId);
  }
  for (const o of mission.objectives) delete mission.memo[`texte_${o.id}`];
  mission.kind = 'sortie';
  mission.objectives = [];
  mission.captureZone = null;
  sortie.actionStartedAt = null;
  mission.memo.alerte_a = mission.elapsed;
  ctx.emit({ type: 'action_ended', kind, streetId, outcome });
}

const doorPos = (door: { cx: number; cz: number }): Vec2 => ({ x: door.cx + 0.5, z: door.cz + 0.5 });

/** Fin de l'action en cours, tant qu'il reste un homme debout. */
export function checkAction(ctx: SimContext, mission: MissionState): void {
  if (mission.kind === 'sortie') return;
  const door = doorPos(ctx.map.heist.doors[0]);
  const near = mission.kind === 'braquage'
    ? standingTeam(mission).some((u) => distance(u.pos, door) <= MISSIONS.sortie.actionRange)
    : inActionRange(mission, mission.streetId);
  const over = isNewAction(mission.kind) ? actionOver(ctx, mission) : near ? null : 'repli';
  if (mission.objectives.every((o) => o.done || o.optional)) endAction(ctx, mission, 'victoire');
  else if (over) endAction(ctx, mission, over);
  else return;
  // Une prise qui enchaîne commence au même pas : une seule annonce, un seul son.
  enterZone(ctx, mission);
}

/** Un homme debout, à pied, dans la zone d'une rue du gang débloquée : la prise commence. */
function enterZone(ctx: SimContext, mission: MissionState): void {
  const { streets, unlocks } = ctx.state;
  if (!unlocks.includes('prise_rue')) return;
  const team = standingTeam(mission);
  for (const id of ctx.map.streetIds) {
    if (streets[id].owner !== 'gang' || !unlocks.includes(id)) continue;
    if (!team.some((u) => u.vehicleId === null && inRect(u.pos, ctx.map.streets[id].captureZone))) continue;
    startAction(ctx, mission, 'prise', id);
    return;
  }
}

/** Le reste de la garnison sort, une fois, peu après le début de la prise. S'il manque des places, le chef et deux gardes d'abord, les autres dès qu'il y en a. */
function stepGarrison(ctx: SimContext, mission: MissionState): void {
  const { streetId } = mission;
  const sortie = mission.sortie!;
  const front = sortie.fronts[streetId];
  if (mission.kind !== 'prise') return;
  // Déjà sortie : seuls reviennent ceux qui étaient rentrés pendant que l'équipe était loin.
  const again = front.deployed;
  if (again) {
    missChief(ctx, mission);
    stepChief(ctx, mission);
  }
  const held = heldBack(mission, streetId);
  if (again && !held.length) return;
  // V3. Les hommes d'une attaque à distance se battent déjà contre cette garnison.
  if (isTargeted(ctx.state, { type: 'rue', streetId }, 'attaquer', true)) {
    front.deployed = true;
    return;
  }
  if (mission.elapsed < (sortie.actionStartedAt ?? 0) + MISSIONS.sortie.garrisonDelay) {
    prepareEntries(ctx, mission, streetId);
    return;
  }
  const street = ctx.map.streets[streetId];
  const native = ctx.state.streets[streetId].gang === nativeGang(streetId);
  const squad = again ? held.map((h) => h.enemy) : streetSquad(ctx, streetId, STREETS[streetId].gang);
  let extra = 0;
  if (!again) {
    for (const enemy of squadList(STREETS[streetId].watch)) {
      // Rue passée à un autre gang : ses hommes ne sont pas ceux de la liste, seul le nombre compte.
      const i = Math.max(squad.indexOf(enemy), native ? -1 : 0);
      if (i >= 0) squad.splice(i, 1);
    }
    const before = squad.length;
    for (let i = crowdExtra(mission, streetId); i > 0; i--) squad.push(...streetSquad(ctx, streetId, STREETS[streetId].crowded!.squad));
    extra = squad.length - before;
  }
  let men: Held[] = again ? held : squad.map((enemy) => ({ enemy, hp: null }));
  let room = roomFor(ctx, mission, men.length), need = 1;
  const chief = men.some((h) => isChief(h.enemy));
  if (room < men.length && chief) {
    men = chiefFirst(men);
    need = Math.min(CHIEF_GUARDS + 1, men.length);
    room = makeRoom(ctx, mission, room, need);
  }
  // Ville pleine : on réessaie au pas suivant, sans chercher d'entrée.
  if (men.length && room < need) return;
  const centre = rectCenter(street.captureZone);
  const west = rectCenter(street.playerSpawn);
  const entries = rankEntries(ctx, mission, [...street.enemySpawns, ...street.reinforcementSpawns], centre);
  const team = teamOrFallen(mission);
  // Un poste assez loin garde son homme ; les autres arrivent en marchant sur la zone.
  const posts = entries.filter((p) => street.enemySpawns.includes(p) && team.every((u) => distance(u.pos, p) >= AI.sightRange));
  let first: Vec2 | null = null;
  let count = 0;
  for (const { enemy, hp } of men.slice(0, room)) {
    let spot: Vec2 | null = null;
    while (!spot && posts.length) spot = hiddenSpot(ctx, mission, [posts.shift()!]);
    const role = spot ? 'garde' : 'assaut';
    spot ??= hiddenSpot(ctx, mission, entries) ?? (isChief(enemy) && isLate(mission) ? openEntry(ctx, mission, centre) : null);
    if (!spot) break;
    const u = spawnEnemy(ctx, mission, enemy, role, spot, role === 'garde' ? null : centre, role === 'garde' ? west : centre, streetId);
    if (hp !== null) u.hp = Math.min(u.hp, hp);
    if (isChief(enemy)) delete mission.memo.chef_attend;
    first ??= spot;
    count++;
  }
  // Personne n'a pu entrer sans être vu : on réessaie au pas suivant.
  if (men.length && !first) return;
  front.deployed = true;
  // Ceux qui n'ont pas eu de place attendent la suivante, avec les guetteurs pas encore revenus à leur poste. Un chef rentré plus tôt est déjà compté avec la garnison.
  holdBack(mission, streetId, [...men.slice(count), ...(again ? [] : held.filter((h) => !isChief(h.enemy)))]);
  // Lu par l'interface : combien sont venus parce que l'équipe est nombreuse.
  if (extra > 0) Object.assign(mission.memo, { nombre: Math.min(extra, count), nombre_a: mission.elapsed });
  if (first) ctx.emit({ type: 'reinforcements_arrived', faction: 'gang', count, pos: { ...first } });
}

// ---------------------------------------------------------------------------
// Déroulé
// ---------------------------------------------------------------------------

/** En balade, l'alerte retombe : sinon les hommes courent et tirent à vue pour toujours. */
function stepCalm(ctx: SimContext, mission: MissionState): void {
  if (mission.stage !== 'action') return;
  const { memo } = mission;
  const alert = typeof memo.police_a === 'number'
    || mission.units.some((u) => (u.faction === 'gang' || u.faction === 'police') && isActive(u) && u.ai?.mode === 'combat');
  if (alert) memo.alerte_a = mission.elapsed;
  else if (mission.elapsed - Number(memo.alerte_a ?? 0) >= MISSIONS.sortie.calmDelay) setStage(ctx, mission, 'approche');
}

/** À terre à la planque, ou porté par un homme qui y est : sauvé, il ne reste pas dehors. */
function stepRescue(ctx: SimContext, mission: MissionState): void {
  for (const u of mission.units) {
    if (u.faction !== 'equipe' || u.life !== 'a_terre' || isGuest(u)) continue;
    const carrier = unitById(ctx.state, u.carriedBy);
    if (!inRect((carrier ?? u).pos, mission.exitZone)) continue;
    if (carrier) giveOrder(ctx, carrier.id, { type: 'deposer' });
    leave(ctx, u);
  }
}

/** La fenêtre suit le personnage, ou le premier homme dehors. Une vieille sauvegarde y passe aussi : son aire était la ville entière. */
function followPlayer(ctx: SimContext, mission: MissionState): void {
  if (mission.sortie!.civic) return;
  const lead = mission.units.find((u) => u.manId === PLAYER_ID) ?? standingTeam(mission)[0];
  if (lead) mission.area = windowFor(ctx.map, lead.pos, mission.area);
}

/** Un pas de sortie, avant les objectifs de l'action en cours. */
export function stepSortie(ctx: SimContext, mission: MissionState, events: readonly GameEvent[]): void {
  followPlayer(ctx, mission);
  stepExit(ctx, mission);
  stepRescue(ctx, mission);
  if (mission.kind === 'sortie') {
    const team = standingTeam(mission);
    if (team.length) mission.streetId = streetAt(ctx.map, team[0].pos) ?? mission.streetId;
    enterZone(ctx, mission);
  }
  stepTriggers(ctx, mission, events);
  // Une négociation interrompue reprend une fois le calme revenu.
  if (mission.kind === 'sortie' || mission.kind === 'racket') stepCalm(ctx, mission);
  else stepGarrison(ctx, mission);
  stepPopulation(ctx, mission);
}
