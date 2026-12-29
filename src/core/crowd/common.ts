/** Outils communs de la foule : équipe, notes d'un passant, contexte d'un pas. */
import { CRIME, CROWD } from '../../data';
import { isHot, isTaped } from '../crime';
import { isActive, isUpstairs } from '../query';
import type { CrowdState, EntityId, GameState, MissionState, SimContext, Unit, Vec2, Vehicle, Walker, WalkSpot } from '../types';
import type { Fair } from './market';
import type { Net } from './net';

/**
 * Où en est son corps.
 * RESEAU : sur l'arête `memo.e`, vers son point `memo.i`. NOEUD : arrêté au nœud `memo.n`. APPROCHE : va s'installer.
 * PLACE : installé. RETOUR : revient de sa place au nœud. HORS : rejoint le réseau en ligne droite.
 */
export const RESEAU = 0, NOEUD = 1, APPROCHE = 2, PLACE = 3, RETOUR = 4, HORS = 5;

/** Sortie en cours. null en planque, en mission du menu et dès que le retour est décidé. */
export function townMission(ctx: SimContext): MissionState | null {
  const { mission } = ctx.state;
  return mission?.sortie && !mission.outcome ? mission : null;
}

export interface Scene { pos: Vec2; reach: number; hot: boolean }

/** Préparé une fois par pas. */
export interface Crowd {
  ctx: SimContext;
  mission: MissionState;
  crowd: CrowdState;
  net: Net;
  now: number;
  team: Unit[];
  /** Debout et à pied : on les contourne. */
  bodies: Unit[];
  /** Passants par lieu : installés, puis attendus ou installés. */
  seated: Uint8Array;
  booked: Uint8Array;
  /** Quelque chose a été ajouté au décor : barrages, voitures arrêtées. */
  cluttered: boolean;
  /** Voitures garées, abandonnées ou rangées : la grille les arrondit, on se tient à leur carrosserie. */
  cars: readonly Pick<Vehicle, 'model' | 'pos' | 'heading'>[];
  /** V4. Scènes de crime dont on n'approche pas à moins de `reach` mètres : le ruban, ou bien plus loin tant qu'on y tire (`hot`). */
  taped: readonly Scene[];
  /** Marché tout près, ou null. */
  fair: Fair | null;
}
/** Marge devant le ruban, en mètres : on s'arrête avant de le toucher. */
const TAPE_GAP = 0.6;
const TAPE = CRIME.emergency.tapeRadius + TAPE_GAP;
/** Part de son pas qui le rapproche : au-delà, il marche droit dessus. */
const ONTO = 0.5;
/** V4. Aller à `to` depuis `from` fait passer sous un ruban, ou avancer vers le milieu de la scène. Celui qui en sort passe. */
export function underTape(c: Crowd, from: Vec2, to: Vec2): boolean {
  return c.taped.some((s) => {
    const d = gap(s.pos, to), was = gap(s.pos, from);
    if (d >= s.reach || d >= was) return false;
    // Pris dans une zone de tirs, il la quitte par la rue qu'il a : de biais il passe, droit dessus non. Au ras du corps, jamais.
    return !(s.hot && was < s.reach) || d < TAPE || was - d > ONTO * gap(from, to);
  });
}
/** On tire encore tout près d'ici : personne ne s'y arrête, n'y va ni n'y arrive. */
export function underFire(c: Crowd, p: Vec2): boolean {
  return c.taped.some((s) => s.hot && gap(s.pos, p) < s.reach);
}
/** Une fois par pas, et un seul calcul par endroit : police, ambulance et inspecteur y ont chacun leur appel. */
export function scenesOf(state: GameState): Scene[] {
  const list: Scene[] = [], { fire } = CRIME.emergency;
  for (const call of state.crime.calls) {
    if (isUpstairs(call.pos)) continue;
    let scene = list.find((s) => gap(s.pos, call.pos) < 1);
    if (scene?.hot) continue;
    const hot = isHot(state, call), taped = isTaped(state, call);
    if (!hot && !taped) continue;
    if (!scene) list.push(scene = { pos: call.pos, reach: 0, hot: false });
    scene.hot = hot;
    scene.reach = hot ? fire.range : TAPE;
  }
  return list;
}

export function num(w: Walker, key: string): number {
  const v = w.memo[key];
  return typeof v === 'number' ? v : 0;
}
export function gap(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}
export function teamGap(c: Crowd, p: Vec2): number {
  let best = Infinity;
  for (const u of c.team) best = Math.min(best, gap(u.pos, p));
  return best;
}
/** Quartier, rue, lieu : la capacité dépend du genre. */
export function capacity(kind: WalkSpot['kind']): number {
  return kind === 'groupe' ? 4 : kind === 'porte' ? 3 : kind === 'arret' ? 2 : 1;
}
export const isMoving = (w: Walker) => w.action === 'marche' || w.action === 'fuit';
export const isCalm = (w: Walker) => w.fear < CROWD.fear.watchAt && w.memo.peur !== true;

/** Ceux qui sont debout, sinon ceux qui gisent : la rue continue de vivre autour d'eux. */
export function teamOf(mission: MissionState): Unit[] {
  const team = mission.units.filter((u) => u.faction === 'equipe' && u.life !== 'parti');
  const standing = team.filter(isActive);
  return standing.length ? standing : team;
}
export function fromTeam(c: Crowd, id: EntityId | null): boolean {
  return id !== null && c.mission.units.some((u) => u.id === id && u.faction === 'equipe');
}
