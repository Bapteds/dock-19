/** Jauge de recherche et arrivées de la police. */
import { AI, CRIME, JUSTICE, MISSIONS, NPC, POLICE } from '../../data';
import { caseOfBody } from '../crime';
import { isOpen, lastAct, outing, personIdOf, sceneOf } from '../crime/common';
import { heardAt, witnessed } from '../crime/discover';
import { travelTime } from '../crime/emergency';
import { gap, streetSide } from '../crime/place';
import { noteSights, sawIt, seesNow } from '../crime/sight';
import extra from '../../data/police.json';
import { V4_OPEN, clamp, distance, headingTo, inRect, isActive, streetAt, unitById } from '../query';
import type { CaseFile, EventOf, FloorTrip, GameEvent, MissionState, PoliceState, SimContext, Unit, Vec2 } from '../types';
import { aboard, countPatrol, isOurs, isPatrol, noteRaids, sendCars, sendWalkersHome, stepRoadblocks } from './patrol';
import { flatsOf, inHome, streetHomesOf } from './home/flats';
import { callSpot } from './home/active';
import { isCountry } from './sector';
import { floorOf } from './sheet';
import { venueShops } from './venue/facts';
import { addProp, spawnGroup, squadList } from './spawn';

type HeatCause = EventOf<'heat_changed'>['cause'];

/** Tirs vus en ville : `streetShot` par coup jusqu'à `streetShotMax`, puis la patrouille part dans `shotDelay` secondes. Clés que `PoliceData` ne décrit pas encore. */
const STREET = extra.heat;

/** Campagne, bois et côtes : la patrouille met plus de temps à venir. */
const slowAt = (ctx: SimContext, at: Vec2): number => (isCountry(ctx.map, streetSide(ctx.map, at)) ? POLICE.countryDelay : 1);
/** Là où est l'équipe. Les missions du menu se jouent toutes dans un quartier. */
function slowHere(ctx: SimContext, mission: MissionState): number {
  const lead = mission.sortie ? mission.units.find((u) => u.faction === 'equipe' && isActive(u)) : undefined;
  return lead ? slowAt(ctx, lead.pos) : 1;
}

/** Les missions lancées du menu gardent la police de la V1. */
const MENU_MAX_LEVEL = 2;

function updateLevel(ctx: SimContext): void {
  const { police, mission } = ctx.state;
  const max = mission && !mission.sortie ? Math.min(POLICE.maxLevel, MENU_MAX_LEVEL) : POLICE.maxLevel;
  const from = police.level;
  let to = 0;
  for (const l of POLICE.levels) {
    if (l.level > max) continue;
    // Pour redescendre, il faut passer nettement sous le seuil : le niveau ne clignote pas.
    const threshold = l.level <= from ? l.threshold - POLICE.decay.levelDownMargin : l.threshold;
    if (police.heat >= threshold) to = Math.max(to, l.level);
  }
  if (to === from) return;
  police.level = to as PoliceState['level'];
  ctx.emit({ type: 'police_level_changed', from, to });
}

export function addHeat(ctx: SimContext, amount: number, cause: HeatCause): void {
  const police = ctx.state.police;
  const before = police.heat;
  police.heat = clamp(before + amount, 0, 100);
  if (police.heat === before) return;
  // La baisse est continue : un événement par point entier suffit.
  if (cause !== 'baisse' || Math.floor(before) !== Math.floor(police.heat)) {
    ctx.emit({ type: 'heat_changed', heat: police.heat, delta: police.heat - before, cause });
  }
  updateLevel(ctx);
}

/** Alarme de l'épicier : une patrouille part à coup sûr. */
export function raiseAlarm(ctx: SimContext): void {
  const patrol = POLICE.levels[0].threshold - ctx.state.police.heat;
  addHeat(ctx, Math.max(POLICE.heat.witness, patrol), 'temoin');
}

/**
 * V3. Alarme d'une maison, ou appel d'un habitant : une patrouille part à coup sûr vers `at` et arrive dans `delay` secondes, le double en campagne,
 * plus tôt si une autre est déjà en route. Rend l'heure d'arrivée (`time.now`).
 */
