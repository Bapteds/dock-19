/**
 * Contrats du jeu. Seul `architecte` modifie ce fichier.
 *
 * Règles :
 * - `GameState` est du JSON pur : ni classe, ni Map, ni Set, ni fonction, ni undefined, ni Infinity/NaN.
 * - Distances en mètres, durées en secondes de jeu, angles en radians, jauges de 0 à 100.
 * - Les identifiants d'entités (hommes, objets, unités, conteneurs...) sont des entiers uniques
 *   dans toute la partie, pris avec `newId(state)` (`src/core/query.ts`).
 * - Qui a le droit d'écrire quel champ : `docs/ARCHITECTURE.md`.
 */

// ---------------------------------------------------------------------------
// Constantes structurelles (pas de l'équilibrage)
// ---------------------------------------------------------------------------

export const TICK_RATE = 20;
/** Durée d'un pas de simulation, en secondes. */
export const TICK_DT = 1 / TICK_RATE;
/** À augmenter à chaque changement de forme de `GameState` ; `src/save` écrit la migration. */
export const SAVE_VERSION = 2;

// ---------------------------------------------------------------------------
// Identifiants de contenu. Les clés de `src/data/*.json` sont exactement celles-ci.
// ---------------------------------------------------------------------------

export const SKILL_IDS = ['tir', 'corps_a_corps', 'discretion', 'debrouille'] as const;
export type SkillId = (typeof SKILL_IDS)[number];

export const TRAIT_IDS = [
  'sang_froid', 'gachette_facile', 'trouillard', 'balafre', 'fidele', 'gourmand', 'ex_militaire',
] as const;
export type TraitId = (typeof TRAIT_IDS)[number];

/** Comportements spéciaux d'un trait, en plus de ses modificateurs chiffrés. */
export type TraitBehavior =
  | 'tir_spontane' // tire sur une cible visible même en `fireMode` 'retenu'
  | 'panique' // au-delà de `combat.stress.panicThreshold`, court vers un abri proche, sinon vers la sortie
  | 'ne_part_jamais'; // ne quitte pas le clan, même sous le seuil de loyauté

/** Armes équipables. */
export const WEAPON_IDS = ['pistolet', 'fusil_pompe', 'pm', 'batte'] as const;
export type WeaponId = (typeof WEAPON_IDS)[number];
/** Ce qu'une unité tient en main : `poings` = sans arme, n'existe jamais comme objet. */
export type HeldWeaponId = WeaponId | 'poings';

export const PROTECTION_IDS = ['gilet'] as const;
export type ProtectionId = (typeof PROTECTION_IDS)[number];

/** trousse_soins : soigne mieux et plus vite. molotov : l'objet de l'ordre « lancer ». */
export const ACCESSORY_IDS = ['trousse_soins', 'molotov'] as const;
export type AccessoryId = (typeof ACCESSORY_IDS)[number];

export type ItemBaseId = WeaponId | ProtectionId | AccessoryId;

export const SLOT_IDS = ['arme', 'protection', 'accessoire'] as const;
export type SlotId = (typeof SLOT_IDS)[number];

export const RARITY_IDS = ['commun', 'inhabituel', 'rare', 'epique', 'legendaire'] as const;
export type RarityId = (typeof RARITY_IDS)[number];

/**
 * Vocabulaire unique des modificateurs, partagé par traits, objets, bonus et pièces.
 * Les valeurs s'additionnent.
 * - Valeur absolue : les 4 compétences (niveaux), `pv` (points), `armure` (dégâts retirés par balle),
 *   `chargeur` (cartouches).
 * - Fraction, 0.1 = +10 % : tous les autres. S'applique par `valeur × (1 + mod)`,
 *   sauf `precision` qui s'ajoute directement à la probabilité de toucher.
 * - `recharge` et `cadence` positifs = plus rapide. `bruit` négatif = plus silencieux.
 */
export const STAT_MOD_IDS = [
  'tir', 'corps_a_corps', 'discretion', 'debrouille',
  'pv', 'armure', 'chargeur',
  'vitesse', 'precision', 'degats', 'cadence', 'portee', 'recharge',
  'stress_gain', 'stress_recup', 'suppression', 'bruit', 'soin',
  'salaire', 'loyaute_gain', 'loyaute_perte', 'xp',
] as const;
export type StatModId = (typeof STAT_MOD_IDS)[number];
export type StatMods = Partial<Record<StatModId, number>>;

/** Bonus aléatoires possibles sur un objet. */
export const BONUS_IDS = [
  'precision', 'degats', 'cadence', 'portee', 'recharge', 'chargeur', 'bruit',
  'armure', 'pv', 'vitesse', 'stress_gain', 'soin',
] as const satisfies readonly StatModId[];
export type BonusId = (typeof BONUS_IDS)[number];

/** Effets uniques des légendaires. Paramètres dans `bonuses.json`. */
export const UNIQUE_IDS = [
  'perforant', // arme : ignore l'armure et une part de la couverture
  'fantome', // arme : fait très peu monter la jauge de recherche
  'terreur', // arme : multiplie la suppression
  'increvable', // protection : évite une mise à terre par mission
  'miracle', // accessoire : un homme soigné repart avec plus de vie
] as const;
export type UniqueId = (typeof UNIQUE_IDS)[number];

export const STREET_IDS = ['rue_acacias', 'rue_moulin', 'rue_gare'] as const;
export type StreetId = (typeof STREET_IDS)[number];

export const BUSINESS_IDS = ['garage', 'bar'] as const;
export type BusinessId = (typeof BUSINESS_IDS)[number];

