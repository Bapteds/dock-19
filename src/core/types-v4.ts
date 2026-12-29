/**
 * Contrats de la V4. Seul `architecte` modifie ce fichier. Mêmes règles que `types.ts`, qui le réexporte :
 * toujours importer depuis `types.ts`. Qui écrit quoi : docs/ARCHITECTURE.md. Travail par agent : docs/V4-CONSIGNES.md.
 *
 * Temps : un champ `at`, `until`, `nextAt`... est un instant de `time.now`. Toutes les durées de la V4 (découverte, enquête,
 * deuil, peine, délai de contrat) sont en SECONDES de `time.now` dans les JSON, donc en minutes réelles de partie, pause exclue.
 * Jamais en jours de jeu, jamais l'heure réelle. Seuls les horaires des habitants et des cibles sont des heures de `clockOf`.
 */
import type {
  AssetId, Cell, CellRect, CharacterModelId, Cost, CoverLevel, DistrictId, EntityId, GangId, Man, Memo, OutfitId,
  QuarterTurn, Resident, StreetId, Vec2,
} from './types';

// ---------------------------------------------------------------------------
// Carte et navigation. Propriétaire : `src/core/nav`. Ouvert dès la vague 2, sans `V4_OPEN`.
// ---------------------------------------------------------------------------

/** Les voies de la vieille ville, dans l'ordre de `ROADS` (`world/plan.ts`), la place en dernier. Noms : `nav.json`. */
export const WAY_IDS = [
  'avenue_ouest', 'avenue_centrale', 'avenue_est',
  'rue_acacias', 'rue_moulin', 'rue_gare', 'grande_avenue', 'boulevard_lumiere', 'rue_casino', 'rue_conteneurs', 'rue_docks',
  'quai_brumes', 'place_marche',
] as const;
/** Celles des autres quartiers portent le nom de leur première rue en ligne : la liste entière est `map.ways`. */
export type WayId = string;
/** Carte : statique. `streetId` : la rue à prendre qui porte ce nom, null pour une avenue ou une transversale. */
export interface WayDef {
  id: WayId;
  name: string;
  kind: 'avenue' | 'rue' | 'quai' | 'place' | 'autoroute' | 'chemin';
  /** Chaussée et trottoirs. Avec `lines` : seulement le cadre. « Être sur cette voie » se lit toujours par `query.wayGap`. */
  band: CellRect;
  /** Sens de la voie, pour écrire son nom. Avec `lines` : le nom suit la ligne. */
  axis: 'x' | 'z';
  /** Rues en ligne : milieu de chaque morceau, et demi-largeur trottoirs compris. */
  lines?: { street: string; points: Vec2[]; half: number }[];
  streetId: StreetId | null;
  /** Aucune voiture n'y roule. */
  closed: boolean;
}

/** Carte : statique. Une porte d'un bâtiment. `map.entrances` en a au moins une par bâtiment, la principale d'abord. */
export interface EntranceDef {
  /** `<buildingId>` pour la principale, `<buildingId>:<n>` pour les autres. */
  id: string;
  buildingId: string;
  kind: 'principale' | 'arriere' | 'fenetre' | 'service';
  /** Point libre devant la porte, où mène l'itinéraire. */
  pos: Vec2;
  /** Direction de celui qui entre. */
  heading: number;
  wayId: WayId;
}

/** Nœud = coin de trottoir, passage piéton ou bout de voie. `wayId` : la voie suivie, null dans une ruelle ou une cour. */
export interface NavGraph { nodes: Vec2[]; links: { to: number; cost: number; wayId: WayId | null }[][] }
export type RouteMode = 'pied' | 'voiture';
export interface Route {
  mode: RouteMode;
  /** Du départ à l'arrivée, au moins deux points. */
  points: Vec2[];
  length: number;
  /** Dernière partie faite à pied : index dans `points` où l'on quitte la voiture. null à pied. */
  walkFrom: number | null;
}
/** Vers quoi mène l'itinéraire. */
export type NavTarget =
  | { type: 'point'; pos: Vec2 }
  | { type: 'batiment'; buildingId: string; entranceId: string | null }
  /** Homme de l'équipe : la destination le suit. */
  | { type: 'homme'; manId: EntityId }
  | { type: 'repere'; markerId: EntityId };

export const MARKER_ICONS = ['point', 'etoile', 'drapeau', 'maison', 'argent', 'danger', 'voiture', 'coeur'] as const;
export type MarkerIcon = (typeof MARKER_ICONS)[number];
/** Repère posé par le joueur, `nav.json` `markersMax` au plus. */
export interface MapMarker { id: EntityId; pos: Vec2; icon: MarkerIcon; note: string }

/** Où la police le cherche. Affichée seulement pendant une poursuite. */
export interface SearchZone { center: Vec2; radius: number; until: number }

/** Course en taxi. `nav` décide et fait payer, `traffic` conduit (`traffic/taxi.ts`). */
export interface TaxiRide {
  vehicleId: EntityId;
  /** vient : appelé, en route. attend : garé, il attend une adresse. roule : le joueur est à bord. */
  stage: 'vient' | 'attend' | 'roule';
  /** null tant que le joueur n'a pas dit où. */
  to: Vec2 | null;
  /** Payé en montant. 0 avant. */
  price: number;
  startedAt: number;
  /** « Passer le trajet » : `sim` joue `NAV.taxi.steps` pas ordinaires par mise à jour, jusqu'à l'arrivée (`rideTimeLeft`). */
  skipping: boolean;
}

