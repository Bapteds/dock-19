/**
 * Ceux qui ne sont pas du clan, au téléphone : ce qu'ils proposent, et ce qu'ils répondent. Même règle que pour un homme, chaque choix a
 * un effet réel. Les hommes : `calls.ts`.
 */
import { ESTATE, FINANCE, NAV, PHONE, PHONE_TEXTS, VEHICLES } from '../../data';
import { checkContractCommand } from '../contracts';
import { knownCases, searchPlace } from '../crime';
import { carePrice, fencePrice, sellableGoods } from '../economy';
import { checkNavCommand, isFullyKnown } from '../nav';
import { rumorLines } from '../npc';
import { checkTenancyCommand } from '../property';
import { manById, streetAt, inSentence, placeAt } from '../query';
import { DISTRICT_IDS, PLAYER_ID } from '../types';
import type { CallChoice, ChoiceOffer, Contact, DealRequest, DealWay, FavorId, FenceId, GameState, PhoneEffect, SimContext, StreetId, SystemCommand, TextRef } from '../types';
import { contactById, relationOf, serviceOf } from './contacts';
import { checkRequest, makeDeal, quoteOf } from './deals';
import { answerStory, askFavor, askVisit, checkFavor, checkVisit, favorKey } from './friends';
import { carOf, tooFar } from './guests';
import { answerIncident, checkIncident } from './incidents';
import { askPact, checkPact, checkThreat, threaten } from './pacts';
import { checkClientMeeting, meetClient } from './meetings';
import { firstName, hasLine, inDanger, note, spanOf, streetName, talk, quarterName } from './people';
import { startTrip, checkTrip, isComingTrip, tripOf } from './trips';
import { getMap } from '../world';

type Params = TextRef['params'];
export function offer(id: string, effect: PhoneEffect, reason: ChoiceOffer['reason'], params: Params = {}, label = id): ChoiceOffer {
  return { id, label: { key: `choix/${label}`, variant: 0, params }, effect, reason };
}
/** Le refus du système concerné, avant de proposer. `sim` recontrôle tout. */
function reasonOf(state: GameState, c: SystemCommand): ChoiceOffer['reason'] {
  switch (c.type) {
    case 'accept_contract': case 'refuse_contract': return checkContractCommand(state, c);
    case 'tenant_service': return checkTenancyCommand(state, c);
    case 'buy_intel': return checkNavCommand(state, c);
    default: return 'introuvable';
  }
}
const ask = (id: string): ChoiceOffer => offer(id, { type: 'suite', key: id }, null);
const market = (state: GameState, contact: Contact, id: string, request: DealRequest, params: Params = {}, label = id): ChoiceOffer =>
  offer(id, { type: 'marche', request }, checkRequest(state, contact.id, request), { ...params, somme: Math.abs(Math.round(quoteOf(state, request.terms))) }, label);
const command = (state: GameState, id: string, what: SystemCommand, params: Params = {}, label = id): ChoiceOffer => offer(id, { type: 'commande', command: what }, reasonOf(state, what), params, label);

