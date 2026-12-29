/** Propriétaire : dev-monde. Signatures fixées par docs/ARCHITECTURE.md. */
import { POLICE, STREETS } from '../../data';
import { canPay, spend } from '../economy';
import { civicOf, noCost } from '../query';
import { DISTRICT_IDS, SHOP_IDS, SITE_IDS, STREET_IDS, type Cost, type GameState, type MapDef, type RejectReason, type SimContext, type WorldCommand } from '../types';
import { CITY } from './city';
import { checkExtract, checkStart, extract, startMission, stepMission, stepStreets } from './missions';
import { DISTRICT_PLAN } from './plan';
import { addHeat, stepHeat } from './police';
import { stepShops } from './shops';
import { warmGrid } from './geometry';
import { warmBases } from './sector';
import { stepHomes } from './home';
import { stepRacketeering } from './racket';
import { stepRemoteResults } from './remote';
import { stepClashes } from './turf';
import { applyActionCommand, checkActionCommand } from './actions';
import { applySortieCommand, checkSortieCommand } from './sortie';

// Requêtes de géométrie. Toutes tiennent compte de `mission.props` et `mission.containers`.
export { coverAgainst, coverAt, findCover, findPath, footing, gridCell, isWalkable, neighbours, lineOfSight, stopsShot } from './geometry';
/**
 * Pour les autres modules de `src/core`. `addHeat` : seule façon de changer la jauge. `spawnEnemy` : crée une unité hors
 * équipe et l'ajoute à la mission. `roomFor` : places libres sous le plafond de 30 unités debout.
 */
export { addHeat, patrolOut, seenByPolice } from './police';
export { EVENT_GRACE, removeProps } from './population';
export { isSiteGuard } from './sites';
/** Objets chargés dans la camionnette de l'équipe, pour l'interface. */
export { cargoOf } from './prizes';
/** Combien d'hommes une rue oppose vraiment, et ce qu'elle vaut, pour l'interface. */
export { backupCount, crowdMen, streetDifficulty, streetFoes, type Foes } from './reserve';
export { isGuest, roomFor, spawnEnemy } from './spawn';
export { endOuting, objectiveText } from './missions';
/** `lotOf` : le local à business d'une rue, null dans les quartiers neufs. Ville ouverte. `placesOf` : lieux où agir, pour l'interface. `checkOnSite` : un business se gère-t-il d'ici ? Pour `sim`. */
export { checkOnSite, lotOf, newFronts, placesOf } from './sortie';
/** V3. Sortie du personnage, pour `player`. */
export { checkOuting, startOuting } from './sortie';
/** V3. Cambriolages et intérieurs. `interiorOf` et `needleAt` : aussi pour le rendu, `npc` et l'interface. */
export { applyHomeCommand, checkHomeCommand, floorInteractions, homeById, homeFacts, homeInteractions, interiorOf, needleAt, newHomes, type HomeFacts } from './home';
/**
 * Vague 5. Appartements : `homeDef` est `homeById` sur la ville. `homeState` se lit, `marksOf` s'écrit. `fromHome` et `toHome` : du plan de l'immeuble à la carte
 * et retour. `streetHomesOf` : à lire à la place de `map.homes`, qui ignore les maisons des quartiers neufs. `startTrip` : seule façon de changer d'étage sans le personnage. Voir docs/grande-carte/ETAT-IMMEUBLES.md.
 */
export { flatsOf, fromHome, holdDoor, housesOf, isHouse, homeDef, homeState, inHome, marksOf, passageOf, startTrip, streetHomesOf, toHome, towerDoor } from './home';
/**
 * Lieux de tous les jours, voir docs/grande-carte/ETAT-LIEUX.md. `isVenueOpen` : la seule source des heures. `counterNear` : comptoir à portée. `venueState` se lit,
 * `venueMarks` s'écrit. `use_venue` passe par `checkVenueCommand` et `applyVenueCommand`.
 */
