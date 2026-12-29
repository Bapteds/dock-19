/**
 * Entrer dans un immeuble, changer d'étage, ressortir. Propriétaire : dev-monde. La nappe elle-même est dans `world/sheet.ts`.
 * L'étage change avec le personnage : ses hommes à portée vont avec lui, les autres le rejoignent par `trips.ts`. Policiers et ennemis restent à leur étage
 * jusqu'à ce que `ai` les envoie ailleurs ; les habitants rentrent chez eux.
 */
import { HOMES, PLAYER } from '../../../data';
import { clockOf } from '../../city';
import { leaveFloor } from '../../npc';
import { distance, isActive, isUpstairs } from '../../query';
import { playerUnit } from '../../player/move';
import type { GameState, HomeCommand, Interaction, RejectReason, SimContext, TowerDef, TowerState, Unit, Vec2 } from '../../types';
import { CITY } from '../city';
import { floorName, floorOf, houseId, sheetOf, towerById } from '../sheet';
import { announceLeft, leaveHome } from './active';
import { doorState } from './doors';
import { homeDef, makeNoise } from './facts';
import { reachOf } from './flats';
import { checkTowerEntry, opensTower } from './hall';
import { isVenueOpen, venueById } from '../venue/facts';
import { closeCoup, hasSideDoor, openCoup } from '../coups';
import { releaseInside } from './watch';
import { foolChasers, isHolding, passageOf, place, redirectTeam, startTrip, stayBehind } from './trips';

type Take = Extract<HomeCommand, { type: 'take_floor' }>;
/** Un homme plus près que cela entre avec lui, en mètres. */
const TOGETHER = 9;
const REACH = PLAYER.interactDistance;

/** Où l'on se tient pour cette commande, ou null si ce passage n'existe pas là. */
function doorway(state: GameState, c: Take): { tower: TowerDef; at: Vec2 } | null {
  const tower = towerById(CITY, c.towerId), open = sheetOf(state, CITY);
  if (!tower || (open && open.tower !== tower)) return null;
  // Une maison : on y entre, et on en sort par la fenêtre, avec `enter_home`. Seule sa porte, du dedans, se prend ici.
  if (tower.house && !(open && c.by === 'porte')) return null;
  // Par derrière : seulement là où un coup attend.
  if (!open) return c.floor !== 0 ? null : c.by === 'porte' ? { tower, at: tower.door } : c.by === 'cour' && hasSideDoor({ state, map: CITY }, tower) ? { tower, at: tower.yard! } : null;
  const { plan, sheet } = open, at = passageOf(tower, plan, c.by);
  if (!at) return null;
  // La porte, la cour et l'échelle mènent dehors, et nulle part ailleurs.
  if (c.by !== 'ascenseur' && c.by !== 'escalier') return c.floor === null ? { tower, at } : null;
  if (c.floor === null || c.floor === sheet.floor || c.floor < 0 || c.floor > tower.floors || !Number.isInteger(c.floor)) return null;
  // L'escalier se monte un étage à la fois.
  if (c.by === 'escalier' && Math.abs(c.floor - sheet.floor) !== 1) return null;
  return { tower, at };
}

export function checkFloor(state: GameState, unit: Unit, c: Take): RejectReason | null {
  if (unit.vehicleId !== null) return 'pas_au_calme';
  const way = doorway(state, c);
  if (!way) return 'introuvable';
  // Une serrure ou un meuble en main : le lâcher d'abord. Un vol commencé n'empêche pas de fuir.
  const { active, hall, sheet } = state.homes;
  if (hall || active?.lock || active?.task) return 'pas_au_calme';
  if (reachOf(unit.pos, way.at) > REACH) return 'hors_de_portee';
  if (!sheet) return c.by === 'porte' && towerDoor(state, way.tower) === 'fermee' && !opensTower(state, way.tower.id) ? 'verrouille' : null;
  // Le gardien l'a refoulé : tant qu'il est debout, on ne monte pas.
  return sheet.floor === 0 && c.floor !== null && (state.homes.towers?.[way.tower.id]?.guardUntil ?? 0) > state.time.now
    && state.mission!.units.some((u) => u.ai?.role === 'concierge' && isActive(u)) ? 'en_vue' : null;
}

