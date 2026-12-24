/** Les pages du téléphone. Chacune lit l'état et envoie des commandes ; aucune règle ici. */
import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { clockOf, temperatureOf } from '../../core/city';
import { appsOf, contactById, firstName, nameOf, noAnswerOf, noticesOf, phoneText, relationOf, serviceOf, tripOf, unreadOf, whereIs } from '../../core/phone';
import { V4_OPEN, manById, streetAt, unitById } from '../../core/query';
import type { AppId, CallLogEntry, Contact, GameState, Message, NavTarget, PhoneNotice, PhoneSettings, TextRef } from '../../core/types';
import { CITY, PHONE, PHONE_TEXTS, STREETS } from '../../data';
import { Icon, Portrait, type IconId } from '../icons';
import { store } from '../store';
import { hourOf } from '../text-v4';
import { SERVICE_ICONS } from '../map/blips';
import { Bell, Bin, Sliders } from './glyphs';
import { back, open } from './nav';

const send = store.dispatch.bind(store);
export const stamp = (at: number): string => hourOf(clockOf(at).hour);
export const line = (text: TextRef): string => phoneText(text);

/** Tout ce qui se touche. `premier` : visé d'abord quand on prend les flèches. */
export function Key(p: { onClick: () => void; class?: string; label?: string; pressed?: boolean; premier?: boolean; children: ComponentChildren }) {
  return (
    <button type="button" class={p.class} aria-label={p.label} title={p.label} aria-pressed={p.pressed} data-cible data-premier={p.premier || undefined} onClick={() => { store.sound('clic'); p.onClick(); }}>{p.children}</button>
  );
}
export function Face({ state, contact }: { state: GameState; contact: Contact }) {
  const { ref } = contact;
  if (ref.type === 'homme') return <span class={`tel-photo ${contact.gone ?? ''}`}><Portrait id={ref.manId} scar={manById(state, ref.manId)?.traits.includes('balafre') ?? false} /></span>;
  const kind = serviceOf(contact)?.kind;
  return <span class="tel-photo rond"><Icon id={kind ? SERVICE_ICONS[kind] : 'chapeau'} /></span>;
}
const call = (contactId: string): void => send({ type: 'phone_call', contactId });
const men = (s: GameState): Contact[] => s.phone.contacts.filter((c) => c.kind === 'homme');
const byInterest = (a: Contact, b: Contact): number => Number(b.favorite) - Number(a.favorite) || a.id.localeCompare(b.id, 'fr', { numeric: true });

function Head({ title, children }: { title: string; children?: ComponentChildren }) {
  return <header class="tel-tete"><h2>{title}</h2>{children}</header>;
}
export function Hint({ state, id, children }: { state: GameState; id: string; children: ComponentChildren }) {
  return state.phone.hints.includes(id) ? null : <p class="tel-aide">{children}</p>;
}

// --- Accueil -----------------------------------------------------------------------------------

const APP_ICONS: Partial<Record<AppId, () => ComponentChildren>> = {
  contacts: () => <Icon id="hommes" />, messages: () => <Icon id="bulle" />, appels: () => <Icon id="telephone" />, reglages: () => <Sliders />,
};
const NOTICE_ICONS: Record<PhoneNotice['kind'], IconId> = {
  message: 'bulle', appel: 'telephone', venue: 'aller', marche: 'argent', evenement: 'alerte', batterie: 'alerte', ligne: 'alerte', agenda: 'horloge',
};
const MAX_NOTICES = 3;

