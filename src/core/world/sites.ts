/**
 * Coups signature : entrepôt du Port, bijouterie, train de fret, coffre de la banque, vente aux enchères. On entre, on fouille, on ressort.
 * Ici, le déroulé commun et les lieux de la rue. Ceux d'une nappe (`SiteDef.towerId`) se garnissent et se gardent dans `coups.ts`.
 */
import { ACTIONS, GOODS, LOOT, MISSIONS, POLICE, TRAFFIC, type HeistGoods } from '../../data';
import { clockOf } from '../city/clock';
import { rollLoot } from '../economy';
import { cellCenter, inRect, isActive, isUpstairs, newId, rectCenter, unitById } from '../query';
import {
  PLAYER_ID, type ActionKind, type ContainerKind, type EntityId, type GameEvent, type GameState, type Good, type GoodId, type LootContainer, type LootDrop, type MissionOutcome, type MissionState, type ObjectiveId, type SimContext, type SiteDef, type SiteId, type Unit, type Vec2,
} from '../types';
import { CITY } from './city';
import { stepCoups } from './coups';
import { addContainer, goLoud, setObjective } from './missions';
import { addHeat } from './police';
import { placeGuard } from './home/watch';
import { isOccupied, removeContainers, removeUnits } from './population';
import { isEmptied, refuseFull } from './prizes';
import { towerById } from './sheet';
import { startAction } from './sortie';
import { guardIds, isSiteGuard } from './reserve';
import { isHidden, ownTeam, roomFor, spawnEnemy, squadList } from './spawn';
import { nativeGang, teamGap } from './turf';

export type SiteAction = Extract<ActionKind, 'entrepot' | 'bijouterie' | 'train_fret' | 'coffre_banque' | 'vente_encheres'>;
/** `stock` : contenants posés, `goal` : ce qu'il faut en vider. `bell` : note de `mission.memo`, l'instant où la sonnerie fait venir la police `level`, puis false. */
interface Rule { kind: SiteAction; box: Exclude<ContainerKind, 'corps'>; stock: number; goal: number; objective: ObjectiveId; bell: string; delay: number; level: number; goods?: HeistGoods & { sure?: GoodId } }
const { entrepot, bijouterie, train_fret: train, coffre_banque: banque, vente_encheres: vente } = ACTIONS;
export const RULES: Record<SiteId, Rule> = {
  // L'entrepôt n'a pas de sonnerie : ses gardes suffisent.
  entrepot_port: { kind: 'entrepot', box: 'caisse_contrebande', stock: entrepot.crates, goal: entrepot.cratesToWin, objective: 'vider_entrepot', bell: 'alarme_entrepot', delay: 0, level: 0 },
  bijouterie: { kind: 'bijouterie', box: 'vitrine_bijoux', stock: bijouterie.showcases, goal: bijouterie.showcasesToWin, objective: 'vider_vitrines', bell: 'alarme_bijoux', delay: bijouterie.alarmDelay, level: bijouterie.policeLevel },
  train_fret: { kind: 'train_fret', box: 'wagon', stock: train.wagons, goal: train.wagonsToWin, objective: 'fouiller_wagons', bell: 'alarme_train', delay: train.alarmDelay, level: train.policeLevel, goods: train.goods },
  coffre_banque: { kind: 'coffre_banque', box: 'casier_banque', stock: banque.lockers, goal: banque.lockersToWin, objective: 'vider_casiers', bell: 'alarme_banque', delay: banque.alarmDelay, level: banque.policeLevel, goods: banque.goods },
  vente_encheres: { kind: 'vente_encheres', box: 'lot_encheres', stock: vente.lots, goal: vente.lotsToWin, objective: 'prendre_lots', bell: 'alarme_vente', delay: vente.alarmDelay, level: vente.policeLevel, goods: vente.goods },
};
const siteOf = (kind: SiteAction): SiteDef => CITY.sites.find((s) => RULES[s.id].kind === kind)!;
const team = (m: MissionState): Unit[] => ownTeam(m);
export const isSiteAction = (kind: MissionState['kind']): kind is SiteAction => CITY.sites.some((s) => RULES[s.id].kind === kind);
/** Contenant compté par l'action en cours. */
export const isSiteBox = (kind: MissionState['kind'], box: LootContainer): boolean => CITY.sites.some((s) => RULES[s.id].kind === kind && RULES[s.id].box === box.kind);

