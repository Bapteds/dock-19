/**
 * Ce qu'il reste à faire sur place, et les commandes. `close_contract` sert à tout ce qui se fait avec la touche E : jouer sur la
 * faiblesse, agir sur la cible, puis rendre compte. `stepOf` dit ce que c'est maintenant : l'interface et la commande lisent la même chose.
 */
import { CONTRACTS, GOODS } from '../../data';
import { openCase } from '../crime';
import { applyNpcCommand } from '../npc';
import { payFrom, priceReason } from '../economy';
import { addGood, bagRoom } from '../player/bag';
import { distance, isActive, newId, noCost } from '../query';
import type {
  ApproachId, Contract, ContractCommand, GameState, GoodId, Interaction, MapDef, RejectReason, SimContext, Unit, Vec2,
} from '../types';
import { getMap, lineOfSight, nearestLane } from '../world';
import { deliver, drop, end, payOf } from './board';
import { MORE } from './config';
import {
  chief, dismiss, fill, guardUnits, num, placeOf, slotNow, targetUnit, town, wayOf,
} from './common';
import { clubName, isAtClub, tableOf } from './handover';
import { finishJob, letGo } from './target';

const { act, labels } = MORE;

interface Step { what: 'levier' | 'agir' | 'rendre'; pos: Vec2; label: string; reason: RejectReason | null; range: number; way: ApproachId | null; time: number }

const isTheft = (c: Contract): boolean => c.goal === 'voler' || c.goal === 'enlever_preuve';
const word = (c: Contract, text: string): string => fill(text, { nom: c.target.name });

/** Sans choix, la situation décide : seul et renseigné, on est discret. */
function autoWay(state: GameState, c: Contract): ApproachId {
  return wayOf(c) ?? (c.known.includes('routine') && !guardUnits(state, c).length ? 'discrete' : 'frontale');
}
/** Le joueur n'est pas venu seul, ou quelqu'un de la cible a l'œil sur lui. null : personne. */
function witnessed(state: GameState, map: MapDef, c: Contract, me: Unit, withTarget: boolean): RejectReason | null {
  if (town(state)!.units.some((u) => u.faction === 'equipe' && u !== me && isActive(u) && distance(u.pos, me.pos) <= act.aloneRange)) return 'equipe_trop_pres';
  const t = targetUnit(state, c), eyes = withTarget && t && isActive(t) ? [...guardUnits(state, c), t] : guardUnits(state, c);
  return eyes.some((u) => distance(u.pos, me.pos) <= act.watchRange && lineOfSight(state, map, u.pos, me.pos)) ? 'en_vue' : null;
}

export function stepOf(state: GameState, c: Contract): Step | null {
  if (c.status !== 'accepte') return null;
  const { memo, goal } = c, me = chief(state), map = getMap();
  const way = autoWay(state, c), t = targetUnit(state, c), alive = t !== null && isActive(t);
  const make = (what: Step['what'], pos: Vec2, label: string, range: number, time: number, why: () => RejectReason | null): Step => ({
    what, pos: { ...pos }, label: word(c, label), range, way, time,
    reason: !me || me.vehicleId !== null ? 'personnage_indisponible' : distance(me.pos, pos) > range ? 'hors_de_portee' : why(),
  });
  if (memo.fait === true || memo.suit === true) {
    if (!c.dropoff) return null;
    if (isAtClub(c)) {
      const { pos, joined } = tableOf(state, c);
      return make('rendre', pos, labels.deliver[goal], act.deliverRange, 0, () => (joined ? null : 'hors_de_portee'));
    }
    return make('rendre', c.dropoff, labels.deliver[goal], act.deliverRange, 0,
      () => (memo.suit === true && (!alive || distance(t.pos, c.dropoff!) > act.deliverRange * 2) ? 'hors_de_portee' : null));
  }
  if (way === 'indirecte' && memo.levier !== true && memo.mort !== true) {
    if (!c.known.includes('faiblesse')) return null;
    const lever = MORE.levers[c.target.weakness], onTarget = lever.place === 'cible';
    const pos = lever.place === 'cible' ? t?.pos : placeOf(c, lever.place);
    if (!pos) return null;
    return make('levier', pos, lever.label, onTarget ? act.leverRange : act.range, 0,
      () => (memo.hostile === true ? 'pas_au_calme' : priceReason(state, { ...noCost(), money: lever.cost }, 'libre')));
  }
  if (goal === 'eliminer') return null;
  // Son bureau, quand il n'y est pas. Ou lui, qui sait où c'est.
  if (isTheft(c) && (way === 'discrete' || memo.mort === true)) {
    if (!c.known.includes('routine')) return null;
    return make('agir', placeOf(c, 'travail'), labels.cache, act.range, act.cacheTime,
      () => (memo.hostile === true ? 'pas_au_calme' : witnessed(state, map, c, me!, true)));
  }
  if (!alive || memo.mort === true) return null;
  return make('agir', t.pos, labels.act[goal], act.range, act.time * (way === 'indirecte' ? act.leverTimeMult : 1), () => {
    // Déjà menacé par le joueur, il n'écoute plus : le laisser se calmer.
    if (goal === 'ramener' && t.ai?.role !== 'cible') return 'pas_encore_disponible';
    if (way === 'discrete') return !c.known.includes('routine') ? 'conditions_non_remplies' : witnessed(state, map, c, me!, false);
    return guardUnits(state, c).some((g) => distance(g.pos, t.pos) <= act.guardRange) ? 'pas_au_calme' : null;
  });
}

