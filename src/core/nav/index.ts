/**
 * Carte, destination, itinéraire, lieux découverts, zone de recherche. Propriétaire : dev-carte. Seul module à écrire dans
 * `state.nav`. Ouvert dès la vague 2 : ne dépend jamais de `V4_OPEN`. Contrat : docs/ARCHITECTURE.md, « Carte et navigation (V4) ».
 *
 * `view.ts` : conversion monde vers carte. `route.ts` : graphes et itinéraires. `detour.ts` : voitures arrêtées
 * en travers. `known.ts` : ce que le joueur connaît.
 */
import { AI, NAV } from '../../data';
import { traceZone } from '../crime/phone';
import { payFrom, priceReason } from '../economy/finance';
import { PHONE_OPEN, clamp, distance, isActive, manById, newId, noCost, rectDistance, unitById, vehicleById } from '../query';
import {
  MARKER_ICONS, PLAYER_ID,
  type Cost, type EntranceDef, type GameState, type MapDef, type MissionState, type NavCommand, type NavState, type NavTarget, type RejectReason, type Route, type RouteMode,
  type SimContext, type Vec2, type WayDef,
} from '../types';
import { getMap, patrolOut } from '../world';
import { goAround, isCut } from './detour';
import { buildingAt, discover, isFullyKnown, lookAround, personIdOf, quarryAt, revealDistrict } from './known';
import { alongRoute, findRoute } from './route';

export { fromMap, headingOnMap, pinToEdge, toMap } from './view';
export { alongRoute, findRoute, graphOf } from './route';
export { buildingAt, districtOf, isDistrictKnown, homeOf, isFullyKnown, isPlaceKnown, knownPeople, personIdOf, quarryAt, revealDistrict, sightOf } from './known';

export function newNav(): NavState {
  return { target: null, route: null, markers: [], allKnown: false, districts: [], places: [], rooms: {}, search: null, memo: {} };
}

/** La voie sur laquelle il est, sinon la plus proche. Pour écrire « où suis-je ». Le point d'une porte a la voie écrite de son bâtiment. */
export function wayAt(map: MapDef, p: Vec2): WayDef {
  const door = map.entrances.find((e) => e.pos.x === p.x && e.pos.z === p.z), known = door && map.ways.find((w) => w.id === door.wayId);
  if (known) return known;
  return map.ways.reduce((best, w) => (rectDistance(p, w.band) < rectDistance(p, best.band) ? w : best));
}
/** Portes d'un bâtiment, la principale d'abord. */
export function entrancesOf(map: MapDef, buildingId: string): EntranceDef[] {
  return map.entrances.filter((e) => e.buildingId === buildingId);
}
/** Un point posé sur un bâtiment mène à sa porte. */
function atDoor(map: MapDef, p: Vec2): Vec2 {
  const id = buildingAt(map, p);
  return (id && entrancesOf(map, id)[0]?.pos) || p;
}
/** Où mène cette destination maintenant, null si elle n'existe plus. */
export function targetPos(state: GameState, map: MapDef, target: NavTarget): Vec2 | null {
  switch (target.type) {
    case 'point': return atDoor(map, target.pos);
    case 'batiment': return entrancesOf(map, target.buildingId).find((e) => target.entranceId === null || e.id === target.entranceId)?.pos ?? null;
    case 'repere': {
      const marker = state.nav.markers.find((m) => m.id === target.markerId);
      return marker ? atDoor(map, marker.pos) : null;
    }
    // `manId` : un homme de l'équipe, ou celui qu'on suit (`quarryAt`). Perdu de vue, on va là où on l'a vu pour la dernière fois.
    case 'homme': {
      if (!manById(state, target.manId)) {
        const { suivi, suiviX, suiviZ } = state.nav.memo, at = quarryAt(state, target.manId);
        return at ? atDoor(map, at) : suivi === target.manId ? atDoor(map, { x: Number(suiviX), z: Number(suiviZ) }) : null;
      }
      const unit = state.mission?.units.find((u) => u.manId === target.manId);
      return (unit && unitById(state, unit.id)?.pos) ?? state.remote.missions.find((m) => m.manIds.includes(target.manId))?.pos ?? null;
    }
  }
}
/** D'où part l'itinéraire : le personnage, sinon le premier homme debout, sinon la porte de la planque. */
export function traveller(state: GameState, map: MapDef): { pos: Vec2; mode: RouteMode; heading: number; inCity: boolean } {
  const units = state.phase === 'mission' ? state.mission?.units ?? [] : [];
  const unit = units.find((u) => u.manId === PLAYER_ID) ?? units.find((u) => u.faction === 'equipe' && isActive(u));
  if (!unit) return { pos: entrancesOf(map, map.hideout.buildingId)[0]!.pos, mode: 'pied', heading: 0, inCity: false };
  const car = vehicleById(state, unit.vehicleId);
  return car ? { pos: car.pos, mode: 'voiture', heading: car.heading, inCity: true } : { pos: unit.pos, mode: 'pied', heading: unit.heading, inCity: true };
}

