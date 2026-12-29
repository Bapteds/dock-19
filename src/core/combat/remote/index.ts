/**
 * Missions à distance. Propriétaire : dev-combat. Seul module à écrire dans `state.remote`.
 * Loin du joueur : un calcul court par seconde (`plan.ts`). Sur place : de vraies `Unit` dans `state.mission` (`live.ts`).
 * `forecast.ts` : refus et prévision. Règles du passage de l'un à l'autre : docs/V3-CONSIGNES.md, « dev-combat ».
 */
import { CLOCK, REMOTE } from '../../../data';
import { addDirty, addItem, rollLoot } from '../../economy';
import { clamp, distance, manById, newId } from '../../query';
import {
  TICK_DT,
  type Forecast, type GameState, type RejectReason, type RemoteCommand, type RemoteMission, type RemotePlan, type RemoteState, type SimContext, type Vec2,
} from '../../types';
import { addHeat, remotePlace } from '../../world';
import { safeDues } from '../../world/racket';
import { actionTime, baseFor, checkPlan, forecastOf, isSpent, pointOnWay, startHealth, travelTime } from './forecast';
import { closeLive, stepLive, tryLive } from './live';
import { begin, momentOf, moneyOf, planOf, rngOf } from './plan';

export { ruinRiskOf, teamTargets, watchedFoes } from './forecast';
export { teamFates, type TeamFate } from './plan';

/** Missions finies toujours gardées pour l'écran d'équipe. Les réussites de la semaine restent en plus : `forecast.ts` y lit l'attente. */
const HISTORY = 10;
/** Un calcul par seconde de jeu. */
const PERIOD = Math.round(1 / TICK_DT);

export function newRemote(): RemoteState {
  return { missions: [], history: [] };
}
/** Prévision affichée avant l'envoi. Pure et sans tirage. null si le plan est refusé. */
export function forecast(state: GameState, plan: RemotePlan): Forecast | null {
  return checkPlan(state, plan) ? null : forecastOf(state, plan);
}

// ---------------------------------------------------------------------------
// Un pas
// ---------------------------------------------------------------------------

/** Après `combat`. Tourne en planque, en ville et, toujours simplifié, pendant une mission du menu. */
export function stepRemote(ctx: SimContext): void {
  const { remote, time } = ctx.state;
  if (!remote.missions.length) return;
  if (remote.missions.some((r) => r.memo.fini === true)) remote.missions = remote.missions.filter((r) => r.memo.fini !== true);
  for (const r of remote.missions) {
    if (r.live) {
      const end = stepLive(ctx, r);
      if (end) finishAction(ctx, r, end === 'reussite');
    }
    if (time.tick % PERIOD === 0) stepOne(ctx, r);
  }
}

function setPhase(ctx: SimContext, r: RemoteMission, phase: RemoteMission['phase'], duration: number): void {
  r.phase = phase;
  r.phaseStartedAt = ctx.state.time.now;
  r.phaseEndsAt = ctx.state.time.now + duration;
}

function stepOne(ctx: SimContext, r: RemoteMission): void {
  const { now } = ctx.state.time, over = now >= r.phaseEndsAt;
  const site = remotePlace(r.target)!.pos;
  if (r.phase === 'trajet') {
    r.pos = pointOnWay(r.from, site, shareOf(r, now));
    if (!over) return;
    setPhase(ctx, r, 'action', actionTime(r));
    begin(r, now);
    return;
  }
  if (r.phase !== 'action') {
    if (over) finish(ctx, r);
    // Tant que des hommes se retirent sous les yeux du joueur, la carte montre encore le lieu.
    else if (!r.live) comeBack(r, site, now);
    return;
  }
  if (!r.live) tryLive(ctx, r);
  if (r.memo.feu === true) return; // les unités décident
  const plan = planOf(r), moment = momentOf(r, now, plan);
  r.progress = moment.progress;
  r.opposition = moment.opposition;
  r.health = moment.health;
  for (const i of moment.dead) r.memo[`mort_${i}`] = true;
  if (!plan.won && !r.alert && now >= r.phaseEndsAt - REMOTE.alertTime) {
    r.alert = { at: now, until: r.phaseEndsAt };
    ctx.emit({ type: 'team_alert', missionId: r.id, until: r.alert.until, pos: { ...r.pos } });
  }
  if (over) finishAction(ctx, r, plan.won);
}

/** Part de la phase déjà passée. */
const shareOf = (r: RemoteMission, now: number): number => (r.phaseEndsAt > r.phaseStartedAt ? clamp((now - r.phaseStartedAt) / (r.phaseEndsAt - r.phaseStartedAt), 0, 1) : 1);

/** Le chemin de l'aller, à l'envers, depuis l'endroit où ils ont fait demi-tour. */
function comeBack(r: RemoteMission, site: Vec2, now: number): void {
  const t = shareOf(r, now), far = r.memo.demi;
  if (typeof far === 'number') { r.pos = pointOnWay(r.from, site, far * (1 - t)); return; }
  // Repartis avant que le trajet suive les rues : tout droit.
  const x = Number(r.memo.departX), z = Number(r.memo.departZ);
  r.pos = { x: x + (r.from.x - x) * t, z: z + (r.from.z - z) * t };
}

