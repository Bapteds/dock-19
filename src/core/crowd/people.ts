/** Entrées et sorties de la foule : apparition hors de vue, retrait au loin, promotion en `Unit` et retour. */
import { AI, CROWD, DISTRICTS } from '../../data';
import { linkUnit, moodOf, personOf, personOfUnit } from '../npc/people';
import { crowdDensity, weatherMult } from '../city';
import { V4_OPEN, districtAt, headingTo, isActive, newId, streetAt, nearestStreet } from '../query';
import { WALKER_LOOKS, type DistrictId, type EntityId, type GameState, type PromoteReason, type SimContext, type Unit, type Vec2, type Walker, type WalkerLook } from '../types';
import { isWalkable, lineOfSight, roomFor, spawnEnemy } from '../world';
import { HORS, NOEUD, PLACE, RESEAU, capacity, gap, num, teamGap, townMission, underFire, type Crowd } from './common';
import { meetLocals } from './locals';
import { DRAW, isShopper, isStall, isWithinWalk, placeAt, recount, visitsLeft } from './market';
import { netOf, isClear, type Net, nearIn } from './net';
import { reputationMult } from './reputation';
import { pickGoal, pose, setDanger } from './think';

/** Au premier pas d'une sortie, la rue est déjà peuplée : on ne se tient quand même pas sur un passant. */
const START_GAP = 3;
/** Plus près, il faut en plus un mur entre lui et l'équipe, ou une porte. */
const OPEN_GAP = 46;
/** Au départ, part de ceux qui sont déjà installés quelque part. */
const SETTLED = 0.4;

/** Passants voulus autour de l'équipe. */
export function targetCount(c: Crowd): number {
  const { state, map } = c.ctx;
  const lead = c.team[0];
  if (!lead) return 0;
  const id = districtAt(map, lead.pos);
  // Hors quartier : la campagne, personne ou presque.
  if (id === null) return Math.round(CROWD.outside.walkers * weatherMult(state, 'walkersMult') * crowdDensity(state));
  const weather: number = weatherMult(state, 'walkersMult');
  return Math.min(CROWD.maxWalkers, Math.round(DISTRICTS[id].walkers * weather * terrorOf(state, id) * crowdDensity(state)));
}
/** 1, ou moins là où le clan fait peur. V4 : une peur récente vide la rue, même là où il est respecté. */
export function terrorOf(state: GameState, id: DistrictId | null): number {
  const reputation = id === null ? 0 : V4_OPEN ? moodOf(state, id) * 100 : state.districts[id].reputation;
  return reputation < 0 ? reputationMult(reputation, CROWD.effects.walkersMultAtMin, 1) : 1;
}
/** Ceux du quartier : les chalands d'un marché comptent à part. */
const ordinary = (c: Crowd): number => c.crowd.walkers.reduce((n, w) => n + (isShopper(w) ? 0 : 1), 0);
/** Combien il en manque, sans dépasser le maximum de la foule. */
const lacking = (c: Crowd, target: number): number => Math.min(target - ordinary(c), CROWD.maxWalkers - c.crowd.walkers.length);

