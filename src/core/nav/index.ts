/**
 * Carte, destination, itinéraire, lieux découverts, zone de recherche. Propriétaire : dev-carte. Seul module à écrire dans
 * `state.nav`. Ouvert dès la vague 2 : ne dépend jamais de `V4_OPEN`. Contrat : docs/ARCHITECTURE.md, « Carte et navigation (V4) ».
 *
 * `view.ts` : conversion monde vers carte. `net.ts` : graphes et recherche. `route.ts` : itinéraires. `exits.ts` : sorties d'autoroute. `detour.ts` : voitures arrêtées
 * en travers. `inside.ts` : immeubles à étages. `known.ts` : ce que le joueur connaît. `taxi.ts` : la course et son prix.
 */
import { AI, NAV } from '../../data';
import { traceZone } from '../crime/phone';
import { payFrom, priceReason } from '../economy/finance';
import { clamp, distance, inMap, intoMap, isActive, isUpstairs, manById, newId, noCost, PHONE_OPEN, rectCenter, rectDistance, unitById, vehicleById, wayGap } from '../query';
import {
  MARKER_ICONS, PLAYER_ID,
  type Cost, type EntranceDef, type GameState, type MapDef, type MissionState, type NavCommand, type NavState, type NavTarget, type RejectReason, type Route, type RouteMode,
  type SimContext, type Vec2, type WayDef,
} from '../types';
import { getMap, patrolOut, sheetOf } from '../world';
import { goAround, isCut } from './detour';
import { flatOf, indoorRoute, stepTo, type NavStep } from './inside';
import { buildingAt, discover, isFullyKnown, lookAround, personIdOf, quarryAt, revealDistrict } from './known';
import { alongRoute, findRoute } from './route';
import { applyTaxi, checkTaxi, stepTaxi } from './taxi';

export { fromMap, headingOnMap, pinToEdge, toMap } from './view';
export { districtNear, exitAhead, exitsOf, type MotorwayExit } from './exits';
export { flatOf, type NavStep } from './inside';
export { publicAt, publicPlaces, type PublicPlace } from './public';
export { rideTimeLeft, taxiFare, taxiPlaces } from './taxi';
export { alongRoute, driveTime, findRoute, graphOf, nextExit, timeLeft } from './route';
export { buildingAt, districtOf, isDistrictKnown, homeOf, isFullyKnown, isPlaceKnown, knownPeople, personIdOf, quarryAt, revealDistrict, sightOf } from './known';

export function newNav(): NavState {
  return { target: null, route: null, markers: [], allKnown: false, districts: [], places: [], rooms: {}, search: null, memo: {} };
}