export const ROOM_IDS = ['dortoir', 'atelier', 'infirmerie'] as const;
export type RoomId = (typeof ROOM_IDS)[number];

export const MILESTONE_IDS = [
  'premier_coup', 'la_bande', 'premiere_rue', 'premier_business',
  'tenir_bon', 'sirenes', 'belle_piece', 'roi_de_la_banlieue',
] as const;
export type MilestoneId = (typeof MILESTONE_IDS)[number];

/** Ce qu'un jalon ouvre. Ce qui est ouvert au départ est dans `economy.json`. */
export const UNLOCK_IDS = [
  'recrutement', 'atelier', 'infirmerie', 'prise_rue',
  'rue_acacias', 'rue_moulin', 'rue_gare',
  'garage', 'bar', 'pot_de_vin', 'relance_bonus',
] as const;
export type UnlockId = (typeof UNLOCK_IDS)[number];

/** Compteurs cumulés, base des conditions de jalons et des statistiques affichées. */
export const STAT_IDS = [
  'braquages_reussis', 'rues_prises', 'rues_defendues', 'rues_tenues', 'rues_perdues',
  'hommes_recrutes', 'hommes_max', 'hommes_perdus', 'ennemis_a_terre', 'policiers_a_terre',
  'coffres_ouverts', 'objets_rares', 'objets_legendaires', 'business_construits',
  'police_niveau_max', 'fuites_police_2', 'argent_gagne', 'missions_perdues',
] as const;
export type StatId = (typeof STAT_IDS)[number];

export const ENEMY_IDS = [
  'frappe', 'cogneur', 'mitrailleur', 'chef', // gang ; `chef` compte comme un boss pour le butin
  'agent', 'agent_pompe', // police 1 et 2
  'passant', 'epicier', // civils
] as const;
/** Archétype d'une unité non jouée. */
export type EnemyId = (typeof ENEMY_IDS)[number];

export type CharacterModelId =
  | 'homme_main_1' | 'homme_main_2' | 'homme_main_3'
  | 'frappe_1' | 'frappe_2'
  | 'policier_1' | 'policier_2'
  | 'passant_1' | 'passante_1' | 'passante_2';

/** Tous les modèles : clés de `src/data/assets.json`, détaillés dans `docs/ASSETS.md`. */
export type AssetId = keyof typeof import('../data/assets.json');

// ---------------------------------------------------------------------------
// Géométrie
// ---------------------------------------------------------------------------

export type EntityId = number;

/** Position au sol en mètres (x vers l'est, z vers le sud). La hauteur est décidée par le rendu. */
export interface Vec2 { x: number; z: number }

/** Case entière. Son centre est à (cx + 0.5, cz + 0.5). */
export interface Cell { cx: number; cz: number }

/** Rectangle de cases, bornes hautes exclues : cx..cx+w-1, cz..cz+d-1. */
export interface CellRect { cx: number; cz: number; w: number; d: number }

/** Quarts de tour : rotation.y = rot × π/2. À 0 la façade regarde +Z, à 1 +X, à 2 -Z, à 3 -X. */
export type QuarterTurn = 0 | 1 | 2 | 3;

export type CoverLevel = 'aucune' | 'basse' | 'haute';

// ---------------------------------------------------------------------------
// Carte : statique, jamais sauvegardée. Fournie par `world.getMap()`.
// ---------------------------------------------------------------------------

/**
 * libre : on marche. basse : obstacle, couverture basse, on voit et tire par-dessus.
 * haute : obstacle, couverture haute, bloque la vue. mur : comme haute, pour les bâtiments.
 */
export type CellKind = 'libre' | 'basse' | 'haute' | 'mur';
export type GroundKind = 'route' | 'trottoir' | 'cour' | 'interieur';

export interface MapObject {
  /** Identifiant stable, par exemple 'epicerie' ou 'voiture_3'. */
  id: string;
  asset: AssetId;
  /** Emprise après rotation. Le modèle est posé au centre de ce rectangle. */
  rect: CellRect;
  rot: QuarterTurn;
}

export interface BuildingPlacement extends MapObject {
  /** Terrain à business de cette rue : le rendu remplace `local_vide` par `garage` ou `bar`. */
  businessLot: StreetId | null;
  /** Vrai si on entre dedans (planque, épicerie) : le rendu cache le nœud `toit`. */
  enterable: boolean;
}

export interface StreetDef {
  id: StreetId;
  /** Zone jouable d'une mission dans cette rue. */
  area: CellRect;
  playerSpawn: CellRect;
  exitZone: CellRect;
  /** À tenir pour prendre la rue. */
  captureZone: CellRect;
  enemySpawns: Vec2[];
  reinforcementSpawns: Vec2[];
  policeSpawns: Vec2[];
  /** Emplacements des voitures de police et des barrages. */
  policeCarSlots: { rect: CellRect; rot: QuarterTurn }[];
  roadblockSlots: { rect: CellRect; rot: QuarterTurn }[];
  civilianSpawns: Vec2[];
  /** Points de patrouille du gang et de la police. */
  patrol: Vec2[];
  containerSpots: Cell[];
}

export interface HeistDef {
  buildingId: string;
  streetId: StreetId;
  interior: CellRect;
  doors: Cell[];
  registerCell: Cell;
  safeCell: Cell;
  clerkPos: Vec2;
}

