/**
 * Habitudes d'un gang (`GangData.habit`). Aucun effet, aucun tirage, pour un gang qui n'en a pas.
 *
 * `repli` : nombreux et au contact ; à la moitié des pertes, un cri, et tous reculent ensemble vers la
 * seconde ligne (`StreetDef.reinforcementSpawns`) pendant que deux couvrent. Une fois pour toute la prise, puis ils tiennent là.
 *
 * `renfort_voiture` : le renfort part en voiture dès l'alerte, hors de vue, et arrive 15 à 30 s après. `world` appelle `sendByCar` à l'alerte, puis
 * `afterCar` pour ceux qui viennent à pied ; `traffic` conduit et gare ; ici les hommes descendent ensemble, se placent autour de la voiture, puis montent à l'assaut.
 * Notes de la mission : `auto_id`, `auto_de` (la rue), `auto_pret` (tous en place depuis), `auto_pour` et `auto_reste` (à pied). D'un homme : `auto` (sa voiture), `renfort` ('roule' puis 'forme').
 */
import { AI, ENEMIES, GANGS, MISSIONS, VEHICLES } from '../../data';
import { distance, frontOf, inRect, isActive, rectCenter, vehicleById } from '../query';
import { callStatus, callVehicle, dismissVehicle } from '../traffic';
import type { CellRect, EnemyId, Front, MissionState, SimContext, StreetId, Vec2, VehicleId } from '../types';
import { findCover, findPath, isSiteGuard, lineOfSight, roomFor, spawnEnemy } from '../world';
import { lanesAround, stepsOn } from '../world/lines/near';
import { removeUnits } from '../world/population';
import {
  type AiUnit, type Brain, act, bark, dig, fightingAllies, getPoint, goTo, inTown, knownThreats, num, outOfAmmo,
  pickCover, profile, randomSpot, sees, setPoint, setTask, tooFar, travelling, tuneOf, visibleTarget, fromStreet, isSentIn, isStuck,
} from './common';
import { alarm } from './perception';
import { advance, easiest, pinned, reload, retreat, type Tactic } from './fight';

// Réglages de structure, sans clé dans `src/data`.
/** Distances de la zone à prendre où peut se tenir la seconde ligne : assez près pour la voir, jamais dedans. */
const LINE_AT = [20, 17, 14, 11];
const ZONE_MARGIN = 3;
/** Un point de la ligne sert s'il est au moins à cette distance de l'équipe, et si l'on n'y va pas en passant à côté d'elle. */
const CLEAR = 9;
/** Un trajet vu de bout en bout coûte autant que ce nombre de points. */
const SEEN = 12;
/** Au corps à corps, il finit son homme avant de partir : tourner le dos à cette distance ne pardonne pas. */
const GRIPS = 3.5;
/** Rayon de la ligne : personne ne s'en écarte. */
const LINE_RADIUS = 8;
/** Ce qu'une place peut avancer sur la ligne. */
const LINE_DEPTH = 2;
/** Ceux qui couvrent : deux au plus, au moins ce temps, au plus celui-là. */
const COVERERS = 2;
const COVER_MIN = 2;
const COVER_MAX = 6;
/** Assez près de sa place pour y être. */
const ARRIVED = 1.5;
/** Le recul fini ou non, au bout de ce temps chacun tient là où il est. */
const RECOIL_MAX = 14;
/** Zone prise mais chef debout : la ligne tient ce temps, puis repart avec lui. Sans cela la rue ne tomberait jamais. */
const LAST_STAND = 10;
/** Distance où un homme armé cesse d'avancer. */
const CONTACT = 8;

export const recoils = (gang: AiUnit['gang']): boolean => gang !== null && GANGS[gang].habit === 'repli';
/** Son poste sur la seconde ligne. null : il n'a pas reculé. */
export const linePost = (u: AiUnit): Vec2 | null => getPoint(u, 'rang');
export const onLine = (u: AiUnit): boolean => u.ai.memo.recul === 'tient';
const moving = (u: AiUnit): boolean => u.ai.memo.recul === 'part' || u.ai.memo.recul === 'couvre';
/** Tant que le cri n'est pas venu, et pendant le recul, personne ne détale seul. */
export const standsWith = (b: Brain, u: AiUnit): boolean => moving(u)
  || (recoils(u.gang) && b.mission.kind === 'prise' && b.mission.streetId === u.ai.streetId && b.mission.memo.recul_a === null);

