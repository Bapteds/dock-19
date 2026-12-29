/**
 * Vigiles des maisons gardées (`homes.json`, `guarded`) : un dedans, et une ronde de deux hommes à pied devant, de 20 h à 6 h. Propriétaire : dev-monde.
 * Ils n'appartiennent à aucun gang et ne cherchent personne : ils ne se battent que s'ils voient forcer la maison, lever une arme, ou si l'on tire.
 * Conduits d'ici, comme les gardes des contrats (rôle `cible`). Une seule ronde à la fois, près du joueur ; au loin, rien n'existe.
 *
 * `mission.memo` : `vigiles` (ids de la ronde), `vigiles_de` (sa maison), `vigiles_pas` (étape), `vigiles_pause`, `vigiles_feu` (ils se battent jusqu'à cette heure),
 * `vigile_dedans` (id), `vigiles_tombes_<maison>` : ceux qui sont tombés ne sont pas remplacés de la sortie.
 */
import { HOMES } from '../../../data';
import { fight } from '../../contracts/fight';
import { post, stay } from '../../contracts/common';
import { isInvited } from '../../phone/read';
import { clockOf } from '../../city/clock';
import { playerUnit } from '../../player/move';
import { distance, isActive, isUpstairs, nearestStreet, rectCenter, unitById } from '../../query';
import type { EnemyId, EntityId, HomeDef, MapDef, MissionState, SimContext, TowerDef, Unit, Vec2 } from '../../types';
import { CITY } from '../city';
import { freeSpot, lineOfSight } from '../geometry';
import { callHeat, callPatrol } from '../police';
import { removeUnits } from '../population';
import { isHidden, roomFor, spawnEnemy } from '../spawn';
import { towerById } from '../sheet';
import { policeDelay } from './facts';
import { fromHome, homeById, inShell } from './flats';
import { layoutOf } from './interior';
import { callSpot } from './active';

/**
 * `every` : pas entre deux regards. En mètres, `reach` : la ronde existe à moins de `near`, disparaît hors de vue au-delà de `far`, `walk` de chaque côté
 * de la porte ; `notice` : ce qu'ils voient à la porte, une arme levée, un coup de feu entendu, jusqu'où ils poursuivent ; `aside` : l'autre marche à côté du
 * premier ; `there` : étape atteinte ; `together` : il attend l'autre. En secondes, `calm` : ils se calment après ; `pause` : au bout de l'allée.
 */
const { hours: HOURS, pair: PAIR, every: PERIOD, reach: REACH, notice: NOTICE, calm: CALM, pause: PAUSE, aside: ASIDE, there: THERE, together: TOGETHER } = HOMES.guard;

const guarded = new Map<string, Vec2[]>(HOMES.houses.flatMap((h) => (h.guarded ? [[h.id, []] as [string, Vec2[]]] : [])));
/** Les deux bouts de l'allée, et la porte entre eux. Tirés du graphe des trottoirs, une fois par maison. */
function beatOf(map: MapDef, tower: TowerDef): Vec2[] {
  const known = guarded.get(tower.id)!;
  if (known.length) return known;
  const { nodes, links } = map.walk, near = nodes.reduce((best, p, i) => (distance(p, tower.door) < distance(nodes[best], tower.door) ? i : best), 0);
  const cost = new Map<number, number>([[near, 0]]), open = [near];
  while (open.length) {
    open.sort((a, b) => cost.get(b)! - cost.get(a)!);
    const i = open.pop()!;
    for (const { to } of links[i]) {
      const c = cost.get(i)! + distance(nodes[i], nodes[to]);
      if (c > REACH.walk || c >= (cost.get(to) ?? Infinity)) continue;
      cost.set(to, c);
      open.push(to);
    }
  }
  const all = [...cost.keys()].map((i) => nodes[i]), far = (from: Vec2) => all.reduce((a, b) => (distance(b, from) > distance(a, from) ? b : a));
  const a = far(nodes[near]), b = far(a);
  known.push({ ...a }, { ...nodes[near] }, { ...b }, { ...nodes[near] });
  return known;
}

