/** Déroulé du braquage, des prises et des défenses de rue. */
import { ACTIONS, AI, ENEMIES, LOOT, MISSIONS, PLAYER, POLICE, STREETS } from '../../data';
// Le fichier lui-même : l'index de `ai` ne sort que la réflexion.
import { afterCar, comesByCar, sendByCar } from '../ai/habit';
import { giveOrder } from '../combat';
import { createItem, isManAvailable, rollLoot } from '../economy';
import { PHONE_OPEN, cellCenter, distance, frontOf, inRect, isActive, newId, rectCenter, toCell, unitById } from '../query';
import {
  PLAYER_ID,
  type ActionKind, type Cell, type ContainerKind, type EnemyId, type EventOf, type GameEvent, type GameState, type LootContainer, type LootDrop,
  type MissionOutcome, type MissionStage, type MissionState, type Objective, type ObjectiveId, type RejectReason,
  type SimContext, type StreetId, type Unit, type Vec2, type WorldCommand,
} from '../types';
// Le fichier lui-même, jamais `../nav` : il lit `world`, et rien n'est appelé au chargement.
import { driveTime } from '../nav/route';
import { findPath } from './geometry';
import { CITY } from './city';
import { clearSlots } from './garages';
import { addHeat, raiseAlarm, stepPolice } from './police';
import { dropGain, holdGain, loadVan, pocketGoods, takeRest, vanNear } from './prizes';
import { addPrize, isSiteAction, isSiteBox } from './sites';
import { searchBox, stepAction, isNewAction } from './actions';
import { crateStreet } from './population';
import {
  checkAction, checkSortieStart, endAction, endSortie, inActionRange, noteEvents, startAction, startSortie, stepSortie,
} from './sortie';
import { isTargeted } from './remote';
import { ROOM_AFTER, chiefOf, noteFall } from './chief';
import { heldBack, holdBack } from './reserve';
import { breakDeal, isTrading } from './shops';
import { isSiteGuard } from './sites';
import { isGuest, isHidden, isOnHisOwn, otherEntries, ownTeam, roomFor, spawnEnemy, spawnGroup, spawnTeam, squadList } from './spawn';
import { stepRadio } from './phone';
import { stepScenes } from './scenes';
import { isAtPeace } from './spots';
import { stepVisitors } from './visitors';
import { attackDelayMult, isWhollyHeld, noteCapture, noteLoss, sameDistrict, streetSquad } from './turf';

type StartCommand = Extract<WorldCommand, { type: 'start_mission' }>;

// ---------------------------------------------------------------------------
// Rues et contre-attaques
// ---------------------------------------------------------------------------

const alerts = new Map<StreetId, number>();
/** Secondes d'alerte avant l'assaut de cette rue : de quoi y aller en voiture depuis la planque. Un trajet cherché une fois par rue : ni l'une ni l'autre ne bougent. */
export function alertOf(streetId: StreetId): number {
  let alert = alerts.get(streetId);
  if (alert === undefined) alerts.set(streetId, (alert = Math.min(MISSIONS.defense.alertMax, MISSIONS.defense.warning + driveTime(CITY, CITY.hideout.vehicleSpawn.pos, rectCenter(CITY.streets[streetId].captureZone)))));
  return alert;
}
/** Premier instant libre à partir de `at` : deux assauts restent espacés, on doit pouvoir défendre chaque rue, et souffler entre deux. */
function freeTime(state: GameState, streetId: StreetId, at: number): number {
  const held = isWhollyHeld(state, streetId), { streetIds } = CITY;
  for (let i = 0; i < streetIds.length; i++) {
    for (const other of streetIds) {
      const { attack } = state.streets[other], gap = held && sameDistrict(streetId, other) ? MISSIONS.defense.heldGap : MISSIONS.defense.minGap;
      if (other !== streetId && attack && Math.abs(attack.at - at) < gap) at = attack.at + gap;
    }
  }
  return at;
}
export function scheduleAttack(ctx: SimContext, streetId: StreetId, delay: number): void {
  const { state } = ctx, street = state.streets[streetId], { now } = state.time;
  // Un assaut annoncé qu'on remplace vient d'avoir lieu, sauf si une trêve le remet : dans un quartier tenu en entier, le calme se compte depuis lui.
  const rest = street.attack?.warned && isWhollyHeld(state, streetId) && !isAtPeace(state, street.gang, streetId) ? MISSIONS.defense.heldGap : 0;
  street.attack = { at: freeTime(state, streetId, now + Math.max(delay * attackDelayMult(state, streetId), alertOf(streetId), rest)), warned: false };
}
/** La dernière rue du quartier vient de tomber : les assauts déjà prévus s'écartent. Celui qui est annoncé ne bouge plus. */
function spreadAttacks(state: GameState, streetId: StreetId): void {
  if (!isWhollyHeld(state, streetId)) return;
  const waiting = CITY.streetIds.filter((s) => sameDistrict(s, streetId) && state.streets[s].attack?.warned === false).map((id) => ({ id, at: state.streets[id].attack!.at })).sort((a, b) => a.at - b.at);
  for (const { id } of waiting) state.streets[id].attack = null;
  for (const { id, at } of waiting) state.streets[id].attack = { at: freeTime(state, id, at), warned: false };
}

export function captureStreet(ctx: SimContext, streetId: StreetId): void {
  const street = ctx.state.streets[streetId];
  street.owner = 'joueur';
  street.heldSince = ctx.state.time.now;
  if (ctx.state.mission) holdBack(ctx.state.mission, streetId, []);
  ctx.emit({ type: 'street_captured', streetId });
  noteCapture(ctx, streetId);
  scheduleAttack(ctx, streetId, MISSIONS.defense.firstDelay);
  spreadAttacks(ctx.state, streetId);
}

export function loseStreet(ctx: SimContext, streetId: StreetId): void {
  const street = ctx.state.streets[streetId];
  street.owner = 'gang';
  street.heldSince = null;
  street.attack = null;
  ctx.emit({ type: 'street_lost', streetId });
  noteLoss(ctx, streetId);
  const { mission } = ctx.state;
  if (!mission?.sortie) return;
  // Le gang se réinstalle : les hommes de l'assaut s'il en reste, sinon des guetteurs, tout de suite.
  const front = mission.sortie.fronts[streetId];
  front.deployed = mission.units.some((u) => u.faction === 'gang' && u.gang !== null && u.ai?.streetId === streetId && isFighting(u));
  front.refillAt = mission.elapsed;
}