const grown = (r: CellRect, by: number): CellRect => ({ cx: r.cx - by, cz: r.cz - by, w: r.w + 2 * by, d: r.d + 2 * by });

/** Oublie le recul : combat fini, ou dernier assaut avec le chef. */
function release(u: AiUnit): void {
  if (u.ai.memo.recul === undefined) return;
  delete u.ai.memo.recul;
  delete u.ai.memo.rangA;
  setPoint(u, 'rang', null);
  fresh(u);
}
/** Il laisse son plan en cours et réfléchit tout de suite. */
function fresh(u: AiUnit): void {
  Object.assign(u.ai.memo, { trajet: null, pauseA: null, decideA: 0, etapes: 0 });
  setTask(u, null);
  for (const key of ['suite', 'but', 'fouille']) setPoint(u, key, null);
}

/**
 * Une rue, à chaque pas, avant sa débandade. `gang` : ses hommes debout ; `came` : ceux qui viennent d'arriver.
 * Vrai : ils tiennent encore, la débandade attend.
 */
export function stepRecoil(b: Brain, streetId: StreetId, front: Front, gang: AiUnit[], came: number): boolean {
  const { mission } = b;
  const owner = b.ctx.state.streets[streetId].gang;
  if (!recoils(owner) || !inTown(b)) return false;
  if (mission.kind !== 'prise' || mission.streetId !== streetId) {
    for (const u of gang) release(u);
    return false;
  }
  const { memo } = mission;
  const standing = gang.filter((u) => u.ai.mode !== 'fuite' && u.vehicleId === null && !b.feuds.has(u.id) && !isSiteGuard(mission, u.id));
  const start = mission.sortie!.actionStartedAt, done = `recul_fait_${streetId}`;
  if (memo.recul_de !== start) {
    // Une équipe qui s'éloigne puis revient relance une prise, mais face aux mêmes hommes : ils ont déjà reculé, c'est une fois pour toute la prise.
    if (!mission.sortie!.fronts[streetId].deployed) delete memo[done];
    // Nouveau combat : on recompte, et chacun repart de son poste.
    for (const u of gang) release(u);
    Object.assign(memo, { recul_de: start, recul_n: standing.length, recul_a: memo[done] === true ? -1 : null, recul_x: null, recul_z: null, recul_chef: null });
  } else memo.recul_n = Number(memo.recul_n) + came;
  if (!mission.sortie!.fronts[streetId].deployed || !standing.length) return false;

  if (typeof memo.recul_a === 'number') {
    if (memo.recul_a < 0) return false;
    lastAssault(b, standing);
    if (memo.recul_chef !== 'charge') {
      // Le renfort entre par la seconde ligne : il s'y poste avec les autres.
      for (const u of standing) if (u.ai.memo.recul === undefined) joinLine(u, { x: Number(memo.recul_x), z: Number(memo.recul_z) }, 'part');
    }
    return b.now - memo.recul_a < RECOIL_MAX && standing.some(moving);
  }
  if (standing.length * 2 > Number(memo.recul_n)) return true;
  // Seul, ou sans endroit où reculer : le moral ordinaire décide.
  const line = standing.length > 1 ? secondLine(b, streetId, standing) : null;
  memo.recul_a = line ? b.now : -1;
  if (!line) return false;
  memo.recul_x = line.x;
  memo.recul_z = line.z;
  memo[done] = true;
  // Regroupés, ils reprennent cœur : ils tiennent jusqu'à la moitié de ce qui reste.
  const left = standing.reduce((sum, u) => sum + (u.enemy ? ENEMIES[u.enemy].moraleWeight : 0), 0);
  front.gangMorale = Math.max(front.gangMorale, Math.min(AI.gangMoraleStart, tuneOf(owner).gangBreakThreshold + left / 2));

  const covers = coverers(b, standing);
  const crier = standing.find((u) => profile(u).boss) ?? standing.find((u) => !covers.includes(u)) ?? standing[0];
  for (const u of standing) {
    joinLine(u, line, covers.includes(u) ? 'couvre' : 'part');
    // Tous au même instant : c'est ce qui se voit.
    u.ai.nextThinkTick = b.ctx.state.time.tick;
  }
  crier.ai.memo.barkA = null;
  bark(b, crier, 'repli');
  return true;
}
function joinLine(u: AiUnit, line: Vec2, as: 'part' | 'couvre'): void {
  fresh(u);
  u.ai.memo.recul = as;
  u.ai.memo.rangA = null;
  setPoint(u, 'rang', line);
}

