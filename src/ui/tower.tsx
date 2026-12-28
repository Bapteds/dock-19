/**
 * Dans un immeuble : le tableau de l'ascenseur, les noms des boîtes aux lettres et l'étage, à côté du personnage.
 * L'ascenseur n'arrête pas le jeu : on s'en éloigne, il se ferme.
 */
import { actionOf } from '../app/keys';
import { mailboxes } from '../core/npc';
import { PLAYER } from '../data';
import { distance, isActive } from '../core/query';
import { checkCommand } from '../core/sim';
import { floorName, floorOf, sheetOf, venueById } from '../core/world';
import type { Command, GameState, LockTest, SheetLayout, TowerDef, Unit } from '../core/types';
import { hero, isDirectView } from './direct';
import { keyLabel } from './keyboard';
import { store, useMission } from './store';
import { REASONS } from './text';

const REACH = PLAYER.interactDistance;
/** Millisecondes pour taper le deuxième chiffre d'un étage, dans un immeuble de dix étages ou plus. */
const TYPING = 650;

type Names = { homeId: string; name: string }[];
/** Tous les noms de l'immeuble, logements fermés compris. */
const boxesOf = (s: GameState, tower: TowerDef): Names => mailboxes(s, store.api.map, tower);
const onFloor = (names: Names, floor: number): string => [...new Set(names.filter((n) => Number(n.homeId.split('/')[1]) === floor).map((n) => n.name))].join(', ');
/** Le nom sur la boîte d'un logement, une fois les boîtes lues. */
export function nameAt(s: GameState, tower: TowerDef, homeId: string): string | null {
  return s.homes.towers?.[tower.id]?.namesRead ? boxesOf(s, tower).find((n) => n.homeId === homeId)?.name ?? null : null;
}

interface Here { me: Unit; tower: TowerDef; plan: SheetLayout; floor: number }
function here(s: GameState): Here | null {
  const me = hero(s), open = me && isActive(me) ? sheetOf(s, store.api.map) : null;
  return open && floorOf(me!.pos) === open.sheet.floor ? { me: me!, tower: open.tower, plan: open.plan, floor: open.sheet.floor } : null;
}
/** Serrure en train de céder : un logement, ou la porte de l'immeuble. */
export const lockOf = (s: GameState): LockTest | null => s.homes.active?.lock ?? s.homes.hall?.lock ?? null;

// --- Ascenseur ---------------------------------------------------------------------------

function atLift(s: GameState): Here | null {
  const at = here(s);
  // Un lieu de plain-pied n'a pas d'ascenseur : son emprise est vide.
  return at && at.plan.lift.rect.w > 0 && distance(at.me.pos, at.plan.lift.at) <= REACH ? at : null;
}
let typed = '', typing = 0;
/** Le hall d'où qu'on soit, le premier étage depuis le hall : ce qu'on demande le plus souvent. */
export function openLift(): void {
  const s = store.api.getState(), at = s && atLift(s);
  if (!at) return;
  typed = '';
  store.sound('ouvre');
  store.set({ lift: { towerId: at.tower.id, from: at.floor, floor: at.floor === 0 ? 1 : 0 } });
}
export function closeLift(silent = false): void {
  clearTimeout(typing);
  typed = '';
  if (!store.local.lift) return;
  if (!silent) store.sound('ferme');
  store.set({ lift: null });
}
/** À chaque image : il s'est éloigné, l'étage a changé, ou le jeu est en pause. */
export function watchLift(s: GameState): void {
  const { lift } = store.local;
  if (!lift) return;
  const at = atLift(s);
  if (!at || at.tower.id !== lift.towerId || at.floor !== lift.from || !isDirectView(s)) closeLift(true);
}
function choose(floor: number): void {
  const { lift } = store.local;
  if (lift && lift.floor !== floor) store.set({ lift: { ...lift, floor } });
}
function ride(floor: number): void {
  const { lift } = store.local, s = store.api.getState();
  if (!lift || !s) return;
  if (floor === lift.from) { store.sound('refus'); return; }
  const command: Command = { type: 'take_floor', towerId: lift.towerId, floor, by: 'ascenseur' }, reason = checkCommand(s, command);
  if (reason) { store.sound('refus'); store.toast(REASONS[reason], 'mauvais'); return; }
  store.sound('valide');
  closeLift(true);
  store.dispatch(command);
}
/** Un chiffre part tout de suite, sauf s'il peut commencer un étage à deux chiffres. */
function type(digit: string, top: number): void {
  clearTimeout(typing);
  if (Number(typed + digit) > top) typed = '';
  typed += digit;
  const floor = Number(typed);
  if (floor > top) { typed = ''; store.sound('refus'); return; }
  choose(floor);
  if (floor === 0 || floor * 10 > top) { typed = ''; ride(floor); return; }
  typing = window.setTimeout(() => { typed = ''; ride(floor); }, TYPING);
}
/** Vrai si la touche était pour le tableau. Les autres passent : marcher l'éloigne, donc le ferme. */
export function liftKey(e: KeyboardEvent): boolean {
  const { lift } = store.local, s = store.api.getState();
  const tower = lift && s && atLift(s)?.tower;
  if (!lift || !tower || e.ctrlKey || e.metaKey || e.altKey) return false;
  const digit = /^(?:Digit|Numpad)(\d)$/.exec(e.code)?.[1];
  const go = e.code === 'Enter' || e.code === 'NumpadEnter' || actionOf(store.api.settings.keys, e.code) === 'agir';
  if (e.code === 'ArrowUp' || e.code === 'ArrowDown') {
    const next = Math.min(tower.floors, Math.max(0, lift.floor + (e.code === 'ArrowUp' ? 1 : -1)));
    if (next !== lift.floor) { store.sound('survol'); choose(next); }
  } else if (digit) { if (!e.repeat) type(digit, tower.floors); }
  else if (go) { if (!e.repeat) ride(lift.floor); }
  else if (e.code === 'Escape') closeLift();
  else return e.code === 'ArrowLeft' || e.code === 'ArrowRight';
  return true;
}
/** Le tableau : un bouton par étage, le plus haut en haut, celui où il est allumé. */
export function Lift() {
  useMission((_, s) => { const l = store.local.lift; return l && atLift(s) ? `${l.floor}|${l.from}|${s.homes.towers?.[l.towerId]?.namesRead ?? ''}` : ''; });
  const { lift } = store.local, s = store.api.getState()!, tower = lift && atLift(s)?.tower;
  if (!lift || !tower) return null;
  const names = s.homes.towers?.[tower.id]?.namesRead ? boxesOf(s, tower) : [];
  return (
    <div class="ascenseur" role="group" aria-label="Ascenseur">
      {Array.from({ length: tower.floors + 1 }, (_, i) => tower.floors - i).map((floor) => (
        <button
          type="button" key={floor} class={`${floor === lift.floor ? 'vise' : ''} ${floor === lift.from ? 'ici' : ''}`} aria-label={floorName(floor)} aria-current={floor === lift.from ? 'location' : undefined}
          onMouseMove={() => choose(floor)} onClick={() => ride(floor)}
        >
          <i>{floor}</i><span>{floor ? onFloor(names, floor) : 'Hall'}</span>
        </button>
      ))}
      <p><kbd>{keyLabel('agir')}</kbd>{lift.floor === lift.from ? 'tu y es' : floorName(lift.floor)}</p>
    </div>
  );
}

