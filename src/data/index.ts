/**
 * Accès typé aux données. `equilibrage` change les valeurs des JSON, jamais leurs clés ni ce fichier.
 * Une clé manquante ou mal typée est une erreur TypeScript ici.
 */
import type {
  BarkId, EntryWay, FenceId, FurnitureLoot, GoodFamily, GoodId, HomeLevel, JobId, ModuleId, OutfitId, PropertyKind,
  PropertyUse, Purse, Reaction, RemoteKind, RemotePlan, SupplyId, TemperId, TenantKind, ToolId,
  AccessoryId, AssetId, BodyPart, BonusId, BusinessId, CharacterModelId, ContainerKind, Cost, DistrictId, EnemyId,
  Faction, GangId, HeldWeaponId, ItemBaseId, MilestoneId, ProtectionId, RarityId, Resources, RoomId, ShopId, SkillId,
  SlotId, StatId, StatMods, StreetEventId, StreetId, TraitBehavior, TraitId, UniqueId, UnlockId, VehicleId,
  WalkerLook, WalkSpot, WeaponId, WeatherId,
  ApproachId, CaseActionId, CivicId, CivicRoomId, ClientId, ClueKind, ContactKind, ContractGoal, ContractTemplate, DiscoveryStage, DriveStyle,
  DoorState, EmergencyKind, FactKind, GestureId, InspectorTemper, LawyerId, LegacyEffect, LinkKind, NewsItem, NewsKind,
  PrisonActId, SquatStage, TenantRole, TenantService, TraceKind, TrialChoice, UpgradeId, VengeanceAnswer, VengeanceKind,
  WayId, WeaknessId,
  AppId, DealWay, FavorId, FriendId, PhoneModel, QuarterTurn, TradeId,
  QuarterData, StreetKind, DealerId, VenueData,
} from '../core/types';
import actions from './actions.json';
import ai from './ai.json';
import assets from './assets.json';
import bonuses from './bonuses.json';
import business from './business.json';
import city from './city.json';
import civics from './civics.json';
import clock from './clock.json';
import combat from './combat.json';
import contracts from './contracts.json';
import crime from './crime.json';
import crowd from './crowd.json';
import districts from './districts.json';
import economy from './economy.json';
import enemies from './enemies.json';
import estate from './estate.json';
import finance from './finance.json';
import gangs from './gangs.json';
import gear from './gear.json';
import goods from './goods.json';
import hideout from './hideout.json';
import homes from './homes.json';
import justice from './justice.json';
import lieux from './lieux.json';
import loot from './loot.json';
import men from './men.json';
import milestones from './milestones.json';
import missions from './missions.json';
import nav from './nav.json';
import news from './news.json';
import npc from './npc.json';
import people from './people.json';
import phoneTexts from './phone-texts.json';
import phone from './phone.json';
import player from './player.json';
import police from './police.json';
import prestige from './prestige.json';
import remote from './remote.json';
import shops from './shops.json';
import streets from './streets.json';
import traffic from './traffic.json';
import traits from './traits.json';
import vehicles from './vehicles.json';
import { QUARTERS } from './quartiers';
import rues from './rues.json';
import batiments from './ville/batiments.json';
import objets from './ville/objets.json';
import promenades from './ville/promenades.json';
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
  /** Interdite avec un bouclier. */
  twoHanded: boolean;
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
/** `countryDelay` : à la campagne, dans les bois et sur les côtes, la patrouille met tant de fois plus de temps. */
export type PoliceData = Omit<typeof police, 'levels'> & {
  levels: {
    level: number; threshold: number; squad: SquadData; cars: number; roadblocks: number;
    arrivalDelay: number; waveInterval: number; maxWaves: number;
    /** Ville ouverte : voitures qui patrouillent et poursuivent en même temps. */
    patrolCars: number;
    /** Lance des fumigènes avant d'avancer. */
    smoke: boolean;
  }[];
};
export interface StreetData {
  name: string; district: DistrictId; difficulty: number; incomePerMinute: number; influencePerMinute: number;
  captureInfluence: number;
  /** Ville ouverte : guetteurs présents en permanence. Sous-ensemble de `gang` ; le reste sort au début d'une prise. */
  watch: SquadData;
  gang: SquadData; reinforcement: SquadData; reinforcementWaves: number; containers: number;
  /** Ville ouverte : la garnison grossit de `squad` pour chaque personne à partir de la `from`e, personnage compris, `max` fois au plus. */
  crowded?: { from: number; squad: SquadData; max: number };
}
export interface MissionsData {
  squadMax: number; reinforcementDelay: number;
  braquage: { name: string; cooldown: number; influence: number; gang: SquadData; clerkAlarmDelay: number };
  prise: {
    name: string; holdTime: number;
    /** Chef d'une rue. Il ne vient pas sans `guards` gardes. En secondes : `roomAfter`, attente avant qu'on lui fasse une place ; `forceAfter`, avant qu'il entre de toute façon ; `comeAfter`, introuvable, il vient au joueur ; `moveAfter`, il change d'entrée même sous les yeux de l'équipe. */
    chief: { guards: number; roomAfter: number; forceAfter: number; comeAfter: number; moveAfter: number };
  };
  defense: {
    name: string; warning: number; interval: Range; firstDelay: number;
    /** Secondes au moins entre deux contre-attaques, toutes rues confondues. */
    minGap: number;
    /** Le même écart, entre deux rues d'un quartier dont le joueur tient toutes les rues. */
    heldGap: number;
    /** Secondes : la plus longue alerte, trajet en voiture compris. */
    alertMax: number;
    waves: number;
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
    /** Multiplie la réserve de munitions au départ. */
    armurerie: RoomBase & { reserveMultByLevel: number[] };
    /** Multiplie l'argent des business et des rackets. */
    bureau: RoomBase & { incomeMultByLevel: number[] };
  };
  startLevels: Record<RoomId, number>;
}
export interface RoomBase { name: string; description: string; baseCost: Cost }
export interface MilestoneData {
  name: string; description: string; stat: StatId; target: number; reward: Resources; unlocks: UnlockId[];
  /** Écrit, mais pas encore jouable : ni affiché, ni gagné. À retirer quand son système marche. */
  soon?: boolean;
}
export interface EconomyData {
  start: { resources: Resources; unlocks: UnlockId[] };
  offline: { rate: number; maxHours: number };
}
export interface DistrictData {
  name: string;
  /** Passants visés autour de l'équipe, avant météo et réputation. */
  walkers: number;
  /** Part de `traffic.maxVehicles` visée ici. */
  traffic: number;
  looks: Record<WalkerLook, number>;
  /** Quartier contrôlé : revenu des rues, délai entre deux contre-attaques. */
  controlledIncomeMult: number; controlledAttackMult: number;
  /** Ajoutés à `loot.itemWeights` pour le butin trouvé dans ce quartier. */
  lootWeights: Partial<Record<ItemBaseId, number>>;
  /** Quartiers voisins, dans les deux sens : guerre des gangs, sorties des habitants. Obligatoire pour un quartier qui a un gang. */
  neighbors?: DistrictId[];
}
export interface GangData {
  name: string;
  /** Emblème sur la carte. */
  crest: 'batte' | 'crochet' | 'chapeau' | 'engrenage' | 'losange' | 'anneau';
  /** Sa couleur sur la carte, '#rrggbb'. Les trois premiers ont la leur dans `ui/map/base.ts`. */
  color?: string;
  /** Ses hommes dans une vengeance, un guet-apens. Absent : ceux de `contracts.vengeance.rivals`. */
  rivals?: EnemyId[];
  /** Reste à moins de cette distance du groupe. 0 = chacun pour soi. */
  groupRadius: number;
  /** Multiplie la distance de combat recherchée. */
  preferredRangeMult: number;
  /** Le chef se retire derrière sa fumée à cette part de sa vie. Absent : jamais. */
  bossSmokeAt?: number;
  /**
   * Son habitude. repli : à la moitié des pertes, ils reculent ensemble, une fois, vers la seconde ligne (`StreetDef.reinforcementSpawns`).
   * renfort_voiture : son renfort arrive en voiture. coordonne : deux tiennent pendant que deux contournent. Absent : comme les trois premiers.
   */
  habit?: 'repli' | 'renfort_voiture' | 'coordonne';
  /** Nom de son chef dans chaque quartier, à la place de celui de `enemies.json`. */
  bossNames?: Partial<Record<DistrictId, string>>;
  /** Remplace les valeurs de `ai.json`. */
  ai: Partial<Pick<AiData, 'flankChance' | 'suppressChance' | 'retreatHpFraction' | 'molotovChance' | 'gangBreakThreshold'>>;
}
/** Vitesses en m/s, accélérations en m/s². */
export interface VehicleData {
  name: string; seats: number; hp: number;
  maxSpeed: number; reverseSpeed: number; acceleration: number; braking: number; turnRadius: number;
  /** Secondes pour forcer la serrure, avant débrouille. */
  lockTime: number;
  value: number;
  /** Fréquence dans la circulation. 0 = jamais. */
  trafficWeight: number;
  /** Chance qu'une balle visant un occupant touche la carrosserie. */
  protection: number;
  /** Seulement sur les voies `heavy`. */
  heavy: boolean;
  /*
   * Nouvelle conduite : pas encore lus, `stepCar` (vague 1) les branche. En même temps, `maxSpeed` (m/s), `acceleration` (poussée,
   * m/s²), `braking` (m/s²), `turnRadius` (rayon mini, m) et `reverseSpeed` prennent les valeurs de docs/grande-carte/ETAT-CONDUITE.md, section 4.
   */
  /** Adhérence, m/s² : la plus forte accélération de côté sur route, avant pluie et réglage. */
  grip: number;
  /** Glisse : multiplie l'adhérence arrière. Sous 1, l'arrière part facilement. */
  slide: number;
  /** Hors route : part de `maxSpeed` gardée. */
  offroad: number;
  /** Tonnes : qui pousse qui dans un choc. */
  mass: number;
  /**
   * Les mêmes valeurs pour un civil, un secours ou une voiture de contrat qui suit les voies : celles d'avant la nouvelle conduite.
   * À lire dans `flow.ts` et `calls.ts` à la place de celles du joueur, sinon la circulation devient brusque.
   */
  civil: { maxSpeed: number; acceleration: number; braking: number };
}
/** Un réglage de conduite. Ne s'applique qu'au joueur ; le pilote automatique prend toujours `souple`, sans frein à main. */
export interface DriveStyleData {
  /** Part du braquage donnée tout de suite par une touche, puis montée par seconde. */
  bite: number; turn: number;
  /** Secondes pour rejoindre la rotation voulue. */
  yaw: number;
  /** Multiplie `VehicleData.grip`. */
  grip: number;
  /** Frein à main : ralentissement (m/s²), adhérence arrière gardée (0 à 1, donc `Vehicle.hold` = 1 - `handGrip`), rotation permise. */
  handDrag: number; handGrip: number; handTurn: number;
  /** Redressement : à partir de cet angle de glisse (radians), et sa force par seconde. */
  alignFrom: number; align: number;
  /** Secondes pour raccrocher, et part de la vitesse perdue de côté rendue vers l'avant. */
  regrip: number; push: number;
}
export interface DrivingData {
  default: DriveStyle;
  /** Accélérateur lâché : part de la vitesse perdue par seconde, plus un fixe en m/s². */
  coast: number; coastMin: number;
  /** Retour du volant lâché, par seconde. */
  steerReturn: number;
  /** Adhérence de l'essieu arrière par rapport à l'avant. */
  rearGrip: number;
  /** Part de la poussée perdue dans un virage à la limite. */
  scrub: number;
  /** m/s : en dessous, le frein à main ne fait pas glisser. */
  handbrakeFrom: number;
  /** Hors route : adhérence gardée, et ralentissement le plus fort pour revenir sous `offroad` (m/s²). */
  offroadGrip: number; offroadSlow: number;
  /** Demi-pas de calcul par pas de simulation. */
  subSteps: number;
  /** Forme de choc au volant, en part de la carrosserie. Tirs et portières gardent la vraie taille. */
  bodyScale: number;
  styles: Record<DriveStyle, DriveStyleData>;
}
/**
 * `driving` : nouvelle conduite, pas encore lue sauf `default`. Sens de chaque nombre dans le fichier qui le lit : `beyond` (police distancée sur
 * l'autoroute), `backup` (voiture des Marquis), `plow` (`flow.ts`), `trail` (`drive.ts`), `taxi` (`taxi.ts`, et `fareWaits`, `fareTurns`, `stuckRide` pour `flow.ts` et `calls.ts`).
 * `mateWait` : secondes qu'une patrouille à l'arrêt attend un collègue encore à pied (`flow.ts`).
 * `cargo.near` : mètres du joueur sous lesquels une voiture chargée de butin ne disparaît pas (`cargo.ts`).
 */
