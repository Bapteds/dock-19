/** Ce qu'on sait d'une maison sans y entrer : repérage, alarme, serrure, butin attendu. Pur, sauf `scout`. */
import { CITY as TOWN, CLOCK, GOODS, HOMES, type Range } from '../../../data';
import { clockOf } from '../../city';
import { emptyHours, householdOf, isOpen, presentAt } from '../../npc';
import { V4_OPEN, clamp } from '../../query';
import {
  HOME_FACTS, HOME_LEVELS,
  type GameState, type GoodId, type HomeDef, type Resident, type SimContext, type Vec2,
} from '../../types';
import { CITY } from '../city';
import { houseId } from '../sheet';
import { noteRobbery } from './doors';
import { isOwnHome } from '../../property/keys';
import { homeById, homeState, marksOf } from './flats';
import { layoutOf } from './interior';
import { isRented, isVenueOpen } from '../venue/facts';

/** Marge autour de la moyenne : une estimation n'est jamais juste. */
const DOUBT = 0.3;

/** Maison ou appartement ouvert. */
export const homeDef = (homeId: string | null): HomeDef | null => homeById(CITY, homeId);

/** 0 à 1, toujours le même pour ce bâtiment. */
function luck(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}
const guarded: ReadonlySet<string> = new Set(HOMES.houses.flatMap((h) => (h.guarded ? [h.id] : [])));
/** Maison des Cèdres : une alarme, un vigile dedans et une ronde devant (`watch.ts`). */
export const isGuarded = (home: HomeDef): boolean => home.towerId !== undefined && guarded.has(home.towerId);
/** Tirée du bâtiment. Après deux vols, le propriétaire en a fait poser une. */
export function hasAlarm(state: GameState, home: HomeDef): boolean {
  return isGuarded(home) || luck(`${home.id}:alarme`) < HOMES.levels[home.level].alarm || homeState(state, home.id).protection >= 2;
}
/** Difficulté de la serrure : celle du niveau, plus un cran par vol. */
export function lockLevel(state: GameState, home: HomeDef): number {
  return HOMES.levels[home.level].lock + homeState(state, home.id).protection;
}
/** Délai de la police après l'alarme : les beaux quartiers sont mieux servis. */
export function policeDelay(home: HomeDef): number {
  return HOMES.alarm.policeDelay + HOMES.alarm.policeDelayPerLevel * HOME_LEVELS.indexOf(home.level);
}
/** Boutique ouverte au public : porte ouverte, alarme coupée, le commerçant est là. */
export function isOpenShop(state: GameState, home: HomeDef): boolean {
  if (home.kind === 'commerce' && home.towerId !== undefined) return isVenueOpen(state, home.towerId);
  return home.kind === 'commerce' && (V4_OPEN ? isOpen(state, home.id) : !clockOf(state.time.now).night);
}
/** Achetée ou squattée par le joueur. Un logement n'est qu'une part de son immeuble : le reste se cambriole. */
export function isOwned(state: GameState, homeId: string): boolean {
  return isOwnHome(state, homeId) || isRented(state, homeId) || CITY.properties.some((p) => (p.buildingId === homeId || houseId(p.buildingId) === homeId) && p.kind !== 'studio' && p.kind !== 'appartement'
    && (state.estate.list[p.id]?.tenure ?? 'aucune') !== 'aucune');
}