export function callPatrol(
  ctx: SimContext, mission: MissionState, at: Vec2, delay: number, heat: number, cause: HeatCause = 'temoin',
): number {
  const { police, time } = ctx.state, { memo } = mission;
  const blind = blindCaller(ctx, at, cause);
  if (blind !== null) {
    // Il n'a rien vu : `crime` envoie une voiture voir le lieu, et personne n'est recherché.
    const u = unitById(ctx.state, blind), who = personIdOf(ctx.state, u), file = caseToldAt(ctx, at);
    if (file) witnessed(ctx, file, who, who && u ? u.name : null, false);
    else heardAt(ctx, at, who);
    return time.now + travelTime(ctx, 'police', at);
  }
  addHeat(ctx, Math.max(heat, POLICE.levels[0].threshold - police.heat), cause);
  const planned = typeof memo.police_a === 'number' ? memo.police_a : Infinity;
  const arrival = Math.min(planned, mission.elapsed + delay * slowAt(ctx, at));
  memo.police_a = arrival;
  memo.police_niveau = police.level;
  // Même si les patrouilles de ce niveau sont déjà toutes venues.
  const data = POLICE.levels.find((l) => l.level === police.level), key = `police_vagues_${police.level}`;
  if (data) memo[key] = Math.min(Number(memo[key] ?? 0), data.maxWaves - 1);
  memo.appel_x = at.x;
  memo.appel_z = at.z;
  // Dans un immeuble : l'étage d'où vient l'appel.
  if (at.level === undefined) delete memo.appel_etage; else memo.appel_etage = at.level;
  return time.now + arrival - mission.elapsed;
}

/**
 * V4. L'habitant dont l'appel vient d'aboutir à cette adresse, s'il n'a vu personne : il a seulement entendu. null : un appel d'une autre
 * sorte (alarme, agent, gérant), ou quelqu'un l'a vu. Resté enfermé (`closeHome`), il est encore au téléphone.
 */
function blindCaller(ctx: SimContext, at: Vec2, cause: HeatCause): number | null {
  const { state, map, events } = ctx;
  if (!V4_OPEN || !outing(state)) return null;
  const home = cause === 'cambriolage' && state.homes.active === null ? [...streetHomesOf(map), ...flatsOf(map), ...venueShops(map)].find((h) => distance(callSpot(h), at) < 0.5 && floorOf(callSpot(h)) === floorOf(at)) : undefined;
  const callers = events.flatMap((e) => (e.type === 'call_stopped' && e.done && distance(e.pos, at) <= CALL_REACH ? [e.unitId] : []));
  if (home) for (const u of state.mission!.units) if (u.faction !== 'equipe' && isActive(u) && inHome(map, home, u.pos) && state.npc.minds[u.id]?.call) callers.push(u.id);
  return callers.length && !callers.some((id) => sawIt(state, id)) ? callers[0] : null;
}
/** Un appel donné sur le pas d'une porte est celui de cette maison. */
const CALL_REACH = 6;

/** Victime de l'équipe, comptée une seule fois : à terre, ou morte sur le coup. */
function victimHeat(ctx: SimContext, mission: MissionState, e: EventOf<'unit_down'> | EventOf<'unit_died'>): number {
  if (e.faction === 'equipe') return 0;
  const key = `victime_${e.unitId}`;
  if (mission.memo[key]) return 0;
  mission.memo[key] = true;
  if (e.killerFaction !== 'equipe') return 0;
  return e.faction === 'gang' ? POLICE.heat.gangDeath
    : e.faction === 'police' ? POLICE.heat.policeDeath : POLICE.heat.civilianDeath;
}

/** V4. L'affaire dont parle un témoin placé là : proche et la plus récente, comme `crime` la choisit (`told`). null : aucune, ou V4 fermée. */
function caseToldAt({ state, map }: SimContext, at: Vec2): CaseFile | null {
  if (!V4_OPEN) return null;
  const { witnessTime, witnessRange } = CRIME.cases;
  return state.crime.cases.filter((c) => isOpen(c) && state.time.now - lastAct(c) <= witnessTime
    && Math.min(gap(c.pos, at), gap(sceneOf(map, c), at)) <= witnessRange).sort((a, b) => lastAct(b) - lastAct(a))[0] ?? null;
}
/** V4. Recherche d'un appel passé de là : 0 si ce crime a déjà fait monter la jauge. La patrouille, elle, part quand même (`callPatrol`). */
export function callHeat(ctx: SimContext, at: Vec2, heat: number): number {
  return caseToldAt(ctx, at)?.heatPaid ? 0 : heat;
}

