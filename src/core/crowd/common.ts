/** Outils communs de la foule : équipe, notes d'un passant, contexte d'un pas. */
import { CRIME, CROWD } from '../../data';
import { isActive } from '../query';
import type { CrowdState, EntityId, MissionState, SimContext, Unit, Vec2, Vehicle, Walker, WalkSpot } from '../types';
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
  /** V4. Milieu des scènes de crime tenues par la police : personne ne passe le ruban. */
  taped: readonly Vec2[];
}
/** Marge devant le ruban, en mètres : on s'arrête avant de le toucher. */
const TAPE_GAP = 0.6;
/** V4. Aller à `to` depuis `from` fait passer sous un ruban, ou avancer vers le milieu de la scène. Celui qui en sort passe. */
export function underTape(c: Crowd, from: Vec2, to: Vec2): boolean {
  return c.taped.some((p) => { const d = gap(p, to); return d < CRIME.emergency.tapeRadius + TAPE_GAP && d < gap(p, from); });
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
