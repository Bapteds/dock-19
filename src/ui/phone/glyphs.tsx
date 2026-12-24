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
