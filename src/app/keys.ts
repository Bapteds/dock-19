/**
 * Touches du contrôle direct, par `event.code` : la place sur le clavier, pas la lettre. Modifiables dans les réglages.
 * Propriétaire : dev-ui (rédigé par architecte). La lettre à afficher vient de `ui/keyboard.ts`.
 *
 * Deux jeux de touches, jamais ensemble (`ViewState.control`) :
 * - 'direct' : le personnage est en ville, le jeu tourne. Seules les touches d'ici comptent. Aucun raccourci d'ordre de la V2,
 *   aucune sélection à la souris : clic gauche = attaquer, clic droit = viser, molette = zoom.
 * - 'ordres' : pause active, ou sortie sans le personnage, ou mission du menu. Touches et souris de la V2, sans changement.
 * Communes aux deux : `pause`, `carte`, `mini_carte`, `affaires`, `telephone` et Échap.
 */
export const KEY_ACTION_IDS = [
  'haut', 'bas', 'gauche', 'droite', 'courir', 'accroupi',
  'agir', 'autre', 'recharger', 'accessoire', 'soin', 'masque', 'sac', 'rendre',
  'arme_1', 'arme_2', 'arme_3', 'arme_4',
  'suivre', 'tenir', 'attaquer', 'repli',
  'camera_gauche', 'camera_droite', 'carte', 'pause', 'mini_carte', 'affaires', 'telephone',
  'camera_voiture', 'diriger',
] as const;
export type KeyAction = (typeof KEY_ACTION_IDS)[number];
export type KeyMap = Record<KeyAction, string[]>;

export const KEY_LABELS: Record<KeyAction, string> = {
  haut: 'Avancer', bas: 'Reculer', gauche: 'Gauche', droite: 'Droite', courir: 'Courir', accroupi: "S'accroupir",
  agir: 'Agir', autre: 'Voir l\'action suivante', rendre: 'Se rendre à la police', recharger: 'Recharger', accessoire: 'Lancer ou utiliser l\'accessoire', soin: 'Se soigner', masque: 'Mettre ou ôter la cagoule', sac: 'Sac et tenue',
  arme_1: 'Arme 1', arme_2: 'Arme 2', arme_3: 'Arme 3', arme_4: 'Arme 4',
  suivre: 'Équipe : suivez-moi', tenir: 'Équipe : tenez ici', attaquer: 'Équipe : attaquez', repli: 'Équipe : repli',
  camera_gauche: 'Tourner la caméra à gauche', camera_droite: 'Tourner la caméra à droite', carte: 'Carte de la ville', pause: 'Pause',
  mini_carte: 'Montrer ou cacher la mini-carte', affaires: 'Affaires : contrats, dossiers, journal', telephone: 'Téléphone : sortir ou ranger',
  camera_voiture: 'Au volant : changer de caméra', diriger: 'Au volant : changer de façon de diriger',
};

/**
 * Actions prévues, pas encore dans le jeu : leur touche est réservée et ne fait rien (`actionOf`). À retirer d'ici le jour où l'action
 * marche, et à ajouter alors à `GROUPS` (`ui/menu.tsx`). Vague 1 de la grande ville : bascules de `Settings.drive`.
 */
export const LATER: readonly KeyAction[] = ['camera_voiture', 'diriger'];

/** Ctrl reste possible, mais Ctrl+W ferme l'onglet sous Windows : la touche C fait la même chose et passe en premier. */
export const DEFAULT_KEYS: KeyMap = {
  haut: ['KeyW', 'ArrowUp'], bas: ['KeyS', 'ArrowDown'], gauche: ['KeyA', 'ArrowLeft'], droite: ['KeyD', 'ArrowRight'],
  courir: ['ShiftLeft', 'ShiftRight'], accroupi: ['KeyC', 'ControlLeft'],
  agir: ['KeyE'], autre: ['KeyT'], rendre: ['KeyK'], recharger: ['KeyR'], accessoire: ['KeyQ'], soin: ['KeyH'], masque: ['KeyN'], sac: ['KeyI'],
  arme_1: ['Digit1'], arme_2: ['Digit2'], arme_3: ['Digit3'], arme_4: ['Digit4'],
  suivre: ['KeyF'], tenir: ['KeyG'], attaquer: ['KeyV'], repli: ['KeyB'],
  camera_gauche: ['KeyZ'], camera_droite: ['KeyX'], carte: ['KeyM', 'Tab'], pause: ['Space'],
  mini_carte: ['KeyU'], affaires: ['KeyO'], telephone: ['KeyP'],
  camera_voiture: ['KeyL'], diriger: ['KeyJ'],
};

export function actionOf(keys: KeyMap, code: string): KeyAction | null {
  return KEY_ACTION_IDS.find((id) => !LATER.includes(id) && keys[id].includes(code)) ?? null;
}

/** Donne `code` à `action`, en première place, et le retire à celle qui l'avait. Rend une nouvelle table. */
export function rebind(keys: KeyMap, action: KeyAction, code: string): KeyMap {
  const next = Object.fromEntries(KEY_ACTION_IDS.map((id) => [id, keys[id].filter((c) => c !== code)])) as KeyMap;
  next[action] = [code, ...next[action].slice(1)];
  return next;
}

/**
 * Réglages lus du navigateur : une action absente ou abîmée reprend ses touches de départ, sauf celles que le joueur a données à une
 * autre action. Le téléphone est arrivé après : sa touche P peut déjà servir.
 */
export function readKeys(saved: unknown): KeyMap {
  const from = (typeof saved === 'object' && saved !== null ? saved : {}) as Record<string, unknown>;
  const kept = (id: KeyAction): string[] | null => {
    const codes = from[id];
    return Array.isArray(codes) && codes.every((c) => typeof c === 'string') ? [...codes] : null;
  };
  const used = new Set(KEY_ACTION_IDS.flatMap((id) => kept(id) ?? []));
  return Object.fromEntries(KEY_ACTION_IDS.map((id) => [id, kept(id) ?? DEFAULT_KEYS[id].filter((c) => !used.has(c))])) as KeyMap;
}
