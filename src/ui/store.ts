/**
 * État propre à l'interface et abonnements.
 * La simulation modifie son état sur place : chaque composant surveille une clé courte
 * (`useGame`, `useMission`, `useLocal`) et ne se redessine que si elle change.
 */
import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Frame, GameApi, UiSound } from '../app/api';
import type { Command, EntityId, GameState, MilestoneId, MissionKind, MissionState, StreetId } from '../core/types';

export type PanelId = 'ville' | 'planque' | 'hommes' | 'stock' | 'jalons';
export const PANEL_ORDER: PanelId[] = ['ville', 'planque', 'hommes', 'stock', 'jalons'];

export interface Toast { id: number; text: string; tone: 'info' | 'bon' | 'mauvais' }
export interface Announce { id: number; title: string; detail: string; tone: 'neutre' | 'gang' | 'police' | 'equipe' | 'accent' }
export interface ModalSpec {
  title: string;
  body: () => ComponentChildren;
  /** Faux : il faut choisir un bouton. */
  dismissable?: boolean;
  wide?: boolean;
}
export interface Prep { kind: MissionKind; streetId: StreetId }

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
  /** Jalons gagnés depuis le début de la mission, pour le bilan. */
  won: MilestoneId[];
  /** Dernier bonus relancé, pour montrer l'avant et l'après. */
  reroll: { itemId: EntityId; index: number; before: number; beforeId: string } | null;
}

const initialLocal = (): LocalState => ({
  screen: 'chargement', loading: 0, panel: null, prep: null, squad: [], manId: null, itemId: null,
  modals: [], toasts: [], announce: null, saveError: null, won: [], reroll: null,
});

/** Changements gérés par les clés de chaque composant : inutile de tout réveiller pour eux. */
const NOISE = new Set([
  'shot', 'dry_fire', 'melee', 'thrown', 'unit_hit', 'unit_suppressed', 'heat_changed', 'bark', 'order_given',
  'reload_started', 'reload_finished', 'fire_started', 'fire_ended', 'enemy_spotted',
]);

class Store {
  api!: GameApi;
  local = initialLocal();
  frame: Frame | null = null;
  /** Augmente à chaque événement notable de la partie. */
  rev = 0;
  private listeners = new Set<() => void>();
  private lastTick = 0;
  private serial = 0;
  /** Pause posée par une fenêtre ouverte, levée à sa fermeture : elle ne s'affiche pas. */
  autoPaused = false;
  private announceTimer = 0;

  reset(api: GameApi): void {
    this.api = api;
    this.local = initialLocal();
    this.frame = null;
    this.autoPaused = false;
  }
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }
  notify(): void {
    for (const listener of [...this.listeners]) listener();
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

  toast(text: string, tone: Toast['tone'] = 'info'): void {
    const same = this.local.toasts.find((t) => t.text === text);
    if (same) return;
    const id = ++this.serial;
    this.set({ toasts: [...this.local.toasts.slice(-3), { id, text, tone }] });
    setTimeout(() => this.set({ toasts: this.local.toasts.filter((t) => t.id !== id) }), tone === 'info' ? 3800 : 5500);
  }
  announce(title: string, detail = '', tone: Announce['tone'] = 'neutre'): void {
    this.set({ announce: { id: ++this.serial, title, detail, tone } });
    clearTimeout(this.announceTimer);
    this.announceTimer = window.setTimeout(() => this.set({ announce: null }), 3200);
  }

  openModal(modal: ModalSpec): void {
    const state = this.api.getState();
    if (state && !this.local.modals.length && state.phase !== 'bilan' && !state.time.paused) {
      this.autoPaused = true;
      this.api.dispatch({ type: 'set_paused', paused: true });
    }
    this.sound('ouvre');
    this.set({ modals: [...this.local.modals, modal] });
  }
  closeModal(all = false): void {
    const modals = all ? [] : this.local.modals.slice(0, -1);
    this.sound('ferme');
    this.set({ modals });
    if (!modals.length && this.autoPaused) {
      this.autoPaused = false;
      const phase = this.api.getState()?.phase;
      if (phase && phase !== 'bilan') this.api.dispatch({ type: 'set_paused', paused: false });
    }
  }
  forgetAutoPause(): void { this.autoPaused = false; }

  dispatch(command: Command): void { this.api.dispatch(command); }
  sound(sound: UiSound): void { this.api.audio.playUi(sound); }
}

export const store = new Store();
export type Key = string | number | boolean | null;

function useKey(read: () => Key | undefined): void {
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