export type TrafficData = Omit<typeof traffic, 'driving' | 'port'> & {
  driving: DrivingData;
  /**
   * Camions du port de commerce. Mètres : `near`, équipe assez près pour que le port travaille ; `far`, tout est rangé ; `hail`, la barrière se lève ; `letOut`, elle s'ouvre à
   * qui sort. Secondes : `stay` sur le quai, `between` entre deux camions, `again` avant un nouvel essai, `giveUp` bloqué devant l'entrée. `alreadyThere` : chance qu'un camion soit déjà là.
   */
  port: { near: number; far: number; hail: number; stay: Range; between: Range; again: number; giveUp: number; letOut: number; alreadyThere: number };
};
export type CrowdData = Omit<typeof crowd, 'stay' | 'speed' | 'report' | 'market'> & {
  /** Marchés. `hours`, `ramp` : heures de jeu, tout le monde est là entre les deux, en `ramp` heures avant et après. `perStall` : personnes par étal au sec, passants compris. `dry` : effet du temps sur les passants à partir duquel il fait assez beau, dessous le marché se vide d'autant. `minStalls` : moins d'étals, ce n'est pas un marché. `stay`, `visits` : secondes devant un étal, et étals vus avant de repartir. `skip` : quartiers qui ont déjà assez de monde. */
  market: { hours: Range; ramp: number; perStall: number; dry: number; minStalls: number; stay: Range; visits: Range; skip: DistrictId[] };
  speed: Range;
  stay: Record<WalkSpot['kind'], Range>;
  report: { chance: number; delay: Range; cooldown: number };
};
/** `Vehicle.tint`, ternes exprès : la voiture volée doit être la seule à attirer l'œil. 0 : couleur du modèle. Rendu et interface. */
export const CAR_TINTS: readonly (string | undefined)[] = [undefined, '#6b7078', '#2a3d52', '#5c2a28', '#23262b', '#3a4a40', '#8c8672', '#4a4453'];