export interface NavState {
  target: NavTarget | null;
  /** Recalculée par `stepNav`, jamais sauvegardée. */
  route: Route | null;
  markers: MapMarker[];
  /** Partie venue de la V3 : tout y était visible, tout reste connu. */
  allKnown: boolean;
  districts: DistrictId[];
  /** Bâtiments découverts en s'approchant, ou par un informateur. */
  places: string[];
  /** Pièces déjà vues : clé = bâtiment, valeur = index dans `rooms` du plan. */
  rooms: Record<string, number[]>;
  search: SearchZone | null;
  /** Absent, null : pas de taxi. */
  taxi?: TaxiRide | null;
  memo: Memo;
}

/** Filtres de la grande carte, mémorisés dans les réglages (`Settings.map`, `app/api.ts`). */
export const MAP_FILTER_IDS = ['equipe', 'biens', 'cibles', 'commerces', 'receleurs', 'garages', 'contrats', 'police'] as const;
export type MapFilterId = (typeof MAP_FILTER_IDS)[number];

/** Ce que la caméra d'une carte montre. `yaw` : 0 = nord en haut, sinon `renderer.cameraYaw()`. Voir `nav.toMap`. */
export interface MapView {
  /** Point du monde au centre. */
  center: Vec2;
  /** Pixels par mètre. */
  scale: number;
  yaw: number;
  width: number;
  height: number;
}

// ---------------------------------------------------------------------------
// Jour, nuit, météo. Propriétaire : `src/core/city`. Tout est déduit, sauf `WeatherState.wet`.
// ---------------------------------------------------------------------------

export type DayPhase = 'aube' | 'jour' | 'crepuscule' | 'nuit';
/** Ciel du moment, pour le rendu et l'interface. Donné par `city.skyOf(state)`, sans aucun tirage. */
export interface Sky {
  phase: DayPhase;
  /** Lumière du ciel nuages compris, 0 en pleine nuit, 1 sous un ciel dégagé. */
  light: number;
  /** Soleil, ou lune la nuit : hauteur 0 (horizon) à 1 (zénith), et angle au sol, même convention que `heading`. */
  sun: { height: number; heading: number };
  /** 0 à 1. */
  clouds: number;
  rain: number;
  mist: number;
  /** Force de l'orage. Les éclairs sont décidés par le rendu et le son, sans effet de jeu. */
  thunder: number;
  /** Sol mouillé, 0 sec à 1 trempé. */
  wet: number;
  /** Lampadaires, enseignes et fenêtres : 0 éteints, 1 allumés. */
  lamps: number;
  /** En degrés. */
  temperature: number;
}

// ---------------------------------------------------------------------------
// Journal et radio. Rangés dans `city.news`. Propriétaire : `src/core/city/news.ts`.
// ---------------------------------------------------------------------------

export const NEWS_KINDS = ['crime', 'disparition', 'enquete', 'proces', 'gang', 'ville', 'deces'] as const;
export type NewsKind = (typeof NEWS_KINDS)[number];
/** `news.json` `max` au plus. Le texte est écrit à la parution : le journal peut se tromper, pas changer d'avis. */
export interface NewsItem {
  id: EntityId;
  at: number;
  source: 'journal' | 'radio';
  kind: NewsKind;
  title: string;
  body: string;
  caseId: EntityId | null;
  streetId: StreetId | null;
}

// ---------------------------------------------------------------------------
// 400 habitants. Propriétaire : `src/core/npc` (dossier `people/`).
// ---------------------------------------------------------------------------

export const ACTIVITY_IDS = ['dort', 'chez_soi', 'travail', 'courses', 'bar', 'trajet', 'promenade', 'visite', 'deuil', 'absent'] as const;
export type ActivityId = (typeof ACTIVITY_IDS)[number];
export const LINK_KINDS = ['famille', 'voisin', 'collegue'] as const;
export type LinkKind = (typeof LINK_KINDS)[number];

/**
 * Un habitant : pur, tiré de la graine de son identifiant par `npc.personOf(state, id)`. Jamais sauvegardé.
 * Les 65 de la V3 en font partie et gardent leur identifiant `<homeId>:<rang>` ; les autres logent dans les étages, où l'on
 * n'entre pas : `<buildingId>/<logement>:<rang>`. Un remplaçant après un départ : même identifiant, suivi de `~<génération>`.
 */
export interface Person extends Resident {
  buildingId: string;
  /** Même valeur = ils vivent ensemble. */
  dwelling: string;
  /** Bâtiment où il travaille, null sans travail. */
  workplaceId: string | null;
  /** Bar ou commerce où il va, et heures habituelles : dans `scheduleOf`. */
  hauntId: string | null;
  /** Jour de repos dans la semaine de `CLOCK.weekDays` jours. */
  restDay: number;
}
export interface PersonLink { personId: string; kind: LinkKind }
/** Une ligne de l'emploi du temps d'un jour : heures de 0 à 24, `to` peut dépasser 24. */
export interface ScheduleSlot { from: number; to: number; activity: ActivityId; buildingId: string | null }
export interface Whereabouts {
  activity: ActivityId;
  /** Bâtiment où il est, null dehors. */
  buildingId: string | null;
  /** Où il est dehors, ou la porte du bâtiment. */
  pos: Vec2;
  /** En trajet : où il va. */
  to: Vec2 | null;
}

