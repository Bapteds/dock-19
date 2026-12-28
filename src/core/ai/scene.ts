/**
 * V4. La police sur une scène : périmètre, curieux écartés, passants interrogés, perquisition d'un bien.
 *
 * Une scène = un véhicule de secours garé (`traffic.callVehicle`) avec au moins un policier descendu. Deux façons d'y être :
 * - rôle `secours` : `crime` place l'agent ; ici on ne fait que parler aux passants, sans lui donner d'ordre ;
 * - rôle `police` : tout est conduit d'ici, descente et retour compris. Si l'adresse est celle d'un bien dont le mandat vient
 *   de tomber, il entre, fouille et ressort.
 * L'équipage que `crime` envoie à une perquisition prend le rôle `police` le temps de la fouille (`memo.prete`), sans changer
 * de camp : il n'est toujours l'ennemi de personne.
 * Appelé à un étage, `crime` le fait monter ; sur le palier, il est conduit d'ici de la même façon (`memo.palier` = l'appel) : il regarde, voit
 * une porte forcée, s'annonce, puis entre et fait le tour des pièces. Il ne repère que ce qu'il voit, et il somme avant d'agir.
 * Une menace passe avant : en `combat`, `police.ts` reprend la main. Véhicule parti ou détruit : la scène est finie.
 */
import { AI, CRIME, POLICE } from '../../data';
import { casesOf, clearsCrowd } from '../crime/emergency';
import { isStained } from '../crime/traces';
import { promote, walkersNear } from '../crowd';
import { angleDelta, cellCenter, distance, headingTo, isActive, isUpstairs, rectCenter, toCell, vehicleById } from '../query';
import { callPlace, callStatus } from '../traffic';
import { PLAYER_ID, type CaseFile, type EmergencyCall, type EntityId, type GameState, type Unit, type Vec2, type Vehicle, type Walker } from '../types';
import { coverAt, doorState, findPath, floorOf, homeDef, inHome, isWalkable, lineOfSight, ontoMap, sheetOf } from '../world';
import { callPatrol } from '../world/police';
import { apart } from '../world/deck';
import { isArresting, serveWarrant } from './arrest';
import { type AiUnit, type Brain, act, bark, find, getPoint, goTo, hold, num, remember, setPoint } from './common';

// Réglages de structure, sans clé dans `src/data`.
const RADIUS = CRIME.emergency.tapeRadius;
/** Pas entre deux regards sur les scènes. */
const EVERY = 10;
/** Un agent parle aux gens jusque-là. */
const REACH = 9;
/** Secondes entre deux rappels à l'ordre, puis entre deux témoins, pour toute la scène. */
const SHOO_EVERY = 3, ASK_EVERY = [14, 24] as const;
/** Il s'écarte jusque-là, au-delà du ruban. */
const PUSHED = 7;
/** Durée d'un interrogatoire une fois face à face, et temps au plus pour venir. */
const TALK = 6, COME = 9, FACE = 2;
/** Secondes après l'heure du mandat où une arrivée compte encore ; un bien sous mandat à moins de ça de l'adresse : perquisition. Durée dedans, en secondes. */
const SEARCH_LATE = 240, DOOR_REACH = 12, SEARCH = [18, 26] as const, INSIDE = 3;

const isOfficer = (u: Unit) => u.enemy === 'agent' || u.enemy === 'agent_pompe';

/** Agent de `crime` conduit d'ici le temps d'une perquisition. */
export const isLent = (u: AiUnit): boolean => u.ai.memo.prete === true && u.faction !== 'police' && u.ai.role === 'police';

/** Véhicule de la scène de cet homme : le sien, à bord ou descendu. */
function carOf(b: Brain, u: AiUnit): Vehicle | null {
  if (u.vehicleId !== null) {
    const car = vehicleById(b.ctx.state, u.vehicleId);
    if (car?.role !== 'secours') return null;
    u.ai.memo.scene = car.id;
    return car;
  }
  return typeof u.ai.memo.scene === 'number' ? vehicleById(b.ctx.state, u.ai.memo.scene) : null;
}

