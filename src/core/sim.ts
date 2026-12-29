/**
 * Assemble les modules et fait avancer la partie à 20 Hz.
 * Ordre d'un pas : positions précédentes -> player -> ai -> npc (puis people) -> traffic -> combat -> remote -> crowd -> world
 * -> crime -> justice -> contracts -> city -> property -> economy -> phone -> nav -> passage au bilan ou retour à la planque.
 * V4 : people, crime, justice et contracts attendent `V4_OPEN` ; nav tourne toujours. phone attend `PHONE_OPEN`.
 * Les commandes sont appliquées avant les pas, même en pause. Propriétaire : integrateur.
 */
import { applySquadCommand, checkSquadCommand, stepAi } from './ai';
import { applyCityCommand, checkCityCommand, newCity, stepCity } from './city';
import { applyCombatCommand, applyRemoteCommand, checkRemoteCommand, newRemote, stepCombat, stepRemote } from './combat';
import { applyContractCommand, checkContractCommand, newContracts, stepContracts } from './contracts';
import { applyCrimeCommand, checkCrimeCommand, newCrime, stepCrime } from './crime';
import { newCrowd, stepCrowd } from './crowd';
import {
  applyEconomyCommand, carryOver, checkEconomyCommand, initEconomy, newFinance, newLegacy, settleMission, stepEconomy,
} from './economy';
import { applyJusticeCommand, checkJusticeCommand, newJustice, serveTimeLeft, startCustody, stepJustice } from './justice';
import { applyNavCommand, checkNavCommand, newNav, retrace, rideTimeLeft, stepNav } from './nav';
import { applyNpcCommand, checkNpcCommand, newNpc, newPeople, stepNpc, stepPeople } from './npc';
import { applyPhoneCommand, checkPhoneCommand, hearRefusal, linkedCommand, newPhone, seedContacts, stepPhone } from './phone';
import { applyPlayerCommand, checkPlayerCommand, newPlayer, settlePlayer, stepPlayer } from './player';
import {
  applyPropertyCommand, applyShowroom, applyTenancyCommand, checkPropertyCommand, checkShowroom, checkTenancyCommand, newEstate, stepProperty,
} from './property';
import { JUSTICE, NAV } from '../data';
import { PHONE_OPEN, V4_OPEN, civicOf, noCost } from './query';
import { createRng, seedRng } from './rng';
import {
  BUSINESS_IDS, DISTRICT_IDS, MILESTONE_IDS, ROOM_IDS, SHOP_IDS, SITE_IDS, STAT_IDS, STREET_IDS, TICK_DT,
  type Command, type GameEvent, type GameState, type MapDef, type MilestoneId, type MilestoneState, type Phase,
  type PhoneCommand, type RejectReason, type SimContext, type StatId,
} from './types';
import { applyTrafficCommand, checkTrafficCommand, newTraffic, stepTraffic } from './traffic';
import {
  applyHomeCommand, applyShakedown, applyWorldCommand, checkHomeCommand, checkOnSite, checkShakedown, checkWorldCommand, getMap,
  initWorld, newHomes, settlePlaces, stepWorld,
} from './world';
import { applyVenueCommand, checkVenueCommand } from './world/venue';

/** Au-delà, le temps est perdu plutôt que rattrapé (onglet en arrière-plan). */
const MAX_STEPS_PER_UPDATE = 5;
/** Trajet passé en accéléré : après tant de millisecondes de calcul, la suite attend l'image suivante. */
const SKIP_BUDGET = 9;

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
    shops: byId(SHOP_IDS, () => ({ status: 'libre' as const, deal: null, until: 0, callUntil: null, nextCallAt: 0, wealth: 100, nextDueAt: 0 })),
    jobs: { armoredAt: 0, deliveryAt: 0 },
    districts: byId(DISTRICT_IDS, () => ({ reputation: 0, controlled: false, bossBeaten: false })),
    police: { heat: 0, level: 0, unseenFor: 0, bribesPaid: 0 },
    milestones: byId<MilestoneId, MilestoneState>(MILESTONE_IDS, () => ({ status: 'en_cours' })),
    unlocks: [],
    stats: byId<StatId, number>(STAT_IDS, () => 0),
    garage: [], traffic: newTraffic(), crowd: newCrowd(), city: newCity(0),
    mission: null, report: null,
    player: newPlayer(), remote: newRemote(), homes: newHomes(getMap()), npc: newNpc(), finance: newFinance(), estate: newEstate(getMap()),
    nav: newNav(), people: newPeople(), crime: newCrime(), justice: newJustice(), contracts: newContracts(), legacy: newLegacy(),
    phone: newPhone(seed),
  };
  const ctx = createContext(state, 0);
  initEconomy(ctx);
  initWorld(ctx);
  seedContacts(state);
  return state;
}

