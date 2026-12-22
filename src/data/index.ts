/**
 * Accès typé aux données. `equilibrage` change les valeurs des JSON, jamais leurs clés ni ce fichier.
 * Une clé manquante ou mal typée est une erreur TypeScript ici.
 */
import type {
  AccessoryId, AssetId, BodyPart, BonusId, BusinessId, CharacterModelId, ContainerKind, Cost, EnemyId,
  Faction, HeldWeaponId, ItemBaseId, MilestoneId, ProtectionId, RarityId, Resources, RoomId, SkillId,
  SlotId, StatId, StatMods, StreetId, TraitBehavior, TraitId, UniqueId, UnlockId, WeaponId,
} from '../core/types';
import ai from './ai.json';
import assets from './assets.json';
import bonuses from './bonuses.json';
import business from './business.json';
import combat from './combat.json';
import economy from './economy.json';
import enemies from './enemies.json';
import gear from './gear.json';
import hideout from './hideout.json';
import loot from './loot.json';
import men from './men.json';
import milestones from './milestones.json';
import missions from './missions.json';
import police from './police.json';
import streets from './streets.json';
import traits from './traits.json';
import weapons from './weapons.json';

/** Un intervalle [min, max]. */
export type Range = [number, number];

/** JSON n'a ni unions de chaînes ni tuples : on vérifie la forme élargie, puis on rend le type précis. */
type Widen<T> = T extends string ? string
  : T extends number ? number
  : T extends boolean ? boolean
  : T extends readonly (infer U)[] ? Widen<U>[]
  : T extends object ? { [K in keyof T]: Widen<T[K]> }
  : T;
function typed<T>(json: Widen<T>): T {
  return json as unknown as T;
}