/** Le chef, dernier obstacle à la prise, ne reste pas à l'écart : il relance ceux qui restent. */
function lastAssault(b: Brain, standing: AiUnit[]): void {
  const { memo } = b.mission;
  if (memo.recul_chef === 'charge') return;
  if (typeof memo.chef !== 'string') memo.recul_chef = null;
  else if (typeof memo.recul_chef !== 'number') memo.recul_chef = b.now + LAST_STAND;
  else if (b.now >= memo.recul_chef) {
    memo.recul_chef = 'charge';
    for (const u of standing) {
      release(u);
      u.ai.memo.recul = 'charge';
    }
  }
}

/** Deux hommes armés, les mieux placés pour tirer. Jamais le chef, jamais plus de la moitié. */
function coverers(b: Brain, standing: AiUnit[]): AiUnit[] {
  const rank = (u: AiUnit) => {
    const seen = knownThreats(b, u)[0]?.pos;
    return (visibleTarget(b, u) ? 0 : seen && sees(b, u, seen) ? 20 : 40) + (pinned(u) ? 10 : 0) + (seen ? distance(u.pos, seen) : 20);
  };
  return standing.filter((u) => u.ai.mode === 'combat' && !profile(u).melee && !profile(u).boss && !outOfAmmo(u))
    .map((u) => ({ u, s: rank(u) })).sort((p, q) => p.s - q.s || p.u.id - q.u.id)
    .slice(0, Math.min(COVERERS, Math.floor(standing.length / 2))).map((o) => o.u);
}

/** Le chemin, un point par mètre : les siens sont trop espacés pour y choisir une distance. */
export function everyMetre(path: Vec2[]): Vec2[] {
  const out: Vec2[] = [];
  path.forEach((p, i) => {
    const prev = path[i - 1] ?? p;
    const n = Math.max(1, Math.round(distance(prev, p)));
    for (let k = 1; k <= n; k++) out.push({ x: prev.x + ((p.x - prev.x) * k) / n, z: prev.z + ((p.z - prev.z) * k) / n });
  });
  return out;
}

/** Où reculer : sur le chemin d'une entrée des renforts, à l'abri, en vue de la zone, et pas à travers l'équipe. */
function secondLine(b: Brain, streetId: StreetId, standing: AiUnit[]): Vec2 | null {
  const { state, map } = b.ctx;
  const { captureZone, reinforcementSpawns } = map.streets[streetId];
  const zone = rectCenter(captureZone);
  const outside = grown(captureZone, ZONE_MARGIN);
  const foes = b.active.filter((o) => o.faction === 'equipe').map((o) => o.pos);
  const mid = { x: 0, z: 0 };
  for (const u of standing) {
    mid.x += u.pos.x / standing.length;
    mid.z += u.pos.z / standing.length;
  }
  const from = standing.reduce((p, u) => (distance(u.pos, mid) < distance(p.pos, mid) ? u : p)).pos;
  const gap = (p: Vec2) => foes.reduce((d, f) => Math.min(d, distance(f, p)), 2 * CLEAR);
  let best: Vec2 | null = null;
  let bestScore = -Infinity;
  for (const entry of reinforcementSpawns) {
    const path = findPath(state, map, zone, entry);
    if (!path) continue;
    const route = everyMetre([zone, ...path]);
    for (const at of LINE_AT) {
      const p = route.find((o) => distance(o, zone) >= at) ?? entry;
      if (inRect(p, outside) || tooFar(b, standing[0], p)) continue;
      const way = findPath(state, map, from, p);
      if (!way) continue;
      const risk = way.reduce((d, o) => Math.min(d, gap(o)), 2 * CLEAR);
      // Part du trajet sous les yeux de l'équipe : un chemin derrière une maison vaut un détour.
      const steps = everyMetre([from, ...way]).filter((_, i) => i % 2 === 0);
      const seen = steps.filter((o) => foes.some((f) => lineOfSight(state, map, f, o))).length / Math.max(1, steps.length);
      const seats = findCover(state, map, p, [zone], LINE_RADIUS).filter((c) => {
        const spot = { x: c.cx + 0.5, z: c.cz + 0.5 };
        return !inRect(spot, outside) && lineOfSight(state, map, spot, zone);
      }).length;
      const score = Math.min(seats, standing.length) * 2 + Math.min(gap(p), 2 * CLEAR) + Math.min(risk, CLEAR) * 2 - steps.length / 2 - seen * SEEN;
      if (score > bestScore) {
        best = { x: p.x, z: p.z };
        bestScore = score;
      }
    }
  }
  return best;
}