/** L'ascenseur s'entend au départ et à l'arrivée. */
const ride = (ctx: SimContext, unit: Unit): void => makeNoise(ctx, unit.pos, HOMES.tower.lift.noise, unit.id, 'ascenseur');

export function takeFloor(ctx: SimContext, unit: Unit, c: Take): void {
  const { state, map } = ctx, { homes, mission } = state, tower = towerById(map, c.towerId)!, from = floorOf(unit.pos), start = unit.pos;
  const near = (u: Unit) => distance(u.pos, start) <= TOGETHER, isIn = (u: Unit) => u !== unit && (u.life === 'actif' || u.life === 'a_terre');
  // Le logement se referme derrière lui, butin compté. La police appelée vient quand même.
  // Celle où il entre à l'instant, elle, vient de s'ouvrir (`active.openHome`).
  if (from !== null || homeDef(homes.active?.homeId ?? null)?.towerId !== tower.id) leaveHome(ctx, true);
  if (from !== null && c.by === 'ascenseur') ride(ctx, unit);
  // En « tenir », ses hommes gardent leur place, même tout près. Celui qui porte un blessé suit quand même.
  const holding = isHolding(state), stays = (u: Unit) => holding && u.carrying === null && u.carriedBy === null;
  let group: Unit[] = [];
  if (from === null) { if (!holding) group = mission!.units.filter((u) => isIn(u) && u.faction === 'equipe' && isActive(u) && u.vehicleId === null && !isUpstairs(u.pos) && u.order === null && near(u)); } else {
    releaseInside(ctx);
    closeCoup(ctx);
    // L'étage se ferme derrière lui : personne n'y reste dans `mission.units`, sauf les corps et ceux qui sont à terre.
    const here = mission!.units.filter((u) => isIn(u) && floorOf(u.pos) === from);
    group = here.filter((u) => u.faction === 'equipe' && !stays(u) && (near(u) || !startTrip(ctx, u, c.floor, c.by, 'equipe')));
    for (const u of here) if ((u.faction === 'gang' || u.faction === 'police') && isActive(u)) stayBehind(ctx, u, tower.id, 'poursuite');
    for (const u of here) if (u.faction === 'equipe' && stays(u) && isActive(u)) stayBehind(ctx, u, tower.id, 'equipe');
    // Les secours finissent leur travail à cet étage ; `crime` les fait redescendre.
    const rescue = (u: Unit) => u.ai?.role === 'secours';
    for (const u of here) if (u.faction === 'civil' && rescue(u) && isActive(u)) stayBehind(ctx, u, tower.id, 'appel');
    const locals = here.filter((u) => u.faction === 'civil' && !rescue(u) && isActive(u));
    // Habitants et gardien retournent à leur vie en données.
    if (locals.length) leaveFloor(ctx, locals);
  }
  if (c.floor === null) { delete homes.sheet; foolChasers(ctx, tower.id); }
  else {
    homes.sheet = { towerId: tower.id, floor: c.floor, revision: 0 };
    redirectTeam(ctx, tower.id, c.floor);
  }
  const at = passageOf(tower, c.floor === null ? null : sheetOf(state, map)!.plan, c.by)!;
  // Lui d'abord : les autres se rangent autour.
  for (const u of [unit, ...group]) place(ctx, u, at);
  if (from === null) openCoup(ctx);
  if (c.by === 'ascenseur') ride(ctx, unit);
  // Entendue au pas suivant, comme la fin du vol.
  if (c.by === 'echelle') mission!.memo.echelle = true;
  ctx.emit({ type: 'floor_changed', towerId: tower.id, from, to: c.floor, by: c.by });
}

// ---------------------------------------------------------------------------
// Porte de la rue
// ---------------------------------------------------------------------------