export interface CityData {
  weather: {
    duration: Range; transition: number;
    types: Record<WeatherId, {
      name: string; weight: number; sightMult: number; noiseMult: number; gripMult: number; walkersMult: number;
    }>;
  };
  /** V3, personnage en ville seulement. */
  rhythm: {
    /** [heure, part du plein] : 1 = les nombres de `DISTRICTS`. Ligne droite entre deux heures, la dernière rejoint la première. */
    crowd: readonly (readonly [hour: number, share: number])[]; traffic: readonly (readonly [hour: number, share: number])[];
    /** Pluie : 0 sec, 1 averse. Ciel : part de la lumière du jour qui passe. */
    rain: Record<WeatherId, number>; sky: Record<WeatherId, number>;
    /** Le jour, multiplie `weather.types[].weight`. */
    dayWeights: Record<WeatherId, number>;
  };
  /** V4. Ciel, température, sol, abri : lus par `city/climate.ts` seulement. */
  climate: {
    /** Degrés sans la météo : la plus froide et la plus chaude heure du jour. */
    temperature: { night: number; day: number; coldestAt: number; warmestAt: number };
    /** Degrés ajoutés par le temps qu'il fait. */
    warmth: Record<WeatherId, number>;
    clouds: Record<WeatherId, number>; mist: Record<WeatherId, number>; thunder: Record<WeatherId, number>;
    /** Secondes pour tremper un sol sec sous une averse, et pour sécher. */
    wetTime: number; dryTime: number;
    /** Heures. Entre les deux : jour, puis nuit. */
    phases: { aube: Range; crepuscule: Range };
    /** Heure où l'éclairage s'allume, puis s'éteint. */
    lamps: Range;
    /** Odeur d'un corps : 1 jusqu'à `warmAt` degrés, puis plus vite. */
    smell: { warmAt: number; perDegree: number; max: number };
    /** Part d'une trace de dehors effacée par seconde sous une averse. */
    wash: number;
    /** Pluie à partir de laquelle on s'abrite. */
    shelterAt: number;
  };
  events: {
    interval: Range; firstDelay: number; spawnMin: number; spawnMax: number;
    /** Âge de la partie avant le premier événement ; attente après un essai manqué, et entre deux annonces (s). */
    startDelay: number; retryDelay: number;
    /** Mètres : l'équipe est « sur place ». Hommes : en dessous, ce n'est pas un camp. */
    onSite: number; minCamp: number;
    types: Record<StreetEventId, { name: string; weight: number; duration: number; money: number; influence: number; cost: number }>;
  };
  /** `near`, `nearChance` : la part des guerres qui éclatent à moins de tant de mètres du joueur ou d'une de ses bases. */
  clash: { interval: Range; duration: number; attackerWinChance: number; playDistance: number; unitsPerSide: number; near: number; nearChance: number };
}
/** Combien d'objets, et leur poids au tirage. */
export interface HeistGoods { count: Range; kinds: Partial<Record<GoodId, number>> }
export interface ActionsData {
  racket: Omit<typeof actions.racket, 'callInterval'> & { callInterval: Range };
  fourgon: Omit<typeof actions.fourgon, 'guards'> & { guards: SquadData };
  entrepot: Omit<typeof actions.entrepot, 'guards'> & { guards: SquadData };
  bijouterie: Omit<typeof actions.bijouterie, 'guards'> & { guards: SquadData };
  livraison: Omit<typeof actions.livraison, 'vehicle'> & { vehicle: VehicleId };
  /**
   * Trois gros coups. `hours` : heures de jeu où il se tente. `alarmDelay` : secondes entre l'alerte et l'appel ; la police `policeLevel` met ensuite
   * son propre délai. Alerte : un garde voit l'équipe (train), la salle s'ouvre (banque), un lot est pris sous les yeux de quelqu'un (vente).
   * `goods` : objets en plus de `LOOT.sources`, par wagon, casier ou lot. `sure` : ce que contient toujours l'un des lots.
   */
  train_fret: Omit<typeof actions.train_fret, 'guards' | 'hours' | 'goods'> & { guards: SquadData; hours: Range; goods: HeistGoods };
  coffre_banque: Omit<typeof actions.coffre_banque, 'guards' | 'hours' | 'goods'> & { guards: SquadData; hours: Range; goods: HeistGoods };
  vente_encheres: Omit<typeof actions.vente_encheres, 'guards' | 'hours' | 'goods'> & { guards: SquadData; hours: Range; goods: HeistGoods & { sure: GoodId } };
  relais: typeof actions.relais;
  /** V3. Racket suivi : le joueur choisit la somme à chaque passage. `amount` : bornes proposées. */
  collecte: Omit<typeof actions.collecte, 'amount'> & { amount: Range };
}
// --- V3 ------------------------------------------------------------------------------

