/**
 * Événements de rue : un à la fois, en balade, à saisir ou à ignorer.
 *
 * Pour les autres modules :
 * - `event.unitIds` : le premier camp, puis le second. `event.memo.camp` = taille du premier.
 *   recrue, agression : la victime, puis les agresseurs. reglement : le gang de la rue, puis l'autre.
 *   descente : la police, puis le gang ; avant l'arrivée de la police, le gang seul et pas de `memo.camp`. vendeur, indic : lui seul.
 *   `memo.guet` : guetteurs de la rue pris dans la bagarre ; ils restent à leur poste après elle.
 * - Un événement fini reste dans la liste jusqu'au pas suivant (`memo.fini`) : au moment de `street_event_ended`,
 *   `economy` y lit encore `recruit`. `crowd` et `world` passent avant `city` : ils lisent `ctx.lastEvents`.
 * - `event.memo.vu` : dernière heure où l'équipe était sur place. Il n'échoue pas à cause de son départ avant `EVENT_GRACE`.
 * - `city.memo.indic_caisse`, `indic_x`, `indic_z` : la caisse vendue par l'indic, jusqu'à son ouverture ou au retour.
 */
import { CITY, CROWD, DISTRICTS, LOOT, MISSIONS, POLICE, WEAPONS } from '../../data';
import { reputationMult } from '../crowd';
import { addItem, canPay, createItem, createRecruit, spend } from '../economy';
import { cellCenter, civicOf, distance, groundAt, inRect, isActive, newId, noCost, rectCenter, unitById, vehicleById } from '../query';
import { spawnVehicle } from '../traffic';
import { EVENT_GRACE } from '../world';
import {
  STREET_EVENT_IDS, WEAPON_IDS,
  type CellRect, type CityCommand, type Cost, type EnemyId, type EntityId, type GameState, type LootContainer, type MapDef, type MissionState,
  type RejectReason, type SimContext, type StreetEvent, type StreetEventId, type StreetId, type Unit, type Vec2, type WeaponId,
 type GangId } from '../types';
import {
  MIN_CAMP, ON_SITE, RETRY, campState, dismiss, gangSquad, isFightTime, isHidden, isStanding, locals, readIds, room, spaceOut, spawnCamp, teamDistance, townMission,
  writeIds,
} from './common';

type Site = { streetId: StreetId; pos: Vec2; heading?: number };
interface Rule {
  /** Endroits possibles dans cette rue, avant le contrôle de distance et de vue. */
  sites(ctx: SimContext, streetId: StreetId): Site[];
  /** Fait venir ce qu'il faut et complète `event`. Faux : rien n'a pu apparaître. */
  setup(ctx: SimContext, mission: MissionState, event: StreetEvent, site: Site): boolean;
  /** true : réussi. false : raté. null : ça continue. */
  outcome(ctx: SimContext, mission: MissionState, event: StreetEvent): boolean | null;
}

// ---------------------------------------------------------------------------
// Lieux
// ---------------------------------------------------------------------------

