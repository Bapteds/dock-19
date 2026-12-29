/**
 * Contrats de la V3. Seul `architecte` modifie ce fichier. Mêmes règles que `types.ts`, qui le réexporte :
 * toujours importer depuis `types.ts`. Qui écrit quoi : docs/ARCHITECTURE.md. Travail par agent : docs/V3-CONSIGNES.md.
 */
import type {
  AssetId, Cell, CellRect, CharacterModelId, Command, CoverLevel, EntityId, LootDrop, Man, Memo, Pose, QuarterTurn,
  RejectReason, ShopId, SquatState, StreetId, TenantRole, Unit, Vec2, VehicleId,
} from './types';

// ---------------------------------------------------------------------------
// Horloge : déduite de `time.now` par `clockOf` (`src/core/city/clock.ts`), jamais sauvegardée.
// ---------------------------------------------------------------------------

export interface Clock {
  /** Jour de jeu, à partir de 0. Change à minuit. */
  day: number;
  /** 0 à 24, avec décimales. */
  hour: number;
  night: boolean;
  /** Lumière du ciel, 0 en pleine nuit, 1 en plein jour. Passe en douceur à l'aube et au soir. */
  light: number;
}

// ---------------------------------------------------------------------------
// Personnage du joueur. Propriétaire : `src/core/player`.
// ---------------------------------------------------------------------------

/**
 * `Man.id` du personnage. Négatif : il ne prend aucun numéro à `newId`. Il n'est jamais dans `state.men` :
 * ni lit, ni salaire, ni loyauté. `manById(state, PLAYER_ID)` le rend, son `Unit` a donc `manId` = PLAYER_ID.
 */
export const PLAYER_ID: EntityId = -1;

/** Ce que le joueur demande avec ses touches et sa souris. Envoyé quand il change, jamais à chaque image. */
export interface PlayerIntent {
  /** Direction dans le monde, longueur 0 à 1. L'interface la tourne selon la caméra. */
  move: Vec2;
  /** Point du sol sous le curseur. null : il regarde où il marche. */
  aim: Vec2 | null;
  run: boolean;
  crouch: boolean;
  /** Arme levée (clic droit tenu) : il marche moins vite et tient les gens en respect. */
  aiming: boolean;
  /** Clic gauche tenu. */
  attack: boolean;
}

/** Ce qui s'achète chez un receleur ou dans une boutique. Effets dans `player.json`. */
export const SUPPLY_IDS = [
  'crochets', 'pied_de_biche', 'perceuse',
  'sac', 'grand_sac',
  'masque', 'tenue_ville', 'tenue_sombre', 'tenue_costume',
] as const;
export type SupplyId = (typeof SUPPLY_IDS)[number];
export const TOOL_IDS = ['crochets', 'pied_de_biche', 'perceuse'] as const satisfies readonly SupplyId[];
export type ToolId = (typeof TOOL_IDS)[number];
export const OUTFIT_IDS = ['tenue_ville', 'tenue_sombre', 'tenue_costume'] as const satisfies readonly SupplyId[];
export type OutfitId = (typeof OUTFIT_IDS)[number];

export const WEAPON_SLOTS = 4;
export type WeaponSlot = 0 | 1 | 2 | 3;

export type PlayerStatus =
  | { kind: 'libre' }
  /** Réveil à l'hôpital, dehors à `until`. */
  | { kind: 'hopital'; until: number }
  /** Pris par la police : il doit choisir, `choose_sentence`. */
  | { kind: 'arrete' }
  | { kind: 'prison'; until: number };

export interface PlayerState {
  /** Nom, modèle de base, compétences, blessure, `equipment`. `equipment.arme` vaut toujours `weapons[slot]`. */
  man: Man;
  status: PlayerStatus;
  /** Remis au repos en planque, au chargement et quand la fenêtre perd le clavier. */
  intent: PlayerIntent;
  /** m/s. Avec `Unit.pos`, tout ce qu'il faut à `movePlayer`. */
  velocity: Vec2;
  /** Touches 1 à 4 : ids dans `state.items`. null = mains nues. */
  weapons: [EntityId | null, EntityId | null, EntityId | null, EntityId | null];
  slot: WeaponSlot;
  /** Cartouches des armes rangées pendant cette sortie. Clé = id de l'objet. Vidé en planque. */
  magazines: Record<string, { ammo: number; reserve: number }>;
  /** Argent sale sur lui. Le reste est dans `finance.dirty`. */
  cash: number;
  /** Objets volés sur lui, `player.json` donne la capacité. */
  bag: Good[];
  /** Achetés une fois pour toutes. */
  supplies: SupplyId[];
  outfit: OutfitId;
  masked: boolean;
  /** Clés volées : ids de `map.homes`. */
  keys: string[];
  /** Corps porté (`Body.id`), sinon null. */
  bodyId: EntityId | null;
  memo: Memo;
}

/** Ce que la touche E propose, du plus proche au plus lointain. Donné par `player.interactionsOf(state)`. */
export interface Interaction {
  /** Stable d'un pas à l'autre, par exemple 'maison:a_maison_1:crochetage'. */
  id: string;
  /** Phrase courte à afficher telle quelle. */
  label: string;
  pos: Vec2;
  command: Command;
  /** Pourquoi c'est impossible maintenant : affiché grisé. */
  reason: RejectReason | null;
}

// ---------------------------------------------------------------------------
// Hommes qui suivent. Propriétaire : `src/core/ai`. Rangé dans `mission.sortie.squad`.
// ---------------------------------------------------------------------------

export const SQUAD_ORDER_IDS = ['suivre', 'tenir', 'attaquer', 'repli'] as const;
export type SquadOrderId = (typeof SQUAD_ORDER_IDS)[number];
export interface SquadOrder {
  id: SquadOrderId;
  /** tenir : point à garder. attaquer : zone, si pas de cible. */
  at: Vec2 | null;
  targetId: EntityId | null;
  givenAt: number;
}

// ---------------------------------------------------------------------------
// Missions à distance. Propriétaire : `src/core/combat/remote`.
// ---------------------------------------------------------------------------

export const REMOTE_KINDS = ['attaquer', 'defendre', 'racketter', 'cambrioler', 'escorter', 'surveiller'] as const;
export type RemoteKind = (typeof REMOTE_KINDS)[number];

/** attaquer, defendre, escorter (rue d'arrivée) : rue. racketter : commerce. cambrioler : maison. surveiller : rue ou maison. */
export type RemoteTarget =
  | { type: 'rue'; streetId: StreetId }
  | { type: 'commerce'; shopId: ShopId }
  | { type: 'maison'; homeId: string };

