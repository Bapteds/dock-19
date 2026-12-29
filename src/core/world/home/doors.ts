/**
 * V4. Ce qu'un cambriolage laisse derrière lui : la porte forcée ou restée ouverte, et la serrure changée une fois le vol
 * découvert. Propriétaire : dev-monde. Noté dans `homes.list`, seulement quand la V4 est ouverte.
 */
import { presentAt } from '../../npc';
import { isAtHome } from '../../npc/residents';
import { dropKey } from '../../player/bag';
import { cellCenter, toCell, V4_OPEN } from '../../query';
import { hasHomeKey } from '../../property/keys';
import { caseById } from '../../crime';
import type { Cell, DoorState, EntryWay, GameState, HomeDef, SheetLayout, SimContext } from '../../types';
import { isWalkable } from '../geometry';
import { sheetOf } from '../sheet';
import { changeLock } from './facts';
import { fromHome, homeState, isHouse, marksOf } from './flats';
import { isCurtained, mayEnter, isVenueOpen, venueOfShop } from '../venue/facts';

/**
 * La porte de cette maison, pour un visiteur sans clé. Une porte forcée le reste jusqu'à ce que l'habitant la répare. `ouverte` :
 * serrure crochetée, ou fenêtre par laquelle on est passé. Bâtiment qui n'est pas une maison : `fermee`. Pure.
 */
export function doorState(state: GameState, homeId: string): Exclude<DoorState, 'cle'> {
  return homeState(state, homeId).porte ?? 'fermee';
}

/** Passage libre du palier au logement : celui qu'on cambriole, et chez lui. */
const isPassable = (state: GameState, { id }: HomeDef): boolean => (state.homes.active?.homeId === id && state.homes.active.enteredBy !== null) || hasHomeKey(state, id) || mayEnter(state, id);
/** Portes d'appartement fermées en ce moment, pour la grille de l'étage. */
export const shutDoors = (state: GameState, plan: SheetLayout): Cell[] => [
  ...plan.flats.filter((f) => f.open && !isPassable(state, f.home)).map((f) => f.home.door), ...(plan.venue?.shops.flatMap((s) => (isCurtained(state, s) ? s.shutter : [])) ?? []),
];
/** Un bien acheté sur le palier : sa porte s'ouvre. À appeler de temps en temps. */
export function stepFlatDoors({ state, map }: SimContext): void {
  const open = sheetOf(state, map);
  if (open?.plan.flats.some((f) => f.open && !isHouse(f.home) && isPassable(state, f.home) !== isWalkable(state, map, toCell(fromHome(map, f.home, cellCenter(f.home.door)))))) open.sheet.revision++;
}

/** On est passé par là. Avec la clé, il referme derrière lui. */
export function noteEntry(ctx: SimContext, homeId: string, way: EntryWay): void {
  if (!V4_OPEN || way === 'cle') return;
  const home = marksOf(ctx.state, homeId);
  home.porte = way === 'force' || home.porte === 'forcee' ? 'forcee' : 'ouverte';
  home.porteA = ctx.state.time.now;
}
/** Vidée. Avant la V4, la serrure change aussitôt ; ensuite, quand quelqu'un s'en aperçoit. `known` : l'alarme a déjà prévenu. */
export function noteRobbery(ctx: SimContext, homeId: string, known: boolean): void {
  if (V4_OPEN && !known) marksOf(ctx.state, homeId).volA ??= ctx.state.time.now;
  else renewLock(ctx, homeId);
}
function renewLock(ctx: SimContext, homeId: string): void {
  changeLock(ctx.state, homeId);
  dropKey(ctx, homeId);
}

/** Pas entre deux regards : une seconde. */
const PERIOD = 20;

/** Un pas, partout : l'habitant qui rentre répare et découvre le vol ; un cambriolage signalé suffit aussi. */
export function stepDoors(ctx: SimContext): void {
  if (!V4_OPEN) return;
  const { state } = ctx, { time, homes } = state;
  for (const e of ctx.lastEvents) {
    if (e.type !== 'case_reported') continue;
    const file = caseById(state, e.caseId), home = file?.kind === 'cambriolage' && file.buildingId ? homes.list[file.homeId ?? file.buildingId] : undefined;
    if (home?.volA === undefined) continue;
    delete home.volA;
    renewLock(ctx, file!.homeId ?? file!.buildingId!);
  }
  if (time.tick % PERIOD) return;
  for (const id in homes.list) {
    const home = homes.list[id];
    // Signalé avant que l'équipe ne sorte : l'événement est passé quand le vol est noté.
    if (home.volA !== undefined && state.crime.cases.some((c) => (c.homeId ?? c.buildingId) === id && c.byPlayer && c.status !== 'cache'
      && (c.kind === 'cambriolage' || c.memo.vol === true) && Number(c.memo.dernier ?? c.at) >= home.volA!)) {
      delete home.volA;
      renewLock(ctx, id);
    }
    // Tant qu'on y est, personne ne répare.
    if ((home.porte === undefined && home.volA === undefined) || homes.active?.homeId === id) continue;
    if (!cameBack(ctx, id, Math.max(home.porteA ?? 0, home.volA ?? 0))) continue;
    const robbed = home.volA !== undefined;
    delete home.porte;
    delete home.porteA;
    delete home.volA;
    if (robbed) renewLock(ctx, id);
  }
}

/** Un habitant en vie est là, qui n'y était pas à cet instant ou vient de passer la porte. */
function cameBack({ state, dt }: SimContext, homeId: string, since: number): boolean {
  // Boutique d'un lieu : ceux qui y travaillent ouvrent, et s'en aperçoivent.
  const venue = venueOfShop(homeId);
  if (venue) return isVenueOpen(state, venue);
  const before = Math.max(since, state.time.now - PERIOD * dt);
  return presentAt(state, homeId).some((r) => state.npc.memo[`mort_${r.id}`] !== true && (!isAtHome(r, since) || !isAtHome(r, before)));
}