const sidewalk = (ctx: SimContext, streetId: StreetId): Site[] => ctx.map.streets[streetId].civilianSpawns.map((pos) => ({ streetId, pos }));
/** Pour parler tranquillement : loin des guetteurs du gang, qui tireraient sur l'équipe pendant l'achat. */
const quietSpots = (ctx: SimContext, streetId: StreetId): Site[] => {
  const guards = ctx.state.mission?.units.filter((u) => u.faction === 'gang' && isStanding(u)) ?? [];
  return sidewalk(ctx, streetId).filter(({ pos }) => !guards.some((u) => distance(u.pos, pos) <= ON_SITE));
};
const shopDoors = (ctx: SimContext, streetId: StreetId): Site[] => {
  const doors = ctx.map.shops.filter((s) => s.streetId === streetId).map((s) => ({ streetId, pos: s.door }));
  return doors.length ? doors : sidewalk(ctx, streetId);
};
const crossing = (ctx: SimContext, streetId: StreetId): Site[] => [{ streetId, pos: rectCenter(ctx.map.streets[streetId].captureZone) }];
/** Le long du trottoir, dans le sens de la voie, loin des carrefours et des passages piétons. Fixe pour une carte. */
const curbs = new Map<StreetId, Site[]>();
const CURB = { junction: 12, crosswalk: 8, step: 6, inside: 1.15 };
function curb({ map }: SimContext, streetId: StreetId): Site[] {
  const known = curbs.get(streetId);
  if (known) return known;
  const { band, area } = map.streets[streetId], sites = curbsIn(map, streetId, band), out = sites.length ? sites : curbsIn(map, streetId, area);
  curbs.set(streetId, out);
  return out;
}
function curbsIn(map: MapDef, streetId: StreetId, within: CellRect): Site[] {
  const { cx, cz, w, d } = within, { lanes } = map.roads, out: Site[] = [];
  const crosswalks = map.roads.crosswalks.map((c) => rectCenter(c.rect)).filter((c) => c.x > cx - CURB.crosswalk && c.x < cx + w + CURB.crosswalk && c.z > cz - CURB.crosswalk && c.z < cz + d + CURB.crosswalk);
  for (const lane of lanes) {
    if (lane.junction !== null || lane.level || lane.fast) continue;
    // Toute la ville défile ici : une voie trop loin pour toucher le rectangle s'écarte d'après son départ.
    const from = lane.points[0], far = lane.length;
    if (from.x < cx - far || from.x > cx + w + far || from.z < cz - far || from.z > cz + d + far) continue;
    let run = 0;
    for (let i = 1; i < lane.points.length; i++) {
      const p = lane.points[i - 1], q = lane.points[i], len = distance(p, q), u = { x: (q.x - p.x) / len, z: (q.z - p.z) / len };
      for (let t = (CURB.step - (run % CURB.step)) % CURB.step; t < len; t += CURB.step) {
        const at = run + t, mid = { x: p.x + u.x * t, z: p.z + u.z * t }, right = (m: number): Vec2 => ({ x: mid.x - u.z * m, z: mid.z + u.x * m });
        if (at < CURB.junction || at > lane.length - CURB.junction || !inRect(mid, within)) continue;
        if (crosswalks.some((c) => distance(c, mid) < CURB.crosswalk)) continue;
        let edge = 0;
        while (edge < 8 && groundAt(map, right(edge).x, right(edge).z) === 'route') edge += 0.25;
        // Pas de trottoir à droite : file du milieu, ou bord de carte.
        if (edge > 4 || groundAt(map, right(edge + 0.2).x, right(edge + 0.2).z) !== 'trottoir') continue;
        out.push({ streetId, pos: right(edge - CURB.inside), heading: Math.atan2(u.x, u.z) });
      }
      run += len;
    }
  }
  return out;
}

/** Deux camps face à face dans la zone de la rue, le long de son grand côté. */
function faceToFace(ctx: SimContext, streetId: StreetId): [Vec2, Vec2] {
  const zone = ctx.map.streets[streetId].captureZone;
  const { x, z } = rectCenter(zone);
  const gap = Math.max(zone.w, zone.d) / 2 - 1;
  return zone.w >= zone.d ? [{ x: x - gap, z }, { x: x + gap, z }] : [{ x, z: z - gap }, { x, z: z + gap }];
}

// ---------------------------------------------------------------------------
// Camps
// ---------------------------------------------------------------------------

