/** Propriétaire : dev-ia. N'agit que par `giveOrder` (combat) et par des événements. */
import { AI, COMBAT } from '../../data';
import { distance, isActive } from '../query';
import { TICK_DT, type AiRole, type AiState, type SimContext, type StreetId, type Vec2 } from '../types';
import { stepCivilians, thinkCivil } from './civil';
import {
  LOOK_TICKS, MAX_THINKS, type AiUnit, type Brain, getPoint, hold, inFire, inTown, isStuck, knownThreats, randomSpot, act,
  setPoint, setTask, unstick, travelling,
} from './common';
import { thinkFlee } from './flee';
import { stepMorale, stepTown, thinkGang } from './gang';
import { listen, look, pending, receiveAlert } from './perception';
import { thinkPolice } from './police';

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

/** Un pas : perception, alerte, décisions, moral, témoins. Sans effet hors mission. */
export function stepAi(ctx: SimContext): void {
  const { mission, time } = ctx.state;
  if (!mission || mission.outcome) return;
  const active = mission.units.filter(isActive);
  const b: Brain = {
    ctx, mission, now: time.now, active,
    units: active.filter((u): u is AiUnit => u.ai !== null && u.faction !== 'equipe'),
  };

  listen(b);
  stepMorale(b);
  stepTown(b);
  stepCivilians(b);
  for (const u of b.units) {
    if (u.faction === 'civil') continue;
    receiveAlert(b, u);
    if ((time.tick + u.id) % LOOK_TICKS === 0) look(b, u);
  }

  // Les plus en retard d'abord : personne n'est oublié quand le budget du pas est atteint.
  const ready = b.units.filter((u) => u.ai.nextThinkTick <= time.tick)
    .sort((p, q) => p.ai.nextThinkTick - q.ai.nextThinkTick || p.id - q.id);
  for (const u of ready.slice(0, MAX_THINKS)) {
    u.ai.nextThinkTick = time.tick + (quiet(b, u) ? 2 * THINK_TICKS : THINK_TICKS);
    think(b, u);
  }

  // Sans ordre, `combat` tire de sa propre initiative : un homme qui n'a rien vu doit attendre.
  for (const u of b.units) if (u.order === null && u.ai.mode !== 'combat') hold(b, u);
}

/** Ville : au calme et loin de l'équipe, on réfléchit deux fois moins. Un bruit ou une peur réveille aussitôt. */
function quiet(b: Brain, u: AiUnit): boolean {
  return inTown(b) && u.ai.mode === 'calme'
    && !b.active.some((o) => o.faction === 'equipe' && distance(o.pos, u.pos) <= COMBAT.vision.range);
}

function think(b: Brain, u: AiUnit): void {
  const { ai } = u;
  if (inFire(b, u.pos) && ai.memo.tache !== 'degage') {
    const out = randomSpot(b, u.pos, AI.coverSearchRadius / 2, true);
    if (out && act(b, u, { type: 'aller', to: out, run: true })) {
      setTask(u, 'degage');
      return;
    }
  }
  if (ai.mode === 'fuite') {
    thinkFlee(b, u, knownThreats(b, u).map((t) => t.pos));
    return;
  }
  if (u.faction === 'civil') {
    if (ai.mode !== 'panique' && isStuck(u)) giveUp(b, u);
    else thinkCivil(b, u);
    return;
  }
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