export { applyVenueCommand, checkVenueCommand, counterNear, isVenueOpen, venueAt, venueById, venueMarks, venueShops, venueState, type UseVenue } from './venue';
/** V3. Missions à distance, pour `combat/remote` et l'interface : lieu, nom, places de départ en temps réel. */
export { isTargeted, remotePlace, remoteSpots, type RemotePlace } from './remote';
/** V3. Racket suivi. `fairDues` : la somme juste, pour l'interface aussi. */
export { applyShakedown, checkShakedown, fairDues } from './racket';

/** Téléphone, pour `phone` seulement. Venues : dans la ville et hors d'elle. Scènes des appels, radio de police. */
export { checkArrival, endArrival, meetingSpot, startArrival, startVisitor, type Arrival } from './arrivals';
/** `hasScene` : cet événement se joue dans la rue. `openTrap` : le piège d'un rendez-vous (`Deal.trap`) se referme. */
export { closeIncident, hasScene, incidentResult, openIncident, openTrap, policeCalls } from './phone';

/** Vrai si deux places ne sont pas au même niveau : pont et dessous, étages d'un immeuble, rue. */
export { apart } from './deck';
/**
 * Police et secours par moitié de ville. `nearestBase(map, kind, to)` : la base la plus proche par les rues et ses secondes de route ; `timeFrom` : celles d'une
 * base donnée ; `basesOf(map.roads)` : toutes, dans un ordre fixe. Aucune ne cherche de trajet : appelables à tout moment.
 */
export { isCountry, nearestBase, timeFrom } from './sector';
export { basesOf, type BaseDef, type BaseKind } from './lines/bases';
/** Voitures rangées et leur place, planque et biens : ce que le rendu dessine est ce qui bouche la grille. */
export { parkedCars, type ParkedCar } from './garages';
/** V4. Commissariat, tribunal, prison. `doorState` : la porte d'une maison vue de dehors. */
export { civicLayout, doorState, enterCivic, leaveCivic } from './civics';
/**
 * V4. Marche en ville, pour `nav`. `walkLinks(map)` : le graphe à pied complet (trottoirs, passages piétons, ruelles, cours,
 * portes), rendu tel quel par `graphOf(map, 'pied')`. `walkAccess(map, p)` : par quels nœuds y entrer ou en sortir.
 */
export { walkAccess, walkLinks } from './foot';

/**
 * Forme des rues, pour le rendu : largeurs, voies, terre-plein, voie du milieu, et chaque coin de trottoir avec son rayon. Voir
 * docs/grande-carte/RUES-V1.md. Tirée de `plan.ts`, la même pour toute la partie.
 */
/** Bord d'un croisement en ligne, reculé de `a` mètres au départ et `b` à l'arrivée : le trottoir de son coin. */
export { behind } from './lines/knots';
/** Voies proches d'un point : ne jamais parcourir `map.roads.lanes` en entier pendant le jeu. */
export { lanesAround, nearestLane, onLane, startsNear, stepsOn, type OnLane } from './lines/near';
export { beside, lineOf, nearest, pointOn, type Line } from './lines/curve';
export { ROAD_CORNERS, ROAD_SHAPES, WIDE_TURNS, type Corner as RoadCorner, type RoadShape } from './roads';

/** Ancienne sauvegarde sur une nouvelle carte : appelé par `createSim`. */
export { settlePlaces } from './settle';

export function getMap(): MapDef {
  return CITY;
}

/** Rues, coups, commerces et quartiers au premier jour. Une partie d'avant y prend ceux que la ville a gagnés depuis. */
export function newPlaces(): Pick<GameState, 'streets' | 'sites' | 'shops' | 'districts'> {
  const each = <T>(ids: readonly string[], value: (id: string) => T): Record<string, T> => Object.fromEntries(ids.map((id) => [id, value(id)]));
  return {
    streets: each(STREET_IDS, (id) => ({ owner: 'gang' as const, gang: DISTRICT_PLAN[STREETS[id].district].gang!, heldSince: null, attack: null, cratesReadyAt: 0 })),
    sites: each(SITE_IDS, () => ({ availableAt: 0, done: 0 })),
    shops: each(SHOP_IDS, () => ({ status: 'libre' as const, deal: null, until: 0, callUntil: null, nextCallAt: 0, wealth: 100, nextDueAt: 0 })),
    districts: each(DISTRICT_IDS, () => ({ reputation: 0, controlled: false, bossBeaten: false })),
  };
}
/** Remplit les champs de `world` dans un état neuf (jauge, rues, braquage). */
export function initWorld(ctx: SimContext): void {
  const { state } = ctx;
  Object.assign(state, newPlaces());
  state.heist = { availableAt: 0, done: 0 };
  state.jobs = { armoredAt: 0, deliveryAt: 0 };
  state.police = { heat: 0, level: 0, unseenFor: 0, bribesPaid: 0 };
}