function setCamps(event: StreetEvent, first: EntityId[], second: EntityId[]): boolean {
  event.unitIds = [...first, ...second];
  event.memo.camp = first.length;
  return first.length > 0 && second.length > 0;
}
function camps(ctx: SimContext, event: StreetEvent) {
  const n = Number(event.memo.camp ?? 0);
  return [
    campState(ctx.state, event.unitIds.slice(0, n), event.memo, 'tombe_1'),
    campState(ctx.state, event.unitIds.slice(n), event.memo, 'tombe_2'),
  ] as const;
}
/** Le gang de la rue : ses guetteurs déjà sur place, complétés jusqu'à `size`. */
function localCamp(ctx: SimContext, mission: MissionState, event: StreetEvent, size: number, at: Vec2, lookAt: Vec2): EntityId[] {
  const { streetId } = event;
  const { gang } = ctx.state.streets[streetId];
  const here = ctx.state.streets[streetId].owner === 'gang' ? locals(mission, streetId, gang, event.pos) : [];
  writeIds(event.memo, 'guet', here);
  const squad = gangSquad(ctx, gang, Math.max(0, size - here.length), streetId);
  return [...here, ...spawnCamp(ctx, mission, squad, 'garde', [at], lookAt, streetId, gang)];
}
/** L'équipe était sur place il y a peu : elle peut encore revenir. */
function justLeft(state: GameState, event: StreetEvent): boolean {
  return typeof event.memo.vu === 'number' && state.time.now - event.memo.vu < EVENT_GRACE;
}
/** L'affaire est réglée : réussi si l'équipe est là, raté sinon, mais pas tout de suite si elle vient de partir. */
function settled(ctx: SimContext, mission: MissionState, event: StreetEvent): boolean | null {
  return teamDistance(mission, event.pos) <= ON_SITE ? true : justLeft(ctx.state, event) ? null : false;
}
/** Un camp est à terre ou en fuite : réussi si l'équipe est là. */
function brawl(ctx: SimContext, mission: MissionState, event: StreetEvent): boolean | null {
  const [a, b] = camps(ctx, event);
  if (a.standing && b.standing) return null;
  return a.beaten || b.beaten ? settled(ctx, mission, event) : false;
}
/** Les agresseurs sont à terre ou en fuite et la victime n'est pas tombée. Elle a pu se sauver au premier coup de feu. */
function rescue(ctx: SimContext, mission: MissionState, event: StreetEvent): boolean | null {
  const [, attackers] = camps(ctx, event);
  const victim = unitById(ctx.state, event.unitIds[0]);
  if (victim?.life === 'a_terre' || victim?.life === 'mort') return false;
  if (attackers.standing) return null;
  return attackers.beaten ? settled(ctx, mission, event) : false;
}
/** Payé : réussi. Vendeur tombé, enfui ou retiré : raté. */
function sale(ctx: SimContext, _mission: MissionState, event: StreetEvent): boolean | null {
  if (event.memo.paye === true) return true;
  return isStanding(unitById(ctx.state, event.unitIds[0])) ? null : false;
}

/** Une victime civile et ses agresseurs, du gang de la rue. */
function ambush(ctx: SimContext, mission: MissionState, event: StreetEvent, victim: EnemyId, attackers: number): boolean {
  const places = room(ctx, mission, 1 + attackers);
  if (places < 2) return false;
  const { streetId, pos } = event;
  const gang = ctx.state.streets[streetId].gang;
  const first = spawnCamp(ctx, mission, [victim], 'civil', [pos], pos, streetId);
  const second = spawnCamp(ctx, mission, gangSquad(ctx, gang, Math.min(attackers, places - 1), streetId), 'garde', [pos], pos, streetId, gang);
  return setCamps(event, first, second);
}
function seller(ctx: SimContext, mission: MissionState, event: StreetEvent, who: 'vendeur' | 'indic'): boolean {
  if (room(ctx, mission, 1) < 1) return false;
  event.unitIds = spawnCamp(ctx, mission, [who], 'civil', [event.pos], event.pos, event.streetId);
  event.memo.camp = event.unitIds.length;
  event.cost = price(ctx, event);
  return event.unitIds.length > 0;
}
/** Prix du quartier : meilleur avec du respect, pire avec la terreur. */
function price(ctx: SimContext, { kind, streetId }: StreetEvent): Cost {
  const { reputation } = ctx.state.districts[ctx.map.streets[streetId].districtId];
  const { priceMultAtMin, priceMultAtMax } = CROWD.effects;
  return { ...noCost(), money: Math.round(CITY.events.types[kind].cost * reputationMult(reputation, priceMultAtMin, priceMultAtMax)) };
}
/** Une arme à feu, comme dans le butin du quartier. */
function weaponFor(ctx: SimContext, streetId: StreetId): WeaponId {
  const extra = DISTRICTS[ctx.map.streets[streetId].districtId].lootWeights;
  const weights = Object.fromEntries(WEAPON_IDS.filter((id) => !WEAPONS[id].melee)
    .map((id) => [id, LOOT.itemWeights[id] + (extra[id] ?? 0)])) as Record<WeaponId, number>;
  return ctx.rng.weighted(weights);
}
/** La caisse fermée la plus proche. */
function closedCrate(mission: MissionState, from: Vec2): LootContainer | null {
  let best: LootContainer | null = null;
  let gap = Infinity;
  for (const c of mission.containers) {
    const d = distance(cellCenter(c.cell), from);
    if (c.kind === 'caisse' && !c.opened && d < gap) { best = c; gap = d; }
  }
  return best;
}
function markCrate(state: GameState, crate: LootContainer | null): void {
  const { memo } = state.city;
  if (crate) {
    const { x, z } = cellCenter(crate.cell);
    Object.assign(memo, { indic_caisse: crate.id, indic_x: x, indic_z: z });
  } else for (const key of ['indic_caisse', 'indic_x', 'indic_z']) delete memo[key];
}
function stepTip(ctx: SimContext, mission: MissionState): void {
  const { memo } = ctx.state.city;
  if (typeof memo.indic_caisse !== 'number') return;
  const crate = mission.containers.find((c) => c.id === memo.indic_caisse);
  if (crate?.opened) markCrate(ctx.state, null);
  // La rue a été regarnie : la caisse a changé de place, le renseignement suit.
  else if (!crate) markCrate(ctx.state, closedCrate(mission, { x: Number(memo.indic_x), z: Number(memo.indic_z) }));
}