export function Home({ s }: { s: GameState }) {
  const { day } = clockOf(s.time.now), sky = V4_OPEN ? s.city.weather.current : null;
  const faces = men(s).filter((c) => c.gone === null).sort(byInterest).slice(0, 4);
  const notices = noticesOf(s).slice(0, MAX_NOTICES), missed = s.phone.log.filter((e) => !e.seen).length, unread = unreadOf(s) - missed;
  const badge: Partial<Record<AppId, number>> = { messages: unread, appels: missed };
  return (
    <div class="tel-accueil">
      <div class="tel-heure"><b class="chiffre">{hourOf(clockOf(s.time.now).hour)}</b><span>Jour {day + 1}{sky && `, ${CITY.weather.types[sky].name.toLowerCase()}, ${Math.round(temperatureOf(s))}°`}</span></div>
      <ul class="tel-avis">{notices.map((n) => <li key={n.key}><Notice s={s} n={n} /></li>)}</ul>
      <div class="tel-bas">
        {faces.length > 0 && <>
          <Hint state={s} id="appeler">Touche un visage : il est appelé tout de suite.</Hint>
          <h3>Appeler</h3>
          <div class="tel-visages">{faces.map((c, i) => <Key key={c.id} premier={i === 0} label={`Appeler ${nameOf(s, c)}`} onClick={() => call(c.id)}><Face state={s} contact={c} /><span>{firstName(nameOf(s, c))}</span></Key>)}</div>
        </>}
        <nav class="tel-applis">
          {appsOf(s).map((id) => APP_ICONS[id] && (
            <Key key={id} onClick={() => open({ id } as Parameters<typeof open>[0])}><i>{APP_ICONS[id]!()}{(badge[id] ?? 0) > 0 && <b class="tel-puce chiffre">{badge[id]}</b>}</i><span>{PHONE_TEXTS.apps[id]}</span></Key>
          ))}
        </nav>
      </div>
    </div>
  );
}
function Notice({ s, n }: { s: GameState; n: PhoneNotice }) {
  const contact = contactById(s, n.contactId), who = contact && (n.kind === 'message' || n.kind === 'appel') ? firstName(nameOf(s, contact)) : null;
  const body = <><Icon id={NOTICE_ICONS[n.kind]} /><span>{who && <b>{who}</b>}<em>{line(n.text)}</em></span></>;
  const go = !contact ? null : n.kind === 'message' ? () => open({ id: 'fil', contactId: contact.id }) : n.kind === 'appel' ? () => open({ id: 'appels' }) : () => open({ id: 'fiche', contactId: contact.id });
  if (n.key === 'silencieux') return <Key class="tel-carte" onClick={() => send({ type: 'phone_settings', settings: { silent: true } })}>{body}</Key>;
  return go ? <Key class={`tel-carte de-${n.kind}`} onClick={go}>{body}</Key> : <div class={`tel-carte de-${n.kind}`}>{body}</div>;
}

// --- Contacts ----------------------------------------------------------------------------------

const PLACES: Record<ReturnType<typeof whereIs>, string> = {
  base: 'À la planque', soin: 'Blessé, au repos', mission: 'En mission', avec_moi: 'Avec toi', en_route: 'En chemin', a_terre: 'À terre', mort: 'Mort', rentre: 'Rentré à la planque',
};
/** Où il est, en quelques mots, avec la rue quand on la connaît. */
function placeOf(s: GameState, c: Contact): string {
  if (c.gone) return c.gone === 'mort' ? 'Mort' : 'Parti du clan';
  if (c.ref.type !== 'homme') { const service = serviceOf(c); return service ? STREETS[service.streetId].name : ''; }
  const at = whereIs(s, c.ref.manId), trip = tripOf(s, c.id);
  if (trip) return line(noticesOf(s).find((n) => n.key === `venue:${trip.id}`)!.text);
  if (at !== 'a_terre' && at !== 'avec_moi') return PLACES[at];
  const { manId } = c.ref, unit = s.mission?.units.find((u) => u.manId === manId);
  return unit ? `${PLACES[at]}, ${STREETS[streetAt(store.api.map, unit.pos)].name}` : PLACES[at];
}
export function Contacts({ s }: { s: GameState }) {
  const list = men(s).sort((a, b) => Number(a.gone !== null) - Number(b.gone !== null) || byInterest(a, b)), others = s.phone.contacts.filter((c) => c.kind !== 'homme' && c.hasNumber && serviceOf(c));
  return (
    <>
      <Head title="Contacts" />
      <div class="tel-page">
        <h3>Tes hommes</h3>
        <ul class="tel-liste">{list.map((c, i) => <Row key={c.id} s={s} c={c} first={i === 0} />)}</ul>
        {others.length > 0 && <><h3>Adresses</h3><ul class="tel-liste">{others.map((c) => <Row key={c.id} s={s} c={c} />)}</ul></>}
      </div>
    </>
  );
}
function Row({ s, c, first }: { s: GameState; c: Contact; first?: boolean }) {
  const name = nameOf(s, c);
  return (
    <li>
      <Key class="tel-ligne" premier={first} onClick={() => open({ id: 'fiche', contactId: c.id })}><Face state={s} contact={c} /><span><b>{name}{c.favorite && <Icon id="etoile" class="tel-favori" />}</b><small>{placeOf(s, c)}</small></span></Key>
      {c.kind === 'homme' && c.gone === null && <Key class="tel-rond" label={`Appeler ${name}`} onClick={() => call(c.id)}><Icon id="telephone" /></Key>}
    </li>
  );
}

