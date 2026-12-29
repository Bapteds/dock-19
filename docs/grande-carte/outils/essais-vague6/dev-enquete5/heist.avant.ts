/**
 * Les trois gros coups : train de fret, coffre de la banque, vente aux enchères. L'affaire s'ouvre toujours, mais la police ne l'apprend que de quelqu'un ou de
 * quelque chose : la sonnerie qui s'arrête, un garde qui a vu l'équipe, un client qui appelle (`open.insideCalled`), sinon la dernière ronde, à la fin des heures du coup.
 * Un témoin ne nomme le joueur que s'il a vu son visage à lui, sans cagoule. Ses hommes à visage découvert ne disent pas qui il est.
 *
 * `memo.coup` : lequel. `gardesVu`, `gardesTete` : gardes qui ont vu l'équipe, puis son visage. `gardesDit` : 1 ils ont parlé, 2 ils ont donné le visage.
 */
import { ACTIONS, CRIME } from '../../data';
import { nextHour } from '../city';
import { isActive, unitById } from '../query';
import { PLAYER_ID, type CaseFile, type EntityId, type EventOf, type GameState, type SimContext } from '../types';
import { guardIds } from '../world/reserve';
import { addStep, isOpen, lastAct, num, outing, range } from './common';
import { found, witnessed } from './discover';
import { open, playerSide, report, testifies } from './open';
import { eyesOn, sawInside } from './sight';

export const HEISTS = ['train_fret', 'coffre_banque', 'vente_encheres'] as const;
type Heist = (typeof HEISTS)[number];
const isHeist = (id: string): id is Heist => (HEISTS as readonly string[]).includes(id);

const TEXTS: Record<Heist, { act: string; bell: string; late: string; taken: string }> = {
  train_fret: { act: 'Un train de fret braqué', bell: 'Un garde du train a donné l\'alarme', late: 'À la dernière ronde de la nuit, un cheminot trouve les wagons ouverts et appelle la police', taken: 'Un train de fret a été braqué' },
  coffre_banque: { act: 'Une banque braquée', bell: "L'alarme de la banque a sonné", late: 'À la dernière ronde de la nuit, un vigile trouve la porte du coffre abîmée et appelle la police', taken: 'La salle des coffres d\'une banque a été forcée' },
  vente_encheres: { act: 'Une vente aux enchères braquée', bell: "L'alarme de la salle des ventes a sonné", late: 'À la fermeture, on compte les lots : il en manque, et la police est prévenue', taken: 'Des lots ont été volés dans une vente aux enchères' },
};
/** Pour le journal. null : ce n'est pas un gros coup. */
export const heistNews = (file: CaseFile): string | null => { const id = String(file.memo.coup ?? ''); return isHeist(id) ? TEXTS[id].taken : null; };

/** Garde d'un gros coup : un employé, pas un homme de gang. */
export const isHeistGuard = ({ mission }: GameState, unitId: EntityId): boolean => mission !== null && HEISTS.some((id) => guardIds(mission, id).includes(unitId));

const idsOf = (file: CaseFile, key: string): number[] => (typeof file.memo[key] === 'string' && file.memo[key] ? String(file.memo[key]).split(',').map(Number) : []);
const add = (file: CaseFile, key: string, id: number): void => { const ids = idsOf(file, key); if (!ids.includes(id)) file.memo[key] = [...ids, id].join(','); };
const caseOf = ({ crime, time }: GameState, id: Heist): CaseFile | null =>
  [...crime.cases].reverse().find((c) => c.memo.coup === id && isOpen(c) && time.now - lastAct(c) <= CRIME.cases.mergeTime) ?? null;
const sooner = (file: CaseFile, at: number): void => { if (file.discovery.stage !== 'trouve') file.discovery.nextAt = Math.min(file.discovery.nextAt ?? Infinity, at); };

/** Le coup commence : seule la chaîne le sait, tant que personne n'a rien vu ni entendu. */
function start(ctx: SimContext, id: Heist): CaseFile {
  const { state, map } = ctx, old = caseOf(state, id), site = map.sites.find((s) => s.id === id)!;
  if (old) return old;
  const at = state.mission?.units.find((u) => u.manId === PLAYER_ID)?.pos ?? site.guards[0], before = new Set(state.crime.cases);
  const file = open(ctx, report('braquage', { ...at }, null, null, true, playerSide(state)), false, TEXTS[id].act), { memo } = file;
  // La même affaire qu'un coup de feu tiré juste avant : la chaîne le dit aussi.
  if (before.has(file)) addStep(ctx, file, 'crime', null, `${TEXTS[id].act}.`);
  // Dans la même minute, un de ses hommes a pu agir à visage découvert : ce n'est pas son visage à lui.
  if (memo.tete === true) memo.visage = true; else delete memo.visage;
  // Ses gardes ne sont pas d'un gang : ce n'est pas une guerre. Ce qu'on y prend se revend et se retrouve comme un vol.
  delete memo.guerre;
  Object.assign(memo, { coup: id, vol: true });
  if (file.discovery.stage !== 'trouve') {
    // Un corps déjà tombé garde son heure ; sinon, rien avant la fin de la nuit.
    if (file.kind === 'braquage') file.discovery.nextAt = null;
    memo.mode = 'coup';
    sooner(file, nextHour(state.time.now, ACTIONS[id].hours[1]));
  }
  // Un client a pu appeler pour une cagoule, avant le premier geste.
  if (site.towerId) for (const c of sawInside(state, site.towerId)) if (c.called) testifies(ctx, file, c);
  return file;
}

