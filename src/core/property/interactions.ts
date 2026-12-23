/** Ce que la touche E propose devant un bien ou chez le concessionnaire. Pure. */
import { ESTATE, VEHICLES } from '../../data';
import type { GameState, Interaction, PropertyCommand, PropertyDef, PropertyUse, Vec2 } from '../types';
import { getMap } from '../world';
import { checkPropertyCommand, dealer, isAt } from './commands';
import { garagePlaces, propertyPrices } from './places';

const amount = (n: number) => `${String(n).replace(/\B(?=(\d{3})+$)/g, ' ')} $`;
const USE_LABELS: Record<PropertyUse, string> = {
  planque: 'En faire une planque', atelier: 'En faire un atelier', garage: 'En faire un garage',
  logement: 'Y loger l\'équipe', location: 'Le mettre en location',
};

export function propertyInteractions(state: GameState): Interaction[] {
  const found: Interaction[] = [];
  const add = (id: string, label: string, pos: Vec2, command: PropertyCommand) => {
    const reason = checkPropertyCommand(state, command);
    // Ni promesse d'un contenu fermé, ni geste sans objet.
    if (reason !== 'verrouille' && reason !== 'inutile') found.push({ id, label, pos: { ...pos }, command, reason });
  };
  const shop = dealer();
  if (shop && isAt(state, shop.pos)) {
    const free = garagePlaces(state).find((p) => p.used < p.total);
    state.estate.forSale.forEach((o, index) => add(
      `concessionnaire:${index}`, `Acheter : ${VEHICLES[o.model].name}, ${amount(o.price)}`, shop.pos,
      { type: 'buy_car', index, place: free?.place ?? garagePlaces(state).find((p) => p.total)?.place ?? 'planque' },
    ));
  }
  for (const def of getMap().properties) if (isAt(state, def.door)) atDoor(state, def, add);
  return found;
}

function atDoor(state: GameState, def: PropertyDef, add: (id: string, label: string, pos: Vec2, command: PropertyCommand) => void): void {
  const { id: propertyId, door, name, kind } = def, s = state.estate.list[propertyId];
  const prices = propertyPrices(state, propertyId);
  if (!s || !prices) return;
  const offer = (what: string, label: string, command: PropertyCommand) => add(`bien:${propertyId}:${what}`, label, door, command);
  if (s.tenure !== 'achete') {
    offer('achat', `Acheter : ${name}, ${amount(prices.buy)}`, { type: 'buy_property', propertyId });
    if (s.tenure === 'squat') offer('partir', 'Quitter le squat', { type: 'leave_squat', propertyId });
    else offer('squat', `Squatter : ${name}`, { type: 'squat_property', propertyId });
    return;
  }
  if (s.tenant?.complaintUntil != null) offer('plainte', `Régler la plainte de ${s.tenant.name}, ${amount(prices.complaint)}`, { type: 'answer_tenant', propertyId });
  if (s.candidate) offer('candidat', `Louer à ${s.candidate.name} (${ESTATE.tenants[s.candidate.kind].name.toLowerCase()})`, { type: 'accept_tenant', propertyId });
  if (s.use === null) for (const use of ESTATE.kinds[kind].uses) offer(`usage:${use}`, USE_LABELS[use], { type: 'set_property_use', propertyId, use });
  if (s.level < ESTATE.renovation.max) offer('renovation', `Rénover, ${amount(prices.renovate)}`, { type: 'renovate_property', propertyId });
}