/** Appel venu d'un étage : secondes laissées à la patrouille pour y arriver, puis pour y jeter un œil. */
const REACH_FLOOR = 75, LOOK = 12;
/** Venue pour un étage, la patrouille ne repart pas avant d'y être montée : jusque-là, la recherche ne baisse pas. */
function isChecking({ state }: SimContext, mission: MissionState): boolean {
  const { memo, elapsed } = mission, { verif_etage: level, verif_fin: until } = memo;
  if (typeof until !== 'number') return false;
  if (elapsed >= until || !countPatrol(mission, state.homes.trips)) { delete memo.verif_etage; delete memo.verif_fin; return false; }
  if (mission.units.some((u) => isPatrol(mission, u) && isActive(u) && u.pos.level === level)) memo.verif_fin = Math.min(until, elapsed + LOOK);
  return true;
}

/** `events` : ce que combat et ai ont produit pendant ce pas. */
export function stepHeat(ctx: SimContext, events: readonly GameEvent[]): void {
  const { state } = ctx;
  const mission = state.mission;
  const police = state.police;
  // V4. Au tribunal ou en prison, la rue n'existe pas : ce qui s'y passe appartient à `justice`.
  const inside = !!mission?.sortie?.civic;
  /** Affaires dont un témoin vient de parler dans ce même pas : `crime` ne les marque payées qu'après. */
  const told = new Set<CaseFile>();
  const seen = (at: Vec2, heat: number): number => {
    const file = caseToldAt(ctx, at);
    if (!file?.byPlayer) return heat;
    if (file.heatPaid || told.has(file)) return 0;
    told.add(file);
    return heat;
  };
  let shots = 0, open = 0, deaths = 0, witnesses = 0, thefts = 0, crashes = 0, robbery = 0;
  // V4. En ville, la recherche ne monte que pour ce que quelqu'un a vu. Les missions du menu gardent la règle de la V1.
  const sights = noteSights(ctx, events), saw = (e: GameEvent): boolean => sights === null || sights.has(e);
  if (mission && !inside) {
    for (const e of events) {
      if (e.type === 'shot') {
        if (e.faction !== 'equipe' || !saw(e)) continue;
        const onCivilian = e.impacts.some((i) => unitById(state, i.unitId)?.faction === 'civil');
        shots += POLICE.heat.shot * e.noise * (onCivilian ? POLICE.heat.civilianShotMult : 1);
        if (sights === null) continue;
        // Une prise de rue ou un braquage gardent leur propre rythme ; en balade, tirer devant des gens amène la police.
        if (mission.kind === 'sortie') open += STREET.streetShot * Math.min(1, e.noise);
        if (alertAgents(ctx, mission, e)) open = STREET.streetShotMax;
      } else if (e.type === 'unit_down' || e.type === 'unit_died') {
        const heat = victimHeat(ctx, mission, e);
        if (saw(e)) deaths += heat;
      } else if (e.type === 'witness_reported') {
        if (sights === null || sawIt(state, e.unitId)) witnesses += seen(e.pos, POLICE.heat.witness);
      } else if (e.type === 'crowd_reported') {
        if (sights === null || sawIt(state, e.walkerId)) witnesses += seen(e.pos, POLICE.heat.crowdReport);
      } else if (e.type === 'vehicle_boarded') {
        // Une seule fois par voiture, même si toute l'équipe y monte.
        if (!e.stolen || !isOurs(ctx, e.unitId) || !once(mission, `vol_${e.vehicleId}`)) continue;
        // Sans témoin dans la rue, seul le conducteur chassé de sa voiture l'a vu.
        const driver = events.some((o) => o.type === 'driver_fled' && o.vehicleId === e.vehicleId);
        thefts += e.seen ? POLICE.heat.carTheftSeen : sights === null || driver ? POLICE.heat.carTheft : 0;
      } else if (e.type === 'unit_run_over') {
        if (isOurs(ctx, e.driverId) && !isOurs(ctx, e.unitId) && saw(e)) crashes += POLICE.heat.runOver;
      } else if (e.type === 'vehicle_hit') {
        // `true` : on l'a vu faire.
        if (isOurs(ctx, e.attackerId)) mission.memo[`touche_${e.vehicleId}`] = mission.memo[`touche_${e.vehicleId}`] === true || saw(e);
      } else if (e.type === 'vehicle_exploded') {
        if (mission.memo[`touche_${e.vehicleId}`]) crashes += POLICE.heat.explosion;
        delete mission.memo[`touche_${e.vehicleId}`];
      } else if (e.type === 'unit_hit') {
        const victim = isOurs(ctx, e.attackerId) ? unitById(state, e.unitId) : null;
        if (victim?.enemy === 'convoyeur' && once(mission, `convoi_${victim.id}`)
          && !mission.units.some((u) => u !== victim && u.enemy === 'convoyeur' && mission.memo[`convoi_${u.id}`])) robbery += POLICE.heat.armoredTruck;
      }
    }
  }
  if (shots) {
    const calm = police.level === 0;
    addHeat(ctx, Math.max(shots, Math.min(open, STREET.streetShotMax - police.heat)), 'tir');
    // `stepPolice` garde l'heure la plus proche.
    if (open && calm && police.level > 0 && typeof mission!.memo.police_a !== 'number') mission!.memo.police_a = mission!.elapsed + STREET.shotDelay * slowHere(ctx, mission!);
  }
  if (deaths) addHeat(ctx, deaths, 'mort');
  if (witnesses) addHeat(ctx, witnesses, 'temoin');
  if (thefts) addHeat(ctx, thefts, 'vol');
  if (crashes) addHeat(ctx, crashes, 'accident');
  if (robbery) addHeat(ctx, robbery, 'mission');

  for (const e of events) if (e.type === 'body_found') bodyHeat(ctx, e);
  if (V4_OPEN) manhunt(ctx);

  if (mission?.sortie && !inside) noteRaids(ctx, mission);
  // Négatif : la recherche tient encore ce temps-là, même s'il est vu puis perdu de vue. Voir `bodyHeat`.
  police.unseenFor = mission && seenByPolice(ctx, mission) && police.unseenFor >= 0 ? 0 : police.unseenFor + ctx.dt;
  // Une patrouille en route ne fait pas demi-tour : la jauge ne baisse qu'après son passage.
  const coming = typeof mission?.memo.police_a === 'number' || (mission !== null && isChecking(ctx, mission));
  if (police.heat > 0 && !coming && police.unseenFor >= POLICE.decay.unseenDelay) {
    const rate = !mission || inside ? POLICE.decay.perSecondHideout
      : mission.kind === 'sortie' ? MISSIONS.sortie.heatDecay : POLICE.decay.perSecondMission;
    // En ville et hors de vue, on sème la police plus vite, au volant ou à pied. Deux nombres, réglés par `tools/chase-bench.mjs`.
    const { unseenDecayMult, footDecayMult } = POLICE.pursuit, fled = !mission?.sortie ? 1 : aboard(ctx, mission).all ? unseenDecayMult : footDecayMult;
    addHeat(ctx, -rate * fled * ctx.dt, 'baisse');
  }
}