export interface HideoutDef {
  buildingId: string;
  /** Rue où donne la porte. */
  streetId: StreetId;
  /** Trottoir devant la porte : départ d'une sortie, et marque au sol du retour. */
  entrance: CellRect;
  /** Planque et trottoir : `exitZone` d'une sortie. Y être, c'est être rentré. */
  homeZone: CellRect;
  interior: CellRect;
  /** Zone de chaque pièce ; le rendu y pose le mobilier selon le niveau. */
  rooms: Record<RoomId, CellRect>;
  /** Où le rendu fait attendre les hommes en planque (décoratif, hors simulation). */
  idleSpots: { pos: Vec2; heading: number }[];
}

export interface MapDef {
  id: 'banlieue';
  width: number;
  depth: number;
  /** Tableaux de taille width × depth, index = cz * width + cx. Bâtiments et mobilier inclus. */
  cells: CellKind[];
  ground: GroundKind[];
  buildings: BuildingPlacement[];
  /** Mobilier urbain, véhicules garés, aménagement intérieur. Jamais les conteneurs à fouiller. */
  objects: MapObject[];
  /** Dalles de route et de trottoir. */
  tiles: MapObject[];
  streets: Record<StreetId, StreetDef>;
  heist: HeistDef;
  hideout: HideoutDef;
}

// ---------------------------------------------------------------------------
// État global
// ---------------------------------------------------------------------------

/**
 * planque : gestion. `mission` est null, aucune unité n'existe.
 * mission : combat ou sortie en ville en cours, `mission` rempli.
 * bilan   : mission finie et figée derrière l'écran de résultat, `report` rempli.
 * Passages : planque -(start_mission)-> mission -(world pose outcome)-> bilan -(close_report)-> planque.
 * Une sortie sans histoire (`mission.sortie.notable` faux) revient droit en planque, sans bilan.
 */
export type Phase = 'planque' | 'mission' | 'bilan';

export interface GameState {
  seed: number;
  rng: RngState;
  nextId: EntityId;
  time: TimeState;
  phase: Phase;

  resources: Resources;
  men: Man[];
  /** Candidats au recrutement. */
  recruits: Recruit[];
  nextRecruitRefreshAt: number;
  nextPaydayAt: number;
  /** Tous les objets possédés, équipés compris. Clé = id de l'objet. */
  items: Record<string, Item>;
  /** Coffres et boss ouverts depuis le dernier légendaire. */
  lootPity: number;

  rooms: Record<RoomId, RoomState>;
  businesses: Record<BusinessId, BusinessState>;
  streets: Record<StreetId, StreetState>;
  heist: HeistState;
  police: PoliceState;
  milestones: Record<MilestoneId, MilestoneState>;
  unlocks: UnlockId[];
  stats: Record<StatId, number>;

  mission: MissionState | null;
  report: MissionReport | null;
}

export interface RngState { a: number; b: number; c: number; d: number }

export interface TimeState {
  /** Nombre de pas simulés depuis le début de la partie. */
  tick: number;
  /** Secondes de jeu. Avance en planque et en mission, pas en pause ni pendant le bilan. */
  now: number;
  /** Pause active. Les commandes restent acceptées. */
  paused: boolean;
}

/** Nombres à virgule : l'interface arrondit vers le bas. */
export interface Resources {
  money: number;
  materials: number;
  influence: number;
  /** Pièces issues du démontage, pour relancer un bonus. Pas une ressource de production. */
  parts: number;
}
/** Un prix ou un gain. Les quatre champs sont toujours présents. */
export type Cost = Resources;

// --- Hommes ----------------------------------------------------------------

export interface SkillState {
  /** 1 à 20. */
  level: number;
  /** Expérience dans le niveau en cours. */
  xp: number;
}

export type BodyPart = 'jambe' | 'bras' | 'torse';

export interface Injury {
  /** Une blessure grave immobilise ; une légère guérit sans empêcher de partir. */
  severity: 'legere' | 'grave';
  part: BodyPart;
  /** Comparé à `time.now`. */
  healsAt: number;
}

export interface Man {
  id: EntityId;
  name: string;
  nickname: string;
  model: CharacterModelId;
  skills: Record<SkillId, SkillState>;
  traits: [TraitId, TraitId];
  /** 0 à 100. */
  loyalty: number;
  /** Argent dû à chaque paie, traits compris. */
  salary: number;
  /** Ids dans `state.items`. */
  equipment: Record<SlotId, EntityId | null>;
  injury: Injury | null;
  missions: number;
  kills: number;
  hiredAt: number;
}

/** `man` est complet mais n'est pas dans `state.men`. Ses objets de départ sont dans `gear`. */
export interface Recruit {
  man: Man;
  cost: Cost;
  gear: Item[];
}

// --- Objets ----------------------------------------------------------------

export interface ItemBonus { id: BonusId; value: number }

export interface Item {
  id: EntityId;
  base: ItemBaseId;
  slot: SlotId;
  rarity: RarityId;
  bonuses: ItemBonus[];
  unique: UniqueId | null;
}

// --- Planque, business, rues -------------------------------------------------

/** Niveau 0 = pas construite. Maximum 5. */
export interface RoomState { level: number }

export interface BusinessState {
  /** Niveau 0 = pas construit. Maximum 10. Un seul exemplaire de chaque type. */
  level: number;
  /** Rue où il est installé ; une rue accueille un seul business. */
  streetId: StreetId | null;
  /** Production en attente de récolte. */
  stored: Resources;
}