/** Une place sur la ligne : à couvert de l'équipe, avec vue sur elle ou sur la zone. */
function seat(b: Brain, u: AiUnit, line: Vec2): Vec2 | null {
  const { captureZone } = b.ctx.map.streets[u.ai.streetId];
  const zone = rectCenter(captureZone);
  const outside = grown(captureZone, 1);
  const spots = knownThreats(b, u).map((t) => t.pos);
  // Jamais plus près de l'équipe que la ligne elle-même : un recul doit en être un.
  const near = (p: Vec2) => spots.reduce((d, t) => Math.min(d, distance(t, p)), Infinity);
  const least = near(line) - LINE_DEPTH;
  const wish = { sight: spots[0] ?? zone, accept: (p: Vec2) => distance(p, line) <= LINE_RADIUS && near(p) >= least && !inRect(p, outside) && !tooFar(b, u, p) };
  return pickCover(b, u, line, spots.length ? spots : [zone], wish);
}

/** Pendant le recul. Vrai : la réflexion est faite. */
export function thinkRecoil(b: Brain, u: AiUnit): boolean {
  const { memo } = u.ai;
  const line = linePost(u);
  if (!line || !moving(u)) return false;
  const since = b.now - Number(b.mission.memo.recul_a);
  if (memo.recul === 'couvre') {
    const running = b.units.some((o) => o.ai.streetId === u.ai.streetId && o.gang === u.gang && o.ai.memo.recul === 'part');
    if (since < COVER_MIN || (running && since < COVER_MAX)) {
      coverFire(b, u);
      return true;
    }
    // À leur tour, sous le feu de ceux qui sont arrivés.
    memo.recul = 'part';
    fresh(u);
    bark(b, u, 'repli_suite');
  }
  const foe = profile(u).melee && since < COVER_MAX ? visibleTarget(b, u) : null;
  if (foe && distance(foe.pos, u.pos) <= GRIPS && act(b, u, { type: 'tirer', targetId: foe.id })) return true;
  if (travelling(u) && b.now < num(u, 'rangA')) return true;
  if (typeof memo.rangA !== 'number') memo.rangA = b.now + RECOIL_MAX;
  // Pas encore en route, ou arrêté avant d'arriver : il repart, sans insister plus longtemps que le recul.
  if (b.now < num(u, 'rangA') && distance(u.pos, line) > ARRIVED) {
    const spot = seat(b, u, { x: Number(b.mission.memo.recul_x), z: Number(b.mission.memo.recul_z) });
    setTask(u, 'repli');
    if (spot && act(b, u, { type: 'couvrir', to: spot })) {
      setPoint(u, 'rang', spot);
      return true;
    }
    const near = randomSpot(b, line, LINE_RADIUS / 2, true) ?? line;
    setTask(u, 'repli');
    if (act(b, u, { type: 'aller', to: { ...near }, run: true })) {
      setPoint(u, 'rang', near);
      return true;
    }
  }
  // Arrivé, coincé ou trop lent : il tient ici, son poste reste sur la ligne.
  memo.recul = 'tient';
  fresh(u);
  return false;
}
/** Il arrose l'équipe pour que les autres partent. */
function coverFire(b: Brain, u: AiUnit): void {
  const threats = knownThreats(b, u);
  const target = visibleTarget(b, u);
  const at = target?.pos ?? threats[0]?.pos;
  if (reload(b, u, target, threats.map((t) => t.pos)) || u.order?.type === 'supprimer') return;
  if (at && sees(b, u, at) && act(b, u, { type: 'supprimer', at: { ...at } })) return;
  const prey = easiest(b, u, threats) ?? target;
  if (prey) act(b, u, { type: 'tirer', targetId: prey.id });
  else dig(b, u);
}

