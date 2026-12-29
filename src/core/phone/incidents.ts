/**
 * Appels qui créent du jeu. `KINDS` : pour chacun, qui appelle, ce qu'on peut répondre, et ce que ça vaut.
 * La scène dans la rue est à `world/phone.ts` (`openIncident`), qui tient `memo.scene`, `raison`, `victime` et `gang` : ici on ne les écrit pas.
 * Refuser et ignorer ont toujours une suite : une relation, une rue, un indice, ou la scène qui continue sans lui.
 * Textes : `evenement/<genre>/<appel|manque|réponse|refuse|ignore|reussite|echec>`, étiquettes `choix/ev/<genre>/<réponse>`.
 */
import { CONTRACTS, CRIME, PHONE, PHONE_TEXTS, VEHICLES } from '../../data';
import { applyRemoteCommand, checkRemoteCommand, forecast } from '../combat';
import { addClue, applyCrimeCommand, checkCrimeCommand, searchPlace } from '../crime';
import { applyContractCommand, checkContractCommand } from '../contracts';
import { fencePrice, payFrom, priceReason, sellableGoods } from '../economy';
import { personGone, personOf, presentAt } from '../npc';
import { distance, isActive, manById, newId, noCost, rectCenter, streetAt, unitById, inSentence, placeAt } from '../query';
import {
  FRIEND_IDS, GANG_IDS, INCIDENT_IDS, STREET_IDS, VEHICLE_IDS, VENGEANCE_ANSWERS,
  type CallChoice, type CaseFile, type Contact, type ContactRef, type Cost, type GameState, type HomeDef, type Incident, type IncidentId, type Man, type Memo, type Message,
  type NavTarget, type RejectReason, type SimContext, type StreetId, type SystemCommand, type TextRef, type Vec2, type VehicleId,
} from '../types';
import { hasHomeKey } from '../property/keys';
import { closeIncident, flatsOf, getMap, hasScene, homeById, homeState, incidentResult, isHouse, openIncident, streetHomesOf, towerById } from '../world';
import { changeRelation, learnNumber } from './bonds';
import { receiveCall } from './calls';
import { addContact, contactById, contactIdOf, noAnswerOf, relationOf } from './contacts';
import { makeDeal } from './deals';
import { befriend, isMeeting } from './friends';
import { addressOf, frontOf } from './meetings';
import { addMessage } from './messages';
import { bossOf, hasLine, inDanger, inPlay, note, spanOf, streetName, talk, whereIs } from './people';
import { isPhoneLive, networkOf } from './read';
import { answerVictim } from './victim';

const I = PHONE.incidents, R = PHONE.relation;
type Params = TextRef['params'];
type End = 'refuse' | 'ignore' | 'reussite' | 'echec';

/** `priced` : une somme est tirée à l'annonce, dans `PHONE.incidents.money`. */
interface Plan { ref: ContactRef; memo?: Memo; params?: Params; pos?: Vec2; streetId?: StreetId; priced?: true }
interface Kind {
  /** Message au lieu d'un appel. */
  written?: true;
  /** null : le jeu ne s'y prête pas maintenant. Pure. `about` : ce contact-là seulement. */
  find: (state: GameState, about: string | null) => Plan | null;
  /** Réponses possibles, la dernière dit toujours non. */
  answers: readonly string[];
  check?: (state: GameState, i: Incident, answer: string) => RejectReason | null;
  /** La commande d'un autre système que cette réponse envoie. `accept` la joue, pour savoir ce que le tirage a donné. */
  command?: (state: GameState, i: Incident, answer: string) => SystemCommand | null;
  /** Il a dit oui. Rend la fin si tout est réglé d'un coup, null si ça reste à jouer. */
  accept?: (ctx: SimContext, i: Incident, answer: string) => End | null;
  /** Accepté, sans scène dans la rue : où on en est. */
  result?: (ctx: SimContext, i: Incident) => End | null;
  end?: (ctx: SimContext, i: Incident, what: End) => void;
  /** Secondes pour s'en occuper. */
  time?: number;
}

const money = (n: number): Cost => ({ ...noCost(), money: n });
const pay = (ctx: SimContext, n: number): boolean => payFrom(ctx, money(n), 'libre', 'achat', 'autre');
const canPay = (state: GameState, n: number): RejectReason | null => priceReason(state, money(n), 'libre');
const outside = (state: GameState): boolean => state.phase === 'mission' && state.mission?.sortie?.player === true;
const known = (state: GameState, ok: (c: Contact) => boolean): Contact | null => state.phone.contacts.find((c) => c.hasNumber && !c.gone && noAnswerOf(state, c.id) === null && ok(c)) ?? null;
/** Un homme libre de parler. Il change d'une fois à l'autre. */
function someone(state: GameState, ok: (m: Man) => boolean): Man | null {
  const free = state.men.filter((m) => whereIs(state, m.id) === 'base' && noAnswerOf(state, `homme:${m.id}`) === null && ok(m));
  return free[Math.floor(state.time.now / 97) % Math.max(1, free.length)] ?? null;
}
const manRef = (m: Man): ContactRef => ({ type: 'homme', manId: m.id });
/** Une affaire du joueur où quelqu'un l'a vraiment vu : sans cela, personne ne peut avoir sa photo. */
const seenCase = (state: GameState): CaseFile | null => state.crime.cases.find((c) => c.byPlayer && (c.memo.expose === true || c.clues.some((k) => k.kind === 'temoin' && k.label.endsWith('avoir tout vu.'))) && ['cache', 'signale', 'enquete'].includes(c.status)
  && c.memo.photoTel !== true) ?? null;
