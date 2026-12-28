/**
 * Les hommes qui suivent le personnage. Propriétaire : dev-ia. Seul fichier à écrire dans `mission.sortie.squad`.
 * N'agit que par `giveOrder`, et seulement sur l'équipe hors personnage. Un ordre précis donné en pause passe avant, jusqu'à
 * sa fin ou jusqu'au prochain ordre rapide.
 *
 * Notes d'un homme (`Unit.memo`) : `suite` = signature du dernier ordre venu d'ici, `suiteA` = pas de nouvel essai avant,
 * `abriA` = prochain changement d'abri, `ecartA` = prochain pas de côté,
 * `surX`, `surZ`, `surA` = où il était et depuis quand, `degageA`, `butX`, `butZ` = fin et but du détour,
 * `secoursA`, `pour` = occupé à secourir jusque-là, et qui,
 * `sorti` = blessé qu'il sort d'une voiture, à poser ensuite.
 */
import { COMBAT, TRAFFIC, WEAPONS } from '../../data';
import { estimateHit, giveOrder } from '../combat';
import { areHostile, cellCenter, distance, headingTo, inRect, isActive, isUpstairs, toCell, unitById, vehicleById } from '../query';
import {
  PLAYER_ID, TICK_DT,
  type Cell, type EntityId, type GameState, type MissionState, type Order, type RejectReason, type SimContext, type SquadCommand, type SquadOrder, type Unit,
  type Vec2, type Vehicle,
} from '../types';
import { bodyDistance, pullOut, reachGap } from '../traffic';
import { coverAgainst, endArrival, findCover, floorOf, isGuest, isWalkable, lineOfSight, sheetOf, startTrip } from '../world';
import { surrendered } from './arrest';
import { beside } from './common';

// Réglages de structure, sans clé dans `src/data`.
/** Deux pensées par seconde et par homme. */
const THINK = Math.round(0.5 / TICK_DT);
/** Mètres : trop loin de lui, trop près, anneaux de places autour de lui, écart entre deux hommes. */
const LOOSE = 4.5, CLOSE = 1.1, RINGS = [2.2, 3.2], APART = 1.3;
/** Places essayées sur chaque anneau. */
const TURNS = 12;
/** Au-delà, ils courent. En plein combat, ils tiennent leur place jusqu'à `FIGHT`. */
const HURRY = 5.5, FIGHT = 11;
/** Une voiture arrêtée plus loin que ça : ils viennent d'abord à pied. */
const BOARD = 25;
/** Sa ligne de tir : longueur et demi-largeur. Son passage : ce qu'il a devant lui en marchant. */
const LINE = 20, LINE_SIDE = 0.95, PATH = 3, PATH_SIDE = 0.8;
/** Abri cherché à cette distance, parmi les premiers de la liste, et pas changé avant ce délai. */
const SHELTER = 7, SHELTERS = 16, SETTLE = 2.5;
/** Après un chemin impossible. */
const RETRY = 1.5;
/** Secondes sans avancer sur son chemin avant un détour, durée laissée au détour, rayon en cases, pas trop court pour compter. */
const STUCK = 1.5, DETOUR = 6, AROUND = 9, STILL = 0.3;
/** Ordre `tenir` : écart toléré autour du point. `attaquer` : rayon de la zone, et temps au plus pour y arriver. */
const HOLD = 3.5, ZONE = 12, ZONE_TIME = 40;
/** Convoi : distance où l'on prend une autre voiture de l'équipe, à combien elle peut être, écart gardé, nouveau cap. */
const LEFT = 35, SPARE = 30, TRAIL = 9, NEW_COURSE = 6;

/**
 * Ceux qui le suivent : ni lui, ni une équipe partie en mission à distance qui se joue ici. Téléphone : ni un homme encore en route
 * (`memo.venue`), que `phone/trips.ts` conduit jusqu'à lui.
 */
export function followers(m: MissionState): Unit[] {
  return m.units.filter((u) => u.faction === 'equipe' && u.manId !== PLAYER_ID && isActive(u) && !isGuest(u) && u.memo.venue === undefined);
}
const leader = (m: MissionState): Unit | null => m.units.find((u) => u.manId === PLAYER_ID) ?? null;

/** Ce que tous les hommes partagent pendant ce pas. */
interface Team {
  ctx: SimContext; m: MissionState; boss: Unit; men: Unit[];
  squad: SquadOrder | null;
  /** Direction de son arme ; de sa marche, null à l'arrêt ; son avance sur une demi-seconde. */
  aim: number; way: number | null; lead: Vec2;
  /** Il tire ou tient quelqu'un en joue. */
  shooting: boolean;
  /** On lui tire dessus, ou il tire. */
  engaged: boolean;
  /** Ennemis déjà au combat et en vue de l'équipe. */
  foes: Unit[];
  /** Il tient la zone d'une rue. Ses hommes se mettent à couvert sans attendre le premier tir, tournés vers ces arrivées. */
  gates: Vec2[] | null;
}
function teamOf(ctx: SimContext, m: MissionState, boss: Unit): Team {
  const { intent, velocity } = ctx.state.player;
  const pace = Math.hypot(velocity.x, velocity.z);
  const zone = m.kind === 'prise' || m.kind === 'defense' ? m.captureZone : null;
  return {
    ctx, m, boss, men: followers(m), squad: m.sortie!.squad,
    aim: intent.aim && distance(intent.aim, boss.pos) > 0.3 ? headingTo(boss.pos, intent.aim) : boss.heading,
    way: pace > 0.5 ? Math.atan2(velocity.x, velocity.z) : null,
    lead: beside(boss.pos, boss.pos.x + velocity.x * 0.5, boss.pos.z + velocity.z * 0.5),
    engaged: intent.attack || ctx.state.time.now < Number(boss.memo.dangerUntil),
    shooting: boss.vehicleId === null && (intent.attack || intent.aiming),
    foes: m.units.filter((e) => e.ai?.mode === 'combat' && e.visible && isActive(e) && areHostile(boss, e)),
    gates: zone && boss.vehicleId === null && inRect(boss.pos, zone)
      ? hiddenWays(ctx, m, boss) : null,
  };
}

