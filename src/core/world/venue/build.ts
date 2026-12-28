/**
 * Les lieux de la carte : une ligne de `src/data/lieux.json`, un bâtiment, puis un plan (`plans.json`) ou des comptoirs dehors. Propriétaire : dev-monde.
 * Un lieu qui n'a encore ni l'un ni l'autre reste une façade : il n'est pas dans `map.venues`.
 */
import { VENUES } from '../../../data';
import { frontPoint } from '../../query';
import type { BuildingPlacement, TowerDef, VenueCounter, VenueDef, VenueUse } from '../../types';
import { hasPlan, venueTower } from './layout';

/** Comptoirs du dehors. L'employé tourne le dos à la façade ; le client est à côté de lui, jamais entre deux voitures exposées. `aside` : décalage, pour ce qui est posé devant la porte. */
const front = (id: string, use: VenueUse, aside = 0) => (b: BuildingPlacement): VenueCounter[] => {
  const pos = frontPoint(b, 0.7, aside), out = frontPoint(b, 1.7, aside);
  return [{ id, use, pos: frontPoint(b, 0.8, aside + 1.4), clerk: { pos, heading: Math.atan2(out.x - pos.x, out.z - pos.z) } }];
};
const OUTSIDE: Record<string, (b: BuildingPlacement) => VenueCounter[]> = { zone_auto_lilas: front('vendeur', 'voiture'), fonderies_casse_bureau: front('guichet', 'epave', 1) };

export function buildVenues(buildings: readonly BuildingPlacement[]): { venues: VenueDef[]; towers: TowerDef[] } {
  const venues: VenueDef[] = [], towers: TowerDef[] = [], at = new Map(buildings.map((b) => [b.id, b]));
  for (const [id, { kind, name, hours, indoor, staff, clients, guards, dealerId }] of Object.entries(VENUES)) {
    const b = at.get(id);
    if (!b || (indoor ? !hasPlan(id) : !OUTSIDE[id])) continue;
    venues.push({ id, kind, name, hours, indoor, outside: OUTSIDE[id]?.(b) ?? [], staff, clients, guards, ...(dealerId && { dealerId }) });
    if (indoor) towers.push(venueTower(b));
  }
  return { venues, towers };
}
