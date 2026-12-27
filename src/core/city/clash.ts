/**
 * Guerre des gangs. Loin de l'équipe : un tirage à la fin. Assez près : des hommes des deux camps se battent, l'issue
 * est la leur. `world` change `streets[].gang` en lisant `clash_ended` dans `ctx.lastEvents`.
 * Notes dans `city.memo` : `clash_att`, `clash_def` (camps), `clash_joue`, `clash_essai`.
 */
import { CITY } from '../../data';
import { rectCenter } from '../query';
import type { GameState, GangClash, GangId, MissionState, SimContext } from '../types';
import {
  MIN_CAMP, RETRY, campState, dismiss, gangSquad, isFightTime, isHidden, locals, readIds, room, spaceOut, spawnCamp, teamDistance, townMission, writeIds,
} from './common';

const NOTES = ['clash_att', 'clash_def', 'clash_att_tombe', 'clash_def_tombe', 'clash_joue', 'clash_essai'];

/** Gangs qui tiennent encore une rue. */
function activeGangs(ctx: SimContext): GangId[] {
  const { state: { streets }, map } = ctx;
  return map.districts.map((d) => d.gang)
    .filter((gang): gang is GangId => gang !== null && map.streetIds.some((id) => streets[id].owner === 'gang' && streets[id].gang === gang));
}

function start(ctx: SimContext): void {
  const { state, map, rng } = ctx;
  const { city, streets, mission, time } = state;
  const gangs = activeGangs(ctx);
  const town = townMission(state);
  const open = map.streetIds.filter((id) => streets[id].owner === 'gang'
    && !(mission?.sortie && mission.kind !== 'sortie' && mission.streetId === id)
    // Pas sous les pieds de l'équipe : elle doit avoir le temps de choisir.
    && !(town && teamDistance(town, rectCenter(map.streets[id].captureZone)) <= CITY.clash.playDistance)
    // La rue d'un chef encore debout ne tombe que face au joueur.
    && !map.districts.some((d) => d.bossStreet === id && !state.districts[d.id].bossBeaten)
    && gangs.some((gang) => gang !== streets[id].gang));
  if (!open.length) {
    city.nextClashAt = time.now + RETRY;
    return;
  }
  const streetId = rng.pick(open);
  const defender = streets[streetId].gang;
  const attacker = rng.pick(gangs.filter((gang) => gang !== defender));
  city.clash = { streetId, attacker, defender, startedAt: time.now, endsAt: time.now + CITY.clash.duration, live: false };
  spaceOut(state);
  ctx.emit({ type: 'clash_started', streetId, attacker, defender });
}

function finish(ctx: SimContext, clash: GangClash, winner: GangId): void {
  const { city, time } = ctx.state;
  const { attacker, streetId } = clash;
  // Les vainqueurs gardent la rue, les autres s'en vont.
  dismiss(ctx, readIds(city.memo, winner === attacker ? 'clash_def' : 'clash_att'));
  for (const key of NOTES) delete city.memo[key];
  city.clash = null;
  city.nextClashAt = time.now + ctx.rng.range(...CITY.clash.interval);
  spaceOut(ctx.state);
  ctx.emit({ type: 'clash_ended', streetId, winner });
}

/** Fait entrer les deux camps hors de vue. Les guetteurs déjà là défendent leur rue. */
function bringIn(ctx: SimContext, mission: MissionState, clash: GangClash): void {
  const { map, state: { city, time } } = ctx;
  const { streetId, attacker, defender } = clash;
  const { memo } = city;
  if (memo.clash_joue === true || time.now < Number(memo.clash_essai ?? 0)) return;
  const street = map.streets[streetId];
  const centre = rectCenter(street.captureZone);
  if (teamDistance(mission, centre) > CITY.clash.playDistance || !isFightTime(ctx.state, mission, street.captureZone, clash)) return;
  memo.clash_essai = time.now + RETRY;

  const cached = (p: { x: number; z: number }) => isHidden(ctx, mission, p);
  const entries = street.reinforcementSpawns.filter(cached);
  const posts = street.enemySpawns.filter(cached);
  const size = CITY.clash.unitsPerSide;
  const guards = locals(mission, streetId, defender, centre);
  const missing = posts.length ? Math.max(0, size - guards.length) : 0;
  if (!entries.length || guards.length + missing < MIN_CAMP) return;
  const places = room(ctx, mission, size + missing);
  // L'attaquant d'abord : le défenseur a déjà du monde sur place.
  const need = Math.max(0, MIN_CAMP - guards.length);
  const attackers = Math.min(size, places - need, Math.max(MIN_CAMP, Math.ceil((places + guards.length) / 2)));
  if (attackers < MIN_CAMP) return;
  const att = spawnCamp(ctx, mission, gangSquad(ctx, attacker, attackers), 'assaut', entries, centre, streetId, attacker);
  const extra = Math.min(missing, places - attackers);
  const def = extra > 0
    ? spawnCamp(ctx, mission, gangSquad(ctx, defender, extra), 'garde', posts, rectCenter(street.playerSpawn), streetId, defender) : [];
  if (!att.length || !(guards.length + def.length)) {
    dismiss(ctx, [...att, ...def]);
    return;
  }
  writeIds(memo, 'clash_att', att);
  writeIds(memo, 'clash_def', [...guards, ...def]);
  memo.clash_joue = true;
  clash.live = true;
}

/** Retour à la planque : les hommes ont disparu avec la sortie, le tirage reprend la main. */
export function leaveClash(state: GameState): void {
  if (!state.city.clash?.live) return;
  state.city.clash.live = false;
  for (const key of NOTES) if (key !== 'clash_joue') delete state.city.memo[key];
}

export function stepClash(ctx: SimContext): void {
  const { state } = ctx;
  const { city, time } = state;
  const { clash } = city;
  if (!clash) {
    // Un événement d'abord, une guerre ensuite : leurs annonces ne se recouvrent pas.
    if (time.now >= city.nextClashAt && !city.events.length) start(ctx);
    return;
  }
  const { attacker, defender } = clash;
  // Le joueur a pris la rue entre-temps : il n'y a plus rien à gagner.
  if (state.streets[clash.streetId].owner === 'joueur') {
    finish(ctx, clash, defender);
    return;
  }
  const mission = townMission(state);
  const over = time.now >= clash.endsAt;
  if (mission?.kind === 'sortie' && !clash.live && !over) bringIn(ctx, mission, clash);
  if (clash.live) {
    const att = campState(state, readIds(city.memo, 'clash_att'), city.memo, 'clash_att_tombe');
    const def = campState(state, readIds(city.memo, 'clash_def'), city.memo, 'clash_def_tombe');
    if (def.beaten && att.standing) finish(ctx, clash, attacker);
    else if (att.beaten) finish(ctx, clash, defender);
    else if (!att.standing || !def.standing) {
      // Retirés par `world` sans s'être battus : le tirage reprend la main.
      dismiss(ctx, readIds(city.memo, 'clash_att'));
      leaveClash(state);
    }
    else if (over) finish(ctx, clash, att.standing > def.standing ? attacker : defender);
    return;
  }
  if (over) finish(ctx, clash, ctx.rng.chance(CITY.clash.attackerWinChance) ? attacker : defender);
}