/** Avant qu'il ait parlé, et tant qu'il reste de quoi répondre : l'inspecteur ne passe pas dans la minute qui vient. */
const wary = (state: GameState): { file: CaseFile; clueId: number; personId: string } | null => {
  for (const file of state.crime.cases) {
    if (!file.byPlayer || !file.known || !['signale', 'enquete'].includes(file.status) || (file.nextAt !== null && file.nextAt - state.time.now < I.answerTime)) continue;
    const clue = file.clues.find((k) => k.kind === 'temoin' && k.known && !k.collected && k.action === null && k.ref !== null && personOf(state, k.ref) !== null && !personGone(state, k.ref));
    if (clue) return { file, clueId: clue.id, personId: clue.ref! };
  }
  return null;
};
/** Ce que coûte chaque réponse à une vengeance : dit avant de choisir. */
const ASKED = CONTRACTS.vengeance.answers;
const caseAction = (state: GameState, i: Incident, action: 'payer' | 'intimider'): Extract<SystemCommand, { type: 'case_action' }> =>
  ({ type: 'case_action', caseId: Number(i.memo.caseId), clueId: Number(i.memo.clueId), action, gang: null });
/** Ce témoin n'attend plus de réponse : il a parlé (`echec`), ou le joueur s'en est occupé depuis le dossier. null : il hésite encore. */
const settled = (state: GameState, i: Incident): 'echec' | 'reussite' | null => {
  if (i.kind === 'menace_anonyme') { const v = state.contracts.vengeances.find((x) => x.id === i.memo.vengeanceId); return !v || typeof v.memo.reglee === 'string' ? 'reussite' : null; }
  if (i.kind !== 'temoin_hesitant') return null;
  const file = state.crime.cases.find((c) => c.id === i.memo.caseId), clue = file?.clues.find((k) => k.id === i.memo.clueId);
  // Payé ou menacé pour rien, il parle quand même : `crime` note ceux qui se taisent.
  return !clue || (clue.action !== null && file!.memo[`muet_${clue.ref}`] === true) ? 'reussite' : clue.collected || clue.action !== null ? 'echec' : null;
};
const threat = (state: GameState) => state.contracts.vengeances.find((v) => v.stage === 'avertissement' && typeof v.memo.reglee !== 'string') ?? null;
const teamFor = (state: GameState, streetId: StreetId, manIds: number[]): Extract<SystemCommand, { type: 'send_team' }> =>
  ({ type: 'send_team', plan: { kind: 'attaquer', target: { type: 'rue', streetId }, manIds, stance: 'prudent' } });
/** La rue la plus facile à prendre maintenant, et ceux qu'on y enverrait. */
function opening(state: GameState): { streetId: StreetId; manIds: number[]; chance: number } | null {
  const manIds = state.men.filter((m) => whereIs(state, m.id) === 'base' && !m.injury).slice(0, 3).map((m) => m.id);
  if (!manIds.length) return null;
  return STREET_IDS.flatMap((streetId) => {
    const command = teamFor(state, streetId, manIds);
    return state.streets[streetId].owner === 'gang' && !checkRemoteCommand(state, command) ? [{ streetId, manIds, chance: Math.round((forecast(state, command.plan)?.chance ?? 0) * 100) }] : [];
  }).filter((o) => o.chance >= PHONE.calls.attackFrom).sort((a, b) => b.chance - a.chance)[0] ?? null;
}
/** Une voiture garée, assez loin pour valoir l'appel. Elle change d'une fois à l'autre. */
function prize(state: GameState): { id: string; model: VehicleId; pos: Vec2 } | null {
  const map = getMap(), near = bossOf(state)?.pos ?? rectCenter(map.hideout.entrance);
  const list = map.objects.filter((o) => (VEHICLE_IDS as readonly string[]).includes(o.asset) && distance(rectCenter(o.rect), near) > I.sceneDistance[0]);
  const o = list[Math.floor(state.time.now / 600) % Math.max(1, list.length)];
  return o ? { id: o.id, model: o.asset as VehicleId, pos: rectCenter(o.rect) } : null;
}
/** Une maison ou un appartement vraiment vide à cette heure ; la nuit, tout le monde dort chez soi, alors une boutique fermée. Ni chez le joueur, ni une chambre d'hôtel. */
function emptyHome(state: GameState): HomeDef | null {
  // Les maisons des quartiers neufs après tout ce qui existait avant elles : le même appel donne la même adresse.
  const map = getMap(), all = streetHomesOf(map), kind = (k: HomeDef['kind'], house = false) => all.filter((h) => h.kind === k && isHouse(h) === house), flats = flatsOf(map).filter((h) => !towerById(map, h.towerId)?.venue);
  return [...kind('logement'), ...flats, ...kind('logement', true), ...kind('commerce')].find((h) => homeState(state, h.id).scouted < 1 && !hasHomeKey(state, h.id) && presentAt(state, h.id).length === 0) ?? null;
}