/** D'où peut sortir le gang : les trois arrivées les plus proches que le personnage ne voit pas. */
function hiddenWays(ctx: SimContext, m: MissionState, boss: Unit): Vec2[] {
  const { enemySpawns, reinforcementSpawns } = ctx.map.streets[m.streetId];
  const near = (p: Vec2) => distance(p, boss.pos);
  return [...enemySpawns, ...reinforcementSpawns].filter((p) => near(p) > PATH && !lineOfSight(ctx.state, ctx.map, boss.pos, p))
    .sort((a, b) => near(a) - near(b)).slice(0, 3);
}

/** Un pas, à la fin de `stepAi`. Sans effet hors d'une sortie du personnage. */
export function stepSquad(ctx: SimContext): void {
  const { mission, time } = ctx.state;
  if (!mission?.sortie?.player || mission.outcome) return;
  const boss = leader(mission);
  if (!boss || (boss.life !== 'a_terre' && !isActive(boss))) return;
  const t = teamOf(ctx, mission, boss);
  if (!t.men.length) return;
  if (time.tick % THINK === 0) aid(t);
  // Il ouvre une portière : ils partent avec lui sans attendre leur tour.
  const leaving = boss.order?.type === 'monter';
  for (const u of t.men) {
    if (u.order !== null && !isOurs(u)) continue;
    if ((time.tick + u.id) % THINK === 0 || (leaving && u.vehicleId === null && u.order?.type !== 'monter' && time.tick % 4 === 0)) { if (!unstick(t, u)) decide(t, u); }
    else if (t.shooting) dodge(t, u);
  }
  if (t.squad?.id === 'attaquer' && time.tick % THINK === 0) finishAttack(t);
}

/** Le chef d'abord. Si personne ne peut rien pour lui, ou s'il est debout, ses hommes à terre. */
function aid(t: Team): void {
  const { boss, ctx, m } = t;
  if (boss.life === 'a_terre' && rescue(t, boss)) return;
  if (!helpsMates(t)) return;
  const down = m.units.filter((o) => o.faction === 'equipe' && o !== boss && o.life === 'a_terre' && !isGuest(o));
  for (const o of down) rescue(t, o);
}
/** Ils s'arrêtent pour un compagnon seulement en `suivre` ou `tenir`, et pas quand le personnage s'en va en voiture. */
function helpsMates(t: Team): boolean {
  const { state } = t.ctx, id = t.squad?.id ?? 'suivre', car = vehicleById(state, t.boss.vehicleId);
  return (id === 'suivre' || id === 'tenir') && !surrendered(state) && (!car || slow(car));
}
/**
 * Un des leurs est à terre : le plus proche qui le peut, une fois tranquille, va le relever. Tombé dans une voiture, il faut
 * d'abord l'en sortir : de dehors, par la portière. Le dernier debout qui descend l'emporte de lui-même, c'est la règle de
 * `traffic` : il le pose. Vrai si quelqu'un s'en occupe.
 */
function rescue(t: Team, who: Unit): boolean {
  const { ctx, boss, men } = t, { state } = ctx, { now } = state.time, chief = who === boss;
  const calm = (u: Unit) => now >= Number(u.memo.dangerUntil);
  // Pour un compagnon, ni celui qui aide déjà quelqu'un, ni celui à qui le joueur a fait porter un blessé.
  const busy = (u: Unit) => u.order?.type === 'soigner' || (now < Number(u.memo.secoursA ?? 0) && u.memo.pour !== who.id) || (u.carrying !== null && u.memo.sorti !== u.carrying);
  const free = (u: Unit) => calm(u) && (u.order === null || isOurs(u));
  const send = (u: Unit, order: Order): boolean => {
    if (signature(u) !== order.type && !ask(ctx, u, order)) return false;
    u.memo.secoursA = now + 1;
    u.memo.pour = who.id;
    return true;
  };
  const byGap = (a: Unit, b: Unit) => distance(a.pos, who.pos) - distance(b.pos, who.pos);
  const helpers = () => men.filter((u) => u !== who && free(u) && (chief || (!busy(u) && distance(u.pos, who.pos) <= LEFT))).sort(byGap);
  if (!chief && t.foes.some((e) => distance(e.pos, who.pos) <= FIGHT)) return false;
  if (who.carriedBy !== null) {
    const carrier = men.find((u) => u.id === who.carriedBy);
    if (!carrier) return false;
    if (!chief && carrier.memo.sorti !== who.id) return true;
    if (carrier.vehicleId !== null || !free(carrier) || giveOrder(ctx, carrier.id, { type: 'deposer' })) return true;
    carrier.memo.sorti = null;
    carrier.memo.secoursA = 0;
  }
  if (men.some((u) => u.order?.type === 'soigner' && u.order.targetId === who.id)) return true;
  const car = vehicleById(state, who.vehicleId);
  if (car) {
    // Avec le personnage à bord, c'est lui qui décide.
    if (!chief && boss.vehicleId === car.id && isActive(boss)) return false;
    const [medic] = helpers();
    // Le volant repris pour finir la route du personnage n'est pas un ordre du joueur.
    const inside = men.find((u) => u.vehicleId === car.id && (free(u) || (calm(u) && u.order?.type === 'conduire')));
    if (!slow(car) || (inside && (!medic || medic.vehicleId === car.id))) {
      if (inside && send(inside, { type: 'descendre' })) inside.memo.sorti = who.id;
      return inside !== undefined || !slow(car);
    }
    if (!medic) return false;
    if (medic.vehicleId !== null) return send(medic, { type: 'descendre' });
    if (reachGap(car, medic.pos) > TRAFFIC.board.range) {
      const door = doorOf(t, car, medic.pos);
      return door !== null && send(medic, { type: 'aller', to: door, run: true });
    }
    if (medic.carrying !== null) giveOrder(ctx, medic.id, { type: 'deposer' });
    if (pullOut(ctx, car.id, who.id, medic.id)) return false;
    medic.memo.sorti = null;
  }
  // `combat` refuse un homme déjà stabilisé à qui n'a pas de trousse : au suivant.
  return helpers().some((u) => u.vehicleId === null && send(u, { type: 'soigner', targetId: who.id }));
}

