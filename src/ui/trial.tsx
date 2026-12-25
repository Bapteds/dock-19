/** Le procès : un avocat, trois questions une à la fois, un verdict. La simulation attend chaque réponse. */
import { fortuneOf } from '../core/economy';
import { caseById, chargeOf, chargeable } from '../core/crime';
import { choiceOdds, inspectorOf, trialLawyerCost } from '../core/justice';
import { LAWYER_IDS, TRIAL_CHOICES, TRIAL_STEPS, type GameState, type LawyerId, type Trial, type TrialChoice } from '../core/types';
import { CIVICS, JUSTICE } from '../data';
import { cash } from './estate';
import { Icon } from './icons';
import { Button, Price, whyNot } from './parts';
import { store, useGame } from './store';
import { clock, money, pct } from './text';
import { TRIAL_ASKS, VERDICTS, caseTitle } from './text-v4';

/** Pour dire ensuite pourquoi il sort : le tribunal, ou son avocat. */
let judged = false;
export const wasJudged = (): boolean => { const was = judged; judged = false; return was; };
export function openTrial(): void {
  judged = true;
  store.openModal({ title: 'Le procès', heading: () => <Heading />, aside: true, dismissable: false, body: () => <Court /> });
}

function Heading() {
  const s = useGame((x) => `${x.justice.trial === null}`);
  return <>{s.justice.trial ? 'Le procès' : 'Garde à vue'}</>;
}
function Court() {
  const s = useGame((x) => `${store.rev}|${x.player.status.kind}|${x.justice.trial?.choices.length}|${x.justice.trial?.charge}|${x.justice.trial?.verdict}|${Math.floor(x.resources.money)}`);
  const { trial } = s.justice;
  if (!trial) return <Lawyers s={s} />;
  if (trial.verdict) return <Judgment s={s} t={trial} />;
  return <Question s={s} t={trial} />;
}

const { relaxeUnder, amendeUnder } = JUSTICE.verdict;
const verdictFor = (charge: number): string => (charge < relaxeUnder ? 'relaxe' : charge < amendeUnder ? 'amende' : 'prison');
/** L'accusation et ses trois zones : ce que le juge ferait maintenant. */
function Charge({ value }: { value: number }) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <div class="accusation">
      <p class="ligne"><span class="doux">Accusation</span><span>Aujourd'hui : <b class={v < relaxeUnder ? 'mieux' : v < amendeUnder ? '' : 'moins'}>{verdictFor(v)}</b></span><b class="chiffre">{Math.round(v)}</b></p>
      <div class="balance-juge" role="meter" aria-label="Accusation" aria-valuenow={Math.round(v)} aria-valuemin={0} aria-valuemax={100}>
        <i class="zone relaxe" style={{ width: `${relaxeUnder}%` }}><small>Relaxe</small></i>
        <i class="zone amende" style={{ width: `${amendeUnder - relaxeUnder}%` }}><small>Amende</small></i>
        <i class="zone peine" style={{ width: `${100 - amendeUnder}%` }}><small>Prison</small></i>
        <b style={{ left: `${v}%` }} />
      </div>
    </div>
  );
}