/** Ce qu'on sait, se souvient ou se raconte. */
export const FACT_KINDS = [
  'vol', 'menace', 'violence', 'meurtre', 'corps', 'aide', 'cadeau', 'racket', 'disparition', 'bruit', 'suspect', 'deuil',
  'salut',
] as const;
export type FactKind = (typeof FACT_KINDS)[number];
/** 8 au plus par habitant ; les moins marquants s'effacent (`weight`, puis `at`). */
export interface Memory {
  kind: FactKind;
  at: number;
  /** 0 à 1, baisse avec le temps (`memory.fadePerMinute`). */
  weight: number;
  /** Le joueur est en cause. */
  aboutPlayer: boolean;
  /** Autre personne concernée. */
  personId: string | null;
  caseId: EntityId | null;
  /** 0 : vu de ses yeux. Sinon, nombre de bouches par lesquelles c'est passé. */
  hops: number;
}
/** Ce qui a changé chez un habitant. Absent de `people.list` : rien n'a changé, il ne pèse rien dans la sauvegarde. */
export interface PersonState {
  memories: Memory[];
  /** -100 (terreur, haine) à 100 (respect). */
  opinion: number;
  fate: 'vivant' | 'mort' | 'disparu' | 'parti' | 'hopital' | 'prison';
  /** Instant du dernier changement de `fate`. */
  since: number;
  /** Fin de `hopital`, `prison`, ou arrivée d'un remplaçant. null : pas prévu. */
  until: number | null;
  /** Remplacé tant de fois. */
  generation: number;
  /** Porte le deuil jusqu'à cet instant, 0 sinon. */
  mourningUntil: number;
}
/** Un fait qui circule de lien en lien. `people.json` `rumors.max` au plus. */
export interface Rumor {
  id: EntityId;
  kind: FactKind;
  at: number;
  /** Où il est né. null : hors d'un quartier, hors d'une rue à prendre. */
  districtId: DistrictId | null;
  streetId: StreetId | null;
  aboutPlayer: boolean;
  personId: string | null;
  caseId: EntityId | null;
  /** 1 fidèle, baisse à chaque passage. Sous le seuil, il se trompe de coupable. */
  truth: number;
  /** Combien l'ont entendu, et prochain passage. */
  heard: number;
  nextAt: number;
  /** Ce qu'il devient. */
  effect: 'peur' | 'respect' | 'police';
}
export interface PeopleState {
  /** Clé = `Person.id` sans génération. Seulement ceux qui ont changé. */
  list: Record<string, PersonState>;
  rumors: Rumor[];
  /** Prochain habitant à mettre à jour : quelques-uns par pas, jamais tous. */
  cursor: number;
  memo: Memo;
}

// ---------------------------------------------------------------------------
// Crimes, découverte, secours, enquêtes. Propriétaire : `src/core/crime`.
// ---------------------------------------------------------------------------

export const CRIME_KINDS = ['meurtre', 'agression', 'cambriolage', 'braquage', 'vol_voiture', 'incendie', 'enlevement'] as const;
export type CrimeKind = (typeof CRIME_KINDS)[number];

/**
 * Chaîne de découverte d'un mort sans témoin, dans l'ordre. `signes` : téléphone, lumière, chien. `signalement` : la police force
 * la porte. `trouve` : le corps est vu et la police prévenue. Un collègue ou un proche qui entre passe directement à `trouve`.
 */
export const DISCOVERY_STAGES = ['silence', 'signes', 'collegue', 'proche', 'voisins', 'signalement', 'trouve'] as const;
export type DiscoveryStage = (typeof DISCOVERY_STAGES)[number];
/** Porte du lieu quand un visiteur arrive : pèse sur sa chance d'entrer. `cle` : il a la sienne. */
export const DOOR_STATES = ['fermee', 'cle', 'ouverte', 'forcee'] as const;
export type DoorState = (typeof DOOR_STATES)[number];
/** Gestes qui font gagner du temps. Chacun une fois, sur place. Déplacer le corps passe par `carry_body`. */
export const GESTURE_IDS = ['eteindre', 'fermer', 'courrier', 'message'] as const;
export type GestureId = (typeof GESTURE_IDS)[number];

export const TRACE_KINDS = ['vitre', 'porte', 'impact', 'douille', 'sang', 'feu', 'epave'] as const;
export type TraceKind = (typeof TRACE_KINDS)[number];
/** Trace visible au sol ou sur un mur. `crime.json` `traces.max` au plus, les plus anciennes effacées d'abord. */
export interface Trace {
  id: EntityId;
  kind: TraceKind;
  pos: Vec2;
  heading: number;
  buildingId: string | null;
  /** Appartement, comme `CaseFile.homeId` : `buildingId` reste l'immeuble. */
  homeId?: string;
  /** Dehors : la pluie l'efface (`city.washRate`). */
  outside: boolean;
  at: number;
  /** 0 à 1, retirée à 0. */
  strength: number;
  /** Réparée à cet instant, null tant que personne ne s'en occupe. */
  fixedAt: number | null;
  caseId: EntityId | null;
}

export const CLUE_KINDS = ['temoin', 'camera', 'arme', 'voiture', 'objet_revendu', 'corps', 'trace', 'vetement', 'telephone'] as const;
export type ClueKind = (typeof CLUE_KINDS)[number];
export interface Clue {
  id: EntityId;
  kind: ClueKind;
  at: number;
  /** 0 à 100 : ce qu'il ajoute au dossier. */
  strength: number;
  /** Perdu à cet instant s'il n'a pas été relevé. null : ne s'efface pas. */
  until: number | null;
  /** Relevé par l'enquête : il compte. */
  collected: boolean;
  /** Connu du joueur : lui seul s'affiche. */
  known: boolean;
  /** temoin : `Person.id` ou `Walker`/`Unit` en texte. arme : id de l'objet. voiture : plaque. objet_revendu : receleur. */
  ref: string | null;
  /** Phrase à afficher. */
  label: string;
  /** Ce que le joueur en a fait, une seule fois. */
  action: CaseActionId | null;
}

export const INSPECTOR_TEMPERS = ['acharne', 'corruptible', 'methodique'] as const;
export type InspectorTemper = (typeof INSPECTOR_TEMPERS)[number];
export interface Inspector {
  id: EntityId;
  name: string;
  temper: InspectorTemper;
  /** Ce qu'il sait du joueur d'une affaire à l'autre, 0 à 100. */
  grudge: number;
  /** Payé jusqu'à cet instant. */
  boughtUntil: number;
}

