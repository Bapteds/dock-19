/**
 * Le taxi, côté client : qui peut l'appeler, où il va, ce qu'il coûte, et où en est la course (`state.nav.taxi`). Propriétaire : dev-carte.
 * `traffic/taxi.ts` crée la voiture, la conduit et assoit les gens. Tout est dans la sauvegarde : une course rechargée continue, déjà payée.
 */
import { NAV, SHOPS, STREETS, VEHICLES } from '../../data';
import { canPay, payFrom } from '../economy/finance';
import { distance, isActive, isUpstairs, manById, noCost, rectCenter, vehicleById } from '../query';
import { callTaxi, endTaxi, freeTaxiNear, hailTaxi, rideTaxi, taxiStage } from '../traffic';
import { PLAYER_ID, type GameState, type MapDef, type NavCommand, type NavTarget, type RejectReason, type SimContext, type TaxiRide, type Unit, type Vec2 } from '../types';
import { sheetOf } from '../world';
import { isWatched, safeStop } from './curb';
import { targetPos } from './index';
import { buildingAt, districtOf, isDistrictKnown, isPlaceKnown } from './known';
import { publicAt, publicPlaces } from './public';
import { alongRoute, timeLeft } from './route';

export type TaxiCommand = Extract<NavCommand, { type: 'call_taxi' | 'take_taxi' | 'skip_ride' | 'leave_taxi' }>;
const T = NAV.taxi;
/** Plus près que ça, on y va à pied. Et une adresse donnée par un point est celle d'un lieu public à cette distance de sa porte. En mètres. */
const TOO_NEAR = 40, AT_DOOR = 4;
/** Déposé plus loin que ça de l'adresse, le nom proposé le dit : « Près de… ». */
const SAME_PLACE = 35;
/** Tout juste descendu, il n'arrête aucun taxi pendant ces secondes, ni celui qui l'a déposé avant de s'être éloigné d'autant de mètres. */
const DROPPED = T.dropped;

const cost = (price: number) => ({ ...noCost(), money: price });
/** Prise en charge, puis tant par 100 m à vol d'oiseau, avec un plafond. */
export const taxiFare = (from: Vec2, to: Vec2): number => Math.min(T.max, Math.round(T.base + (T.perHundred * distance(from, to)) / 100));
const passenger = ({ mission }: GameState): Unit | null => mission?.units.find((u) => u.manId === PLAYER_ID) ?? null;