/** Sur la ligne : personne n'attend derrière un mur. Vrai s'il change de place. */
function lookOut(b: Brain, u: AiUnit): boolean {
  const { memo } = u.ai;
  if (b.now < num(u, 'rangA')) return false;
  memo.rangA = b.now + AI.patrolPause[1];
  const zone = rectCenter(b.ctx.map.streets[u.ai.streetId].captureZone);
  const last = knownThreats(b, u)[0]?.pos;
  const line = { x: Number(b.mission.memo.recul_x), z: Number(b.mission.memo.recul_z) };
  // Resté en arrière ou chassé de la ligne : il la rejoint.
  const away = distance(u.pos, line) > LINE_RADIUS + ARRIVED;
  if (!away && (visibleTarget(b, u) || sees(b, u, zone) || (last && sees(b, u, last)))) return false;
  const spot = seat(b, u, line);
  if (!spot || distance(spot, u.pos) < 1 || (!away && !sees(b, { ...u, pos: spot }, last ?? zone)) || !act(b, u, { type: 'couvrir', to: spot })) return false;
  setPoint(u, 'rang', spot);
  setTask(u, 'repli');
  return true;
}

/** Nombreux et au contact : tous avancent, à deux au moins, et finissent de près. Sur la ligne, chacun tient sa place. */
export const swarm: Tactic = (s) => {
  const { b, u, target, focus, near, spots, threats } = s;
  const { memo } = u.ai;
  if (onLine(u)) return lookOut(b, u);
  const who = profile(u);
  if (who.boss || b.mission.kind !== 'prise' || b.mission.streetId !== u.ai.streetId || tooFar(b, u, u.pos)) return false;
  const mates = fightingAllies(b, u).filter((o) => distance(o.pos, u.pos) <= AI.coverSearchRadius).length;
  if (mates || typeof memo.seulA !== 'number') memo.seulA = b.now + AI.patrolPause[1];
  const go = mates > 0 || b.now >= num(u, 'seulA');
  if (who.melee) {
    if (!go) return false;
    if (target) act(b, u, { type: 'tirer', targetId: target.id });
    else if (near > AI.coverSearchRadius) advance(b, u, focus, spots);
    else if (goTo(b, u, focus, true)) return false;
    return true;
  }
  if (reload(b, u, target, spots) || retreat(b, u, focus, spots)) return true;
  if (go && near > CONTACT && !pinned(u) && b.now >= num(u, 'decideA')) {
    memo.decideA = b.now + AI.patrolPause[0];
    advance(b, u, focus, spots);
    return true;
  }
  const prey = easiest(b, u, threats) ?? target;
  if (!prey) return false;
  act(b, u, { type: 'tirer', targetId: prey.id });
  return true;
};

// ---------------------------------------------------------------------------
// Renfort en voiture
// ---------------------------------------------------------------------------

// Réglages de structure, sans clé dans `src/data`.
const RIDE_MODEL: VehicleId = 'voiture_luxe_berline';
/** De l'alerte, où elle part, à la voiture garée, en secondes. */
const ARRIVES = [15, 30] as const;
/** Où elle s'arrête : à cette distance du centre de la zone, et loin de l'équipe. */
const STOP_AT = { min: 13, best: 18, max: 25, clear: 14 };
/** Une fois descendus, ils se placent dans ce rayon, ce temps au plus. Tous en place, ils tiennent encore `hold` secondes, puis partent ensemble. */
const FORM = { radius: 6, time: 6, hold: 2, at: 0.4 };