export const CASE_ACTION_IDS = ['intimider', 'payer', 'jeter_arme', 'repeindre', 'accuser', 'corrompre'] as const;
export type CaseActionId = (typeof CASE_ACTION_IDS)[number];

/** Ce qui s'est passé, dans l'ordre : le joueur peut remonter la chaîne et savoir qui a appelé et pourquoi. */
export interface CaseStep {
  at: number;
  what: DiscoveryStage | GestureId | EmergencyKind | 'crime' | 'disparition' | 'indice' | 'suspect' | 'mandat' | 'perquisition' | 'arrestation' | 'classe';
  personId: string | null;
  text: string;
  known: boolean;
}

/**
 * Un crime = un seul dossier, de l'acte au jugement. 15 actifs au plus, les plus anciens deviennent des `CaseSummary`.
 * cache -> signale (secours en route) -> enquete -> mandat -> juge | classe. disparition : `enquete` sans corps.
 */
export interface CaseFile {
  id: EntityId;
  kind: CrimeKind;
  status: 'cache' | 'signale' | 'enquete' | 'mandat' | 'juge' | 'classe';
  at: number;
  pos: Vec2;
  streetId: StreetId | null;
  buildingId: string | null;
  /** Appartement : `buildingId` reste l'immeuble, et `pos.level` son étage. */
  homeId?: string;
  victim: { name: string; personId: string | null } | null;
  /** Corps dans `npc.bodies`, null s'il n'y en a pas ou plus. */
  bodyId: EntityId | null;
  /** Vérité, jamais affichée : de la main du joueur ou de l'un des siens. */
  byPlayer: boolean;
  manIds: EntityId[];
  /** La recherche immédiate a déjà puni ce crime sur le moment : il n'en ajoute plus. */
  heatPaid: boolean;
  discovery: {
    stage: DiscoveryStage;
    /** Prochaine étape. null : plus rien à découvrir. */
    nextAt: number | null;
    /** Habitant qui jouera ou a joué l'étape. */
    byId: string | null;
    gestures: GestureId[];
    door: DoorState;
    /**
     * Chance que ce visiteur entre, trouve le corps et prévienne la police aussitôt, 0 à 1. Écrite par `crime.enterChance` à la
     * programmation de l'étape, tirée une fois par `ctx.rng` quand il arrive. 0 hors des étapes `collegue` et `proche`.
     */
    enterChance: number;
    /** Corps introuvable : avis de recherche au lieu d'une découverte. */
    missing: boolean;
  };
  steps: CaseStep[];
  clues: Clue[];
  inspectorId: EntityId | null;
  /** Avancement contre le joueur, 0 à 100. À 100 : mandat. */
  progress: number;
  /** Prochaine avancée de l'enquête. */
  nextAt: number | null;
  suspects: { name: string; gang: GangId | null; isPlayer: boolean; weight: number }[];
  /** Un contact en a informé le joueur : le dossier s'affiche. */
  known: boolean;
  warrant: { propertyId: string | null; at: number; done: boolean } | null;
  /** Après la découverte : porte scellée, fleurs, enterrement, logement vidé, commerce fermé. 0 : pas prévu ou fini. */
  aftermath: { sealedUntil: number; flowersUntil: number; funeralAt: number; emptiedAt: number; closedUntil: number };
  memo: Memo;
}
/** Affaire finie ou trop ancienne. `crime.json` `cases.archive` au plus. */
export interface CaseSummary {
  id: EntityId;
  kind: CrimeKind;
  at: number;
  endedAt: number;
  streetId: StreetId | null;
  /** Écrit quand `streetId` est null : de quoi nommer l'endroit. */
  pos?: Vec2;
  victim: string | null;
  outcome: 'classe' | 'relaxe' | 'amende' | 'peine' | 'oublie' | 'autre_coupable';
  byPlayer: boolean;
  /** Gardé du dossier, s'il y était : `voie` (lieu exact d'un gros coup) et `coup`. Absent des affaires classées avant. */
  memo?: CaseFile['memo'];
}

export const EMERGENCY_KINDS = ['ambulance', 'police', 'inspecteur', 'technique', 'pompiers', 'depanneuse'] as const;
export type EmergencyKind = (typeof EMERGENCY_KINDS)[number];
/** Un véhicule de secours et son équipage. Loin du joueur, seules les heures comptent ; près de lui, il existe vraiment. */
export interface EmergencyCall {
  id: EntityId;
  kind: EmergencyKind;
  caseId: EntityId | null;
  pos: Vec2;
  calledBy: string | null;
  /** route -> sur_place -> repart -> retiré. */
  status: 'route' | 'sur_place' | 'repart';
  arrivesAt: number;
  leavesAt: number;
  /** Réel, pendant une sortie du personnage. */
  vehicleId: EntityId | null;
  unitIds: EntityId[];
  /** Homme ou blessé à examiner. */
  patientId: EntityId | null;
}
export interface CrimeState {
  cases: CaseFile[];
  archive: CaseSummary[];
  traces: Trace[];
  calls: EmergencyCall[];
  inspectors: Inspector[];
  /** Vêtements tachés : effacé en se changeant ou en se lavant. */
  stain: { outfit: OutfitId; at: number; caseId: EntityId | null } | null;
  /** Armes déjà servies dans une affaire. Clé = id de l'objet, valeur = dossiers. */
  weapons: Record<string, EntityId[]>;
  memo: Memo;
}

// ---------------------------------------------------------------------------
// Procès et prison. Propriétaire : `src/core/justice`.
// ---------------------------------------------------------------------------