/** Case libre le long de la voiture, la plus proche de lui. */
function doorOf(t: Team, car: Vehicle, from: Vec2): Vec2 | null {
  const { state, map } = t.ctx, c = toCell(car.pos), reach = 5;
  let best: Vec2 | null = null;
  for (let dz = -reach; dz <= reach; dz++) {
    for (let dx = -reach; dx <= reach; dx++) {
      const cell = { cx: c.cx + dx, cz: c.cz + dz }, p = cellCenter(cell), gap = bodyDistance(car, p);
      if (gap < COMBAT.move.separation / 2 || gap > TRAFFIC.board.range * 0.8 || !isWalkable(state, map, cell)) continue;
      if (!best || distance(p, from) < distance(best, from)) best = p;
    }
  }
  return best;
}

// --- Ordres -----------------------------------------------------------------------------

/** L'ordre en cours, tel qu'il a été demandé : `combat` déplace l'arrivée sur une case libre. */
function signature(u: Unit): string {
  const { order: o, memo } = u;
  if (!o) return '';
  switch (o.type) {
    case 'aller': case 'couvrir': case 'conduire': case 'supprimer': case 'lancer':
      return `${o.type}|${Number(memo.reqX).toFixed(2)}|${Number(memo.reqZ).toFixed(2)}`;
    case 'tirer': case 'soigner': case 'porter': return `${o.type}|${o.targetId}`;
    case 'monter': return `${o.type}|${o.vehicle}`;
    default: return o.type;
  }
}
/** Cet ordre vient d'ici, pas du joueur : on peut le remplacer. */
function isOurs(u: Unit): boolean {
  return u.memo.suite === signature(u);
}
function ask(ctx: SimContext, u: Unit, order: Order): boolean {
  if (giveOrder(ctx, u.id, order)) return false;
  u.memo.suite = signature(u);
  return true;
}
/** Téléphone : sa venue est finie. Il s'arrête, et cet arrêt vient d'ici : dès le prochain tour, il suit le personnage comme les autres. */
export function joinSquad(ctx: SimContext, unitIds: readonly EntityId[]): void {
  for (const id of unitIds) {
    const u = unitById(ctx.state, id);
    if (u && isActive(u)) ask(ctx, u, { type: 'attendre' });
  }
}
/** Va là, sans insister sur un chemin impossible. */
function walk(t: Team, u: Unit, to: Vec2, run: boolean): void {
  const { now } = t.ctx.state.time;
  if (now < Number(u.memo.suiteA ?? 0)) return;
  if (ask(t.ctx, u, { type: 'aller', to, run }) || ask(t.ctx, u, { type: 'aller', to: t.boss.pos, run })) return;
  u.memo.suiteA = now + RETRY;
}
/**
 * Il pousse contre une voiture arrêtée sur la route : le calcul de chemin ne voit que les voitures garées. Il la contourne,
 * un coin après l'autre, puis reprend son chemin. Vrai pendant le détour.
 */
