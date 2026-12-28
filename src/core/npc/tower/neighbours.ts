/**
 * Les voisins qui n'ont pas de corps : derrière leur porte ou sous le plancher, ils entendent. Comptés seulement quand un bruit est émis.
 * `npc.neighbours` : 0 à 1 par logement ; à 1, il appelle. Une fouille à la main s'entend, mais ne suffit jamais : seul un vrai vacarme fait venir la police.
 */
import { AI, HOMES, NPC } from '../../../data';
import { apart } from '../../world/deck';
import { angleDelta, distance, headingTo, isActive, isUpstairs, rectDistance } from '../../query';
import type { GameEvent, Mind, SimContext, Unit, Vec2 } from '../../types';
import { doorState, floorOf, homeById, ontoPlan, sheetLayout, sheetOf } from '../../world';
import { num, sees, type Scene } from '../common';
import { bodies } from '../people/scene';
import { isAsleep, isAtHome } from '../residents';
import { flatsAt, folkOf } from './names';

type Open = NonNullable<ReturnType<typeof sheetOf>>;
/** Hauteur d'un étage, en mètres : le plancher à traverser. */
const STOREY = 3;
/** Une fouille discrète inquiète jusque-là, jamais plus. */
const RUMMAGE = 0.6;
/** Le joueur est prévenu quand un voisin tend l'oreille, puis quand il est à bout. */
const WARN = [0.25, 0.6] as const;
/** Personne ne parle avec ce numéro : -2 et suivants sont les voix de `behind.ts`. */
const VOICE = -1000;
/** Bruits de tous les jours dans un immeuble. */
const USUAL: ReadonlySet<string> = new Set(['pas', 'ascenseur']);

/** Porte de ce logement, sur le palier, vraie place. */
function doorOf(open: Open, homeId: string): { pos: Vec2; floor: number } {
  const floor = Number(homeId.split('/')[1]), plan = floor === open.sheet.floor ? open.plan : sheetLayout(open.tower, floor);
  return { pos: plan.flats.find((f) => f.id === homeId)!.home.doorOutside, floor };
}
/** Quelqu'un est là pour entendre ? Tous endormis : il faut bien plus de bruit. */
function earsOf(s: Scene, open: Open, homeId: string): 'personne' | 'dort' | 'veille' {
  const { state, map } = s.ctx, out = bodies(state);
  const here = folkOf(state, map, open.tower, homeId).filter((r) => isAtHome(r, s.now) && !out.has(r.id));
  return !here.length ? 'personne' : here.every((r) => isAsleep(r, s.now)) ? 'dort' : 'veille';
}
function tell(s: Scene, open: Open, homeId: string, cause: 'bruit' | 'porte', calls: boolean): void {
  s.ctx.emit({ type: 'neighbour_heard', towerId: open.tower.id, homeId, pos: { ...doorOf(open, homeId).pos }, cause, calls });
}
/** `cap` : ce bruit-là ne fait jamais dépasser ce doute. */
function worry(s: Scene, open: Open, homeId: string, amount: number, cause: 'bruit' | 'porte', cap = 1, about = s.ctx.state.homes.active?.homeId): void {
  const { npc, now } = s, list = (npc.neighbours ??= {}), before = list[homeId] ?? 0;
  if (before >= 1) return;
  const after = Math.max(before, Math.min(cap, before + amount));
  list[homeId] = after;
  if (after >= 1 - 1e-9) {
    list[homeId] = 1;
    npc.memo[`im_appel_${homeId}`] = now + NPC.call.duration;
    noteTold(s, about);
    tell(s, open, homeId, cause, true);
    return;
  }
  const said = num(npc.memo, `im_dit_${homeId}`), step = WARN.filter((w) => after >= w).length;
  if (step <= said) return;
  npc.memo[`im_dit_${homeId}`] = step;
  tell(s, open, homeId, cause, false);
}