const MOODS: Record<Contact['mood'], string> = { content: 'Content', neutre: 'Tranquille', inquiet: 'Inquiet', fache: 'Fâché' };
export function Card({ s, contactId }: { s: GameState; contactId: string }) {
  const c = contactById(s, contactId);
  if (!c) return null;
  const man = c.ref.type === 'homme' ? manById(s, c.ref.manId) : null, service = serviceOf(c), relation = Math.round(relationOf(s, c));
  const why = c.kind === 'homme' ? noAnswerOf(s, c.id) : null;
  // `soigner` et le reste attendent sa réponse : ici, seulement ce qu'on sait avant d'appeler.
  const warning = why === 'en_mission' ? 'Il ne répondra pas pendant sa mission' : why === 'blesse' ? 'Trop blessé pour répondre' : null;
  return (
    <>
      <header class="tel-tete"><h2 class="sr">{nameOf(s, c)}</h2>
        {!c.gone && c.kind === 'homme' && <Key class={`tel-etoile ${c.favorite ? 'oui' : ''}`} pressed={c.favorite} label={c.favorite ? 'Retirer des favoris' : 'Mettre en favori'} onClick={() => send({ type: 'phone_favorite', contactId, favorite: !c.favorite })}><Icon id="etoile" /></Key>}
      </header>
      <div class="tel-page tel-fiche">
        <Face state={s} contact={c} />
        <b class="tel-nom">{nameOf(s, c)}</b>
        <p class="doux">{man ? `Homme du clan, ${man.nickname}` : service ? line({ key: `nom/${c.kind}`, variant: 0, params: {} }) : 'Ancien du clan'}</p>
        <div class="tel-gestes">
          {c.kind === 'homme' && !c.gone && <Key premier onClick={() => call(c.id)}><Icon id="telephone" /><span>Appeler</span></Key>}
          {(s.phone.messages[c.id]?.length ?? 0) > 0 && <Key onClick={() => open({ id: 'fil', contactId })}><Icon id="bulle" /><span>Messages</span></Key>}
          {service && <Key premier onClick={() => goTo({ type: 'point', pos: service.pos })}><Icon id="aller" /><span>Y aller</span></Key>}
        </div>
        {warning && <p class="tel-note">{warning}</p>}
        <dl>
          <div><dt>Où</dt><dd>{placeOf(s, c)}</dd></div>
          {man && !c.gone && <>
            <div><dt>Humeur</dt><dd class={c.mood === 'fache' || c.mood === 'inquiet' ? 'moins' : ''}>{MOODS[c.mood]}</dd></div>
            <div><dt>Loyauté</dt><dd class="tel-jauge"><span><i style={{ width: `${relation}%` }} /></span><b class="chiffre">{relation}</b></dd></div>
          </>}
        </dl>
        {c.history.length > 0 && <><h3>Dernièrement</h3><ul class="tel-histoire">{[...c.history].reverse().map((h) => <li key={h.at}><span>{line(h.text)}</span><small>{stamp(h.at)}</small></li>)}</ul></>}
      </div>
    </>
  );
}
function goTo(target: NavTarget): void {
  send({ type: 'set_target', target });
  store.sound('valide');
  store.toast('Itinéraire posé sur la carte', 'bon');
}

// --- Appels ------------------------------------------------------------------------------------