// --- Ceux qui sont à un autre étage --------------------------------------------------------

/** Ses hommes hors de l'étage ouvert, et l'étage où ils sont ou vont : « Hall », « 2e », « Rue ». */
export function awayMen(s: GameState): { unit: Unit; at: string }[] {
  return (s.homes.trips ?? []).filter((t) => t.why === 'equipe' && t.unit.faction === 'equipe' && t.unit.life !== 'parti').map(({ unit, to, towerId }) => ({
    unit, at: to === null ? 'Rue' : to > 0 ? `${to}${to === 1 ? 'er' : 'e'}` : store.api.map.towers.find((t) => t.id === towerId)?.venue ? 'Dedans' : 'Hall',
  }));
}

// --- Le gardien, avant d'entrer ---------------------------------------------------------------

/** Mètres de la porte de la rue. */
const THRESHOLD = 3.5;
/** Arme en main devant un immeuble gardé. Le gardien mort n'est remplacé que plus tard : `npc/tower/guard.ts` note jusqu'à quand. */
function guardAhead(s: GameState): boolean {
  const me = hero(s);
  if (!me || !isActive(me) || me.vehicleId !== null || s.homes.sheet || me.weapon.id === 'poings') return false;
  const tower = store.api.map.towers.find((t) => t.guard && !t.venue && distance(t.door, me.pos) <= THRESHOLD);
  return !!tower && Number(s.npc.memo[`im_releve_${tower.id}`] ?? 0) <= s.time.now;
}
export function GuardHint() {
  useMission((_, s) => guardAhead(s));
  return guardAhead(store.api.getState()!) ? <p class="lieu-ferme">Range ton arme : il y a un gardien</p> : null;
}

// --- Boîtes aux lettres et étage -----------------------------------------------------------

const atBoxes = (s: GameState): Here | null => {
  const at = here(s);
  return at?.plan.hall && distance(at.me.pos, at.plan.hall.boxes) <= REACH ? at : null;
};
export function Mailboxes() {
  useMission((_, s) => `${atBoxes(s)?.tower.id ?? ''}|${store.local.lift !== null}`);
  const s = store.api.getState()!, at = store.local.lift ? null : atBoxes(s);
  const names = at ? boxesOf(s, at.tower) : [];
  if (!at || !names.length) return null;
  const floors = Array.from({ length: at.tower.floors }, (_, i) => at.tower.floors - i).filter((f) => onFloor(names, f));
  return <dl class="boites" aria-label="Boîtes aux lettres">{floors.map((f) => <div key={f}><dt>{f}</dt><dd>{onFloor(names, f)}</dd></div>)}</dl>;
}
/** « 4e étage », net en arrivant, puis plus pâle. */
export function FloorTag() {
  useMission((_, s) => `${here(s)?.floor ?? ''}|${store.local.lift !== null}`);
  const at = here(store.api.getState()!);
  // Au rez-de-chaussée d'un lieu, son nom dit plus que l'étage.
  return at && !store.local.lift ? <p class="etage-ici" key={at.floor}>{(at.floor === 0 && at.tower.venue && venueById(store.api.map, at.tower.id)?.name) || floorName(at.floor)}</p> : null;
}
