/**
 * La barrière du port de commerce : ouverte ou fermée, et ce qui en dépend. `port.ts` la commande. L'état est dans `traffic.memo` :
 * `barriere` (1 : elle s'ouvre ou est ouverte), `barriereA` (début du mouvement). Absents : fermée.
 */
import { clamp, rectCenter } from '../query';
import type { GameState, MapDef, MapObject } from '../types';

const ASSET = 'barriere_levante';
/** Durée du mouvement, en secondes. */
const LIFT = 2;
const gates = new WeakMap<MapDef, MapObject | null>();
/** La barrière posée sur la carte, ou null. */
export function gateOf(map: MapDef): MapObject | null {
  let gate = gates.get(map);
  if (gate === undefined) gates.set(map, (gate = map.objects.find((o) => o.asset === ASSET) ?? null));
  return gate;
}

/** Ce que le dessin et le son lisent. */
export interface PortGate {
  /** `MapObject.id` de la barrière. */
  objectId: string;
  /** De 0, fermée, à 1, bras levé (80 degrés sur Z). Déjà progressif : à poser tel quel. */
  open: number;
  /** Le bras bouge : il monte ou il descend. null : immobile. */
  moving: 'monte' | 'descend' | null;
}
/** V5. La barrière du port. null : la carte n'en a pas. Lecture seule. */
export function portGate(state: GameState, map: MapDef): PortGate | null {
  const gate = gateOf(map);
  if (!gate) return null;
  const open = openness(state), up = state.traffic.memo.barriere === 1;
  return { objectId: gate.id, open, moving: up ? (open < 1 ? 'monte' : null) : open > 0 ? 'descend' : null };
}
export function openness({ time, traffic: { memo } }: GameState): number {
  if (typeof memo.barriereA !== 'number') return 0;
  const t = clamp((time.now - memo.barriereA) / LIFT, 0, 1);
  return memo.barriere === 1 ? t : 1 - t;
}
/** Le bras est tout en haut : une voiture passe dessous. */
export const isGateUp = (state: GameState): boolean => state.traffic.memo.barriere === 1 && openness(state) >= 1;
/** Lève ou baisse le bras. En plein mouvement, il repart d'où il est. */
export function moveGate({ time, traffic: { memo } }: GameState, up: boolean): void {
  if ((memo.barriere === 1) === up) return;
  const open = openness({ time, traffic: { memo } } as GameState);
  memo.barriere = up ? 1 : 0;
  memo.barriereA = time.now - LIFT * (up ? open : 1 - open);
}
/** Case de la barrière. */
export function inGate(map: MapDef, cx: number, cz: number): boolean {
  const r = gateOf(map)?.rect;
  return r !== undefined && cx >= r.cx && cx < r.cx + r.w && cz >= r.cz && cz < r.cz + r.d;
}
export const gateCenter = (gate: MapObject) => rectCenter(gate.rect);
