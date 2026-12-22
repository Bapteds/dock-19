/**
 * Assemble les modules et fait avancer la partie à 20 Hz.
 * Ordre d'un pas : positions précédentes -> ai -> traffic -> combat -> crowd -> world -> city -> economy -> passage au bilan.
 * Les commandes sont appliquées avant les pas, même en pause. Propriétaire : integrateur.
 */
import { stepAi } from './ai';
import { applyCityCommand, checkCityCommand, newCity, stepCity } from './city';
import { applyCombatCommand, stepCombat } from './combat';
import { newCrowd, stepCrowd } from './crowd';
import {
  applyEconomyCommand, checkEconomyCommand, initEconomy, settleMission, stepEconomy,
} from './economy';
import { noCost } from './query';
import { createRng, seedRng } from './rng';
import {
  BUSINESS_IDS, DISTRICT_IDS, MILESTONE_IDS, ROOM_IDS, SHOP_IDS, SITE_IDS, STAT_IDS, STREET_IDS, TICK_DT,
  type Command, type GameEvent, type GameState, type MapDef, type MilestoneId, type MilestoneState, type Phase,
  type RejectReason, type SimContext, type StatId,
} from './types';
import { applyTrafficCommand, checkTrafficCommand, newTraffic, stepTraffic } from './traffic';
import { applyWorldCommand, checkOnSite, checkWorldCommand, getMap, initWorld, stepWorld } from './world';

/** Au-delà, le temps est perdu plutôt que rattrapé (onglet en arrière-plan). */
const MAX_STEPS_PER_UPDATE = 5;

export interface Sim {
  /** Lecture seule hors de `src/core`. Une partie chargée crée un nouveau `Sim` : ne pas garder `state` en cache. */
  readonly state: GameState;
  readonly map: MapDef;
  /** Met la commande en file ; appliquée au prochain `update`, même en pause. */
  dispatch(command: Command): void;
  /** Avance du temps réel écoulé (secondes) et rend tous les événements produits, dans l'ordre. */
  update(realDt: number): GameEvent[];
  /** Position entre deux pas, 0 à 1, pour interpoler prevPos -> pos. */
  readonly alpha: number;
}

/** Contexte hors du pas : création de partie, tests d'équilibrage. */
export function createContext(state: GameState, dt: number, events: GameEvent[] = [], lastEvents: GameEvent[] = []): SimContext {
  return {
    state, dt, events, lastEvents, map: getMap(),
    rng: createRng(() => state.rng),
    emit: (event) => { events.push(event); },
  };
}

function byId<K extends string, V>(ids: readonly K[], value: () => V): Record<K, V> {
  return Object.fromEntries(ids.map((id) => [id, value()])) as Record<K, V>;
}

export function createNewGame(seed: number): GameState {
  const state: GameState = {
    seed, rng: seedRng(seed), nextId: 1,
    time: { tick: 0, now: 0, paused: false },
    phase: 'planque',
    resources: noCost(),
    men: [], recruits: [], nextRecruitRefreshAt: 0, nextPaydayAt: 0,
    items: {}, lootPity: 0,
    rooms: byId(ROOM_IDS, () => ({ level: 0 })),
    businesses: byId(BUSINESS_IDS, () => ({ level: 0, streetId: null, stored: noCost() })),
    // `initWorld` donne chaque rue à son gang.
    streets: byId(STREET_IDS, () => ({ owner: 'gang' as const, gang: 'frappes' as const, heldSince: null, attack: null, cratesReadyAt: 0 })),
    heist: { availableAt: 0, done: 0 },
    sites: byId(SITE_IDS, () => ({ availableAt: 0, done: 0 })),
    shops: byId(SHOP_IDS, () => ({ status: 'libre' as const, deal: null, until: 0, callUntil: null, nextCallAt: 0 })),
    jobs: { armoredAt: 0, deliveryAt: 0 },
    districts: byId(DISTRICT_IDS, () => ({ reputation: 0, controlled: false, bossBeaten: false })),
    police: { heat: 0, level: 0, unseenFor: 0, bribesPaid: 0 },
    milestones: byId<MilestoneId, MilestoneState>(MILESTONE_IDS, () => ({ status: 'en_cours' })),
    unlocks: [],
    stats: byId<StatId, number>(STAT_IDS, () => 0),
    garage: [], traffic: newTraffic(), crowd: newCrowd(), city: newCity(0),
    mission: null, report: null,
  };
  const ctx = createContext(state, 0);
  initEconomy(ctx);
  initWorld(ctx);
  return state;
}