export interface RemotePlan {
  kind: RemoteKind;
  target: RemoteTarget;
  manIds: EntityId[];
  stance: 'prudent' | 'agressif';
}
/** Pure et sans tirage : même plan, même état, même prévision. */
export interface Forecast {
  /** 0 à 1. C'est exactement la chance utilisée ensuite. */
  chance: number;
  /** Aller, action et retour, en secondes. */
  duration: number;
  /** Argent sale attendu, avant la part des hommes. */
  money: [number, number];
  influence: number;
  /** Chance que quelqu'un soit gravement blessé, puis tué, 0 à 1. */
  injury: number;
  death: number;
  heat: number;
}
export interface RemoteMission extends RemotePlan {
  id: EntityId;
  /**
   * trajet -> action -> retour -> fini (retirée au pas suivant). `rappel` : ils rentrent sans finir.
   * Simplifiée tant que `live` est faux.
   */
  phase: 'trajet' | 'action' | 'retour' | 'rappel';
  startedAt: number;
  phaseStartedAt: number;
  phaseEndsAt: number;
  forecast: Forecast;
  /** Position du groupe, pour la carte et pour savoir si le joueur est là. */
  pos: Vec2;
  from: Vec2;
  /** Avancement de l'action, 0 à 1. */
  progress: number;
  /** Force adverse restante, 0 à 1 : combien d'ennemis placer au passage en temps réel. */
  opposition: number;
  /** Part de vie de chaque homme, dans l'ordre de `manIds`. 0 = à terre. */
  health: number[];
  /** Ça tourne mal : alerte jusqu'à `until`, après quoi l'issue est tirée. */
  alert: { at: number; until: number } | null;
  /** Vrai : le joueur est sur place, des `Unit` jouent la scène dans `state.mission`. */
  live: boolean;
  /** Ces unités, équipe et ennemis, tant que `live`. */
  unitIds: EntityId[];
  loot: LootDrop;
  goods: Good[];
  outcome: 'reussite' | 'echec' | 'rappel' | null;
  memo: Memo;
}
export interface RemoteState {
  missions: RemoteMission[];
  /** Dernières missions finies, pour l'écran d'équipe : les 10 dernières, plus les réussites assez récentes pour compter encore (`forecast.ts`). */
  history: { kind: RemoteKind; target: RemoteTarget; outcome: 'reussite' | 'echec' | 'rappel'; money: number; endedAt: number; lost: string[] }[];
}

// ---------------------------------------------------------------------------
// Maisons cambriolables et intérieurs. Propriétaire : `src/core/world` (dossier `home/`).
// ---------------------------------------------------------------------------

export const HOME_LEVELS = ['modeste', 'moyen', 'aise', 'luxe'] as const;
export type HomeLevel = (typeof HOME_LEVELS)[number];

/** Carte : statique. `id` = `BuildingPlacement.id`. */
export interface HomeDef {
  id: string;
  kind: 'logement' | 'commerce';
  level: HomeLevel;
  streetId: StreetId | null;
  /** Emprise moins un rang de murs : l'intérieur se joue à sa vraie place dans la grille. Appartement (`towerId`) : dans le repère du plan de l'immeuble. */
  interior: CellRect;
  /** Case du mur percée par la porte, et point d'où on l'ouvre. */
  door: Cell;
  doorOutside: Vec2;
  window: Cell;
  windowOutside: Vec2;
  /**
   * Appartement : son immeuble et son étage. `interior`, `door`, `window` et le plan sont alors dans le repère du plan ; `doorOutside` et
   * `windowOutside` restent de vraies places. Jamais dans `MapDef.homes` : `homeById` le trouve par son identifiant.
   */
  towerId?: string;
  floor?: number;
}

// --- Immeubles à étages. Voir `world/sheet.ts` ---

/** Carte : statique. `id` = `BuildingPlacement.id`. */
export interface TowerDef {
  id: string;
  /** Étages au-dessus du hall. */
  floors: number;
  /** Portes par palier, 1 à 4, et celles qui s'ouvrent (`abcd`). Les autres restent fermées. */
  flats: number;
  open: string;
  level: HomeLevel;
  /** Emprise de la nappe, murs compris, dans le repère du plan : droit, en cases entières. `ontoMap` et `ontoPlan` (`world/sheet.ts`) passent de l'un à l'autre. */
  rect: CellRect;
  /** Vrai milieu et vrai biais de l'immeuble, en radians : la nappe tourne avec lui. */
  center: Vec2;
  angle: number;
  /** Côté de la porte de la rue : 0 = +Z, 1 = +X, 2 = -Z, 3 = -X. */
  side: QuarterTurn;
  /** Devant la porte, dans la rue. */
  door: Vec2;
  /** Voir `QuarterBuilding.tower`. Absents : comme avant, `open` ouvre la même porte à chaque étage, ni gardien ni échelle. */
  doors?: string[];
  guard?: boolean;
  grand?: boolean;
  /** Dans la cour, au pied de l'échelle et devant la porte de derrière. Absent : ni l'une ni l'autre. */
  yard?: Vec2;
  /** Un lieu de tous les jours (`MapDef.venues`), même `id`. `floors` y vaut 0, sauf à l'hôtel : ni ascenseur, ni palier, ni boîtes aux lettres au rez-de-chaussée. */
  venue?: boolean;
  /** Une maison à cambrioler d'un quartier neuf (`homes.json`, `houses`) : `floors` vaut 0, une seule pièce d'habitation, `<bâtiment>/0/maison`. Pas un lieu, pas d'ascenseur ni de palier. */
  house?: true;
}

// --- Lieux de tous les jours : centre commercial, supermarché, hôtel... Voir docs/grande-carte/ETAT-LIEUX.md ---

export const VENUE_KINDS = [
  'galerie', 'supermarche', 'restaurant', 'boite', 'sport', 'hotel', 'station', 'banque', 'hopital',
  'salon_auto', 'vendeur_auto', 'casse', 'port',
] as const;
export type VenueKind = (typeof VENUE_KINDS)[number];
/**
 * Ce qu'on fait à un comptoir. manger, danser : calme le stress. entrainer : un peu de corps à corps, une fois par jour. laver : retire les taches.
 * soigner : rend la vie. chambre : loue une chambre. acheter : `buy_supply`. voiture : `buy_car`. blanchir : `set_laundering`, `sourceId` = le lieu.
 * epave : `sell_wreck`. telephone : `phone_buy`, un jetable. Les cinq derniers ouvrent un panneau, les autres passent par `use_venue`.
 */