const intelCost = (): Cost => ({ ...noCost(), money: NAV.intelCost });
const inMap = (map: MapDef, p: Vec2) => Number.isFinite(p.x) && Number.isFinite(p.z) && p.x >= 0 && p.z >= 0 && p.x <= map.width && p.z <= map.depth;

export function checkNavCommand(state: GameState, command: NavCommand): RejectReason | null {
  const map = getMap();
  switch (command.type) {
    case 'set_target': {
      const at = command.target && targetPos(state, map, command.target);
      return command.target && (!at || !inMap(map, at)) ? 'introuvable' : null;
    }
    case 'set_marker':
      if (!inMap(map, command.pos) || !MARKER_ICONS.includes(command.icon)) return 'introuvable';
      if (command.id !== null) return state.nav.markers.some((m) => m.id === command.id) ? null : 'introuvable';
      return state.nav.markers.length >= NAV.markersMax ? 'reperes_pleins' : null;
    case 'remove_marker': return state.nav.markers.some((m) => m.id === command.id) ? null : 'introuvable';
    case 'buy_intel': return isFullyKnown(state, command.districtId) ? 'deja_connu' : priceReason(state, intelCost(), 'libre');
  }
}
export function applyNavCommand(ctx: SimContext, command: NavCommand): RejectReason | null {
  const { state } = ctx, reason = checkNavCommand(state, command);
  if (reason) return reason;
  switch (command.type) {
    case 'set_target': aimAt(ctx, command.target && copyOf(command.target)); break;
    case 'set_marker': {
      const marker = { id: command.id ?? newId(state), pos: { ...command.pos }, icon: command.icon, note: command.note.trim().slice(0, NAV.noteMax) };
      const at = state.nav.markers.findIndex((m) => m.id === command.id);
      if (at < 0) state.nav.markers.push(marker); else state.nav.markers[at] = marker;
      break;
    }
    case 'remove_marker': {
      const { target } = state.nav;
      if (target?.type === 'repere' && target.markerId === command.id) aimAt(ctx, null);
      state.nav.markers = state.nav.markers.filter((m) => m.id !== command.id);
      break;
    }
    case 'buy_intel':
      if (!payFrom(ctx, intelCost(), 'libre', 'achat')) return 'trop_cher';
      revealDistrict(ctx, command.districtId);
  }
  return null;
}
const copyOf = (t: NavTarget): NavTarget => (t.type === 'point' ? { type: 'point', pos: { ...t.pos } } : { ...t });

