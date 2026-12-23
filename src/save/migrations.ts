/** Lecture d'une sauvegarde brute, et passage des anciennes versions à la version courante. */
import { newCity } from '../core/city';
import { newCrowd } from '../core/crowd';
import { newRemote } from '../core/combat';
import { newFinance } from '../core/economy';
import { newNpc } from '../core/npc';
import { idleIntent, newPlayer } from '../core/player';
import { newEstate } from '../core/property';
import { plateOf } from '../core/query';
import { newTraffic } from '../core/traffic';
import {
  BUSINESS_IDS, DISTRICT_IDS, MILESTONE_IDS, ROOM_IDS, SAVE_VERSION, SHOP_IDS, SITE_IDS, STAT_IDS, STREET_IDS,
  type GameState, type GangId,
} from '../core/types';
import { getMap, newHomes } from '../core/world';
import { AI, DISTRICTS, STREETS } from '../data';
import type { SaveFile } from './index';

/**
 * Clé = version de départ : `MIGRATIONS[1]` transforme un état v1 en état v2. Elles s'enchaînent.
 * L'ancien état n'a plus de type, d'où le `any`.
 */
const MIGRATIONS: Record<number, (state: any) => any> = {
  // v2, ville ouverte. Une mission en cours reste une mission lancée depuis la planque : `sortie` null.
  1: (state) => {
    for (const street of Object.values<any>(state.streets)) street.cratesReadyAt ??= 0;
    if (state.mission) {
      state.mission.sortie ??= null;
      for (const unit of state.mission.units) if (unit.ai) unit.ai.streetId ??= state.mission.streetId;
    }
    if (state.report) state.report.actions ??= [];
    return state;
  },
  // v3, la ville entière. La Banlieue garde ses coordonnées : aucune position à déplacer.
  2: (state) => {
    const fill = (target: any, ids: readonly string[], value: (id: any) => unknown) => {
      for (const id of ids) target[id] ??= value(id);
    };
    const none = () => ({ money: 0, materials: 0, influence: 0, parts: 0 });
    fill(state.rooms, ROOM_IDS, () => ({ level: 0 }));
    fill(state.businesses, BUSINESS_IDS, () => ({ level: 0, streetId: null, stored: none() }));
    fill(state.streets, STREET_IDS, () => ({ owner: 'gang', heldSince: null, attack: null, cratesReadyAt: 0 }));
    for (const id of STREET_IDS) state.streets[id].gang ??= GANG_OF[STREETS[id].district];
    fill(state.milestones, MILESTONE_IDS, () => ({ status: 'en_cours' }));
    fill(state.stats, STAT_IDS, () => 0);
    for (const id of ['quai_brumes', 'boulevard_lumiere', 'racket']) if (!state.unlocks.includes(id)) state.unlocks.push(id);
    state.sites ??= {};
    fill(state.sites, SITE_IDS, () => ({ availableAt: 0, done: 0 }));
    state.shops ??= {};
    fill(state.shops, SHOP_IDS, () => ({ status: 'libre', deal: null, until: 0, callUntil: null, nextCallAt: 0 }));
    state.jobs ??= { armoredAt: 0, deliveryAt: 0 };
    // Le chef de la Banlieue vit rue de la Gare : la tenir, c'est l'avoir battu.
    const king = state.streets.rue_gare.owner === 'joueur';
    state.districts ??= {};
    fill(state.districts, DISTRICT_IDS, (id) => ({ reputation: 0, controlled: king && id === 'banlieue', bossBeaten: king && id === 'banlieue' }));
    state.garage ??= [];
    state.traffic ??= newTraffic();
    state.crowd ??= newCrowd();
    state.city ??= newCity(state.time.now);
    const { mission } = state;
    if (mission) {
      mission.smokes ??= [];
      for (const unit of mission.units) {
        unit.vehicleId ??= null;
        unit.gang ??= unit.faction === 'gang' ? 'frappes' : null;
      }
      if (mission.sortie) {
        fill(mission.sortie.fronts, STREET_IDS, () => (
          { gangMorale: AI.gangMoraleStart, reinforcements: { left: 0, nextAt: null }, deployed: false, refillAt: null }));
        mission.sortie.shopId ??= null;
        mission.sortie.vehicleId ??= null;
        mission.sortie.dropoff ??= null;
        for (const action of mission.sortie.actions) action.money ??= 0;
      }
    }
    for (const action of state.report?.actions ?? []) action.money ??= 0;
    return state;
  },
  // v4, le personnage du joueur. L'argent du clan devient de l'argent propre : il reste dans `resources.money`.
  3: (state) => {
    const map = getMap();
    const fill = (target: any, ids: readonly string[], value: () => unknown) => {
      for (const id of ids) target[id] ??= value();
    };
    fill(state.milestones, MILESTONE_IDS, () => ({ status: 'en_cours' }));
    fill(state.stats, STAT_IDS, () => 0);
    for (const man of [...state.men, ...state.recruits.map((r: any) => r.man)]) man.skills.effraction ??= { level: 1, xp: 0 };
    for (const shop of Object.values<any>(state.shops)) {
      shop.wealth ??= 100;
      shop.nextDueAt ??= 0;
    }
    for (const car of state.garage) {
      // La V2 n'avait que des voitures volées. Une voiture maquillée le reste.
      car.origin ??= 'volee';
      car.plate ??= plateOf(car.id);
      car.place ??= 'planque';
    }
    for (const unit of state.mission?.units ?? []) unit.stats.skills.effraction ??= 1;
    if (state.mission?.sortie) {
      // Une balade commencée en V2 se finit avec ses hommes seuls.
      state.mission.sortie.player ??= false;
      state.mission.sortie.squad ??= null;
    }
    for (const line of [...(state.report?.men ?? []), ...(state.mission?.report?.men ?? [])]) line.xp.effraction ??= 0;
    state.player ??= newPlayer();
    state.remote ??= newRemote();
    state.homes ??= newHomes(map);
    state.npc ??= newNpc();
    state.finance ??= newFinance();
    state.estate ??= newEstate(map);
    return state;
  },
};
const GANG_OF: Record<keyof typeof DISTRICTS, GangId> = { banlieue: 'frappes', port: 'dockers', centre: 'famille' };

