/** À côté du personnage : l'action possible, le meuble ouvert, la serrure. Suit sa place à l'écran, image par image. */
import { Fragment } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { isStalling } from '../core/npc/demand';
import { isStartled } from '../core/npc/react';
import { bagRoom, bagSize, isDirect } from '../core/player';
import { hasSupply } from '../core/player/bag';
import { vaultPause } from '../core/player/heist';
import { intentOf } from '../core/player/move';
import { isPhoneOut } from '../core/phone';
import { angleDelta, distance, headingTo, isActive, vehicleById } from '../core/query';
import { interiorOf, lineOfSight, needleAt } from '../core/world';
import type { GameState, LockTest, Unit } from '../core/types';
import { GOODS, NPC } from '../data';
import { doing } from './combat';
import { mustLeave } from './blame';
import { areaOf, carArea, common, faced, placeOf, type Area } from './faced';
import { hero, isPressed, others, proposal, quickCrime, shownOthers, writeQuick } from './direct';
import { placesText } from './bag';
import { keyLabel } from './keyboard';
import { LOOT_NAMES, WAY_NAMES, canSurrender, heldByFight, isCrime, openFurniture, ranked, vaultLeft, type Offer } from './offers';
import { slow } from './hero';
import { Safe } from './safe';
import { store, useMission } from './store';
import { REASONS, VAULT_AWAY, VAULT_COMING, money } from './text';
import { FloorTag, GuardHint, Lift, Mailboxes, lockOf } from './tower';
import { CarCard, returnCar } from './dealers';
import { Counter, ShutDoor, shutterOf, windowOffer } from './venues';
import { TaxiCard, TaxiRide, inTaxi } from './taxi';

type Side = 'droite' | 'gauche' | 'dessous' | 'dessus';
/** Millisecondes de place libre avant de revenir à sa place habituelle. */
const SETTLE = 700;
const SIDES: readonly Side[] = ['droite', 'gauche', 'dessous', 'dessus'];

/** Pose l'élément à droite du personnage. Ailleurs autour de lui s'il y couvrirait un habitant ou sortirait de l'écran. */
export function NearHero() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0, side: Side = 'droite', freeAt = 0;
    const follow = () => {
      raf = requestAnimationFrame(follow);
      const el = ref.current, s = store.api.getState(), u = hero(s);
      if (!el?.firstChild || !s || !u) return;
      const alpha = store.frame?.alpha ?? 1, { renderer } = store.api, at = placeOf(u, alpha);
      const p = renderer.project(at, 1.1);
      if (!p) return;
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize), gap = 2.7 * rem;
      const w = el.offsetWidth, h = el.offsetHeight, wide = innerWidth - rem;
      // L'invite à menacer se pose au-dessus : ce qu'il lisait déjà ne bouge pas.
      const top = el.querySelector<HTMLElement>('.menace'), up = top ? top.offsetHeight + 0.3 * rem : 0;
      // En voiture, il se pose au bord de la carrosserie, jamais dessus.
      const ride = vehicleById(s, u.vehicleId), car = ride && carArea(ride, alpha), edge = 0.7 * rem;
      const spot = (to: Side): Area => {
        const level = car && to === 'dessous' ? car.b + edge : car && to === 'dessus' ? car.t - edge - h : to === 'dessous' ? renderer.project(at, 0).y + 1.2 * rem : to === 'dessus' ? renderer.project(at, 2.3).y - 0.6 * rem - h : p.y - rem * 0.6 - up;
        const l = to === 'droite' ? (car ? car.r + edge : p.x + gap) : to === 'gauche' ? (car ? car.l - edge : p.x - gap) - w : Math.min(wide - w, Math.max(rem, p.x - w / 2));
        const t = Math.min(innerHeight - h - rem, Math.max(rem, level));
        return { l, t, r: l + w, b: t + h };
      };
      const people = faced(s).map((o) => areaOf(s, o, alpha));
      const cost = (to: Side): number => {
        const a = spot(to);
        return people.reduce((sum, b) => sum + common(a, b), 0) + (a.l < rem || a.r > wide ? 1e6 : 0);
      };
      // Il garde sa place tant qu'elle ne gêne pas : jamais d'aller-retour d'une image à l'autre.
      const now = performance.now();
      if (cost(side) > 0) {
        side = SIDES.reduce((best, to) => (cost(to) < cost(best) ? to : best), side);
        freeAt = now;
      } else if (side !== 'droite') {
        if (cost('droite') > 0) freeAt = now;
        else if (now - freeAt > SETTLE) side = 'droite';
      }
      if (el.dataset.cote !== side) el.dataset.cote = side;
      const { l, t } = spot(side);
      el.style.transform = `translate(${Math.round(l)}px, ${Math.round(t)}px)`;
    };
    follow();
    return () => cancelAnimationFrame(raf);
  }, []);
  return <div class="pres" ref={ref} data-hud><Safe name="menace et serrure"><Threaten /><Lock /></Safe><Safe name="fiches"><Found /><Lift /><Mailboxes /><CarCard /><Counter /><TaxiCard /><ShutDoor /><GuardHint /></Safe><Safe name="touche Agir"><Act /></Safe><Safe name="étage"><FloorTag /></Safe></div>;
}

