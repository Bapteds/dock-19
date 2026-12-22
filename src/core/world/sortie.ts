/**
 * Ville ouverte : sortie libre depuis la planque, actions sur place, retour. Règles : docs/GDD.md, « Ville ouverte ».
 * Les habitants, les caisses et le nettoyage sont dans `population.ts`.
 */
import { AI, MISSIONS, STREETS } from '../../data';
import { giveOrder } from '../combat';
import { isManAvailable } from '../economy';
import { distance, inRect, isActive, newId, rectCenter, rectDistance, streetAt, unitById } from '../query';
import {
  STREET_IDS,
  type ActionKind, type BuildingPlacement, type GameEvent, type GameState, type MissionOutcome, type MissionState, type Place, type RejectReason,
  type SimContext, type StreetFront, type StreetId, type Unit, type Vec2, type WorldCommand,
} from '../types';
import { CITY, frontPoint } from './city';
import {
  OBJECTIVES, captureStreet, goLoud, loseStreet, scheduleAttack, setStage, sweepLoot,
} from './missions';
import { populate, stepPopulation } from './population';
import { hiddenSpot, otherEntries, roomFor, spawnEnemy, spawnTeam, squadList } from './spawn';

type SortieCommand = Extract<WorldCommand, { type: 'call_men' | 'send_home' | 'defend_now' }>;

const standingTeam = (mission: MissionState): Unit[] => mission.units.filter((u) => u.faction === 'equipe' && isActive(u));

// ---------------------------------------------------------------------------
// Départ et retour
// ---------------------------------------------------------------------------

export function checkSortieStart(streetId: StreetId): RejectReason | null {
  return streetId === CITY.hideout.streetId ? null : 'introuvable';
}

function newFront(): StreetFront {
  return { gangMorale: AI.gangMoraleStart, reinforcements: { left: 0, nextAt: null }, deployed: false, refillAt: null };
}

export function startSortie(ctx: SimContext, manIds: number[]): void {
  const { state, map } = ctx;
  const { hideout } = map;
  const door = rectCenter(hideout.entrance);
  const mission: MissionState = {
    id: newId(state), kind: 'sortie', streetId: hideout.streetId, stage: 'approche', elapsed: 0,
    sortie: {
      actionStartedAt: null, actions: [], notable: false, policeMet: false,
      fronts: Object.fromEntries(STREET_IDS.map((id) => [id, newFront()])) as Record<StreetId, StreetFront>,
      shopId: null, vehicleId: null, dropoff: null,
    },
    area: { cx: 0, cz: 0, w: map.width, d: map.depth }, exitZone: { ...hideout.homeZone }, captureZone: null,
    units: [], containers: [], props: [], fires: [], smokes: [], objectives: [],
    reinforcements: { left: 0, nextAt: null }, gangMorale: AI.gangMoraleStart,
    loot: { money: 0, materials: 0, items: [] },
    outcome: null,
    memo: { lieu_x: door.x, lieu_z: door.z, tenue: 0, police_a: null, police_niveau: 0 },
  };
  state.mission = mission;
  state.police.unseenFor = 0;
  spawnTeam(ctx, mission, manIds, hideout.entrance, 0);
  populate(ctx, mission);
  ctx.emit({ type: 'mission_started', kind: 'sortie', streetId: hideout.streetId });
  ctx.emit({ type: 'mission_stage', stage: mission.stage });
}

/** Retour (`extract`) ou équipe entière à terre. Une action en cours doit être finie avant. */
export function endSortie(ctx: SimContext, mission: MissionState, outcome: MissionOutcome): void {
  const sortie = mission.sortie!;
  for (const u of mission.units) {
    if (u.faction !== 'equipe') continue;
    const home = inRect(u.pos, mission.exitZone);
    if (isActive(u) && home) leave(ctx, u);
    else if (u.life === 'a_terre' && !home) u.life = 'mort';
  }
  setStage(ctx, mission, 'terminee');
  mission.kind = 'sortie';
  const result = outcome === 'defaite' ? 'defaite' : sortie.actions.some((a) => a.outcome === 'victoire') ? 'victoire' : 'repli';
  mission.outcome = result;
  ctx.emit({ type: 'mission_ended', kind: 'sortie', streetId: mission.streetId, outcome: result, quiet: !sortie.notable });
}

function leave(ctx: SimContext, u: Unit): void {
  u.life = 'parti';
  ctx.emit({ type: 'unit_left', unitId: u.id, faction: u.faction, pos: { ...u.pos } });
}

