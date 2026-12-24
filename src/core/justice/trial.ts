/**
 * Le procès : un avocat, trois réponses, un verdict. Tout passe par des commandes, car la simulation attend (`status` `arrete`).
 *
 * `justice.memo` : `plafond`, ce que la condamnation peut encore prendre ; `juges`, `issue`, `amende`, `jusqua` : le verdict rendu,
 * que le premier pas après la commande annonce, pour qu'`economy` et `contracts` le voient. Voir `tellVerdict`.
 */
import { JUSTICE } from '../../data';
import DATA from '../../data/justice.json';
import { chargeOf, chargeable, closeCases } from '../crime';
import { dirtyOf, fortuneOf, legacyBonus, payFrom, priceReason } from '../economy';
import { hardPrice } from '../economy/legacy';
import { endArrest } from '../player/arrest';
import { rearm } from '../player/weapons';
import { playerUnit } from '../player/move';
import { V4_OPEN, civicOf, clamp, noCost } from '../query';
import {
  TRIAL_CHOICES, TRIAL_STEPS,
  type ClueKind, type Cost, type EntityId, type GameState, type JusticeCommand, type LawyerId, type RejectReason, type SimContext,
  type TrialChoice, type TrialStep, type Verdict,
} from '../types';
import { endOuting, enterCivic, leaveCivic } from '../world';
import { castTrial, clearCast } from './cast';

export type TrialCommand = Extract<JusticeCommand, { type: 'open_trial' | 'trial_choice' | 'close_trial' }>;

/** Arrêté avec un dossier contre lui : un procès remplace le choix avocat ou peine de la V3 (`choose_sentence`). */
export function facesTrial(state: GameState): boolean {
  return V4_OPEN && state.player.status.kind === 'arrete' && (state.justice.trial !== null || chargeable(state).length > 0);
}
/** La question posée maintenant, null hors d'un procès ou une fois le verdict rendu. Pure, pour l'interface. */
export function trialStep(state: GameState): TrialStep | null {
  const { trial } = state.justice;
  return trial && !trial.verdict ? TRIAL_STEPS[trial.choices.length] ?? null : null;
}
/** Prix de l'avocat dans cette ville, en argent propre, calculé comme `economy.lawyerPrice`. Celui qui est affiché est celui qui est payé. */
export function trialLawyerCost(state: GameState, lawyer: LawyerId): number {
  return hardPrice(state, { ...noCost(), money: Math.round(JUSTICE.lawyers[lawyer].cost * (1 + legacyBonus(state, 'prix_avocat'))) }).money;
}
const priceOf = (state: GameState, lawyer: LawyerId): Cost => ({ ...noCost(), money: trialLawyerCost(state, lawyer) });

/**
 * Effet attendu d'une réponse : elle retire `-charge` à l'accusation, ou l'ajoute avec la chance `risk`. Chaque indice relevé qui la
 * contredit la rend plus risquée ; un bon avocat rassure. Sans risque de départ, elle n'en a jamais. Pure, pour l'interface.
 */
export function choiceOdds(state: GameState, choice: TrialChoice): { charge: number; risk: number } {
  const { trial } = state.justice, { charge, risk } = JUSTICE.choices[choice], { plea } = DATA;
  const against = (plea.weakAgainst as Partial<Record<TrialChoice, string[]>>)[choice] ?? [];
  const kinds = new Set<ClueKind>(state.crime.cases.filter((c) => trial?.caseIds.includes(c.id))
    .flatMap((c) => c.clues.filter((k) => k.collected).map((k) => k.kind)));
  const facts = against.filter((k) => kinds.has(k as ClueKind)).length;
  return { charge, risk: risk > 0 ? clamp((risk + facts * plea.perClue) * plea.lawyerRisk[trial?.lawyer ?? 'commis'], 0, plea.maxRisk) : 0 };
}

export function checkTrial(state: GameState, command: TrialCommand): RejectReason | null {
  const { trial } = state.justice;
  switch (command.type) {
    case 'open_trial': {
      if (trial) return 'deja_fait';
      if (!facesTrial(state)) return 'inutile';
      const lawyer = JUSTICE.lawyers[command.lawyer];
      if (!lawyer) return 'introuvable';
      if (lawyer.unlock && !state.unlocks.includes(lawyer.unlock)) return 'verrouille';
      return priceReason(state, priceOf(state, command.lawyer), 'propre');
    }
    case 'trial_choice': {
      const step = trialStep(state);
      if (!step) return 'mauvaise_phase';
      return (TRIAL_CHOICES[step] as readonly TrialChoice[]).includes(command.choice) ? null : 'inutile';
    }
    case 'close_trial':
      return trial?.verdict ? null : 'mauvaise_phase';
  }
}

