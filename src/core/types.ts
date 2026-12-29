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

import type {
  EstateState, FinanceState, HomeDef, HomeLevel, HomesState, NpcState, PlayerState, PropertyDef, RemoteState, ServiceDef, SquadOrder, TowerDef, VenueDef,
  HomeCommand, VenueCommand, NpcCommand, PlayerCommand, PropertyCommand, RemoteCommand, ShakedownCommand, SquadCommand,
  V3Command, V3Event, V3RejectReason, Good,
} from './types-v3';
import type {
  CivicDef, CivicId, ContractCommand, ContractsState, CrimeCommand, CrimeState, EntranceDef, JusticeCommand, JusticeState,
  LegacyState, NavCommand, NavState, NewsItem, PeopleState, TenancyCommand, V4Command, V4Event, V4RejectReason, WayDef, WayId,
} from './types-v4';
import type { PhoneCommand, PhoneEvent, PhoneRejectReason, PhoneState } from './types-phone';

export * from './types-v3';
export * from './types-v4';
export * from './types-phone';

// ---------------------------------------------------------------------------
// Constantes structurelles (pas de l'équilibrage)
// ---------------------------------------------------------------------------

export const TICK_RATE = 20;
/** Durée d'un pas de simulation, en secondes. */
export const TICK_DT = 1 / TICK_RATE;
/** À augmenter à chaque changement de forme de `GameState` ; `src/save` écrit la migration. */
export const SAVE_VERSION = 7;

// ---------------------------------------------------------------------------
// Identifiants de contenu. Les clés de `src/data/*.json` sont exactement celles-ci.
// ---------------------------------------------------------------------------

/** `effraction` (V3) part toujours de 1 et ne compte ni dans le salaire ni dans le prix d'une recrue. */
export const SKILL_IDS = ['tir', 'corps_a_corps', 'discretion', 'debrouille', 'effraction'] as const;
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
export const WEAPON_IDS = [
  'pistolet', 'fusil_pompe', 'pm', 'batte',
  'fusil_assaut', 'precision', 'revolver', 'couteau',
] as const;
export type WeaponId = (typeof WEAPON_IDS)[number];
/** Ce qu'une unité tient en main : `poings` = sans arme, n'existe jamais comme objet. */
export type HeldWeaponId = WeaponId | 'poings';

export const PROTECTION_IDS = ['gilet', 'gilet_lourd'] as const;
export type ProtectionId = (typeof PROTECTION_IDS)[number];

/**
 * trousse_soins : soigne mieux et plus vite. molotov, fumigene : objets de l'ordre « lancer ».
 * bouclier : arrête les balles venues de face, interdit les armes longues (`WeaponData.twoHanded`).
 */
export const ACCESSORY_IDS = ['trousse_soins', 'molotov', 'fumigene', 'bouclier'] as const;
export type AccessoryId = (typeof ACCESSORY_IDS)[number];

export type ItemBaseId = WeaponId | ProtectionId | AccessoryId;

export const SLOT_IDS = ['arme', 'protection', 'accessoire'] as const;
export type SlotId = (typeof SLOT_IDS)[number];

export const RARITY_IDS = ['commun', 'inhabituel', 'rare', 'epique', 'legendaire'] as const;
export type RarityId = (typeof RARITY_IDS)[number];

/**
 * Vocabulaire unique des modificateurs, partagé par traits, objets, bonus et pièces.
 * Les valeurs s'additionnent.
 * - Valeur absolue : les 5 compétences (niveaux), `pv` (points), `armure` (dégâts retirés par balle),
 *   `chargeur` (cartouches).
 * - Fraction, 0.1 = +10 % : tous les autres. S'applique par `valeur × (1 + mod)`,
 *   sauf `precision` qui s'ajoute directement à la probabilité de toucher.
 * - `recharge` et `cadence` positifs = plus rapide. `bruit` négatif = plus silencieux.
 */
