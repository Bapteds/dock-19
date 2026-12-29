/** Les applications : chacune montre les données d'un système et envoie ses commandes. Aucune règle, aucun calcul de prix ici. */
import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { clockOf } from '../../core/city';
import { forecast } from '../../core/combat';
import { teamTargets } from '../../core/combat/remote';
import { dirtyOf, fencePrice, marketOffers, sellableGoods, weekStatement } from '../../core/economy';
import { rumorLines } from '../../core/npc';
import { agendaOf, checkRequest, contactById, deviceOf, firstName, isOfferGone, nameOf, shortNameOf, noAnswerOf, noticesOf, photoSubjects, pressesRival, quoteOf, tripOf, whereIs } from '../../core/phone';
import { garagePlaces, propertyPrices } from '../../core/property';
import { distance, manById, placeOf } from '../../core/query';
import type { Contact, Deal, DealRequest, GameState, NavTarget, Photo, PhotoSubject, RemotePlan, StreetId, Vec2 } from '../../core/types';
import { policeCalls } from '../../core/world';
import { CONTRACTS, ESTATE, GOODS, NEWS, PHONE, PLAYER, STREETS, VEHICLES } from '../../data';
import { Swatch } from '../estate';
import { Icon, type IconId } from '../icons';
import { whyNot } from '../parts';
import { teamWhy } from '../remote';
import { store } from '../store';
import { REASONS, REMOTE_NAMES, clock, homeName, money, pct, targetName } from '../text';
import { hourOf } from '../text-v4';
import { bringOf, bringRequest, carrierOf } from './bring';
import { Bin } from './glyphs';
import { back, open } from './nav';
import { Face, Head, Key, callTo, goTo, line, roleOf, stamp } from './pages';

const send = store.dispatch.bind(store);
const day = (at: number): string => { const d = clockOf(at).day - clockOf(store.api.getState()!.time.now).day; return d === 0 ? stamp(at) : `${d === 1 ? 'demain' : d === -1 ? 'hier' : `jour ${clockOf(at).day + 1}`} ${stamp(at)}`; };
const point = (pos: Vec2): NavTarget => ({ type: 'point', pos: { ...pos } });

/** Un bouton qui dit pourquoi il refuse, au lieu de ne rien faire. */
export function Act({ why, onClick, premier, children }: { why: string | null; onClick: () => void; premier?: boolean; children: ComponentChildren }) {
  return why === null ? <Key class="tel-acte" premier={premier} onClick={onClick}>{children}</Key> : <span class="tel-refus">{why}</span>;
}
function Item({ icon, title, note, children }: { icon?: ComponentChildren; title: ComponentChildren; note?: ComponentChildren; children?: ComponentChildren }) {
  return <li class="tel-objet">{icon}<span class="grandit"><b>{title}</b>{note && <small>{note}</small>}</span>{children}</li>;
}
const Go = ({ to, premier }: { to: NavTarget; premier?: boolean }) => <Key class="tel-rond" label="Y aller" premier={premier} onClick={() => goTo(to)}><Icon id="aller" /></Key>;
const refusal = (s: GameState, contactId: string, request: DealRequest): string | null => { const why = checkRequest(s, contactId, request); return why && REASONS[why]; };
const deal = (contactId: string, request: DealRequest): void => { send({ type: 'phone_deal', contactId, request }); };
const reachable = (s: GameState, ok: (c: Contact) => boolean): Contact[] => s.phone.contacts.filter((c) => c.hasNumber && !c.gone && ok(c));

// --- Équipe ------------------------------------------------------------------------------------

const PLACES: Partial<Record<ReturnType<typeof whereIs>, string>> = { base: 'Libre', soin: 'Blessé, au repos', mission: 'En mission', avec_moi: 'Avec toi', en_route: 'En chemin', a_terre: 'À terre', rentre: 'Rentré' };
const planFor = (s: GameState, streetId: StreetId, manIds: number[]): RemotePlan =>
  ({ kind: s.streets[streetId].owner === 'gang' ? 'attaquer' : s.streets[streetId].attack?.warned ? 'defendre' : 'surveiller', target: { type: 'rue', streetId }, manIds, stance: 'prudent' });
