/** Entrepôt du Port et bijouterie : on entre, on fouille, on ressort. */
import { ACTIONS, LOOT, MISSIONS, POLICE, TRAFFIC } from '../../data';
import { cellCenter, inRect, isActive, unitById } from '../query';
import type {
  ContainerKind, EntityId, GameEvent, LootContainer, MissionOutcome, MissionState, SimContext, SiteDef, SiteId, Unit,
} from '../types';
import { CITY } from './city';
import { addContainer, goLoud, setObjective } from './missions';
import { addHeat } from './police';
import { isOccupied, removeContainers, removeUnits } from './population';
import { startAction } from './sortie';
import { isHidden, roomFor, spawnEnemy, squadList } from './spawn';
import { nativeGang, teamGap } from './turf';

type SiteAction = 'entrepot' | 'bijouterie';
const ACTION_OF: Record<SiteId, SiteAction> = { entrepot_port: 'entrepot', bijouterie: 'bijouterie' };
const KIND_OF: Record<SiteId, ContainerKind> = { entrepot_port: 'caisse_contrebande', bijouterie: 'vitrine_bijoux' };
const siteOf = (kind: SiteAction): SiteDef => CITY.sites.find((s) => ACTION_OF[s.id] === kind)!;
const stockOf = (id: SiteId): number => (id === 'entrepot_port' ? ACTIONS.entrepot.crates : ACTIONS.bijouterie.showcases);
const goalOf = (kind: SiteAction): number => (kind === 'entrepot' ? ACTIONS.entrepot.cratesToWin : ACTIONS.bijouterie.showcasesToWin);
const team = (m: MissionState): Unit[] => m.units.filter((u) => u.faction === 'equipe' && isActive(u));

/** Gardes d'un lieu : ni guetteurs, ni adversaires d'une prise de la rue. Ids dans `memo.gardes_<lieu>`. */
function guardIds(m: MissionState, id: SiteId): EntityId[] {
  const text = m.memo[`gardes_${id}`];
  return typeof text === 'string' && text ? text.split(',').map(Number) : [];
}
export function isSiteGuard(m: MissionState, unitId: EntityId): boolean {
  return CITY.sites.some((s) => guardIds(m, s.id).includes(unitId));
}

// ---------------------------------------------------------------------------
// Garnir
// ---------------------------------------------------------------------------

/** Une fois par échéance `availableAt`, hors de vue. Verrouillé : le bâtiment reste vide. */
export function stockSites(ctx: SimContext, mission: MissionState): void {
  const { state, rng } = ctx;
  for (const site of ctx.map.sites) {
    if (!state.unlocks.includes(site.id) || mission.kind === ACTION_OF[site.id]) continue;
    if (teamGap(mission, site.interior) > TRAFFIC.simpleBeyond) continue;
    const { memo } = mission;
    const due = state.sites[site.id].availableAt;
    if (memo[`garni_${site.id}`] === due) {
      postGuards(ctx, mission, site);
      continue;
    }
    if (state.time.now < due || site.spots.some((s) => !isHidden(ctx, mission, cellCenter(s.cell)) || isOccupied(mission, s.cell))) continue;
    memo[`garni_${site.id}`] = due;
    const kind = KIND_OF[site.id];
    removeContainers(mission, (c) => c.kind === kind);
    removeUnits(mission, new Set(guardIds(mission, site.id).filter((id) => {
      const u = unitById(state, id);
      return u !== null && isActive(u);
    })));
    memo[`gardes_${site.id}`] = '';
    if (site.id === 'bijouterie') delete memo.alarme_bijoux;
    memo[`gardes_battus_${site.id}`] = 0;
    for (const { cell } of rng.shuffle(site.spots).slice(0, stockOf(site.id))) addContainer(ctx, mission, kind, cell, null, LOOT.sources[kind as 'vitrine_bijoux'].openTime);
    postGuards(ctx, mission, site);
  }
}