export const VENUE_USES = ['manger', 'danser', 'entrainer', 'laver', 'soigner', 'chambre', 'acheter', 'voiture', 'blanchir', 'epave', 'telephone'] as const;
export type VenueUse = (typeof VENUE_USES)[number];
/** Où l'on s'en sert. `pos` : vraie place, avec son `level` dedans. `clerk` : la place de l'employé, null pour un appareil. Sans employé présent, fermé. */
export interface VenueCounter {
  /** Identifiant figé, unique dans le lieu : `caisse`, `bar`, `guichet`. */
  id: string;
  use: VenueUse;
  pos: Vec2;
  clerk: { pos: Vec2; heading: number } | null;
  /** On s'y sert sans descendre de voiture. */
  fromCar?: boolean;
}
/** Une part du lieu qui se vole comme une boutique : `home.id` = `<lieu>/0/<boutique>`, `kind` `commerce`. */
export interface VenueShop {
  /** Dernier morceau de l'identifiant : `vetements`, `bijoux`, `salle`. */
  id: string;
  name: string;
  home: HomeDef;
  /** Rideau baissé hors des heures : pleines, sauf forcées. Vide : seule la porte du lieu ferme. */
  shutter: Cell[];
}
/** Carte : statique, `map.venues`. `id` = `BuildingPlacement.id`. Nombres et horaires : `src/data/lieux.json`. */
export interface VenueDef {
  id: string;
  kind: VenueKind;
  name: string;
  /** Heure d'ouverture et de fermeture ; la fermeture peut être le lendemain. `[0, 24]` : toujours. */
  hours: [open: number, close: number];
  /** Faux : on n'y entre pas, on s'en sert de l'extérieur. */
  indoor: boolean;
  /** Comptoirs du dehors. Ceux du dedans sont dans `SheetLayout.venue`. */
  outside: VenueCounter[];
  /** Employés, clients au plus fort et vigiles, vus en même temps. Ensemble : 30 au plus. */
  staff: number;
  clients: number;
  guards: number;
  dealerId?: DealerId;
}
/** Ce que rend un passage à un comptoir. Un effet absent garde la valeur du code. */
export interface VenueGain {
  /** Points de stress en moins, sur 100. */
  calm?: number;
  /** Expérience de corps à corps, pour `entrainer`. */
  xp?: number;
  /** Part de la vie maximale rendue, 0 à 1, pour `soigner`. Absent : tout ce qui se soigne. */
  health?: number;
  /** Points de faim en moins, sur 100. Sans effet tant que la faim n'existe pas dans `PlayerState`. */
  food?: number;
}
/** Une ligne de `src/data/lieux.json`, clé = `QuarterBuilding.id`. Le plan du dedans n'y est pas : `world/venue`. */
export interface VenueData {
  kind: VenueKind; name: string; hours: [open: number, close: number]; indoor: boolean;
  /** Serrure, alarme et butin, la nuit. */
  level: HomeLevel;
  staff: number; clients: number; guards: number;
  dealerId?: DealerId;
  /** Dedans, en cases du modèle, depuis le coin arrière gauche de la façade. Absent : l'emprise moins un rang de murs. */
  inside?: [x: number, z: number, w: number, d: number];
  /** `calm` et `food` : comme `VenueGain`, plat par plat. Pour `manger`, c'est la carte qui compte, pas `gains`. */
  menu?: { name: string; price: number; calm: number; food?: number }[];
  /** Prix d'un passage au comptoir, et délai avant le suivant, en heures de jeu. */
  prices?: Partial<Record<VenueUse, number>>;
  waits?: Partial<Record<VenueUse, number>>;
  /** Effets par usage : `danser`, `entrainer`, `laver`, `soigner`, `chambre`. */
  gains?: Partial<Record<VenueUse, VenueGain>>;
  /** Limite sûre du comptoir `blanchir` : argent sale par jour. Absent : ce lieu ne blanchit pas. */
  launder?: number;
  /** Ce que vend chaque comptoir : clé = `VenueCounter.id`. Absent : rien à vendre. */
  shelves?: Record<string, readonly SupplyId[]>;
  /** Boutiques, dans l'ordre du plan. Une seule, `salle`, s'il n'y en a pas d'autre. */
  shops?: Record<string, string>;
}
/** Plan du dedans, en plus des pièces, murs et meubles de `SheetLayout`. Pur, jamais sauvegardé. */
export interface VenueLayout {
  counters: VenueCounter[];
  shops: VenueShop[];
  /** Places libres et reliées. voiture : une voiture exposée. */
  spots: { pos: Vec2; heading: number; use: 'client' | 'assis' | 'danse' | 'vigile' | 'ronde' | 'voiture' }[];
}
/** Ce qui distingue un lieu de son état neuf. Aucune entrée tant que rien n'a changé. Instants en `time.now`. */
export interface VenueState {
  /** On ne le sert plus : braquage ou bagarre, s'il a été reconnu. */
  bannedUntil?: number;
  /** Prochain usage possible, par usage. */
  nextAt?: Partial<Record<VenueUse, number>>;
  /** Chambre louée : `homeId` en est la clé (`PlayerState.keys`) jusqu'à `until`. */
  room?: { homeId: string; until: number };
}

export const DEALER_IDS = ['auto_lilas', 'salon'] as const;
/** L'ancien vendeur garde `estate.forSale` et n'a pas d'identifiant. */
export type DealerId = (typeof DEALER_IDS)[number];
/** Ceux qui ont un stock à eux. La casse suit `ESTATE.scrapyard` : ni essai, ni voiture exposée. */
export type SellerId = DealerId | 'casse';
export interface CarOffer {
  model: VehicleId; tint: number; price: number;
  /** Part de la vie du véhicule, 0 à 1. Absent : neuve. */
  wear?: number;
  /** Sa place chez le vendeur : les autres ne bougent pas quand une voiture part. Absent : son rang dans la liste. */
  place?: number;
}
export interface DealerState {
  forSale: CarOffer[];
  changesAt: number;
  /** Une voiture exposée a été volée : pas d'autre avant cet instant. */
  theftAt?: number;
}
/** Essai d'une voiture, le vendeur à côté. */
export interface TestDrive {
  dealerId: DealerId;
  index: number;
  vehicleId: EntityId;
  /** Le vendeur, passager. */
  sellerId: EntityId;
  until: number;
  /** Où la rendre. */
  back: Vec2;
}

/** `cour` : porte de derrière du hall. `echelle` : on en descend seulement, d'un étage jusqu'à la cour. */
export const FLOOR_WAYS = ['porte', 'ascenseur', 'escalier', 'cour', 'echelle'] as const;
export type FloorWay = (typeof FLOOR_WAYS)[number];
/** Ce qui distingue un immeuble de son état neuf. Aucune entrée tant que rien n'a changé. Instants en `time.now`. */
export interface TowerState {
  /** Porte de la rue ouverte jusque-là, la nuit : crochetée, ou un habitant vient de passer. */
  openUntil?: number;
  /** Porte forcée : ouverte à tous jusqu'à la réparation. */
  brokenUntil?: number;
  /** Il s'est tenu devant les boîtes aux lettres : les noms et le nombre d'habitants sont connus pour toujours. */
  namesRead?: true;
  /** Le gardien l'a refoulé ou a appelé : il ne le laisse plus passer avant cet instant. */
  guardUntil?: number;
}
/** Porte de l'immeuble, la nuit : crochetage ou effraction en cours. Mêmes règles que `ActiveHome.lock` et `task`. */
export interface TowerEntry {
  towerId: string;
  way: 'force' | 'crochetage';
  unitId: EntityId;
  lock: LockTest | null;
  /** 0 à 1, pour `force`. */
  progress: number;
  duration: number;
}
/**
 * Quelqu'un entre deux étages, ou arrivé à un étage qui n'est pas ouvert. Il n'est PLUS dans `mission.units` : ni vu, ni touché, ni calculé.
 * `stepSheet` l'y remet quand `arrivesAt` est passé et que `to` est l'étage ouvert, ou la rue.
 */
