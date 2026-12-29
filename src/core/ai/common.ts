/** Outils communs de l'IA : mémoire, ordres, déplacements, couverture, connaissances du groupe. */
import { AI, COMBAT, ENEMIES, GANGS, MEN, MISSIONS, WEAPONS, type AiData } from '../../data';
import { giveOrder } from '../combat';
import { angleDelta, areHostile, cellCenter, distance, headingTo, inRect, isActive, isUpstairs, rectCenter, toCell } from '../query';
import type {
  AiState, Cell, EntityId, EventOf, GameState, GangId, MissionState, Order, RemoteTarget, SimContext, StreetId, Unit, Vec2,
} from '../types';
import type { Feud } from './feud';
import { coverAgainst, findCover, findPath, isWalkable, lineOfSight, streetHomesOf } from '../world';
import { apart } from '../world/deck';

export type AiUnit = Unit & { ai: AiState };

/** Vue du pas en cours, reconstruite à chaque pas : rien ne survit hors de l'état. */
export interface Brain {
  ctx: SimContext;
  mission: MissionState;
  now: number;
  /** Unités non jouées encore debout. */
  units: AiUnit[];
  /** Toutes les unités debout, équipe comprise. */
  active: Unit[];
  byId: ReadonlyMap<EntityId, Unit>;
  /** Effet du temps qu'il fait sur la vue et l'ouïe. 1 en mission du menu. */
  sight: number;
  noise: number;
  /** Bagarres écrites par `city` : à qui chaque homme en veut. Vide hors sortie. */
  feuds: ReadonlyMap<EntityId, Feud>;
  /** V3. Le personnage, debout ou à terre ; ses hommes debout ; se laisse-t-il prendre ; à quel point la police le reconnaît. */
  boss: Unit | null;
  friends: readonly Unit[];
  yields: boolean;
  known: number;
}
/** Comme `unitById`, sans parcourir la liste. */
export function find(b: Brain, id: EntityId | null | undefined): Unit | null {
  return (id !== null && id !== undefined && b.byId.get(id)) || null;
}

export interface Sighting { unitId: EntityId; pos: Vec2; at: number }

// Réglages de structure (cadence de calcul, tolérances de grille), pas d'équilibrage.
/** Pas entre deux regards d'une même unité. */
export const LOOK_TICKS = 4;
/** Réflexions par pas au maximum ; le reste attend le pas suivant. */
export const MAX_THINKS = 4;
const ARRIVED = 1.2;
const STUCK_MOVE = 0.15;
const STUCK_THINKS = 4;
const COVER_CANDIDATES = 14;
const PATH_SAMPLES = 8;
/** En ville, chemins essayés au plus par point au hasard. */
const TOWN_PATHS = 3;
/** Écart de regard, en radians, en dessous duquel on fait déjà face. */
const FACING = Math.PI / 6;

// --- Ville ouverte : hors sortie, rien de tout ceci ne change quoi que ce soit ---------

export function inTown(b: Brain): boolean {
  return b.mission.sortie !== null;
}
/** On se bat pour cette rue : une prise ou une défense y est en cours, ou une mission à distance s'y joue sous nos yeux. */
export function contested(b: Brain, streetId: StreetId): boolean {
  const { kind } = b.mission;
  if (b.mission.streetId === streetId && (kind === 'prise' || kind === 'defense')) return true;
  return b.ctx.state.remote.missions.some((r) => r.live && remoteStreet(b, r.target) === streetId);
}
function remoteStreet(b: Brain, target: RemoteTarget): StreetId | null {
  if (target.type === 'rue') return target.streetId;
  const places: readonly { id: string; streetId: StreetId | null }[] = target.type === 'maison' ? streetHomesOf(b.ctx.map) : b.ctx.map.shops;
  const id = target.type === 'maison' ? target.homeId : target.shopId;
  return places.find((p) => p.id === id)?.streetId ?? null;
}
/** Même camp : même gang, et en ville la même rue. */
export function sameSide(b: Brain, u: AiUnit, o: AiUnit): boolean {
  return o.faction === u.faction && (u.faction !== 'gang' || (o.gang === u.gang && (!inTown(b) || o.ai.streetId === u.ai.streetId)));
}
export function fromStreet(b: Brain, u: AiUnit, p: Vec2): number {
  return distance(p, rectCenter(b.ctx.map.streets[u.ai.streetId].captureZone));
}
/** Il est venu se battre pour cette prise (`habit.ts`) : d'où qu'il parte, il va au combat au lieu de rentrer chez lui. */
export function isSentIn(b: Brain, u: AiUnit): boolean {
  const { kind, streetId, sortie } = b.mission;
  return u.ai.memo.venu !== undefined && kind === 'prise' && streetId === u.ai.streetId && u.ai.memo.venu === sortie?.actionStartedAt;
}
/**
 * En ville, un homme du gang ne quitte pas les abords de sa rue. Lancé dans un immeuble (`tower.ts`), il va jusqu'au bout. Venu de loin se battre, sa laisse
 * va jusqu'à lui et raccourcit quand il approche.
 */