export const STAT_MOD_IDS = [
  'tir', 'corps_a_corps', 'discretion', 'debrouille', 'effraction',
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

/**
 * Listes ouvertes : elles viennent des données (`src/data/*.json`, puis chaque `src/data/quartiers/<id>.json`), par `core/lists.ts`, qui les
 * vérifie au démarrage. Le compilateur ne voit donc plus une faute de frappe : le démarrage s'arrête en la nommant.
 */
export { DISTRICT_IDS, FENCE_IDS, GANG_IDS, ORIGIN, SHOP_IDS, SITE_IDS, STREET_IDS } from './lists';
export type DistrictId = string;

/** Un gang par quartier au départ ; la guerre des gangs peut faire changer une rue de mains. */
export type GangId = string;

/**
 * Une rue à prendre. Une rue ordinaire n'en est pas une : elle n'est qu'une voie nommée (`WayDef`). Pour parcourir celles de la carte : `map.streetIds`.
 * Quartier d'une rue : `map.streets[id].districtId`, ou `STREETS[id].district` sans la carte.
 */
export type StreetId = string;

/** Lieux des coups signature, en plus de l'épicerie (`map.heist`). */
export type SiteId = string;

/** Commerçants que l'on peut racketter. */
export type ShopId = string;

/** Chaque identifiant est aussi celui du modèle qui remplace `local_vide`. */
export const BUSINESS_IDS = ['garage', 'bar', 'preteur', 'entrepot_business', 'salle_jeux'] as const;
export type BusinessId = (typeof BUSINESS_IDS)[number];

export const ROOM_IDS = ['dortoir', 'atelier', 'infirmerie', 'armurerie', 'bureau'] as const;
export type RoomId = (typeof ROOM_IDS)[number];

export const MILESTONE_IDS = [
  'premier_coup', 'la_bande', 'premiere_rue', 'premier_business',
  'tenir_bon', 'sirenes', 'belle_piece', 'roi_de_la_banlieue',
  // V2
  'premier_volant', 'pied_a_terre', 'protection', 'fourgon_blinde', 'contrebande', 'maitre_du_port',
  'lumieres', 'vitrine_brisee', 'livreur', 'gros_calibre', 'maitre_du_centre', 'la_ville_est_a_nous',
  // V3. Cachés tant que `query.content` ne les montre pas.
  'premier_cambriolage', 'receleur', 'premier_blanchiment', 'premiere_equipe', 'en_douceur', 'premier_bien', 'premiere_voiture',
  'cambrioleur', 'proprietaire', 'chef_d_orchestre', 'main_de_velours', 'rentier', 'oeuvre_rare', 'premiere_villa', 'le_patron',
  // V4. Cachés tant que `V4_OPEN` est faux (`query.content`).
  'premier_contrat', 'sang_froid', 'dossier_classe', 'plan_de_la_ville', 'premier_squat', 'bon_voisin', 'relaxe', 'main_tendue',
  'sans_un_bruit', 'homme_de_parole', 'double_jeu', 'gestionnaire', 'grande_evasion', 'respecte', 'cinq_affaires',
  'dix_contrats', 'immeuble_entier', 'intouchable', 'depart', 'legende',
  // La grande ville. Cachés tant que `soon` est vrai dans `milestones.json` (`query.content`).
  'premier_quartier', 'trois_quartiers', 'six_quartiers', 'toute_la_ville', 'fin_des_ferrailleurs', 'fin_des_marquis', 'fin_du_cercle', 'le_doyen',
  'train_de_nuit', 'salle_des_coffres', 'adjuge', 'grand_proprietaire',
] as const;
export type MilestoneId = (typeof MILESTONE_IDS)[number];

/** Ce qu'un jalon ouvre. Ce qui est ouvert au départ est dans `economy.json`. */
export const UNLOCK_IDS = [
  'recrutement', 'atelier', 'infirmerie', 'prise_rue',
  'rue_acacias', 'rue_moulin', 'rue_gare',
  'garage', 'bar', 'pot_de_vin', 'relance_bonus',
  // V2
  'quai_brumes', 'rue_docks', 'rue_conteneurs', 'boulevard_lumiere', 'rue_casino', 'place_marche',
  'preteur', 'entrepot_business', 'salle_jeux', 'armurerie', 'bureau',
  'racket', 'livraison', 'entrepot_port', 'bijouterie', 'garage_planque',
  // V3
  'blanchiment', 'missions_equipe', 'immobilier', 'concessionnaire', 'avocat', 'galeriste', 'villas',
  // V4
  'contact_police', 'agence', 'tenor',
  // La grande ville : ses trois coups
  'train_fret', 'coffre_banque', 'vente_encheres',
] as const;
/** Une rue à prendre, une boutique, un receleur : ouverte quand son identifiant est là. Donc ouvert, comme leurs listes. */
export type UnlockId = string;

/** Compteurs cumulés, base des conditions de jalons et des statistiques affichées. */
export const STAT_IDS = [
  'braquages_reussis', 'rues_prises', 'rues_defendues', 'rues_tenues', 'rues_perdues',
  'hommes_recrutes', 'hommes_max', 'hommes_perdus', 'ennemis_a_terre', 'policiers_a_terre',
  'coffres_ouverts', 'objets_rares', 'objets_legendaires', 'business_construits',
  'police_niveau_max', 'fuites_police_2', 'argent_gagne', 'missions_perdues',
  // V2. `rues_port`, `rues_centre`, `quartiers_controles` se lisent dans l'état, comme `rues_tenues`.
  'voitures_volees', 'voitures_vendues', 'fourgons_braques', 'entrepots_pilles', 'bijouteries_braquees',
  'livraisons', 'rackets', 'evenements_saisis', 'chefs_battus', 'fuites_police_3', 'armes_v2',
  'rues_port', 'rues_centre', 'quartiers_controles',
  // V3
  'cambriolages', 'cambriolages_discrets', 'cambriolages_luxe', 'objets_voles', 'oeuvres_rares', 'ventes_receleur',
  'argent_sale_gagne', 'argent_blanchi', 'missions_equipe', 'passants_braques', 'meurtres', 'arrestations', 'hospitalisations',
  'biens_possedes', 'villas_possedees', 'loyers_percus', 'voitures_achetees',
  // V4. `lieux_decouverts`, `biens_loues` se lisent dans l'état.
  'contrats_remplis', 'contrats_discrets', 'contrats_trahis', 'affaires_suivies', 'affaires_classees', 'relaxes', 'evasions',
  'respect_prison_max', 'vengeances_reglees', 'squats_amenages', 'locataires_allies', 'biens_loues', 'lieux_decouverts',
  'commanditaires_allies', 'prestiges',
  // La grande ville. `quartiers_tenus` (les 9, alors que `quartiers_controles` ne compte que les 3 d'origine) et `rues_<gang>` se lisent dans l'état.
  'quartiers_tenus', 'rues_ferrailleurs', 'rues_marquis', 'rues_cercle', 'doyen_battu', 'trains_braques', 'banques_braquees', 'encheres_braquees',
] as const;
export type StatId = (typeof STAT_IDS)[number];

export const ENEMY_IDS = [
  'frappe', 'cogneur', 'mitrailleur', 'chef', // gang ; `chef` compte comme un boss pour le butin
  'agent', 'agent_pompe', // police 1 et 2
  'passant', 'epicier', // civils
  // V2
  'docker', 'docker_pompe', 'contremaitre', // Dockers ; `contremaitre` = chef du Port
  'soldat', 'tireur', 'garde_corps', 'capo', // La Famille ; `capo` = chef du Centre-ville
  'intervention', 'intervention_bouclier', // police 3
  'convoyeur', // fourgon blindé, faction police
  'commercant', 'vendeur', 'indic', 'recrue', // civils des actions et des événements
  // V3
  'habitant', // civil conduit par `npc`
  // V4. Civils : secours, justice, prison. `garde_prive`, `tueur` : hostiles, faction gang sans gang.
  'secouriste', 'pompier', 'technicien', 'inspecteur', 'avocat', 'gardien', 'detenu', 'cible', 'garde_prive', 'tueur',
  'doyen', // le Cercle ; chef de la Vieille Ville, le plus dur du jeu
] as const;
/** Archétype d'une unité non jouée. */
export type EnemyId = (typeof ENEMY_IDS)[number];

export type CharacterModelId =
  | 'homme_main_1' | 'homme_main_2' | 'homme_main_3'
  | 'frappe_1' | 'frappe_2'
  | 'policier_1' | 'policier_2'
  | 'passant_1' | 'passante_1' | 'passante_2'
  | 'docker_1' | 'docker_2' | 'docker_chef' | 'famille_1' | 'famille_2' | 'famille_chef'
  | 'intervention_1' | 'convoyeur_1'
  | 'passant_2' | 'passant_3' | 'passant_docker' | 'passante_3' | 'passante_chic'
  | 'joueur_ville' | 'joueur_sombre' | 'joueur_costume'
  // V4. Tant que le modèle manque, `enemies.json` désigne un modèle existant : un identifiant absent n'afficherait personne.
  | 'secouriste_1' | 'pompier_1' | 'technicien_1' | 'inspecteur_1' | 'avocat_1' | 'gardien_1' | 'detenu_1' | 'detenu_2'
  // Vague 6. Les trois gangs neufs et le Doyen, déjà à leurs couleurs.
  | 'doyen_1' | 'ferrailleur_1' | 'marquis_1' | 'cercle_1';

/** Allures de la foule. Le modèle léger est `foule_<allure>`, le modèle complet d'une `Unit` promue est `<allure>`. */
export const WALKER_LOOKS = [
  'passant_1', 'passant_2', 'passant_3', 'passant_docker', 'passante_1', 'passante_2', 'passante_3', 'passante_chic',
] as const satisfies readonly CharacterModelId[];
export type WalkerLook = (typeof WALKER_LOOKS)[number];

/** Véhicules qui peuvent rouler. Chaque identifiant est aussi celui du modèle. */
export const VEHICLE_IDS = [
  'voiture_a', 'voiture_b', 'voiture_c', 'voiture_luxe', 'taxi', 'camion', 'bus',
  'voiture_police', 'fourgon_blinde', 'fourgon_intervention',
  // V3, jamais dans la circulation
  'voiture_sport', 'voiture_tout_terrain',
  // V4, secours : appelés par `traffic.callVehicle`, jamais dans la circulation
  'ambulance', 'camion_pompiers', 'depanneuse',
  // Le Salon (`estate.json`, `dealers`) : jamais dans la circulation, ni chez l'ancien vendeur
  'voiture_luxe_berline', 'voiture_luxe_cabriolet', 'voiture_luxe_4x4', 'voiture_luxe_course',
] as const;
export type VehicleId = (typeof VEHICLE_IDS)[number];

/** `degage`, `nuages`, `orage` (V4) : jamais tirés tant que `V4_OPEN` est faux. */
export const WEATHER_IDS = ['pluie', 'averse', 'brume', 'accalmie', 'degage', 'nuages', 'orage'] as const;
export type WeatherId = (typeof WEATHER_IDS)[number];

export const STREET_EVENT_IDS = [
  'reglement', // deux gangs s'expliquent
  'recrue', // un homme à recruter, en difficulté
  'voiture_luxe', // mal garée, alarme
  'vendeur', // vend une arme
  'indic', // vend la position d'une caisse pleine
  'agression', // un commerçant ou un passant agressé
  'descente', // la police chez un rival
] as const;
export type StreetEventId = (typeof STREET_EVENT_IDS)[number];

/** Tous les modèles : clés de `src/data/assets.json`, détaillés dans `docs/ASSETS.md`. */
export type AssetId = keyof typeof import('../data/assets.json');

// ---------------------------------------------------------------------------
// Géométrie
// ---------------------------------------------------------------------------

export type EntityId = number;

/** Position au sol en mètres (x vers l'est, z vers le sud). La hauteur est décidée par le rendu. */
export interface Vec2 {
  x: number; z: number;
  /**
   * Absent au sol. Sur un pont : 1 sur la rampe, 2 sur le tablier, là où l'on passe aussi dessous (`core/world/deck.ts`).
   * Dans un immeuble : 10 dans le hall, 11 au premier étage (`core/world/sheet.ts`). `apart` compare deux places.
   */
  level?: number;
}

/** Case entière. Son centre est à (cx + 0.5, cz + 0.5). */
/**
 * `level` : seulement dans un étage d'immeuble, comme `Vec2.level`. L'étage suit l'angle de l'immeuble : là, `cx` et `cz` ne sont pas entiers,
 * la case est celle dont le milieu est à `cellCenter(cell)`. Partout, passer par `toCell` et `cellCenter`, sans arrondir soi-même.
 */
export interface Cell { cx: number; cz: number; level?: number }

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
 * eau : obstacle, sans couverture, on voit et tire par-dessus.
 */
export type CellKind = 'libre' | 'basse' | 'haute' | 'mur' | 'eau';
export type GroundKind = 'route' | 'trottoir' | 'cour' | 'interieur' | 'place' | 'quai' | 'eau' | 'herbe' | 'terre' | 'sable';
/** Codes des tableaux de la carte : `CELL_KINDS[map.cells[i]]`, `GROUND_KINDS[map.ground[i]]`. Un nouveau genre s'ajoute à la fin. */
export const CELL_KINDS = ['libre', 'eau', 'basse', 'haute', 'mur'] as const satisfies readonly CellKind[];
export const GROUND_KINDS = ['route', 'trottoir', 'cour', 'interieur', 'place', 'quai', 'eau', 'herbe', 'terre', 'sable'] as const satisfies readonly GroundKind[];

export interface MapObject {
  /** Identifiant stable, par exemple 'epicerie' ou 'voiture_3'. */
  id: string;
  asset: AssetId;
  /** Emprise après `rot`, avant `angle`. Le modèle est posé au centre de ce rectangle. */
  rect: CellRect;
  rot: QuarterTurn;
  /**
   * Biais ajouté à `rot`, en radians, autour du centre de `rect` : positif comme `heading`, de +Z vers +X. Absent : aligné sur les
   * cases. L'orientation complète se lit par `query.turnOf`, l'intérieur de l'emprise par `query.onPlacement`.
   */
  angle?: number;
  /** Décalage de hauteur du modèle, pour le dessin seulement : bateaux à flot, posés 1,6 m plus bas. La simulation et les sauvegardes l'ignorent. */
  y?: number;
}

export interface BuildingPlacement extends MapObject {
  /** Terrain à business de cette rue : le rendu remplace `local_vide` par `garage` ou `bar`. */
  businessLot: StreetId | null;
  /** Vrai si on entre dedans (planque, épicerie) : le rendu cache le nœud `toit`. */
  enterable: boolean;
  /** Son adresse, écrite dans `src/data/ville/batiments.json` : jamais déduite de la rue la plus proche. Vaut pour tout ce qu'il abrite. */
  /** null : hors d'une rue à prendre. Son adresse est alors `wayId`. */
  streetId: StreetId | null;
  districtId: DistrictId | null;
  wayId: WayId;
  /** Bâtiment des 400 premiers habitants : leurs listes ne lisent que ceux-là. Un nouveau vaut toujours false. */
  origin: boolean;
}

export interface StreetDef {
  id: StreetId;
  districtId: DistrictId;
  /** Chaussée et trottoirs, ou la place : c'est « être dans cette rue » (`query.streetAt`). */
  band: CellRect;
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
  /** Voitures gardées, affichées à côté de la planque (décoratif, hors simulation). */
  garageSlots: Pose[];
  /** Où démarre la voiture choisie au départ. */
  vehicleSpawn: Pose;
}

export type DistrictLook = 'banlieue' | 'port' | 'centre';
/** Quartier : la rue la plus dure (`bossStreet`) abrite son chef. */
export interface DistrictDef {
  id: DistrictId;
  /** Le premier de `rects` : pour cadrer une vue. */
  rect: CellRect;
  /** Tout son terrain, routes de bordure comprises. */
  rects: CellRect[];
  /** Ambiance du rendu : lampes, sols, teinte du ciel. */
  look: DistrictLook;
  /** Contour d'un quartier neuf. Absent : la vieille ville, où l'on est dans le quartier de la rue la plus proche. */
  contour?: Vec2[];
  streetIds: StreetId[];
  /** null : à personne. Pas de rue à prendre, pas de chef. */
  gang: GangId | null;
  boss: EnemyId | null;
  bossStreet: StreetId | null;
}

/** Petit local du clan. Ouvert tant que la rue est tenue (`query.openBases`). */
export interface RelayDef {
  streetId: StreetId;
  buildingId: string;
  /** Trottoir devant la porte : arrivée d'une équipe. */
  entrance: CellRect;
  /** Y être, c'est être rentré. Comprend de quoi arrêter une voiture. */
  homeZone: CellRect;
  vehicleSpawn: Pose;
}

/** Bâtiment d'un coup signature : on entre dedans, à découvert ou sans être vu. */
export interface SiteDef {
  id: SiteId;
  buildingId: string;
  streetId: StreetId;
  /** Se joue sur la nappe de ce bâtiment (`TowerDef.id`), rez-de-chaussée : `interior`, `doors` et `spots` sont dans le repère du plan. */
  towerId?: string;
  /** Se joue dehors, dans `interior` : `doors` est vide, aucun toit à ouvrir. */
  outdoor?: true;
  /** Heures de la ville où le coup est garni, comme celles d'un lieu. Absent : à toute heure. */
  hours?: [from: number, to: number];
  interior: CellRect;
  doors: Cell[];
  /** Conteneurs posés quand le lieu est garni. */
  spots: { cell: Cell; kind: ContainerKind }[];
  /** Gardes, dedans et devant ; les premiers patrouillent entre ces points. */
  guards: Vec2[];
}

/** Commerçant racketté devant sa porte : on n'entre pas (sauf l'épicerie). */
export interface ShopDef {
  id: ShopId;
  streetId: StreetId;
  buildingId: string;
  /** Où se tient l'équipe pour lui parler. */
  door: Vec2;
}

/** Position au sol et direction, même convention que `heading`. */
export interface Pose { pos: Vec2; heading: number }

// --- Voies de circulation ------------------------------------------------------

/**
 * Une voie à sens unique, suivie par son milieu. `id` = index dans `RoadNetwork.lanes`.
 * Une rue entre deux croisements = une voie par sens. Un virage dans un croisement est aussi une voie (`junction`).
 */
export interface Lane {
  id: number;
  /** Du début à la fin, au moins deux points. */
  points: Vec2[];
  length: number;
  /** Vitesse normale, en m/s. */
  speed: number;
  /** Camion, bus et fourgons de 3 cases y passent. */
  heavy: boolean;
  /** Voies suivantes possibles. Vide : la voie sort de la carte. */
  next: number[];
  /** Même tronçon en sens inverse, pour un demi-tour. null dans un croisement. */
  opposite: number | null;
  /** Croisement que cette voie traverse, sinon null. */
  junction: number | null;
  /** Croisement où elle s'arrête : au bout, on attend le feu ou la priorité. */
  stopAt: number | null;
  /** Commence au bord de la carte : une voiture peut y apparaître. Voir aussi `RoadNetwork.gates`. */
  entry: boolean;
  /** Tour de feu de la voie qui arrive à un croisement à feux : 0, 1 ou 2. Pour les autres voies : 0. */
  phase: number;
  /** Elle cède le passage à celles qui n'ont pas ce signe : route secondaire, bretelle, entrée de rond-point. */
  yields?: boolean;
  /** Voie voisine de même sens, écrite par le tracé en lignes ; absente : cherchée d'après les bouts. */
  beside?: number | null;
  /** Rue en ligne dont elle est tirée, `LaidStreet.id`. Absent dans la vieille ville et dans un croisement. */
  street?: string;
  /** Étage de circulation : 1 sur un pont et ses rampes. Absent : au sol. */
  level?: 1;
  /** Autoroute : chacun y roule à `ROAD_KINDS.motorway` fois son allure de ville. */
  fast?: true;
}
export interface Junction {
  /** Index dans `RoadNetwork.junctions`. */
  id: number;
  rect: CellRect;
  /**
   * feux : `traffic.lightAt(junction, lane.phase, now)`. priorite, rond_point, insertion : celles qui ont `yields` cèdent, puis à la
   * première arrivée. `insertion` : la voie principale ne s'arrête jamais.
   */
  control: 'feux' | 'priorite' | 'rond_point' | 'insertion';
  /** Nombre de tours de feu d'un cycle : 2 d'habitude, 3 pour une fourche. */
  phases: number;
  /** Décalage du cycle, en secondes, pour que tous les feux ne changent pas ensemble. */
  offset: number;
}
/** Passage piéton : les voitures s'arrêtent avant `at` si quelqu'un est dans `rect` ou va s'y engager. */
export interface Crosswalk {
  /** Emprise avant `angle`, même centre. Dedans : `query.onPlacement`. */
  rect: CellRect;
  /** Biais autour du centre, comme `MapObject.angle`. */
  angle?: number;
  /** Tour de feu des voitures que l'on coupe. */
  phase?: number;
  /** `at` : distance depuis le début de la voie. */
  lanes: { lane: number; at: number }[];
}
/** Lignes que suivent les piétons : le bord des trottoirs et le milieu des passages. `cost` : longueur en mètres. */
/** `passage` : ce lien traverse la chaussée, par ce rang de `RoadNetwork.crosswalks`. */
export interface WalkGraph { nodes: Vec2[]; links: { to: number; cost: number; passage?: number }[][] }
/**
 * Où un véhicule appelé peut entrer en ville, et en sortir : un bord de carte, un tunnel, la cour d'un commissariat. `at` : distance
 * depuis le début de la voie.
 */
export interface GateDef { id: string; kind: 'bord' | 'commissariat' | 'hopital' | 'caserne' | 'garage'; lane: number; at: number }
export interface RoadNetwork { lanes: Lane[]; junctions: Junction[]; crosswalks: Crosswalk[]; gates: GateDef[] }

// --- Rues en ligne : la grande ville. Écrites dans `src/data/quartiers/*.json`, voir docs/grande-carte/ETAT-FONDATIONS.md --------

export type StreetKind = 'petite' | 'principale' | 'avenue' | 'autoroute' | 'bretelle' | 'chemin';
/** Point du milieu de la chaussée : x, z, puis rayon de la courbe en mètres. Sans rayon : le plus grand qui tient. */
export type StreetPoint = [x: number, z: number] | [x: number, z: number, radius: number];
/** Une rue telle qu'on l'écrit. Ce qui manque vient de `src/data/rues.json`, selon `kind`. Gauche et droite : dans le sens des points. */
export interface StreetLine {
  id: string;
  name: string;
  kind: StreetKind;
  points: StreetPoint[];
  /** Voies dans le sens des points, puis en sens inverse. */
  lanes?: [forward: number, back: number];
  laneWidth?: number;
  /** Largeur entre les deux sens, et ce qu'il y a dessus : `plante` ne se traverse pas, `peint` sert à tourner, `glissiere` est un rail. */
  median?: number;
  medianKind?: 'plante' | 'peint' | 'glissiere';
  parking?: 'aucun' | 'gauche' | 'droite' | 'deux';
  /** Largeur des trottoirs. 0 : aucun. */
  walk?: [left: number, right: number];
  /** Accotement après la chaussée ou le trottoir : terre et herbe rase, on y marche, on peut s'y garer. */
  verge?: [left: number, right: number];
  /** Vitesse normale, en m/s. */
  speed?: number;
  heavy?: boolean;
  /**
   * Bouts reliés sans croisement, voie à voie : `<rue>:debut` ou `<rue>:fin` d'une rue en ligne, `<rue>:nord|sud|est|ouest` d'une rue de
   * la vieille ville. Un bout sans raccord ni croisement sort de la carte : les voitures y entrent.
   */
  raccord?: { debut?: string; fin?: string };
  /** Un lampadaire tous les tant de mètres, en quinconce. 0 : aucun. */
  lamps?: number;
  /** Pont : distances depuis le début où la rampe monte, où le tablier commence, où il finit, où la rampe touche le sol. */
  pont?: [up: number, deck: number, end: number, down: number];
}
export interface JunctionArm {
  /** Id de la rue. Son bout doit être au centre du croisement, ou tout près. */
  street: string;
  end: 'debut' | 'fin';
  /** Tour de feu. */
  phase?: 0 | 1 | 2;
  /** Cède le passage aux autres. */
  yields?: boolean;
  /** Sans passage piéton de ce côté. */
  noWalk?: boolean;
}
/** Un croisement, écrit et jamais deviné. Deux rues qui se coupent sans lui passent l'une sur l'autre, ou sont une erreur. */
export interface JunctionDef {
  id: string;
  center: [x: number, z: number];
  control: Junction['control'];
  arms: JunctionArm[];
  /** Rayon des coins de trottoir. Absent : selon l'angle. */
  radius?: number;
  /** Rond-point : rayon du bord de la chaussée, et de l'îlot. */
  ring?: [outer: number, island: number];
}
/** Une rue posée : même forme pour le rendu, les cartes et les contrôles. Décalages en mètres, positifs à droite de `path`. */
export interface LaidStreet {
  id: string;
  name: string;
  kind: StreetKind;
  /** Milieu de la chaussée, d'un bout à l'autre, une corde de 2 m au plus dans les courbes. */
  path: Vec2[];
  length: number;
  curb: [left: number, right: number];
  walk: [left: number, right: number];
  verge: [left: number, right: number];
  lanes: { at: number; width: number; dir: 1 | -1 }[];
  parking: [from: number, to: number][];
  median: { edges: [number, number]; kind: 'plante' | 'peint' | 'glissiere' } | null;
  /** De la bouche d'un croisement à l'autre : là où la chaussée est à elle seule. */
  mouth: [from: number, to: number];
  /** D'une ligne d'arrêt à l'autre : là où l'on peint. */
  stops: [from: number, to: number];
  /** Là où sa glissière et ses lignes continuent : comme `mouth`, mais une autoroute les garde à travers ses échangeurs. */
  through: [from: number, to: number];
  pont: [number, number, number, number] | null;
}
/** Un croisement posé. */
export interface LaidJunction {
  id: string;
  /** Rang dans `RoadNetwork.junctions`. */
  junction: number;
  center: Vec2;
  /** Tour de la chaussée. */
  outline: Vec2[];
  /** Bord de chaussée entre deux rues voisines, dans l'ordre du tour, et largeur du trottoir à ses deux bouts. */
  corners: { kerb: Vec2[]; walk: [number, number] }[];
  /** Rayon de l'îlot d'un rond-point, 0 sinon. */
  island: number;
  /** Direction de chaque rue, vers l'extérieur. */
  arms: Vec2[];
}

// --- Un quartier de la grande ville, tel qu'on l'écrit : `src/data/quartiers/<id>.json` -----------------------------
// Mode d'emploi et exemples : docs/grande-carte/ETAT-FONDATIONS.md, « Fait à la vague 2 ». Positions en mètres sur la carte, angles en
// degrés : 0 vers le sud (+Z), 90 vers l'est (+X), 180 vers le nord. Tout identifiant est écrit en entier et commence par celui du quartier.

/** Un bâtiment. `at` = son centre. Un angle multiple de 90 le cale sur les cases ; sinon il est oblique, et n'ouvre que sur une nappe d'étage. */
export interface QuarterBuilding {
  id: string;
  asset: AssetId;
  at: [x: number, z: number];
  /** Vers où regarde sa façade. */
  angle: number;
  /** Rue de son adresse (`StreetLine.id`). */
  street: string;
  /** Quelqu'un fume devant sa porte. */
  smoker?: boolean;
  /** Pas de porte : hangar fermé, mur, citerne. */
  blind?: boolean;
  /** On y entre et on y monte : étages au-dessus du hall, portes par palier (1 à 4), logements ouverts (`a` à `d`), confort. */
  tower?: {
    floors: number; flats: number; open?: string; level?: HomeLevel;
    /** Logements cambriolables, `<étage>/<porte>` : `['1/b', '2/a']`. Présent, il remplace `open`, qui ouvrait la même porte à tous les étages. */
    doors?: string[];
    /** Un gardien dans le hall. */
    guard?: boolean;
    /** Dernier étage : un seul grand logement, toute la rangée côté rue, porte `a`, de niveau `luxe`. L'autre rangée reste fermée. */
    grand?: boolean;
    /** Échelle de secours et porte de la cour, à l'arrière. */
    ladder?: boolean;
  };
}
/** Un objet posé. `at` = son centre. */
export interface QuarterObject { id: string; asset: AssetId; at: [x: number, z: number]; angle?: number }
/** Une rue à prendre. Rectangles et cases sur la carte. S'y ajoutent les champs de `StreetData` (`data/index.ts`), sauf `district`. */
export interface QuarterFront {
  /** Rue qui la porte (`StreetLine.id`). */
  street: string;
  /** Jalon qui l'ouvre. Absent : ouverte d'emblée. */
  after?: MilestoneId;
  /** Bâtiment qui sert de relais une fois la rue prise. Sa voiture attend sur la voie la plus proche de sa porte. Absent : pas de relais. */
  relay?: string;
  area: CellRect; spawn: CellRect; exit: CellRect; capture: CellRect;
  enemies: [number, number][]; reinforcements: [number, number][]; police: [number, number][];
  cars: { rect: CellRect; rot: QuarterTurn }[]; blocks: { rect: CellRect; rot: QuarterTurn }[];
  civilians: [number, number][]; patrol: [number, number][]; containers: [number, number][];
  [data: string]: any;
}
export interface QuarterData {
  id: string;
  name: string;
  streets: StreetLine[];
  junctions: JunctionDef[];
  /** Absent : des routes entre deux quartiers, on y est « hors quartier ». S'y ajoutent les champs de `DistrictData` (`data/index.ts`), sauf `name`. */
  district?: { contour: [x: number, z: number][]; look: DistrictLook; gang: GangId | null; boss?: EnemyId; bossStreet?: StreetId; [data: string]: any };
  buildings?: QuarterBuilding[];
  objects?: QuarterObject[];
  fronts?: Record<StreetId, QuarterFront>;
  /** Gangs nouveaux : `GangData` (`data/index.ts`), `color` et `rivals` obligatoires. */
  gangs?: Record<GangId, never>;
  /** Commerces à racketter, chacun dans une rue à prendre ; `building` : le bâtiment qui l'abrite. */
  shops?: Record<ShopId, { name: string; incomePerMinute: number; building: string; front: StreetId }>;
}

export interface MapDef {
  /** `banlieue` : carte de la V1, seule. `ville` : les trois quartiers. */
  id: 'banlieue' | 'ville';
  /** Coin nord-ouest, en mètres : négatif, la vieille ville garde (0 ; 0) comme coin. */
  x0: number;
  z0: number;
  width: number;
  depth: number;
  /** La vieille ville. */
  origin: CellRect;
  /**
   * Un octet par case, bâtiments et mobilier inclus. À lire par `cellAt` et `groundAt` (`query.ts`), jamais par un calcul à la main :
   * l'index est celui de `cellIndex`. Ne change plus une fois la carte construite.
   */
  cells: Uint8Array;
  ground: Uint8Array;
  buildings: BuildingPlacement[];
  /** Case -> le bâtiment ou l'objet plein, en biais, qui la touche. Une voiture se cogne à son vrai mur, pas à ses cases. */
  slants: ReadonlyMap<number, MapObject>;
  /** Cases des ponts -> hauteur de la chaussée en mètres, -1 pour une barrière. Rien ailleurs. `core/world/deck.ts`. */
  deck: ReadonlyMap<number, number>;
  /** Mobilier urbain, véhicules garés, aménagement intérieur. Jamais les conteneurs à fouiller. */
  objects: MapObject[];
  /** Dalles de route et de trottoir. */
  tiles: MapObject[];
  /** Rues réellement construites sur cette carte. À parcourir au lieu de `STREET_IDS` dès qu'on lit `streets`. */
  streetIds: readonly StreetId[];
  streets: Record<StreetId, StreetDef>;
  heist: HeistDef;
  hideout: HideoutDef;
  districts: DistrictDef[];
  relays: RelayDef[];
  sites: SiteDef[];
  shops: ShopDef[];
  roads: RoadNetwork;
  /** Rues et croisements en ligne, hors de la vieille ville. */
  laid: { streets: LaidStreet[]; junctions: LaidJunction[] };
  /** Trottoirs et passages, comme lignes. */
  walk: WalkGraph;
  /** Bassins : le rendu y dessine l'eau à y = -1,2. Cases `eau`. */
  water: CellRect[];
  /**
   * Portes, arrêts, bancs, terrasses : où la foule va et s'arrête. `heading` = où regarde celui qui s'y tient.
   * `seat` : on s'y assied.
   */
  walkSpots: WalkSpot[];
  /** V3. Maisons cambriolables, biens à vendre, services. */
  homes: HomeDef[];
  /** Immeubles à étages : voir `world/sheet.ts`. */
  towers: TowerDef[];
  /** Lieux de tous les jours. Ceux où l'on entre sont aussi dans `towers`, avec `venue`. */
  venues?: VenueDef[];
  properties: PropertyDef[];
  services: ServiceDef[];
  /** V4. Voies nommées, portes de chaque bâtiment, commissariat, tribunal et prison. */
  ways: WayDef[];
  entrances: EntranceDef[];
  civics: CivicDef[];
}
export interface WalkSpot extends Pose {
  /** Stable : `porte:<bâtiment>`, `fumeur:<bâtiment>`, `<objet>`, `<objet>:<n>` ou `groupe:<n>`. L'index dans la liste, lui, change avec la carte. */
  id: string;
  kind: 'porte' | 'arret' | 'banc' | 'terrasse' | 'groupe' | 'fumeur';
  streetId: StreetId | null;
  seat: boolean;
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
 * V3 : une sortie du personnage (`mission.sortie.player`) dure tant que le joueur veut et n'a jamais de bilan.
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
  /** Coups signature : même règle que `heist`. */
  sites: Record<SiteId, HeistState>;
  shops: Record<ShopId, ShopState>;
  /** Fourgon blindé et livraison : quand le prochain est possible. */
  jobs: { armoredAt: number; deliveryAt: number };
  districts: Record<DistrictId, DistrictState>;
  police: PoliceState;
  milestones: Record<MilestoneId, MilestoneState>;
  unlocks: UnlockId[];
  stats: Record<StatId, number>;

  /** Voitures gardées à la planque, `TRAFFIC.garage.size` au plus. */
  garage: StoredVehicle[];
  traffic: TrafficState;
  crowd: CrowdState;
  city: CityState;

  mission: MissionState | null;
  report: MissionReport | null;

  // V3
  player: PlayerState;
  remote: RemoteState;
  homes: HomesState;
  npc: NpcState;
  finance: FinanceState;
  estate: EstateState;

  // V4
  nav: NavState;
  people: PeopleState;
  crime: CrimeState;
  justice: JusticeState;
  contracts: ContractsState;
  legacy: LegacyState;

  // Téléphone
  phone: PhoneState;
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
  /** Argent propre, en banque. L'argent sale est dans `finance.dirty` et `player.cash`. */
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
  /** Gang qui tient la rue, ou qui la tenait avant le joueur : c'est lui qui contre-attaque. */
  gang: GangId;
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

export interface ShopState {
  /** libre : jamais approché, ou affaire oubliée. protege : il paie. refuse : il a dit non, jusqu'à `until`. */
  status: 'libre' | 'protege' | 'refuse';
  /** Obtenu par la menace (rapporte plus, réputation en baisse) ou par la protection. null si `libre` ou `refuse`. */
  deal: 'menace' | 'protection' | null;
  /** `refuse` : on peut réessayer à cet instant. */
  until: number;
  /** Il a besoin d'aide avant cet instant, sinon l'accord tombe. null = tout va bien. */
  callUntil: number | null;
  /** Prochain appel possible, tiré à chaque accord et après chaque appel. */
  nextCallAt: number;
  /** V3. Ce qu'il peut encore payer, 0 à 100 : trop demander le ruine. */
  wealth: number;
  /** V3. Prochain passage pour encaisser, 0 = pas de racket suivi. */
  nextDueAt: number;
}

export interface DistrictState {
  /** -100 (terreur) à +100 (respect). À changer par `crowd.addReputation`. */
  reputation: number;
  /** Chef battu et au moins une rue tenue : revenu bonus, contre-attaques plus rares. */
  controlled: boolean;
  /** Le chef a été battu au moins une fois : il ne revient pas. */
  bossBeaten: boolean;
}

/** Une voiture rangée. Devient un `Vehicle` si elle sert à une sortie. */
export interface StoredVehicle {
  id: EntityId;
  model: VehicleId;
  /** Points de carrosserie, comme `Vehicle.hp`. */
  hp: number;
  /** Maquillée : la police ne la reconnaît plus, jusqu'au prochain délit commis avec. */
  disguised: boolean;
  tint: number;
  /** V3. Volée : recherchée tant qu'elle n'est pas maquillée ou repeinte (`disguised`). */
  origin: 'volee' | 'achetee';
  /** Unique. Tirée de l'id par `plateOf` (`query.ts`). */
  plate: string;
  /** Où elle dort : 'planque', ou l'id d'un bien « garage ». */
  place: string;
}

/** Persiste entre les missions. */
export interface PoliceState {
  /** Jauge de recherche, 0 à 100. */
  heat: number;
  /** 0 = calme. Plafond `police.maxLevel`. */
  level: 0 | 1 | 2 | 3;
  /** Secondes depuis la dernière fois qu'un policier a vu l'équipe. */
  unseenFor: number;
  bribesPaid: number;
}

/** en_cours -> atteint (condition remplie) -> recu (récompense prise par claim_milestone). */
export interface MilestoneState { status: 'en_cours' | 'atteint' | 'recu' }

// ---------------------------------------------------------------------------
// Circulation. Vide pendant une mission lancée du menu. Propriétaire : `src/core/traffic`.
// ---------------------------------------------------------------------------

/** Réglage de conduite du joueur : stable, vif, ou tout en glissades. Valeurs dans `TRAFFIC.driving.styles`. */
export const DRIVE_STYLES = ['souple', 'nerveux', 'arcade'] as const;
export type DriveStyle = (typeof DRIVE_STYLES)[number];

export interface TrafficState {
  /** Véhicules qui roulent ou qui ont roulé. Les voitures garées de la carte n'y sont pas : voir `takenObjects`. */
  vehicles: Vehicle[];
  /**
   * `MapObject.id` des voitures garées de la carte que quelqu'un a prises pendant cette sortie : ni grille, ni dessin.
   * Un `Vehicle` les remplace. Vidé au départ de la sortie suivante.
   */
  takenObjects: string[];
  /** Augmenté dès qu'un véhicule arrêté apparaît, disparaît ou repart : la grille de `world` se met à jour. */
  gridVersion: number;
  /**
   * Choisi par la commande `set_drive_style`, suit le joueur dans une ville neuve. Absent (anciennes parties, jamais choisi) :
   * `TRAFFIC.driving.default`. À lire par `driveStyleOf(state)` (`core/traffic`). Ne vaut que pour le joueur au volant.
   */
  driveStyle?: DriveStyle;
  /** La dernière voiture quittée par le joueur, la sienne ou volée : montrée sur la carte, elle ne disparaît pas tant qu'elle est la dernière. Absent, null : aucune. */
  lastCar?: { vehicleId: EntityId; at: number } | null;
  /**
   * Objets légers renversés par une voiture pendant cette sortie, du plus ancien au plus récent. Vidé au départ de la suivante. Leur `id`
   * est aussi dans `takenObjects` : plus d'obstacle. Absent des anciennes sauvegardes : lire `traffic.knocked ?? []`.
   */
  knocked?: KnockedObject[];
  memo: Memo;
}
export interface KnockedObject {
  /** `MapObject.id`. */
  id: string;
  /** Où il était posé. */
  at: Vec2;
  /** Direction du vol, en radians, comme `heading`. */
  dir: number;
  /** Vitesse de départ, m/s. */
  speed: number;
  /** `time.now` du choc. */
  time: number;
}

/**
 * circule : civil, suit les voies. fuite : civil qui a peur. gare : arrêté, vide, moteur coupé. abandonne : pareil,
 * portière ouverte. conduit : un homme de l'équipe, du gang ou de la police est au volant. epave : brûlée, ne sert plus.
 */
export type VehicleMode = 'circule' | 'fuite' | 'gare' | 'abandonne' | 'conduit' | 'epave';

export interface Vehicle {
  id: EntityId;
  model: VehicleId;
  /** ambiant : retiré loin de l'équipe. Les autres restent jusqu'à la fin de leur rôle. */
  role: 'ambiant' | 'equipe' | 'police' | 'gang' | 'fourgon_blinde' | 'livraison'
    /** V4. Secours, `traffic.callVehicle` ; voiture d'une cible, d'un tueur ou qui suit le joueur. */
    | 'secours' | 'contrat';
  mode: VehicleMode;
  /** Centre de l'emprise. */
  pos: Vec2;
  heading: number;
  /** Valeurs au début du pas, écrites par `sim`. */
  prevPos: Vec2;
  prevHeading: number;
  /** m/s, négatif en marche arrière. */
  speed: number;
  /** Roues avant, -1 à 1, même sens que `heading` : positif = vers la gauche du conducteur. */
  steer: number;
  /**
   * Conduite de la grande ville, écrits par `stepCar` (vague 1), 0 en attendant. 0 au départ et à chaque passage entre conduite
   * libre et voies. Absents des anciennes sauvegardes : lire `v.slip ?? 0`.
   * `slip` : glissement de l'essieu arrière, m/s, positif = vers la gauche du conducteur.
   * `spin` : rotation, rad/s, même sens que `heading`.
   * `hold` : adhérence arrière PERDUE, de 0 (le pneu tient) à 1 (plus rien). C'est 1 - `hold` du prototype (`tools/drive-bench/proto.mjs`).
   */
  slip?: number;
  spin?: number;
  hold?: number;
  /** Freine : feux arrière. */
  braking: boolean;
  /** Points de carrosserie. Sous `TRAFFIC.damage.smokeAt` (part du total) il fume, à 0 il brûle puis explose. */
  hp: number;
  /** Secondes avant l'explosion. null = ne brûle pas. */
  burnLeft: number | null;
  /** Unités à bord, index = place, 0 = conducteur. Longueur = nombre de places. Un civil au volant n'est pas une unité. */
  seats: (EntityId | null)[];
  /** Voie suivie et distance depuis son début. null = conduite libre, ou arrêté hors des voies. */
  lane: { id: number; at: number } | null;
  /** Voies à suivre ensuite, dans l'ordre. */
  route: number[];
  /** Destination de la conduite au clic. */
  goal: Vec2 | null;
  /** Conduite au clavier, tant qu'elle n'est pas toute à zéro. Prend le pas sur `goal`. */
  input: DriveInput;
  /** Le propriétaire n'est pas d'accord. */
  stolen: boolean;
  /** La police reconnaît cette voiture. */
  wanted: boolean;
  disguised: boolean;
  /** Klaxon jusqu'à cet instant (`time.now`), pour le rendu ; l'événement `horn` fait le son. */
  hornUntil: number;
  siren: boolean;
  /** Ce qui traînait dedans : versé une fois dans `mission.loot` par `world`, quand l'équipe monte. Le butin porté suit l'équipe. */
  trunk: LootDrop;
  /** Variante de couleur, 0 à 7. */
  tint: number;
  memo: Memo;
}
export interface DriveInput {
  /** -1 (recule ou freine) à 1. */
  throttle: number;
  /** -1 à 1, positif = à gauche, comme `Vehicle.steer`. */
  steer: number;
  brake: boolean;
}

// ---------------------------------------------------------------------------
// Foule : passants légers, hors de `mission.units`. Propriétaire : `src/core/crowd`.
// ---------------------------------------------------------------------------

export interface CrowdState {
  walkers: Walker[];
  /** Foyers de panique, qui se propagent puis retombent. */
  scares: Scare[];
  memo: Memo;
}
export interface Scare {
  pos: Vec2;
  radius: number;
  /** 0 à 1. */
  level: number;
  /** Homme de l'équipe responsable, sinon null. */
  culpritId: EntityId | null;
}

/** Ce que fait un passant : le rendu choisit l'animation avec ça. */
export type WalkerAction =
  | 'marche' | 'attend' | 'assis' | 'discute' | 'fume' | 'salue'
  | 'regarde' | 'filme' | 'mains_levees' | 'telephone' | 'fuit' | 'cache';

/**
 * Passant léger : ni vie, ni compétence, ni chemin calculé par `world`. Une balle ou une voiture ne le touche pas
 * directement : `crowd.promote` en fait d'abord une `Unit` `passant`, à la même place, et le retire d'ici.
 */
export interface Walker {
  id: EntityId;
  look: WalkerLook;
  pos: Vec2;
  heading: number;
  /** Valeurs au début du pas, écrites par `sim`. */
  prevPos: Vec2;
  prevHeading: number;
  action: WalkerAction;
  /** m/s. */
  speed: number;
  /** Étape en cours, en ligne droite sur les trottoirs. */
  to: Vec2 | null;
  /** Index dans `map.walkSpots` de sa destination, -1 sans but. */
  spot: number;
  /** Fin de l'action en cours (`time.now`), 0 si elle finit autrement. */
  until: number;
  /** 0 à 1. */
  fear: number;
  /** Même numéro = ils marchent ensemble. */
  groupId: number | null;
  dog: boolean;
  /** V4. Habitant suivi en données (`Person.id`) que ce passant représente. Absent : passant anonyme. */
  personId?: string;
  memo: Memo;
}

// ---------------------------------------------------------------------------
// Vie de la ville : météo, événements, guerre des gangs. Propriétaire : `src/core/city`.
// ---------------------------------------------------------------------------

export interface CityState {
  weather: WeatherState;
  events: StreetEvent[];
  nextEventAt: number;
  clash: GangClash | null;
  nextClashAt: number;
  /** V4. Journal et radio, du plus ancien au plus récent. */
  news: NewsItem[];
  memo: Memo;
}
export interface WeatherState {
  current: WeatherId;
  next: WeatherId;
  /** Début du passage de `current` à `next`, qui dure `CITY.weather.transition` secondes. */
  changesAt: number;
  /** V4. Sol mouillé, 0 à 1 : monte sous la pluie, sèche ensuite. Reste à 1 tant que `V4_OPEN` est faux. */
  wet: number;
}
export interface StreetEvent {
  id: EntityId;
  kind: StreetEventId;
  streetId: StreetId;
  pos: Vec2;
  startedAt: number;
  /** Passé cet instant, il disparaît hors de vue. */
  endsAt: number;
  /** annonce : visible sur la carte. engage : l'équipe s'en mêle. Fini : retiré de la liste, avec `street_event_ended`. */
  status: 'annonce' | 'engage';
  unitIds: EntityId[];
  vehicleId: EntityId | null;
  /** Prix de `answer_event`, null si rien à payer. */
  cost: Cost | null;
  /** vendeur : l'arme. */
  item: Item | null;
  /** recrue : le candidat, qui rejoint `state.recruits` gratuitement s'il est sauvé. */
  recruit: Recruit | null;
  memo: Memo;
}
/** Un gang en attaque un autre. Visible sur la carte ; joué en vrai si l'équipe est assez près. */
export interface GangClash {
  streetId: StreetId;
  attacker: GangId;
  defender: GangId;
  startedAt: number;
  endsAt: number;
  /** Des unités se battent vraiment : l'issue est la leur. */
  live: boolean;
}

// ---------------------------------------------------------------------------
// Mission
// ---------------------------------------------------------------------------

/**
 * Ce que fait l'équipe en ce moment. `sortie` = balade libre, sans objectif.
 * Pendant une sortie, `mission.kind` devient celui de l'action en cours puis redevient `sortie` : tout ce qui lit
 * `kind`, `streetId`, `captureZone` et `objectives` marche pareil en mission et en ville.
 * Pour savoir si on est en ville, action ou pas : `mission.sortie !== null`.
 */
export type MissionKind =
  | 'sortie' | 'braquage' | 'prise' | 'defense'
  /** V2, seulement en ville : jamais avec `start_mission`. */
  | 'racket' | 'fourgon' | 'entrepot' | 'bijouterie' | 'livraison'
  /** Vague 6. Chacun porte le nom de son lieu (`SiteId`). */
  | 'train_fret' | 'coffre_banque' | 'vente_encheres';
export type ActionKind = Exclude<MissionKind, 'sortie'>;

/** approche : pas encore repérés. action : alerte donnée. fuite : objectif rempli, il faut sortir. */
export type MissionStage = 'approche' | 'action' | 'fuite' | 'terminee';

export type ObjectiveId =
  | 'ouvrir_caisse' | 'ouvrir_coffre' // braquage : la caisse suffit, le coffre est facultatif
  | 'eliminer_gang' | 'tenir_zone' // prise
  | 'repousser_vagues' // défense
  | 'convaincre' // racket : rester devant le commerçant pendant qu'il réfléchit
  | 'bloquer_fourgon' | 'ouvrir_fourgon' // fourgon ; `sortir` = semer la police
  | 'vider_entrepot' // entrepôt : `progress` caisses ouvertes, `sortir` ensuite
  | 'vider_vitrines' // bijouterie : `progress` vitrines, `sortir` ensuite
  | 'fouiller_wagons' // train : `progress` wagons, `sortir` = s'éloigner du quai
  | 'ouvrir_salle' | 'vider_casiers' // banque : la porte, puis `progress` casiers, `sortir` ensuite
  | 'prendre_lots' // vente : `progress` lots, `sortir` ensuite
  | 'livrer' // livraison : amener le véhicule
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
  /** Récompense en argent propre à l'action (livraison), versée par `economy` au règlement. 0 sinon. */
  money: number;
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
  /** Commerçant du racket en cours. */
  shopId: ShopId | null;
  /** Véhicule de l'action en cours : fourgon blindé, camionnette à livrer. */
  vehicleId: EntityId | null;
  /** Destination de la livraison. */
  dropoff: CellRect | null;
  /** V3. Sortie du personnage : contrôle direct, pas de bilan. Faux : sortie de la V2, hommes seuls. */
  player: boolean;
  /** V3. Dernier ordre rapide aux hommes qui suivent. null = suivre. */
  squad: SquadOrder | null;
  /** V4. Scène jouée dans un lieu fermé (prison) : ni foule, ni circulation, ni retour à la planque. null = en ville. */
  civic: CivicId | null;
}

/** `gangMorale` et `reinforcements` : missions lancées de la planque ; en ville, ceux de `sortie.fronts`. */
export interface MissionState extends Front {
  id: EntityId;
  kind: MissionKind;
  /** Rue de la mission ou de l'action. En balade, rue à prendre où se trouve l'équipe, ou la dernière où elle était : `query.streetAt` dit si elle y est encore. */
  streetId: StreetId;
  stage: MissionStage;
  /** Depuis le départ de la planque ; ne repart pas à zéro à chaque action. */
  elapsed: number;
  /** Rempli pendant toute une sortie en ville, sinon null. */
  sortie: SortieState | null;
  area: CellRect;
  /** En ville : la zone de retour ouverte la plus proche de l'équipe, planque ou relais. Tenue à jour par `world`. */
  exitZone: CellRect;
  captureZone: CellRect | null;
  units: Unit[];
  containers: LootContainer[];
  /** Objets arrivés en cours de mission : voitures de police, barrages. Ils bloquent et couvrent. */
  props: DynamicProp[];
  fires: FireZone[];
  /** Fumée : cache la vue au-delà de `COMBAT.smoke.sightInside`, sans bloquer les balles. */
  smokes: SmokeZone[];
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

export interface SmokeZone { id: EntityId; pos: Vec2; radius: number; timeLeft: number }

/** Sauf `caisse` et `corps`, chaque identifiant est aussi celui du modèle. */
export type ContainerKind =
  | 'caisse_enregistreuse' | 'coffre_fort' | 'caisse' | 'corps'
  | 'vitrine_bijoux' // bijouterie
  | 'caisse_contrebande' // entrepôt
  | 'caisse_fonds' // posée derrière le fourgon blindé une fois ses portes ouvertes
  | 'wagon' // train de fret
  | 'casier_banque' // salle des coffres
  | 'lot_encheres'; // vente aux enchères. Les trois derniers empruntent un modèle et un son en attendant les leurs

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
  | 'lance' | 'soigne' | 'fouille' | 'porte' | 'panique' | 'a_terre' | 'mort'
  /** À bord. `conduit` : au volant. `passager` : assis ; il peut viser et tirer, `targetId` rempli. */
  | 'conduit' | 'passager';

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
  | { type: 'attendre' }
  /**
   * Va à la portière, force la serrure si besoin et monte à la première place libre.
   * Nombre : un `Vehicle`. Texte : `MapObject.id` d'une voiture garée de la carte.
   */
  | { type: 'monter'; vehicle: EntityId | string }
  | { type: 'descendre' }
  /** Au conducteur : suit les rues jusqu'à ce point. */
  | { type: 'conduire'; to: Vec2 };

export type FireMode = 'libre' | 'retenu';

export interface Unit {
  id: EntityId;
  faction: Faction;
  /** Rempli pour l'équipe, sinon null. */
  manId: EntityId | null;
  /** Rempli pour les autres, sinon null. */
  enemy: EnemyId | null;
  /** Son gang, null hors faction `gang`. Deux gangs différents sont ennemis. */
  gang: GangId | null;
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
  /** À bord de ce véhicule : `pos` et `heading` suivent le véhicule, écrits par `traffic`. null = à pied. */
  vehicleId: EntityId | null;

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

/**
 * V4. secours : conduit par `crime` (examine, relève, garde le ruban). gardien, detenu : par `justice`. cible : par `contracts`. `ai` ignore ces quatre rôles.
 * convoyeur : reste près de son fourgon. garde_corps : reste près de son chef. habitant : conduit par `npc`, `ai` l'ignore.
 */
export type AiRole = 'garde' | 'patrouille' | 'assaut' | 'police' | 'civil' | 'convoyeur' | 'garde_corps' | 'habitant'
  | 'secours' | 'gardien' | 'detenu' | 'cible'
  /** Gardien d'un hall d'immeuble, conduit par `npc`. `gardien` = gardien de prison, conduit par `justice`. */
  | 'concierge';

export interface AiState {
  role: AiRole;
  /** Sa rue : postes, rondes, front ; hors d'une rue à prendre, la plus proche (`query.nearestStreet`), qui peut être loin. À utiliser au lieu de `mission.streetId`, qui suit l'équipe en ville. */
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
   * relais : comme la planque, donné seulement s'il est ouvert. site : entrepôt ou bijouterie. commerce : racket.
   * evenement : événement de rue. livraison : camionnette à prendre, ou destination.
   */
  kind: 'planque' | 'epicerie' | 'local' | 'rue' | 'relais' | 'site' | 'commerce' | 'evenement' | 'livraison';
  /** `site`, `commerce` : identifiant du lieu. `evenement` : `StreetEvent.id` en texte. */
  ref?: string;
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
  /**
   * `sortie` : `streetId` = `map.hideout.streetId`, ou la rue d'un relais ouvert.
   * `vehicleId` : sortie en voiture, depuis la planque seulement, avec une voiture de `state.garage`.
   */
  | { type: 'start_mission'; kind: MissionKind; streetId: StreetId; manIds: EntityId[]; vehicleId?: EntityId }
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
  /** Sortie, au calme, un homme devant le commerçant. */
  | { type: 'racket'; shopId: ShopId; deal: 'menace' | 'protection' }
  /** Sortie, au calme : la camionnette attend devant le relais ou la planque. */
  | { type: 'start_delivery' }
  // traffic
  /** À envoyer quand les touches changent, pas à chaque image. Le conducteur doit être un homme de l'équipe. */
  | { type: 'drive'; vehicleId: EntityId; input: DriveInput }
  /** Klaxon de la voiture qu'il conduit. Pose `hornUntil` et émet l'événement `horn`. Refus `inutile` si le coup d'avant est trop récent. */
  | { type: 'horn'; vehicleId: EntityId }
  /** Réglage de conduite, à tout moment sauf au bilan. Refus `inutile` si c'est déjà le sien. */
  | { type: 'set_drive_style'; style: DriveStyle }
  // city
  /** Sortie, un homme sur place : payer le vendeur ou l'indic. */
  | { type: 'answer_event'; eventId: EntityId }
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
  | { type: 'claim_milestone'; milestoneId: MilestoneId }
  /** Planque, avec une voiture de `state.garage`. Maquiller demande le business garage. */
  | { type: 'disguise_vehicle'; vehicleId: EntityId }
  | { type: 'repair_vehicle'; vehicleId: EntityId }
  | { type: 'sell_vehicle'; vehicleId: EntityId }
  // V3 et V4 : détail dans `types-v3.ts` et `types-v4.ts`
  | V3Command
  | V4Command
  // Téléphone : `types-phone.ts`
  | PhoneCommand;

export type CommandType = Command['type'];
export type SimCommand = Extract<Command, { type: 'set_paused' | 'close_report' }>;
export type CombatCommand = Extract<Command, { type: 'order' | 'set_fire_mode' }>;
export type WorldCommand = Extract<Command, {
  type: 'start_mission' | 'extract' | 'pay_bribe' | 'call_men' | 'send_home' | 'defend_now' | 'racket' | 'start_delivery';
}>;
export type TrafficCommand = Extract<Command, { type: 'drive' | 'horn' | 'set_drive_style' }>;
export type CityCommand = Extract<Command, { type: 'answer_event' }>;
/** Celles d'`economy`, V2, `FinanceCommand` et `LegacyCommand`. */
export type EconomyCommand = Exclude<Command,
  SimCommand | CombatCommand | WorldCommand | TrafficCommand | CityCommand
  | PlayerCommand | SquadCommand | RemoteCommand | HomeCommand | VenueCommand | NpcCommand | PropertyCommand | ShakedownCommand
  | NavCommand | CrimeCommand | JusticeCommand | ContractCommand | TenancyCommand | PhoneCommand>;

/** Pourquoi une commande est refusée. L'interface en fait une phrase. */
export type RejectReason =
  | 'mauvaise_phase' | 'introuvable' | 'trop_cher' | 'verrouille' | 'niveau_max'
  | 'dortoir_plein' | 'homme_indisponible' | 'equipe_invalide' | 'rue_non_tenue'
  | 'rue_deja_tenue' | 'emplacement_occupe' | 'deja_construit' | 'pas_encore_disponible'
  | 'objet_incompatible' | 'objet_equipe' | 'personne_dans_la_zone' | 'plus_de_munitions'
  | 'equipe_hors_zone' | 'inutile'
  /** Ville : personne devant le lieu ; ennemis encore en alerte, ou action en cours. */
  | 'hors_de_portee' | 'pas_au_calme'
  /** Véhicules : plus de place à bord ; en feu ou épave ; le conducteur n'est pas de l'équipe. */
  | 'vehicule_plein' | 'vehicule_hors_service' | 'pas_au_volant'
  | V3RejectReason
  | V4RejectReason
  | PhoneRejectReason;

// ---------------------------------------------------------------------------
// Événements : sorties ponctuelles pour le rendu, l'interface, le son,
// et entre modules à l'intérieur d'un même pas.
// ---------------------------------------------------------------------------

export interface ShotImpact {
  /** Fin de la traçante. */
  to: Vec2;
  /** Ce qui est touché. `rien` : la balle se perd. */
  surface: 'corps' | 'couverture' | 'mur' | 'sol' | 'rien' | 'vehicule' | 'bouclier';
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
      type: 'melee'; attackerId: EntityId;
      /** null : un coup dans le vide. Il ne menace personne et ne donne pas l'alerte. */
      targetId: EntityId | null;
      weapon: HeldWeaponId;
      pos: Vec2; targetPos: Vec2; hit: boolean; damage: number;
    }
  | { type: 'thrown'; unitId: EntityId; accessory: AccessoryId; from: Vec2; to: Vec2; flightTime: number }
  | { type: 'fire_started'; fireId: EntityId; pos: Vec2; radius: number; duration: number }
  | { type: 'fire_ended'; fireId: EntityId; pos: Vec2 }
  | { type: 'smoke_started'; smokeId: EntityId; pos: Vec2; radius: number; duration: number }
  | { type: 'smoke_ended'; smokeId: EntityId; pos: Vec2 }
  /** Toute perte de vie, sauf le saignement continu. */
  | {
      type: 'unit_hit'; unitId: EntityId; faction: Faction; attackerId: EntityId | null;
      pos: Vec2; part: BodyPart; damage: number; hpLeft: number;
    }
  | { type: 'unit_suppressed'; unitId: EntityId; pos: Vec2; stress: number }
  | { type: 'unit_panicked'; unitId: EntityId; pos: Vec2 }
  /** `killerFaction` : camp du coupable au moment du coup, même s'il a quitté la carte ou n'est pas une unité. null : inconnu. */
  | { type: 'unit_down'; unitId: EntityId; faction: Faction; killerId: EntityId | null; killerFaction: Faction | null; pos: Vec2 }
  | { type: 'unit_died'; unitId: EntityId; faction: Faction; killerId: EntityId | null; killerFaction: Faction | null; pos: Vec2 }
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
      kind: 'repere' | 'recharge' | 'couverture' | 'contourne' | 'renforts' | 'fuite' | 'panique' | 'police'
        /** Vague 6 : tout le groupe recule ensemble (`GangData.habit`). */
        | 'repli' | 'repli_suite' | 'bond' | 'desordre';
    }
  /** `world` fait venir la vague s'il en reste. */
  | { type: 'reinforcements_called'; unitId: EntityId; pos: Vec2 }
  /** `world` fait monter la jauge. */
  | { type: 'witness_reported'; unitId: EntityId; pos: Vec2 }
  | { type: 'gang_broken'; streetId: StreetId; pos: Vec2 }
  /** Première apparition d'un chef pendant cette mission. */
  | { type: 'boss_engaged'; unitId: EntityId; districtId: DistrictId; pos: Vec2 }
  // --- traffic ---
  /** `stolen` : prise à quelqu'un. `seen` : un témoin l'a vu ; `world` fait monter la jauge. */
  | { type: 'vehicle_boarded'; vehicleId: EntityId; unitId: EntityId; seat: number; stolen: boolean; seen: boolean; pos: Vec2 }
  | { type: 'vehicle_left'; vehicleId: EntityId; unitId: EntityId; pos: Vec2 }
  | { type: 'lock_forced'; unitId: EntityId; pos: Vec2; duration: number }
  | { type: 'vehicle_hit'; vehicleId: EntityId; attackerId: EntityId | null; pos: Vec2; damage: number; hpLeft: number }
  /** Choc avec un décor ou un autre véhicule. `force` : 0 à 1. */
  | { type: 'vehicle_crashed'; vehicleId: EntityId; pos: Vec2; force: number }
  /** Un objet léger du décor vole. Mêmes valeurs que dans `traffic.knocked`. */
  | { type: 'object_knocked'; objectId: string; modelId: AssetId; at: Vec2; dir: number; speed: number }
  | { type: 'vehicle_burning'; vehicleId: EntityId; pos: Vec2; duration: number }
  | { type: 'vehicle_exploded'; vehicleId: EntityId; pos: Vec2; radius: number }
  /** Quelqu'un est renversé. Les blessures suivent par `unit_hit`. */
  | { type: 'unit_run_over'; unitId: EntityId; vehicleId: EntityId; driverId: EntityId | null; pos: Vec2; speed: number }
  | { type: 'horn'; vehicleId: EntityId; pos: Vec2 }
  /** Coup de frein ou dérapage audible. */
  | { type: 'skid'; vehicleId: EntityId; pos: Vec2; force: number }
  /** Le conducteur civil s'enfuit à pied, portière ouverte : `crowd` ajoute un passant qui fuit. */
  | { type: 'driver_fled'; vehicleId: EntityId; pos: Vec2 }
  | { type: 'vehicle_stored'; vehicleId: EntityId; model: VehicleId }
  /** Le chargement d'une voiture est perdu. detruite : elle a brûlé ou explosé. laissee : abandonnée. casse : vendue à la casse. */
  | { type: 'cargo_lost'; vehicleId: EntityId; model: VehicleId; goods: Good[]; materials: number; items: number; cause: 'detruite' | 'laissee' | 'casse'; pos: Vec2 }
  // --- crowd ---
  /** Un passant appelle la police : même effet que `witness_reported`, sans `Unit`. */
  | { type: 'crowd_reported'; walkerId: EntityId; pos: Vec2 }
  | { type: 'crowd_scared'; pos: Vec2; count: number }
  | { type: 'walker_promoted'; walkerId: EntityId; unitId: EntityId; reason: PromoteReason }
  | { type: 'reputation_changed'; districtId: DistrictId; reputation: number; delta: number; cause: ReputationCause }
  // --- city ---
  | { type: 'weather_changed'; from: WeatherId; to: WeatherId }
  | { type: 'street_event_started'; eventId: EntityId; kind: StreetEventId; streetId: StreetId; pos: Vec2 }
  | { type: 'street_event_ended'; eventId: EntityId; kind: StreetEventId; streetId: StreetId; success: boolean }
  | { type: 'clash_started'; streetId: StreetId; attacker: GangId; defender: GangId }
  | { type: 'clash_ended'; streetId: StreetId; winner: GangId }
  // --- world ---
  | { type: 'district_controlled'; districtId: DistrictId }
  | { type: 'district_lost'; districtId: DistrictId }
  | { type: 'relay_opened'; streetId: StreetId }
  | { type: 'alarm_started'; siteId: SiteId; pos: Vec2; duration: number }
  | { type: 'shop_deal'; shopId: ShopId; deal: 'menace' | 'protection'; accepted: boolean }
  /** Le commerçant protégé demande de l'aide avant `until`. */
  | { type: 'shop_called'; shopId: ShopId; until: number }
  | { type: 'shop_lost'; shopId: ShopId }
  | { type: 'mission_started'; kind: MissionKind; streetId: StreetId }
  | { type: 'mission_stage'; stage: MissionStage }
  | { type: 'objective_updated'; objectiveId: ObjectiveId; progress: number; target: number; done: boolean }
  | { type: 'unit_spawned'; unitId: EntityId; faction: Faction; pos: Vec2 }
  /** Sorti par la zone de fuite, ou enfui. */
  | { type: 'unit_left'; unitId: EntityId; faction: Faction; pos: Vec2 }
  | { type: 'reinforcements_arrived'; faction: 'gang' | 'police'; count: number; pos: Vec2 }
  | { type: 'container_opened'; containerId: EntityId; unitId: EntityId; pos: Vec2; loot: LootDrop }
  | { type: 'prop_added'; propId: EntityId; asset: AssetId; pos: Vec2 }
  | { type: 'heat_changed'; heat: number; delta: number; cause: 'tir' | 'mort' | 'temoin' | 'baisse' | 'pot_de_vin' | 'mission' | 'vol' | 'accident' | 'cambriolage' | 'corps' | 'arrestation' | 'secours' | 'evasion' }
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
  | { type: 'resources_changed'; delta: Resources; cause: 'recolte' | 'mission' | 'jalon' | 'achat' | 'salaires' | 'demontage' | 'vente' | 'blanchiment' | 'immobilier' | 'loyer' | 'amende' | 'contrat' | 'justice' | 'renseignement' | 'agence' }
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
  | { type: 'command_rejected'; command: Command; reason: RejectReason }
  // V3 et V4 : détail dans `types-v3.ts` et `types-v4.ts`
  | V3Event
  | V4Event
  // Téléphone : `types-phone.ts`
  | PhoneEvent;

/** touche : balle, coup ou voiture. temoin : il a vu l'équipe et va témoigner. vise : le joueur ou l'IA le vise. role : un événement en a besoin. */
export type PromoteReason = 'touche' | 'temoin' | 'vise' | 'role';
export type ReputationCause = 'civil_blesse' | 'vol' | 'racket' | 'aide' | 'defense' | 'rue_tenue' | 'chef' | 'temps' | 'meurtre' | 'cambriolage' | 'corps'
  | 'rumeur' | 'secours' | 'enterrement' | 'contrat' | 'locataire';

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
