/**
 * Quel visage pour quel homme : `<modèle>_<1 à 4>`, le même que l'homme vu dans la rue.
 * Le premier choix vient de son identifiant, puis on évite les doublons dans l'équipe.
 * Le choix est retenu à côté des réglages : un départ ou un mort ne change pas le visage des autres.
 * Le personnage du joueur a les siens, un par tenue : rien n'est tiré.
 */
import { PLAYER } from '../data';
import { PLAYER_ID, type GameState, type Man } from '../core/types';
import { store } from './store';

const KEY = 'clan.portraits';
const MODELS = new Set<string>(['homme_main_1', 'homme_main_2', 'homme_main_3']);
/** Le visage 4 de chaque modèle a une cicatrice : pour les balafrés d'abord. */
const SCARRED = 4;
let seed: number | null = null;
let faces: Record<string, string> = {};

function load(s: GameState): void {
  if (seed === s.seed) return;
  seed = s.seed;
  faces = {};
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (saved?.seed === seed && saved.faces && typeof saved.faces === 'object') faces = saved.faces;
  } catch { /* stockage refusé ou illisible : le choix se refait d'après les identifiants */ }
}
function choose(man: Man, others: readonly Man[]): string {
  const taken = new Set(others.map((m) => faces[m.id]));
  const first = (Math.imul(man.id + 7, 2654435761) >>> 16) % 3;
  const plain = [0, 1, 2].map((i) => ((first + i) % 3) + 1);
  const order = man.traits.includes('balafre') ? [SCARRED, ...plain] : [...plain, SCARRED];
  const names = order.map((n) => `${man.model}_${n}`);
  return names.find((n) => !taken.has(n)) ?? names[0]!;
}

/** Images `joueur_ville`, `joueur_sombre`, `joueur_costume` : sans suffixe. */
const OWN = /^joueur_/;

/** Nom de l'image, ou null si l'homme est inconnu ou son modèle sans portrait. */
export function faceOf(id: number): string | null {
  const s = store.api.getState();
  if (!s) return null;
  // La tenue du moment. Un modèle d'homme (`homme_main_1`) à cette place : il passe par le tirage, comme les autres.
  const { model } = PLAYER.outfits[s.player.outfit];
  if (id === PLAYER_ID && OWN.test(model)) return model;
  load(s);
  const byId = (a: Man, b: Man) => a.id - b.id;
  const known = [...[...s.men].sort(byId), ...s.recruits.map((r) => r.man).sort(byId), { ...s.player.man, model }];
  let changed = false;
  for (const man of known) {
    if (!MODELS.has(man.model) || faces[man.id]?.startsWith(man.model)) continue;
    faces[man.id] = choose(man, known);
    changed = true;
  }
  if (changed) {
    try { localStorage.setItem(KEY, JSON.stringify({ seed, faces })); } catch { /* sans gravité */ }
  }
  return faces[id] ?? null;
}
