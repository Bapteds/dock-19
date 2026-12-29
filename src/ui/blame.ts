/** Qui a fait quoi au personnage : qui l'a mis à terre et où, qui a donné l'alerte. */
import { distance, isActive, streetAt, placeAt } from '../core/query';
import type { EnemyId, EntityId, GameEvent, GangId, GameState, MissionKind, Unit, Vec2 } from '../core/types';
import { lineOfSight } from '../core/world';
import { COMBAT, ENEMIES, GANGS, STREETS, TRAFFIC } from '../data';
import { hero, spotted } from './direct';
import { store } from './store';
import { of } from './text';

const WHO: Partial<Record<EnemyId, string>> = {
  frappe: 'Une petite frappe', agent: 'Un policier', agent_pompe: 'Un policier', docker_pompe: 'Un homme de main', epicier: 'L\'épicier',
  intervention: 'Un homme de l\'intervention', intervention_bouclier: 'Un homme de l\'intervention',
};
const WOMEN: Partial<Record<EnemyId, string>> = { passant: 'Une passante', habitant: 'Une habitante', commercant: 'Une commerçante' };
/** Engagés par un particulier : ils ne sont d'aucun gang. */
const HIRED: ReadonlySet<EnemyId> = new Set(['garde_prive', 'tueur'] as const);
/** Le gang à citer après le nom d'un homme : le sien, sinon celui de sa rue. null : aucun, ou son nom le dit déjà. */
export function gangToName(u: Unit): GangId | null {
  if (u.faction !== 'gang' || !u.enemy || HIRED.has(u.enemy)) return null;
  const gang = u.gang ?? (u.ai?.streetId ? store.api.getState()?.streets[u.ai.streetId]?.gang : null) ?? null;
  return u.enemy === 'frappe' && gang === 'frappes' ? null : gang;
}
/** « Un passant », « Un tireur du Cercle », « Le Doyen » : prêt à commencer une phrase. */
function who(u: Unit): string {
  if (!u.enemy) return u.name;
  const { name, boss } = ENEMIES[u.enemy];
  if (boss && (u.name !== name || name.startsWith('Le '))) return u.name;
  const gang = gangToName(u), one = (u.model.startsWith('passante') && WOMEN[u.enemy]) || WHO[u.enemy] || `Un ${name.charAt(0).toLowerCase()}${name.slice(1)}`;
  return gang ? `${one} ${of(GANGS[gang].name)}` : one;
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
  const name = placeAt(store.api.map, e.pos);
  fall = { state: s, what, street: name.charAt(0).toLowerCase() + name.slice(1) };
}

// --- L'alerte ----------------------------------------------------------------------------