/** Aux heures du coup. Sans heures : toujours. */
function onTime({ time }: GameState, { hours }: SiteDef): boolean {
  if (!hours) return true;
  const { hour } = clockOf(time.now), [from, to] = hours;
  return from < to ? hour >= from && hour < to : hour >= from || hour < to;
}
/** À prendre maintenant : débloqué, délai passé, à ses heures. */
export const isDue = (state: GameState, site: SiteDef): boolean => state.unlocks.includes(site.id) && state.time.now >= state.sites[site.id].availableAt && onTime(state, site);
/** Où est ce coup, dans la rue : sa porte, celle de l'immeuble, ou le milieu du quai. */
export function siteSpot(site: SiteDef): Vec2 {
  const tower = site.towerId ? towerById(CITY, site.towerId) : null;
  return tower ? { ...tower.door } : site.doors.length ? cellCenter(site.doors[0]) : rectCenter(site.interior);
}
/** Cet homme est-il dans le lieu du coup ? Dans une nappe : à l'étage, il n'y en a qu'une d'ouverte. */
const isInside = (site: SiteDef, u: Unit): boolean => (site.towerId ? isUpstairs(u.pos) : !isUpstairs(u.pos) && inRect(u.pos, site.interior));

export { isSiteGuard };

// ---------------------------------------------------------------------------
// Garnir
// ---------------------------------------------------------------------------

/** Une fois par échéance `availableAt`, hors de vue. Verrouillé : le bâtiment reste vide. */
export function stockSites(ctx: SimContext, mission: MissionState): void {
  const { state, rng } = ctx;
  for (const site of ctx.map.sites) {
    if (site.towerId || !state.unlocks.includes(site.id) || mission.kind === RULES[site.id].kind) continue;
    if (teamGap(mission, site.interior) > TRAFFIC.simpleBeyond) continue;
    const { memo } = mission;
    if (!onTime(state, site)) {
      packUp(ctx, mission, site);
      continue;
    }
    const due = state.sites[site.id].availableAt;
    if (memo[`garni_${site.id}`] === due) {
      postGuards(ctx, mission, site);
      continue;
    }
    if (state.time.now < due || site.spots.some((s) => !isHidden(ctx, mission, cellCenter(s.cell)) || isOccupied(mission, s.cell))) continue;
    memo[`garni_${site.id}`] = due;
    const { box: kind, stock, bell } = RULES[site.id];
    removeContainers(mission, (c) => c.kind === kind);
    removeUnits(mission, new Set(guardIds(mission, site.id).filter((id) => {
      const u = unitById(state, id);
      return u !== null && isActive(u);
    })));
    memo[`gardes_${site.id}`] = '';
    delete memo[bell];
    delete memo[`feu_${site.id}`];
    memo[`gardes_battus_${site.id}`] = 0;
    for (const { cell } of rng.shuffle(site.spots).slice(0, stock)) addContainer(ctx, mission, kind, cell, null, LOOT.sources[kind].openTime);
    postGuards(ctx, mission, site);
  }
}

/** L'heure est passée : tout se range dès qu'on ne le voit plus. Rien à faire pour un lieu qui n'était pas garni. */
function packUp(ctx: SimContext, mission: MissionState, site: SiteDef): void {
  const { memo } = mission, key = `garni_${site.id}`;
  if (memo[key] === undefined) return;
  const guards = guardIds(mission, site.id).map((id) => unitById(ctx.state, id)).filter((u): u is Unit => u !== null && isActive(u));
  if (site.spots.some((s) => !isHidden(ctx, mission, cellCenter(s.cell))) || guards.some((u) => u.ai?.mode === 'combat' || !isHidden(ctx, mission, u.pos))) return;
  removeContainers(mission, (c) => c.kind === RULES[site.id].box);
  removeUnits(mission, new Set(guards.map((u) => u.id)));
  delete memo[key];
  delete memo[`gardes_${site.id}`];
}