export interface StreetState {
  owner: 'gang' | 'joueur';
  heldSince: number | null;
  /**
   * Contre-attaque : `at` = instant de l'assaut, `warned` = alerte émise (2 minutes avant).
   * Le décompte est gelé pendant une mission, et pendant une action en ville ; il court en balade. Assaut ignoré = rue perdue, son business s'arrête
   * (niveau conservé) jusqu'à la reprise.
   */
  attack: { at: number; warned: boolean } | null;
  /** Ville ouverte : instant où les caisses de la rue sont de nouveau pleines. */
  cratesReadyAt: number;
}

export interface HeistState { availableAt: number; done: number }

/** Persiste entre les missions. */
export interface PoliceState {
  /** Jauge de recherche, 0 à 100. */
  heat: number;
  /** 0 = calme. Niveau 1 ou 2 en V1 ; plafond `police.maxLevel`. */
  level: 0 | 1 | 2;
  /** Secondes depuis la dernière fois qu'un policier a vu l'équipe. */
  unseenFor: number;
  bribesPaid: number;
}

/** en_cours -> atteint (condition remplie) -> recu (récompense prise par claim_milestone). */
export interface MilestoneState { status: 'en_cours' | 'atteint' | 'recu' }

// ---------------------------------------------------------------------------
// Mission
// ---------------------------------------------------------------------------

/**
 * Ce que fait l'équipe en ce moment. `sortie` = balade libre, sans objectif.
 * Pendant une sortie, `mission.kind` devient celui de l'action en cours puis redevient `sortie` : tout ce qui lit
 * `kind`, `streetId`, `captureZone` et `objectives` marche pareil en mission et en ville.
 * Pour savoir si on est en ville, action ou pas : `mission.sortie !== null`.
 */
export type MissionKind = 'sortie' | 'braquage' | 'prise' | 'defense';
export type ActionKind = Exclude<MissionKind, 'sortie'>;

/** approche : pas encore repérés. action : alerte donnée. fuite : objectif rempli, il faut sortir. */
export type MissionStage = 'approche' | 'action' | 'fuite' | 'terminee';

export type ObjectiveId =
  | 'ouvrir_caisse' | 'ouvrir_coffre' // braquage : la caisse suffit, le coffre est facultatif
  | 'eliminer_gang' | 'tenir_zone' // prise
  | 'repousser_vagues' // défense
  | 'sortir'; // braquage ; la prise et la défense finissent sur place

export interface Objective {
  id: ObjectiveId;
  optional: boolean;
  done: boolean;
  progress: number;
  target: number;
}

/**
 * victoire : objectifs remplis. repli : au moins un homme sorti sans l'objectif ; le butin ramassé est gardé.
 * defaite : plus personne debout, tout est perdu.
 */
export type MissionOutcome = 'victoire' | 'repli' | 'defaite';

/** Moral et renforts du gang. Les lire et les écrire par `frontOf(mission, streetId)` (`query.ts`). */
export interface Front {
  reinforcements: {
    /** Vagues encore disponibles. */
    left: number;
    /** `mission.elapsed` d'arrivée de la prochaine vague. */
    nextAt: number | null;
  };
  /** Moral du gang, 0 à 100. Sous le seuil, les survivants fuient. */
  gangMorale: number;
}
/** Le gang d'une rue pendant une sortie. */
export interface StreetFront extends Front {
  /** Le reste de la garnison est dehors : une nouvelle tentative ne la fait pas sortir deux fois. */
  deployed: boolean;
  /** `mission.elapsed` où les guetteurs tombés sont remplacés, hors de vue. null = au complet. */
  refillAt: number | null;
}

/** Une action finie pendant une sortie. Ajoutée par `world`, réglée par `economy`. */
export interface ActionResult {
  kind: ActionKind;
  streetId: StreetId;
  outcome: MissionOutcome;
  duration: number;
  /** 0 à l'ajout ; rempli par `economy`. */
  influence: number;
  /** `economy` a versé l'influence et compté les statistiques. */
  settled: boolean;
}

export interface SortieState {
  /** `mission.elapsed` au début de l'action en cours ; null en balade. */
  actionStartedAt: number | null;
  /** Actions finies, dans l'ordre. */
  actions: ActionResult[];
  fronts: Record<StreetId, StreetFront>;
  /** Tir, coup, butin, homme à terre, action ou police : le retour montre un bilan. */
  notable: boolean;
  /** Un policier est venu pendant la sortie. */
  policeMet: boolean;
}

/** `gangMorale` et `reinforcements` : missions lancées de la planque ; en ville, ceux de `sortie.fronts`. */
export interface MissionState extends Front {
  id: EntityId;
  kind: MissionKind;
  /** Rue de la mission ou de l'action. En balade, rue où se trouve l'équipe. */
  streetId: StreetId;
  stage: MissionStage;
  /** Depuis le départ de la planque ; ne repart pas à zéro à chaque action. */
  elapsed: number;
  /** Rempli pendant toute une sortie en ville, sinon null. */
  sortie: SortieState | null;
  area: CellRect;
  exitZone: CellRect;
  captureZone: CellRect | null;
  units: Unit[];
  containers: LootContainer[];
  /** Objets arrivés en cours de mission : voitures de police, barrages. Ils bloquent et couvrent. */
  props: DynamicProp[];
  fires: FireZone[];
  /** Vide en balade. */
  objectives: Objective[];
  /** Ramassé pendant la mission, versé au joueur seulement en victoire ou repli. */
  loot: LootDrop;
  /** Posé par `world` à la fin. */
  outcome: MissionOutcome | null;
  /** Notes libres de `world`. */
  memo: Memo;
}

/** Bloc-notes JSON d'un module, pour ne pas dépendre d'un changement de types. */
export type Memo = Record<string, number | string | boolean | null>;

