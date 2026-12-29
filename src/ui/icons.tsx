/** Icônes dessinées à la main, 24 × 24, couleur du texte. */
import { useState } from 'preact/hooks';
import type { BusinessId, ItemBaseId, StreetId } from '../core/types';
import { faceOf } from './portraits';

const S = { fill: 'none', stroke: 'currentColor', 'stroke-width': 1.9, 'stroke-linecap': 'square', 'stroke-linejoin': 'miter' } as const;
const F = { fill: 'currentColor' } as const;

const ICONS = {
  // Objets : silhouettes pleines.
  pistolet: <path {...F} d="M2 7h19v4h-2l-1 1h-5l-1 3H9l-2 6H3l2-9H3L2 11zM10 12l-.7 2h1.6l.6-2z" />,
  fusil_pompe: <path {...F} d="M1 13l5-3h17v2h-7v2h-6v-1.5H8L4 17H1zM11 7.5h12v1.5H11z" />,
  pm: <path {...F} d="M2 7h14V5h2v2h4v2h-4v2h-3l1 8h-3.5l-1-8H10l-1.5 5H5.5L7 11H4v3H2z" />,
  batte: <path {...F} d="M20.5 2.2c1.5.3 1.8 1.5 1 2.8L10 16.5 5.7 20.2l-2-2L7.5 14 18.5 2.8c.6-.5 1.3-.7 2-.6zM2 20l2-1 1.2 1.2L4 22z" />,
  poings: <path {...F} d="M5 8h3V6h3v1h3V6h3v2h3v7l-3 5H9l-4-5zM8 10v3h1.5v-3zm3.5 0v3H13v-3zm3.5 0v3h1.5v-3z" />,
  gilet: <path {...F} d="M6 2h3c0 3 6 3 6 0h3v6c0 2 1 3 2 3v11H4V11c1 0 2-1 2-3zM7 14v5h4v-5zm6 0v5h4v-5z" />,
  fusil_assaut: <path {...F} d="M1 10h5V8h9V7h2v1h6v2h-6v2h-3l2 7h-3.5l-2-7H9l-1 4H5l1-4H4l-2 3H1z" />,
  precision: <path {...F} d="M1 11h7l1-2h1V7h7v2h-1.5l.5 1h7v1.6h-9L11 14H8.5L7.5 13H4l-2 3H1zM9 5h9v1.4H9z" />,
  revolver: <path {...F} d="M2 7h20v3h-8v2.5l-1.5 1.5H9.5L7 20H3l3-8-3-2zM10 11v1.5h2V11z" />,
  couteau: <path {...F} d="M22 3c-1 6-5 9-10 11l-2-2zM9.5 12.5l2 2L5 21l-2.5.5L3 19z" />,
  gilet_lourd: <path {...F} d="M5 2h4c0 3 6 3 6 0h4v6c0 2 1 3 3 3v7h-3v4H5v-4H2v-7c2 0 3-1 3-3zM8 11v3h8v-3zm0 5v3h8v-3z" />,
  fumigene: <path {...F} d="M8 9h8v13H8zM10 5h4v3h-4zM14 3h5v2h-5zM8 12v2h8v-2z" />,
  bouclier: <path {...F} d="M4 2h16v16l-4 4H8l-4-4zM8 5v4h8V5zM4 12v2h16v-2z" />,
  trousse_soins: <path {...F} d="M8 6V3h8v3h6v15H2V6zm2 0h4V5h-4zm.5 3v3h-3v3h3v3h3v-3h3v-3h-3V9z" />,
  molotov: <path {...F} d="M12 1c2.5 2 2 4 .8 5H14v4l3 4v9H7v-9l3-4V6h1c-1-1.5-.5-3 1-5zM9 15v3h6v-3z" />,
  // Ressources.
  argent: <><rect {...S} x="2.5" y="6" width="19" height="12" /><circle {...S} cx="12" cy="12" r="2.8" /></>,
  materiaux: <path {...S} d="M3 8l9-5 9 5v8l-9 5-9-5zM3 8l9 5 9-5M12 13v8" />,
  influence: <path {...S} d="M5 17l-2-9 5 4 4-7 4 7 5-4-2 9zM5 20.5h14" />,
  pieces: <><circle {...S} cx="12" cy="12" r="3" /><path {...S} d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.2 2.2M16.2 16.2l2.2 2.2M18.4 5.6l-2.2 2.2M7.8 16.2l-2.2 2.2" /></>,
  // Ordres.
  monter: <><path {...S} d="M3 16v-4l3-1 2-4h8l2 4 3 1v4z" /><circle {...S} cx="7.5" cy="17" r="1.8" /><circle {...S} cx="16.5" cy="17" r="1.8" /></>,
  descendre: <><path {...S} d="M2 17v-4l3-1 2-4h6l2 4" /><circle {...S} cx="6.5" cy="18" r="1.8" /><path {...S} d="M12 18h8M17 14.5l3.5 3.5-3.5 3.5" /></>,
  volant: <><circle {...S} cx="12" cy="12" r="9" /><circle {...F} cx="12" cy="12" r="2.4" /><path {...S} d="M3.5 11h6M14.5 11h6M12 14.5V21" /></>,
  aller: <path {...S} d="M4 12h14M13 6l6 6-6 6" />,
  couvrir: <path {...S} d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z" />,
  tirer: <><circle {...S} cx="12" cy="12" r="6.5" /><path {...S} d="M12 2v6M12 16v6M2 12h6M16 12h6" /></>,
  supprimer: <path {...S} d="M3 6h9M3 12h13M3 18h9M16 6h1M20 12h1M16 18h1" />,
  lancer: <path {...S} d="M4 20C5 10 11 5 19 6M14 2l5 4-4 5" />,
  soigner: <path {...S} d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z" />,
  porter: <path {...S} d="M12 15V3M7 8l5-5 5 5M4 14v6h16v-6" />,
  deposer: <path {...S} d="M12 3v12M7 10l5 5 5-5M4 20h16" />,
  ramasser: <><circle {...S} cx="10" cy="10" r="6" /><path {...S} d="M15 15l6 6" /></>,
  recharger: <path {...S} d="M20 12a8 8 0 1 1-3-6.2M20 3v5h-5" />,
  fuir: <path {...S} d="M10 3H4v18h6M9 12h12M16 7l5 5-5 5" />,
  attendre: <path {...S} d="M8 3h8l5 5v8l-5 5H8l-5-5V8z" />,
  feu_libre: <path {...S} d="M3 12h8M14 5l2 4M14 19l2-4M17 12h4" />,
  feu_retenu: <path {...S} d="M3 12h8M16 8l5 8M21 8l-5 8" />,
  // États et navigation.
  gyrophare: <path {...S} d="M6 17v-5a6 6 0 0 1 12 0v5M4 20.5h16M12 2V1M4 5L3 4M20 5l1-1" />,
  sang: <path {...F} d="M12 2c4 6 6.5 9 6.5 13a6.5 6.5 0 0 1-13 0C5.5 11 8 8 12 2z" />,
  jambe: <path {...F} d="M8 2h7l-1 9 1 7 5 2v2H11l-1-11z" />,
  bras: <path {...F} d="M4 4h5l2 8 9 3v4l-13-2z" />,
  torse: <path {...F} d="M4 4l5-2h6l5 2-2 7v11H6V11z" />,
  ville: <path {...S} d="M3 21V9h6v12M9 21V3h7v18M16 21v-9h5v9M12 7h1M12 11h1M12 15h1" />,
  planque: <path {...S} d="M3 21V10l9-6 9 6v11M7 21v-8h10v8M7 17h10" />,
  hommes: <><circle {...S} cx="9" cy="8" r="3.5" /><path {...S} d="M2.5 20c0-4 3-6 6.5-6s6.5 2 6.5 6M16 5a3.5 3.5 0 0 1 0 6.5M18 14.5c2.5.8 3.5 2.7 3.5 5.5" /></>,
  stock: <path {...S} d="M3 7h18v13H3zM6 7V4h12v3M10 12h4" />,
  // Butin, lisibles à 20 pixels.
  coffre: <><path {...S} d="M3 4h18v14H3zM6 18v3M18 18v3" /><circle {...S} cx="12" cy="11" r="3" /><path {...S} d="M12 8V7M12 15v-1M9 11H8M16 11h-1" /></>,
  jalons: <path {...S} d="M5 22V3h14l-3.5 5L19 13H5" />,
  recentrer: <><circle {...F} cx="12" cy="12" r="2.6" /><path {...S} d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" /></>,
  menu: <path {...S} d="M4 6h16M4 12h16M4 18h16" />,
  pause: <path {...F} d="M6 4h4v16H6zM14 4h4v16h-4z" />,
  lecture: <path {...F} d="M7 4l13 8-13 8z" />,
  fermer: <path {...S} d="M5 5l14 14M19 5L5 19" />,
  valide: <path {...S} d="M4 13l5 5L20 6" />,
  cadenas: <path {...S} d="M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4" />,
  alerte: <path {...S} d="M12 3l10 18H2zM12 10v5M12 17.5v.5" />,
  mort: <path {...F} d="M12 2c5 0 8 3.5 8 8 0 3-1.2 4.5-3 5.5V19h-2v3H9v-3H7v-3.5C5.2 14.5 4 13 4 10c0-4.5 3-8 8-8zM8.5 9a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm7 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4z" />,
  horloge: <><circle {...S} cx="12" cy="12" r="9" /><path {...S} d="M12 7v5l3.5 2" /></>,
  carte: <path {...S} d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15" />,
  meteo: <path {...S} d="M6 14a4 4 0 0 1 .5-8 5.5 5.5 0 0 1 10.5 1 3.6 3.6 0 0 1 .5 7zM8 17.5l-1 3M13 17.5l-1 3M18 17.5l-1 3" />,
  main: <path {...S} d="M3 13l4-3 4 1 4 2h5M3 19l4-1 5 2 9-5M13 7h6M16 4v6" />,
  crochet: <path {...S} d="M10 2v4M7 6h6v3M13 9c5 2 6 6 4 9.500-2.500 4-9 4-11 0-.8-1.600-1-3-.8-4.500L8 16" />,
  engrenage: <path {...S} d="M9.9 5.5L9.9 2L14.1 2L14.1 5.5L16.6 6.9L19.6 5.2L21.7 8.8L18.7 10.6L18.7 13.4L21.7 15.2L19.6 18.8L16.6 17.1L14.1 18.5L14.1 22L9.9 22L9.9 18.5L7.4 17.1L4.4 18.8L2.3 15.2L5.3 13.4L5.3 10.6L2.3 8.8L4.4 5.2L7.4 6.9zM12 9.4a2.6 2.6 0 1 1 0 5.2a2.6 2.6 0 1 1 0-5.2z" />,
  losange: <path {...S} d="M7 4h10l5 6-10 11L2 10zM2 10h20" />,
  anneau: <path {...S} d="M10.1 17.5A6 6 0 1 1 13.3 14.4M13.9 6.5A6 6 0 1 1 10.7 9.6" />,
  chapeau: <path {...F} d="M2 17c2-2 4-2.500 5-3L8.500 5c1.500-1.500 2.500 0 3.500 0s2-1.500 3.500 0L17 14c1 .5 3 1 5 3-3 2.500-17 2.500-20 0zM7.500 11.500v1.800h9v-1.800z" />,
  etoile: <path {...F} d="M12 2l3 7 7 .6-5.3 4.7 1.6 7.2L12 17.7 5.7 21.5l1.6-7.2L2 9.6 9 9z" />,
  retour: <path {...S} d="M20 12H5M11 6l-6 6 6 6" />,
  // V4.
  affaires: <path {...S} d="M3 8h18v12H3zM8.500 8V4.500h7V8M3 13h18M12 11.500v3" />,
  dossier: <path {...S} d="M3 19V5h6l2 2.500h10V19zM7 12h10M7 15.500h6" />,
  journal: <path {...S} d="M3 5h14v15H5.500A2.500 2.500 0 0 1 3 17.500zM17 9h4v8.500a2.500 2.500 0 0 1-2.500 2.500H17M6.500 9h7M6.500 12.500h7M6.500 16h4" />,
  camera: <><path {...S} d="M3 7h13v10H3zM16 11l5-3v8l-5-3" /><circle {...S} cx="8" cy="12" r="1.500" /></>,
  balance: <path {...S} d="M12 3v17M7 20.500h10M4 7h16M6.500 7L3 14h7zM17.500 7L14 14h7z" />,
  barreaux: <path {...S} d="M3 4h18M3 20h18M6 4v16M10 4v16M14 4v16M18 4v16" />,
  bulle: <path {...S} d="M3 4h18v12h-9l-5 4.500V16H3zM7.500 8.500h9M7.500 12h5" />,
  telephone: <path {...S} d="M5 3h4l1.500 5-2.500 2a12 12 0 0 0 6 6l2-2.500 5 1.500v4c0 1.500-1 2-2.500 2C10.500 20.500 3.500 13 3 5.500 3 4 3.500 3 5 3z" />,
  valise: <path {...S} d="M3 8h18v12H3zM8 8V4h8v4M8 8v12M16 8v12" />,
  soleil: <><circle {...S} cx="12" cy="12" r="4" /><path {...S} d="M12 2v2.500M12 19.500V22M2 12h2.500M19.500 12H22M5 5l1.700 1.700M17.300 17.300L19 19M19 5l-1.700 1.700M6.700 17.300L5 19" /></>,
  lune: <path {...S} d="M19.500 14.500A8.500 8.500 0 0 1 9.500 4.500a8.500 8.500 0 1 0 10 10z" />,
  nuage: <path {...S} d="M6.500 18a4.500 4.500 0 0 1 .3-9 6 6 0 0 1 11.500 1.500A3.800 3.800 0 0 1 18 18z" />,
  brume: <path {...S} d="M4 7h12M8 11h12M3 15h13M8 19h11" />,
  orage: <path {...S} d="M6 14a4 4 0 0 1 .5-8 5.500 5.500 0 0 1 10.500 1 3.600 3.600 0 0 1 .5 7M13 11l-3.500 5h4L10.500 21" />,
  // Immeubles.
  ascenseur: <path {...S} d="M4 3h16v18H4zM12 3v18M6.500 11L8 8.500 9.500 11zM14.500 13l1.500 2.500 1.500-2.500z" />,
  escalier: <path {...S} d="M3 20h5v-5h5v-5h5V5h3" />,
  echelle: <path {...S} d="M7 2v20M17 2v20M7 6.500h10M7 12h10M7 17.500h10" />,
} as const;