/** Ouverte le jour, ou aux heures du lieu. Sinon fermée, sauf forcée, crochetée ou tenue par un habitant. */
export function towerDoor(state: GameState, tower: TowerDef): 'ouverte' | 'fermee' | 'forcee' {
  if (tower.house) {
    const id = houseId(tower.id), door = doorState(state, id), { active } = state.homes;
    return door === 'fermee' && active?.homeId === id && active.enteredBy !== null ? 'ouverte' : door;
  }
  const marks = state.homes.towers?.[tower.id], { now } = state.time;
  if ((marks?.brokenUntil ?? 0) > now) return 'forcee';
  return (tower.venue ? isVenueOpen(state, tower.id) : !atNight(state)) || (marks?.openUntil ?? 0) > now ? 'ouverte' : 'fermee';
}
/** Ce qui a changé dans cet immeuble, pour y écrire. */
export const towerMarks = (state: GameState, towerId: string): TowerState => ((state.homes.towers ??= {})[towerId] ??= {});
/** Un habitant passe la porte : elle reste ouverte derrière lui, le temps de le suivre. Sans effet de jour. */
export function holdDoor(ctx: SimContext, towerId: string): void {
  const { state, map } = ctx, tower = towerById(map, towerId);
  if (!tower || tower.venue || tower.house || !atNight(state)) return;
  const shut = towerDoor(state, tower) === 'fermee', marks = towerMarks(state, towerId);
  marks.openUntil = Math.max(marks.openUntil ?? 0, state.time.now + HOMES.tower.door.followSeconds);
  if (shut) ctx.emit({ type: 'tower_door', towerId, pos: { ...tower.door }, change: 'suivie' });
}
const atNight = (state: GameState): boolean => { const { from, to } = HOMES.tower.night, { hour } = clockOf(state.time.now); return hour >= from || hour < to; };

/** Pas entre deux regards : une seconde. */
const PERIOD = 20;
/** Oublie ce qui est passé : seul ce qui diffère du neuf reste en mémoire. */
export function stepTowers(ctx: SimContext): void {
  const { homes: { towers }, time } = ctx.state;
  if (!towers || time.tick % PERIOD) return;
  for (const id in towers) {
    const marks = towers[id];
    if (marks.brokenUntil !== undefined && marks.brokenUntil <= time.now) {
      delete marks.brokenUntil;
      const tower = towerById(ctx.map, id);
      if (tower) ctx.emit({ type: 'tower_door', towerId: id, pos: { ...tower.door }, change: 'reparee' });
    }
    if (marks.openUntil !== undefined && marks.openUntil <= time.now) delete marks.openUntil;
    if (marks.guardUntil !== undefined && marks.guardUntil <= time.now) delete marks.guardUntil;
    if (!Object.keys(marks).length) delete towers[id];
  }
  if (!Object.keys(towers).length) delete ctx.state.homes.towers;
}

/** Devant les boîtes aux lettres, à cette distance, il lit les noms. */
const READING = 1.5;
/** Une fois par seconde à l'étage : les noms lus dans le hall. Ses hommes restés dans la rue le rejoignent par `ai`. */
function stepInside(ctx: SimContext, tower: TowerDef, me: Unit): void {
  const { state, map } = ctx, { hall } = sheetOf(state, map)!.plan;
  if (hall && distance(me.pos, hall.boxes) <= READING && !state.homes.towers?.[tower.id]?.namesRead) towerMarks(state, tower.id).namesRead = true;
}

/** L'étage n'existe que tant que le personnage y est : fin de sortie, arrestation ou accident, tout se referme et chacun retrouve la rue. */
export function stepSheet(ctx: SimContext): void {
  const outing = ctx.state.mission, climber = outing?.memo.echelle === true ? playerUnit(ctx.state) : null;
  if (outing) { announceLeft(ctx, outing); delete outing.memo.echelle; }
  if (climber) makeNoise(ctx, climber.pos, HOMES.tower.ladder.noise, climber.id, 'echelle');
  const { homes, mission } = ctx.state, { sheet } = homes;
  if (!sheet) return;
  const me = playerUnit(ctx.state), tower = towerById(ctx.map, sheet.towerId);
  if (tower && mission?.sortie?.player && !mission.outcome && me && floorOf(me.pos) === sheet.floor) {
    if (ctx.state.time.tick % PERIOD === 0) stepInside(ctx, tower, me);
    return;
  }
  // Le logement ouvert se referme avec l'étage.
  if (homes.active && homeDef(homes.active.homeId)?.towerId === sheet.towerId) leaveHome(ctx);
  delete homes.sheet;
  for (const u of mission?.units ?? []) if (isUpstairs(u.pos) && u.life !== 'mort' && u.life !== 'parti') { if (tower) place(ctx, u, tower.door); else delete u.pos.level; }
}

