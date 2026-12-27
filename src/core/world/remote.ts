/**
 * Missions d'équipe à distance, côté ville : où sont les cibles, et ce que leur issue y change.
 * `combat/remote` décide des envois et de l'issue. Argent, influence, hommes et recherche ne se règlent pas ici.
 */
import { MISSIONS, SHOPS, STREETS } from '../../data';
import { rectCenter, placeOf, nearestStreet } from '../query';
import type { EventOf, GameState, HomeLevel, RemoteKind, RemoteTarget, SimContext, StreetId, Vec2 } from '../types';
import { CITY } from './city';
import { homeDef } from './home/active';
import { noteEntry } from './home/doors';
import { markRobbed, scout } from './home/facts';
import { layoutOf } from './home/interior';
import { captureStreet, scheduleAttack } from './missions';
import { payDues } from './racket';
import { shopById } from './shops';
import { endAction } from './sortie';

const sameTarget = (a: RemoteTarget, b: RemoteTarget): boolean => (a.type === 'rue' ? b.type === 'rue' && a.streetId === b.streetId
  : a.type === 'commerce' ? b.type === 'commerce' && a.shopId === b.shopId : b.type === 'maison' && a.homeId === b.homeId);

/**
 * Une équipe est partie sur cette cible, ou y travaille. Au retour, seulement si elle a réussi : son résultat ne compte
 * qu'à `team_done`, il ne faut pas perdre la rue entre-temps. `live` : seulement si elle se bat sous les yeux du joueur.
 */
export function isTargeted(state: GameState, target: RemoteTarget, kind: RemoteKind, live = false): boolean {
  return state.remote.missions.some((m) => m.kind === kind && sameTarget(m.target, target) && (!live || m.live)
    && (m.phase === 'trajet' || m.phase === 'action' || (m.phase === 'retour' && m.outcome === 'reussite')));
}

export interface RemotePlace { target: RemoteTarget; name: string; pos: Vec2; /** Sa rue à prendre, ou la plus proche. */ streetId: StreetId; level: HomeLevel | null }

/** Où aller, et comment ça s'appelle. Pure. */
export function remotePlace(target: RemoteTarget): RemotePlace | null {
  if (target.type === 'rue') {
    const street = CITY.streets[target.streetId];
    return street ? { target, name: STREETS[target.streetId].name, pos: rectCenter(street.captureZone), streetId: target.streetId, level: null } : null;
  }
  if (target.type === 'commerce') {
    const shop = shopById(target.shopId);
    return shop && { target, name: SHOPS[shop.id].name, pos: { ...shop.door }, streetId: shop.streetId, level: null };
  }
  const home = homeDef(target.homeId);
  return home && {
    target, name: `${home.kind === 'commerce' ? 'Boutique' : 'Maison'}, ${placeOf(CITY, { streetId: home.streetId, pos: home.doorOutside })}`, pos: { ...home.doorOutside },
    streetId: home.streetId ?? nearestStreet(CITY, home.doorOutside), level: home.level,
  };
}

/** Points souhaités quand la scène passe en temps réel. `spawnEnemy` et `freeSpot` corrigent une case prise. Pure. */
export function remoteSpots(target: RemoteTarget): { team: Vec2[]; enemies: Vec2[] } {
  const place = remotePlace(target);
  if (!place) return { team: [], enemies: [] };
  const street = CITY.streets[place.streetId], around = (p: Vec2) => [-3, -1, 1, 3].map((dx) => ({ x: p.x + dx, z: p.z }));
  if (target.type === 'rue') return { team: around(rectCenter(street.playerSpawn)), enemies: street.enemySpawns.map((p) => ({ ...p })) };
  const home = target.type === 'maison' ? homeDef(target.homeId) : null;
  return { team: around(place.pos), enemies: home ? layoutOf(home).spots.map((s) => ({ ...s.pos })) : around(place.pos) };
}

/** Retour d'une équipe : seule une réussite change la ville. Un échec en défense rend simplement l'heure à l'assaut. */
export function stepRemoteResults(ctx: SimContext): void {
  for (const e of ctx.events.slice()) if (e.type === 'team_done' && e.outcome === 'reussite') settle(ctx, e);
}

function settle(ctx: SimContext, e: EventOf<'team_done'>): void {
  const { state } = ctx, team = state.remote.missions.find((m) => m.id === e.missionId);
  if (!team) return;
  const { kind, target } = team;
  if (target.type === 'rue') {
    const street = state.streets[target.streetId];
    if (kind === 'attaquer' && street.owner !== 'joueur') {
      const { mission } = state;
      // Le joueur prenait cette rue lui aussi : son action s'arrête sur cette victoire.
      if (mission?.sortie && mission.kind === 'prise' && mission.streetId === target.streetId) endAction(ctx, mission, 'victoire');
      else {
        captureStreet(ctx, target.streetId);
        const front = mission?.sortie?.fronts[target.streetId];
        if (front) Object.assign(front, { deployed: false, refillAt: null });
      }
    } else if (kind === 'defendre' && street.owner === 'joueur') {
      scheduleAttack(ctx, target.streetId, ctx.rng.range(...MISSIONS.defense.interval));
      ctx.emit({ type: 'street_defended', streetId: target.streetId });
    }
  } else if (target.type === 'commerce') {
    if (kind === 'racketter') payDues(ctx, target.shopId, e.money);
  } else if (kind === 'surveiller') scout(ctx, target.homeId, 1);
  // Le joueur y est entré entre-temps : la fermeture de la maison s'en charge.
  else if (kind === 'cambrioler' && state.homes.active?.homeId !== target.homeId) {
    markRobbed(ctx, target.homeId);
    noteEntry(ctx, target.homeId, 'force');
  }
}
