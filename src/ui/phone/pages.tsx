/** Les pages du téléphone. Chacune lit l'état et envoie des commandes ; aucune règle ici. */
import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { clockOf, temperatureOf } from '../../core/city';
import { appsOf, contactById, nameOf, shortNameOf, checkRequest, deviceOf, keyFor, noAnswerOf, noticesOf, pactWith, phoneText, quoteOf, relationOf, serviceOf, spanOf, tripOf, unreadOf, whereIs } from '../../core/phone';
import { personOf } from '../../core/npc';
import { V4_OPEN, manById, streetAt, unitById, placeOf as nameOfPlace, placeAt } from '../../core/query';
import type { AppId, CallLogEntry, Contact, DealRequest, GameState, Message, NavTarget, PhoneNotice, PhoneSettings, TextRef, Trip } from '../../core/types';
import { CITY, PHONE, PHONE_TEXTS, STREETS } from '../../data';
import { Icon, Portrait, type IconId } from '../icons';
import { whyNot } from '../parts';
import { store } from '../store';
import { REASONS, money, specialty } from '../text';
import { hourOf } from '../text-v4';
import { SERVICE_ICONS } from '../map/blips';
import { Act, Deals, Snapshot, subjectName } from './apps';
import { Bell, Bin, Sliders, Stranger } from './glyphs';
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
const TRADE_ICONS = { medecin: 'soigner', mecanicien: 'pieces', informateur: 'bulle', taxi: 'monter' } as const;
/** Ceux que ni un portrait, ni un comptoir, ni un métier ne montre. null : la première lettre de leur nom. Un genre oublié ne compile pas. */
const KIND_ICONS: Record<Exclude<Contact['kind'], 'homme' | 'inconnu' | keyof typeof SERVICE_ICONS | keyof typeof TRADE_ICONS>, IconId | null> = { rival: 'poings', client: 'dossier', commercant: 'argent', ami: null, habitant: null, locataire: null };
export const roleOf = (c: Contact): string => tasteOf(c) ?? line({ key: c.ref.type === 'ami' ? `role/ami/${c.ref.friendId}` : `role/${c.kind}`, variant: 0, params: {} });
/** Ce qu'un receleur au goût fixe paie mieux. */
function tasteOf(c: Contact): string | null { const id = serviceOf(c)?.fenceId; return id ? specialty(id) : null; }
export function Face({ state, contact }: { state: GameState; contact: Contact }) {
  const { ref } = contact;
  if (ref.type === 'homme') return <span class={`tel-photo ${contact.gone ?? ''}`}><Portrait id={ref.manId} scar={manById(state, ref.manId)?.traits.includes('balafre') ?? false} /></span>;
  const kind = serviceOf(contact)?.kind, trade = ref.type === 'metier' ? TRADE_ICONS[ref.tradeId] : null;
  if (kind || trade) return <span class={`tel-photo rond ${contact.gone ?? ''}`}><Icon id={kind ? SERVICE_ICONS[kind] : trade!} /></span>;
  if (contact.kind === 'inconnu') return <span class="tel-photo rond inconnu"><Stranger /></span>;
  const icon = contact.kind in KIND_ICONS ? KIND_ICONS[contact.kind as keyof typeof KIND_ICONS] : null;
  return <span class={`tel-photo rond ${contact.kind} ${contact.gone ?? ''}`}>{icon ? <Icon id={icon} /> : <b aria-hidden="true">{nameOf(state, contact).charAt(0)}</b>}</span>;
}
export const callTo = (contactId: string): void => send({ type: 'phone_call', contactId });
const men = (s: GameState): Contact[] => s.phone.contacts.filter((c) => c.kind === 'homme');
const byInterest = (a: Contact, b: Contact): number => Number(b.favorite) - Number(a.favorite) || a.id.localeCompare(b.id, 'fr', { numeric: true });

