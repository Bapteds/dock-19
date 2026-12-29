/** Ce que le joueur doit apprendre des événements de la partie : annonces, messages, répliques. */
import type { BarkId, GameEvent, GameState, HomeFact, LootDrop, ReputationCause, Unit, Vec2 } from '../core/types';
import { distance, isActive, isChiefDown, manById, unitById } from '../core/query';
import { watchedFoes } from '../core/combat/remote';
import { homeFacts } from '../core/world';
import { DISTRICT_IDS, PLAYER_ID } from '../core/types';
import { alertCause, isAttacked, isOvert, isWarning, noteFall, townAlert } from './blame';
import { hero, spotted } from './direct';
import { adviceLine, countdown } from './places';
import { propertyName } from './estate';
import { cameFrom, openHospital, openSentence } from './hospital';
import { ACTIONS, AI, BUSINESS, CITY, CROWD, DISTRICTS, ENEMIES, FINANCE, GANGS, GOODS, LOOT, MEN, MILESTONES, MISSIONS, NPC, SHOPS, STREETS, VEHICLES } from '../data';
import type { Overlay } from './overlay';
import { guardClicks } from './input';
import { store } from './store';
import { selectAll, selected } from './orders';
import { ACTION_GAINS, CAUSES, MISSION_NAMES, ORDER_FAILED, OUTCOMES, VAULT_ALONE, VAULT_AWAY, REASONS, REMOTE_NAMES, agree, clock, dec, emptyText, foesText, inner, int, isFlat, isSiteKind, many, itemData, missionTitle, money, of, openUnlocks, pct, targetName, theStreet, unlockName } from './text';
import { discovered, placeWorth, refresh, rewarm } from './map';
import { PHONE_OPEN, V4_OPEN, civicOf } from '../core/query';
import { handleV4 } from './events-v4';
import { handlePhone } from './phone/act';
import { vanLoot } from './cars';
import { jailed, openPrison } from './prison';
import { wasJudged } from './trial';
import { handleTower } from './events-tower';
import { dealerRefusal, handleDealers } from './dealers';
import { handleVenues, shutterOf } from './venues';
import { handleTaxi, taxiRefusal, toldByPhone } from './taxi';
import { lockOf } from './tower';
import { streetHeld } from './income';
import { lotOf } from '../core/world';

const BARKS: Record<Extract<GameEvent, { type: 'bark' }>['kind'], string | readonly string[]> = {
  repere: 'Là-bas !', recharge: 'Je recharge !', couverture: 'À couvert !', contourne: 'Je contourne !', repli: 'On recule tous, derrière !',
  renforts: 'Ramenez du monde !', fuite: 'On se tire !', panique: 'Au secours !', police: 'Police ! Lâchez ça !',
  repli_suite: ['À nous, on suit !', 'On recule aussi !'], bond: ['Avance, je couvre !', 'Vas-y, je te couvre !'], desordre: ['On est coupés !', 'On n\'est plus ensemble !'],
};
/** Un chef ne dit pas ce qu'il fait : il donne l'ordre. */
const CHIEF_BARKS: Partial<typeof BARKS> = { contourne: ['Contournez-les !', 'Par les côtés !'], bond: 'Avancez, on couvre !' };
/** Les variantes alternent. */
let said = 0;
/** Argent sorti des caisses de l'épicerie depuis le début du coup : il file dans la poche, personne d'autre ne le compte. null : partie rechargée au milieu, on ne sait pas. */
let purse: number | null = null;
const barkOf = (kind: keyof typeof BARKS, chief: boolean): string => { const text = (chief ? CHIEF_BARKS[kind] : undefined) ?? BARKS[kind]; return typeof text === 'string' ? text : text[said++ % text.length]!; };
/** La manœuvre déjà entendue, par son heure : le chef la crie, un homme la répète, une seule bulle. */
let heardPlan: string | null = null;
/** L'ordre crié en ce moment par un gang qui se coordonne. Notes posées par `core/ai/coordination.ts`. null : chacun parle pour soi. */
const planOf = (s: GameState, kind: keyof typeof BARKS): string | null => {
  const m = s.mission;
  return m && (kind === 'contourne' || kind === 'bond') && m.memo.coord_ph === 'annonce' ? `${m.id}|${m.memo.coord_a}` : null;
};
/** Quelqu'un de l'équipe est à portée de sa voix : le personnage, sinon un de ses hommes. */
const inEarshot = (s: GameState, by: Unit): boolean => {
  const me = hero(s);
  return (me ? [me] : s.mission!.units.filter((u) => u.faction === 'equipe' && isActive(u))).some((u) => distance(u.pos, by.pos) <= AI.hearingRange);
};
/** Phrases qui apprennent quelque chose au joueur : elles passent avant les autres. */
const INFORMS = new Set<keyof typeof BARKS>(['renforts', 'fuite', 'police', 'repli', 'repli_suite', 'bond', 'desordre', 'contourne']);
/** Il répond à un bonjour : poli, puis content de le voir. */
const HELLO: readonly (readonly string[])[] = [['Bonjour.', 'Salut.', 'Mmh. Bonjour.'], ['Ah, salut toi !', 'Content de te voir !', 'Salut ! Ça va ?']];
const POLICE_TEXT: Record<number, string> = {
  1: 'Une patrouille arrive', 2: 'Deux voitures, fusils à pompe et barrages', 3: 'L\'unité d\'intervention est en route',
};
/** Secondes de jeu pendant lesquelles une deuxième arrivée du même camp ne s'annonce pas. */
const ARRIVAL_GAP = 8;
/** Des hommes de plus parce que l'équipe est nombreuse : `world` le note à l'instant où ils sortent. */
function crowdNote({ mission }: GameState, faction: string): string {
  const { nombre, nombre_a: at } = mission?.memo ?? {};
  return faction === 'gang' && mission && typeof nombre === 'number' && mission.elapsed - Number(at) < 1 ? `, dont ${nombre} parce que vous êtes nombreux` : '';
}
/** Un de ceux qui viennent d'arriver : l'événement ne dit ni leur gang, ni comment ils sont venus. */
const arrived = (s: GameState, pos: Vec2): Unit | null => (s.mission?.units ?? []).filter((u) => u.faction === 'gang' && isActive(u))
  .reduce<Unit | null>((best, u) => (best && distance(best.pos, pos) <= distance(u.pos, pos) ? best : u), null);
