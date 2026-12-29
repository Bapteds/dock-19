/**
 * L'intérieur en cours : entrée, serrure, fouille, alarme, fermeture. Seul fichier à écrire dans `homes.active`.
 *
 * `active.memo` : `alarme_a` (l'alarme sonne à cet instant), `coffre` (l'habitant a ouvert ce coffre : le dernier donné ou
 * fouillé), `coffre_<meuble>` (coffre ouvert par l'habitant), `bruit_a` (prochain
 * bruit de la tâche), `ferme_a` (la maison se referme sur les intrus), `entree` (façon de la tâche d'entrée),
 * `claque` (la serrure vient de claquer sous la main de cette unité), `rate` (appui raté par cette unité), `pris_a` (dernier objet pris), `par_fenetre` (le personnage est sorti par la fenêtre), `saut_<id>` (début du passage d'un homme par la fenêtre).
 * `src/audio` et `src/render` lisent `alarme_a`, `coffre` et `entree` : ne pas les renommer.
 * Tâche `entree` quand `enteredBy` est déjà posé : il ressort par la fenêtre.
 * Tâche `fouille` d'index `ALARM_BOX` : boîtier de l'alarme, à côté de la porte.
 */
import { CRIME, GOODS, HOMES, NPC } from '../../../data';
import { gap, towerAt } from '../../crime/place';
import { sawIt } from '../../crime/sight';
import { addDirty } from '../../economy';
import { gainXp } from '../../economy/men';
import { populateHome } from '../../npc';
import { cellCenter, distance, isActive, manById, newId, rectCenter, rectDistance, unitById } from '../../query';
import { hasSupply } from '../../player/bag';
import { playerUnit } from '../../player/move';
import type {
  ActiveHome, Cell, CellRect, EntityId, LockTest, EntryWay, Furniture, GameEvent, GameState, Good, GoodId, HomeDef, MissionState, SimContext, Unit, Vec2,
} from '../../types';
import { CITY } from '../city';
import { freeSpot, lineOfSight } from '../geometry';
import { goLoud } from '../missions';
import { callHeat, callPatrol } from '../police';
import { hasAlarm, homeDef, isOpenShop, lockLevel, makeNoise, markRobbed, policeDelay, scout } from './facts';
import { doorState, noteEntry } from './doors';
import { behind, fromHome, gapTo, homeState, inHome, inShell, isHouse, reachOf, toHome } from './flats';
import { layoutOf } from './interior';
import { takeFloor } from './tower';
import { postInside } from './watch';
import { isInvited } from '../../phone/read';
import { sheetOf } from '../sheet';

export const ALARM_BOX = -1;

// Réglages techniques.
/** Secondes entre deux bruits d'une même tâche, hors porte ou fenêtre (`HOMES.knockEvery`). */
const NOISE_EVERY = 2.5;
const rhythm = (kind: 'entree' | 'fouille'): number => (kind === 'entree' ? HOMES.knockEvery : NOISE_EVERY);
/** Tant que quelqu'un de l'équipe est à moins de ça d'une ouverture, la maison reste ouverte. */
const DOORSTEP = 3;
/** Un policier ou un homme du gang encore dedans a ce délai pour ressortir. */
const CLEAR_OUT = 20;
/** Largeur minimale de la zone de crochetage, et part de temps que l'habitude ne retire jamais. */
const MIN_WIDTH = 0.06, MIN_TIME = 0.4;

export const isInside = (home: HomeDef, p: Vec2): boolean => inHome(CITY, home, p);
export const alarmBox = (home: HomeDef): Vec2 => fromHome(CITY, home, cellCenter(behind(home, home.door)));
/** Milieu d'un meuble, à sa vraie place. */
export const spotOf = (home: HomeDef, f: Furniture): Vec2 => fromHome(CITY, home, rectCenter(f.rect));
/** Un appartement n'a pas de fenêtre par où passer. */
export const hasWindow = (home: HomeDef): boolean => home.towerId === undefined || isHouse(home);
export const windowSill = (home: HomeDef): Vec2 => fromHome(CITY, home, cellCenter(behind(home, home.window)));
/** D'où part l'appel de ce logement. Dans une maison des quartiers neufs, du dedans : la police sait alors où monter. */
export const callSpot = (home: HomeDef): Vec2 => (isHouse(home) ? alarmBox(home) : home.doorOutside);