/** Chaque pas, après `readEvents`. */
export function readHeists(ctx: SimContext): void {
  const { state } = ctx, { now } = state.time;
  for (const e of [...ctx.events]) {
    if (e.type === 'action_started' && isHeist(e.kind)) start(ctx, e.kind);
    // La police n'est prévenue que quand elle se tait : c'est le temps qu'on a pour finir.
    else if (e.type === 'alarm_started' && isHeist(e.siteId)) { const file = start(ctx, e.siteId); file.memo.sonne = true; sooner(file, now + e.duration); }
    else if (e.type === 'unit_died') forget(state, e);
  }
}
/** Mort avant d'avoir parlé, il ne dira rien. */
function forget({ crime }: GameState, e: EventOf<'unit_died'>): void {
  for (const file of crime.cases) if (file.memo.coup !== undefined) for (const key of ['gardesVu', 'gardesTete']) {
    const ids = idsOf(file, key);
    if (ids.includes(e.unitId)) file.memo[key] = ids.filter((id) => id !== e.unitId).join(',');
  }
}

/** Toutes les demi-secondes : ce que voient les gardes, puis ce que la police en apprend. */
export function stepHeists(ctx: SimContext): void {
  const { state } = ctx, mission = outing(state), { now } = state.time;
  for (const file of [...state.crime.cases]) {
    const id = String(file.memo.coup ?? '');
    if (!isHeist(id) || !isOpen(file)) continue;
    const { memo } = file;
    if (mission?.kind === id && now - lastAct(file) <= CRIME.cases.mergeTime) { memo.dernier = now; watch(ctx, file, id); }
    if (file.discovery.stage === 'trouve') { speak(ctx, file); continue; }
    // Un corps : quelqu'un le trouve bien avant la fin de la nuit, s'il reste quelqu'un.
    if (file.kind === 'meurtre' && memo.corpsA === undefined && (file.pos.level === undefined || standing(ctx, id))) { memo.corpsA = now + range(ctx, CRIME.discovery.street); sooner(file, num(memo, 'corpsA')); }
    if (memo.mode !== 'coup' || file.discovery.nextAt === null || now < file.discovery.nextAt) continue;
    const saw = memo.gardesVu ? ' Un garde les a vus.' : memo.vu === true ? '' : " Personne n'a vu qui c'était.", { bell, late } = TEXTS[id];
    found(ctx, file, null, memo.sonne === true ? `${bell} : la police est prévenue.${saw}` : typeof memo.gardeA === 'number' && now >= memo.gardeA ? 'Un garde a vu des intrus et a appelé la police.'
      : num(memo, 'corpsA', Infinity) <= now ? `Un corps est découvert et la police est appelée.${saw}` : `${late}.${saw}`);
    speak(ctx, file);
  }
}
const standing = ({ state }: SimContext, id: Heist): boolean => state.mission !== null && guardIds(state.mission, id).some((g) => { const u = unitById(state, g); return u !== null && isActive(u); });

/** Un garde en alerte regarde : qui voit-il, et le visage du joueur est-il découvert ? */
function watch(ctx: SimContext, file: CaseFile, id: Heist): void {
  const { state } = ctx, mission = state.mission!, { now } = state.time;
  if (num(mission.memo, `feu_${id}`) <= now) return;
  const team = mission.units.filter((u) => u.faction === 'equipe' && isActive(u));
  for (const g of guardIds(mission, id)) {
    const u = unitById(state, g);
    if (!u || !isActive(u)) continue;
    const inView = team.filter((o) => eyesOn(ctx, u.pos, o.pos));
    if (!inView.length) continue;
    add(file, 'gardesVu', g);
    if (!state.player.masked && inView.some((o) => o.manId === PLAYER_ID && o.vehicleId === null)) add(file, 'gardesTete', g);
    // Pas encore de sonnerie : il téléphone lui-même.
    if (file.memo.gardeA === undefined && file.memo.sonne !== true) { file.memo.gardeA = now + range(ctx, CRIME.discovery.street); sooner(file, num(file.memo, 'gardeA')); }
  }
}
/** La police est au courant : les gardes encore en vie, et ceux qui travaillent là, disent ce qu'ils ont vu. Un seul témoin pour tous les gardes. */
function speak(ctx: SimContext, file: CaseFile): void {
  const { memo } = file, face = !!memo.gardesTete, said = num(memo, 'gardesDit');
  if (memo.gardesVu && said < (face ? 2 : 1)) {
    memo.gardesDit = face ? 2 : 1;
    witnessed(ctx, file, null, 'Un garde', true, { face, outfit: false, car: false });
  }
  if (memo.gens === true || file.buildingId === null) return;
  memo.gens = true;
  for (const c of sawInside(ctx.state, file.buildingId)) if (c.folk !== 'client' && !c.called) testifies(ctx, file, c);
}