/** Bruits du pas précédent, à l'étage ouvert : les logements du palier et ceux du dessous. */
export function hearThroughWalls(s: Scene, open: Open, events: readonly GameEvent[]): void {
  const { neighbours: N } = HOMES.tower, { throughWall, asleepMult } = NPC.hearing, { tower, sheet } = open;
  for (const e of events) {
    const shot = e.type === 'shot';
    if (!shot && (e.type !== 'noise_made' || USUAL.has(e.cause))) continue;
    const by = shot ? e.shooterId : e.unitId, pos = shot ? e.from : e.pos, radius = shot ? AI.hearingRange * e.noise : e.radius;
    if (floorOf(pos) !== sheet.floor || s.byId.get(by ?? -Infinity)?.faction !== 'equipe') continue;
    const at = ontoPlan(tower, pos);
    for (const floor of sheet.floor > 1 ? [sheet.floor, sheet.floor - 1] : [sheet.floor]) {
      if (floor < 1) continue;
      const below = floor !== sheet.floor, plan = below ? sheetLayout(tower, floor) : open.plan;
      for (const { id, home } of plan.flats) {
        // Celui où l'on est a ses propres occupants : `mind.ts` et `behind.ts`.
        if (s.ctx.state.homes.active?.homeId === id) continue;
        const gap = Math.hypot(rectDistance(at, home.interior), below ? STOREY : 0);
        if (gap >= radius * throughWall) continue;
        const ears = earsOf(s, open, id);
        if (ears === 'personne' || (ears === 'dort' && gap >= radius * throughWall * asleepMult)) continue;
        if (shot) worry(s, open, id, 1, 'bruit');
        else worry(s, open, id, N.perNoise * (below ? N.below : N.sameFloor), 'bruit', e.type === 'noise_made' && e.cause === 'fouille' ? RUMMAGE : 1);
      }
    }
  }
}

/** Quelqu'un de l'immeuble a prévenu pour cette porte : les autres n'appellent pas à leur tour, tant que c'est récent. En secondes. */
const TOLD = 600;
const noteTold = (s: Scene, homeId: string | undefined): void => { if (homeId !== undefined) s.npc.memo[`im_su_${homeId}`] = Math.round(s.now + TOLD); };
/** Le vol est déjà connu : personne ne le découvre une seconde fois. */
const isKnown = ({ ctx: { state }, npc, now }: Scene, homeId: string): boolean => num(npc.memo, `im_su_${homeId}`) > now || state.crime.cases.some((c) => (c.homeId ?? c.buildingId) === homeId && c.status !== 'cache');

/** Rien à remarquer du palier. Serrure crochetée : la porte est poussée derrière lui tant qu'il est dedans. */
function isShut({ ctx: { state } }: Scene, homeId: string): boolean {
  const door = doorState(state, homeId);
  return door === 'fermee' || (door === 'ouverte' && state.homes.active?.homeId === homeId);
}

/** Une fois par seconde à l'étage : le doute retombe, et une porte ouverte finit par se voir du palier. */
export function stepNeighbours(s: Scene, open: Open, seconds: number): void {
  const { npc, ctx } = s, { state } = ctx, { neighbours: N } = HOMES.tower, list = npc.neighbours, { tower, sheet } = open;
  for (const id in list) {
    const floor = Number(id.split('/')[1]);
    if (floor !== sheet.floor && floor !== sheet.floor - 1) { delete list[id]; delete npc.memo[`im_dit_${id}`]; continue; }
    if (list[id] < 1) list[id] = Math.max(0, list[id] - (N.decayPerMinute * seconds) / 60);
    if (list[id] <= 0) { delete list[id]; delete npc.memo[`im_dit_${id}`]; }
  }
  const shut = flatsAt(tower, sheet.floor);
  for (const { id, open: opens } of open.plan.flats) {
    if (!opens || isShut(s, id) || isKnown(s, id)) continue;
    const witness = shut.find((o) => o !== id && (list?.[o] ?? 0) < 1 && earsOf(s, open, o) === 'veille');
    if (!witness) continue;
    if (doorState(state, id) === 'forcee') { worry(s, open, witness, seconds / N.openDoorSeconds, 'porte', 1, id); continue; }
    // Laissée ouverte : il la voit, en parle, mais n'appelle pas pour si peu.
    const key = `im_porte_${id}`, seen = num(npc.memo, key) + seconds;
    if (num(npc.memo, key) >= N.openDoorSeconds) continue;
    npc.memo[key] = seen;
    if (seen >= N.openDoorSeconds) tell(s, open, witness, 'porte', false);
  }
}