/** Pose les gardes manquants. Un garde tombé ne revient pas ; un garde retiré loin de l'équipe, si. */
function postGuards(ctx: SimContext, mission: MissionState, site: SiteDef): void {
  const { memo } = mission;
  const squad = squadList(ACTIONS[ACTION_OF[site.id]].guards);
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
    // Les premiers patrouillent, mais jamais ceux d'une boutique.
    const role = site.id === 'entrepot_port' && i % 2 === 0 ? 'patrouille' : 'garde';
    present.push(spawnEnemy(ctx, mission, squad[first + added], role, post, null, cellCenter(site.doors[0]), site.streetId, gang).id);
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
  startAction(ctx, mission, ACTION_OF[site.id], site.streetId, cellCenter(site.doors[0]));
}

/** L'entrepôt donne l'alerte dès qu'un garde voit l'équipe dedans. */
export function stepSites(ctx: SimContext, mission: MissionState): void {
  stepAlarmBell(ctx, mission);
  if (mission.kind !== 'sortie') return;
  const site = siteOf('entrepot');
  if (mission.memo[`garni_${site.id}`] !== ctx.state.sites[site.id].availableAt) return;
  if (!team(mission).some((u) => inRect(u.pos, site.interior))) return;
  if (guardIds(mission, site.id).some((id) => {
    const u = unitById(ctx.state, id);
    return u && isActive(u) && u.ai?.mode === 'combat';
  })) begin(ctx, mission, site);
}

/** Fouille d'une caisse ou d'une vitrine. `defending` : la rue d'abord, pas de seconde action, mêmes suites. */
export function searchSite(ctx: SimContext, mission: MissionState, box: LootContainer): void {
  const site = ctx.map.sites.find((s) => KIND_OF[s.id] === box.kind);
  if (!site) return;
  const { memo } = mission;
  const kind = ACTION_OF[site.id];
  const fresh = memo[`garni_${site.id}`] === ctx.state.sites[site.id].availableAt;
  if (mission.kind !== kind && fresh) {
    if (mission.kind === 'sortie') begin(ctx, mission, site);
    else ctx.state.sites[site.id].availableAt = ctx.state.time.now + ACTIONS[kind].cooldown;
  }
  if (site.id !== 'bijouterie' || memo.alarme_bijoux !== undefined || !fresh) return;
  memo.alarme_bijoux = mission.elapsed + ACTIONS.bijouterie.alarmDelay;
  goLoud(ctx, mission);
  ctx.emit({ type: 'alarm_started', siteId: site.id, pos: cellCenter(site.doors[0]), duration: ACTIONS.bijouterie.alarmDelay });
}

/** L'alarme sonne jusqu'au bout, même si l'équipe est déjà partie. */
function stepAlarmBell(ctx: SimContext, mission: MissionState): void {
  const { memo } = mission;
  if (typeof memo.alarme_bijoux !== 'number' || mission.elapsed < memo.alarme_bijoux) return;
  memo.alarme_bijoux = false;
  const level = POLICE.levels.find((l) => l.level === ACTIONS.bijouterie.policeLevel)!;
  addHeat(ctx, Math.max(POLICE.heat.jewelryAlarm, level.threshold - ctx.state.police.heat), 'mission');
}

export function stepSiteAction(ctx: SimContext, mission: MissionState): void {
  const kind = mission.kind as SiteAction;
  const site = siteOf(kind);
  const goal = goalOf(kind);
  const open = mission.containers.filter((c) => c.kind === KIND_OF[site.id] && c.opened).length;
  setObjective(ctx, mission, kind === 'entrepot' ? 'vider_entrepot' : 'vider_vitrines', Math.min(open, goal), goal, open >= goal);
  const men = team(mission);
  const out = men.filter((u) => !inRect(u.pos, site.interior)).length;
  setObjective(ctx, mission, 'sortir', open >= goal ? out : 0, Math.max(1, men.length), open >= goal && men.length > 0 && out === men.length);
}

export function siteOver(mission: MissionState): MissionOutcome | null {
  return teamGap(mission, siteOf(mission.kind as SiteAction).interior) > MISSIONS.sortie.actionRange ? 'repli' : null;
}

export function endSite(ctx: SimContext, mission: MissionState, outcome: MissionOutcome): void {
  const site = siteOf(mission.kind as SiteAction);
  const s = ctx.state.sites[site.id];
  s.availableAt = ctx.state.time.now + ACTIONS[ACTION_OF[site.id]].cooldown;
  if (outcome === 'victoire') s.done++;
}