/** Ce qui empêche toute course, quelle que soit l'adresse. */
function trouble(state: GameState, me: Unit | null): RejectReason | null {
  const { mission, police, player } = state;
  if (!mission?.sortie?.player || mission.outcome || mission.sortie.civic !== null || mission.kind !== 'sortie') return 'mauvaise_phase';
  if (!me || !isActive(me) || me.carrying !== null || player.bodyId !== null || manById(state, PLAYER_ID)?.injury?.severity === 'grave') return 'personnage_indisponible';
  return police.level > 0 || mission.stage !== 'approche' || state.time.now < Number(me.memo.dangerUntil ?? 0) ? 'pas_au_calme' : null;
}
/** Une adresse qui se donne : un lieu public, que le chauffeur connaît, un lieu découvert, un de ses hommes, ou un point d'un quartier découvert. null : jamais vue. */
function addressOf(state: GameState, map: MapDef, target: NavTarget): Vec2 | null {
  const pos = targetPos(state, map, target);
  if (!pos) return null;
  if (publicAt(map, target)) return pos;
  if (target.type === 'batiment') return isPlaceKnown(state, target.buildingId.split('/')[0]!) ? pos : null;
  if (target.type === 'homme' && manById(state, target.manId)) return pos;
  const at = buildingAt(map, pos), area = districtOf(map, pos);
  if ((at && isPlaceKnown(state, at)) || map.civics.some((c) => isPlaceKnown(state, c.buildingId ?? c.id) && distance(c.doorOutside, pos) < AT_DOOR)) return pos;
  // Loin de tout quartier, rien ne dit qu'il connaît l'endroit.
  return !at && area !== null && isDistrictKnown(state, area) ? pos : null;
}
/** Où il s'arrête pour cette adresse : devant, ou à l'entrée si un gang tient la rue. Le trajet part du taxi qui attend. null : adresse inconnue. */
function dropOf(state: GameState, map: MapDef, me: Vec2, target: NavTarget): Vec2 | null {
  const to = addressOf(state, map, target), car = state.nav.taxi ? vehicleById(state, state.nav.taxi.vehicleId) : null;
  return to && (car ? safeStop(state, map, car.pos, car.heading, to) : safeStop(state, map, me, undefined, to));
}
/** « Près de l'Allée du Stade ». */
function nearTo(name: string): string {
  const [first = '', ...rest] = name.split(' '), tail = rest.join(' ');
  if (/^(Rue|Place|Cité|Route|Ruelle|Cour|Plage|Prison|Cantine|Salle)$/.test(first)) return `Près de la ${name}`;
  if (/^(Allée|Avenue|Impasse|Esplanade|Hôpital|Hôtel|Horloger|Épicerie)$/.test(first)) return `Près de l'${name}`;
  if (/^(Quai|Boulevard|Passage|Chemin|Cours|Square|Jardin|Parc|Parvis|Stade|Tribunal|Commissariat|Kiosque|Tailleur|Fleuriste|Bar)$/.test(first)) return `Près du ${name}`;
  if (/^L['’]/.test(name)) return `Près de l'${name.slice(2)}`;
  if (/^(La|Ta|Ton)$/.test(first)) return `Près de ${first.toLowerCase()} ${tail}`;
  return first === 'Le' ? `Près du ${tail}` : first === 'Les' ? `Près des ${tail}` : `Près de : ${name}`;
}

export function checkTaxi(state: GameState, map: MapDef, c: TaxiCommand): RejectReason | null {
  const ride = state.nav.taxi, me = passenger(state);
  if (c.type === 'leave_taxi') return ride ? null : 'introuvable';
  const no = trouble(state, me);
  if (c.type === 'skip_ride') return ride?.stage !== 'roule' ? 'introuvable' : ride.skipping ? 'deja_fait' : no;
  if (no) return no;
  if (me!.vehicleId !== null) return 'personnage_indisponible';
  if (c.type === 'call_taxi') {
    if (ride) return 'deja_fait';
    if (c.vehicleId === undefined) return null;
    const car = vehicleById(state, c.vehicleId);
    if (justDropped(state, me!, c.vehicleId)) return 'pas_encore_disponible';
    if (!car || freeTaxiNear(state, car.pos, 1) !== car.id) return 'introuvable';
    return freeTaxiNear(state, me!.pos, T.reach) === car.id || distance(car.pos, me!.pos) <= T.reach ? null : 'hors_de_portee';
  }
  const car = ride && vehicleById(state, ride.vehicleId);
  if (!ride || !car) return 'introuvable';
  if (ride.stage !== 'attend') return 'pas_encore_disponible';
  if (distance(car.pos, me!.pos) > T.reach || isUpstairs(me!.pos)) return 'hors_de_portee';
  const to = dropOf(state, map, me!.pos, c.to);
  if (!to) return 'introuvable';
  if (distance(me!.pos, to) < TOO_NEAR) return 'inutile';
  return canPay(state, cost(taxiFare(me!.pos, to)), 'libre') ? null : 'trop_cher';
}

const tell = (ctx: SimContext, ride: TaxiRide, stage: TaxiRide['stage'] | 'arrive' | 'renvoye' | 'perdu'): void => {
  const at = vehicleById(ctx.state, ride.vehicleId)?.pos ?? passenger(ctx.state)?.pos;
  if (at) ctx.emit({ type: 'taxi_changed', stage, vehicleId: ride.vehicleId, pos: { ...at } });
};
/** La course est finie : tout le monde descend, la voiture repart. */
function close(ctx: SimContext, ride: TaxiRide, how: 'arrive' | 'renvoye' | 'perdu'): void {
  if (how !== 'perdu') endTaxi(ctx, ride.vehicleId);
  ctx.state.nav.taxi = null;
  delete ctx.state.nav.memo.taxiA;
  delete ctx.state.nav.memo.taxiQuitte;
  if (ride.stage === 'roule') noteDrop(ctx.state, ride.vehicleId);
  tell(ctx, ride, how);
}
/** Retient qui l'a déposé, quand et où : la touche qui le faisait descendre ne reprend pas le même taxi. */
function noteDrop(state: GameState, vehicleId: number): void {
  const me = passenger(state);
  if (me) Object.assign(state.nav.memo, { poseTaxi: vehicleId, poseA: state.time.now, poseX: me.pos.x, poseZ: me.pos.z });
}
/** Encore au pied du taxi qui vient de le déposer. */
function justDropped({ nav: { memo }, time }: GameState, me: Unit, vehicleId: number): boolean {
  if (memo.poseTaxi === undefined) return false;
  if (time.now - Number(memo.poseA) < DROPPED.seconds) return true;
  return memo.poseTaxi === vehicleId && distance(me.pos, { x: Number(memo.poseX), z: Number(memo.poseZ) }) < DROPPED.metres;
}
/** Tant qu'il est encore assis, le taxi se range : la descente compte à partir de là. La note tombe quand elle ne sert plus. */
function stepDrop(state: GameState): void {
  const { memo } = state.nav, id = memo.poseTaxi, me = passenger(state);
  if (typeof id !== 'number') return;
  if (me && me.vehicleId === id) noteDrop(state, id);
  else if (!me || !justDropped(state, me, id)) for (const k of ['poseTaxi', 'poseA', 'poseX', 'poseZ']) delete memo[k];
}
/** Mètres d'avance sur une rue de gang : il lui faut un moment pour se ranger. */
const AHEAD = 20;
/** Descendre maintenant ; devant les guetteurs d'un gang, dès qu'ils sont derrière. */
function leave(ctx: SimContext, ride: TaxiRide, me: Unit | null): void {
  const car = vehicleById(ctx.state, ride.vehicleId);
  if (ride.stage === 'roule' && car && me?.vehicleId === car.id && isWatched(ctx.state, ctx.map, car.pos, AHEAD)) ctx.state.nav.memo.taxiQuitte = true;
  else close(ctx, ride, 'renvoye');
}

/** Déjà vérifiée par `checkTaxi`. `aim` : pose la destination sur la carte. */
export function applyTaxi(ctx: SimContext, c: TaxiCommand, aim: (target: NavTarget) => void): RejectReason | null {
  const { state, map } = ctx, { nav } = state, me = passenger(state), ride = nav.taxi;
  switch (c.type) {
    case 'call_taxi': {
      const door = isUpstairs(me!.pos) ? sheetOf(state, map)?.tower.door : undefined;
      const id = c.vehicleId === undefined ? callTaxi(ctx, door ?? me!.pos) : hailTaxi(ctx, c.vehicleId) ? c.vehicleId : null;
      if (id === null) return 'trop_de_monde';
      nav.taxi = { vehicleId: id, stage: 'vient', to: null, price: 0, startedAt: state.time.now, skipping: false };
      tell(ctx, nav.taxi, 'vient');
      return null;
    }
    case 'take_taxi': {
      const car = vehicleById(state, ride!.vehicleId)!, to = { ...dropOf(state, map, me!.pos, c.to)! }, price = taxiFare(me!.pos, to);
      // Lui d'abord, puis ses hommes à portée, du plus proche au plus loin.
      const men = state.mission!.units.filter((u) => u.faction === 'equipe' && u !== me && u.manId !== null && isActive(u) && u.vehicleId === null && u.carrying === null && !isUpstairs(u.pos))
        .map((u) => ({ id: u.id, far: Math.min(distance(u.pos, me!.pos), distance(u.pos, car.pos)) })).filter((u) => u.far <= T.reach).sort((a, b) => a.far - b.far || a.id - b.id).slice(0, T.companions);
      if (!rideTaxi(ctx, car.id, [me!.id, ...men.map((u) => u.id)], to)) return 'vehicule_plein';
      // Payé seulement une fois assis.
      if (me!.vehicleId !== car.id || !payFrom(ctx, cost(price), 'libre', 'achat')) { close(ctx, ride!, 'renvoye'); return 'trop_cher'; }
      Object.assign(ride!, { stage: 'roule', to, price, startedAt: state.time.now, skipping: false });
      delete nav.memo.taxiA;
      aim(c.to);
      tell(ctx, ride!, 'roule');
      return null;
    }
    case 'skip_ride': ride!.skipping = true; return null;
    case 'leave_taxi': leave(ctx, ride!, me); return null;
  }
}

/** Un pas : il arrive, il attend, il roule, il dépose. */
export function stepTaxi(ctx: SimContext): void {
  const { state } = ctx, ride = state.nav.taxi, { now } = state.time, { memo } = state.nav;
  if (!ride) return stepDrop(state);
  const me = passenger(state), stage = state.mission ? taxiStage(state, ride.vehicleId) : null;
  if (!me || stage === null) return close(ctx, ride, 'perdu');
  if (ride.stage === 'roule') {
    if (stage === 'arrive') return close(ctx, ride, 'arrive');
    // Descendu en route, ou emmené par quelqu'un d'autre.
    if (me.vehicleId !== ride.vehicleId) return close(ctx, ride, 'renvoye');
    if (state.nav.memo.taxiQuitte) return leave(ctx, ride, me);
    // Un ennui : le temps reprend son cours.
    if (ride.skipping && trouble(state, me)) ride.skipping = false;
    return;
  }
  if (ride.stage === 'vient') {
    if (stage === 'attend') {
      ride.stage = 'attend';
      memo.taxiA = now;
      tell(ctx, ride, 'attend');
    } else if (now - ride.startedAt > T.wait) close(ctx, ride, 'renvoye');
  } else if (now - Number(memo.taxiA ?? ride.startedAt) > T.wait) close(ctx, ride, 'renvoye');
  else prepare(state, ctx.map, ride, me.pos);
}

/** Secondes de jeu à passer en accéléré, 0 sans `skip_ride`. Pour `sim` : tant qu'elle est positive, il joue `NAV.taxi.steps` pas par mise à jour. */
export function rideTimeLeft(state: GameState): number {
  const { taxi, route } = state.nav, car = taxi?.skipping && taxi.stage === 'roule' ? vehicleById(state, taxi.vehicleId) : null;
  if (!car || !taxi?.to) return 0;
  // Le trajet affiché donne le temps ; sans lui, à fond et tout droit.
  return Math.max(1, route?.mode === 'voiture' ? timeLeft(route, alongRoute(route, car.pos).at) : distance(car.pos, taxi.to) / VEHICLES.taxi.maxSpeed);
}

interface Address { target: NavTarget; name: string; rank: number; /** Grand lieu public : toujours proposé. */ main?: boolean }
/** Tout ce qui a une adresse, connu ou non. `rank` : ce qui presse d'abord, puis sa destination, chez lui, les lieux publics, les autres, ses rues. */
function everyPlace(state: GameState, map: MapDef): Address[] {
  const all: Address[] = publicPlaces(map).map(({ target, name, main }) => ({ target, name, main, rank: 4 }));
  const building = (id: string, name: string, rank: number) => all.push({ target: { type: 'batiment', buildingId: id, entranceId: null }, name, rank });
  for (const id of map.streetIds) {
    const street = state.streets[id], mine = street.owner === 'joueur';
    if (mine || state.unlocks.includes(id)) all.push({ target: { type: 'point', pos: rectCenter(map.streets[id].captureZone) }, name: STREETS[id].name, rank: street.attack?.warned ? 0 : mine ? 6 : 7 });
  }
  building(map.hideout.buildingId, 'La planque', 2);
  for (const m of state.nav.markers) all.push({ target: { type: 'repere', markerId: m.id }, name: m.note || 'Ton repère', rank: 3 });
  for (const p of map.properties) if ((state.estate.list[p.id]?.tenure ?? 'aucune') !== 'aucune') building(p.buildingId, p.name, 3);
  for (const v of map.venues ?? []) building(v.id, v.name, 5);
  for (const c of map.civics) if (c.buildingId) building(c.buildingId, c.name, 8); else all.push({ target: { type: 'point', pos: c.doorOutside }, name: c.name, rank: 8 });
  for (const s of map.shops) building(s.buildingId, SHOPS[s.id].name, 9);
  const { target } = state.nav;
  const same = (t: NavTarget) => target !== null && (t.type === 'batiment' && target.type === 'batiment' ? t.buildingId === target.buildingId : t.type === 'repere' && target.type === 'repere' && t.markerId === target.markerId);
  const known = all.find((x) => same(x.target)), open = target && publicAt(map, target);
  if (known) known.rank = 1; else if (target) all.push({ target, name: open ? open.name : 'Ta destination', rank: 1 });
  return all;
}
/** Où il s'arrêterait se cherche pour toute la liste : deux adresses par pas dès qu'il attend, plutôt que toutes d'un coup à l'ouverture de la fiche. */
let ready: { ride: TaxiRide; left: NavTarget[] } | null = null;
function prepare(state: GameState, map: MapDef, ride: TaxiRide, me: Vec2): void {
  if (ready?.ride !== ride) ready = { ride, left: everyPlace(state, map).map((x) => x.target) };
  for (const target of ready.left.splice(0, 2)) dropOf(state, map, me, target);
}

/** Lignes de la liste, au plus. */
const LINES = 12;
/** Mètres ajoutés, pour le tri, à ce qui sert moins souvent. */
const LATER: Record<number, number> = { 7: 100, 8: 100, 9: 200 };
/**
 * Les adresses qu'il peut donner, `LINES` au plus : ce qui presse, sa destination, la planque, ses biens et ses repères, puis du plus proche au plus loin.
 * Les grands lieux publics y sont toujours. Là où il est déjà, rien.
 */
export function taxiPlaces(state: GameState, map: MapDef): { target: NavTarget; name: string; price: number; reason: RejectReason | null }[] {
  const from = passenger(state)?.pos ?? rectCenter(map.hideout.interior), seen = new Set<string>();
  const list = everyPlace(state, map).sort((a, b) => a.rank - b.rank).flatMap(({ target: to, name, rank, main }) => {
    const pos = addressOf(state, map, to), drop = pos && dropOf(state, map, from, to), key = `${pos?.x.toFixed(0)} ${pos?.z.toFixed(0)}`;
    if (!pos || !drop || seen.has(name) || (rank > 1 && seen.has(key))) return [];
    const reason = checkTaxi(state, map, { type: 'take_taxi', to });
    seen.add(key).add(name);
    if (reason === 'inutile') return [];
    return [{ to, name: distance(drop, pos) < SAME_PLACE ? name : nearTo(name), first: rank <= 3 ? rank : 4, main, far: distance(from, drop) + (LATER[rank] ?? 0), price: taxiFare(from, drop), reason }];
  }).sort((a, b) => a.first - b.first || a.far - b.far);
  // Trop de lignes : on garde ce qui presse et les grands lieux, puis les premières du reste.
  const kept = new Set(list.filter((x) => x.first <= 2 || x.main).slice(0, LINES));
  for (const x of list) if (kept.size < LINES) kept.add(x);
  return list.filter((x) => kept.has(x)).map(({ to, name, price, reason }) => ({ target: to, name, price, reason }));
}
