/**
 * Vie de la ville pendant une sortie : guetteurs, caisses, épicerie, passants, nettoyage.
 * Rien n'apparaît ni ne disparaît sous les yeux de l'équipe.
 */
import { AI, COMBAT, ENEMIES, LOOT, MISSIONS, POLICE, STREETS, TRAFFIC } from '../../data';
import { cellCenter, distance, isActive, rectCenter, rectDistance, unitById } from '../query';
import {
  type Cell, type DynamicProp, type EntityId, type LootContainer, type MissionState, type SimContext, type StreetFront, type StreetId, type Unit,
} from '../types';
import { addContainer } from './missions';
import { isPatrol } from './patrol';
import { isTrading } from './shops';
import { type Held, heldBack, holdBack, isLocal, noteGone } from './reserve';
import { stockSites } from './sites';
import { hiddenSpot, isHidden, roomFor, spawnEnemy, squadList } from './spawn';
import { streetSquad } from './turf';

/** Pas entre deux passages : personne ne remarque une demi-seconde, et la recherche de cases cachées coûte. */
const PERIOD = 10;

const isShopBox = (c: LootContainer) => c.kind === 'caisse_enregistreuse' || c.kind === 'coffre_fort';

/** Départ de la planque : la ville est déjà vivante. */
export function populate(ctx: SimContext, mission: MissionState): void {
  for (const id of ctx.map.streetIds) {
    if (ctx.state.streets[id].owner !== 'gang') continue;
    stockCrates(ctx, mission, id);
    if (gapTo(ctx, mission, id) <= TRAFFIC.simpleBeyond) postWatch(ctx, mission, id);
    else mission.sortie!.fronts[id].refillAt = 0;
  }
  stockShop(ctx, mission);
  stockSites(ctx, mission);
}

export function stepPopulation(ctx: SimContext, mission: MissionState): void {
  if (ctx.state.time.tick % PERIOD) return;
  clean(ctx, mission);
  dismissFar(ctx, mission);
  for (const id of ctx.map.streetIds) {
    // La rue de l'action en cours ne se regarnit pas : `stepAction` s'en charge.
    if (ctx.state.streets[id].owner !== 'gang' || (mission.kind !== 'sortie' && mission.streetId === id)) continue;
    stockCrates(ctx, mission, id);
    if (gapTo(ctx, mission, id) <= TRAFFIC.simpleBeyond) stepWatch(ctx, mission, id);
  }
  if (mission.kind !== 'braquage') stockShop(ctx, mission);
  stockSites(ctx, mission);
  if (ctx.state.crowd.walkers.length) retirePassersby(ctx, mission);
  else if (mission.kind === 'sortie' && mission.stage === 'approche') stepPassersby(ctx, mission);
}

// ---------------------------------------------------------------------------
// Rues proches : 30 unités ne peuplent pas neuf rues à la fois
// ---------------------------------------------------------------------------

/** Distance de l'équipe à une rue, 0 dessus. */
function gapTo(ctx: SimContext, mission: MissionState, streetId: StreetId): number {
  let gap = Infinity;
  for (const u of mission.units) {
    if (u.faction === 'equipe' && isActive(u)) gap = Math.min(gap, rectDistance(u.pos, ctx.map.streets[streetId].band));
  }
  return gap;
}

/** Secondes laissées à l'équipe pour revenir vers un événement dont elle s'éloigne. */
export const EVENT_GRACE = 15;

