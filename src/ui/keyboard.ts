/**
 * Nom affiché de chaque touche, selon le clavier du joueur. Le jeu repère les touches par leur place (`event.code`) ;
 * ici, on retrouve la lettre imprimée dessus. Départ en AZERTY, corrigé au lancement par le navigateur, ou par ce que le
 * joueur a tapé avant. Une partie en cours ne change jamais de lettres : ce qu'elle apprend sert au lancement suivant.
 */
import { actionOf, type KeyAction } from '../app/keys';
import { ORDERS } from './orders';
import { store } from './store';

type Letters = Record<string, string>;
const AZERTY: Letters = { KeyQ: 'A', KeyW: 'Z', KeyA: 'Q', KeyZ: 'W', KeyM: ',', Semicolon: 'M' };
const QWERTY: Letters = { KeyQ: 'Q', KeyW: 'W', KeyA: 'A', KeyZ: 'Z', KeyM: 'M', Semicolon: ';' };
export const keyNames: Letters = { ...AZERTY, Comma: ';', Period: ':', Slash: '=', Quote: 'ù', Minus: ')', Equal: '-', BracketLeft: '^', BracketRight: '$', Backquote: '@', Backslash: '`', IntlBackslash: '<' };
for (const letter of 'BCDEFGHIJKLNOPRSTUVXY') keyNames[`Key${letter}`] = letter;

const NAMES: Letters = {
  ShiftLeft: 'Maj', ShiftRight: 'Maj droite', ControlLeft: 'Ctrl', ControlRight: 'Ctrl droite', Space: 'Espace', Tab: 'Tab',
  Enter: 'Entrée', NumpadEnter: 'Entrée du pavé', Backspace: 'Effacer', Delete: 'Suppr', Home: 'Début', End: 'Fin', PageUp: 'Page haut', PageDown: 'Page bas',
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
  NumpadAdd: 'Pavé +', NumpadSubtract: 'Pavé −', NumpadMultiply: 'Pavé ×', NumpadDivide: 'Pavé /', NumpadDecimal: 'Pavé .',
};
export function keyName(code: string): string {
  const digit = /^(Digit|Numpad)(\d)$/.exec(code);
  if (digit) return digit[1] === 'Digit' ? digit[2]! : `Pavé ${digit[2]}`;
  return NAMES[code] ?? keyNames[code] ?? code;
}

const codeOfM = (): string => Object.keys(keyNames).find((c) => keyNames[c] === 'M') ?? 'KeyM';
/** La carte suit la lettre M, comme en V2, et non sa place : en AZERTY, le M est à côté du L. */
const mapFollowsLetter = (): boolean => {
  const { keys } = store.api.settings;
  const taken = actionOf(keys, codeOfM());
  return keys.carte.includes('KeyM') && (taken === null || taken === 'carte');
};
export function actionFor(e: KeyboardEvent, driving = false): KeyAction | null {
  return actionOf(store.api.settings.keys, e.code, driving) ?? (e.key.toLowerCase() === 'm' && mapFollowsLetter() ? 'carte' : null);
}
/** Toutes les touches d'une action, la principale d'abord. */
export function keyLabels(action: KeyAction): string[] {
  const names = store.api.settings.keys[action].map((code) => (action === 'carte' && code === 'KeyM' && mapFollowsLetter() ? 'M' : keyName(code)));
  return [...new Set(names)];
}
export const keyLabel = (action: KeyAction): string => keyLabels(action)[0] ?? 'aucune';
/** « Z Q S D » : les quatre directions, dans l'ordre où on les lit. */
export const moveLabel = (): string => (['haut', 'gauche', 'bas', 'droite'] as const).map(keyLabel).join(' ');

function rename(letters: Letters): void {
  if (Object.entries(letters).every(([code, name]) => keyNames[code] === name)) return;
  Object.assign(keyNames, letters);
  for (const def of ORDERS) def.key = keyNames[def.code] ?? def.key;
  store.relabel();
}
const KEY = 'clan.clavier';
function learned(): Letters {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return Object.fromEntries(Object.entries(saved ?? {}).filter(([code, name]) => code in keyNames && typeof name === 'string' && name.length === 1)) as Letters;
  } catch { return {}; }
}
/** Chrome connaît le clavier. Les autres navigateurs l'apprennent aux lettres tapées. */
export function readLayout(): void {
  rename(learned());
  const { keyboard } = navigator as { keyboard?: { getLayoutMap?(): Promise<Map<string, string>> } };
  keyboard?.getLayoutMap?.().then((map) => {
    const letters: Letters = {};
    for (const [code, name] of map) if (code in keyNames && name.trim().length === 1) letters[code] = name.toUpperCase();
    rename(letters);
  }).catch(() => {});
}
export function learnKey(e: KeyboardEvent): void {
  if (!/^[a-z]$/i.test(e.key) || !(e.code in keyNames) || e.ctrlKey || e.metaKey || e.altKey) return;
  const name = e.key.toUpperCase();
  if (keyNames[e.code] === name) return;
  // Une seule de ces lettres suffit à reconnaître tout le clavier.
  const family = [AZERTY, QWERTY].find((x) => x[e.code] === name) ?? {};
  const letters = { ...family, [e.code]: name };
  try { localStorage.setItem(KEY, JSON.stringify({ ...learned(), ...letters })); } catch { /* stockage refusé : on réapprendra */ }
  if (!store.api.getState()) rename(letters);
}