export type IconId = keyof typeof ICONS;
export function Icon({ id, class: cls = '' }: { id: IconId | ItemBaseId; class?: string }) {
  return <svg class={`icone ${cls}`} viewBox="0 0 24 24" aria-hidden="true">{ICONS[id]}</svg>;
}

const SKIN = [['#d9b08c', '#7d5645'], ['#b98662', '#613f33'], ['#e2bea0', '#8a6353'], ['#8d5f45', '#472e26']];
const HAIR = ['#15130f', '#2b1d14', '#4a4038', '#0f1116'];
const CUTS = [
  'M13 20c-1-9 4-13 11-13s12 4 11 13l-2-5c-6 1-12 0-17-3z', // court
  'M12 21c-2-10 4-15 12-15s14 5 12 15l-2-6-20 0z', // épais
  'M9 17h30l-3-3c0-6-5-9-12-9S12 8 12 14z', // casquette
  'M14 14c2-5 5-7 10-7s8 2 10 7c-6-3-14-3-20 0z', // ras
];
const IMAGES = `${import.meta.env.BASE_URL}images/`;
/** Images absentes : on ne les redemande pas. */
const missing = new Set<string>();
/** Vues déjà dessinées. Les autres lieux n'ont pas d'image : on ne les demande pas, une erreur 404 resterait en console. */
const VIEWS = new Set<string>(['epicerie', 'garage', 'bar', 'rue_acacias', 'rue_moulin', 'rue_gare']);
function useImage(path: string | null): { src: string; onError: () => void } | null {
  const [, retry] = useState(0);
  if (!path || missing.has(path)) return null;
  return { src: `${IMAGES}${path}.webp`, onError: () => { missing.add(path); retry((n) => n + 1); } };
}
/** Le visage d'un homme, dans la tenue de son modèle 3D. Sans image, le portrait dessiné. */
export function Portrait({ id, scar }: { id: number; scar: boolean }) {
  const face = faceOf(id);
  const image = useImage(face && `portraits/${face}`);
  return image ? <img class="portrait" alt="" width="192" height="192" draggable={false} {...image} /> : <DrawnPortrait id={id} scar={scar} />;
}
/** Vue d'un lieu. Sans image, rien : la mise en page se referme. */
export function Place({ id, class: cls = '' }: { id: 'epicerie' | StreetId | BusinessId; class?: string }) {
  const image = useImage(VIEWS.has(id) ? `lieux/${id}` : null);
  return image && <img class={`lieu ${cls}`} alt="" loading="lazy" decoding="async" width="800" height="400" draggable={false} {...image} />;
}

