/** Propriétaire : dev-ia. N'agit que par `giveOrder` (combat) et par des événements. */
import { AI, COMBAT, TRAFFIC } from '../../data';
import { weatherMult } from '../city';
import { distance, isActive } from '../query';
import { TICK_DT, type AiRole, type AiState, type SimContext, type StreetId, type Vec2 } from '../types';
import { recognition } from '../npc';
import { bossOfTeam, isArresting, restrain, stepArrest, thinkArrest, yielding } from './arrest';
import { stepCivilians, thinkCivil } from './civil';
import { stepChiefs } from './chief';
import { stepCoordination } from './coordination';
import {
  LOOK_TICKS, MAX_THINKS, type AiUnit, type Brain, getPoint, hold, inFire, inTown, isStuck, knownThreats, randomSpot, act,
  setPoint, setTask, unstick, travelling,
} from './common';
import { spareBoss, stepAside, thinkAboard } from './drive';
import { readFeuds, stepFeuds } from './feud';
import { thinkFlee } from './flee';
import { stepHunt } from './hunt';
import { stepMorale, stepTown, thinkGang } from './gang';
import { stepBackup, thinkBackup } from './habit';
import { stepRides } from './passing';
import { alarm, listen, look, pending, receiveAlert } from './perception';
import { followers, stepSquad } from './squad';
import { thinkPolice } from './police';
import { isLent, spareRescuers, stepScenes, thinkScene } from './scene';
import { climbs, stepTowers } from './tower';

/** Conduits par un autre module : `npc`, puis en V4 `crime`, `justice` et `contracts`. */
const LED_ELSEWHERE: ReadonlySet<AiRole> = new Set<AiRole>(['habitant', 'secours', 'gardien', 'detenu', 'cible', 'concierge']);

/** Hors de la zone proche, un homme au calme réfléchit d'autant moins souvent. Réglages de structure. */
const QUIET_MULT = 2;
const FAR_MULT = 4;

const THINK_TICKS = Math.max(1, Math.round(AI.thinkInterval / TICK_DT));

/**
 * État initial, appelé par `world` avant `createUnit`, une fois `state.mission` posé.
 * Décale `nextThinkTick` pour étaler le calcul. `streetId` : la rue de l'unité, celle de la mission par défaut.
 */
export function createAiState(
  ctx: SimContext, role: AiRole, home: Vec2, streetId: StreetId = ctx.state.mission!.streetId,
): AiState {
  return {
    role, streetId, mode: 'calme', awareness: 0, nextThinkTick: ctx.state.time.tick + ctx.rng.int(0, THINK_TICKS - 1),
    lastSeen: null, home: { ...home }, reportIn: null, memo: {},
  };
}

/** V3. Ordres rapides aux hommes qui suivent. */
export { applySquadCommand, checkSquadCommand, joinSquad } from './squad';