export interface FloorTrip {
  unit: Unit;
  towerId: string;
  /** null = la rue. */
  from: number | null;
  to: number | null;
  by: FloorWay;
  arrivesAt: number;
  why: 'poursuite' | 'appel' | 'equipe' | 'habitant';
}
/** Objet posé par le joueur dans un logement. Rien ne les pose encore : la nappe et le rendu savent les lire. */
export interface AddedObject { id: EntityId; asset: AssetId; rect: CellRect; rot: QuarterTurn; cover: CoverLevel }
/** L'étage ouvert, le seul. Tous ceux qui y sont portent `pos.level = INSIDE + floor`. */
export interface FloorSheet {
  towerId: string;
  /** 0 = le hall. */
  floor: number;
  /** Augmenté dès que ses cases changent : porte ouverte, objet posé. */
  revision: number;
}
/**
 * Plan d'un étage : pur, jamais sauvegardé. Les logements y gardent aussi leur propre plan, `layoutOf(flat.home)`.
 * Cases et rectangles dans le repère du plan ; `lift.at`, `stairs.at`, `exit.at` et `doorOutside` sont de vraies places sur la carte.
 */
export interface SheetLayout {
  towerId: string;
  floor: number;
  rect: CellRect;
  interior: CellRect;
  rooms: InteriorLayout['rooms'];
  walls: Cell[];
  doors: InteriorLayout['doors'];
  furniture: Furniture[];
  /** Cabine et escalier : leur emprise pleine, et où l'on se tient devant. */
  lift: { rect: CellRect; at: Vec2 };
  stairs: { rect: CellRect; at: Vec2 };
  /** Porte de la rue, au rez-de-chaussée seulement. */
  exit: { cell: Cell; at: Vec2 } | null;
  /** `id` = `<immeuble>/<étage>/<porte>`. `home` : une maison comme les autres pour `layoutOf`. */
  flats: { id: string; home: HomeDef; open: boolean }[];
  /** Logements qui restent fermés : pleins, sans plan ni meubles. `out` : de la porte vers le palier. `id` : pour les voisins qui entendent. */
  shut: { id?: string; rect: CellRect; door: Cell; out: Vec2 }[];
  /** Aux étages : fenêtre de l'échelle, au bout du palier de secours. `at` = où l'on se tient pour la prendre. */
  ladder?: { cell: Cell; at: Vec2 };
  /** Au hall : porte de la cour, au même endroit que l'échelle des étages. */
  back?: { cell: Cell; at: Vec2 };
  /** Au hall. `boxes` : devant les boîtes aux lettres. `guard` : place du gardien, derrière son comptoir, et vers où il regarde. */
  hall?: { boxes: Vec2; guard: { pos: Vec2; heading: number } | null };
  /** Rez-de-chaussée d'un lieu (`TowerDef.venue`), à la place de `hall`. `lift` et `stairs` ont alors une emprise vide, sauf à l'hôtel. */
  venue?: VenueLayout;
}

export const MODULE_IDS = [
  'entree', 'salon', 'cuisine', 'chambre', 'chambre_double', 'salle_de_bain', 'bureau', 'buanderie', 'dressing',
  'salle_a_manger', 'bibliotheque', 'galerie', 'boutique', 'reserve',
] as const;
export type ModuleId = (typeof MODULE_IDS)[number];

/** Meuble posé. `index` = place dans `InteriorLayout.furniture`, c'est son identifiant dans les commandes. */
export interface Furniture {
  index: number;
  asset: AssetId;
  rect: CellRect;
  rot: QuarterTurn;
  cover: CoverLevel;
  /** Table de butin de `homes.json`, null si on ne le fouille pas. */
  loot: FurnitureLoot | null;
}
export const FURNITURE_LOOT_IDS = ['rangement', 'vetements', 'electronique', 'bureau', 'cuisine', 'vitrine', 'caisse', 'coffre'] as const;
export type FurnitureLoot = (typeof FURNITURE_LOOT_IDS)[number];

/**
 * Plan complet, en cases de la carte. Rendu par `interiorOf(homeId)` : pur, tiré d'une graine liée au bâtiment,
 * jamais sauvegardé. La grille, les chemins, la vue et le rendu lisent tous ce même objet.
 */
export interface InteriorLayout {
  homeId: string;
  level: HomeLevel;
  rooms: { module: ModuleId; rect: CellRect }[];
  /** Cloisons d'une case, portes exclues. */
  walls: Cell[];
  /** Portes intérieures, toujours ouvertes. `axis` : sens du mur percé. */
  doors: { cell: Cell; axis: 'x' | 'z' }[];
  furniture: Furniture[];
  /** Où un habitant dort, travaille ou s'assied. Au moins un. */
  spots: { pos: Vec2; heading: number; use: 'lit' | 'fauteuil' | 'travail' }[];
}

/** Ce que l'observation révèle, dans l'ordre. */
export const HOME_FACTS = ['habitants', 'horaires', 'alarme', 'butin'] as const;
export type HomeFact = (typeof HOME_FACTS)[number];

export interface HomeState {
  /** Observation, 0 à 1 : un fait de plus à chaque quart. */
  scouted: number;
  /** Rien à voler avant cet instant (`time.now`). */
  restUntil: number;
  robberies: number;
  /** Protection gagnée après chaque vol : serrure, alarme, garde. 0 à 3. */
  protection: number;
  /** V4. Absents d'une maison en ordre. Porte ou fenêtre par où l'on est passé, depuis cet instant. */
  porte?: 'ouverte' | 'forcee';
  porteA?: number;
  /** V4. Vol pas encore découvert, depuis cet instant : la serrure est la même et la clé volée marche. */
  volA?: number;
}

export const ENTRY_WAYS = ['force', 'crochetage', 'fenetre', 'cle'] as const;
export type EntryWay = (typeof ENTRY_WAYS)[number];