/** Tout ce qui mérite un bilan au retour. */
export function noteEvents(ctx: SimContext, mission: MissionState, events: readonly GameEvent[]): void {
  const { sortie } = mission;
  if (!sortie) return;
  sortie.policeMet ||= mission.units.some((u) => u.faction === 'police');
  if (sortie.notable) return;
  const mine = (id: number | null) => unitById(ctx.state, id)?.faction === 'equipe';
  sortie.notable = sortie.policeMet || sortie.actionStartedAt !== null || events.some((e) => {
    switch (e.type) {
      case 'shot': return e.faction === 'equipe';
      case 'melee': return mine(e.attackerId);
      case 'unit_hit': case 'unit_down': return e.faction === 'equipe';
      case 'search_finished': return true;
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
      const out = mission.units.filter((u) => u.faction === 'equipe' && (u.life === 'actif' || u.life === 'a_terre')).length;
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
      return going.length < units.length ? null : 'equipe_invalide';
    }
    case 'defend_now': {
      const street = state.streets[c.streetId];
      if (street.owner !== 'joueur') return 'rue_non_tenue';
      if (!street.attack?.warned) return 'pas_encore_disponible';
      if (mission.sortie.actionStartedAt !== null) return 'pas_au_calme';
      return inActionRange(mission, c.streetId) ? null : 'hors_de_portee';
    }
  }
}

export function applySortieCommand(ctx: SimContext, c: SortieCommand): void {
  const { state, map } = ctx;
  const mission = state.mission!;
  switch (c.type) {
    case 'call_men':
      spawnTeam(ctx, mission, c.manIds, map.hideout.entrance, 0);
      break;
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

function lotOf(streetId: StreetId): BuildingPlacement {
  return CITY.buildings.find((b) => b.businessLot === streetId)!;
}

/** Récolter, ouvrir ou améliorer un business en ville : au calme, un homme debout devant le local. */
export function checkOnSite(state: GameState, streetId: StreetId): RejectReason | null {
  const mission = state.mission;
  if (!mission?.sortie || mission.outcome) return 'mauvaise_phase';
  const lot = lotOf(streetId).rect;
  if (!standingTeam(mission).some((u) => rectDistance(u.pos, lot) <= MISSIONS.sortie.interactDistance)) return 'hors_de_portee';
  return mission.kind === 'sortie' && mission.stage === 'approche' ? null : 'pas_au_calme';
}

/** Lieux où l'on peut agir pendant une sortie. Vide hors sortie. Pure : pour l'interface. */
export function placesOf(state: GameState): Place[] {
  const mission = state.mission;
  if (!mission?.sortie || mission.outcome) return [];
  const { heist, hideout, streets } = CITY;
  const team = standingTeam(mission);
  const door = { x: heist.doors[0].cx + 0.5, z: heist.doors[0].cz + 0.5 };
  const reach = MISSIONS.sortie.interactDistance;
  const places: Place[] = [
    { kind: 'planque', streetId: hideout.streetId, pos: rectCenter(hideout.entrance), near: team.some((u) => inRect(u.pos, mission.exitZone)) },
    {
      kind: 'epicerie', streetId: heist.streetId, pos: door,
      near: team.some((u) => inRect(u.pos, heist.interior) || distance(u.pos, door) <= reach),
    },
  ];
  for (const streetId of CITY.streetIds) {
    const { owner, attack } = state.streets[streetId];
    if (owner === 'joueur') {
      const lot = lotOf(streetId);
      places.push({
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
  return places;
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

/** Notes d'une action, effacées au début de la suivante. */
const ACTION_NOTES = ['dispute', 'vague', 'vague_finie', 'braquage_a', 'alarme', 'sorti_de_zone'];

export function startAction(ctx: SimContext, mission: MissionState, kind: ActionKind, streetId: StreetId): void {
  const sortie = mission.sortie!;
  const { heist, streets } = ctx.map;
  mission.kind = kind;
  mission.streetId = streetId;
  mission.captureZone = kind === 'braquage' ? null : { ...streets[streetId].captureZone };
  mission.objectives = OBJECTIVES[kind]();
  sortie.actionStartedAt = mission.elapsed;
  // Tout de suite : un retour dans la foulée doit montrer un bilan.
  sortie.notable = true;

  const { memo } = mission;
  for (const key of ACTION_NOTES) delete memo[key];
  memo.tenue = 0;
  const target = kind === 'braquage' ? doorPos(heist.doors[0]) : rectCenter(streets[streetId].captureZone);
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
  // Avant `street_lost` : `economy` y reconnaît une défense perdue et ne la compte pas deux fois.
  sortie.actions.push({
    kind, streetId, outcome, duration: mission.elapsed - (sortie.actionStartedAt ?? mission.elapsed), money: 0, influence: 0, settled: false,
  });
  const front = sortie.fronts[streetId];
  front.reinforcements = { left: 0, nextAt: null };
  if (kind === 'braquage') {
    state.heist.availableAt = state.time.now + MISSIONS.braquage.cooldown;
    if (outcome === 'victoire') state.heist.done++;
  } else if (outcome === 'victoire') {
    sweepLoot(ctx, mission);
    if (kind === 'prise') {
      captureStreet(ctx, streetId);
      front.deployed = false;
      front.refillAt = null;
    } else {
      const [min, max] = MISSIONS.defense.interval;
      scheduleAttack(ctx, streetId, rng.range(min, max));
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
  if (mission.objectives.every((o) => o.done || o.optional)) endAction(ctx, mission, 'victoire');
  else if (!near) endAction(ctx, mission, 'repli');
  else return;
  // Une prise qui enchaîne commence au même pas : une seule annonce, un seul son.
  enterZone(ctx, mission);
}

/** Un homme debout dans la zone d'une rue du gang débloquée : la prise commence. */
function enterZone(ctx: SimContext, mission: MissionState): void {
  const { streets, unlocks } = ctx.state;
  if (!unlocks.includes('prise_rue')) return;
  const team = standingTeam(mission);
  for (const id of ctx.map.streetIds) {
    if (streets[id].owner !== 'gang' || !unlocks.includes(id)) continue;
    if (!team.some((u) => inRect(u.pos, ctx.map.streets[id].captureZone))) continue;
    startAction(ctx, mission, 'prise', id);
    return;
  }
}

/** Le reste de la garnison sort, une fois, peu après le début de la prise. */
function stepGarrison(ctx: SimContext, mission: MissionState): void {
  const { streetId } = mission;
  const sortie = mission.sortie!;
  const front = sortie.fronts[streetId];
  if (mission.kind !== 'prise' || front.deployed) return;
  if (mission.elapsed < (sortie.actionStartedAt ?? 0) + MISSIONS.sortie.garrisonDelay) return;
  const street = ctx.map.streets[streetId];
  const squad = squadList(STREETS[streetId].gang);
  for (const enemy of squadList(STREETS[streetId].watch)) {
    const i = squad.indexOf(enemy);
    if (i >= 0) squad.splice(i, 1);
  }
  const centre = rectCenter(street.captureZone);
  const west = rectCenter(street.playerSpawn);
  const posts = [...street.enemySpawns];
  const entries = [...street.reinforcementSpawns, ...otherEntries(ctx, centre)];
  const room = roomFor(ctx, mission, squad.length);
  let first: Vec2 | null = null;
  let count = 0;
  for (const enemy of squad.slice(0, Math.max(0, room))) {
    let spot: Vec2 | null = null;
    while (!spot && posts.length) spot = hiddenSpot(ctx, mission, [posts.shift()!]);
    const role = spot ? 'garde' : 'assaut';
    spot ??= hiddenSpot(ctx, mission, entries);
    if (!spot) break;
    spawnEnemy(ctx, mission, enemy, role, spot, role === 'garde' ? null : centre, role === 'garde' ? west : centre, streetId);
    first ??= spot;
    count++;
  }
  // Personne n'a pu entrer sans être vu : on réessaie au pas suivant.
  if (squad.length && !first) return;
  front.deployed = true;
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
    if (u.faction !== 'equipe' || u.life !== 'a_terre') continue;
    const carrier = unitById(ctx.state, u.carriedBy);
    if (!inRect((carrier ?? u).pos, mission.exitZone)) continue;
    if (carrier) giveOrder(ctx, carrier.id, { type: 'deposer' });
    leave(ctx, u);
  }
}

/** Un pas de sortie, avant les objectifs de l'action en cours. */
export function stepSortie(ctx: SimContext, mission: MissionState): void {
  // Sortie commencée sur la carte de la V1 : la ville s'est agrandie depuis.
  const { width: w, depth: d } = ctx.map;
  if (mission.area.w !== w || mission.area.d !== d) mission.area = { cx: 0, cz: 0, w, d };
  stepRescue(ctx, mission);
  if (mission.kind === 'sortie') {
    const team = standingTeam(mission);
    if (team.length) mission.streetId = streetAt(ctx.map, team[0].pos);
    enterZone(ctx, mission);
  }
  if (mission.kind === 'sortie') stepCalm(ctx, mission);
  else stepGarrison(ctx, mission);
  stepPopulation(ctx, mission);
}
