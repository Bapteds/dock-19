/**
 * Mission à distance jouée sur place : de vraies `Unit` dans `state.mission`, l'équipe avec `manId` null.
 *
 * Deux régimes. Au calme (`memo.feu` faux) : personne ne regarde ou rien ne va mal ; le calcul simplifié continue et les
 * unités le suivent, donc passer à côté ne change rien. Au feu : le joueur voit la scène se battre ; vie, ennemis et
 * avancement sont relus sur les unités, et plus rien n'est tiré.
 *
 * Seul endroit hors de `ai` à écrire dans `Unit.ai`, et seulement pour les adversaires de ces scènes.
 */
import { ACTIONS, AI, COMBAT, MISSIONS, REMOTE, STREETS } from '../../../data';
import { manStats, reserveMult } from '../../economy';
import { cellCenter, distance, headingTo, isActive, itemById, manById, unitById } from '../../query';
import {
  PLAYER_ID, TICK_DT,
  type AccessoryId, type EnemyId, type EntityId, type GameState, type HeldWeaponId, type MissionState, type RemoteMission, type SimContext, type Unit, type Vec2,
} from '../../types';
import { findCover, lineOfSight, remotePlace, remoteSpots, roomFor, spawnEnemy } from '../../world';
import { removeUnits } from '../../world/population';
import { hiddenSpot, isGuest, isHidden, otherEntries } from '../../world/spawn';
import { gangSquad, streetSquad } from '../../world/turf';
import { createUnit } from '../index';
import { computeHit, newDetail } from '../hit';
import { giveOrder } from '../orders';
import { mem, outOfAmmo, weaponOf } from '../state';
import { actionTime, isAssault } from './forecast';
import { momentOf, planOf, rebase, rngOf } from './plan';

// Réglages techniques, sans clé dans `src/data`.
/** Deux pensées par seconde et par homme ; même rythme pour savoir si le joueur les voit. */
const THINK = Math.round(0.5 / TICK_DT);
/** Mètres : écart entre deux places ; au-delà, un homme retourne à son poste ; abri cherché autour de lui. */
const APART = 1.4, POST = 4, SHELTER = 6;
/** Décalages essayés autour d'un point d'arrivée. */
const AROUND = [0, -1.5, 1.5, -3, 3];

const detail = newDetail();
const theirs = (m: MissionState, r: RemoteMission): Unit[] => m.units.filter((u) => r.unitIds.includes(u.id));
/** Unités de l'équipe, dans l'ordre de `manIds` ; null si elle n'est plus là. */
const crewOf = (m: MissionState, r: RemoteMission): (Unit | null)[] => r.manIds.map((_, i) => m.units.find((u) => u.id === r.memo[`unite_${i}`]) ?? null);
const foesOf = (m: MissionState, r: RemoteMission): Unit[] => theirs(m, r).filter((u) => u.faction !== 'equipe');
const fights = (u: Unit): boolean => isActive(u) && u.ai?.mode !== 'fuite';

function watcher(ctx: SimContext): { mission: MissionState; boss: Unit } | null {
  const { mission } = ctx.state;
  if (!mission?.sortie?.player || mission.outcome) return null;
  const boss = mission.units.find((u) => u.manId === PLAYER_ID);
  return boss ? { mission, boss } : null;
}

// ---------------------------------------------------------------------------
// Entrer
// ---------------------------------------------------------------------------