/** V3. Un corps découvert, même loin du joueur ou à la planque : la recherche monte fort et ne redescend pas avant longtemps. */
function bodyHeat(ctx: SimContext, e: EventOf<'body_found'>): void {
  // Tué par la police, le gang ou un civil : ce n'est pas lui qu'on cherche.
  if (e.byOther) return;
  // V4. Un dossier est ouvert : c'est l'enquête qui le punira, pas la recherche. Jamais deux fois pour le même crime.
  // Sans dossier, personne ne sait qui c'est : `crime` envoie les secours, la recherche ne bouge pas.
  if (V4_OPEN && (outing(ctx.state) || caseOfBody(ctx.state, e.bodyId))) return;
  const { mission, police } = ctx.state, { heat, heatPlayer, heatHoldMinutes } = NPC.bodies;
  addHeat(ctx, e.byPlayer ? heatPlayer : heat, 'corps');
  police.unseenFor = Math.min(police.unseenFor, -heatHoldMinutes * 60);
  // La patrouille va d'abord voir le corps.
  if (mission?.sortie) Object.assign(mission.memo, { appel_x: e.pos.x, appel_z: e.pos.z, appel_etage: e.pos.level ?? null });
}

/** V4. Secours attaqués, ou évasion : toute la ville le cherche. `crime` et `justice` passent après `world` : événements du pas d'avant. */
function manhunt(ctx: SimContext): void {
  for (const e of ctx.lastEvents) {
    const cause = e.type === 'emergency_attacked' ? 'secours' : e.type === 'prison_changed' && e.what === 'evasion' ? 'evasion' : null;
    if (!cause) continue;
    addHeat(ctx, cause === 'secours' ? CRIME.emergency.attackHeat : JUSTICE.prison.escape.heat, cause);
    // La baisse repart de zéro, même s'il se cachait déjà depuis un moment.
    ctx.state.police.unseenFor = Math.min(0, ctx.state.police.unseenFor);
  }
}

