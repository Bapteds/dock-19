/** Deux conseils, une seule fois par partie : la première voiture, la première sortie hors de la Banlieue. Rien ne s'arrête. */
import type { GameState } from '../core/types';
import { ride } from './cars';
import { Icon } from './icons';
import { keyNames } from './input';
import { currentDistrict } from './map';
import { store, useLocal, type GuideId } from './store';

const KEY = 'clan.guides';
/** Millisecondes avant qu'il s'efface tout seul. */
const STAY = 26000;
let seen: { seed: number; ids: GuideId[] } | null = null;
let timer = 0;

function known(s: GameState): GuideId[] {
  if (seen?.seed !== s.seed) {
    seen = { seed: s.seed, ids: [] };
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null');
      if (saved?.seed === s.seed && Array.isArray(saved.ids)) seen.ids = saved.ids;
    } catch { /* stockage refusé : le conseil reviendra à la prochaine visite */ }
  }
  return seen.ids;
}
/** Le retire sans le compter comme lu : il reviendra. */
export function closeGuide(): void {
  clearTimeout(timer);
  if (store.local.guide) store.set({ guide: null });
}
/** Fermé par le joueur ou resté assez longtemps : il ne reviendra plus. */
function finishGuide(): void {
  const { guide } = store.local;
  const s = store.api.getState();
  if (guide && s) {
    known(s).push(guide);
    try { localStorage.setItem(KEY, JSON.stringify(seen)); } catch { /* idem */ }
  }
  closeGuide();
}
/** Action en cours, équipe repérée ou assaut annoncé : la place et l'attention vont au combat. */
function busy(s: GameState): boolean {
  const m = s.mission!;
  return m.stage !== 'approche' || (m.sortie?.actionStartedAt ?? null) !== null
    || Object.values(s.streets).some((x) => x.attack?.warned);
}
/** À appeler souvent : ne fait rien si le conseil a déjà été lu. */
export function watchGuides(s: GameState): void {
  if (s.phase !== 'mission' || !s.mission?.sortie || busy(s)) { closeGuide(); return; }
  if (store.local.guide) return;
  const id: GuideId | null = ride()?.driver ? 'volant' : currentDistrict(s) !== 'banlieue' ? 'ville' : null;
  if (!id || known(s).includes(id)) return;
  store.set({ guide: id });
  clearTimeout(timer);
  timer = window.setTimeout(finishGuide, STAY);
}
export function GuideCard() {
  const { guide } = useLocal((l) => l.guide);
  if (!guide) return null;
  const k = keyNames;
  return (
    <aside class="guide" key={guide}>
      <header><b>{guide === 'volant' ? 'Au volant' : 'Hors de la Banlieue'}</b>
        <button type="button" class="rond" aria-label="Fermer le conseil" onClick={finishGuide}><Icon id="fermer" /></button></header>
      {guide === 'volant' ? (
        <ul>
          <li><kbd>Clic droit</kbd> la voiture y va seule</li>
          <li><kbd>{k.KeyW} {k.KeyA} {k.KeyS} {k.KeyD}</kbd> tu conduis, <kbd>Maj</kbd> freine</li>
          <li><kbd>P</kbd> descendre</li>
          <li>Rentre avec : elle reste au garage</li>
        </ul>
      ) : (
        <ul>
          <li><kbd>M</kbd> toute la ville, et ta réputation</li>
          <li>Ici, un autre gang tient les rues : il se bat autrement</li>
          <li>Une rue prise ouvre un relais, pour rentrer et repartir d'ici</li>
        </ul>
      )}
    </aside>
  );
}
