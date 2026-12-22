/** Ce que le joueur doit apprendre des événements de la partie : annonces, messages, répliques. */
import type { GameEvent, GameState, LootDrop } from '../core/types';
import { unitById } from '../core/query';
import { BUSINESS, LOOT, MEN, MILESTONES, MISSIONS, STREETS } from '../data';
import type { Overlay } from './overlay';
import { guardClicks } from './input';
import { store } from './store';
import { selectAll, selected } from './orders';
import { MISSION_NAMES, ORDER_FAILED, OUTCOMES, REASONS, int, itemData, missionTitle, money, unlockName } from './text';

const BARKS: Record<Extract<GameEvent, { type: 'bark' }>['kind'], string> = {
  repere: 'Là-bas !', recharge: 'Je recharge !', couverture: 'À couvert !', contourne: 'Je contourne !',
  renforts: 'Ramenez du monde !', fuite: 'On se tire !', panique: 'Au secours !', police: 'Police ! Lâchez ça !',
};
/** Phrases qui apprennent quelque chose au joueur : elles passent avant les autres. */
const INFORMS = new Set<keyof typeof BARKS>(['renforts', 'fuite', 'police']);
/** Secondes de jeu pendant lesquelles une deuxième arrivée du même camp ne s'annonce pas. */
const ARRIVAL_GAP = 8;
let lastArrival = { faction: '', at: 0 };
function lootText(loot: LootDrop): string {
  const parts = loot.items.map((i) => itemData(i.base).name);
  if (loot.money >= 1) parts.unshift(`+${money(loot.money)}`);
  if (loot.materials >= 1) parts.push(`+${int(loot.materials)} matériaux`);
  return parts.join(', ') || 'Vide';
}

