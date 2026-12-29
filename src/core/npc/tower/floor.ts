/**
 * Ceux que l'on croise dans un immeuble. À l'heure où un habitant part ou rentre, on le voit traverser le hall ou le palier ; entre-temps, d'autres descendent
 * chercher leur courrier, s'assoient dans le hall ou s'attardent devant leur porte. Un logement fermé a aussi ses gens (`shutFolk`), sans rien au recensement.
 *
 * Chacun suit une liste d'étapes (`memo.trajet`, dans l'ordre, la dernière le fait sortir de l'étage). Inquiet ou alerté, il obéit à `mind.ts` et `react.ts` ;
 * redevenu calme, il reprend sa route.
 */
import { HOMES } from '../../../data';
import { clockOf } from '../../city';
import { distance, isActive, isUpstairs, nearestStreet } from '../../query';
import type { GameEvent, Mind, Resident, SimContext, TowerDef, Unit, Vec2 } from '../../types';
import { floorOf, holdDoor, homeById, roomFor, sheetOf } from '../../world';
import { freeSpot } from '../../world/geometry';
import { tripTime } from '../../world/home/trips';
import { bring, createMind, getPoint, go, hold, num, sees, setPoint, type Scene } from '../common';
import { bodies } from '../people/scene';
import { face } from '../react';
import { isAsleep, isAtHome } from '../residents';
import { absent, closeVenue, folkOfVenue, stepVenue } from '../venue';
import { doorForced, guardForgets, guardLook, isGuard, postGuard, stepGuard } from './guard';
import { flatsAt, folkOf } from './names';
import { reachDoor } from './doorstep';
import { comeTo, departBy, dropTravellers, homeFloor, landed, onward, travellerOf, travellers, wayOf } from './trips';
import { forgetNeighbours, hearThroughWalls, stepCalls, stepNeighbours } from './neighbours';

type Open = NonNullable<ReturnType<typeof sheetOf>>;
type Stop = 'ascenseur' | 'escalier' | 'porte' | 'logement' | 'boite' | 'banc' | 'palier';

// Réglages techniques : ils ne changent rien à l'équilibre, seulement à ce que l'on croise.
/** Pas entre deux passages : marcher, puis ce qui se décide une fois par seconde. */
const STEP = 5, SECOND = 20;
/** Gens croisés en même temps, gardien à part : hall, palier. */
const CROWDED = { hall: 4, palier: 2 };
/** Secondes entre deux sorties de palier ou de courrier, le jour et la nuit. */
const TOURS = { day: [25, 70], night: [150, 320] } as const;
const DAY = { from: 7, to: 22 };
/** Il est vu un peu avant l'heure où sa journée le dit dehors, et un peu après son retour : le temps de l'ascenseur. */
const LEAD = 14;
/** Il rentre : le temps de pousser la porte de la rue, en secondes. Puis il monte. */
const STREET_DOOR = 2;
/** Attente à chaque étape, en secondes. */
const PAUSE: Partial<Record<Stop, readonly [number, number]>> = { boite: [4, 9], banc: [18, 45], palier: [3, 12] };
/** Il remonte après ce temps, en secondes. */
const ERRAND = [30, 80] as const;
/** Arrivé à une étape, et celles qui le font sortir. */
const NEAR = 1.3;
const LAST: ReadonlySet<Stop> = new Set<Stop>(['ascenseur', 'escalier', 'porte', 'logement']);
/** Bloqué : il essaie encore, puis renonce. Personne ne reste planté là. */
const TRIES = 4, LONGEST = 150;
/** Dans la rue : portes des immeubles suivies à cette distance, et d'où vient celui qui rentre. */
const STREET = 45, COMES = 13;
/** Un employé qui s'est enfui ne revient pas tout de suite, en secondes. */
const SHAKEN = 180;

const tours = (s: Scene): readonly [number, number] => (isDay(s) ? TOURS.day : TOURS.night);
const pick = <T>(s: Scene, list: readonly T[]): T => s.ctx.rng.pick(list as T[]);
const isDay = (s: Scene): boolean => { const { hour } = clockOf(s.now); return hour >= DAY.from && hour < DAY.to; };

// ---------------------------------------------------------------------------
// Sortir de l'étage
// ---------------------------------------------------------------------------

/**
 * L'étage se ferme, ou ceux-ci n'ont plus à y être : chacun retourne à sa vie en données. Pour `world`, qui donne ceux qui ne suivent pas le personnage.
 * Un appel commencé va à son terme, et celui qui a compris peut encore téléphoner : voir `gone` dans `mind.ts`.
 */
