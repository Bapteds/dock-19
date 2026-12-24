/** Jauge de réputation d'un quartier. Propriétaire : dev-ui. */
import { reputationName } from './text';

/** De -100 à +100, zéro au milieu. */
export function Reputation({ value }: { value: number }) {
  const v = Math.max(-100, Math.min(100, value)), shown = Math.round(v);
  return (
    <span class="reputation">
      <span class="reputation-tete"><span class="doux">Réputation</span><span>{reputationName(v)} <b class="chiffre">{shown > 0 ? '+' : shown < 0 ? '−' : ''}{Math.abs(shown)}</b></span></span>
      <span class="balance" role="meter" aria-label="Réputation" aria-valuenow={Math.round(v)} aria-valuemin={-100} aria-valuemax={100}>
        <i class={v < 0 ? 'bas' : ''} style={{ left: `${v < 0 ? 50 + v / 2 : 50}%`, width: `${Math.abs(v) / 2}%` }} />
      </span>
    </span>
  );
}