export function handleEvents(events: readonly GameEvent[], state: GameState, overlay: Overlay): void {
  const mine = (id: number | null) => {
    const unit = unitById(state, id);
    return unit?.faction === 'equipe' ? unit : null;
  };
  for (const e of events) {
    switch (e.type) {
      case 'command_rejected':
        store.sound('refus');
        store.toast(REASONS[e.reason], 'mauvais');
        break;
      case 'order_failed': {
        const unit = mine(e.unitId);
        if (unit) overlay.say(ORDER_FAILED[e.reason] ?? 'Impossible', unit.id, unit.pos, 'refus');
        break;
      }
      case 'bark':
        if (unitById(state, e.unitId)?.visible) overlay.bark(BARKS[e.kind], e.unitId, e.pos, INFORMS.has(e.kind));
        break;
      case 'mission_started':
        store.set({ panel: null, prep: null, won: [] });
        guardClicks();
        selectAll();
        store.announce(missionTitle(e.kind, e.streetId), e.kind === 'sortie' ? 'Va où tu veux' : MISSION_NAMES[e.kind], 'equipe');
        break;
      case 'action_started':
        store.announce(MISSION_NAMES[e.kind], missionTitle(e.kind, e.streetId), e.kind === 'defense' ? 'gang' : 'equipe');
        break;
      case 'action_ended': {
        const done = state.mission?.sortie?.actions.at(-1);
        const won = e.outcome === 'victoire';
        const gain = won && done && done.influence >= 1 ? `, +${int(done.influence)} influence` : '';
        store.announce(
          !won && e.kind === 'defense' ? 'Rue perdue' : OUTCOMES[e.kind][e.outcome],
          `${missionTitle(e.kind, e.streetId)}${!won && e.kind !== 'defense' ? ' : action abandonnée' : gain}`,
          won ? 'equipe' : 'accent',
        );
        break;
      }
      case 'mission_ended':
        if (e.quiet) store.toast('De retour à la planque');
        break;
      case 'unit_left': {
        const unit = mine(e.unitId);
        if (unit && state.mission?.sortie && !state.mission.outcome) {
          store.toast(`${unit.name} est rentré`);
          if (!selected().length) selectAll();
        }
        break;
      }
      case 'business_collected': {
        if (state.phase !== 'mission') break;
        const parts = [e.gained.money >= 1 && money(e.gained.money), e.gained.materials >= 1 && `${int(e.gained.materials)} matériaux`, e.gained.influence >= 1 && `${int(e.gained.influence)} influence`];
        store.toast(`Récolté : ${parts.filter(Boolean).join(', ')}`, 'bon');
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
        if (e.stage === 'action' && state.mission?.kind !== 'defense' && !events.some((x) => x.type === 'action_started')) store.announce('Repérés', 'L\'alerte est donnée', 'gang');
        if (e.stage === 'fuite' && !state.mission?.sortie) store.announce('On sort !', 'Ramène tout le monde à la sortie', 'accent');
        break;
      case 'objective_updated':
        if (e.done) store.sound('valide');
        break;
      case 'police_level_changed':
        if (state.phase === 'mission' && e.to > e.from) {
          store.announce(`Police, niveau ${e.to}`, e.to === 1 ? 'Une patrouille arrive' : 'Deux voitures, fusils à pompe et barrages', 'police');
        }
        break;
      case 'reinforcements_arrived':
        if (state.mission) overlay.arrive(e.faction, e.count, e.pos, state.mission);
        // Garnison et renforts entrent parfois à deux secondes d'écart : une annonce, chaque entrée garde sa flèche.
        if (e.faction === lastArrival.faction && state.time.now >= lastArrival.at && state.time.now - lastArrival.at < ARRIVAL_GAP) break;
        lastArrival = { faction: e.faction, at: state.time.now };
        store.announce(e.faction === 'police' ? 'La police est là' : 'Renforts ennemis', `${e.count} homme${e.count > 1 ? 's' : ''}`, e.faction);
        break;
      case 'gang_broken':
        store.announce('Le gang craque', 'Les survivants s\'enfuient', 'equipe');
        break;
      case 'unit_hit':
        if (state.mission && mine(e.unitId)) overlay.hit(e.unitId, state.mission);
        break;
      case 'unit_down': {
        const unit = mine(e.unitId);
        if (unit) store.announce(`${unit.name} est à terre`, 'Soigne-le ou porte-le avant la fin du décompte', 'accent');
        break;
      }
      case 'unit_died': {
        const unit = mine(e.unitId);
        if (unit) store.announce(`${unit.name} est mort`, '', 'accent');
        break;
      }
      case 'unit_healed':
        if (mine(e.unitId)) overlay.say(`+${int(e.amount)} vie`, e.unitId, e.pos, 'bon');
        break;
      case 'container_opened':
        overlay.say(lootText(e.loot), null, e.pos, 'bon');
        break;
      case 'phase_changed':
        overlay.clear();
        store.api.view.selectedUnitIds = e.to === 'mission' ? store.api.view.selectedUnitIds : [];
        store.api.view.pendingOrder = null;
        store.api.view.selectionBox = null;
        if (e.to === 'bilan') store.set({ modals: [], announce: null, toasts: [] });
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
        const man = state.men.find((m) => m.id === e.manId);
        if (man && state.phase !== 'bilan') store.toast(`${man.name} : ${MEN.skills[e.skill].name} ${e.level}`, 'bon');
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
        if (e.unlocks.length) store.toast(`Débloqué : ${e.unlocks.map(unlockName).join(', ')}`, 'bon');
        break;
      case 'street_attack_warning':
        store.sound('refus');
        store.announce(`${STREETS[e.streetId].name} va être attaquée`, `Assaut dans ${Math.round(MISSIONS.defense.warning / 60)} minutes`, 'gang');
        break;
      case 'street_lost':
        store.toast(`${STREETS[e.streetId].name} est tombée aux mains du gang`, 'mauvais');
        break;
      case 'bribe_paid': store.toast('Les regards se détournent', 'bon'); break;
      default:
    }
  }
}