/** Épreuve d'adresse abstraite : une aiguille va et vient, il faut appuyer dans la zone. Voir `needleAt`. */
export interface LockTest {
  startedAt: number;
  /** Allers-retours par seconde. */
  speed: number;
  /** Centre et largeur de la zone bonne, 0 à 1. */
  center: number;
  width: number;
  /** Réussites demandées, obtenues, et erreurs permises. */
  needed: number;
  hits: number;
  misses: number;
  maxMisses: number;
}
export interface FurnitureSearch {
  index: number;
  /** 0 à 1, gardé si on s'interrompt. */
  progress: number;
  opened: boolean;
  /** Tirés à l'ouverture. Ce qui ne tient pas dans le sac reste ici. */
  goods: Good[];
}
/** Le seul intérieur chargé. Créé à l'approche de l'entrée, effacé quand toute l'équipe est ressortie. */
export interface ActiveHome {
  homeId: string;
  /** null tant que la porte résiste : la grille reste fermée. */
  enteredBy: EntryWay | null;
  /** Augmenté dès que la grille de l'intérieur change : porte percée, fermeture. */
  revision: number;
  lock: LockTest | null;
  /** Entrée ou fouille en cours, tenue par une unité. */
  task: { kind: 'entree' | 'fouille'; index: number; unitId: EntityId; progress: number; duration: number } | null;
  searches: FurnitureSearch[];
  /** Le butin en argent et matériaux pris ici, pour le règlement. */
  taken: number;
  alarm: 'absente' | 'armee' | 'coupee' | 'sonne';
  /** Compte à rebours visible : arrivée de la police (`time.now`). */
  policeAt: number | null;
  /** Radio allumée : couvre une part du bruit. */
  radio: boolean;
  memo: Memo;
}
export interface HomesState {
  /** Clé = `HomeDef.id`. Toutes les maisons de la carte y sont. Un appartement n'y est que s'il diffère du neuf : lire par `homeState`. */
  list: Record<string, HomeState>;
  active: ActiveHome | null;
  /** Maison observée en ce moment, null sinon. */
  scoutingId: string | null;
  /** Étage d'immeuble ouvert. Absent dehors, et dans les parties d'avant. */
  sheet?: FloorSheet;
  /** Objets posés par le joueur, par logement. Absent tant qu'il n'y en a pas. */
  added?: Record<string, AddedObject[]>;
  /** Clé = `TowerDef.id`. Seulement les immeubles qui ont changé. */
  towers?: Record<string, TowerState>;
  /** Porte d'immeuble en train de céder. Absent le reste du temps. */
  hall?: TowerEntry;
  /** Ceux qui changent d'étage. Absent quand il n'y a personne ; vidé à la fin de la sortie. */
  trips?: FloorTrip[];
  /** Clé = `VenueDef.id`. Seulement les lieux qui ont changé. */
  venues?: Record<string, VenueState>;
}

// --- Objets volés ----------------------------------------------------------------

export const GOOD_IDS = [
  'montre', 'bijoux', 'argenterie', 'telephone', 'ordinateur', 'console', 'television', 'manteau',
  'bouteille', 'papiers', 'antiquite', 'tableau', 'oeuvre_rare',
  // Vague 6. Cadeaux : achetés à un comptoir de lieu ou volés, offerts par `give`.
  'fleurs', 'parfum', 'bijou',
] as const;
export type GoodId = (typeof GOOD_IDS)[number];
export type GoodFamily = 'bijoux' | 'electronique' | 'maison' | 'art';
export interface Good {
  id: EntityId;
  kind: GoodId;
  /** Prix de référence, tiré à la fouille. Le receleur applique le sien. */
  value: number;
  takenAt: number;
  /** Acheté, pas volé : personne ne le reconnaît, et ce n'est pas du butin. */
  bought?: true;
}

// ---------------------------------------------------------------------------
// Habitants, victimes et témoins. Propriétaire : `src/core/npc`.
// ---------------------------------------------------------------------------

export const TEMPER_IDS = ['peureux', 'cooperatif', 'courageux', 'bagarreur', 'malin'] as const;
export type TemperId = (typeof TEMPER_IDS)[number];
export const JOB_IDS = ['bureau', 'boutique', 'nuit', 'retraite', 'sans'] as const;
export type JobId = (typeof JOB_IDS)[number];

/** Pur, tiré de la graine du bâtiment par `residentsOf(homeId)`. Jamais sauvegardé. Toujours des adultes. */
export interface Resident {
  /** `${homeId}:${rang}` */
  id: string;
  homeId: string;
  name: string;
  model: CharacterModelId;
  temper: TemperId;
  job: JobId;
}

/** calme -> mefiant (va vérifier) -> alerte (réagit). Les trois états visibles du document. */
export type MindMode = 'calme' | 'mefiant' | 'alerte';
export type Reaction = 'se_cacher' | 'fuir' | 'appeler' | 'obeir' | 'se_battre' | 'faire_semblant';
/** Pourquoi il réagit : l'interface en fait une phrase. */
export type NoticeCause = 'bruit' | 'vue' | 'arme' | 'porte_ouverte' | 'corps' | 'lumiere' | 'souvenir';
/**
 * Clés de `barks` dans `npc.json`. `renonce` et `sommation` ne sont pas des causes d'alerte : elles ne passent que par
 * l'événement `mind_changed`, jamais par `Mind.cause`.
 */
export type BarkId = NoticeCause | 'renonce' | 'sommation';

/**
 * Tête d'une unité civile conduite par `npc` : habitant, passant visé, commerçant braqué. Tant qu'elle existe, `ai`
 * laisse cette unité tranquille. Clé de `npc.minds` : l'id de l'unité.
 */
export interface Mind {
  unitId: EntityId;
  residentId: string | null;
  temper: TemperId;
  mode: MindMode;
  /** 0 à 100 : passe méfiant puis alerté aux seuils de `npc.json`. */
  suspicion: number;
  reaction: Reaction | null;
  cause: NoticeCause | null;
  /** Où il va vérifier. */
  look: Vec2 | null;
  asleep: boolean;
  /** Appel en cours : fini à `endsAt`, coupé si on l'en empêche avant. */
  call: { startedAt: number; endsAt: number } | null;
  /** Ce que l'équipe exige de lui, et jusqu'où il a obéi, 0 à 1. */
  demand: { what: DemandId; progress: number } | null;
  nextThinkTick: number;
  memo: Memo;
}
export const DEMAND_IDS = ['argent', 'coffre', 'silence', 'partir'] as const;
export type DemandId = (typeof DEMAND_IDS)[number];

/** Signalement donné par un témoin. La police reconnaît le joueur selon ce qui correspond encore. */
export interface Description {
  id: EntityId;
  at: number;
  streetId: StreetId | null;
  /** Il a vu le visage : ne compte plus si le joueur était masqué. */
  face: boolean;
  outfit: OutfitId | null;
  vehicle: { model: VehicleId; tint: number; plate: string | null } | null;
  /** 1 au début, baisse avec le temps, retiré à 0. */
  strength: number;
}
/** Une victime reconnaît le joueur et s'équipe mieux. 40 au plus, les plus anciens oubliés d'abord. */
export interface Grudge {
  residentId: string;
  at: number;
  kind: 'vol' | 'menace' | 'violence';
  sawFace: boolean;
}
/** Corps d'un mort, gardé jusqu'à sa découverte. */
export interface Body {
  id: EntityId;
  /** Son unité tant qu'elle existe dans `mission.units`. */
  unitId: EntityId | null;
  name: string;
  model: CharacterModelId;
  pos: Vec2;
  /** Maison où il est, sinon null. */
  homeId: string | null;
  /** Dans ce coffre : `Vehicle.id` ou `StoredVehicle.id`. */
  vehicleId: EntityId | null;
  byPlayer: boolean;
  /** Tué par la police, le gang ou un civil : rien n'est reproché au personnage. Absent : non, ou coupable inconnu. */
  byOther?: true;
  diedAt: number;
}
export interface NpcState {
  minds: Record<string, Mind>;
  /** Voisins qui ont entendu, 0 à 1, par logement : à 1 il appelle. Seulement l'étage ouvert et celui du dessous ; effacé en quittant l'immeuble. */
  neighbours?: Record<string, number>;
  descriptions: Description[];
  grudges: Grudge[];
  bodies: Body[];
  memo: Memo;
}

