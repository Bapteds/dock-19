/**
 * Téléphone à l'écran. Propriétaire : dev-telephone. Monté par `ui/index.tsx` si `PHONE_OPEN`, hors bilan.
 * Sorti : une coque et ses pages, redessinées seulement quand ce qu'elles montrent change. Rangé : un bouton, et ce qui presse.
 */
import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { contactById, deviceOf, inDanger, isHushed, isPhoneLive, isPhoneOut, nameOf, shortNameOf, networkOf, noticesOf, phoneText, unreadOf } from '../../core/phone';
import { clockOf, temperatureOf } from '../../core/city';
import { V4_OPEN } from '../../core/query';
import type { Contact, GameState, Message } from '../../core/types';
import { PHONE } from '../../data';
import { advised } from '../guide';
import { isBurglar } from '../guest';
import { Icon } from '../icons';
import { keyLabel } from '../keyboard';
import { whyNot } from '../parts';
import { store, useGame, useLocal } from '../store';
import { money } from '../text';
import { freshNow, togglePhone } from './act';
import { Bars, Bell, Cell } from './glyphs';
import { Adverts, Agenda, Bank, Burner, Camera, Garage, Jobs, Market, News, PhotoPage, Radio, Team } from './apps';
import { aimAt, back, goHome, openThread, page, pageKey, stow, wheel } from './nav';
import { CallScreen, Card, Contacts, Face, Home, Key, Log, Messages, Settings, Thread, line, noticeLine, useRing } from './pages';
import { PlanPage } from './plan';
import './phone.css';

/** Une marque posée sur `<html>` tant que c'est affiché : les autres coins de l'écran font de la place. */
function useMark(name: 'telephone' | 'poche'): void {
  useLayoutEffect(() => {
    document.documentElement.dataset[name] = '1';
    return () => { delete document.documentElement.dataset[name]; };
  }, []);
}

export function Phone() {
  const s = useGame((x) => `${isPhoneOut(x)}${x.mission?.sortie?.civic}${x.phase === 'mission' && !x.mission?.sortie?.player}${deviceOf(x) !== null}${x.player.status.kind}`);
  if (isPhoneOut(s)) return <Shell />;
  // Mission du menu, tribunal, prison, hôpital : il n'a pas son téléphone.
  const mine = s.phase === 'planque' || (s.mission?.sortie?.player === true && !s.mission.sortie.civic);
  if (!mine || s.player.status.kind !== 'libre') return null;
  return deviceOf(s) ? <Pocket /> : <NoPhone />;
}

/** Jeté ou saisi, rien en poche : où en reprendre un. À la planque, c'est ici ; dehors, au comptoir avec la touche d'action. */
function NoPhone() {
  const s = useGame((x) => `${x.phase}${whyNot(x, NEW)}${x.resources.money}`), { panel, prep } = useLocal((l) => `${l.panel}${l.prep !== null}`), why = whyNot(s, NEW);
  return (
    <aside class={`poche ${s.phase === 'planque' && (panel || prep) ? 'a-cote' : ''}`} aria-label="Pas de téléphone">
      {s.phase === 'planque' ? <button type="button" class="poche-avis neuf" disabled={why !== null} onClick={() => { store.dispatch(NEW); store.sound('valide'); }}><Icon id="telephone" /><p><b>Acheter un téléphone</b><small>{why ?? `${money(PHONE.price.normal)}, numéro neuf`}</small></p></button>
        : <p class="poche-ligne">Plus de téléphone. Rachètes-en un à la planque ou en boutique.</p>}
    </aside>
  );
}
const NEW = { type: 'phone_buy', model: 'normal' } as const;

// --- Sorti --------------------------------------------------------------------------------------

