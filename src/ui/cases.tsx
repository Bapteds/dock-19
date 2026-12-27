/** Dossiers de police : ce que le joueur sait de chaque affaire, et ce qu'il peut encore y changer. Jamais qui l'a vraiment fait. */
import { GIVEN_AWAY, bribeOdds, caseById, clueWeight, effectOf, isNamed, knownCases, whyNamed } from '../core/crime';
import type { CaseActionId, CaseFile, Clue, Command, EntityId, GameState } from '../core/types';
import { CRIME, GANGS } from '../data';
import { cash, propertyName } from './estate';
import { Icon } from './icons';
import { Bar, Button, Price, confirmModal, whyNot } from './parts';
import { store } from './store';
import { clock, pct } from './text';
import { CASE_STATUS, CLUES, CRIMES, DONE, OUTCOME, VERDICTS, caseTitle, nameOf, when } from './text-v4';

/** Dossiers déjà vus : un dossier fini perd son `known`, et l'archive ne doit rien apprendre de neuf au joueur. */
const seen = { state: null as GameState | null, ids: new Set<EntityId>() };
export function watchCases(s: GameState): void {
  if (seen.state !== s) { seen.state = s; seen.ids.clear(); for (const n of s.city.news) if (n.caseId !== null) seen.ids.add(n.caseId); }
  for (const c of s.crime.cases) if (c.known) seen.ids.add(c.id);
}
export const forgetCases = (): void => { seen.state = null; };
export const wasKnown = (id: EntityId): boolean => seen.ids.has(id);

const RANK: Record<CaseFile['status'], number> = { mandat: 0, enquete: 1, signale: 2, cache: 3, juge: 4, classe: 5 };
export const openCases = (s: GameState): CaseFile[] => knownCases(s).filter((c) => c.status !== 'juge' && c.status !== 'classe').sort((a, b) => RANK[a.status] - RANK[b.status] || b.progress - a.progress);
/** Inquiétant pour lui : un dossier avancé où personne ne sait qui c'est ne l'est pas. */
const hot = (c: CaseFile): boolean => c.status === 'mandat' || (isNamed(c) && c.progress >= 70);

export function Cases({ s }: { s: GameState }) {
  const list = openCases(s), past = s.crime.archive.filter((c) => wasKnown(c.id)).slice(-8).reverse();
  const { record, fugitiveUntil } = s.justice;
  return (
    <>
      {fugitiveUntil > s.time.now && <p class="moins">Évadé : la police te cherche encore <b class="chiffre">{clock(fugitiveUntil - s.time.now)}</b>.</p>}
      {list.length ? <ul class="liste-sobre">{list.map((c) => <Line key={c.id} s={s} c={c} />)}</ul>
        : <p class="doux">Aucune affaire à ton nom, à ce que tu sais. Un ami au commissariat ou le journal te préviendra.</p>}
      {past.length > 0 && <>
        <h3>Affaires finies</h3>
        <ul class="liste-sobre">{past.map((c) => <li key={c.id}><span class="grandit">{caseTitle(c)}<small>{when(c.endedAt)}</small></span><span class="doux">{OUTCOME[c.outcome]}</span></li>)}</ul>
      </>}
      {record.length > 0 && <>
        <h3>Ton casier</h3>
        <ul class="liste-sobre">{[...record].reverse().slice(0, 6).map((r) => <li key={r.at}><span class="grandit">{[...new Set(r.kinds)].map((k) => CRIMES[k]).join(', ')}<small>{when(r.at)}</small></span><span class={r.verdict === 'relaxe' ? 'mieux' : 'moins'}>{VERDICTS[r.verdict]}</span></li>)}</ul>
      </>}
    </>
  );
}
function Line({ s, c }: { s: GameState; c: CaseFile }) {
  return (
    <li>
      <button type="button" class="ligne-clic affaire-ligne" onClick={() => { store.sound('ouvre'); store.set({ caseId: c.id }); }}>
        <span class="grandit"><b>{caseTitle(c)}</b><small>{c.warrant && !c.warrant.done ? <span class="moins">Perquisition dans {clock(c.warrant.at - s.time.now)}</span> : <>{CASE_STATUS[c.status]}, {isNamed(c) ? <span class="moins">tu es suspect</span> : 'suspect inconnu'}</>}</small>
          <Bar value={c.progress} max={100} tone={hot(c) ? 'danger' : 'bleu'} label="Avancement de l'enquête" /></span>
        <b class={`chiffre ${hot(c) ? 'moins' : ''}`}>{Math.round(c.progress)} %</b>
      </button>
    </li>
  );
}

