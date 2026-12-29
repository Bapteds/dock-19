/**
 * Les six coups : fourgon blindé, entrepôt du Port, bijouterie, train de fret, coffre de la banque, vente aux enchères. L'affaire s'ouvre toujours, mais la police
 * ne l'apprend que de quelqu'un ou de quelque chose : la sonnerie qui s'arrête, un garde qui a vu l'équipe, un passant ou un client qui appelle (`open.ts`), sinon
 * ceux qui constatent plus tard. Un témoin ne nomme le joueur que s'il a vu son visage à lui, sans cagoule. Ses hommes sont reconnus pour eux-mêmes.
 *
 * `memo.coup` : lequel. `voie` : son adresse. `enCours` : l'équipe y est encore. `coupRate` : fini sans victoire. `presse` : le journal attend la fin pour en parler, `paru` : il l'a fait.
 * `gardesVu`, `gardesTete`, `gardesHomme` : gardes qui ont vu l'équipe, puis son visage, et l'homme qu'ils reconnaîtraient. `gardesDit` : 1 ils ont parlé, 2 ils ont
 * donné le visage. `yeux` : passants et agents qui ont vu son visage pendant le coup.
 */
import { ACTIONS, CLOCK, CRIME, MISSIONS } from '../../data';
import { nextHour } from '../city';
import { distance, isActive, isUpstairs, unitById, wayAt } from '../query';
import { PLAYER_ID, type CaseFile, type EntityId, type EventOf, type GameState, type MissionState, type SimContext, type SiteId, type Unit, type Vec2 } from '../types';
import { guardIds } from '../world/reserve';
import { siteSpot } from '../world/sites';
import { addStep, isNewRule, isOpen, lastAct, num, outing, range } from './common';
import { found, tellPress, witnessed } from './discover';
import { open, playerSide, report, testifies } from './open';
import { eyesOn, sawInside, showsFace, watchers, type Look } from './sight';

export const HEISTS = ['fourgon', 'entrepot', 'bijouterie', 'train_fret', 'coffre_banque', 'vente_encheres'] as const;
type Heist = (typeof HEISTS)[number];
const isHeist = (id: string): id is Heist => (HEISTS as readonly string[]).includes(id);

/** `site` : son lieu, null pour le fourgon qui roule. `stolen` : on y prend des objets, qui se revendent et se retrouvent. `late` : personne n'a rien vu. */
interface Job { site: SiteId | null; stolen: boolean; guard: string; act: string; bell: string; late: string; taken: string; missed: string; underway: string }
const JOBS: Record<Heist, Job> = {
  fourgon: {
    site: null, stolen: false, guard: 'Un convoyeur', act: 'Un fourgon blindé braqué', bell: '', late: "Le fourgon n'est jamais arrivé : sa société prévient la police",
    taken: 'Un fourgon blindé a été vidé', missed: "Un fourgon blindé a été attaqué, l'argent est sauf", underway: 'Un fourgon blindé a été attaqué',
  },
  entrepot: {
    site: 'entrepot_port', stolen: false, guard: "Un garde de l'entrepôt", act: 'Un entrepôt braqué', bell: '', late: "Au matin, l'équipe de jour trouve les caisses ouvertes et appelle la police",
    taken: 'Des caisses ont été volées dans un entrepôt', missed: "Un entrepôt a été attaqué, les voleurs n'ont pas eu ce qu'ils voulaient", underway: 'Un entrepôt a été attaqué',
  },
  bijouterie: {
    site: 'bijouterie', stolen: false, guard: 'Un garde de la bijouterie', act: 'Une bijouterie braquée', bell: "L'alarme de la bijouterie a sonné", late: 'Au matin, le bijoutier trouve les vitrines ouvertes et appelle la police',
    taken: 'Une bijouterie a été vidée', missed: "Une bijouterie a été attaquée, les voleurs n'ont pas eu ce qu'ils voulaient", underway: 'Une bijouterie a été attaquée',
  },
  train_fret: {
    site: 'train_fret', stolen: true, guard: 'Un garde', act: 'Un train de fret braqué', bell: 'Un garde du train a donné l\'alarme', late: 'À la dernière ronde de la nuit, un cheminot trouve les wagons ouverts et appelle la police',
    taken: 'Un train de fret a été braqué', missed: "Un train de fret a été attaqué, les voleurs n'ont pas eu ce qu'ils voulaient", underway: 'Un train de fret a été attaqué',
  },
  coffre_banque: {
    site: 'coffre_banque', stolen: true, guard: 'Un garde', act: 'Une banque braquée', bell: "L'alarme de la banque a sonné", late: 'À la dernière ronde de la nuit, un vigile trouve la porte du coffre abîmée et appelle la police',
    taken: "La salle des coffres d'une banque a été forcée", missed: 'Une banque a été attaquée, le vol a échoué', underway: 'Une banque a été attaquée',
  },
  vente_encheres: {
    site: 'vente_encheres', stolen: true, guard: 'Un garde', act: 'Une vente aux enchères braquée', bell: "L'alarme de la salle des ventes a sonné", late: 'À la fermeture, on compte les lots : il en manque, et la police est prévenue',
    taken: 'Des lots ont été volés dans une vente aux enchères', missed: 'Une vente aux enchères a été attaquée, le vol a échoué', underway: 'Une vente aux enchères a été attaquée',
  },
};
const jobOf = (file: CaseFile): Job | null => { const id = String(file.memo.coup ?? ''); return isHeist(id) ? JOBS[id] : null; };
export const isBigJob = (file: CaseFile): boolean => jobOf(file) !== null;
/** Pour le journal : réussi, raté, ou encore en cours. null : ce n'est pas un gros coup. */
export function heistNews(file: CaseFile): string | null {
  const job = jobOf(file);
  return job && (file.memo.enCours === true ? job.underway : file.memo.coupRate === true ? job.missed : job.taken);
}