export function tooFar(b: Brain, u: AiUnit, p: Vec2): boolean {
  if (!inTown(b) || u.faction !== 'gang' || u.ai.memo.imm !== undefined) return false;
  const gap = fromStreet(b, u, p), { actionRange } = MISSIONS.sortie;
  return gap > actionRange && (!isSentIn(b, u) || gap > fromStreet(b, u, u.pos));
}
/** Ville : on lui a tiré dessus il y a peu. */
export function attacked(b: Brain, u: AiUnit): boolean {
  return b.now - num(u, 'attaqueA', -Infinity) < AI.police.loseTrackAfter;
}
/** Se tourne vers un point sans quitter son poste : un pas dans sa direction. */
export function face(b: Brain, u: AiUnit, p: Vec2): void {
  const h = headingTo(u.pos, p);
  if (Math.abs(angleDelta(u.heading, h)) > FACING) {
    for (const turn of [0, Math.PI / 4, -Math.PI / 4]) {
      const to = cellCenter(toCell(beside(u.pos, u.pos.x + Math.sin(h + turn), u.pos.z + Math.cos(h + turn))));
      if (distance(to, u.pos) < 0.5 || distance(to, u.ai.home) > AI.coverSearchRadius) continue;
      if (!isWalkable(b.ctx.state, b.ctx.map, toCell(to)) || taken(b, u, to)) continue;
      if (act(b, u, { type: 'aller', to, run: false })) return;
    }
  }
  hold(b, u);
}

/** Le point (`x`, `z`) à l'étage de `ref`. Dans la rue, un point tout court. */
export const beside = (ref: Vec2, x: number, z: number): Vec2 => (isUpstairs(ref) ? { x, z, level: ref.level } : { x, z });

// --- Mémoire -----------------------------------------------------------------

export function num(u: AiUnit, key: string, fallback = 0): number {
  const v = u.ai.memo[key];
  return typeof v === 'number' ? v : fallback;
}
export function getPoint(u: AiUnit, key: string): Vec2 | null {
  const x = u.ai.memo[`${key}X`];
  const z = u.ai.memo[`${key}Z`];
  if (typeof x !== 'number' || typeof z !== 'number') return null;
  const level = u.ai.memo[`${key}N`];
  return typeof level === 'number' ? { x, z, level } : { x, z };
}
export function setPoint(u: AiUnit, key: string, p: Vec2 | null): void {
  u.ai.memo[`${key}X`] = p ? p.x : null;
  u.ai.memo[`${key}Z`] = p ? p.z : null;
  // L'étage, dans un immeuble seulement.
  if (p && isUpstairs(p)) u.ai.memo[`${key}N`] = p.level!;
  else delete u.ai.memo[`${key}N`];
}
export type Task = 'flanc' | 'bond' | 'repli' | 'degage';
export function setTask(u: AiUnit, task: Task | null): void {
  u.ai.memo.tache = task;
}

// --- Personnalité, tirée des données de l'ennemi et de son arme ----------------

/** Caractère d'un gang : `ai.json`, avec les valeurs de `gangs.json` par-dessus. */
const TUNED = Object.fromEntries(
  Object.entries(GANGS).map(([id, gang]) => [id, { ...AI, ...gang.ai }]),
) as Record<GangId, AiData>;
export function tuneOf(gang: GangId | null): AiData {
  return gang ? TUNED[gang] : AI;
}
export function tune(u: Unit): AiData {
  return tuneOf(u.gang);
}