/** Commissariat et tribunal : dans un bâtiment existant. Prison : sur le bassin du port, murs posés par le code. */
export const CIVIC_IDS = ['commissariat', 'tribunal', 'prison'] as const;
export type CivicId = (typeof CIVIC_IDS)[number];
/** Carte : statique, `map.civics`. Joué à sa vraie place dans la grille, comme les maisons de la V3. */
export interface CivicDef {
  id: CivicId;
  name: string;
  /** null pour la prison : elle n'a pas de modèle de bâtiment. */
  buildingId: string | null;
  streetId: StreetId;
  /** Murs compris, puis sans les murs. */
  rect: CellRect;
  interior: CellRect;
  door: Cell;
  doorOutside: Vec2;
}
export const CIVIC_ROOM_IDS = [
  'accueil', 'bureaux', 'interrogatoire', 'garde_a_vue', 'salle_audience', 'attente',
  'cellules', 'refectoire', 'cour', 'parloir', 'atelier_prison', 'infirmerie_prison', 'poste_garde',
] as const;
export type CivicRoomId = (typeof CIVIC_ROOM_IDS)[number];
/** Plan rendu par `world.civicLayout(id)` : pur, jamais sauvegardé. Lu par la grille, le rendu et la carte. */
export interface CivicLayout {
  civicId: CivicId;
  rooms: { room: CivicRoomId; rect: CellRect }[];
  walls: Cell[];
  doors: { cell: Cell; axis: 'x' | 'z' }[];
  furniture: { index: number; asset: AssetId; rect: CellRect; rot: QuarterTurn; cover: CoverLevel }[];
  /** joueur : où il commence. */
  spots: { pos: Vec2; heading: number; use: 'joueur' | 'garde' | 'detenu' | 'juge' | 'avocat' | 'public' | 'lit' | 'telephone' | 'sortie' }[];
}

export const LAWYER_IDS = ['commis', 'habitue', 'tenor'] as const;
export type LawyerId = (typeof LAWYER_IDS)[number];
/** Les trois questions, dans l'ordre, et les réponses possibles. Effets et conditions : `justice.json`. */
export const TRIAL_STEPS = ['defense', 'preuve', 'parole'] as const;
export type TrialStep = (typeof TRIAL_STEPS)[number];
export const TRIAL_CHOICES = {
  defense: ['nier', 'accuser_rival', 'negocier'],
  preuve: ['contester', 'temoin_favorable', 'garder_silence'],
  parole: ['regrets', 'defi', 'influence'],
} as const satisfies Record<TrialStep, readonly string[]>;
export type TrialChoice = (typeof TRIAL_CHOICES)[TrialStep][number];
export type Verdict = 'relaxe' | 'amende' | 'peine';
export interface Trial {
  caseIds: EntityId[];
  lawyer: LawyerId;
  /** Force de l'accusation, 0 à 100, tirée des indices relevés. */
  charge: number;
  choices: TrialChoice[];
  /** null tant que les trois réponses ne sont pas données. */
  verdict: Verdict | null;
  /** Amende (20 % de la fortune au plus) ou fin de la peine. */
  fine: number;
  until: number;
}
export const PRISON_ACT_IDS = ['parler', 'aider', 'defier', 'travailler', 'telephoner', 'recruter', 'preparer_evasion', 's_evader'] as const;
export type PrisonActId = (typeof PRISON_ACT_IDS)[number];
export interface Inmate {
  id: EntityId;
  name: string;
  model: CharacterModelId;
  gang: GangId | null;
  /** -100 à 100. Allié au-dessus du seuil de `justice.json`. */
  relation: number;
  /** Homme rare à recruter, null sinon. */
  recruit: Man | null;
}
export interface PrisonState {
  since: number;
  until: number;
  /** Séance jouée en ce moment. Fausse : il attend, ou passe la peine en accéléré. */
  playing: boolean;
  respect: number;
  inmates: Inmate[];
  /** Préparation de l'évasion, 0 à 100. */
  escape: number;
  /** Prochain appel à l'équipe possible. */
  phoneAt: number;
  memo: Memo;
}
export interface JusticeState {
  trial: Trial | null;
  prison: PrisonState | null;
  /** Casier : 20 au plus. */
  record: { at: number; verdict: Verdict; kinds: CrimeKind[] }[];
  /** Évadé : recherché jusqu'à cet instant. */
  fugitiveUntil: number;
  memo: Memo;
}

// ---------------------------------------------------------------------------
// Contrats et vengeances. Propriétaire : `src/core/contracts`.
// ---------------------------------------------------------------------------

export const CLIENT_IDS = ['armateur', 'avocate', 'veuve', 'promoteur', 'inconnu'] as const;
export type ClientId = (typeof CLIENT_IDS)[number];
export const TARGET_KINDS = ['chef_de_gang', 'affairiste', 'traitre', 'temoin'] as const;
export type TargetKind = (typeof TARGET_KINDS)[number];
export const CONTRACT_GOALS = ['eliminer', 'faire_peur', 'voler', 'enlever_preuve', 'ramener', 'faire_partir'] as const;
export type ContractGoal = (typeof CONTRACT_GOALS)[number];
export const APPROACH_IDS = ['discrete', 'frontale', 'indirecte'] as const;
export type ApproachId = (typeof APPROACH_IDS)[number];
/** Ce que l'observation ou un renseignement apprend sur la cible. */
export const TARGET_FACTS = ['routine', 'gardes', 'faiblesse'] as const;
export type TargetFact = (typeof TARGET_FACTS)[number];
export const WEAKNESS_IDS = ['seul_le_soir', 'garde_corruptible', 'peur_du_scandale', 'dettes', 'voiture_isolee', 'confiance_aveugle'] as const;
export type WeaknessId = (typeof WEAKNESS_IDS)[number];