function create(c: Crowd, pos: Vec2): Walker {
  const { rng, state, map } = c.ctx;
  const id = districtAt(map, pos), { looks } = id === null ? CROWD.outside : DISTRICTS[id];
  const pace = rng.range(...CROWD.speed);
  const w: Walker = {
    id: newId(state), look: rng.weighted(looks), pos: { ...pos }, heading: rng.range(-Math.PI, Math.PI),
    prevPos: { ...pos }, prevHeading: 0, action: 'marche', speed: 0, to: null, spot: -1, until: 0, fear: 0,
    groupId: null, dog: false,
    memo: { m: NOEUD, n: 0, g: 0, v: pace, allure: pace, o: rng.range(0.25, 1) },
  };
  w.prevHeading = w.heading;
  c.crowd.walkers.push(w);
  return w;
}
function onSample(c: Crowd, index: number, side: number): Walker {
  const s = c.net.samples[index];
  const e = c.net.edges[s.edge], a = e.pts[s.at], b = e.pts[s.at + 1];
  const forward = c.ctx.rng.chance(0.5);
  const [from, to] = forward ? [a, b] : [b, a];
  const length = gap(a, b);
  const right = { x: (-(to.z - from.z) / length) * side, z: ((to.x - from.x) / length) * side };
  const shifted = { x: s.pos.x + right.x, z: s.pos.z + right.z };
  const w = create(c, isClear(c.net, shifted, s.pos) && isClear(c.net, shifted, to) && isClear(c.net, shifted, from) ? shifted : s.pos);
  Object.assign(w.memo, {
    m: RESEAU, e: s.edge, dir: forward ? 1 : -1, i: forward ? s.at + 1 : s.at, n: forward ? e.a : e.b, fx: from.x, fz: from.z,
  });
  // Son segment part d'où il est ; derrière lui, le dernier point franchi.
  w.memo.fx = w.pos.x;
  w.memo.fz = w.pos.z;
  w.to = { ...to };
  w.heading = w.prevHeading = headingTo(from, to);
  return w;
}
/** Déjà installé, ou sur le seuil d'une porte d'où il sort. */
function onSpot(c: Crowd, index: number, leaving: boolean): Walker {
  const spot = c.ctx.map.walkSpots[index];
  const w = create(c, spot.pos);
  w.heading = w.prevHeading = spot.heading;
  Object.assign(w.memo, { m: PLACE, n: c.net.spotNode[index], g: c.net.spotNode[index], cap: spot.heading });
  w.spot = index;
  c.seated[index]++;
  c.booked[index]++;
  pose(c, w);
  if (leaving) {
    w.memo.sort = true;
    w.until = c.now + 0.5;
  } else w.until = c.now + (w.until - c.now) * c.ctx.rng.next();
  return w;
}

/** Une personne ou un groupe. `free` dit où l'on a le droit d'apparaître. Rend le nombre d'arrivants. */
function arriveSome(c: Crowd, free: (p: Vec2, door: boolean) => boolean, start: boolean, room: number): number {
  const { rng, map } = c.ctx;
  const { net } = c;
  const wanted = room > 1 && rng.chance(CROWD.groupChance) ? rng.int(2, Math.min(3, room)) : 1;
  const crew: Walker[] = [];
  const spots = map.walkSpots;
  if (start && rng.chance(SETTLED)) {
    const kinds = wanted > 1 ? ['groupe'] : ['banc', 'terrasse', 'fumeur', 'arret'];
    const list = spots.flatMap((s, i) => (net.spotNode[i] >= 0 && kinds.includes(s.kind) && !isStall(map, i) && c.booked[i] + wanted <= capacity(s.kind) && free(s.pos, false) ? [i] : []));
    if (list.length) {
      const i = rng.pick(list);
      for (let k = 0; k < wanted; k++) {
        const w = onSpot(c, i, false);
        if (wanted > 1) {
          // Le même cercle que ceux qui arrivent à pied.
          const turn = spots[i].heading + k * (Math.PI / 2);
          const p = { x: spots[i].pos.x + Math.sin(turn) * 0.65, z: spots[i].pos.z + Math.cos(turn) * 0.65 };
          if (isClear(net, spots[i].pos, p)) {
            Object.assign(w.pos, p);
            Object.assign(w.prevPos, p);
            w.memo.cap = w.heading = w.prevHeading = headingTo(p, spots[i].pos);
          }
        }
        crew.push(w);
      }
    }
  }
  if (!crew.length) {
    const door = !start && rng.chance(0.35);
    if (door) {
      const list = spots.flatMap((s, i) => (s.kind === 'porte' && net.spotNode[i] >= 0 && c.booked[i] === 0 && free(s.pos, true) ? [i] : []));
      if (list.length) crew.push(onSpot(c, rng.pick(list), true));
    }
    if (!crew.length) {
      // Quelques essais au hasard : la moitié de ces points sont trop près, ou en vue.
      const near = nearIn(net, 'samples', c.team[0].pos, CROWD.spawnMax);
      for (let k = 0; k < 40 && near.length && !crew.length; k++) {
        const i = rng.pick(near), at = net.samples[i].pos;
        // Jamais au milieu d'une rue, ni dans une voiture garée là, ni dans un barrage.
        if (!free(at, false) || net.edges[net.samples[i].edge].crossing || !isWalkable(c.ctx.state, map, { cx: Math.floor(at.x), cz: Math.floor(at.z) })) continue;
        for (let j = 0; j < wanted; j++) crew.push(onSample(c, i, 0.1 + j * 0.75));
      }
    }
  }
  if (!crew.length) return 0;
  if (crew.length > 1) {
    const lead = crew[0];
    for (const w of crew) {
      w.groupId = lead.id;
      w.memo.v = w.memo.allure = num(lead, 'allure');
      w.memo.o = 0.1 + crew.indexOf(w) * 0.75 > 1 ? 1 : 0.1 + crew.indexOf(w) * 0.75;
      if (num(w, 'm') === RESEAU && w !== lead) {
        // Même sens que le premier.
        const e = net.edges[num(w, 'e')];
        if (num(w, 'dir') !== num(lead, 'dir')) {
          w.memo.dir = num(lead, 'dir');
          w.memo.i = num(lead, 'i');
          w.memo.n = num(lead, 'n');
          w.to = { ...e.pts[num(lead, 'i')] };
          w.heading = w.prevHeading = lead.heading;
        }
      }
    }
  } else crew[0].dog = !start || num(crew[0], 'm') === RESEAU ? rng.chance(CROWD.dogChance) : false;
  if (num(crew[0], 'm') === RESEAU) pickGoal(c, crew[0]);
  return crew.length;
}