/** Appels en cours, immeuble quitté ou non. La fin passe par le même événement que ceux des habitants : `world` et `crime` l'entendent. */
export function stepCalls(ctx: SimContext, map = ctx.map): void {
  const { npc, time } = ctx.state;
  for (const key in npc.memo) {
    if (!key.startsWith('im_appel_') || time.now < Number(npc.memo[key])) continue;
    delete npc.memo[key];
    const [towerId, floor, door] = key.slice('im_appel_'.length).split('/'), tower = map.towers.find((t) => t.id === towerId);
    const flat = tower && sheetLayout(tower, Number(floor)).flats.find((f) => f.id === `${towerId}/${floor}/${door}`);
    if (!flat) continue;
    const n = num(npc.memo, 'im_voix');
    npc.memo.im_voix = n + 1;
    ctx.emit({ type: 'call_stopped', unitId: VOICE - n, pos: { ...flat.home.doorOutside }, done: true });
  }
}
export function forgetNeighbours(ctx: SimContext): void {
  const { npc } = ctx.state;
  delete npc.neighbours;
  for (const key in npc.memo) if (key.startsWith('im_dit_') || key.startsWith('im_porte_') || (key.startsWith('im_su_') && Number(npc.memo[key]) <= ctx.state.time.now)) delete npc.memo[key];
}

// ---------------------------------------------------------------------------
// Ceux que l'on croise dans le couloir
// ---------------------------------------------------------------------------

const HALF_CONE = (NPC.vision.angleDeg * Math.PI) / 360;
/** Quelqu'un passe dans le couloir : une porte ouverte qui n'est pas la sienne se remarque. */
export function noticeDoors(s: Scene, mind: Mind, u: Unit, raise: (at: Vec2) => void): void {
  if (mind.memo.porte === true || mind.residentId === null || mind.asleep || !isUpstairs(u.pos) || !isActive(u)) return;
  const { state, map } = s.ctx, open = sheetOf(state, map);
  if (!open || floorOf(u.pos) !== open.sheet.floor || (s.def && !apart(u.pos, s.def.doorOutside) && mind.residentId.startsWith(`${s.def.id}:`))) return;
  for (const { id, home, open: opens } of open.plan.flats) {
    if (!opens || mind.residentId.startsWith(`${id}:`) || isShut(s, id) || isKnown(s, id)) continue;
    const at = home.doorOutside, gap = distance(u.pos, at);
    if (gap > NPC.vision.range / 2 || (gap > NPC.vision.near && Math.abs(angleDelta(u.heading, headingTo(u.pos, at))) > HALF_CONE) || !sees(s, u.pos, at)) continue;
    mind.memo.porte = true;
    mind.memo.porteDe = id;
    raise(at);
    return;
  }
}
/** Il est allé voir : la porte est enfoncée. */
export function sawBrokenDoor(s: Scene, mind: Mind, u: Unit): boolean {
  const id = mind.memo.porteDe, { state, map } = s.ctx;
  if (typeof id !== 'string') return false;
  delete mind.memo.porteDe;
  const home = homeById(map, id), open = sheetOf(state, map);
  if (!home || !open || isKnown(s, id) || doorState(state, id) === 'fermee' || floorOf(u.pos) !== home.floor) return false;
  if (doorState(state, id) === 'forcee') { noteTold(s, id); return true; }
  tell(s, open, mind.residentId!.split(':')[0], 'porte', false);
  return false;
}