const guardsOf = (mission: MissionState, id: Heist): EntityId[] => { const { site } = JOBS[id]; return site ? guardIds(mission, site) : mission.units.filter((u) => u.enemy === 'convoyeur').map((u) => u.id); };
/** Garde d'un gros coup : un employé, pas un homme de gang. */
export const isHeistGuard = ({ mission }: GameState, unitId: EntityId): boolean => mission !== null && HEISTS.some((id) => guardsOf(mission, id).includes(unitId));
/** Ce que ce passant ou cet agent a vu d'un gros coup. null : une autre affaire, où l'acte vu suffit. */
export function lookOf(state: GameState, file: CaseFile, id: EntityId | null): Look | null {
  if (!isBigJob(file) || !isNewRule(file)) return null;
  const memo = id === null ? undefined : state.npc.minds[id]?.memo ?? state.crowd.walkers.find((w) => w.id === id)?.memo;
  return { face: (id !== null && idsOf(file, 'yeux').includes(id)) || memo?.vuVisage === true, outfit: false, car: false, all: true, man: typeof file.memo.homme === 'number' ? file.memo.homme : null };
}

const idsOf = (file: CaseFile, key: string): number[] => (typeof file.memo[key] === 'string' && file.memo[key] ? String(file.memo[key]).split(',').map(Number) : []);
const setIds = (file: CaseFile, key: string, ids: readonly number[]): void => { file.memo[key] = ids.join(','); };
const add = (file: CaseFile, key: string, id: number): boolean => { const ids = idsOf(file, key); if (ids.includes(id) || ids.length >= NOTED) return false; setIds(file, key, [...ids, id]); return true; };
/** Yeux retenus par affaire. */
const NOTED = 12;
const caseOf = ({ crime, time }: GameState, id: Heist): CaseFile | null =>
  [...crime.cases].reverse().find((c) => c.memo.coup === id && isOpen(c) && time.now - lastAct(c) <= CRIME.cases.mergeTime) ?? null;
const sooner = (file: CaseFile, at: number): void => { if (file.discovery.stage !== 'trouve') file.discovery.nextAt = Math.min(file.discovery.nextAt ?? Infinity, at); };
/** Quand on s'en aperçoit tout seul : à la fin des heures du coup, à l'ouverture, ou quand le fourgon devrait être arrivé. */
function lateAt(now: number, id: Heist): number {
  if (id === 'fourgon') return now + ACTIONS.fourgon.lifetime;
  return nextHour(now, id === 'entrepot' || id === 'bijouterie' ? CLOCK.dayStartsAt : ACTIONS[id].hours[1]);
}