/** Secondes de jeu par jour, heures de bascule. `dayShare` : part du temps réel passée de jour. `weekDays` : « chaque semaine ». */
export type ClockData = typeof clock;
export interface PlayerData {
  name: string; model: CharacterModelId; skills: Record<SkillId, number>;
  /** Donnés à la première sortie, une seule fois (`player.memo.equipe`). */
  startGear: WeaponId[]; startSupplies: SupplyId[];
  followersMax: number; interactDistance: number;
  /**
   * Touche E (`core/player/rank.ts`). Mètres : ennemi en vue (`threat`) ou tout proche (`threatClose`) qui ne laisse que les
   * actions de combat ; portée du regard vers une maison (`look`). `moving` : m/s au-delà desquels il ne fait que passer.
   */
  offers: typeof player.offers;
  /** m/s et m/s². `radius` : demi-largeur contre les murs. `turnSpeed` : rad/s. */
  move: typeof player.move;
  wounds: typeof player.wounds;
  /** Secondes pour sortir une arme, avant de pouvoir tirer. */
  drawTime: number;
  /**
   * Tir pressé, arme au coup par coup : part de l'attente normale à partir de laquelle un clic tire déjà. La chance de
   * toucher baisse d'autant : tirer vite ne touche pas plus souvent par seconde, mais répond au doigt.
   */
  quickShot: number;
  /**
   * Dirigé à la main, c'est le joueur qui vise : sa chance de toucher monte (`hit`, `melee`, et `aiming` au clic droit), le
   * stress et la couverture d'en face pèsent moins. `runDodge` : ce qu'on perd à lui tirer dessus quand il court.
   * `damageTaken` : part des dégâts qu'il prend, pour lui laisser le temps de réagir.
   */
  hands: typeof player.hands;
  /** Une cible à cet écart du curseur est prise pour cible. */
  aimAssist: typeof player.aimAssist;
  /** Rayon du bruit de pas, en mètres. */
  noise: typeof player.noise;
  /** Vitesse à laquelle on le remarque : seul, puis par homme qui suit. */
  solo: typeof player.solo;
  /** Part de l'argent sale gardée par chaque homme présent. */
  share: typeof player.share;
  /** Places dans le sac. */
  bag: Record<'poches' | 'sac' | 'grand_sac', number>;
  supplies: Record<SupplyId, { name: string; description: string; cost: number; where: 'receleur' | 'boutique'; purse: Purse }>;
  outfits: Record<OutfitId, { model: CharacterModelId; noticeNight: number; noticeDay: number }>;
  maskNotice: number;
  /** `fallTime` : secondes où on le voit tomber, sans personne pour le relever, avant l'hôpital. `raisedHp` : part de vie quand un homme le relève sans trousse. */
  hospital: typeof player.hospital;
  arrest: typeof player.arrest;
}
export interface ModulePiece {
  /** Modèle par niveau, null = pas à ce niveau. */
  asset: Record<HomeLevel, AssetId | null>;
  /** mur : dos contre un mur. centre : au milieu. accroche : sur un mur, sans emprise. */
  where: 'mur' | 'centre' | 'accroche';
  loot: FurnitureLoot | null;
  chance: number;
  use: 'lit' | 'fauteuil' | 'travail' | null;
}
export interface HomesData {
  /** Taille en cases, la petite puis la grande dimension : un module tourne librement. */
  modules: Record<ModuleId, { name: string; min: [number, number]; max: [number, number]; pieces: ModulePiece[] }>;
  /** `door` : pièce de la porte. `bigDoor` : la même à partir de 5 pièces. `rooms` : dans l'ordre, tant qu'il reste de la place. */
  plans: Record<'logement' | 'commerce', { door: ModuleId; bigDoor: ModuleId; rooms: Record<HomeLevel, ModuleId[]> }>;
  /** Surface visée par pièce, en cases. */
  roomArea: Record<HomeLevel, number>;
  lootTables: Record<FurnitureLoot, { time: number; money: Range; count: Range; goods: Partial<Record<GoodId, number>> }>;
  levels: Record<HomeLevel, { name: string; valueMult: number; moneyMult: number; lock: number; alarm: number; residents: Range }>;
  scout: typeof homes.scout;
  /**
   * Vigiles des maisons `guarded` (`world/home/watch.ts`). `hours` : heures de la ronde. `pair` : hommes. `every` : pas entre deux regards. Mètres : `reach`, la
   * ronde existe sous `near`, disparaît hors de vue au-delà de `far`, longueur `walk` de l'allée ; `notice`, ce qu'ils remarquent, et jusqu'où ils poursuivent ;
   * `aside`, `there`, `together`, leur marche côte à côte. Secondes : `calm` avant de se calmer, `pause` au bout de l'allée.
   */
  guard: Omit<typeof homes.guard, 'hours'> & { hours: Range };
  entry: Record<EntryWay, { time: number; noise: number; skill: SkillId | null; tool: ToolId | null }>;
  /** Secondes entre deux coups sur une porte ou une fenêtre : le rythme qu'on entend. */
  knockEvery: number;
  crowbarTimeMult: number;
  lock: typeof homes.lock;
  alarm: typeof homes.alarm;
  search: typeof homes.search;
  /** Immeubles à étages. Heures de la ville pour `night`, `repairHours` et `refuseHours` ; secondes, mètres et étages pour le reste. `perNoise` : part ajoutée par bruit entendu, à 1 le voisin appelle. */
  tower: typeof homes.tower;
  /** Lieux où l'on entre. `banDays` : jours de jeu pendant lesquels un lieu refuse de servir quelqu'un qu'il a reconnu. */
  venue: {
    banDays: number;
    /** Devant une arme. `cede` : chance qu'un employé cède, selon son caractère. `calls` : sinon, chance qu'il appelle au lieu de fuir. `guard` : chance qu'un vigile tenu en joue cède vraiment. */
    yields: { cede: Record<TemperId, number>; calls: number; guard: number };
    /** Lieu fermé : `light`, sa lumière, de 0 à 1, à la place de `NPC.vision.indoorLit`. Un vigile y voit à 10 m debout, à 6 m accroupi. `deep` et `apart`, en mètres : distance au moins d'un vigile à l'entrée, et à son collègue, quand la porte cède. `echo` : une course résonne dans un grand hall vide, elle porte tant de fois plus loin. */
    night: { light: number; deep: number; apart: number; echo: number };
  };
  /** Maisons des quartiers neufs où l'on entre : `id` du bâtiment. L'ordre est figé, ajouter à la fin. `guarded` : vigile dedans et ronde devant. */
  houses: { id: string; level: HomeLevel; guarded?: boolean }[];
  restDays: number; maxProtection: number;
  heat: typeof homes.heat; xp: typeof homes.xp;
}
export interface GoodData { name: string; family: GoodFamily; value: Range; size: number; rare: boolean }
export type NpcData = Omit<typeof npc, 'reactions' | 'tempers' | 'jobs' | 'sleep' | 'demand' | 'barks'> & {
  reactions: Record<TemperId, Record<Reaction, number>>;
  tempers: Record<TemperId, { name: string; weight: number }>;
  /** `away` : heures d'absence. `exception` : chance, chaque jour, de ne pas suivre l'horaire. */
  jobs: Record<JobId, { name: string; weight: number; away: Range; exception: number }>;
  sleep: Range;
  demand: Omit<typeof npc.demand, 'cash' | 'shopCash'> & { cash: Range; shopCash: Range };
  barks: Record<BarkId, string[]>;
};
export interface FinanceData {
  fences: Record<FenceId, {
    name: string; unlock: UnlockId | null; rate: Range; tasteBonus: number; dailyCap: number; refuses: GoodFamily[];
    /** Ce qu'il paie toujours mieux. Absent : son goût change avec `changeEvery`. */
    loves?: GoodFamily;
  }>;
  rareHeat: number; changeEvery: number;
  /** Capacité par jour, avant niveau. `commission` : part perdue. */
  launder: {
    commission: number; business: Record<BusinessId, number>; businessPerLevel: number;
    property: Record<PropertyKind, number>; propertyPerLevel: number;
  };
  suspicion: typeof finance.suspicion;
  lawyer: typeof finance.lawyer;
  theft: typeof finance.theft;
}
export interface EstateData {
  kinds: Record<PropertyKind, { name: string; price: number; rent: number; uses: PropertyUse[]; beds: number; cars: number }>;
  /** Appartement d'immeuble (`flats`) : prix et loyer de son genre, multipliés selon le standing de l'immeuble. */
  standing: Record<HomeLevel, number>;
  /** Biens qui sont un vrai logement d'immeuble, sa porte étant aussi dans `tower.doors`. Dans les sauvegardes : on en ajoute à la fin, on n'en retire ni n'en déplace jamais. */
  flats: { id: string; kind: PropertyKind; homeId: string; name: string }[];
  /** Biens qui sont un bâtiment entier d'un quartier neuf, rangés après `flats`. Même règle : on en ajoute à la fin, on n'en retire ni n'en déplace jamais. */
  buildings: { id: string; kind: PropertyKind; buildingId: string; name: string }[];
  uses: typeof estate.uses;
  renovation: typeof estate.renovation;
  resaleShare: number; rentInterval: number;
  tenants: Record<TenantKind, { name: string; weight: number; rentMult: number; moodDrift: number; complaintsPerDay: number; noticePerDay: number }>;
  tenant: typeof estate.tenant;
  squat: Omit<typeof estate.squat, 'stages' | 'occupants'> & {
    /** Coût et durée pour ATTEINDRE cette étape. `evictionMult` : tant qu'on y est. */
    stages: Record<SquatStage, { name: string; cost: number; time: number; evictionMult: number }>;
    occupants: { chance: number; count: Range; negotiate: number; expelReputation: number; keepNotice: number };
  };
  /** V4. Bail : part du loyer (`share`, bornes), humeur perdue par part au-dessus de 1, impayés, rôles, services. */
  lease: {
    share: Range; moodPerShare: number; unpaidPerDay: Record<TenantKind, number>;
    /** Loyers de retard avant de partir. */
    owedMax: number;
    roles: Record<TenantKind, TenantRole | null>;
    /** Humeur à partir de laquelle il prend ce rôle. */
    roleMood: number;
    services: Record<TenantService, { name: string; cost: number; mood: number }>;
  };
  agency: typeof estate.agency;
  cars: Omit<typeof estate.cars, 'models'> & { models: VehicleId[] };
  /**
   * Nouveaux vendeurs. Prix d'une offre : `value` du véhicule x `priceMult`, le bas de l'intervalle pour la plus usée (`wear`, part de vie). Jamais sous 6,8 :
   * réparer coûte peu et une voiture achetée se revend `cars.priceMult` x `resaleShare`, on gagnerait à acheter pour revendre.
   */
  dealers: Record<DealerId, { models: VehicleId[]; offers: number; priceMult: Range; wear: Range; refreshInterval: number }>;
  /** La casse : ce qu'elle vend, puis ce qu'elle paie, en part de `value` x vie restante (`carMult`) ou de `value` pour une épave (`wreckMult`), jamais sous `minPrice`. */
  scrapyard: { models: VehicleId[]; offers: number; priceMult: number; wear: Range; refreshInterval: number; carMult: number; wreckMult: number; minPrice: number };
  /** Essai, en secondes : durée, puis retard permis avant le vol. */
  testDrive: typeof estate.testDrive;
}
export interface RemoteData {
  max: number; menMax: number;
  /** Le joueur est sur place en dessous de `joinRange` ; la scène redevient simplifiée au-delà de `leaveRange`. */
  joinRange: number; leaveRange: number;
  /** Attaque vue de près : adversaires par homme envoyé, à chances égales. */
  foesPerMan: number;
  /** Trajet, en m/s. */
  speed: number;
  alertTime: number; alertChance: number; minChance: number; maxChance: number;
  stances: Record<RemotePlan['stance'], { chance: number; injury: number; death: number; money: number; duration: number; heat: number }>;
  kinds: Record<RemoteKind, {
    name: string; skill: SkillId; duration: number; power: number; money: Range; influence: number; heat: number;
    injury: number; death: number; unlock: UnlockId | null;
  }>;
  levelPower: Record<HomeLevel, number>;
  difficultyPower: number; missionXp: number;
  /** Au-delà de `from` mètres à vol d'oiseau, l'équipe prend une voiture : `speed` m/s par les rues, `max` secondes au plus par sens. */
  ride: { from: number; speed: number; max: number };
}
// --- V4 : toutes les durées en secondes de `time.now`, sauf les champs dits « heures » -----------------

