/**
 * Ponctuation française : une ligne ne se coupe jamais avant « : », « ; », « ! », « ? », « % », « $ », ni à l'intérieur des guillemets.
 * Posé une fois, sur chaque texte que Preact écrit. Ce qui s'écrit sans lui (`overlay.ts`) passe par `tied`. Les données ne changent pas.
 */
import { options, type VNode } from 'preact';

const LOOSE = / (?=[:;!?%$»])/g, OPENED = /« /g;
/** Les mêmes mots, l'espace devenue insécable. */
export const tied = (text: string): string => (text.includes(' ') ? text.replace(LOOSE, '\u00a0').replace(OPENED, '«\u00a0') : text);
/** La même chose dans du HTML, sans toucher aux balises. */
export const tiedHtml = (html: string): string => html.replace(/(^|>)([^<]+)/g, (_, edge: string, text: string) => edge + tied(text));

const before = options.vnode;
options.vnode = (vnode: VNode) => {
  // Un texte est un nœud sans type, dont les « props » sont la chaîne elle-même.
  const text = vnode as unknown as { type: unknown; props: unknown };
  if (text.type === null && typeof text.props === 'string') text.props = tied(text.props);
  before?.(vnode);
};
