/**
 * Contrat entre `src/main.ts`, le rendu, l'interface et le son.
 * Propriétaire : integrateur (rédigé par architecte en vague 0).
 */
import {
  MAP_FILTER_IDS,
  type Cell, type Command, type EntityId, type GameEvent, type GameState, type MapDef, type MapFilterId, type OfflineReport, type Vec2,
} from '../core/types';
import type { SaveInfo } from '../save';
import type { KeyMap } from './keys';

/** État d'affichage, hors simulation et hors sauvegarde. Écrit par `ui`, lu par `render` et `audio`. */
export interface ViewState {
  /** V3. 'direct' : clavier et souris conduisent le personnage. 'ordres' : touches de la V2. Règle : `controlOf` (`app/control.ts`). */
  control: 'direct' | 'ordres';
  selectedUnitIds: EntityId[];
  hoveredUnitId: EntityId | null;
  hoveredCell: Cell | null;
  /** Ordre en attente d'un clic sur la carte, ou null. */
  pendingOrder: 'aller' | 'couvrir' | 'supprimer' | 'lancer' | 'soigner' | 'porter' | 'ramasser' | 'tirer' | 'monter' | null;
  /** Véhicule sous la souris : `Vehicle.id`, ou `MapObject.id` d'une voiture garée. */
  hoveredVehicle?: EntityId | string | null;
  /** Véhicule que la caméra suit. Absent ou null : caméra libre. */
  followVehicleId?: EntityId | null;
  /** Rectangle de sélection en pixels de la page. */
  selectionBox: { x: number; y: number; w: number; h: number } | null;
}

export const UI_SCALES = ['petite', 'moyenne', 'grande'] as const;
export type UiScale = (typeof UI_SCALES)[number];

/** V4. Réglages des cartes, mémorisés hors de la partie. Écrits par `ui/map/`. */
export interface MapSettings {
  size: UiScale;
  /** Mini-carte masquée. */
  hidden: boolean;
  /** Nord toujours en haut, sinon la mini-carte tourne avec la caméra. */
  northUp: boolean;
  /** Ouvrir la grande carte met en pause. */
  pause: boolean;
  /** Vrai : affiché. */
  filters: Record<MapFilterId, boolean>;
}

export const DEFAULT_MAP: MapSettings = {
  size: 'moyenne', hidden: false, northUp: false, pause: true,
  filters: Object.fromEntries(MAP_FILTER_IDS.map((id) => [id, true])) as MapSettings['filters'],
};

/**
 * Au volant. Affichage et touches seulement : la simulation reçoit toujours gaz, volant et frein. Le réglage Souple, Nerveux ou Arcade
 * n'est pas ici : il change la simulation, donc il vit dans la partie (`set_drive_style`, `driveStyleOf`).
 */
export interface DriveSettings {
  /** volant : gauche et droite tournent la voiture. direction : les touches montrent un côté de l'écran, elle s'y dirige. */
  steering: 'volant' | 'direction';
  /** fixe : la caméra ne tourne jamais seule. suit : elle garde l'avant de la voiture vers le haut de l'écran. */
  camera: 'fixe' | 'suit';
  /** Aide pour rester dans sa voie quand on ne touche pas la direction. Absente : `TRAFFIC.car.laneHelp.on`. */
  aide?: boolean;
}
export const DEFAULT_DRIVE: DriveSettings = { steering: 'volant', camera: 'fixe' };
/** Réglages de conduite, valeurs de départ comprises : `drive` manque dans les réglages enregistrés avant la grande ville. */
export const driveSettings = (settings: Settings): DriveSettings => ({ ...DEFAULT_DRIVE, ...settings.drive });

export interface Settings {
  /** 0 à 1. */
  masterVolume: number;
  sfxVolume: number;
  musicVolume: number;
  quality: 'basse' | 'haute';
  screenShake: boolean;
  /** V3. Taille de l'interface, voir `ui/scale.ts`. */
  uiScale: UiScale;
  /** V3. Touches du contrôle direct, voir `app/keys.ts`. */
  keys: KeyMap;
  /** V4. À changer en entier : `updateSettings({ map: { ...settings.map, hidden: true } })`. */
  map: MapSettings;
  /** Grande ville. À lire par `driveSettings(settings)`, à changer en entier : `updateSettings({ drive: { ...driveSettings(settings), camera: 'suit' } })`. */
  drive?: DriveSettings;
}