export const comesByCar = (gang: AiUnit['gang']): boolean => gang !== null && GANGS[gang].habit === 'renfort_voiture';
/** En route dans sa voiture : ni la rue, ni son moral ne le concernent encore. */
export const riding = (u: AiUnit): boolean => u.ai.memo.renfort === 'roule';

/** Une prise n'a qu'un appel : la note vaut pour elle seule. */
const callKey = (m: MissionState): string => `${m.streetId}|${m.sortie?.actionStartedAt ?? 0}`;
/**
 * Pour `world`, dès l'alerte : la voiture part tout de suite avec ceux qui y tiennent. Les autres, le chef, ou tout le monde si aucune voiture ne
 * peut venir, entrent à pied à l'heure habituelle : `afterCar` rend leur liste.
 */
export function sendByCar(ctx: SimContext, mission: MissionState, squad: EnemyId[]): void {
  const { memo, streetId } = mission;
  if (!mission.sortie || !comesByCar(ctx.state.streets[streetId].gang) || memo.auto_pour === callKey(mission)) return;
  const wait = (afoot: EnemyId[]) => Object.assign(memo, { auto_pour: callKey(mission), auto_reste: afoot.join() });
  wait(squad);
  if (typeof memo.auto_id === 'number') return;
  const rest: EnemyId[] = [], men: EnemyId[] = [];
  for (const e of squad) (ENEMIES[e].boss || men.length >= VEHICLES[RIDE_MODEL].seats ? rest : men).push(e);
  const to = men.length > 1 && roomFor(ctx, mission, men.length) >= men.length ? rideStop(ctx, mission) : null;
  if (!to) return;
  const [door] = ctx.map.streets[streetId].reinforcementSpawns;
  const crew = men.map((e) => spawnEnemy(ctx, mission, e, 'assaut', door, to, to));
  // `arriveIn` et `clear` : `traffic` la gare dans ce temps, à cette distance de l'équipe au moins. 'gang' : elle est à eux, y remonter n'est pas un vol.
  const call = {
    model: RIDE_MODEL, role: 'gang' as const, to, from: null, siren: false, unitIds: crew.map((u) => u.id), arriveIn: ARRIVES, clear: STOP_AT.clear,
  };
  const id = callVehicle(ctx, call);
  if (id === null) {
    removeUnits(mission, new Set(call.unitIds));
    return;
  }
  for (const u of crew) Object.assign(u.ai!.memo, { auto: id, renfort: 'roule' });
  Object.assign(memo, { auto_id: id, auto_de: streetId });
  wait(rest);
}
/** Pour `world`, à l'heure du renfort : ceux qui restent à faire entrer à pied, peut-être personne. null : pas de voiture pour cette prise. */
export function afterCar(mission: MissionState): EnemyId[] | null {
  if (mission.memo.auto_pour !== callKey(mission)) return null;
  return String(mission.memo.auto_reste).split(',').filter((e) => e !== '') as EnemyId[];
}

/** Sur une voie qui longe la zone : assez près pour servir d'abri, hors de la zone, jamais sur l'équipe. */
function rideStop(ctx: SimContext, mission: MissionState): Vec2 | null {
  const { state, map } = ctx;
  const { captureZone } = map.streets[mission.streetId];
  const zone = rectCenter(captureZone);
  const outside = grown(captureZone, ZONE_MARGIN);
  const team = mission.units.filter((u) => u.faction === 'equipe' && isActive(u)).map((u) => u.pos);
  let best: Vec2 | null = null;
  let bestScore = -Infinity;
  for (const lane of lanesAround(map, zone, STOP_AT.max)) {
    if (lane.junction !== null) continue;
    for (const { x, z } of stepsOn(lane, 4)) {
      const p = { x, z };
      const d = distance(p, zone);
      const gap = team.reduce((g, t) => Math.min(g, distance(t, p)), STOP_AT.max);
      if (d < STOP_AT.min || d > STOP_AT.max || gap < STOP_AT.clear || inRect(p, outside)) continue;
      const score = gap - Math.abs(d - STOP_AT.best) + (lineOfSight(state, map, p, zone) ? AI.coverSearchRadius : 0);
      if (score > bestScore) {
        best = p;
        bestScore = score;
      }
    }
  }
  return best;
}