// ---------------------------------------------------------------------------
// Argent sale et propre. Propriétaire : `src/core/economy`.
// `state.resources.money` = argent propre, en banque. `state.finance.dirty` = argent sale à la planque.
// ---------------------------------------------------------------------------

/** libre : l'argent sale d'abord, le propre complète. propre : le propre seulement. */
export type Purse = 'libre' | 'propre';

export type FenceId = string;
export interface FenceState {
  /** Ce qu'il cherche en ce moment : il paie mieux cette famille. */
  taste: GoodFamily;
  /** Part de la valeur payée aujourd'hui. */
  rate: number;
  /** Achats du jour : au-delà du plafond, il ne prend plus rien jusqu'au lendemain. */
  bought: number;
  changesAt: number;
}
/** Source de blanchiment : `BusinessId` ou `PropertyDef.id`. */
export interface LaunderState {
  /** Réglage du joueur : argent sale par jour. Au-dessus de la capacité, le soupçon monte. */
  daily: number;
  /** Déjà passé aujourd'hui. */
  done: number;
}
export interface FinanceState {
  dirty: number;
  /** Objets volés déposés à la planque. */
  goods: Good[];
  /** Clé = `BusinessId`, `PropertyDef.id` ou `VenueDef.id`. Une source absente ne blanchit rien. */
  launder: Record<string, LaunderState>;
  /** Jour de `clockOf` déjà compté : les totaux du jour repartent quand il change. */
  day: number;
  /** 0 à 100. */
  suspicion: number;
  /** controle : prévenu, amende possible. gel : `targetId` ne rapporte plus. saisie : `targetId` perdu à `until`. */
  stage: 'calme' | 'controle' | 'gel' | 'saisie';
  /** Fin de l'étape en cours, 0 si calme. */
  until: number;
  /** Bien ou business visé. */
  targetId: string | null;
  /** L'avocat fait baisser le soupçon jusqu'à cet instant. */
  lawyerUntil: number;
  fences: Record<FenceId, FenceState>;
}

// ---------------------------------------------------------------------------
// Immobilier et voitures. Propriétaire : `src/core/property`.
// ---------------------------------------------------------------------------

export const PROPERTY_KINDS = ['studio', 'appartement', 'maison', 'local', 'entrepot', 'villa'] as const;
export type PropertyKind = (typeof PROPERTY_KINDS)[number];
export const PROPERTY_USES = ['planque', 'atelier', 'garage', 'logement', 'location'] as const;
export type PropertyUse = (typeof PROPERTY_USES)[number];

/** Carte : statique. Un studio ou un appartement partage son immeuble avec d'autres habitants. */
export interface PropertyDef {
  /** 'bien_01' à 'bien_20'. */
  id: string;
  kind: PropertyKind;
  buildingId: string;
  /** Appartement d'un immeuble à étages, `<immeuble>/<étage>/<porte>` : on entre vraiment chez soi. */
  homeId?: string;
  streetId: StreetId | null;
  name: string;
  door: Vec2;
  /** Panneau « à vendre ». */
  sign: Pose;
  /** Devant la porte : y être, c'est être rentré, si le bien sert de planque. Comprend de quoi arrêter une voiture. */
  homeZone: CellRect;
  vehicleSpawn: Pose;
  /** Où dorment ses voitures quand il sert de garage, autant que `cars` dans `estate.json`. Vide pour un studio ou un appartement. */
  garageSlots: Pose[];
}
/** Les trois derniers (V4) ne se présentent qu'une fois `V4_OPEN` vrai. */
export const TENANT_KINDS = ['tranquille', 'exigeant', 'curieux', 'fauche', 'bavard', 'debrouillard'] as const;
export type TenantKind = (typeof TENANT_KINDS)[number];
export interface Tenant {
  kind: TenantKind;
  name: string;
  since: number;
  /** 0 à 100. Sous le seuil, il part. */
  mood: number;
  /** Plainte à régler avant cet instant, null sinon. */
  complaintUntil: number | null;
  /** curieux : ce qu'il a remarqué, 0 à 100. À 100 il parle : le soupçon monte. */
  noticed: number;
  /** V4. Loyers en retard, en argent. */
  owed: number;
  /** V4. Ce qu'il est devenu pour le joueur, null au début. */
  role: TenantRole | null;
}
export interface PropertyState {
  tenure: 'aucune' | 'achete' | 'squat';
  use: PropertyUse | null;
  /** Rénovations faites, 0 à 3. */
  level: number;
  since: number;
  paid: number;
  tenant: Tenant | null;
  /** Prochain candidat à la location, null tant qu'il n'y en a pas. */
  candidate: Tenant | null;
  nextRentAt: number;
  /** squat : risque d'expulsion, 0 à 100. À 100, dehors. */
  eviction: number;
  /** V4. Aménagement d'un squat, null hors squat. */
  squat: SquatState | null;
  /** V4. Loyer demandé, part du loyer normal. 1 au départ. */
  rentShare: number;
}
export interface EstateState {
  /** Clé = `PropertyDef.id`. Tous les biens de la carte y sont. */
  list: Record<string, PropertyState>;
  /** Voitures neuves en vente en ce moment, chez le concessionnaire. */
  forSale: { model: VehicleId; tint: number; price: number }[];
  saleChangesAt: number;
  /** V4. Une agence règle plaintes, candidats et retards contre une commission. */
  agency: { active: boolean; since: number };
  /** Les nouveaux vendeurs. Une entrée à la première visite. */
  dealers?: Partial<Record<SellerId, DealerState>>;
  testDrive?: TestDrive;
  /** Voitures achetées, par `Vehicle.id` : prix payé, et part en argent propre, dans la même monnaie. La revente ne dépasse pas `paid` et rend la même proportion. Effacé quand la voiture part. */
  papers?: Record<EntityId, { paid: number; clean: number }>;
}

/** Lieux de service : on y entre par la touche E. Position dans `map.services`. */
export type ServiceKind = 'receleur' | 'boutique' | 'concessionnaire' | 'avocat' | 'hopital';
export interface ServiceDef {
  id: string;
  kind: ServiceKind;
  buildingId: string;
  /** receleur : lequel. */
  fenceId: FenceId | null;
  streetId: StreetId | null;
  pos: Vec2;
  heading: number;
}

// ---------------------------------------------------------------------------
// Commandes de la V3, par module
// ---------------------------------------------------------------------------