/** À portée de main, sans mur entre les deux. `r` : un meuble ou une case du plan de ce logement. */
export function canReach(state: GameState, unit: Unit, home: HomeDef, r: CellRect, reach: number): boolean {
  const p = toHome(CITY, home, unit.pos);
  if (gapTo(CITY, home, unit.pos) > reach || rectDistance(p, r) > reach) return false;
  const near = { x: Math.min(r.cx + r.w - 0.5, Math.max(r.cx + 0.5, p.x)), z: Math.min(r.cz + r.d - 0.5, Math.max(r.cz + 0.5, p.z)) };
  return lineOfSight(state, CITY, unit.pos, fromHome(CITY, home, near));
}
export const canReachWindow = (state: GameState, unit: Unit, home: HomeDef, reach: number): boolean =>
  hasWindow(home) && canReach(state, unit, home, { ...behind(home, home.window), w: 1, d: 1 }, reach);

/** Durée d'un geste avec l'habitude, compétence de l'homme. */
export function timeOf(unit: Unit, base: number, skill: keyof Unit['stats']['skills'] | null): number {
  return base * Math.max(MIN_TIME, 1 - (skill ? unit.stats.skills[skill] * HOMES.search.skillTimeMult : 0));
}

// ---------------------------------------------------------------------------
// Entrée
// ---------------------------------------------------------------------------

const untouched = (state: GameState, home: HomeDef): ActiveHome => ({
  homeId: home.id, enteredBy: null, revision: 0, lock: null, task: null, searches: [], taken: 0,
  alarm: !hasAlarm(state, home) ? 'absente' : isOpenShop(state, home) ? 'coupee' : 'armee',
  policeAt: null, radio: false, memo: {},
});
/** Lieu de tous les jours : il vient d'y mettre le pied, la porte est déjà passée. `cle` : en client. */
export function enterShop(ctx: SimContext, home: HomeDef, way: EntryWay, unit: Unit): void {
  openHome(ctx, (ctx.state.homes.active = untouched(ctx.state, home)), home, way, unit);
}
/** Un ami le reçoit : la porte de son appartement s'ouvre, alarme coupée. Ouverte comme avec une clé : s'il y fouille, c'est un vol, et l'ami le voit. */
export function receiveGuest(ctx: SimContext): void {
  const { state } = ctx, { homes } = state, unit = playerUnit(state), plan = homes.active || homes.hall ? null : sheetOf(state, CITY)?.plan;
  const home = unit && isActive(unit) && plan?.flats.find((f) => f.open && isInvited(state, f.id))?.home;
  if (home) openHome(ctx, (homes.active = { ...untouched(state, home), alarm: hasAlarm(state, home) ? 'coupee' : 'absente' }), home, 'cle', unit);
}
/** Le lieu ferme avec lui dedans : l'alarme se remet, il a son délai pour sortir ou la couper. */
export function lockUpShop({ state }: SimContext): void {
  const { active } = state.homes, home = active && homeDef(active.homeId);
  if (!active || !home || active.enteredBy !== 'cle' || active.alarm !== 'coupee' || !hasAlarm(state, home)) return;
  active.alarm = 'armee';
  active.memo.alarme_a = state.time.now + HOMES.alarm.delay;
}