/** Ce que ce contact propose maintenant, dans l'ordre d'intérêt, refus compris. Pure. */
export function othersOffers(state: GameState, contact: Contact): ChoiceOffer[] {
  const { ref } = contact;
  switch (ref.type) {
    case 'ami': return friendOffers(state, contact);
    case 'service': return serviceOffers(state, contact);
    // Son refus vient au moment de l'appeler : le standard le dit lui-même (`calls.hearRefusal`).
    case 'metier': return ref.tradeId === 'taxi' ? [offer('taxi', { type: 'commande', command: { type: 'call_taxi' } }, null)] : ref.tradeId === 'medecin' ? doctor(state, contact) : ref.tradeId === 'mecanicien' ? mechanic(state, contact) : informer(state);
    case 'client': {
      const offered = state.contracts.list.find((c) => c.clientId === ref.clientId && c.status === 'propose'), running = state.contracts.list.find((c) => c.clientId === ref.clientId && c.status === 'accepte'), meeting = checkClientMeeting(state, contact);
      return [
        ...(offered ? [command(state, 'accepter', { type: 'accept_contract', contractId: offered.id }, { titre: offered.title }), command(state, 'refuser', { type: 'refuse_contract', contractId: offered.id })] : []),
        // Il n'a plus rien à en dire de vive voix : il n'en parle pas.
        ...(running ? [ask('contrat'), ...(['introuvable', 'inutile'].includes(meeting ?? '') ? [] : [offer('rendezvous_client', { type: 'suite', key: 'rendezvous_client' }, meeting)])] : []), ask('travail'),
      ];
    }
    case 'commerce': return [ask('caisse'), ask('rumeur')];
    case 'locataire': return [
      command(state, 'delai', { type: 'tenant_service', propertyId: ref.propertyId, service: 'delai' }),
      command(state, 'reparation', { type: 'tenant_service', propertyId: ref.propertyId, service: 'reparation' }),
      command(state, 'cadeau_loyer', { type: 'tenant_service', propertyId: ref.propertyId, service: 'cadeau' }), ask('loyer'),
    ];
    case 'habitant': return [ask('rumeur'), ask('nouvelles')];
    case 'rival': {
      const streetId = sharedStreet(state, ref.gangId);
      return [
        offer('treve', { type: 'pacte', kind: 'treve', streetId: null }, checkPact(state, contact, 'treve')),
        // Rien à partager : il n'en parle pas.
        ...(streetId ? [offer('partage', { type: 'pacte', kind: 'partage', streetId }, checkPact(state, contact, 'partage'), { rue: streetName(streetId) })] : []),
        { ...ask('menace_rival'), reason: checkThreat(state, contact) },
      ];
    }
    default: return [];
  }
}
/** Une rue du joueur que ce gang tenait : c'est elle qu'on partage. */
function sharedStreet(state: GameState, gangId: string): StreetId | null {
  const mine = Object.entries(state.streets).filter(([, s]) => s.owner === 'joueur' && s.gang === gangId);
  return ((mine.find(([, s]) => s.attack) ?? mine[0])?.[0] ?? null) as StreetId | null;
}
const favor = (state: GameState, contact: Contact, id: FavorId): ChoiceOffer => offer(favorKey(contact, id), { type: 'faveur', favor: id }, checkFavor(state, contact.id, id), {}, favorKey(contact, id));
function friendOffers(state: GameState, contact: Contact): ChoiceOffer[] {
  const run = tripOf(state, contact.id), venue = (id: string, purpose: 'rejoindre' | 'chercher' | 'couvrir' | 'rentrer', mode: 'pied' | 'voiture' = 'pied') =>
    offer(id, { type: 'venue', request: { purpose, mode, vehicleId: null } }, checkTrip(state, contact.id, { purpose, mode, vehicleId: null }));
  if (run) return isComingTrip(run) ? [...(run.stage === 'route' ? [ask('ou')] : []), venue('laisse', 'rentrer'), ask('nouvelles')] : [ask('nouvelles')];
  const car = carOf(contact) !== null, out = state.phase === 'mission', cover = venue('couvre', 'couvrir', car ? 'voiture' : 'pied'), hot = inDanger(state), service = favor(state, contact, 'service');
  // Le chauffeur : son service vaut mieux que « viens me chercher », qui ne revient que s'il doit attendre.
  const lift = car && !(service.id === 'service_chauffeur' && service.reason === null) ? [venue('viens', 'chercher', 'voiture')] : [];
  // Sans appartement où recevoir, on n'en parle pas.
  const visit = checkVisit(state, contact), home = visit === 'introuvable' ? [] : [offer('chez_toi', { type: 'suite', key: 'chez_toi' }, visit)];
  return [
    ...(out && hot ? [cover] : []), favor(state, contact, 'cadeau'), ...(service.id === 'service_chauffeur' ? [service] : []),
    ...(out ? [...lift, venue('rejoins', 'rejoindre', car ? 'voiture' : 'pied'), ...(hot ? [] : [cover])] : []),
    ...(service.id === 'service_chauffeur' ? [] : [service]), favor(state, contact, 'mission'), favor(state, contact, 'bar'), ...home, ...(car && out ? [favor(state, contact, 'voiture')] : []), ask('nouvelles'),
  ];
}
/** Celui qui aime toujours la même chose (`loves`) ne dit pas « en ce moment ». Sans la phrase dans les textes, celle de tous. */
const tasteKey = (where: 'choix' | 'dit', id: FenceId): string => (FINANCE.fences[id].loves && hasLine(`${where}/gouts_fixe`) ? 'gouts_fixe' : 'gouts');
function serviceOffers(state: GameState, contact: Contact): ChoiceOffer[] {
  const service = serviceOf(contact);
  switch (service?.kind) {
    case 'receleur': {
      const fenceId = service.fenceId!, goodIds = sellableGoods(state).filter((g) => fencePrice(state, fenceId, g) > 0).map((g) => g.id);
      const terms = { type: 'vente', fenceId, goodIds, online: false } as const, params = { nombre: goodIds.length };
      return [
        ...(goodIds.length ? [market(state, contact, 'vendre', { terms, way: 'rendezvous' }, params, goodIds.length > 1 ? 'vendre' : 'vendre_un'), market(state, contact, 'faire_venir', { terms, way: 'livraison' }, params)] : []),
        offer('gouts', { type: 'suite', key: 'gouts' }, null, {}, tasteKey('choix', fenceId)),
      ];
    }
    case 'boutique': return [ask('catalogue')];
    case 'concessionnaire': return state.estate.forSale.map((o, i) => {
      const terms = { type: 'voiture', model: o.model, tint: o.tint, price: o.price, place: freePlace(state) } as const;
      return market(state, contact, `auto_${i}`, { terms, way: 'atelier' }, { voiture: VEHICLES[o.model].name }, 'auto');
    }).concat(ask('annonces'));
    case 'avocat': return [
      market(state, contact, 'engager', { terms: { type: 'avocat' }, way: 'atelier' }), ask('affaire'), ask('conseil'),
    ];
    case 'hopital': return [ask('blesses')];
    default: return [];
  }
}
export function freePlace(state: GameState): string {
  const garage = Object.entries(state.estate.list).find(([, p]) => p.use === 'garage');
  return state.garage.filter((v) => v.place === 'planque').length < 2 || !garage ? 'planque' : garage[0];
}
function doctor(state: GameState, contact: Contact): ChoiceOffer[] {
  const care = [PLAYER_ID, ...state.men.map((m) => m.id)].map((manId) => ({ manId, nom: firstName(manById(state, manId)?.name ?? '') }))
    // Seulement ceux qu'il peut soigner, et lui-même : son refus dit pourquoi.
    .filter(({ manId }) => manId === PLAYER_ID ? state.phase === 'mission' : checkRequest(state, contact.id, { terms: { type: 'soin', manId }, way: 'livraison' }) !== 'inutile');
  const out = state.phase === 'mission';
  return [
    ...care.map(({ manId, nom }) => market(state, contact, `soin_${manId}`, { terms: { type: 'soin', manId }, way: 'livraison' }, { nom }, manId === PLAYER_ID ? 'soin_moi' : 'soin')),
    // Se déplacer jusqu'à lui va plus vite que l'attendre.
    ...(out && care.length ? [market(state, contact, 'soin_rejoindre', { terms: { type: 'soin', manId: care[0].manId }, way: 'rendezvous' }, { nom: care[0].nom }, care[0].manId === PLAYER_ID ? 'soin_rejoindre_moi' : 'soin_rejoindre')] : []),
    ask('medecin'), ask('blesses'),
  ];
}
const hotCar = (state: GameState) => state.garage.find((v) => v.origin === 'volee' && !v.disguised);
function mechanic(state: GameState, contact: Contact): ChoiceOffer[] {
  const way: DealWay = 'atelier', worst = [...state.garage].sort((a, b) => a.hp / VEHICLES[a.model].hp - b.hp / VEHICLES[b.model].hp)[0], hot = hotCar(state);
  return [
    ...(worst && worst.hp < VEHICLES[worst.model].hp ? [market(state, contact, 'reparer', { terms: { type: 'reparer', vehicleId: worst.id }, way }, { voiture: VEHICLES[worst.model].name })] : []),
    ...(hot ? [market(state, contact, 'maquiller', { terms: { type: 'maquiller', vehicleId: hot.id }, way }, { voiture: VEHICLES[hot.model].name }), // Il demande d'abord la couleur : `paintOffers`.
      { ...market(state, contact, 'repeindre', { terms: { type: 'repeindre', vehicleId: hot.id, tint: (hot.tint + 1) % ESTATE.cars.tints }, way }, { voiture: VEHICLES[hot.model].name }), effect: { type: 'suite', key: 'couleur' } as const }] : []),
    ask('voitures'),
  ];
}
/** « Quelle couleur ? » Toutes sauf la sienne. Pure. */
export function paintOffers(state: GameState, contact: Contact): ChoiceOffer[] {
  const hot = hotCar(state);
  return [
    ...(hot ? Array.from({ length: ESTATE.cars.tints }, (_, tint) => market(state, contact, `teinte_${tint}`, { terms: { type: 'repeindre', vehicleId: hot.id, tint }, way: 'atelier' }, {}, `teinte/${tint}`)) : []),
    offer('merci', { type: 'rien' }, null),
  ];
}
function informer(state: GameState): ChoiceOffer[] {
  const unknown = DISTRICT_IDS.filter((id) => !isFullyKnown(state, id));
  return [...unknown.map((districtId, i) => { const what = { type: 'buy_intel', districtId } as const; return offer(`lieux_${i}`, { type: 'commande', command: what }, checkNavCommand(state, what), { quartier: quarterName(districtId), somme: NAV.intelCost }, 'lieux'); }), ask('patrouilles'), ask('rues'), ask('rumeur')];
}

