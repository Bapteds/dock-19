/** Petits dessins propres au téléphone : réseau, batterie, cloche, curseurs. */
const S = { fill: 'none', stroke: 'currentColor', 'stroke-width': 1.7, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' } as const;

export function Bars({ level }: { level: number }) {
  return (
    <svg class="tel-barres" viewBox="0 0 18 12" role="img" aria-label={level ? `Réseau, ${level} sur 4` : 'Pas de réseau'}>
      {[0, 1, 2, 3].map((i) => <rect key={i} x={i * 4.7} y={9 - i * 2.6} width="3" height={3 + i * 2.6} rx=".8" fill="currentColor" opacity={i < level ? 1 : 0.28} />)}
    </svg>
  );
}
export function Cell({ value, low }: { value: number; low: boolean }) {
  return (
    <svg class={`tel-pile ${low ? 'bas' : ''}`} viewBox="0 0 26 12" aria-hidden="true">
      <rect x=".7" y=".7" width="21.600" height="10.600" rx="3" fill="none" stroke="currentColor" stroke-width="1.200" opacity=".6" />
      <rect x="24" y="4" width="1.700" height="4" rx=".8" fill="currentColor" opacity=".6" />
      <rect x="2.500" y="2.500" width={Math.max(1, (18 * value) / 100)} height="7" rx="1.500" fill="currentColor" />
    </svg>
  );
}
/** Numéro inconnu : un chapeau, des épaules, pas de visage. */
export const Stranger = () => (
  <svg class="icone" viewBox="0 0 24 24" aria-hidden="true">
    <path fill="currentColor" d="M4.500 9c1.600-.4 2.900-.7 3.700-.8l.9-4.300c.9-1.100 1.900-.3 2.900-.3s2-.8 2.900.3l.9 4.300c.8.1 2.100.4 3.700.8-3.100 1.700-11.900 1.700-15 0zM3 21c.4-3.700 3.300-5.400 6.100-5.900L12 18l2.900-2.900c2.800.5 5.700 2.200 6.100 5.900z" />
    <path fill="currentColor" opacity=".45" d="M8.400 10.900c2.300.5 4.900.5 7.200 0 0 2.500-1.500 4.400-3.600 4.400s-3.600-1.900-3.600-4.400z" />
  </svg>
);
export function Bell({ off }: { off: boolean }) {
  return (
    <svg class="icone" viewBox="0 0 24 24" aria-hidden="true">
      <path {...S} d="M6 17V11a6 6 0 0 1 12 0v6l1.500 2h-15zM10 21.500h4" />{off && <path {...S} d="M4 4l16 17" />}
    </svg>
  );
}
export const Sliders = () => (
  <svg class="icone" viewBox="0 0 24 24" aria-hidden="true">
    <path {...S} d="M3 7h9M18 7h3M3 17h3M12 17h9" /><circle {...S} cx="15" cy="7" r="2.700" /><circle {...S} cx="9" cy="17" r="2.700" />
  </svg>
);
export const Bin = () => (
  <svg class="icone" viewBox="0 0 24 24" aria-hidden="true"><path {...S} d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5" /></svg>
);