function setPhase(ctx: SimContext, to: Phase): void {
  const from = ctx.state.phase;
  if (from === to) return;
  ctx.state.phase = to;
  ctx.emit({ type: 'phase_changed', from, to });
}

/** Raison pour laquelle une commande serait refusée, ou null. Pure : pour l'interface. */
export function checkCommand(state: GameState, command: Command): RejectReason | null {
  switch (command.type) {
    case 'set_paused':
      return state.phase === 'bilan' ? 'mauvaise_phase' : null;
    case 'close_report':
      return state.phase === 'bilan' ? null : 'mauvaise_phase';
    case 'order':
    case 'set_fire_mode':
    case 'extract':
      if (state.phase !== 'mission') return 'mauvaise_phase';
      return command.type === 'extract' ? checkWorldCommand(state, command) : null;
    case 'start_mission':
    case 'pay_bribe':
      return state.phase === 'planque' ? checkWorldCommand(state, command) : 'mauvaise_phase';
    case 'call_men':
    case 'send_home':
    case 'defend_now':
    case 'racket':
    case 'start_delivery':
      return state.phase === 'mission' && state.mission?.sortie ? checkWorldCommand(state, command) : 'mauvaise_phase';
    case 'drive':
      return state.phase === 'mission' && state.mission?.sortie ? checkTrafficCommand(state, command) : 'mauvaise_phase';
    case 'answer_event':
      return state.phase === 'mission' && state.mission?.sortie ? checkCityCommand(state, command) : 'mauvaise_phase';
    case 'collect':
    case 'upgrade_business':
    case 'build_business':
      if (state.phase === 'mission' && state.mission?.sortie) {
        // En ville, un business se gère devant son local.
        const streetId = command.type === 'build_business' ? command.streetId
          : command.businessId && state.businesses[command.businessId].streetId;
        return streetId ? checkOnSite(state, streetId) ?? checkEconomyCommand(state, command) : 'introuvable';
      }
      break;
    default:
  }
  return state.phase === 'planque' ? checkEconomyCommand(state, command) : 'mauvaise_phase';
}

function applyCommand(ctx: SimContext, command: Command): void {
  const { state } = ctx;
  let reason = checkCommand(state, command);
  if (!reason) {
    switch (command.type) {
      case 'set_paused':
        if (state.time.paused !== command.paused) {
          state.time.paused = command.paused;
          ctx.emit({ type: 'pause_changed', paused: command.paused });
        }
        break;
      case 'close_report':
        state.mission = null;
        state.report = null;
        setPhase(ctx, 'planque');
        break;
      case 'order':
      case 'set_fire_mode':
        reason = applyCombatCommand(ctx, command);
        break;
      case 'start_mission':
      case 'extract':
      case 'pay_bribe':
      case 'call_men':
      case 'send_home':
      case 'defend_now':
      case 'racket':
      case 'start_delivery':
        reason = applyWorldCommand(ctx, command);
        if (!reason && command.type === 'start_mission') setPhase(ctx, 'mission');
        break;
      case 'drive':
        reason = applyTrafficCommand(ctx, command);
        break;
      case 'answer_event':
        reason = applyCityCommand(ctx, command);
        break;
      default:
        reason = applyEconomyCommand(ctx, command);
    }
  }
  if (reason) ctx.emit({ type: 'command_rejected', command, reason });
  finishMission(ctx);
}