export function stepStreets(ctx: SimContext): void {
  const { state } = ctx;
  const { mission } = state;
  for (const id of ctx.map.streetIds) {
    const attack = state.streets[id].attack;
    if (!attack) continue;
    // En balade, l'heure tourne ; en mission ou pendant une action, le décompte attend.
    // V3. Des hommes partis la défendre : l'assaut attend l'issue de leur mission.
    if ((mission && (!mission.sortie || mission.sortie.civic || mission.sortie.actionStartedAt !== null)) || isTargeted(state, { type: 'rue', streetId: id }, 'defendre')) {
      attack.at += ctx.dt;
      continue;
    }
    // Téléphone. Trêve ou partage : le décompte attend la fin de l'accord. Un assaut déjà annoncé est remis, avec une nouvelle alerte.
    if (isAtPeace(state, state.streets[id].gang, id)) {
      if (attack.warned) scheduleAttack(ctx, id, MISSIONS.defense.warning * 2);
      else attack.at += ctx.dt;
      continue;
    }
    if (!attack.warned && state.time.now >= attack.at - alertOf(id)) {
      attack.warned = true;
      ctx.emit({ type: 'street_attack_warning', streetId: id, at: attack.at });
    }
    if (state.time.now < attack.at) continue;
    if (mission && inActionRange(mission, id)) startAction(ctx, mission, 'defense', id);
    else loseStreet(ctx, id);
  }
}

// ---------------------------------------------------------------------------
// Départ
// ---------------------------------------------------------------------------

export function checkStart(state: GameState, c: StartCommand): RejectReason | null {
  if (state.mission) return 'mauvaise_phase';
  const street = state.streets[c.streetId];
  if (!street) return 'introuvable';
  if (c.kind === 'sortie') {
    const reason = checkSortieStart(state, c.streetId, c.vehicleId);
    if (reason) return reason;
  } else if (c.kind === 'braquage') {
    if (c.streetId !== CITY.heist.streetId) return 'introuvable';
    if (state.time.now < state.heist.availableAt || !isTrading(state, CITY.heist.buildingId)) return 'pas_encore_disponible';
  } else if (c.kind === 'prise') {
    if (!CITY.streetIds.includes(c.streetId)) return 'introuvable';
    if (!state.unlocks.includes('prise_rue') || !state.unlocks.includes(c.streetId)) return 'verrouille';
    if (street.owner === 'joueur') return 'rue_deja_tenue';
  } else {
    if (street.owner !== 'joueur') return 'rue_non_tenue';
    if (!street.attack?.warned) return 'pas_encore_disponible';
    if (isTargeted(state, { type: 'rue', streetId: c.streetId }, 'defendre')) return 'deja_fait';
  }
  const ids = c.manIds;
  if (!ids.length || ids.length > MISSIONS.squadMax || new Set(ids).size !== ids.length) return 'equipe_invalide';
  for (const id of ids) {
    if (!state.men.some((m) => m.id === id)) return 'introuvable';
    if (!isManAvailable(state, id)) return 'homme_indisponible';
  }
  return null;
}

function objective(id: ObjectiveId, target: number, optional = false): Objective {
  return { id, optional, done: false, progress: 0, target };
}

export const OBJECTIVES: Record<ActionKind, () => Objective[]> = {
  braquage: () => [objective('ouvrir_caisse', 1), objective('ouvrir_coffre', 1, true), objective('sortir', 1)],
  // Tenir la zone suffit : un ennemi caché ne bloque jamais la fin.
  prise: () => [objective('eliminer_gang', 1, true), objective('tenir_zone', MISSIONS.prise.holdTime)],
  defense: () => [objective('repousser_vagues', MISSIONS.defense.waves)],
  // V2, à dérouler dans `actions.ts` (dev-monde).
  racket: () => [objective('convaincre', 1)],
  fourgon: () => [objective('bloquer_fourgon', 1), objective('ouvrir_fourgon', 1), objective('sortir', 1)],
  entrepot: () => [objective('vider_entrepot', ACTIONS.entrepot.cratesToWin), objective('sortir', 1)],
  bijouterie: () => [objective('vider_vitrines', ACTIONS.bijouterie.showcasesToWin), objective('sortir', 1)],
  livraison: () => [objective('livrer', 1)],
  train_fret: () => [objective('fouiller_wagons', ACTIONS.train_fret.wagonsToWin), objective('sortir', 1)],
  coffre_banque: () => [objective('ouvrir_salle', ACTIONS.coffre_banque.doorTime), objective('vider_casiers', ACTIONS.coffre_banque.lockersToWin), objective('sortir', 1)],
  vente_encheres: () => [objective('prendre_lots', ACTIONS.vente_encheres.lotsToWin), objective('sortir', 1)],
};

export function addContainer(ctx: SimContext, mission: MissionState, kind: ContainerKind, cell: Cell, unit: Unit | null, openTime: number): void {
  mission.containers.push({
    id: newId(ctx.state), kind, cell: { ...cell }, unitId: unit?.id ?? null, opened: false, openTime, progress: 0,
  });
}