// ---------------------------------------------------------------------------
// Commandes
// ---------------------------------------------------------------------------

/** Remis ou trahi : c'est décidé, l'étape suivante conclut. */
const pending = ({ memo }: Contract): boolean => memo.rend === true || typeof memo.trahit === 'string';
export function conclude(ctx: SimContext, c: Contract): void {
  if (c.memo.rend === true) deliver(ctx, c);
  else if (c.memo.trahit === 'cible' || c.memo.trahit === 'commanditaire') betray(ctx, c, c.memo.trahit);
}

const running = (state: GameState): number => state.contracts.list.filter((c) => c.status === 'accepte').length;

function checkBetrayal(state: GameState, c: Contract, who: 'cible' | 'commanditaire'): RejectReason | null {
  const { memo } = c;
  if (c.status !== 'accepte') return 'introuvable';
  if (pending(c)) return 'inutile';
  if (who === 'cible') {
    if (memo.fait === true || memo.mort === true) return 'trop_tard';
    const me = chief(state), t = targetUnit(state, c);
    if (!me || me.vehicleId !== null) return 'personnage_indisponible';
    if (!t || !isActive(t) || distance(t.pos, me.pos) > act.deliverRange) return 'hors_de_portee';
    return memo.hostile === true ? 'pas_au_calme' : null;
  }
  // Il faut avoir en main ce qu'il attend.
  if (!(isTheft(c) && memo.fait === true) && memo.suit !== true) return 'conditions_non_remplies';
  return c.goal === 'voler' && bagRoom(state) < GOODS[memo.objet as GoodId].size ? 'sac_plein' : null;
}

export function checkWork(state: GameState, command: Exclude<ContractCommand, { type: 'answer_vengeance' }>): RejectReason | null {
  const c = state.contracts.list.find((o) => o.id === command.contractId);
  if (!c) return 'introuvable';
  switch (command.type) {
    case 'accept_contract':
      if (c.status !== 'propose') return 'inutile';
      return running(state) >= CONTRACTS.offers.activeMax ? 'trop_de_missions' : null;
    case 'refuse_contract':
      return c.status === 'propose' ? null : 'trop_tard';
    case 'set_approach':
      if (c.status !== 'accepte' || c.memo.commence === true) return 'trop_tard';
      return c.approach === command.approach ? 'inutile' : null;
    case 'betray_contract':
      return checkBetrayal(state, c, command.who);
    case 'close_contract':
      if (c.status !== 'accepte') return 'trop_tard';
      if (typeof c.memo.agitA === 'number' || pending(c)) return 'inutile';
      { const step = stepOf(state, c); return step ? step.reason : 'conditions_non_remplies'; }
  }
}

