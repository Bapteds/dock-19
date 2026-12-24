/** À côté du personnage : l'action possible, le meuble ouvert, la serrure. Suit sa place à l'écran, image par image. */
import { useEffect, useRef } from 'preact/hooks';
import { bagRoom, bagSize } from '../core/player';
import { isActive } from '../core/query';
import { interiorOf, needleAt } from '../core/world';
import type { GameState, LockTest, Unit } from '../core/types';
import { GOODS } from '../data';
import { doing } from './combat';
import { mustLeave } from './blame';
import { hero, others, proposal } from './direct';
import { placesText } from './bag';
import { keyLabel } from './keyboard';
import { LOOT_NAMES, WAY_NAMES, canSurrender, openFurniture, ranked } from './offers';
import { slow } from './hero';
import { store, useMission } from './store';
import { REASONS, money } from './text';

/** Pose l'élément à droite du personnage, ou à gauche près du bord. */
export function NearHero() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0;
    const follow = () => {
      raf = requestAnimationFrame(follow);
      const el = ref.current, u = hero();
      if (!el?.firstChild || !u) return;
      const alpha = store.frame?.alpha ?? 1;
      const p = store.api.renderer.project({ x: u.prevPos.x + (u.pos.x - u.prevPos.x) * alpha, z: u.prevPos.z + (u.pos.z - u.prevPos.z) * alpha }, 1.1);
      if (!p) return;
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize), gap = 2.7 * rem;
      const x = p.x + gap + el.offsetWidth > innerWidth - rem ? p.x - gap - el.offsetWidth : p.x + gap;
      const y = Math.min(innerHeight - el.offsetHeight - rem, Math.max(rem, p.y - rem * 0.6));
      el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    };
    follow();
    return () => cancelAnimationFrame(raf);
  }, []);
  return <div class="pres" ref={ref} data-hud><Lock /><Found /><Act /></div>;
}

const progress = (u: Unit): number | null => (u.actionTotal > 0 && u.actionLeft > 0 ? Math.round((1 - u.actionLeft / u.actionTotal) * 20) / 20 : null);
/** Tâche de cambriolage tenue par lui : entrée ou fouille. Son avancée est dessinée au sol par le rendu. */
function task(s: GameState, u: Unit): string | null {
  const { active } = s.homes, t = active?.task;
  if (!active || t?.unitId !== u.id || active.lock) return null;
  const loot = t.kind === 'fouille' ? interiorOf(store.api.map, active.homeId)?.furniture.find((f) => f.index === t.index)?.loot : null;
  // Déjà entré : la même tâche le fait ressortir, toujours par la fenêtre.
  if (t.kind === 'entree') return active.enteredBy !== null ? 'Sortir par la fenêtre' : active.memo.entree === 'fenetre' ? WAY_NAMES.fenetre : WAY_NAMES.force.replace('Forcer', 'Ouvrir');
  return t.index < 0 ? 'Couper l\'alarme' : loot ? LOOT_NAMES[loot] : 'Fouiller';
}
const SHOWN = 2;
function Act() {
  useMission((_, s) => {
    const u = hero(s);
    if (!u) return '';
    const p = proposal(s), t = task(s, u);
    return [u.life, u.vehicleId, slow(s, u), p?.id, p?.label, p?.reason, others(s).map((o) => o.id + o.reason).join(), u.order?.type, doing(u), progress(u) !== null, t, s.homes.active?.lock !== null, canSurrender(s), mustLeave(s) && s.mission?.kind, s.player.memo.rendu === true].join('|');
  });
  const s = store.api.getState()!, u = hero(s);
  if (!u || !isActive(u) || s.homes.active?.lock) return null;
  if (s.player.memo.rendu === true) return <p class="invite"><b>Mains levées</b><small>bouge pour te raviser</small></p>;
  const agir = <kbd>{keyLabel('agir')}</kbd>;
  const now = task(s, u);
  if (now) return <p class="invite">{agir}<b>{now}</b><small>arrêter</small></p>;
  if (u.order && progress(u) !== null) return <p class="invite"><b>{doing(u)}</b></p>;
  const give = canSurrender(s) && <p class="invite autre"><kbd>{keyLabel('rendre')}</kbd><span>Te rendre</span></p>;
  // Prend la place des autres choix : rien de plus à l'écran. Pendant la prise il doit tenir : on le prévient sans le renvoyer.
  const leave = mustLeave(s) && <p class="invite somme"><b>{s.mission?.kind === 'prise' ? 'Il va frapper' : 'Éloigne-toi, ou il frappe'}</b></p>;
  if (u.vehicleId !== null) return leave || slow(s, u) ? <>{leave}{slow(s, u) && <p class="invite">{agir}<b>Descendre</b></p>}{give}</> : null;
  const p = proposal(s);
  // Le contenu d'un meuble a déjà sa liste.
  // Deux meubles pareils : une seule fois le mot.
  const more = [...new Set(others(s).filter((o) => !(p?.id.startsWith('prendre:') && o.id.startsWith('prendre:'))).map((o) => (o.note ? `${o.label} (${o.note.toLowerCase()})` : o.label)))].filter((l) => l !== p?.label);
  return (
    <>
      {leave}
      {p && <p class={`invite ${p.reason ? 'refus' : ''}`} key={p.id}>{agir}<b>{p.label}</b>{p.reason && <small>{p.note ?? REASONS[p.reason]}</small>}</p>}
      {!leave && more.length > 0 && <p class="invite autre"><kbd>{keyLabel('autre')}</kbd><span>{more.slice(0, SHOWN).join(', ')}{more.length > SHOWN && '…'}</span></p>}
      {give}
    </>
  );
}

