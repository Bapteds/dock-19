/**
 * État propre à l'interface et abonnements.
 * La simulation modifie son état sur place : chaque composant surveille une clé courte
 * (`useGame`, `useMission`, `useLocal`) et ne se redessine que si elle change.
 */
import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Frame, GameApi, UiSound } from '../app/api';
import type { DriveAction } from './driving';
import type { CarSheet } from './dealers';
import type { CounterSheet } from './venues';
import type { TaxiSheet } from './taxi';
import { V4_OPEN } from '../core/query';
import { v3Open } from './text';
import { guard } from './safe';
import type { SaveHistory } from '../save';
import type { Command, DistrictId, EntityId, GameState, MilestoneId, MissionKind, MissionState, StreetId } from '../core/types';

export type PanelId = 'ville' | 'planque' | 'hommes' | 'stock' | 'biens' | 'argent' | 'jalons' | 'affaires';
const PANELS: PanelId[] = ['ville', 'planque', 'hommes', 'stock', 'biens', 'argent', 'jalons', 'affaires'];
const V3_PANELS = new Set<PanelId>(['biens', 'argent']);
/** Dans l'ordre des touches 1 à 8. */
export const panels = (): PanelId[] => PANELS.filter((id) => (id !== 'affaires' || V4_OPEN) && (!V3_PANELS.has(id) || v3Open(store.api.map)));
export type AffairTab = 'contrats' | 'dossiers' | 'journal';

/** Bourse qui reçoit l'argent : sa couleur. Ambre pour le sale, vert pâle pour le propre. */
export type PurseTone = 'sale' | 'propre';
/** `purse` : couleur des sommes du texte quand le reste garde celle du message. */
export interface Toast { id: number; text: string; tone: 'info' | 'bon' | 'mauvais' | PurseTone; purse?: PurseTone }
/** 3 : vie d'un homme, fin d'une action, police. 2 : tournant du combat. 1 : le reste. */
export type Rank = 1 | 2 | 2.5 | 3;
export interface Announce { id: number; title: string; detail: string; tone: 'neutre' | 'gang' | 'police' | 'equipe' | 'accent'; rank: Rank; born: number;
  /** Encore d'actualité : tant que oui, elle attend son tour sans limite de temps ni de place ; sinon elle ne s'affiche plus. */
  live?: () => boolean }
export type GuideId = 'perso' | 'volant' | 'ville' | 'maison' | 'dedans' | 'invite' | 'client' | 'vendre' | 'prison';
export interface ModalSpec {
  title: string;
  /** Titre affiché, s'il change pendant que la fenêtre est ouverte. */
  heading?: () => ComponentChildren;
  /** Rangée à droite, sans assombrir : la scène derrière reste visible. */
  aside?: boolean;
  body: () => ComponentChildren;
  /** Faux : il faut choisir un bouton. */
  dismissable?: boolean;
  wide?: boolean;
}
/**
 * `streetId` d'une sortie : la rue de départ, planque ou relais.
 * `player` : le personnage sort, `squad` le suit. Sinon, les hommes seuls.
 */
export interface Prep { kind: MissionKind; streetId: StreetId; vehicleId?: EntityId | null; player?: boolean; propertyId?: string }

export interface LocalState {
  screen: 'chargement' | 'menu' | 'jeu';
  loading: number;
  panel: PanelId | null;
  prep: Prep | null;
  squad: EntityId[];
  manId: EntityId | null;
  itemId: EntityId | null;
  modals: ModalSpec[];
  toasts: Toast[];
  announce: Announce | null;
  saveError: string | null;
  /** Phrases de la sauvegarde à lire quand la partie s'ouvre quand même. */
  notices: string[];
  /** Grande carte ouverte. */
  mapOpen: boolean;
  mapTab: 'ville' | 'equipe';
  /** Bien ouvert dans le panneau. */
  propertyId: string | null;
  guide: GuideId | null;
  /** Tableau de l'ascenseur ouvert : d'où il part, et l'étage choisi. */
  lift: { towerId: string; from: number; floor: number } | null;
  /** Petites fiches à côté du personnage : voiture à vendre, comptoir. */
  car: CarSheet | null;
  counter: CounterSheet | null;
  taxi: TaxiSheet | null;
  /** Choix de conduite qui vient de changer, au volant. */
  driveNote: { action: DriveAction; id: string } | null;
  /** V4. Partie du panneau Affaires, dossier ou contrat ouvert, et partie du panneau Jalons. */
  affair: AffairTab;
  caseId: EntityId | null;
  contractId: EntityId | null;
  goals: 'jalons' | 'prestige';
  /** Quartier montré dans le panneau Ville, et partie de la planque. */
  district: DistrictId;
  rooms: 'pieces' | 'garage';
  /** Jalons gagnés depuis le début de la mission, pour le bilan. */
  won: MilestoneId[];
  /** Dernier bonus relancé, pour montrer l'avant et l'après. */
  reroll: { itemId: EntityId; index: number; before: number; beforeId: string } | null;
}