export interface DynamicProp {
  id: EntityId;
  asset: AssetId;
  rect: CellRect;
  rot: QuarterTurn;
  kind: 'basse' | 'haute';
}

export interface FireZone {
  id: EntityId;
  pos: Vec2;
  radius: number;
  timeLeft: number;
  /** Lanceur, pour attribuer les victimes. */
  sourceId: EntityId;
}

export type ContainerKind = 'caisse_enregistreuse' | 'coffre_fort' | 'caisse' | 'corps';

/** Tout conteneur sauf `corps` compte comme une case `basse` dans les requêtes de géométrie. */
export interface LootContainer {
  id: EntityId;
  kind: ContainerKind;
  /** Case du conteneur. On l'ouvre depuis une case voisine, ou dessus pour `corps`. */
  cell: Cell;
  /** Corps : l'unité concernée. */
  unitId: EntityId | null;
  opened: boolean;
  /** Durée d'ouverture de base, avant l'effet de la débrouille. */
  openTime: number;
  /** 0 à 1. Conservé si on s'interrompt. */
  progress: number;
}

export interface LootDrop {
  money: number;
  materials: number;
  items: Item[];
}

// --- Unités ------------------------------------------------------------------

export type Faction = 'equipe' | 'gang' | 'police' | 'civil';

/** actif -> a_terre -> mort, ou a_terre -> actif si relevé. parti : a quitté la carte (sorti ou enfui). */
export type LifeState = 'actif' | 'a_terre' | 'mort' | 'parti';

/** Ce que l'unité fait maintenant : le rendu choisit l'animation avec ça et `crouched`. */
export type UnitAction =
  | 'repos' | 'marche' | 'course' | 'vise' | 'tire' | 'recharge' | 'frappe'
  | 'lance' | 'soigne' | 'fouille' | 'porte' | 'panique' | 'a_terre' | 'mort';

/** Valeurs finales de combat, calculées une fois à la création de l'unité. */
export interface UnitStats {
  /** Compétences avec traits et objets, bornées de 1 à 20. */
  skills: Record<SkillId, number>;
  maxHp: number;
  /** m/s en marche, avant blessures et portage. */
  speed: number;
  /** Somme de tous les modificateurs. `pv` et compétences sont déjà comptés ci-dessus. */
  mods: Record<StatModId, number>;
  uniques: UniqueId[];
  behaviors: TraitBehavior[];
}

export interface UnitWeapon {
  id: HeldWeaponId;
  /** Cartouches dans le chargeur. 0 et 0 pour la mêlée. */
  ammo: number;
  magSize: number;
  /** Cartouches restantes hors chargeur. */
  reserve: number;
}

/**
 * Ordres : la seule façon de faire agir une unité, pour le joueur comme pour l'IA.
 * `combat` les exécute, trouve le chemin et s'approche si besoin. null = initiative
 * (reste sur place et tire sur les ennemis visibles selon `fireMode`).
 */
export type Order =
  | { type: 'aller'; to: Vec2; run: boolean }
  /** Va à cette case et s'accroupit ; riposte depuis la couverture. */
  | { type: 'couvrir'; to: Vec2 }
  /** Tire jusqu'à ce que la cible tombe ou disparaisse ; avec une arme de mêlée, va au contact. */
  | { type: 'tirer'; targetId: EntityId }
  /** Tir de suppression sur une zone. */
  | { type: 'supprimer'; at: Vec2 }
  | { type: 'lancer'; at: Vec2 }
  /** Stabilise un homme à terre ou soigne un blessé. */
  | { type: 'soigner'; targetId: EntityId }
  | { type: 'porter'; targetId: EntityId }
  | { type: 'deposer' }
  | { type: 'ramasser'; containerId: EntityId }
  /** Équipe : court vers `exitZone`. Autres : courent vers `to` et quittent la carte. */
  | { type: 'fuir'; to: Vec2 | null }
  | { type: 'recharger' }
  | { type: 'attendre' };

export type FireMode = 'libre' | 'retenu';

export interface Unit {
  id: EntityId;
  faction: Faction;
  /** Rempli pour l'équipe, sinon null. */
  manId: EntityId | null;
  /** Rempli pour les autres, sinon null. */
  enemy: EnemyId | null;
  name: string;
  model: CharacterModelId;

  pos: Vec2;
  /** 0 = +Z. Direction = (sin h, cos h). Même valeur que rotation.y dans Three.js. */
  heading: number;
  /** Valeurs au début du pas, pour l'interpolation. Écrites par `sim`. */
  prevPos: Vec2;
  prevHeading: number;

  life: LifeState;
  hp: number;
  stats: UnitStats;
  wounds: Record<BodyPart, number>;
  /** Points de vie perdus par seconde. */
  bleeding: number;
  /** 0 à 100. */
  stress: number;
  /** À terre : secondes avant la mort. null si debout ou stabilisé. */
  downTimeLeft: number | null;
  stabilized: boolean;
  carrying: EntityId | null;
  carriedBy: EntityId | null;

  weapon: UnitWeapon;
  /** Objet récupérable sur le corps, rempli par `world` au spawn des ennemis ; null pour l'équipe. */
  dropItem: Item | null;
  accessory: AccessoryId | null;
  /** Molotovs ou soins restants. */
  accessoryUses: number;