export function CallScreen({ s }: { s: GameState }) {
  const call = s.phone.call!, c = contactById(s, call.contactId);
  if (!c) return null;
  const incoming = call.stage === 'sonne' && call.direction === 'entrant', talk = call.stage === 'parle';
  return (
    <div class={`tel-appel ${call.stage}`}>
      <div class="tel-qui">
        <Face state={s} contact={c} />
        <b class="tel-nom">{nameOf(s, c)}</b>
        <p class="doux">{incoming ? 'T\'appelle' : call.stage === 'sonne' ? 'Ça sonne' : talk ? 'En ligne' : 'Pas de réponse'}</p>
      </div>
      {call.line && <p class={`tel-replique ${talk ? '' : 'absent'}`} role="status">{line(call.line)}</p>}
      <div class="tel-choix">
        {talk && call.choices.length > 0 && <Hint state={s} id="choisir">Dis-lui quoi faire.</Hint>}
        {call.choices.map((o, i) => <Key key={o.id} premier={i === 0} onClick={() => send({ type: 'phone_choice', choiceId: o.id })}>{line(o.label)}</Key>)}
      </div>
      <div class="tel-raccroche">
        {incoming && <Key class="oui" premier onClick={() => send({ type: 'phone_answer', accept: true })}><Icon id="telephone" /><span>Décrocher</span></Key>}
        <Key class="non" onClick={() => back(s)}><Icon id="telephone" /><span>{incoming ? 'Refuser' : 'Raccrocher'}</span></Key>
      </div>
    </div>
  );
}

const OUTCOMES: Record<CallLogEntry['outcome'], string> = { fini: 'Appel', refuse: 'Refusé', manque: 'Manqué', sans_reponse: 'Sans réponse' };
export function Log({ s }: { s: GameState }) {
  // Les voir ici suffit : ils ne sont plus à signaler.
  useLayoutEffect(() => { for (const id of new Set(s.phone.log.filter((e) => !e.seen).map((e) => e.contactId))) send({ type: 'phone_read', contactId: id }); });
  const list = [...s.phone.log].reverse();
  return (
    <>
      <Head title="Appels" />
      <div class="tel-page">
        {list.length === 0 && <p class="tel-vide">Aucun appel. Tes hommes sont dans Contacts.</p>}
        <ul class="tel-liste">{list.map((e, i) => {
          const c = contactById(s, e.contactId);
          return c && (
            <li key={e.at}>
              <Key class={`tel-ligne ${e.outcome}`} premier={i === 0} onClick={() => open({ id: 'fiche', contactId: c.id })}><Face state={s} contact={c} /><span><b>{nameOf(s, c)}</b><small>{OUTCOMES[e.outcome]} {e.direction === 'entrant' ? 'reçu' : 'passé'}, {stamp(e.at)}</small></span></Key>
              {c.gone === null && <Key class="tel-rond" label={`Rappeler ${nameOf(s, c)}`} onClick={() => call(c.id)}><Icon id="telephone" /></Key>}
            </li>
          );
        })}</ul>
      </div>
    </>
  );
}

// --- Messages ----------------------------------------------------------------------------------