const onDuty = (now: number): boolean => { const { hour } = clockOf(now); return hour >= HOURS[0] || hour < HOURS[1]; };
const readIds = (v: unknown): EntityId[] => (typeof v === 'string' && v ? v.split(',').map(Number) : []);

export function stepWatch(ctx: SimContext, mission: MissionState): void {
  const { state, map } = ctx, { memo } = mission, { time } = state;
  if (!guarded.size) return;
  const shots = memo.vigiles !== undefined ? ctx.events.some((e) => e.type === 'shot' && e.faction === 'equipe' && watchers(ctx, mission).some((g) => distance(g.pos, e.from) <= NOTICE.shot)) : false;
  if (shots) rouse(ctx, mission);
  if (time.tick % PERIOD) return;
  const me = playerUnit(state);
  if (!me) return;
  const inside = state.homes.sheet && isUpstairs(me.pos) ? towerById(map, state.homes.sheet.towerId) : null, at = inside?.door ?? me.pos;
  stepRound(ctx, mission, at);
  const guards = watchers(ctx, mission);
  if (!guards.length) return;
  if (Number(memo.vigiles_feu ?? 0) <= time.now && noticed(ctx, mission, guards)) rouse(ctx, mission);
  const angry = Number(memo.vigiles_feu ?? 0) > time.now;
  for (const g of guards) {
    if (g.ai?.role !== 'cible' || g.vehicleId !== null) continue;
    const home = towerById(map, String(memo.vigiles_de ?? ''))?.door ?? g.ai.home, foes = mission.units.filter((o) => o.faction === 'equipe' && isActive(o) && isUpstairs(o.pos) === isUpstairs(g.pos));
    if (angry && foes.length) {
      fight(ctx, mission, g, isUpstairs(g.pos) ? null : home, NOTICE.chase);
      if (foes.some((o) => distance(o.pos, g.pos) <= NOTICE.chase && lineOfSight(state, map, g.pos, o.pos))) memo.vigiles_feu = Math.max(Number(memo.vigiles_feu), time.now + CALM);
    } else {
      g.ai.mode = 'calme';
      // Il est entré : ils l'attendent devant la porte.
      if (isUpstairs(g.pos)) stay(ctx, g); else if (angry) walkTo(ctx, g, home, true); else walk(ctx, mission, g, guards.filter((o) => !isUpstairs(o.pos)));
    }
  }
}

/** Tous ceux qui sont debout, dehors et dedans. */
function watchers({ state }: SimContext, { memo }: MissionState): Unit[] {
  return [...readIds(memo.vigiles), ...readIds(String(memo.vigile_dedans ?? ''))].map((id) => unitById(state, id)).filter((u): u is Unit => u !== null && isActive(u));
}
/** Ils se mettent en colère, et appellent la police une fois. */
function rouse(ctx: SimContext, mission: MissionState): void {
  const { memo } = mission, { now } = ctx.state.time, fresh = Number(memo.vigiles_feu ?? 0) <= now;
  memo.vigiles_feu = now + CALM;
  const active = ctx.state.homes.active, home = homeById(ctx.map, active?.homeId ?? null);
  if (!fresh || !home?.towerId || !guarded.has(home.towerId) || active!.policeAt !== null) return;
  active!.policeAt = callPatrol(ctx, mission, callSpot(home), policeDelay(home), callHeat(ctx, callSpot(home), HOMES.heat.seen), 'cambriolage');
}
function noticed({ state, map }: SimContext, mission: MissionState, guards: readonly Unit[]): boolean {
  const { active } = state.homes, me = playerUnit(state), home = homeById(map, active?.homeId ?? null);
  if (guards.some((g) => g.hp < g.stats.maxHp && g.memo.touche !== g.hp && ((g.memo.touche = g.hp), true))) return true;
  const sees = (g: Unit, o: Unit, reach: number) => isUpstairs(g.pos) === isUpstairs(o.pos) && distance(g.pos, o.pos) <= reach && lineOfSight(state, map, g.pos, o.pos);
  const team = mission.units.filter((u) => u.faction === 'equipe' && isActive(u) && u.vehicleId === null);
  // Il force la porte ou la fenêtre, ou il est déjà dedans sans y être invité.
  if (active && home?.towerId && guarded.has(home.towerId) && !isInvited(state, home.id)) {
    const breaking = active.enteredBy === null && (active.lock !== null || active.task?.kind === 'entree'), thief = active.enteredBy !== null && active.enteredBy !== 'cle';
    if (breaking && me && guards.some((g) => sees(g, me, NOTICE.door))) return true;
    if (thief && team.some((o) => inShell(map, home, o.pos) && guards.some((g) => sees(g, o, NOTICE.door)))) return true;
    if (active.alarm === 'sonne') return true;
  }
  return !!me && state.player.intent.aiming && me.weapon.id !== 'poings' && guards.some((g) => sees(g, me, NOTICE.gun));
}

