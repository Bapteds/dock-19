/**
 * Piste d'essai, développement seulement : `?piste`, `?piste=voiture_sport`, `?piste=camion&essai=slalom`. Chargée par `game.ts` avant la première
 * partie. La carte y gagne un terrain à l'est, et la partie ne vit qu'en mémoire : la vraie sauvegarde n'est ni lue ni écrite.
 * Une nouvelle partie part en ville au volant. Console : `piste('voiture_c', 'epingle')` change de voiture et d'endroit.
 */
import { createContext, type Sim } from '../core/sim';
import { enterTrack, layTrack, TRACK_SPOTS, type TrackSpot } from '../core/traffic/piste';
import type { MapDef, VehicleId } from '../core/types';
import { VEHICLES } from '../data';
import type { SaveFile, SaveStore } from '../save';
import { SAVE_VERSION } from '../core/types';

/** Même contrat que le vrai, sans rien écrire dans le navigateur. */
function memoryStore(): SaveStore {
  const slots = new Map<string, string>(), read = (slot: string): SaveFile => JSON.parse(slots.get(slot)!);
  return {
    async list() {
      return [...slots.keys()].map((slot) => {
        const { savedAt, state } = read(slot);
        return { slot, savedAt, phase: state.phase, money: state.resources.money, dirty: 0, men: state.men.length };
      });
    },
    async load(slot) { return slots.has(slot) ? { status: 'ok', file: read(slot), migratedFrom: null } : { status: 'vide' }; },
    async save(slot, state) { slots.set(slot, JSON.stringify({ version: SAVE_VERSION, savedAt: Date.now(), state })); },
    async remove(slot) { slots.delete(slot); },
  };
}

export function openTrack(map: MapDef, getSim: () => Sim | null): { store: SaveStore; started: () => void } {
  layTrack(map);
  const query = new URLSearchParams(location.search), asked = query.get('piste') ?? '', test = query.get('essai') ?? '';
  let model: VehicleId = asked in VEHICLES ? (asked as VehicleId) : 'voiture_a', spot: TrackSpot = test in TRACK_SPOTS ? (test as TrackSpot) : 'droite';
  const place = () => { const sim = getSim(); return sim ? enterTrack(createContext(sim.state, 0), model, spot)?.id ?? null : null; };
  Object.assign(window, { piste: (m: VehicleId = model, s: TrackSpot = spot) => { model = m; spot = s; return place(); } });
  return {
    store: memoryStore(),
    started() {
      const sim = getSim();
      if (!sim) return;
      sim.dispatch({ type: 'enter_city', streetId: map.hideout.streetId, followerIds: [] });
      sim.update(0.05);
      place();
    },
  };
}