// ---------------------------------------------------------------------------
// Règles de chaque événement
// ---------------------------------------------------------------------------

const RULES: Record<StreetEventId, Rule> = {
  reglement: {
    sites: crossing,
    setup(ctx, mission, event) {
      const { streets } = ctx.state;
      const local = streets[event.streetId].gang;
      const rivals = ctx.map.districts.map((d) => d.gang).filter((gang): gang is GangId => gang !== null && gang !== local);
      if (!rivals.length) return false;
      const rival = ctx.rng.pick(rivals);
      const side = Math.min(CITY.clash.unitsPerSide, Math.floor(room(ctx, mission, 2 * CITY.clash.unitsPerSide) / 2));
      if (side < MIN_CAMP) return false;
      const [a, b] = faceToFace(ctx, event.streetId);
      const first = localCamp(ctx, mission, event, side, a, b);
      return setCamps(event, first, spawnCamp(ctx, mission, gangSquad(ctx, rival, side, event.streetId), 'garde', [b], a, event.streetId, rival));
    },
    outcome: brawl,
  },
  recrue: {
    sites: sidewalk,
    setup(ctx, mission, event) {
      if (!ambush(ctx, mission, event, 'recrue', MIN_CAMP)) return false;
      event.recruit = { ...createRecruit(ctx), cost: noCost() };
      return true;
    },
    outcome: rescue,
  },
  voiture_luxe: {
    sites: curb,
    setup(ctx, _mission, event, site) {
      if (ctx.state.traffic.vehicles.some((v) => distance(v.pos, site.pos) <= MISSIONS.sortie.interactDistance)) return false;
      event.vehicleId = spawnVehicle(ctx, { model: 'voiture_luxe', pos: { ...site.pos }, heading: site.heading ?? 0, role: 'ambiant', mode: 'gare' })?.id ?? null;
      return event.vehicleId !== null;
    },
    outcome(ctx, _mission, event) {
      const car = vehicleById(ctx.state, event.vehicleId);
      if (!car || car.mode === 'epave') return false;
      return car.seats.some((id) => unitById(ctx.state, id)?.faction === 'equipe') ? true : null;
    },
  },
  vendeur: {
    sites: quietSpots,
    setup(ctx, mission, event) {
      if (!seller(ctx, mission, event, 'vendeur')) return false;
      event.item = createItem(ctx, weaponFor(ctx, event.streetId), null);
      return true;
    },
    outcome: sale,
  },
  indic: {
    sites: quietSpots,
    setup: (ctx, mission, event) => closedCrate(mission, event.pos) !== null && seller(ctx, mission, event, 'indic'),
    outcome: sale,
  },
  agression: {
    sites: shopDoors,
    setup: (ctx, mission, event) => ambush(ctx, mission, event, 'commercant', 1),
    outcome: rescue,
  },
  descente: {
    // Chez un rival : jamais dans une rue du joueur.
    sites: (ctx, streetId) => (ctx.state.streets[streetId].owner === 'gang' ? crossing(ctx, streetId) : []),
    setup(ctx, mission, event) {
      const count = raidSquad().length;
      if (room(ctx, mission, 2 * count) < 2 * count) return false;
      const [a, b] = faceToFace(ctx, event.streetId);
      event.unitIds = localCamp(ctx, mission, event, count, b, a);
      return event.unitIds.length > 0;
    },
    outcome(ctx, mission, event) {
      if (event.memo.camp !== undefined) {
        const [police] = camps(ctx, event);
        // La police a perdu, même si le gang est tombé avec elle : la descente a échoué. `perdue` : lu par l'interface.
        if (police.beaten) { event.memo.perdue = true; return false; }
        return brawl(ctx, mission, event);
      }
      if (!campState(ctx.state, event.unitIds, event.memo, 'tombe_2').standing) return false;
      policeArrives(ctx, mission, event);
      return null;
    },
  },
};