function unstick(t: Team, u: Unit): boolean {
  const { now } = t.ctx.state.time, { memo } = u;
  if (u.vehicleId === null && now < Number(memo.degageA ?? 0)) {
    if (skirt(t, u, { x: Number(memo.butX), z: Number(memo.butZ) })) return true;
    memo.degageA = 0;
    return false;
  }
  const here = { x: Number(memo.surX ?? Infinity), z: Number(memo.surZ ?? Infinity) };
  if (u.vehicleId !== null || !u.path.length || !(distance(u.pos, here) < STILL)) {
    memo.surX = u.pos.x;
    memo.surZ = u.pos.z;
    memo.surA = now;
    return false;
  }
  // À l'étage, ni voiture ni détour à chercher.
  if (now - Number(memo.surA) < STUCK || isUpstairs(u.pos)) return false;
  memo.surA = now;
  const goal = goalOf(u);
  if (!skirt(t, u, goal)) return false;
  memo.butX = goal.x;
  memo.butZ = goal.z;
  memo.degageA = now + DETOUR;
  return true;
}
/** Celles-là sont déjà dans la grille. */
const PARKED: ReadonlySet<Vehicle['mode']> = new Set(['gare', 'abandonne', 'epave']);
/** Un coin du détour vers `goal`, en évitant aussi les voitures qui roulent. Faux une fois passé, ou sans issue. */
function skirt(t: Team, u: Unit, goal: Vec2): boolean {
  const { state, map } = t.ctx, size = AROUND * 2 + 1, c = toCell(u.pos), start = AROUND * size + AROUND;
  const cars = state.traffic.vehicles.filter((v) => !PARKED.has(v.mode) && distance(v.pos, u.pos) < AROUND * 2);
  const at = (i: number): Vec2 => cellCenter({ cx: c.cx + (i % size) - AROUND, cz: c.cz + Math.floor(i / size) - AROUND });
  const free = (p: Vec2) => isWalkable(state, map, toCell(p)) && !cars.some((v) => bodyDistance(v, p) < COMBAT.move.separation / 2);
  const from = new Array<number>(size * size).fill(-1), steps = new Array<number>(size * size).fill(0), queue = [start];
  from[start] = start;
  let best = start, score = distance(u.pos, goal) - 0.5;
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q], x = i % size;
    if (i !== start) {
      const s = distance(at(i), goal) + steps[i] * 0.2;
      if (s < score) { best = i; score = s; }
    }
    for (const next of [x > 0 ? i - 1 : -1, x < size - 1 ? i + 1 : -1, i - size, i + size]) {
      if (next < 0 || next >= size * size || from[next] >= 0 || !free(at(next))) continue;
      from[next] = i;
      steps[next] = steps[i] + 1;
      queue.push(next);
    }
  }
  if (best === start) return false;
  // Le coin le plus loin qu'il atteint tout droit.
  let spot = best;
  while (from[spot] !== start) {
    const p = at(spot), n = Math.ceil(distance(p, u.pos) * 2);
    let clear = lineOfSight(state, map, u.pos, p);
    for (let k = 1; k < n && clear; k++) clear = free({ x: u.pos.x + ((p.x - u.pos.x) * k) / n, z: u.pos.z + ((p.z - u.pos.z) * k) / n });
    if (clear) break;
    spot = from[spot];
  }
  return ask(t.ctx, u, { type: 'aller', to: at(spot), run: true });
}
/** Où il est, ou va s'arrêter. */
function goalOf(u: Unit): Vec2 {
  return u.path.length ? u.path[u.path.length - 1] : u.pos;
}

// --- Décisions --------------------------------------------------------------------------

function decide(t: Team, u: Unit): void {
  const { now } = t.ctx.state.time;
  // Occupé à relever quelqu'un. Pour un compagnon, il s'arrête si on lui tire dessus ou si l'ordre change.
  if (u.order?.type === 'soigner') {
    if (u.order.targetId === t.boss.id || u.order.targetId === u.id || (helpsMates(t) && now >= Number(u.memo.dangerUntil))) return;
    ask(t.ctx, u, { type: 'attendre' });
  } else if (now < Number(u.memo.secoursA ?? 0)) return;
  // Il s'est rendu : on baisse les armes.
  if (surrendered(t.ctx.state)) {
    if (u.vehicleId === null && u.order?.type === 'tirer') ask(t.ctx, u, { type: 'attendre' });
    return;
  }
  switch (t.squad?.id) {
    case 'tenir': return keep(t, u, t.squad.at ?? t.boss.pos);
    case 'attaquer': return assault(t, u, t.squad);
    case 'repli': return fallBack(t, u);
    default: return follow(t, u);
  }
}

function follow(t: Team, u: Unit): void {
  const { ctx, boss } = t;
  if (ride(t, u) || climb(t, u)) return;
  const gap = distance(u.pos, boss.pos);
  if (gap <= FIGHT && fightNear(t, u, boss.pos)) return;
  const goal = goalOf(u);
  const d = distance(goal, t.lead);
  if (u.path.length ? d <= Math.max(LOOSE, gap * 0.25) && fits(t, u, goal) : d <= LOOSE && d >= CLOSE && fits(t, u, goal)) {
    // En place : il s'accroupit avec lui, et se relève avec lui.
    if (!u.path.length && gap <= LOOSE) {
      if (boss.crouched && u.order?.type !== 'couvrir') ask(ctx, u, { type: 'couvrir', to: cellCenter(toCell(u.pos)) });
      else if (!boss.crouched && u.order?.type === 'couvrir') ask(ctx, u, { type: 'attendre' });
    }
    return;
  }
  walk(t, u, station(t, u, t.lead) ?? boss.pos, gap > HURRY || boss.action === 'course' || t.shooting);
}

/** Il est monté sans lui : à la porte de l'immeuble, puis par l'escalier jusqu'à son étage. Vrai s'il est en route. */
function climb(t: Team, u: Unit): boolean {
  const { ctx, boss } = t, open = isUpstairs(boss.pos) && !isUpstairs(u.pos) && u.vehicleId === null ? sheetOf(ctx.state, ctx.map) : null;
  // En « tenir », il garde sa place, dans la rue ou à l'étage d'où l'ordre est parti.
  if (!open || t.squad?.id === 'tenir') return false;
  if (distance(u.pos, open.tower.door) <= CLOSE * 2 && u.carrying === null) startTrip(ctx, u, floorOf(boss.pos), 'escalier', 'equipe');
  else if (distance(goalOf(u), open.tower.door) > CLOSE * 2) walk(t, u, open.tower.door, true);
  return true;
}

