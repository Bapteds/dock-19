/** « Taille de l'interface » : un seul nombre multiplie tout, dans `style.css`. Retenue à part, `Settings` n'a pas ce champ. */
const KEY = 'clan.taille';
export const SCALES = ['petite', 'moyenne', 'grande'] as const;
export type Scale = (typeof SCALES)[number];
export const SCALE_NAMES: Record<Scale, string> = { petite: 'Petite', moyenne: 'Moyenne', grande: 'Grande' };

export function scale(): Scale {
  const now = document.documentElement.dataset.taille;
  return SCALES.find((s) => s === now) ?? 'petite';
}
export function setScale(next: Scale): void {
  document.documentElement.dataset.taille = next;
  try { localStorage.setItem(KEY, next); } catch { /* stockage refusé : le choix vaut pour cette visite */ }
}
export function readScale(): void {
  let saved: string | null = null;
  try { saved = localStorage.getItem(KEY); } catch { /* idem */ }
  document.documentElement.dataset.taille = SCALES.find((s) => s === saved) ?? 'petite';
}
