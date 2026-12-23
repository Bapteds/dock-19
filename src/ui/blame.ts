/** Qui a fait quoi au personnage : qui l'a mis à terre et où, qui a donné l'alerte. */
import { distance, isActive, streetAt } from '../core/query';
import type { EnemyId, GameEvent, GameState, Unit } from '../core/types';
import { ENEMIES, STREETS, TRAFFIC } from '../data';
import { hero } from './direct';
import { store } from './store';

const WHO: Partial<Record<EnemyId, string>> = {
  frappe: 'Une petite frappe', agent: 'Un policier', agent_pompe: 'Un policier', epicier: 'L\'épicier',
  intervention: 'Un homme de l\'intervention', intervention_bouclier: 'Un homme de l\'intervention',
};
const WOMEN: Partial<Record<EnemyId, string>> = { passant: 'Une passante', habitant: 'Une habitante', commercant: 'Une commerçante' };
/** « Un passant », « Un docker », « Le Parrain » : prêt à commencer une phrase. */
function who(u: Unit): string {
  if (!u.enemy) return u.name;
  const { name } = ENEMIES[u.enemy];
  if (name.startsWith('Le ')) return name;
  return (u.model.startsWith('passante') && WOMEN[u.enemy]) || WHO[u.enemy] || `Un ${name.charAt(0).toLowerCase()}${name.slice(1)}`;
}

// --- À terre -----------------------------------------------------------------------------

let fall: { state: GameState; what: string; street: string } | null = null;
/** « Un passant t'a mis à terre », et la rue. null : chute d'une partie rechargée, on ne sait plus. */
export const fallOf = (s: GameState): { what: string; street: string } | null => (fall?.state === s ? fall : null);

/** `at` : place de sa chute dans `events`. Ce qui l'a touché en dernier vient juste avant ; sinon il saignait. */
export function noteFall(events: readonly GameEvent[], at: number, s: GameState): void {
  const e = events[at]!;
  if (e.type !== 'unit_down') return;
  const unit = (id: number | null) => s.mission?.units.find((u) => u.id === id);
  const before = events.slice(0, at), last = before.findLastIndex((x) => x.type === 'unit_hit' && x.unitId === e.unitId);
  const hit = before[last], prior = before.slice(0, Math.max(0, last));
  const by = unit(hit?.type === 'unit_hit' ? hit.attackerId : e.killerId);
  const car = prior.at(-1);
  let what = by ? (by.id === e.unitId ? 'Tu t\'es mis à terre tout seul' : `${who(by)} t'a mis à terre`) : hit ? 'Le choc t\'a mis à terre' : 'Tu as perdu trop de sang';
  if (car?.type === 'unit_run_over' && car.unitId === e.unitId) what = `${by?.faction === 'police' ? 'Une voiture de police' : 'Une voiture'} t'a renversé`;
  else if (hit && prior.some((x) => x.type === 'vehicle_exploded' && distance(x.pos, e.pos) <= TRAFFIC.damage.explosionRadius)) what = 'L\'explosion d\'une voiture t\'a mis à terre';
  const { name } = STREETS[streetAt(store.api.map, e.pos)];
  fall = { state: s, what, street: name.charAt(0).toLowerCase() + name.slice(1) };
}

// --- L'alerte ----------------------------------------------------------------------------

/** Ce qui vient de donner l'alerte, dans l'ordre où le jeu l'a compris. null : rien de précis à dire. */
export function alertCause(events: readonly GameEvent[], s: GameState): string | null {
  const me = hero(s), unit = (id: number | null) => s.mission?.units.find((u) => u.id === id);
  if (!me) return null;
  for (const e of events) {
    switch (e.type) {
      case 'enemy_spotted': {
        const by = unit(e.spotterId), seen = unit(e.unitId);
        if (!by || !seen || by.faction === 'civil') break;
        const guard = by.faction === 'gang' && !ENEMIES[by.enemy!].boss && (by.ai?.role === 'garde' || by.ai?.role === 'patrouille');
        return `${guard ? 'Un garde' : who(by)} ${seen === me ? 't\'a vu' : `a vu ${seen.name.split(' ')[0]}`}`;
      }
      case 'witness_reported': { const by = unit(e.unitId); return `${by ? who(by) : 'Un témoin'} a prévenu la police`; }
      case 'crowd_reported': return 'Un passant a prévenu la police';
      case 'shot': {
        const by = unit(e.shooterId);
        return by === me ? 'Tu as tiré' : by && e.targetId === me.id ? `${who(by)} te tire dessus` : 'Des coups de feu tout près';
      }
      case 'melee': {
        if (e.targetId === null) break;
        const by = unit(e.attackerId);
        return by === me ? 'Tu as frappé' : by && e.targetId === me.id ? `${who(by)} t'attaque` : 'Une bagarre éclate';
      }
      default:
    }
  }
  return null;
}

/** Ce garde laisse au chef sans arme une chance de partir. Notes posées par `core/ai/warn.ts`. */
export const isWarning = (s: GameState, u: Unit): boolean => u.faction === 'gang' && isActive(u) && u.ai !== null && u.ai.mode !== 'combat'
  && u.ai.memo.hostile !== true && typeof u.ai.memo.alerteA !== 'number' && Number(u.ai.memo.dehorsFin ?? -Infinity) > s.time.now;
/** Un homme du gang s'en prend déjà au chef : l'heure n'est plus aux mises en garde. */
export function isAttacked(s: GameState): boolean {
  const me = hero(s);
  return !!me && !!s.mission?.units.some((u) => u.faction === 'gang' && isActive(u) && u.order?.type === 'tirer' && u.order.targetId === me.id);
}
/** Secondes : au-delà, le garde ne le voit plus. */
const IN_SIGHT = 1;
/** On lui dit de partir et il reste : vrai jusqu'à ce qu'il s'éloigne, sorte de leur vue ou que l'un d'eux attaque. */
export function mustLeave(s: GameState): boolean {
  const me = hero(s);
  if (!me || !isActive(me) || !s.mission || isAttacked(s)) return false;
  const { x, z } = s.player.velocity, moving = Math.hypot(x, z) > 0.5;
  let warned = false;
  for (const u of s.mission.units) {
    if (!u.visible || !isWarning(s, u) || s.time.now - Number(u.ai!.memo.voitA ?? -Infinity) > IN_SIGHT) continue;
    if (!moving || x * (me.pos.x - u.pos.x) + z * (me.pos.z - u.pos.z) <= 0) warned = true;
  }
  return warned;
}