export function leaveFloor(ctx: SimContext, units: readonly Unit[]): void {
  const { minds } = ctx.state.npc;
  for (const u of units) {
    if (u.life !== 'actif') continue;
    const mind = minds[u.id];
    if (mind) { setPoint(mind.memo, 'ici', u.pos); if (isGuard(mind)) guardForgets(ctx, mind); if (mind.residentId && folkOfVenue(mind) !== null && mind.mode === 'alerte') absent(ctx, mind.residentId, SHAKEN); }
    u.life = 'parti';
    u.path = [];
    u.order = null;
    ctx.emit({ type: 'unit_left', unitId: u.id, faction: u.faction, pos: { ...u.pos } });
  }
}
/** Par où l'on quitte l'étage ouvert : l'escalier, l'ascenseur, la porte de la rue. */
export function waysOut(s: Scene): Vec2[] {
  const open = sheetOf(s.ctx.state, s.ctx.map);
  // Un lieu n'a ni escalier ni ascenseur, sauf l'hôtel : seulement ses portes.
  if (open?.plan.venue) return [...(open.plan.exit ? [open.plan.exit.at] : []), ...(open.plan.back ? [open.plan.back.at] : []), ...(open.tower.floors ? [open.plan.stairs.at] : [])];
  return open ? [open.plan.stairs.at, open.plan.lift.at, ...(open.plan.exit ? [open.plan.exit.at] : [])] : [];
}

// ---------------------------------------------------------------------------
// Entrer en scène
// ---------------------------------------------------------------------------

/** Là, éveillé, sans corps nulle part, et pas dans le logement où l'on est en train d'entrer. */
function idle(s: Scene, open: Open, out: ReadonlyMap<string, unknown>): Resident[] {
  return neighboursOf(s, open, out).filter((r) => isAtHome(r, s.now) && !isAsleep(r, s.now) && s.npc.memo[`im_monte_${r.id}`] === undefined);
}
function neighboursOf(s: Scene, { tower, sheet }: Open, out: ReadonlyMap<string, unknown>): Resident[] {
  const { state, map } = s.ctx, busy = state.homes.active?.enteredBy ? state.homes.active.homeId : null, here = new Set(Object.values(s.npc.minds).map((m) => m.residentId));
  return flatsAt(tower, sheet.floor || null).filter((id) => id !== busy).flatMap((id) => folkOf(state, map, tower, id)).filter((r) => !out.has(r.id) && !here.has(r.id));
}
const crowd = (s: Scene): number => travellers(s.ctx.state).length + Object.values(s.npc.minds).filter((m) => m.memo.trajet !== undefined && s.byId.has(m.unitId)).length;

function spotOf({ plan }: Open, stop: Stop, homeId: string): Vec2 | null {
  switch (stop) {
    case 'ascenseur': return plan.lift.at;
    case 'escalier': return plan.stairs.at;
    case 'porte': return plan.exit?.at ?? null;
    case 'boite': return plan.hall?.boxes ?? null;
    case 'logement': case 'palier': return plan.flats.find((f) => f.id === homeId)?.home.doorOutside ?? null;
    default: return null;
  }
}
/** Une place d'attente dans le hall : à côté du banc, contre le mur du fond. */
function seatOf(s: Scene, { plan }: Open): Vec2 | null {
  const at = plan.hall?.boxes;
  if (!at) return null;
  const to = plan.lift.at, gap = distance(at, to) || 1, k = 1.8 / gap;
  return freeSpot(s.ctx.state, s.ctx.map, { ...at, x: at.x - (to.x - at.x) * k, z: at.z - (to.z - at.z) * k }, at);
}

function enter(s: Scene, open: Open, r: Resident, pos: Vec2, route: Stop[]): Unit | null {
  if (roomFor(s.ctx, s.mission, 1, false) < 1) return null;
  const u = bring(s, 'habitant', pos, open.plan.lift.at, nearestStreet(s.ctx.map, open.tower.door));
  start(s, u, r, route);
  if (route.includes('banc')) setPoint(s.npc.minds[u.id].memo, 'banc', seatOf(s, open));
  return u;
}
function start(s: Scene, u: Unit, r: Resident, route: Stop[]): void {
  u.name = r.name;
  u.model = r.model;
  const mind = createMind(s, u, r.temper, r.id, false);
  Object.assign(mind.memo, { trajet: route.join(), chez: r.homeId, entreA: s.now });
}