/** Ils repartent d'où ils sont, le temps qu'ils ont mis pour y venir. En temps réel, ils s'éloignent d'abord à pied sous les yeux du joueur. */
function headBack(ctx: SimContext, r: RemoteMission, phase: 'retour' | 'rappel'): void {
  // Le trajet n'est cherché qu'au départ : `aller`, ses secondes. Une équipe partie avant n'en a pas, elle rentre tout droit.
  const { aller } = r.memo, { now } = ctx.state.time, far = r.phase === 'trajet' ? shareOf(r, now) : 1;
  if (typeof aller === 'number') r.memo.demi = far;
  else { r.memo.departX = r.pos.x; r.memo.departZ = r.pos.z; }
  r.memo.feu = false;
  r.alert = null;
  setPhase(ctx, r, phase, typeof aller === 'number' ? aller * far : distance(r.pos, r.from) / REMOTE.speed);
}

function finishAction(ctx: SimContext, r: RemoteMission, won: boolean): void {
  r.outcome = won ? 'reussite' : 'echec';
  r.progress = won ? 1 : r.progress;
  if (won) {
    r.opposition = 0;
    // Le joueur est passé avant eux : il ne reste rien à prendre.
    r.loot.money = r.kind !== 'surveiller' && isSpent(ctx.state, r.target) ? 0 : moneyOf(r);
    // Une rue prise laisse sa réserve : seulement les objets, l'argent est celui annoncé.
    if (r.kind === 'attaquer') r.loot.items = rollLoot({ ...ctx, rng: rngOf(r, 'butin') }, 'caisse', remotePlace(r.target)!.streetId).items;
  }
  headBack(ctx, r, 'retour');
}

/** De retour : on règle. La mission reste un pas dans la liste, `world` et `economy` la lisent avec `team_done`. */
function finish(ctx: SimContext, r: RemoteMission): void {
  const { state } = ctx, outcome = r.outcome!;
  if (r.live) closeLive(ctx, r);
  // Parti déjà blessé : on ne compte que ce qui lui est arrivé là-bas.
  r.health = r.health.map((h, i) => h / Number(r.memo[`depart_${i}`]));
  const lost = r.manIds.flatMap((id, i) => (r.memo[`mort_${i}`] === true ? [manById(state, id)?.name ?? ''] : [])).filter(Boolean);
  const { items } = r.loot;
  // Un braquage a pu vider la caisse pendant le trajet : prudents, ils n'en prennent pas plus que ce qu'il peut perdre.
  const money = r.target.type === 'commerce' && r.stance === 'prudent' ? Math.min(r.loot.money, safeDues(state, r.target.shopId)) : r.loot.money;
  // À la planque, même si le joueur est en ville. La part des hommes : `economy/teams.ts`.
  if (money) addDirty(ctx, money, 'coup', true);
  for (const item of items) addItem(ctx, item);
  // Jouée sous les yeux du joueur, la scène a déjà fait son bruit. Rappelés avant d'agir, ils n'en ont fait aucun.
  if (r.memo.vu !== true && r.memo.t0 !== undefined) addHeat(ctx, r.forecast.heat * r.progress, 'mission');
  r.memo.fini = true;
  const past = [...state.remote.history, { kind: r.kind, target: { ...r.target }, outcome, money, endedAt: state.time.now, lost }];
  const rest = state.time.now - CLOCK.weekDays * CLOCK.dayLength;
  state.remote.history = past.filter((h, i) => i >= past.length - HISTORY || (h.outcome === 'reussite' && h.endedAt > rest));
  ctx.emit({ type: 'team_done', missionId: r.id, kind: r.kind, outcome, money, lost });
}

// ---------------------------------------------------------------------------
// Commandes
// ---------------------------------------------------------------------------

export function checkRemoteCommand(state: GameState, command: RemoteCommand): RejectReason | null {
  if (command.type === 'send_team') return checkPlan(state, command.plan);
  const r = state.remote.missions.find((m) => m.id === command.missionId);
  return !r ? 'introuvable' : r.phase === 'trajet' || r.phase === 'action' ? null : 'inutile';
}

export function applyRemoteCommand(ctx: SimContext, command: RemoteCommand): RejectReason | null {
  const { state } = ctx, reason = checkRemoteCommand(state, command);
  if (reason) return reason;
  if (command.type === 'send_team') {
    send(ctx, command.plan);
    return null;
  }
  const r = state.remote.missions.find((m) => m.id === command.missionId)!;
  r.outcome = 'rappel';
  headBack(ctx, r, 'rappel');
  return null;
}

function send(ctx: SimContext, plan: RemotePlan): void {
  const { state } = ctx, { now } = state.time;
  const to = remotePlace(plan.target)!.pos, from = baseFor(state, to), known = forecastOf(state, plan), aller = travelTime(from, to);
  const health = plan.manIds.map((id) => startHealth(state, id));
  const r: RemoteMission = {
    kind: plan.kind, target: { ...plan.target }, manIds: [...plan.manIds], stance: plan.stance,
    id: newId(state), phase: 'trajet', startedAt: now, phaseStartedAt: now, phaseEndsAt: now + aller, forecast: known,
    pos: { ...from }, from, progress: 0, opposition: 1, health, alert: null, live: false, unitIds: [],
    loot: { money: 0, materials: 0, items: [] }, goods: [], outcome: null,
    memo: { graine: ctx.rng.int(1, MAX_SEED), chance: known.chance, aller },
  };
  health.forEach((h, i) => { r.memo[`depart_${i}`] = h; });
  state.remote.missions.push(r);
  ctx.emit({ type: 'team_sent', missionId: r.id, kind: r.kind, duration: known.duration });
}
/** Technique : un entier signé positif. */
const MAX_SEED = 0x7fffffff;