export type PlayerCommand =
  /** À envoyer quand il change : touches tout de suite, visée au plus une fois par image. */
  | { type: 'player_intent'; intent: PlayerIntent }
  /** Planque : sortir en ville avec 0 à 3 hommes. `streetId` : la planque, un relais ouvert ou un bien « planque ».
   *  `propertyId` : bien possédé ou squatté dont on part, un de `property.hideoutsOf`. Absent : base choisie par `streetId`. */
  | { type: 'enter_city'; streetId: StreetId; followerIds: EntityId[]; vehicleId?: EntityId; propertyId?: string }
  | { type: 'player_weapon'; slot: WeaponSlot }
  | { type: 'player_reload' }
  /** Accessoire en main : molotov, fumigène ou soins sur soi. */
  | { type: 'player_accessory'; at: Vec2 }
  /** Planque : les quatre armes, dans l'ordre des touches. */
  | { type: 'set_loadout'; weapons: PlayerState['weapons'] }
  /** Tenue et masque. En ville, seulement si personne ne regarde. */
  | { type: 'wear'; outfit: OutfitId; masked: boolean }
  /** Laisser un objet volé sur place. */
  | { type: 'drop_good'; goodId: EntityId }
  | { type: 'carry_body'; bodyId: EntityId }
  | { type: 'drop_body' }
  /** Mettre le corps porté dans le coffre, ou l'en sortir. */
  | { type: 'trunk_body'; vehicleId: EntityId }
  | { type: 'surrender' }
  | { type: 'choose_sentence'; choice: 'avocat' | 'peine' };

export type SquadCommand =
  | { type: 'squad_order'; order: SquadOrderId; at: Vec2 | null; targetId: EntityId | null };

export type RemoteCommand =
  | { type: 'send_team'; plan: RemotePlan }
  | { type: 'recall_team'; missionId: EntityId };

export type HomeCommand =
  /** Observer : il faut rester en vue de la maison. null = arrêter. */
  | { type: 'scout_home'; homeId: string | null }
  /** `homeId` = une maison, un appartement, ou un `TowerDef.id` : la porte de l'immeuble, fermée la nuit (jamais par `fenetre`). */
  | { type: 'enter_home'; homeId: string; way: EntryWay }
  /** Entrer dans un immeuble, changer d'étage, ou sortir (`floor` null : la rue, ou la cour par `cour` et `echelle`). Il faut être devant le passage. */
  | { type: 'take_floor'; towerId: string; floor: number | null; by: FloorWay }
  /** Crochetage : appui du joueur. L'instant du pas décide. */
  | { type: 'lock_try' }
  | { type: 'search_furniture'; index: number }
  /** Du meuble ouvert vers le sac. */
  | { type: 'take_good'; index: number; goodId: EntityId }
  | { type: 'cut_alarm' }
  | { type: 'toggle_radio' }
  | { type: 'stop_task' };

/**
 * Lieux de tous les jours. Va dans `world/venue`, sauf les voitures : `property/showroom`.
 */
export type VenueCommand =
  /** À un comptoir. `item` : rang dans la carte du lieu (`lieux.json`), pour `manger`. */
  | { type: 'use_venue'; venueId: string; counterId: string; item?: number }
  /** Devant le vendeur. Une seconde fois : la rendre avant l'heure, sur place. */
  | { type: 'test_drive'; dealerId: DealerId; index: number }
  /** La nuit, dedans, à côté d'une voiture exposée : la sortir par la vitrine. */
  | { type: 'take_display_car'; dealerId: DealerId; index: number }
  /** À la casse, au volant ou à côté. */
  | { type: 'sell_wreck'; vehicleId: EntityId };

export type NpcCommand =
  /** En visant quelqu'un à portée de voix. Un passant léger est d'abord promu en `Unit`. */
  | { type: 'demand'; target: { unitId: EntityId } | { walkerId: EntityId }; what: DemandId }
  /** À mains nues et sans masque, à un habitant paisible. Une fois par jour et par personne. */
  | { type: 'greet'; target: { unitId: EntityId } | { walkerId: EntityId } }
  /** En main propre, à un ami : une fleur, un parfum, un bijou du sac. */
  | { type: 'give'; unitId: EntityId; goodId: EntityId };

export type FinanceCommand =
  /** Devant un receleur. */
  | { type: 'sell_goods'; fenceId: FenceId; goodIds: EntityId[] }
  /** Outils et sacs chez un receleur, masque et tenues en boutique. */
  /** `GoodId` : un cadeau, au comptoir de lieu qui le vend (`venueGifts`). */
  | { type: 'buy_supply'; supplyId: SupplyId | GoodId }
  /** `sourceId` : `BusinessId`, `PropertyDef.id` ou `VenueDef.id`. Un lieu se règle à son comptoir `blanchir`, et s'arrête (0) de partout. */
  | { type: 'set_laundering'; sourceId: string; daily: number }
  | { type: 'hire_lawyer' }
  /** Planque : argent sale entre la cachette et ses poches. Positif = il en prend. */
  | { type: 'move_cash'; amount: number };

export type PropertyCommand =
  | { type: 'buy_property'; propertyId: string }
  | { type: 'sell_property'; propertyId: string }
  | { type: 'squat_property'; propertyId: string }
  | { type: 'leave_squat'; propertyId: string }
  | { type: 'set_property_use'; propertyId: string; use: PropertyUse }
  | { type: 'renovate_property'; propertyId: string }
  | { type: 'accept_tenant'; propertyId: string }
  /** Payer ce que le locataire demande. */
  | { type: 'answer_tenant'; propertyId: string }
  | { type: 'evict_tenant'; propertyId: string }
  /** `index` dans `estate.forSale`. `place` : 'planque' ou l'id d'un bien « garage ». */
  | { type: 'buy_car'; index: number; place: string; /** Absent : l'ancien vendeur, `estate.forSale`. */ dealerId?: SellerId }
  | { type: 'repaint_car'; vehicleId: EntityId; tint: number }
  | { type: 'move_car'; vehicleId: EntityId; place: string };

/** Racket suivi, dans `world` : la somme demandée à chaque passage. */
export type ShakedownCommand = { type: 'collect_racket'; shopId: ShopId; amount: number };

export type V3Command =
  | PlayerCommand | SquadCommand | RemoteCommand | HomeCommand | VenueCommand | NpcCommand | FinanceCommand | PropertyCommand | ShakedownCommand;

/** Ajoutées à `RejectReason`. */
export type V3RejectReason =
  /** Hôpital, garde à vue ou prison ; à terre. */
  | 'personnage_indisponible'
  | 'sac_plein' | 'outil_manquant'
  /** Il a de quoi payer, mais pas dans la bonne bourse. */
  | 'argent_propre' | 'argent_sale'
  | 'trop_de_missions' | 'trop_de_monde'
  /** Maison vidée récemment ; receleur qui a assez acheté aujourd'hui. */
  | 'deja_fait'
  /** Quelqu'un regarde ; ce sont ses propres hommes qui sont trop près. */
  | 'en_vue' | 'equipe_trop_pres'
  | 'garage_plein' | 'bien_gele' | 'bien_occupe';

// ---------------------------------------------------------------------------
// Événements de la V3
// ---------------------------------------------------------------------------