/** Portrait dessiné, stable pour un même homme. Le balafré porte sa cicatrice. */
function DrawnPortrait({ id, scar }: { id: number; scar: boolean }) {
  let h = Math.imul(id + 7, 2654435761);
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  h = (h ^ (h >>> 13)) >>> 0;
  const [lit, dark] = SKIN[h % 4]!;
  const hair = HAIR[(h >>> 3) % 4]!;
  const beard = (h >>> 6) % 3;
  return (
    <svg class="portrait" viewBox="0 0 48 48" aria-hidden="true">
      <rect width="48" height="48" fill="#1d222b" />
      <path d="M30 0h18v48H36z" fill="#2a313d" />
      <path d="M4 48c1-9 8-12 14-13h12c6 1 13 4 14 13z" fill="#0d0f13" />
      <path d="M19 34l5 8 5-8 3 1-8 13-8-13z" fill={(h >>> 9) % 2 ? '#c9c6bd' : '#39414e'} />
      <path d="M19 29h10v7l-5 4-5-4z" fill={dark} />
      <path d="M14 17c0-7 4-10 10-10s10 3 10 10c0 9-4 16-10 16S14 26 14 17z" fill={lit} />
      <path d="M14 17c0-7 4-10 10-10l-1 10 2 5-2 2 1 9c-6 0-10-7-10-16z" fill={dark} />
      <path d="M16.8 16.6l4.4.7M26.8 17.3l4.4-.7" stroke={hair} stroke-width="1.5" />
      <path d="M18 19.6h2.4M27.6 19.6H30" stroke="#0d0f13" stroke-width="1.7" />
      <path d="M21 28.2h6" stroke="#0d0f13" stroke-width="1.2" />
      {beard === 1 && <path d="M15 23c2 4 4 3 6 3h6c2 0 4 1 6-3-1 7-5 11-9 11s-8-4-9-11z" fill={hair} opacity="0.9" />}
      {beard === 2 && <path d="M19.5 25.5h9l1 2h-11z" fill={hair} />}
      <path d={CUTS[(h >>> 12) % 4]} fill={hair} />
      {scar && <path d="M28 14l4 11M28.5 20l3-1M29.5 23l3-1" stroke="#7a2436" stroke-width="1.2" fill="none" />}
    </svg>
  );
}