export interface Profile { melee: boolean; boss: boolean; burst: boolean; closeRange: boolean; range: number }
export function profile(u: Unit): Profile {
  const w = WEAPONS[u.weapon.id];
  const range = (w.rangeBest + w.rangeMax) / 2;
  const mult = u.gang ? GANGS[u.gang].preferredRangeMult : 1;
  return {
    melee: w.melee,
    boss: u.enemy !== null && ENEMIES[u.enemy].boss,
    burst: w.burst > 1,
    closeRange: !w.melee && w.rangeBest < WEAPONS.pistolet.rangeBest,
    // Distance de tir confortable : à mi-chemin entre portée idéale et portée maximale.
    // Un gang patient tire de plus loin, sans dépasser ce que l'arme et l'œil permettent.
    range: mult > 1 ? Math.min(range * mult, w.rangeMax, COMBAT.vision.range) : range * mult,
  };
}
/** Temps de réaction : plus l'homme tire bien, plus il est vif. */
export function reaction(u: Unit): number {
  return AI.thinkInterval * (2 - u.stats.skills.tir / MEN.skillMax);
}
/** Un tirage, ou deux si la personnalité y pousse. */
export function wants(b: Brain, chance: number, keen: boolean): boolean {
  return b.ctx.rng.chance(keen ? 1 - (1 - chance) ** 2 : chance);
}
export function pause(b: Brain): number {
  return b.ctx.rng.range(AI.patrolPause[0], AI.patrolPause[1]);
}

// --- Événements et ordres --------------------------------------------------------

export function bark(b: Brain, u: AiUnit, kind: EventOf<'bark'>['kind']): void {
  if (b.now < num(u, 'barkA')) return;
  u.ai.memo.barkA = b.now + AI.patrolPause[0];
  b.ctx.emit({ type: 'bark', unitId: u.id, pos: { ...u.pos }, kind });
}

function sameOrder(a: Order | null, o: Order): boolean {
  if (!a || a.type !== o.type) return false;
  switch (o.type) {
    case 'aller':
    case 'couvrir': {
      const to = (a as typeof o).to;
      return distance(to, o.to) < 0.1;
    }
    case 'tirer':
      return (a as typeof o).targetId === o.targetId;
    case 'attendre':
    case 'recharger':
      return true;
    default:
      return false;
  }
}
/** Donne l'ordre s'il change quelque chose. Faux s'il est refusé. */
export function act(b: Brain, u: AiUnit, order: Order): boolean {
  // À bord, tout autre ordre ferait descendre. Les passagers tirent d'eux-mêmes.
  if (u.vehicleId !== null && order.type !== 'conduire' && order.type !== 'descendre') return false;
  if (sameOrder(u.order, order)) return true;
  if ((order.type === 'aller' || order.type === 'couvrir') && tooFar(b, u, order.to)
    && fromStreet(b, u, order.to) > fromStreet(b, u, u.pos)) return false;
  const refused = giveOrder(b.ctx, u.id, order);
  if (refused === null) return true;
  if (refused === 'introuvable') u.ai.memo.echec = true;
  return false;
}
export function hold(b: Brain, u: AiUnit): void {
  act(b, u, { type: 'attendre' });
}
/** S'accroupit sur sa case et riposte. */
export function dig(b: Brain, u: AiUnit): void {
  act(b, u, { type: 'couvrir', to: cellCenter(toCell(u.pos)) });
}

/** Destination de l'ordre en cours si l'unité est encore en route. */
export function travelling(u: Unit): boolean {
  const o = u.order;
  if (!o) return false;
  if (o.type === 'fuir') return true;
  return (o.type === 'aller' || o.type === 'couvrir') && distance(u.pos, o.to) > ARRIVED;
}

/**
 * Va à un point, rend vrai une fois arrivé. Si l'ordre s'est terminé un peu à côté
 * (case occupée, arrivée déplacée par la recherche de chemin), on se considère arrivé.
 */
export function goTo(b: Brain, u: AiUnit, to: Vec2, run: boolean): boolean {
  const memo = u.ai.memo;
  const key = `${to.x.toFixed(1)}|${to.z.toFixed(1)}`;
  const idle = u.order === null || u.order.type === 'attendre';
  if (distance(u.pos, to) <= ARRIVED || (memo.trajet === key && idle)) {
    memo.trajet = null;
    return true;
  }
  if (act(b, u, { type: 'aller', to: { ...to }, run })) memo.trajet = key;
  return false;
}