export type V3Event =
  // --- player ---
  /** `npc`. `warm` : il le connaît et l'aime bien. */
  | { type: 'greeted'; unitId: EntityId; warm: boolean; pos: Vec2 }
  | { type: 'gift_given'; unitId: EntityId; good: GoodId; known: boolean; pos: Vec2 }
  | { type: 'player_out'; streetId: StreetId; followerIds: EntityId[] }
  /** `burglary` : expérience d'effraction gagnée pendant la sortie. `level` : nouveau niveau atteint, sinon null. */
  | { type: 'player_back'; cash: number; goods: number; burglary: number; level: number | null }
  | { type: 'weapon_drawn'; unitId: EntityId; slot: WeaponSlot; pos: Vec2 }
  | { type: 'outfit_changed'; outfit: OutfitId; masked: boolean }
  /** Fin de la défaite : hôpital ou arrestation. `lost` : argent sale perdu. */
  | { type: 'player_status'; status: PlayerStatus['kind']; until: number; lost: number }
  | { type: 'body_moved'; bodyId: EntityId; pos: Vec2; vehicleId: EntityId | null }
  // --- ai ---
  | { type: 'squad_ordered'; order: SquadOrderId; at: Vec2 | null }
  /** Un policier tient le joueur, à terre ou rendu : `player` fait la suite. */
  | { type: 'player_caught'; byId: EntityId; pos: Vec2 }
  // --- combat/remote ---
  | { type: 'team_sent'; missionId: EntityId; kind: RemoteKind; duration: number }
  | { type: 'team_alert'; missionId: EntityId; until: number; pos: Vec2 }
  /** Passage du calcul simplifié au temps réel, et retour. */
  | { type: 'team_live'; missionId: EntityId; live: boolean }
  | { type: 'team_done'; missionId: EntityId; kind: RemoteKind; outcome: 'reussite' | 'echec' | 'rappel'; money: number; lost: string[] }
  // --- world/home ---
  | { type: 'home_scouted'; homeId: string; fact: HomeFact }
  | { type: 'home_entered'; homeId: string; way: EntryWay; unitId: EntityId }
  | { type: 'home_left'; homeId: string; taken: number }
  | { type: 'lock_result'; hit: boolean; hits: number; needed: number; open: boolean }
  | { type: 'furniture_opened'; homeId: string; index: number; pos: Vec2; goods: Good[]; money: number }
  | { type: 'good_taken'; good: Good; pos: Vec2 }
  | { type: 'home_alarm'; homeId: string; pos: Vec2; policeAt: number }
  /** Tout bruit qui n'est pas un tir : cercle au sol pour le rendu, oreille pour `npc`. Rayon déjà réduit. */
  | { type: 'noise_made'; pos: Vec2; radius: number; unitId: EntityId | null; cause: 'pas' | 'porte' | 'fenetre' | 'fouille' | 'outil' | 'cri' | 'chute' | 'telephone' | 'ascenseur' | 'echelle' }
  /** Le personnage a changé d'étage (null = dehors). Rendu : fondu ; son : ambiance. */
  | { type: 'floor_changed'; towerId: string; from: number | null; to: number | null; by: FloorWay }
  /** Quelqu'un d'autre part ou arrive : témoin de l'ascenseur, pas dans l'escalier. `pos` = le passage à l'étage ouvert, null s'il n'y aboutit pas. */
  | { type: 'floor_trip'; towerId: string; unitId: EntityId; from: number | null; to: number | null; by: FloorWay; arrivesAt: number; done: boolean; pos: Vec2 | null }
  | { type: 'tower_door'; towerId: string; pos: Vec2; change: 'crochetee' | 'forcee' | 'suivie' | 'reparee' }
  /** `laisse` : il salue. `refuse` : cagoule ou arme, il barre le passage. `appelle` : la police. */
  | { type: 'guard_reacted'; towerId: string; unitId: EntityId; pos: Vec2; what: 'laisse' | 'refuse' | 'appelle' }
  /** `ferme_bientot` : les clients s'en vont, on est prié de sortir. */
  | { type: 'venue_changed'; venueId: string; change: 'ouvre' | 'ferme_bientot' | 'ferme' | 'banni' }
  /** Rideau d'une boutique, une annonce par boutique. Seulement si le joueur est dans le lieu. */
  | { type: 'shutter_moved'; venueId: string; shopId: string; change: 'leve' | 'baisse' | 'force'; pos: Vec2 }
  | { type: 'venue_used'; venueId: string; counterId: string; use: VenueUse; pos: Vec2; money: number }
  | { type: 'test_drive_changed'; dealerId: DealerId; vehicleId: EntityId; change: 'debut' | 'rendue' | 'volee'; until: number }
  | { type: 'display_car_taken'; dealerId: DealerId; vehicleId: EntityId; pos: Vec2 }
  | { type: 'wreck_sold'; vehicleId: EntityId; pos: Vec2; money: number }
  /** Un voisin, à travers le mur ou le plancher, ou devant une porte restée ouverte. `homeId` = le sien. `pos` = sa porte. */
  | { type: 'neighbour_heard'; towerId: string; homeId: string; pos: Vec2; cause: 'bruit' | 'porte'; calls: boolean }
  // --- npc ---
  /** `cause` : la réplique à dire. La vraie raison reste dans `Mind.cause`. */
  | { type: 'mind_changed'; unitId: EntityId; pos: Vec2; mode: MindMode; reaction: Reaction | null; cause: BarkId | null }
  | { type: 'call_started'; unitId: EntityId; pos: Vec2; duration: number }
  | { type: 'call_stopped'; unitId: EntityId; pos: Vec2; done: boolean }
  | { type: 'demand_met'; unitId: EntityId; pos: Vec2; what: DemandId; money: number }
  | { type: 'described'; description: Description }
  | { type: 'body_found'; bodyId: EntityId; pos: Vec2; byPlayer: boolean; byOther: boolean }
  // --- economy ---
  | { type: 'dirty_changed'; delta: number; cause: 'coup' | 'vente' | 'achat' | 'salaires' | 'blanchiment' | 'part' | 'perte' | 'saisie' | 'transfert' | 'contrat' }
  | { type: 'laundered'; sourceId: string; dirty: number; clean: number }
  | { type: 'suspicion_changed'; suspicion: number; stage: FinanceState['stage']; targetId: string | null }
  | { type: 'goods_sold'; fenceId: FenceId; count: number; money: number }
  // --- property ---
  | { type: 'property_changed'; propertyId: string; change: 'achat' | 'vente' | 'usage' | 'renovation' | 'squat' | 'expulsion' | 'saisie' }
  | { type: 'rent_paid'; propertyId: string; amount: number }
  | { type: 'tenant_event'; propertyId: string; what: 'arrive' | 'se_plaint' | 'part' | 'remarque' }
  | { type: 'car_bought'; vehicleId: EntityId; model: VehicleId; price: number }
  // --- world ---
  | { type: 'racket_paid'; shopId: ShopId; amount: number; wealth: number }
  | { type: 'racket_broken'; shopId: ShopId; cause: 'ruine' | 'police' | 'rival' };