export function CaseSheet({ s, c }: { s: GameState; c: CaseFile }) {
  const now = s.time.now, inspector = s.crime.inspectors.find((i) => i.id === c.inspectorId) ?? null;
  const steps = c.steps.filter((x) => x.known), clues = c.clues.filter((x) => x.known), hidden = c.clues.some((x) => x.collected && !x.known);
  const caller = [...steps].reverse().find((x) => x.personId && (x.what === 'trouve' || x.what === 'signalement' || x.what === 'police'));
  const called = caller ? nameOf(s, caller.personId) : null;
  const why = whyNamed(c), rivals = c.suspects.filter((x) => !x.isPlayer);
  const over = c.status === 'juge' || c.status === 'classe', paid = inspector !== null && inspector.boughtUntil > now;
  return (
    <>
      <dl class="valeurs">
        <div><dt>État</dt><dd class={hot(c) ? 'moins' : ''}>{CASE_STATUS[c.status]}</dd></div>
        <div><dt>Suspect</dt><dd class={why ? 'moins' : ''}>{why ? 'toi' : 'inconnu'}</dd></div>
        {c.victim && <div><dt>Victime</dt><dd>{c.victim.name}</dd></div>}
        {called && <div><dt>A prévenu la police</dt><dd>{called}</dd></div>}
        {inspector && <div><dt>Inspecteur</dt><dd>{inspector.name}, {CRIME.inquiry.tempers[inspector.temper].name.toLowerCase()}</dd></div>}
      </dl>
      {why ? <p class="pied-note"><span class="moins">Ton nom est apparu : {why}.</span></p>
        : !over && <p class="pied-note">Ton nom n'est pas au dossier.</p>}
      {!over && <div>
        <p class="ligne"><span class="doux">Avancement de l'enquête</span><b class={`chiffre ${hot(c) ? 'moins' : ''}`}>{Math.round(c.progress)} %</b></p>
        <Bar value={c.progress} max={100} tone={hot(c) ? 'danger' : 'bleu'} label="Avancement de l'enquête" />
        <p class="pied-note">{c.warrant && !c.warrant.done ? <span class="moins">Perquisition : {propertyName(c.warrant.propertyId ?? 'planque')}, dans <b class="chiffre">{clock(c.warrant.at - now)}</b>. Vide les lieux.</span>
          : paid ? <>L'inspecteur ferme les yeux encore <b class="chiffre">{clock(inspector.boughtUntil - now)}</b>.</>
          : c.status === 'cache' ? 'Tant que personne ne parle, rien n\'avance.' : why ? 'À 100 %, le juge signe un mandat contre toi : la police fouille ton lieu le plus proche du crime.' : 'Sans ton nom, aucun mandat contre toi.'}</p>
      </div>}

      <h3>Indices</h3>
      {clues.length ? <ul class="indices">{clues.map((x) => <ClueRow key={x.id} s={s} c={c} clue={x} over={over} />)}</ul> : <p class="doux">Tu n'en connais aucun.</p>}
      {hidden && <p class="pied-note">La police a autre chose, tu ne sais pas quoi.</p>}

      {rivals.length > 0 && <>
        <h3>Suspects</h3>
        <ul class="liste-sobre">{!why && <li><span class="grandit">Inconnu</span></li>}{[...c.suspects].sort((a, b) => b.weight - a.weight).map((x) => (
          <li key={x.name + x.gang}><span class={`grandit ${x.isPlayer ? 'moins' : ''}`}>{x.isPlayer ? 'Toi' : x.name}{x.gang && GANGS[x.gang].name !== x.name && <small>{GANGS[x.gang].name}</small>}</span>{why && <Share value={x.weight} of={c.suspects} />}</li>
        ))}</ul>
      </>}
      {!over && c.status !== 'cache' && <>
        <h3>Détourner l'enquête</h3>
        <Act s={s} c={c} action="accuser" />
        {inspector && why && <Act s={s} c={c} action="corrompre" />}
      </>}

      {steps.length > 0 && <>
        <h3>Ce qui s'est passé</h3>
        <ol class="fil">{steps.map((x, i) => <li key={i}><small class="chiffre">{when(x.at)}</small><span>{x.text}</span></li>)}</ol>
      </>}
    </>
  );
}
function Share({ value, of }: { value: number; of: CaseFile['suspects'] }) {
  const sum = of.reduce((n, x) => n + x.weight, 0);
  return <b class="chiffre">{sum > 0 ? pct(value / sum) : ''}</b>;
}
function ClueRow({ s, c, clue, over }: { s: GameState; c: CaseFile; clue: Clue; over: boolean }) {
  const { name, icon, actions } = CLUES[clue.kind], left = clue.until === null ? null : clue.until - s.time.now;
  return (
    <li>
      <p class="indice"><Icon id={icon} /><span class="grandit">{clue.label || name}<small>{clue.action ? DONE[clue.action] : clue.collected ? (clue.kind === 'temoin' ? 'A parlé à la police' : 'Relevé par la police') : clue.kind === 'temoin' && !over ? <Speaks s={s} c={c} /> : left !== null && left > 0 ? <>Pas encore relevé, s'efface dans <b class="chiffre">{clock(left)}</b></> : 'Pas encore relevé'}</small></span>
        <b class={`chiffre ${clue.collected ? '' : 'doux'}`} title="Poids dans le dossier">{clue.collected ? '+' : ''}{clueWeight(s, c, clue)}</b></p>
      {!over && !clue.action && actions.map((a) => <Act key={a} s={s} c={c} action={a} clueId={clue.id} />)}
    </li>
  );
}
/** Ce que l'action fait en plus, dit avant. */
const ALSO: Partial<Record<CaseActionId, string>> = { jeter_arme: ' Tu perds l\'arme pour de bon.', repeindre: ' Elle change de couleur et n\'est plus recherchée.' };
/** Ce qui ne se rattrape pas se confirme. */
const SURE: Partial<Record<CaseActionId, { title: string; text: string; yes: string; no: string }>> = {
  jeter_arme: { title: 'Jeter l\'arme ?', text: 'Elle disparaît pour de bon, même si quelqu\'un te voit faire. Tu ne pourras plus t\'en servir.', yes: 'La jeter', no: 'La garder' },
};
/** Témoin pas encore entendu : le temps qu'il reste pour aller le voir. */
function Speaks({ s, c }: { s: GameState; c: CaseFile }) {
  const left = c.status === 'enquete' && c.nextAt !== null ? c.nextAt - s.time.now : 0;
  return <span class="moins">{left > 0 ? <>N'a pas encore parlé : au plus tôt dans <b class="chiffre">{clock(left)}</b></> : 'N\'a pas encore parlé'}</span>;
}
/** Une action : ce qu'elle coûte, sa chance, et ce qui arrive si elle rate. `accuser` demande qui. */
function Act({ s, c, action, clueId = null }: { s: GameState; c: CaseFile; action: CaseActionId; clueId?: EntityId | null }) {
  const data = CRIME.actions[action];
  const command = (gang: CaseFile['suspects'][number]['gang']): Command => ({ type: 'case_action', caseId: c.id, clueId, action, gang });
  const rivals = action === 'accuser' ? store.api.map.districts.map((d) => s.streets[d.streetIds[0]!].gang) : [];
  const why = (x: Command) => whyNot(s, x, { cost: cash(data.cost), say: { inutile: 'Déjà fait', deja_fait: 'Déjà fait', introuvable: action === 'repeindre' ? 'Tu n\'as plus cette voiture' : 'Il n\'est plus joignable', conditions_non_remplies: 'Il n\'accepte jamais d\'argent', pas_encore_disponible: 'Pas d\'inspecteur', objet_equipe: 'Range-la d\'abord', trop_tard: 'Trop tard' } });
  const chance = action === 'corrompre' ? bribeOdds(s.crime.inspectors.find((i) => i.id === c.inspectorId) ?? null) : data.success;
  const { win, lose, later } = effectOf(s, c, action, c.clues.find((x) => x.id === clueId) ?? null);
  const label = data.cost > 0 ? <Price value={data.cost} /> : 'Tenter', sure = SURE[action];
  return (
    <div class={`acte ${rivals.length ? 'large' : ''}`}>
      <span class="grandit"><b>{data.name}</b><small>{chance > 0 ? <>{pct(chance)} de chance, {clueId === null ? 'enquête' : 'indice'} −{Math.abs(win)}{later < 0 && <> tout de suite, le reste (−{-later}) sur les prochains indices</>}.{ALSO[action]}{chance < 1 && <> Raté : enquête <span class="moins">+{lose}</span>{!isNamed(c) && GIVEN_AWAY[action] && ', et ton nom entre au dossier'}</>}</> : 'Cet inspecteur ne se paie pas'}</small></span>
      {action === 'accuser' ? <div class="puces">{[...new Set(rivals)].map((g) => <Button key={g} command={command(g)} why={why(command(g))} label={`${data.name} : ${GANGS[g].name}, ${data.cost} $`}>{GANGS[g].name.replace(/^L(es|a) /, '').replace(/^./, (x) => x.toUpperCase())} {label}</Button>)}</div>
        : <Button command={sure ? undefined : command(null)} why={why(command(null))} label={`${data.name}, ${data.cost} $`} onClick={sure && (() => confirmModal({ ...sure, onYes: () => store.dispatch(command(null)) }))}>{label}</Button>}
    </div>
  );
}
export const caseOpen = (s: GameState, id: EntityId | null): CaseFile | null => { const c = caseById(s, id); return c?.known ? c : null; };