/** Nouvelle destination, ou aucune. Tracée tout de suite : la grande carte est ouverte, donc le jeu est en pause. */
function aimAt(ctx: SimContext, target: NavTarget | null): void {
  const { nav: own } = ctx.state;
  own.target = target;
  own.route = null;
  for (const key of ['suivi', 'suiviX', 'suiviZ', 'suiviNom']) delete own.memo[key];
  watch(ctx.state);
  if (target) trace(ctx.state, ctx.map, targetPos(ctx.state, ctx.map, target)!);
  ctx.emit({ type: 'target_changed', target });
}
/** Celui qu'on suit : sa place, tant qu'on la connaît. Vrai s'il est perdu de vue. */
function watch(state: GameState): boolean {
  const { target, memo } = state.nav;
  if (target?.type !== 'homme' || manById(state, target.manId)) return false;
  const at = quarryAt(state, target.manId);
  if (!at) return true;
  const name = personIdOf(state, target.manId);
  Object.assign(memo, { suivi: target.manId, suiviX: at.x, suiviZ: at.z }, name && { suiviNom: name });
  return false;
}
/** Partie rechargée : le trajet n'est pas sauvegardé, et le jeu reprend en pause. Il doit être là quand même. */
export function retrace(state: GameState, map: MapDef): void {
  const { target, route } = state.nav, to = target && !route ? targetPos(state, map, target) : null;
  if (to) trace(state, map, to);
}
function trace(state: GameState, map: MapDef, to: Vec2): void {
  const me = traveller(state, map), route = findRoute(map, me.pos, to, me.mode, me.heading);
  state.nav.route = route && goAround(state, map, route);
  if (state.nav.route) seenGrid.set(state.nav.route, gridStamp(state));
  Object.assign(state.nav.memo, { traceA: state.time.now, versX: to.x, versZ: to.z, mode: me.mode });
}

/** Ce qui était arrêté en ville quand ce trajet a été vérifié : on ne regarde de nouveau que si ça change. */
const seenGrid = new WeakMap<Route, string>();
const gridStamp = (state: GameState): string => `${state.traffic.gridVersion}/${state.garage.length}/${state.mission?.props.length ?? 0}`;
function cutNow(state: GameState, map: MapDef, route: Route): boolean {
  const stamp = gridStamp(state);
  if (seenGrid.get(route) === stamp) return false;
  seenGrid.set(route, stamp);
  return isCut(state, map, route);
}

/** Secondes entre deux tracés, et mètres dont la cible bouge avant d'en refaire un. */
const RETRACE = 1;
const MOVED = 3;

/** Un pas, en dernier : itinéraire, arrivée, découverte, pièces vues, zone de recherche. Aucun tirage, sauf pour un téléphone suivi. */
export function stepNav(ctx: SimContext): void {
  const { state, map } = ctx, { nav: own, time } = state;
  const me = traveller(state, map);
  if (me.inCity) {
    if (time.tick % 10 === 0) discover(ctx);
    if (time.tick % 4 === 0) lookAround(ctx, me.pos);
  }
  search(ctx, me);
  if (!own.target) return;
  const lost = watch(state);
  const to = targetPos(state, map, own.target);
  // L'homme est mort, le repère n'existe plus.
  if (!to) { aimAt(ctx, null); return; }
  const inside = own.target.type === 'batiment' && state.homes.active?.enteredBy != null && state.homes.active.homeId === own.target.buildingId;
  // Deux portes d'un même bâtiment sont à quelques pas : on n'est arrivé que devant la bonne.
  const near = me.mode === 'voiture' ? NAV.drive.arrive : own.target.type === 'batiment' ? NAV.doorRange : NAV.arriveRange;
  if (inside || distance(me.pos, to) <= near) {
    // Un homme qu'on suit reste la destination : on l'a seulement rejoint. Perdu de vue et plus là : la piste s'arrête.
    if (own.target.type === 'homme') { if (lost) aimAt(ctx, null); else own.route = null; return; }
    // En voiture, la porte est encore à quelques pas.
    if (inside || me.mode === 'pied' || own.route?.walkFrom == null) {
      aimAt(ctx, null);
      ctx.emit({ type: 'target_reached', pos: { ...to } });
      return;
    }
  }
  const { traceA, versX, versZ, mode } = own.memo;
  if (time.now - Number(traceA ?? -1e9) < RETRACE) return;
  const moved = Math.hypot(to.x - Number(versX), to.z - Number(versZ)) > MOVED;
  if (!own.route || mode !== me.mode || moved || alongRoute(own.route, me.pos).gap > NAV.offRoute || cutNow(state, map, own.route)) trace(state, map, to);
}

