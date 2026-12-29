/**
 * Hommes du gang rentrés chez eux quand l'équipe est partie loin. Ils sont vivants : ils reviennent avec elle, blessés comme ils
 * l'étaient, chef compris. Note `rentres_<rue>` : 'capo:180,garde:90'. Et ce qu'une rue oppose vraiment, pour l'interface.
 */
import { ENEMIES, MISSIONS, STREETS, type SquadData } from '../../data';
import { SITE_IDS, type EnemyId, type EntityId, type GameState, type GangId, type Memo, type MissionState, type SiteId, type StreetId, type Unit } from '../types';
import { isActive } from '../query';
import { DISTRICT_PLAN } from './plan';
import { squadList, teamOrFallen } from './spawn';

export interface Held { enemy: EnemyId; hp: number | null }

const keyOf = (id: StreetId) => `rentres_${id}`;
export function heldBack(mission: MissionState, id: StreetId): Held[] {
  const text = mission.memo[keyOf(id)];
  if (typeof text !== 'string' || !text) return [];
  return text.split(',').map((t) => { const [enemy, hp] = t.split(':'); return { enemy: enemy as EnemyId, hp: Number(hp) }; });
}
export function holdBack(mission: MissionState, id: StreetId, men: readonly Held[]): void {
  if (men.length) mission.memo[keyOf(id)] = men.map((m) => `${m.enemy}:${Math.ceil(m.hp ?? ENEMIES[m.enemy].hp)}`).join(',');
  else delete mission.memo[keyOf(id)];
}

const idsIn = (memo: Memo, key: string): number[] => (typeof memo[key] === 'string' && memo[key] ? memo[key].split(',').map(Number) : []);
/** Gardes d'un lieu : ni guetteurs, ni adversaires d'une prise de la rue. Ids dans `memo.gardes_<lieu>`. */
export const guardIds = (m: MissionState, id: SiteId): EntityId[] => idsIn(m.memo, `gardes_${id}`);
/** Dernière liste lue pour chaque lieu, et son texte : demandé pour chaque homme à chaque pas. */
const guards = SITE_IDS.map((id) => ({ key: `gardes_${id}`, text: '' as unknown, ids: [] as EntityId[] }));
export function isSiteGuard(m: MissionState, unitId: EntityId): boolean {
  for (const g of guards) {
    const text = m.memo[g.key];
    if (text !== g.text) Object.assign(g, { text, ids: idsIn(m.memo, g.key) });
    if (g.ids.includes(unitId)) return true;
  }
  return false;
}
/** Venus pour un événement de rue : ils repartent avec lui. Ses guetteurs, eux, sont de la rue. */
function isPassing({ city }: GameState, id: number): boolean {
  return idsIn(city.memo, 'partants').includes(id) || city.events.some((e) => e.unitIds.includes(id) && !idsIn(e.memo, 'guet').includes(id));
}
/** Hommes du gang qui tient la rue, sans les gardes d'un entrepôt ou d'une boutique, ni les hommes d'une scène du téléphone. */
export function isLocal(state: GameState, mission: MissionState, u: Unit, id: StreetId): boolean {
  return u.faction === 'gang' && u.gang === state.streets[id].gang && u.ai?.streetId === id && isActive(u) && u.ai.mode !== 'fuite' && u.order?.type !== 'fuir'
    && !isSiteGuard(mission, u.id) && u.memo.visite === undefined;
}
/** À appeler juste avant de les retirer. Rend ceux dont on se souvient. */
export function noteGone(state: GameState, mission: MissionState, gone: readonly Unit[]): Unit[] {
  const kept = gone.filter((u) => u.enemy !== null && u.ai !== null && state.streets[u.ai.streetId].owner === 'gang'
    && isLocal(state, mission, u, u.ai.streetId) && !isPassing(state, u.id));
  for (const u of kept) holdBack(mission, u.ai!.streetId, [...heldBack(mission, u.ai!.streetId), { enemy: u.enemy!, hp: u.hp }]);
  return kept;
}