export interface ContractTarget {
  kind: TargetKind;
  name: string;
  model: CharacterModelId;
  gang: GangId | null;
  /** Où il est selon l'heure, comme un habitant. */
  routine: { from: number; to: number; buildingId: string; pos: Vec2 }[];
  guards: number;
  weakness: WeaknessId;
}
export interface Contract {
  id: EntityId;
  /** Contrat écrit de `contracts.json`, null si généré. */
  templateId: string | null;
  clientId: ClientId;
  goal: ContractGoal;
  title: string;
  brief: string;
  target: ContractTarget;
  streetId: StreetId;
  reward: Cost;
  /** Payé en argent sale. */
  dirty: number;
  /** propose -> accepte -> reussi | echoue | trahi. Refusé ou passé : retiré. */
  status: 'propose' | 'accepte' | 'reussi' | 'echoue' | 'trahi';
  /** Fin de l'offre tant qu'il est `propose`, fin du délai ensuite. */
  until: number;
  /** Au choix du joueur, change tant que rien n'est commencé. */
  approach: ApproachId | null;
  known: TargetFact[];
  /** 0 à 1, selon le but et l'approche. */
  progress: number;
  /** Cible et gardes, quand ils sont dans la scène. */
  unitIds: EntityId[];
  /** Où rendre compte, ramener la cible ou la preuve. */
  dropoff: Vec2 | null;
  memo: Memo;
}
export interface ClientState { relation: number; done: number; failed: number; betrayed: boolean; nextAt: number }

export const VENGEANCE_KINDS = ['denonciation', 'embuscade', 'tueur', 'alliance'] as const;
export type VengeanceKind = (typeof VENGEANCE_KINDS)[number];
export const VENGEANCE_ANSWERS = ['payer', 'expliquer', 'proteger', 'eloigner'] as const;
export type VengeanceAnswer = (typeof VENGEANCE_ANSWERS)[number];
/** 2 actives au plus. Un avertissement précède toujours l'attaque. */
export interface Vengeance {
  id: EntityId;
  kind: VengeanceKind;
  personId: string | null;
  name: string;
  /** Lien avec le mort. */
  link: LinkKind;
  caseId: EntityId | null;
  /** colere -> avertissement -> attaque, puis retirée. Réglée avant l'attaque : retirée aussi. */
  stage: 'colere' | 'avertissement' | 'attaque';
  warning: 'regard' | 'message' | 'voiture' | null;
  /** Prochaine étape. */
  nextAt: number;
  answers: VengeanceAnswer[];
  unitIds: EntityId[];
  memo: Memo;
}
export interface ContractsState {
  list: Contract[];
  clients: Record<ClientId, ClientState>;
  /** Contrats écrits déjà proposés. */
  seen: string[];
  vengeances: Vengeance[];
  /** Prochaine proposition. */
  nextOfferAt: number;
  history: { title: string; outcome: 'reussi' | 'echoue' | 'refuse' | 'trahi'; endedAt: number; money: number }[];
  memo: Memo;
}

// ---------------------------------------------------------------------------
// Squat, locataires, agence. Propriétaire : `src/core/property`. Champs ajoutés à `PropertyState`, `Tenant`, `EstateState`.
// ---------------------------------------------------------------------------

export const SQUAT_STAGES = ['vide', 'nettoye', 'amenage', 'confortable'] as const;
export type SquatStage = (typeof SQUAT_STAGES)[number];
export const OCCUPANT_ANSWERS = ['negocier', 'expulser', 'garder'] as const;
export type OccupantAnswer = (typeof OCCUPANT_ANSWERS)[number];
/** `PropertyState.squat`, null si le bien n'est pas squatté. */
export interface SquatState {
  stage: SquatStage;
  /** Travaux en cours : fin. 0 : aucun. */
  worksUntil: number;
  /** Électricité piratée. */
  power: boolean;
  /** Gens déjà là : 0 une fois partis, ou `kept`. */
  occupants: number;
  kept: boolean;
}
export const TENANT_ROLES = ['informateur', 'recrue', 'temoin'] as const;
export type TenantRole = (typeof TENANT_ROLES)[number];
export const TENANT_SERVICES = ['reparation', 'delai', 'cadeau', 'demande'] as const;
export type TenantService = (typeof TENANT_SERVICES)[number];

// ---------------------------------------------------------------------------
// Prestige. Propriétaire : `src/core/economy/legacy.ts`. Seul bloc gardé tel quel en changeant de ville.
// ---------------------------------------------------------------------------

export const UPGRADE_IDS = [
  'capital', 'relations', 'nom_connu', 'planque_prete', 'armes_cachees',
  'langue_deliee', 'doigts_de_fee', 'reseau_receleurs', 'comptable', 'notaire',
  'avocat_fidele', 'contact_police', 'garage_discret', 'vieille_garde', 'memoire_des_rues',
] as const;
export type UpgradeId = (typeof UPGRADE_IDS)[number];
/** Ce qu'une amélioration change. Effet et valeur : `prestige.json`, lus par `economy.legacyBonus(state, effet)`. */
export const LEGACY_EFFECTS = [
  'argent_depart', 'reputation_depart', 'influence', 'pieces_depart', 'arme_depart',
  'suspicion_temoin', 'effraction', 'prix_receleur', 'blanchiment', 'prix_biens',
  'prix_avocat', 'info_enquete', 'places_garage', 'loyaute', 'carte_connue',
] as const;
export type LegacyEffect = (typeof LEGACY_EFFECTS)[number];
export interface LegacyState {
  /** Villes quittées. Chacune rend la suivante plus dure (`economy.hardness`). */
  prestiges: number;
  /** Points de réputation permanents non dépensés, et total gagné. */
  points: number;
  earned: number;
  upgrades: UpgradeId[];
  /** Temps de jeu des villes précédentes. */
  timePlayed: number;
  /** Règle de départ sous laquelle la partie joue. Absent : partie d'avant la grande ville, à examiner une fois à la lecture. */
  rule?: 2;
  /** Elle remplissait l'ancienne règle à la mise à jour : le droit de partir lui reste, jusqu'au départ. */
  oldRight?: true;
  memo: Memo;
}