/** Un choix d'un contact qui n'est pas du clan, ou un choix que tous peuvent faire. */
export function react(ctx: SimContext, contact: Contact, { id, label, effect }: CallChoice): { text: TextRef; more: boolean } {
  const { state } = ctx, line = (key: string, params: Params = {}) => talk(ctx, contact, key, params);
  contact.lastAt = state.time.now;
  switch (effect.type) {
    case 'suite': return { text: tellHim(ctx, contact, effect.key), more: true };
    case 'venue': {
      const far = effect.request.purpose === 'rentrer' ? null : tooFar(ctx, contact);
      if (far) return { text: far, more: false };
      const trip = startTrip(ctx, contact.id, effect.request);
      if (!trip) return { text: line('reponse/impossible'), more: false };
      const key = effect.request.mode === 'voiture' && trip.mode === 'pied' && trip.purpose !== 'rentrer' ? 'a_pied' : id;
      return { text: line(`reponse/${key}`, { temps: spanOf(trip.arrivesAt - state.time.now) }), more: false };
    }
    case 'marche': {
      const { terms, way } = effect.request, deal = makeDeal(ctx, contact.id, effect.request);
      if (!deal && terms.type !== 'amener') return { text: line('reponse/impossible'), more: false };
      return { text: line(terms.type === 'amener' ? 'reponse/amener' : way === 'atelier' ? `marche/accord/${terms.type}` : `marche/accord/${way}`, { temps: deal ? spanOf(deal.at - state.time.now) : '' }), more: false };
    }
    case 'faveur': return { text: askFavor(ctx, contact.id, effect.favor), more: false };
    case 'pacte': return { text: askPact(ctx, contact, effect.kind, effect.streetId), more: false };
    case 'evenement': return { text: answerIncident(ctx, effect.incidentId, effect.answer) ?? line('reponse/merci'), more: false };
    case 'commande':
      if (effect.command.type === 'buy_intel') note(ctx, contact, 'lieux');
      return { text: line(`reponse/${label.key.slice('choix/'.length)}`), more: false };
    default: return { text: answerStory(ctx, contact, id) ?? line(`reponse/${id}`), more: false };
  }
}
/** Refus d'un choix, avant de le jouer. Une commande liée est contrôlée par `sim`. Pure. */
export function checkEffect(state: GameState, contactId: string, effect: PhoneEffect): ChoiceOffer['reason'] {
  const contact = contactById(state, contactId);
  if (!contact) return 'introuvable';
  switch (effect.type) {
    case 'venue': return checkTrip(state, contactId, effect.request);
    case 'marche': return checkRequest(state, contactId, effect.request);
    case 'faveur': return checkFavor(state, contactId, effect.favor);
    case 'pacte': return checkPact(state, contact, effect.kind);
    case 'evenement': return checkIncident(state, effect.incidentId, effect.answer);
    default: return null;
  }
}