const raidSquad = (): EnemyId[] => Object.entries(POLICE.levels[0].squad).flatMap(([id, n]) => Array<EnemyId>(n ?? 0).fill(id as EnemyId));

function policeArrives(ctx: SimContext, mission: MissionState, event: StreetEvent): void {
  const { state, map } = ctx;
  const { streetId, pos } = event;
  if (!isFightTime(state, mission, map.streets[streetId].captureZone, event)) return;
  const entries = map.streets[streetId].policeSpawns.filter((p) => isHidden(ctx, mission, p)).sort((a, b) => distance(a, pos) - distance(b, pos));
  const squad = raidSquad();
  if (!entries.length || room(ctx, mission, squad.length) < squad.length) return;
  const police = spawnCamp(ctx, mission, squad, 'police', [entries[0]], pos, streetId);
  if (police.length) setCamps(event, police, event.unitIds);
}

// ---------------------------------------------------------------------------
// Tirage
// ---------------------------------------------------------------------------

/** Au calme, sans police sur place ni en route, et dehors : au tribunal ou en prison, la rue n'existe pas (V4). Les 5 premières minutes d'une partie restent tranquilles. */
function mayStart(ctx: SimContext, mission: MissionState): boolean {
  const { now } = ctx.state.time;
  return civicOf(ctx.state) === null && now >= ctx.state.city.nextEventAt && now >= CITY.events.startDelay
    && mission.kind === 'sortie' && mission.stage === 'approche'
    && typeof mission.memo.police_a !== 'number'
    && !mission.units.some((u) => u.faction === 'police' && u.enemy !== 'convoyeur' && isActive(u))
    && !ctx.state.city.clash?.live;
}

function start(ctx: SimContext, mission: MissionState): void {
  const { state, map, rng } = ctx;
  const { city, time } = state;
  const { spawnMin, spawnMax, interval, types } = CITY.events;
  city.nextEventAt = time.now + RETRY;
  const free = map.streetIds.filter((id) => city.clash?.streetId !== id);
  const places = new Map<StreetEventId, Site[]>();
  for (const kind of STREET_EVENT_IDS) {
    // Un règlement de comptes demande deux gangs sur la carte.
    if (kind === 'reglement' && new Set(map.districts.flatMap((d) => d.gang ?? [])).size < 2) continue;
    const sites = free.flatMap((id) => RULES[kind].sites(ctx, id)).filter((s) => {
      const d = teamDistance(mission, s.pos);
      return d >= spawnMin && d <= spawnMax && isHidden(ctx, mission, s.pos);
    });
    if (sites.length) places.set(kind, sites);
  }
  if (!places.size) return;
  const kind = rng.weighted(Object.fromEntries([...places.keys()].map((id) => [id, types[id].weight])) as Record<StreetEventId, number>);
  const site = rng.pick(places.get(kind)!);
  const event: StreetEvent = {
    id: newId(state), kind, streetId: site.streetId, pos: { ...site.pos },
    startedAt: time.now, endsAt: time.now + types[kind].duration, status: 'annonce',
    unitIds: [], vehicleId: null, cost: null, item: null, recruit: null, memo: {},
  };
  if (!RULES[kind].setup(ctx, mission, event, site)) {
    // À moitié arrivé : on n'annonce rien, et ceux qui sont là repartent.
    release(ctx, event);
    return;
  }
  city.events.push(event);
  city.nextEventAt = time.now + rng.range(...interval);
  spaceOut(state);
  ctx.emit({ type: 'street_event_started', eventId: event.id, kind, streetId: event.streetId, pos: { ...event.pos } });
}

