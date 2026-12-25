/** Contrats, commanditaires et vengeances : qui demande quoi, ce qu'on sait de la cible, ce que ça paie. */
import { clockOf } from '../core/city/clock';
import { answersOf, betrayPay, betrayalSilence, chanceOf, contractById, contractInteractions, contractMarks, habitOf, payOf } from '../core/contracts';
import { wayAt } from '../core/nav';
import { V4_OPEN } from '../core/query';
import { APPROACH_IDS, CLIENT_IDS, TARGET_FACTS, type ClientId, type Contract, type EntityId, type GameState, type TargetFact, type Vec2, type Vengeance } from '../core/types';
import { CONTRACTS, GANGS, STREETS } from '../data';
import { cash } from './estate';
import { hero } from './direct';
import { Icon } from './icons';
import { Amounts, Bar, Button, Price, whyNot } from './parts';
import { store, useGame, useLocal } from './store';
import { clock, dec, money, pct } from './text';
import { APPROACH_NOTES, FACT_NAMES, GOALS, LINKS, TARGETS, WARNINGS, hourOf } from './text-v4';

const live = (s: GameState, status: Contract['status']): Contract[] => s.contracts.list.filter((c) => c.status === status).sort((a, b) => a.until - b.until);
/** Vengeances dont il a eu vent. Avant l'avertissement, il n'en sait rien. */
export const threats = (s: GameState): Vengeance[] => (V4_OPEN ? s.contracts.vengeances.filter((v) => v.stage === 'avertissement') : []);
export const offersOpen = (s: GameState): number => live(s, 'propose').length;

/** Pose la destination et le dit. À la planque, la carte la gardera pour la sortie. */
function goTo(pos: Vec2): void {
  store.dispatch({ type: 'set_target', target: { type: 'point', pos } });
  store.toast(hero() ? 'Itinéraire tracé' : 'Itinéraire prêt : sors en ville pour le suivre');
  if (store.local.modals.length) store.closeModal(true);
}
/** Où aller pour ce contrat : la cible si on sait où elle est, sinon sa rue. */
function placeFor(s: GameState, c: Contract): { pos: Vec2; label: string; what: 'cible' | 'rendu' | 'menace' } {
  const marks = contractMarks(s).filter((m) => m.contractId === c.id);
  const best = marks.find((m) => m.what === 'rendu') ?? marks.find((m) => m.what === 'cible') ?? marks[0];
  if (best) return best;
  const zone = store.api.map.streets[c.streetId].captureZone;
  return { pos: { x: zone.cx + zone.w / 2, z: zone.cz + zone.d / 2 }, label: STREETS[c.streetId].name, what: 'cible' };
}