export interface NavData {
  /** Taxi. Dollars : prise en charge, par 100 m, plafond. Mètres : de lui pour l'arrêter ou monter. `wait` : secondes où il attend. `companions` : hommes qui montent aussi. `steps` : pas joués par mise à jour en passant le trajet. */
  taxi: { base: number; perHundred: number; max: number; reach: number; wait: number; companions: number; steps: number; dropped: { seconds: number; metres: number } };
  ways: Record<WayId, string>;
  markersMax: number; noteMax: number;
  /** Mètres : découvrir un bâtiment, être arrivé, montrer la bonne porte, avoir quitté l'itinéraire. */
  discoverRange: number; arriveRange: number; entranceRange: number; offRoute: number;
  /** Être arrivé à une porte : assez près pour que la touche E y serve, donc sous `PLAYER.interactDistance`. */
  doorRange: number;
  /** En dessous, l'itinéraire d'une voiture se finit à pied sans la reprendre. */
  carTargetMin: number;
  intelCost: number;
  search: typeof nav.search;
  /** Largeur montrée par la mini-carte, en mètres, à pied, à `carSpeed` m/s, et sur autoroute à `motorwaySpeed` ; échelles de la grande carte en px/m. */
  zoom: { foot: number; car: number; carSpeed: number; motorway: number; motorwaySpeed: number; levels: [number, number, number] };
  /** Prochaine sortie d'autoroute : annoncée à tant de mètres, puis en clair. */
  exit: { tell: number; soon: number };
  /** Secondes avant qu'un policier perdu de vue s'efface. */
  policeFade: number;
  /**
   * Itinéraire en voiture, le plus rapide. Secondes : prix d'un demi-tour, d'un feu, d'un cédez-le-passage. `walk` : m/s à pied. `pace` : ce que
   * le joueur roule par rapport à la circulation, en ville puis sur autoroute. Mètres : écart accepté entre deux voies, bord de la chaussée, être arrivé.
   */
  drive: { uTurn: number; walk: number; pace: [city: number, motorway: number]; light: number; yield: number; laneSlack: number; curb: number; arrive: number };
  /** Sentiers à pied, point par point, là où aucun trottoir ne passe (le Grand Môle). Le premier point rejoint la rue. */
  paths: [x: number, z: number][][];
  /** Traversées hors passage : une tous les `every` mètres (`everyLine` hors de la vieille ville), coût ajouté, le même dans une rue barrée, nœuds reliés de chaque côté. */
  crossing: { every: number; everyLine: number; extra: number; extraClosed: number; links: number };
  /** Contourner à pied ce qui s'est arrêté en travers, en mètres : pas de contrôle, largeur du corps, marge, détour au plus. */
  detour: { step: number; body: number; margin: number; extraMax: number; /** On ne regarde que ce début du trajet : le reste se verra en approchant. */ ahead: number };
  /** Un habitant suivi se voit jusque-là. */
  personRange: number;
}
/** Un bâtiment de `ville/batiments.json`. Les règles d'écriture sont en tête du fichier. Cases comptées depuis `at`, le coin nord-ouest. */
export interface TownBuilding {
  id: string; asset: AssetId; at: [x: number, z: number]; rot: QuarterTurn;
  /** Terrain à business de cette rue. */
  lot?: StreetId;
  enterable?: boolean;
  street: StreetId; district: DistrictId; way: WayId;
  /** Voie de sa porte de derrière ou de sa fenêtre, si elle diffère. */
  backWay?: WayId;
  /** Sa porte au départ, sur la carte : mesures des 400 premiers habitants. Ne change plus. */
  seat?: [x: number, z: number];
  door?: [x: number, z: number]; window?: [x: number, z: number];
  /** Autres portes dans l'ordre de leurs numéros : 'fenetre', 'arriere' ou 'service:<id>'. */
  exits?: string[];
  smoker?: boolean; origin?: boolean;
}
/** Un objet de `ville/objets.json`. */
export type TownObject = [id: string, asset: AssetId, x: number, z: number, rot?: QuarterTurn];
export interface TownData {
  buildings: TownBuilding[];
  /** Bâtiments retirés : leur identifiant ne sert plus jamais. */
  retiredBuildings: string[];
  /** `next` : numéro du prochain objet ajouté. `retired` : identifiants retirés, jamais réutilisés. */
  objects: { next: number; retired: string[]; list: Record<string, TownObject[]> };
  /** Promenades des 400 premiers : identifiant de `WalkSpot` et sa place d'origine. */
  strolls: Record<string, [x: number, z: number]>;
}
export interface PeopleData {
  /** Première promotion : ne change plus. */
  count: number;
  /**
   * Seconde promotion, ouverte quand `count` dépasse 0 : ses habitants logent dans les bâtiments sans `origin` et travaillent
   * partout. `oldLinks` : proches qu'un ancien peut gagner parmi eux, en plus de `links.max`.
   */
  second: { count: number; oldLinks: number; /** Part qui travaille dans son quartier, puis dans un quartier voisin. Le reste : partout. */ near?: [number, number]; /** Leurs lieux de travail et de sortie en plus de `places`. Les ajouter à `places` changerait le travail des 135 des immeubles. */ places?: Partial<Record<'commerce' | 'epicerie' | 'bar' | 'bureau' | 'nuit', string[]>> };
  sceneMax: number; sceneRange: number;
  /** Habitants mis à jour par pas. */
  perStep: number;
  links: typeof people.links;
  /** Logements par sorte de bâtiment, et habitants par logement. */
  dwellings: { maison: number; immeuble: number; tour: number; size: Range };
  /** Logements par modèle, pour les bâtiments sans `origin` : seule règle dans les quartiers neufs, jamais le nom du modèle. Absent : comme avant. */
  homesOf?: Record<string, number>;
  /** Heures de début et durée en heures de `clockOf`. */
  schedule: {
    errands: { hours: Range; duration: number; chance: number }; bar: { hours: Range; duration: number; chance: number };
    walk: { hours: Range; duration: number; chance: number };
    surprise: number; travel: number;
  };
  /** Heures d'ouverture. */
  open: Record<'commerce' | 'epicerie' | 'bar' | 'bureau' | 'nuit', Range>;
  shelter: typeof people.shelter;
  memory: { max: number; fadePerMinute: number; opinion: Record<FactKind, number> };
  rumors: Omit<typeof people.rumors, 'interval'> & { interval: Range };
  replace: { after: Range; mourning: Range };
}
export interface CrimeData {
  cases: typeof crime.cases;
  discovery: {
    /** Secondes depuis le crime, pour une victime ordinaire. */
    after: Record<Exclude<DiscoveryStage, 'silence' | 'trouve'>, Range>;
    /** Multiplient ces délais : vit seule, vit en famille. */
    aloneMult: number; familyMult: number;
    /** Secondes gagnées, et chance que le geste laisse un indice. */
    gestureDelay: Record<GestureId, number>; gestureClue: Record<GestureId, number>;
    /** Chance d'entrer = lien × caractère × porte × gestes faits, `max` au plus. */
    enter: {
      link: Record<LinkKind, number>; temper: Record<TemperId, number>; door: Record<DoorState, number>;
      gestureMult: Record<GestureId, number>; max: number;
    };
    /** Corps dans la rue, hors de vue ; dans un coffre ; vol découvert au retour de l'habitant ; disparition. */
    street: Range; trunk: Range; burglary: { after: Range }; missing: { after: Range; progressMult: number };
  };
  traces: Omit<typeof crime.traces, 'fadePerSecond' | 'fixAfter'> & { fadePerSecond: Record<TraceKind, number>; fixAfter: Range };
  /** Trajet des secours en secondes : jamais moins de `minDelay`, ni plus de `max`. */
  emergency: Omit<typeof crime.emergency, 'stay' | 'crew'> & {
    stay: Record<EmergencyKind, number>; crew: Record<EmergencyKind, number>;
  };
  aftermath: {
    sealed: Range; flowers: Range; funeral: Range; funeralTime: number; emptied: Range; closed: Range; priceMult: number;
  };
  /** `life` : null, ne s'efface pas. */
  clues: { strength: Record<ClueKind, number>; life: Record<ClueKind, number | null> };
  inquiry: Omit<typeof crime.inquiry, 'interval' | 'searchDelay' | 'tempers'> & {
    interval: Range; searchDelay: Range;
    tempers: Record<InspectorTemper, { name: string; weight: number; speed: number; bribe: number; grudge: number }>;
  };
  /** `backfire` : ajouté à l'avancement en cas d'échec. */
  actions: Record<CaseActionId, { name: string; cost: number; success: number; strength: number; backfire: number }>;
}
export interface JusticeData {
  lawyers: Record<LawyerId, { name: string; cost: number; charge: number; unlock: UnlockId | null }>;
  /** `risk` : chance que la réponse se retourne, et ajoute sa force au lieu de la retirer. */
  choices: Record<TrialChoice, { name: string; charge: number; risk: number }>;
  verdict: typeof justice.verdict; fine: typeof justice.fine; sentence: typeof justice.sentence;
  prison: Omit<typeof justice.prison, 'acts'> & { acts: Record<PrisonActId, { name: string; relation: number; respect: number; escape: number }> };
}
export interface ContractsData {
  start: { stat: StatId; target: number };
  offers: { interval: Range; max: number; life: number; activeMax: number };
  clients: Record<ClientId, { name: string; districtId: DistrictId; relation: number }>;
  relation: typeof contracts.relation;
  goals: Record<ContractGoal, { name: string; money: Range; influence: number; time: number }>;
  approaches: Record<ApproachId, { name: string; money: number; guards: number }>;
  weaknesses: Record<WeaknessId, string>;
  templates: ContractTemplate[];
  vengeance: {
    max: number; chance: number; delay: Range; warningTime: Range;
    kinds: Record<VengeanceKind, { name: string; weight: number }>;
    answers: Record<VengeanceAnswer, { name: string; cost: number; success: number }>;
  };
}
export interface NewsData {
  max: number; delay: Range; wrongChance: number;
  names: Record<NewsItem['source'], string>;
  /** `{lieu}` et `{nom}` sont remplacés. */
  titles: Record<NewsKind, string[]>;
}
export interface PrestigeData {
  require: { stat: StatId; target: number; properties: number };
  /** Règle des parties `legacy.rule` 2. `require` reste l'ancienne : elle décide de `oldRight` à la lecture d'une sauvegarde. */
  require2: { stat: StatId; target: number; properties: number };
  keep: typeof prestige.keep; points: typeof prestige.points; hardness: typeof prestige.hardness;
  upgrades: Record<UpgradeId, { name: string; description: string; cost: number; effect: LegacyEffect; value: number }>;
}
// --- Téléphone : durées en secondes, distances en mètres, jauges de 0 à 100 -------------------------------