function setPhase(ctx: SimContext, to: Phase): void {
  const from = ctx.state.phase;
  if (from === to) return;
  ctx.state.phase = to;
  ctx.emit({ type: 'phase_changed', from, to });
}

/** Le personnage est en ville. */
const outing = (state: GameState): boolean => state.phase === 'mission' && state.mission?.sortie?.player === true;

/** V4 : fermée, ou pas le moment. À la planque ou en ville. */
const closed = (state: GameState): RejectReason | null =>
  !V4_OPEN ? 'verrouille' : state.phase === 'planque' || outing(state) ? null : 'mauvaise_phase';

const isPhone = (command: Command): command is PhoneCommand => command.type.startsWith('phone_');
/** Téléphone. Un choix qui porte la commande d'un autre système passe aussi tous les contrôles de cette commande. */
function checkPhone(state: GameState, command: PhoneCommand): RejectReason | null {
  if (!PHONE_OPEN) return 'verrouille';
  if (state.phase !== 'planque' && !outing(state)) return 'mauvaise_phase';
  const linked = linkedCommand(state, command);
  return checkPhoneCommand(state, command) ?? (linked ? checkCommand(state, linked) : null);
}

/** Raison pour laquelle une commande serait refusée, ou null. Pure : pour l'interface. */
export function checkCommand(state: GameState, command: Command): RejectReason | null {
  if (isPhone(command)) return checkPhone(state, command);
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
    case 'horn':
      return state.phase === 'mission' && state.mission?.sortie ? checkTrafficCommand(state, command) : 'mauvaise_phase';
    case 'set_drive_style':
      return state.phase === 'bilan' ? 'mauvaise_phase' : checkTrafficCommand(state, command);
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
    // --- V3 : la phase ici, le reste dans le module.
    case 'enter_city':
    case 'set_loadout':
      return state.phase === 'planque' ? checkPlayerCommand(state, command) : 'mauvaise_phase';
    case 'player_intent':
    case 'player_weapon':
    case 'player_reload':
    case 'player_accessory':
    case 'carry_body':
    case 'drop_body':
    case 'trunk_body':
    case 'surrender':
      return outing(state) ? checkPlayerCommand(state, command) : 'mauvaise_phase';
    case 'wear':
    case 'drop_good':
    case 'choose_sentence':
      return state.phase === 'planque' || outing(state) ? checkPlayerCommand(state, command) : 'mauvaise_phase';
    case 'squad_order':
      return outing(state) ? checkSquadCommand(state, command) : 'mauvaise_phase';
    case 'send_team':
    case 'recall_team':
      return state.phase === 'planque' || outing(state) ? checkRemoteCommand(state, command) : 'mauvaise_phase';
    case 'scout_home':
    case 'enter_home':
    case 'take_floor':
    case 'lock_try':
    case 'search_furniture':
    case 'take_good':
    case 'cut_alarm':
    case 'toggle_radio':
    case 'stop_task':
      return outing(state) ? checkHomeCommand(state, command) : 'mauvaise_phase';
    case 'use_venue':
      return outing(state) ? checkVenueCommand(state, getMap(), command) : 'mauvaise_phase';
    case 'test_drive':
    case 'take_display_car':
    case 'sell_wreck':
      return outing(state) ? checkShowroom(state, command) : 'mauvaise_phase';
    case 'demand':
    case 'greet':
    case 'give':
      return outing(state) ? checkNpcCommand(state, command) : 'mauvaise_phase';
    case 'collect_racket':
      return outing(state) ? checkShakedown(state, command) : 'mauvaise_phase';
    case 'buy_property':
    case 'sell_property':
    case 'squat_property':
    case 'leave_squat':
    case 'set_property_use':
    case 'renovate_property':
    case 'accept_tenant':
    case 'answer_tenant':
    case 'evict_tenant':
    case 'buy_car':
    case 'repaint_car':
    case 'move_car':
      return state.phase === 'planque' || outing(state) ? checkPropertyCommand(state, command) : 'mauvaise_phase';
    case 'sell_goods':
    case 'buy_supply':
    case 'set_laundering':
    case 'hire_lawyer':
    case 'move_cash':
      return state.phase === 'planque' || outing(state) ? checkEconomyCommand(state, command) : 'mauvaise_phase';
    // --- V4 : la carte d'abord, ouverte à tous ; le reste attend `V4_OPEN`.
    case 'set_target':
    case 'set_marker':
    case 'remove_marker':
    case 'buy_intel':
      return state.phase === 'bilan' ? 'mauvaise_phase' : checkNavCommand(state, command);
    case 'call_taxi':
    case 'take_taxi':
    case 'skip_ride':
    case 'leave_taxi':
      return outing(state) ? checkNavCommand(state, command) : 'mauvaise_phase';
    case 'scene_gesture':
    case 'wash_clothes':
    case 'case_action':
      return closed(state) ?? checkCrimeCommand(state, command);
    case 'open_trial':
    case 'trial_choice':
    case 'close_trial':
    case 'enter_prison':
    case 'leave_prison':
    case 'prison_act':
    case 'serve_time':
      return closed(state) ?? checkJusticeCommand(state, command);
    case 'accept_contract':
    case 'refuse_contract':
    case 'set_approach':
    case 'betray_contract':
    case 'close_contract':
    case 'answer_vengeance':
      return closed(state) ?? checkContractCommand(state, command);
    case 'squat_works':
    case 'squat_power':
    case 'squat_occupants':
    case 'set_rent':
    case 'tenant_service':
    case 'set_agency':
      return closed(state) ?? checkTenancyCommand(state, command);
    case 'buy_upgrade':
    case 'leave_city':
      if (!V4_OPEN) return 'verrouille';
      break;
    default:
  }
  return state.phase === 'planque' ? checkEconomyCommand(state, command) : 'mauvaise_phase';
}