/** Pose les gardes manquants. Un garde tombé ne revient pas ; un garde retiré loin de l'équipe, si. */
function postGuards(ctx: SimContext, mission: MissionState, site: SiteDef): void {
  const { memo } = mission;
  const squad = squadList(ACTIONS[RULES[site.id].kind].guards);
  const here = guardIds(mission, site.id);
  const present = here.filter((id) => unitById(ctx.state, id));
  // `gardes_battus_` compte ceux qui ont été battus, corps nettoyés compris.
  const missing = squad.length - Number(memo[`gardes_battus_${site.id}`]) - present.filter((id) => isActive(unitById(ctx.state, id)!)).length;
  if (missing <= 0) return;
  const taken = present.map((id) => unitById(ctx.state, id)!.ai?.home);
  const gang = nativeGang(site.streetId);
  const first = squad.length - missing;
  let added = 0;
  for (let i = 0; i < site.guards.length && added < missing; i++) {
    const post = site.guards[i];
    if (taken.some((p) => p && Math.hypot(p.x - post.x, p.z - post.z) < 1.5) || !isHidden(ctx, mission, post)) continue;
    if (roomFor(ctx, mission, 1, false) < 1) break;
    // Les premiers patrouillent, mais jamais ceux d'une boutique. Au train, ils sont conduits par `coups.ts`.
    const role = site.id === 'entrepot_port' && i % 2 === 0 ? 'patrouille' : 'garde';
    present.push((site.outdoor ? placeGuard(ctx, mission, squad[first + added], post, post, siteSpot(site)) : spawnEnemy(ctx, mission, squad[first + added], role, post, null, siteSpot(site), site.streetId, gang)).id);
    added++;
  }
  memo[`gardes_${site.id}`] = present.join(',');
}

/** Gardes tombés ou enfuis, à lire avant le nettoyage des corps. */
export function noteGuards(ctx: SimContext, mission: MissionState, events: readonly GameEvent[]): void {
  // Les départs sont annoncés par `world` lui-même : on les lit au pas suivant.
  for (const e of [...events, ...ctx.lastEvents]) {
    if (e.type !== 'unit_down' && e.type !== 'unit_died' && e.type !== 'unit_left') continue;
    if (e.faction !== 'gang' || mission.memo[`garde_battu_${e.unitId}`]) continue;
    const site = CITY.sites.find((s) => guardIds(mission, s.id).includes(e.unitId));
    if (!site) continue;
    mission.memo[`garde_battu_${e.unitId}`] = true;
    mission.memo[`gardes_battus_${site.id}`] = Number(mission.memo[`gardes_battus_${site.id}`]) + 1;
  }
}

// ---------------------------------------------------------------------------
// Action
// ---------------------------------------------------------------------------

function begin(ctx: SimContext, mission: MissionState, site: SiteDef): void {
  startAction(ctx, mission, RULES[site.id].kind, site.streetId, siteSpot(site));
}

/** L'entrepôt donne l'alerte dès qu'un garde voit l'équipe dedans. Les trois gros coups : `stepCoups`. */
export function stepSites(ctx: SimContext, mission: MissionState): void {
  stepAlarmBell(ctx, mission);
  stepCoups(ctx, mission);
  if (mission.kind !== 'sortie') return;
  const site = siteOf('entrepot');
  if (mission.memo[`garni_${site.id}`] !== ctx.state.sites[site.id].availableAt) return;
  if (!team(mission).some((u) => inRect(u.pos, site.interior))) return;
  if (guardIds(mission, site.id).some((id) => {
    const u = unitById(ctx.state, id);
    return u && isActive(u) && u.ai?.mode === 'combat';
  })) begin(ctx, mission, site);
}

/** Fouille d'une caisse, d'une vitrine, d'un wagon, d'un casier ou d'un lot ; ou la porte du coffre. `defending` : la rue d'abord, pas de seconde action, mêmes suites. */
export function searchSite(ctx: SimContext, mission: MissionState, box: LootContainer): void {
  const site = ctx.map.sites.find((s) => RULES[s.id].box === box.kind || (box.kind === 'coffre_fort' && mission.memo[`porte_${s.id}`] === box.id));
  if (!site || refuseFull(ctx, mission, box)) return;
  const { memo } = mission;
  const { kind } = RULES[site.id];
  const fresh = memo[`garni_${site.id}`] === ctx.state.sites[site.id].availableAt;
  if (mission.kind !== kind && fresh) {
    if (mission.kind === 'sortie') begin(ctx, mission, site);
    else ctx.state.sites[site.id].availableAt = ctx.state.time.now + ACTIONS[kind].cooldown;
  }
  if (site.id === 'bijouterie' && fresh) startAlarm(ctx, mission, site);
}
/** La sonnerie part, une fois par visite. La police vient quand elle se tait. */
export function startAlarm(ctx: SimContext, mission: MissionState, site: SiteDef): void {
  const { memo } = mission, { bell, delay } = RULES[site.id];
  if (memo[bell] !== undefined) return;
  memo[bell] = mission.elapsed + delay;
  goLoud(ctx, mission);
  ctx.emit({ type: 'alarm_started', siteId: site.id, pos: siteSpot(site), duration: delay });
}