/** Trois chalands par étal au plus à l'arrivée : les autres viennent à pied, ou passent d'un étal à l'autre. */
const PER_STALL = 3;
/** Le marché a déjà son monde quand on y arrive. */
function fillFair(c: Crowd, free: (p: Vec2) => boolean): void {
  const { fair, crowd, ctx: { map, rng } } = c;
  if (!fair || fair.missing < 1) return;
  const stalls = fair.stalls.filter((i) => free(map.walkSpots[i].pos));
  while (fair.missing > 0 && stalls.length && crowd.walkers.length < CROWD.maxWalkers) {
    const i = rng.pick(stalls), place = c.booked[i] < PER_STALL ? placeAt(c, i, null) : null;
    if (!place) { stalls.splice(stalls.indexOf(i), 1); continue; }
    const w = onSpot(c, i, false);
    w.pos = { ...place };
    w.prevPos = { ...place };
    w.memo.etals = visitsLeft(c);
    fair.missing--;
  }
}

/** Un chaland de plus, à pied : il apparaît là où un passant en a le droit, à deux pas du marché. */
function comeShopping(c: Crowd, free: (p: Vec2) => boolean): void {
  const { fair, net, crowd, ctx: { state, map, rng } } = c;
  if (!fair || fair.missing < 1 || crowd.walkers.length >= CROWD.maxWalkers) return;
  const near = nearIn(net, 'samples', fair.pos, DRAW);
  for (let k = 0; k < 20 && near.length; k++) {
    const i = rng.pick(near), { pos, edge } = net.samples[i], e = net.edges[edge];
    if (e.crossing || gap(pos, fair.pos) > DRAW || !free(pos) || !isWalkable(state, map, { cx: Math.floor(pos.x), cz: Math.floor(pos.z) }) || !isWithinWalk(c, fair, e.a)) continue;
    pickGoal(c, onSample(c, i, 0.1));
    return;
  }
}

/** Mètres autour de quelqu'un qui se bat : personne n'arrive là d'un coup. */
const FIGHT = 35;
/** Début de sortie, retour d'une sauvegarde, ou saut d'un endroit à l'autre : tout le monde est déjà là. */
export function populate(c: Crowd): void {
  const target = targetCount(c), { now } = c.ctx.state.time;
  const fights = c.mission.units.filter((u) => u.faction !== 'equipe' && isActive(u) && u.ai?.mode === 'combat' && u.ai.lastSeen !== null && now - u.ai.lastSeen.at < 10).map((u) => u.pos);
  const free = (p: Vec2) => { const d = teamGap(c, p); return d > START_GAP && d < CROWD.spawnMax && !underFire(c, p) && !fights.some((f) => gap(f, p) < FIGHT); };
  // Le quartier d'abord, sans que le marché n'attire personne ; puis ce qui manque devant les étals.
  if (c.fair) c.fair.missing = 0;
  for (let k = 0; k < target * 2 && lacking(c, target) > 0; k++) arriveSome(c, free, true, lacking(c, target));
  if (V4_OPEN) locals(c, true);
  recount(c);
  fillFair(c, free);
}
/** V4. Les habitants qui passent par ici prennent la place d'inconnus. */
export function locals(c: Crowd, start: boolean): void {
  meetLocals(c, (p) => create(c, p), (p) => isHiddenPoint(c, p), targetCount(c) + c.crowd.walkers.length - ordinary(c), start);
}

