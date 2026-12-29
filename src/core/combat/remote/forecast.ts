/** Missions à distance : ce qu'on a le droit d'envoyer, et ce que ça donnera. Tout est pur, sans aucun tirage. */
import { CLOCK, COMBAT, MEN, REMOTE, WEAPONS } from '../../../data';
import { isManAvailable, manStats } from '../../economy';
import { findRoute } from '../../nav/route';
import { clamp, distance, itemById, manById, rectCenter } from '../../query';
import {
  REMOTE_KINDS,
  type EntityId, type Forecast, type GameState, type HeldWeaponId, type RejectReason, type RemoteKind, type RemotePlan,
  type RemoteTarget, type Route, type StreetId, type UnitStats, type Vec2,
} from '../../types';
import { getMap, homeDef, isHouse, remotePlace, streetDifficulty, streetFoes, streetHomesOf, type Foes } from '../../world';
import { isOwned } from '../../world/home/facts';
import { ruinRisk, safeDues } from '../../world/racket';
import { openBases } from '../../world/turf';
import { BURST_PAUSE } from '../attack';

const TARGETS: Record<RemoteKind, readonly RemoteTarget['type'][]> = {
  attaquer: ['rue'], defendre: ['rue'], escorter: ['rue'], racketter: ['commerce'], cambrioler: ['maison'], surveiller: ['rue', 'maison'],
};

export function sameTarget(a: RemoteTarget, b: RemoteTarget): boolean {
  return (a.type === 'rue' && b.type === 'rue' && a.streetId === b.streetId)
    || (a.type === 'commerce' && b.type === 'commerce' && a.shopId === b.shopId)
    || (a.type === 'maison' && b.type === 'maison' && a.homeId === b.homeId);
}
/** L'équipe part de la base ouverte la plus proche de la cible, et y rentre. */
export function baseFor(state: GameState, to: Vec2): Vec2 {
  return openBases(state).map((b) => rectCenter(b.entrance)).reduce((a, b) => (distance(b, to) < distance(a, to) ? b : a));
}

// ---------------------------------------------------------------------------
// Refus
// ---------------------------------------------------------------------------

function checkTarget(state: GameState, { kind, target }: RemotePlan): RejectReason | null {
  const { now } = state.time;
  if (!TARGETS[kind].includes(target.type) || !remotePlace(target)) return 'introuvable';
  // Pas encore d'équipe envoyée dans un appartement : il faut y monter soi-même.
  const home = target.type === 'maison' ? homeDef(target.homeId) : null;
  if (home?.towerId !== undefined && !isHouse(home)) return 'introuvable';
  const { unlock } = REMOTE.kinds[kind];
  if (unlock && !state.unlocks.includes(unlock)) return 'verrouille';
  // Celle qui rentre avec l'argent compte encore : la cible n'est notée comme visitée qu'à son retour.
  if (state.remote.missions.some((m) => m.kind === kind && (m.outcome === null || m.outcome === 'reussite') && sameTarget(m.target, target))) return 'deja_fait';
  // La même équipe ne refait pas le même coup en boucle, même si `world` n'a rien noté sur la cible.
  const rest = now - CLOCK.weekDays * CLOCK.dayLength;
  const recent = state.remote.history.some((h) => h.kind === kind && h.outcome === 'reussite' && h.endedAt > rest && sameTarget(h.target, target));
  if (target.type === 'rue') {
    const { owner, attack } = state.streets[target.streetId];
    if (kind === 'attaquer') {
      if (owner === 'joueur') return 'rue_deja_tenue';
      return state.unlocks.includes(target.streetId) ? null : 'verrouille';
    }
    if (kind === 'defendre') {
      if (owner !== 'joueur') return 'rue_non_tenue';
      // Un assaut annoncé se défend toujours.
      if (attack?.warned) return null;
    }
    // Une rue encore fermée au joueur l'est aussi à ses équipes, même pour regarder ou escorter. Celles d'un gang restent ouvertes, à leur difficulté.
    if (owner !== 'joueur' && !state.unlocks.includes(target.streetId)) return 'verrouille';
    return recent && kind !== 'surveiller' ? 'deja_fait' : null;
  }
  if (kind === 'surveiller' && target.type === 'maison') {
    if (isOwned(state, target.homeId)) return 'bien_occupe';
    return state.homes.list[target.homeId]?.scouted >= 1 ? 'deja_connu' : null;
  }
  if (recent) return 'deja_fait';
  if (isSpent(state, target)) return 'deja_fait';
  if (target.type === 'commerce') return null;
  if (isOwned(state, target.homeId)) return 'bien_occupe';
  if (state.homes.active?.homeId === target.homeId) return 'pas_au_calme';
  return null;
}
/** Commerce ou maison déjà passé à la caisse cette semaine, par n'importe qui. */
export function isSpent(state: GameState, target: RemoteTarget): boolean {
  const until = target.type === 'commerce' ? state.shops[target.shopId].nextDueAt : target.type === 'maison' ? state.homes.list[target.homeId]?.restUntil : 0;
  return (until ?? 0) > state.time.now;
}