  fireMode: FireMode;
  order: Order | null;
  action: UnitAction;
  crouched: boolean;
  /** Cible actuelle, posée par `combat`. */
  targetId: EntityId | null;
  /** Points restants du chemin. */
  path: Vec2[];
  /** Secondes avant le prochain tir ou coup. */
  cooldown: number;
  /** Secondes restantes de l'action longue en cours (recharge, soin...) et sa durée totale. */
  actionLeft: number;
  actionTotal: number;
  /** Une unité de l'équipe la voit. L'équipe vaut toujours true. Le rendu cache les autres. */
  visible: boolean;

  /** null pour l'équipe. */
  ai: AiState | null;
  /** Notes libres de `combat`. */
  memo: Memo;
}

export type AiRole = 'garde' | 'patrouille' | 'assaut' | 'police' | 'civil';

export interface AiState {
  role: AiRole;
  /** Sa rue : postes, rondes, front. À utiliser au lieu de `mission.streetId`, qui suit l'équipe en ville. */
  streetId: StreetId;
  mode: 'calme' | 'mefiant' | 'combat' | 'fuite' | 'panique';
  /** 0 à 100 : à 100, l'unité a repéré l'équipe. */
  awareness: number;
  /** Prochain pas où elle réfléchit : étale le calcul. */
  nextThinkTick: number;
  lastSeen: { unitId: EntityId; pos: Vec2; at: number } | null;
  home: Vec2;
  /** Civils : secondes avant l'appel à la police, null si pas témoin ou déjà appelé. */
  reportIn: number | null;
  memo: Memo;
}

// --- Bilan -------------------------------------------------------------------

export interface MissionReport {
  kind: MissionKind;
  streetId: StreetId;
  outcome: MissionOutcome;
  duration: number;
  loot: LootDrop;
  influence: number;
  men: {
    manId: EntityId;
    name: string;
    fate: 'indemne' | 'blesse' | 'blesse_grave' | 'mort';
    kills: number;
    xp: Record<SkillId, number>;
    levelUps: SkillId[];
    loyaltyDelta: number;
  }[];
  enemiesDown: number;
  heatGained: number;
  /** Sortie : ce qui a été fait en route. Vide pour une mission lancée de la planque. */
  actions: ActionResult[];
}

// --- Lieux de la ville ---------------------------------------------------------

/** Endroit où l'on peut agir pendant une sortie. Donné par `world.placesOf(state)`. */
export interface Place {
  /**
   * planque : rentrer, appeler ou renvoyer un homme. epicerie : braquer. local : le business d'une rue tenue.
   * rue : zone à prendre d'une rue du gang, ou à défendre si elle est tenue et menacée.
   */
  kind: 'planque' | 'epicerie' | 'local' | 'rue';
  streetId: StreetId;
  pos: Vec2;
  /** Un homme debout est assez près pour agir. */
  near: boolean;
}

export interface OfflineReport {
  /** Secondes réellement comptées, après plafond. */
  seconds: number;
  gained: Resources;
}

// ---------------------------------------------------------------------------
// Commandes : seules entrées de la simulation
// ---------------------------------------------------------------------------

export type Command =
  // sim
  | { type: 'set_paused'; paused: boolean }
  | { type: 'close_report' }
  // combat
  | { type: 'order'; unitIds: EntityId[] | 'equipe'; order: Order }
  | { type: 'set_fire_mode'; unitIds: EntityId[] | 'equipe'; mode: FireMode }
  // world
  /** `sortie` : `streetId` = `map.hideout.streetId`. */
  | { type: 'start_mission'; kind: MissionKind; streetId: StreetId; manIds: EntityId[] }
  /**
   * Termine tout de suite. Les hommes à terre restés hors de `exitZone` meurent.
   * Braquage : seulement quand tous les hommes debout y sont. Prise, défense : dès qu'un homme y est.
   * Sortie : « rentrer », comme au braquage, `exitZone` étant la planque. Une action en cours est abandonnée.
   */
  | { type: 'extract' }
  | { type: 'pay_bribe' }
  /** Sortie : des hommes restés à la planque sortent par la porte. Un homme déjà sorti ne ressort pas. */
  | { type: 'call_men'; manIds: EntityId[] }
  /** Sortie : ces hommes, dans `homeZone`, rentrent pour de bon, avec celui qu'ils portent. Il en reste un dehors. */
  | { type: 'send_home'; unitIds: EntityId[] }
  /** Sortie : sur place, fait venir tout de suite l'assaut annoncé. */
  | { type: 'defend_now'; streetId: StreetId }
  // economy. `build_business`, `upgrade_business` et `collect` (un seul business) marchent aussi en ville, devant le local.
  | { type: 'recruit'; manId: EntityId }
  | { type: 'dismiss'; manId: EntityId }
  | { type: 'equip'; manId: EntityId; slot: SlotId; itemId: EntityId | null }
  | { type: 'dismantle'; itemId: EntityId }
  | { type: 'reroll_bonus'; itemId: EntityId; bonusIndex: number }
  /** Construit (niveau 0) ou améliore. */
  | { type: 'upgrade_room'; roomId: RoomId }
  | { type: 'build_business'; businessId: BusinessId; streetId: StreetId }
  | { type: 'upgrade_business'; businessId: BusinessId }
  /** null = tout récolter. */
  | { type: 'collect'; businessId: BusinessId | null }
  | { type: 'claim_milestone'; milestoneId: MilestoneId };

export type CommandType = Command['type'];
export type SimCommand = Extract<Command, { type: 'set_paused' | 'close_report' }>;
export type CombatCommand = Extract<Command, { type: 'order' | 'set_fire_mode' }>;
export type WorldCommand = Extract<Command, {
  type: 'start_mission' | 'extract' | 'pay_bribe' | 'call_men' | 'send_home' | 'defend_now';
}>;
export type EconomyCommand = Exclude<Command, SimCommand | CombatCommand | WorldCommand>;