/** Pages qui suivent un autre système : relues deux fois par seconde, le temps qu'on les regarde. */
const STEADY = new Set<string>(['accueil', 'contacts', 'messages', 'appels', 'reglages', 'fil']);
/** Tout ce que les pages montrent. Le détail des phrases ne change jamais : le nombre de messages suffit. */
function shownKey(s: GameState): string {
  const { phone } = s, { call, settings } = phone;
  const men = s.men.map((m) => { const u = s.mission?.units.find((x) => x.manId === m.id); return `${Math.round(m.loyalty)}${m.injury?.severity}${u?.life}${u && u.memo.venue === undefined}`; }).join();
  let talks = 0;
  for (const id in phone.messages) for (const m of phone.messages[id]) talks += 1 + (m.read ? 1000 : 0) + m.replies.length * 1e6;
  const trips = phone.trips.map((t) => `${t.stage}${t.purpose}${Math.ceil((t.arrivesAt - s.time.now) / 5)}${t.delay > 0}${t.delayCause}`).join();
  const sky = V4_OPEN ? `${s.city.weather.current}${Math.round(temperatureOf(s))}` : '';
  const { id } = page(), live = call ? 0 : STEADY.has(id) ? phone.deals.map((d) => `${d.stage}${Math.ceil((d.at - s.time.now) / 5)}`).join() + phone.incidents.map((i) => i.stage).join() + deviceOf(s)?.signs.length : Math.floor(s.time.now * 2);
  return [live, phone.inUse, phone.main?.number, phone.burner?.callsLeft, phone.photos.length, phone.victims.map((v) => `${v.id}${v.doubt}`).join(), pageKey(), Math.floor(clockOf(s.time.now).hour * 6), sky, Math.round(phone.battery), phone.on, networkOf(s), JSON.stringify(settings), call && `${call.id}${call.stage}${call.line?.key}${call.line?.variant}${call.choices.length}`,
    talks, phone.log.length, unreadOf(s), phone.hints.length, phone.contacts.map((c) => `${c.favorite}${c.gone}${c.mood}${c.history.length}`).join(), men, trips, s.remote.missions.length, freshNow()?.messageId, Number(phone.memo.rappelA ?? 0) > s.time.now].join('|');
}

/** Rangé : une copie inerte de l'écran redescend dans la poche, puis disparaît. Rien ne tourne ensuite. */
function useStow(): { current: HTMLElement | null } {
  const shell = useRef<HTMLElement>(null);
  useLayoutEffect(() => () => {
    const el = shell.current, parent = el?.parentElement;
    if (!el || !parent) return;
    const ghost = el.cloneNode(true) as HTMLElement, at = el.querySelector('.tel-page')?.scrollTop ?? 0;
    ghost.classList.add('range');
    ghost.inert = true;
    ghost.setAttribute('aria-hidden', 'true');
    parent.append(ghost);
    ghost.querySelector('.tel-page')?.scrollTo(0, at);
    setTimeout(() => ghost.remove(), STOW);
  }, []);
  return shell;
}
/** Comme `tel-range` dans `phone.css`. */
const STOW = 170;