/** Ce qu'il raconte : toujours vrai, lu dans la partie. */
function tellHim(ctx: SimContext, contact: Contact, key: string): TextRef {
  const { state } = ctx, { ref } = contact, { now } = state.time, line = (k: string, params: Params = {}) => talk(ctx, contact, `dit/${k}`, params);
  switch (key) {
    case 'nouvelles': {
      const good = relationOf(state, contact) >= PHONE.relation.coldUnder;
      return talk(ctx, contact, good ? 'reponse/nouvelles' : 'reponse/nouvelles_mal');
    }
    case 'ou': { const run = tripOf(state, contact.id); return run ? talk(ctx, contact, run.delay > 0 ? 'dit/retard' : 'dit/ou', { temps: spanOf(run.arrivesAt - now) }) : line('rien'); }
    case 'rumeur': { const [first] = rumorLines(state).slice(ctx.rng.int(0, 2)); return first ? first.text : line('rumeur_rien'); }
    case 'caisse': {
      const shop = ref.type === 'commerce' ? state.shops[ref.shopId] : null;
      if (!shop || shop.status !== 'protege') return line('caisse_non');
      return shop.wealth < 35 ? line('caisse_dur') : shop.nextDueAt <= now ? line('caisse_pret') : line('caisse_bientot', { temps: spanOf(shop.nextDueAt - now) });
    }
    case 'loyer': {
      const place = ref.type === 'locataire' ? state.estate.list[ref.propertyId] : null;
      return !place?.tenant ? line('rien') : place.tenant.owed > 0 ? line('loyer_retard') : line('loyer', { temps: spanOf(place.nextRentAt - now) });
    }
    case 'menace_rival': return threaten(ctx, contact);
    case 'travail': return line(state.contracts.list.some((c) => ref.type === 'client' && c.clientId === ref.clientId && c.status === 'propose') ? 'travail_oui' : 'travail_non');
    case 'contrat': { const c = state.contracts.list.find((x) => ref.type === 'client' && x.clientId === ref.clientId && x.status === 'accepte'); return c ? line('contrat', { cible: c.target.name, rue: streetName(c.streetId), temps: spanOf(c.until - now) }) : line('rien'); }
    case 'rendezvous_client': return meetClient(ctx, contact);
    case 'chez_toi': return askVisit(ctx, contact);
    case 'medecin': return line('medecin', { somme: carePrice(state) });
    case 'gouts': {
      const fenceId = serviceOf(contact)?.fenceId;
      return fenceId ? line(tasteKey('dit', fenceId), { famille: PHONE_TEXTS.lines[`famille/${state.finance.fences[fenceId].taste}`][0] }) : line('rien');
    }
    case 'affaire': {
      const file = [...knownCases(state)].sort((a, b) => b.progress - a.progress)[0];
      if (!file) return line('affaire_rien');
      const named = file.suspects.some((s) => s.isPlayer), params = { rue: streetName(file), part: Math.round(file.progress), lieu: searchPlace(getMap(), file) };
      return line(file.warrant && !file.warrant.done ? 'affaire_mandat' : named ? 'affaire_nom' : 'affaire', params);
    }
    case 'conseil': return line(state.finance.suspicion > 50 ? 'conseil_fisc' : state.police.level > 0 ? 'conseil_police' : 'conseil');
    case 'blesses': { const n = state.men.filter((m) => m.injury).length; return n ? line(n > 1 ? 'blesses' : 'blesse', { nombre: n }) : line('blesses_non'); }
    case 'voitures': return line(state.garage.length ? 'voitures' : 'voitures_non', { nombre: state.garage.length });
    case 'patrouilles': {
      const cops = state.mission?.units.find((u) => u.faction === 'police' && u.life === 'actif');
      return cops ? line('patrouille', { rue: inSentence(placeAt(ctx.map, cops.pos)) }) : line(state.police.level > 0 ? 'patrouille_cherche' : 'patrouille_non');
    }
    case 'rues': {
      const hot = Object.entries(state.streets).find(([, s]) => s.owner === 'joueur' && s.attack);
      return hot ? line('rue_menacee', { rue: streetName(hot[0] as StreetId) }) : line('rue_calme');
    }
    default: return line(key);
  }
}
