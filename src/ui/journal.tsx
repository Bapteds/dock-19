/** Le journal et la radio : ce que la ville raconte, et le dossier derrière. */
import { caseById } from '../core/crime';
import type { GameState } from '../core/types';
import { NEWS, STREETS } from '../data';
import { Icon } from './icons';
import { store } from './store';
import { when } from './text-v4';

export function Journal({ s }: { s: GameState }) {
  const list = [...s.city.news].reverse();
  if (!list.length) return <p class="doux">Rien dans le journal pour l'instant. Les nouvelles tombent le matin, et après chaque affaire.</p>;
  return (
    <ul class="gazette">
      {list.map((n) => {
        const file = caseById(s, n.caseId);
        return (
          <li key={n.id}>
            <small class="doux">{NEWS.names[n.source]} · {when(n.at)}{n.streetId && ` · ${STREETS[n.streetId].name}`}</small>
            <b>{n.title}</b>
            <p>{n.body}</p>
            {file?.known && <button type="button" class="lien" onClick={() => { store.sound('ouvre'); store.set({ affair: 'dossiers', caseId: file.id, contractId: null }); }}><Icon id="dossier" /> Voir le dossier</button>}
          </li>
        );
      })}
    </ul>
  );
}