export function startMission(ctx: SimContext, c: StartCommand): void {
  if (c.kind === 'sortie') {
    startSortie(ctx, c.manIds, c.streetId, c.vehicleId);
    return;
  }
  const { state, map, rng } = ctx;
  const { streetId } = c;
  const kind = c.kind;
  const street = map.streets[streetId];
  const data = STREETS[streetId];
  const capture = rectCenter(street.captureZone);
  const door = map.heist.doors[0];
  const target: Vec2 = kind === 'braquage' ? { x: door.cx + 0.5, z: door.cz + 0.5 } : capture;
  const mission: MissionState = {
    id: newId(state), kind, streetId, stage: kind === 'defense' ? 'action' : 'approche', elapsed: 0, sortie: null,
    area: { ...street.area }, exitZone: { ...street.exitZone },
    captureZone: kind === 'braquage' ? null : { ...street.captureZone },
    units: [], containers: [], props: [], fires: [], smokes: [], objectives: OBJECTIVES[kind](),
    reinforcements: {
      left: kind === 'prise' ? data.reinforcementWaves : kind === 'defense' ? MISSIONS.defense.waves : 0,
      nextAt: kind === 'defense' ? MISSIONS.reinforcementDelay : null,
    },
    gangMorale: AI.gangMoraleStart,
    loot: { money: 0, materials: 0, items: [] },
    outcome: null,
    memo: { lieu_x: target.x, lieu_z: target.z, tenue: 0, police_a: null, police_niveau: 0 },
  };
  state.mission = mission;
  state.police.unseenFor = Math.min(0, state.police.unseenFor);

  // Conteneurs avant les unités : personne n'apparaît dessus.
  if (kind === 'braquage') {
    addContainer(ctx, mission, 'caisse_enregistreuse', map.heist.registerCell, null, LOOT.sources.caisse_enregistreuse.openTime);
    addContainer(ctx, mission, 'coffre_fort', map.heist.safeCell, null, LOOT.sources.coffre_fort.openTime);
  } else if (kind === 'prise') {
    for (const cell of rng.shuffle(street.containerSpots).slice(0, data.containers)) {
      addContainer(ctx, mission, 'caisse', cell, null, LOOT.sources.caisse.openTime);
    }
  }

  // En défense, l'équipe tient déjà la rue et regarde vers l'est, d'où vient l'assaut.
  spawnTeam(ctx, mission, c.manIds, kind === 'defense' ? street.captureZone : street.playerSpawn, Math.PI / 2);

  if (kind !== 'defense' && state.streets[streetId].owner === 'gang') {
    const squad = streetSquad(ctx, streetId, kind === 'braquage' ? MISSIONS.braquage.gang : data.gang);
    // Le chef d'abord : le premier poste est le sien.
    squad.sort((a, b) => Number(isBoss(b)) - Number(isBoss(a)));
    const posts = [street.enemySpawns[0], ...rng.shuffle(street.enemySpawns.slice(1))];
    const west = rectCenter(street.playerSpawn);
    squad.forEach((enemy, i) => {
      const post = posts[i % posts.length];
      // Un homme sur trois patrouille, jamais le premier.
      spawnEnemy(ctx, mission, enemy, i % 3 === 2 ? 'patrouille' : 'garde', post, null, west);
    });
  }
  if (kind === 'braquage') {
    const clerk = spawnEnemy(ctx, mission, 'epicier', 'civil', map.heist.clerkPos, null, target);
    mission.memo.epicier = clerk.id;
  }
  if (kind !== 'defense') {
    const [min, max] = AI.civilian.count;
    const spots = rng.shuffle(street.civilianSpawns);
    const count = rng.int(min, max);
    for (let i = 0; i < count; i++) {
      spawnEnemy(ctx, mission, 'passant', 'civil', spots[i % spots.length], null, rng.pick(street.civilianSpawns));
    }
  }
  updateObjectives(ctx, mission);
  writeTexts(state, mission);
  ctx.emit({ type: 'mission_started', kind, streetId });
  ctx.emit({ type: 'mission_stage', stage: mission.stage });
}

// ---------------------------------------------------------------------------
// Déroulé
// ---------------------------------------------------------------------------

export function setStage(ctx: SimContext, mission: MissionState, stage: MissionStage): void {
  if (mission.stage === stage) return;
  mission.stage = stage;
  ctx.emit({ type: 'mission_stage', stage });
}

export function goLoud(ctx: SimContext, mission: MissionState): void {
  // En ville, le calme revient un moment après la dernière alerte : voir `stepCalm`.
  if (mission.sortie) mission.memo.alerte_a = mission.elapsed;
  if (mission.stage === 'approche') setStage(ctx, mission, 'action');
}

function getObjective(mission: MissionState, id: ObjectiveId): Objective | null {
  return mission.objectives.find((o) => o.id === id) ?? null;
}

export function setObjective(ctx: SimContext, mission: MissionState, id: ObjectiveId, progress: number, target: number, done: boolean): void {
  const o = getObjective(mission, id);
  if (!o || (o.progress === progress && o.target === target && o.done === done)) return;
  o.progress = progress;
  o.target = target;
  o.done = done;
  ctx.emit({ type: 'objective_updated', objectiveId: id, progress, target, done });
}

/** Chef de gang : premier poste, dernière vague, butin à part. */
const isBoss = (enemy: EnemyId | null | undefined) => !!enemy && ENEMIES[enemy].boss;
/** Encore au combat : ceux qui s'enfuient ne comptent plus. */
export function isFighting(u: Unit): boolean {
  return isActive(u) && u.ai?.mode !== 'fuite' && u.order?.type !== 'fuir';
}
/** En ville, seulement les hommes de la rue de l'action. */
function isOpponent(mission: MissionState, u: Unit): boolean {
  return u.faction === 'gang' && (!mission.sortie || (u.ai?.streetId === mission.streetId && !isSiteGuard(mission, u.id) && u.memo.visite === undefined));
}
function gangFighting(mission: MissionState): number {
  let n = 0;
  for (const u of mission.units) if (isOpponent(mission, u) && isFighting(u)) n++;
  return n;
}

function readEvents(ctx: SimContext, mission: MissionState, events: readonly GameEvent[]): void {
  const { state } = ctx;
  for (const e of events) {
    switch (e.type) {
      case 'shot':
        if (e.faction === 'equipe') {
          mission.memo.lieu_x = e.from.x;
          mission.memo.lieu_z = e.from.z;
        }
        goLoud(ctx, mission);
        break;
      case 'enemy_spotted':
        // Un passant qui regarde l'équipe ne donne pas l'alerte ; son appel, si.
        if (unitById(state, e.spotterId)?.faction !== 'civil') goLoud(ctx, mission);
        break;
      case 'witness_reported':
        if (e.unitId === mission.memo.epicier) mission.memo.alarme = true;
        goLoud(ctx, mission);
        break;
      case 'melee':
        if (e.targetId !== null) goLoud(ctx, mission);
        break;
      case 'fire_started':
        goLoud(ctx, mission);
        break;
      case 'search_started': {
        const box = mission.containers.find((c) => c.id === e.containerId);
        if (box && box.cell.level === undefined && (box.kind === 'caisse_enregistreuse' || box.kind === 'coffre_fort')) startRobbery(ctx, mission);
        else if (box && mission.sortie) searchBox(ctx, mission, box);
        break;
      }
      case 'vehicle_boarded': {
        // Ce qui traînait dedans, une seule fois.
        const v = unitById(state, e.unitId)?.faction === 'equipe' ? state.traffic.vehicles.find((x) => x.id === e.vehicleId) : null;
        if (!v) break;
        mission.loot.money += v.trunk.money;
        mission.loot.materials += v.trunk.materials;
        mission.loot.items.push(...v.trunk.items);
        v.trunk = { money: 0, materials: 0, items: [] };
        break;
      }
      case 'crowd_reported':
        goLoud(ctx, mission);
        break;
      case 'search_finished':
        openContainer(ctx, mission, e);
        break;
      case 'unit_down':
      case 'unit_died':
        noteFall(state, mission, e);
        addBody(ctx, mission, e);
        break;
      case 'reinforcements_called':
        callReinforcements(ctx, mission, unitById(state, e.unitId)?.ai?.streetId ?? mission.streetId);
        break;
      case 'gang_broken': {
        // En défense, seule la vague présente fuit : la suivante arrive quand même.
        const r = frontOf(mission, e.streetId).reinforcements;
        if (mission.kind === 'defense' && e.streetId === mission.streetId) {
          // La dernière : ceux qui attendaient dehors repartent avec elle.
          if (r.left === 0) holdBack(mission, e.streetId, []);
          break;
        }
        r.left = 0;
        r.nextAt = null;
        break;
      }
      default:
    }
  }
}