/** Un garde ou un policier passe à l'attaque : qui, et qui il a vu. Un passant qui regarde n'alerte personne. */
function spottedBy(by: Unit | undefined, seen: Unit | undefined, me: Unit | null): string | null {
  if (!by || !seen || by.faction === 'civil') return null;
  const guard = by.faction === 'gang' && !ENEMIES[by.enemy!].boss && (by.ai?.role === 'garde' || by.ai?.role === 'patrouille');
  return `${guard ? 'Un garde' : who(by)} ${seen === me ? 't\'a vu' : `a vu ${seen.name.split(' ')[0]}`}`;
}
/** Missions du menu, braquage et prise de rue : le premier geste suspect donne l'alerte. null : rien de précis à dire. */
export function alertCause(events: readonly GameEvent[], s: GameState): string | null {
  const me = hero(s), unit = (id: number | null) => s.mission?.units.find((u) => u.id === id);
  if (!me) return null;
  for (const e of events) {
    switch (e.type) {
      case 'enemy_spotted': {
        const text = spottedBy(unit(e.spotterId), unit(e.unitId), me);
        if (text) return text;
        break;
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

// En ville, frapper ou tirer ne prévient personne : il faut que quelqu'un réagisse. Sinon l'écran se tait, sans même dire que personne n'a vu.

/** Le braquage et la prise de rue s'annoncent dès le premier geste, comme les missions du menu. */
const OVERT: ReadonlySet<MissionKind> = new Set(['braquage', 'prise', 'defense'] as const);
export const isOvert = (s: GameState): boolean => !s.mission?.sortie || OVERT.has(s.mission.kind);
/** Secondes pendant lesquelles son geste explique encore la réaction d'en face. */
const FRESH = 3;
/**
 * L'alerte en cours. `told` : elle est dite, une fois suffit jusqu'au retour au calme. `seen` : un témoin sous ses yeux est déjà annoncé.
 * `act` : son dernier geste, pas encore puni.
 */
let alert: { state: GameState; mission: EntityId; told: boolean; seen: boolean; act: { text: string; at: number } | null } | null = null;

/** Quelqu'un en veut vraiment à l'équipe en ville, à ce que le joueur sait. */
export const isAlerted = (s: GameState): boolean => s.mission?.stage === 'action' && (s.police.level > 0 || (alert?.state === s && alert.mission === s.mission.id && alert.told));
/** Un de ses hommes ou lui voit cet endroit : même règle que `Unit.visible`, qui n'existe pas pour la foule. */
const inView = (s: GameState, at: Vec2): boolean => !!s.mission?.units.some((u) => u.faction === 'equipe' && isActive(u)
  && distance(u.pos, at) <= COMBAT.vision.range && lineOfSight(s, store.api.map, u.pos, at));

/** Celui qui vient de voir l'équipe agir et qu'elle peut voir aussi. `temoin_<id>` : heure de ce regard, notée par `core/crime/sight.ts`. */
function witnessInView(s: GameState): string | null {
  const saw = (id: EntityId, at: Vec2) => s.time.now - Number(s.crime.memo[`temoin_${id}`] ?? -Infinity) <= 1 && inView(s, at);
  const by = s.mission!.units.find((u) => (u.faction === 'civil' || u.faction === 'police') && isActive(u) && saw(u.id, u.pos));
  return by ? who(by) : s.crowd.walkers.some((w) => saw(w.id, w.pos)) ? 'Un passant' : null;
}

/** À appeler à chaque lot d'événements d'une sortie : ce qui vient de donner l'alerte, une seule fois. null : personne, ou rien que le joueur puisse savoir. */
export function townAlert(events: readonly GameEvent[], s: GameState): { title: string; detail: string } | null {
  const m = s.mission!, { now } = s.time, staged = events.some((e) => e.type === 'mission_stage' && e.stage === 'action');
  // Partie rechargée en pleine alerte : elle a déjà été dite.
  if (alert?.state !== s || alert.mission !== m.id) alert = { state: s, mission: m.id, told: m.stage === 'action' && !staged, seen: false, act: null };
  if (m.stage === 'approche') { alert.told = false; alert.seen = false; alert.act = null; }
  // L'annonce de l'action, celle de l'alarme ou `alertCause` vient de le dire.
  if (staged && (isOvert(s) || events.some((e) => e.type === 'action_started'))) alert.told = true;
  if (events.some((e) => e.type === 'alarm_started' || e.type === 'home_alarm')) alert.told = true;
  if (alert.told) return null;
  const me = hero(s), unit = (id: EntityId | null) => m.units.find((u) => u.id === id);
  const first = (u: Unit) => u.name.split(' ')[0];
  const say = (title: string) => { alert!.told = true; return { title, detail: 'L\'alerte est donnée' }; };
  for (const e of events) {
    switch (e.type) {
      case 'enemy_spotted': { const text = spottedBy(unit(e.spotterId), unit(e.unitId), me); if (text) return say(text); break; }
      // Il a appelé, vu ou seulement entendu. Trop loin ou derrière un mur, le joueur n'en sait rien.
      case 'witness_reported': { const by = unit(e.unitId); if (inView(s, e.pos)) return say(`${by ? who(by) : 'Un témoin'} a prévenu la police`); break; }
      case 'crowd_reported': if (inView(s, e.pos)) return say('Un passant a prévenu la police'); break;
      case 'shot': case 'melee': {
        if (e.type === 'melee' && e.targetId === null) break;
        const by = unit(e.type === 'shot' ? e.shooterId : e.attackerId), on = unit(e.targetId), shot = e.type === 'shot';
        if (by?.faction === 'equipe') alert.act = { text: by === me ? (shot ? 'Tu as tiré' : 'Tu as frappé') : `${first(by)} a ${shot ? 'tiré' : 'frappé'}`, at: now };
        else if (by && by.faction !== 'civil' && on?.faction === 'equipe') return say(on === me ? `${who(by)} ${shot ? 'te tire dessus' : 't\'attaque'}` : `${who(by)} ${shot ? 'tire sur' : 'attaque'} ${first(on)}`);
        break;
      }
      default:
    }
  }
  // Surpris sans l'avoir vu venir, un homme se retourne sans autre événement.
  const act = alert.act && now - alert.act.at <= FRESH ? alert.act.text : null;
  if (m.stage === 'action') for (const u of m.units) {
    if ((u.faction !== 'gang' && u.faction !== 'police') || !isActive(u) || u.ai?.mode !== 'combat') continue;
    const foe = unit(u.targetId ?? u.ai.lastSeen?.unitId ?? null);
    if (foe ? foe.faction === 'equipe' : act !== null) return say(act ?? spotted(m));
  }
  // Il n'a encore prévenu personne : ce n'est pas l'alerte, seulement un témoin.
  const by = act && !alert.seen ? witnessInView(s) : null;
  if (!by) return null;
  alert.seen = true;
  return { title: `${by} a tout vu`, detail: 'Il peut prévenir la police' };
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