/** Garde un point : une place autour, ou un abri si on se bat. */
function keep(t: Team, u: Unit, at: Vec2): void {
  if (u.vehicleId !== null) {
    ask(t.ctx, u, { type: 'descendre' });
    return;
  }
  const gap = distance(u.pos, at);
  if (gap <= FIGHT && fightNear(t, u, at)) return;
  const goal = goalOf(u);
  if (distance(goal, at) <= HOLD && fits(t, u, goal)) return;
  walk(t, u, station(t, u, at) ?? at, gap > HURRY);
}

/** Vers la zone de retour, sans se battre en route. */
function fallBack(t: Team, u: Unit): void {
  const { ctx, m } = t, zone = m.exitZone;
  const car = vehicleById(ctx.state, u.vehicleId);
  // Dans une voiture qui roule, il rentre avec elle.
  if (car && Math.abs(car.speed) > TRAFFIC.drive.exitMaxSpeed) return;
  if (inRect(u.pos, zone)) {
    if (car) { if (!inRect(t.boss.pos, zone)) ask(ctx, u, { type: 'descendre' }); return; }
    if (fightNear(t, u, u.pos)) return;
    // Téléphone : on n'a plus besoin de lui. Il rentre pour de bon, au lieu d'attendre devant la porte.
    if (u.memo.appele === true && u.carrying === null && endArrival(ctx, [u.id], 'rentre')) return;
    if (u.order?.type === 'couvrir') ask(ctx, u, { type: 'attendre' });
    return;
  }
  if (u.order?.type === 'fuir') {
    if (!u.path.length || inRect(goalOf(u), zone)) return;
    // La zone de retour a changé en route : `combat` prendrait le même ordre pour une répétition.
    ask(ctx, u, { type: 'attendre' });
  }
  if (!ask(ctx, u, { type: 'fuir', to: null })) walk(t, u, { x: zone.cx + zone.w / 2, z: zone.cz + zone.d / 2 }, true);
}

// --- Attaque ----------------------------------------------------------------------------

/** Cible de l'ordre, puis ceux de la zone et ceux qui se battent autour. */
function preyOf(t: Team, u: Unit, squad: SquadOrder): Unit | null {
  const named = unitById(t.ctx.state, squad.targetId);
  if (named && isActive(named) && areHostile(u, named)) return named;
  const at = squad.at ?? t.boss.pos;
  let best: Unit | null = null, score = Infinity;
  for (const e of t.m.units) {
    if (!isActive(e) || !e.visible || !areHostile(u, e) || e.ai?.mode === 'fuite') continue;
    const angry = e.ai?.mode === 'combat';
    // La police tranquille, on la laisse passer.
    if (distance(e.pos, at) > ZONE * (angry ? 1.5 : 1) || (e.faction === 'police' && !angry)) continue;
    const s = distance(e.pos, u.pos) + (angry ? 0 : ZONE) + (e.id === u.targetId ? -3 : 0);
    if (s < score) { best = e; score = s; }
  }
  return best;
}
function assault(t: Team, u: Unit, squad: SquadOrder): void {
  const { ctx } = t, { state, map } = ctx;
  const prey = preyOf(t, u, squad), at = prey?.pos ?? squad.at ?? t.boss.pos;
  const car = vehicleById(state, u.vehicleId);
  if (car) {
    if (prey && car.seats[0] !== u.id && estimateHit(state, map, u, prey).inRange && ask(ctx, u, { type: 'tirer', targetId: prey.id })) return;
    if (Math.abs(car.speed) <= TRAFFIC.drive.exitMaxSpeed) ask(ctx, u, { type: 'descendre' });
    return;
  }
  if (!prey) {
    if (distance(goalOf(u), at) > HOLD) walk(t, u, station(t, u, at) ?? at, true);
    return;
  }
  // `combat` ne tire de lui-même que sur qui se bat déjà : le premier coup demande un ordre.
  if (!bareHanded(u) && prey.ai?.mode === 'combat') {
    const settled = u.order?.type === 'couvrir';
    if (settled && u.path.length) return;
    const hit = estimateHit(state, map, u, prey);
    if (settled && hit.inRange && hit.lineOfSight && !inLine(t, u.pos)) return;
    if (distance(u.pos, prey.pos) <= WEAPONS[u.weapon.id].rangeMax * 1.3 && takeCover(t, u, u.pos, [prey], true)) return;
  }
  ask(ctx, u, { type: 'tirer', targetId: prey.id });
}
/** Plus personne à combattre là-bas : ils reviennent. */
function finishAttack(t: Team): void {
  const { ctx, men, m } = t, squad = t.squad!;
  if (men.some((u) => preyOf(t, u, squad))) return;
  const at = squad.at ?? t.boss.pos;
  const arrived = squad.targetId !== null || men.some((u) => distance(u.pos, at) <= HOLD + 1);
  if (!arrived && ctx.state.time.now - squad.givenAt < ZONE_TIME) return;
  m.sortie!.squad = { id: 'suivre', at: null, targetId: null, givenAt: ctx.state.time.now };
  ctx.emit({ type: 'squad_ordered', order: 'suivre', at: null });
}

// --- Combat -----------------------------------------------------------------------------