/** Loin derrière l'équipe, guetteurs au calme et passants s'effacent. Ils reviennent, hors de vue, quand elle revient. */
function dismissFar(ctx: SimContext, mission: MissionState): void {
  const gone = new Set<EntityId>();
  const cast = new Set(ctx.state.city.events.flatMap((e) => e.unitIds));
  for (const id of ctx.map.streetIds) {
    const since = `loin_${id}`;
    if (gapTo(ctx, mission, id) <= TRAFFIC.simpleBeyond + AI.sightRange || (mission.kind !== 'sortie' && mission.streetId === id)) { delete mission.memo[since]; continue; }
    if (typeof mission.memo[since] !== 'number') mission.memo[since] = mission.elapsed;
    const waited = mission.elapsed - Number(mission.memo[since]) >= EVENT_GRACE;
    const local = mission.units.filter((u) => isActive(u) && u.ai?.streetId === id && u.ai.mode === 'calme'
      && (waited || !cast.has(u.id)) && (u.faction === 'gang' || u.enemy === 'passant') && isHidden(ctx, mission, u.pos)
      && mission.units.every((t) => t.faction !== 'equipe' || !isActive(t) || distance(t.pos, u.pos) > TRAFFIC.simpleBeyond));
    for (const u of local) gone.add(u.id);
    // Ceux qui rentrent sont vivants : `recall` les ramène avec l'équipe. Des guetteurs tombés gardent leur délai.
    noteGone(ctx.state, mission, local);
  }
  removeUnits(mission, gone);
}

// ---------------------------------------------------------------------------
// Guetteurs
// ---------------------------------------------------------------------------

const gangOf = (ctx: SimContext, mission: MissionState, streetId: StreetId): Unit[] =>
  mission.units.filter((u) => isLocal(ctx.state, mission, u, streetId));

/** Envoie ces hommes aux postes libres et cachés. Rend ceux qui n'ont pas pu entrer. */
function takePosts(ctx: SimContext, mission: MissionState, streetId: StreetId, present: readonly Unit[], men: readonly Held[]): Held[] {
  const street = ctx.map.streets[streetId], left = [...men];
  const west = rectCenter(street.playerSpawn);
  for (let i = 0; i < street.enemySpawns.length && left.length; i++) {
    const post = street.enemySpawns[i];
    if (present.some((u) => distance(u.ai!.home, post) <= COMBAT.interact.range)) continue;
    const spot = hiddenSpot(ctx, mission, [post]);
    if (!spot) continue;
    if (roomFor(ctx, mission, 1, false) < 1) break;
    const { enemy, hp } = left.shift()!;
    const u = spawnEnemy(ctx, mission, enemy, i % 2 ? 'patrouille' : 'garde', spot, null, west, streetId);
    if (hp !== null) u.hp = Math.min(u.hp, hp);
  }
  return left;
}
/**
 * L'équipe est revenue : ceux qui étaient rentrés reprennent leur poste. S'ils sont plus nombreux que les guetteurs, ou si c'est
 * le chef, ils ressortent avec la prochaine prise (`stepGarrison`). Faux : il en reste à faire entrer.
 */
function recall(ctx: SimContext, mission: MissionState, streetId: StreetId): boolean {
  const held = heldBack(mission, streetId);
  if (!held.length) return true;
  const present = gangOf(ctx, mission, streetId);
  const isChief = (h: Held) => ENEMIES[h.enemy].boss;
  const men = held.filter((h) => !isChief(h)), out = men.splice(0, Math.max(0, squadList(STREETS[streetId].watch).length - present.length));
  const left = takePosts(ctx, mission, streetId, present, out);
  if (left.length < out.length) mission.sortie!.fronts[streetId].gangMorale = AI.gangMoraleStart;
  // Garnison pas encore sortie : le reste est déjà compté avec elle.
  const inside = mission.sortie!.fronts[streetId].deployed ? [...men, ...held.filter(isChief)] : [];
  holdBack(mission, streetId, [...left, ...inside]);
  return !left.length;
}

/** Complète les guetteurs de la rue. Faux s'il en manque encore : poste en vue, ou ville pleine. */
function postWatch(ctx: SimContext, mission: MissionState, streetId: StreetId): boolean {
  const present = gangOf(ctx, mission, streetId);
  if (present.length >= squadList(STREETS[streetId].watch).length) return true;
  const squad = streetSquad(ctx, streetId, STREETS[streetId].watch);
  const missing = squad.length - present.length;
  for (const u of present) {
    const i = squad.findIndex((enemy) => enemy === u.enemy);
    if (i >= 0) squad.splice(i, 1);
  }
  return !takePosts(ctx, mission, streetId, present, squad.slice(0, missing).map((enemy) => ({ enemy, hp: null }))).length;
}