export type PhoneData = Omit<typeof phone, 'apps' | 'price' | 'calls' | 'friends' | 'trips' | 'deals' | 'incidents' | 'victim' | 'guests'> & {
  /** Allure de celui qui vient, par service ou par commanditaire. `car` : sa voiture. */
  guests: Partial<Record<ContactKind | ClientId, CharacterModelId>> & { car: VehicleId };
  /** Applications écrites, dans l'ordre de l'écran d'accueil. Une application n'y entre que finie : aucun bouton vide. */
  apps: AppId[];
  /** `radio` : débloquer la radio de police. */
  price: Record<PhoneModel | 'radio', number>;
  /** `dayShare` : jours de `clockOf` que dure une charge, rangé. `outMult` : décharge quand il est sorti. */
  battery: typeof phone.battery;
  /** `waitAnswer` : sonneries avant qu'il décroche. `dangerQuiet` : secondes de calme avant un message ou un appel. */
  calls: Omit<typeof phone.calls, 'waitAnswer' | 'callback'> & { waitAnswer: Range; callback: Range };
  /** `favors` : relation demandée par chaque faveur. */
  friends: Omit<typeof phone.friends, 'favors'> & { favors: Record<FavorId, number> };
  /** `lateAfter` : secondes d'écart avant d'annoncer un retard. Vitesses en m/s, pour la prévision seulement. */
  trips: Omit<typeof phone.trips, 'prepare'> & { prepare: Range };
  deals: Omit<typeof phone.deals, 'delay'> & { delay: Record<DealWay, Range> };
  incidents: Omit<typeof phone.incidents, 'interval'> & { interval: Range };
  victim: Omit<typeof phone.victim, 'ringEvery'> & { ringEvery: Range };
};
/** `src/data/phone-texts.json` : tous les mots du téléphone. */
export interface PhoneTextsData {
  apps: Record<AppId, string>;
  /** `buildingId` : là où on le croise, vers ces heures de `clockOf`. */
  friends: Record<FriendId, { name: string; model: CharacterModelId; temper: TemperId; buildingId: string; hours: Range }>;
  trades: Record<TradeId, string>;
  /** Clé d'un `TextRef` -> variantes. `{nom}` : paramètre. Une clé commence par son dossier : 'appel/homme/decroche'. */
  lines: Record<string, string[]>;
}
export type CivicsData = Record<CivicId, { name: string; rooms: CivicRoomId[] }>;