function Shell() {
  const s = useGame((x) => `${shownKey(x)}${x.phone.call !== null && x.time.paused}`), { phone } = s, shell = useStow(), news = phone.call || page().id === 'accueil' ? null : arrived(s);
  useMark('telephone');
  const live = isPhoneLive(s) && networkOf(s) > 0, low = phone.settings.battery && phone.battery < PHONE.battery.low;
  return (
    <>
    {page().id !== 'accueil' && <div class="tel-dessus">{noticesOf(s).filter((n) => n.kind === 'venue' || n.kind === 'evenement').map((n) => <p key={n.key} class="poche-ligne">{noticeLine(s, n)}</p>)}</div>}
    <aside ref={shell} class={`tel coque-${phone.settings.shell}`} aria-label="Téléphone" onWheel={wheel}>
      <div class={`tel-ecran fond-${phone.settings.wallpaper} ${phone.on ? '' : 'eteint'}`} onPointerMove={aimAt}>
        {phone.on && (news ? <Banner s={s} {...news} /> : (
          <div class="tel-barre">
            <Bars level={networkOf(s)} />
            <span class="grandit" />
            {phone.settings.silent && <Bell off />}
            <span class="chiffre">{Math.ceil(phone.battery)} %</span><Cell value={phone.battery} low={low} />
          </div>
        ))}
        {!phone.on ? <Off s={s} /> : !live && !phone.call ? <p class="tel-vide">Pas de réseau ici.</p> : phone.call ? <CallScreen s={s} /> : phone.inUse === 'jetable' ? <Burner s={s} /> : <Page s={s} />}
      </div>
      <div class="tel-menton">
        <button type="button" title="Retour (Échap)" aria-label="Retour" onClick={() => back(s)}><Icon id="retour" /></button>
        <button type="button" title="Accueil" aria-label="Accueil" onClick={() => { if (!phone.call) goHome(); }}><i /></button>
        <button type="button" title="Ranger" aria-label="Ranger" onClick={stow}><kbd>{keyLabel('telephone')}</kbd></button>
      </div>
    </aside>
    </>
  );
}
function Page({ s }: { s: GameState }) {
  const p = page();
  switch (p.id) {
    case 'accueil': return <Home s={s} />;
    case 'contacts': return <Contacts s={s} />;
    case 'fiche': return <Card s={s} contactId={p.contactId} />;
    case 'messages': return <Messages s={s} />;
    case 'fil': return <Thread s={s} contactId={p.contactId} key={p.contactId} />;
    case 'appels': return <Log s={s} />;
    case 'reglages': return <Settings s={s} />;
    case 'equipe': return <Team s={s} />;
    case 'banque': return <Bank s={s} />;
    case 'photo': return <Camera s={s} />;
    case 'cliche': return <PhotoPage s={s} photoId={p.photoId} />;
    case 'marche': return <Market s={s} />;
    case 'annonces': return <Adverts s={s} />;
    case 'garage': return <Garage s={s} />;
    case 'carte': return <PlanPage s={s} />;
    case 'actus': return <News s={s} />;
    case 'radio': return <Radio s={s} />;
    case 'contrats': return <Jobs s={s} />;
    case 'agenda': return <Agenda s={s} />;
  }
}
function Off({ s }: { s: GameState }) {
  const empty = s.phone.settings.battery && s.phone.battery <= 0;
  return (
    <div class="tel-eteint">
      {empty ? <p>Batterie vide.<small>Elle se recharge à la planque et en voiture.</small></p>
        : <><p>Éteint</p><Key premier onClick={() => store.dispatch({ type: 'phone_power', on: true })}>Allumer</Key></>}
    </div>
  );
}
/** Le message qui vient d'arriver, tant qu'il n'est pas lu. */
function arrived(s: GameState): { contact: Contact; message: Message } | null {
  const now = freshNow(), contact = now && contactById(s, now.contactId), message = now && s.phone.messages[now.contactId]?.find((m) => m.id === now.messageId);
  return contact && message && !message.read ? { contact, message } : null;
}
/** Un message arrive pendant qu'on regarde autre chose : il passe dans la barre du haut, à la place du réseau. La page ne bouge pas et reste lisible. */
function Banner({ s, contact, message }: { s: GameState; contact: Contact; message: Message }) {
  return <div class="tel-barre neuf"><Key key={message.id} label={`Message de ${shortNameOf(s, contact)}`} onClick={() => openThread(contact.id)}><Icon id="bulle" /><b>{shortNameOf(s, contact)}</b><em>{line(message.text)}</em></Key></div>;
}

// --- Rangé --------------------------------------------------------------------------------------

/** Compter les messages demande de tous les lire : seulement quand il s'est passé quelque chose. */
let counted = { rev: -1, id: -1, n: 0 };
function unread(s: GameState): number {
  if (counted.rev !== store.rev || counted.id !== s.nextId) counted = { rev: store.rev, id: s.nextId, n: unreadOf(s) };
  return counted.n;
}
/** Le premier rappel attend que le joueur ait vu la ville. */
const GUIDE_AFTER = 6;
const guiding = (s: GameState): boolean => !s.phone.hints.includes('sortir') && s.phase === 'mission' && s.mission!.elapsed > GUIDE_AFTER && !inDanger(s) && !advised(s);