/** `seconds` écoulées depuis le dernier passage. `rush` : trajet passé en accéléré, la rue suit sans attendre et sans se cacher. */
export function refill(c: Crowd, seconds: number, rush = false): void {
  const { memo } = c.crowd;
  const target = targetCount(c);
  const { walkers } = c.crowd;
  const missing = lacking(c, target);
  const free = (p: Vec2, door: boolean) => {
    const d = teamGap(c, p);
    return d >= CROWD.spawnMin + 1 && d <= CROWD.spawnMax && !underFire(c, p) && (door || rush || d > OPEN_GAP || isHiddenPoint(c, p));
  };
  fillFair(c, (p) => free(p, false));
  comeShopping(c, (p) => free(p, false));
  // Trop de monde : ceux que personne ne voit s'en vont d'abord.
  if (missing < 0) {
    let extra = -missing;
    c.crowd.walkers = walkers.filter((w) => !(extra > 0 && !isShopper(w) && teamGap(c, w.pos) > CROWD.spawnMin && isHiddenPoint(c, w.pos) && extra--));
    return;
  }
  const credit = rush ? Math.max(1, missing) : Math.min(Number(memo.credit ?? 0) + CROWD.refillPerSecond * seconds, CROWD.refillPerSecond);
  memo.credit = credit;
  if (missing < 1 || credit < 1) return;
  for (let left = Math.floor(credit), room = missing; left > 0 && room > 0;) {
    const n = arriveSome(c, free, false, Math.min(left, room));
    if (!n) break;
    left -= n;
    room -= n;
    memo.credit = Number(memo.credit) - n;
  }
}
/** Un mur entre ce point et chaque homme de l'équipe. */
function isHiddenPoint(c: Crowd, p: Vec2): boolean {
  return !c.team.some((u) => gap(u.pos, p) < OPEN_GAP && lineOfSight(c.ctx.state, c.ctx.map, u.pos, p));
}
export function dropFar(c: Crowd): void {
  c.crowd.walkers = c.crowd.walkers.filter((w) => teamGap(c, w.pos) <= CROWD.despawnDistance);
}

/** Rejoint le réseau en ligne droite depuis n'importe où : conducteur en fuite, témoin redevenu passant. */
export function joinNet(ctx: SimContext, net: Net, w: Walker): void {
  const { state, map } = ctx;
  let best = 0, gapBest = Infinity;
  for (const i of nearIn(net, 'samples', w.pos, 40)) {
    const s = net.samples[i];
    let d = gap(s.pos, w.pos);
    if (d > gapBest || d > 40) continue;
    // Mieux vaut un peu plus loin que de traverser une voiture.
    const n = Math.ceil(d / 0.5);
    for (let k = 2; k <= n; k++) {
      const x = w.pos.x + ((s.pos.x - w.pos.x) * k) / n, z = w.pos.z + ((s.pos.z - w.pos.z) * k) / n;
      if (!isWalkable(state, map, { cx: Math.floor(x), cz: Math.floor(z) })) { d += 25; break; }
    }
    if (d < gapBest) { best = i; gapBest = d; }
  }
  Object.assign(w.memo, { m: HORS, g: best, fx: w.pos.x, fz: w.pos.z });
  w.to = { ...net.samples[best].pos };
}

/** Un conducteur abandonne sa voiture. */
export function driverFled(c: Crowd, pos: Vec2, heading: number): void {
  // Du côté du trottoir le plus proche, à côté de la portière.
  const side = (s: number) => ({ x: pos.x + Math.cos(heading) * 1.4 * s, z: pos.z - Math.sin(heading) * 1.4 * s });
  const { state, map } = c.ctx;
  const spot = [side(1), side(-1), pos].find((p) => isWalkable(state, map, { cx: Math.floor(p.x), cz: Math.floor(p.z) })) ?? pos;
  const w = create(c, spot);
  w.fear = 1;
  setDanger(w, pos);
  w.memo.peur = true;
  w.memo.souffle = 1;
  w.action = 'fuit';
  joinNet(c.ctx, c.net, w);
}

// ---------------------------------------------------------------------------
// Promotion
// ---------------------------------------------------------------------------