let lastArrival = { faction: '', at: 0 };
/** Sans l'argent, qui a sa propre couleur. */
function lootText(loot: LootDrop): string {
  const parts = loot.items.map((i) => itemData(i.base).name);
  if (loot.materials >= 1) parts.push(`+${int(loot.materials)} matériaux`);
  return parts.join(', ') || (loot.money >= 1 ? '' : 'Vide');
}

/** Ce qui fait perdre beaucoup de réputation d'un coup. */
const BLAME: Partial<Record<ReputationCause, string>> = { corps: 'Corps découvert', secours: 'Secours attaqués', contrat: 'Un gang s\'allie contre toi' };
let lastLoss = { text: '', districtId: '', sum: 0, what: '', worst: 0 };
/** Une grosse perte de réputation : la cause, le quartier, le nombre. Tant que le message précédent du même quartier est là, le nouveau le remplace et compte tout ; la plus grosse perte garde son nom. */
function tellLosses(events: readonly GameEvent[]): void {
  const { noticeLoss, civilianHurt } = CROWD.reputation;
  for (const id of DISTRICT_IDS) {
    const losses = events.flatMap((e) => (e.type === 'reputation_changed' && e.districtId === id && e.delta <= -noticeLoss ? [e] : []));
    if (!losses.length) continue;
    const worst = losses.reduce((a, b) => (b.delta < a.delta ? b : a)), { toasts } = store.local;
    const again = lastLoss.districtId === id && toasts.some((t) => t.text === lastLoss.text);
    if (again) store.set({ toasts: toasts.filter((t) => t.text !== lastLoss.text) });
    const sum = losses.reduce((n, e) => n + e.delta, again ? lastLoss.sum : 0);
    const kept = again && lastLoss.worst <= worst.delta;
    const what = kept ? lastLoss.what : worst.cause === 'civil_blesse' ? `Civil ${worst.delta < civilianHurt ? 'tué' : 'blessé'}` : BLAME[worst.cause] ?? 'Le quartier t\'en veut';
    lastLoss = { text: `${what} : réputation −${int(-sum)}, ${DISTRICTS[id].name}`, districtId: id, sum, what, worst: kept ? lastLoss.worst : worst.delta };
    store.toast(lastLoss.text, 'mauvais');
  }
}

/** Un ami reçoit un cadeau. Reconnu comme volé dans sa rue, il n'en veut pas vraiment. */
const THANKS = ['Pour moi ? Merci !', 'Fallait pas. Merci !', 'Ça me touche, vraiment.'], COLD = ['Ça vient de ma rue, ça.', 'Je sais à qui tu l\'as pris.', 'Volé ici ? Tu me déçois.'];
/** Une phrase par témoin, toujours la même pour lui. */
const phrase = (cause: BarkId, unitId: number): string => NPC.barks[cause][unitId % NPC.barks[cause].length]!;
const FACTS: Record<HomeFact, (s: GameState, homeId: string) => string> = {
  habitants: (s, id) => { const n = homeFacts(s, id)?.residents?.length ?? 0; return `Observée : ${n} habitant${n > 1 ? 's' : ''}`; },
  horaires: (s, id) => { const f = homeFacts(s, id), n = f?.present?.length ?? 0; return `Observée : ${n ? `${n} personne${n > 1 ? 's' : ''} dedans` : 'personne dedans en ce moment'}, ${emptyText(f?.empty ?? 'jamais')}`; },
  alarme: (s, id) => (homeFacts(s, id)?.alarm ? 'Observée : il y a une alarme' : 'Observée : pas d\'alarme'),
  butin: (s, id) => { const l = homeFacts(s, id)?.loot; return l ? `Observée : ${money(l.value[0])} à ${money(l.value[1])}${l.safe ? ', et un coffre' : ''}` : 'Observée'; },
};
const TAX = { calme: 'Le fisc te laisse tranquille', controle: 'Contrôle du fisc', gel: 'Bien gelé par le fisc', saisie: 'Saisie annoncée' } as const;
const RANKS = { calme: 0, controle: 1, gel: 2, saisie: 3 } as const;
/** Dernière étape connue : on n'annonce que ce qui s'aggrave. */
let stage: keyof typeof RANKS | null = 'calme';

