/**
 * Conduite : réglage de la voiture, façon de diriger, caméra. Les mêmes choix au volant, d'une touche, et dans les réglages.
 * Le réglage est à la partie (`set_drive_style`) ; le reste est au joueur (`Settings.drive`).
 */
import type { ComponentChildren } from 'preact';
import { driveSettings, type DriveSettings } from '../app/api';
import type { KeyAction } from '../app/keys';
import { driveStyleOf } from '../core/traffic';
import { DRIVE_STYLES, type DriveStyle } from '../core/types';
import { TRAFFIC } from '../data';
import { keyLabel } from './keyboard';
import { Button } from './parts';
import { store, useLocal } from './store';

export type DriveAction = Extract<KeyAction, 'reglage_voiture' | 'diriger' | 'camera_voiture'>;
interface Choice { name: string; say: () => ComponentChildren }

const STYLES: Record<DriveStyle, Choice> = {
  souple: { name: 'Souple', say: () => 'Stable, pardonne presque tout.' },
  nerveux: { name: 'Nerveux', say: () => 'Répond vite, glisse au frein à main.' },
  arcade: { name: 'Arcade', say: () => 'Glisse facilement, relance fort.' },
};
const STEERINGS: Record<DriveSettings['steering'], Choice> = {
  volant: { name: 'Volant', say: () => <><kbd>{keyLabel('gauche')}</kbd> <kbd>{keyLabel('droite')}</kbd> tournent, <kbd>{keyLabel('haut')}</kbd> accélère, <kbd>{keyLabel('bas')}</kbd> freine puis recule.</> },
  direction: { name: 'Direction', say: () => 'Pousse vers un côté de l\'écran, elle y va. À l\'opposé, elle freine puis recule.' },
};
const CAMERAS: Record<DriveSettings['camera'], Choice> = {
  fixe: { name: 'Fixe', say: () => <>Ne tourne qu'avec <kbd>{keyLabel('camera_gauche')}</kbd> et <kbd>{keyLabel('camera_droite')}</kbd>.</> },
  suit: { name: 'Qui suit', say: () => 'Tourne doucement pour garder la route vers le haut de l\'écran.' },
};
const TITLES: Record<DriveAction, string> = { reglage_voiture: 'Réglage', diriger: 'Diriger', camera_voiture: 'Caméra' };
const LISTS: Record<DriveAction, Record<string, Choice>> = { reglage_voiture: STYLES, diriger: STEERINGS, camera_voiture: CAMERAS };

/** Le choix en cours. null : le réglage, sans partie ouverte. */
function current(action: DriveAction): string | null {
  const state = store.api.getState(), { steering, camera } = driveSettings(store.api.settings);
  return action === 'diriger' ? steering : action === 'camera_voiture' ? camera : state && driveStyleOf(state);
}
function choose(action: DriveAction, id: string): void {
  if (action === 'reglage_voiture') store.dispatch({ type: 'set_drive_style', style: id as DriveStyle });
  else store.api.updateSettings({ drive: { ...driveSettings(store.api.settings), [action === 'diriger' ? 'steering' : 'camera']: id } });
  store.notify();
}

// --- Au volant ----------------------------------------------------------------------------

/** Millisecondes pour lire le nouveau choix. */
const NOTE_SHOWN = 2200;
let timer = 0;
/** Une touche : le choix suivant, écrit un instant au-dessus de la vitesse. */
export function changeDriving(action: DriveAction): void {
  const ids = Object.keys(LISTS[action]), now = current(action);
  if (now === null) return;
  const id = ids[(ids.indexOf(now) + 1) % ids.length]!;
  choose(action, id);
  store.sound('clic');
  clearTimeout(timer);
  timer = window.setTimeout(() => store.set({ driveNote: null }), NOTE_SHOWN);
  store.set({ driveNote: { action, id } });
}
export function DriveNote() {
  const { driveNote } = useLocal((l) => l.driveNote && `${l.driveNote.action}${l.driveNote.id}`);
  if (!driveNote) return null;
  const { action, id } = driveNote;
  return (
    <p class="conduite-note" role="status" data-hud>
      <span class="doux">{TITLES[action]}</span>
      {Object.entries(LISTS[action]).map(([x, { name }]) => (x === id ? <b key={x}>{name}</b> : <span key={x} class="doux" aria-hidden="true">{name}</span>))}
    </p>
  );
}

// --- Réglages -----------------------------------------------------------------------------

function Row({ action, name }: { action: DriveAction; name: string }) {
  const list = LISTS[action], now = current(action);
  return (
    <div class="choix-dit">
      <div class="choix"><span>{name}</span>
        {now !== null && Object.entries(list).map(([id, c]) => <Button key={id} pressed={id === now} onClick={() => choose(action, id)}>{c.name}</Button>)}
      </div>
      <p>{now === null ? `${DRIVE_STYLES.map((id) => STYLES[id].name).join(', ')} : se choisit dans ta partie.` : list[now]!.say()}</p>
    </div>
  );
}
const laneHelped = (): boolean => driveSettings(store.api.settings).aide ?? TRAFFIC.car.laneHelp.on;
function Lane() {
  const on = laneHelped(), set = (aide: boolean) => {
    const drive: DriveSettings = { ...driveSettings(store.api.settings), aide };
    store.api.updateSettings({ drive });
    store.notify();
  };
  return (
    <div class="choix-dit">
      <div class="choix"><span>Rester dans sa voie</span>
        <Button pressed={!on} onClick={() => set(false)}>Non</Button><Button pressed={on} onClick={() => set(true)}>Oui</Button>
      </div>
      <p>{driveSettings(store.api.settings).steering === 'direction' ? 'Seulement avec la façon Volant.' : on ? 'Sans toucher la direction, la voiture suit sa voie.' : 'La voiture va tout droit, à toi de la tenir.'}</p>
    </div>
  );
}
export function DriveOptions() {
  useLocal(() => `${laneHelped()}|${current('reglage_voiture')}|${current('diriger')}|${current('camera_voiture')}`);
  return (
    <section class="conduite" aria-label="Conduite">
      <h3>Conduite</h3>
      <Row action="reglage_voiture" name="Réglage" />
      <Row action="diriger" name="Façon de diriger" />
      <Row action="camera_voiture" name="Caméra" />
      <Lane />
    </section>
  );
}