export function Messages({ s }: { s: GameState }) {
  const threads = Object.entries(s.phone.messages).filter(([, l]) => l.length).sort(([, a], [, b]) => b.at(-1)!.at - a.at(-1)!.at);
  return (
    <>
      <Head title="Messages" />
      <div class="tel-page">
        {threads.length === 0 && <p class="tel-vide">Aucun message pour l'instant.</p>}
        <ul class="tel-liste">{threads.map(([id, list], i) => {
          const c = contactById(s, id), last = list.at(-1)!, unread = list.some((m) => !m.read);
          return c && (
            <li key={id}>
              <Key class={`tel-ligne ${unread ? 'neuf' : ''}`} premier={i === 0} onClick={() => open({ id: 'fil', contactId: id })}>
                <Face state={s} contact={c} /><span><b>{firstName(nameOf(s, c))}<small>{stamp(last.at)}</small></b><small class="tel-coupe">{last.from === 'moi' ? 'Toi : ' : ''}{line(last.text)}</small></span>
              </Key>
            </li>
          );
        })}</ul>
      </div>
    </>
  );
}
/** Deux messages plus éloignés que ça : l'heure se réécrit. */
const PAUSE = 120;
export function Thread({ s, contactId }: { s: GameState; contactId: string }) {
  const c = contactById(s, contactId), list = s.phone.messages[contactId] ?? [], end = useRef<HTMLDivElement>(null), [sure, setSure] = useState(false);
  const unread = list.some((m) => !m.read);
  useLayoutEffect(() => { if (unread) send({ type: 'phone_read', contactId }); }, [unread]);
  useLayoutEffect(() => { end.current?.scrollTo({ top: 1e6 }); }, [list.length]);
  if (!c) return null;
  const open = [...list].reverse().find((m) => m.replies.length > 0);
  return (
    <>
      <Head title={firstName(nameOf(s, c))}>
        {c.kind === 'homme' && !c.gone && <Key class="tel-rond" label="Appeler" onClick={() => call(contactId)}><Icon id="telephone" /></Key>}
        {list.length > 0 && (sure
          ? <Key class="tel-efface" onClick={() => { setSure(false); send({ type: 'phone_erase', what: { type: 'conversation', contactId } }); back(s); }}>Tout effacer ?</Key>
          : <Key class="tel-rond calme" label="Effacer la conversation" onClick={() => setSure(true)}><Bin /></Key>)}
      </Head>
      <div class="tel-page tel-fil" ref={end}>
        {list.map((m, i) => <Bubble key={m.id} s={s} m={m} time={i === 0 || m.at - list[i - 1].at > PAUSE} />)}
      </div>
      {open && (
        <div class="tel-reponses">
          <Hint state={s} id="repondre">Choisis ta réponse, il agit aussitôt.</Hint>
          {open.replies.map((r, i) => <Key key={r.id} premier={i === 0} onClick={() => send({ type: 'phone_reply', contactId, messageId: open.id, replyId: r.id })}>{line(r.label)}</Key>)}
        </div>
      )}
    </>
  );
}
function Bubble({ s, m, time }: { s: GameState; m: Message; time: boolean }) {
  const { attachment } = m;
  // Un homme rentré ou disparu n'est plus un lieu où aller.
  const target = attachment?.type !== 'lieu' ? null : attachment.target.type !== 'homme' ? attachment.target
    : s.mission?.units.some((u) => attachment.target.type === 'homme' && u.manId === attachment.target.manId && unitById(s, u.id)?.life !== 'parti') ? attachment.target : null;
  return (
    <>
      {time && <time>{stamp(m.at)}</time>}
      <div class={`tel-bulle ${m.from}`}><p>{line(m.text)}</p>{target && <Key onClick={() => goTo(target)}><Icon id="carte" />Y aller</Key>}</div>
    </>
  );
}

// --- Réglages ----------------------------------------------------------------------------------

/** Dans l'ordre de `audio/phone.ts`, puis de `render/phone.ts`. */
const RINGTONES = ['Pouls', 'Verre', 'Bois', 'Souffle'];
const SHELLS = ['Ardoise', 'Laiton', 'Brique', 'Ivoire'];
const WALLS = ['Nuit', 'Néon', 'Pluie', 'Rideau'];
export function Settings({ s }: { s: GameState }) {
  const { settings } = s.phone, set = (patch: Partial<PhoneSettings>) => send({ type: 'phone_settings', settings: patch });
  const swatches = (id: 'wallpaper' | 'shell', names: string[], title: string) => (
    <div class="tel-reglage colonne"><span>{title}<small>{names[settings[id]]}</small></span>
      <div class={`tel-pastilles ${id}`}>{names.slice(0, PHONE.choices[id]).map((name, i) => <Key key={name} label={name} class={`n${i}`} pressed={settings[id] === i} onClick={() => set({ [id]: i })}><i /></Key>)}</div>
    </div>
  );
  return (
    <>
      <Head title="Réglages" />
      <div class="tel-page tel-reglages">
        <Key class="tel-reglage" premier pressed={settings.silent} onClick={() => set({ silent: !settings.silent })}><Bell off={settings.silent} /><span>Silencieux<small>Il vibre, personne ne l'entend</small></span><i class="tel-inter" /></Key>
        <Key class="tel-reglage" onClick={() => set({ ringtone: (settings.ringtone + 1) % PHONE.choices.ringtone })}><Icon id="lecture" /><span>Sonnerie<small>{RINGTONES[settings.ringtone]}</small></span><em>Changer</em></Key>
        {swatches('wallpaper', WALLS, 'Fond')}
        {swatches('shell', SHELLS, 'Coque')}
        <Key class="tel-reglage" pressed={settings.battery} onClick={() => set({ battery: !settings.battery })}><span>Batterie<small>{settings.battery ? 'Se vide. Se recharge à la planque et en voiture' : 'Toujours pleine'}</small></span><i class="tel-inter" /></Key>
        <Key class="tel-reglage" onClick={() => send({ type: 'phone_power', on: false })}><span>Éteindre<small>Plus aucun appel ni message</small></span></Key>
        <p class="tel-numero">Ton numéro <b class="chiffre">{s.phone.main?.number}</b></p>
      </div>
    </>
  );
}