const initialLocal = (): LocalState => ({
  screen: 'chargement', loading: 0, panel: null, prep: null, squad: [], manId: null, itemId: null,
  modals: [], toasts: [], announce: null, saveError: null, notices: [], won: [], reroll: null,
  mapOpen: false, mapTab: 'ville', propertyId: null, guide: null, lift: null, car: null, counter: null, taxi: null, driveNote: null, district: 'banlieue', rooms: 'pieces',
  affair: 'contrats', caseId: null, contractId: null, goals: 'jalons',
});

/** Changements gérés par les clés de chaque composant : inutile de tout réveiller pour eux. */
const NOISE = new Set([
  'shot', 'dry_fire', 'melee', 'thrown', 'unit_hit', 'unit_suppressed', 'heat_changed', 'bark', 'order_given',
  'reload_started', 'reload_finished', 'fire_started', 'fire_ended', 'enemy_spotted',
  'horn', 'skid', 'vehicle_hit', 'vehicle_crashed', 'object_knocked', 'noise_made', 'weapon_drawn', 'mind_changed', 'crowd_scared', 'walker_promoted', 'smoke_started', 'smoke_ended', 'driver_fled',
  'trace_added', 'trace_removed', 'person_acts', 'rumor_spread', 'case_opened', 'case_step',
]);

class Store {
  api!: GameApi;
  /** Parties gardées à part. null : pas de retour en arrière (piste d'essai). */
  history: SaveHistory | null = null;
  local = initialLocal();
  frame: Frame | null = null;
  /** Augmente à chaque événement notable de la partie. */
  rev = 0;
  /** Change avec les touches ou le clavier : les lettres sont partout, tout se redessine. */
  labels = 0;
  relabel(): void { this.labels++; this.notify(); }
  private listeners = new Set<() => void>();
  private lastTick = 0;
  private serial = 0;
  /** Pause posée par une fenêtre ouverte, levée à sa fermeture : elle ne s'affiche pas. */
  autoPaused = false;
  private announceTimer = 0;
  private waiting: Announce[] = [];
  private shownAt = 0;