/** Il n'est plus un renfort : un homme de la rue comme un autre, qui réfléchit tout de suite. */
function joinStreet(b: Brain, u: AiUnit): void {
  delete u.ai.memo.renfort;
  delete u.ai.memo.auto;
  delete u.ai.memo.formeA;
  u.ai.memo.pretA = null;
  fresh(u);
  u.ai.nextThinkTick = b.ctx.state.time.tick;
  // La voiture ne sert plus : personne ne reste assis dedans.
  if (u.vehicleId !== null) act(b, u, { type: 'descendre' });
}

/** À chaque pas, après le moral. Sans voiture en route, ne fait rien. */
export function stepBackup(b: Brain): void {
  const { mission, ctx } = b;
  const { memo } = mission;
  const id = memo.auto_id;
  if (typeof id !== 'number') return;
  const crew = b.units.filter((u) => u.ai.memo.auto === id);
  if (!crew.length) {
    // Tous tombés, repartis ou déjà à l'assaut. La voiture reste, si elle est encore là.
    delete memo.auto_id;
    delete memo.auto_de;
    delete memo.auto_pret;
    return;
  }
  const fighting = (mission.kind === 'prise' || mission.kind === 'defense') && mission.streetId === memo.auto_de;
  const stage = callStatus(ctx.state, id);
  const aboard = crew.filter(riding);
  if (aboard.length) {
    if (stage === 'repart') return;
    if (!fighting && stage !== null) {
      // Trop tard : ils font demi-tour sans descendre.
      dismissVehicle(ctx, id);
      return;
    }
    if (stage === 'route') return;
    if (fighting) arriveTogether(b, aboard);
    else for (const u of aboard) joinStreet(b, u);
    return;
  }
  // Sortis : ils attendent que tous soient placés, jamais longtemps.
  if (typeof memo.auto_pret !== 'number' && crew.every(settled)) memo.auto_pret = b.now;
  const placed = typeof memo.auto_pret === 'number' && b.now - memo.auto_pret >= FORM.hold;
  const front = fighting ? battle(b) : null;
  if (!fighting || placed || crew.some((u) => b.now >= num(u, 'formeA', Infinity) || (u.vehicleId === null && onTop(b, u)))) for (const u of crew) {
    joinStreet(b, u);
    if (front && u.ai.memo.venu !== undefined) sendIn(b, u, front);
  }
}
/** Celui de l'équipe que la rue a vu en dernier ; sinon, le plus près de la zone. */
function battle(b: Brain): AiUnit['ai']['lastSeen'] {
  const { mission } = b;
  const told = b.units.filter((u) => u.faction === 'gang' && u.ai.streetId === mission.streetId && u.ai.mode === 'combat' && u.ai.lastSeen)
    .map((u) => u.ai.lastSeen!).sort((p, q) => q.at - p.at || p.unitId - q.unitId)[0];
  if (told) return told;
  const zone = rectCenter(b.ctx.map.streets[mission.streetId].captureZone);
  const near = mission.units.filter((u) => u.faction === 'equipe' && isActive(u) && u.vehicleId === null)
    .sort((p, q) => distance(p.pos, zone) - distance(q.pos, zone) || p.id - q.id)[0];
  return near ? { unitId: near.id, pos: { ...near.pos }, at: b.now } : null;
}
/** Il sait de quel côté on se bat, pas de quoi tirer à travers un mur : il lui faut toujours voir. */
function sendIn(b: Brain, u: AiUnit, seen: NonNullable<AiUnit['ai']['lastSeen']>): void {
  if (u.ai.mode === 'fuite') return;
  u.ai.lastSeen = { ...seen, pos: { ...seen.pos }, at: b.now };
  alarm(b, u, 0);
}
/** Descendu loin de la rue : il court vers elle, sans s'arrêter ni changer d'avis, jusqu'à ses abords ou jusqu'à un ennemi à portée. Vrai : la réflexion est faite. */
export function marches(b: Brain, u: AiUnit): boolean {
  if (!isSentIn(b, u) || fromStreet(b, u, u.pos) <= MISSIONS.sortie.actionRange || isStuck(u)) return false;
  const target = visibleTarget(b, u);
  if (target && distance(target.pos, u.pos) <= profile(u).range) return false;
  return act(b, u, { type: 'aller', to: { ...rectCenter(b.ctx.map.streets[u.ai.streetId].captureZone) }, run: true });
}
/** Descendu, et arrivé à sa place pour de bon. */
function settled({ vehicleId, pos, order, ai }: AiUnit): boolean {
  const going = order !== null && (order.type === 'aller' || order.type === 'couvrir') && distance(pos, order.to) > FORM.at;
  return vehicleId === null && typeof ai.memo.formeA === 'number' && !going;
}
/** L'équipe est déjà sur lui. */
function onTop(b: Brain, u: AiUnit): boolean {
  const target = visibleTarget(b, u);
  return target !== null && distance(target.pos, u.pos) <= FORM.radius;
}