/** `world` a posé `mission.outcome` : règlement puis bilan, ou retour direct après une sortie sans histoire. */
function finishMission(ctx: SimContext): void {
  const { state } = ctx;
  if (state.phase !== 'mission' || !state.mission?.outcome) return;
  const quiet = state.mission.sortie !== null && !state.mission.sortie.notable;
  settleMission(ctx);
  state.time.paused = false;
  if (quiet) {
    state.mission = null;
    state.report = null;
    setPhase(ctx, 'planque');
    return;
  }
  setPhase(ctx, 'bilan');
}

function step(ctx: SimContext): void {
  const { state } = ctx;
  state.time.tick++;
  state.time.now += ctx.dt;
  for (const list of [state.mission?.units ?? [], state.traffic.vehicles, state.crowd.walkers]) {
    for (const body of list) {
      body.prevPos.x = body.pos.x;
      body.prevPos.z = body.pos.z;
      body.prevHeading = body.heading;
    }
  }
  if (state.mission) stepAi(ctx);
  stepTraffic(ctx);
  if (state.mission) stepCombat(ctx);
  stepCrowd(ctx);
  stepWorld(ctx);
  stepCity(ctx);
  stepEconomy(ctx);
  finishMission(ctx);
}

export function createSim(state: GameState): Sim {
  const map = getMap();
  const queue: Command[] = [];
  let accumulator = 0;
  let lastEvents: GameEvent[] = [];

  return {
    state,
    map,
    get alpha() {
      return Math.min(accumulator / TICK_DT, 1);
    },
    dispatch(command) {
      queue.push(command);
    },
    update(realDt) {
      const all: GameEvent[] = [];
      if (queue.length) {
        const ctx = createContext(state, 0, all);
        for (const command of queue.splice(0)) applyCommand(ctx, command);
      }
      const frozen = () => state.time.paused || state.phase === 'bilan';
      // En pause, l'accumulateur garde sa valeur : `alpha` reste fixe et rien ne saute à l'écran.
      if (!frozen()) accumulator += Math.min(realDt, MAX_STEPS_PER_UPDATE * TICK_DT);
      while (accumulator >= TICK_DT && !frozen()) {
        accumulator -= TICK_DT;
        const events: GameEvent[] = [];
        step(createContext(state, TICK_DT, events, lastEvents));
        lastEvents = events;
        for (const event of events) all.push(event);
      }
      return all;
    },
  };
}

/**
 * Joue quelques secondes d'une partie jetable pendant le chargement : tables construites et code déjà compilé, sinon le
 * premier pas en ville dure plus de 50 ms. Une tranche par appel, vrai quand c'est fini.
 */
export function createWarmUp(): () => boolean {
  // Une graine qu'aucune vraie partie ne tire : les caches des modules ne peuvent pas la confondre.
  const state = createNewGame(-1);
  const sim = createSim(state);
  const manIds = state.men.map((m) => m.id);
  sim.dispatch({ type: 'start_mission', kind: 'sortie', streetId: sim.map.hideout.streetId, manIds });
  let steps = 0;
  const car = sim.map.objects.find((o) => o.asset === 'voiture_a')?.id;
  return () => {
    const unitIds = state.mission?.units.filter((u) => u.faction === 'equipe').map((u) => u.id) ?? [];
    if (steps === 10 && car) sim.dispatch({ type: 'order', unitIds, order: { type: 'monter', vehicle: car } });
    if (steps === 40) sim.dispatch({ type: 'order', unitIds, order: { type: 'aller', to: { x: 100, z: 60 }, run: true } });
    for (let i = 0; i < 5; i++) { sim.update(TICK_DT + 1e-9); steps++; }
    return steps >= 200;
  };
}