/** Policier venu par un véhicule de secours. Vrai : cette réflexion est faite. */
export function thinkScene(b: Brain, u: AiUnit): boolean {
  if (typeof u.ai.memo.palier === 'number' && isLent(u)) { visit(b, u); return true; }
  const car = carOf(b, u), { memo } = u.ai;
  if (!car) {
    return typeof memo.scene === 'number' && finish(b, u);
  }
  const status = callStatus(b.ctx.state, car.id), place = callPlace(car);
  if (u.vehicleId !== null) {
    // En route il reste assis ; arrivé, ou si la voiture ne sert plus, il descend.
    if (status === 'sur_place' || status === null) act(b, u, { type: 'descendre' });
    return true;
  }
  if (!status || !place) return finish(b, u);
  if (status === 'repart') { surface(b, u); return true; }
  if (u.ai.mode === 'combat' && !getPoint(u, 'dedans')) return false;
  const door = searched(b, place);
  if (door) search(b, u, door);
  else post(b, u, place);
  return true;
}

/** Plus de scène. Vrai s'il est rendu à `crime`. */
function finish(b: Brain, u: AiUnit): boolean {
  const { memo } = u.ai, lent = memo.prete === true && u.faction !== 'police';
  surface(b, u);
  memo.scene = null;
  if (memo.prete !== undefined) memo.prete = null;
  if (lent) u.ai.role = 'secours';
  return lent;
}

/** Sa place autour du ruban, le dos à la scène. */
function post(b: Brain, u: AiUnit, place: Vec2): void {
  const { state, map } = b.ctx;
  let to = getPoint(u, 'poste');
  if (!to) {
    const crew = b.units.filter((o) => o.ai.memo.scene === u.ai.memo.scene).map((o) => o.id).sort((p, q) => p - q);
    const own = (Math.max(0, crew.indexOf(u.id)) / Math.max(1, crew.length)) * 2 * Math.PI;
    for (let k = 0; k < 16 && !to; k++) {
      const a = own + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.4, p = cellCenter(toCell({ x: place.x + Math.sin(a) * RADIUS, z: place.z + Math.cos(a) * RADIUS }));
      if (isWalkable(state, map, toCell(p))) to = p;
    }
    setPoint(u, 'poste', to ?? u.pos);
    return;
  }
  if (goTo(b, u, to, false)) hold(b, u);
}

/** Porte du bien fouillé à cette adresse, ou null. */
function searched(b: Brain, place: Vec2): Vec2 | null {
  for (const { warrant: w } of b.ctx.state.crime.cases) {
    const id = w?.done && b.now - w.at < SEARCH_LATE ? w.propertyId : null;
    const def = id ? b.ctx.map.properties.find((p) => p.id === id) : null;
    if (def && distance(def.door, place) <= DOOR_REACH) return def.door;
  }
  return null;
}
/** Il entre, on ne le voit plus, il ressort. Le bien n'a pas d'intérieur dans la grille : il attend derrière le mur. */
function search(b: Brain, u: AiUnit, door: Vec2): void {
  const { memo } = u.ai, { map, rng } = b.ctx;
  if (memo.fouille === true) { post(b, u, door); return; }
  if (getPoint(u, 'dedans')) {
    if (b.now >= num(u, 'fouilleA')) { surface(b, u); memo.fouille = true; }
    return;
  }
  if (!goTo(b, u, door, false)) return;
  const home = map.buildings.find((o) => door.x > o.rect.cx - 2 && door.x < o.rect.cx + o.rect.w + 2 && door.z > o.rect.cz - 2 && door.z < o.rect.cz + o.rect.d + 2);
  if (!home) { memo.fouille = true; return; }
  const { cx, cz, w, d } = home.rect, clampTo = (v: number, from: number, size: number) => Math.max(from + Math.min(INSIDE, size / 2), Math.min(from + size - Math.min(INSIDE, size / 2), v));
  setPoint(u, 'dedans', u.pos);
  memo.fouilleA = b.now + rng.range(SEARCH[0], SEARCH[1]);
  hold(b, u);
  u.pos = { x: clampTo(u.pos.x, cx, w), z: clampTo(u.pos.z, cz, d) };
}
/** Ressort par où il est entré. */
function surface(_b: Brain, u: AiUnit): void {
  const at = getPoint(u, 'dedans');
  if (!at) return;
  u.pos = at;
  setPoint(u, 'dedans', null);
}

