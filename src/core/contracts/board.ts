/** Le tableau : propositions, délais, fin d'un contrat, et ce que le commanditaire en pense. */
import { CITY, CONTRACTS } from '../../data';
import { publishNews } from '../city';
import { CLIENT_IDS, type ClientId, type Contract, type GameState, type SimContext } from '../types';
import { MORE } from './config';
import { changeRelation, dismiss, fill, num, record, reward, wayOf } from './common';
import { buildContract, fits, invent, nearDoors } from './generator';
import { drawsClub, stepRoads } from './handover';
import { resent } from './vengeance';

const { offers, relation, approaches, templates } = CONTRACTS;

/** Il parle encore au joueur. Un ennemi ou un homme trahi attend que ça passe. */
export function talks(state: GameState, id: ClientId): boolean {
  const client = state.contracts.clients[id];
  return client.relation > relation.enemyAt && client.nextAt <= state.time.now;
}
/** Ce que le contrat paiera, selon la façon choisie et ce qu'il en reste. */
export function payOf(state: GameState, c: Contract): number {
  // Payé : `dirty` est déjà la somme reçue.
  if (c.status === 'reussi') return c.dirty;
  const way = wayOf(c) ?? 'frontale';
  // Une faiblesse jamais utilisée, c'est un travail de front.
  const { money } = approaches[way === 'indirecte' && c.memo.levier !== true ? 'frontale' : way];
  return Math.round(c.dirty * money * (state.contracts.clients[c.clientId].relation >= relation.allyAt ? MORE.relation.allyMoney : 1));
}

function offer(ctx: SimContext): void {
  const { state } = ctx, { contracts, time } = state;
  const clients = CLIENT_IDS.filter((id) => talks(state, id));
  if (!clients.length) return;
  // Trois fois sur quatre, à portée du joueur ou d'une de ses bases. Un contrat écrit trop loin attend son tour.
  const near = ctx.rng.chance(MORE.offers.nearChance ?? CITY.clash.nearChance) ? nearDoors(state, ctx.map, MORE.offers.near ?? CITY.clash.near) : null;
  const written = templates.find((t) => !contracts.seen.includes(t.id) && (!near || fits(ctx.map, near, t.streetId)) && clients.includes(t.clientId) && contracts.clients[t.clientId].relation >= t.relation);
  const c = buildContract(ctx, written ?? invent(ctx, clients, near), written !== undefined, near);
  if (drawsClub(ctx, c.goal, c.clientId)) c.memo.lagon = true;
  if (written) contracts.seen.push(written.id);
  contracts.list.push(c);
  contracts.nextOfferAt = time.now + ctx.rng.range(...offers.interval);
  ctx.emit({ type: 'contract_offered', contractId: c.id, clientId: c.clientId });
}

export function drop(ctx: SimContext, c: Contract, status: 'refuse' | 'expire'): void {
  const { contracts } = ctx.state;
  contracts.list = contracts.list.filter((o) => o !== c);
  if (status === 'refuse') {
    record(ctx.state, c.title, 'refuse', 0);
    changeRelation(ctx, c.clientId, relation.refusal);
  }
  ctx.emit({ type: 'contract_changed', contractId: c.id, status });
}

/** Fini, d'une façon ou d'une autre. `blame` : le commanditaire en veut au joueur. */
export function end(ctx: SimContext, c: Contract, status: 'reussi' | 'echoue' | 'trahi', money: number, blame = true): void {
  const { state } = ctx, client = state.contracts.clients[c.clientId], { now } = state.time;
  c.status = status;
  c.memo.finiA = now;
  delete c.memo.agitA;
  dismiss(ctx, c.unitIds);
  c.unitIds = [];
  record(state, c.title, status, money);
  ctx.emit({ type: 'contract_changed', contractId: c.id, status });
  if (status === 'reussi') {
    client.done++;
    // Le travail bien fait se sait : s'il n'a plus rien devant lui, le coup de fil suivant arrive plus tôt.
    if (!state.contracts.list.some((o) => o.status === 'propose')) state.contracts.nextOfferAt = Math.min(state.contracts.nextOfferAt, now + ctx.rng.range(...MORE.offers.after));
    reward(ctx, money, c.reward.influence);
    changeRelation(ctx, c.clientId, relation.success);
  } else if (status === 'echoue') {
    client.failed++;
    if (blame) changeRelation(ctx, c.clientId, relation.failure);
  } else {
    client.betrayed = true;
    client.nextAt = now + MORE.relation.betrayalSilence;
    if (money) reward(ctx, money, 0);
    changeRelation(ctx, c.clientId, relation.betrayal);
    resent(ctx, c);
  }
}

/** Ce qui était demandé est livré. Le dossier, lui, s'est ouvert sur place, au moment des faits (`work.report`). */
export function deliver(ctx: SimContext, c: Contract): void {
  // Lu par les jalons au moment de `reussi` : la façon dont cela s'est vraiment passé, et la somme vraiment payée.
  c.approach = wayOf(c) ?? 'frontale';
  c.dirty = payOf(ctx.state, c);
  const { goal, target } = c;
  if (goal === 'ramener' || goal === 'faire_partir') {
    publishNews(ctx, { kind: 'disparition', caseId: null, streetId: c.streetId, name: target.name, body: fill(MORE.labels.taken, { nom: target.name }), source: 'journal' });
  }
  end(ctx, c, 'reussi', c.dirty);
}

export function stepBoard(ctx: SimContext): void {
  const { state } = ctx, { contracts, time: { now } } = state;
  for (const id of CLIENT_IDS) {
    // Le temps passe : une mauvaise relation s'oublie, une bonne se garde.
    const client = contracts.clients[id], { relation: base } = CONTRACTS.clients[id];
    if (client.relation < base) client.relation = Math.min(base, client.relation + (MORE.relation.driftPerMinute / 60) * ctx.dt);
  }
  for (const c of [...contracts.list]) {
    if (c.status === 'propose' ? now >= c.until : c.status !== 'accepte' && now >= num(c.memo, 'finiA') + MORE.scene.keepEnded) {
      if (c.status === 'propose') drop(ctx, c, 'expire');
      else contracts.list = contracts.list.filter((o) => o !== c);
    } else if (c.status === 'accepte' && now >= c.until) end(ctx, c, 'echoue', 0);
  }
  stepRoads(ctx);
  if (state.stats[CONTRACTS.start.stat] < CONTRACTS.start.target || state.player.status.kind !== 'libre') return;
  if (contracts.nextOfferAt === 0) contracts.nextOfferAt = now + MORE.offers.first;
  if (now >= contracts.nextOfferAt && contracts.list.filter((c) => c.status === 'propose').length < offers.max) offer(ctx);
}