export function Team({ s }: { s: GameState }) {
  const [picked, pick] = useState<number[]>([]), [where, setWhere] = useState(false);
  const chosen = picked.filter((id) => whereIs(s, id) === 'base');
  const toggle = (id: number) => pick(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]);
  if (where && chosen.length) {
    // Chaque rue avec ce qu'on peut y faire : la liste et les refus de la carte.
    const rows = (['attaquer', 'defendre', 'surveiller'] as const).flatMap((kind) => teamTargets(s, kind).flatMap(({ target }) => {
      if (target.type !== 'rue') return [];
      const { streetId } = target, plan = planFor(s, streetId, chosen);
      return plan.kind === kind ? [{ streetId, plan, command: { type: 'send_team', plan } as const, why: teamWhy(s, plan), chance: forecast(s, plan)?.chance ?? 0 }] : [];
    })).sort((a, b) => Number(a.why !== null) - Number(b.why !== null) || b.chance - a.chance);
    return (
      <>
        <Head title="Quelle rue ?"><Key class="tel-efface neutre" onClick={() => setWhere(false)}>Changer d'hommes</Key></Head>
        <div class="tel-page">
          <p class="tel-note">{chosen.map((id) => firstName(manById(s, id)!.name)).join(', ')}, avec prudence.</p>
          <ul class="tel-liste">{rows.map((r, i) => (
            <Item key={r.streetId} title={STREETS[r.streetId].name} note={r.why ?? `${REMOTE_NAMES[r.plan.kind]}, ${pct(r.chance)} de chances`}>
              {!r.why && <Key class="tel-acte" premier={i === 0} onClick={() => { send(r.command); store.toast(`${chosen.length > 1 ? 'Ils partent' : 'Il part'} : ${STREETS[r.streetId].name}`, 'bon'); pick([]); setWhere(false); }}>Envoyer</Key>}
            </Item>
          ))}</ul>
        </div>
      </>
    );
  }
  return (
    <>
      <Head title="Équipe" />
      <div class="tel-page">
        {s.remote.missions.length > 0 && <><h3>Dehors</h3><ul class="tel-liste">{s.remote.missions.map((m) => (
          <Item key={m.id} icon={<Icon id="aller" />} title={`${REMOTE_NAMES[m.kind]}, ${targetName(store.api.map, m.target)}`}
            note={`${m.manIds.map((id) => firstName(manById(s, id)?.name ?? '')).join(', ')} · ${m.phase === 'retour' || m.phase === 'rappel' ? 'ils rentrent' : clock(m.phaseEndsAt - s.time.now)}`}>
            {(m.phase === 'trajet' || m.phase === 'action') && <Key class="tel-acte" onClick={() => send({ type: 'recall_team', missionId: m.id })}>Rappeler</Key>}
          </Item>
        ))}</ul></>}
        <h3>Tes hommes</h3>
        {s.men.length === 0 && <p class="tel-vide">Tu es seul pour l'instant.</p>}
        <ul class="tel-liste">{s.men.map((m, i) => {
          const at = whereIs(s, m.id), free = at === 'base', c = contactById(s, `homme:${m.id}`), trip = tripOf(s, `homme:${m.id}`);
          const note = trip ? line(noticesOf(s).find((n) => n.key === `venue:${trip.id}`)?.text ?? { key: 'avis/avec_toi', variant: 0, params: { nom: firstName(m.name) } }) : PLACES[at] ?? '';
          const body = <>{c && <Face state={s} contact={c} />}<span><b>{m.name}</b><small>{note}, loyauté {Math.round(m.loyalty)}</small></span>{free && <i class={`tel-coche ${chosen.includes(m.id) ? 'oui' : ''}`} />}</>;
          return <li key={m.id}>{free ? <Key class="tel-ligne" premier={i === 0} pressed={chosen.includes(m.id)} onClick={() => toggle(m.id)}>{body}</Key> : <div class="tel-ligne terne">{body}</div>}</li>;
        })}</ul>
      </div>
      {chosen.length > 0 && <div class="tel-reponses"><Key onClick={() => setWhere(true)}>Envoyer {chosen.length > 1 ? `ces ${chosen.length} hommes` : 'cet homme'} sur une rue</Key></div>}
    </>
  );
}

// --- Banque ------------------------------------------------------------------------------------