/** Un ami en appartement : ses créanciers l'attendent en bas, devant l'immeuble. Trop près du joueur, `world` choisit ailleurs. */
function downstairs(state: GameState, { ref }: Contact): { pos: Vec2 } | null {
  const map = getMap(), id = ref.type === 'ami' ? PHONE_TEXTS.friends[ref.friendId].buildingId : null, door = homeById(map, id)?.floor === undefined ? null : frontOf(id!);
  return door && distance(door, bossOf(state)?.pos ?? rectCenter(map.hideout.entrance)) >= PHONE.rue.scene[0] ? { pos: door } : null;
}

const KINDS: Record<IncidentId, Kind> = {
  homme_encercle: {
    answers: ['jarrive', 'non'], time: I.helpTime,
    find: (state) => { const m = outside(state) ? someone(state, (x) => !x.injury) : null; return m && { ref: manRef(m) }; },
  },
  dette_ami: {
    answers: ['payer', 'jarrive', 'non'], time: I.helpTime,
    find: (state, about) => { const c = known(state, (x) => x.ref.type === 'ami' && (about === null || x.id === about) && x.relation >= R.coldUnder); return c && { ref: c.ref, priced: true, ...downstairs(state, c) }; },
    check: (state, i, answer) => (answer === 'payer' ? canPay(state, Number(i.memo.somme)) : null),
    accept: (ctx, i, answer) => (answer !== 'payer' ? null : pay(ctx, Number(i.memo.somme)) ? 'reussite' : 'echec'),
    end: (ctx, i, what) => {
      const c = contactById(ctx.state, i.contactId);
      if (what === 'reussite' || !c || c.gone) return;
      // Personne n'est venu : il se remet, loin du téléphone.
      if (i.memo.raison === 'mort' && unitById(ctx.state, Number(i.memo.victime))?.life === 'mort') { c.gone = 'mort'; return; }
      c.awayUntil = ctx.state.time.now + PHONE.friends.hurtAway / 2;
      // Laissé seul, il se cache de ses créanciers ; venu trop tard, il se remet de ses coups.
      c.memo[what === 'echec' ? 'blesse' : 'dette'] = c.awayUntil;
      note(ctx, c, 'dette');
    },
  },
  commercant_police: {
    answers: ['merci', 'non'], time: I.helpTime,
    find: (state) => { const c = outside(state) ? known(state, (x) => x.ref.type === 'commerce' && state.shops[x.ref.shopId].status === 'protege') : null; return c && { ref: c.ref }; },
  },
  rival_seul: {
    answers: ['jarrive', 'non'], time: I.lookTime,
    find: (state) => {
      const open = GANG_IDS.filter((g) => !state.phone.pacts.some((p) => p.gangId === g) && relation(state, g) < PHONE.pacts.partageAt);
      const gangId = open[Math.floor(state.time.now / 300) % Math.max(1, open.length)];
      // Mal vu, il en profite : le rendez-vous est un piège.
      return gangId ? { ref: { type: 'rival', gangId }, ...(relation(state, gangId) < R.coldUnder && { memo: { piege: 'gang' } }) } : null;
    },
    end: (ctx, i, what) => { const c = contactById(ctx.state, i.contactId); if (what === 'reussite' && c) learnNumber(ctx, c.ref); },
  },
  photo_joueur: {
    answers: ['payer', 'jarrive', 'non'], time: I.lookTime,
    find: (state) => { const c = seenCase(state); return c && { ref: { type: 'inconnu', key: `photo_${c.id}` }, memo: { caseId: c.id }, priced: true, params: { rue: streetName(c) } }; },
    check: (state, i, answer) => (answer === 'payer' ? canPay(state, Number(i.memo.somme)) : null),
    accept: (ctx, i, answer) => (answer !== 'payer' ? null : pay(ctx, Number(i.memo.somme)) ? 'reussite' : 'echec'),
    end: (ctx, i, what) => {
      const file = ctx.state.crime.cases.find((c) => c.id === i.memo.caseId);
      if (!file) return;
      file.memo.photoTel = true;
      // Quelqu'un l'a vraiment vu : la photo le montre, elle part à la police.
      if (what !== 'reussite') addClue(ctx, file.id, { kind: 'telephone', ref: `photo_recue:${file.id}`, label: "Une photo envoyée par un inconnu te montre sur les lieux." });
    },
  },
  faux_numero: {
    answers: ['ecouter', 'non'],
    find: (state) => { const h = emptyHome(state); return h && { ref: { type: 'inconnu', key: 'faux_numero' }, memo: { homeId: h.id }, params: { rue: h.floor === undefined || isHouse(h) ? streetName({ streetId: h.streetId, pos: h.doorOutside }) : addressOf(h.id), lieu: h.kind === 'commerce' ? 'la boutique' : h.floor === undefined || isHouse(h) ? 'la maison' : "l'appartement" } }; },
    accept: (ctx, i) => {
      const home = homeById(getMap(), String(i.memo.homeId)), site = home?.towerId ?? home?.id;
      // Le bâtiment a disparu de la carte entre l'appel et la réponse.
      if (!home || !site) return 'ignore';
      addMessage(ctx, i.contactId, 'lui', { text: textOf(ctx, i, 'adresse'), attachment: { type: 'lieu', target: home.floor === undefined ? { type: 'point', pos: { ...home.doorOutside } } : { type: 'batiment', buildingId: home.id, entranceId: null }, streetId: home.streetId } }, true);
      if (!ctx.state.nav.places.includes(site)) ctx.state.nav.places.push(site);
      return 'reussite';
    },
  },
  homme_avance: {
    written: true, answers: ['payer', 'non'],
    find: (state) => { const m = someone(state, (x) => x.loyalty < 90); return m && { ref: manRef(m), params: { somme: Math.max(10, Math.round(m.salary / 10) * 10) } }; },
    check: (state, i, answer) => (answer === 'payer' ? canPay(state, Number(i.memo.somme)) : null),
    accept: (ctx, i) => (payFrom(ctx, money(Number(i.memo.somme)), 'libre', 'salaires') ? 'reussite' : 'echec'),
  },
  ami_en_panne: {
    answers: ['jarrive', 'non'], time: I.lookTime,
    // Pas encore croisé, il appelle de la part de quelqu'un : on le rencontre là-bas, et c'est là qu'il laisse son numéro.
    find: (state) => {
      const c = known(state, (x) => x.ref.type === 'ami' && !state.phone.trips.some((t) => t.contactId === x.id));
      const id = isMeeting(state) ? undefined : FRIEND_IDS.filter((f) => { const x = contactById(state, `ami:${f}`); return !x?.hasNumber && !x?.gone && !state.phone.trips.some((t) => t.contactId === `ami:${f}`); })[0];
      return c ? { ref: c.ref } : id ? { ref: { type: 'ami', friendId: id }, memo: { inconnu: true } } : null;
    },
    end: (ctx, i, what) => { const c = contactById(ctx.state, i.contactId); if (what === 'reussite' && c) learnNumber(ctx, c.ref); },
  },
  receleur_cherche: {
    written: true, answers: ['rendezvous', 'livraison', 'non'], time: I.lookTime,
    find: (state) => {
      const c = known(state, (x) => x.kind === 'receleur' && !state.phone.deals.some((d) => d.contactId === x.id) && wanted(state, x).length > 0);
      return c && { ref: c.ref, params: { nombre: wanted(state, c).length } };
    },
    accept: (ctx, i, answer) => {
      const c = contactById(ctx.state, i.contactId)!, fenceId = fenceOf(c)!, goodIds = wanted(ctx.state, c);
      const deal = goodIds.length ? makeDeal(ctx, c.id, { terms: { type: 'vente', fenceId, goodIds, online: false }, way: answer === 'livraison' ? 'livraison' : 'rendezvous' }) : null;
      if (!deal) return 'echec';
      i.memo.dealId = deal.id;
      return null;
    },
    // `conclu` : posé par `deals.done`, car l'événement d'une commande n'arrive pas jusqu'ici.
    result: (ctx, i) => {
      if (i.memo.conclu === true) return 'reussite';
      return ctx.state.phone.deals.some((d) => d.id === i.memo.dealId) ? null : 'echec';
    },
  },
  tuyau_rue: {
    answers: ['envoyer', 'non'],
    find: (state) => {
      const o = opening(state), m = o && (known(state, (c) => c.kind === 'informateur')?.ref ?? manRef(manById(state, o.manIds[0])!));
      return m && { ref: m, memo: { equipe: o!.manIds.join(',') }, streetId: o!.streetId, params: { rue: streetName(o!.streetId), chance: o!.chance } };
    },
    command: (state, i) => teamFor(state, i.streetId!, String(i.memo.equipe).split(',').map(Number)),
    accept: (ctx, i) => {
      if (applyRemoteCommand(ctx, teamFor(ctx.state, i.streetId!, String(i.memo.equipe).split(',').map(Number)))) return 'echec';
      i.memo.equipeId = ctx.state.remote.missions.at(-1)!.id;
      return null;
    },
    // Partis, on attend de savoir ce que ça donne.
    result: (ctx, i) => {
      const { missions, history } = ctx.state.remote;
      if (missions.some((m) => m.id === i.memo.equipeId)) return null;
      const past = history.findLast((h) => h.kind === 'attaquer' && h.target.type === 'rue' && h.target.streetId === i.streetId && h.endedAt >= i.startedAt);
      i.memo.raison = past?.outcome === 'rappel' ? 'rappel' : 'equipe';
      return past?.outcome === 'reussite' ? 'reussite' : 'echec';
    },
  },
  voiture_convoitee: {
    answers: ['jy_vais', 'non'], time: I.lookTime,
    find: (state) => {
      const v = prize(state), c = v && (known(state, (x) => x.kind === 'mecanicien' || x.kind === 'receleur')?.ref ?? (someone(state, () => true) && manRef(someone(state, () => true)!)));
      return v && c ? { ref: c, memo: { voiture: v.id }, pos: v.pos, params: { voiture: VEHICLES[v.model].name, rue: inSentence(placeAt(getMap(), v.pos)) } } : null;
    },
    accept: (ctx, i) => { aim(ctx, { type: 'point', pos: { ...i.pos! } }); return null; },
    result: (ctx, i) => {
      const boss = bossOf(ctx.state);
      // Montée, elle quitte la place où on l'a vue.
      return boss && ctx.events.some((e) => e.type === 'vehicle_boarded' && e.unitId === boss.id && e.stolen && distance(e.pos, i.pos!) < I.reach) ? 'reussite' : null;
    },
  },
  avocat_perquisition: {
    answers: ['prevenir', 'non'],
    find: (state) => {
      const c = known(state, (x) => x.kind === 'avocat'), file = c && state.crime.cases.find((f) => f.warrant && !f.warrant.done && f.warrant.at > state.time.now && f.memo.avocatTel !== true);
      return file ? { ref: c!.ref, memo: { caseId: file.id }, params: { temps: spanOf(file.warrant!.at - state.time.now), rue: streetName(file), lieu: searchPlace(getMap(), file) } } : null;
    },
    // Il connaît maintenant l'affaire et l'heure : elles entrent dans l'agenda.
    accept: (ctx, i) => { const f = ctx.state.crime.cases.find((c) => c.id === i.memo.caseId); if (f) { f.known = true; ctx.state.phone.memo[`mandat:${f.id}`] = true; } return 'reussite'; },
    end: (ctx, i) => { const f = ctx.state.crime.cases.find((c) => c.id === i.memo.caseId); if (f) f.memo.avocatTel = true; },
  },
  menace_anonyme: {
    answers: [...VENGEANCE_ANSWERS, 'non'],
    find: (state) => { const v = threat(state); return v && { ref: { type: 'inconnu', key: `menace_${v.id}` }, memo: { vengeanceId: v.id }, params: { nom: v.name, prix: ASKED.payer.cost, garde: ASKED.proteger.cost, depart: ASKED.eloigner.cost } }; },
    command: (_state, i, answer) => ({ type: 'answer_vengeance', vengeanceId: Number(i.memo.vengeanceId), answer: answer as (typeof VENGEANCE_ANSWERS)[number] }),
    accept: (ctx, i, answer) => {
      const vengeanceId = Number(i.memo.vengeanceId), why = applyContractCommand(ctx, { type: 'answer_vengeance', vengeanceId, answer: answer as (typeof VENGEANCE_ANSWERS)[number] });
      return !why && typeof ctx.state.contracts.vengeances.find((v) => v.id === vengeanceId)?.memo.reglee === 'string' ? 'reussite' : 'echec';
    },
  },
  temoin_hesitant: {
    answers: ['payer', 'intimider', 'non'],
    find: (state) => { const w = wary(state); return w && { ref: { type: 'habitant', personId: w.personId }, memo: { caseId: w.file.id, clueId: w.clueId }, params: { rue: streetName(w.file), prix: CRIME.actions.payer.cost } }; },
    command: (state, i, answer) => caseAction(state, i, answer as 'payer' | 'intimider'),
    accept: (ctx, i, answer) => {
      if (applyCrimeCommand(ctx, caseAction(ctx.state, i, answer as 'payer' | 'intimider'))) return 'echec';
      const done = ctx.events.findLast((e) => e.type === 'case_action_done');
      return done?.type === 'case_action_done' && done.success ? 'reussite' : 'echec';
    },
    // Il parle. S'il sait vraiment qui c'était, `crime` relie son témoignage au joueur.
    end: (ctx, i, what) => {
      const clue = what === 'refuse' || what === 'ignore' ? ctx.state.crime.cases.find((c) => c.id === i.memo.caseId)?.clues.find((k) => k.id === i.memo.clueId) : null;
      if (clue) addClue(ctx, Number(i.memo.caseId), { kind: 'temoin', ref: clue.ref, label: clue.label });
    },
  },
  proche_victime: {
    answers: ['mentir', 'message', 'non'],
    find: (state) => {
      const v = state.phone.victims.find((x) => x.nextRingAt <= state.time.now && x.callerId !== null);
      return v ? { ref: { type: 'inconnu', key: `proche_${v.id}` }, memo: { victimId: v.id } } : null;
    },
    accept: (ctx, i, answer) => { answerVictim(ctx, Number(i.memo.victimId), answer === 'mentir' ? 'mentir' : 'message'); return 'reussite'; },
    end: (ctx, i, what) => { if (what === 'refuse' || what === 'ignore') answerVictim(ctx, Number(i.memo.victimId), 'ignorer'); },
  },
};
const relation = (state: GameState, gangId: string): number => { const c = contactById(state, `rival:${gangId}`); return c ? relationOf(state, c) : R.coldUnder; };
const fenceOf = (c: Contact) => { const { ref } = c; return ref.type === 'service' ? getMap().services.find((s) => s.id === ref.serviceId)?.fenceId ?? null : null; };
const wanted = (state: GameState, c: Contact): number[] => { const f = fenceOf(c); return f ? sellableGoods(state).filter((g) => fencePrice(state, f, g) > 0).map((g) => g.id) : []; };
function aim(ctx: SimContext, target: NavTarget): void { ctx.state.nav.target = target; }

