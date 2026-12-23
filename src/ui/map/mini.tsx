/** Mini-carte permanente. */
import { districtAt } from '../../core/query';
import type { DistrictId, GameState } from '../../core/types';
import { CITY, DISTRICTS } from '../../data';
import { keyLabel } from '../keyboard';
import { activeTeam, selected } from '../orders';
import { store, useGame } from '../store';
import { MapCanvas } from './canvas';

/** Quartier de l'équipe, ou de la planque. */
export function currentDistrict(s: GameState): DistrictId {
  const { map } = store.api;
  const lead = s.mission && (selected()[0] ?? activeTeam()[0]);
  return lead ? districtAt(map, lead.pos) : map.streets[s.mission?.streetId ?? map.hideout.streetId].districtId;
}
export function MiniMap() {
  const s = useGame((x) => `${currentDistrict(x)}${x.city.weather.current}${x.city.weather.next}${x.time.now >= x.city.weather.changesAt}`);
  const { current, next, changesAt } = s.city.weather;
  const weather = CITY.weather.types[s.time.now >= changesAt ? next : current].name;
  // Un clic en planque ouvre la grande : la petite ne fait que situer.
  return (
    <div class="mini" data-hud title={`${DISTRICTS[currentDistrict(s)].name}, ${weather.toLowerCase()}. ${keyLabel('carte')} : carte et équipe`}>
      <MapCanvas big={false} />
    </div>
  );
}
