/**
 * Réglages des contrats absents de `ContractsData`. Aucun import de code ici : ce fichier est lu dès le chargement (`const V = MORE.…`),
 * il doit être prêt quel que soit le module du jeu chargé en premier. L'importer directement, jamais à travers `common`.
 */
import data from '../../data/contracts.json';
import type {
  AssetId, CharacterModelId, ClientId, ContractGoal, EnemyId, GangId, GoodId, LinkKind, TargetFact, TargetKind, TemperId, VehicleId, VengeanceAnswer, VengeanceKind, WeaknessId,
} from '../types';

type Range = readonly [number, number];
export type PlaceId = 'travail' | 'repaire' | 'domicile';
/** Clés de `contracts.json` absentes de `ContractsData`. */
interface More {
  /**
   * Délai avant l'offre suivante : la toute première, puis après un contrat réussi. `near`, `nearChance` : la part des contrats à moins de tant de mètres du
   * joueur ou d'une de ses bases. Absents : les mêmes que pour la guerre des gangs (`city.clash`).
   */
  offers: { first: number; after: Range; near?: number; nearChance?: number };
  relation: { driftPerMinute: number; betrayalSilence: number; allyMoney: number };
  observe: { range: number; placeRange: number; placeMult: number; facts: Record<TargetFact, number> };
  act: Record<'range' | 'leverRange' | 'cacheTime' | 'time' | 'leverTimeMult' | 'watchRange' | 'aloneRange' | 'guardRange' | 'deliverRange' | 'downTime' | 'reportGrace', number>;
  scene: Record<'spawnRange' | 'despawnRange' | 'guardRing' | 'noticeRange' | 'aimRange' | 'hearRange' | 'chaseRange' | 'calmRange' | 'followGap' | 'followLost' | 'keepEnded', number>;
  /**
   * Part de la paie touchée en trahissant : promise pour `cible`, du moment pour le reste. `voler` est la valeur de l'objet, que les
   * receleurs paient entre 40 et 54 % : même au plus bas, il rapporte un peu plus que la parole tenue.
   */
  betrayal: { cible: number; voler: number; enlever_preuve: number; ramener: number };
  routines: Record<TargetKind, { from: number; to: number; place: PlaceId; alone: boolean }[]>;
  /** Son travail est à cette distance de ses deux autres lieux : assez loin pour ne pas le voir de là-bas. */
  placeRange: Range;
  homes: AssetId[];
  /** Bâtiment où chaque commanditaire attend. */
  contacts: Record<ClientId, string>;
  /** La nuit, une part des contrats se remet au bar de ce lieu. Voir `handover.ts`. */
  lagon: { venue: string; share: number; hours: Range };
  /** Distance du lieu où l'on amène quelqu'un à pied. */
  handover: Range;
  levers: Record<WeaknessId, { place: PlaceId | 'cible'; cost: number; label: string }>;
  items: Record<string, GoodId>;
  itemPool: GoodId[];
  labels: {
    act: Record<ContractGoal, string>; deliver: Record<ContractGoal, string>;
    cache: string; warn: string; around: string; lever: string; report: string; taken: string;
  };
  generator: {
    guards: Record<string, number>; spread: number; kinds: Record<ContractGoal, TargetKind[]>;
    firstNames: Record<'h' | 'f', string[]>; lastNames: string[];
    models: { h: CharacterModelId[]; f: CharacterModelId[]; gang: Record<GangId, CharacterModelId[]> };
    titles: Record<ContractGoal, string[]>; kindBriefs: Record<TargetKind, string>; goalBriefs: Record<ContractGoal, string>;
  };
  vengeance: {
    failBonus: number; maxChance: number; retry: number; attackTime: number; attackRange: Range; lookTime: number; clueStrength: number; reputation: number;
    linkWeights: Record<LinkKind, number>; boldMult: Record<TemperId, number>; outcomes: string[];
    /** Un commanditaire trahi envoie parfois du monde. Prévenu, comme toujours. */
    client: { chance: number; kinds: VengeanceKind[]; answers: VengeanceAnswer[] };
    squads: Partial<Record<VengeanceKind, EnemyId[]>>; /** Gangs d'origine. Les autres : `GANGS[gang].rivals`. */ rivals: Partial<Record<GangId, EnemyId[]>>; car: VehicleId; clue: string; news: string;
  };
  history: number;
}
export const MORE = data as unknown as More;