/** La voie sur laquelle il est, sinon la plus proche. Pour écrire « où suis-je ». Le point d'une porte a la voie écrite de son bâtiment. */
export function wayAt(map: MapDef, p: Vec2): WayDef {
  const door = map.entrances.find((e) => e.pos.x === p.x && e.pos.z === p.z), known = door && map.ways.find((w) => w.id === door.wayId);
  if (known) return known;
  let best = map.ways[0]!, gap = Infinity;
  for (const w of map.ways) {
    // Son cadre est déjà plus loin : inutile de mesurer sa ligne.
    if (rectDistance(p, w.band) >= gap) continue;
    const far = wayGap(w, p);
    if (far < gap) { best = w; gap = far; }
  }
  return best;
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
const siteOf = (id: string): string => id.split('/')[0]!;
/** Où mène cette destination maintenant, null si elle n'existe plus. */
export function targetPos(state: GameState, map: MapDef, target: NavTarget): Vec2 | null {
  switch (target.type) {
    case 'point': return atDoor(map, target.pos);
    case 'batiment': {
      // Un appartement : sa porte si l'étage est ouvert, sinon celle de l'immeuble.
      const flat = flatOf(map, target.buildingId), { sheet } = state.homes;
      if (flat) return sheet?.towerId === flat.tower.id && sheet.floor === flat.floor ? flat.home.doorOutside : flat.tower.door;
      // Une boutique d'un lieu, `<lieu>/0/<nom>` : la porte du lieu.
      return entrancesOf(map, siteOf(target.buildingId)).find((e) => target.entranceId === null || e.id === target.entranceId)?.pos ?? null;
    }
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
      return (unit && unitById(state, unit.id)?.pos) ?? state.remote.missions.find((m) => m.manIds.includes(target.manId))?.pos
        // Il change d'étage : on va à la porte de l'immeuble.
        ?? map.towers.find((t) => state.homes.trips?.some((x) => x.unit.manId === target.manId && x.towerId === t.id))?.door ?? null;
    }
  }
}
/** L'étape du moment vers la destination : entrer, prendre l'ascenseur, sortir, ou y aller tout droit. null sans destination. */
export function stepOf(state: GameState, map: MapDef): NavStep | null {
  const { target } = state.nav, to = target && targetPos(state, map, target);
  return to ? stepTo(state, map, traveller(state, map).pos, target!, to) : null;
}
/** D'où part l'itinéraire : le personnage, sinon le premier homme debout, sinon la porte de la planque. */
export function traveller(state: GameState, map: MapDef): { pos: Vec2; mode: RouteMode; heading: number; inCity: boolean } {
  const units = state.phase === 'mission' ? state.mission?.units ?? [] : [];
  const unit = units.find((u) => u.manId === PLAYER_ID) ?? units.find((u) => u.faction === 'equipe' && isActive(u));
  if (!unit) return { pos: entrancesOf(map, map.hideout.buildingId)[0]?.pos ?? rectCenter(map.hideout.interior), mode: 'pied', heading: 0, inCity: false };
  const car = vehicleById(state, unit.vehicleId);
  return car ? { pos: car.pos, mode: 'voiture', heading: car.heading, inCity: true } : { pos: unit.pos, mode: 'pied', heading: unit.heading, inCity: true };
}

const intelCost = (): Cost => ({ ...noCost(), money: NAV.intelCost });
const onMap = (map: MapDef, p: Vec2) => Number.isFinite(p.x) && Number.isFinite(p.z) && inMap(map, p.x, p.z);

