/** Icônes hors de Preact : texte SVG pour les étiquettes, images pour les cartes dessinées. */
import { h, render } from 'preact';
import { Icon, type IconId } from './icons';

const drawings = new Map<IconId, string>();
export function svg(id: IconId): string {
  let text = drawings.get(id);
  if (text === undefined) {
    const box = document.createElement('div');
    render(h(Icon, { id }), box);
    drawings.set(id, text = box.innerHTML);
  }
  return text;
}

const images = new Map<string, HTMLImageElement>();
/** Image d'une icône dans une couleur. Absente la première fois, le temps d'être décodée. */
export function glyph(id: IconId, color: string): HTMLImageElement | null {
  const key = `${id}${color}`;
  let image = images.get(key);
  if (!image) {
    image = new Image();
    const text = svg(id).replace('<svg ', `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" style="color:${color}" `);
    image.src = `data:image/svg+xml,${encodeURIComponent(text)}`;
    images.set(key, image);
  }
  return image.complete && image.naturalWidth ? image : null;
}