// ---------------------------------------------------------------------------
// Déroulé
// ---------------------------------------------------------------------------

/** Ceux que l'événement a fait venir repartent. */
function release(ctx: SimContext, event: StreetEvent): void {
  const guards = readIds(event.memo, 'guet');
  dismiss(ctx, event.unitIds.filter((id) => !guards.includes(id)));
}

function end(ctx: SimContext, event: StreetEvent, success: boolean): void {
  event.memo.fini = true;
  release(ctx, event);
  spaceOut(ctx.state);
  ctx.emit({ type: 'street_event_ended', eventId: event.id, kind: event.kind, streetId: event.streetId, success });
}

/** À chaque pas : retire les événements annoncés finis au pas précédent. */
export function sweepEvents(state: GameState): void {
  const { city } = state;
  if (city.events.some((e) => e.memo.fini === true)) city.events = city.events.filter((e) => e.memo.fini !== true);
}

export function stepEvents(ctx: SimContext, mission: MissionState): void {
  const { state } = ctx;
  for (const event of state.city.events) {
    // L'événement est là où se trouve la victime ou le vendeur : le repère de la carte le suit.
    const actor = event.kind === 'reglement' || event.kind === 'descente' ? null : unitById(state, event.unitIds[0]);
    const body = vehicleById(state, event.vehicleId) ?? actor;
    // Une victime qui se sauve n'emmène pas le repère avec elle.
    if (body && !(body === actor && actor.ai?.mode === 'panique')) event.pos = { ...body.pos };
    if (teamDistance(mission, event.pos) <= ON_SITE) {
      event.status = 'engage';
      event.memo.vu = state.time.now;
    }
    const result = RULES[event.kind].outcome(ctx, mission, event);
    if (result !== null) end(ctx, event, result);
    else if (state.time.now >= event.endsAt && !justLeft(state, event) && outOfSight(ctx, mission, event)) end(ctx, event, false);
  }
  stepTip(ctx, mission);
  if (!state.city.events.length && mayStart(ctx, mission)) start(ctx, mission);
}
function outOfSight(ctx: SimContext, mission: MissionState, event: StreetEvent): boolean {
  return isHidden(ctx, mission, event.pos)
    && event.unitIds.every((id) => { const u = unitById(ctx.state, id); return !u || !isActive(u) || isHidden(ctx, mission, u.pos); });
}

/** Retour à la planque : tout s'arrête. Un achat déjà payé compte. */
export function leaveEvents(ctx: SimContext): void {
  for (const event of ctx.state.city.events) end(ctx, event, event.memo.paye === true);
  markCrate(ctx.state, null);
}

// ---------------------------------------------------------------------------
// `answer_event`
// ---------------------------------------------------------------------------

export function checkAnswer(state: GameState, { eventId }: CityCommand): RejectReason | null {
  const mission = townMission(state);
  if (!mission) return 'mauvaise_phase';
  const event = state.city.events.find((e) => e.id === eventId && e.memo.fini !== true);
  if (!event) return 'introuvable';
  if (!event.cost || event.memo.paye === true) return 'inutile';
  const who: Unit | null = unitById(state, event.unitIds[0]);
  if (!isStanding(who)) return 'introuvable';
  if (teamDistance(mission, who.pos) > MISSIONS.sortie.interactDistance) return 'hors_de_portee';
  if (mission.kind !== 'sortie' || mission.stage !== 'approche' || who.ai?.mode === 'panique') return 'pas_au_calme';
  if (event.kind === 'indic' && !closedCrate(mission, who.pos)) return 'inutile';
  return canPay(state, event.cost, 'libre') ? null : 'trop_cher';
}

/** Livré tout de suite, même en pause. La fin est annoncée au pas suivant, pour que les autres modules la voient. */
export function applyAnswer(ctx: SimContext, command: CityCommand): RejectReason | null {
  const { state } = ctx;
  const reason = checkAnswer(state, command);
  if (reason) return reason;
  const event = state.city.events.find((e) => e.id === command.eventId)!;
  if (!spend(ctx, event.cost!)) return 'trop_cher';
  event.memo.paye = true;
  if (event.item) addItem(ctx, event.item);
  if (event.kind === 'indic') markCrate(state, closedCrate(state.mission!, event.pos));
  return null;
}