export function startEntry(ctx: SimContext, home: HomeDef, way: EntryWay, unit: Unit): void {
  const { homes } = ctx.state;
  homes.scoutingId = null;
  const active: ActiveHome = homes.active ??= untouched(ctx.state, home);
  active.lock = active.task = null;
  // Déjà forcée ou crochetée et pas encore réparée : il n'y a qu'à la pousser.
  if ((way === 'force' || way === 'crochetage') && doorState(ctx.state, home.id) !== 'fermee') { openHome(ctx, active, home, 'crochetage', unit); return; }
  if (way === 'crochetage') {
    active.lock = newLock(ctx, unit, lockLevel(ctx.state, home));
    return;
  }
  setTask(ctx, active, 'entree', 0, unit, entryTime(ctx.state, unit, way), 0);
  active.memo.entree = way;
}
/** Durée d'une entrée qui n'est pas un crochetage. */
export function entryTime(state: GameState, unit: Unit, way: EntryWay): number {
  const { time, skill } = HOMES.entry[way], crowbar = way === 'force' && hasSupply(state, 'pied_de_biche') ? HOMES.crowbarTimeMult : 1;
  return timeOf(unit, time * crowbar, skill);
}
/** Épreuve de crochetage pour une serrure de cette difficulté. */
export function newLock(ctx: SimContext, unit: Unit, level: number): LockTest {
  const { lock } = HOMES, width = Math.max(MIN_WIDTH, lock.width + lock.widthPerSkill * unit.stats.skills.effraction + lock.widthPerLock * level);
  return {
    startedAt: ctx.state.time.now, speed: lock.speed + lock.speedPerLock * level, center: newCenter(ctx, width), width,
    needed: lock.needed, hits: 0, misses: 0, maxMisses: lock.maxMisses,
  };
}
const newCenter = (ctx: SimContext, width: number): number => ctx.rng.range(width / 2, 1 - width / 2);

function setTask(
  ctx: SimContext, active: ActiveHome, kind: 'entree' | 'fouille', index: number, unit: Unit, duration: number, progress: number,
): void {
  active.task = { kind, index, unitId: unit.id, progress, duration };
  active.memo.bruit_a = ctx.state.time.now + rhythm(kind);
}

/** Un appui. La zone change de place à chaque réussite. `claque` : trop de ratés. */
export function pressLock(ctx: SimContext, lock: LockTest, needle: number): 'ouverte' | 'claque' | 'rate' | 'touche' {
  const hit = Math.abs(needle - lock.center) <= lock.width / 2;
  if (hit) lock.hits++; else lock.misses++;
  const open = lock.hits >= lock.needed;
  ctx.emit({ type: 'lock_result', hit, hits: lock.hits, needed: lock.needed, open });
  if (hit && !open) lock.center = newCenter(ctx, lock.width);
  return open ? 'ouverte' : hit ? 'touche' : lock.misses > lock.maxMisses ? 'claque' : 'rate';
}
/** Un appui dans l'épreuve de la porte de cette maison. */
export function tryLock(ctx: SimContext, active: ActiveHome, home: HomeDef, unit: Unit, needle: number): void {
  const result = pressLock(ctx, active.lock!, needle);
  if (result === 'ouverte') {
    active.lock = null;
    // Déjà ouverte par lui et pas encore réparée : rien de nouveau à apprendre.
    if (doorState(ctx.state, home.id) === 'fermee') learn(ctx, unit, HOMES.xp.lock);
    openHome(ctx, active, home, 'crochetage', unit);
  } else if (result === 'claque') {
    // Raté : la serrure claque, aussi fort qu'une porte qu'on force. On peut recommencer, mais on a pu l'entendre.
    // Le bruit part au pas suivant : ce qu'émet une commande n'arrive jamais aux oreilles des habitants.
    active.lock = null;
    active.memo.claque = unit.id;
  } else if (result === 'rate') active.memo.rate = unit.id;
}
/** La porte du palier s'ouvre ou se ferme : grille et rendu relisent l'étage. */
function swing(state: GameState, home: HomeDef): void {
  if (home.towerId !== undefined && state.homes.sheet?.towerId === home.towerId) state.homes.sheet.revision++;
}