// ---------------------------------------------------------------------------
// Déroulé
// ---------------------------------------------------------------------------

/** Ceux qui peuvent arriver maintenant : contact joignable, état du jeu qui s'y prête, pas vécu depuis `repeatAfter`. Pure. */
export function possibleIncidents(state: GameState): IncidentId[] {
  const { incidentsSeen } = state.phone, { now } = state.time;
  return INCIDENT_IDS.filter((id) => now - (incidentsSeen[id] ?? -Infinity) >= (id === 'proche_victime' ? 0 : I.repeatAfter) && KINDS[id].find(state, null) !== null);
}
const byId = (state: GameState, id: number | null): Incident | null => state.phone.incidents.find((i) => i.id === id) ?? null;
const paramsOf = (i: Incident): Params => Object.fromEntries(Object.entries(i.memo).filter(([k]) => k.startsWith('p_')).map(([k, v]) => [k.slice(2), v as string | number]));
/** Rue, délai, somme : ce que ses phrases peuvent dire. */
export const incidentParams = (_ctx: SimContext, i: Incident): Params =>
  ({ ...((i.streetId || i.pos) && { rue: streetName(i) }), temps: spanOf(KINDS[i.kind].time ?? I.helpTime), ...paramsOf(i) });
const textOf = (ctx: SimContext, i: Incident, what: string): TextRef => talk(ctx, contactById(ctx.state, i.contactId)!, `evenement/${i.kind}/${what}`, incidentParams(ctx, i));
const tellIt = (ctx: SimContext, i: Incident, what: 'annonce' | 'accepte' | End): void => ctx.emit({ type: 'phone_incident', incidentId: i.id, kind: i.kind, what });
/** Où ça se passe, à joindre au message : un clic y mène. */
const placeOf = (i: Incident): Message['attachment'] => (i.pos ? { type: 'lieu', target: { type: 'point', pos: { ...i.pos } }, streetId: i.streetId } : null);