export interface WeaponData {
  name: string; description: string; asset: AssetId | null; melee: boolean;
  /** Par balle ou par plomb, avant armure et partie du corps. */
  damage: number;
  pellets: number;
  /** Ajouté à la probabilité de toucher. */
  accuracy: number;
  /** Au-delà, la précision baisse de `combat.hit.falloffPerMeter` ; au-delà de rangeMax, pas de tir. */
  rangeBest: number; rangeMax: number;
  /** Secondes entre deux balles d'une rafale, ou deux tirs si burst vaut 1. Pause après rafale : 4 fois. */
  fireInterval: number;
  burst: number;
  magSize: number; reserve: number; reloadTime: number;
  /** Stress infligé par balle proche. */
  suppression: number;
  noise: number;
  /** Chance qu'une touche au torse saigne. */
  bleedChance: number;
  /** Pièces rendues au démontage, avant rareté et atelier. */
  dismantleParts: number;
}
export interface ProtectionData { name: string; description: string; mods: StatMods; dismantleParts: number }
export interface AccessoryData {
  name: string; description: string; asset: AssetId; mods: StatMods; uses: number;
  throwRange: number; radius: number; duration: number; damagePerSecond: number; flightTime: number;
  dismantleParts: number;
}
export interface GearData {
  protections: Record<ProtectionId, ProtectionData>;
  accessories: Record<AccessoryId, AccessoryData>;
}
export interface BonusesData {
  bonuses: Record<BonusId, { name: string; slots: SlotId[]; min: number; max: number }>;
  uniques: Record<UniqueId, { name: string; description: string; slots: SlotId[]; value: number }>;
  rerollParts: Record<RarityId, number>;
}
export type LootSourceId = ContainerKind | 'boss';
export interface LootSourceData {
  money: Range; materials: Range; itemChance: number; itemCount: number;
  countsForPity: boolean; openTime: number;
}
export interface LootData {
  rarities: Record<RarityId, { name: string; chance: number; bonusCount: number; unique: boolean; partsMult: number }>;
  pityLimit: number;
  sources: Record<LootSourceId, LootSourceData>;
  itemWeights: Record<ItemBaseId, number>;
}
export interface TraitData {
  name: string; description: string; drawback: boolean; weight: number; mods: StatMods; behaviors: TraitBehavior[];
}
export interface MenData {
  skills: Record<SkillId, { name: string }>;
  skillMax: number; startSkill: Range; recruitSkill: Range;
  /** XP pour passer du niveau n à n+1 : xpBase × xpGrowth^(n-1). */
  xpBase: number; xpGrowth: number;
  xpGains: Record<'shotFired' | 'shotHit' | 'meleeHit' | 'enemyDown' | 'containerOpened' | 'healDone' | 'undetectedSecond' | 'missionWon', number>;
  baseHp: number; baseSpeed: number;
  salaryBase: number; salaryPerSkillPoint: number; paydayInterval: number;
  loyalty: {
    start: Range; leaveThreshold: number; leaveChancePerPayday: number; paid: number; unpaid: number;
    victory: number; retreat: number; defeat: number; allyLost: number; woundedGrave: number;
  };
  injury: { graveDuration: number; legereDuration: number; hpFractionLegere: number };
  recruits: {
    count: number; refreshInterval: number; costBase: number; costPerSkillPoint: number;
    gearChance: number; gearWeights: Partial<Record<WeaponId, number>>;
  };
  startCount: number; startGear: WeaponId[]; maxMen: number;
  models: CharacterModelId[]; firstNames: string[]; lastNames: string[]; nicknames: string[];
}
export type CombatData = Omit<typeof combat, 'bodyParts'> & {
  bodyParts: Record<BodyPart, { weight: number; damageMult: number }>;
  hit: {
    /** Ajouté à la chance de toucher une cible contournée : sa couverture ne compte plus vis-à-vis du tireur. Pas pour une cible simplement à découvert. */
    flankedBonus: number;
  };
  stress: {
    /** Multiplie le stress infligé à une cible contournée. */
    flankedMult: number;
    /** Distance maximale, en mètres, à laquelle un homme paniqué cherche un abri avant de fuir vers la sortie. */
    panicCoverRange: number;
  };
};
export interface EnemyData {
  name: string; faction: Faction; models: CharacterModelId[]; skills: Record<SkillId, number>;
  hp: number; speed: number; armor: number; weapons: Partial<Record<HeldWeaponId, number>>;
  accessory: AccessoryId | null; dropChance: number; boss: boolean;
  /** Moral perdu par le gang quand il tombe. */
  moraleWeight: number;
}
export type AiData = Omit<typeof ai, 'patrolPause' | 'civilian'> & {
  patrolPause: Range;
  civilian: { panicRadius: number; reportDelay: Range; count: Range };
};
export type SquadData = Partial<Record<EnemyId, number>>;
export type PoliceData = Omit<typeof police, 'levels'> & {
  levels: {
    level: number; threshold: number; squad: SquadData; cars: number; roadblocks: number;
    arrivalDelay: number; waveInterval: number; maxWaves: number;
  }[];
};
export interface StreetData {
  name: string; difficulty: number; incomePerMinute: number; influencePerMinute: number;
  captureInfluence: number;
  /** Ville ouverte : guetteurs présents en permanence. Sous-ensemble de `gang` ; le reste sort au début d'une prise. */
  watch: SquadData;
  gang: SquadData; reinforcement: SquadData; reinforcementWaves: number; containers: number;
}
export interface MissionsData {
  squadMax: number; reinforcementDelay: number;
  braquage: { name: string; cooldown: number; influence: number; gang: SquadData; clerkAlarmDelay: number };
  prise: { name: string; holdTime: number };
  defense: {
    name: string; warning: number; interval: Range; firstDelay: number; waves: number;
    waveInterval: number; waveSizeMult: number; influence: number;
  };
  /** Ville ouverte. Distances en mètres, durées en secondes. */
  sortie: {
    name: string;
    /** Unités debout au plus, toutes factions. Équipe et renforts passent d'abord, les passants cèdent la place. */
    maxUnits: number;
    civilians: number;
    /** Avant de remplacer un passant parti ; un guetteur tombé, hors de vue ; les caisses d'une rue. */
    civilianRefill: number; watchRefill: number; crateRefill: number;
    /** Entre le début d'une prise et la sortie du reste de la garnison. */
    garrisonDelay: number;
    /** Sans combat ni police en route, avant que l'équipe repasse inaperçue. */
    calmDelay: number;
    /** Pour agir sur un lieu : local, porte de l'épicerie. */
    interactDistance: number;
    /** Autour du centre de `captureZone` : plus loin, l'équipe a quitté la prise ou la défense. */
    actionRange: number;
    /** Au-delà, corps fouillés et passants inutiles sont retirés. */
    cleanupDistance: number;
    /** Baisse de la jauge par seconde, hors action. */
    heatDecay: number;
    /** La discrétion ne s'apprend qu'à cette distance d'un ennemi debout. */
    stealthXpRange: number;
  };
}
export interface BusinessData {
  maxLevel: number; costGrowth: number; outputGrowth: number;
  types: Record<BusinessId, {
    name: string; description: string; asset: AssetId; buildCost: Cost;
    /** Du niveau n à n+1 : upgradeCost × costGrowth^n. */
    upgradeCost: Cost;
    /** Au niveau n : outputPerMinute × outputGrowth^n. */
    outputPerMinute: Resources;
    /** Le stock plafonne à cette durée de production (hors ligne : plafond `economy.offline`). */
    storageMinutes: number;
  }>;
}
export interface HideoutData {
  maxLevel: number;
  /** Du niveau n à n+1 : baseCost × costGrowth^n. */
  costGrowth: number;
  /** Tableaux `ByLevel` : index = niveau, de 0 à 5. */
  rooms: {
    dortoir: RoomBase & { maxMenByLevel: number[]; loyaltyPerPaydayByLevel: number[] };
    atelier: RoomBase & { partsMultByLevel: number[]; rerollCostMultByLevel: number[] };
    infirmerie: RoomBase & { injuryTimeMultByLevel: number[] };
  };
  startLevels: Record<RoomId, number>;
}
export interface RoomBase { name: string; description: string; baseCost: Cost }
export interface MilestoneData {
  name: string; description: string; stat: StatId; target: number; reward: Resources; unlocks: UnlockId[];
}
export interface EconomyData {
  start: { resources: Resources; unlocks: UnlockId[] };
  offline: { rate: number; maxHours: number };
}
export type AssetFolder = 'ville' | 'objets' | 'personnages';
export interface AssetData {
  folder: AssetFolder;
  category: 'batiment' | 'vehicule' | 'personnage' | 'arme' | 'accessoire' | 'dalle' | 'animation';
  /** Emprise en cases à rot = 0 : [largeur x, profondeur z]. [0, 0] = pas d'emprise. */
  cells: [number, number];
  /** Dimensions en mètres dans Three.js : [x, y, z]. */
  size: [number, number, number];
  /** Budget. */
  tris: number;
  cover: 'aucune' | 'basse' | 'haute' | 'mur';
  /** Nœuds vides obligatoires dans le modèle. */
  attach: string[];
  note: string;
}

export const WEAPONS = typed<Record<HeldWeaponId, WeaponData>>(weapons);
export const GEAR = typed<GearData>(gear);
export const BONUSES = typed<BonusesData>(bonuses);
export const LOOT = typed<LootData>(loot);
export const TRAITS = typed<Record<TraitId, TraitData>>(traits);
export const MEN = typed<MenData>(men);
export const COMBAT: CombatData = combat;
export const ENEMIES = typed<Record<EnemyId, EnemyData>>(enemies);
export const AI = typed<AiData>(ai);
export const POLICE = typed<PoliceData>(police);
export const STREETS = typed<Record<StreetId, StreetData>>(streets);
export const MISSIONS = typed<MissionsData>(missions);
export const BUSINESS = typed<BusinessData>(business);
export const HIDEOUT = typed<HideoutData>(hideout);
export const MILESTONES = typed<Record<MilestoneId, MilestoneData>>(milestones);
export const ECONOMY = typed<EconomyData>(economy);
/** Catalogue des modèles, propriété d'`architecte`. */
export const ASSETS = typed<Record<AssetId, AssetData>>(assets);