// --- Parler aux passants -----------------------------------------------------------------

/** Une fois par demi-seconde : chaque scène écarte un curieux, ou interroge quelqu'un du coin. */
export function stepScenes(b: Brain): void {
  const { state } = b.ctx;
  if (state.time.tick % EVERY) return;
  for (const call of state.crime.calls) if (call.kind === 'police' && call.status === 'sur_place' && isUpstairs(call.pos)) stepLanding(b, call);
  for (const car of state.traffic.vehicles) {
    if (car.role !== 'secours') continue;
    const status = callStatus(state, car.id), place = callPlace(car);
    if (!place || (status !== 'sur_place' && status !== 'route')) continue;
    const crew = String(car.memo.equipage ?? '').split(',').map(Number);
    if (searched(b, place)) for (const id of crew) {
      const u = find(b, id);
      if (!u?.ai || !isOfficer(u) || !isActive(u) || u.ai.role !== 'secours') continue;
      u.ai.role = 'police';
      Object.assign(u.ai.memo, { prete: true, scene: car.id });
    }
    if (status !== 'sur_place') continue;
    const agents = crew.map((id) => find(b, id)).filter((u): u is AiUnit => u !== null && u.ai !== null && isOfficer(u) && isActive(u)
      && u.faction !== 'police' && u.vehicleId === null && !isUpstairs(u.pos) && u.ai.mode !== 'combat' && u.ai.mode !== 'fuite' && !isArresting(u as AiUnit) && getPoint(u as AiUnit, 'dedans') === null && distance(u.pos, place) <= RADIUS + 5);
    const call = state.crime.calls.find((c) => c.vehicleId === car.id);
    if (agents.length && !spotChief(b, agents, ownCases(state, call), searched(b, place) !== null, noiseOf(state, call))) talk(b, agents, place, !call || clearsCrowd(state, call));
  }
  // Venus sans voiture, faute de place dans la rue : ils ouvrent l'œil comme les autres.
  for (const call of state.crime.calls) {
    if (call.kind !== 'police' || call.vehicleId !== null || call.status !== 'sur_place') continue;
    const agents = call.unitIds.map((id) => find(b, id)).filter((u): u is AiUnit => u !== null && u.ai !== null && isOfficer(u) && isActive(u) && u.vehicleId === null && !isUpstairs(u.pos) && u.ai.role === 'secours');
    if (agents.length) spotChief(b, agents, ownCases(state, call), false, noiseOf(state, call));
  }
}
/** Regards d'une demi-seconde. Recherché, il est pris vite et de loin. Seulement suspect, il est sommé de près, puis il a le temps de ranger son arme ou de partir. */
const DOUBT = 3, LOOK = 14, WARN = 2, PATIENCE = 10, CLOSE = 9;
/** Ses propres crimes parmi les affaires de cet équipage. */
const ownCases = (state: GameState, call: EmergencyCall | undefined): CaseFile[] => (call ? casesOf(state, call).filter((c) => c.byPlayer) : []);
/** Encore chez sa victime : les agents fouillent la maison, une cloison ne le cache pas. */
function stillInside({ homes: { active: at } }: GameState, own: readonly CaseFile[]): boolean {
  return at !== null && at.enteredBy !== null && own.some((c) => (c.homeId ?? c.buildingId) === at.homeId);
}
/** Sur le lieu de son propre crime, ce qui le trahit : une arme en main, des vêtements tachés, ou être encore chez la victime. */
const suspicious = (state: GameState, me: Unit, own: readonly CaseFile[], noise: Vec2 | null): boolean =>
  (own.length > 0 || noise !== null) && (me.weapon.id !== 'poings' || isStained(state) || stillInside(state, own) || insideAt(state, noise));