export function applyWork(ctx: SimContext, command: Exclude<ContractCommand, { type: 'answer_vengeance' }>): RejectReason | null {
  const { state } = ctx, reason = checkWork(state, command);
  if (reason) return reason;
  const c = state.contracts.list.find((o) => o.id === command.contractId)!;
  switch (command.type) {
    case 'accept_contract':
      c.status = 'accepte';
      c.until = state.time.now + num(c.memo, 'delai');
      c.memo.aller = true;
      ctx.emit({ type: 'contract_changed', contractId: c.id, status: 'accepte' });
      return null;
    case 'refuse_contract':
      drop(ctx, c, 'refuse');
      return null;
    case 'set_approach':
      c.approach = command.approach;
      return null;
    case 'betray_contract':
      c.memo.trahit = command.who;
      return null;
    case 'close_contract': {
      const step = stepOf(state, c)!;
      // Ce qui compte pour les jalons se passe à l'étape suivante : un événement émis ici ne serait vu d'aucun module.
      if (step.what === 'rendre') { c.memo.rend = true; return null; }
      c.memo.commence = true;
      if (step.what === 'levier') {
        payFrom(ctx, { ...noCost(), money: MORE.levers[c.target.weakness].cost }, 'libre', 'contrat');
        c.memo.levier = true;
        const guards = guardUnits(state, c).map((g) => g.id);
        dismiss(ctx, guards);
        c.unitIds = c.unitIds.filter((id) => !guards.includes(id));
        return null;
      }
      c.approach ??= step.way;
      c.memo.agitA = state.time.now;
      c.progress = 0;
      if (c.goal === 'faire_peur') threaten(ctx, c);
      return null;
    }
  }
}

/** Faire peur passe par `npc` : il répond comme tout le monde, il peut appeler ensuite. */
function threaten(ctx: SimContext, c: Contract): void {
  const t = targetUnit(ctx.state, c);
  if (!t?.ai) return;
  t.ai.memo.caractere = 'cooperatif';
  applyNpcCommand(ctx, { type: 'demand', target: { unitId: t.id }, what: 'silence' });
}

/** Ce que rapporte une trahison maintenant : de l'argent, ou la valeur de l'objet gardé pour un vol. 0 : rien à garder. Pure. Pour l'interface aussi. */
export function betrayPay(state: GameState, c: Contract, who: 'cible' | 'commanditaire'): number {
  const { betrayal } = MORE;
  return Math.round(who === 'cible' ? c.dirty * betrayal.cible : payOf(state, c) * (betrayal[c.goal as 'voler' | 'enlever_preuve' | 'ramener'] ?? 0));
}
/** Secondes pendant lesquelles un commanditaire trahi ne propose plus rien. */
export const betrayalSilence = MORE.relation.betrayalSilence;
function betray(ctx: SimContext, c: Contract, who: 'cible' | 'commanditaire'): void {
  const { state } = ctx, value = betrayPay(state, c, who), kept = who === 'commanditaire' && c.goal === 'voler';
  if (kept) addGood(ctx, { id: newId(state), kind: c.memo.objet as GoodId, value, takenAt: state.time.now });
  end(ctx, c, 'trahi', kept ? 0 : value);
}

/** À chaque pas : il faut rester près de lui jusqu'au bout. S'éloigner, c'est recommencer. */
export function stepWork(ctx: SimContext, c: Contract): void {
  if (typeof c.memo.agitA !== 'number') return;
  const { state } = ctx, step = stepOf(state, c), me = chief(state);
  // Il détale : la peur a suffi.
  if (c.goal === 'faire_peur' && state.npc.minds[num(c.memo, 'cible', -1)]?.reaction === 'fuir') { finishJob(ctx, c); return; }
  if (!step || step.what !== 'agir' || !me || me.vehicleId !== null || distance(me.pos, step.pos) > step.range * 2
    || (step.reason && step.reason !== 'hors_de_portee')) { letGo(c); return; }
  c.progress = Math.min(1, c.progress + ctx.dt / step.time);
  if (c.progress >= 1) complete(ctx, c);
}
/** Emmener quelqu'un, ou prendre de force : l'affaire s'ouvre là où c'est arrivé, une seule fois. Un mort a déjà la sienne. */
function report(ctx: SimContext, c: Contract): void {
  const loud = wayOf(c) === 'frontale', me = chief(ctx.state);
  const kind = c.goal === 'ramener' ? 'enlevement' as const : loud && isTheft(c) ? 'cambriolage' as const : null;
  if (!kind || !me || c.memo.mort === true || c.memo.dossier === true) return;
  c.memo.dossier = true;
  openCase(ctx, {
    kind, pos: { ...me.pos }, buildingId: null, victim: { name: c.target.name, personId: null }, bodyId: null, byPlayer: true, manIds: [],
    seen: loud, heatPaid: false,
  });
}
function complete(ctx: SimContext, c: Contract): void {
  report(ctx, c);
  if (c.goal === 'ramener') {
    delete c.memo.agitA;
    c.memo.suit = c.memo.commence = true;
    c.progress = 0.5;
    c.until = Math.max(c.until, ctx.state.time.now + act.reportGrace);
    const guards = guardUnits(ctx.state, c).map((g) => g.id);
    dismiss(ctx, guards);
    c.unitIds = c.unitIds.filter((id) => !guards.includes(id));
  } else finishJob(ctx, c);
}

