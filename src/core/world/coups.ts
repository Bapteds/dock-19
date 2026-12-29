/**
 * Les trois gros coups : leurs gardes, et ce qui se joue dans une nappe (la banque, la vente). Propriétaire : dev-monde. Le déroulé commun est dans
 * `sites.ts`, les places dans `stages.ts`. Dans une nappe, tout naît quand le personnage entre et se referme quand il sort : elle n'existe que tant qu'il y est.
 *
 * `mission.memo`, par coup : `pose_<coup>` (garni pour cette visite), `garni_`, `gardes_`, `gardes_battus_` comme les autres, `feu_<coup>` (ses gardes se
 * battent jusqu'à cette heure), `ronde_<coup>` et `pause_<coup>` (celui qui marche), `porte_<coup>` (id de la porte du coffre).
 */
import { ACTIONS, LOOT } from '../../data';
import { fight } from '../contracts/fight';
import { stay } from '../contracts/common';
import { playerUnit } from '../player/move';
import { cellCenter, distance, inRect, INSIDE, isActive, isUpstairs, toCell, unitById } from '../query';
import type { Cell, MissionState, SimContext, SiteDef, TowerDef, Unit } from '../types';
import { freeSpot, lineOfSight } from './geometry';
import { placeGuard, walkTo } from './home/watch';
import { INDOOR, spot, stageOf } from './stages';
import { addContainer, goLoud } from './missions';
import { removeContainers, removeUnits } from './population';
import { guardIds } from './reserve';
import { isDue, RULES, siteSpot, startAlarm } from './sites';
import { ontoPlan, sheetLayout, sheetOf, towerById } from './sheet';
import { isHidden, roomFor, squadList } from './spawn';
import { startAction } from './sortie';
import { planCells } from './venue/layout';

/** Pas entre deux regards : une demi-seconde. Chaque garde décide à son tour, jamais tous au même pas. */
const PERIOD = 10;
/** En mètres : ce qu'un garde voit devant lui dedans et dehors, ce qu'il sent dans son dos, ce qu'un invité remarque, et jusqu'où l'on poursuit dehors. */
const SEE = 12, OUTDOORS = 20, FEEL = 2.5, GUEST = 9, CHASE = 40;
/** Demi-angle du regard, en radians. */
const CONE = 1.2;
/** En secondes : ils se calment après, et s'arrêtent à chaque étape de la ronde. */
const CALM = 20, PAUSE = 4;

const towerOf = (ctx: SimContext, site: SiteDef): TowerDef => towerById(ctx.map, site.towerId)!;
/** Le coup garni dans la nappe où se trouve le personnage. */
export function siteInside({ state, map }: Pick<SimContext, 'state' | 'map'>): SiteDef | null {
  const { sheet } = state.homes, me = playerUnit(state);
  const site = sheet?.floor === 0 && me && isUpstairs(me.pos) ? map.sites.find((s) => s.towerId === sheet.towerId) : undefined;
  return site && state.mission?.memo[`pose_${site.id}`] === true ? site : null;
}
/** Porte de derrière, du dehors : seulement pour un coup à prendre, dans un lieu qui en a une. */
export const hasSideDoor = (ctx: Pick<SimContext, 'state' | 'map'>, tower: TowerDef): boolean =>
  tower.yard !== undefined && ctx.map.sites.some((s) => s.towerId === tower.id && isDue(ctx.state, s) && ctx.state.mission?.kind === 'sortie');

/** Il vient d'entrer : gardes à leur poste, lots sur leur socle. Rien si le coup n'est pas à prendre. */
export function openCoup(ctx: SimContext): void {
  const { state, map } = ctx, { sheet } = state.homes, { mission } = state;
  const site = sheet?.floor === 0 ? map.sites.find((s) => s.towerId === sheet.towerId) : undefined;
  if (!site || !mission?.sortie?.player || mission.kind !== 'sortie' || !isDue(state, site)) return;
  const { memo } = mission, { id } = site, due = state.sites[id].availableAt, tower = towerOf(ctx, site), { door, guards } = INDOOR[id]!, rule = RULES[id];
  if (memo[`garni_${id}`] !== due) {
    memo[`gardes_battus_${id}`] = 0;
    delete memo[rule.bell];
    delete memo[`feu_${id}`];
  }
  Object.assign(memo, { [`garni_${id}`]: due, [`pose_${id}`]: true, [`ronde_${id}`]: 0, [`pause_${id}`]: 0 });
  clearBoxes(mission);
  // La salle est fermée : ses casiers ne paraissent qu'une fois la porte ouverte.
  if (door) {
    addContainer(ctx, mission, 'coffre_fort', toCell(spot(tower, door)), null, ACTIONS.coffre_banque.doorTime);
    memo[`porte_${id}`] = mission.containers.at(-1)!.id;
  } else for (const p of INDOOR[id]!.boxes.slice(0, rule.stock)) addContainer(ctx, mission, rule.box, toCell(spot(tower, p)), null, LOOT.sources[rule.box].openTime);
  const squad = squadList(ACTIONS[rule.kind].guards).slice(Number(memo[`gardes_battus_${id}`])), exit = sheetLayout(tower, 0).exit!.at;
  const n = Math.min(squad.length, guards.length, roomFor(ctx, mission, squad.length)), ids: number[] = [];
  for (let i = 0; i < n; i++) {
    const at = freeSpot(state, map, spot(tower, guards[i]), exit), u = placeGuard(ctx, mission, squad[i], at, at, exit);
    ids.push(u.id);
  }
  memo[`gardes_${id}`] = ids.join(',');
}
const clearBoxes = (mission: MissionState): void => removeContainers(mission, (c) => c.cell.level !== undefined && c.unitId === null);

