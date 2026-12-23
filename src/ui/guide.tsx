/** Trois conseils, une seule fois par partie : les touches du personnage, la première voiture, la première sortie hors de la Banlieue. Rien ne s'arrête. */
import { isActive } from '../core/query';
import type { GameState } from '../core/types';
import { ride } from './cars';
import { Icon } from './icons';
import { hero, isDirectView } from './direct';
import { keyLabel, keyNames, moveLabel } from './keyboard';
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
  const me = hero(s);
  if (me && !isActive(me)) { closeGuide(); return; }
  const driving = me ? me.vehicleId !== null : !!ride()?.driver;
  // Au volant, les touches de la marche n'aident plus, et l'inverse.
  if (me && store.local.guide === (driving ? 'perso' : 'volant')) finishGuide();
  if (store.local.guide) return;
  const wanted: (GuideId | false)[] = [me !== null && !driving && 'perso', driving && 'volant', currentDistrict(s) !== 'banlieue' && 'ville'];
  const id = wanted.find((x): x is GuideId => x !== false && !known(s).includes(x));
  if (!id) return;
  store.set({ guide: id });
  clearTimeout(timer);
  timer = window.setTimeout(finishGuide, STAY);
}
const TITLES: Record<GuideId, string> = { perso: 'Tes touches', volant: 'Au volant', ville: 'Hors de la Banlieue' };
export function GuideCard() {
  const { guide } = useLocal((l) => l.guide);
  const me = hero() !== null;
  // Ses touches ne servent pas en pause.
  if (!guide || (me && guide !== 'ville' && !isDirectView(store.api.getState()!))) return null;
  const k = keyNames;
  return (
    <aside class="guide" key={guide}>
      <header><b>{TITLES[guide]}</b>
        <button type="button" class="rond" aria-label="Fermer le conseil" onClick={finishGuide}><Icon id="fermer" /></button></header>
      {guide === 'perso' ? (
        <ul>
          <li><kbd>{moveLabel()}</kbd> bouger, <kbd>{keyLabel('courir')}</kbd> courir</li>
          <li><kbd>Clic</kbd> tirer ou frapper, <kbd>Clic droit</kbd> viser</li>
          <li><kbd>{keyLabel('agir')}</kbd> agir, <kbd>{keyLabel('recharger')}</kbd> recharger, <kbd>{keyLabel('accroupi')}</kbd> se baisser</li>
          <li><kbd>{keyLabel('pause')}</kbd> pause : tu donnes des ordres</li>
        </ul>
      ) : guide === 'volant' && me ? (
        <ul>
          <li><kbd>{moveLabel()}</kbd> conduire, <kbd>{keyLabel('courir')}</kbd> freiner</li>
          <li><kbd>{keyLabel('agir')}</kbd> descendre, une fois arrêté</li>
          <li>Laisse-la devant la planque : elle reste au garage</li>
        </ul>
      ) : guide === 'volant' ? (
        <ul>
          <li><kbd>Clic droit</kbd> la voiture y va seule</li>
          <li><kbd>{k.KeyW} {k.KeyA} {k.KeyS} {k.KeyD}</kbd> tu conduis, <kbd>Maj</kbd> freine</li>
          <li><kbd>P</kbd> descendre</li>
          <li>Rentre avec : elle reste au garage</li>
        </ul>
      ) : (
        <ul>
          <li><kbd>{keyLabel('carte')}</kbd> toute la ville, et ta réputation</li>
          <li>Ici, un autre gang tient les rues : il se bat autrement</li>
          <li>Une rue prise ouvre un relais, pour rentrer et repartir d'ici</li>
        </ul>
      )}
    </aside>
  );
}