function callReinforcements(ctx: SimContext, mission: MissionState, streetId: StreetId): void {
  const r = frontOf(mission, streetId).reinforcements;
  if (r.left <= 0 || r.nextAt !== null) return;
  r.nextAt = mission.elapsed + MISSIONS.reinforcementDelay;
  // Leur voiture part dès l'alerte ; ceux qui n'y tiennent pas viennent à pied, à l'heure habituelle.
  if (mission.kind === 'prise' && mission.streetId === streetId && comesByCar(ctx.state.streets[streetId].gang)) {
    sendByCar(ctx, mission, streetSquad(ctx, streetId, STREETS[streetId].reinforcement));
  }
}

function addBody(ctx: SimContext, mission: MissionState, e: EventOf<'unit_down'> | EventOf<'unit_died'>): void {
  if (e.faction !== 'gang' && e.faction !== 'police') return;
  if (mission.containers.some((c) => c.unitId === e.unitId)) return;
  const unit = unitById(ctx.state, e.unitId);
  if (!unit) return;
  const source = isBoss(unit.enemy) ? 'boss' : 'corps';
  addContainer(ctx, mission, 'corps', toCell(unit.pos), unit, LOOT.sources[source].openTime);
}

/** Vide un conteneur dans `mission.loot`. Null s'il est déjà ouvert : jamais deux tirages. */
function takeLoot(ctx: SimContext, mission: MissionState, box: LootContainer, unit: Unit | null): LootDrop | null {
  // Ce qu'il avait laissé faute de place : ni tirage, ni expérience, seulement les objets.
  if (box.opened || takeRest(ctx, mission, box, unit)) return null;
  box.opened = true;
  if (mission.sortie) {
    // La première caisse ouverte lance l'attente de la prochaine livraison.
    const streetId = crateStreet(ctx, box);
    const street = streetId && ctx.state.streets[streetId];
    if (street && street.cratesReadyAt <= ctx.state.time.now) street.cratesReadyAt = ctx.state.time.now + MISSIONS.sortie.crateRefill;
  }
  const body = unitById(ctx.state, box.unitId);
  // La porte de la salle des coffres : rien dedans, les casiers sont derrière.
  if (box.kind === 'coffre_fort' && box.cell.level !== undefined) return { money: 0, materials: 0, items: [] };
  const loot = rollLoot(ctx, box.kind === 'corps' && isBoss(body?.enemy) ? 'boss' : box.kind);
  const van = mission.sortie && box.kind === 'wagon' ? vanNear(ctx, cellCenter(box.cell)) : null, goods = mission.sortie ? addPrize(ctx, mission, box, loot, van !== null) : [];
  // Caisse vendue par l'indic : elle n'est jamais vide.
  if (box.id === ctx.state.city.memo.indic_caisse && !loot.items.length) {
    loot.items.push(createItem(ctx, ctx.rng.weighted(LOOT.itemWeights), null));
  }
  if (body?.dropItem) loot.items.push(body.dropItem);
  if (mission.sortie && isSiteAction(mission.kind) && isSiteBox(mission.kind, box)) holdGain(mission, loot.money); else mission.loot.money += loot.money;
  if (van) { loadVan(ctx, van, goods, loot, cellCenter(box.cell)); return loot; }
  mission.loot.materials += loot.materials;
  mission.loot.items.push(...loot.items);
  if (goods.length) pocketGoods(ctx, mission, box, goods, unit);
  return loot;
}

function openContainer(ctx: SimContext, mission: MissionState, e: EventOf<'search_finished'>): void {
  const box = mission.containers.find((c) => c.id === e.containerId);
  const loot = box && takeLoot(ctx, mission, box, unitById(ctx.state, e.unitId));
  if (!loot) return;
  ctx.emit({
    type: 'container_opened', containerId: box.id, unitId: e.unitId,
    pos: cellCenter(box.cell), loot,
  });
}

/**
 * Rue gagnée : le reste est ramassé d'office, fouilles en cours comprises.
 * Sans `container_opened` : ni rafale de sons, ni expérience ou statistique de fouille. Le bilan annonce le tout.
 */
export function sweepLoot(ctx: SimContext, mission: MissionState): void {
  for (const box of mission.containers) {
    if (mission.sortie) {
      // En ville, seulement les caisses et les corps de la rue gagnée.
      const owner = box.kind === 'corps' ? unitById(ctx.state, box.unitId)?.ai?.streetId : crateStreet(ctx, box);
      if (owner !== mission.streetId) continue;
    }
    takeLoot(ctx, mission, box, null);
  }
}

/** L'équipe se dévoile dans l'épicerie : la jauge monte et l'épicier va donner l'alarme. */
function startRobbery(ctx: SimContext, mission: MissionState): void {
  if (mission.sortie && !prepareRobbery(ctx, mission)) return;
  if (!mission.sortie && mission.kind !== 'braquage') return;
  if (mission.memo.braquage_a !== undefined) return;
  mission.memo.braquage_a = mission.elapsed;
  breakDeal(ctx, 'epicerie');
  addHeat(ctx, POLICE.heat.heistStart, 'mission');
  goLoud(ctx, mission);
}

/**
 * En ville, fouiller la caisse ou le coffre lance l'action. Faux s'il n'y a rien de neuf : braquage déjà lancé,
 * ou coffre resté fermé après un braquage.
 */