function openHome(ctx: SimContext, active: ActiveHome, home: HomeDef, way: EntryWay, unit: Unit): void {
  active.enteredBy = way;
  active.revision++;
  // Une maison des quartiers neufs : sa nappe s'ouvre, il y passe avec ceux qui le suivent.
  const house = isHouse(home);
  if (house) takeFloor(ctx, unit, { type: 'take_floor', towerId: home.towerId!, floor: 0, by: way === 'fenetre' ? 'cour' : 'porte' });
  swing(ctx.state, home);
  if (active.alarm === 'armee') active.memo.alarme_a = ctx.state.time.now + HOMES.alarm.delay;
  // Le battant résonne dedans : ceux qui y vivent l'entendent.
  makeNoise(ctx, way === 'fenetre' ? (house ? windowSill(home) : home.windowOutside) : callSpot(home), HOMES.entry[way].noise, unit.id, way === 'fenetre' ? 'fenetre' : 'porte');
  populateHome(ctx, home.id);
  postInside(ctx, home);
  noteEntry(ctx, home.id, way);
  ctx.emit({ type: 'home_entered', homeId: home.id, way, unitId: unit.id });
}

// ---------------------------------------------------------------------------
// Sortie par la fenêtre. La grille reste fermée : ni habitant ni policier ne passe par là.
// ---------------------------------------------------------------------------

/** De l'intérieur, le loquet s'ouvre aussi vite qu'une porte avec sa clé. */
const latchTime = (): number => HOMES.entry.cle.time;

export function startWindowExit(ctx: SimContext, active: ActiveHome, unit: Unit): void {
  setTask(ctx, active, 'entree', 0, unit, latchTime(), 0);
  active.memo.entree = 'fenetre';
}

/** Dehors, sous la fenêtre. Une voiture garée là le décale à côté, jamais dedans. */
function climbOut(ctx: SimContext, home: HomeDef, unit: Unit): void {
  const { state } = ctx;
  unit.pos = freeSpot(state, CITY, home.windowOutside, home.windowOutside, (p) => !inShell(CITY, home, p));
  unit.path = [];
  unit.order = null;
  makeNoise(ctx, home.windowOutside, HOMES.entry.fenetre.noise, unit.id, 'fenetre');
}

/** Ceux qui le suivent et sont près de la fenêtre passent après lui, un par un. Les autres prennent la porte. */
function stepWindowFollowers(ctx: SimContext, mission: MissionState, active: ActiveHome, home: HomeDef, reach: number): void {
  const { memo } = active, { state } = ctx, boss = playerUnit(state), squad = mission.sortie?.squad?.id ?? 'suivre';
  if (memo.par_fenetre !== true || !boss) return;
  const goes = isActive(boss) && !isInside(home, boss.pos) && (squad === 'suivre' || squad === 'repli');
  let turn = true;
  for (const u of mission.units) {
    if (u.faction !== 'equipe' || u === boss) continue;
    const key = `saut_${u.id}`;
    if (!goes || !turn || !isActive(u) || u.vehicleId !== null || u.carrying !== null || !isInside(home, u.pos) || !canReachWindow(state, u, home, reach)) {
      delete memo[key];
      continue;
    }
    turn = false;
    if (state.time.now < Number(memo[key] ??= state.time.now + latchTime())) continue;
    delete memo[key];
    climbOut(ctx, home, u);
  }
}

// ---------------------------------------------------------------------------
// Fouille
// ---------------------------------------------------------------------------

/** Perceuse, sauf si l'habitant a ouvert ce coffre-là lui-même. */
export const needsDrill = (active: ActiveHome, f: Furniture): boolean => f.loot === 'coffre' && active.memo[`coffre_${f.index}`] !== true;

/** L'effraction s'apprend en la pratiquant. Noté au bilan de la sortie, comme les autres compétences. */
export function learn(ctx: SimContext, unit: Unit | null, amount: number): void {
  const man = unit && manById(ctx.state, unit.manId);
  if (!man) return;
  const { xp, levels } = gainXp(ctx, man, 'effraction', amount), line = ctx.state.report?.men.find((l) => l.manId === man.id);
  if (!line) return;
  line.xp.effraction += xp;
  for (let i = 0; i < levels; i++) line.levelUps.push('effraction');
}