/** L'étage vient de s'ouvrir : quelques personnes y étaient déjà. */
function populate(s: Scene, open: Open): void {
  const { sheet: { floor } } = open, { rng } = s.ctx, day = isDay(s);
  if (!floor) postGuard(s, open);
  const free = rng.shuffle(idle(s, open, bodies(s.ctx.state)));
  const wanted = floor ? Number(rng.chance(day ? 0.45 : 0.08)) : day ? rng.int(1, 3) : Number(rng.chance(0.35));
  for (const r of free.slice(0, wanted)) {
    const route: Stop[] = floor ? ['palier', pick(s, ['logement', wayOf(r)])] : pick(s, [['boite', wayOf(r)], ['banc', wayOf(r)], ['banc', 'boite', wayOf(r)]]);
    const at = route[0] === 'banc' ? seatOf(s, open) : spotOf(open, route[0], r.homeId);
    if (at) enter(s, open, r, at, route);
  }
  s.npc.memo.im_tourA = s.now + rng.range(...tours(s));
}

/** Passe d'un côté à l'autre de sa porte à cet instant, à une seconde près. `sort` : il s'en va. */
function crossing(r: Resident, at: number): 'sort' | 'rentre' | null {
  const before = isAtHome(r, at - 1), after = isAtHome(r, at);
  return before === after ? null : after ? 'rentre' : 'sort';
}

/** Celui dont on fouille l'appartement rentre chez lui. */
export function callHome(s: Scene, r: Resident): boolean {
  const open = sheetOf(s.ctx.state, s.ctx.map);
  return !!open?.sheet.floor && roomFor(s.ctx, s.mission, 1, false) >= 1 && comeTo(s, open, r, null);
}
const NOBODY: ReadonlyMap<string, unknown> = new Map();
/** Une fois par seconde : ceux que l'heure fait passer, ceux qui remontent, puis une petite sortie de temps en temps. */
function arrivals(s: Scene, open: Open): void {
  const { npc, now, ctx } = s, { plan, tower, sheet: { floor } } = open, out = bodies(ctx.state), max = floor ? CROWDED.palier : CROWDED.hall;
  const free = () => roomFor(ctx, s.mission, 1, false) >= 1;
  for (const r of neighboursOf(s, open, NOBODY)) {
    const key = `im_monte_${r.id}`;
    // Encore un passant devant la porte de la rue à l'heure où il rentre : il montera dès qu'il sera entré.
    if (floor && crossing(r, now) === 'rentre') npc.memo[key] ??= now + STREET_DOOR;
    if (out.has(r.id)) continue;
    if (now >= num(npc.memo, key, Infinity)) {
      delete npc.memo[key];
      if (floor && isAtHome(r, now) && free()) comeTo(s, open, r, null);
      continue;
    }
    if (crowd(s) >= max) continue;
    if (floor) {
      if (crossing(r, now + LEAD) === 'sort') enter(s, open, r, spotOf(open, 'palier', r.homeId)!, [wayOf(r)]);
      continue;
    }
    if (crossing(r, now + tripTime(homeFloor(r.homeId), 0, wayOf(r))) === 'sort') { if (free()) comeTo(s, open, r, homeFloor(r.homeId)); } else if (plan.exit && crossing(r, now) === 'rentre') {
      holdDoor(ctx, tower.id);
      enter(s, open, r, plan.exit.at, ctx.rng.chance(0.4) ? ['boite', wayOf(r)] : [wayOf(r)]);
    }
  }
  if (now < num(npc.memo, 'im_tourA')) return;
  npc.memo.im_tourA = now + ctx.rng.range(...tours(s));
  const list = crowd(s) >= max ? [] : idle(s, open, bodies(ctx.state));
  if (!list.length) return;
  const r = pick(s, list);
  if (floor) enter(s, open, r, spotOf(open, 'palier', r.homeId)!, pick(s, [['palier', 'logement'], [wayOf(r)], ['palier', wayOf(r)]]));
  else if (free()) comeTo(s, open, r, homeFloor(r.homeId));
}
/** La cabine s'ouvre, ou il sort de l'escalier : il reprend sa route à pied. */
function welcome(s: Scene, open: Open): void {
  const { ctx, npc } = s;
  for (const u of landed(s, open)) {
    const id = travellerOf(u)!, r = folkOf(ctx.state, ctx.map, open.tower, id.split(':')[0]).find((o) => o.id === id);
    delete u.memo.habitant;
    if (!r || Object.values(npc.minds).some((m) => m.residentId === id)) { s.mission.units = s.mission.units.filter((o) => o !== u); continue; }
    // Dans le hall : il s'en va, ou il vient seulement chercher son courrier.
    start(s, u, r, open.sheet.floor ? ['logement'] : !isAtHome(r, s.now + LEAD) ? ['porte'] : pick(s, [['boite', wayOf(r)], ['boite', 'banc', wayOf(r)]]));
    if (!open.sheet.floor) setPoint(npc.minds[u.id].memo, 'banc', seatOf(s, open));
  }
}