/** Le coup commence : seule la chaîne le sait, tant que personne n'a rien vu ni entendu. */
function start(ctx: SimContext, id: Heist): CaseFile {
  const { state, map } = ctx, old = caseOf(state, id), { site: siteId, act, stolen } = JOBS[id], { mission } = state;
  if (old) {
    if (mission?.kind === id && old.memo.paru !== true) old.memo.enCours = true;
    return old;
  }
  const site = map.sites.find((s) => s.id === siteId), me = mission?.units.find((u) => u.manId === PLAYER_ID)?.pos;
  const spot: Vec2 = site?.guards[0] ?? { x: num(mission?.memo ?? {}, 'lieu_x', me?.x), z: num(mission?.memo ?? {}, 'lieu_z', me?.z) }, before = new Set(state.crime.cases);
  // Resté loin, dans sa voiture ou ailleurs, il n'y est pas : c'est l'affaire de ses hommes.
  const there = me && (isUpstairs(me) || distance(me, spot) <= MISSIONS.sortie.actionRange);
  // L'adresse : la voie devant la porte. La rue à prendre n'est que la plus proche.
  const way = wayAt(map, site ? siteSpot(site) : spot)?.name ?? null;
  const file = open(ctx, report('braquage', { ...(there ? me : spot) }, null, null, true, playerSide(state, there ? me : spot)), false, act, way), { memo } = file;
  // La même affaire qu'un coup de feu tiré juste avant : la chaîne le dit aussi.
  if (before.has(file)) addStep(ctx, file, 'crime', null, `${act}.`);
  // Ses gardes ne sont pas d'un gang : ce n'est pas une guerre.
  delete memo.guerre;
  Object.assign(memo, { coup: id, enCours: mission?.kind === id, ...(way !== null ? { voie: way } : {}), ...(stolen ? { vol: true } : {}) });
  if (file.discovery.stage !== 'trouve') {
    // Un corps déjà tombé garde son heure ; sinon, rien avant qu'on s'en aperçoive.
    if (file.kind === 'braquage') file.discovery.nextAt = null;
    memo.mode = 'coup';
    sooner(file, lateAt(state.time.now, id));
  }
  // Un client a pu appeler pour une cagoule, avant le premier geste.
  if (site?.towerId) for (const c of sawInside(state, site.towerId)) if (c.called) testifies(ctx, file, c);
  return file;
}

/** Chaque pas, après `readEvents`. */
export function readHeists(ctx: SimContext): void {
  const { state } = ctx, { now } = state.time;
  for (const e of [...ctx.events]) {
    if (e.type === 'action_started' && isHeist(e.kind)) start(ctx, e.kind);
    // La police n'est prévenue que quand elle se tait : c'est le temps qu'on a pour finir.
    else if (e.type === 'alarm_started') { const id = HEISTS.find((h) => JOBS[h].site === e.siteId); if (id) { const file = start(ctx, id); file.memo.sonne = true; sooner(file, now + e.duration); } }
    else if (e.type === 'action_ended') { for (const file of state.crime.cases) if (file.memo.coup === e.kind && file.memo.enCours === true) finish(file, e.outcome === 'victoire'); }
    else if (e.type === 'unit_died') forget(state, e);
    // Il change de corps, pas de mémoire.
    else if (e.type === 'walker_promoted') for (const file of state.crime.cases) for (const key of ['yeux', 'ontVu']) { const ids = idsOf(file, key); if (ids.includes(e.walkerId)) setIds(file, key, ids.map((id) => (id === e.walkerId ? e.unitId : id))); }
  }
}
function finish({ memo }: CaseFile, won: boolean): void {
  delete memo.enCours;
  if (won) delete memo.coupRate; else memo.coupRate = true;
}
/** Mort avant d'avoir parlé, il ne dira rien. */
function forget({ crime }: GameState, e: EventOf<'unit_died'>): void {
  for (const file of crime.cases) if (file.memo.coup !== undefined) for (const key of ['gardesVu', 'gardesTete', 'yeux']) {
    const ids = idsOf(file, key);
    if (ids.includes(e.unitId)) setIds(file, key, ids.filter((id) => id !== e.unitId));
  }
}