/** Appelés pour du bruit, sans affaire connue (`memo.bruit_<appel>` de `crime`), ils trouvent quelqu'un dans la maison d'où il venait. */
function insideAt({ homes: { active: at } }: GameState, noise: Vec2 | null): boolean {
  const home = noise && at?.enteredBy ? homeDef(at.homeId) : null;
  return !!home && !!noise && !apart(home.doorOutside, noise) && distance(home.doorOutside, noise) <= CLOSE;
}
const noiseOf = ({ crime }: GameState, call: { id: EntityId; pos: Vec2 } | undefined): Vec2 | null => (call && crime.memo[`bruit_${call.id}`] === true ? call.pos : null);
/** Le personnage se trahit sur le lieu de son propre crime (`suspicious`), ou il est recherché : les agents de la scène le prennent en chasse et préviennent les autres. `mandate` : ils fouillent chez lui, armé ou recherché ils viennent l'arrêter, après une sommation (`arrest.ts`). */
function spotChief(b: Brain, agents: AiUnit[], own: readonly CaseFile[], mandate: boolean, noise: Vec2 | null = null): boolean {
  const { ctx } = b, { state } = ctx, me = state.mission?.units.find((u) => u.manId === PLAYER_ID), lead = agents[0], { memo } = lead.ai;
  const wanted = state.police.level > 0, look = wanted ? LOOK : CLOSE;
  const wary = me && isActive(me) && me.vehicleId === null && (wanted || (mandate && me.weapon.id !== 'poings') || suspicious(state, me, own, noise))
    && agents.some((a) => distance(a.pos, me.pos) <= look && !apart(a.pos, me.pos) && (stillInside(state, own) || insideAt(state, noise) || lineOfSight(state, ctx.map, a.pos, me.pos)));
  if (!wary || !state.mission) { memo.doute = 0; return false; }
  memo.doute = num(lead, 'doute') + 1;
  if (!wanted && !mandate && memo.doute === WARN) bark(b, lead, 'police');
  if (memo.doute < (wanted || mandate ? DOUBT : PATIENCE)) return false;
  memo.doute = 0;
  if (mandate) {
    if (wanted) callPatrol(ctx, state.mission, me.pos, POLICE.levels[0].arrivalDelay, POLICE.heat.witness);
    for (const u of agents) serveWarrant(b, u, me);
    return true;
  }
  if (wanted) bark(b, lead, 'police');
  callPatrol(ctx, state.mission, me.pos, POLICE.levels[0].arrivalDelay, POLICE.heat.witness);
  for (const u of agents) { u.faction = 'police'; u.ai.role = 'police'; u.ai.mode = 'combat'; remember(b, u, me); }
  return true;
}

// --- Appelés à un étage ------------------------------------------------------------------

/** Secondes : il regarde le palier en sortant de l'ascenseur, il s'annonce à la porte et attend, il regarde chaque pièce. De si près, il voit partout. Du seuil, il voit une pièce. */
const LANDING = 2.5, ANNOUNCE = 3, ROOM = 1.5, NEXT_TO = 1.6, THRESHOLD = 2.2;