export type AssetFolder = 'ville' | 'objets' | 'personnages' | 'interieurs';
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
  /** Hauteur du point le plus bas, si le modèle descend sous le sol. */
  base?: number;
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
const merged = <T>(old: unknown, more: (q: QuarterData) => object | undefined): Record<string, T> => Object.assign({}, old, ...QUARTERS.map((q) => more(q) ?? {}));
/** Dans un quartier, `containers` donne les cases et `crates` le nombre de caisses posées, toutes sinon. */
export const STREETS = merged<StreetData>(streets, (q) => q.fronts && Object.fromEntries(Object.entries(q.fronts).map(([id, f]) => [id, { ...f, district: q.id, containers: (f.crates as number | undefined) ?? f.containers.length }])));
export const MISSIONS = typed<MissionsData>(missions);
export const BUSINESS = typed<BusinessData>(business);
export const HIDEOUT = typed<HideoutData>(hideout);
export const MILESTONES = typed<Record<MilestoneId, MilestoneData>>(milestones);
/** Rues à prendre des quartiers neufs : ouvertes par le jalon qu'elles nomment, sinon d'emblée. */
export const OPEN_STREETS: readonly StreetId[] = QUARTERS.flatMap((q) => Object.entries(q.fronts ?? {})).flatMap(([id, { after }]) => {
  if (!after) return [id];
  if (!MILESTONES[after]) throw new Error(`Quartier mal écrit : ${id}, jalon inconnu ${after}`);
  MILESTONES[after] = { ...MILESTONES[after], unlocks: [...MILESTONES[after].unlocks, id] };
  return [];
});
export const ECONOMY = typed<EconomyData>(economy);
export const DISTRICTS = merged<DistrictData>(districts, (q) => q.district && { [q.id]: { ...q.district, name: q.name } });
export const GANGS = merged<GangData>(gangs, (q) => q.gangs);
export const VEHICLES = typed<Record<VehicleId, VehicleData>>(vehicles);
export const TRAFFIC = typed<TrafficData>(traffic);
export const CROWD = typed<CrowdData>(crowd);
export const CITY = typed<CityData>(city);
export const ACTIONS = typed<ActionsData>(actions);
export const SHOPS = merged<{ name: string; incomePerMinute: number }>(shops, (q) => q.shops);
// V3
export const CLOCK: ClockData = clock;
export const PLAYER = typed<PlayerData>(player);
export const HOMES = typed<HomesData>(homes);
export const GOODS = typed<Record<GoodId, GoodData>>(goods);
export const NPC = typed<NpcData>(npc);
export const FINANCE = typed<FinanceData>(finance);
export const ESTATE = typed<EstateData>(estate);
/** Lieux de tous les jours, par identifiant de bâtiment. Une boutique ou un comptoir en plus se dessine dans `world/venue`. */
export const VENUES = lieux as unknown as Record<string, VenueData>;
export const REMOTE = typed<RemoteData>(remote);
// V4
export const NAV = typed<NavData>(nav);
export const PEOPLE = typed<PeopleData>(people);
/** La ville posée. Seuls `world/town.ts` et `npc/people` la lisent : les autres passent par `MapDef`. */
export const TOWN: TownData = {
  buildings: batiments.list as TownBuilding[], retiredBuildings: batiments.retired, objects: objets as unknown as TownData['objects'], strolls: promenades.origin as unknown as TownData['strolls'],
};
/** Ce qu'une sorte de rue a par défaut. Longueurs en mètres, vitesses en m/s. */
export interface RoadKindsData {
  kinds: Record<StreetKind, {
    lanes: [number, number]; laneWidth: number; median: number; medianKind?: 'plante' | 'peint' | 'glissiere'; walk: [number, number]; verge: [number, number];
    speed: number; heavy: boolean; lamps: number;
  }>;
  /** Largeur d'une file de places le long du trottoir. */
  parking: number;
  /** Rayon d'un coin à angle droit, et bornes : un angle plus serré a un coin plus petit. */
  corner: { radius: number; least: number; most: number };
  /** Rond-point : rayon des coins d'entrée, et de la courbe qui rejoint l'anneau. */
  roundabout: { corner: number; join: number };
  /** Sur l'autoroute, la vitesse maximale de chaque véhicule est multipliée par ça. */
  motorway: number;
  turnSpeed: number; ringSpeed: number; rampSpeed: number;
  /** Longueur visée d'un morceau de voie. */
  piece: number;
}
export const ROAD_KINDS = rues as unknown as RoadKindsData;
export { QUARTERS };
export const CRIME = typed<CrimeData>(crime);
export const JUSTICE = typed<JusticeData>(justice);
export const CONTRACTS = typed<ContractsData>(contracts);
export const NEWS = typed<NewsData>(news);
export const PRESTIGE = typed<PrestigeData>(prestige);
export const CIVICS = typed<CivicsData>(civics);
// Téléphone
export const PHONE = typed<PhoneData>(phone);
export const PHONE_TEXTS = typed<PhoneTextsData>(phoneTexts);
/** Catalogue des modèles, propriété d'`architecte`. */
export const ASSETS = typed<Record<AssetId, AssetData>>(assets);