function prepareRobbery(ctx: SimContext, mission: MissionState): boolean {
  const { heist, time } = ctx.state;
  if (mission.kind === 'braquage' || time.now < heist.availableAt) return false;
  if (!mission.containers.some((c) => c.kind === 'caisse_enregistreuse' && !c.opened)) return false;
  if (mission.kind === 'defense') {
    // La rue d'abord : pas de seconde action, mais l'épicier réagit et se méfiera autant.
    delete mission.memo.braquage_a;
    delete mission.memo.alarme;
    heist.availableAt = time.now + MISSIONS.braquage.cooldown;
    return true;
  }
  if (mission.kind !== 'sortie') endAction(ctx, mission, 'repli');
  startAction(ctx, mission, 'braquage', ctx.map.heist.streetId);
  return true;
}

function stepAlarm(ctx: SimContext, mission: MissionState): void {
  const { memo } = mission;
  if ((!mission.sortie && mission.kind !== 'braquage') || memo.alarme) return;
  // En ville, entrer dans l'épicerie ne suffit jamais : c'est la fouille qui compte.
  if (mission.sortie && typeof memo.braquage_a !== 'number') return;
  if (typeof memo.braquage_a !== 'number') {
    // Entrer arme au poing après avoir été repéré lance aussi le braquage.
    if (mission.stage !== 'approche' && mission.units.some((u) => u.faction === 'equipe' && isActive(u)
      && inRect(u.pos, ctx.map.heist.interior))) startRobbery(ctx, mission);
    return;
  }
  if (mission.elapsed < memo.braquage_a + MISSIONS.braquage.clerkAlarmDelay) return;
  memo.alarme = true;
  const clerk = unitById(ctx.state, Number(memo.epicier));
  if (clerk && (isActive(clerk) || clerk.life === 'parti')) raiseAlarm(ctx);
}

/** Fuyard arrivé sous les yeux de l'équipe : il continue vers une entrée cachée, de préférence sans la croiser. */
function runOutOfSight(ctx: SimContext, mission: MissionState, u: Unit): void {
  const team = mission.units.filter((o) => o.faction === 'equipe' && isActive(o));
  const hidden = otherEntries(ctx, u.pos).filter((p) => isHidden(ctx, mission, p));
  const ahead = (p: Vec2) => team.every((o) => distance(o.pos, p) > distance(u.pos, p));
  const spots = [...hidden.filter(ahead), ...hidden.filter((p) => !ahead(p))];
  for (const to of spots.slice(0, 4)) if (!giveOrder(ctx, u.id, { type: 'fuir', to })) return;
}

/** Gang, police et civils en fuite sortent de la carte au bord de l'aire. En ville, jamais sous les yeux de l'équipe. */
function stepDepartures(ctx: SimContext, mission: MissionState): void {
  const { area } = mission;
  for (const u of mission.units) {
    if (u.faction === 'equipe' || !isActive(u)) continue;
    const order = u.order;
    const running = order?.type === 'fuir';
    if (!running && u.ai?.mode !== 'fuite') continue;
    const reached = running && order.to !== null && Math.hypot(order.to.x - u.pos.x, order.to.z - u.pos.z) <= 1.5;
    const atEdge = u.pos.x < area.cx + 1.5 || u.pos.z < area.cz + 1.5
      || u.pos.x > area.cx + area.w - 1.5 || u.pos.z > area.cz + area.d - 1.5;
    if (!reached && !atEdge) continue;
    if (mission.sortie && !isHidden(ctx, mission, u.pos)) {
      const onWay = running && !reached && order.to !== null && isHidden(ctx, mission, order.to);
      if (!onWay && ctx.state.time.tick % 10 === 0) runOutOfSight(ctx, mission, u);
      continue;
    }
    u.life = 'parti';
    ctx.emit({ type: 'unit_left', unitId: u.id, faction: u.faction, pos: { ...u.pos } });
  }
}

function stepReinforcements(ctx: SimContext, mission: MissionState): void {
  const r = frontOf(mission, mission.streetId).reinforcements;
  const { memo } = mission;
  const street = ctx.map.streets[mission.streetId];
  const data = STREETS[mission.streetId];
  if (mission.kind === 'defense' && r.nextAt !== null && memo.vague && !memo.vague_finie && gangFighting(mission) === 0) {
    // Vague repoussée en avance : la suivante n'attend pas.
    memo.vague_finie = true;
    r.nextAt = Math.min(r.nextAt, mission.elapsed + MISSIONS.reinforcementDelay);
  }
  // Téléphone. Un accord signé pendant la défense : plus de vague. Une rue que le joueur attaque se défend toujours.
  if (mission.kind === 'defense' && r.left > 0 && isAtPeace(ctx.state, ctx.state.streets[mission.streetId].gang, mission.streetId)) Object.assign(r, { left: 0, nextAt: null });
  if (r.nextAt === null || r.left <= 0 || mission.elapsed < r.nextAt) return;
  const home = rectCenter(street.captureZone);
  const defense = mission.kind === 'defense';
  const wave = defense ? Number(memo.vague ?? 0) + 1 : 1;
  // Le chef ne vient qu'avec la dernière vague.
  const squad = defense
    ? streetSquad(ctx, mission.streetId, data.gang, MISSIONS.defense.waveSizeMult).filter((e) => !isBoss(e) || r.left === 1)
    : afterCar(mission) ?? streetSquad(ctx, mission.streetId, data.reinforcement);
  // Une entrée de plus à chaque vague. En ville, sans entrée hors de vue, on réessaie au pas suivant.
  if (squad.length && !spawnGroup(ctx, mission, squad, 'assaut', street.reinforcementSpawns, wave, home, 'gang')) return;
  r.left--;
  r.nextAt = null;
  // Cet appel est servi : le renfort suivant de la même prise a droit au sien, en voiture ou à pied.
  delete memo.auto_pour;
  if (defense) {
    memo.vague = wave;
    memo.vague_finie = false;
    // Des hommes frais : la débandade de la vague précédente ne les concerne pas.
    frontOf(mission, mission.streetId).gangMorale = AI.gangMoraleStart;
    if (r.left > 0) r.nextAt = mission.elapsed + MISSIONS.defense.waveInterval;
  }
}