// ---------------------------------------------------------------------------
// Lire
// ---------------------------------------------------------------------------

/** Un peu plus loin que la portée : l'offre s'annonce avant d'être possible. */
const NOTICE = 3;

export function workInteractions(state: GameState): Interaction[] {
  const me = chief(state);
  if (!me || me.vehicleId !== null) return [];
  return state.contracts.list.flatMap((c): Interaction[] => {
    if (c.status !== 'accepte' || typeof c.memo.agitA === 'number' || pending(c)) return [];
    const out: Interaction[] = [], step = stepOf(state, c);
    // Il attend à l'intérieur : rien à proposer devant la porte.
    if (step && distance(me.pos, step.pos) <= Math.max(step.range, NOTICE) && !(step.what === 'rendre' && isAtClub(c) && step.reason)) {
      out.push({ id: `contrat:${c.id}:${step.what}`, label: step.label, pos: step.pos, command: { type: 'close_contract', contractId: c.id }, reason: step.reason });
    }
    const warn = { type: 'betray_contract', contractId: c.id, who: 'cible' } as const, t = targetUnit(state, c);
    if (t && !checkBetrayal(state, c, 'cible') && distance(t.pos, me.pos) <= NOTICE) {
      out.push({ id: `contrat:${c.id}:prevenir`, label: word(c, labels.warn), pos: { ...t.pos }, command: warn, reason: null });
    }
    return out;
  });
}

const roads = new Map<string, Vec2>();
/** La chaussée la plus proche. Lu à chaque image, cherché une fois par lieu : ni les murs ni les voies ne bougent. */
function roadBy(map: MapDef, p: Vec2): Vec2 {
  const key = `${p.x},${p.z}`, at = roads.get(key) ?? nearestLane(map, p, (o) => !o.lane.fast)?.pos ?? p;
  roads.set(key, at);
  return at;
}
/** Seulement ce que le joueur sait : la rue d'abord, puis les heures, puis le point faible. */
export function workMarks(state: GameState): { contractId: number; what: 'cible' | 'rendu'; pos: Vec2; label: string }[] {
  const map = getMap();
  return state.contracts.list.flatMap((c) => {
    if (c.status !== 'accepte') return [];
    const mark = (what: 'cible' | 'rendu', pos: Vec2, label: string) => [{ contractId: c.id, what, pos: { ...pos }, label }];
    if ((c.memo.fait === true || c.memo.suit === true) && c.dropoff) {
      const label = fill(labels.report, { client: CONTRACTS.clients[c.clientId].name });
      return isAtClub(c) ? mark('rendu', tableOf(state, c).pos, `${label} : ${clubName()}`) : mark('rendu', c.dropoff, label);
    }
    if (c.memo.mort === true) return mark('cible', placeOf(c, 'travail'), labels.cache);
    if (!c.known.includes('routine')) {
      const { cx, cz, w, d } = map.streets[c.streetId].band, work = placeOf(c, 'travail');
      // Un morceau de rue, pas une adresse.
      const third = Math.min(2, Math.max(0, Math.floor(((work.x - cx) / w) * 3))), part = { x: cx + (w * (third + 0.5)) / 3, z: cz + d / 2 };
      // Une rue neuve déborde de sa bande : d'ici, on ne le verrait jamais. Alors la chaussée devant chez lui.
      return mark('cible', distance(part, work) <= MORE.observe.range ? part : roadBy(map, work), word(c, labels.around));
    }
    const t = targetUnit(state, c), out = mark('cible', t?.visible && isActive(t) ? t.pos : slotNow(state, c).pos, c.target.name);
    const step = stepOf(state, c);
    if (step?.what === 'levier' && MORE.levers[c.target.weakness].place !== 'cible') out.push(...mark('cible', step.pos, labels.lever));
    else if (step?.what === 'agir' && isTheft(c) && step.way === 'discrete') out.push(...mark('cible', step.pos, labels.cache));
    return out;
  });
}