const NOTE = 'promu_';
/** Unités venues de la foule encore présentes : id -> note « allure|instant ». */
function promotedIds(ctx: SimContext): EntityId[] {
  return Object.keys(ctx.state.crowd.memo).filter((k) => k.startsWith(NOTE)).map((k) => Number(k.slice(NOTE.length)));
}

export function promote(ctx: SimContext, walkerId: EntityId, reason: PromoteReason): Unit | null {
  const { state, map, rng } = ctx;
  const mission = townMission(ctx);
  const w = state.crowd.walkers.find((o) => o.id === walkerId);
  if (!mission || !w) return null;
  const standing = promotedIds(ctx).filter((id) => mission.units.some((u) => u.id === id && isActive(u))).length;
  if (standing >= CROWD.promote.max || roomFor(ctx, mission, 1) < 1) return null;
  const danger = { x: num(w, 'dx'), z: num(w, 'dz') };
  const u = spawnEnemy(ctx, mission, 'passant', 'civil', w.pos, null, danger, nearestStreet(map, w.pos));
  u.model = w.look;
  if (isWalkable(state, map, { cx: Math.floor(w.pos.x), cz: Math.floor(w.pos.z) })) u.pos = { ...w.pos };
  u.heading = u.prevHeading = w.heading;
  u.prevPos = { ...u.pos };
  if (u.ai) {
    u.ai.home = { ...u.pos };
    if (reason === 'touche' || w.memo.peur === true) {
      u.ai.mode = 'panique';
      if (typeof w.memo.dx === 'number') Object.assign(u.ai.memo, { dangerX: danger.x, dangerZ: danger.z });
    }
    if (reason === 'temoin' || typeof w.memo.appel === 'number') u.ai.reportIn = rng.range(...AI.civilian.reportDelay);
    if (w.memo.temoin === true) u.ai.memo.temoin = true;
    // Déjà dépouillé : ses poches restent vides, qu'il soit passant ou unité.
    if (typeof w.memo.argentA === 'number') u.ai.memo.argentA = w.memo.argentA;
  }
  state.crowd.walkers = state.crowd.walkers.filter((o) => o !== w);
  if (!state.crowd.walkers.length) state.crowd.memo.vide = true;
  const person = w.personId ? personOf(state, w.personId) : null;
  if (person) {
    u.name = person.name;
    u.model = person.model;
    if (u.ai) u.ai.memo.caractere = person.temper;
    linkUnit(state, u.id, person.id);
  }
  state.crowd.memo[NOTE + u.id] = `${w.look}|${state.time.now}`;
  ctx.emit({ type: 'walker_promoted', walkerId, unitId: u.id, reason });
  return u;
}

/** Calme, indemne et hors de vue : il redevient un passant. */
export function demote(c: Crowd): void {
  const { ctx, mission, crowd, now } = c;
  for (const id of promotedIds(ctx)) {
    const u = mission.units.find((o) => o.id === id);
    if (!u) { delete crowd.memo[NOTE + id]; continue; }
    // `npc` le conduit : il redeviendra un passant quand il se sera calmé.
    if (ctx.state.npc.minds[id]) continue;
    const [look, at] = String(crowd.memo[NOTE + id]).split('|');
    if (!isActive(u) || u.hp < u.stats.maxHp || u.vehicleId !== null || u.ai?.reportIn !== null || now - Number(at) < CROWD.promote.calmDelay) continue;
    if (c.crowd.scares.some((s) => gap(s.pos, u.pos) < s.radius) || ctx.state.city.events.some((e) => e.unitIds.includes(id))) continue;
    if (teamGap(c, u.pos) < CROWD.nearDistance || !isHiddenPoint(c, u.pos)) continue;
    delete crowd.memo[NOTE + id];
    mission.units = mission.units.filter((o) => o !== u);
    if (crowd.walkers.length >= CROWD.maxWalkers) continue;
    const w = create(c, u.pos);
    w.look = WALKER_LOOKS.find((l) => l === look) ?? (u.model as WalkerLook);
    w.heading = w.prevHeading = u.heading;
    const personId = V4_OPEN ? personOfUnit(ctx.state, id) : null;
    if (personId) w.personId = personId;
    if (typeof u.ai?.memo.argentA === 'number') w.memo.argentA = u.ai.memo.argentA;
    joinNet(ctx, netOf(ctx.map), w);
  }
}