export function Bank({ s }: { s: GameState }) {
  const week = weekStatement(s), [note, setNote] = useState(false), [one, pick] = useState<number | null>(null);
  if (!week) return null;
  // Les sept derniers jours, même ceux d'avant le premier mouvement. Un jour touché : son détail seul, encore une fois pour la semaine.
  const last = week.days[week.days.length - 1].day, sumOf = (side: Partial<Record<string, number>>): number => Object.values(side).reduce<number>((n, v) => n + (v ?? 0), 0);
  const days = Array.from({ length: 7 }, (_, i) => { const day = last - 6 + i, d = week.days.find((x) => x.day === day); return { day, in: d?.in ?? {}, out: d?.out ?? {}, plus: d ? sumOf(d.in) : 0, minus: d ? sumOf(d.out) : 0 }; });
  const top = Math.max(1, ...days.flatMap((d) => [d.plus, d.minus])), quiet = week.income < 0.5 && week.expense < 0.5, chosen = days.find((d) => d.day === one), seen = chosen ? [chosen] : days;
  const when = chosen ? (chosen.day === last ? "d'aujourd'hui" : `du jour ${chosen.day + 1}`) : 'sur 7 jours', income7 = chosen ? chosen.plus : week.income, costs7 = chosen ? chosen.minus : week.expense;
  const total = (side: 'in' | 'out') => { const sums: Record<string, number> = {}; for (const d of seen) for (const [k, v] of Object.entries(d[side])) sums[k] = (sums[k] ?? 0) + (v ?? 0); return Object.entries(sums).filter(([, v]) => Math.round(v) > 0).sort((a, b) => b[1] - a[1]); };
  const list = (side: 'in' | 'out', word: 'entree' | 'sortie') => total(side).map(([k, v]) => <li key={k}><span>{line({ key: `banque/${word}/${k}`, variant: 0, params: {} })}</span><b class={`chiffre ${side === 'in' ? 'plus' : 'moins'}`}>{side === 'in' ? '+' : '−'}{money(Math.round(v))}</b></li>);
  // Ce qui passera par la banque, rien d'autre : un racket se paie en argent sale.
  const soon = agendaOf(s).filter((x) => x.kind === 'loyer' || x.kind === 'paie').slice(0, 2);
  const income = list('in', 'entree'), costs = list('out', 'sortie');
  return (
    <>
      <Head title="Banque" />
      <div class="tel-page tel-banque">
        <p class="tel-solde"><small>Argent propre</small><b class="chiffre">{money(week.balance)}</b></p>
        <div class={`tel-semaine ${chosen ? 'un' : ''}`} role="group" aria-label="Entrées et dépenses, jour par jour">{days.map((d) => {
          const bars = <><span><i class="entre" style={{ height: `${(100 * d.plus) / top}%` }} /></span><span><i class="sort" style={{ height: `${(100 * d.minus) / top}%` }} /></span><small class="chiffre">{d.day < 0 ? '·' : d.day === last ? 'Auj.' : d.day + 1}</small></>;
          // Avant son arrivée en ville : rien à ouvrir.
          return d.day < 0 ? <div key={d.day} class="avant" aria-hidden="true">{bars}</div>
            : <Key key={d.day} class={d.day === one ? 'oui' : ''} pressed={d.day === one} label={`${d.day === last ? "Aujourd'hui" : `Jour ${d.day + 1}`} : +${money(Math.round(d.plus))}, −${money(Math.round(d.minus))}`} onClick={() => pick(d.day === one ? null : d.day)}>{bars}</Key>;
        })}</div>
        {quiet ? <p class="tel-note centre">Rien n'a bougé depuis 7 jours.</p> : <>
          <h3><i class="entre" />Entrées {when} <b class="chiffre">{money(Math.round(income7))}</b></h3>
          {income.length > 0 && <ul>{income}</ul>}
          <h3><i class="sort" />Dépenses {when} <b class="chiffre">{money(Math.round(costs7))}</b></h3>
          {costs.length > 0 && <ul>{costs}</ul>}
        </>}
        {soon.length > 0 && <><h3>À venir</h3><ul>{soon.map((x) => <li key={x.key}><span>{line(x.text)}</span><small>{day(x.at)}</small></li>)}</ul></>}
      </div>
      <div class="tel-coffre"><Key class="tel-secret" premier pressed={note} onClick={() => setNote(!note)}><Icon id="cadenas" /><span>{note ? <>Pas en banque : <b class="chiffre">{money(dirtyOf(s))}</b></> : 'Note secrète'}</span></Key></div>
    </>
  );
}

// --- Appareil photo et galerie -----------------------------------------------------------------