export function checkPlan(state: GameState, plan: RemotePlan): RejectReason | null {
  const { manIds, kind, stance } = plan;
  // Même verrou partout : la carte, le téléphone et ceux qui appellent.
  if (!state.unlocks.includes('missions_equipe')) return 'verrouille';
  if (!REMOTE_KINDS.includes(kind) || !REMOTE.stances[stance]) return 'introuvable';
  const reason = checkTarget(state, plan);
  if (reason) return reason;
  if (!manIds.length || new Set(manIds).size !== manIds.length) return 'equipe_invalide';
  if (manIds.length > REMOTE.menMax) return 'trop_de_monde';
  if (manIds.some((id) => !state.men.some((m) => m.id === id))) return 'introuvable';
  if (manIds.some((id) => !isManAvailable(state, id) || state.mission?.units.some((u) => u.manId === id)
    // Dans l'escalier d'un immeuble, il est encore de la sortie.
    || state.homes.trips?.some((t) => t.unit.manId === id))) return 'homme_indisponible';
  return state.remote.missions.filter((m) => m.memo.fini !== true).length >= REMOTE.max ? 'trop_de_missions' : null;
}

/** Sans objet pour cette mission : pas même à montrer. */
const OFF_LIST: ReadonlySet<RejectReason> = new Set(['rue_deja_tenue', 'rue_non_tenue', 'bien_occupe', 'deja_connu']);
/** Cibles à montrer pour cette mission, avec leur refus éventuel. Seule liste, pour la carte et le téléphone. Pure. */
export function teamTargets(state: GameState, kind: RemoteKind): { target: RemoteTarget; reason: RejectReason | null }[] {
  const map = getMap(), types = TARGETS[kind];
  const all: RemoteTarget[] = [
    ...(types.includes('rue') ? map.streetIds.map((streetId): RemoteTarget => ({ type: 'rue', streetId })) : []),
    ...(types.includes('commerce') ? map.shops.map((x): RemoteTarget => ({ type: 'commerce', shopId: x.id })) : []),
    ...(types.includes('maison') ? streetHomesOf(map).map((x): RemoteTarget => ({ type: 'maison', homeId: x.id })) : []),
  ];
  const shut = !state.unlocks.includes('missions_equipe');
  return all.map((target) => ({ target, reason: checkTarget(state, { kind, target, manIds: [], stance: 'prudent' }) }))
    .filter((x) => x.reason === null || !OFF_LIST.has(x.reason))
    .map((x) => (shut ? { ...x, reason: 'verrouille' } : x));
}

