/** Ce que le joueur apprend des événements de la V4. Seulement ce que lui ou ses hommes peuvent savoir. Appelé si `V4_OPEN`. */
import { caseById, isNamed } from '../core/crime';
import { contractById } from '../core/contracts';
import { distance } from '../core/query';
import type { DayPhase, GameEvent, GameState, Vec2 } from '../core/types';
import { CIVICS, CONTRACTS, JUSTICE, NEWS, PRESTIGE } from '../data';
import { forgetNews } from './affairs';
import { forgetCases, wasKnown } from './cases';
import { hero } from './direct';
import { propertyName } from './estate';
import type { Overlay } from './overlay';
import { jailed, openPrison } from './prison';
import { store } from './store';
import { clock, money } from './text';
import { ACTION_RESULT, ACT_DONE, CASE_STATUS, OUTCOME, ROLES, STRIKES, VERDICTS, WARNINGS, caseTitle, nameOf } from './text-v4';

/** Mètres où il voit, de ses yeux, ce qui se passe dans la rue. */
const SEEN = 30;
/** Mètres entre l'adresse où va la police et la porte du bien : au-delà, c'est une autre affaire. */
const DOORSTEP = 1;
const RESCUE = { ambulance: 'L\'ambulance arrive', police: 'Une patrouille arrive', inspecteur: 'Un inspecteur arrive', technique: 'La police relève les traces', pompiers: 'Les pompiers arrivent', depanneuse: 'La dépanneuse arrive' } as const;
const PHASES: Partial<Record<DayPhase, string>> = { aube: 'Le jour se lève', nuit: 'La nuit tombe' };

/** Ce que fait un habitant sous ses yeux : une phrase à la fois, jamais deux fois la même de suite. */
const PERSON_ACTS: Record<Extract<GameEvent, { type: 'person_acts' }>['act'], (who: string) => string> = {
  sonne: (x) => `${x} : « Il y a quelqu'un ? »`, interroge: (x) => `${x} répond à la police`, regarde: (x) => `${x} regarde par la fenêtre`, appelle: (x) => `${x} : « Allô, la police ? »`,
  pleure: (x) => `${x} pleure`, offre: (x) => `${x} : « Pour toi, c'est offert »`, evite: (x) => `${x} t'évite`, ferme: (x) => `${x} ferme ses volets`,
};
/** Millisecondes entre deux phrases, et avant de redire la même. */
const TELL_GAP = 5000, TELL_AGAIN = 90000;
const told = new Map<string, number>();
let lastTold = -TELL_GAP;
function mayTell(key: string): boolean {
  const now = performance.now();
  if (now - lastTold < TELL_GAP || now - (told.get(key) ?? -TELL_AGAIN) < TELL_AGAIN) return false;
  if (told.size > 200) told.clear();
  told.set(key, lastTold = now);
  return true;
}

/** Ils viennent pour un mandat : la porte est celle du bien à fouiller, et la fouille n'est pas finie. */
const isSearch = (state: GameState, pos: Vec2): boolean => state.crime.cases.some(({ warrant: w, memo }) => {
  const def = w?.done && memo.arretA === undefined ? store.api.map.properties.find((p) => p.id === w.propertyId) : undefined;
  return def !== undefined && distance(def.door, pos) < DOORSTEP;
});