/** Il sort : les gardes calmes reprennent leur journée, les autres le suivent (`takeFloor`). Le reste est rangé au pas suivant, l'action finie. */
export function closeCoup(ctx: SimContext): void {
  const { state } = ctx, { mission } = state, site = siteInside(ctx);
  if (!mission || !site || angry(ctx, mission, site)) return;
  removeUnits(mission, new Set(guardIds(mission, site.id).filter((id) => { const u = unitById(state, id); return u !== null && isActive(u) && isUpstairs(u.pos); })));
}

const angry = ({ state }: SimContext, mission: MissionState, site: SiteDef): boolean => Number(mission.memo[`feu_${site.id}`] ?? 0) > state.time.now;
function rouse(ctx: SimContext, mission: MissionState, site: SiteDef): void {
  const { memo } = mission, fresh = !angry(ctx, mission, site);
  memo[`feu_${site.id}`] = ctx.state.time.now + CALM;
  if (!fresh) return;
  goLoud(ctx, mission);
  begin(ctx, mission, site);
  // À la banque, elle attend que la salle s'ouvre.
  if (site.id !== 'coffre_banque') startAlarm(ctx, mission, site);
}
function begin(ctx: SimContext, mission: MissionState, site: SiteDef): void {
  if (mission.kind === 'sortie') startAction(ctx, mission, RULES[site.id].kind, site.streetId, siteSpot(site));
}

/** Un pas : ce que voient les gardes et les invités, et la porte du coffre. */
export function stepCoups(ctx: SimContext, mission: MissionState): void {
  const { state, map } = ctx, { memo } = mission, site = siteInside(ctx);
  for (const e of ctx.lastEvents) {
    if (e.type !== 'shot' || e.faction !== 'equipe') continue;
    const heard = (e.from.level ?? 0) >= INSIDE ? site : map.sites.find((s) => s.outdoor && inRect(e.from, s.interior) && guardIds(mission, s.id).length);
    if (heard) rouse(ctx, mission, heard);
  }
  if (site?.id === 'coffre_banque') openVault(ctx, mission, site);
  for (const s of map.sites) {
    if ((!s.towerId && !s.outdoor) || memo[`gardes_${s.id}`] === undefined) continue;
    const rule = RULES[s.id];
    if (s.towerId && s !== site && memo[`pose_${s.id}`] === true && mission.kind !== rule.kind) {
      delete memo[`pose_${s.id}`];
      delete memo[`porte_${s.id}`];
      if (!sheetOf(state, map)) clearBoxes(mission);
    }
    const guards = guardIds(mission, s.id).map((id) => unitById(state, id)).filter((u): u is Unit => u !== null && isActive(u));
    if (guards.length) stepGuards(ctx, mission, s, guards, s.outdoor || s === site);
  }
}

/** La porte cède : la salle, ses casiers, et la sonnerie. */
function openVault(ctx: SimContext, mission: MissionState, site: SiteDef): void {
  const { state, map } = ctx, { memo } = mission, key = `porte_${site.id}`, box = mission.containers.find((c) => c.id === memo[key]);
  if (!box?.opened || mission.containers.some((c) => c.kind === RULES[site.id].box)) return;
  const tower = towerOf(ctx, site), cells: Cell[] = [], rule = RULES[site.id];
  for (const p of INDOOR[site.id]!.boxes.slice(0, rule.stock)) {
    const at = spot(tower, p);
    cells.push(planCells(tower)(p[0], p[1]));
    addContainer(ctx, mission, rule.box, toCell(at), null, LOOT.sources[rule.box].openTime);
  }
  // Celui qui se tenait contre le mur recule d'un pas.
  for (const u of mission.units) {
    if (!isUpstairs(u.pos) || !isActive(u)) continue;
    const p = ontoPlan(tower, u.pos);
    if (!cells.some((c) => c.cx === Math.floor(p.x) && c.cz === Math.floor(p.z))) continue;
    u.pos = freeSpot(state, map, u.pos, u.pos);
    u.prevPos = { ...u.pos };
    u.path = [];
  }
  startAlarm(ctx, mission, site);
}