/**
 * Ce qui s'écrit vraiment. La foule et la circulation ordinaire se recréent seules autour de l'équipe : elles restent
 * dehors. Voitures volées, occupées, de police, de gang ou d'événement : gardées. Ne modifie pas `state`.
 */
export function toSaved(state: GameState): GameState {
  const { traffic, crowd, city, mission } = state;
  const named = new Set<unknown>([mission?.sortie?.vehicleId, ...city.events.map((e) => e.vehicleId)]);
  // Un homme en route vers une portière doit la retrouver.
  for (const { order } of mission?.units ?? []) if (order?.type === 'monter') named.add(order.vehicle);
  return {
    ...state,
    traffic: {
      ...traffic,
      vehicles: traffic.vehicles.filter((v) => v.role !== 'ambiant' || v.stolen || named.has(v.id) || v.seats.some((id) => id !== null)),
      // Des voitures arrêtées ont pu disparaître : la grille est à refaire.
      gridVersion: traffic.gridVersion + 1,
    },
    crowd: { ...crowd, walkers: [], scares: [] },
    // Aucune touche n'est enfoncée au retour.
    player: { ...state.player, intent: idleIntent() },
  };
}

/** Sauvegarde écrite par une version plus récente du jeu : intacte, mais pas lisible ici. */
export class NewerVersionError extends Error {}

/** Lève une erreur si le contenu n'est pas une sauvegarde utilisable. */
export function decode(raw: string): { file: SaveFile; migratedFrom: number | null } {
  const file = JSON.parse(raw);
  const from = file?.version;
  if (!Number.isInteger(from) || !Number.isFinite(file.savedAt)) throw new Error('En-tête de sauvegarde invalide');
  if (from > SAVE_VERSION) {
    throw new NewerVersionError('Sauvegarde créée par une version plus récente du jeu : rechargez la page');
  }
  let state = file.state;
  for (let v = from; v < SAVE_VERSION; v++) {
    const migrate = MIGRATIONS[v];
    if (!migrate) throw new Error(`Migration absente depuis la version ${v}`);
    state = migrate(state);
  }
  const usable = Number.isFinite(state?.seed) && Number.isFinite(state.time?.tick)
    && typeof state.phase === 'string' && Array.isArray(state.men) && state.resources && state.rng
    // Une partie sans l'un de ces blocs planterait plus tard : mieux vaut la refuser ici, contenu gardé à part.
    && state.streets && state.districts && Array.isArray(state.traffic?.vehicles) && Array.isArray(state.crowd?.walkers)
    && Array.isArray(state.city?.events) && state.city.weather
    && state.player?.man && Array.isArray(state.remote?.missions) && state.homes?.list && Array.isArray(state.npc?.bodies)
    && state.finance?.fences && state.estate?.list
    && (state.phase === 'planque' || Array.isArray(state.mission?.units));
  if (!usable) throw new Error('Contenu de sauvegarde incomplet');
  return {
    file: { version: SAVE_VERSION, savedAt: file.savedAt, state },
    migratedFrom: from < SAVE_VERSION ? from : null,
  };
}
