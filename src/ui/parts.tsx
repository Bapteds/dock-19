/** Briques communes. */
import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { checkCommand } from '../core/sim';
import type { Command, Cost, GameState, Item, RejectReason, Resources, UnlockId } from '../core/types';
import { BONUSES, LOOT } from '../data';
import { Icon, Portrait, type IconId } from './icons';
import { store, useLocal, type ModalSpec } from './store';
import { REASONS, int, itemData, itemStats, missing, modText, money, unlockHint } from './text';

/** Raison du refus d'une commande, en phrase utile ; null si elle passe. */
export function whyNot(state: GameState, command: Command, hint: { cost?: Cost | null; clean?: boolean; unlock?: UnlockId; say?: Partial<Record<RejectReason, string>> } = {}): string | null {
  const reason = checkCommand(state, command);
  if (!reason) return null;
  if (reason === 'trop_cher' && hint.cost) return missing(state, hint.cost, hint.clean);
  if (reason === 'argent_propre' && hint.cost) return `${missing(state, hint.cost, true)} : fais blanchir le sale`;
  if (reason === 'verrouille' && command.type === 'send_team' && !state.unlocks.includes('missions_equipe')) return unlockHint('missions_equipe');
  if (reason === 'verrouille' && hint.unlock && !state.unlocks.includes(hint.unlock)) return unlockHint(hint.unlock);
  return hint.say?.[reason] ?? REASONS[reason];
}

interface ButtonProps {
  children: ComponentChildren;
  onClick?: () => void;
  /** Envoyée au clic. */
  command?: Command;
  /** Affichée sous le libellé, et bloque le clic. */
  why?: string | null;
  kind?: 'plein' | 'simple' | 'nu';
  icon?: IconId;
  shortcut?: string;
  sound?: 'clic' | 'valide' | 'ouvre';
  autoFocus?: boolean;
  label?: string;
  pressed?: boolean;
  class?: string;
}
/** Un bouton grisé reste atteignable au clavier et affiche toujours sa raison. */
export function Button(p: ButtonProps) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (p.autoFocus) ref.current?.focus(); }, []);
  return (
    <button
      ref={ref} type="button" autofocus={p.autoFocus} class={`bouton ${p.kind ?? 'simple'} ${p.class ?? ''}`}
      aria-disabled={p.why ? 'true' : undefined} aria-label={p.label} aria-pressed={p.pressed}
      onClick={() => {
        if (p.why) { store.sound('refus'); return; }
        store.sound(p.sound ?? (p.command ? 'valide' : 'clic'));
        if (p.command) store.dispatch(p.command);
        p.onClick?.();
      }}
    >
      <span class="bouton-ligne">
        {p.icon && <Icon id={p.icon} />}
        <span>{p.children}</span>
        {p.shortcut && <kbd>{p.shortcut}</kbd>}
      </span>
      {p.why && <span class="raison">{p.why}</span>}
    </button>
  );
}

const RES: { id: keyof Resources; icon: IconId; name: string }[] = [
  { id: 'money', icon: 'argent', name: 'argent' }, { id: 'materials', icon: 'materiaux', name: 'matériaux' },
  { id: 'influence', icon: 'influence', name: 'influence' }, { id: 'parts', icon: 'pieces', name: 'pièces' },
];
export const RESOURCES = RES;
/**
 * Prix ou gain. Avec `have`, ce qui manque est barré d'accent. `dirty` : part de l'argent qui arrive dans la bourse sale,
 * en plus de `value.money` ; chaque somme prend alors la couleur de sa bourse.
 */