export function applyTrial(ctx: SimContext, command: TrialCommand): void {
  const { state } = ctx, { justice } = state;
  switch (command.type) {
    case 'open_trial': {
      const caseIds = [...chargeable(state)], { charge } = JUSTICE.lawyers[command.lawyer];
      // Pris en pleine rue, sa sortie se règle d'abord : saisie comprise. Sans décor, le procès se tient quand même.
      if (enterCivic(ctx, 'tribunal')) castTrial(ctx);
      else if (state.mission) endOuting(ctx);
      const { maxShare } = JUSTICE.fine, seized = Number(state.player.memo.perdu ?? 0);
      justice.memo.plafond = Math.max(0, Math.floor(maxShare * (fortuneOf(state) + seized)) - seized);
      const cost = priceOf(state, command.lawyer);
      if (cost.money > 0) payFrom(ctx, cost, 'propre', 'justice');
      const fled = justice.fugitiveUntil > 0 ? JUSTICE.prison.escape.charge : 0;
      justice.trial = {
        caseIds, lawyer: command.lawyer, charge: clamp(chargeOf(state, caseIds) + fled + charge, 0, 100),
        choices: [], verdict: null, fine: 0, until: 0,
      };
      ctx.emit({ type: 'trial_opened', caseIds: [...caseIds], charge: justice.trial.charge });
      return;
    }
    case 'trial_choice': {
      const trial = justice.trial!, { charge, risk } = choiceOdds(state, command.choice);
      const turned = risk > 0 && ctx.rng.chance(risk);
      trial.charge = clamp(trial.charge + (turned ? -charge : charge), 0, 100);
      trial.choices.push(command.choice);
      // Pour l'interface : la réponse a-t-elle porté ?
      justice.memo[`retournee_${trial.choices.length}`] = turned;
      if (trial.choices.length === TRIAL_STEPS.length) judge(state);
      return;
    }
    case 'close_trial':
      close(ctx);
  }
}

function judge(state: GameState): void {
  const { justice, time, resources } = state, trial = justice.trial!, { charge } = trial;
  const { relaxeUnder, amendeUnder } = JUSTICE.verdict;
  trial.verdict = charge < relaxeUnder ? 'relaxe' : charge < amendeUnder ? 'amende' : 'peine';
  if (trial.verdict === 'amende') {
    const { perCharge, maxShare } = JUSTICE.fine;
    // Jamais plus que la part prévue, ni plus que ce qu'il peut payer sans vendre un bien.
    trial.fine = Math.floor(Math.max(0, Math.min(
      perCharge * charge, Number(justice.memo.plafond ?? 0), maxShare * fortuneOf(state), Math.floor(resources.money) + Math.floor(dirtyOf(state)),
    )));
  } else if (trial.verdict === 'peine') {
    const { base, perCharge, max } = JUSTICE.sentence;
    trial.until = time.now + Math.round(Math.min(max, base + perCharge * charge));
  }
}

function close(ctx: SimContext): void {
  const { state } = ctx, { justice, time } = state, trial = justice.trial!, verdict = trial.verdict!, free = verdict !== 'peine';
  const kinds = state.crime.cases.filter((c) => trial.caseIds.includes(c.id)).map((c) => c.kind);
  justice.record = [...justice.record, { at: time.now, verdict, kinds }].slice(-DATA.recordMax);
  Object.assign(justice.memo, { juges: trial.caseIds.join(','), issue: verdict, amende: trial.fine, jusqua: trial.until });
  for (let i = 1; i <= TRIAL_STEPS.length; i++) delete justice.memo[`retournee_${i}`];
  delete justice.memo.plafond;
  justice.trial = null;
  if (trial.fine > 0) payFrom(ctx, { ...noCost(), money: trial.fine }, 'libre', 'justice');
  endArrest(ctx, free ? null : trial.until);
  if (civicOf(state) !== 'tribunal') return;
  clearCast(state);
  leaveCivic(ctx, free);
  const unit = free ? playerUnit(state) : null;
  if (unit) rearm(ctx, unit);
}

/** Premier pas après le verdict : les dossiers se ferment, tout le monde l'apprend. */
export function tellVerdict(ctx: SimContext): void {
  const { memo } = ctx.state.justice;
  if (typeof memo.issue !== 'string') return;
  const verdict = memo.issue as Verdict, caseIds: EntityId[] = String(memo.juges ?? '').split(',').filter(Boolean).map(Number);
  const event = { type: 'trial_ended', verdict, fine: Number(memo.amende ?? 0), until: Number(memo.jusqua ?? 0) } as const;
  for (const key of ['juges', 'issue', 'amende', 'jusqua']) delete memo[key];
  closeCases(ctx, caseIds, verdict);
  ctx.emit(event);
}