function applyCommand(ctx: SimContext, command: Command): void {
  const { state } = ctx;
  let reason = checkCommand(state, command);
  if (isPhone(command)) {
    // Lue avant : le choix disparaît une fois fait. Un refus de la commande liée est annoncé pour elle, comme d'habitude.
    const linked = linkedCommand(state, command);
    reason ??= applyPhoneCommand(ctx, command);
    if (!reason && linked) applyCommand(ctx, linked);
  } else if (!reason) {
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
      case 'horn':
      case 'set_drive_style':
        reason = applyTrafficCommand(ctx, command);
        break;
      case 'answer_event':
        reason = applyCityCommand(ctx, command);
        break;
      case 'enter_city':
      case 'set_loadout':
      case 'player_intent':
      case 'player_weapon':
      case 'player_reload':
      case 'player_accessory':
      case 'carry_body':
      case 'drop_body':
      case 'trunk_body':
      case 'surrender':
      case 'wear':
      case 'drop_good':
      case 'choose_sentence':
        reason = applyPlayerCommand(ctx, command);
        if (!reason && command.type === 'enter_city') setPhase(ctx, 'mission');
        break;
      case 'squad_order':
        reason = applySquadCommand(ctx, command);
        break;
      case 'send_team':
      case 'recall_team':
        reason = applyRemoteCommand(ctx, command);
        break;
      case 'scout_home':
      case 'enter_home':
      case 'take_floor':
      case 'lock_try':
      case 'search_furniture':
      case 'take_good':
      case 'cut_alarm':
      case 'toggle_radio':
      case 'stop_task':
        reason = applyHomeCommand(ctx, command);
        break;
      case 'use_venue':
        reason = applyVenueCommand(ctx, command);
        break;
      case 'test_drive':
      case 'take_display_car':
      case 'sell_wreck':
        reason = applyShowroom(ctx, command);
        break;
      case 'demand':
      case 'greet':
      case 'give':
        reason = applyNpcCommand(ctx, command);
        break;
      case 'collect_racket':
        reason = applyShakedown(ctx, command);
        break;
      case 'buy_property':
      case 'sell_property':
      case 'squat_property':
      case 'leave_squat':
      case 'set_property_use':
      case 'renovate_property':
      case 'accept_tenant':
      case 'answer_tenant':
      case 'evict_tenant':
      case 'buy_car':
      case 'repaint_car':
      case 'move_car':
        reason = applyPropertyCommand(ctx, command);
        break;
      case 'set_target':
      case 'set_marker':
      case 'remove_marker':
      case 'buy_intel':
      case 'call_taxi':
      case 'take_taxi':
      case 'skip_ride':
      case 'leave_taxi':
        reason = applyNavCommand(ctx, command);
        break;
      case 'scene_gesture':
      case 'wash_clothes':
      case 'case_action':
        reason = applyCrimeCommand(ctx, command);
        break;
      case 'open_trial':
      case 'trial_choice':
      case 'close_trial':
      case 'enter_prison':
      case 'leave_prison':
      case 'prison_act':
      case 'serve_time':
        reason = applyJusticeCommand(ctx, command);
        break;
      case 'accept_contract':
      case 'refuse_contract':
      case 'set_approach':
      case 'betray_contract':
      case 'close_contract':
      case 'answer_vengeance':
        reason = applyContractCommand(ctx, command);
        break;
      case 'squat_works':
      case 'squat_power':
      case 'squat_occupants':
      case 'set_rent':
      case 'tenant_service':
      case 'set_agency':
        reason = applyTenancyCommand(ctx, command);
        break;
      case 'leave_city':
        reason = applyEconomyCommand(ctx, command);
        if (!reason) leaveCity(ctx, command);
        break;
      default:
        reason = applyEconomyCommand(ctx, command);
    }
  }
  if (reason) ctx.emit({ type: 'command_rejected', command, reason });
  // Le standard des taxis dit pourquoi il refuse.
  if (reason && PHONE_OPEN) hearRefusal(ctx, command, reason);
  finishMission(ctx);
}