function stepWatch(ctx: SimContext, mission: MissionState, streetId: StreetId): void {
  if (!recall(ctx, mission, streetId)) return;
  const front: StreetFront = mission.sortie!.fronts[streetId];
  if (front.refillAt === null) {
    if (gangOf(ctx, mission, streetId).length < squadList(STREETS[streetId].watch).length) {
      front.refillAt = mission.elapsed + MISSIONS.sortie.watchRefill;
    }
    return;
  }
  if (mission.elapsed < front.refillAt || !postWatch(ctx, mission, streetId)) return;
  front.refillAt = null;
  // Des hommes frais : la débandade des précédents ne les concerne pas.
  front.gangMorale = AI.gangMoraleStart;
}

// ---------------------------------------------------------------------------
// Caisses et épicerie
// ---------------------------------------------------------------------------

/** Rue dont cette case est un emplacement de caisse. Certaines cours sont plus près de la rue voisine : pas `streetAt`. */
export function crateStreet(ctx: SimContext, box: LootContainer): StreetId | null {
  if (box.kind !== 'caisse') return null;
  const { map } = ctx;
  let spots = crateSpots.get(map);
  if (!spots) {
    crateSpots.set(map, (spots = new Map()));
    // La première rue de la liste garde une case que deux se partagent.
    for (const id of map.streetIds) for (const c of map.streets[id].containerSpots) if (!spots.has(spotKey(c))) spots.set(spotKey(c), id);
  }
  return spots.get(spotKey(box.cell)) ?? null;
}
const crateSpots = new WeakMap<SimContext['map'], Map<string, StreetId>>(), spotKey = (c: Cell) => `${c.cx},${c.cz}`;

/** Une livraison par échéance `cratesReadyAt` ; `memo.caisses_<rue>` retient la dernière servie. */
function stockCrates(ctx: SimContext, mission: MissionState, streetId: StreetId): void {
  const { state, map, rng } = ctx;
  const key = `caisses_${streetId}`;
  const due = state.streets[streetId].cratesReadyAt;
  if (state.time.now < due || mission.memo[key] === due) return;
  const spots = map.streets[streetId].containerSpots;
  if (spots.some((c) => !isHidden(ctx, mission, cellCenter(c)) || isOccupied(mission, c))) return;
  mission.memo[key] = due;
  removeContainers(mission, (c) => crateStreet(ctx, c) === streetId);
  for (const cell of rng.shuffle(spots).slice(0, STREETS[streetId].containers)) {
    addContainer(ctx, mission, 'caisse', cell, null, LOOT.sources.caisse.openTime);
  }
}

/** Même principe avec `heist.availableAt` : l'épicerie n'est regarnie qu'une fois par braquage. */
function stockShop(ctx: SimContext, mission: MissionState): void {
  const { state, map: { heist } } = ctx;
  const due = state.heist.availableAt;
  if (state.time.now < due || (mission.memo.epicerie === due && isTrading(state, heist.buildingId))) return;
  const door = cellCenter(heist.doors[0]);
  const spots = [heist.clerkPos, cellCenter(heist.registerCell), cellCenter(heist.safeCell), rectCenter(heist.interior)];
  if (spots.some((p) => !isHidden(ctx, mission, p))) return;
  if (!isTrading(state, heist.buildingId)) {
    // V4. Fermée : l'épicier rentre chez lui, caisse et coffre sont hors de portée. Rien à braquer avant la réouverture.
    if (mission.memo.epicerie === undefined) return;
    delete mission.memo.epicerie;
    removeContainers(mission, isShopBox);
    removeUnits(mission, new Set([Number(mission.memo.epicier ?? -1)]));
    return;
  }
  if (isOccupied(mission, heist.registerCell) || isOccupied(mission, heist.safeCell)) return;
  if (roomFor(ctx, mission, 1, false) < 1) return;
  mission.memo.epicerie = due;
  removeContainers(mission, isShopBox);
  const old = unitById(state, Number(mission.memo.epicier ?? -1));
  if (old) removeUnits(mission, new Set([old.id]));
  addContainer(ctx, mission, 'caisse_enregistreuse', heist.registerCell, null, LOOT.sources.caisse_enregistreuse.openTime);
  addContainer(ctx, mission, 'coffre_fort', heist.safeCell, null, LOOT.sources.coffre_fort.openTime);
  mission.memo.epicier = spawnEnemy(ctx, mission, 'epicier', 'civil', heist.clerkPos, null, door, heist.streetId).id;
}

