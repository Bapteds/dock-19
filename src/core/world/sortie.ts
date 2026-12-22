/**
 * Ville ouverte : sortie libre depuis la planque. Règles : docs/GDD.md. Travail à faire : docs/VILLE-OUVERTE.md.
 * Fait : départ, retour, renforts, lieux. Reste, dans `stepSortie` : population, actions sur place, calme retrouvé.
 */
import { AI, MISSIONS } from '../../data';
import { isManAvailable } from '../economy';
import { distance, inRect, isActive, newId, rectCenter, streetAt, unitById } from '../query';
import {
  STREET_IDS,
  type CellRect, type GameEvent, type GameState, type MissionOutcome, type MissionState, type Place, type RejectReason,
  type SimContext, type StreetFront, type StreetId, type Unit, type Vec2, type WorldCommand,
} from '../types';
import { BANLIEUE } from './map';
import { setStage } from './missions';
import { spawnTeam } from './spawn';

type SortieCommand = Extract<WorldCommand, { type: 'call_men' | 'send_home' | 'defend_now' }>;

const standingTeam = (mission: MissionState): Unit[] => mission.units.filter((u) => u.faction === 'equipe' && isActive(u));

// ---------------------------------------------------------------------------
// Départ et retour
// ---------------------------------------------------------------------------

export function checkSortieStart(streetId: StreetId): RejectReason | null {
  return streetId === BANLIEUE.hideout.streetId ? null : 'introuvable';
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
      fronts: { rue_acacias: newFront(), rue_moulin: newFront(), rue_gare: newFront() },
    },
    area: { cx: 0, cz: 0, w: map.width, d: map.depth }, exitZone: { ...hideout.homeZone }, captureZone: null,
    units: [], containers: [], props: [], fires: [], objectives: [],
    reinforcements: { left: 0, nextAt: null }, gangMorale: AI.gangMoraleStart,
    loot: { money: 0, materials: 0, items: [] },
    outcome: null,
    memo: { lieu_x: door.x, lieu_z: door.z, tenue: 0, police_a: null, police_niveau: 0 },
  };
  state.mission = mission;
  state.police.unseenFor = 0;
  spawnTeam(ctx, mission, manIds, hideout.entrance, 0);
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
  const centre = rectCenter(BANLIEUE.streets[streetId].captureZone);
  return standingTeam(mission).some((u) => distance(u.pos, centre) <= MISSIONS.sortie.actionRange);
}

function rectDistance(p: Vec2, r: CellRect): number {
  return Math.hypot(Math.max(r.cx - p.x, 0, p.x - r.cx - r.w), Math.max(r.cz - p.z, 0, p.z - r.cz - r.d));
}

function lotOf(streetId: StreetId): CellRect {
  return BANLIEUE.buildings.find((b) => b.businessLot === streetId)!.rect;
}

/** Récolter, ouvrir ou améliorer un business en ville : au calme, un homme debout devant le local. */
export function checkOnSite(state: GameState, streetId: StreetId): RejectReason | null {
  const mission = state.mission;
  if (!mission?.sortie || mission.outcome) return 'mauvaise_phase';
  const lot = lotOf(streetId);
  if (!standingTeam(mission).some((u) => rectDistance(u.pos, lot) <= MISSIONS.sortie.interactDistance)) return 'hors_de_portee';
  return mission.kind === 'sortie' && mission.stage === 'approche' ? null : 'pas_au_calme';
}

/** Lieux où l'on peut agir pendant une sortie. Vide hors sortie. Pure : pour l'interface. */
export function placesOf(state: GameState): Place[] {
  const mission = state.mission;
  if (!mission?.sortie || mission.outcome) return [];
  const { heist, hideout, streets } = BANLIEUE;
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
  for (const streetId of STREET_IDS) {
    const { owner, attack } = state.streets[streetId];
    if (owner === 'joueur') {
      const lot = lotOf(streetId);
      places.push({
        kind: 'local', streetId, pos: { x: lot.cx + lot.w / 2, z: lot.cz + lot.d + 1 },
        near: team.some((u) => rectDistance(u.pos, lot) <= reach),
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
// Déroulé
// ---------------------------------------------------------------------------

/** Un pas de sortie, avant les objectifs de l'action en cours. */
export function stepSortie(ctx: SimContext, mission: MissionState): void {
  if (mission.kind !== 'sortie') return;
  const team = standingTeam(mission);
  if (team.length) mission.streetId = streetAt(ctx.map, team[0].pos);
}