/** `startIncident` trouverait-il qui et où ? L'événement d'essai est jeté. Pas pour `homme_encercle`, dont la scène s'installe dès l'annonce. Pure. */
export function canStart(state: GameState, kind: Exclude<IncidentId, 'homme_encercle'>, about: string): boolean {
  const plan = KINDS[kind].find(state, about);
  return plan !== null && openIncident({ state } as SimContext, {
    id: 0, kind, contactId: contactIdOf(plan.ref), stage: 'annonce', startedAt: 0, until: 0, pos: plan.pos ?? null, streetId: plan.streetId ?? null, unitIds: [], memo: { ...plan.memo },
  });
}
/** Il arrive quelque chose. Faux : ce n'est pas possible maintenant, rien n'a changé. */
export function startIncident(ctx: SimContext, kind: IncidentId, about: string | null = null): boolean {
  const { state } = ctx, { phone } = state, { now } = state.time, K = KINDS[kind], plan = K.find(state, about);
  if (!plan) return false;
  const contact = addContact(state, plan.ref, false, null);
  if (!contact) return false;
  const params: Params = { ...plan.params, ...(plan.priced && { somme: Math.round(ctx.rng.range(I.money[0], I.money[1]) / 10) * 10 }) };
  const i: Incident = {
    id: newId(state), kind, contactId: contact.id, stage: 'annonce', startedAt: now, until: now + I.answerTime, pos: plan.pos ? { ...plan.pos } : null, streetId: plan.streetId ?? null, unitIds: [],
    memo: { ...plan.memo, ...Object.fromEntries(Object.entries(params).map(([k, v]) => [`p_${k}`, v])), ...(params.somme !== undefined && { somme: params.somme }) },
  };
  phone.incidents.push(i);
  if (!openIncident(ctx, i)) { phone.incidents = phone.incidents.filter((x) => x !== i); return false; }
  if (K.written) write(ctx, i, 'appel');
  else if (!receiveCall(ctx, contact.id, i.id)) { closeIncident(ctx, i); phone.incidents = phone.incidents.filter((x) => x !== i); return false; }
  phone.incidentsSeen[kind] = now;
  // L'attente court depuis l'annonce. Le proche d'une victime, lui, rappelle à son rythme.
  if (kind !== 'proche_victime') phone.nextIncidentAt = now + ctx.rng.range(I.interval[0], I.interval[1]);
  tellIt(ctx, i, 'annonce');
  return true;
}
/** Il l'écrit : même histoire, mêmes réponses, un peu plus de temps. */
function write(ctx: SimContext, i: Incident, what: 'appel' | 'manque'): void {
  const until = ctx.state.time.now + PHONE.messages.replyTime;
  i.until = until;
  addMessage(ctx, i.contactId, 'lui', { text: textOf(ctx, i, what), attachment: placeOf(i), replies: incidentChoices(ctx.state, i), repliesUntil: until, incidentId: i.id });
}
/** Réponses possibles tout de suite. Un refus trop cher ou impossible ne se montre pas ; dire non, toujours. Pure. */
export function incidentChoices(state: GameState, i: Incident): CallChoice[] {
  const ok = KINDS[i.kind].answers.filter((a) => a === 'non' || checkIncident(state, i.id, a) === null);
  return [...ok.filter((a) => a !== 'non').slice(0, 4), 'non'].map((a) => ({
    id: a, label: { key: `choix/ev/${i.kind}/${a}`, variant: 0, params: paramsOf(i) }, effect: { type: 'evenement', incidentId: i.id, answer: a },
  }));
}
export function checkIncident(state: GameState, incidentId: number, answer: string): RejectReason | null {
  const i = byId(state, incidentId), K = i && KINDS[i.kind];
  if (!i || i.stage !== 'annonce' || !K!.answers.includes(answer)) return 'introuvable';
  if (answer === 'non') return null;
  const command = K!.command?.(state, i, answer);
  if (command?.type === 'case_action') return settled(state, i) ? 'trop_tard' : checkCrimeCommand(state, command);
  if (command?.type === 'answer_vengeance') return checkContractCommand(state, command);
  if (command?.type === 'send_team') return checkRemoteCommand(state, command);
  return K!.check?.(state, i, answer) ?? null;
}
/** Le joueur a répondu. Rend la réplique qui suit, null si l'événement n'existe plus. */
export function answerIncident(ctx: SimContext, incidentId: number, answer: string): TextRef | null {
  const i = byId(ctx.state, incidentId), { now } = ctx.state.time;
  if (!i || i.stage !== 'annonce') return null;
  if (answer === 'non') { const text = textOf(ctx, i, 'refuse'); conclude(ctx, i, 'refuse', false); return text; }
  const K = KINDS[i.kind], contact = contactById(ctx.state, i.contactId);
  i.stage = 'accepte';
  i.until = now + (K.time ?? I.helpTime);
  tellIt(ctx, i, 'accepte');
  if (contact) contact.lastAt = now;
  // Ce qu'il répond suit ce qui s'est passé : raté et dit tout de suite, il n'a pas à l'écrire aussi.
  const done = K.accept?.(ctx, i, answer) ?? null, told = done === 'echec' && hasLine(`evenement/${i.kind}/${answer}_echec`), text = textOf(ctx, i, told ? `${answer}_echec` : answer);
  if (done) conclude(ctx, i, done, done === 'echec' && !told);
  else if (hasScene(i.kind) && i.pos && i.kind !== 'commercant_police') aim(ctx, { type: 'point', pos: { ...i.pos } });
  return text;
}
/** Il a raccroché sans répondre, ou refusé l'appel : c'est non. Raté : il l'écrit, on peut encore répondre. */
export function callEnded(ctx: SimContext, incidentId: number | null, outcome: 'fini' | 'refuse' | 'manque'): void {
  const i = byId(ctx.state, incidentId);
  if (!i || i.stage !== 'annonce') return;
  if (outcome !== 'manque') return conclude(ctx, i, 'refuse', true);
  if (i.kind === 'proche_victime') return conclude(ctx, i, 'ignore', false);
  write(ctx, i, 'manque');
}
/** La fin, quelle qu'elle soit. `say` : il l'écrit aussi. */
function conclude(ctx: SimContext, i: Incident, what: End, say = true): void {
  const { state } = ctx, contact = contactById(state, i.contactId);
  // Prévenu ou non, la police attend devant la boutique : la scène continue sans lui.
  if (i.kind === 'commercant_police' && (what === 'refuse' || what === 'ignore') && i.stage === 'annonce') {
    i.stage = 'accepte';
    i.until = state.time.now + (KINDS[i.kind].time ?? I.helpTime);
    i.memo.seul = true;
    changeRelation(ctx, contact, R.refused);
    tellIt(ctx, i, what);
    return;
  }
  // Raté : `world` dit pourquoi, la réplique suit.
  const why = `${what}_${i.memo.raison}`, told = what === 'echec' && hasLine(`evenement/${i.kind}/${why}`) ? why : what;
  KINDS[i.kind].end?.(ctx, i, what);
  closeIncident(ctx, i);
  state.phone.incidents = state.phone.incidents.filter((x) => x !== i);
  for (const m of state.phone.messages[i.contactId] ?? []) if (m.incidentId === i.id) { m.replies = []; m.repliesUntil = null; }
  if (i.memo.seul === true && what === 'reussite') return;
  tellIt(ctx, i, what);
  if (contact) {
    // Une équipe battue n'est la faute ni de l'un ni de l'autre.
    changeRelation(ctx, contact, what === 'reussite' ? R.helped : what === 'echec' ? (i.memo.equipeId === undefined ? R.ignored : 0) : what === 'refuse' ? R.refused : R.ignored);
    // Sa fiche dit ce qui s'est passé, pas seulement « Tu as aidé ».
    note(ctx, contact, [`evenement_${why}/${i.kind}`, `evenement_${what}/${i.kind}`].find((k) => hasLine(`note/${k}`)) ?? `evenement_${what}`, incidentParams(ctx, i));
    if (contact.ref.type === 'ami' && contact.hasNumber) befriend(ctx, contact.ref.friendId);
  }
  // Un mort n'écrit pas, et le proche d'une victime n'a rien à dire au joueur.
  const gone = contact?.ref.type === 'homme' && ['mort', 'a_terre'].includes(whereIs(state, contact.ref.manId));
  if (say && contact && !contact.gone && !gone && i.kind !== 'proche_victime') addMessage(ctx, contact.id, 'lui', { text: textOf(ctx, i, told) }, true);
}