export function isOccupied(mission: MissionState, cell: Cell): boolean {
  return mission.units.some((u) => (isActive(u) || u.life === 'a_terre')
    && Math.floor(u.pos.x) === cell.cx && Math.floor(u.pos.z) === cell.cz);
}

// ---------------------------------------------------------------------------
// Passants
// ---------------------------------------------------------------------------

function addPasserby(ctx: SimContext, mission: MissionState): boolean {
  const { map, rng } = ctx;
  const all = ctx.map.streetIds.filter((id) => gapTo(ctx, mission, id) <= TRAFFIC.simpleBeyond).flatMap((id) => map.streets[id].civilianSpawns.map((pos) => ({ id, pos })));
  for (const { id, pos } of rng.shuffle(all)) {
    const spot = hiddenSpot(ctx, mission, [pos]);
    if (!spot) continue;
    if (roomFor(ctx, mission, 1, false) < 1) return false;
    const u = spawnEnemy(ctx, mission, 'passant', 'civil', spot, null, rng.pick(map.streets[id].civilianSpawns), id);
    mission.memo.passants = mission.memo.passants ? `${mission.memo.passants},${u.id}` : String(u.id);
    return true;
  }
  return false;
}

/**
 * La foule marche : les passants de la V1 s'en vont, hors de vue. Pas ceux que `crowd` a promus : seuls comptent ceux
 * de `memo.passants`. Sortie enregistrée avant la foule : la liste manque, tous les passants présents en sont.
 */
function retirePassersby(ctx: SimContext, mission: MissionState): void {
  const { memo } = mission;
  if (memo.passants === '') return;
  const known = typeof memo.passants === 'string' ? memo.passants.split(',').map(Number)
    : mission.units.filter((u) => u.enemy === 'passant').map((u) => u.id);
  const gone = known.filter((id) => {
    const u = unitById(ctx.state, id);
    return !u || !isActive(u) || (u.ai?.reportIn === null && isHidden(ctx, mission, u.pos));
  });
  removeUnits(mission, new Set(gone.filter((id) => {
    const u = unitById(ctx.state, id);
    return u !== null && isActive(u);
  })));
  memo.passants = known.filter((id) => !gone.includes(id)).join(',');
}

function stepPassersby(ctx: SimContext, mission: MissionState): void {
  const { memo } = mission;
  // Pas de foule au départ de la sortie : la rue se remplit d'un coup, hors de vue.
  if (memo.passants === '') {
    for (let i = 0; i < MISSIONS.sortie.civilians; i++) addPasserby(ctx, mission);
    if (memo.passants === '') return;
  }
  let count = 0;
  for (const u of mission.units) if (u.enemy === 'passant' && isActive(u)) count++;
  if (count >= MISSIONS.sortie.civilians) {
    memo.passant_a = null;
  } else if (typeof memo.passant_a !== 'number') {
    memo.passant_a = mission.elapsed + MISSIONS.sortie.civilianRefill;
  } else if (mission.elapsed >= memo.passant_a && addPasserby(ctx, mission)) {
    memo.passant_a = null;
  }
}

// ---------------------------------------------------------------------------
// Nettoyage
// ---------------------------------------------------------------------------

/** À chaque retrait d'un obstacle : le cache de la grille ne compare que des longueurs. */
function touchGrid(mission: MissionState): void {
  mission.memo.grille = Number(mission.memo.grille ?? 0) + 1;
}