/** Vrai si l'unité n'avance plus alors qu'elle devrait, ou si son dernier ordre a échoué. */
export function isStuck(u: AiUnit): boolean {
  const memo = u.ai.memo;
  const last = getPoint(u, 'pos');
  setPoint(u, 'pos', u.pos);
  let chasing = false;
  if (u.order?.type === 'tirer' && WEAPONS[u.weapon.id].melee) chasing = u.action === 'marche' || u.action === 'course';
  const still = last !== null && distance(last, u.pos) < STUCK_MOVE;
  memo.bloque = still && u.actionLeft <= 0 && (travelling(u) || chasing) ? num(u, 'bloque') + 1 : 0;
  const failed = memo.echec === true;
  memo.echec = false;
  return failed || num(u, 'bloque') >= STUCK_THINKS;
}
/** Sortie de secours : oublie le plan, évite la case visée, fait un pas de côté. */
export function unstick(b: Brain, u: AiUnit): void {
  const memo = u.ai.memo;
  if (u.order && 'to' in u.order && u.order.to) memo.evite = cellKey(toCell(u.order.to));
  memo.bloque = 0;
  memo.trajet = null;
  memo.etapes = 0;
  memo.decideA = 0;
  setPoint(u, 'suite', null);
  const p = randomSpot(b, u.pos, 3, true);
  setTask(u, p ? 'degage' : null);
  if (p) act(b, u, { type: 'aller', to: p, run: u.ai.mode !== 'calme' });
  else hold(b, u);
}

// --- Terrain ---------------------------------------------------------------------

function cellKey(c: Cell): string {
  return `${c.cx},${c.cz}`;
}
export function inFire(b: Brain, p: Vec2): boolean {
  return b.mission.fires.some((f) => !apart(f.pos, p) && distance(f.pos, p) < f.radius + 0.5);
}
export function randomSpot(b: Brain, around: Vec2, radius: number, reachable: boolean): Vec2 | null {
  const { state, map, rng } = b.ctx;
  const c = toCell(around);
  const r = Math.max(1, Math.round(radius));
  let paths = inTown(b) ? TOWN_PATHS : Infinity;
  for (let i = 0; i < 10; i++) {
    const cell = { ...c, cx: c.cx + rng.int(-r, r), cz: c.cz + rng.int(-r, r) };
    const p = cellCenter(cell);
    if (!inRect(p, b.mission.area) || !isWalkable(state, map, cell) || inFire(b, p)) continue;
    if (distance(p, around) < 1.5) continue;
    if (reachable && !findPath(state, map, around, p)) {
      if (--paths <= 0) return null;
      continue;
    }
    return p;
  }
  return null;
}
export function taken(b: Brain, u: AiUnit, p: Vec2): boolean {
  return b.active.some((o) => o.id !== u.id
    && (distance(o.pos, p) < 0.8 || (o.faction === u.faction && o.order?.type === 'couvrir' && distance(o.order.to, p) < 0.8)));
}

export interface CoverWish {
  /** Garder la vue sur ce point. */
  sight?: Vec2;
  accept?: (p: Vec2) => boolean;
}
/** Meilleure case à couvert : proche, bien classée, avec vue, à distance de tir. */
export function pickCover(b: Brain, u: AiUnit, around: Vec2, threats: Vec2[], wish: CoverWish = {}): Vec2 | null {
  if (!threats.length) return null;
  const { state, map } = b.ctx;
  const range = profile(u).range;
  let best: Vec2 | null = null;
  let bestScore = Infinity;
  let seen = 0;
  for (const cell of findCover(state, map, around, threats, AI.coverSearchRadius)) {
    if (seen >= COVER_CANDIDATES) break;
    const p = cellCenter(cell);
    if (cellKey(cell) === u.ai.memo.evite || !inRect(p, b.mission.area)) continue;
    if (wish.accept && !wish.accept(p)) continue;
    if (taken(b, u, p) || inFire(b, p)) continue;
    // Score en mètres : le trajet, plus un demi-mètre par rang perdu, plus les défauts de la position.
    let score = distance(u.pos, p) + seen / 2;
    seen++;
    if (wish.sight) {
      score += Math.max(0, distance(p, wish.sight) - range);
      if (!lineOfSight(state, map, p, wish.sight)) score += AI.coverSearchRadius;
    }
    if (score < bestScore) {
      bestScore = score;
      best = p;
    }
  }
  return best;
}
export function covered(b: Brain, u: Unit, from: Vec2): boolean {
  return coverAgainst(b.ctx.state, b.ctx.map, u.pos, from) !== 'aucune';
}
export function sees(b: Brain, u: Unit, p: Vec2): boolean {
  return lineOfSight(b.ctx.state, b.ctx.map, u.pos, p);
}
/** Longueur du trajet, alourdie par la part vue depuis `watcher`. null si pas de chemin. */
export function pathCost(b: Brain, from: Vec2, to: Vec2, watcher: Vec2): { cost: number; exposed: number } | null {
  const { state, map } = b.ctx;
  const path = findPath(state, map, from, to);
  if (!path) return null;
  let length = 0;
  let prev = from;
  for (const p of path) {
    length += distance(prev, p);
    prev = p;
  }
  const step = Math.max(1, Math.ceil(path.length / PATH_SAMPLES));
  let samples = 0;
  let exposed = 0;
  for (let i = 0; i < path.length; i += step) {
    samples++;
    if (lineOfSight(state, map, path[i], watcher)) exposed++;
  }
  const share = samples ? exposed / samples : 0;
  return { cost: length * (1 + share), exposed: share };
}