export function checkNavCommand(state: GameState, command: NavCommand): RejectReason | null {
  const map = getMap();
  switch (command.type) {
    case 'set_target': {
      const at = command.target && targetPos(state, map, command.target);
      return command.target && (!at || !onMap(map, at)) ? 'introuvable' : null;
    }
    case 'set_marker':
      if (!onMap(map, command.pos) || !MARKER_ICONS.includes(command.icon)) return 'introuvable';
      if (command.id !== null) return state.nav.markers.some((m) => m.id === command.id) ? null : 'introuvable';
      return state.nav.markers.length >= NAV.markersMax ? 'reperes_pleins' : null;
    case 'remove_marker': return state.nav.markers.some((m) => m.id === command.id) ? null : 'introuvable';
    case 'buy_intel': return isFullyKnown(state, command.districtId) ? 'deja_connu' : priceReason(state, intelCost(), 'libre');
    case 'call_taxi': case 'take_taxi': case 'skip_ride': case 'leave_taxi': return checkTaxi(state, map, command);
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
      break;
    case 'call_taxi': case 'take_taxi': case 'skip_ride': case 'leave_taxi': return applyTaxi(ctx, command, (target) => aimAt(ctx, copyOf(target)));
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
  if (target) trace(ctx.state, ctx.map, stepOf(ctx.state, ctx.map)!.pos);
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
  const step = state.nav.route ? null : stepOf(state, map);
  if (step) trace(state, map, step.pos);
}
function trace(state: GameState, map: MapDef, to: Vec2): void {
  const me = traveller(state, map), indoors = isUpstairs(me.pos), route = indoors ? indoorRoute(state, map, me.pos, to) : findRoute(map, me.pos, to, me.mode, me.heading);
  state.nav.route = route && !indoors ? goAround(state, map, route) : route;
  if (state.nav.route) seenGrid.set(state.nav.route, stampOf(state, map, state.nav.route));
  Object.assign(state.nav.memo, { traceA: state.time.now, versX: to.x, versZ: to.z, mode: me.mode });
}

/** Ce qui était arrêté en ville quand ce trajet a été vérifié : on ne regarde de nouveau que si ça change. */
const seenGrid = new WeakMap<Route, string>();
/** Mètres parcourus avant de regarder de nouveau devant : moins que `NAV.detour.ahead`. */
const CHECK = 60;
const stampOf = (state: GameState, map: MapDef, route: Route): string =>
  `${state.traffic.gridVersion}/${state.garage.length}/${state.mission?.props.length ?? 0}/${Math.floor(alongRoute(route, traveller(state, map).pos).at / CHECK)}`;
function cutNow(state: GameState, map: MapDef, route: Route): boolean {
  // À l'étage, aucune voiture en travers.
  if (route.points[0]!.level !== undefined && isUpstairs(route.points[0]!)) return false;
  const stamp = stampOf(state, map, route);
  if (seenGrid.get(route) === stamp) return false;
  seenGrid.set(route, stamp);
  return isCut(state, map, route, alongRoute(route, traveller(state, map).pos).index);
}

/** Secondes de jeu où une ancienne partie garde l'annonce `memo.agrandie`, posée par sa conversion. */
const GROWN = 2;
/** Secondes entre deux tracés, et mètres dont la cible bouge avant d'en refaire un. */
const RETRACE = 1;
const MOVED = 3;

/** Un pas, en dernier : itinéraire, arrivée, découverte, pièces vues, zone de recherche. Aucun tirage, sauf pour un téléphone suivi. */
export function stepNav(ctx: SimContext): void {
  const { state, map } = ctx, { nav: own, time } = state;
  // « La ville s'est agrandie » : l'écran l'a dite pendant la pause du chargement, une fois suffit.
  if (own.memo.agrandie !== undefined && time.now - Number(own.memo.agrandie) > GROWN) delete own.memo.agrandie;
  const me = traveller(state, map);
  if (me.inCity) {
    if (time.tick % 10 === 0) discover(ctx);
    if (time.tick % 4 === 0) lookAround(ctx, me.pos);
  }
  search(ctx, me);
  stepTaxi(ctx);
  if (!own.target) return;
  const lost = watch(state);
  const to = targetPos(state, map, own.target);
  // L'homme est mort, le repère n'existe plus.
  if (!to) { aimAt(ctx, null); return; }
  const step = stepTo(state, map, me.pos, own.target, to), at = step.pos, final = step.what === null;
  const inside = own.target.type === 'batiment' && (sheetOf(state, map)?.tower.id === siteOf(own.target.buildingId) && !flatOf(map, own.target.buildingId) || (state.homes.active?.enteredBy != null && state.homes.active.homeId === own.target.buildingId));
  // Deux portes d'un même bâtiment sont à quelques pas : on n'est arrivé que devant la bonne.
  const near = me.mode === 'voiture' ? NAV.drive.arrive : own.target.type === 'batiment' ? NAV.doorRange : NAV.arriveRange;
  if (inside || (final && distance(me.pos, to) <= near)) {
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
  const moved = Math.hypot(at.x - Number(versX), at.z - Number(versZ)) > (isUpstairs(me.pos) ? 0.5 : MOVED);
  if (!own.route || mode !== me.mode || moved || alongRoute(own.route, me.pos).gap > NAV.offRoute || cutNow(state, map, own.route)) trace(state, map, at);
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
    const kept = traced || patrolOut(mission, state.homes.trips) || time.now < Math.max(own.search.until, Number(memo.telVu ?? -Infinity) + S.duration);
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
  return intoMap(map, { x: p.x + Math.sin(turn) * away, z: p.z + Math.cos(turn) * away });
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