/** Un ordre seulement s'il change quelque chose : un trajet par étape, jamais par regard. Faux s'il n'y a pas de chemin. */
export function walkTo(ctx: SimContext, u: Unit, to: Vec2, run = false): boolean {
  if (distance(u.pos, to) <= THERE) { stay(ctx, u); return true; }
  if (u.order?.type === 'aller' && distance(u.order.to, to) < 0.5) return true;
  post(ctx, u, to, run, THERE);
  return u.order?.type === 'aller';
}
function walk(ctx: SimContext, mission: MissionState, g: Unit, pair: readonly Unit[]): void {
  const { memo } = mission, { now } = ctx.state.time, tower = towerById(ctx.map, String(memo.vigiles_de)), [first] = pair;
  if (!tower) return;
  const beat = beatOf(ctx.map, tower), step = Number(memo.vigiles_pas ?? 0) % beat.length, to = beat[step];
  if (g !== first) {
    // Un pas à côté du premier : vers la même étape quand il marche, près de lui quand il s'arrête.
    const from = beat[(step + beat.length - 1) % beat.length], dx = to.x - from.x, dz = to.z - from.z, len = Math.hypot(dx, dz) || 1, aim = first.order?.type === 'aller' ? to : first.pos;
    walkTo(ctx, g, { x: aim.x - (dz / len) * ASIDE, z: aim.z + (dx / len) * ASIDE });
    return;
  }
  if (now < Number(memo.vigiles_pause ?? 0)) return;
  // Il attend l'autre avant de repartir.
  if (g.order?.type !== 'aller' && pair.some((o) => distance(o.pos, g.pos) > TOGETHER)) return;
  const there = distance(g.pos, to) <= THERE;
  if (!there && walkTo(ctx, g, to)) return;
  memo.vigiles_pas = (step + 1) % beat.length;
  // Ils s'arrêtent aux deux bouts, pas en passant devant la porte.
  memo.vigiles_pause = now + (there && step % 2 === 0 ? PAUSE : 0);
}