/** Le joueur approche : toute la scène entre d'un coup, hors de sa vue. Pas de place : on reste au calcul simplifié. */
export function tryLive(ctx: SimContext, r: RemoteMission): void {
  const w = watcher(ctx);
  if (!w || distance(w.boss.pos, r.pos) > REMOTE.joinRange) return;
  const { mission } = w, foes = rosterOf(ctx, r), points = remoteSpots(r.target);
  const adopted = r.kind === 'attaquer' ? localsOf(mission, r).slice(0, foes.length) : [];
  const men = r.manIds.map((id) => manById(ctx.state, id));
  const arrivals = foes.slice(adopted.length);
  // Les deux camps d'abord cherchés, puis posés : un homme déjà là cacherait ou montrerait la place du suivant.
  const near = otherEntries(ctx, r.pos).filter((p) => distance(p, r.pos) <= REMOTE.leaveRange);
  const team = placesFor(ctx, mission, [r.pos, ...points.team, ...near], men.length, []);
  const enemy = placesFor(ctx, mission, [...points.enemies, ...near], arrivals.length, team);
  if (team.length < men.length || enemy.length < arrivals.length) return;
  const wanted = men.length + arrivals.length;
  if (roomFor(ctx, mission, wanted) < wanted) return;

  const dead = momentOf(r, ctx.state.time.now).dead;
  r.unitIds = [];
  men.forEach((man, i) => {
    if (!man) return;
    const weapon = itemById(ctx.state, man.equipment.arme), accessory = itemById(ctx.state, man.equipment.accessoire);
    const unit = createUnit(ctx, {
      faction: 'equipe', manId: null, enemy: null, name: man.name, model: man.model, pos: team[i], heading: headingTo(team[i], r.pos),
      stats: manStats(ctx.state, man.id), weapon: (weapon?.base ?? 'poings') as HeldWeaponId,
      accessory: (accessory?.base ?? null) as AccessoryId | null, dropItem: null, ai: null,
    });
    unit.weapon.reserve = Math.round(unit.weapon.reserve * reserveMult(ctx.state));
    unit.hp = Math.max(1, unit.stats.maxHp * r.health[i]);
    mission.units.push(unit);
    ctx.emit({ type: 'unit_spawned', unitId: unit.id, faction: unit.faction, pos: { ...unit.pos } });
    r.memo[`unite_${i}`] = unit.id;
    r.unitIds.push(unit.id);
    if (r.health[i] <= 0) layDown(unit, r.memo[`mort_${i}`] === true || dead.includes(i));
    else giveOrder(ctx, unit.id, { type: 'attendre' });
  });
  addFoes(ctx, mission, r, arrivals, enemy);
  for (const u of adopted) r.unitIds.push(u.id);
  r.live = true;
  r.memo.feu = false;
  r.memo.vue = false;
  for (const u of foesOf(mission, r)) freeze(ctx, u);
  ctx.emit({ type: 'team_live', missionId: r.id, live: true });
}

/**
 * Adversaires encore debout : la garnison au départ, puis la part qui reste. Pour un assaut, pas toute la garnison :
 * autant d'hommes que la prévision affichée en suppose, sinon rejoindre l'équipe la ferait perdre.
 */
function rosterOf(ctx: SimContext, r: RemoteMission): EnemyId[] {
  const own = { ...ctx, rng: rngOf(r, 'scene') }, { streetId } = remotePlace(r.target)!, { racket } = ACTIONS;
  const { gang } = ctx.state.streets[streetId];
  const full = r.kind === 'attaquer' ? streetSquad(own, streetId, STREETS[streetId].gang)
    : r.kind === 'defendre' ? streetSquad(own, streetId, STREETS[streetId].gang, MISSIONS.defense.waveSizeMult)
      : r.kind === 'surveiller' ? streetSquad(own, streetId, STREETS[streetId].watch)
        : gangSquad(own, gang, r.kind === 'racketter' ? racket.thugsWhenRefused
          : r.kind === 'escorter' ? racket.raid : Math.max(1, Math.round(levelOf(r))), streetId);
  const { chance } = r.forecast;
  const size = r.kind === 'attaquer' ? Math.min(full.length, Math.ceil((r.manIds.length * REMOTE.foesPerMan * (1 - chance)) / chance)) : full.length;
  return r.opposition > 0 ? full.slice(0, Math.max(1, Math.ceil(r.opposition * size))) : [];
}
function levelOf(r: RemoteMission): number {
  const level = remotePlace(r.target)!.level;
  return level ? REMOTE.levelPower[level] : 1;
}
/** Guetteurs déjà dans la rue : ils font partie de la garnison. */
function localsOf(m: MissionState, r: RemoteMission): Unit[] {
  const { streetId } = remotePlace(r.target)!;
  return m.units.filter((u) => u.faction === 'gang' && fights(u) && u.vehicleId === null && u.ai?.streetId === streetId);
}

function placesFor(ctx: SimContext, m: MissionState, points: readonly Vec2[], count: number, used: readonly Vec2[]): Vec2[] {
  const found: Vec2[] = [];
  for (const p of points) {
    for (const dx of AROUND) {
      for (const dz of AROUND) {
        if (found.length >= count) return found;
        const spot = hiddenSpot(ctx, m, [{ x: p.x + dx, z: p.z + dz }]);
        if (spot && ![...found, ...used].some((o) => distance(o, spot) < APART)) found.push(spot);
      }
    }
  }
  return found;
}

function addFoes(ctx: SimContext, m: MissionState, r: RemoteMission, list: readonly EnemyId[], spots: readonly Vec2[]): void {
  const { streetId } = remotePlace(r.target)!, own = { ...ctx, rng: rngOf(r, 'scene') };
  list.forEach((enemy, i) => {
    r.unitIds.push(spawnEnemy(own, m, enemy, r.kind === 'attaquer' ? 'garde' : 'assaut', spots[i], null, r.pos, streetId).id);
  });
}