/**
 * Défense : ceux de la vague qui n'ont pas eu de place entrent dès qu'il y en a une. Plus aucun assaillant debout et toujours pas de
 * place : on les attend encore `ROOM_AFTER` secondes en tout, puis ils renoncent.
 */
function stepWave(ctx: SimContext, mission: MissionState): void {
  const { memo, streetId } = mission, held = mission.sortie && mission.kind === 'defense' ? heldBack(mission, streetId) : [];
  if (!held.length) return;
  const r = frontOf(mission, streetId).reinforcements, street = ctx.map.streets[streetId];
  if (r.left === 0 && gangFighting(mission) === 0) memo.vague_attend = Number(memo.vague_attend ?? 0) + ctx.dt;
  if (Number(memo.vague_attend ?? 0) >= ROOM_AFTER || isAtPeace(ctx.state, ctx.state.streets[streetId].gang, streetId)) {
    holdBack(mission, streetId, []);
    return;
  }
  if (roomFor(ctx, mission, 1) < 1) return;
  // `spawnGroup` remet dehors ceux qui n'entrent toujours pas.
  holdBack(mission, streetId, []);
  if (!spawnGroup(ctx, mission, held.map((h) => h.enemy), 'assaut', street.reinforcementSpawns, 1, rectCenter(street.captureZone), 'gang')) holdBack(mission, streetId, held);
}

function updateObjectives(ctx: SimContext, mission: MissionState): void {
  if (isNewAction(mission.kind)) {
    stepAction(ctx, mission);
    return;
  }
  const { memo } = mission;
  if (mission.kind === 'braquage') {
    const register = mission.containers.some((c) => c.kind === 'caisse_enregistreuse' && c.opened);
    const safe = mission.containers.some((c) => c.kind === 'coffre_fort' && c.opened);
    setObjective(ctx, mission, 'ouvrir_caisse', register ? 1 : 0, 1, register);
    setObjective(ctx, mission, 'ouvrir_coffre', safe ? 1 : 0, 1, safe);
    if (mission.sortie) {
      const team = mission.units.filter((u) => u.faction === 'equipe' && isActive(u));
      const out = team.filter((u) => !inRect(u.pos, ctx.map.heist.interior)).length;
      setObjective(ctx, mission, 'sortir', register ? out : 0, Math.max(1, team.length), register && team.length > 0 && out === team.length);
      return;
    }
    if (register) setStage(ctx, mission, 'fuite');
    let standing = 0, inside = 0;
    for (const u of mission.units) {
      if (u.faction !== 'equipe' || !isActive(u)) continue;
      standing++;
      if (inRect(u.pos, mission.exitZone)) inside++;
      else memo.sorti_de_zone = true;
    }
    // Avant la caisse, être dans la zone de départ ne compte pas.
    const progress = register ? inside : 0;
    setObjective(ctx, mission, 'sortir', progress, Math.max(1, standing), register && standing > 0 && inside === standing);
    return;
  }
  if (mission.kind === 'prise') {
    let total = 0;
    for (const u of mission.units) if (isOpponent(mission, u)) total++;
    const left = gangFighting(mission);
    setObjective(ctx, mission, 'eliminer_gang', total - left, Math.max(1, total),
      left === 0 && frontOf(mission, mission.streetId).reinforcements.nextAt === null
      && (!mission.sortie || (mission.sortie.fronts[mission.streetId].deployed && !heldBack(mission, mission.streetId).length && !chiefOf(ctx.state, mission, mission.streetId))));
    stepHold(ctx, mission);
    return;
  }
  const arrived = Number(memo.vague ?? 0);
  const { left, nextAt } = frontOf(mission, mission.streetId).reinforcements;
  const broken = left === 0 && nextAt === null;
  const clear = gangFighting(mission) === 0 && !heldBack(mission, mission.streetId).length;
  const target = MISSIONS.defense.waves;
  const progress = clear ? (broken ? target : arrived) : Math.max(0, arrived - 1);
  setObjective(ctx, mission, 'repousser_vagues', progress, target, clear && broken);
}

/** Zone tenue par l'équipe seule : le temps avance. Disputée : il s'arrête. Vide : il redescend. */
function stepHold(ctx: SimContext, mission: MissionState): void {
  const { memo } = mission;
  const zone = mission.captureZone!;
  let team = 0, gang = 0;
  for (const u of mission.units) {
    // Une zone ne se tient qu'à pied.
    if (u.vehicleId !== null || !inRect(u.pos, zone)) continue;
    if (u.faction === 'equipe' && isActive(u) && !isGuest(u)) team++;
    else if (u.faction === 'gang' && isFighting(u)) gang++;
  }
  const holdTime = MISSIONS.prise.holdTime;
  let held = Number(memo.tenue);
  if (team && !gang) held += ctx.dt;
  else if (!team) held -= ctx.dt;
  // La rue du chef ne tombe pas tant qu'il n'est pas à terre. En ville, même s'il n'est pas encore entré ou s'il s'est enfui : il viendra.
  const due = mission.sortie ? chiefOf(ctx.state, mission, mission.streetId) : null;
  const boss = due ?? mission.units.find((u) => isBoss(u.enemy) && u.ai?.streetId === mission.streetId && (mission.sortie ? isFighting(u) : isActive(u)));
  held = Math.max(0, Math.min(boss ? holdTime - 1 : holdTime, held));
  memo.chef = boss && held >= holdTime - 1 ? boss.name : null;
  if (due && !due.unit) memo.chef_vient = true;
  else delete memo.chef_vient;
  memo.tenue = held;
  memo.dispute = team > 0 && gang > 0;
  if (held > 0) {
    goLoud(ctx, mission);
    // Le gang ne laisse pas sa rue sans réagir.
    callReinforcements(ctx, mission, mission.streetId);
  }
  // Marge d'arrondi : 400 pas de 0,05 s ne font pas exactement 20.
  const done = held >= holdTime - ctx.dt / 2;
  setObjective(ctx, mission, 'tenir_zone', done ? holdTime : Math.floor(held), holdTime, done);
}

// ---------------------------------------------------------------------------
// Fin
// ---------------------------------------------------------------------------

/** Un homme à terre hors de la zone, que l'on peut encore ramener. */
function manLeftBehind(mission: MissionState): boolean {
  return mission.units.some((u) => u.faction === 'equipe' && u.life === 'a_terre'
    && u.carriedBy === null && !inRect(u.pos, mission.exitZone));
}