/** Une fois par demi-seconde. Les agents du palier regardent ; le premier est prêté le temps de fouiller le logement ouvert. */
function stepLanding(b: Brain, call: EmergencyCall): void {
  const { state } = b.ctx;
  const agents = call.unitIds.map((id) => find(b, id)).filter((u): u is AiUnit => u !== null && u.ai !== null && isOfficer(u) && isActive(u) && isUpstairs(u.pos)
    && u.faction !== 'police' && u.ai.mode !== 'combat' && u.ai.mode !== 'fuite' && !isArresting(u as AiUnit));
  if (!agents.length || spotUpstairs(b, call, agents)) return;
  const lead = agents[0], { memo } = lead.ai;
  if (memo.palier === call.id || b.now >= call.leavesAt) return;
  lead.ai.role = 'police';
  Object.assign(memo, { prete: true, palier: call.id, palierE: 0, palierA: b.now + LANDING });
  hold(b, lead);
}
/** Vu pour de bon : à cet étage, sans mur, devant lui ou tout près. Accroupi contre un meuble, il faut venir dessus. */
function spots({ ctx: { state, map } }: Brain, a: Unit, me: Unit, look: number): boolean {
  const d = distance(a.pos, me.pos);
  if (apart(a.pos, me.pos) || d > look || !lineOfSight(state, map, a.pos, me.pos)) return false;
  return d <= NEXT_TO || (Math.abs(angleDelta(a.heading, headingTo(a.pos, me.pos))) <= (AI.sightAngleDeg * Math.PI) / 360
    && !(me.crouched && coverAt(state, map, toCell(me.pos)) !== 'aucune'));
}
/** Comme `spotChief`, mais jamais à travers un mur, et même recherché il a le temps de réagir : sommé, puis tenu en joue s'il garde son arme. Vrai s'ils le tiennent à l'œil. */
function spotUpstairs(b: Brain, call: EmergencyCall, agents: AiUnit[]): boolean {
  const { ctx } = b, { state } = ctx, { mission } = state, me = mission?.units.find((u) => u.manId === PLAYER_ID), lead = agents[0], { memo } = lead.ai;
  const wanted = state.police.level > 0, look = wanted ? LOOK : CLOSE;
  const seers = me && isActive(me) && (wanted || suspicious(state, me, ownCases(state, call), noiseOf(state, call))) ? agents.filter((a) => spots(b, a, me, look)) : [];
  // Sorti de sa vue, le doute retombe peu à peu : la fouille reprend.
  if (!seers.length || !me || !mission) { memo.doute = Math.max(0, num(lead, 'doute') - 1); return false; }
  memo.doute = num(lead, 'doute') + 1;
  for (const u of seers) { hold(b, u); u.ai.memo.trajet = null; u.heading = headingTo(u.pos, me.pos); }
  if (memo.doute === WARN) bark(b, seers[0], 'police');
  if (memo.doute < PATIENCE) return true;
  callPatrol(ctx, mission, me.pos, POLICE.levels[0].arrivalDelay, POLICE.heat.witness);
  for (const u of agents) {
    giveBack(u);
    serveWarrant(b, u, me);
    u.ai.memo.scene = null;
  }
  // Ils ne sont plus à cet appel, sinon `crime` les ferait redescendre en pleine arrestation.
  const rest = call.unitIds.filter((id) => !agents.some((u) => u.id === id));
  if (rest.length) call.unitIds = rest;
  return true;
}
/** Rendu à `crime`. L'appel reste noté : ce logement est déjà fouillé. */
function giveBack(u: AiUnit): void {
  if (u.ai.memo.prete !== true) return;
  u.ai.memo.prete = null;
  u.ai.role = 'secours';
}
/** Une réflexion sur le palier : regarder, aller à la porte forcée, s'annoncer, chaque pièce, ressortir. */
function visit(b: Brain, u: AiUnit): void {
  const { memo } = u.ai, { state, map } = b.ctx, call = state.crime.calls.find((c) => c.id === memo.palier), open = sheetOf(state, map);
  const next = (wait: number) => { memo.palierE = num(u, 'palierE') + 1; memo.palierA = b.now + wait; };
  if (!call || call.status !== 'sur_place' || b.now >= call.leavesAt || !open || floorOf(u.pos) !== open.sheet.floor) { giveBack(u); return; }
  // Il a quelqu'un sous les yeux : il ne bouge plus.
  if (num(u, 'doute') > 0) return;
  if (b.now < num(u, 'palierA')) {
    if (memo.palierE === 0) u.heading += Math.PI / 4;
    return;
  }
  // La porte qu'il voit d'ici : celle qu'on a ouverte de force ou crochetée. Refermée, rien ne la distingue.
  const at = state.homes.active, flat = at?.enteredBy ? open.plan.flats.find((f) => f.open && f.id === at.homeId && doorState(state, f.id) !== 'fermee') : undefined;
  if (!flat) { giveBack(u); return; }
  const { home } = flat, step = num(u, 'palierE');
  if (step === 0) {
    if (distance(u.pos, home.doorOutside) > NEXT_TO && !goTo(b, u, home.doorOutside, false)) return;
    hold(b, u);
    u.heading = headingTo(u.pos, ontoMap(open.tower, rectCenter(home.interior)));
    bark(b, u, 'police');
    next(ANNOUNCE);
    return;
  }
  const rooms = open.plan.rooms.map((r) => ({ ...ontoMap(open.tower, rectCenter(r.rect)), level: u.pos.level })).filter((p) => inHome(map, home, p))
    .sort((p, q) => distance(p, home.doorOutside) - distance(q, home.doorOutside));
  const to = rooms[step - 1] ?? (step === rooms.length + 1 ? home.doorOutside : null);
  if (!to) { giveBack(u); return; }
  const path = findPath(state, map, u.pos, to);
  // Du seuil, il voit la pièce : il n'en fait pas le tour. Pour ressortir, il va jusqu'à la porte.
  const near = step <= rooms.length && inHome(map, home, u.pos) && distance(u.pos, to) <= THRESHOLD && lineOfSight(state, map, u.pos, to);
  if (path && !near && !goTo(b, u, path[path.length - 1] ?? to, false)) return;
  if (near) u.heading = headingTo(u.pos, to);
  next(path ? ROOM : 0);
  hold(b, u);
  memo.trajet = null;
}

