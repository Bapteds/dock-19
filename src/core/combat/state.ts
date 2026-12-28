/** Mémoire de combat des unités et petites aides partagées. Propriétaire : dev-combat. */
import { WEAPONS, type WeaponData } from '../../data';
import { PLAYER_ID, type AccessoryId, type EntityId, type Faction, type MissionState, type Order, type RejectReason, type SimContext, type Unit } from '../types';

/** Action longue en cours. La recharge continue en marchant, les autres se font sur place. */
export type Act = 'recharge' | 'soigne' | 'fouille' | 'lance' | 'monte';

/** Forme de `Unit.memo` : JSON plat, écrit seulement par `combat`. */
export interface UnitMemo {
  act: Act | null;
  /** Une recharge est demandée, elle commence au prochain pas. */
  reload: boolean;
  /** S'est déplacée au dernier pas. */
  moving: boolean;
  /** Balles déjà tirées dans la rafale. */
  burst: number;
  /** Dernier tir ou coup, pour l'animation. */
  shotAt: number;
  /** Jusqu'à cet instant : le stress ne redescend pas et l'homme reste sur ses gardes. */
  dangerUntil: number;
  /** Prochain `unit_suppressed` permis. */
  suppressedAt: number;
  panic: boolean;
  /** Il se reprend au plus tard à cet instant, même sous le feu. */
  panicUntil: number;
  /** Aucun abri : il court vers la sortie. */
  panicExit: boolean;
  increvableUsed: boolean;
  lastHitBy: number | null;
  /** Civil : camp de `lastHitBy` au moment du coup. Il peut avoir quitté la carte depuis. Une voiture civile n'a que ça. */
  lastHitSide?: Faction | null;
  /** Civil qui saigne : qui l'a blessé. Un choc sans gravité reçu ensuite n'en fait pas le coupable. */
  bledBy?: number | null;
  bledSide?: Faction | null;
  /** V3. À terre pendant une sortie du personnage : relevé sans trousse, comme lui. Absent : non. */
  comrade?: boolean;
  /** Ordre `tirer` : dernière fois que la cible était en vue. */
  seenAt: number;
  repathAt: number;
  stuck: number;
  /** Prochain point de son chemin, et au plus près où il en est arrivé. Absent : il n'a pas encore marché. */
  nearX?: number; nearZ?: number; near?: number;
  /** Fin du tir de suppression ; 0 = pas commencé. */
  suppressEnd: number;
  /** Destination demandée, avant répartition. */
  reqX: number; reqZ: number;
  /** Molotov en vol ; flyAt = 0 : aucun. */
  flyX: number; flyZ: number; flyAt: number;
  /** Ce qui vole. Absent : un molotov. */
  flyKind?: AccessoryId;
  /** Étage où elle tombera (`Vec2.level`). Absent : la rue. */
  flyLevel?: number;
}

export function newMemo(): UnitMemo {
  return {
    act: null, reload: false, moving: false, burst: 0, shotAt: -1, dangerUntil: 0, suppressedAt: 0,
    panic: false, panicUntil: 0, panicExit: false, increvableUsed: false, lastHitBy: null, seenAt: 0, repathAt: 0, stuck: 0,
    suppressEnd: 0, reqX: 0, reqZ: 0, flyX: 0, flyZ: 0, flyAt: 0,
  };
}
/** V3. Homme sorti avec le personnage. Ni lui, ni une équipe à distance (`manId` null), ni une balade sans lui. */
export function isComrade(m: MissionState, u: Unit): boolean {
  return m.sortie?.player === true && u.faction === 'equipe' && u.manId !== null && u.manId !== PLAYER_ID;
}
export function mem(u: Unit): UnitMemo {
  return u.memo as unknown as UnitMemo;
}

/** Sans allocation, contrairement à `unitById`. */
export function findUnit(m: MissionState, id: EntityId | null): Unit | null {
  if (id === null) return null;
  for (const u of m.units) if (u.id === id) return u;
  return null;
}

/** Le même, changement d'étage compris : dans `homes.trips` on n'est ni mort ni enfui, seulement ailleurs. */
export function findPerson({ state }: SimContext, m: MissionState, id: EntityId | null): Unit | null {
  return findUnit(m, id) ?? state.homes.trips?.find((t) => t.unit.id === id)?.unit ?? null;
}

export function outOfAmmo(u: Unit): boolean {
  return !WEAPONS[u.weapon.id].melee && u.weapon.ammo + u.weapon.reserve <= 0;
}
/** Arme réellement utilisable : à court de munitions, il reste les poings. */
export function weaponOf(u: Unit): WeaponData {
  return outOfAmmo(u) ? WEAPONS.poings : WEAPONS[u.weapon.id];
}

export function setAct(u: Unit, act: Act, duration: number): void {
  mem(u).act = act;
  u.actionLeft = duration;
  u.actionTotal = duration;
}
export function clearAct(u: Unit): void {
  mem(u).act = null;
  u.actionLeft = 0;
  u.actionTotal = 0;
}
/** Un nouvel ordre coupe un soin ou une fouille, jamais une recharge. */
export function interruptAct(u: Unit): void {
  if (mem(u).act !== 'recharge') clearAct(u);
}

export function endOrder(u: Unit): void {
  u.order = null;
  u.path.length = 0;
  interruptAct(u);
}
export function failOrder(ctx: SimContext, u: Unit, reason: RejectReason): void {
  const order: Order | null = u.order;
  endOrder(u);
  if (order) ctx.emit({ type: 'order_failed', unitId: u.id, order, reason });
}

/** Pas encore repérés : on se déplace sans courir. */
export function isQuiet(m: MissionState): boolean {
  return m.stage === 'approche';
}
/** L'unité n'a pas compris qu'on l'attaque : le premier coup au contact est plus sûr. */
export function isUnaware(u: Unit): boolean {
  return u.ai !== null && (u.ai.mode === 'calme' || u.ai.mode === 'mefiant');
}