export function Head({ title, children }: { title: string; children?: ComponentChildren }) {
  return <header class="tel-tete"><h2>{title}</h2>{children}</header>;
}
export function Hint({ state, id, children }: { state: GameState; id: string; children: ComponentChildren }) {
  return state.phone.hints.includes(id) ? null : <p class="tel-aide">{children}</p>;
}

// --- Accueil -----------------------------------------------------------------------------------

const APP_ICONS: Record<AppId, () => ComponentChildren> = {
  contacts: () => <Icon id="chapeau" />, equipe: () => <Icon id="hommes" />, banque: () => <Icon id="argent" />, photo: () => <Icon id="camera" />, marche: () => <Icon id="valise" />,
  annonces: () => <Icon id="jalons" />, garage: () => <Icon id="volant" />, carte: () => <Icon id="carte" />, actus: () => <Icon id="journal" />, radio: () => <Icon id="gyrophare" />,
  contrats: () => <Icon id="dossier" />, agenda: () => <Icon id="horloge" />, messages: () => <Icon id="bulle" />, appels: () => <Icon id="telephone" />, reglages: () => <Sliders />,
};
const NOTICE_ICONS: Record<PhoneNotice['kind'], IconId> = {
  message: 'bulle', appel: 'telephone', venue: 'aller', marche: 'argent', evenement: 'alerte', batterie: 'alerte', ligne: 'alerte', agenda: 'horloge',
};
const MAX_NOTICES = 3;

/** Sous l'icône, une ligne. Le nom entier reste sur l'application ouverte et dans l'infobulle. */
const SHORT: Partial<Record<AppId, string>> = { radio: 'Radio' };
/** Huit applications par page. Gardé le temps de la partie. */
const PER_PAGE = 8;
let sheet = 0;
export function Home({ s }: { s: GameState }) {
  const [, turn] = useState(0), apps = appsOf(s), pages = Math.ceil(apps.length / PER_PAGE), shown = apps.slice(sheet * PER_PAGE, (sheet + 1) * PER_PAGE);
  const { day } = clockOf(s.time.now), sky = V4_OPEN ? s.city.weather.current : null;
  const faces = s.phone.contacts.filter((c) => c.gone === null && c.hasNumber && (c.favorite || c.kind === 'homme')).sort(byInterest).slice(0, 4);
  const notices = noticesOf(s).slice(0, MAX_NOTICES), missed = s.phone.log.filter((e) => !e.seen).length, unread = unreadOf(s) - missed;
  const badge: Partial<Record<AppId, number>> = { messages: unread, appels: missed };
  // Une carte tient en entier ou ne se montre pas : la suivante passe à droite, hors de l'écran, et les flèches l'ignorent.
  const list = useRef<HTMLUListElement>(null);
  useLayoutEffect(() => { const ul = list.current!; for (const li of ul.children as Iterable<HTMLElement> & HTMLCollection) li.toggleAttribute('data-hors', li.offsetLeft - ul.offsetLeft >= ul.clientWidth); });
  return (
    <div class="tel-accueil">
      <div class="tel-heure"><b class="chiffre">{hourOf(clockOf(s.time.now).hour)}</b><span>Jour {day + 1}{sky && `, ${CITY.weather.types[sky].name.toLowerCase()}, ${Math.round(temperatureOf(s))}°`}</span></div>
      <ul class="tel-avis" ref={list}>{notices.map((n) => <li key={n.key}><Notice s={s} n={n} /></li>)}</ul>
      <div class="tel-bas">
        {faces.length > 0 && <>
          <Hint state={s} id="appeler">Touche un visage : il est appelé tout de suite.</Hint>
          <h3>Appeler</h3>
          <div class="tel-visages">{faces.map((c, i) => <Key key={c.id} premier={i === 0} label={`Appeler ${nameOf(s, c)}`} onClick={() => callTo(c.id)}><Face state={s} contact={c} /><span>{shortNameOf(s, c)}</span></Key>)}</div>
        </>}
        <nav class="tel-applis">
          {shown.map((id) => APP_ICONS[id] && (
            <Key key={id} label={PHONE_TEXTS.apps[id]} onClick={() => open({ id } as Parameters<typeof open>[0])}><i>{APP_ICONS[id]!()}{(badge[id] ?? 0) > 0 && <b class="tel-puce chiffre">{badge[id]}</b>}</i><span>{SHORT[id] ?? PHONE_TEXTS.apps[id]}</span></Key>
          ))}
        </nav>
        {pages > 1 && <Key class="tel-suite" label={sheet ? 'Applications principales' : 'Autres applications'} onClick={() => { sheet = (sheet + 1) % pages; turn(sheet); }}>{Array.from({ length: pages }, (_, i) => <i key={i} class={i === sheet ? 'oui' : ''} />)}<span>{sheet ? 'Retour' : 'Plus'}</span></Key>}
      </div>
    </div>
  );
}
/** La phrase d'un avis. D'un ami encore loin, l'heure annoncée plutôt qu'un compte à rebours. */
export function noticeLine(s: GameState, n: PhoneNotice): string {
  const contact = n.kind === 'venue' ? contactById(s, n.contactId) : null, due = contact && dueAt(tripOf(s, contact.id));
  return due ? `${shortNameOf(s, contact)} arrive vers ${due}` : line(n.text);
}
function Notice({ s, n }: { s: GameState; n: PhoneNotice }) {
  const contact = contactById(s, n.contactId), who = contact && (n.kind === 'message' || n.kind === 'appel') ? shortNameOf(s, contact) : null;
  const body = <><Icon id={NOTICE_ICONS[n.kind]} /><span>{who && <b>{who}</b>}<em>{noticeLine(s, n)}</em></span></>;
  const go = n.kind === 'ligne' ? () => open({ id: 'reglages' }) : n.kind === 'marche' ? () => open({ id: 'marche' }) : !contact ? null : n.kind === 'message' ? () => open({ id: 'fil', contactId: contact.id }) : n.kind === 'appel' ? () => open({ id: 'appels' }) : () => open({ id: 'fiche', contactId: contact.id });
  if (n.key === 'silencieux') return <Key class="tel-carte" onClick={() => send({ type: 'phone_settings', settings: { silent: true } })}>{body}</Key>;
  return go ? <Key class={`tel-carte de-${n.kind}`} onClick={go}>{body}</Key> : <div class={`tel-carte de-${n.kind}`}>{body}</div>;
}