export function startSearch(ctx: SimContext, active: ActiveHome, f: Furniture, unit: Unit): void {
  let search = active.searches.find((s) => s.index === f.index);
  if (!search) active.searches.push((search = { index: f.index, progress: 0, opened: false, goods: [] }));
  // Le rendu et le son lisent `coffre` pour montrer la perceuse.
  if (f.loot === 'coffre') active.memo.coffre = !needsDrill(active, f);
  const base = needsDrill(active, f) ? HOMES.search.drillTime : HOMES.lootTables[f.loot!].time;
  setTask(ctx, active, 'fouille', f.index, unit, timeOf(unit, base, f.loot === 'coffre' ? 'effraction' : 'debrouille'), search.progress);
}
export function startCut(ctx: SimContext, active: ActiveHome, unit: Unit): void {
  setTask(ctx, active, 'fouille', ALARM_BOX, unit, timeOf(unit, HOMES.alarm.cutTime, 'effraction'), 0);
}

/** Tirage à l'ouverture. L'argent va dans les poches, les objets attendent dans le meuble. */
function openFurniture(ctx: SimContext, active: ActiveHome, home: HomeDef, f: Furniture): void {
  const { rng, state } = ctx, table = HOMES.lootTables[f.loot!], { valueMult, moneyMult } = HOMES.levels[home.level];
  const search = active.searches.find((s) => s.index === f.index)!;
  search.opened = true;
  search.progress = 1;
  const money = Math.round(rng.int(...table.money) * moneyMult), count = rng.int(...table.count);
  for (let i = 0; i < count; i++) {
    const kind = rng.weighted(table.goods as Record<GoodId, number>);
    search.goods.push({ id: newId(state), kind, value: Math.round(rng.int(...GOODS[kind].value) * valueMult), takenAt: state.time.now });
  }
  if (money) {
    active.taken += money;
    addDirty(ctx, money, 'coup');
  }
  ctx.emit({ type: 'furniture_opened', homeId: home.id, index: f.index, pos: spotOf(home, f), goods: search.goods.map((g) => ({ ...g })), money });
}

export function noteTaken(ctx: SimContext, active: ActiveHome, good: Good, pos: Vec2): void {
  good.takenAt = active.memo.pris_a = ctx.state.time.now;
  active.taken += good.value;
  for (const s of active.searches) s.goods = s.goods.filter((g) => g.id !== good.id);
  ctx.emit({ type: 'good_taken', good: { ...good }, pos });
}

function stepTask(ctx: SimContext, active: ActiveHome, home: HomeDef, reach: number): void {
  const { task, memo } = active;
  if (!task) return;
  const { state } = ctx, unit = unitById(state, task.unitId);
  const furniture = task.kind === 'fouille' && task.index !== ALARM_BOX ? layoutOf(home).furniture[task.index] : null;
  const way = memo.entree as EntryWay;
  const leaving = task.kind === 'entree' && active.enteredBy !== null;
  const at = furniture ? spotOf(home, furniture) : task.kind === 'fouille' ? alarmBox(home) : way === 'fenetre' ? (leaving && isHouse(home) ? windowSill(home) : home.windowOutside) : home.doorOutside;
  const near = unit && isActive(unit) && unit.vehicleId === null
    && (furniture ? canReach(state, unit, home, furniture.rect, reach)
      : leaving ? isInside(home, unit.pos) && canReachWindow(state, unit, home, reach) : reachOf(unit.pos, at) <= reach);
  // S'éloigner, tomber ou se battre interrompt. Ce qui est fait dans un meuble reste fait.
  if (!near || unit.action === 'tire' || unit.action === 'frappe') {
    active.task = null;
    return;
  }
  task.progress = Math.min(1, task.progress + ctx.dt / Math.max(task.duration, ctx.dt));
  if (furniture) active.searches.find((s) => s.index === task.index)!.progress = task.progress;
  if (task.progress < 1 - 1e-9) {
    if (state.time.now < Number(memo.bruit_a)) return;
    memo.bruit_a = state.time.now + rhythm(task.kind);
    if (task.kind === 'entree') makeNoise(ctx, at, HOMES.entry[way].noise, unit.id, way === 'fenetre' ? 'fenetre' : 'porte');
    else if (furniture && needsDrill(active, furniture)) makeNoise(ctx, at, HOMES.search.drillNoise, unit.id, 'outil', active.radio);
    else makeNoise(ctx, at, HOMES.search.noise, unit.id, 'fouille', active.radio);
    return;
  }
  active.task = null;
  if (leaving) {
    memo.par_fenetre = true;
    noteEntry(ctx, home.id, 'fenetre');
    if (isHouse(home)) {
      // La nappe se ferme derrière lui, et le vol se compte.
      makeNoise(ctx, windowSill(home), HOMES.entry.fenetre.noise, unit.id, 'fenetre');
      takeFloor(ctx, unit, { type: 'take_floor', towerId: home.towerId!, floor: null, by: 'cour' });
    } else climbOut(ctx, home, unit);
  } else if (task.kind === 'entree') openHome(ctx, active, home, way, unit);
  else if (furniture) {
    openFurniture(ctx, active, home, furniture);
    learn(ctx, unit, HOMES.xp.furniture);
  }
  else if (active.alarm === 'armee') {
    active.alarm = 'coupee';
    delete memo.alarme_a;
  }
}