// --- Connaissances du groupe --------------------------------------------------------

export function alliesOf(b: Brain, u: AiUnit): AiUnit[] {
  return b.units.filter((o) => sameSide(b, u, o) && o.id !== u.id);
}
export function fightingAllies(b: Brain, u: AiUnit): AiUnit[] {
  return alliesOf(b, u).filter((o) => o.ai.mode === 'combat');
}
/** Pour la police, `lastSeen` ne parle que de l'équipe (`world` s'en sert) ; le gang vu va dans la mémoire. */
export function remember(b: Brain, u: AiUnit, seen: Unit): void {
  if (u.faction === 'police' && seen.faction !== 'equipe') {
    u.ai.memo.rivalId = seen.id;
    u.ai.memo.rivalA = b.now;
    setPoint(u, 'rival', seen.pos);
  } else {
    u.ai.lastSeen = { unitId: seen.id, pos: { ...seen.pos }, at: b.now };
  }
}
function sightingsOf(u: AiUnit): Sighting[] {
  const list: Sighting[] = u.ai.lastSeen ? [u.ai.lastSeen] : [];
  const rival = getPoint(u, 'rival');
  if (rival) list.push({ unitId: num(u, 'rivalId'), pos: rival, at: num(u, 'rivalA') });
  return list;
}
/** Positions ennemies connues du groupe, la plus fraîche par ennemi, triées par fraîcheur. */
export function knownThreats(b: Brain, u: AiUnit): Sighting[] {
  const byId = new Map<EntityId, Sighting>();
  for (const o of b.units) {
    if (!sameSide(b, u, o)) continue;
    // Le gang partage à portée de voix, la police a la radio.
    if (o.id !== u.id && ((o.ai.mode !== 'combat' && o.ai.memo.arrete !== true) || (u.faction !== 'police' && distance(o.pos, u.pos) > AI.hearingRange))) continue;
    for (const s of sightingsOf(o)) {
      if (b.now - s.at > AI.police.loseTrackAfter) continue;
      const old = byId.get(s.unitId);
      if (old && old.at >= s.at) continue;
      const target = find(b, s.unitId);
      if (target && isActive(target) && areHostile(u, target) && target.ai?.role !== 'secours') byId.set(s.unitId, s);
    }
  }
  return [...byId.values()].sort((p, q) => q.at - p.at || p.unitId - q.unitId);
}
/** Le groupe a vérifié : il n'y a plus personne à cet endroit. */
export function clearSighting(b: Brain, u: AiUnit, s: Sighting): void {
  for (const o of b.units) {
    if (!sameSide(b, u, o)) continue;
    if (o.ai.lastSeen?.unitId === s.unitId && o.ai.lastSeen.at <= s.at) {
      setPoint(o, 'piste', s.pos);
      o.ai.lastSeen = null;
    }
    if (o.ai.memo.rivalId === s.unitId && num(o, 'rivalA') <= s.at) setPoint(o, 'rival', null);
  }
}
/** Cible vue au dernier regard. */
export function visibleTarget(b: Brain, u: AiUnit): Unit | null {
  if (b.now - num(u, 'voitA', -Infinity) > AI.thinkInterval) return null;
  const target = find(b, num(u, 'voit', -1));
  return target && isActive(target) ? target : null;
}
export function outOfAmmo(u: Unit): boolean {
  return !WEAPONS[u.weapon.id].melee && u.weapon.ammo <= 0 && u.weapon.reserve <= 0;
}
export function overwhelmed(u: Unit): boolean {
  return u.stress >= COMBAT.stress.panicThreshold && u.hp < u.stats.maxHp * tune(u).retreatHpFraction;
}