const LAWYER_NOTES: Record<LawyerId, string> = { commis: 'Il découvre ton dossier ce matin', habitue: 'Elle connaît les juges du quartier', tenor: 'Quand il se lève, la salle se tait' };
function Lawyers({ s }: { s: GameState }) {
  const ids = chargeable(s), charge = chargeOf(s, ids);
  const cases = ids.flatMap((id) => caseById(s, id) ?? []);
  return (
    <>
      <p>{inspectorOf(s) ?? "L'inspecteur"} pose {ids.length > 1 ? `tes ${ids.length} dossiers` : 'ton dossier'} sur la table. Tout sera jugé ensemble, une bonne fois.</p>
      {cases.length > 0 && <p class="pied-note">{cases.map(caseTitle).join(' · ')}</p>}
      <Charge value={charge} />
      <h3 class="question">Qui te défend ?</h3>
      <div class="reponses">
        {LAWYER_IDS.map((id) => {
          const l = JUSTICE.lawyers[id], cost = trialLawyerCost(s, id), command = { type: 'open_trial', lawyer: id } as const;
          return (
            <Button key={id} command={command} why={whyNot(s, command, { cost: cash(cost), clean: true, unlock: l.unlock ?? undefined })}>
              <span class="reponse"><span class="grandit"><b>{l.name}</b><small>{LAWYER_NOTES[id]}</small></span>
                <span class="effet"><Effect value={l.charge} /><small>{cost ? <Price value={cost} clean /> : 'Gratuit'}</small></span></span>
            </Button>
          );
        })}
      </div>
    </>
  );
}
function Effect({ value }: { value: number }) {
  return value ? <b class={`chiffre ${value < 0 ? 'mieux' : 'moins'}`}>{value < 0 ? '−' : '+'}{Math.abs(Math.round(value))}</b> : <b class="chiffre doux">0</b>;
}
function Question({ s, t }: { s: GameState; t: Trial }) {
  const n = t.choices.length, step = TRIAL_STEPS[Math.min(n, TRIAL_STEPS.length - 1)]!;
  // La simulation note si la dernière réponse s'est retournée contre lui.
  const last = t.choices.at(-1), turned = s.justice.memo[`retournee_${n}`] === true;
  return (
    <>
      <p class="etape-juge"><span class="chiffre">{n + 1}</span> sur {TRIAL_STEPS.length} · {JUSTICE.lawyers[t.lawyer].name}</p>
      {last && <p class={turned ? 'moins' : 'mieux'} role="status">{JUSTICE.choices[last].name} : {turned ? 'ça se retourne contre toi' : 'ça porte'}, accusation {turned ? '+' : '−'}{Math.abs(choiceOdds(s, last).charge)}.</p>}
      <Charge value={t.charge} />
      <h3 class="question">{TRIAL_ASKS[step]}</h3>
      <div class="reponses" key={step}>
        {(TRIAL_CHOICES[step] as readonly TrialChoice[]).map((id) => {
          const c = JUSTICE.choices[id], { charge, risk } = choiceOdds(s, id), command = { type: 'trial_choice', choice: id } as const;
          return (
            <Button key={id} command={command} why={whyNot(s, command)}>
              <span class="reponse"><span class="grandit"><b>{c.name}</b><small>{risk ? <>{pct(risk)} de risque que ça se retourne : <span class="moins">+{Math.abs(charge)}</span></> : 'Sans risque'}</small></span>
                <span class="effet"><Effect value={charge} /></span></span>
            </Button>
          );
        })}
      </div>
    </>
  );
}
function Judgment({ s, t }: { s: GameState; t: Trial }) {
  const command = { type: 'close_trial' } as const, left = t.until - s.time.now;
  return (
    <>
      <p class={`verdict ${t.verdict}`} role="status">{VERDICTS[t.verdict!]}</p>
      <Charge value={t.charge} />
      <ul class="faits">
        {t.verdict === 'relaxe' && <li><Icon id="valide" /><span class="grandit">Rien n'est retenu contre toi<small class="doux"> il reste ton arrestation : avocat ou courte peine</small></span></li>}
        {t.verdict === 'amende' && <li><Icon id="argent" /><span class="grandit">Amende<small class="doux"> {t.fine > JUSTICE.fine.maxShare * fortuneOf(s) ? 'au moins le prix d\'une arrestation simple' : t.fine > 0 ? <>{pct(JUSTICE.fine.maxShare)} de ta fortune au plus, elle est à {money(fortuneOf(s))}</> : 'l\'argent saisi sur toi suffit'}</small></span>{t.fine > 0 && <em>−{money(t.fine)}</em>}</li>}
        {t.verdict === 'peine' && <li><Icon id="barreaux" /><span class="grandit">{CIVICS.prison.name}<small class="doux">{t.charge < amendeUnder && ' pas assez d\'argent propre pour l\'amende,'} tu pourras la jouer, ou la laisser passer</small></span><em class="chiffre">{clock(left)}</em></li>}
        <li><Icon id="dossier" /><span class="grandit">{t.caseIds.length > 1 ? `${t.caseIds.length} dossiers sont fermés` : 'Ton dossier est fermé'}<small class="doux"> on ne te jugera pas deux fois pour ça</small></span></li>
      </ul>
      <div class="actions"><Button kind="plein" autoFocus command={command} why={whyNot(s, command)} onClick={() => { if (t.verdict === 'relaxe') judged = false; store.closeModal(true); }}>{t.verdict === 'peine' ? 'Partir en prison' : t.verdict === 'amende' ? 'Payer et sortir' : 'Régler l\'arrestation'}</Button></div>
    </>
  );
}