const SUBJECT_ICONS: Record<PhotoSubject['type'], IconId> = { maison: 'planque', cible: 'tirer', personne: 'chapeau', voiture: 'volant', objet: 'valise', scene: 'sang', joueur: 'camera' };
export function subjectName(s: GameState, x: PhotoSubject): string {
  switch (x.type) {
    case 'maison': return homeName(store.api.map, x.homeId);
    case 'cible': return s.contracts.list.find((c) => c.id === x.contractId)?.target.name ?? 'Une cible';
    case 'personne': return 'Quelqu\'un';
    case 'voiture': return VEHICLES[x.model].name;
    case 'objet': return GOODS[x.good].name;
    case 'scene': return 'Une scène gênante';
    case 'joueur': return 'Toi';
  }
}
export function Snapshot({ s, subject, big }: { s: GameState; subject: PhotoSubject; big?: boolean }) {
  return <span class={`tel-cliche de-${subject.type} ${big ? 'grand' : ''}`}><Icon id={SUBJECT_ICONS[subject.type]} />{big && <em>{subjectName(s, subject)}</em>}</span>;
}
/** Devant lui, mais déjà dans la galerie : `photoSubjects` les écarte, donc il les redemande comme si la galerie était vide. */
function alreadyTaken(s: GameState, photos: Photo[], left: PhotoSubject[]): Photo[] {
  if (!photos.length) return [];
  const known = new Set(left.map((x) => JSON.stringify(x)));
  return photoSubjects({ ...s, phone: { ...s.phone, photos: [] } }).map((x) => JSON.stringify(x)).filter((x) => !known.has(x))
    .flatMap((x) => photos.find((p) => JSON.stringify(p.subject) === x) ?? []).slice(0, TAKEN_SHOWN);
}
const TAKEN_SHOWN = 3;
export function Camera({ s }: { s: GameState }) {
  const subjects = photoSubjects(s), photos = [...s.phone.photos].reverse(), full = photos.length >= PHONE.photosMax, taken = alreadyTaken(s, photos, subjects);
  return (
    <>
      <Head title="Photo" />
      <div class="tel-page">
        <h3>Devant toi</h3>
        {subjects.length + taken.length === 0 && <p class="tel-note">Rien à prendre ici. Une maison, une voiture, une cible, un objet volé : approche-toi.</p>}
        {full && <p class="tel-note">{REASONS.galerie_pleine}. Efface une photo.</p>}
        <ul class="tel-liste">{subjects.map((x, i) => (
          <Item key={JSON.stringify(x)} icon={<Icon id={SUBJECT_ICONS[x.type]} />} title={subjectName(s, x)} note={x.type === 'maison' ? 'Commence son repérage' : x.type === 'cible' ? 'Confirme la cible : ses heures, ses gardes' : x.type === 'objet' ? 'Dans tes affaires' : undefined}>
            {!full && <Key class="tel-acte" premier={i === 0} onClick={() => { store.sound('valide'); send({ type: 'phone_photo', subject: x }); }}>Prendre</Key>}
          </Item>
        ))}{taken.map((p, i) => (
          <Item key={p.id} icon={<Icon id={SUBJECT_ICONS[p.subject.type]} />} title={subjectName(s, p.subject)} note="C'est dans ta galerie">
            <Key class="tel-acte" premier={i === 0 && (full || !subjects.length)} onClick={() => open({ id: 'cliche', photoId: p.id })}>Voir</Key>
          </Item>
        ))}</ul>
        <h3>Galerie <small class="chiffre">{photos.length}/{PHONE.photosMax}</small></h3>
        <div class="tel-galerie">{photos.map((p) => <Key key={p.id} class={p.compromising ? 'preuve' : ''} label={subjectName(s, p.subject)} onClick={() => open({ id: 'cliche', photoId: p.id })}><Snapshot s={s} subject={p.subject} /></Key>)}</div>
        {photos.some((p) => p.compromising) && <p class="tel-note preuve">Cadre rouge : une preuve si on t'arrête. Efface-la avant.</p>}
      </div>
    </>
  );
}
/** Une photo, et à qui l'envoyer : aux receleurs seulement s'il s'agit d'un objet, les autres n'en donnent pas de prix. */
export function PhotoPage({ s, photoId }: { s: GameState; photoId: number }) {
  const p: Photo | undefined = s.phone.photos.find((x) => x.id === photoId);
  if (!p) return <p class="tel-vide">Cette photo n'existe plus.</p>;
  const sells = p.subject.type === 'objet', rival = s.phone.contacts.find((c) => !c.gone && pressesRival(s, c, p)), held = p.subject.type === 'scene' && p.subject.caseId !== null && p.streetId !== null && s.streets[p.streetId].owner === 'gang';
  const people = reachable(s, (c) => (sells ? c.kind === 'receleur' : c.kind !== 'inconnu' && (c.kind !== 'rival' || c === rival) && c.kind !== 'hopital' && c.kind !== 'taxi' && c.kind !== 'boutique' && c.kind !== 'concessionnaire'))
    .sort((a, b) => Number(b === rival) - Number(a === rival) || Number(b.favorite) - Number(a.favorite) || Number(b.kind === 'ami') - Number(a.kind === 'ami')).slice(0, 12);
  return (
    <>
      <Head title="Photo"><Key class="tel-rond calme" label="Effacer la photo" onClick={() => { send({ type: 'phone_erase', what: { type: 'photo', photoId } }); back(s); }}><Bin /></Key></Head>
      <div class="tel-page">
        <Snapshot s={s} subject={p.subject} big />
        <p class="tel-note">{`${placeOf(store.api.map, p)}, `}{day(p.at)}</p>
        {p.compromising && <p class="tel-note preuve">Une preuve si on t'arrête. L'effacer suffit.</p>}
        {held && <p class="tel-note">{rival?.hasNumber ? `Prise chez ses hommes : ${nameOf(s, rival)} t'accordera une trêve contre elle, avec son gang seulement.` : 'Prise dans la rue d\'un gang : son chef céderait une trêve contre elle, avec son gang seulement. Il te faut son numéro.'}</p>}
        <h3>{sells ? 'Demander un prix à' : 'Envoyer à'}</h3>
        {sells && !people.length && <p class="tel-note">Aucun receleur dans tes contacts. Passe en voir un : tu auras son numéro.</p>}
        <ul class="tel-liste">{people.map((c, i) => <li key={c.id}><Key class="tel-ligne" premier={i === 0} onClick={() => { send({ type: 'phone_send_photo', contactId: c.id, photoId }); open({ id: 'fil', contactId: c.id }); }}><Face state={s} contact={c} /><span><b>{nameOf(s, c)}</b><small>{roleOf(c)}</small></span></Key></li>)}</ul>
      </div>
    </>
  );
}

// --- Rendez-vous, marché noir, annonces --------------------------------------------------------

function dealName(s: GameState, d: Deal): string {
  const { terms: t } = d;
  switch (t.type) {
    case 'vente': { const goods = sellableGoods(s).filter((g) => t.goodIds.includes(g.id)); return goods.length === 1 ? `Vendre : ${GOODS[goods[0].kind].name.toLowerCase()}` : `Vendre ${goods.length} objets`; }
    case 'outil': return PLAYER.supplies[t.supplyId].name;
    case 'avocat': return 'Engagement de l\'avocat';
    case 'voiture': return `${VEHICLES[t.model].name} neuve`;
    case 'reparer': return 'Réparation';
    case 'maquiller': return 'Maquillage';
    case 'repeindre': return 'Peinture';
    case 'amener': return 'Voiture amenée';
    case 'soin': return `Soins : ${firstName(manById(s, t.manId)?.name ?? 'toi')}`;
  }
}
/** Ce qui est convenu : quand, où, combien, et comment finir. */
export function Deals({ s, contactId }: { s: GameState; contactId?: string }) {
  const list = s.phone.deals.filter((d) => !contactId || d.contactId === contactId);
  if (!list.length) return null;
  return (
    <><h3>Rendez-vous</h3><ul class="tel-liste">{list.map((d) => {
      const c = contactById(s, d.contactId), settle = { type: 'phone_settle', dealId: d.id, answer: 'conclure' } as const, here = d.stage === 'sur_place' && d.way !== 'atelier', price = Math.abs(Math.round(d.quote));
      return (
        <li key={d.id} class="tel-marche">
          <span class="grandit"><b>{dealName(s, d)}</b><small>{c && nameOf(s, c)}{price > 0 && <>, {d.quote < 0 ? 'tu reçois' : 'tu paies'} <span class="chiffre">{money(price)}</span></>}</small>
            <small>{here ? (d.pos ? `T'attend, ${placeOf(store.api.map, d)}` : 'À la porte') : `${d.streetId || d.pos ? `${placeOf(store.api.map, d)}, ` : ''}dans ${clock(d.at - s.time.now)}`}</small></span>
          <span class="tel-duo">
            {here && whyNot(s, settle) === null && <Key class="tel-acte" premier onClick={() => send(settle)}>Conclure</Key>}
            {d.pos && <Go to={point(d.pos)} />}
            <Key class="tel-rond calme" label="Annuler ce rendez-vous" onClick={() => send({ type: 'phone_settle', dealId: d.id, answer: 'annuler' })}><Icon id="fermer" /></Key>
          </span>
          {here && whyNot(s, settle) !== null && <small class="tel-refus">{whyNot(s, settle)}</small>}
        </li>
      );
    })}</ul></>
  );
}
const WAYS = [['livraison', 'Livrer'], ['rendezvous', 'Rendez-vous']] as const;
export function Market({ s }: { s: GameState }) {
  const offers = marketOffers(s), [asked, ask] = useState<string | null>(null), unlock = { type: 'phone_unlock', app: 'radio' } as const, why = whyNot(s, unlock);
  const seller = (serviceId: string) => s.phone.contacts.find((c) => c.ref.type === 'service' && c.ref.serviceId === serviceId)!;
  return (
    <>
      <Head title="Marché noir" />
      <div class="tel-page">
        <Deals s={s} />
        <h3>À vendre</h3>
        {offers.some((o) => o.reason === 'rendezvous_en_cours') && <p class="tel-note">Un vendeur ne fait qu'un rendez-vous à la fois.</p>}
        {offers.length === 0 && <p class="tel-note">Personne ne te propose rien. Passe voir une boutique ou un receleur pour avoir son numéro.</p>}
        <ul class="tel-liste">{offers.map((o, i) => {
          const c = seller(o.serviceId), why = o.reason && o.reason !== 'rendezvous_en_cours' && (o.reason === 'pas_encore_disponible' ? 'Fermé à cette heure' : REASONS[o.reason]);
          return (
            <li key={o.supplyId} class="tel-marche">
              <span class="grandit"><b>{PLAYER.supplies[o.supplyId].name}</b><small>{nameOf(s, c)}, sous {clock(o.delay)}</small></span>
              <span class="tel-duo"><b class="chiffre">{money(o.price)}</b>{!o.reason && asked !== o.supplyId && <Key class="tel-acte" premier={i === 0} onClick={() => ask(o.supplyId)}>Commander</Key>}</span>
              {why && <small class="tel-refus">{why}</small>}
              {asked === o.supplyId && !o.reason && <span class="tel-duo large">{WAYS.map(([way, name]) => { const request: DealRequest = { terms: { type: 'outil', supplyId: o.supplyId }, way }; return <Act key={way} why={refusal(s, c.id, request)} onClick={() => { deal(c.id, request); ask(null); }}>{name}</Act>; })}</span>}
            </li>
          );
        })}</ul>
        <p class="tel-note">Un rendez-vous dans la rue peut mal tourner.</p>
        {!s.phone.unlocked.includes('radio') && <><h3>Pour ce téléphone</h3><ul class="tel-liste"><li class="tel-marche"><span class="grandit"><b>Radio de police</b><small>Patrouilles et appels, avec un peu de retard</small></span>
          <span class="tel-duo"><b class="chiffre">{money(PHONE.price.radio)}</b>{why === null && <Key class="tel-acte" onClick={() => { send(unlock); store.sound('valide'); store.toast('Radio de police installée', 'bon'); }}>Installer</Key>}</span>{why && <small class="tel-refus">{why}</small>}</li></ul></>}
      </div>
    </>
  );
}
export function Adverts({ s }: { s: GameState }) {
  const [tab, setTab] = useState<'autos' | 'biens' | 'vendre'>('autos');
  const dealer = reachable(s, (c) => c.kind === 'concessionnaire')[0], free = garagePlaces(s).find((p) => p.used < p.total);
  const homes = store.api.map.properties.filter((p) => s.estate.list[p.id].tenure === 'aucune');
  const fences = reachable(s, (c) => c.kind === 'receleur');
  return (
    <>
      <Head title="Annonces" />
      <div class="tel-onglets">{([['autos', 'Voitures'], ['biens', 'Biens'], ['vendre', 'Vendre']] as const).map(([id, name], i) => <Key key={id} premier={i === 0} pressed={tab === id} onClick={() => setTab(id)}>{name}</Key>)}</div>
      <div class="tel-page">
        {tab === 'autos' && (!dealer ? <p class="tel-note">Le concessionnaire ne te connaît pas encore. Passe le voir pour avoir son numéro.</p>
          : <><Deals s={s} contactId={dealer.id} /><ul class="tel-liste">{s.estate.forSale.map((o) => { const request: DealRequest = { terms: { type: 'voiture', ...o, place: free?.place ?? 'planque' }, way: 'atelier' }; return (
            <li key={`${o.model}${o.tint}${o.price}`} class="tel-marche"><Swatch tint={o.tint} /><span class="grandit"><b>{VEHICLES[o.model].name}</b><small>Neuve, argent propre</small></span>
              <span class="tel-duo"><b class="chiffre">{money(o.price)}</b>{refusal(s, dealer.id, request) === null && <Act why={null} onClick={() => deal(dealer.id, request)}>Acheter</Act>}</span>
              {refusal(s, dealer.id, request) && <small class="tel-refus">{free ? refusal(s, dealer.id, request) : 'Il te faut un garage'}</small>}</li>); })}</ul></>)}
        {tab === 'biens' && <><p class="tel-note">On signe devant la porte.</p><ul class="tel-liste">{homes.map((p) => <Item key={p.id} title={p.name} note={<>{placeOf(store.api.map, p)}, <span class="chiffre">{money(propertyPrices(s, p.id)?.buy ?? 0)}</span></>}><Go to={point(p.door)} /></Item>)}</ul></>}
        {tab === 'vendre' && <>
          <p class="tel-note">En ligne, on paie {Math.round(PHONE.deals.onlineBonus * 100)} % de plus, mais tout le monde regarde. Un objet rare attire la police.</p>
          {sellableGoods(s).length === 0 && <p class="tel-vide">Tu n'as rien à vendre.</p>}
          <ul class="tel-liste">{sellableGoods(s).map((g) => {
            const best = fences.map((c) => { const id = c.ref.type === 'service' ? store.api.map.services.find((x) => x.id === (c.ref as { serviceId: string }).serviceId)?.fenceId : null; return { c, id, price: id ? fencePrice(s, id, g) : 0 }; }).filter((x) => x.price > 0).sort((a, b) => b.price - a.price);
            const buyer = best.find((x) => checkRequest(s, x.c.id, { terms: { type: 'vente', fenceId: x.id!, goodIds: [g.id], online: true }, way: 'rendezvous' }) === null) ?? best[0];
            const request: DealRequest | null = buyer ? { terms: { type: 'vente', fenceId: buyer.id!, goodIds: [g.id], online: true }, way: 'rendezvous' } : null, why = request ? refusal(s, buyer.c.id, request) : 'Aucun acheteur connu';
            return <li key={g.id} class="tel-marche"><span class="grandit"><b>{GOODS[g.kind].name}{GOODS[g.kind].rare && <small> rare</small>}</b><small>{buyer ? nameOf(s, buyer.c) : ''}</small></span><span class="tel-duo">{request && <b class="chiffre">{money(-quoteOf(s, request.terms))}</b>}{!why && <Act why={null} onClick={() => deal(buyer.c.id, request!)}>Publier</Act>}</span>{why && <small class="tel-refus">{why}</small>}</li>;
          })}</ul></>}
      </div>
    </>
  );
}

// --- Garage ------------------------------------------------------------------------------------

export function Garage({ s }: { s: GameState }) {
  const [on, setOn] = useState<number | null>(null), [paint, setPaint] = useState<number | null>(null), mechanic = reachable(s, (c) => c.kind === 'mecanicien')[0];
  const outside = s.traffic.vehicles.filter((v) => (v.role === 'equipe' || v.id === s.traffic.lastCar?.vehicleId) && v.mode !== 'epave'), boss = s.mission?.units.find((u) => u.manId === s.player.man.id);
  return (
    <>
      <Head title="Garage" />
      <div class="tel-page">
        <Deals s={s} contactId={mechanic?.id ?? '-'} />
        {outside.length > 0 && <><h3>En ville</h3><ul class="tel-liste">{outside.map((v) => {
          const bring = v.id === boss?.vehicleId ? null : bringOf(s, v.id);
          return (
            <li key={v.id} class="tel-marche">
              <Swatch tint={v.tint} /><span class="grandit"><b>{VEHICLES[v.model].name}</b><small>{v.id === boss?.vehicleId ? 'Tu es dedans' : boss ? `À ${Math.round(distance(v.pos, boss.pos))} m` : ''}</small></span><Go to={point(v.pos)} />
              {bring && (bring.why === null ? <Key class="tel-acte" onClick={bring.go}>Fais-la-moi amener</Key> : <small class="tel-refus">{bring.why}</small>)}
            </li>
          );
        })}</ul></>}
        <h3>Au garage</h3>
        {s.garage.length === 0 && <p class="tel-note">Vide. Une voiture ramenée à la planque se range ici.</p>}
        <ul class="tel-liste">{s.garage.map((v, i) => {
          const man = carrierOf(s, v.id), state = Math.round((100 * v.hp) / VEHICLES[v.model].hp);
          return (
            <li key={v.id} class="tel-marche">
              <Swatch tint={v.tint} /><span class="grandit"><b>{VEHICLES[v.model].name}</b><small>{v.plate}, état {state} %{v.origin === 'volee' && !v.disguised ? ', recherchée' : ''}</small></span>
              <span class="tel-duo">
                {man && man.why === null && <Key class="tel-acte" premier={i === 0} onClick={() => { deal(man.c.id, bringRequest(v.id)); store.toast(`${shortNameOf(s, man.c)} te l'amène`, 'bon'); }}>Me l'amener</Key>}
                {mechanic && <Key class="tel-rond calme" label="Voir le mécanicien" pressed={on === v.id} onClick={() => setOn(on === v.id ? null : v.id)}><Icon id="pieces" /></Key>}
              </span>
              {(!man || man.why !== null) && <small class="tel-refus">{s.phase === 'planque' ? 'Tu es à côté : prends-la en sortant' : man ? REASONS[man.why!] : 'Personne pour te l\'amener'}</small>}
              {on === v.id && mechanic && <span class="tel-duo large">{([['reparer', 'Réparer'], ['maquiller', 'Maquiller'], ['repeindre', 'Repeindre']] as const).map(([type, name]) => {
                const terms = type === 'repeindre' ? { type, vehicleId: v.id, tint: (v.tint + 1) % ESTATE.cars.tints } : { type, vehicleId: v.id }, why = checkRequest(s, mechanic.id, { terms, way: 'atelier' });
                return <span key={type}><Act why={why && (why === 'inutile' ? `${name} : inutile` : REASONS[why])} onClick={() => (type === 'repeindre' ? setPaint(paint === v.id ? null : v.id) : deal(mechanic.id, { terms, way: 'atelier' }))}>{name} <b class="chiffre">{money(quoteOf(s, terms))}</b></Act></span>;
              })}</span>}
              {on === v.id && mechanic && paint === v.id && <div class="tel-pastilles" role="group" aria-label="Couleur">{Array.from({ length: ESTATE.cars.tints }, (_, tint) => tint !== v.tint && (
                <Key key={tint} label={line({ key: `choix/teinte/${tint}`, variant: 0, params: {} })} onClick={() => { deal(mechanic.id, { terms: { type: 'repeindre', vehicleId: v.id, tint }, way: 'atelier' }); setPaint(null); }}><Swatch tint={tint} /></Key>))}</div>}
            </li>
          );
        })}</ul>
        {!mechanic && s.garage.length > 0 && <p class="tel-note">Un mécanicien pourrait passer au garage. On le trouve chez le concessionnaire.</p>}
      </div>
    </>
  );
}

// --- Actus, radio, contrats, agenda ------------------------------------------------------------

export function News({ s }: { s: GameState }) {
  const news = [...s.city.news].reverse().slice(0, 12), rumors = rumorLines(s);
  return (
    <>
      <Head title="Actus" />
      <div class="tel-page tel-actus">
        {rumors.length > 0 && <><h3>On raconte</h3><ul>{rumors.map((r) => <li key={r.key}><p>{line(r.text)}</p><small>{day(r.at)}</small></li>)}</ul></>}
        <h3>À la une</h3>
        {news.length === 0 && <p class="tel-note">Rien pour l'instant. La ville dort.</p>}
        <ul>{news.map((n) => <li key={n.id}><b>{n.title}</b><p>{n.body}</p><small>{NEWS.names[n.source]}, {day(n.at)}</small></li>)}</ul>
      </div>
    </>
  );
}
export function Radio({ s }: { s: GameState }) {
  const calls = policeCalls(s);
  return (
    <>
      <Head title="Radio de police" />
      <div class="tel-page">
        {calls.length === 0 && <p class="tel-note">{s.phase === 'mission' ? 'Silence sur les ondes.' : 'Hors de portée. Elle capte quand tu es en ville.'}</p>}
        <ul class="tel-liste">{calls.map((c) => <Item key={c.key} icon={<Icon id={c.kind === 'appel' ? 'alerte' : 'gyrophare'} />} title={c.place} note={`${c.kind === 'appel' ? 'Un appel' : 'Une patrouille'}, il y a ${clock(s.time.now - c.at)}`} />)}</ul>
      </div>
    </>
  );
}
export function Jobs({ s }: { s: GameState }) {
  const live = s.contracts.list.filter((c) => (c.status === 'propose' && !isOfferGone(s, c.id)) || c.status === 'accepte').sort((a, b) => Number(b.status === 'accepte') - Number(a.status === 'accepte') || a.until - b.until);
  const kept = s.contracts.list.some((c) => c.status === 'propose' && isOfferGone(s, c.id)), read = useRef<number[]>([]);
  read.current = live.filter((c) => c.status === 'propose').map((c) => c.id);
  // Lue, puis refermée : elle s'efface d'ici. Affaires la garde.
  useLayoutEffect(() => () => { const now = store.api.getState(); for (const id of read.current) if (now?.contracts.list.some((c) => c.id === id && c.status === 'propose')) send({ type: 'phone_read', contactId: `offre:${id}` }); }, []);
  return (
    <>
      <Head title="Contrats" />
      <div class="tel-page">
        {read.current.length > 0 && <p class="tel-note">Une offre s'efface d'ici une fois lue. Elle reste dans Affaires.</p>}
        {kept && <p class="tel-note">Tes offres déjà lues t'attendent dans Affaires.</p>}
        {live.length === 0 && !kept && <p class="tel-vide">Personne ne te demande rien. Quand on parlera de toi, ça viendra.</p>}
        <ul class="tel-liste">{live.map((c) => {
          const yes = { type: 'accept_contract', contractId: c.id } as const, no = { type: 'refuse_contract', contractId: c.id } as const, why = whyNot(s, yes), zone = store.api.map.streets[c.streetId].captureZone;
          return (
            <li key={c.id} class="tel-marche">
              <span class="grandit"><b>{c.title}</b><small>{CONTRACTS.clients[c.clientId].name}, {c.status === 'accepte' ? 'encore' : 'offre valable'} {clock(c.until - s.time.now)}</small></span><b class="chiffre">{money(c.dirty + c.reward.money)}</b>
              <p>{c.brief}</p>
              {c.status === 'propose' ? <span class="tel-duo large"><Act why={why} onClick={() => send(yes)}>Accepter</Act><Act why={whyNot(s, no)} onClick={() => send(no)}>Refuser</Act></span>
                : <span class="tel-duo large"><Key class="tel-acte" onClick={() => goTo(c.dropoff ? point(c.dropoff) : point({ x: zone.cx + zone.w / 2, z: zone.cz + zone.d / 2 }))}>{c.dropoff ? 'Aller rendre compte' : `Y aller, ${STREETS[c.streetId].name}`}</Key></span>}
            </li>
          );
        })}</ul>
      </div>
    </>
  );
}
const AGENDA_ICONS: Record<ReturnType<typeof agendaOf>[number]['kind'], IconId> = { loyer: 'planque', racket: 'argent', rendezvous: 'main', proces: 'balance', contrat: 'dossier', paie: 'hommes' };
export function Agenda({ s }: { s: GameState }) {
  const items = agendaOf(s);
  return (
    <>
      <Head title="Agenda" />
      <div class="tel-page">
        {items.length === 0 && <p class="tel-vide">Rien de prévu.</p>}
        <ul class="tel-liste">{items.map((a, i) => <Item key={a.key} icon={<Icon id={AGENDA_ICONS[a.kind]} />} title={line(a.text)} note={a.at <= s.time.now ? 'Maintenant' : day(a.at)}>{a.pos && <Go to={point(a.pos)} premier={i === 0} />}</Item>)}</ul>
      </div>
    </>
  );
}

// --- Téléphone jetable -------------------------------------------------------------------------

/** Rien n'y est enregistré : il compose de mémoire. */
export function Burner({ s }: { s: GameState }) {
  const left = deviceOf(s)?.callsLeft ?? 0, list = reachable(s, (c) => c.kind !== 'inconnu').sort((a, b) => Number(b.favorite) - Number(a.favorite) || nameOf(s, a).localeCompare(nameOf(s, b), 'fr'));
  return (
    <>
      <Head title="Jetable"><b class="chiffre tel-reste">{left} appel{left > 1 ? 's' : ''}</b></Head>
      <div class="tel-page">
        <p class="tel-note">Rien n'est enregistré. Tu composes de mémoire, et personne ne te rappelle ici.</p>
        <ul class="tel-liste">{list.map((c, i) => <li key={c.id}><Key class="tel-ligne" premier={i === 0} onClick={() => callTo(c.id)}><span><b>{nameOf(s, c)}</b></span><Icon id="telephone" /></Key></li>)}</ul>
      </div>
      <div class="tel-reponses"><Key onClick={() => send({ type: 'phone_throw', model: 'jetable' })}>Le jeter</Key>{s.phone.main && <Key onClick={() => send({ type: 'phone_use', model: 'normal' })}>Reprendre le tien</Key>}</div>
    </>
  );
}