/** Pourquoi une commande est refusée. L'interface en fait une phrase. */
export type RejectReason =
  | 'mauvaise_phase' | 'introuvable' | 'trop_cher' | 'verrouille' | 'niveau_max'
  | 'dortoir_plein' | 'homme_indisponible' | 'equipe_invalide' | 'rue_non_tenue'
  | 'rue_deja_tenue' | 'emplacement_occupe' | 'deja_construit' | 'pas_encore_disponible'
  | 'objet_incompatible' | 'objet_equipe' | 'personne_dans_la_zone' | 'plus_de_munitions'
  | 'equipe_hors_zone' | 'inutile'
  /** Ville : personne devant le lieu ; ennemis encore en alerte, ou action en cours. */
  | 'hors_de_portee' | 'pas_au_calme';

// ---------------------------------------------------------------------------
// Événements : sorties ponctuelles pour le rendu, l'interface, le son,
// et entre modules à l'intérieur d'un même pas.
// ---------------------------------------------------------------------------

export interface ShotImpact {
  /** Fin de la traçante. */
  to: Vec2;
  /** Ce qui est touché. `rien` : la balle se perd. */
  surface: 'corps' | 'couverture' | 'mur' | 'sol' | 'rien';
  /** Unité touchée, qui peut ne pas être la cible visée. */
  unitId: EntityId | null;
  part: BodyPart | null;
  damage: number;
}

export type GameEvent =
  // --- combat ---
  /** Un coup de feu. Un impact par plomb pour le fusil à pompe, un seul sinon. */
  | {
      type: 'shot'; shooterId: EntityId; faction: Faction; targetId: EntityId | null;
      weapon: WeaponId; from: Vec2; aim: Vec2; hit: boolean; suppressive: boolean;
      impacts: ShotImpact[];
      /** Multiplicateur de bruit, pour la jauge et l'alerte. */
      noise: number;
    }
  | { type: 'dry_fire'; unitId: EntityId; pos: Vec2 }
  | { type: 'reload_started'; unitId: EntityId; weapon: WeaponId; pos: Vec2; duration: number }
  | { type: 'reload_finished'; unitId: EntityId; weapon: WeaponId; pos: Vec2 }
  | {
      type: 'melee'; attackerId: EntityId; targetId: EntityId; weapon: HeldWeaponId;
      pos: Vec2; targetPos: Vec2; hit: boolean; damage: number;
    }
  | { type: 'thrown'; unitId: EntityId; accessory: AccessoryId; from: Vec2; to: Vec2; flightTime: number }
  | { type: 'fire_started'; fireId: EntityId; pos: Vec2; radius: number; duration: number }
  | { type: 'fire_ended'; fireId: EntityId; pos: Vec2 }
  /** Toute perte de vie, sauf le saignement continu. */
  | {
      type: 'unit_hit'; unitId: EntityId; faction: Faction; attackerId: EntityId | null;
      pos: Vec2; part: BodyPart; damage: number; hpLeft: number;
    }
  | { type: 'unit_suppressed'; unitId: EntityId; pos: Vec2; stress: number }
  | { type: 'unit_panicked'; unitId: EntityId; pos: Vec2 }
  | { type: 'unit_down'; unitId: EntityId; faction: Faction; killerId: EntityId | null; pos: Vec2 }
  | { type: 'unit_died'; unitId: EntityId; faction: Faction; killerId: EntityId | null; pos: Vec2 }
  | { type: 'heal_started'; unitId: EntityId; targetId: EntityId; pos: Vec2; duration: number }
  | { type: 'unit_stabilized'; unitId: EntityId; healerId: EntityId; pos: Vec2 }
  | { type: 'unit_healed'; unitId: EntityId; healerId: EntityId; pos: Vec2; amount: number }
  /** L'homme à terre est remis debout. */
  | { type: 'unit_revived'; unitId: EntityId; pos: Vec2 }
  | { type: 'unit_picked_up'; unitId: EntityId; carrierId: EntityId; pos: Vec2 }
  | { type: 'unit_dropped'; unitId: EntityId; carrierId: EntityId; pos: Vec2 }
  | { type: 'search_started'; unitId: EntityId; containerId: EntityId; pos: Vec2 }
  /** `combat` a fini la fouille ; `world` ouvre le conteneur dans le même pas. */
  | { type: 'search_finished'; unitId: EntityId; containerId: EntityId; pos: Vec2 }
  | { type: 'order_given'; unitIds: EntityId[]; order: Order; byPlayer: boolean }
  /** Ordre impossible (pas de chemin, cible perdue, plus de molotov). */
  | { type: 'order_failed'; unitId: EntityId; order: Order; reason: RejectReason }
  // --- ai ---
  | { type: 'enemy_spotted'; spotterId: EntityId; unitId: EntityId; pos: Vec2 }
  /** Réplique courte affichée au-dessus d'une unité. */
  | {
      type: 'bark'; unitId: EntityId; pos: Vec2;
      kind: 'repere' | 'recharge' | 'couverture' | 'contourne' | 'renforts' | 'fuite' | 'panique' | 'police';
    }
  /** `world` fait venir la vague s'il en reste. */
  | { type: 'reinforcements_called'; unitId: EntityId; pos: Vec2 }
  /** `world` fait monter la jauge. */
  | { type: 'witness_reported'; unitId: EntityId; pos: Vec2 }
  | { type: 'gang_broken'; streetId: StreetId; pos: Vec2 }
  // --- world ---
  | { type: 'mission_started'; kind: MissionKind; streetId: StreetId }
  | { type: 'mission_stage'; stage: MissionStage }
  | { type: 'objective_updated'; objectiveId: ObjectiveId; progress: number; target: number; done: boolean }
  | { type: 'unit_spawned'; unitId: EntityId; faction: Faction; pos: Vec2 }
  /** Sorti par la zone de fuite, ou enfui. */
  | { type: 'unit_left'; unitId: EntityId; faction: Faction; pos: Vec2 }
  | { type: 'reinforcements_arrived'; faction: 'gang' | 'police'; count: number; pos: Vec2 }
  | { type: 'container_opened'; containerId: EntityId; unitId: EntityId; pos: Vec2; loot: LootDrop }
  | { type: 'prop_added'; propId: EntityId; asset: AssetId; pos: Vec2 }
  | { type: 'heat_changed'; heat: number; delta: number; cause: 'tir' | 'mort' | 'temoin' | 'baisse' | 'pot_de_vin' | 'mission' }
  | { type: 'police_level_changed'; from: number; to: number }
  /** `quiet` : retour de sortie sans histoire, pas de bilan. */
  | { type: 'mission_ended'; kind: MissionKind; streetId: StreetId; outcome: MissionOutcome; quiet: boolean }
  /** Ville : une action commence ou finit sans arrêter la sortie. Jamais émis pour une mission lancée de la planque. */
  | { type: 'action_started'; kind: ActionKind; streetId: StreetId }
  | { type: 'action_ended'; kind: ActionKind; streetId: StreetId; outcome: MissionOutcome }
  | { type: 'street_captured'; streetId: StreetId }
  | { type: 'street_defended'; streetId: StreetId }
  | { type: 'street_lost'; streetId: StreetId }
  | { type: 'street_attack_warning'; streetId: StreetId; at: number }
  | { type: 'bribe_paid'; amount: number; heat: number }
  // --- economy ---
  | { type: 'resources_changed'; delta: Resources; cause: 'recolte' | 'mission' | 'jalon' | 'achat' | 'salaires' | 'demontage' }
  | { type: 'man_recruited'; manId: EntityId; name: string }
  | { type: 'man_left'; manId: EntityId; name: string; cause: 'deloyal' | 'renvoye' | 'mort'; itemLost: Item | null }
  | { type: 'man_recovered'; manId: EntityId; name: string }
  | { type: 'skill_up'; manId: EntityId; skill: SkillId; level: number }
  | { type: 'loyalty_low'; manId: EntityId; name: string; loyalty: number }
  | { type: 'payday'; amount: number; paid: boolean }
  | { type: 'item_gained'; item: Item }
  | { type: 'item_equipped'; manId: EntityId; itemId: EntityId | null; slot: SlotId }
  | { type: 'item_dismantled'; itemId: EntityId; parts: number }
  | { type: 'bonus_rerolled'; itemId: EntityId; bonusIndex: number; before: ItemBonus; after: ItemBonus }
  | { type: 'room_upgraded'; roomId: RoomId; level: number }
  | { type: 'business_built'; businessId: BusinessId; streetId: StreetId }
  | { type: 'business_upgraded'; businessId: BusinessId; level: number }
  | { type: 'business_collected'; businessId: BusinessId; gained: Resources }
  | { type: 'recruits_refreshed' }
  | { type: 'milestone_reached'; milestoneId: MilestoneId }
  | { type: 'milestone_claimed'; milestoneId: MilestoneId; unlocks: UnlockId[] }
  // --- sim ---
  | { type: 'pause_changed'; paused: boolean }
  | { type: 'phase_changed'; from: Phase; to: Phase }
  | { type: 'command_rejected'; command: Command; reason: RejectReason };