export function removeContainers(mission: MissionState, match: (c: LootContainer) => boolean): void {
  const kept = mission.containers.filter((c) => !match(c));
  if (kept.length === mission.containers.length) return;
  mission.containers = kept;
  touchGrid(mission);
}

export function removeUnits(mission: MissionState, ids: ReadonlySet<EntityId>): void {
  if (!ids.size) return;
  mission.units = mission.units.filter((u) => !ids.has(u.id));
  for (const id of ids) for (const key of ['victime', 'garde_battu', 'descente', 'convoi']) delete mission.memo[`${key}_${id}`];
  removeContainers(mission, (c) => c.unitId !== null && ids.has(c.unitId));
}

function clean(ctx: SimContext, mission: MissionState): void {
  const { sortie } = MISSIONS;
  const team = mission.units.filter((u) => u.faction === 'equipe' && isActive(u));
  const reach = Math.max(sortie.cleanupDistance, COMBAT.vision.range);
  const far = (p: { x: number; z: number }) => team.every((u) => distance(u.pos, p) > reach);
  const busy = mission.kind !== 'sortie';

  const bodies = new Map<EntityId, LootContainer>();
  for (const c of mission.containers) if (c.unitId !== null) bodies.set(c.unitId, c);
  const wanted = new Set<EntityId>();
  for (const u of team) if (u.order?.type === 'ramasser') wanted.add(u.order.containerId);

  const gone = new Set<EntityId>();
  /** Corps pas encore fouillés, du plus ancien au plus récent. */
  const spare: EntityId[] = [];
  let fallen = 0;
  for (const u of mission.units) {
    if (isActive(u)) continue;
    fallen++;
    // Un témoin sorti de la carte peut encore téléphoner ; le bilan de l'action compte les hommes de sa rue.
    if (u.faction === 'equipe' || u.life === 'a_terre' || !far(u.pos)) continue;
    if (u.life === 'parti' && u.ai && u.ai.reportIn !== null) continue;
    if (busy && u.ai?.streetId === mission.streetId) continue;
    const body = bodies.get(u.id);
    if (u.life === 'parti' || !body || body.opened) gone.add(u.id);
    else if (!wanted.has(body.id)) spare.push(u.id);
  }
  // Longue sortie : au-delà d'un certain nombre, les plus vieux corps oubliés disparaissent aussi.
  for (let extra = fallen - gone.size - sortie.maxUnits + 1; extra > 0 && spare.length; extra--) gone.add(spare.shift()!);
  removeUnits(mission, gone);

  removeContainers(mission, (c) => c.opened && c.unitId === null && far(cellCenter(c.cell))
    && !(mission.kind === 'braquage' && isShopBox(c)) && !keptBox(mission, c));
  // Caisses d'un fourgon laissé derrière : l'argent ne reste pas sur la route.
  if (mission.kind !== 'fourgon') removeContainers(mission, (c) => c.kind === 'caisse_fonds' && far(cellCenter(c.cell)));

  if (mission.props.length && !mission.units.some((u) => isPatrol(mission, u) && isActive(u))) {
    // Équipe recherchée au volant : `stepRoadblocks` gère les barrages, posés plus loin que cette limite.
    const kept = (POLICE.levels.find((l) => l.level === ctx.state.police.level)?.roadblocks ?? 0) > 0;
    removeProps(mission, (p) => far(rectCenter(p.rect)) && !(kept && p.asset === 'barrage_police'));
  }
}

/** Caisses comptées par l'action en cours : elles restent, même ouvertes. */
function keptBox(mission: MissionState, c: LootContainer): boolean {
  return (mission.kind === 'entrepot' && c.kind === 'caisse_contrebande') || (mission.kind === 'bijouterie' && c.kind === 'vitrine_bijoux')
    || (mission.kind === 'fourgon' && c.kind === 'caisse_fonds');
}

export function removeProps(mission: MissionState, match: (p: DynamicProp) => boolean): void {
  const kept = mission.props.filter((p) => !match(p));
  if (kept.length === mission.props.length) return;
  mission.props = kept;
  touchGrid(mission);
}