/** À terre dans la zone de sortie, ou porté par un homme qui y est. */
function isRescued(mission: MissionState, unit: Unit): boolean {
  if (inRect(unit.pos, mission.exitZone)) return true;
  const carrier = unit.carriedBy === null ? null : mission.units.find((u) => u.id === unit.carriedBy);
  return !!carrier && inRect(carrier.pos, mission.exitZone);
}

function checkEnd(ctx: SimContext, mission: MissionState): void {
  let standing = 0, inside = 0;
  for (const u of mission.units) {
    if (u.faction !== 'equipe' || !isActive(u) || isGuest(u)) continue;
    standing++;
    if (inRect(u.pos, mission.exitZone)) inside++;
  }
  // Le personnage laissé à terre trop longtemps : la sortie s'arrête là, même si ses hommes tiennent debout.
  const fallen = mission.sortie?.player && mission.units.some((u) => u.manId === PLAYER_ID && u.life === 'mort');
  if (!standing || fallen) {
    // On le voit tomber avant l'hôpital.
    const { now } = ctx.state.time;
    if (mission.sortie?.player && now < Number(mission.memo.tombeA ??= now) + PLAYER.hospital.fallTime) return;
    endMission(ctx, 'defaite');
  } else if (mission.sortie) {
    // Une sortie ne finit que sur demande : `extract`. L'action en cours, elle, peut finir.
    checkAction(ctx, mission);
  } else if (mission.kind === 'braquage') {
    const robbed = getObjective(mission, 'ouvrir_caisse')?.done ?? false;
    const leaving = robbed || (mission.stage !== 'approche' && mission.memo.sorti_de_zone === true);
    // S'il reste un homme à terre dehors, on attend : le ramener, ou partir sans lui avec `extract`.
    if (inside === standing && leaving && !manLeftBehind(mission)) endMission(ctx, robbed ? 'victoire' : 'repli');
  } else if (mission.objectives.every((o) => o.done || o.optional)) {
    endMission(ctx, 'victoire');
  }
}

export function checkExtract(state: GameState): RejectReason | null {
  const mission = state.mission;
  if (!mission || mission.outcome) return 'mauvaise_phase';
  // Téléphone : ceux qu'il a appelés, en route ou déjà venus, n'empêchent pas de rentrer. `recallArrivals` les ramène.
  const standing = ownTeam(mission).filter((u) => !isOnHisOwn(u) || inRect(u.pos, mission.exitZone));
  const outside = standing.filter((u) => !inRect(u.pos, mission.exitZone));
  if (outside.length === standing.length) return 'personne_dans_la_zone';
  // Au braquage, un seul homme sorti ne sauve pas les autres : tous ceux qui tiennent debout doivent être là.
  // Un homme enfermé, sans aucun chemin vers la sortie, ne bloque pas le départ.
  const exit = rectCenter(mission.exitZone);
  const canLeave = (u: Unit) => {
    // `findPath` s'arrête au plus près quand le point est inaccessible : on vérifie où il mène.
    const end = findPath(state, CITY, u.pos, exit)?.at(-1);
    return !!end && inRect(end, mission.exitZone);
  };
  return (mission.kind === 'braquage' || mission.sortie) && outside.some(canLeave) ? 'equipe_hors_zone' : null;
}

export function extract(ctx: SimContext): void {
  const mission = ctx.state.mission!;
  if (mission.sortie) {
    dropGain(mission);
    if (mission.kind !== 'sortie') endAction(ctx, mission, 'repli');
    endSortie(ctx, mission, 'repli');
    return;
  }
  const robbed = mission.kind === 'braquage' && (getObjective(mission, 'ouvrir_caisse')?.done ?? false);
  endMission(ctx, robbed ? 'victoire' : 'repli');
}

/** V3. Fin d'une sortie du personnage hors de la planque : arrestation. Pour `player`, qui a déjà posé son `status`. */
export function endOuting(ctx: SimContext): void {
  const { mission } = ctx.state;
  // V4. Une scène au tribunal ou en prison ne finit que par `leaveCivic`.
  if (mission?.sortie?.player && !mission.sortie.civic && !mission.outcome) endMission(ctx, 'defaite');
}

function endMission(ctx: SimContext, outcome: MissionOutcome): void {
  const { state, rng } = ctx;
  const mission = state.mission!;
  if (mission.sortie) {
    dropGain(mission);
    if (mission.kind !== 'sortie') endAction(ctx, mission, outcome);
    endSortie(ctx, mission, outcome);
    return;
  }
  const { kind, streetId } = mission;
  if (kind !== 'braquage' && outcome === 'victoire') sweepLoot(ctx, mission);
  if (outcome !== 'defaite' && (kind === 'braquage' || outcome === 'repli')) {
    for (const u of mission.units) {
      if (u.faction !== 'equipe' || !isActive(u) || !inRect(u.pos, mission.exitZone)) continue;
      u.life = 'parti';
      ctx.emit({ type: 'unit_left', unitId: u.id, faction: 'equipe', pos: { ...u.pos } });
    }
  }
  if (kind === 'braquage' || outcome !== 'victoire') {
    // Abandonné : à terre et pas ramené. Un homme debout hors de la zone, lui, s'éclipse et survit.
    // `carriedBy` reste en place : `settleMission` s'en sert.
    for (const u of mission.units) {
      if (u.faction === 'equipe' && u.life === 'a_terre' && !isRescued(mission, u)) u.life = 'mort';
    }
  }
  setStage(ctx, mission, 'terminee');
  if (kind === 'braquage') {
    state.heist.availableAt = state.time.now + MISSIONS.braquage.cooldown;
    if (outcome === 'victoire') state.heist.done++;
  } else if (kind === 'prise') {
    if (outcome === 'victoire') captureStreet(ctx, streetId);
  } else if (outcome === 'victoire') {
    const [min, max] = MISSIONS.defense.interval;
    scheduleAttack(ctx, streetId, rng.range(min, max));
    ctx.emit({ type: 'street_defended', streetId });
  } else {
    loseStreet(ctx, streetId);
  }
  // En dernier : le règlement lit les rues et les unités déjà à jour.
  mission.outcome = outcome;
  ctx.emit({ type: 'mission_ended', kind, streetId, outcome, quiet: false });
}

// ---------------------------------------------------------------------------
// Textes
// ---------------------------------------------------------------------------