export function handleEvents(events: readonly GameEvent[], state: GameState, overlay: Overlay): void {
  const mine = (id: number | null) => {
    const unit = unitById(state, id);
    return unit?.faction === 'equipe' ? unit : null;
  };
  /** Blanchi cette nuit, toutes sources ensemble. */
  const clean: number[] = [];
  for (const [i, e] of events.entries()) {
    switch (e.type) {
      case 'command_rejected':
        // Touches envoyées pendant que la sortie se terminait : personne n'a rien demandé.
        if (e.command.type === 'player_intent' || e.command.type === 'drive' || toldByPhone(state, e.command)) break;
        store.sound('refus');
        store.toast((e.command.type === 'order' && e.reason === 'equipe_invalide' ? VAULT_ALONE : null) ?? dealerRefusal(state, e.command, e.reason) ?? taxiRefusal(state, e.command, e.reason) ?? REASONS[e.reason], 'mauvais');
        break;
      case 'order_failed': {
        const unit = mine(e.unitId);
        // Il l'ouvrait à deux : l'autre est parti, ou à terre.
        const alone = e.reason === 'equipe_invalide' && state.mission?.units.some((u) => u.id !== e.unitId && u.faction === 'equipe' && isActive(u));
        if (unit) overlay.say(alone ? VAULT_AWAY : ORDER_FAILED[e.reason] ?? 'Impossible', unit.id, unit.pos, 'refus');
        break;
      }
      case 'gift_given': overlay.say((e.known ? COLD : THANKS)[e.unitId % 3]!, e.unitId, e.pos, e.known ? 'refus' : 'bon'); break;
      case 'bark': {
        const by = unitById(state, e.unitId);
        if (!by) break;
        const chief = by.enemy !== null && !!ENEMIES[by.enemy].boss, plan = planOf(state, e.kind);
        if (plan !== null && plan === heardPlan) break;
        // Les autres cris d'un homme caché restent cachés.
        if (!by.visible && !(chief && plan !== null)) break;
        // Il l'a vu, mais il lui dit de partir : personne n'est encore appelé.
        const warns = e.kind === 'repere' && isWarning(state, by);
        if (warns && isAttacked(state)) break;
        const text = warns ? 'Dégage d\'ici !' : barkOf(e.kind, chief);
        const shown = (by.visible && overlay.bark(text, e.unitId, e.pos, warns || INFORMS.has(e.kind)))
          || (chief && plan !== null && inEarshot(state, by) && overlay.shout(text, by));
        if (shown && plan !== null) heardPlan = plan;
        break;
      }
      case 'mission_started':
        store.set({ panel: null, prep: null, won: [] });
        guardClicks();
        if (!hero(state)) selectAll();
        // Au tribunal ou en prison, il ne va pas où il veut.
        if (!civicOf(state)) store.announce(missionTitle(e.kind, e.streetId), e.kind === 'sortie' ? adviceLine(state) ?? 'Va où tu veux' : MISSION_NAMES[e.kind], 'equipe', 2);
        break;
      case 'action_started':
        // La caisse a pu céder au même instant.
        purse = events.reduce((sum, x) => sum + (x.type === 'container_opened' ? x.loot.money : 0), 0);
        store.announce(MISSION_NAMES[e.kind], ACTION_GAINS[e.kind] ?? missionTitle(e.kind, e.streetId), e.kind === 'defense' ? 'gang' : 'equipe', 2);
        break;
      case 'action_ended': {
        const done = state.mission?.sortie?.actions.at(-1);
        const won = e.outcome === 'victoire';
        const cash = e.kind === 'braquage' ? purse ?? 0 : isSiteKind(e.kind) && done ? done.money : 0;
        const gain = `${cash >= 1 ? `, +${money(cash)}` : ''}${won && done && done.influence >= 1 ? `, +${int(done.influence)} influence` : ''}`;
        store.announce(
          !won && e.kind === 'defense' ? 'Rue perdue' : OUTCOMES[e.kind][e.outcome],
          `${missionTitle(e.kind, e.streetId)}${!won && e.kind !== 'defense' ? ` : action abandonnée${gain}` : gain}`,
          won ? 'equipe' : 'accent', 3,
        );
        if (isSiteKind(e.kind) && state.traffic.vehicles.some((v) => vanLoot(v))) store.toast('Le butin est dans la camionnette : ramène-la à la planque ou à un relais', 'bon');
        break;
      }
      case 'mission_ended':
        // Le personnage a son propre retour, juste en dessous.
        if (e.quiet && !events.some((x) => x.type === 'player_back' || x.type === 'player_status')) store.toast('De retour à la planque');
        break;
      case 'player_back':
        store.toast(e.cash >= 1 ? `De retour : ${money(e.cash)} d'argent sale à l'abri` : 'De retour à la planque', e.cash >= 1 ? 'sale' : 'info');
        if (e.burglary >= 1) store.toast(`Tu progresses en effraction : +${Math.round(e.burglary)}${e.level === null ? '' : `, niveau ${e.level}`}`, 'bon');
        break;
      case 'player_status':
        if (e.status === 'hopital') openHospital(e.lost);
        if (e.status === 'arrete' && !store.local.modals.length) openSentence();
        if (e.status === 'prison' && jailed(state) && !store.local.modals.length) openPrison();
        if (e.status === 'prison') store.toast(`Tu purges ta peine${e.lost >= 1 ? `. Saisi : ${money(e.lost)}` : ''}`, 'mauvais');
        if (e.status === 'libre') {
          const place = cameFrom();
          store.toast(place === 'arrete' && wasJudged() ? 'Le tribunal te laisse sortir' : place === 'arrete' ? `Ton avocat t'a fait sortir${e.lost >= 1 ? `. Saisi : ${money(e.lost)}` : ''}` : place === 'prison' ? 'Tu sors de prison' : 'Tu sors de l\'hôpital', 'bon');
        }
        break;
      case 'unit_left': {
        const unit = mine(e.unitId);
        if (unit && unit.manId !== PLAYER_ID && state.mission?.sortie && !state.mission.outcome) {
          store.toast(`${unit.name} est rentré`);
          if (!hero(state) && !selected().length) selectAll();
        }
        break;
      }
      case 'business_collected': {
        if (state.phase !== 'mission') break;
        const parts = [e.gained.money >= 1 && money(e.gained.money), e.gained.materials >= 1 && `${int(e.gained.materials)} matériaux`, e.gained.influence >= 1 && `${int(e.gained.influence)} influence`];
        store.toast(`Récolté : ${parts.filter(Boolean).join(', ')}`, e.gained.money >= 1 ? 'propre' : 'bon');
        break;
      }
      case 'business_built':
        if (state.phase === 'mission') store.toast(`${BUSINESS.types[e.businessId].name} : ouvert`, 'bon');
        break;
      case 'business_upgraded':
        if (state.phase === 'mission') store.toast(`${BUSINESS.types[e.businessId].name} : niveau ${e.level}`, 'bon');
        break;
      case 'mission_stage':
        // L'annonce de l'action dit déjà l'essentiel, et une défense s'ouvre sur l'alerte : pas de « Repérés ».
        // Le reste de la ville passe par `townAlert`, plus bas : là, un geste ne suffit pas à donner l'alerte.
        if (e.stage === 'action' && isOvert(state) && state.mission?.kind !== 'defense' && !events.some((x) => x.type === 'action_started')) store.announce(alertCause(events, state) ?? spotted(state.mission!), 'L\'alerte est donnée', 'gang');
        if (e.stage === 'fuite' && !state.mission?.sortie) store.announce('On sort !', 'Ramène tout le monde à la sortie', 'accent');
        break;
      case 'objective_updated':
        if (e.done) store.sound('valide');
        break;
      case 'police_level_changed':
        if (state.phase === 'mission' && e.to > e.from) {
          store.announce(`Police, niveau ${e.to}`, POLICE_TEXT[e.to] ?? '', 'police', 3);
        }
        break;
      case 'reinforcements_arrived': {
        // Venus en voiture, ils ont déjà leur flèche et leur étiquette, jusqu'à ce qu'ils descendent.
        const by = e.faction === 'gang' ? arrived(state, e.pos) : null;
        if (state.mission && by?.ai?.memo.auto === undefined) overlay.arrive(e.faction, e.count, e.pos, state.mission);
        // La montée de niveau vient de le dire : la flèche suffit.
        if (e.faction === 'police' && (state.mission?.sortie || events.some((x) => x.type === 'police_level_changed'))) break;
        // Garnison et renforts entrent parfois à deux secondes d'écart : une annonce, chaque entrée garde sa flèche.
        if (e.faction === lastArrival.faction && state.time.now >= lastArrival.at && state.time.now - lastArrival.at < ARRIVAL_GAP && !crowdNote(state, e.faction)) break;
        lastArrival = { faction: e.faction, at: state.time.now };
        store.announce(e.faction === 'police' ? 'La police est là' : by?.gang ? `Renforts ${of(GANGS[by.gang].name)}` : 'Renforts ennemis', `${e.count} homme${e.count > 1 ? 's' : ''}${crowdNote(state, e.faction)}`, e.faction, 1);
        break;
      }
      case 'gang_broken':
        store.announce('Le gang craque', 'Les survivants s\'enfuient', 'equipe');
        break;
      case 'unit_hit':
        if (state.mission && mine(e.unitId)) overlay.hit(e.unitId, state.mission);
        break;
      case 'unit_down': {
        const unit = mine(e.unitId);
        // Le sien s'affiche au centre, avec le décompte.
        if (unit?.manId === PLAYER_ID) noteFall(events, i, state);
        if (unit && unit.manId !== PLAYER_ID) store.announce(`${unit.name} est à terre`, isChiefDown(state) ? '' : 'Soigne-le ou porte-le avant la fin du décompte', 'accent', 3);
        break;
      }
      case 'unit_died': {
        const unit = mine(e.unitId);
        if (unit && unit.manId !== PLAYER_ID) store.announce(`${unit.name} est mort`, '', 'accent', 3);
        break;
      }
      case 'unit_healed':
        if (mine(e.unitId)) overlay.say(`+${int(e.amount)} vie`, e.unitId, e.pos, 'bon');
        break;
      case 'container_opened': {
        // « Vide » serait faux : des objets en sortent au même instant, ou c'est la porte de la salle des coffres.
        const box = state.mission?.containers.find((c) => c.id === e.containerId), door = box?.kind === 'coffre_fort' && box.cell.level !== undefined;
        if (purse !== null && box?.kind !== 'corps' && !events.some((x) => x.type === 'action_started')) purse += e.loot.money;
        const found = lootText(e.loot), rest = found === 'Vide' && (door || events.some((x) => x.type === 'good_taken' || (x.type === 'order_failed' && x.reason === 'sac_plein'))) ? '' : found;
        if (e.loot.money >= 1) overlay.say(`+${money(e.loot.money)}`, null, e.pos, 'sale');
        if (rest) overlay.say(rest, null, e.pos, 'bon');
        break;
      }
      case 'phase_changed':
        overlay.clear();
        store.api.view.selectedUnitIds = e.to === 'mission' ? store.api.view.selectedUnitIds : [];
        store.api.view.pendingOrder = null;
        store.api.view.selectionBox = null;
        if (e.to === 'bilan') { store.hush(); store.set({ modals: [], mapOpen: false, toasts: [] }); }
        break;
      case 'resources_changed':
        if (e.cause === 'recolte' || e.cause === 'jalon') store.sound('argent');
        break;
      case 'payday':
        if (e.paid) store.toast(`Paie versée : ${money(e.amount)}`);
        else store.toast(`Paie impossible : il fallait ${money(e.amount)}. La loyauté baisse.`, 'mauvais');
        break;
      case 'man_recruited': store.toast(`${e.name} rejoint le clan`, 'bon'); break;
      // Dehors, son ancienne blessure guérit sans rien changer à ce qu'on voit de lui.
      case 'man_recovered': if (!state.mission?.units.some((u) => u.manId === e.manId)) store.toast(`${e.name} est de nouveau sur pied`, 'bon'); break;
      case 'man_left':
        if (e.cause === 'deloyal') store.toast(`${e.name} a quitté le clan${e.itemLost ? ' avec son arme' : ''}`, 'mauvais');
        if (e.cause === 'renvoye') store.toast(`${e.name} est renvoyé`);
        break;
      case 'loyalty_low': store.toast(`${e.name} pense à partir (loyauté ${int(e.loyalty)})`, 'mauvais'); break;
      case 'skill_up': {
        const man = manById(state, e.manId);
        if (man && state.phase !== 'bilan') store.toast(`${man.id === PLAYER_ID ? 'Toi' : man.name} : ${MEN.skills[e.skill].name} ${e.level}`, 'bon');
        break;
      }
      case 'item_gained':
        if (state.phase === 'planque') store.toast(`${itemData(e.item.base).name} (${LOOT.rarities[e.item.rarity].name.toLowerCase()})`, 'bon');
        break;
      case 'item_dismantled': store.toast(`+${e.parts} pièces`, 'bon'); break;
      case 'bonus_rerolled':
        store.set({ reroll: { itemId: e.itemId, index: e.bonusIndex, before: e.before.value, beforeId: e.before.id } });
        break;
      case 'milestone_reached':
        if (state.phase !== 'planque') store.set({ won: [...store.local.won, e.milestoneId] });
        store.sound('valide');
        store.toast(`Jalon atteint : ${MILESTONES[e.milestoneId].name}. Va chercher ta récompense.`, 'bon');
        break;
      case 'milestone_claimed':
        if (openUnlocks(store.api.map, e.unlocks).length) store.toast(`Débloqué : ${openUnlocks(store.api.map, e.unlocks).map(unlockName).join(', ')}`, 'bon');
        break;
      case 'street_attack_warning':
        store.sound('refus');
        // L'alerte à décompte reste affichée : ce titre ne fait que la signaler.
        store.announce(`${STREETS[e.streetId].name} va être ${theStreet(STREETS[e.streetId].name).startsWith('le ') ? 'attaqué' : 'attaquée'}`, `Assaut dans ${clock(e.at - state.time.now)}`, 'gang', 1);
        break;
      case 'street_lost':
        store.toast(`Rue perdue : ${STREETS[e.streetId].name}, reprise par ${inner(GANGS[state.streets[e.streetId].gang].name)}`, 'mauvais');
        break;
      case 'street_captured': {
        // Une rue sans local : ce qu'elle apporte ne se voit nulle part ailleurs en ville. Son relais a sa propre phrase.
        if (lotOf(e.streetId)) break;
        const shops = store.api.map.shops.filter((x) => x.streetId === e.streetId).length;
        store.toast(`${STREETS[e.streetId].name} : +${dec(streetHeld(state, e.streetId).money)} $ par minute${shops ? `, ${shops} commerce${shops > 1 ? 's' : ''} à protéger` : ''}`, 'bon');
        break;
      }
      case 'greeted': overlay.say(HELLO[Number(e.warm)]![e.unitId % HELLO[0]!.length]!, e.unitId, e.pos, e.warm ? 'bon' : ''); break;
      case 'bribe_paid': store.toast('Les regards se détournent', 'bon'); break;
      // --- Ville ---
      // La liste « en ville » et la carte donnent déjà le lieu et le temps : un simple message.
      case 'street_event_started': store.toast(`${CITY.events.types[e.kind].name}, ${STREETS[e.streetId].name}`); break;
      case 'street_event_ended':
        if (e.success) store.toast(`${CITY.events.types[e.kind].name} : c'est réglé`, 'bon');
        else if (state.city.events.find((x) => x.id === e.eventId)?.memo.perdue === true) store.toast(`${CITY.events.types[e.kind].name} : la police a perdu, c'est raté`, 'mauvais');
        break;
      case 'clash_started': store.toast(`Guerre : ${inner(GANGS[e.attacker].name)} contre ${inner(GANGS[e.defender].name)}, ${STREETS[e.streetId].name}`); break;
      case 'clash_ended': store.toast(`${STREETS[e.streetId].name} : ${agree(inner(GANGS[e.winner].name), 'l\'emporte', 'l\'emportent')}`); break;
      case 'shop_called':
        store.sound('refus');
        store.announce('Un commerçant appelle à l\'aide', `${SHOPS[e.shopId].name} : il te paie pour ça`, 'gang', 1);
        break;
      case 'shop_deal':
        if (e.accepted) store.toast(`${SHOPS[e.shopId].name} : il paie désormais`, 'bon');
        else store.toast(`${SHOPS[e.shopId].name} : il refuse`, 'mauvais');
        break;
      case 'shop_lost': store.toast(`${SHOPS[e.shopId].name} : il ne paie plus`, 'mauvais'); break;
      case 'boss_engaged': {
        const boss = unitById(state, e.unitId);
        store.announce(boss?.name ?? 'Le chef est là', `Il tient ${inner(DISTRICTS[e.districtId].name)}`, 'gang', 2);
        break;
      }
      case 'district_controlled': store.announce(agree(DISTRICTS[e.districtId].name, 'est à nous', 'sont à nous'), 'Quartier contrôlé : plus d\'argent, moins d\'attaques', 'equipe', 3); break;
      case 'district_lost': store.toast(agree(DISTRICTS[e.districtId].name, 'n\'est plus sous contrôle', 'ne sont plus sous contrôle'), 'mauvais'); break;
      case 'relay_opened': store.toast(`Relais ouvert, ${STREETS[e.streetId].name} : tu peux y rentrer et en repartir`, 'bon'); break;
      case 'alarm_started': {
        // Le même compte que celui de l'écran : la sonnerie, puis la route. Rien à compter si la police est déjà après lui.
        const alarm = state.mission && countdown(state.mission);
        store.announce('L\'alarme est partie', alarm ? `Elle sonne ${e.duration} secondes, la police arrive dans ${Math.round(alarm.left)} environ` : 'Prends ce que tu peux et file', 'police', 3);
        break;
      }
      case 'vehicle_boarded':
        if (mine(e.unitId) && e.stolen && e.seat === 0) {
          // Chassé de sa voiture, le conducteur a vu. Sans témoin connu, on ne promet rien.
          const driver = events.some((x) => x.type === 'driver_fled' && x.vehicleId === e.vehicleId);
          store.toast(driver ? 'Voiture volée, son conducteur a tout vu' : e.seen ? 'Voiture volée, un témoin a tout vu' : 'Voiture volée', driver || e.seen ? 'mauvais' : 'info');
        }
        break;
      case 'cargo_lost': {
        const things = e.goods.length + e.items, load = Math.floor(e.materials), van = e.model === ACTIONS.livraison.vehicle ? 'Camionnette' : 'Voiture';
        const lost = things ? `${many(things, 'objet')} du chargement perdu${things > 1 ? 's' : ''}` : `${int(load)} matériaux perdus`;
        store.toast(e.cause === 'laissee' ? `${van} laissée en ville : son chargement a disparu` : `${van} ${e.cause === 'casse' ? 'vendue à la casse' : 'détruite'} : ${lost}`, 'mauvais');
        break;
      }
      case 'vehicle_stored': store.toast(`${VEHICLES[e.model].name} : rangée au garage`, 'bon'); break;
      case 'vehicle_burning':
        if (state.mission?.units.some((u) => u.faction === 'equipe' && u.vehicleId === e.vehicleId)) store.announce('La voiture brûle', 'Descends avant l\'explosion', 'accent', 3);
        break;
      // --- Maisons ---
      case 'home_scouted': store.toast(isFlat(e.homeId) ? FACTS[e.fact](state, e.homeId).replace('Observée', 'Observé') : FACTS[e.fact](state, e.homeId), 'bon'); break;
      case 'lock_result':
        store.sound(e.hit ? 'valide' : 'refus');
        if (e.open) store.toast(state.homes.active && shutterOf(state, state.homes.active.homeId) ? 'Le rideau cède' : 'La serrure cède', 'bon');
        else if (!e.hit && !lockOf(state)) store.toast(state.homes.active && shutterOf(state, state.homes.active.homeId) ? 'Rideau manqué : tu as fait du bruit' : 'Serrure manquée : tu as fait du bruit', 'mauvais');
        break;
      case 'furniture_opened':
        overlay.say(e.money >= 1 ? `+${money(e.money)}` : e.goods.length ? `${e.goods.length} objet${e.goods.length > 1 ? 's' : ''}` : 'Vide', null, e.pos, e.money >= 1 ? 'sale' : 'bon');
        break;
      case 'good_taken': overlay.say(GOODS[e.good.kind].name, null, e.pos, 'bon'); break;
      case 'home_alarm':
        store.announce('L\'alarme est partie', `Police dans ${Math.max(0, Math.round(e.policeAt - state.time.now))} secondes`, 'police', 3);
        break;
      case 'home_left': if (e.taken >= 1) store.toast(`Tu ressors avec ${money(e.taken)} de butin`, 'sale'); break;
      // --- Gens ---
      case 'mind_changed':
        // Pas encore d'unité : quelqu'un que le bruit de l'entrée vient de réveiller, derrière la porte.
        if (e.unitId < PLAYER_ID && e.cause) {
          overlay.say(phrase(e.cause, -e.unitId), null, e.pos, 'mauvais');
          store.toast('On t\'a entendu : quelqu\'un bouge à l\'intérieur', 'mauvais');
        }
        if (e.mode !== 'calme' && e.cause && unitById(state, e.unitId)?.visible) overlay.bark(phrase(e.cause, e.unitId), e.unitId, e.pos, e.mode === 'alerte');
        break;
      case 'call_started': {
        const cause = state.npc.minds[e.unitId]?.cause;
        store.announce('Il appelle la police', `${cause ? `${CAUSES[cause].replace(/^./, (c) => c.toUpperCase())}. ` : ''}${Math.round(e.duration)} secondes pour l'arrêter`, 'police', 3);
        break;
      }
      case 'call_stopped': if (!e.done) store.toast('Appel coupé à temps', 'bon'); else store.toast('L\'appel est passé', 'mauvais'); break;
      case 'demand_met':
        overlay.say(e.what === 'argent' ? `+${money(e.money)}` : e.what === 'coffre' ? 'Le coffre est ouvert' : e.what === 'silence' ? 'Il se taira' : 'Il s\'en va', null, e.pos, e.what === 'argent' ? 'sale' : 'bon');
        break;
      case 'described': {
        const { face, outfit, vehicle } = e.description;
        const saw = [face && 'ton visage', outfit && 'ta tenue', vehicle && 'ta voiture'].filter(Boolean).join(', ');
        store.toast(saw ? `Un témoin a décrit ${saw}` : 'Un témoin t\'a vu de loin', 'mauvais');
        break;
      }
      // V4 : son dossier l'annonce, si quelqu'un en parle au joueur. Le jeu ne dit jamais qui a tué.
      case 'body_found': if (V4_OPEN) break; store.toast(e.byPlayer ? 'On a trouvé un corps : la police te cherche' : 'On a trouvé un corps', 'mauvais'); break;
      // --- Équipes ---
      case 'team_sent': store.toast(`${REMOTE_NAMES[e.kind]} : ils sont partis`); break;
      case 'team_alert': store.sound('refus'); break;
      case 'team_live': if (e.live) store.announce('Tu as rejoint tes hommes', '', 'equipe', 2); break;
      case 'team_done': {
        const seen = e.kind === 'surveiller' && e.outcome === 'reussite' ? state.remote.history.filter((h) => h.kind === 'surveiller').at(-1)?.target : null;
        if (seen?.type === 'rue') { const foes = watchedFoes(state, seen.streetId); store.toast(`${STREETS[seen.streetId].name} : ${foes ? `en face, ${foesText(foes)}` : 'personne du gang'}`, 'bon'); break; }
        store.toast(`${REMOTE_NAMES[e.kind]} : ${e.outcome === 'reussite' ? `c'est réussi${e.money >= 1 ? `, +${money(e.money)} d'argent sale` : ''}` : e.outcome === 'echec' ? 'c\'est raté' : 'ils sont rentrés'}${e.lost.length ? `. Perdu : ${e.lost.join(', ')}` : ''}`,
          e.outcome === 'echec' || e.lost.length ? 'mauvais' : e.outcome === 'reussite' ? (e.money >= 1 ? 'sale' : 'bon') : 'info', 'sale');
        break;
      }
      // --- Argent ---
      case 'dirty_changed':
        // À l'hôpital, ce sont ses poches qu'on a vidées : l'écran du réveil le dit déjà.
        if (e.cause === 'perte' && e.delta <= -1 && !events.some((x) => x.type === 'player_status' && x.status === 'hopital')) store.announce('On a volé ta cachette', `${money(-e.delta)} d'argent sale ont disparu. Blanchis-le, ou garde moins sur place`, 'accent', 3);
        if (e.cause === 'saisie' && e.delta <= -1 && state.phase === 'planque') store.toast(`Saisi : ${money(-e.delta)} d'argent sale`, 'mauvais');
        break;
      case 'laundered': clean.push(e.clean); break;
      case 'goods_sold': store.toast(`${FINANCE.fences[e.fenceId].name} : ${e.count} objet${e.count > 1 ? 's' : ''}, +${money(e.money)} d'argent sale`, 'sale'); break;
      case 'suspicion_changed':
        if (e.stage !== stage && stage !== null && RANKS[e.stage] > RANKS[stage]) {
          const name = e.targetId && (e.targetId in BUSINESS.types ? BUSINESS.types[e.targetId as keyof typeof BUSINESS.types].name : propertyName(e.targetId));
          store.announce(TAX[e.stage], e.stage === 'controle' ? `Amende de ${pct(FINANCE.suspicion.fine)} si le soupçon ne retombe pas` : `${name || 'Un bien'} : repasse sous tes limites sûres, ou prends un avocat`, 'accent', 3);
        }
        stage = e.stage;
        break;
      // --- Biens ---
      case 'property_changed': {
        const name = propertyName(e.propertyId);
        if (e.change === 'expulsion' || e.change === 'saisie') store.announce(e.change === 'saisie' ? 'Bien saisi' : 'Expulsé du squat', name, 'accent', 3);
        else if (e.change !== 'usage') store.toast(`${name} : ${{ achat: 'à toi', vente: 'vendu', renovation: 'rénové', squat: 'occupé' }[e.change]}`, 'bon');
        break;
      }
      case 'rent_paid': store.toast(`Loyer, ${propertyName(e.propertyId)} : +${money(e.amount)}`, 'propre'); break;
      case 'tenant_event': {
        const name = propertyName(e.propertyId);
        store.toast(`${name} : ${{ arrive: 'le locataire s\'installe', se_plaint: 'le locataire se plaint', part: 'le locataire est parti', remarque: 'le locataire a parlé, le fisc se méfie' }[e.what]}`, e.what === 'arrive' ? 'bon' : 'mauvais');
        break;
      }
      case 'car_bought': store.toast(`${VEHICLES[e.model].name} : au garage`, 'bon'); break;
      case 'racket_paid': store.toast(`${SHOPS[e.shopId].name} : +${money(e.amount)} d'argent sale`, 'sale'); break;
      case 'racket_broken':
        store.announce(SHOPS[e.shopId].name, { ruine: 'Il ferme : tu lui as trop pris', police: 'Il a appelé la police', rival: 'Il s\'est mis sous la protection d\'un autre gang' }[e.cause], e.cause === 'police' ? 'police' : 'gang', 2);
        break;
      case 'weather_changed': store.toast(`Le temps change : ${CITY.weather.types[e.to].name.toLowerCase()}`); break;
      // --- Carte ---
      case 'target_reached': store.sound('valide'); store.toast('Tu es arrivé', 'bon'); break;
      case 'target_changed': refresh(); break;
      case 'district_found':
        discovered(e.districtId);
        rewarm();
        if (e.byIntel) store.toast(`${DISTRICTS[e.districtId].name} : tous ses lieux sont sur ta carte`, 'bon');
        break;
      case 'place_found': {
        // Une maison de plus ne mérite pas un message : seulement ce qui sert.
        const name = placeWorth(e.buildingId);
        if (name) store.toast(`Sur ta carte : ${name}`);
        rewarm();
        break;
      }
      default:
    }
    handleTower(e, events, state, overlay);
    handleDealers(e, state);
    handleVenues(e, state);
    handleTaxi(e, state);
    if (V4_OPEN) handleV4(e, state, overlay);
    if (PHONE_OPEN) handlePhone(e, state);
  }
  tellLosses(events);
  // Au tribunal ou en prison, la rue n'existe pas.
  const alert = state.phase === 'mission' && state.mission?.sortie && !civicOf(state) ? townAlert(events, state) : null;
  if (alert) store.announce(alert.title, alert.detail, 'gang');
  if (clean.length) store.toast(`Blanchi cette nuit : +${money(clean.reduce((a, b) => a + b, 0))} d'argent propre`, 'propre');
}