export function Contracts({ s }: { s: GameState }) {
  const active = live(s, 'accepte'), open = live(s, 'propose'), past = s.contracts.history.slice(-6).reverse();
  return (
    <>
      {active.length > 0 && <><h3>En cours <small class="doux chiffre">{active.length}/{CONTRACTS.offers.activeMax}</small></h3><ul class="liste-sobre">{active.map((c) => <Line key={c.id} s={s} c={c} />)}</ul></>}
      <h3>On te demande</h3>
      {open.length ? <ul class="liste-sobre">{open.map((c) => <Line key={c.id} s={s} c={c} />)}</ul>
        : <p class="doux">Personne pour l'instant. Quand on parle de toi en ville, on vient te voir.</p>}
      <h3>Commanditaires</h3>
      <ul class="liste-sobre clients">{CLIENT_IDS.map((id) => <Client key={id} s={s} id={id} />)}</ul>
      {past.length > 0 && <>
        <h3>Contrats finis</h3>
        <ul class="liste-sobre">{past.map((h) => <li key={h.title + h.endedAt}><span class="grandit">{h.title}</span>
          <span class={h.outcome === 'reussi' ? 'sale chiffre' : h.outcome === 'refuse' ? 'doux' : 'moins'}>{h.outcome === 'reussi' ? `+${dec(Math.round(h.money))} $` : { echoue: 'Raté', refuse: 'Refusé', trahi: 'Trahi' }[h.outcome]}</span></li>)}</ul>
      </>}
    </>
  );
}
function Line({ s, c }: { s: GameState; c: Contract }) {
  return (
    <li>
      <button type="button" class="ligne-clic" onClick={() => { store.sound('ouvre'); store.set({ contractId: c.id }); }}>
        <Icon id={GOALS[c.goal]} />
        <span class="grandit"><b>{c.title}</b><small>{CONTRACTS.clients[c.clientId].name}, encore <span class="chiffre">{clock(c.until - s.time.now)}</span></small></span>
        <Pay s={s} c={c} />
      </button>
    </li>
  );
}
/** Avant d'accepter, la somme promise ; ensuite, selon l'approche. */
const Pay = ({ s, c }: { s: GameState; c: Contract }) => <Amounts value={c.reward} dirty={c.status === 'propose' ? c.dirty : payOf(s, c)} />;

/** De -100 à +100, zéro au milieu, avec le seuil d'allié et d'ennemi en mots. */
function Client({ s, id }: { s: GameState; id: ClientId }) {
  const { relation, done, failed, betrayed } = s.contracts.clients[id], { allyAt, enemyAt } = CONTRACTS.relation;
  const word = betrayed ? 'Trahi' : relation >= allyAt ? 'Allié' : relation <= enemyAt ? 'Ennemi' : relation > 10 ? 'Te fait confiance' : relation < -10 ? 'Se méfie' : 'Te connaît à peine';
  return (
    <li>
      <span class="grandit"><b>{CONTRACTS.clients[id].name}</b><small>{word}{done + failed > 0 && ` · ${done} réussi${done > 1 ? 's' : ''}, ${failed} raté${failed > 1 ? 's' : ''}`}</small></span>
      <Relation value={relation} label={`Relation, ${CONTRACTS.clients[id].name}`} />
    </li>
  );
}
export function Relation({ value, label }: { value: number; label: string }) {
  const v = Math.max(-100, Math.min(100, value));
  return (
    <span class="relation">
      <span class="balance" role="meter" aria-label={label} aria-valuenow={Math.round(v)} aria-valuemin={-100} aria-valuemax={100}><i class={v < 0 ? 'bas' : ''} style={{ left: `${v < 0 ? 50 + v / 2 : 50}%`, width: `${Math.abs(v) / 2}%` }} /></span>
      <b class="chiffre">{v > 0 ? '+' : v < 0 ? '−' : ''}{Math.abs(Math.round(v))}</b>
    </span>
  );
}

const PLACES = { travail: 'Travail', repaire: 'Habitudes', domicile: 'Chez lui' } as const;
/** Ce qu'il fait à cette heure, et le moment où ses gardes le laissent. */
function habit(c: Contract, slot: Contract['target']['routine'][number]): string {
  const h = habitOf(c, slot);
  return h ? `${PLACES[h.place]}${h.alone && c.target.guards ? ', seul' : ''} · ` : '';
}
const HOW: Record<TargetFact, string> = { routine: 'Observe-le pour savoir où il va', gardes: 'Approche pour compter ses hommes', faiblesse: 'Observe-le encore, il en a une' };
export function ContractSheet({ s, c }: { s: GameState; c: Contract }) {
  const { target } = c, hour = clockOf(s.time.now).hour;
  const accept = { type: 'accept_contract', contractId: c.id } as const, refuse = { type: 'refuse_contract', contractId: c.id } as const, finish = { type: 'close_contract', contractId: c.id } as const;
  const job = contractInteractions(s).find((i) => i.command.type === 'close_contract' && i.command.contractId === c.id)?.label;
  const mine = c.status === 'accepte', name = CONTRACTS.clients[c.clientId].name, place = placeFor(s, c), ready = place.what === 'rendu';
  const now = c.known.includes('routine') ? target.routine.find((r) => (r.from <= r.to ? hour >= r.from && hour < r.to : hour >= r.from || hour < r.to)) : undefined;
  const fact = (f: TargetFact) => (f === 'gardes' ? (target.guards ? `${target.guards} garde${target.guards > 1 ? 's' : ''} avec lui` : 'Aucun garde') : f === 'faiblesse' ? CONTRACTS.weaknesses[target.weakness]
    : <>{target.routine.map((r) => <span key={r.from} class={r === now ? 'maintenant' : ''}><span class="chiffre">{hourOf(r.from)} à {hourOf(r.to % 24)}</span> {habit(c, r)}{wayAt(store.api.map, r.pos).name}</span>)}</>);
  return (
    <>
      <p class="citation">{c.brief}<small>{name}</small></p>
      <dl class="valeurs">
        <div><dt>Travail</dt><dd>{CONTRACTS.goals[c.goal].name}</dd></div>
        <div><dt>Paie</dt><dd><Pay s={s} c={c} /></dd></div>
        <div><dt>{mine ? 'Il te reste' : 'L\'offre tient'}</dt><dd class="chiffre">{clock(c.until - s.time.now)}</dd></div>
      </dl>
      {mine && <div><p class="ligne"><span class="doux">Avancement</span><b class="chiffre">{pct(c.progress)}</b></p><Bar value={c.progress} label="Avancement du contrat" /></div>}

      <h3>La cible</h3>
      <p><b>{target.name}</b> <span class="doux">{TARGETS[target.kind]}{target.gang && `, ${GANGS[target.gang].name}`}, {STREETS[c.streetId].name}</span></p>
      <dl class="savoir">{TARGET_FACTS.map((f) => {
        const known = c.known.includes(f);
        return <div key={f} class={known ? '' : 'inconnu'}><dt>{FACT_NAMES[f]}</dt><dd>{known ? fact(f) : HOW[f]}</dd></div>;
      })}</dl>

      {mine && <>
        <h3>Approche</h3>
        <div class="approches">{APPROACH_IDS.map((id) => {
          const a = CONTRACTS.approaches[id], command = { type: 'set_approach', contractId: c.id, approach: id } as const, here = c.approach === id;
          return <Button key={id} pressed={here} command={here ? undefined : command} why={here ? null : whyNot(s, command, { say: { trop_tard: 'Trop tard pour changer' } })}>
            {a.name}<small>{[a.money !== 1 && `Paie ${effect(a.money)}`, a.guards !== 1 && `gardes ${effect(a.guards)}`].filter(Boolean).join(', ').replace(/^./, (x) => x.toUpperCase()) || 'Paie normale'}</small></Button>;
        })}</div>
        <p class="pied-note">{c.approach ? `${APPROACH_NOTES[c.approach]}.` : 'Tu peux en changer tant que rien n\'a commencé.'}</p>
      </>}

      {c.status === 'propose' && <div class="duo">
        <Button command={refuse} why={whyNot(s, refuse)} onClick={() => store.set({ contractId: null })}>Refuser</Button>
        <Button kind="plein" command={accept} why={whyNot(s, accept, { say: { trop_de_missions: `Déjà ${CONTRACTS.offers.activeMax} contrats en cours`, trop_de_monde: `Déjà ${CONTRACTS.offers.activeMax} contrats en cours` } })}>Accepter</Button>
      </div>}
      {c.status === 'propose' && <p class="pied-note">Refuser déçoit un peu {name} ({less(CONTRACTS.relation.refusal)}). Rater bien plus ({less(CONTRACTS.relation.failure)}).</p>}
      {mine && <>
        <div class="duo">
          <Button icon="aller" onClick={() => goTo(place.pos)}>Y aller<small class="sr"> : {place.label}</small></Button>
          <Button kind={ready ? 'plein' : 'simple'} command={finish} why={whyNot(s, finish, { say: { hors_de_portee: ready ? 'Va au rendez-vous' : 'Va jusqu\'à lui', conditions_non_remplies: 'Le travail n\'est pas fini', personnage_indisponible: 'Vas-y toi-même, à pied', inutile: 'C\'est en cours', pas_au_calme: 'Ses gardes sont trop près' } })}>{job ?? (ready ? 'Rendre compte' : 'Agir')}</Button>
        </div>
        <Button icon="alerte" onClick={() => openBetray(c.id)}>Trahir…</Button>
      </>}
    </>
  );
}
const effect = (mult: number): string => `${mult > 1 ? '+' : '−'}${pct(Math.abs(mult - 1))}`;
const less = (value: number): string => `−${Math.abs(value)}`;

/** Deux trahisons, avec ce qu'elles coûtent. */
function openBetray(id: EntityId): void {
  store.openModal({ title: 'Trahir', body: () => <Betray id={id} /> });
}
function Betray({ id }: { id: EntityId }) {
  const s = useGame((x) => `${store.rev}|${x.contracts.list.length}`), c = contractById(s, id);
  if (!c) return <p class="doux">Ce contrat est terminé.</p>;
  const client = CONTRACTS.clients[c.clientId].name;
  const choice = (who: 'cible' | 'commanditaire', title: string, note: string) => {
    const command = { type: 'betray_contract', contractId: id, who } as const, say = { conditions_non_remplies: 'Il te faut d\'abord ce qu\'il attend', hors_de_portee: 'Va lui parler', trop_tard: 'Trop tard, c\'est fait', personnage_indisponible: 'Vas-y toi-même, à pied' } as const;
    return <div class="acte"><span class="grandit"><b>{title}</b><small>{note}</small></span><Button class="grave" command={command} why={whyNot(s, command, { say })} onClick={() => { store.closeModal(); store.set({ contractId: null }); }}>Trahir</Button></div>;
  };
  return (
    <>
      <p class="doux">On ne revient pas dessus. {client} ne l'oubliera pas : relation {less(CONTRACTS.relation.betrayal)}, aucun contrat pendant {Math.round(betrayalSilence / 60)} minutes, et peut-être des hommes à ta porte.</p>
      <p class="doux">Tenir parole paie {money(payOf(s, c))}.</p>
      <div class="pile-fiche">
        {choice('cible', `Prévenir ${c.target.name}`, `Il te donne ${money(betrayPay(s, c, 'cible'))} pour rester en vie et tranquille`)}
        {betrayPay(s, c, 'commanditaire') > 0 && choice('commanditaire', 'Tout garder pour toi', c.goal === 'voler' ? `L'objet vaut ${money(betrayPay(s, c, 'commanditaire'))}. Un receleur en donne la moitié, plus ou moins` : `Quelqu'un d'autre t'en donne ${money(betrayPay(s, c, 'commanditaire'))}`)}
      </div>
      <div class="actions"><Button autoFocus onClick={() => store.closeModal()}>Tenir parole</Button></div>
    </>
  );
}

// --- Vengeances --------------------------------------------------------------------------

/** L'avertissement reste en haut de l'écran tant qu'il n'a pas répondu. */
export function VengeanceAlert() {
  const s = useGame((x) => threats(x).map((v) => `${v.id}${Math.ceil(v.nextAt - x.time.now)}`).join());
  const { modals } = useLocal((l) => l.modals.length);
  if (modals.length) return null;
  return (
    <>
      {threats(s).map((v) => (
        <div class="alerte menace" role="alert" key={v.id}>
          <b class="chiffre compte">{clock(v.nextAt - s.time.now)}</b>
          <b title={v.warning ? WARNINGS[v.warning] : undefined}>{v.name} veut se venger</b>
          <Button kind="plein" onClick={() => openVengeance(v.id)}>Répondre</Button>
        </div>
      ))}
    </>
  );
}
export function openVengeance(id: EntityId): void {
  store.openModal({ title: 'On veut se venger', body: () => <Answers id={id} /> });
}
const ANSWER_NOTES: Record<Vengeance['answers'][number], string> = {
  payer: 'De l\'argent contre le silence', expliquer: 'Lui parler, d\'homme à homme', proteger: 'Montrer que les siens ne risquent rien', eloigner: 'Un billet de train, une nouvelle vie',
};
function Answers({ id }: { id: EntityId }) {
  const s = useGame((x) => `${store.rev}|${Math.ceil(x.time.now)}|${Math.floor(x.resources.money)}`), v = s.contracts.vengeances.find((x) => x.id === id);
  // La fenêtre arrête le temps : l'accord est pris, il s'applique dès qu'elle se ferme.
  if (v?.memo.reglee !== undefined) return <><p><b>{v.name}</b> accepte. C'est réglé.</p><div class="actions"><Button kind="plein" onClick={() => store.closeModal()}>Fermer</Button></div></>;
  if (!v || v.stage !== 'avertissement') return <><p class="doux">C'est réglé, ou c'est trop tard.</p><div class="actions"><Button kind="plein" onClick={() => store.closeModal()}>Fermer</Button></div></>;
  const { client, answers } = answersOf(v);
  return (
    <>
      <p><b>{v.name}</b>, {client ? 'que tu as trahi' : `${LINKS[v.link]} du mort`}. {v.warning && `${WARNINGS[v.warning]}.`}</p>
      <p class="pied-note">{v.nextAt > s.time.now ? <>Sans réponse dans <b class="chiffre moins">{clock(v.nextAt - s.time.now)}</b></> : <>Sans réponse <b class="moins">avant ta prochaine sortie</b></>} : {CONTRACTS.vengeance.kinds[v.kind].name.toLowerCase()}.</p>
      <div class="pile-fiche reponses">
        {answers.map((a) => {
          const data = CONTRACTS.vengeance.answers[a], command = { type: 'answer_vengeance', vengeanceId: id, answer: a } as const;
          return (
            <div class="acte" key={a}>
              <span class="grandit"><b>{data.name}</b><small>{ANSWER_NOTES[a]}. {pct(chanceOf(v, a))} de chance</small></span>
              <Button command={command} why={whyNot(s, command, { cost: cash(data.cost), say: { deja_fait: 'Déjà essayé', pas_encore_disponible: 'Laisse-lui un moment' } })} label={`${data.name}, ${data.cost} $`}>{data.cost ? <Price value={data.cost} /> : 'Essayer'}</Button>
            </div>
          );
        })}
      </div>
    </>
  );
}