export type GameEventType = GameEvent['type'];
export type EventOf<T extends GameEventType> = Extract<GameEvent, { type: T }>;

// ---------------------------------------------------------------------------
// Contexte passé à tous les modules de simulation
// ---------------------------------------------------------------------------

/** Générateur à graine branché sur `state.rng`. Implémenté dans `rng.ts`. */
export interface Rng {
  /** [0, 1[ */
  next(): number;
  /** Entier de min à max inclus. */
  int(min: number, max: number): number;
  /** Réel dans [min, max[. */
  range(min: number, max: number): number;
  chance(probability: number): boolean;
  pick<T>(list: readonly T[]): T;
  /** Tire une clé selon son poids. */
  weighted<K extends string>(weights: Readonly<Record<K, number>>): K;
  /** Copie mélangée. */
  shuffle<T>(list: readonly T[]): T[];
}

export interface SimContext {
  state: GameState;
  rng: Rng;
  map: MapDef;
  /** Durée du pas : `TICK_DT` dans les `step*`, 0 pendant l'application d'une commande. */
  dt: number;
  /** Événements depuis le début du pas, dans l'ordre. Lecture seule : passer par `emit`. */
  events: readonly GameEvent[];
  /** Événements du pas précédent. `ai` passe avant `combat` : elle y entend les tirs. */
  lastEvents: readonly GameEvent[];
  emit(event: GameEvent): void;
}

/** Estimation affichée au survol d'une cible. */
export interface HitEstimate {
  /** 0 à 1, valeur réellement utilisée par la simulation. */
  chance: number;
  distance: number;
  cover: CoverLevel;
  flanked: boolean;
  inRange: boolean;
  lineOfSight: boolean;
}