function bareHanded(u: Unit): boolean {
  return WEAPONS[u.weapon.id].melee || u.weapon.ammo + u.weapon.reserve <= 0;
}
/** On se bat autour de `at` : à couvert et hors de sa ligne de tir, ou au contact avec une arme de mêlée. Faux si c'est calme. */
function fightNear(t: Team, u: Unit, at: Vec2): boolean {
  const { now } = t.ctx.state.time;
  const foes = t.foes.filter((e) => distance(e.pos, u.pos) <= COMBAT.vision.range).sort((a, b) => distance(a.pos, u.pos) - distance(b.pos, u.pos));
  // Un ennemi en colère qui ne s'occupe plus d'eux ne les retient pas.
  if (!foes.length && t.gates) return brace(t, u, at, t.gates);
  if (!foes.length || (!t.engaged && !t.gates && u.targetId === null && now >= Number(u.memo.dangerUntil))) return now < Number(u.memo.dangerUntil) && distance(goalOf(u), at) <= FIGHT && fits(t, u, goalOf(u));
  if (bareHanded(u)) {
    // Il ne court pas sur un tireur : il l'attend à l'abri, et frappe qui vient au contact.
    const near = foes.find((e) => distance(e.pos, u.pos) <= SHELTER / 2 || (WEAPONS[e.weapon.id].melee && distance(e.pos, at) <= SHELTER));
    if (near) return ask(t.ctx, u, { type: 'tirer', targetId: near.id });
    if (u.order?.type === 'tirer') ask(t.ctx, u, { type: 'attendre' });
  } else {
    const goal = goalOf(u);
    if (u.order?.type === 'couvrir' && !inLine(t, goal) && distance(goal, at) <= FIGHT
      && (u.path.length || coverAgainst(t.ctx.state, t.ctx.map, goal, foes[0].pos) !== 'aucune')) {
      // Couvert contre le plus proche, mais pris de côté par un autre : il cherche mieux, sans bouger pour rien.
      if (!u.path.length && bare(t, goal, foes) > 0) takeCover(t, u, at, foes, false, bare(t, goal, foes));
      // Bien caché mais aveugle : il ne sert à rien. Un abri d'où l'on tire, s'il y en a un.
      else if (!u.path.length && !foes.some((e) => estimateHit(t.ctx.state, t.ctx.map, u, e).inRange && lineOfSight(t.ctx.state, t.ctx.map, u.pos, e.pos))) takeCover(t, u, at, foes, true);
      return true;
    }
  }
  if (takeCover(t, u, at, foes, false)) return true;
  // Pas d'abri : il reste où il est et riposte, sauf s'il gêne ou s'il est loin.
  return distance(goalOf(u), at) <= FIGHT && fits(t, u, goalOf(u));
}
/** Combien des trois plus proches le verraient à découvert sur cette case. */
function bare(t: Team, p: Vec2, foes: readonly Unit[]): number {
  const { state, map } = t.ctx;
  return foes.slice(0, 3).filter((e) => coverAgainst(state, map, p, e.pos) === 'aucune' && lineOfSight(state, map, p, e.pos)).length;
}
/** La zone est tenue et personne n'est encore là : à couvert, face à l'arrivée la plus proche. Une arme de mêlée reste près de lui. */
function brace(t: Team, u: Unit, at: Vec2, gates: readonly Vec2[]): boolean {
  const { state, map } = t.ctx, { now } = state.time, goal = goalOf(u);
  if (bareHanded(u) || !gates.length) return false;
  if (u.order?.type === 'couvrir' && !inLine(t, goal) && distance(goal, at) <= FIGHT
    && (u.path.length || coverAgainst(state, map, goal, gates[0]) !== 'aucune')) return true;
  if (now < Number(u.memo.abriA ?? 0)) return u.order?.type === 'couvrir';
  u.memo.abriA = now + SETTLE;
  for (const cell of findCover(state, map, distance(u.pos, at) <= FIGHT ? u.pos : at, [...gates], SHELTER)) {
    const p = cellCenter(cell);
    if (distance(p, at) <= FIGHT && !inLine(t, p) && !crowded(t, u, p) && ask(t.ctx, u, { type: 'couvrir', to: p })) return true;
  }
  return false;
}
/** Le meilleur abri proche contre ces ennemis. `sight` : d'où l'on voit le premier, à portée. `under` : seulement s'il laisse moins d'ennemis à découvert. */
function takeCover(t: Team, u: Unit, at: Vec2, foes: Unit[], sight: boolean, under = Infinity): boolean {
  const { ctx } = t, { state, map } = ctx, { now } = state.time;
  if (now < Number(u.memo.abriA ?? 0) && !inLine(t, goalOf(u))) return false;
  u.memo.abriA = now + SETTLE;
  const around = distance(u.pos, at) <= FIGHT ? u.pos : at;
  const reach = WEAPONS[u.weapon.id].rangeMax;
  let best: Vec2 | null = null, score = Infinity, seen = 0;
  for (const cell of findCover(state, map, around, foes.slice(0, 3).map((e) => e.pos), SHELTER)) {
    const p = cellCenter(cell);
    if (distance(p, at) > FIGHT || inLine(t, p) || crowded(t, u, p)) continue;
    if (++seen > SHELTERS) break;
    const view = distance(p, foes[0].pos) <= reach && lineOfSight(state, map, p, foes[0].pos);
    if ((sight && !view) || (under < Infinity && bare(t, p, foes) >= under)) continue;
    const s = distance(p, u.pos) + (view ? 0 : SHELTER);
    if (s < score) { best = p; score = s; }
  }
  return best !== null && ask(ctx, u, { type: 'couvrir', to: best });
}