/** Garée, bloquée, sans conducteur ou en feu : dans tous les cas on finit à pied, ensemble. */
function arriveTogether(b: Brain, crew: AiUnit[]): void {
  const { ctx, mission } = b;
  const front = frontOf(mission, mission.streetId);
  const weight = crew.reduce((sum, u) => sum + (u.enemy ? ENEMIES[u.enemy].moraleWeight : 0), 0);
  // Des hommes frais ne fuient pas en sortant de voiture parce que les autres ont fui avant eux.
  front.gangMorale = Math.max(front.gangMorale, Math.min(AI.gangMoraleStart, tuneOf(crew[0].gang).gangBreakThreshold + weight / 2));
  const { pos } = vehicleById(ctx.state, crew[0].vehicleId) ?? crew[0];
  for (const u of crew) {
    fresh(u);
    u.ai.memo.renfort = 'forme';
    // Arrêtée loin de la rue ou non, ils y vont.
    if (mission.kind === 'prise') u.ai.memo.venu = mission.sortie!.actionStartedAt;
    u.ai.memo.formeA = null;
    u.ai.nextThinkTick = ctx.state.time.tick;
  }
  crew[0].ai.memo.barkA = null;
  bark(b, crew[0], 'renforts');
  ctx.emit({ type: 'reinforcements_arrived', faction: 'gang', count: crew.length, pos: { x: pos.x, z: pos.z } });
}

/** Un homme de la voiture. Vrai : la réflexion est faite. */
export function thinkBackup(b: Brain, u: AiUnit): boolean {
  const { memo } = u.ai;
  if (memo.renfort === undefined) return false;
  if (riding(u)) return true;
  if (u.vehicleId !== null) {
    act(b, u, { type: 'descendre' });
    return true;
  }
  const car = vehicleById(b.ctx.state, num(u, 'auto', -1));
  const zone = rectCenter(b.ctx.map.streets[u.ai.streetId].captureZone);
  const threats = knownThreats(b, u).map((t) => t.pos);
  if (typeof memo.formeA !== 'number') {
    memo.formeA = b.now + FORM.time;
    // Une voiture qui brûle ou qui n'est plus là n'abrite personne ; arrêtée trop loin, on ne traîne pas autour.
    const useful = car && car.mode !== 'epave' && car.burnLeft === null && !tooFar(b, u, u.pos);
    const near = car?.pos ?? u.pos;
    const wish = { sight: threats[0] ?? zone, accept: (p: Vec2) => distance(p, near) <= FORM.radius };
    const spot = useful ? pickCover(b, u, near, [...threats, zone], wish) ?? (threats.length ? pickCover(b, u, near, threats, wish) : null) : null;
    if (spot && act(b, u, { type: 'couvrir', to: spot })) return true;
  }
  // Accroupi à sa place, il riposte sans la quitter : viser quelqu'un de trop loin le ferait partir seul.
  if (u.order?.type !== 'couvrir') dig(b, u);
  return true;
}