/** Ce que l'écran sous la souris désigne. */
export interface PickResult {
  unitId: EntityId | null;
  containerId: EntityId | null;
  /** Même valeur que l'ordre `monter`. Absent tant que le rendu ne le remplit pas. */
  vehicle?: EntityId | string | null;
  /** Point du sol, null hors de la carte. */
  ground: Vec2 | null;
}

/** Donné à chaque image au rendu, à l'interface et au son. */
export interface Frame {
  state: GameState;
  map: MapDef;
  /** Interpolation prevPos -> pos. */
  alpha: number;
  /** Durée réelle de l'image, en secondes. Avance aussi en pause. */
  realDt: number;
  events: readonly GameEvent[];
  view: ViewState;
  settings: Settings;
}

export interface Renderer {
  /** Charge manifeste et modèles. Un modèle absent est remplacé par une boîte à ses dimensions. */
  load(onProgress: (ratio: number) => void): Promise<void>;
  /** `frame` null dans le menu : la ville seule, en décor. */
  render(frame: Frame | null, realDt: number): void;
  resize(width: number, height: number, pixelRatio: number): void;
  /** Coordonnées de la page (clientX, clientY). */
  pick(clientX: number, clientY: number): PickResult;
  /** Unités de l'équipe dans un rectangle de la page. */
  pickBox(x: number, y: number, w: number, h: number): EntityId[];
  /** Position dans la page d'un point du monde. Toujours finie, même hors champ : à l'appelant de vérifier les bords. */
  project(pos: Vec2, height: number): { x: number; y: number };
  /** Quart de tour : 1 = sens horaire, -1 = inverse. */
  rotateCamera(direction: 1 | -1): void;
  /** > 0 rapproche. */
  zoomCamera(delta: number): void;
  /** Déplacement en pixels de l'écran. */
  panCamera(dx: number, dy: number): void;
  focusOn(pos: Vec2): void;
  /**
   * V3. Point du sol sous la souris, pour viser. Moins cher que `pick`, à appeler à chaque image.
   * En contrôle direct, si le curseur est sur le corps de quelqu'un, rend ses pieds et non le sol derrière lui.
   */
  groundAt(clientX: number, clientY: number): Vec2;
  /**
   * V3. Angle de la caméra, en radians. « Haut de l'écran » = la direction (-sin, -cos) au sol, « droite » = (cos, -sin).
   * `moveOf` (`app/control.ts`) fait le calcul.
   */
  cameraYaw(): number;
  /** Point du sol au centre de l'écran. */
  cameraTarget(): Vec2;
  /** Après `render`. Caméra invalide : la remet à sa dernière place valide et rend vrai. */
  recover(): boolean;
  dispose(): void;
}

export type UiSound = 'survol' | 'clic' | 'valide' | 'refus' | 'ouvre' | 'ferme' | 'argent';

export interface AudioSystem {
  /** À appeler au premier geste du joueur (règle des navigateurs). */
  unlock(): void;
  /** `frame` null dans le menu. `listener` = point du sol au centre de l'écran. */
  update(frame: Frame | null, listener: Vec2, settings: Settings): void;
  playUi(sound: UiSound): void;
  dispose(): void;
}

/** Tout ce que l'interface peut demander à l'application. */
export interface GameApi {
  /** null dans le menu. */
  getState(): GameState | null;
  readonly map: MapDef;
  dispatch(command: Command): void;
  readonly view: ViewState;
  readonly settings: Settings;
  /** Fusionne et enregistre les réglages. */
  updateSettings(patch: Partial<Settings>): void;
  readonly renderer: Renderer;
  readonly audio: AudioSystem;
  readonly canvas: HTMLCanvasElement;

  newGame(): Promise<void>;
  continueGame(): Promise<ContinueResult>;
  saveNow(): Promise<void>;
  quitToMenu(): Promise<void>;
  listSaves(): Promise<SaveInfo[]>;
}
export type ContinueResult =
  /** `recovered` : la dernière sauvegarde était illisible, ceci est la copie précédente. */
  | { status: 'ok'; offline: OfflineReport | null; recovered: boolean }
  | { status: 'vide' }
  | { status: 'illisible'; raw: string; error: string };

export interface Ui {
  setLoading(ratio: number): void;
  /** Chargement fini : affiche le menu. */
  showMenu(): void;
  /** À chaque image. L'interface choisit elle-même quand redessiner. null dans le menu. */
  update(frame: Frame | null): void;
  /** Erreur à montrer au joueur (sauvegarde impossible...). */
  notify(message: string): void;
  /** Gains de l'absence, après un chargement ou un long passage en arrière-plan. Sans gain, n'affiche rien. */
  showOffline(report: OfflineReport): void;
  dispose(): void;
}