function talk(b: Brain, agents: AiUnit[], place: Vec2, clear: boolean): void {
  const { ctx, now } = b, lead = agents[0], calm = (w: Walker) => w.memo.peur !== true && w.action !== 'mains_levees';
  const near = [...walkersNear(ctx, place, RADIUS + REACH)].filter(calm).sort((p, q) => distance(p.pos, place) - distance(q.pos, place));
  const nearest = (p: Vec2) => agents.reduce((a, o) => (distance(o.pos, p) < distance(a.pos, p) ? o : a));
  // Un curieux trop près : on lui demande de reculer. Pas pour un petit cambriolage.
  if (clear && now >= num(lead, 'ecarterA')) {
    const nosy = near.find((w) => distance(w.pos, place) < RADIUS + 1 || ((w.action === 'regarde' || w.action === 'filme') && distance(w.pos, place) < RADIUS + 3));
    const guest = nosy && promote(ctx, nosy.id, 'role');
    if (guest?.ai) {
      const agent = nearest(guest.pos), out = headingTo(place, guest.pos);
      bark(b, agent, 'police');
      setPoint(guest as AiUnit, 'recule', away(b, place, out) ?? guest.pos);
      guest.ai.memo.reculeA = now + COME * 2;
      lead.ai.memo.ecarterA = now + SHOO_EVERY;
      return;
    }
  }
  if (typeof lead.ai.memo.temoinA !== 'number') lead.ai.memo.temoinA = now + ASK_EVERY[0] / 2;
  if (now < num(lead, 'temoinA')) return;
  lead.ai.memo.temoinA = now + ctx.rng.range(ASK_EVERY[0], ASK_EVERY[1]);
  // Quelqu'un du quartier d'abord, plutôt qu'un inconnu.
  const known = near.filter((w) => w.personId !== undefined), who = (known.length ? known : near)[0];
  if (!who) return;
  const agent = nearest(who.pos), guest = promote(ctx, who.id, 'role');
  if (!guest?.ai) return;
  Object.assign(guest.ai.memo, { agent: agent.id, agentA: now + COME, personId: who.personId ?? String(who.id) });
}
function away(b: Brain, place: Vec2, out: number): Vec2 | null {
  for (const turn of [0, 0.5, -0.5, 1, -1, 1.6, -1.6]) {
    const p = cellCenter(toCell({ x: place.x + Math.sin(out + turn) * (RADIUS + PUSHED), z: place.z + Math.cos(out + turn) * (RADIUS + PUSHED) }));
    if (isWalkable(b.ctx.state, b.ctx.map, toCell(p))) return p;
  }
  return null;
}