// ---------------------------------------------------------------------------
// Commandes de la V4, par module
// ---------------------------------------------------------------------------

export type NavCommand =
  /** null : effacer la destination. */
  | { type: 'set_target'; target: NavTarget | null }
  /** `id` null : nouveau repère. Sinon, il remplace celui-ci. */
  | { type: 'set_marker'; id: EntityId | null; pos: Vec2; icon: MarkerIcon; note: string }
  | { type: 'remove_marker'; id: EntityId }
  /** Un informateur, au téléphone : révèle les lieux d'un quartier. */
  | { type: 'buy_intel'; districtId: DistrictId }
  /** Sans `vehicleId` : au téléphone, un taxi libre vient. Avec : celui-ci, qui passe tout près, s'arrête. */
  | { type: 'call_taxi'; vehicleId?: EntityId }
  /** À côté du taxi qui attend : payer, monter, partir. `to` : un lieu déjà découvert. */
  | { type: 'take_taxi'; to: NavTarget }
  | { type: 'skip_ride' }
  /** Le renvoyer, ou descendre au prochain arrêt possible. Payé, c'est payé. */
  | { type: 'leave_taxi' };

export type CrimeCommand =
  /** Sur le lieu du crime, à la main. */
  | { type: 'scene_gesture'; caseId: EntityId; gesture: GestureId }
  /** À la planque ou dans un bien : plus de vêtements tachés. */
  | { type: 'wash_clothes' }
  /** `clueId` : indice visé, null pour `corrompre` et `accuser`. `gang` : `accuser` seulement. */
  | { type: 'case_action'; caseId: EntityId; clueId: EntityId | null; action: CaseActionId; gang: GangId | null };

export type JusticeCommand =
  /** Arrêté avec un dossier : choisir l'avocat ouvre le procès. */
  | { type: 'open_trial'; lawyer: LawyerId }
  | { type: 'trial_choice'; choice: TrialChoice }
  /** Fin du procès : payer l'amende, partir libre ou en prison. */
  | { type: 'close_trial' }
  /** Jouer une séance, et l'arrêter. */
  | { type: 'enter_prison' }
  | { type: 'leave_prison' }
  | { type: 'prison_act'; act: PrisonActId; inmateId: EntityId | null }
  /** Passer la peine en accéléré : la ville avance, sans lui. */
  | { type: 'serve_time' };

export type ContractCommand =
  | { type: 'accept_contract'; contractId: EntityId }
  | { type: 'refuse_contract'; contractId: EntityId }
  | { type: 'set_approach'; contractId: EntityId; approach: ApproachId }
  /** cible : la prévenir. commanditaire : garder pour soi ce qu'il voulait. */
  | { type: 'betray_contract'; contractId: EntityId; who: 'cible' | 'commanditaire' }
  /** Sur place, au `dropoff`. */
  | { type: 'close_contract'; contractId: EntityId }
  | { type: 'answer_vengeance'; vengeanceId: EntityId; answer: VengeanceAnswer };

/** Traitées par `src/core/property` avec les 12 de la V3. */
export type TenancyCommand =
  | { type: 'squat_works'; propertyId: string }
  | { type: 'squat_power'; propertyId: string }
  | { type: 'squat_occupants'; propertyId: string; answer: OccupantAnswer }
  /** Part du loyer normal, dans les bornes d'`estate.json` `lease`. */
  | { type: 'set_rent'; propertyId: string; share: number }
  | { type: 'tenant_service'; propertyId: string; service: TenantService }
  | { type: 'set_agency'; active: boolean };

export type LegacyCommand =
  | { type: 'buy_upgrade'; upgradeId: UpgradeId }
  /** Planque : quitter la ville. 2 hommes et 1 objet au plus. `sim` repart d'une partie neuve. */
  | { type: 'leave_city'; manIds: EntityId[]; itemId: EntityId | null };

/** Tout sauf `NavCommand` est refusé (`verrouille`) tant que `V4_OPEN` est faux. */
export type V4Command = NavCommand | CrimeCommand | JusticeCommand | ContractCommand | TenancyCommand | LegacyCommand;

/** Ajoutées à `RejectReason`. */
export type V4RejectReason =
  | 'reperes_pleins' | 'deja_connu'
  /** Prison, procès, geste ou contrat : ce n'est pas le moment. */
  | 'trop_tard' | 'relation_insuffisante' | 'respect_insuffisant'
  | 'points_insuffisants' | 'conditions_non_remplies';

// ---------------------------------------------------------------------------
// Événements de la V4
// ---------------------------------------------------------------------------