/** Ceux d'en face, en ce moment, si une équipe a surveillé cette rue depuis moins d'un jour. Sinon null : on ne sait pas. */
export function watchedFoes(state: GameState, streetId: StreetId): Foes | null {
  const since = state.time.now - CLOCK.dayLength;
  const seen = state.remote.history.some((h) => h.kind === 'surveiller' && h.outcome === 'reussite' && h.endedAt > since && h.target.type === 'rue' && h.target.streetId === streetId);
  return seen && state.streets[streetId].owner === 'gang' ? streetFoes(state, streetId, 'ici') : null;
}

// ---------------------------------------------------------------------------
// Prévision
// ---------------------------------------------------------------------------

const RISKIEST = Math.max(...REMOTE_KINDS.map((k) => REMOTE.kinds[k].injury));

/** Arme en main : dégâts par seconde, chance de toucher et portée ensemble. Racine cubique : une arme aide, elle ne fait pas tout. */
function firepower(id: HeldWeaponId, mods: Partial<UnitStats['mods']> = {}): number {
  const w = WEAPONS[id];
  const interval = (w.burst > 1 ? (w.fireInterval * (w.burst - 1 + BURST_PAUSE)) / w.burst : w.fireInterval) / (1 + (mods.cadence ?? 0));
  const hit = clamp((w.melee ? COMBAT.melee.base : COMBAT.hit.base) + w.accuracy + (mods.precision ?? 0), COMBAT.hit.min, COMBAT.hit.max);
  return Math.cbrt((w.damage * w.pellets * (1 + (mods.degats ?? 0)) * hit * w.rangeMax * (1 + (mods.portee ?? 0))) / interval);
}

/**
 * Force d'un homme : sa compétence, pondérée par son arme, sa vie, son armure et ses nerfs. Plus la mission est dangereuse,
 * plus ceux-là comptent : un fusil n'aide pas à surveiller une rue. Traits et bonus d'objets sont déjà dans `manStats`.
 */
export function forceOf(state: GameState, manId: EntityId, kind: RemoteKind): number {
  const man = manById(state, manId);
  if (!man) return 0;
  const { skills, maxHp, mods } = manStats(state, manId);
  const weapon = (itemById(state, man.equipment.arme)?.base ?? 'poings') as HeldWeaponId;
  const { skill, injury } = REMOTE.kinds[kind];
  const level = skills[skill === 'tir' && WEAPONS[weapon].melee ? 'corps_a_corps' : skill];
  const fight = (firepower(weapon, mods) / firepower('pistolet')) * (maxHp / MEN.baseHp)
    * (1 + mods.armure / WEAPONS.pistolet.damage) * Math.max(0, 1 - mods.stress_gain);
  return level * fight ** (injury / RISKIEST) * startHealth(state, manId);
}
/** Un blessé léger part déjà diminué. */
export function startHealth(state: GameState, manId: EntityId): number {
  return manById(state, manId)?.injury ? MEN.injury.hpFractionLegere : 1;
}

/** Ce que vaut la cible : 1 pour la plus simple. Rapporte et résiste d'autant plus. */
export function gradeOf(state: GameState, target: RemoteTarget, streetId: StreetId): { power: number; money: number } {
  if (target.type === 'maison') {
    const level = REMOTE.levelPower[homeDef(target.homeId)!.level];
    return { power: level * (1 + REMOTE.difficultyPower * (state.homes.list[target.homeId]?.protection ?? 0)), money: level };
  }
  const grade = 1 + REMOTE.difficultyPower * (streetDifficulty(state, streetId) - 1);
  return { power: grade, money: grade };
}