/** Groupes de plus quand l'équipe vient en nombre. Seul ou à deux, rien ne change. */
export function crowdExtra(mission: MissionState, id: StreetId): number {
  const { crowded } = STREETS[id];
  return crowded ? Math.max(0, Math.min(crowded.max, teamOrFallen(mission).length - crowded.from + 1)) : 0;
}

/** Hommes que ce nombre fera sortir en plus, tant que la garnison est chez elle. */
export function crowdMen({ mission }: GameState, id: StreetId): number {
  const { crowded } = STREETS[id];
  return crowded && mission?.sortie && !mission.sortie.fronts[id].deployed ? crowdExtra(mission, id) * squadList(crowded.squad).length : 0;
}

/** `squad` null : la rue a changé de gang, on connaît le nombre et pas le détail. */
export interface Foes { count: number; gang: GangId; squad: SquadData | null }
/**
 * Ce que la rue oppose. Du menu : `prise`, une `vague` de défense, un `renfort`. `ici` : en ville, ceux qui sont là et la garnison
 * qui sortira. Le chef battu n'y est plus.
 */
export function streetFoes(state: GameState, id: StreetId, part: 'prise' | 'vague' | 'renfort' | 'ici'): Foes {
  const { gang } = state.streets[id], data = STREETS[id], { mission } = state;
  const native = gang === DISTRICT_PLAN[data.district].gang, beaten = state.districts[data.district].bossBeaten;
  const alive = (list: EnemyId[]) => list.filter((e) => !ENEMIES[e].boss || (native && !beaten));
  let list: EnemyId[], known = native;
  if (part !== 'ici' || !mission?.sortie) {
    list = alive(part === 'renfort' ? squadList(data.reinforcement) : squadList(data.gang, part === 'vague' ? MISSIONS.defense.waveSizeMult : 1));
  } else {
    list = [...mission.units.filter((u) => u.enemy !== null && isLocal(state, mission, u, id)).map((u) => u.enemy!), ...heldBack(mission, id).map((h) => h.enemy)];
    if (!mission.sortie.fronts[id].deployed) {
      const inside = alive(squadList(data.gang));
      for (const e of squadList(data.watch)) { const i = inside.indexOf(e); if (i >= 0) inside.splice(i, 1); }
      for (let i = crowdExtra(mission, id); i > 0; i--) inside.push(...squadList(data.crowded!.squad));
      list.push(...inside);
    } else known = true;
  }
  if (!known) return { count: list.length, gang, squad: null };
  const squad: SquadData = {};
  for (const e of list) squad[e] = (squad[e] ?? 0) + 1;
  return { count: list.length, gang, squad };
}

/** Les renforts d'une prise, toutes vagues comprises. */
export const backupCount = (state: GameState, id: StreetId): number => streetFoes(state, id, 'renfort').count * STREETS[id].reinforcementWaves;

/**
 * Difficulté à annoncer. Une rue passée à un autre gang n'a plus ses hommes : elle vaut celle, chez ce gang, qui en aligne le plus
 * près d'autant. Pas la rue de son chef, qui ne vient pas.
 */
export function streetDifficulty(state: GameState, id: StreetId): number {
  const { gang } = state.streets[id], { district, difficulty } = STREETS[id];
  if (gang === DISTRICT_PLAN[district].gang) return difficulty;
  const { streets, bossStreet } = Object.values(DISTRICT_PLAN).find((d) => d.gang === gang)!;
  const { count } = streetFoes(state, id, 'prise'), gap = (x: StreetId) => Math.abs(squadList(STREETS[x].gang).length - count);
  return STREETS[streets.filter((x) => x !== bossStreet).sort((a, b) => gap(a) - gap(b) || STREETS[a].difficulty - STREETS[b].difficulty)[0]].difficulty;
}