/** Le meuble ouvert : ce qu'il contient, sa taille, et la place qui reste. */
function Found() {
  useMission((_, s) => {
    const u = hero(s), box = u && openFurniture(s, u.pos);
    return box ? [box.index, box.goods.map((g) => g.id).join(), bagRoom(s), proposal(s)?.id].join('|') : '';
  });
  const s = store.api.getState()!, u = hero(s);
  const box = u && isActive(u) ? openFurniture(s, u.pos) : null;
  if (!box) return null;
  const room = bagRoom(s), now = proposal(s)?.id;
  return (
    <ul class="trouvailles" aria-label="Dans le meuble">
      <header><span>Sac <kbd>{keyLabel('sac')}</kbd></span><span>{room} sur {placesText(bagSize(s))}</span></header>
      {ranked(s, box.goods).map((g) => {
        const { name, size } = GOODS[g.kind];
        return <li key={g.id} class={`${now === `prendre:${g.id}` ? 'vise' : ''} ${size > room ? 'trop' : ''}`}><b>{name}</b><span>{placesText(size)}</span><b class="chiffre">{money(g.value)}</b></li>;
      })}
    </ul>
  );
}

/** Crochetage : l'aiguille va et vient, il faut appuyer dans la zone verte. */
function Lock() {
  const m = useMission((_, s) => { const l = s.homes.active?.lock; return l ? [l.startedAt, l.hits, l.misses, l.center, l.width].join('|') : ''; });
  const lock = m && store.api.getState()!.homes.active?.lock;
  return lock ? <Needle lock={lock} /> : null;
}
function Needle({ lock }: { lock: LockTest }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    let raf = 0;
    const move = () => {
      raf = requestAnimationFrame(move);
      const s = store.api.getState(), l = s?.homes.active?.lock;
      // L'instant du pas décide : on montre celui-là, sans avance ni retard.
      if (s && l && ref.current) ref.current.style.left = `${(needleAt(l, s.time.now) * 100).toFixed(1)}%`;
    };
    move();
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <div class="serrure" role="group" aria-label="Crochetage">
      <span class="serrure-piste"><i style={{ left: `${(lock.center - lock.width / 2) * 100}%`, width: `${lock.width * 100}%` }} /><b ref={ref} /></span>
      <span class="serrure-points">
        <kbd>{keyLabel('agir')}</kbd>
        {Array.from({ length: lock.needed }, (_, i) => <i key={i} class={i < lock.hits ? 'fait' : ''} />)}
        <small>{lock.misses ? `${lock.maxMisses - lock.misses} essai${lock.maxMisses - lock.misses > 1 ? 's' : ''} de trop avant l'échec` : 'dans la zone verte'}</small>
      </span>
    </div>
  );
}