export function Amounts({ value, have, sign = '', digits = 0, dirty }: { value: Resources; have?: Resources; sign?: string; digits?: number; dirty?: number }) {
  const shown = RES.filter((r) => value[r.id] > 0);
  if (!shown.length && !dirty) return <span class="doux">rien</span>;
  return (
    <span class="montants">
      {!!dirty && <span class="sale" title="argent sale"><Icon id="argent" />{sign}{int(dirty)}<span class="sr"> argent sale</span></span>}
      {shown.map((r) => (
        <span key={r.id} class={have && have[r.id] < value[r.id] ? 'manque' : dirty !== undefined && r.id === 'money' ? 'propre' : ''} title={dirty !== undefined && r.id === 'money' ? 'argent propre' : r.name}>
          <Icon id={r.icon} />{sign}{digits ? value[r.id].toLocaleString('fr-FR', { maximumFractionDigits: digits }) : int(value[r.id])}
          <span class="sr"> {r.name}</span>
        </span>
      ))}
    </span>
  );
}

/**
 * Argent sale (ambre) et propre (vert pâle), toujours côte à côte, jamais un total.
 * `named` : les mots à côté des nombres, pour les écrans qu'on lit posément.
 */
export function Purses({ dirty, clean, named }: { dirty: number | null; clean: number | null; named?: boolean }) {
  return (
    <span class="argents">
      {dirty !== null && <span class="sale" title="Argent sale">{money(dirty)}{named ? <small> sale</small> : <span class="sr"> d'argent sale</span>}</span>}
      {clean !== null && <span class="propre" title="Argent propre">{money(clean)}{named ? <small> propre</small> : <span class="sr"> d'argent propre</span>}</span>}
    </span>
  );
}
/** Un prix, dans la couleur de la bourse qui le paie. `libre` : le sale d'abord, le propre complète. */
export function Price({ value, clean }: { value: number; clean?: boolean }) {
  return <b class={`chiffre ${clean ? 'propre' : ''}`} title={clean ? 'Argent propre seulement' : 'Argent sale d\'abord, le propre complète'}>{money(value)}</b>;
}

const TURN = 2 * Math.PI * 22;
/** Visage cerclé de vie : l'anneau se vide, puis rougit. */
export function Ring({ id, scar = false, value, max, small }: { id: number; scar?: boolean; value: number; max: number; small?: boolean }) {
  const ratio = Math.min(1, Math.max(0, value / Math.max(1, max)));
  return (
    <span class={`anneau ${small ? 'petit' : ''} ${ratio < LOW ? 'bas' : ''}`} role="meter" aria-label="Vie" aria-valuenow={Math.ceil(Math.max(0, value))} aria-valuemin={0} aria-valuemax={Math.round(max)}>
      <Portrait id={id} scar={scar} />
      <svg viewBox="0 0 48 48" aria-hidden="true">
        <circle class="reste" cx="24" cy="24" r="22" />
        <circle class="plein" cx="24" cy="24" r="22" stroke-dasharray={TURN.toFixed(1)} stroke-dashoffset={(TURN * (1 - ratio)).toFixed(1)} />
      </svg>
    </span>
  );
}
/** Part de vie sous laquelle l'anneau devient rouge. */
export const LOW = 0.35;

export function Bar({ value, max = 1, tone = '', label }: { value: number; max?: number; tone?: string; label: string }) {
  const ratio = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  return (
    <span class={`barre ${tone}`} role="meter" aria-label={label} aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={Math.round(max)}>
      <i style={{ transform: `scaleX(${ratio.toFixed(3)})` }} />
    </span>
  );
}

/** Plaque de rue : le motif du jeu, cadre double, couleur du camp qui tient la rue. */
export function Plaque({ children, tone = '', small }: { children: ComponentChildren; tone?: string; small?: boolean }) {
  return <span class={`plaque ${tone} ${small ? 'petite' : ''}`}><span>{children}</span></span>;
}

export function ItemName({ item }: { item: Item }) {
  return (
    <span class={`objet-nom r-${item.rarity}`}>
      <b>{itemData(item.base).name}</b> <small>{LOOT.rarities[item.rarity].name}</small>
    </span>
  );
}
export function ItemTile({ item, note, selected, onClick }: { item: Item; note?: string; selected?: boolean; onClick?: () => void }) {
  return (
    <button type="button" class={`tuile r-${item.rarity}`} aria-pressed={selected} onClick={() => { store.sound('clic'); onClick?.(); }}>
      <Icon id={item.base} />
      <span class="tuile-texte"><ItemName item={item} />{note && <small class="doux">{note}</small>}</span>
      <span class="crans" aria-hidden="true">{item.bonuses.map((_, i) => <i key={i} />)}{item.unique && <Icon id="etoile" />}</span>
    </button>
  );
}
/** Valeurs d'un objet, avec l'écart par rapport à celui qui est porté. */
export function ItemSheet({ item, against }: { item: Item; against?: Item | null }) {
  const other = against && against.id !== item.id ? itemStats(against) : null;
  const lines = itemStats(item);
  const lost = other?.filter((o) => !lines.some((l) => l.id === o.id)) ?? [];
  return (
    <div class="fiche">
      <dl class="valeurs">
        {lines.map((l) => {
          const before = other?.find((o) => o.id === l.id);
          const delta = other ? l.value - (before?.value ?? 0) : 0;
          const good = l.lessIsBetter ? delta < 0 : delta > 0;
          return (
            <div key={l.id}>
              <dt>{l.name}</dt>
              <dd>
                {other && Math.abs(delta) > 0.004
                  ? <><small class="doux">{before?.text ?? '0'} →</small><span class={good ? 'mieux' : 'moins'}>{l.text} {good ? '▲' : '▼'}</span></> : l.text}
              </dd>
            </div>
          );
        })}
        {lost.map((l) => <div key={l.id}><dt>{l.name}</dt><dd><small class="doux">{l.text} →</small><span class={l.lessIsBetter ? 'mieux' : 'moins'}>rien</span></dd></div>)}
      </dl>
      {item.unique && (
        <p class="unique r-legendaire"><Icon id="etoile" /><span><b>{BONUSES.uniques[item.unique].name}</b> {BONUSES.uniques[item.unique].description}</span></p>
      )}
    </div>
  );
}
export const bonusLine = (item: Item): string => item.bonuses.map((b) => modText(b.id, b.value)).join(', ');

/** Chrome ferme une fenêtre native au deuxième Échap, même refusé. Sans cela, un procès resterait sans réponse possible. */
export function stayOpen(e: Event): void {
  const dialog = e.currentTarget as HTMLDialogElement;
  if (dialog.isConnected && !dialog.open) dialog.showModal();
}
/** `<dialog>` natif : le reste de la page devient inerte et le focus reste dedans. */
export function Modals() {
  const { modals } = useLocal((l) => l.modals.length);
  const top = modals.at(-1);
  return top ? <ModalBox key={modals.length} spec={top} /> : null;
}
function ModalBox({ spec }: { spec: ModalSpec }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    const before = document.activeElement as HTMLElement | null;
    dialog.showModal();
    if (!dialog.querySelector('[autofocus]')) dialog.focus();
    return () => { dialog.close(); if (before?.isConnected) before.focus(); };
  }, []);
  const free = spec.dismissable !== false;
  return (
    <dialog
      ref={ref} tabIndex={-1} class={`fenetre ${spec.wide ? 'large' : ''} ${spec.aside ? 'a-cote' : ''}`} aria-label={spec.title}
      onCancel={(e) => { e.preventDefault(); if (free) store.closeModal(); }} onClose={stayOpen}
    >
      <header>
        <h2>{spec.heading?.() ?? spec.title}</h2>
        {free && <button type="button" class="rond" aria-label="Fermer" onClick={() => store.closeModal()}><Icon id="fermer" /></button>}
      </header>
      {spec.body()}
    </dialog>
  );
}
export function confirmModal(o: { title: string; text: string; yes: string; no?: string; onYes: () => void }): void {
  store.openModal({
    title: o.title,
    body: () => (
      <>
        <p>{o.text}</p>
        <div class="actions">
          <Button onClick={() => store.closeModal()} autoFocus>{o.no ?? 'Annuler'}</Button>
          <Button kind="plein" onClick={() => { store.closeModal(true); o.onYes(); }}>{o.yes}</Button>
        </div>
      </>
    ),
  });
}