/**
 * Là où la police le cherche : autour du dernier endroit où un agent a vu l'un d'eux (`ai.lastSeen`), de plus en plus large. Voir un agent
 * qui, lui, n'a rien vu ne la déplace pas. Tant qu'aucun ne l'a vu, l'endroit où il était quand l'alerte est montée. La zone tient tant
 * qu'une patrouille est en route ou le cherche : l'écran et les sirènes le disent déjà.
 *
 * Téléphone suivi (`crime.traceZone`) : `trace.first` secondes après l'avoir perdu de vue, puis toutes les `trace.every`, elle se recentre sur un
 * point flou près de lui, jamais sur lui. Éteint ou jeté, elle reste là et s'élargit. Notes : `memo.telA` = prochain recentrage, `telVu` = le dernier.
 */
const NO_TRACE = { radius: 1, growth: 1 } as const;
function search(ctx: SimContext, me: { pos: Vec2; inCity: boolean }): void {
  const { state } = ctx, { nav: own, police, time, mission } = state, { memo } = own, S = NAV.search;
  if (!me.inCity || !mission || !police.level) { dropSearch(own); return; }
  // Téléphone : allumé, il se trace. Sans lui, 1 et 1.
  const trace = PHONE_OPEN ? traceZone(state) : NO_TRACE, traced = trace.radius < 1;
  const zoneAt = (center: Vec2, at: number) => ({ center: { ...center }, radius: S.radius * trace.radius, until: at + S.duration });
  const seen = lastSight(state, mission);
  if (seen) {
    own.search = zoneAt(seen.pos, seen.at);
    delete memo.telA;
    delete memo.telVu;
  } else if (own.search) {
    const kept = traced || patrolOut(mission) || time.now < Math.max(own.search.until, Number(memo.telVu ?? -Infinity) + S.duration);
    if (kept) own.search.radius = clamp(own.search.radius + S.growPerSecond * trace.growth * ctx.dt, 0, S.maxRadius);
    else dropSearch(own);
  }
  if (!own.search && ctx.events.some((e) => e.type === 'police_level_changed' && e.to > e.from)) own.search = zoneAt(me.pos, time.now);
  if (!traced) { delete memo.telA; return; }
  // Rallumé, ou juste perdu de vue : le réseau met un moment à le situer.
  memo.telA ??= time.now + S.trace.first;
  if (time.now < Number(memo.telA)) return;
  own.search ??= zoneAt(me.pos, time.now);
  own.search.center = blurred(ctx, me.pos, own.search.radius);
  memo.telA = time.now + S.trace.every;
  memo.telVu = time.now;
}
function dropSearch(own: NavState): void {
  own.search = null;
  delete own.memo.telA;
  delete own.memo.telVu;
}
/** Un point de la carte autour de lui, décalé d'une part du rayon : il est dans la zone, jamais au centre. */
function blurred({ rng, map }: SimContext, p: Vec2, radius: number): Vec2 {
  const [near, far] = NAV.search.trace.blur, away = radius * rng.range(near!, far!), turn = rng.range(0, 2 * Math.PI);
  return { x: clamp(p.x + Math.sin(turn) * away, 0, map.width), z: clamp(p.z + Math.cos(turn) * away, 0, map.depth) };
}
/** Ce qu'un agent voit de l'équipe en ce moment, à un regard près. Le plus frais ; à égalité, le joueur. */
function lastSight(state: GameState, mission: MissionState): { pos: Vec2; at: number } | null {
  const { now } = state.time;
  let best: { pos: Vec2; at: number } | null = null, mine = false;
  for (const u of mission.units) {
    const s = u.faction === 'police' && u.enemy !== 'convoyeur' && isActive(u) ? u.ai?.lastSeen : null;
    // Une heure à venir : on lui a dit où aller (`crime`), il n'a encore rien vu.
    if (!s || s.at > now || now - s.at > 2 * AI.thinkInterval || (best && s.at < best.at)) continue;
    const target = unitById(state, s.unitId), player = target?.manId === PLAYER_ID;
    if (target?.faction !== 'equipe' || (best && s.at === best.at && (mine || !player))) continue;
    best = s;
    mine = player;
  }
  return best;
}