/**
 * V4. Des agents l'ont vu tirer, même venus pour autre chose : ils se tournent vers lui, somment, puis tirent s'il garde son arme (`ai`).
 * Ceux d'une descente sont occupés avec un gang. Faux si aucun agent ne l'a vu.
 */
function alertAgents(ctx: SimContext, mission: MissionState, e: EventOf<'shot'>): boolean {
  const { state } = ctx;
  let any = false;
  for (const u of mission.units) {
    if (!isAgent(u) || mission.memo[`descente_${u.id}`] || !isActive(u) || !u.ai || !seesNow(state, u.id)) continue;
    any = true;
    // Encore assis, il descendra d'abord.
    if (u.vehicleId !== null || u.ai.mode === 'combat' || u.ai.mode === 'fuite' || u.ai.memo.arrete === true) continue;
    // Un agent de scène n'était l'ennemi de personne : il redevient un policier.
    u.faction = 'police';
    u.ai.role = 'police';
    u.ai.memo.scene = null;
    u.heading = headingTo(u.pos, e.from);
    u.ai.awareness = 100;
    u.ai.nextThinkTick = Math.min(u.ai.nextThinkTick, state.time.tick);
  }
  return any;
}
const isAgent = (u: Unit): boolean => u.enemy === 'agent' || u.enemy === 'agent_pompe' || u.enemy === 'intervention' || u.enemy === 'intervention_bouclier';

function once(mission: MissionState, key: string): boolean {
  if (mission.memo[key]) return false;
  mission.memo[key] = true;
  return true;
}

/** Un agent voit l'équipe, ou vient de la voir. `police.unseenFor` ne suffit pas à le dire : après un corps, il reste négatif. */
export function seenByPolice(ctx: SimContext, mission: MissionState): boolean {
  const { state } = ctx;
  // Dans une voiture qu'elle ne reconnaît pas, il faut que l'agent ait vraiment repéré l'équipe.
  const car = aboard(ctx, mission);
  const hidden = car.all && !car.known;
  for (const u of mission.units) {
    if (!isPatrol(mission, u) || !isActive(u)) continue;
    if (u.visible && !hidden) return true;
    const seen = u.ai?.lastSeen;
    if (seen && state.time.now - seen.at <= 2 * AI.thinkInterval) return true;
  }
  return false;
}

/** Une patrouille est annoncée, en route ou sur place, étages compris si l'on donne `homes.trips`. */
export const patrolOut = (mission: MissionState, trips?: readonly FloorTrip[]): boolean => typeof mission.memo.police_a === 'number' || countPatrol(mission, trips) > 0;