// ---------------------------------------------------------------------------
// Un pas
// ---------------------------------------------------------------------------

/** À chaque pas. Rend l'issue quand la scène l'a décidée. */
export function stepLive(ctx: SimContext, r: RemoteMission): 'reussite' | 'echec' | null {
  const w = watcher(ctx), { mission } = ctx.state;
  if (!w || distance(w.boss.pos, r.pos) > REMOTE.leaveRange) {
    if (mission && r.memo.feu === true) readBack(mission, r);
    closeLive(ctx, r);
    return null;
  }
  const { now, tick } = ctx.state.time, m = w.mission;
  if (r.phase !== 'action') {
    if (tick % THINK === 0) withdraw(ctx, m, r);
    return null;
  }
  if (tick % THINK === 0) r.memo.vue = isWatched(ctx, m, r);
  if (r.memo.feu !== true) {
    followPlan(ctx, m, r);
    if (!shouldFight(ctx, m, r) || !startFight(ctx, m, r)) return null;
  }
  readBack(m, r);
  if (tick % THINK === 0) {
    for (const u of foesOf(m, r)) if (u.ai) u.ai.memo.attaqueA = now;
    drive(ctx, m, r);
  }
  // Personne n'attend une horloge pendant qu'on se bat.
  r.phaseEndsAt = Math.max(r.phaseEndsAt, now + 1);
  if (r.opposition <= 0) return settle(m, r, 'reussite');
  if (!crewOf(m, r).some((u) => u && isActive(u))) return settle(m, r, 'echec');
  if (now - Number(r.memo.feuA) < actionTime(r)) return null;
  // Personne n'avance plus : le rapport de forces tranche.
  rebase(r, now);
  return settle(m, r, planOf(r).won ? 'reussite' : 'echec');
}
/**
 * Le combat est fini : les hommes à terre ne meurent plus après coup, les leurs viennent les chercher.
 * La place est à eux : relevé tout de suite, un homme tombé sous les yeux du joueur s'en tire avec une blessure légère.
 */
function settle(m: MissionState, r: RemoteMission, outcome: 'reussite' | 'echec'): 'reussite' | 'echec' {
  crewOf(m, r).forEach((u, i) => {
    if (u?.life !== 'a_terre') return;
    u.stabilized = true;
    u.downTimeLeft = null;
    if (outcome === 'reussite') r.memo[`sauve_${i}`] = true;
  });
  return outcome;
}

/** Le joueur, ou un de ses hommes, voit quelqu'un de la scène. */
function isWatched(ctx: SimContext, m: MissionState, r: RemoteMission): boolean {
  const eyes = m.units.filter((u) => u.faction === 'equipe' && isActive(u) && !isGuest(u));
  return theirs(m, r).some((u) => eyes.some((o) => distance(o.pos, u.pos) <= COMBAT.vision.range && lineOfSight(ctx.state, ctx.map, o.pos, u.pos)));
}

/** Au calme : les unités montrent ce que dit le calcul, et rien de ce qui les touche ne compte. */
function followPlan(ctx: SimContext, m: MissionState, r: RemoteMission): void {
  const { tick } = ctx.state.time;
  crewOf(m, r).forEach((u, i) => {
    if (!u) return;
    if (r.health[i] <= 0) {
      if (u.life !== 'mort' && (u.life !== 'a_terre' || r.memo[`mort_${i}`] === true)) layDown(u, r.memo[`mort_${i}`] === true);
      return;
    }
    if (u.life !== 'actif') { u.life = 'actif'; u.action = 'repos'; u.downTimeLeft = null; }
    u.hp = Math.max(1, u.stats.maxHp * r.health[i]);
    u.bleeding = u.stress = 0;
    u.wounds.jambe = u.wounds.bras = u.wounds.torse = 0;
    if (tick % THINK === 0 && (!u.order || u.order.type === 'attendre')) {
      // Entré par une rue voisine parce que le joueur regardait : il rejoint les autres.
      if (distance(u.pos, r.pos) <= POST || giveOrder(ctx, u.id, { type: 'aller', to: r.pos, run: false })) giveOrder(ctx, u.id, { type: 'attendre' });
    }
  });
  for (const u of foesOf(m, r)) if (isActive(u)) freeze(ctx, u);
}