  reset(api: GameApi, history: SaveHistory | null): void {
    this.api = api;
    this.history = history;
    this.local = initialLocal();
    this.frame = null;
    this.autoPaused = false;
  }
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }
  notify(): void {
    // Chacun à part : un composant en panne ne prive pas les suivants de leur mise à jour.
    for (const listener of [...this.listeners]) guard('mise à jour', listener);
  }
  set(patch: Partial<LocalState>): void {
    Object.assign(this.local, patch);
    this.notify();
  }
  /** À chaque image : réveille les composants 10 fois par seconde en mission, 4 fois en planque. */
  tick(frame: Frame): void {
    this.frame = frame;
    const notable = frame.events.some((e) => !NOISE.has(e.type));
    if (notable) this.rev++;
    const now = performance.now();
    if (!notable && now - this.lastTick < (frame.state.phase === 'mission' ? 100 : 250)) return;
    this.lastTick = now;
    this.notify();
  }

  toast(text: string, tone: Toast['tone'] = 'info', purse?: PurseTone): void {
    const same = this.local.toasts.find((t) => t.text === text);
    if (same) return;
    const id = ++this.serial;
    this.set({ toasts: [...this.local.toasts.slice(-3), { id, text, tone, purse }] });
    setTimeout(() => this.set({ toasts: this.local.toasts.filter((t) => t.id !== id) }), tone === 'info' ? 3800 : 5500);
  }
  /**
   * Une seule annonce à la fois. Une plus importante passe devant ; les autres attendent leur tour, brièvement :
   * une annonce qui n'est plus d'actualité ne s'affiche jamais.
   */
  announce(title: string, detail = '', tone: Announce['tone'] = 'neutre', rank: Rank = 2, live?: () => boolean): void {
    const now = performance.now();
    const next: Announce = { id: ++this.serial, title, detail, tone, rank, born: now, live };
    const current = this.local.announce;
    if (current?.title === title && current.detail === detail) return;
    if (current && current.rank >= rank) {
      this.queue([...this.waiting.filter((a) => a.title !== title), next].sort((a, b) => b.rank - a.rank || a.born - b.born));
      // Celle qui est affichée raccourcit pour laisser la place.
      this.plan(Math.max(0, SHOW_BUSY - (now - this.shownAt)));
      return;
    }
    // Interrompue trop tôt pour être lue, une annonce importante revient après.
    if (current && current.rank >= 2 && now - this.shownAt < 1000) this.queue([current, ...this.waiting]);
    this.show(next);
  }
  /** Deux au plus attendent, sans compter celles qui restent d'actualité. */
  private queue(list: Announce[]): void {
    let room = 2;
    this.waiting = list.filter((a) => a.live || room-- > 0);
  }
  private show(announce: Announce | null): void {
    this.shownAt = performance.now();
    this.set({ announce });
    clearTimeout(this.announceTimer);
    if (announce) this.plan(this.waiting.length ? SHOW_BUSY : SHOW);
  }
  private plan(delay: number): void {
    clearTimeout(this.announceTimer);
    this.announceTimer = window.setTimeout(() => {
      this.waiting = this.waiting.filter((a) => (a.live ? a.live() : performance.now() - a.born < STALE));
      this.show(this.waiting.shift() ?? null);
    }, delay);
  }
  hush(): void {
    this.waiting = [];
    this.show(null);
  }

  openModal(modal: ModalSpec): void {
    if (!this.local.modals.length) this.holdPause();
    this.sound('ouvre');
    this.set({ modals: [...this.local.modals, modal] });
  }
  closeModal(all = false): void {
    const modals = all ? [] : this.local.modals.slice(0, -1);
    this.sound('ferme');
    this.set({ modals });
    this.dropPause();
  }
  holdPause(): void {
    const state = this.api.getState();
    if (!state || state.phase === 'bilan' || state.time.paused) return;
    this.autoPaused = true;
    this.api.dispatch({ type: 'set_paused', paused: true });
  }
  /** Lève la pause d'une fenêtre ou de la carte, quand la dernière se ferme. */
  dropPause(): void {
    const state = this.api.getState();
    if (!this.autoPaused || this.local.modals.length || (this.local.mapOpen && state?.phase === 'mission' && this.api.settings.map.pause)) return;
    this.autoPaused = false;
    if (state && state.phase !== 'bilan') this.api.dispatch({ type: 'set_paused', paused: false });
  }
  forgetAutoPause(): void { this.autoPaused = false; }

  dispatch(command: Command): void { this.api.dispatch(command); }
  sound(sound: UiSound): void { this.api.audio.playUi(sound); }
}

/** Millisecondes : durée d'une annonce, durée quand une autre attend, et délai au-delà duquel elle n'intéresse plus. */
const SHOW = 3200;
const SHOW_BUSY = 1700;
const STALE = 7000;

export const store = new Store();
export type Key = string | number | boolean | null;

function useKey(key: () => Key | undefined): void {
  const read = () => { const k = key(); return k === undefined ? k : `${store.labels} ${k}`; };
  const [, force] = useState(0);
  const ref = useRef<{ read: () => Key | undefined; last: Key | undefined }>({ read, last: undefined });
  ref.current.read = read;
  ref.current.last = read();
  useLayoutEffect(() => store.subscribe(() => {
    const next = ref.current.read();
    // undefined : l'état a disparu, le composant va être retiré par son parent.
    if (next === undefined || next === ref.current.last) return;
    ref.current.last = next;
    force((n) => n + 1);
  }), []);
}

export function useLocal(read: (local: LocalState) => Key): LocalState {
  useKey(() => read(store.local));
  return store.local;
}
/** Se redessine quand la clé change. L'état rendu est vivant : le lire pendant le rendu seulement. */
export function useGame(read: (state: GameState) => Key): GameState {
  useKey(() => {
    const state = store.api.getState();
    return state ? read(state) : undefined;
  });
  return store.api.getState()!;
}
export function useMission(read: (mission: MissionState, state: GameState) => Key): MissionState {
  useKey(() => {
    const state = store.api.getState();
    return state?.mission ? read(state.mission, state) : undefined;
  });
  return store.api.getState()!.mission!;
}
/** Clé large des panneaux de gestion : tout événement, les ressources entières, et chaque seconde. */
export function managementKey(s: GameState): string {
  const r = s.resources;
  return `${store.rev}|${Math.floor(r.money)}|${Math.floor(r.materials)}|${Math.floor(r.influence)}|${r.parts}|${Math.floor(s.time.now)}|${s.phase}`;
}