/** Un pas : perception, alerte, décisions, moral, témoins. Sans effet hors mission. */
export function stepAi(ctx: SimContext): void {
  const { mission, time } = ctx.state;
  if (!mission || mission.outcome) return;
  const active = mission.units.filter(isActive);
  const byId = new Map(mission.units.map((u) => [u.id, u]));
  const boss = bossOfTeam(mission);
  const b: Brain = {
    ctx, mission, now: time.now, active, byId,
    sight: weatherMult(ctx.state, 'sightMult'), noise: weatherMult(ctx.state, 'noiseMult'),
    feuds: readFeuds(ctx, byId),
    units: active.filter((u): u is AiUnit => u.ai !== null && u.faction !== 'equipe' && !LED_ELSEWHERE.has(u.ai.role)),
    boss, friends: boss ? followers(mission) : [], yields: boss !== null && yielding(ctx.state, boss), known: 0,
  };
  if (boss && b.units.some((u) => u.faction === 'police')) b.known = recognition(ctx.state);

  stepRides(b);
  listen(b);
  stepMorale(b);
  stepTown(b);
  stepBackup(b);
  stepChiefs(b);
  stepCoordination(b);
  stepFeuds(b);
  stepCivilians(b);
  for (const u of b.units) {
    if (u.faction === 'civil') continue;
    receiveAlert(b, u);
    if ((time.tick + u.id) % LOOK_TICKS === 0) look(b, u);
  }

  stepHunt(b);
  stepTowers(b);
  // Même sans lui, mort ou parti : ceux qui venaient le prendre le lâchent.
  stepArrest(b, (u, delay) => alarm(b, u, delay));

  // Les plus en retard d'abord : personne n'est oublié quand le budget du pas est atteint.
  const ready = b.units.filter((u) => u.ai.nextThinkTick <= time.tick)
    .sort((p, q) => p.ai.nextThinkTick - q.ai.nextThinkTick || p.id - q.id);
  for (const u of ready.slice(0, MAX_THINKS)) {
    u.ai.nextThinkTick = time.tick + THINK_TICKS * laziness(b, u);
    think(b, u);
  }

  stepScenes(b);
  stepAside(b);
  spareBoss(b);
  stepSquad(ctx);
  restrain(b);

  // Sans ordre, `combat` tire de sa propre initiative : un homme qui n'a rien vu doit attendre.
  for (const u of b.units) if (u.order === null && u.ai.mode !== 'combat') hold(b, u);
  spareRescuers(b);
}

/** Ville : au calme et loin de l'équipe, on réfléchit deux fois moins. Un bruit ou une peur réveille aussitôt. */
function laziness(b: Brain, u: AiUnit): number {
  if (!inTown(b) || u.ai.mode !== 'calme' || u.vehicleId !== null || b.feuds.has(u.id)) return 1;
  let gap = Infinity;
  for (const o of b.active) if (o.faction === 'equipe') gap = Math.min(gap, distance(o.pos, u.pos));
  return gap <= COMBAT.vision.range ? 1 : gap <= TRAFFIC.simpleBeyond ? QUIET_MULT : FAR_MULT;
}

function think(b: Brain, u: AiUnit): void {
  const { ai } = u;
  if (u.vehicleId !== null) {
    if (u.faction === 'police') thinkAboard(b, u);
    else if (isLent(u)) thinkScene(b, u);
    else if (u.faction === 'gang') thinkBackup(b, u);
    return;
  }
  if (inFire(b, u.pos) && ai.memo.tache !== 'degage') {
    const out = randomSpot(b, u.pos, AI.coverSearchRadius / 2, true);
    if (out && act(b, u, { type: 'aller', to: out, run: true })) {
      setTask(u, 'degage');
      return;
    }
  }
  // Il est dans un immeuble : on y va, on le fouille, on en ressort.
  if (climbs(b, u)) return;
  if (isArresting(u) && ai.mode !== 'fuite') {
    thinkArrest(b, u);
    return;
  }
  if (ai.mode === 'fuite') {
    thinkFlee(b, u, knownThreats(b, u).map((t) => t.pos));
    return;
  }
  // V4. Agent de `crime` le temps d'une perquisition.
  if (isLent(u)) { thinkScene(b, u); return; }
  if (u.faction === 'civil') {
    if (ai.mode !== 'panique' && isStuck(u)) giveUp(b, u);
    else thinkCivil(b, u);
    return;
  }
  if (u.faction === 'gang' && thinkBackup(b, u)) return;
  if (pending(u)) return;
  if (isStuck(u)) {
    giveUp(b, u);
    return;
  }
  if (ai.memo.tache === 'degage') {
    if (travelling(u)) return;
    setTask(u, null);
  }
  if (u.faction === 'police') thinkPolice(b, u);
  else thinkGang(b, u);
}

/** Chemin raté : on abandonne la destination en plus de se dégager, pour ne pas y revenir en boucle. */
function giveUp(b: Brain, u: AiUnit): void {
  for (const key of ['but', 'fouille', 'poste']) if (getPoint(u, key)) setPoint(u, key, null);
  if (u.faction === 'police' && typeof u.ai.memo.guetA !== 'number') u.ai.memo.guetA = b.now;
  unstick(b, u);
}