/** On ne se bat sous ses yeux que s'il y a de quoi : assaut, alerte, homme qui tombe, ou coup porté à la scène. */
function shouldFight(ctx: SimContext, m: MissionState, r: RemoteMission): boolean {
  if (r.memo.vue === true) {
    if (isAssault(r.kind) || r.alert) return true;
    if (planOf(r).falls.length && momentOf(r, ctx.state.time.now).health.some((h, i) => h <= 0 && r.health[i] > 0)) return true;
  }
  return ctx.events.some((e) => {
    if (e.type !== 'unit_hit' || !r.unitIds.includes(e.unitId)) return false;
    const from = unitById(ctx.state, e.attackerId);
    return r.memo.vue === true || (from !== null && from.faction === 'equipe' && !isGuest(from) && m.units.includes(from));
  });
}

/** Faux si aucun adversaire n'est là ni ne peut arriver : on reste alors au calcul simplifié. */
function startFight(ctx: SimContext, m: MissionState, r: RemoteMission): boolean {
  const { now, tick } = ctx.state.time;
  // Ceux que `world` a retirés faute de place reviennent par une rue voisine.
  const missing = rosterOf(ctx, r).slice(foesOf(m, r).filter(fights).length);
  if (missing.length) {
    const spots = placesFor(ctx, m, otherEntries(ctx, r.pos).filter((p) => distance(p, r.pos) <= REMOTE.leaveRange), missing.length, []);
    const room = Math.min(spots.length, roomFor(ctx, m, missing.length));
    addFoes(ctx, m, r, missing.slice(0, room), spots);
  }
  const foes = foesOf(m, r).filter(fights), crew = crewOf(m, r).filter((u): u is Unit => u !== null && isActive(u));
  if (!foes.length || !crew.length) return false;
  Object.assign(r.memo, { feu: true, vu: true, feuA: now, feuP: r.progress, feuOpp: r.opposition, feuN: foes.length });
  for (const u of foes) {
    const { ai } = u, target = crew.reduce((a, b) => (distance(b.pos, u.pos) < distance(a.pos, u.pos) ? b : a));
    if (!ai) continue;
    ai.mode = 'mefiant';
    ai.nextThinkTick = tick;
    // Ils savent où les trouver : `ai` les met au combat à son prochain pas.
    Object.assign(ai.memo, { alerteA: now, repere: target.id, bruitA: now, bruitX: target.pos.x, bruitZ: target.pos.z, attaqueA: now, hostile: true, rentre: false });
    ai.lastSeen = { unitId: target.id, pos: { ...target.pos }, at: now };
  }
  return true;
}

/** Vie, ennemis restants et avancement, tels que le joueur les voit. */
function readBack(m: MissionState, r: RemoteMission): void {
  crewOf(m, r).forEach((u, i) => {
    if (!u) return;
    r.health[i] = isActive(u) ? Math.max(Number.EPSILON, u.hp / u.stats.maxHp) : 0;
    if (u.life === 'mort') r.memo[`mort_${i}`] = true;
  });
  const left = foesOf(m, r).filter(fights).length / Number(r.memo.feuN);
  r.opposition = Number(r.memo.feuOpp) * Math.min(1, left);
  r.progress = 1 - (1 - Number(r.memo.feuP)) * Math.min(1, left);
}

/** Le joueur s'éloigne, sa sortie finit ou l'équipe est rentrée : on range tout et le calcul reprend. */
export function closeLive(ctx: SimContext, r: RemoteMission): void {
  const { mission } = ctx.state;
  if (mission) clear(mission, r, r.unitIds);
  if (r.phase === 'action' && r.memo.feu === true) rebase(r, ctx.state.time.now);
  r.live = false;
  r.unitIds = [];
  r.memo.feu = false;
  r.manIds.forEach((_, i) => { delete r.memo[`unite_${i}`]; });
  ctx.emit({ type: 'team_live', missionId: r.id, live: false });
}
function clear(m: MissionState, r: RemoteMission, ids: readonly EntityId[]): void {
  const gone = new Set(ids);
  for (const u of m.units) {
    if (u.carrying !== null && gone.has(u.carrying)) u.carrying = null;
    if (u.carriedBy !== null && gone.has(u.carriedBy)) u.carriedBy = null;
  }
  removeUnits(m, gone);
  r.unitIds = r.unitIds.filter((id) => !gone.has(id));
}

// ---------------------------------------------------------------------------
// Conduite des unités
// ---------------------------------------------------------------------------