export function handleV4(e: GameEvent, state: GameState, overlay: Overlay): void {
  const me = hero(state);
  const near = (pos: Vec2 | null) => pos !== null && me !== null && distance(me.pos, pos) < SEEN;
  const titleOf = (id: number) => { const c = caseById(state, id); return c?.known ? caseTitle(c) : null; };
  /** Une affaire connue de la police n'est pas une affaire à son nom. */
  const suspect = (id: number) => { const c = caseById(state, id); return c && isNamed(c) ? 'tu es suspect' : 'suspect inconnu'; };
  const contract = (id: number) => contractById(state, id)?.title ?? 'Contrat';
  switch (e.type) {
    case 'day_phase': { const text = PHASES[e.phase]; if (text && state.phase === 'mission') store.toast(text); break; }
    case 'news_published': store.toast(`${NEWS.names[e.news.source]} : ${e.news.title}`); break;
    case 'person_acts': {
      const who = near(e.pos) ? nameOf(state, e.personId) : null;
      if (who && mayTell(`${e.personId}|${e.act}`)) overlay.say(PERSON_ACTS[e.act](who), null, e.pos);
      break;
    }
    // --- Affaires ---
    case 'case_known': { const t = titleOf(e.caseId); if (t) store.announce('La police a un dossier', `${t}. ${CASE_STATUS[caseById(state, e.caseId)!.status]}, ${suspect(e.caseId)}`, 'police', 2); break; }
    case 'case_reported': { const t = titleOf(e.caseId); if (t) store.toast(`${t} : la police est prévenue`, 'mauvais'); break; }
    case 'case_progress': { const t = e.progress >= 50 ? titleOf(e.caseId) : null; if (t && e.clueId !== null) store.toast(`${t} : l'enquête avance, ${Math.round(e.progress)} %, ${suspect(e.caseId)}`, isNamed(caseById(state, e.caseId)!) ? 'mauvais' : 'info'); break; }
    case 'case_action_done': store.sound(e.success ? 'valide' : 'refus'); store.toast(ACTION_RESULT[e.action][e.success ? 0 : 1], e.success ? 'bon' : 'mauvais'); break;
    case 'warrant_issued': store.announce('Un mandat contre toi', `Perquisition${e.propertyId ? ` : ${propertyName(e.propertyId)}` : ''}, dans ${clock(e.at - state.time.now)}`, 'police', 3); break;
    case 'property_searched': store.announce('Perquisition', `${e.propertyId ? `${propertyName(e.propertyId)} : ` : ''}${e.found ? 'ils ont trouvé quelque chose' : 'ils repartent les mains vides'}`, 'police', 3); break;
    case 'case_closed': if (wasKnown(e.summary.id) && !['relaxe', 'amende', 'peine'].includes(e.summary.outcome)) store.toast(`${caseTitle(e.summary)} : ${OUTCOME[e.summary.outcome].toLowerCase()}`, 'bon'); break;
    case 'stain_changed': store.toast(e.stained ? 'Tes vêtements sont tachés : change-toi ou lave-toi' : 'Plus une tache sur toi', e.stained ? 'mauvais' : 'bon'); break;
    case 'emergency_called': case 'emergency_left': break;
    case 'emergency_arrived': if (near(e.pos)) store.toast(e.kind === 'police' && isSearch(state, e.pos) ? 'La police vient fouiller chez toi' : RESCUE[e.kind], e.kind === 'police' || e.kind === 'inspecteur' ? 'mauvais' : 'info'); break;
    case 'emergency_attacked': store.announce('Les secours sont attaqués', 'Toute la police te cherche', 'police', 3); break;
    case 'funeral_started': if (titleOf(e.caseId) || near(e.pos)) store.toast('On enterre un mort aujourd\'hui'); break;
    // --- Procès et prison ---
    case 'trial_opened': break;
    case 'trial_ended': store.sound(e.verdict === 'relaxe' ? 'valide' : 'refus'); store.toast(`Jugement : ${VERDICTS[e.verdict].toLowerCase()}${e.verdict === 'amende' ? `, ${money(e.fine)}` : ''}`, e.verdict === 'relaxe' ? 'bon' : 'mauvais'); break;
    case 'prison_changed': {
      if (e.what === 'evasion') store.announce('Tu t\'es évadé', `La police te cherche pendant ${clock(JUSTICE.prison.escape.fugitive)}`, 'police', 3);
      else if (e.what === 'evasion_ratee') store.announce('Évasion ratée', `${clock(JUSTICE.prison.escape.addedTime)} de plus à faire`, 'police', 3);
      else if (e.what === 'seance') store.announce(CIVICS.prison.name, 'Parle aux autres, travaille, ou prépare ta sortie', 'neutre', 2);
      else if (e.what === 'entree') { if (jailed(state) && !store.local.modals.length) openPrison(); }
      else if (e.what === 'fin_seance') store.toast('Retour en cellule');
      break;
    }
    // Une évasion a sa propre annonce.
    case 'prison_acted': if (e.act !== 's_evader') { store.sound(e.success ? 'valide' : 'refus'); store.toast(ACT_DONE[e.act][e.success ? 0 : 1], e.success ? 'bon' : 'mauvais'); } break;
    // --- Contrats ---
    case 'contract_offered': store.sound('ouvre'); store.toast(`${CONTRACTS.clients[e.clientId].name} a du travail pour toi`); break;
    case 'contract_changed': {
      const { status } = e, paid = contractById(state, e.contractId);
      if (status === 'reussi') store.announce('Contrat rempli', `${contract(e.contractId)}${paid?.dirty ? `, +${money(paid.dirty)} d'argent sale` : ''}`, 'equipe', 3);
      else if (status === 'echoue') store.announce('Contrat raté', contract(e.contractId), 'accent', 3);
      else if (status === 'accepte') store.toast('Contrat accepté : la cible t\'attend', 'bon');
      else if (status === 'trahi') store.toast('Tu as trahi ta parole', 'mauvais');
      else if (status === 'expire') store.toast('Une offre de contrat est passée');
      break;
    }
    case 'target_fact': store.toast(`${contractById(state, e.contractId)?.target.name ?? 'La cible'} : tu connais ${{ routine: 'ses heures', gardes: 'ses gardes', faiblesse: 'sa faiblesse' }[e.fact]}`, 'bon'); break;
    case 'client_changed': {
      const { allyAt, enemyAt } = CONTRACTS.relation, was = e.relation - e.delta, { name } = CONTRACTS.clients[e.clientId];
      if (was < allyAt && e.relation >= allyAt) store.toast(`${name} est maintenant ton allié`, 'bon');
      if (was > enemyAt && e.relation <= enemyAt) store.toast(`${name} est maintenant ton ennemi`, 'mauvais');
      break;
    }
    // L'alerte à décompte reste en haut : ce titre la fait remarquer.
    // Une réponse ratée revient par le même événement.
    case 'vengeance_warned': store.sound('refus');
      if (state.contracts.vengeances.find((v) => v.id === e.vengeanceId)?.memo.essais) { store.toast(`${e.name} ne veut rien entendre`, 'mauvais'); break; }
      store.announce(`${e.name} veut se venger`, WARNINGS[e.warning], 'accent', 3); break;
    case 'vengeance_struck': store.announce('Vengeance', STRIKES[e.kind], 'accent', 3); break;
    case 'vengeance_settled': if (e.answer) store.toast('C\'est réglé : il ne reviendra plus', 'bon'); break;
    // --- Biens ---
    case 'squat_changed': {
      const name = propertyName(e.propertyId);
      if (e.what === 'fini') store.toast(`${name} : les travaux sont finis`, 'bon');
      else store.toast(`${name} : ${{ travaux: 'les travaux commencent', courant: 'il y a du courant', occupants: 'c\'est décidé' }[e.what]}`);
      break;
    }
    case 'rent_missed': store.toast(`${propertyName(e.propertyId)} : loyer impayé, ${money(e.amount)}`, 'mauvais'); break;
    case 'tenant_role': store.toast(`${propertyName(e.propertyId)} : ${ROLES[e.role][0].toLowerCase()}. ${ROLES[e.role][1]}`, 'bon'); break;
    case 'agency_changed': store.toast(e.active ? 'L\'agence s\'occupe de tes biens' : 'L\'agence ne s\'occupe plus de rien', e.active ? 'bon' : 'info'); break;
    // --- Prestige ---
    case 'upgrade_bought': store.toast(`${PRESTIGE.upgrades[e.upgradeId].name} : c'est à toi, pour toujours`, 'bon'); break;
    case 'city_left': forgetNews(state); forgetCases(); store.announce('Une nouvelle ville', `Personne ne te connaît encore ici. +${e.points} points de réputation`, 'equipe', 3); break;
    default:
  }
}