// ---------------------------------------------------------------------------
// Alarme et appels
// ---------------------------------------------------------------------------

function callPolice(ctx: SimContext, mission: MissionState, active: ActiveHome, home: HomeDef, delay: number, heat: number): void {
  active.policeAt = callPatrol(ctx, mission, callSpot(home), delay, heat, 'cambriolage');
  goLoud(ctx, mission);
}

function stepAlarm(ctx: SimContext, mission: MissionState, active: ActiveHome, home: HomeDef): void {
  const { memo } = active, { now } = ctx.state.time;
  if (active.alarm === 'armee' && typeof memo.alarme_a === 'number') {
    // La main dans le boîtier, le compte à rebours s'arrête.
    if (active.task?.kind === 'fouille' && active.task.index === ALARM_BOX) memo.alarme_a += ctx.dt;
    else if (now >= memo.alarme_a) {
      active.alarm = 'sonne';
      delete memo.alarme_a;
      callPolice(ctx, mission, active, home, policeDelay(home), HOMES.heat.alarm);
      ctx.emit({ type: 'home_alarm', homeId: home.id, pos: { ...callSpot(home) }, policeAt: active.policeAt! });
    }
  }
  // Le vrai trajet de la patrouille fait foi : un tir a pu la presser.
  const due = mission.memo.police_a;
  if (active.policeAt !== null && active.policeAt > now && typeof due === 'number') {
    const at = now + due - mission.elapsed;
    if (Math.abs(at - active.policeAt) > 0.2) active.policeAt = at;
  }
}