/** Une arme levée se sent jusqu'à deux fois la portée de la voix, à 15 degrés près : comme dans `npc/react.ts`. */
const AIM_REACH = 2, AIM_CONE = Math.PI / 12;
/** Argent obtenu tant de fois sous la menace : il connaît le geste. */
const LEARNED = 3;
/** Un habitant vient de le découvrir et n'a encore rien décidé. `ailleurs` : l'arme est levée, mais pas vers lui. */
function startled(s: GameState): 'lever' | 'ailleurs' | null {
  const u = hero(s);
  if (!u || !isActive(u) || !isDirect(s, u) || isPhoneOut(s) || s.player.memo.rendu === true) return null;
  const reach = NPC.demand.range * (u.weapon.id === 'poings' ? 1 : AIM_REACH);
  let near: Unit | null = null, gap = reach;
  for (const o of s.mission!.units) {
    const mind = s.npc.minds[o.id], d = distance(o.pos, u.pos);
    if (!mind || !isStartled(mind) || !isActive(o) || !o.visible || d > gap || !lineOfSight(s, store.api.map, u.pos, o.pos)) continue;
    near = o;
    gap = d;
  }
  if (!near) return null;
  const { aiming, aim } = intentOf(s);
  if (!aiming) return 'lever';
  // Le curseur compte, pas le corps : il met un instant à se tourner.
  return Math.abs(angleDelta(aim ? headingTo(u.pos, aim) : u.heading, headingTo(u.pos, near.pos))) > AIM_CONE ? 'ailleurs' : null;
}
/** Une ou deux secondes pour le tenir en joue : une seule ligne, au-dessus du reste. */
function Threaten() {
  useMission((_, s) => startled(s) ?? '');
  const s = store.api.getState()!, now = startled(s);
  if (!now) return null;
  return <p class={`invite menace ${s.stats.passants_braques >= LEARNED ? 'su' : ''}`}><kbd>{now === 'lever' ? 'Clic droit' : 'Souris'}</kbd><b>{now === 'lever' ? 'le menacer' : 'vers lui'}</b></p>;
}