// --- Places -----------------------------------------------------------------------------

/** Dans le couloir devant lui, `length` mètres sur `side` de chaque côté. */
function ahead(from: Vec2, heading: number, p: Vec2, length: number, side: number): boolean {
  const s = Math.sin(heading), c = Math.cos(heading), dx = p.x - from.x, dz = p.z - from.z;
  const along = dx * s + dz * c;
  return along > 0 && along < length && Math.abs(dx * c - dz * s) < side;
}
function inLine(t: Team, p: Vec2): boolean {
  if (t.boss.vehicleId !== null) return false;
  return ahead(t.boss.pos, t.aim, p, WEAPONS[t.boss.weapon.id].melee ? PATH : LINE, LINE_SIDE);
}
function crowded(t: Team, u: Unit, p: Vec2): boolean {
  return t.men.some((o) => o !== u && o.vehicleId === null && distance(goalOf(o), p) < APART * 0.8);
}
/** Une place acceptable : ni dans son tir, ni sur son chemin, ni sur un autre. */
function fits(t: Team, u: Unit, p: Vec2): boolean {
  return !inLine(t, p) && !(t.way !== null && ahead(t.boss.pos, t.way, p, PATH, PATH_SIDE)) && !crowded(t, u, p);
}
/** Porte ou couloir d'une case : personne ne s'y arrête. */
function narrow(t: Team, at: Cell): boolean {
  const { state, map } = t.ctx, { cx: x, cz: z } = at, open = (cx: number, cz: number) => isWalkable(state, map, { ...at, cx, cz });
  return (!open(x - 1, z) && !open(x + 1, z)) || (!open(x, z - 1) && !open(x, z + 1));
}
/** Meilleure place autour d'un point : proche, dégagée, plutôt dans son dos. */
function station(t: Team, u: Unit, around: Vec2): Vec2 | null {
  const { state, map } = t.ctx, back = (t.way ?? t.aim) + Math.PI;
  let best: Vec2 | null = null, score = Infinity;
  for (const r of RINGS) {
    for (let i = 0; i < TURNS; i++) {
      const h = back + (i * 2 * Math.PI) / TURNS, cell = toCell(beside(around, around.x + Math.sin(h) * r, around.z + Math.cos(h) * r));
      const p = cellCenter(cell);
      if (!isWalkable(state, map, cell) || distance(p, t.boss.pos) < CLOSE || !fits(t, u, p)) continue;
      const s = distance(p, u.pos) + (1 - Math.cos(h - back)) * 1.5 + r * 0.3 + (narrow(t, cell) ? 3 : 0)
        + (crosses(t, u.pos, p) ? 6 : 0);
      // La vue en dernier : elle coûte le plus. Derrière un mur, il aurait tout un tour à faire.
      if (s < score && lineOfSight(state, map, around, p)) { best = p; score = s; }
    }
  }
  return best;
}
/** Devant lui, passer de l'autre côté coupe sa ligne de tir : mieux vaut rester de son côté. */
function crosses(t: Team, from: Vec2, to: Vec2): boolean {
  const s = Math.sin(t.aim), c = Math.cos(t.aim), { x, z } = t.boss.pos;
  const side = (p: Vec2) => (p.x - x) * c - (p.z - z) * s, front = (p: Vec2) => (p.x - x) * s + (p.z - z) * c;
  return side(from) * side(to) < 0 && front(from) + front(to) > 0;
}
/** Entre deux pensées : il tire ou vise, et cet homme est devant. */
function dodge(t: Team, u: Unit): void {
  const { now } = t.ctx.state.time;
  if (u.vehicleId !== null || now < Number(u.memo.ecartA ?? 0) || !inLine(t, u.pos)) return;
  if (distance(u.pos, t.boss.pos) > LINE || u.order?.type === 'soigner' || u.order?.type === 'monter' || u.order?.type === 'fuir') return;
  u.memo.ecartA = now + 0.3;
  const { state, map } = t.ctx, s = Math.sin(t.aim), c = Math.cos(t.aim);
  const across = (u.pos.x - t.boss.pos.x) * c - (u.pos.z - t.boss.pos.z) * s;
  for (const out of [LINE_SIDE + 0.6, LINE_SIDE + 1.6]) {
    for (const side of across >= 0 ? [1, -1] : [-1, 1]) {
      const shift = side * out - across, p = beside(u.pos, u.pos.x + c * shift, u.pos.z - s * shift), spot = cellCenter(toCell(p));
      if (!isWalkable(state, map, toCell(p)) || inLine(t, spot) || crowded(t, u, spot) || !lineOfSight(state, map, u.pos, spot)) continue;
      if (ask(t.ctx, u, { type: 'aller', to: spot, run: true })) return;
    }
  }
}

// --- Voitures ---------------------------------------------------------------------------

const slow = (v: Vehicle): boolean => Math.abs(v.speed) <= TRAFFIC.drive.exitMaxSpeed;

