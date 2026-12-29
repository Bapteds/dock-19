/** Lecture d'une sauvegarde brute, et passage des anciennes versions à la version courante. */
import { newCity } from '../core/city';
import { newCrowd } from '../core/crowd';
import { newRemote } from '../core/combat';
import { newContracts } from '../core/contracts';
import { MORE } from '../core/contracts/config';
import { newCrime } from '../core/crime';
import { fixUnique, newFinance, newLegacy } from '../core/economy';
import { newJustice } from '../core/justice';
import { newNav } from '../core/nav';
import { newNpc, newPeople } from '../core/npc';
import { newPhone, seedContacts } from '../core/phone';
import { idleIntent, newPlayer } from '../core/player';
import { newEstate } from '../core/property';
import { plateOf } from '../core/query';
import { createRng, seedRng } from '../core/rng';
import { newTraffic } from '../core/traffic';
import {
  BUSINESS_IDS, MILESTONE_IDS, ORIGIN, ROOM_IDS, SAVE_VERSION, SHOP_IDS, SITE_IDS, STAT_IDS,
  type GameState, type GangId, type Good, type Item, type PhotoSubject,
} from '../core/types';
import { getMap, newFronts, newHomes, newPlaces } from '../core/world';
import { AI, ECONOMY, GOODS, MILESTONES, OPEN_STREETS, STREETS } from '../data';
import { fromCompact, toCompact } from './compact';
import { dropGone } from './gone';
import { applyShifts, SHIFTS } from './shifts';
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
    fill(state.streets, ORIGIN.streets, () => ({ owner: 'gang', heldSince: null, attack: null, cratesReadyAt: 0 }));
    for (const id of ORIGIN.streets) state.streets[id].gang ??= GANG_OF[STREETS[id].district];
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
    fill(state.districts, ORIGIN.districts, (id) => ({ reputation: 0, controlled: king && id === 'banlieue', bossBeaten: king && id === 'banlieue' }));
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
        fill(mission.sortie.fronts, ORIGIN.streets, () => (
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
  // v5, carte et enquêtes. Rien n'est recalculé : ce que le joueur a, il le garde. Nouveaux blocs vides.
  4: (state) => {
    const map = getMap();
    state.city.news ??= [];
    // Il pleuvait toujours en V3 : le sol est mouillé.
    state.city.weather.wet ??= 1;
    if (state.mission?.sortie) state.mission.sortie.civic ??= null;
    for (const place of Object.values<any>(state.estate.list)) {
      place.rentShare ??= 1;
      // Un squat de la V3 servait déjà de planque : il garde l'usage, sans travaux à refaire.
      place.squat ??= place.tenure === 'squat' ? { stage: 'amenage', worksUntil: 0, power: false, occupants: 0, kept: false } : null;
      for (const tenant of [place.tenant, place.candidate]) if (tenant) { tenant.owed ??= 0; tenant.role ??= null; }
    }
    state.estate.agency ??= { active: false, since: 0 };
    // La carte de la V3 montrait tout : rien ne redevient inconnu.
    state.nav ??= { ...newNav(), allKnown: true, districts: map.districts.map((d) => d.id) };
    state.people ??= newPeople();
    state.crime ??= newCrime();
    state.justice ??= newJustice();
    state.contracts ??= newContracts();
    state.legacy ??= newLegacy();
    return state;
  },
  // v6, téléphone. Un appareil neuf ; ses hommes et les services dont il connaît l'adresse sont déjà au répertoire.
  5: (state) => {
    if (!state.phone) {
      state.phone = newPhone(state.seed, state.time.now);
      // Le répertoire regarde les relais des rues tenues, nouveaux quartiers compris : elles arrivent avant lui.
      state.streets = { ...newPlaces().streets, ...state.streets };
      // « Tout est connu » ne vaut que pour la vieille ville : sans cela, les receleurs des quartiers neufs seraient déjà au répertoire.
      nameKnown(state);
      seedContacts(state);
    }
    return state;
  },
  // v7, la grande ville. La vieille ville garde ses coordonnées : rien à déplacer.
  6: (state) => {
    const { nav } = state;
    // « La ville s'est agrandie » : dite une fois, à l'ouverture (`core/nav`, `ui/map`).
    if (nav) nav.memo.agrandie = state.time.now;
    nameKnown(state);
    // Droit acquis : la ville entière tenue avant qu'elle grandisse vaut toujours pour le prestige.
    if (state.legacy?.memo && ORIGIN.districts.every((id) => state.districts?.[id]?.controlled)) state.legacy.memo.villeTenue = true;
    return state;
  },
};
/** « Tout est connu » valait pour la vieille ville : écrit lieu par lieu, il ne dévoile pas les nouveaux quartiers. */
function nameKnown({ nav }: { nav?: GameState['nav'] }): void {
  if (!nav?.allKnown) return;
  const map = getMap(), old = new Set(map.buildings.filter((b) => b.origin).map((b) => b.id));
  nav.allKnown = false;
  nav.districts = [...new Set([...nav.districts, ...ORIGIN.districts])];
  nav.places = [...new Set([...nav.places, ...map.entrances.map((e) => e.buildingId).filter((id) => old.has(id)), ...map.civics.filter((c) => c.buildingId === null).map((c) => c.id)])];
}
const GANG_OF: Record<string, GangId> = { banlieue: 'frappes', port: 'dockers', centre: 'famille' };

/** Partout où un objet peut attendre : stock, recrues, butin, corps, bilan. Le tirage dépend de l'objet : recharger redonne le même. */
function fixItems(value: unknown, seed: number): void {
  if (!value || typeof value !== 'object') return;
  if ('unique' in value && 'base' in value && 'bonuses' in value) {
    const item = value as Item, state = seedRng(seed ^ Math.imul(item.id, 0x9e3779b1));
    fixUnique(item, createRng(() => state));
    return;
  }
  for (const inner of Object.values(value)) fixItems(inner, seed);
}

/**
 * Objets d'une version que ce jeu ne connaît pas : sans taille ni prix, un seul arrête le sac et les receleurs. Eux seuls disparaissent.
 * Un message garde son texte sans la photo, une vente en cours porte sur ce qui reste, un contrat de vol demande autre chose.
 */
function dropUnknownGoods(state: GameState): void {
  const { player, finance, homes, remote, phone } = state, gone = new Set<number>();
  const known = (list: Good[]): Good[] => list.filter((g) => g.kind in GOODS || !gone.add(g.id));
  player.bag = known(player.bag);
  finance.goods = known(finance.goods ?? []);
  for (const s of homes.active?.searches ?? []) s.goods = known(s.goods);
  for (const m of remote.missions) m.goods = known(m.goods ?? []);
  for (const { memo } of state.contracts.list) if (memo.objet !== undefined && !(String(memo.objet) in GOODS)) memo.objet = MORE.itemPool[0];
  const drawn = (s: PhotoSubject): boolean => s.type !== 'objet' || s.good in GOODS;
  phone.photos = (phone.photos ?? []).filter((p) => drawn(p.subject));
  for (const list of Object.values(phone.messages)) for (const m of list) if (m.attachment?.type === 'photo' && !drawn(m.attachment.subject)) m.attachment = null;
  for (const { terms } of gone.size ? phone.deals ?? [] : []) if (terms.type === 'vente') terms.goodIds = terms.goodIds.filter((id) => !gone.has(id));
}

/**
 * Dernière étape de toute lecture. Les touches du volant sont relâchées, sinon la voiture repart seule.
 * Contenu ajouté à la carte ou aux listes sans changer la forme de l'état : une sauvegarde de la même version le reçoit
 * vide. Une entrée qui n'existe plus reste là, sans effet.
 */
function complete(state: GameState): void {
  const map = getMap();
  const fill = <T>(target: Record<string, T>, blank: Record<string, T>) => {
    for (const id of Object.keys(blank)) target[id] ??= blank[id];
  };
  // Rues, quartiers, commerces, receleurs : ce que la carte a de plus depuis la dernière fois. Ce qu'elle n'a plus : `gone.ts`.
  const places = newPlaces();
  // Tout ce qu'ouvre un jalon déjà reçu : une rue, un coup, un service ajoutés à sa liste après coup ne seraient plus jamais donnés.
  const opened = [...ECONOMY.start.unlocks, ...OPEN_STREETS, ...MILESTONE_IDS.flatMap((id) => (state.milestones[id]?.status === 'recu' ? MILESTONES[id].unlocks : []))];
  for (const id of opened) if (!state.unlocks.includes(id)) state.unlocks.push(id);
  fill(state.streets, places.streets);
  fill(state.districts, places.districts);
  fill(state.shops, places.shops);
  fill(state.sites, places.sites);
  if (state.mission?.sortie) fill(state.mission.sortie.fronts, newFronts());
  fill(state.finance.fences, newFinance().fences);
  fill(state.homes.list, newHomes(map).list);
  fill(state.estate.list, newEstate(map).list);
  for (const id of MILESTONE_IDS) state.milestones[id] ??= { status: 'en_cours' };
  for (const id of STAT_IDS) state.stats[id] ??= 0;
  fill(state.contracts.clients, newContracts().clients);
  // V4 : champ ajouté à un bloc pendant la vague 3. Une partie d'avant le reçoit neuf, `null` compris.
  const blocks: [object, object][] = [
    [state.nav, newNav()], [state.people, newPeople()], [state.crime, newCrime()], [state.justice, newJustice()],
    [state.contracts, newContracts()], [state.legacy, newLegacy()], [state.phone, newPhone(state.seed, state.time.now)],
  ];
  for (const [block, blank] of blocks) Object.assign(block, { ...blank, ...block });
  // La dernière voiture quittée n'est ni dehors ni au garage : aucune, plutôt qu'un numéro qui ne mène à rien.
  const { lastCar } = state.traffic;
  if (lastCar && ![...state.traffic.vehicles, ...state.garage].some((v) => v.id === lastCar.vehicleId)) state.traffic.lastCar = null;
  dropUnknownGoods(state);
  fixItems(state, state.seed);
  for (const v of state.traffic.vehicles) v.input = { throttle: 0, steer: 0, brake: false };
}

/**
 * Ce qui s'écrit vraiment. La foule et la circulation ordinaire se recréent seules autour de l'équipe : elles restent
 * dehors. Voitures volées, occupées, de police, de gang, d'événement, ou avec un corps dans le coffre : gardées. Les
 * unités le sont toutes, habitants d'une maison active et hommes d'une mission à distance compris. Ne modifie pas `state`.
 */
export function toSaved(state: GameState): GameState {
  const { traffic, crowd, city, mission, npc, crime } = state;
  const named = new Set<unknown>([
    mission?.sortie?.vehicleId, ...city.events.map((e) => e.vehicleId), ...npc.bodies.map((b) => b.vehicleId),
    // Le taxi appelé, encore vide, et la dernière voiture quittée par le joueur.
    state.nav.taxi?.vehicleId, traffic.lastCar?.vehicleId,
  ]);
  // Un homme en route vers une portière doit la retrouver.
  for (const { order } of mission?.units ?? []) if (order?.type === 'monter') named.add(order.vehicle);
  // V4 : une dépanneuse en route doit retrouver son épave. Secours et voitures de contrat ont leur propre rôle, donc restent.
  const towed = crime.calls.some((c) => c.kind === 'depanneuse');
  return {
    ...state,
    traffic: {
      ...traffic,
      vehicles: traffic.vehicles.filter((v) => v.role !== 'ambiant' || v.stolen || named.has(v.id) || v.seats.some((id) => id !== null)
        || (towed && v.mode === 'epave')),
      // Des voitures arrêtées ont pu disparaître : la grille est à refaire.
      gridVersion: traffic.gridVersion + 1,
    },
    crowd: { ...crowd, walkers: [], scares: [] },
    // Aucune touche n'est enfoncée au retour. Celles du volant : `complete`, pour les anciennes sauvegardes aussi.
    player: { ...state.player, intent: idleIntent() },
    // V4 : `stepNav` retrace l'itinéraire vers la destination gardée.
    // L'annonce de la grande ville ne se redit pas, même en quittant pendant qu'elle est à l'écran.
    nav: { ...state.nav, route: null, memo: Object.fromEntries(Object.entries(state.nav.memo).filter(([k]) => k !== 'agrandie')) },
  };
}

/** Une partie prête à être rangée : version, date et état en abrégé. */
export const encode = (state: GameState): string => JSON.stringify({ version: SAVE_VERSION, savedAt: Date.now(), shifts: SHIFTS, state: toCompact(toSaved(state)) });

/** Sauvegarde écrite par une version plus récente du jeu : intacte, mais pas lisible ici. */
export class NewerVersionError extends Error {}

export interface Decoded {
  file: SaveFile;
  migratedFrom: number | null;
  /** Ce qui désignait un morceau de ville disparu, retiré ou déplacé à la lecture. */
  moved: number;
}
/** Lève une erreur si le contenu n'est pas une sauvegarde utilisable. */
export function decode(raw: string): Decoded {
  const file = JSON.parse(raw);
  const from = file?.version;
  if (!Number.isInteger(from) || !Number.isFinite(file.savedAt)) throw new Error('En-tête de sauvegarde invalide');
  if (from > SAVE_VERSION) {
    throw new NewerVersionError('Sauvegarde créée par une version plus récente du jeu : rechargez la page');
  }
  let state = fromCompact(file.state);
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
    && state.player.status && Array.isArray(state.player.weapons) && Array.isArray(state.player.bag)
    && state.npc.minds && state.finance?.fences && state.estate?.list && state.milestones && state.stats
    && Array.isArray(state.nav?.markers) && state.people?.list && Array.isArray(state.crime?.cases) && Array.isArray(state.crime.calls) && state.justice
    && state.contracts?.clients && Array.isArray(state.contracts.list) && state.legacy && Array.isArray(state.city.news)
    && Array.isArray(state.phone?.contacts) && state.phone.messages && Array.isArray(state.phone.trips)
    && (!state.mission?.sortie?.civic || getMap().civics.some((c) => c.id === state.mission.sortie.civic))
    && (state.phase === 'planque' || Array.isArray(state.mission?.units));
  if (!usable) throw new Error('Contenu de sauvegarde incomplet');
  // D'abord les champs que tout le reste suppose, puis la ville.
  complete(state);
  // Version 7 d'avant la vraie ville (quartier d'essai) : elle n'a pas la liste des reculs, et la ville a grandi pour elle aussi.
  if (from === SAVE_VERSION && !file.shifts) state.nav.memo.agrandie = state.time.now;
  const moved = applyShifts(state, getMap(), file.shifts) + dropGone(state, getMap());
  return {
    file: { version: SAVE_VERSION, savedAt: file.savedAt, state },
    migratedFrom: from < SAVE_VERSION ? from : null,
    moved,
  };
}