function freeze(ctx: SimContext, u: Unit): void {
  const { ai } = u;
  if (!ai) return;
  ai.mode = 'calme';
  ai.awareness = 0;
  ai.memo.alerteA = null;
  ai.nextThinkTick = ctx.state.time.tick + THINK;
  if (u.order?.type !== 'attendre') giveOrder(ctx, u.id, { type: 'attendre' });
}
function layDown(u: Unit, dead: boolean): void {
  u.life = u.action = dead ? 'mort' : 'a_terre';
  u.hp = u.bleeding = 0;
  u.order = u.targetId = u.downTimeLeft = null;
  u.path.length = 0;
  u.stabilized = !dead;
}

/** Au feu : tirer sur qui l'on voit, relever un copain quand c'est tranquille, sinon avancer. */
function drive(ctx: SimContext, m: MissionState, r: RemoteMission): void {
  const crew = crewOf(m, r).filter((u): u is Unit => u !== null);
  const foes = foesOf(m, r).filter(fights);
  const down = crew.find((u) => u.life === 'a_terre' && u.downTimeLeft !== null && u.carriedBy === null);
  let medic = down ? crew.find((u) => u.order?.type === 'soigner' && u.order.targetId === down.id) ?? null : null;
  for (const u of crew) {
    if (!isActive(u) || u.vehicleId !== null || u.order?.type === 'soigner') continue;
    const near = [...foes].sort((a, b) => distance(a.pos, u.pos) - distance(b.pos, u.pos));
    const target = near.find((e) => { const h = computeHit(ctx.state, ctx.map, u, e, false, detail); return h.lineOfSight && h.inRange; });
    if (target) {
      if (!takeCover(ctx, u, target)) giveOrder(ctx, u.id, outOfAmmo(u) ? { type: 'aller', to: target.pos, run: true } : { type: 'tirer', targetId: target.id });
      continue;
    }
    if (down && !medic && !giveOrder(ctx, u.id, { type: 'soigner', targetId: down.id })) { medic = u; continue; }
    if (u.bleeding > 0 && !giveOrder(ctx, u.id, { type: 'soigner', targetId: u.id })) continue;
    if (!near.length || giveOrder(ctx, u.id, { type: 'aller', to: near[0].pos, run: true })) giveOrder(ctx, u.id, { type: 'attendre' });
  }
}
/** Sous le feu et à découvert, il gagne un abri d'où il tire encore. Vrai s'il y va ou s'il y est. */
function takeCover(ctx: SimContext, u: Unit, target: Unit): boolean {
  if (weaponOf(u).melee) return false;
  if (u.order?.type === 'couvrir') return true;
  const { now } = ctx.state.time;
  if (now >= mem(u).dangerUntil || now < Number(u.memo.abriA ?? 0)) return false;
  u.memo.abriA = now + AI.police.loseTrackAfter;
  const [spot] = findCover(ctx.state, ctx.map, u.pos, [target.pos], SHELTER);
  return spot !== undefined && !giveOrder(ctx, u.id, { type: 'couvrir', to: cellCenter(spot) });
}

/** Fini : ils ramassent les leurs et s'en vont ; chacun disparaît une fois hors de vue. Les adversaires restent à la ville. */
function withdraw(ctx: SimContext, m: MissionState, r: RemoteMission): void {
  for (const u of foesOf(m, r)) if (u.ai) u.ai.nextThinkTick = Math.min(u.ai.nextThinkTick, ctx.state.time.tick);
  const crew = crewOf(m, r).filter((u): u is Unit => u !== null);
  r.unitIds = crew.map((u) => u.id);
  crewOf(m, r).forEach((u, i) => { if (u?.life === 'mort' && u.carriedBy === null) r.memo[`mort_${i}`] = true; });
  const own = { ...m, units: m.units.filter((u) => !isGuest(u)) };
  const gone = crew.filter((u) => u.carriedBy === null && isHidden(ctx, own, u.pos));
  clear(m, r, gone.flatMap((u) => (u.carrying !== null && r.unitIds.includes(u.carrying) ? [u.id, u.carrying] : [u.id])));
  for (const u of crewOf(m, r)) {
    if (!u || !isActive(u) || u.vehicleId !== null || (u.order && u.order.type !== 'attendre' && u.order.type !== 'tirer' && u.order.type !== 'couvrir')) continue;
    const body = crew.find((o) => o.life === 'a_terre' && o.carriedBy === null && r.unitIds.includes(o.id)
      && !crew.some((c) => c.order?.type === 'porter' && c.order.targetId === o.id));
    if (body && u.carrying === null && !giveOrder(ctx, u.id, { type: 'porter', targetId: body.id })) continue;
    if (giveOrder(ctx, u.id, { type: 'aller', to: r.from, run: true })) giveOrder(ctx, u.id, { type: 'attendre' });
  }
  if (!r.unitIds.length) closeLive(ctx, r);
}