export interface HomeFacts {
  scouted: number;
  /** Rien à voler avant cet instant. */
  restUntil: number;
  protection: number;
  owned: boolean;
  openShop: boolean;
  /** null tant que ce n'est pas découvert, dans l'ordre de `HOME_FACTS`. */
  residents: Resident[] | null;
  /** Ceux qui sont là en ce moment. */
  present: string[] | null;
  /** Quand elle est vide d'habitude, en heures. Appris avec les horaires. 'jamais' : il y a presque toujours quelqu'un. */
  empty: { from: number; to: number } | 'jamais' | null;
  alarm: boolean | null;
  /** Valeur estimée, argent et objets ensemble. `safe` : il y a un coffre. */
  loot: { value: Range; safe: boolean } | null;
}
export function homeFacts(state: GameState, homeId: string): HomeFacts | null {
  const home = homeDef(homeId);
  if (!home) return null;
  const { scouted, restUntil, protection } = homeState(state, homeId);
  // Les noms se lisent aussi sur les boîtes aux lettres.
  const named = home.towerId !== undefined && !!state.homes.towers?.[home.towerId]?.namesRead;
  const known = (i: number) => (i === 0 && named) || scouted >= (i + 1) / HOME_FACTS.length - 1e-6;
  return {
    scouted, restUntil, protection, owned: isOwned(state, homeId), openShop: isOpenShop(state, home),
    residents: known(0) ? householdOf(state, homeId) : null,
    present: known(1) ? presentAt(state, homeId).map((r) => r.id) : null,
    empty: known(1) ? emptyHours(householdOf(state, homeId)) ?? 'jamais' : null,
    alarm: known(2) ? hasAlarm(state, home) : null,
    loot: known(3) ? expectedLoot(home) : null,
  };
}

function expectedLoot(home: HomeDef): NonNullable<HomeFacts['loot']> {
  const { valueMult, moneyMult } = HOMES.levels[home.level];
  const middle = ([a, b]: Range) => (a + b) / 2;
  let value = 0, safe = false;
  for (const { loot } of layoutOf(home).furniture) {
    if (!loot) continue;
    safe ||= loot === 'coffre';
    const table = HOMES.lootTables[loot], goods = Object.entries(table.goods) as [GoodId, number][];
    const weight = goods.reduce((sum, [, w]) => sum + w, 0);
    value += middle(table.money) * moneyMult
      + middle(table.count) * valueMult * goods.reduce((sum, [id, w]) => sum + middle(GOODS[id].value) * w, 0) / weight;
  }
  const round = (n: number) => Math.round(n / 10) * 10;
  return { value: [round(value * (1 - DOUBT)), round(value * (1 + DOUBT))], safe };
}

/** Fait avancer l'observation et annonce chaque fait découvert. */
export function scout(ctx: SimContext, homeId: string, amount: number): void {
  const home = marksOf(ctx.state, homeId), before = home.scouted;
  home.scouted = clamp(before + amount, 0, 1);
  HOME_FACTS.forEach((fact, i) => {
    const at = (i + 1) / HOME_FACTS.length - 1e-6;
    if (before < at && home.scouted >= at) ctx.emit({ type: 'home_scouted', homeId, fact });
  });
}

/** Vidée : au repos, puis serrure changée et mieux protégée (V4 : à la découverte). Alarme et butin sont à repérer de nouveau. */
export function markRobbed(ctx: SimContext, homeId: string, known = false): void {
  const home = marksOf(ctx.state, homeId);
  home.restUntil = ctx.state.time.now + HOMES.restDays * CLOCK.dayLength;
  home.robberies++;
  noteRobbery(ctx, homeId, known);
}
/** Serrure neuve, et un cran de protection. Pour `doors.ts`. */
export function changeLock(state: GameState, homeId: string): void {
  const home = marksOf(state, homeId);
  home.protection = Math.min(HOMES.maxProtection, home.protection + 1);
  home.scouted = Math.min(home.scouted, 0.5);
}

/** Rayon entendu : la nuit, la pluie et la radio en couvrent une part. */
export function noiseRadius(state: GameState, base: number, radio: boolean): number {
  const { search } = HOMES, { current } = state.city.weather;
  const rain = TOWN.weather.types[current].noiseMult < 1 ? Math.min(TOWN.weather.types[current].noiseMult, search.rainCover)
    : current === 'pluie' ? search.rainCover : 1;
  return base * (clockOf(state.time.now).night ? search.nightCover : 1) * rain * (radio ? search.radioCover : 1);
}
export function makeNoise(
  ctx: SimContext, pos: Vec2, base: number, unitId: number, cause: 'porte' | 'fenetre' | 'fouille' | 'outil' | 'ascenseur' | 'echelle', radio = false,
): void {
  const radius = noiseRadius(ctx.state, base, radio);
  if (radius >= 1) ctx.emit({ type: 'noise_made', pos: { ...pos }, radius, unitId, cause });
}