// ---------------------------------------------------------------------------
// Gardes
// ---------------------------------------------------------------------------

const same = (a: Unit, b: Unit): boolean => (a.pos.level ?? 0) === (b.pos.level ?? 0);
function sees({ state, map }: SimContext, g: Unit, o: Unit, reach: number): boolean {
  const gap = distance(g.pos, o.pos);
  if (!same(g, o) || gap > reach) return false;
  const turn = Math.atan2(o.pos.x - g.pos.x, o.pos.z - g.pos.z) - g.heading;
  return (gap <= FEEL || Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) <= CONE) && lineOfSight(state, map, g.pos, o.pos);
}
/** Ce qui ne trompe personne : il est là où il ne doit pas, sous une cagoule, l'arme levée, la main sur un lot, ou il vient de frapper. */
function noticed(ctx: SimContext, mission: MissionState, site: SiteDef, guards: readonly Unit[]): boolean {
  const { state, map } = ctx, me = playerUnit(state), { isPrivate } = stageOf(map, site), { box } = RULES[site.id], reach = site.outdoor ? OUTDOORS : SEE;
  let hurt = false;
  for (const g of guards) if (g.hp < g.stats.maxHp && g.memo.touche !== g.hp) { g.memo.touche = g.hp; hurt = true; }
  if (hurt) return true;
  const guests = site.outdoor ? [] : mission.units.filter((u) => u.faction === 'civil' && isActive(u) && isUpstairs(u.pos));
  return mission.units.some((o) => {
    if (o.faction !== 'equipe' || !isActive(o) || !same(o, guards[0])) return false;
    const { order } = o, taking = order?.type === 'ramasser' && mission.containers.some((c) => c.id === order.containerId && c.kind === box && distance(cellCenter(c.cell), o.pos) <= FEEL);
    const plain = !site.outdoor && o === me && (state.player.masked || (state.player.intent.aiming && o.weapon.id !== 'poings'));
    if (!taking && !plain && !isPrivate(o.pos)) return false;
    return guards.some((g) => sees(ctx, g, o, reach)) || (taking && guests.some((g) => sees(ctx, g, o, GUEST)));
  });
}

function stepGuards(ctx: SimContext, mission: MissionState, site: SiteDef, guards: readonly Unit[], here: boolean): void {
  const { state, map } = ctx, turn = state.time.tick % PERIOD, { memo } = mission, { now } = state.time, key = `feu_${site.id}`, stage = stageOf(map, site), isAt = (g: Unit) => site.outdoor === true || isUpstairs(g.pos);
  if (here && !turn && !angry(ctx, mission, site) && noticed(ctx, mission, site, guards)) rouse(ctx, mission, site);
  const loud = angry(ctx, mission, site), walker = guards.find(isAt);
  for (const [i, g] of guards.entries()) {
    if (i % PERIOD !== turn || g.ai?.role !== 'cible' || g.vehicleId !== null) continue;
    const foes = mission.units.filter((o) => o.faction === 'equipe' && isActive(o) && same(o, g));
    if (loud && foes.length) {
      fight(ctx, mission, g, isUpstairs(g.pos) ? null : stage.door, CHASE);
      if (foes.some((o) => distance(o.pos, g.pos) <= CHASE && lineOfSight(state, map, g.pos, o.pos))) memo[key] = Math.max(Number(memo[key]), now + CALM);
      continue;
    }
    g.ai.mode = 'calme';
    if (!isAt(g)) {
      // Il l'a perdu dans la rue : il s'efface dès qu'on ne le voit plus.
      if (isHidden(ctx, mission, g.pos)) removeUnits(mission, new Set([g.id])); else walkTo(ctx, g, stage.door);
    } else if (g === walker) walk(ctx, mission, site, g);
    else if (walkTo(ctx, g, g.ai.home) && g.order?.type !== 'aller') g.heading = Math.atan2(stage.exit.x - g.pos.x, stage.exit.z - g.pos.z);
  }
}
/** Le premier garde fait sa ronde, avec une pause à chaque étape. */
function walk(ctx: SimContext, mission: MissionState, site: SiteDef, g: Unit): void {
  const { memo } = mission, { now } = ctx.state.time, { rounds } = stageOf(ctx.map, site), key = `ronde_${site.id}`, step = Number(memo[key] ?? 0) % rounds.length, to = rounds[step];
  if (now < Number(memo[`pause_${site.id}`] ?? 0)) { stay(ctx, g); return; }
  if (distance(g.pos, to) > 1.8 && walkTo(ctx, g, to)) return;
  memo[key] = (step + 1) % rounds.length;
  memo[`pause_${site.id}`] = now + PAUSE;
}