/** Phrase courte à afficher telle quelle. Aussi dans `mission.memo['texte_' + objective.id]`. */
export function objectiveText(state: GameState, o: Objective): string {
  const mission = state.mission;
  if (!mission) return '';
  const { memo } = mission;
  const { nextAt } = frontOf(mission, mission.streetId).reinforcements;
  const seconds = (at: number) => Math.max(0, Math.ceil(at - mission.elapsed));
  switch (o.id) {
    case 'ouvrir_caisse':
      return o.done ? 'Caisse vidée' : mission.stage === 'approche' ? "Entrer dans l'épicerie et vider la caisse" : 'Vider la caisse';
    case 'ouvrir_coffre':
      return o.done ? 'Coffre ouvert' : 'Percer le coffre, au fond du magasin';
    case 'sortir':
      if (mission.kind === 'fourgon') return o.progress || getObjective(mission, 'ouvrir_fourgon')?.done ? "S'éloigner du fourgon" : "Puis s'éloigner";
      if (mission.kind === 'entrepot') return getObjective(mission, 'vider_entrepot')?.done ? `Sortir de l'entrepôt (${o.progress}/${o.target})` : "Puis ressortir de l'entrepôt";
      if (mission.kind === 'bijouterie') return getObjective(mission, 'vider_vitrines')?.done ? `Sortir de la bijouterie (${o.progress}/${o.target})` : 'Puis ressortir de la bijouterie';
      if (mission.kind === 'train_fret') return getObjective(mission, 'fouiller_wagons')?.done ? `S'éloigner du train (${o.progress}/${o.target})` : "Puis s'éloigner du train";
      if (mission.kind === 'coffre_banque') return getObjective(mission, 'vider_casiers')?.done ? `Sortir de la banque (${o.progress}/${o.target})` : 'Puis ressortir de la banque';
      if (mission.kind === 'vente_encheres') return getObjective(mission, 'prendre_lots')?.done ? `Sortir de la salle des ventes (${o.progress}/${o.target})` : 'Puis ressortir de la salle des ventes';
      if (mission.sortie) {
        return getObjective(mission, 'ouvrir_caisse')?.done
          ? `Sortir de l'épicerie (${o.progress}/${o.target})` : "Puis ressortir de l'épicerie";
      }
      if (!getObjective(mission, 'ouvrir_caisse')?.done) return 'Puis repartir par la zone de sortie';
      if (manLeftBehind(mission)) return 'Ramener le blessé à la sortie, ou partir sans lui';
      return `Ramener l'équipe à la sortie (${o.progress}/${o.target})`;
    case 'eliminer_gang':
      if (nextAt !== null) return `Renforts du gang dans ${seconds(nextAt)} s`;
      return o.done ? 'Gang éliminé' : `Éliminer le gang (${o.progress}/${o.target})`;
    case 'tenir_zone':
      if (o.done) return 'La rue est à nous';
      if (typeof memo.chef === 'string' && memo.chef_vient === true) return `${memo.chef} arrive : garde la zone`;
      if (typeof memo.chef === 'string') return `${memo.chef} tient encore la rue : mets-le à terre`;
      if (memo.dispute) return 'Zone disputée : chasser le gang';
      return Number(memo.tenue) > 0 ? `Tenir la zone (${o.progress}/${o.target} s)` : 'Prendre position dans la zone';
    case 'repousser_vagues':
      if (o.done) return 'Assaut repoussé';
      if (nextAt !== null && gangFighting(mission) === 0) {
        return `Se mettre à couvert : assaut dans ${seconds(nextAt)} s`;
      }
      return `Repousser la vague ${Math.max(1, Number(memo.vague ?? 0))} sur ${o.target}`;
    case 'convaincre': return o.done ? 'Affaire conclue' : 'Rester devant le commerçant';
    case 'bloquer_fourgon': return o.done ? 'Fourgon arrêté' : 'Bloquer la route du fourgon';
    case 'ouvrir_fourgon':
      return o.done ? 'Fourgon vidé' : o.progress ? `Vider le fourgon (${o.progress}/${o.target})` : "Ouvrir l'arrière du fourgon";
    case 'vider_entrepot': return `Fouiller les caisses (${o.progress}/${o.target})`;
    case 'vider_vitrines': return `Vider les vitrines (${o.progress}/${o.target})`;
    case 'fouiller_wagons': return `Fouiller les wagons (${o.progress}/${o.target})`;
    case 'ouvrir_salle': return o.done ? 'Salle des coffres ouverte' : `Ouvrir la salle des coffres, à ${ACTIONS.coffre_banque.doorMen} (${o.progress}/${o.target} s)`;
    case 'vider_casiers': return `Vider les casiers (${o.progress}/${o.target})`;
    case 'prendre_lots': return `Prendre les lots (${o.progress}/${o.target})`;
    case 'livrer': {
      if (o.done) return 'Livraison faite';
      const left = seconds((mission.sortie?.actionStartedAt ?? 0) + ACTIONS.livraison.timeLimit);
      return `Conduire la camionnette à destination (${left} s)`;
    }
  }
}

function writeTexts(state: GameState, mission: MissionState): void {
  for (const o of mission.objectives) mission.memo[`texte_${o.id}`] = objectiveText(state, o);
}

export function stepMission(ctx: SimContext, events: readonly GameEvent[]): void {
  const mission = ctx.state.mission;
  if (!mission || mission.outcome) return;
  mission.elapsed += ctx.dt;
  // V4. Au tribunal ou en prison : ni patrouille, ni population, ni fin de sortie.
  if (mission.sortie?.civic) return;
  clearSlots(ctx, mission);
  noteEvents(ctx, mission, events);
  readEvents(ctx, mission, events);
  if (mission.stage === 'approche'
    && mission.units.some((u) => u.faction === 'gang' && isActive(u) && u.ai?.mode === 'combat')) goLoud(ctx, mission);
  if (PHONE_OPEN && mission.sortie?.player) {
    stepScenes(ctx, mission);
    stepVisitors(ctx, mission);
    stepRadio(ctx, mission);
  }
  stepDepartures(ctx, mission);
  stepAlarm(ctx, mission);
  stepReinforcements(ctx, mission);
  stepWave(ctx, mission);
  stepPolice(ctx, mission);
  if (mission.sortie) stepSortie(ctx, mission, events);
  if (mission.kind !== 'sortie') updateObjectives(ctx, mission);
  checkEnd(ctx, mission);
  writeTexts(ctx.state, mission);
}