export function floorInteractions(state: GameState, unit: Unit): Interaction[] {
  const found: Interaction[] = [];
  const add = (label: string, at: Vec2, command: Take) => { if (distance(unit.pos, at) <= REACH) found.push({ id: `immeuble:${command.towerId}:${command.by}:${command.floor}`, label, pos: { x: at.x, z: at.z }, command, reason: checkFloor(state, unit, command) }); };
  const open = sheetOf(state, CITY);
  if (!open) {
    for (const t of CITY.towers) {
      if (t.yard && reachOf(unit.pos, t.yard) <= REACH && hasSideDoor({ state, map: CITY }, t)) add('Entrer par derrière', t.yard, { type: 'take_floor', towerId: t.id, floor: 0, by: 'cour' });
      // La porte d'une maison : voir `homeInteractions`.
      if (t.house || reachOf(unit.pos, t.door) > REACH) continue;
      const { hall } = state.homes, pos = { ...t.door };
      if (hall) {
        if (hall.lock) found.push({ id: `immeuble:${t.id}:appui`, label: 'Tourner', pos, command: { type: 'lock_try' }, reason: null });
        found.push({ id: `immeuble:${t.id}:arret`, label: 'Arrêter', pos, command: { type: 'stop_task' }, reason: null });
      } else if (towerDoor(state, t) !== 'fermee' || opensTower(state, t.id)) add(t.venue ? `Entrer : ${venueById(CITY, t.id)?.name}` : "Entrer dans l'immeuble", t.door, { type: 'take_floor', towerId: t.id, floor: 0, by: 'porte' });
      else for (const [way, label] of [['crochetage', `Crocheter la porte${t.venue ? '' : " de l'immeuble"}`], ['force', `Forcer la porte${t.venue ? '' : " de l'immeuble"}`]] as const) {
        const command: HomeCommand = { type: 'enter_home', homeId: t.id, way };
        found.push({ id: `immeuble:${t.id}:${way}`, label, pos, command, reason: unit.vehicleId === null ? checkTowerEntry(state, unit, command) : 'personnage_indisponible' });
      }
    }
    return found;
  }
  const { tower, plan, sheet: { floor } } = open, towerId = tower.id;
  if (plan.exit) add(tower.venue || tower.house ? 'Sortir' : "Sortir de l'immeuble", plan.exit.at, { type: 'take_floor', towerId, floor: null, by: 'porte' });
  if (plan.back) add(tower.venue ? 'Sortir par derrière' : 'Sortir par la cour', plan.back.at, { type: 'take_floor', towerId, floor: null, by: 'cour' });
  if (plan.ladder) add("Descendre par l'échelle", plan.ladder.at, { type: 'take_floor', towerId, floor: null, by: 'echelle' });
  if (floor < tower.floors) add(`Monter à pied : ${floorName(floor + 1)}`, plan.stairs.at, { type: 'take_floor', towerId, floor: floor + 1, by: 'escalier' });
  if (floor > 0) add(`Descendre à pied : ${floorName(floor - 1)}`, plan.stairs.at, { type: 'take_floor', towerId, floor: floor - 1, by: 'escalier' });
  for (let f = tower.floors; f >= 0; f--) if (f !== floor) add(`Ascenseur : ${floorName(f)}`, plan.lift.at, { type: 'take_floor', towerId, floor: f, by: 'ascenseur' });
  for (const { id, home, open: opens } of plan.flats) {
    if (opens || distance(unit.pos, home.doorOutside) > REACH / 2) continue;
    found.push({ id: `immeuble:${id}`, label: 'Personne ne répond', pos: { x: home.doorOutside.x, z: home.doorOutside.z }, command: { type: 'enter_home', homeId: id, way: 'cle' }, reason: 'verrouille' });
  }
  return found;
}