export function forecastOf(state: GameState, plan: RemotePlan): Forecast {
  const site = remotePlace(plan.target)!;
  const kind = REMOTE.kinds[plan.kind], stance = REMOTE.stances[plan.stance];
  const grade = gradeOf(state, plan.target, site.streetId);
  const against = kind.power * grade.power;
  const force = plan.manIds.reduce((sum, id) => sum + forceOf(state, id, plan.kind), 0);
  const chance = clamp(force / (force + against) + stance.chance, REMOTE.minChance, REMOTE.maxChance);
  // Les risques des données valent à forces égales. Un homme seul qui tombe, c'est la mission qui échoue.
  const exposure = (2 * against) / (force + against);
  const cap = plan.manIds.length > 1 ? REMOTE.maxChance : 1 - chance;
  const injury = Math.min(cap, kind.injury * stance.injury * exposure);
  // Prudente, l'équipe s'arrête avant de ruiner le commerçant.
  const most = plan.target.type === 'commerce' && plan.stance === 'prudent' ? safeDues(state, plan.target.shopId) : Infinity;
  const money: [number, number] = [Math.min(most, Math.round(kind.money[0] * stance.money * grade.money)), Math.min(most, Math.round(kind.money[1] * stance.money * grade.money))];
  return {
    chance,
    duration: 2 * travelTime(baseFor(state, site.pos), site.pos) + actionTime(plan),
    money,
    influence: kind.influence,
    injury, death: Math.min(injury, kind.death * stance.death * exposure),
    heat: kind.heat * stance.heat,
  };
}
/** Racket : risque que le commerçant fasse faillite si l'équipe réussit. Même somme et même règle qu'au retour. null : autre mission. */
export function ruinRiskOf(state: GameState, plan: RemotePlan): number | null {
  if (plan.target.type !== 'commerce') return null;
  const { money, duration } = forecastOf(state, plan);
  return ruinRisk(state, plan.target.shopId, money, duration);
}

/** Au-delà de `from` mètres à vol d'oiseau, l'équipe prend une voiture : par les rues, à `speed` m/s, `max` secondes au plus par sens. */
const RIDE = REMOTE.ride;
/** Trajets déjà cherchés, de chaque base à chaque cible : les prévisions du téléphone les relisent sans cesse. La carte ne change pas. */
let rides: { map: ReturnType<typeof getMap>; of: Map<string, Route | null> } | null = null;
/** Par les rues, de la base à la cible. null : assez près pour y aller à pied. */
export function rideTo(from: Vec2, to: Vec2): Route | null {
  if (distance(from, to) < RIDE.from) return null;
  const map = getMap(), key = `${from.x},${from.z},${to.x},${to.z}`;
  if (rides?.map !== map) rides = { map, of: new Map() };
  let route = rides.of.get(key);
  if (route === undefined) rides.of.set(key, (route = findRoute(map, from, to, 'voiture')));
  return route;
}
/** Secondes d'un aller, ou d'un retour. */
export function travelTime(from: Vec2, to: Vec2): number {
  if (distance(from, to) < RIDE.from) return distance(from, to) / REMOTE.speed;
  return Math.min(RIDE.max, (rideTo(from, to)?.length ?? distance(from, to)) / RIDE.speed);
}
/** Où en est l'équipe, à cette part de l'aller. */
export function pointOnWay(from: Vec2, to: Vec2, share: number): Vec2 {
  const route = rideTo(from, to);
  if (!route) return { x: from.x + (to.x - from.x) * share, z: from.z + (to.z - from.z) * share };
  let left = share * route.length;
  for (let i = 1; i < route.points.length; i++) {
    const a = route.points[i - 1], b = route.points[i], len = distance(a, b), t = len ? Math.min(1, left / len) : 1;
    if (left <= len || i === route.points.length - 1) return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
    left -= len;
  }
  return { x: to.x, z: to.z };
}
export const actionTime = (plan: Pick<RemotePlan, 'kind' | 'stance'>): number => REMOTE.kinds[plan.kind].duration * REMOTE.stances[plan.stance].duration;

/** On s'y bat dès l'arrivée ; ailleurs, seulement si ça tourne mal. */
export const isAssault = (kind: RemoteKind): boolean => kind === 'attaquer' || kind === 'defendre';
