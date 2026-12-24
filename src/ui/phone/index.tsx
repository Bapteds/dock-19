/**
 * Téléphone à l'écran. Propriétaire : dev-telephone. Monté par `ui/index.tsx` si `PHONE_OPEN`, hors bilan.
 * Sorti : une coque et ses pages, redessinées seulement quand ce qu'elles montrent change. Rangé : un bouton, et ce qui presse.
 */
import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { contactById, deviceOf, inDanger, isHushed, isPhoneLive, isPhoneOut, nameOf, shortNameOf, networkOf, noticesOf, phoneText, unreadOf } from '../../core/phone';
import { clockOf, temperatureOf } from '../../core/city';
import { V4_OPEN } from '../../core/query';
import type { GameState } from '../../core/types';
import { PHONE } from '../../data';
import { Icon } from '../icons';
import { keyLabel } from '../keyboard';
import { whyNot } from '../parts';
import { store, useGame, useLocal } from '../store';
import { money } from '../text';
import { freshNow, togglePhone } from './act';
import { Bars, Bell, Cell } from './glyphs';
import { Adverts, Agenda, Bank, Burner, Camera, Garage, Jobs, Market, News, PhotoPage, Radio, Team } from './apps';
import { aimAt, back, goHome, openThread, page, pageKey, stow, wheel } from './nav';
import { CallScreen, Card, Contacts, Home, Key, Log, Messages, Settings, Thread, line } from './pages';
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

function Shell() {
  const s = useGame(shownKey), { phone } = s;
  useMark('telephone');
  const live = isPhoneLive(s) && networkOf(s) > 0, low = phone.settings.battery && phone.battery < PHONE.battery.low;
  return (
    <>
    {page().id !== 'accueil' && <div class="tel-dessus">{noticesOf(s).filter((n) => n.kind === 'venue' || n.kind === 'evenement').map((n) => <p key={n.key} class="poche-ligne">{line(n.text)}</p>)}</div>}
    <aside class={`tel coque-${phone.settings.shell}`} aria-label="Téléphone" onWheel={wheel}>
      <div class={`tel-ecran fond-${phone.settings.wallpaper} ${phone.on ? '' : 'eteint'}`} onPointerMove={aimAt}>
        {phone.on && (
          <div class="tel-barre">
            <Bars level={networkOf(s)} />
            <span class="grandit" />
            {phone.settings.silent && <Bell off />}
            <span class="chiffre">{Math.ceil(phone.battery)} %</span><Cell value={phone.battery} low={low} />
          </div>
        )}
        {!phone.on ? <Off s={s} /> : !live && !phone.call ? <p class="tel-vide">Pas de réseau ici.</p> : phone.call ? <CallScreen s={s} /> : phone.inUse === 'jetable' ? <Burner s={s} /> : <Page s={s} />}
        {phone.on && !phone.call && <Banner s={s} />}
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
/** Un message arrive pendant qu'on regarde autre chose. */
function Banner({ s }: { s: GameState }) {
  const now = freshNow(), contact = now && contactById(s, now.contactId), message = now && s.phone.messages[now.contactId]?.find((m) => m.id === now.messageId);
  if (!contact || !message || message.read || page().id === 'accueil') return null;
  return <div class="tel-bandeau"><Key class="tel-carte" onClick={() => openThread(contact.id)}><Icon id="bulle" /><span><b>{shortNameOf(s, contact)}</b><em>{line(message.text)}</em></span></Key></div>;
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
const guiding = (s: GameState): boolean => !s.phone.hints.includes('sortir') && s.phase === 'mission' && s.mission!.elapsed > GUIDE_AFTER && !inDanger(s);

function Pocket() {
  const s = useGame((x) => {
    const { phone } = x;
    return `${phone.on}${isHushed(x)}${unread(x)}${phone.call?.stage}${phone.call?.id}${freshNow()?.messageId}${guiding(x)}${Number(phone.memo.rappelA ?? 0) > x.time.now}${phone.trips.map((t) => `${t.stage}${t.purpose}${t.delayCause}${Math.ceil((t.arrivesAt - x.time.now) / 5)}`).join()}${phone.deals.map((d) => `${d.stage}${Math.ceil((d.at - x.time.now) / 5)}`).join()}${phone.incidents.map((i) => `${i.stage}${Math.ceil((i.until - x.time.now) / 5)}`).join()}${deviceOf(x)?.signs.length}`;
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
/** À côté du bouton : l'appel, sinon le dernier message, sinon qui arrive. Une seule chose à la fois, sauf ceux qui viennent. */
function Beside({ s, ringing }: { s: GameState; ringing: boolean }): ComponentChildren {
  const { phone } = s;
  if (ringing) {
    const who = contactById(s, phone.call!.contactId);
    return (
      <div class="poche-avis appel" role="alert"><p><b>{who ? nameOf(s, who) : 'Numéro inconnu'}</b><small>T'appelle</small></p>
        <button type="button" class="oui" onClick={() => store.dispatch({ type: 'phone_answer', accept: true })}>Décrocher</button>
        <button type="button" class="non" onClick={() => store.dispatch({ type: 'phone_answer', accept: false })}>Refuser</button>
      </div>
    );
  }
  const now = freshNow(), contact = now && contactById(s, now.contactId), message = now && phone.messages[now.contactId]?.find((m) => m.id === now.messageId);
  const others = noticesOf(s).filter((x) => x.kind === 'venue' || x.kind === 'evenement' || x.kind === 'ligne' || x.kind === 'marche' || x.key === 'silencieux');
  return (
    <>
      {others.map((x) => <p key={x.key} class="poche-ligne">{phoneText(x.text)}</p>)}
      {contact && message && !message.read ? (
        <button type="button" class="poche-avis" onClick={togglePhone}><p><b>{shortNameOf(s, contact)}</b><small>{phoneText(message.text)}</small></p></button>
      ) : guiding(s) && <p class="poche-ligne guide-tel"><kbd>{keyLabel('telephone')}</kbd> Sors ton téléphone pour appeler tes hommes</p>}
    </>
  );
}
