/**
 * Téléphone, côté rue. Propriétaire : dev-monde. Appelé par `phone`, seulement si `PHONE_OPEN`.
 * Venues : `arrivals.ts` et `visitors.ts`. Lieux : `spots.ts`. Scènes des appels et pièges : `scenes.ts`. Ici, les entrées de `phone` et la radio.
 */
import { distance, isActive, streetAt, placeAt } from '../query';
import type { GameState, Incident, MissionState, PoliceCall, SimContext, StreetId, Vec2 } from '../types';
import { isPatrol } from './patrol';
import { closeScene, openScene, sceneResult } from './scenes';
import { RULES } from './visitors';
import { STREETS } from '../../data';

export { hasScene, openTrap } from './scenes';

/**
 * Met en place la scène : remplit `pos`, `streetId`, `unitIds`, et ses notes. Les gens arrivent quand le joueur est en ville et assez près.
 * Vrai aussi, sans rien créer, pour un événement sans scène (`hasScene`). Faux : pas de lieu ou pas de place, à retenter plus tard.
 */
export function openIncident(ctx: SimContext, incident: Incident): boolean {
  return openScene(ctx, incident);
}
/** Où en est la scène, une fois par pas. Pure : `stepScenes` la joue et note le résultat. Sans scène : toujours `en_cours`. */
export function incidentResult(_state: GameState, incident: Incident): 'en_cours' | 'reussite' | 'echec' {
  return sceneResult(incident);
}
/** Fini ou ignoré : ses unités repartent hors de vue. À appeler avant de retirer l'événement de la liste. */
export function closeIncident(ctx: SimContext, incident: Incident): void {
  closeScene(ctx, incident);
}

// ---------------------------------------------------------------------------
// Radio de police
// ---------------------------------------------------------------------------

/** Pas entre deux écoutes. Deux agents de la même voiture ne font qu'une ligne. */
const LISTEN = 20, TOGETHER = 12;

/** Lignes de `mission.memo.radio`, de la plus ancienne à la plus récente. */
function linesOf(mission: MissionState | null): PoliceCall[] {
  const text = mission?.memo.radio;
  if (typeof text !== 'string' || !text) return [];
  return text.split(';').flatMap((line) => {
    // Un nom de lieu peut avoir une virgule : « A3, sortie nord ».
    const [key, kind, at, ...rest] = line.split(','), streetId = rest.join(',');
    if (!streetId.startsWith('~') && !STREETS[streetId]) return [];
    // « ~Nom » : hors d'une rue à prendre.
    const id = streetId.startsWith('~') ? null : streetId;
    return { key, kind: kind as PoliceCall['kind'], at: Number(at), streetId: id, place: id === null ? streetId.slice(1) : STREETS[id].name };
  });
}
/** Note les patrouilles qui changent de rue et les appels qui partent. `policeCalls` ne les dit qu'avec retard. */
export function stepRadio(ctx: SimContext, mission: MissionState): void {
  const { state, map } = ctx, { now, tick } = state.time;
  if (tick % LISTEN) return;
  const old = linesOf(mission), lines = old.filter((l) => now - l.at <= RULES.radioKeep), at = Math.round(now * 10) / 10;
  const say = (id: string, kind: PoliceCall['kind'], pos: Vec2) => {
    const streetId = streetAt(map, pos), place = placeAt(map, pos);
    if (lines.some((l) => l.key.startsWith(`${id}/`) && (kind === 'appel' || lines.findLast((x) => x.key.startsWith(`${id}/`))!.place === place))) return;
    lines.push({ key: `${id}/${Math.round(now)}`, kind, at, streetId, place });
  };
  for (const c of state.crime.calls) if (c.kind === 'police' && c.status !== 'repart') say(`appel${c.id}`, 'appel', c.pos);
  const { police_a: due, appel_x: x, appel_z: z } = mission.memo;
  if (typeof due === 'number' && typeof x === 'number' && typeof z === 'number') say(`alerte${placeAt(map, { x, z }).replace(/[,;]/g, '')}`, 'appel', { x, z });
  const out = mission.units.filter((u) => isPatrol(mission, u) && isActive(u) && u.ai?.role !== 'secours');
  for (const u of out) if (!out.some((o) => o.id < u.id && distance(o.pos, u.pos) < TOGETHER)) say(`patrouille${u.id}`, 'patrouille', u.pos);
  if (lines.length !== old.length) mission.memo.radio = lines.slice(-4 * RULES.radioMax).map((l) => `${l.key},${l.kind},${l.at},${l.streetId ?? `~${l.place}`}`).join(';');
}
/** Ce que dit la radio : patrouilles et appels vrais, une rue et jamais une position, avec `radioLag` secondes de retard. Le plus récent d'abord, 5 au plus. Pure. */
export function policeCalls(state: GameState): PoliceCall[] {
  const { now } = state.time;
  return linesOf(state.mission).filter((l) => now - l.at >= RULES.radioLag && now - l.at <= RULES.radioKeep).reverse().slice(0, RULES.radioMax);
}
