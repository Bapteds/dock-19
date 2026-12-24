/** Témoignages et souvenirs : ce qu'un témoin a retenu, ce que la police reconnaît, qui en veut au personnage. */
import { CLOCK, NPC } from '../../data';
import DATA from '../../data/people.json';
import { V4_OPEN, angleDelta, clamp, distance, headingTo, isActive, newId, plateOf, streetAt, vehicleById } from '../query';
import {
  PLAYER_ID,
  type Description, type GameState, type Grudge, type MapDef, type Memo, type SimContext, type Unit, type Vec2, type Vehicle, type VehicleId,
} from '../types';
import { lineOfSight } from '../world';
import { personOf, tell } from './people';
import { placePos } from './people/day';
import { sightTo } from './senses';

/** Descriptions gardées par la police. Les plus effacées partent d'abord. */
const MAX_DESCRIPTIONS = 12;
/** Un visage se voit de face ou de trois quarts. */
const FACING = (100 * Math.PI) / 180;
/** Part d'une tenue seule, et d'une voiture sans plaque lue, dans un signalement. */
const OUTFIT_ALONE = 0.6, CAR_ALONE = 0.6;
/** À bord, on distingue mal qui conduit. */
const BEHIND_GLASS = 0.5;

function playerOf(state: GameState): Unit | null {
  return state.mission?.units.find((u) => u.manId === PLAYER_ID && isActive(u)) ?? null;
}
const plate = (v: Vehicle): string => plateOf(v.id);

/**
 * Note dans `memo` ce que l'on distingue du personnage depuis `from` : visage, tenue, voiture. Le même bloc-notes sert à
 * un habitant et à un passant léger. Rien n'est effacé : on retient le meilleur coup d'œil.
 */
export function noteSight(state: GameState, map: MapDef, memo: Memo, from: Vec2): void {
  const p = playerOf(state);
  if (!p) return;
  const { faceRange, outfitRange } = NPC.witness;
  const gap = distance(from, p.pos);
  if (gap > outfitRange || !lineOfSight(state, map, from, p.pos)) return;
  // Dans le noir, il faut être plus près.
  const clear = sightTo(state, map, p.pos, false, true) / NPC.vision.range;
  const car = vehicleById(state, p.vehicleId);
  if (car) {
    memo.vuAuto = `${car.model}|${car.tint}`;
    if (gap <= faceRange * clear) memo.vuPlaque = plate(car);
    return;
  }
  if (gap <= outfitRange * clear) memo.vuTenue = state.player.outfit;
  if (gap <= faceRange * clear && !state.player.masked && Math.abs(angleDelta(p.heading, headingTo(p.pos, from))) <= FACING) memo.vuVisage = true;
}

/** Il parle à la police : tout ce qu'il a retenu devient un signalement. Rien vu, rien dit. */
export function testify(ctx: SimContext, memo: Memo, pos: Vec2): void {
  const { state, map } = ctx, { npc } = state;
  const face = memo.vuVisage === true, outfit = typeof memo.vuTenue === 'string' ? (memo.vuTenue as Description['outfit']) : null;
  const [model, tint] = typeof memo.vuAuto === 'string' ? memo.vuAuto.split('|') : [];
  const vehicle: Description['vehicle'] = model
    ? { model: model as VehicleId, tint: Number(tint), plate: typeof memo.vuPlaque === 'string' ? memo.vuPlaque : null } : null;
  if (!face && !outfit && !vehicle) return;
  const description: Description = { id: newId(state), at: state.time.now, streetId: streetAt(map, pos), face, outfit, vehicle, strength: 1 };
  // Le même signalement donné deux fois n'est que rafraîchi.
  const same = (d: Description) => d.face === face && d.outfit === outfit && JSON.stringify(d.vehicle) === JSON.stringify(vehicle);
  npc.descriptions = [...npc.descriptions.filter((d) => !same(d)), description]
    .sort((a, b) => b.strength - a.strength || b.at - a.at).slice(0, MAX_DESCRIPTIONS);
  ctx.emit({ type: 'described', description: { ...description } });
}

/** Ce qu'un signalement vaut contre le personnage tel qu'il est maintenant. */
function match(state: GameState, d: Description, car: Vehicle | null): number {
  const { player } = state, { maskedMult, outfitMult } = NPC.witness;
  let person = 0;
  if (d.face) person = (player.masked ? maskedMult : 1) * (d.outfit === null || d.outfit === player.outfit ? 1 : outfitMult);
  else if (d.outfit !== null && d.outfit === player.outfit) person = OUTFIT_ALONE;
  if (car) person *= BEHIND_GLASS;
  let ride = 0;
  // Repeinte ou maquillée, la voiture n'est plus celle qu'on cherche.
  if (car && !car.disguised && d.vehicle?.model === car.model && d.vehicle.tint === car.tint) ride = d.vehicle.plate === null || d.vehicle.plate === plate(car) ? (d.vehicle.plate ? 1 : CAR_ALONE) : 0;
  return d.strength * Math.max(person, ride);
}
/** À quel point la police reconnaît le joueur maintenant, 0 à 1. Elle agit à partir de `NPC.witness.recognizeAt`. Pure. */
export function recognition(state: GameState): number {
  const { descriptions } = state.npc;
  if (!descriptions.length) return 0;
  const car = vehicleById(state, playerOf(state)?.vehicleId ?? null);
  let doubt = 1;
  for (const d of descriptions) doubt *= 1 - clamp(match(state, d, car), 0, 1);
  return 1 - doubt;
}

/** Le temps efface les visages et les rancunes. `seconds` écoulées depuis le dernier passage. */
export function fade(ctx: SimContext, seconds: number): void {
  const { npc, time } = ctx.state;
  if (npc.descriptions.length) {
    const lost = (NPC.witness.fadePerMinute * seconds) / 60;
    for (const d of npc.descriptions) d.strength = Math.max(0, d.strength - lost);
    npc.descriptions = npc.descriptions.filter((d) => d.strength > 0);
  }
  const forget = NPC.grudges.forgetDays * CLOCK.dayLength;
  if (npc.grudges.some((g) => time.now - g.at > forget)) npc.grudges = npc.grudges.filter((g) => time.now - g.at <= forget);
}

const WORST: Record<Grudge['kind'], number> = { vol: 0, menace: 1, violence: 2 };
/** Une rancune par habitant : la pire, et le visage s'il l'a vu une seule fois. */
export function addGrudge(ctx: SimContext, residentId: string, kind: Grudge['kind'], sawFace: boolean): void {
  const { npc, time } = ctx.state;
  const old = grudgeOf(ctx.state, residentId);
  npc.grudges = [...npc.grudges.filter((g) => g !== old), {
    residentId, at: time.now, kind: old && WORST[old.kind] > WORST[kind] ? old.kind : kind, sawFace: sawFace || old?.sawFace === true,
  }].slice(-NPC.grudges.max);
  const person = V4_OPEN && (kind !== 'vol' || sawFace) ? personOf(ctx.state, residentId) : null;
  if (person) {
    // Sans avoir vu son visage, il raconte ce qu'on lui a fait, pas qui. Un vol en son absence : `crime` le dira, une fois découvert.
    tell(ctx, {
      kind, personIds: [residentId], pos: placePos(person.homeId.includes('/') ? person.buildingId : person.homeId), weight: DATA.weights[kind], aboutPlayer: sawFace,
      subjectId: residentId, caseId: null,
    });
  }
}
export function grudgeOf(state: GameState, residentId: string | null): Grudge | null {
  return residentId === null ? null : (state.npc.grudges.find((g) => g.residentId === residentId) ?? null);
}