/** Programme et fait arriver les patrouilles selon le niveau. Notes : `mission.memo.police_*`. */
export function stepPolice(ctx: SimContext, mission: MissionState): void {
  const { memo } = mission;
  if (mission.sortie && ctx.state.time.tick % 10 === 0) stepRoadblocks(ctx, mission);
  const level = ctx.state.police.level;
  // En ville, la patrouille passe même au calme : elle cherche l'équipe.
  if (mission.stage === 'approche' && !mission.sortie) return;
  const data = POLICE.levels.find((l) => l.level === level);
  if (!data) {
    sendWalkersHome(ctx, mission);
    // Recherche retombée : la patrouille en route fait demi-tour.
    memo.police_a = null;
    memo.police_niveau = 0;
    delete memo.appel_x;
    delete memo.appel_z;
    delete memo.appel_etage;
    // En ville, la prochaine recherche repart à neuf.
    if (mission.sortie) for (const l of POLICE.levels) delete memo[`police_vagues_${l.level}`];
    return;
  }
  const usedKey = `police_vagues_${level}`;
  const used = Number(memo[usedKey] ?? 0);
  const planned = typeof memo.police_a === 'number' ? memo.police_a : null;
  const squad = squadList(data.squad);
  // En balade, une équipe hors de vue n'attire pas d'autre patrouille : se cacher sert à quelque chose.
  const lost = mission.kind === 'sortie' && used > 0 && ctx.state.police.unseenFor >= POLICE.decay.unseenDelay;
  if (used < data.maxWaves) {
    if (level > Number(memo.police_niveau ?? 0) && used === 0) {
      const at = mission.elapsed + data.arrivalDelay * slowHere(ctx, mission);
      memo.police_a = planned === null ? at : Math.min(planned, at);
    } else if (planned === null && countPatrol(mission, ctx.state.homes.trips) < squad.length && !lost) {
      memo.police_a = mission.elapsed + (used ? data.waveInterval : data.arrivalDelay * slowHere(ctx, mission));
    }
  }
  memo.police_niveau = level;
  if (typeof memo.police_a !== 'number' || mission.elapsed < memo.police_a) return;
  if (used >= data.maxWaves) {
    memo.police_a = null;
    return;
  }

  // En balade, ou si l'action roule, ils viennent là où est l'équipe ; sinon, là où elle a agi.
  const moving = mission.kind === 'sortie' || mission.kind === 'livraison' || mission.kind === 'fourgon';
  const lead = moving ? mission.units.find((u) => u.faction === 'equipe' && isActive(u)) : null;
  // V3. Un appel : ils vont là d'où il vient.
  const called: Vec2 | null = typeof memo.appel_x === 'number' ? { x: memo.appel_x, z: Number(memo.appel_z), ...(typeof memo.appel_etage === 'number' ? { level: memo.appel_etage } : {}) } : null;
  const crime = called ?? (lead ? { ...lead.pos } : { x: Number(memo.lieu_x), z: Number(memo.lieu_z) });
  const id = called || (lead && mission.sortie) ? streetAt(ctx.map, crime) : mission.streetId, posts = id === null ? null : ctx.map.streets[id];
  // Hors d'une rue à prendre : ni place ni barrage écrits, on vient par les rues, puis de n'importe où hors de vue.
  const street = { policeSpawns: posts?.policeSpawns ?? ctx.map.walkSpots.filter((s) => distance(s.pos, crime) > 25 && distance(s.pos, crime) < 90).map((s) => s.pos), policeCarSlots: posts?.policeCarSlots ?? [], roadblockSlots: posts?.roadblockSlots ?? [] };
  let driven = 0;
  if (mission.sortie) {
    driven = sendCars(ctx, mission, squad, level, crime);
    const walking = squad.slice(driven);
    // En ville, une patrouille qui ne trouve pas d'entrée hors de vue attend, sans que la vague soit perdue.
    if (walking.length && !spawnGroup(ctx, mission, walking, 'police', street.policeSpawns, data.cars, crime, 'police') && !driven) return;
  }
  // Il leur reste à entrer et à monter : voir `isChecking`.
  if (typeof memo.appel_etage === 'number') Object.assign(memo, { verif_etage: memo.appel_etage, verif_fin: mission.elapsed + REACH_FLOOR });
  memo.police_a = null;
  delete memo.appel_x;
  delete memo.appel_z;
  delete memo.appel_etage;
  memo[usedKey] = used + 1;

  /** Seulement ceux de cette rue : en ville, les voitures d'une autre rue peuvent encore être là. */
  const missing = (asset: 'voiture_police' | 'barrage_police', wanted: number) => {
    const slots = asset === 'voiture_police' ? street.policeCarSlots : street.roadblockSlots;
    return wanted - mission.props.filter((p) => p.asset === asset
      && slots.some((s) => s.rect.cx === p.rect.cx && s.rect.cz === p.rect.cz)).length;
  };
  // Venus en voiture : pas de voiture de décor en plus.
  let cars = driven ? 0 : missing('voiture_police', data.cars);
  for (const slot of street.policeCarSlots) if (cars > 0 && addProp(ctx, mission, 'voiture_police', slot)) cars--;
  let blocks = missing('barrage_police', data.roadblocks);
  for (const slot of street.roadblockSlots) if (blocks > 0 && addProp(ctx, mission, 'barrage_police', slot)) blocks--;

  // Une seule voiture = un seul côté : l'autre reste ouvert pour fuir.
  if (!mission.sortie) spawnGroup(ctx, mission, squad, 'police', street.policeSpawns, data.cars, crime, 'police');
}