function Pocket() {
  const s = useGame((x) => {
    const { phone } = x;
    return `${phone.on}${isHushed(x)}${unread(x)}${phone.call?.stage}${phone.call?.id}${phone.call !== null && x.time.paused}${freshNow()?.messageId}${guiding(x)}${Number(phone.memo.rappelA ?? 0) > x.time.now}${phone.trips.map((t) => `${t.stage}${t.purpose}${t.delayCause}${Math.ceil((t.arrivesAt - x.time.now) / 5)}`).join()}${phone.deals.map((d) => `${d.stage}${Math.ceil((d.at - x.time.now) / 5)}`).join()}${phone.incidents.map((i) => `${i.stage}${Math.ceil((i.until - x.time.now) / 5)}`).join()}${deviceOf(x)?.signs.length}`;
  });
  const { panel, prep } = useLocal((l) => `${l.panel}${l.prep !== null}`);
  useMark('poche');
  // Les alertes de rue se posent juste au-dessus, quoi qu'il affiche.
  const box = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const el = box.current!, set = (): void => { document.documentElement.style.setProperty('--poche', `${el.offsetHeight}px`); };
    set();
    const seen = new ResizeObserver(set);
    seen.observe(el);
    return () => seen.disconnect();
  }, []);
  const { phone } = s, n = unread(s), ringing = phone.call?.stage === 'sonne' && phone.call.direction === 'entrant', live = isPhoneLive(s);
  return (
    <aside ref={box} class={`poche ${s.phase === 'planque' && (panel || prep) ? 'a-cote' : ''}`} aria-label="Téléphone rangé">
      <Beside s={s} ringing={ringing} />
      <button type="button" class={`poche-bouton ${ringing && !isHushed(s) ? 'sonne' : ''} ${live ? '' : 'eteint'}`} title={live ? 'Sortir ton téléphone' : 'Ton téléphone est éteint'} onClick={togglePhone}>
        <i class="poche-ecran" /><kbd>{keyLabel('telephone')}</kbd>{n > 0 && <b class="tel-puce chiffre">{n}<span class="sr"> à voir</span></b>}
      </button>
    </aside>
  );
}
/** Rangé, ça sonne : qui, combien de temps encore, et les deux réponses. */
function Ringing({ s }: { s: GameState }) {
  const who = contactById(s, s.phone.call!.contactId), answer = (accept: boolean) => store.dispatch({ type: 'phone_answer', accept });
  return (
    <div class="poche-avis appel" role="alert" style={useRing(s)}>
      {who && <Face state={s} contact={who} />}
      <p><b>{who ? nameOf(s, who) : 'Numéro inconnu'}</b><small>T'appelle</small></p>
      <button type="button" class="oui" title="Décrocher" aria-label="Décrocher" onClick={() => answer(true)}><Icon id="telephone" /></button>
      <button type="button" class="non" title="Refuser" aria-label="Refuser" onClick={() => answer(false)}><Icon id="telephone" /></button>
      <i class="poche-reste" />
    </div>
  );
}
/** À côté du bouton : l'appel, sinon le dernier message, sinon qui arrive. Une seule chose à la fois, sauf ceux qui viennent. */
function Beside({ s, ringing }: { s: GameState; ringing: boolean }): ComponentChildren {
  if (ringing) return <Ringing key={s.phone.call!.id} s={s} />;
  const news = arrived(s);
  const others = noticesOf(s).filter((x) => x.kind === 'venue' || x.kind === 'evenement' || x.kind === 'ligne' || x.kind === 'marche' || x.key === 'silencieux').filter((x) => x.key !== 'silencieux' || isBurglar(s));
  return (
    <>
      {others.map((x) => <p key={x.key} class="poche-ligne">{noticeLine(s, x)}</p>)}
      {news ? (
        <button type="button" class="poche-avis" onClick={togglePhone}><p><b>{shortNameOf(s, news.contact)}</b><small>{phoneText(news.message.text)}</small></p></button>
      ) : guiding(s) && <p class="poche-ligne guide-tel"><kbd>{keyLabel('telephone')}</kbd> Sors ton téléphone pour appeler tes hommes</p>}
    </>
  );
}