/** Ce qu'un contenant de gros coup donne en plus : des objets, à ranger par `takeLoot`. Un wagon près d'une camionnette compte double. */
export function addPrize(ctx: SimContext, mission: MissionState, box: LootContainer, loot: LootDrop, van: boolean): Good[] {
  const site = ctx.map.sites.find((s) => RULES[s.id].box === box.kind), goods = site && RULES[site.id].goods, found: Good[] = [];
  if (!site || !goods) return found;
  const { memo } = mission, times = van ? train.vanMult : 1;
  for (let i = 0; i < times; i++) {
    if (i) {
      const more = rollLoot(ctx, box.kind);
      loot.money += more.money;
      loot.materials += more.materials;
      loot.items.push(...more.items);
    }
    // La pièce rare est dans le premier lot ouvert de la vente : une seule, à la place du tirage.
    const sure = goods.sure && memo[`sur_${site.id}`] !== ctx.state.sites[site.id].availableAt ? goods.sure : null, n = sure ? 1 : ctx.rng.int(...goods.count);
    if (sure) memo[`sur_${site.id}`] = ctx.state.sites[site.id].availableAt;
    for (let k = 0; k < n; k++) {
      const kind = sure ?? ctx.rng.weighted(goods.kinds as Record<keyof typeof goods.kinds, number>);
      found.push({ id: newId(ctx.state), kind, value: ctx.rng.int(...GOODS[kind].value), takenAt: ctx.state.time.now });
    }
  }
  return found;
}

/** L'alarme sonne jusqu'au bout, même si l'équipe est déjà partie. */
function stepAlarmBell(ctx: SimContext, mission: MissionState): void {
  const { memo } = mission;
  for (const site of ctx.map.sites) {
    const rule = RULES[site.id], at = memo[rule.bell];
    if (typeof at !== 'number' || mission.elapsed < at) continue;
    memo[rule.bell] = false;
    const level = POLICE.levels.find((l) => l.level === rule.level)!;
    addHeat(ctx, Math.max(site.id === 'bijouterie' ? POLICE.heat.jewelryAlarm : 0, level.threshold - ctx.state.police.heat), 'mission');
  }
}

export function stepSiteAction(ctx: SimContext, mission: MissionState): void {
  const kind = mission.kind as SiteAction;
  const site = siteOf(kind);
  const { goal, box, objective } = RULES[site.id];
  const open = mission.containers.filter((c) => c.kind === box && isEmptied(mission, c)).length;
  if (kind === 'coffre_banque') {
    const door = mission.containers.find((c) => c.id === mission.memo[`porte_${site.id}`]), { doorTime } = ACTIONS.coffre_banque;
    setObjective(ctx, mission, 'ouvrir_salle', door?.opened ? doorTime : Math.floor((door?.progress ?? 0) * doorTime), doorTime, door?.opened === true);
  }
  setObjective(ctx, mission, objective, Math.min(open, goal), goal, open >= goal);
  const men = team(mission);
  const out = men.filter((u) => !isInside(site, u)).length;
  setObjective(ctx, mission, 'sortir', open >= goal ? out : 0, Math.max(1, men.length), open >= goal && men.length > 0 && out === men.length);
}

export function siteOver(mission: MissionState): MissionOutcome | null {
  const site = siteOf(mission.kind as SiteAction);
  // Sorti de la nappe avant d'avoir fini : c'est une fuite.
  if (site.towerId) { const me = mission.units.find((u) => u.manId === PLAYER_ID); return me && isActive(me) && isUpstairs(me.pos) ? null : 'repli'; }
  return teamGap(mission, site.interior) > MISSIONS.sortie.actionRange ? 'repli' : null;
}

export function endSite(ctx: SimContext, mission: MissionState, outcome: MissionOutcome): void {
  const site = siteOf(mission.kind as SiteAction);
  const s = ctx.state.sites[site.id];
  s.availableAt = ctx.state.time.now + ACTIONS[RULES[site.id].kind].cooldown;
  if (outcome === 'victoire') s.done++;
}
