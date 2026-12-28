/** Ce que rend chaque usage de `use_venue`, en plus du stress en moins. Propriétaire : dev-monde. Un usage absent d'ici ouvre un panneau ailleurs. */
import { PHONE, VENUES } from '../../../data';
import { clockOf, days, nextHour } from '../../city/clock';
import { checkHeal, execHeal } from '../../combat/aid';
import { clean, isStained } from '../../crime/traces';
import { gainXp } from '../../economy/men';
import { dropKey, giveKey } from '../../player/bag';
import { playerUnit } from '../../player/move';
import { distance, isActive } from '../../query';
import type { GameState, MapDef, RejectReason, SimContext, Unit, VenueGain, VenueUse } from '../../types';
import { homeById, inHome } from '../home/flats';
import { towerById } from '../sheet';
import { venueMarks, venueState } from './facts';

export interface Offer { price: number; calm: number }
interface Service {
  check?: (state: GameState, map: MapDef, venueId: string) => RejectReason | null;
  apply?: (ctx: SimContext, venueId: string, unit: Unit) => void;
}

/** Effets d'un usage sans ligne dans `gains` de `lieux.json`. Chaque effet manquant garde le sien. `food` : rien tant que la faim n'existe pas. */
const GAINS: Partial<Record<VenueUse, VenueGain>> = { danser: { calm: 20 }, entrainer: { xp: PHONE.friends.xp } };
export const gainOf = (venueId: string, use: VenueUse): VenueGain => ({ ...GAINS[use], ...VENUES[venueId].gains?.[use] });

export const SERVICES: Partial<Record<VenueUse, Service>> = {
  manger: {},
  danser: {},
  entrainer: { apply: (ctx, venueId) => { gainXp(ctx, ctx.state.player.man, 'corps_a_corps', gainOf(venueId, 'entrainer').xp ?? 0); } },
  laver: { check: (state) => (isStained(state) ? null : 'inutile'), apply: (ctx) => clean(ctx) },
  soigner: { check: (state) => (patientOf(state) ? null : 'inutile'), apply: (ctx, venueId) => treat(ctx, patientOf(ctx.state)!, gainOf(venueId, 'soigner').health) },
  chambre: {
    check: (state, map, venueId) => (venueState(state, venueId).room ? 'deja_fait' : towerById(map, venueId)?.doors?.length ? null : 'introuvable'),
    apply: (ctx, venueId) => {
      const { state, map } = ctx, homeId = `${venueId}/${towerById(map, venueId)!.doors![0]}`;
      venueMarks(state, venueId).room = { homeId, until: checkout(state.time.now) };
      giveKey(ctx, homeId);
    },
  },
};

// --- Soins ---------------------------------------------------------------------------

/** Celui qui est entré avec lui et qui va le plus mal, lui compris. */
function patientOf(state: GameState): Unit | null {
  const me = playerUnit(state);
  if (!me) return null;
  const hurt = state.mission!.units.filter((u) => u.faction === 'equipe' && u.pos.level === me.pos.level && distance(u.pos, me.pos) <= PHONE.trips.nearRange && !checkHeal(doctorFor(u), u));
  return hurt.sort((a, b) => a.hp / a.stats.maxHp - b.hp / b.stats.maxHp)[0] ?? null;
}
/** Il ne sert qu'à `combat`, qui seul écrit la vie et les blessures : jamais ajouté à la mission. */
const doctorFor = (u: Unit): Unit => ({ ...u, id: -1, manId: null, accessory: 'trousse_soins', accessoryUses: 1, order: null, path: [], pos: { ...u.pos }, memo: { act: null } });
/** Autant de gestes qu'il en faut, une seule annonce. `share` : s'arrête dès qu'il a repris cette part de sa vie. */
function treat(ctx: SimContext, u: Unit, share = 1): void {
  const mission = ctx.state.mission!, before = u.hp, enough = before + share * u.stats.maxHp, quiet: SimContext = { ...ctx, emit: () => {} };
  for (let i = 0; i < 20; i++) {
    const doctor = doctorFor(u);
    if ((i && u.hp >= enough) || checkHeal(doctor, u)) break;
    execHeal(quiet, mission, doctor, u.id);
    doctor.actionLeft = 0;
    execHeal(quiet, mission, doctor, u.id);
  }
  ctx.emit({ type: 'unit_healed', unitId: u.id, healerId: u.id, pos: { ...u.pos }, amount: u.hp - before });
}

// --- Chambre -------------------------------------------------------------------------

/** Rendre la chambre à midi. Arrivé avant l'aube : midi du jour même. Les heures de jour passent plus vite que celles de nuit : seule `nextHour` compte juste. */
const NOON = 12, DAWN = 6;
function checkout(now: number): number {
  const { hour } = clockOf(now), today = hour >= DAWN && hour <= NOON;
  return nextHour(now, NOON) + (today ? days(1) : 0);
}
/** Une fois par seconde : dans sa chambre, plus de stress. Passé midi, elle se referme dès qu'il en sort. */
export function stepRoom(ctx: SimContext, venueId: string): void {
  const { state, map } = ctx, { room } = venueState(state, venueId), home = room && homeById(map, room.homeId), me = playerUnit(state);
  if (!room) return;
  const inside = !!home && !!me && isActive(me) && inHome(map, home, me.pos);
  if (inside) { me.stress = 0; return; }
  if (room.until > state.time.now) return;
  delete venueMarks(state, venueId).room;
  dropKey(ctx, room.homeId);
  if (state.homes.sheet?.towerId === venueId) state.homes.sheet.revision++;
}