// ---------------------------------------------------------------------------
// Marcher
// ---------------------------------------------------------------------------

function walk(s: Scene, open: Open | null, mind: Mind, u: Unit): void {
  const { memo } = mind, { ctx, now } = s, [stop, ...rest] = String(memo.trajet).split(',') as Stop[];
  if (mind.mode !== 'calme') { delete memo.poseA; return; }
  // On le salue : il s'arrête le temps de répondre.
  if (memo.salueA !== undefined) return;
  const end = () => {
    if (stop === 'porte') holdDoor(ctx, open ? open.tower.id : String(memo.immeuble));
    const r = open ? folkOf(ctx.state, ctx.map, open.tower, String(memo.chez)).find((o) => o.id === mind.residentId) : null;
    if (open && r && (stop === 'ascenseur' || stop === 'escalier')) {
      // Descendu chercher son courrier, et non parti pour la journée : il va remonter.
      if (open.sheet.floor && isAtHome(r, now + LEAD)) s.npc.memo[`im_monte_${r.id}`] = now + ctx.rng.range(...ERRAND);
      if (departBy(s, open, u, r, stop)) return;
    }
    // Quelqu'un est chez lui.
    if (stop === 'logement' && s.home && s.def?.id === memo.chez) {
      for (const key of ['trajet', 'essais', 'poseA', 'entreA']) delete memo[key];
      reachDoor(s, mind, u);
      return;
    }
    if (stop === 'logement') ctx.emit({ type: 'noise_made', pos: { ...u.pos }, radius: HOMES.entry.cle.noise * 4, unitId: u.id, cause: 'porte' });
    leaveFloor(ctx, [u]);
  };
  const at = !open ? getPoint(memo, 'rue') : stop === 'banc' ? getPoint(memo, 'banc') : spotOf(open, stop, String(memo.chez));
  if (!at || now - num(memo, 'entreA', now) > LONGEST) { end(); return; }
  if (distance(u.pos, at) > NEAR && memo.poseA === undefined) {
    if (u.path.length) return;
    memo.essais = num(memo, 'essais') + 1;
    if (!go(s, u, at, false) && num(memo, 'essais') > TRIES) end();
    else if (num(memo, 'essais') > TRIES * 3) end();
    return;
  }
  if (LAST.has(stop)) { end(); return; }
  if (memo.poseA === undefined) { memo.poseA = now + ctx.rng.range(...PAUSE[stop]!); hold(s, u); }
  if (now < num(memo, 'poseA')) return;
  delete memo.poseA;
  delete memo.essais;
  memo.trajet = rest.join();
}

// ---------------------------------------------------------------------------
// La rue, devant la porte
// ---------------------------------------------------------------------------

/**
 * Le joueur attend dehors : celui qui rentre ou sort ouvre la porte, et la tient derrière lui. Ceux du recensement marchent déjà dans la foule ; les autres
 * viennent du coin de la rue, quand ils peuvent y apparaître sans être vus.
 */
function street(s: Scene): void {
  const { ctx, now, player } = s, { state, map } = ctx;
  if (!player || isUpstairs(player.pos)) return;
  for (const tower of map.towers) {
    if (tower.venue || distance(tower.door, player.pos) > STREET) continue;
    for (const id of flatsAt(tower, null)) {
      for (const r of folkOf(state, map, tower, id)) {
        if (!homeById(map, id) && crossing(r, now + COMES / 2) === 'rentre') comeByStreet(s, tower, r);
        if (Object.values(s.npc.minds).some((m) => m.residentId === r.id)) continue;
        if (crossing(r, now) !== null) holdDoor(ctx, tower.id);
      }
    }
  }
}
function comeByStreet(s: Scene, tower: TowerDef, r: Resident): void {
  const { ctx } = s, { state, map } = ctx;
  if (roomFor(ctx, s.mission, 1, false) < 1) return;
  const angles = [0.5, 1, 1.5, 2, 0, 2.5].map((k) => tower.angle + k * Math.PI);
  for (const a of angles) {
    const at = freeSpot(state, map, { x: tower.door.x + Math.sin(a) * COMES, z: tower.door.z + Math.cos(a) * COMES }, tower.door);
    if (distance(at, tower.door) > COMES * 1.5 || s.team.some((o) => sees(s, o.pos, at))) continue;
    const u = bring(s, 'habitant', at, tower.door, nearestStreet(map, tower.door));
    start(s, u, r, ['porte']);
    const { memo } = s.npc.minds[u.id];
    memo.immeuble = tower.id;
    setPoint(memo, 'rue', tower.door);
    return;
  }
}