/** Un pas : jauge de recherche, contre-attaques, déroulé de la mission, renforts, butin, fin de mission. */
export function stepWorld(ctx: SimContext): void {
  // Copie : nos propres événements s'ajoutent à la même liste pendant la lecture.
  const events = ctx.events.slice();
  warmBases(ctx.map);
  stepHeat(ctx, events);
  stepClashes(ctx);
  // Avant les rues : une défense réussie reprogramme l'assaut avant que son heure ne passe.
  stepRemoteResults(ctx);
  stepStreets(ctx);
  stepShops(ctx);
  stepRacketeering(ctx);
  stepHomes(ctx);
  stepMission(ctx, events);
}

/** `start_mission`, `extract`, `pay_bribe`, et les commandes de sortie. Rend la raison du refus, ou null. */
export function applyWorldCommand(ctx: SimContext, command: WorldCommand): RejectReason | null {
  const reason = checkWorldCommand(ctx.state, command);
  if (reason) return reason;
  switch (command.type) {
    case 'start_mission':
      startMission(ctx, command);
      return null;
    case 'extract':
      extract(ctx);
      return null;
    case 'pay_bribe': {
      const amount = bribeCost(ctx.state);
      if (!spend(ctx, { ...noCost(), money: amount })) return 'trop_cher';
      const { police } = ctx.state;
      police.bribesPaid++;
      addHeat(ctx, -POLICE.bribe.heatRemoved, 'pot_de_vin');
      ctx.emit({ type: 'bribe_paid', amount, heat: police.heat });
      return null;
    }
    case 'racket':
    case 'start_delivery':
      return applyActionCommand(ctx, command);
    default:
      applySortieCommand(ctx, command);
      return null;
  }
}

/** Même contrôle, sans rien changer : l'interface grise ses boutons avec. */
export function checkWorldCommand(state: GameState, command: WorldCommand): RejectReason | null {
  // V4. Au tribunal ou en prison : ni retour, ni renfort, ni affaire. Seulement `leaveCivic`.
  if (civicOf(state) !== null) return 'mauvaise_phase';
  switch (command.type) {
    case 'start_mission':
      return checkStart(state, command);
    case 'extract':
      return checkExtract(state);
    case 'pay_bribe': {
      if (!state.unlocks.includes('pot_de_vin')) return 'verrouille';
      if (state.police.heat <= 0) return 'inutile';
      const cost: Cost = { ...noCost(), money: bribeCost(state) };
      // Même bourse que `spend` : l'argent sale passe aussi.
      return canPay(state, cost, 'libre') ? null : 'trop_cher';
    }
    case 'racket':
    case 'start_delivery':
      return checkActionCommand(state, command);
    default:
      return checkSortieCommand(state, command);
  }
}

/** Prix actuel d'un pot-de-vin, en argent. */
export function bribeCost(state: GameState): number {
  return Math.round(POLICE.bribe.costBase + POLICE.bribe.costPerHeat * state.police.heat);
}
export { floorName, floorOf, ontoMap, ontoPlan, sheetLayout, sheetOf, towerById } from './sheet';
/** Mer, rivière, terrains nommés et bouts de route fermés, en polygones : pour le rendu et les cartes. */
export { inTerrain, ROAD_ENDS, SHORES, TERRAINS, type RoadEnd, type Shore, type Terrain, type TerrainKind } from './shores';
export { RESERVES } from './quarters';

// Faite une fois, au chargement : la première sortie n'a pas à l'attendre.
warmGrid(CITY);