/** Toutes les demi-secondes : ce que voient les gardes et les passants, puis ce que la police en apprend. */
export function stepHeists(ctx: SimContext): void {
  const { state } = ctx, mission = outing(state), { now } = state.time;
  for (const file of [...state.crime.cases]) {
    const id = String(file.memo.coup ?? '');
    if (!isHeist(id)) continue;
    const { memo } = file, { late, bell } = JOBS[id];
    // Sortie finie par une commande : aucun événement ne l'a dit.
    if (memo.enCours === true && mission?.kind !== id) finish(file, state.mission?.sortie?.actions.filter((a) => a.kind === id).at(-1)?.outcome === 'victoire');
    if (typeof memo.presse === 'string' && memo.enCours !== true) {
      tellPress(ctx, file, memo.presse || null);
      delete memo.presse;
      memo.paru = true;
    }
    if (!isOpen(file)) continue;
    if (mission?.kind === id && now - lastAct(file) <= CRIME.cases.mergeTime) { memo.dernier = now; watch(ctx, file, id); }
    if (file.discovery.stage === 'trouve') { speak(ctx, file, id); continue; }
    // Un corps : quelqu'un le trouve bien avant la fin de la nuit, s'il reste quelqu'un.
    if (file.kind === 'meurtre' && memo.corpsA === undefined && (file.pos.level === undefined || standing(ctx, id))) { memo.corpsA = now + range(ctx, CRIME.discovery.street); sooner(file, num(memo, 'corpsA')); }
    if (memo.mode !== 'coup' || file.discovery.nextAt === null || now < file.discovery.nextAt) continue;
    const saw = memo.gardesVu ? ' Un garde les a vus.' : memo.vu === true ? '' : " Personne n'a vu qui c'était.";
    found(ctx, file, null, memo.sonne === true ? `${bell} : la police est prévenue.${saw}` : typeof memo.gardeA === 'number' && now >= memo.gardeA ? `${JOBS[id].guard} a vu l'équipe et a appelé la police.`
      : num(memo, 'corpsA', Infinity) <= now ? `Un corps est découvert et la police est appelée.${saw}` : `${memo.coupRate === true ? "On s'aperçoit plus tard de la tentative et la police est prévenue" : late}.${saw}`);
    speak(ctx, file, id);
  }
}
const standing = ({ state }: SimContext, id: Heist): boolean => state.mission !== null && guardsOf(state.mission, id).some((g) => { const u = unitById(state, g); return u !== null && isActive(u); });

/** Pendant le coup, un garde regarde dès qu'il se méfie ; ceux des trois lieux gardés, dès l'alerte donnée ; un convoyeur, dès qu'on s'en prend au fourgon. */
function isAlert({ time }: GameState, mission: MissionState, id: Heist, u: Unit): boolean {
  return id === 'fourgon' || (u.ai !== null && u.ai.mode !== 'calme') || num(mission.memo, `feu_${JOBS[id].site}`) > time.now;
}
/** Qui voit l'équipe, et le visage du joueur est-il découvert ? */
function watch(ctx: SimContext, file: CaseFile, id: Heist): void {
  const { state } = ctx, mission = state.mission!, { now } = state.time, { memo } = file, guards = guardsOf(mission, id);
  const team = mission.units.filter((u) => u.faction === 'equipe' && isActive(u)), me = team.find((u) => u.manId === PLAYER_ID && u.vehicleId === null);
  for (const g of guards) {
    const u = unitById(state, g);
    if (!u || !isActive(u) || !isAlert(state, mission, id, u)) continue;
    const inView = team.filter((o) => eyesOn(ctx, u.pos, o.pos));
    if (!inView.length) continue;
    add(file, 'gardesVu', g);
    const men = inView.flatMap((o) => (o.vehicleId === null && o.manId !== null ? [o.manId] : [])), man = men.find((m) => m !== PLAYER_ID);
    if (showsFace(state, men)) add(file, 'gardesTete', g);
    if (man !== undefined) memo.gardesHomme = man;
    // Pas encore de sonnerie : il téléphone lui-même.
    if (memo.gardeA === undefined && memo.sonne !== true) { memo.gardeA = now + range(ctx, CRIME.discovery.street); sooner(file, num(memo, 'gardeA')); }
  }
  // Ceux de la rue : ils le diront s'ils appellent, ou aux agents qui les interrogent (`discover.askAround`).
  if (!me || state.player.masked) return;
  for (const w of watchers(ctx, me.pos, (o) => guards.includes(o))) if (!guards.includes(w) && add(file, 'yeux', w)) add(file, 'ontVu', w);
}
/** La police est au courant : les gardes encore en vie, et ceux qui travaillent là, disent ce qu'ils ont vu. Un seul témoin pour tous les gardes. */
function speak(ctx: SimContext, file: CaseFile, id: Heist): void {
  const { memo } = file, face = !!memo.gardesTete, said = num(memo, 'gardesDit');
  if (memo.gardesVu && said < (face ? 2 : 1)) {
    memo.gardesDit = face ? 2 : 1;
    witnessed(ctx, file, null, JOBS[id].guard, true, { face, outfit: false, car: false, all: true, man: typeof memo.gardesHomme === 'number' ? memo.gardesHomme : null });
  }
  if (memo.gens === true || file.buildingId === null) return;
  memo.gens = true;
  for (const c of sawInside(ctx.state, file.buildingId)) if (c.folk !== 'client' && !c.called) testifies(ctx, file, c);
}