/** Un pas : prochain événement, réponses trop tardives, scènes qui finissent. */
export function stepIncidents(ctx: SimContext): void {
  const { state } = ctx, { phone } = state, { now, tick } = state.time;
  for (const i of [...phone.incidents]) {
    const over = i.stage === 'annonce' && phone.call?.incidentId !== i.id ? settled(state, i) : null;
    if (over) { conclude(ctx, i, over, over === 'echec'); continue; }
    if (i.stage === 'annonce') { if (now >= i.until && phone.call?.incidentId !== i.id) conclude(ctx, i, 'ignore'); continue; }
    const scene = hasScene(i.kind) ? incidentResult(state, i) : 'en_cours', done = scene !== 'en_cours' ? scene : KINDS[i.kind].result?.(ctx, i) ?? null;
    if (done) conclude(ctx, i, done);
    else if (now >= i.until + 1 && i.memo.dealId === undefined && i.memo.equipeId === undefined) conclude(ctx, i, i.kind === 'commercant_police' ? 'reussite' : 'echec');
  }
  if (tick % 20 || !inPlay(state) || phone.call || phone.incidents.length || inDanger(state) || !isPhoneLive(state) || networkOf(state) === 0) return;
  if (phone.victims.some((v) => v.nextRingAt <= now) && startIncident(ctx, 'proche_victime')) return;
  // Un témoin qui hésite parlera d'ici quelques minutes : il n'attend pas le tour des autres.
  if (now - (phone.incidentsSeen.temoin_hesitant ?? -Infinity) >= I.repeatAfter && startIncident(ctx, 'temoin_hesitant')) return;
  if (now < phone.nextIncidentAt) return;
  const boss = bossOf(state), list = possibleIncidents(state).filter((k) => k !== 'proche_victime');
  phone.nextIncidentAt = now + I.retry;
  if (state.phase === 'mission' && (!boss || !isActive(boss))) return;
  // Jamais vu d'abord. Rien de neuf : le plus ancien peut revenir, plutôt qu'une demi-heure de silence.
  const fresh = list.filter((k) => phone.incidentsSeen[k] === undefined), late = now - Math.max(0, ...Object.values(phone.incidentsSeen)) > I.interval[1];
  const pool = fresh.length ? fresh : list.length ? list : late ? INCIDENT_IDS.filter((k) => k !== 'proche_victime' && KINDS[k].find(state, null)).sort((a, b) => (phone.incidentsSeen[a] ?? 0) - (phone.incidentsSeen[b] ?? 0)).slice(0, 1) : [];
  if (pool.length) startIncident(ctx, ctx.rng.pick(pool));
}
/** La sortie finit. `world` replie les scènes ; ce qui demandait d'être en ville est perdu, le reste attend la prochaine sortie. */
export function leaveIncidents(ctx: SimContext): void {
  for (const i of [...ctx.state.phone.incidents]) if (i.kind === 'homme_encercle' || (i.kind === 'voiture_convoitee' && i.stage === 'accepte')) conclude(ctx, i, i.stage === 'accepte' ? 'echec' : 'ignore');
}