/** Prestige : une ville neuve, à la place de l'ancienne. L'objet `state` reste le même, tout son contenu change. */
function leaveCity(ctx: SimContext, command: Extract<Command, { type: 'leave_city' }>): void {
  const { state } = ctx, fresh = createNewGame(ctx.rng.int(1, 2 ** 31 - 1));
  const event = carryOver(state, fresh, command);
  // Ses hommes l'ont suivi : une ville neuve, un répertoire neuf.
  fresh.phone = newPhone(fresh.seed, fresh.time.now);
  seedContacts(fresh);
  // Sa façon de conduire le suit.
  if (state.traffic.driveStyle) fresh.traffic.driveStyle = state.traffic.driveStyle;
  Object.assign(state, fresh);
  ctx.emit(event);
}

/** `world` a posé `mission.outcome` : règlement puis bilan, ou retour direct après une sortie sans histoire. */
function finishMission(ctx: SimContext): void {
  const { state } = ctx;
  if (state.phase !== 'mission' || !state.mission?.outcome) return;
  const { sortie } = state.mission;
  // Le personnage rentre toujours sans bilan : la ville est son mode normal.
  const quiet = sortie !== null && (sortie.player || !sortie.notable);
  settlePlayer(ctx);
  settleMission(ctx);
  state.time.paused = false;
  if (quiet) {
    state.mission = null;
    state.report = null;
    setPhase(ctx, 'planque');
    startCustody(ctx);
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
  stepPlayer(ctx);
  if (state.mission) stepAi(ctx);
  stepNpc(ctx);
  if (V4_OPEN) stepPeople(ctx);
  // V4 : au tribunal ou en prison, la rue n'existe pas.
  const inside = civicOf(ctx.state) !== null;
  if (!inside) stepTraffic(ctx);
  if (state.mission) stepCombat(ctx);
  stepRemote(ctx);
  if (!inside) stepCrowd(ctx);
  stepWorld(ctx);
  if (V4_OPEN) {
    stepCrime(ctx);
    stepJustice(ctx);
    stepContracts(ctx);
  }
  stepCity(ctx);
  stepProperty(ctx);
  stepEconomy(ctx);
  if (PHONE_OPEN) stepPhone(ctx);
  stepNav(ctx);
  finishMission(ctx);
}

/** `clock` : des millisecondes réelles, données par la page. Sans elle, un trajet accéléré joue tous ses pas. Le résultat d'un pas n'en dépend jamais. */
export function createSim(state: GameState, clock: () => number = () => 0): Sim {
  const map = getMap();
  const queue: Command[] = [];
  let accumulator = 0;
  let lastEvents: GameEvent[] = [];
  retrace(state, map);
  settlePlaces(createContext(state, 0));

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
      // Au poste, tout attend son choix : avocat ou peine.
      const frozen = () => state.time.paused || state.phase === 'bilan' || state.player.status.kind === 'arrete';
      // En pause, l'accumulateur garde sa valeur : `alpha` reste fixe et rien ne saute à l'écran.
      const once = () => {
        const events: GameEvent[] = [];
        step(createContext(state, TICK_DT, events, lastEvents));
        lastEvents = events;
        for (const event of events) all.push(event);
      };
      // V4. « Passer la peine » : des pas ordinaires, plus nombreux par image, jusqu'à la sortie.
      if (realDt > 0 && !frozen() && serveTimeLeft(state) > 0) {
        accumulator = 0;
        for (let i = 0; i < JUSTICE.prison.serve.steps && !frozen() && serveTimeLeft(state) > 0; i++) once();
        return all;
      }
      // « Passer le trajet » : pareil jusqu'à l'arrivée, ou jusqu'à un ennui (`nav` rend alors 0). En ville un pas coûte cher : le temps de calcul est borné.
      if (realDt > 0 && !frozen() && rideTimeLeft(state) > 0) {
        accumulator = 0;
        const from = clock();
        for (let i = 0; i < NAV.taxi.steps && !frozen() && rideTimeLeft(state) > 0 && clock() - from < SKIP_BUDGET; i++) once();
        return all;
      }
      if (!frozen()) accumulator += Math.min(realDt, MAX_STEPS_PER_UPDATE * TICK_DT);
      while (accumulator >= TICK_DT && !frozen()) {
        accumulator -= TICK_DT;
        once();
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