/** Fait venir la ronde de la maison gardée la plus proche, hors de vue, et la retire de même. */
function stepRound(ctx: SimContext, mission: MissionState, at: Vec2): void {
  const { state, map } = ctx, { memo } = mission, { now } = state.time, ids = readIds(memo.vigiles), men = ids.map((id) => unitById(state, id)).filter((u): u is Unit => u !== null && isActive(u));
  let own = towerById(map, String(memo.vigiles_de ?? ''));
  if (own && men.length < ids.length) {
    memo[`vigiles_tombes_${own.id}`] = Number(memo[`vigiles_tombes_${own.id}`] ?? 0) + ids.length - men.length;
    memo.vigiles = men.map((u) => u.id).join(',');
  }
  let next: TowerDef | null = null, gap = REACH.near;
  if (onDuty(now)) for (const id of guarded.keys()) { const t = towerById(map, id), d = t ? distance(t.door, at) : Infinity; if (d < gap) { next = t; gap = d; } }
  if (men.length) {
    if (Number(memo.vigiles_feu ?? 0) > now || (next && next === own)) return;
    // Il a changé de maison, l'heure est passée, ou il est loin : ils s'effacent dès qu'on ne les voit plus.
    if ((next || !onDuty(now) || distance(own?.door ?? at, at) > REACH.far) && men.every((u) => isHidden(ctx, mission, u.pos))) {
      removeUnits(mission, new Set(men.map((u) => u.id)));
      delete memo.vigiles; delete memo.vigiles_de;
    }
    return;
  }
  delete memo.vigiles; delete memo.vigiles_de;
  own = next;
  const left = own ? PAIR - Number(memo[`vigiles_tombes_${own.id}`] ?? 0) : 0;
  if (!own || left <= 0 || roomFor(ctx, mission, left) < left) return;
  const beat = beatOf(map, own), from = [0, 2].find((i) => isHidden(ctx, mission, beat[i]));
  if (from === undefined) return;
  const come = Array.from({ length: left }, () => vigile(ctx, mission, beat[from], own!.door, own!.door));
  Object.assign(memo, { vigiles: come.map((u) => u.id).join(','), vigiles_de: own.id, vigiles_pas: from + 1, vigiles_pause: 0 });
}
function vigile(ctx: SimContext, mission: MissionState, at: Vec2, home: Vec2, look: Vec2): Unit { return placeGuard(ctx, mission, 'garde_prive', at, home, look); }
/** Un garde hors gang, conduit d'ici ou de `coups.ts`, à sa place exacte, même dans une nappe. */
export function placeGuard(ctx: SimContext, mission: MissionState, enemy: EnemyId, at: Vec2, home: Vec2, look: Vec2): Unit {
  const u = spawnEnemy(ctx, mission, enemy, 'cible', at, home, look, nearestStreet(ctx.map, home));
  // `spawnEnemy` ne pose que dans la rue : dans la maison, on lui rend sa place, comme aux habitants.
  if (isUpstairs(at)) {
    u.pos = { ...at };
    u.prevPos = { ...at };
    u.heading = Math.atan2(look.x - at.x, look.z - at.z);
    for (const e of ctx.events) if (e.type === 'unit_spawned' && e.unitId === u.id) e.pos = { ...at };
  }
  if (enemy === 'garde_prive') u.name = 'Vigile';
  u.gang = null;
  // Ni la garnison d'une rue, ni ses renforts : même note qu'un visiteur.
  u.memo.visite = 'vigile';
  if (u.ai) u.ai.mode = 'calme';
  return u;
}

/** Le personnage sort : la maison se referme sur son vigile. En colère, il le suit dehors (`takeFloor`) ; sinon il reprend sa garde, en données. */
export function releaseInside(ctx: SimContext): void {
  const { mission, time } = ctx.state, id = mission?.memo.vigile_dedans;
  if (!mission || typeof id !== 'number' || Number(mission.memo.vigiles_feu ?? 0) > time.now) return;
  const u = unitById(ctx.state, id);
  if (!u || !isActive(u) || !isUpstairs(u.pos)) return;
  const home = [...guarded.keys()].find((k) => mission.memo[`vigile_vu_${k}`] === true && ctx.state.homes.sheet?.towerId === k);
  removeUnits(mission, new Set([id]));
  delete mission.memo.vigile_dedans;
  if (home) delete mission.memo[`vigile_vu_${home}`];
}

/** La maison gardée vient de s'ouvrir : son vigile est dans la plus grande pièce. Il ne bouge que s'il voit un intrus, ou si l'alarme sonne. */
export function postInside(ctx: SimContext, home: HomeDef): void {
  const { state } = ctx, { mission } = state;
  if (!mission || !home.towerId || !guarded.has(home.towerId) || mission.memo[`vigile_vu_${home.towerId}`] === true || roomFor(ctx, mission, 1) < 1) return;
  const room = layoutOf(home).rooms.reduce((a, b) => (b.rect.w * b.rect.d > a.rect.w * a.rect.d ? b : a)), at = fromHome(CITY, home, rectCenter(room.rect));
  const spot = freeSpot(state, CITY, at, at, (p) => inShell(CITY, home, p)), u = vigile(ctx, mission, spot, spot, callSpot(home));
  if (!inShell(CITY, home, u.pos)) { removeUnits(mission, new Set([u.id])); return; }
  mission.memo.vigile_dedans = u.id;
  mission.memo[`vigile_vu_${home.towerId}`] = true;
}
