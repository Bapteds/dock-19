/** Où on en est sur l'écran, et ce qui y est visé : à la souris, aux flèches, à la molette. Rien ici ne touche à la partie. */
import { isPhoneOut } from '../../core/phone';
import type { AppId, GameState } from '../../core/types';
import { store } from '../store';

export type Page =
  | { id: 'accueil' } | { id: AppId } | { id: 'fiche'; contactId: string } | { id: 'fil'; contactId: string } | { id: 'cliche'; photoId: number };
const HOME: Page = { id: 'accueil' };

let pages: Page[] = [HOME];
/** Change à chaque page : elle entre dans la clé du composant. */
let turn = 0;
export const page = (): Page => pages[pages.length - 1];
export const pageKey = (): string => { const p = page(); return `${turn}:${p.id}${'contactId' in p ? p.contactId : 'photoId' in p ? p.photoId : ''}`; };
const turned = (): void => { turn++; store.notify(); };

export function open(next: Page): void {
  pages.push(next);
  turned();
}
export function goHome(quiet = false): void {
  if (pages.length === 1) return;
  pages = [HOME];
  if (!quiet) store.sound('clic');
  turned();
}
/** Page d'avant. Faux : on était à l'accueil. */
export function goBack(): boolean {
  if (pages.length === 1) return false;
  pages.pop();
  store.sound('clic');
  turned();
  return true;
}
/** Ouvrir directement une conversation, l'accueil derrière. */
export function openThread(contactId: string): void {
  pages = [HOME, { id: 'fil', contactId }];
  turned();
}

/** Retour, Échap : en ligne on raccroche, sinon la page d'avant, sinon on range. */
export function back(state: GameState): void {
  const { call } = state.phone;
  if (call) store.dispatch(call.direction === 'entrant' && call.stage === 'sonne' ? { type: 'phone_answer', accept: false } : { type: 'phone_hang_up' });
  else if (!goBack()) store.dispatch({ type: 'phone_out', out: false });
}
export const stow = (): void => { const s = store.api.getState(); if (s && isPhoneOut(s)) store.dispatch({ type: 'phone_out', out: false }); };

// --- Ce qui est visé ---------------------------------------------------------------------------

const screen = (): HTMLElement | null => document.querySelector('.tel-ecran');
const targets = (root: HTMLElement): HTMLElement[] => [...root.querySelectorAll<HTMLElement>('[data-cible]')].filter((e) => e.offsetParent !== null && !e.closest('[data-hors]'));
const aimed = (root: HTMLElement): HTMLElement | null => root.querySelector<HTMLElement>('[data-vise]');

function aim(el: HTMLElement | null, scroll: boolean): void {
  const root = screen(), old = root && aimed(root);
  if (old === el) return;
  old?.removeAttribute('data-vise');
  el?.setAttribute('data-vise', '');
  if (scroll) el?.scrollIntoView({ block: 'nearest' });
}
export function aimAt(e: Event): void {
  aim((e.target as HTMLElement).closest<HTMLElement>('[data-cible]'), false);
}
/** Aux flèches : la cible la plus proche dans cette direction. Aucune en hauteur : la page défile. */
export function move(dx: number, dy: number): void {
  const root = screen();
  if (!root) return;
  const list = targets(root), from = aimed(root);
  if (!from || !list.includes(from)) { aim(root.querySelector<HTMLElement>('[data-premier]') ?? list[0] ?? null, true); return; }
  const a = from.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
  let best: HTMLElement | null = null, gap = Infinity;
  for (const el of list) {
    if (el === from) continue;
    const b = el.getBoundingClientRect(), x = b.left + b.width / 2 - ax, y = b.top + b.height / 2 - ay;
    const along = x * dx + y * dy, aside = Math.abs(x * dy) + Math.abs(y * dx);
    // Sur la même ligne, une cible à côté n'est pas « en dessous » ; en changeant de ligne, l'écart de côté compte peu.
    if (along < 6 || (dx !== 0 && aside > Math.max(a.height, b.height) * 0.6)) continue;
    const score = along + aside * (dy ? 0.35 : 1.5);
    if (score < gap) { gap = score; best = el; }
  }
  if (best) aim(best, true);
  else if (dy) root.querySelector('.tel-page')?.scrollBy({ top: dy * 60 });
}
export function press(): void {
  const root = screen(), el = root && aimed(root);
  if (el) el.click();
  else move(0, 1);
}
/** Molette : la page défile ; si elle tient à l'écran, la visée se déplace. */
export function wheel(e: WheelEvent): void {
  const list = screen()?.querySelector('.tel-page');
  if (list && list.scrollHeight > list.clientHeight + 2) return;
  const now = performance.now();
  if (now - wheeled < 90 || Math.abs(e.deltaY) < 4) return;
  wheeled = now;
  move(0, Math.sign(e.deltaY));
}
let wheeled = 0;