const progress = (u: Unit): number | null => (u.actionTotal > 0 && u.actionLeft > 0 ? Math.round((1 - u.actionLeft / u.actionTotal) * 20) / 20 : null);
/** Tâche de cambriolage tenue par lui : entrée ou fouille. Son avancée est dessinée au sol par le rendu. */
function task(s: GameState, u: Unit): string | null {
  const { active, hall } = s.homes, t = active?.task;
  if (hall?.unitId === u.id && !hall.lock) return WAY_NAMES.force;
  if (!active || t?.unitId !== u.id || active.lock) return null;
  const loot = t.kind === 'fouille' ? interiorOf(store.api.map, active.homeId)?.furniture.find((f) => f.index === t.index)?.loot : null;
  // Déjà entré : la même tâche le fait ressortir, toujours par la fenêtre.
  if (t.kind === 'entree') return active.enteredBy !== null ? 'Sortir par la fenêtre' : active.memo.entree === 'fenetre' ? WAY_NAMES.fenetre : shutterOf(s, active.homeId) ? 'Forcer le rideau' : WAY_NAMES.force.replace('Forcer', 'Ouvrir');
  return t.index < 0 ? 'Couper l\'alarme' : loot ? LOOT_NAMES[loot] : 'Fouiller';
}
const SHOWN = 2;
const isDemand = (o: Offer | null): boolean => o?.command?.type === 'demand' && o.reason === null;
/** Exigence sur quelqu'un déjà en train d'en satisfaire une autre. */
function obeys(s: GameState, o: Offer | null): boolean {
  const c = o?.command;
  return c?.type === 'demand' && o!.reason !== null && 'unitId' in c.target && (s.npc.minds[c.target.unitId]?.demand ?? null) !== null;
}
/** Le coffre ne s'ouvrira pas de sa main : le dire, et dire quoi faire. */
const stalls = (s: GameState): boolean => !!s.mission?.units.some((o) => isActive(o) && isStalling(s.npc.minds[o.id]));
/** Une petite fiche ouverte prend la place des choix. */
const sheetOpen = (): boolean => store.local.lift !== null || store.local.car !== null || store.local.counter !== null || store.local.taxi !== null;
/** Un délit que la touche fait tout de suite : écrit comme une action, pas comme un choix. */
function Quick({ id, label }: { id: string; label: string }) {
  useEffect(() => { writeQuick(id); return () => writeQuick(null); }, [id]);
  return <p class="invite rapide"><kbd>{keyLabel('autre')}</kbd><b class="delit">{label}</b></p>;
}
/** La porte des coffres en pause : son homme n'y est plus. Secondes qui restent, et s'il revient déjà. */
function waiting(s: GameState, u: Unit): { left: number; coming: boolean; before: boolean } | null {
  const pause = vaultPause(s);
  return pause && { left: vaultLeft(s, { type: 'ramasser', containerId: pause.box.id }, u) ?? 0, coming: pause.coming, before: pause.before };
}
function Act() {
  useMission((_, s) => {
    const u = hero(s);
    if (!u) return '';
    const p = proposal(s), t = task(s, u);
    return [u.life, u.vehicleId, slow(s, u), p?.id, p?.label, p?.reason, others(s).map((o) => o.id + o.reason).join(), quickCrime(s)?.id, isPressed(s), u.order?.type, doing(u), progress(u) !== null, vaultLeft(s, u.order, u), JSON.stringify(waiting(s, u)), heldByFight(s, u), p?.price, p?.note, t, lockOf(s) !== null, sheetOpen(), windowOffer(s, u)?.reason, returnCar(s) !== null, inTaxi(s), canSurrender(s), mustLeave(s) && s.mission?.kind, s.player.memo.rendu === true, startled(s) !== null, obeys(s, p), stalls(s)].join('|');
  });
  const s = store.api.getState()!, u = hero(s);
  if (!u || !isActive(u) || lockOf(s) || sheetOpen()) return null;
  if (s.player.memo.rendu === true) return <p class="invite"><b>Mains levées</b><small>bouge pour te raviser</small></p>;
  const agir = <kbd>{keyLabel('agir')}</kbd>;
  const now = task(s, u);
  if (now) return <p class={`invite ${startled(s) ? 'calme' : ''}`}>{agir}<b>{now}</b><small>arrêter</small></p>;
  // La porte de la salle des coffres est longue : on dit combien de temps tenir.
  const left = vaultLeft(s, u.order, u);
  if (u.order && progress(u) !== null) return <p class="invite"><b>{left === null ? doing(u) : 'Ouvrir la salle des coffres'}</b>{left !== null && <small class="chiffre">encore {left} s</small>}</p>;
  const give = canSurrender(s) && <p class="invite autre"><kbd>{keyLabel('rendre')}</kbd><span>Te rendre</span></p>;
  // Prend la place des autres choix : rien de plus à l'écran. Pendant la prise il doit tenir : on le prévient sans le renvoyer.
  const leave = mustLeave(s) && <p class="invite somme"><b>{s.mission?.kind === 'prise' ? 'Il va frapper' : 'Éloigne-toi, ou il frappe'}</b></p>;
  const away = waiting(s, u);
  if (away) return <>{leave}<p class="invite refus"><b>{away.before ? VAULT_COMING : VAULT_AWAY}</b><small class="chiffre">{away.coming && !away.before ? 'il revient, ' : ''}encore {away.left} s</small></p>{give}</>;
  if (inTaxi(s)) return <>{leave}<TaxiRide />{give}</>;
  const serve = windowOffer(s, u);
  if (u.vehicleId !== null) return leave || slow(s, u) ? <>{leave}{slow(s, u) && <p class="invite">{agir}<b>{returnCar(s) ? 'Rendre la voiture' : 'Descendre'}</b></p>}{serve && <p class="invite autre"><kbd>{keyLabel('autre')}</kbd><span>{serve.label}{serve.reason && serve.note && ` (${serve.note.toLowerCase()})`}</span></p>}{give}</> : null;
  const p = proposal(s);
  // Le contenu d'un meuble a déjà sa liste.
  // Deux meubles pareils : une seule fois le mot.
  const quick = quickCrime(s), more = [...new Map(shownOthers(s)
    .map((o): [string, boolean] => [o.note ? `${o.label} (${o.note.toLowerCase()})` : o.label, isCrime(s, o)]))];
  // Le temps de la surprise, un seul geste compte : les autres choix attendent.
  const wait = startled(s) !== null;
  // Il tient quelqu'un : ce qu'il peut encore exiger se lit aussi bien que la touche Agir.
  const held = isDemand(p) && others(s)[0] !== undefined && isDemand(others(s)[0]!);
  const words = more.slice(0, SHOWN), fake = stalls(s);
  return (
    <>
      {leave}
      {fake && <p class="invite refus obeit"><b>Il fait semblant : il n'ouvrira pas</b><small>{hasSupply(s, 'perceuse') ? 'ouvre le coffre toi-même, à la perceuse' : 'il te faut une perceuse, chez un receleur'}</small></p>}
      {fake && obeys(s, p) ? null : obeys(s, p) ? <p class="invite refus obeit"><b>Il s'exécute</b><small>reste près de lui</small></p> : p && <p class={`invite ${p.reason ? 'refus' : ''} ${wait ? 'calme' : ''}`} key={p.id}>{agir}<b>{p.label}</b>{!p.reason && p.price && <small>{p.price}</small>}{p.reason && <small>{p.note ?? REASONS[p.reason]}</small>}</p>}
      {heldByFight(s, u) && <p class="invite refus"><b>Repousse-les d'abord</b></p>}
      {/* En fuite, la voiture reste à portée de doigt, même devant quelqu'un de surpris. */}
      {((!leave && !wait) || (quick && isPressed(s))) && (quick ? <Quick id={quick.id} label={quick.label} /> : words.length > 0 && <p class={`invite autre ${held ? 'tenu' : ''}`}><kbd>{keyLabel('autre')}</kbd><span>{words.map(([word, crime], i) => {
        // Le premier est celui que la touche amène. Un délit a sa couleur : on ne le découvre pas après.
        const said = held && i > 0 ? `${word.charAt(0).toLowerCase()}${word.slice(1)}` : word;
        return <Fragment key={word}>{i > 0 && ', '}{held && i === 0 ? <b class={crime ? 'delit' : ''}>{said}</b> : <span class={crime ? 'delit' : ''}>{said}</span>}</Fragment>;
      })}{more.length > SHOWN && '…'}</span></p>)}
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
      <header><span>Sac <kbd>{keyLabel('sac')}</kbd></span><span>{room > 0 ? `${placesText(room)} libre${room > 1 ? 's' : ''}` : 'plein'}</span></header>
      {ranked(s, box.goods).map((g) => {
        const { name, size } = GOODS[g.kind];
        return <li key={g.id} class={`${now === `prendre:${g.id}` ? 'vise' : ''} ${size > room ? 'trop' : ''}`}><b>{name}</b><span>{placesText(size)}</span><b class="chiffre">{money(g.value)}</b></li>;
      })}
    </ul>
  );
}

/** Crochetage : l'aiguille va et vient, il faut appuyer dans la zone verte. */
function Lock() {
  const m = useMission((_, s) => { const l = lockOf(s); return l ? [l.startedAt, l.hits, l.misses, l.center, l.width].join('|') : ''; });
  const lock = m ? lockOf(store.api.getState()!) : null;
  return lock ? <Needle lock={lock} /> : null;
}
function Needle({ lock }: { lock: LockTest }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    let raf = 0;
    const move = () => {
      raf = requestAnimationFrame(move);
      const s = store.api.getState(), l = s && lockOf(s);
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
