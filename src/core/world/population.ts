/**
 * Vie de la ville pendant une sortie : guetteurs, caisses, épicerie, passants, nettoyage.
 * Rien n'apparaît ni ne disparaît sous les yeux de l'équipe.
 */
import { AI, COMBAT, LOOT, MISSIONS, STREETS, TRAFFIC } from '../../data';
import { cellCenter, distance, isActive, rectCenter, rectDistance, unitById } from '../query';
import {
  type Cell, type EntityId, type LootContainer, type MissionState, type SimContext, type StreetFront, type StreetId, type Unit,
} from '../types';
import { addContainer, isFighting } from './missions';
import { hiddenSpot, isHidden, roomFor, spawnEnemy, squadList } from './spawn';

/** Pas entre deux passages : personne ne remarque une demi-seconde, et la recherche de cases cachées coûte. */
const PERIOD = 10;

const sameCell = (a: Cell, b: Cell) => a.cx === b.cx && a.cz === b.cz;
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
  for (let i = 0; i < MISSIONS.sortie.civilians; i++) addPasserby(ctx, mission);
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
  if (mission.kind === 'sortie' && mission.stage === 'approche') stepPassersby(ctx, mission);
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

/** Loin derrière l'équipe, guetteurs au calme et passants s'effacent. Ils reviennent, hors de vue, quand elle revient. */
function dismissFar(ctx: SimContext, mission: MissionState): void {
  const sortie = mission.sortie!;
  const gone = new Set<EntityId>();
  for (const id of ctx.map.streetIds) {
    if (gapTo(ctx, mission, id) <= TRAFFIC.simpleBeyond + AI.sightRange || (mission.kind !== 'sortie' && mission.streetId === id)) continue;
    const local = mission.units.filter((u) => isActive(u) && u.ai?.streetId === id && u.ai.mode === 'calme'
      && (u.faction === 'gang' || u.enemy === 'passant') && isHidden(ctx, mission, u.pos)
      && mission.units.every((t) => t.faction !== 'equipe' || !isActive(t) || distance(t.pos, u.pos) > TRAFFIC.simpleBeyond));
    for (const u of local) gone.add(u.id);
    const front = sortie.fronts[id];
    // Rue au complet : elle se regarnit dès le retour. Des guetteurs tombés gardent leur délai.
    if (front.refillAt === null && local.some((u) => u.faction === 'gang')) front.refillAt = mission.elapsed;
  }
  removeUnits(mission, gone);
}

// ---------------------------------------------------------------------------
// Guetteurs
// ---------------------------------------------------------------------------

function gangOf(mission: MissionState, streetId: StreetId): Unit[] {
  return mission.units.filter((u) => u.faction === 'gang' && u.ai?.streetId === streetId && isFighting(u));
}

/** Complète les guetteurs de la rue. Faux s'il en manque encore : poste en vue, ou ville pleine. */
function postWatch(ctx: SimContext, mission: MissionState, streetId: StreetId): boolean {
  const street = ctx.map.streets[streetId];
  const squad = squadList(STREETS[streetId].watch);
  const present = gangOf(mission, streetId);
  let missing = squad.length - present.length;
  for (const u of present) {
    const i = squad.findIndex((enemy) => enemy === u.enemy);
    if (i >= 0) squad.splice(i, 1);
  }
  const west = rectCenter(street.playerSpawn);
  for (let i = 0; i < street.enemySpawns.length && missing > 0; i++) {
    const post = street.enemySpawns[i];
    if (present.some((u) => distance(u.ai!.home, post) <= COMBAT.interact.range)) continue;
    const spot = hiddenSpot(ctx, mission, [post]);
    if (!spot) continue;
    if (roomFor(ctx, mission, 1, false) < 1) return false;
    spawnEnemy(ctx, mission, squad.shift()!, i % 2 ? 'patrouille' : 'garde', spot, null, west, streetId);
    missing--;
  }
  return missing <= 0;
}

function stepWatch(ctx: SimContext, mission: MissionState, streetId: StreetId): void {
  const front: StreetFront = mission.sortie!.fronts[streetId];
  if (front.refillAt === null) {
    if (gangOf(mission, streetId).length < squadList(STREETS[streetId].watch).length) {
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
  return ctx.map.streetIds.find((id) => ctx.map.streets[id].containerSpots.some((c) => sameCell(c, box.cell))) ?? null;
}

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
  if (state.time.now < due || mission.memo.epicerie === due) return;
  const door = cellCenter(heist.doors[0]);
  const spots = [heist.clerkPos, cellCenter(heist.registerCell), cellCenter(heist.safeCell), rectCenter(heist.interior)];
  if (spots.some((p) => !isHidden(ctx, mission, p))) return;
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

function isOccupied(mission: MissionState, cell: Cell): boolean {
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
    spawnEnemy(ctx, mission, 'passant', 'civil', spot, null, rng.pick(map.streets[id].civilianSpawns), id);
    return true;
  }
  return false;
}

function stepPassersby(ctx: SimContext, mission: MissionState): void {
  const { memo } = mission;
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

function removeContainers(mission: MissionState, match: (c: LootContainer) => boolean): void {
  const kept = mission.containers.filter((c) => !match(c));
  if (kept.length === mission.containers.length) return;
  mission.containers = kept;
  touchGrid(mission);
}

function removeUnits(mission: MissionState, ids: ReadonlySet<EntityId>): void {
  if (!ids.size) return;
  mission.units = mission.units.filter((u) => !ids.has(u.id));
  for (const id of ids) delete mission.memo[`victime_${id}`];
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
    && !(mission.kind === 'braquage' && isShopBox(c)));

  if (mission.props.length && !mission.units.some((u) => u.faction === 'police' && isActive(u))) {
    const kept = mission.props.filter((p) => !far(rectCenter(p.rect)));
    if (kept.length !== mission.props.length) {
      mission.props = kept;
      touchGrid(mission);
    }
  }
}