export type V4Event =
  // --- nav ---
  | { type: 'target_changed'; target: NavTarget | null }
  | { type: 'target_reached'; pos: Vec2 }
  | { type: 'place_found'; buildingId: string; pos: Vec2 }
  | { type: 'district_found'; districtId: DistrictId; byIntel: boolean }
  /** `perdu` : volé, détruit, ou son chauffeur a fui. `arrive` : le joueur est descendu à destination. */
  | { type: 'taxi_changed'; stage: TaxiRide['stage'] | 'arrive' | 'renvoye' | 'perdu'; vehicleId: EntityId; pos: Vec2 }
  // --- city ---
  | { type: 'day_phase'; phase: DayPhase; day: number }
  | { type: 'news_published'; news: NewsItem }
  // --- npc/people ---
  | { type: 'person_fate'; personId: string; fate: PersonState['fate']; caseId: EntityId | null }
  | { type: 'rumor_spread'; rumorId: EntityId; kind: FactKind; districtId: DistrictId; effect: Rumor['effect']; aboutPlayer: boolean; caseId: EntityId | null }
  /** Un habitant fait une étape de la découverte sous les yeux du joueur, ou offre un verre, ferme ses volets... */
  | { type: 'person_acts'; personId: string; pos: Vec2; act: 'sonne' | 'interroge' | 'regarde' | 'appelle' | 'pleure' | 'offre' | 'evite' | 'ferme' }
  // --- crime ---
  | { type: 'case_opened'; caseId: EntityId; kind: CrimeKind; pos: Vec2 }
  | { type: 'case_step'; caseId: EntityId; stage: DiscoveryStage; personId: string | null; pos: Vec2 }
  | { type: 'case_reported'; caseId: EntityId; by: string | null; pos: Vec2 }
  | { type: 'case_known'; caseId: EntityId }
  | { type: 'case_progress'; caseId: EntityId; progress: number; clueId: EntityId | null }
  | { type: 'case_action_done'; caseId: EntityId; action: CaseActionId; success: boolean }
  | { type: 'warrant_issued'; caseId: EntityId; propertyId: string | null; at: number }
  | { type: 'property_searched'; caseId: EntityId; propertyId: string | null; found: boolean }
  | { type: 'case_closed'; summary: CaseSummary }
  | { type: 'trace_added'; trace: Trace }
  | { type: 'trace_removed'; traceId: EntityId }
  | { type: 'stain_changed'; stained: boolean }
  | { type: 'emergency_called'; callId: EntityId; kind: EmergencyKind; pos: Vec2; arrivesAt: number }
  | { type: 'emergency_arrived'; callId: EntityId; kind: EmergencyKind; pos: Vec2 }
  | { type: 'emergency_left'; callId: EntityId; kind: EmergencyKind; pos: Vec2 }
  | { type: 'emergency_attacked'; callId: EntityId; kind: EmergencyKind; pos: Vec2 }
  | { type: 'funeral_started'; caseId: EntityId; pos: Vec2; until: number }
  // --- justice ---
  | { type: 'trial_opened'; caseIds: EntityId[]; charge: number }
  | { type: 'trial_ended'; verdict: Verdict; fine: number; until: number }
  | { type: 'prison_changed'; what: 'entree' | 'seance' | 'fin_seance' | 'sortie' | 'evasion' | 'evasion_ratee' }
  | { type: 'prison_acted'; act: PrisonActId; inmateId: EntityId | null; success: boolean }
  // --- contracts ---
  | { type: 'contract_offered'; contractId: EntityId; clientId: ClientId }
  | { type: 'contract_changed'; contractId: EntityId; status: Contract['status'] | 'refuse' | 'expire' }
  | { type: 'target_fact'; contractId: EntityId; fact: TargetFact }
  | { type: 'client_changed'; clientId: ClientId; relation: number; delta: number }
  | { type: 'vengeance_warned'; vengeanceId: EntityId; kind: VengeanceKind; name: string; warning: NonNullable<Vengeance['warning']>; pos: Vec2 | null }
  | { type: 'vengeance_struck'; vengeanceId: EntityId; kind: VengeanceKind; pos: Vec2 | null }
  | { type: 'vengeance_settled'; vengeanceId: EntityId; answer: VengeanceAnswer | null }
  // --- property ---
  | { type: 'squat_changed'; propertyId: string; stage: SquatStage; what: 'travaux' | 'fini' | 'courant' | 'occupants' }
  | { type: 'rent_missed'; propertyId: string; amount: number }
  | { type: 'tenant_role'; propertyId: string; role: TenantRole }
  | { type: 'agency_changed'; active: boolean }
  // --- economy ---
  | { type: 'upgrade_bought'; upgradeId: UpgradeId }
  /** La partie a changé de ville : tout ce qui garde une référence dans l'ancien état doit être refait. */
  | { type: 'city_left'; prestiges: number; points: number };

// ---------------------------------------------------------------------------
// Appels entre modules : ce que l'un demande à l'autre, sans connaître son état
// ---------------------------------------------------------------------------

/** Ouvre un dossier : `crime.openCase(ctx, report)`. Un même crime signalé deux fois rend le même dossier. */
export interface CrimeReport {
  kind: CrimeKind;
  pos: Vec2;
  buildingId: string | null;
  victim: { name: string; personId: string | null } | null;
  bodyId: EntityId | null;
  byPlayer: boolean;
  manIds: EntityId[];
  /** Quelqu'un l'a vu ou entendu : signalé tout de suite. */
  seen: boolean;
  /** `heat_changed` a déjà compté ce crime. */
  heatPaid: boolean;
}
/** Un fait que quelqu'un apprend : `npc.tell(ctx, fact)`. Crée un souvenir, puis une rumeur s'il est marquant. */
export interface Fact {
  kind: FactKind;
  /** Ceux qui l'ont vécu ou vu. Vide : tout le voisinage de `pos`. */
  personIds: string[];
  pos: Vec2;
  /** 0 à 1. */
  weight: number;
  aboutPlayer: boolean;
  /** De qui l'on parle. */
  subjectId: string | null;
  caseId: EntityId | null;
}

/** Texte et valeurs d'un contrat écrit, dans `contracts.json`. */
export interface ContractTemplate {
  id: string;
  clientId: ClientId;
  goal: ContractGoal;
  targetKind: TargetKind;
  title: string;
  brief: string;
  targetName: string;
  model: CharacterModelId;
  streetId: StreetId;
  gang: GangId | null;
  guards: number;
  weakness: WeaknessId;
  money: number;
  influence: number;
  /** Délai une fois accepté, en secondes. */
  time: number;
  /** Relation minimale avec le commanditaire. */
  relation: number;
}