/** Passant à qui un agent a parlé : il recule, ou vient répondre. Vrai : il est occupé. */
export function answersPolice(b: Brain, u: AiUnit): boolean {
  const { memo } = u.ai, back = getPoint(u, 'recule');
  if (back) {
    if (b.now < num(u, 'reculeA') && !goTo(b, u, back, false)) return true;
    setPoint(u, 'recule', null);
    return false;
  }
  if (typeof memo.agent !== 'number') return false;
  const agent = find(b, memo.agent as EntityId);
  if (!agent || !isActive(agent) || agent.vehicleId !== null || b.now > num(u, 'agentA')) { memo.agent = null; return false; }
  if (memo.parle !== true) {
    if (distance(u.pos, agent.pos) > FACE + 0.6) {
      const h = headingTo(agent.pos, u.pos), to = { x: agent.pos.x + Math.sin(h) * FACE, z: agent.pos.z + Math.cos(h) * FACE };
      if (act(b, u, { type: 'aller', to, run: false })) return true;
      memo.agent = null;
      return false;
    }
    memo.parle = true;
    memo.agentA = b.now + TALK;
    b.ctx.emit({ type: 'person_acts', personId: String(memo.personId), pos: { ...u.pos }, act: 'interroge' });
  }
  hold(b, u);
  // Face à face, sans quitter sa place.
  const turn = headingTo(u.pos, agent.pos);
  if (Math.abs(angleDelta(u.heading, turn)) > 0.3) u.heading = turn;
  return true;
}

// --- Épargner les secours ------------------------------------------------------------------

/** Écart d'une balle perdue à hauteur de la cible, portée regardée, et largeur d'un homme, en mètres. */
const STRAY = 1.3, SHOT_REACH = 30, BODY = 0.5;
export const isRescuer = (u: Unit): boolean => u.ai?.role === 'secours';

/**
 * Gangs et police ne prennent jamais un secouriste pour cible, et ne tirent pas quand l'un d'eux est dans l'axe : les balles
 * perdues les tuaient. Le tir attend, l'ordre reste. Appelé en dernier.
 */
export function spareRescuers(b: Brain): void {
  const rescuers = b.active.filter((u) => isRescuer(u) && u.vehicleId === null);
  if (!rescuers.length) return;
  for (const u of b.units) {
    if (u.faction === 'civil') continue;
    const o = u.order, aimed = find(b, o?.type === 'tirer' ? o.targetId : u.targetId);
    if (aimed && isRescuer(aimed)) { hold(b, u); u.targetId = null; }
    const at = o?.type === 'supprimer' || o?.type === 'lancer' ? o.at : aimed?.pos;
    // Sans cible connue, `combat` en choisira une pendant ce pas : personne ne doit être devant lui.
    const heading = at ? headingTo(u.pos, at) : u.heading, far = at ? Math.max(2, distance(u.pos, at)) : 4;
    const exposed = rescuers.some((r) => {
      if (o?.type === 'lancer' && distance(r.pos, o.at) < STRAY * 4) return true;
      const dx = r.pos.x - u.pos.x, dz = r.pos.z - u.pos.z, along = dx * Math.sin(heading) + dz * Math.cos(heading);
      return along > 0 && along < SHOT_REACH && Math.abs(dx * Math.cos(heading) - dz * Math.sin(heading)) < BODY + (STRAY * along) / far;
    });
    if (exposed) u.cooldown = Math.max(u.cooldown, b.ctx.dt * 2);
  }
}