/** Monte et descend avec lui. Resté en arrière, prend une autre voiture de l'équipe. Vrai s'il n'y a rien d'autre à faire. */
function ride(t: Team, u: Unit): boolean {
  const { ctx, boss } = t, { state } = ctx;
  const car = vehicleById(state, boss.vehicleId), own = vehicleById(state, u.vehicleId);
  // Avec lui dans la voiture, dès qu'il ouvre la portière ; dehors dès qu'il en sort.
  const wanted = car ? car.id : boss.order?.type === 'monter' ? boss.order.vehicle : null;
  const gap = distance(u.pos, boss.pos);
  if (own && own === car) return true;
  // À terre dans une voiture arrêtée, on l'en sort : personne n'y remonte, voir `rescue`.
  const boards = wanted !== null && gap < BOARD && (!car || slow(car)) && !(car && boss.life === 'a_terre');
  if (own) {
    if (boards && own.id !== wanted && slow(own) && ask(ctx, u, { type: 'monter', vehicle: wanted })) return true;
    const driver = unitById(state, own.seats[0]);
    const rolls = driver !== null && isActive(driver) && own.mode !== 'epave' && own.burnLeft === null;
    if (rolls && (car || gap > BOARD)) {
      if (driver === u) trail(t, u, own, car);
      return true;
    }
    if (u.order?.type !== 'descendre') ask(ctx, u, { type: 'descendre' });
    return true;
  }
  if (boards && (u.order?.type === 'monter' || ask(ctx, u, { type: 'monter', vehicle: wanted }))) return true;
  if (u.order?.type === 'monter' && u.order.vehicle !== wanted) return true;
  if (gap < LEFT || !(car && !slow(car))) return false;
  const spare = state.traffic.vehicles.filter((v) => v !== car && v.role === 'equipe' && v.mode !== 'epave' && v.burnLeft === null && slow(v)
    && v.seats.includes(null) && distance(v.pos, u.pos) <= SPARE).sort((a, b) => distance(a.pos, u.pos) - distance(b.pos, u.pos))[0];
  return !!spare && ask(ctx, u, { type: 'monter', vehicle: spare.id });
}
/** Au volant de la deuxième voiture : dans son sillage, une fois les autres à bord. */
function trail(t: Team, u: Unit, own: Vehicle, car: Vehicle | null): void {
  if (t.men.some((o) => o !== u && o.order?.type === 'monter' && o.order.vehicle === own.id && distance(o.pos, own.pos) < BOARD / 2)) return;
  const { boss } = t, back = car ? TRAIL : 0;
  const to = { x: boss.pos.x - Math.sin(boss.heading) * back, z: boss.pos.z - Math.cos(boss.heading) * back };
  if (distance(own.pos, boss.pos) <= TRAIL) return;
  if (u.order?.type === 'conduire' && distance({ x: Number(u.memo.reqX), z: Number(u.memo.reqZ) }, to) < NEW_COURSE) return;
  ask(t.ctx, u, { type: 'conduire', to });
}

// --- Commande ---------------------------------------------------------------------------

/** Sans cible ni zone : l'ennemi en vue le plus proche de son curseur. */
function pointed(state: GameState, m: MissionState, boss: Unit): Unit | null {
  const at = state.player.intent.aim ?? boss.pos;
  let best: Unit | null = null;
  for (const e of m.units) {
    if (!isActive(e) || !e.visible || !areHostile(boss, e) || distance(e.pos, boss.pos) > COMBAT.vision.range) continue;
    if (!best || distance(e.pos, at) < distance(best.pos, at)) best = e;
  }
  return best;
}

export function checkSquadCommand(state: GameState, command: SquadCommand): RejectReason | null {
  const { mission } = state, boss = mission && leader(mission);
  if (!mission?.sortie?.player || !boss) return 'mauvaise_phase';
  if (!isActive(boss)) return 'personnage_indisponible';
  // Ceux restés à un autre étage comptent : on peut les rappeler.
  if (!followers(mission).length && !state.homes.trips?.some((t) => t.why === 'equipe' && isActive(t.unit))) return 'homme_indisponible';
  if (command.order !== 'attaquer') return null;
  if (command.targetId === null) return command.at || pointed(state, mission, boss) ? null : 'introuvable';
  const target = unitById(state, command.targetId);
  if (!target || !isActive(target)) return 'introuvable';
  return areHostile(boss, target) ? null : 'inutile';
}
export function applySquadCommand(ctx: SimContext, command: SquadCommand): RejectReason | null {
  const { state } = ctx, reason = checkSquadCommand(state, command);
  if (reason) return reason;
  const mission = state.mission!, boss = leader(mission)!, { order: id } = command;
  let { at, targetId } = command;
  if (id === 'attaquer') {
    if (targetId === null && !at) targetId = pointed(state, mission, boss)!.id;
    at ??= unitById(state, targetId)!.pos;
  } else {
    targetId = null;
    at = id === 'tenir' ? at ?? boss.pos : null;
  }
  mission.sortie!.squad = { id, at: at && { ...at }, targetId, givenAt: state.time.now };
  ctx.emit({ type: 'squad_ordered', order: id, at: at && { ...at } });
  const t = teamOf(ctx, mission, boss);
  for (const u of t.men) {
    // Le plus récent l'emporte, sauf un blessé qu'il porte ou qu'il soigne.
    if (u.order?.type === 'porter' || (u.order?.type === 'soigner' && (!isOurs(u) || u.order.targetId === boss.id))) continue;
    u.memo.secoursA = 0;
    u.memo.suite = signature(u);
    u.memo.suiteA = u.memo.abriA = 0;
    decide(t, u);
  }
  return null;
}