// --- Contacts ----------------------------------------------------------------------------------

const PLACES: Record<ReturnType<typeof whereIs>, string> = {
  base: 'À la planque', soin: 'Blessé, au repos', mission: 'En mission', avec_moi: 'Avec toi', en_route: 'En chemin', a_terre: 'À terre', mort: 'Mort', rentre: 'Rentré à la planque',
};
/** Encore loin, personne à montrer sur la carte : l'heure où il sera là. null : il est déjà dans les rues, ou il ne vient pas. */
const dueAt = (trip: Trip | null): string | null => (trip && trip.stage !== 'sur_place' && trip.purpose !== 'rentrer' && trip.unitIds.length === 0 ? stamp(trip.arrivesAt) : null);
/** Où il est, en quelques mots, avec la rue quand on la connaît. */
function placeOf(s: GameState, c: Contact): string {
  if (c.gone) return c.gone === 'mort' ? 'Mort' : c.kind === 'homme' ? 'Parti du clan' : c.kind === 'locataire' ? 'A quitté le logement' : 'A quitté la ville';
  const trip = tripOf(s, c.id), notice = trip && noticesOf(s).find((n) => n.key === `venue:${trip.id}`);
  const due = dueAt(trip);
  if (due) return `Encore loin, là vers ${due}, dans ${spanOf(trip!.arrivesAt - s.time.now)}`;
  if (notice) return line(notice.text);
  if (c.ref.type !== 'homme') { const service = serviceOf(c); return service ? nameOfPlace(store.api.map, service) : ''; }
  const at = whereIs(s, c.ref.manId);
  if (at !== 'a_terre' && at !== 'avec_moi') return PLACES[at];
  const { manId } = c.ref, unit = s.mission?.units.find((u) => u.manId === manId);
  return unit ? `${PLACES[at]}, ${placeAt(store.api.map, unit.pos)}` : PLACES[at];
}
const GROUPS = ['Tes hommes', 'Amis', 'Affaires', 'En ville', 'Rivaux'] as const;
/** La rubrique de chaque genre. Un genre oublié ne compile pas : il manquerait au répertoire sans rien dire. Un numéro inconnu n'y est jamais. */
const GROUP_OF: Record<Exclude<Contact['kind'], 'inconnu'>, (typeof GROUPS)[number]> = {
  homme: 'Tes hommes', ami: 'Amis', receleur: 'Affaires', boutique: 'Affaires', concessionnaire: 'Affaires', avocat: 'Affaires', medecin: 'Affaires', mecanicien: 'Affaires',
  informateur: 'Affaires', client: 'Affaires', hopital: 'Affaires', taxi: 'En ville', commercant: 'En ville', locataire: 'En ville', habitant: 'En ville', rival: 'Rivaux',
};
export function Contacts({ s }: { s: GameState }) {
  const known = s.phone.contacts.filter((c) => c.hasNumber || c.kind === 'homme').sort((a, b) => Number(a.gone !== null) - Number(b.gone !== null) || Number(b.kind === 'taxi') - Number(a.kind === 'taxi') || byInterest(a, b));
  const groups = GROUPS.map((title) => ({ title, list: known.filter((c) => c.kind !== 'inconnu' && GROUP_OF[c.kind] === title) })).filter((g) => g.list.length);
  return (
    <>
      <Head title="Contacts" />
      <div class="tel-page">
        {groups.map((g, n) => <div key={g.title}><h3>{g.title}</h3><ul class="tel-liste">{g.list.map((c, i) => <Row key={c.id} s={s} c={c} first={n === 0 && i === 0} />)}</ul></div>)}
        {!known.some((c) => c.kind === 'ami') && <p class="tel-note">On rencontre les gens dans la rue avant d'avoir leur numéro.</p>}
      </div>
    </>
  );
}
function Row({ s, c, first }: { s: GameState; c: Contact; first?: boolean }) {
  const name = nameOf(s, c);
  return (
    <li>
      <Key class="tel-ligne" premier={first} onClick={() => open({ id: 'fiche', contactId: c.id })}><Face state={s} contact={c} /><span><b>{name}{c.favorite && <Icon id="etoile" class="tel-favori" />}</b><small>{placeOf(s, c) || roleOf(c)}</small></span></Key>
      {c.gone === null && c.kind !== 'inconnu' && <Key class="tel-rond" label={`Appeler ${name}`} onClick={() => callTo(c.id)}><Icon id="telephone" /></Key>}
    </li>
  );
}

const MOODS: Record<Contact['mood'], string> = { content: 'De bonne humeur', neutre: 'Tranquille', inquiet: 'Sur ses gardes', fache: 'En colère' };
export function Card({ s, contactId }: { s: GameState; contactId: string }) {
  const c = contactById(s, contactId);
  if (!c) return null;
  const man = c.ref.type === 'homme' ? manById(s, c.ref.manId) : null, service = serviceOf(c), relation = Math.round(relationOf(s, c));
  const why = c.kind === 'homme' || c.kind === 'ami' ? noAnswerOf(s, c.id) : null, truce = c.ref.type === 'rival' ? pactWith(s, c.ref.gangId, 'treve') : null;
  // Un homme, un ami, un habitant ont une humeur ; un comptoir, un avis sur toi.
  const callable = !c.gone && c.kind !== 'inconnu' && (c.hasNumber || c.kind === 'homme');
  const warning = why === 'en_mission' ? 'Il ne répondra pas pendant sa mission' : c.kind === 'ami' && (why === 'blesse' || why === 'dette') ? line({ key: keyFor(s, c, `appel/absent/${why}`), variant: 0, params: {} }) : why === 'blesse' ? 'Trop blessé pour répondre' : null;
  return (
    <>
      <header class="tel-tete"><h2 class="sr">{nameOf(s, c)}</h2>
        {callable && <Key class={`tel-etoile ${c.favorite ? 'oui' : ''}`} pressed={c.favorite} label={c.favorite ? 'Retirer des favoris' : 'Mettre en favori'} onClick={() => send({ type: 'phone_favorite', contactId, favorite: !c.favorite })}><Icon id="etoile" /></Key>}
      </header>
      <div class="tel-page tel-fiche">
        <Face state={s} contact={c} />
        <b class="tel-nom">{nameOf(s, c)}</b>
        <p class="doux">{man ? `Homme du clan, ${man.nickname}` : c.kind === 'homme' ? 'Ancien du clan' : roleOf(c)}</p>
        <div class="tel-gestes">
          {callable && <Key premier onClick={() => callTo(c.id)}><Icon id="telephone" /><span>Appeler</span></Key>}
          {(s.phone.messages[c.id]?.length ?? 0) > 0 && <Key onClick={() => open({ id: 'fil', contactId })}><Icon id="bulle" /><span>Messages</span></Key>}
          {service && <Key onClick={() => goTo({ type: 'point', pos: service.pos })}><Icon id="aller" /><span>Y aller</span></Key>}
        </div>
        {warning && <p class="tel-note">{warning}</p>}
        {truce && <p class="tel-note">Trêve encore {spanOf(truce.until - s.time.now)}, avec son gang seulement. Les autres peuvent t'attaquer.</p>}
        <dl>
          {placeOf(s, c) && <div><dt>Où</dt><dd>{placeOf(s, c)}</dd></div>}
          {callable && c.kind !== 'hopital' && c.kind !== 'taxi' && <>
            {!service && <div><dt>Humeur</dt><dd class={c.mood === 'fache' || c.mood === 'inquiet' ? 'moins' : ''}>{MOODS[c.mood]}</dd></div>}
            <div><dt>{man ? 'Loyauté' : 'Relation'}</dt><dd class="tel-jauge"><span><i style={{ width: `${relation}%` }} /></span><b class="chiffre">{relation}</b></dd></div>
          </>}
        </dl>
        <Deals s={s} contactId={c.id} />
        {c.kind === 'medecin' && callable && <Care s={s} contactId={c.id} />}
        {c.history.length > 0 && <><h3>Dernièrement</h3><ul class="tel-histoire">{[...c.history].reverse().map((h) => <li key={h.at}><span>{line(h.text)}</span><small>{stamp(h.at)}</small></li>)}</ul></>}
      </div>
    </>
  );
}
/** Le médecin : qui soigner, à quel prix, et ce qui l'en empêche, dans ses mots. */
function Care({ s, contactId }: { s: GameState; contactId: string }) {
  // En ville, une blessure est d'abord de la vie en moins : la convalescence ne vient qu'après.
  const hurt = [s.player.man, ...s.men].filter((m) => m.injury || s.mission?.units.some((u) => u.manId === m.id && u.life === 'actif' && (u.hp < u.stats.maxHp || u.bleeding > 0))), way = s.phase === 'planque' ? 'livraison' : 'rendezvous';
  if (!hurt.length) return <p class="tel-note">Personne à soigner pour l'instant.</p>;
  return (
    <><h3>Faire soigner</h3><ul class="tel-liste">{hurt.map((m) => {
      const request: DealRequest = { terms: { type: 'soin', manId: m.id }, way }, why = checkRequest(s, contactId, request);
      return <li key={m.id} class="tel-marche"><span class="grandit"><b>{m.id === s.player.man.id ? 'Toi' : m.name}</b></span><span class="tel-duo"><b class="chiffre">{money(quoteOf(s, request.terms))}</b>{why === null && <Act why={null} onClick={() => send({ type: 'phone_deal', contactId, request })}>Appeler</Act>}</span>
        {why && <small class="tel-refus">{PHONE_TEXTS.lines[`refus/soin/${why}` as keyof typeof PHONE_TEXTS.lines]?.[0] ?? REASONS[why]}</small>}</li>;
    })}</ul></>
  );
}
export function goTo(target: NavTarget): void {
  send({ type: 'set_target', target });
  store.sound('valide');
  store.toast('Itinéraire posé sur la carte', 'bon');
}

// --- Appels ------------------------------------------------------------------------------------

/** Le temps qu'il reste avant que ça raccroche, en secondes et en pause avec le jeu. Lu une fois par appel : ensuite, le CSS avance seul. */
export function useRing(s: GameState): Record<string, string> {
  const call = s.phone.call!, { now, paused } = s.time;
  const start = useMemo(() => ({ '--sonne': `${call.until - call.startedAt}s`, '--passe': `${call.startedAt - now}s` }), [call.id]);
  return { ...start, '--etat': paused ? 'paused' : 'running' };
}
const Ring = ({ s }: { s: GameState }) => <svg class="tel-anneau" style={useRing(s)} viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="48" /><circle class="reste" cx="50" cy="50" r="48" pathLength="1" /></svg>;
export function CallScreen({ s }: { s: GameState }) {
  const call = s.phone.call!, c = contactById(s, call.contactId);
  if (!c) return null;
  const incoming = call.stage === 'sonne' && call.direction === 'entrant', talk = call.stage === 'parle';
  return (
    <div class={`tel-appel ${call.stage}`}>
      <div class="tel-qui">
        <span class="tel-face"><Face state={s} contact={c} />{incoming && <Ring key={call.id} s={s} />}</span>
        <b class="tel-nom">{nameOf(s, c)}</b>
        <p class="doux">{incoming ? 'T\'appelle' : call.stage === 'sonne' ? 'Ça sonne' : talk ? 'En ligne' : 'Pas de réponse'}</p>
        {incoming && <p class="doux">{c.kind === 'inconnu' ? 'Pas dans tes contacts' : c.kind === 'homme' ? 'Homme du clan' : roleOf(c)}</p>}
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
        {list.length === 0 && <p class="tel-vide">Aucun appel pour l'instant.</p>}
        <ul class="tel-liste">{list.map((e, i) => {
          const c = contactById(s, e.contactId);
          return c && (
            <li key={e.at}>
              <Key class={`tel-ligne ${e.outcome}`} premier={i === 0} onClick={() => open({ id: 'fiche', contactId: c.id })}><Face state={s} contact={c} /><span><b>{nameOf(s, c)}</b><small>{OUTCOMES[e.outcome]} {e.direction === 'entrant' ? 'reçu' : 'passé'}, {stamp(e.at)}</small></span></Key>
              {c.gone === null && c.kind !== 'inconnu' && <Key class="tel-rond" label={`Rappeler ${nameOf(s, c)}`} onClick={() => callTo(c.id)}><Icon id="telephone" /></Key>}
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
                <Face state={s} contact={c} /><span><b>{shortNameOf(s, c)}<small>{stamp(last.at)}</small></b><small class="tel-coupe">{last.from === 'moi' ? 'Toi : ' : ''}{line(last.text)}</small></span>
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
      <Head title={shortNameOf(s, c)}>
        {!c.gone && c.kind !== 'inconnu' && c.hasNumber && <Key class="tel-rond" label="Appeler" onClick={() => callTo(contactId)}><Icon id="telephone" /></Key>}
        {list.length > 0 && (sure
          ? <Key class="tel-efface" onClick={() => { setSure(false); send({ type: 'phone_erase', what: { type: 'conversation', contactId } }); back(s); }}>Tout effacer ?</Key>
          : <Key class="tel-rond calme" label="Effacer la conversation" onClick={() => setSure(true)}><Bin /></Key>)}
      </Head>
      <div class="tel-page tel-fil" ref={end}>
        {list.map((m, i) => <Bubble key={m.id} s={s} m={m} time={i === 0 || m.at - list[i - 1].at > PAUSE} />)}
      </div>
      {list.some((m) => m.compromising) && <p class="tel-note preuve dessous">Trait rouge : une preuve si on t'arrête. Efface la conversation avant.</p>}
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
      <div class={`tel-bulle ${m.from} ${m.compromising ? 'preuve' : ''}`}>{attachment?.type === 'photo' && <Snapshot s={s} subject={attachment.subject} />}<p>{line(m.text)}</p>{attachment?.type === 'photo' && <small class="tel-legende">{subjectName(s, attachment.subject)}</small>}{target && <Key onClick={() => goTo(target)}><Icon id="carte" />Y aller</Key>}</div>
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
        <Devices s={s} />
        <p class="tel-numero">Ton numéro <b class="chiffre">{s.phone.main?.number}</b></p>
      </div>
    </>
  );
}

const SIGNS = { gresillement: 'Ça grésille : on s\'intéresse à ce numéro', voiture_garee: 'Une voiture reste garée en face : ligne écoutée', avertissement: 'On t\'a prévenu : ligne écoutée' } as const;
/** Ses deux appareils : ce qui se voit de la ligne, le jeter, en racheter un. */
function Devices({ s }: { s: GameState }) {
  const { phone } = s, [sure, ask] = useState(false), [away, drop] = useState<number | null>(null), sign = deviceOf(s)?.signs.at(-1);
  const buy = { type: 'phone_buy', model: 'jetable' } as const, use = { type: 'phone_use', model: 'jetable' } as const, why = whyNot(s, buy, { say: { hors_de_portee: 'À la planque ou devant une boutique' } });
  return (
    <>
      <h3>Appareils</h3>
      {sign && <p class="tel-note preuve">{SIGNS[sign]}</p>}
      {sure ? <div class="tel-sur"><p>Messages, photos et numéro perdus. Tes contacts restent.</p><span class="tel-duo large"><Key class="tel-acte danger" onClick={() => { ask(false); send({ type: 'phone_throw', model: 'normal' }); }}>Le jeter</Key><Key class="tel-acte" onClick={() => ask(false)}>Le garder</Key></span></div>
        : <Key class="tel-reglage" onClick={() => ask(true)}><Bin /><span>Jeter ce téléphone<small>Coupe une écoute. Un neuf : {money(PHONE.price.normal)}, à la planque ou en boutique</small></span></Key>}
      {phone.burner ? <Key class="tel-reglage" onClick={() => send(use)}><Icon id="telephone" /><span>Passer sur le jetable<small>Encore {phone.burner.callsLeft} appels, à aucun nom</small></span></Key>
        : <div class="tel-reglage"><Icon id="telephone" /><span>Téléphone jetable<small>{PHONE.burner.calls} appels, rien d'enregistré{why ? `. ${why}` : ''}</small></span>{!why && <Act why={null} onClick={() => send(buy)}><b class="chiffre">{money(PHONE.price.jetable)}</b></Act>}</div>}
      {phone.victims.length > 0 && <h3>Pris sur un corps</h3>}
      {phone.victims.map((v) => away === v.id ? <div key={v.id} class="tel-sur"><p>Ses proches n'auront plus de réponse. Tu ne gagnes plus de temps, mais la police ne le trouvera pas sur toi.</p><span class="tel-duo large"><Key class="tel-acte danger" onClick={() => { drop(null); send({ type: 'phone_throw_victim', victimPhoneId: v.id }); }}>Le jeter</Key><Key class="tel-acte" onClick={() => drop(null)}>Le garder</Key></span></div>
        : <Key key={v.id} class="tel-reglage" onClick={() => drop(v.id)}><Bin /><span>Téléphone de {personOf(s, v.personId)?.name ?? 'quelqu\'un'}<small>Une preuve si on t'arrête. {v.callerId ? `Doute de son proche : ${Math.round(v.doubt)} %` : 'Personne n\'appelle'}</small></span></Key>)}
    </>
  );
}