// ---------------------------------------------------------------------------
// Un pas
// ---------------------------------------------------------------------------

/** Après les têtes. `events` : le pas précédent. */
export function stepTower(s: Scene, events: readonly GameEvent[]): void {
  const { ctx, npc } = s, { state, map } = ctx, { tick } = state.time;
  if (!map.towers.length) return;
  for (const e of events) if (e.type === 'tower_door' && e.change === 'forcee') doorForced(ctx, map, e.towerId);
  const open = sheetOf(state, map), key = open ? `${open.tower.id}/${open.sheet.floor}` : null;
  if (tick % SECOND === 3) stepCalls(ctx);
  if (stepVenue(s)) {
    if (npc.memo.im_etage !== undefined) forgetTower(ctx);
    if (tick % SECOND === 3) sweep(s);
    return;
  }
  if (!open || !key) {
    if (npc.memo.im_etage !== undefined) closeTower(ctx);
    if (tick % SECOND === 3) street(s);
    if (tick % STEP === 0) for (const [mind, u] of walkers(s)) if (!isUpstairs(u.pos)) walk(s, null, mind, u);
    return;
  }
  if (npc.memo.im_etage !== key) {
    const before = String(npc.memo.im_etage ?? '');
    if (before && !before.startsWith(`${open.tower.id}/`)) closeTower(ctx);
    npc.memo.im_etage = key;
    for (const k in npc.memo) if (k.startsWith('im_monte_')) delete npc.memo[k];
    populate(s, open);
    return;
  }
  hearThroughWalls(s, open, events);
  if (tick % STEP === 0) {
    welcome(s, open);
    if (!open.sheet.floor) stepGuard(s, open, STEP * ctx.dt);
    for (const [mind, u] of walkers(s)) walk(s, floorOf(u.pos) === null ? null : open, mind, u);
  }
  if (!open.sheet.floor) for (const mind of Object.values(npc.minds)) {
    const u = isGuard(mind) ? s.byId.get(mind.unitId) : undefined, to = u && isActive(u) ? guardLook(s, open, mind, u) : null;
    if (u && to) face(s, u, to);
  }
  if (tick % SECOND !== 3) return;
  onward(s, open);
  arrivals(s, open);
  stepNeighbours(s, open, SECOND * ctx.dt);
  sweep(s);
}
const walkers = (s: Scene): [Mind, Unit][] => Object.values(s.npc.minds).flatMap((m): [Mind, Unit][] => { const u = m.memo.trajet !== undefined ? s.byId.get(m.unitId) : undefined; return u && isActive(u) ? [[m, u]] : []; });
/** Partis de l'étage : leur unité ne sert plus à rien, et un long séjour en laisserait des dizaines. */
function sweep(s: Scene): void {
  const { units } = s.mission, gone = units.filter((u) => u.life === 'parti' && u.faction === 'civil' && isUpstairs(u.pos) && !s.npc.minds[u.id]);
  if (gone.length) s.mission.units = units.filter((u) => !gone.includes(u));
}
/** L'immeuble se ferme derrière lui. Un voisin au téléphone finit son appel. */
export function closeTower(ctx: SimContext): void {
  closeVenue(ctx);
  dropTravellers(ctx);
  if (ctx.state.npc.memo.im_etage === undefined) { if (ctx.state.time.tick % SECOND === 3) stepCalls(ctx); return; }
  forgetTower(ctx);
}
function forgetTower(ctx: SimContext): void {
  const { memo } = ctx.state.npc;
  for (const key in memo) if (key === 'im_etage' || key === 'im_tourA' || key.startsWith('im_monte_')) delete memo[key];
  forgetNeighbours(ctx);
}