/** Cet appel parle de ce logement : passé du même immeuble ou du pas de sa porte, ou par un témoin de l'équipe assez proche de l'entrée. */
function isAbout(state: GameState, home: HomeDef, callerId: EntityId, at: Vec2): boolean {
  const tower = towerAt(CITY, at);
  return (tower !== null && tower.id === home.towerId) || gapTo(CITY, home, at) <= DOORSTEP || (sawIt(state, callerId) && gap(home.doorOutside, at) <= CRIME.cases.witnessRange);
}
/** Appels aboutis et coffre ouvert sous la menace. Hors de la maison active, la patrouille va là d'où vient l'appel. */
function readCalls(ctx: SimContext, mission: MissionState, events: readonly GameEvent[]): void {
  const { active } = ctx.state.homes, home = active && homeDef(active.homeId);
  for (const e of events) {
    if (e.type === 'demand_met') {
      if (!active || !home || e.what !== 'coffre' || !inShell(CITY, home, e.pos)) continue;
      // Il est devant celui qu'il vient d'ouvrir : les autres restent fermés.
      const near = (f: Furniture) => rectDistance(toHome(CITY, home, e.pos), f.rect);
      const [safe] = layoutOf(home).furniture.filter((f) => needsDrill(active, f)).sort((a, b) => near(a) - near(b));
      if (safe) active.memo[`coffre_${safe.index}`] = active.memo.coffre = true;
    } else if (e.type === 'call_stopped' && e.done) {
      if (mission.memo[`appel_${e.unitId}`] === true) continue;
      mission.memo[`appel_${e.unitId}`] = true;
      if (active && home && isAbout(ctx.state, home, e.unitId, e.pos)) active.memo.appele = true;
      if (active && home && gapTo(CITY, home, e.pos) <= DOORSTEP) callPolice(ctx, mission, active, home, HOMES.alarm.callDelay, callHeat(ctx, e.pos, HOMES.heat.seen));
      else {
        callPatrol(ctx, mission, e.pos, NPC.call.policeDelay, callHeat(ctx, e.pos, HOMES.heat.seen));
        goLoud(ctx, mission);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Fermeture
// ---------------------------------------------------------------------------

/** Quelqu'un de l'équipe, même à terre, est dedans ou sur le seuil. */
function isManned(mission: MissionState, active: ActiveHome, home: HomeDef): boolean {
  const doors = !hasWindow(home) ? [home.doorOutside] : active.enteredBy === null || active.enteredBy === 'fenetre' || active.memo.par_fenetre === true ? [home.doorOutside, home.windowOutside] : [home.doorOutside];
  return mission.units.some((u) => u.faction === 'equipe' && (u.life === 'actif' || u.life === 'a_terre')
    && (inShell(CITY, home, u.pos) || (u.vehicleId === null && doors.some((d) => reachOf(u.pos, d) <= DOORSTEP))));
}

function closeHome(ctx: SimContext, mission: MissionState | null, active: ActiveHome, home: HomeDef | null, later = false): void {
  const { state } = ctx;
  state.homes.active = null;
  if (!home || active.enteredBy === null) return;
  swing(state, home);
  for (const u of mission?.units ?? []) {
    // Policiers et hommes du gang entrés dans une maison des quartiers neufs : `takeFloor` les y laisse, ils ressortent d'eux-mêmes.
    if (u.faction === 'equipe' || !isActive(u) || !inShell(CITY, home, u.pos) || (isHouse(home) && u.faction !== 'civil')) continue;
    // Personne n'est resté pour couper son appel : il aboutit.
    const call = state.npc.minds[u.id]?.call;
    if (call && mission && !mission.outcome && mission.memo[`appel_${u.id}`] !== true) {
      mission.memo[`appel_${u.id}`] = true;
      active.memo.appele = true;
      callPatrol(ctx, mission, callSpot(home), Math.max(0, call.endsAt - state.time.now) + HOMES.alarm.callDelay, callHeat(ctx, u.pos, HOMES.heat.seen), 'cambriolage');
    }
    u.life = 'parti';
    ctx.emit({ type: 'unit_left', unitId: u.id, faction: u.faction, pos: { ...u.pos } });
  }
  if (active.searches.some((s) => s.opened)) {
    markRobbed(ctx, home.id, active.alarm === 'sonne');
    // Il faut en ressortir debout pour en tirer une leçon.
    const boss = mission && playerUnit(state);
    if (boss && isActive(boss)) learn(ctx, boss, HOMES.xp.home);
  }
  // Pour les statistiques : ni alarme, ni appel. `active` n'existe plus quand `economy` lit l'événement.
  if (mission) mission.memo.vol_discret = active.alarm !== 'sonne' && active.policeAt === null && active.memo.appele !== true;
  if (later && mission) Object.assign(mission.memo, { quitte: home.id, quitte_pris: active.taken });
  else ctx.emit({ type: 'home_left', homeId: home.id, taken: active.taken });
}
/** Ce qu'une commande émet n'est lu ni par l'enquête, ni par les habitants, ni par les comptes : le vol fini par `take_floor` s'annonce au pas suivant. */
export function announceLeft(ctx: SimContext, { memo }: MissionState): void {
  if (typeof memo.quitte !== 'string') return;
  ctx.emit({ type: 'home_left', homeId: memo.quitte, taken: Number(memo.quitte_pris) });
  delete memo.quitte;
  delete memo.quitte_pris;
}
/** Fin de sortie : retour, hôpital ou arrestation. `later` : depuis une commande, voir `announceLeft`. */
export function leaveHome(ctx: SimContext, later = false): void {
  const { homes, mission } = ctx.state;
  homes.scoutingId = null;
  if (homes.active) closeHome(ctx, mission, homes.active, homeDef(homes.active.homeId), later);
}

export function stepActive(ctx: SimContext, mission: MissionState, reach: number): void {
  const { homes, time } = ctx.state;
  // `closeHome` et l'alarme émettent pendant la lecture.
  readCalls(ctx, mission, ctx.events.slice());
  const { active } = homes, home = active && homeDef(active.homeId);
  if (!active) return;
  if (!home) { homes.active = null; return; }
  if (typeof active.memo.claque === 'number') {
    makeNoise(ctx, home.doorOutside, HOMES.entry.force.noise, active.memo.claque, 'outil');
    delete active.memo.claque;
  }
  if (typeof active.memo.rate === 'number') {
    // Le battant résonne côté pièce : celui qui est juste derrière la porte l'entend sans mur entre eux.
    makeNoise(ctx, alarmBox(home), HOMES.entry.crochetage.noise, active.memo.rate, 'outil');
    delete active.memo.rate;
  }
  stepTask(ctx, active, home, reach);
  // Sorti d'une maison des quartiers neufs par la fenêtre : elle vient de se fermer.
  if (homes.active !== active) return;
  const unit = playerUnit(ctx.state);
  if (active.lock && (!unit || !isActive(unit) || reachOf(unit.pos, home.doorOutside) > reach)) active.lock = null;
  if (active.enteredBy === null) {
    if (!active.lock && !active.task && !isManned(mission, active, home)) homes.active = null;
    return;
  }
  stepAlarm(ctx, mission, active, home);
  stepWindowFollowers(ctx, mission, active, home, reach);
  // Invité, la porte reste ouverte tant qu'il est à l'étage.
  if (isManned(mission, active, home) || isInvited(ctx.state, home.id)) { delete active.memo.ferme_a; return; }
  // Un policier entré derrière l'équipe ressort d'abord : la maison ne se referme pas sous ses yeux.
  const intruders = mission.units.some((u) => isActive(u) && (u.faction === 'police' || u.faction === 'gang') && inShell(CITY, home, u.pos));
  if (intruders && time.now < Number(active.memo.ferme_a ??= time.now + CLEAR_OUT)) return;
  closeHome(ctx, mission, active, home);
}

/** L'observation avance tant que la maison est en vue ; plus vite à couvert ou depuis une voiture. */
export function stepScouting(ctx: SimContext): void {
  const { homes } = ctx.state;
  if (homes.scoutingId === null) return;
  const unit = playerUnit(ctx.state), home = homeDef(homes.scoutingId);
  if (!home || !unit || !isActive(unit) || gapTo(CITY, home, unit.pos) > HOMES.scout.range) {
    homes.scoutingId = null;
    return;
  }
  if (!inView(ctx.state, unit, home)) return;
  const quiet = unit.crouched || unit.vehicleId !== null;
  scout(ctx, home.id, HOMES.scout.perSecond * (quiet ? HOMES.scout.hiddenMult : 1) * ctx.dt);
  if (homeState(ctx.state, home.id).scouted >= 1) homes.scoutingId = null;
}
/** Il voit la porte ou la fenêtre. */
export function inView(state: GameState, unit: Unit, home: HomeDef): boolean {
  return lineOfSight(state, CITY, unit.pos, home.doorOutside) || (hasWindow(home) && lineOfSight(state, CITY, unit.pos, home.windowOutside));
}
