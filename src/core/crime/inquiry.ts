/**
 * Enquête : un inspecteur, une avancée de temps en temps, des indices relevés, des suspects, puis mandat, perquisition, arrestation.
 * L'enquête ne touche jamais à la jauge de recherche. Elle avance pareil quand le joueur est loin ou à la planque.
 */
import { CRIME, ESTATE, GANGS } from '../../data';
import { canPay, hardness, legacyBonus, loseItem, payFrom } from '../economy';
import { removeBody, whereIs } from '../npc';
import { takeGoods } from '../player/bag';
import { playerUnit } from '../player/move';
import { tenantAllies } from '../property';
import { distance, inRect, isActive, isAway, isUpstairs, itemById, newId, noCost, ownerOf, plateOf, rectCenter, unitById, vehicleById } from '../query';
import {
  GANG_IDS, INSPECTOR_TEMPERS, PLAYER_ID,
  type Body, type CaseActionId, type CaseFile, type Clue, type ClueKind, type Cost, type CrimeCommand, type EntityId, type GameState, type Inspector, type MapDef, type PropertyDef, type RejectReason,
  type SimContext, type Vec2,
} from '../types';
import { homeById, inHome, roomFor, spawnEnemy } from '../world';
import { hiddenSpot, rankEntries } from '../world/spawn';
import { sendAway } from './actors';
import {
  SEARCH, SMALL, addStep, isMinor, isNamed, isOpen, isTheft, linkClue, linkOf, linkedCases, makeKnown, nameHim, num, outing, putClue, range, realEffect, refresh, sceneOf, shareOf, spareEffect, streetName,
} from './common';
import { callEmergency, carsBusy, travelTime } from './emergency';
import { gap, lodgingOf, towerAt } from './place';
import { isStained } from './traces';

const Q = CRIME.inquiry;

// --- Inspecteur ----------------------------------------------------------------------

export const inspectorOf = (state: GameState, file: CaseFile): Inspector | null => state.crime.inspectors.find((i) => i.id === file.inspectorId) ?? null;

/** Celui qui a le moins d'affaires. Ils sont quatre au plus et se souviennent du joueur. */
function assign(ctx: SimContext, file: CaseFile): void {
  const { state, rng } = ctx, { crime } = state;
  const load = (i: Inspector) => crime.cases.filter((c) => c.inspectorId === i.id && isOpen(c)).length;
  let who = [...crime.inspectors].sort((a, b) => load(a) - load(b) || a.id - b.id)[0] as Inspector | undefined;
  if (crime.inspectors.length < Q.inspectors && (!who || load(who) > 0)) {
    const names = Q.names.filter((n) => !crime.inspectors.some((i) => i.name === n));
    const weights = Object.fromEntries(INSPECTOR_TEMPERS.map((t) => [t, Q.tempers[t].weight])) as Record<Inspector['temper'], number>;
    who = { id: newId(state), name: rng.pick(names), temper: rng.weighted(weights), grudge: 0, boughtUntil: 0 };
    crime.inspectors.push(who);
  }
  if (who) file.inspectorId = who.id;
}

/** L'inspecteur est là : l'affaire devient une enquête. */
export function startInquiry(ctx: SimContext, file: CaseFile): void {
  const { state, map } = ctx, { now } = state.time;
  if (file.status !== 'signale' && file.status !== 'cache') return;
  file.status = 'enquete';
  assign(ctx, file);
  const who = inspectorOf(state, file), gang = file.streetId !== null && map.streets[file.streetId] ? state.streets[file.streetId].gang : null;
  file.memo.indiceA = now;
  file.nextAt = now + pace(ctx, file);
  if (gang) file.suspects.push({ name: GANGS[gang].name, gang, isPlayer: false, weight: Q.gangWeight[file.byPlayer ? 0 : 1] });
  addStep(ctx, file, 'suspect', null, `${who ? `L'inspecteur ${who.name} (${Q.tempers[who.temper].name.toLowerCase()})` : 'Un inspecteur'} prend l'affaire.`);
}
const pace = (ctx: SimContext, file: CaseFile): number => {
  const who = inspectorOf(ctx.state, file);
  return range(ctx, Q.interval) * (isMinor(file) ? SMALL.pace : 1) / (who ? Q.tempers[who.temper].speed : 1);
};

/** Ce que chaque indice relevé pèse vraiment : ville plus dure, inspecteur qui connaît déjà le joueur, disparition plus lente. */
function weigh(state: GameState, file: CaseFile): number {
  const who = inspectorOf(state, file);
  // Il n'en veut au joueur que s'il sait que c'est lui.
  const grudge = isNamed(file) ? (who?.grudge ?? 0) / 100 : 0;
  return (1 + hardness(state)) * (1 + grudge * Q.grudgeWeight) * (file.discovery.missing ? CRIME.discovery.missing.progressMult : 1);
}

export function stepInquiry(ctx: SimContext, file: CaseFile): void {
  const { state } = ctx, { now } = state.time;
  // Un locataire bien informé prévient aussitôt.
  const wait = tenantAllies(state, 'informateur').length ? 0 : Q.knownAfter * (1 - legacyBonus(state, 'info_enquete'));
  if (typeof file.memo.signaleA === 'number' && !file.known && now >= file.memo.signaleA + wait) makeKnown(ctx, file);
  // Un indice qu'on n'a pas relevé à temps est perdu ; un témoin mort ou parti ne parlera plus.
  file.clues = file.clues.filter((c) => c.collected || ((c.until === null || now < c.until) && !(c.kind === 'temoin' && c.ref?.includes(':') && !canTalk(state, c.ref))));
  if (file.status === 'signale' && now >= startAt(file) && !isAwaited(state, file)) startInquiry(ctx, file);
  if (file.status === 'mandat') { stepWarrant(ctx, file); return; }
  // Un petit délit seul n'occupe pas la police longtemps.
  if (file.status === 'enquete' && isMinor(file) && now - num(file.memo, 'signaleA', file.at) >= SMALL.life && file.progress < Q.warrantAt && !linkedCases(state, file)) { close(ctx, file); return; }
  if (file.status !== 'enquete' || file.nextAt === null || now < file.nextAt) return;
  file.nextAt = now + pace(ctx, file);
  advance(ctx, file);
}
/** L'inspecteur arrive avec les secours. Sans eux (petite affaire, scène attaquée), l'enquête commence quand même. */
const startAt = (f: CaseFile): number => num(f.memo, 'enqueteA', f.discovery.stage === 'trouve' ? num(f.memo, 'signaleA') + CRIME.emergency.stay.police * (isMinor(f) ? 1 : 2) : Infinity);
/** Son inspecteur est en route, ou attend à l'écart que les tirs cessent : rien ne commence avant lui. */
const isAwaited = ({ crime }: GameState, f: CaseFile): boolean => crime.calls.some((c) => c.kind === 'inspecteur' && c.status === 'route' && (c.caseId === f.id || f.memo.pris_inspecteur === c.id));
/** À l'hôpital, il parle quand même. */
const canTalk = (state: GameState, id: string): boolean => whereIs(state, id, state.time.now) !== null;

// --- Le nom du joueur ------------------------------------------------------------------

/** Armes que la police a reliées au joueur : `crime.memo.arme_<objet>` dit comment. */
const armKey = (ref: string) => `arme_${ref}`;
/** Un seul indice relevé qui mène à lui suffit. Une arme déjà reliée à lui relie toutes ses autres affaires. */
function reasonOf({ crime }: GameState, file: CaseFile): string | null {
  for (const c of file.clues) {
    if (!c.collected) continue;
    const why = linkOf(file, c) ?? (c.kind === 'arme' && c.ref !== null ? crime.memo[armKey(c.ref)] : null);
    if (typeof why === 'string') return why;
  }
  return null;
}
/** Nomme le joueur partout où un indice relevé mène à lui, et nulle part ailleurs. */
export function settleNames(ctx: SimContext): void {
  const { crime } = ctx.state, own = crime.cases.filter((c) => c.byPlayer && (c.status === 'enquete' || c.status === 'mandat'));
  for (let again = true; again;) {
    again = false;
    for (const file of own) {
      const why = isNamed(file) ? null : reasonOf(ctx.state, file);
      if (why) { nameHim(ctx, file, why); again = true; }
      if (!isNamed(file)) continue;
      for (const c of file.clues) if (c.kind === 'arme' && c.ref !== null && c.collected && crime.memo[armKey(c.ref)] === undefined) {
        crime.memo[armKey(c.ref)] = "l'arme a servi dans une affaire où tu es nommé";
        again = true;
      }
    }
  }
}
/** La police tient ces armes, et sait qu'elles sont à lui. */
function seizeArms({ state: { crime } }: SimContext, itemIds: readonly (EntityId | null)[], why: string): void {
  for (const id of itemIds) if (id !== null && crime.weapons[String(id)]) crime.memo[armKey(String(id))] = why;
}
/** Preuve d'une affaire ouverte : la police garde l'arme, plus personne ne s'en sert. */
function keepArms(ctx: SimContext, itemIds: readonly (EntityId | null)[]): void {
  const { state } = ctx, { player } = state;
  for (const id of new Set(itemIds)) {
    if (id === null || !state.items[id] || !state.crime.cases.some((c) => c.byPlayer && isOpen(c) && c.clues.some((k) => k.kind === 'arme' && k.ref === String(id)))) continue;
    player.weapons = player.weapons.map((w) => (w === id ? null : w)) as typeof player.weapons;
    for (const man of [player.man, ...state.men]) if (man.equipment.arme === id) man.equipment.arme = null;
    loseItem(ctx, id);
  }
}
/** Dossier d'une ancienne partie, où chaque indice nommait le joueur : on ne garde son nom que si un indice relevé mène vraiment à lui. */
export function repair(ctx: SimContext, file: CaseFile): void {
  const { memo } = file;
  memo.regle = 1;
  if (!file.byPlayer) return;
  if (memo.vu === true) memo.visage = true;
  for (const c of file.clues) {
    if (c.kind === 'temoin') linkClue(file, c, "un témoin t'a vu");
    if (c.kind === 'objet_revendu') linkClue(file, c, 'un objet volé a été revendu par toi');
    if (c.kind === 'camera') linkClue(file, c, "une caméra t'a filmé");
    if (c.kind === 'vetement' && c.collected) { memo.tacheVue = true; linkClue(file, c, 'tes vêtements tachés ont été remarqués'); }
  }
  const why = reasonOf(ctx.state, file);
  if (why) { if (isNamed(file)) memo.nomme = why; }
  else if (file.status === 'signale' || file.status === 'enquete') {
    file.suspects = file.suspects.filter((s) => !s.isPlayer);
    file.steps = file.steps.filter((s) => s.text !== 'Ton nom apparaît dans le dossier.');
  }
}
/** Arrêté, où que ce soit : son arme et sa voiture parlent pour lui. */
function searchHim(ctx: SimContext): void {
  const { state } = ctx, { player, crime } = state;
  const arms = [...player.weapons, player.man.equipment.arme];
  seizeArms(ctx, arms, "tu avais l'arme du crime sur toi");
  const car = vehicleById(state, state.mission?.units.find((u) => u.manId === PLAYER_ID)?.vehicleId ?? null);
  for (const file of crime.cases) {
    if (!file.byPlayer || (file.status !== 'signale' && file.status !== 'enquete')) continue;
    for (const c of file.clues) {
      const mine = c.kind === 'arme' ? arms.some((id) => String(id) === c.ref) : c.kind === 'voiture' && car !== null && (c.ref === plateOf(car.id) || c.ref === String(car.id));
      if (!mine) continue;
      if (c.kind === 'voiture') linkClue(file, c, 'tu étais dans la voiture recherchée');
      // Saisie sur lui, elle est relevée aussitôt.
      if (file.status === 'enquete' && !c.collected) take(ctx, file, c);
    }
  }
  keepArms(ctx, arms);
}
export function take(ctx: SimContext, file: CaseFile, clue: Clue): void {
  clue.collected = clue.known = true;
  clue.strength = Math.min(100, Math.round(clue.strength * weigh(ctx.state, file)));
  file.memo.indiceA = ctx.state.time.now;
  refresh(ctx, file, clue.id);
}
/** Encore sur les lieux. Dans un immeuble, les étages comptent tous : la police l'attend en bas. Une fois dans la rue, plus rien ne le relie à un étage. */
function onScene(map: MapDef, file: CaseFile, at: Vec2): boolean {
  const scene = sceneOf(map, file), tower = towerAt(map, scene);
  return tower ? towerAt(map, at) === tower : gap(scene, at) <= Q.caughtRange;
}
/** Arrêté sur le lieu de son crime : l'inspecteur n'a plus à chercher, tout ce qui traîne là est relevé aussitôt et l'affaire est jugée. */
export function redHanded(ctx: SimContext): void {
  const caught = ctx.events.find((e) => e.type === 'player_caught');
  if (!caught) return;
  const { state } = ctx;
  searchHim(ctx);
  for (const file of state.crime.cases) {
    if (!file.byPlayer || (file.status !== 'signale' && file.status !== 'enquete') || !onScene(ctx.map, file, caught.pos)) continue;
    startInquiry(ctx, file);
    putClue(ctx, file, { kind: 'temoin', ref: 'police', label: "Des agents t'ont pris sur place.", known: true, link: 'la police t\'a pris sur place' });
    nameHim(ctx, file, 'la police t\'a pris sur place');
    makeKnown(ctx, file);
    for (const clue of file.clues) {
      if (clue.collected) continue;
      clue.collected = clue.known = true;
      clue.strength = Math.min(100, Math.round(clue.strength * weigh(state, file)));
    }
    file.memo.indiceA = state.time.now;
    refresh(ctx, file, null);
  }
  settleNames(ctx);
}
/** Des vêtements tachés que personne n'a remarqués ne sont une piste pour personne. */
const isOut = (file: CaseFile, c: Clue): boolean => c.kind !== 'vetement' || file.memo.tacheVue === true || !file.byPlayer;

function advance(ctx: SimContext, file: CaseFile): void {
  const { state, rng } = ctx, { now } = state.time, who = inspectorOf(state, file);
  if (who && who.boughtUntil > now) return;
  // D'autres affaires à son nom ont pu s'ouvrir ou se fermer depuis.
  if (isMinor(file)) refresh(ctx, file, null);
  // Son nom est venu après coup, sur une affaire déjà solide.
  if (isNamed(file) && file.progress >= Q.warrantAt) { warrant(ctx, file); return; }
  const waiting = file.clues.filter((c) => !c.collected && isOut(file, c));
  if (!waiting.length) {
    if (now - num(file.memo, 'indiceA', file.at) >= Q.coldAfter * (isMinor(file) ? Q.minorCold : 1)) close(ctx, file);
    // Un rival bien accusé finit par payer, tant que rien ne mène au joueur.
    else if (!file.byPlayer || (file.memo.rival === true && !isNamed(file))) blame(ctx, file);
    return;
  }
  // Le méthodique prend le plus solide, les autres ce qui leur tombe sous la main.
  const clue = who?.temper === 'methodique' ? waiting.reduce((a, b) => (b.strength > a.strength ? b : a)) : rng.pick(waiting);
  clue.collected = true;
  clue.strength = Math.min(100, Math.round(clue.strength * weigh(state, file)));
  if (file.known) clue.known = true;
  file.memo.indiceA = now;
  addStep(ctx, file, 'indice', clue.kind === 'temoin' && clue.ref?.includes(':') ? clue.ref : null, `Indice relevé : ${clue.label}`);
  if (!file.byPlayer) { blame(ctx, file); return; }
  refresh(ctx, file, clue.id);
  settleNames(ctx);
  // Sans nom, aucun juge ne signe : l'affaire peut être complète et le coupable rester inconnu.
  if (!isNamed(file)) return;
  if (who) who.grudge = Math.min(100, who.grudge + Q.grudgeStep * Q.tempers[who.temper].grudge);
  if (file.progress >= Q.warrantAt) warrant(ctx, file);
}
/** Affaire d'un autre : le joueur n'y risque rien, le vrai suspect finit par se dessiner. */
function blame(ctx: SimContext, file: CaseFile): void {
  const s = file.suspects.filter((o) => !o.isPlayer).sort((a, b) => b.weight - a.weight)[0];
  if (!s || s.weight >= 100) { close(ctx, file, s ? 'autre_coupable' : 'classe'); return; }
  s.weight = Math.min(100, s.weight + Q.blameStep);
}
export function close(ctx: SimContext, file: CaseFile, outcome: 'classe' | 'autre_coupable' = 'classe'): void {
  file.status = 'classe';
  file.nextAt = null;
  file.memo.issue = outcome;
  addStep(ctx, file, 'classe', null, outcome === 'classe' ? `Plus aucune piste : l'affaire est classée${!file.byPlayer || isNamed(file) ? '' : file.suspects.some((s) => s.gang === null) ? ', faute de preuves' : ', coupable inconnu'}.` : 'Un autre coupable est désigné.');
}

// --- Mandat, perquisition, arrestation ----------------------------------------------------

/** Le lieu au plus fort lien : celui du crime, puis le plus proche, planque de départ comprise. null : cette planque. */
function targetOf({ state, map }: SimContext, file: CaseFile): string | null {
  const own = map.properties.filter((p) => (state.estate.list[p.id]?.tenure ?? 'aucune') !== 'aucune')
    .map((p) => ({ id: p.id, gap: (p.homeId ?? p.buildingId) === lodgingOf(file) ? -1 : distance(p.door, file.pos) })).sort((a, b) => a.gap - b.gap)[0];
  return own && own.gap < distance(rectCenter(map.hideout.entrance), file.pos) ? own.id : null;
}
/** Où ils vont fouiller, pour les phrases du téléphone. */
export const searchPlace = (map: MapDef, { warrant: w }: CaseFile): string => map.properties.find((p) => p.id === w?.propertyId)?.name ?? 'la planque';
function warrant(ctx: SimContext, file: CaseFile): void {
  const at = ctx.state.time.now + range(ctx, Q.searchDelay), propertyId = targetOf(ctx, file);
  file.status = 'mandat';
  file.nextAt = at;
  file.warrant = { propertyId, at, done: false };
  addStep(ctx, file, 'mandat', null, `Le juge signe un mandat contre ${ctx.state.player.man.name}.`);
  ctx.emit({ type: 'warrant_issued', caseId: file.id, propertyId, at });
}
function stepWarrant(ctx: SimContext, file: CaseFile): void {
  const { state, map } = ctx, { now } = state.time, w = file.warrant, { memo } = file;
  if (!w) return;
  const def = map.properties.find((p) => p.id === w.propertyId) ?? null;
  if (!w.done) {
    if (now < w.at) return;
    // Seuls des agents venus en voiture entrent dans un bien : la fouille attend un peu que les autres secours repartent.
    if (def && carsBusy(ctx, def.door) && num(memo, 'reports') < SEARCH.delays) {
      memo.reports = num(memo, 'reports') + 1;
      w.at = file.nextAt = now + SEARCH.delay;
      return;
    }
    w.done = true;
    // `ai/scene.ts` lit `done` : les agents envoyés à cette adresse entrent. Ce qu'ils trouvent se décide quand ils ressortent.
    if (def) callEmergency(ctx, 'police', def.door, null, null);
    memo.fouilleA = def ? now + travelTime(ctx, 'police', def.door) + SEARCH.stay : now;
    file.nextAt = memo.fouilleA;
    if (def) addStep(ctx, file, 'perquisition', null, `La police part fouiller : ${def.name}.`);
    return;
  }
  if (memo.arretA === undefined) {
    if (!searchDone(ctx, file, def?.door ?? null)) return;
    // Ce qu'il reste à trouver ici : l'arme, des vêtements tachés, un corps, des objets volés. Ce qui est rangé ailleurs n'est pas trouvé.
    // La réserve est à la planque de départ, nulle part ailleurs.
    const base = def === null, here = isAt(state, map, def), arms = armsAt(state, base, here);
    const taken: string[] = [];
    const seize = (clue: Clue | null | undefined, what: string) => {
      if (clue === undefined) return;
      taken.push(what);
      if (!clue) return;
      clue.known = true;
      // Déjà relevé : rien de neuf à annoncer.
      if (!clue.collected) { clue.collected = true; refresh(ctx, file, clue.id); }
    };
    seize(file.clues.find((c) => c.kind === 'arme' && c.ref !== null && arms.includes(Number(c.ref))), "l'arme du crime");
    if (here && isStained(state)) seize(file.clues.find((c) => c.kind === 'vetement') ?? null, 'des vêtements tachés');
    if (def !== null && state.npc.bodies.some((b) => b.id === file.bodyId && isStored(state, map, def, b))) {
      seize(putClue(ctx, file, { kind: 'corps', ref: 'perquisition', label: 'Le corps était caché chez toi.' }), 'le corps');
      // Saisi pour de bon : plus rien à découvrir, et rien qui reste sur place.
      if (state.player.bodyId !== file.bodyId) {
        removeBody(ctx, file.bodyId!);
        memo.emporte = true;
        Object.assign(file.discovery, { stage: 'trouve', nextAt: null, missing: false });
      }
    }
    const loot = isTheft(file) ? [...(base ? state.finance.goods : []), ...(here ? state.player.bag : [])] : [];
    if (loot.length > 0) {
      seize(putClue(ctx, file, { kind: 'objet_revendu', ref: 'perquisition', label: 'Des objets volés retrouvés chez toi.' }), 'des objets volés');
      if (base) state.finance.goods = [];
      if (here) takeGoods(ctx, state.player.bag.map((g) => g.id));
    }
    // Ce qu'ils trouvent parle aussi pour ses autres affaires.
    seizeArms(ctx, arms, "l'arme du crime était chez toi");
    settleNames(ctx);
    keepArms(ctx, arms);
    const seen = taken.length > 0;
    addStep(ctx, file, 'perquisition', null, `${def ? `Perquisition : ${def.name}.` : 'Perquisition à la planque.'} ${seen ? `La police repart avec ${taken.join(', ')}.` : 'Rien de probant.'}`);
    ctx.emit({ type: 'property_searched', caseId: file.id, propertyId: w.propertyId, found: seen });
    memo.arretA = now + range(ctx, Q.arrest.after);
    file.nextAt = memo.arretA;
    return;
  }
  stepArrest(ctx, file);
}
/** Le joueur est-il dans le lieu fouillé ? Hors de toute sortie, il est à la planque. */
function isAt(state: GameState, map: MapDef, def: PropertyDef | null): boolean {
  const u = playerUnit(state);
  if (!state.mission || !u) return def === null && state.player.status.kind === 'libre';
  return def ? isWithin(map, def, u.pos) : !isUpstairs(u.pos) && inRect(u.pos, map.hideout.interior);
}
/** Entre les murs de ce bien. La rue devant la porte n'en fait pas partie. */
const isWithin = (map: MapDef, def: PropertyDef, pos: Vec2): boolean => {
  const flat = homeById(map, def.homeId ?? null);
  return flat ? inHome(map, flat, pos) : !isUpstairs(pos) && map.buildings.some((b) => b.id === def.buildingId && inRect(pos, b.rect));
};
/** Ce corps est dans le bien : entre ses murs, ou dans le coffre d'une voiture rangée à son garage. */
const isStored = (state: GameState, map: MapDef, def: PropertyDef, b: Body): boolean => (b.vehicleId === null
  ? isWithin(map, def, b.pos) : state.garage.some((v) => v.id === b.vehicleId && v.place === def.id));
/** Armes qui se trouvent là : la réserve et les hommes restés à la base, plus ce que le joueur a sur lui s'il y est. */
function armsAt(state: GameState, base: boolean, here: boolean): EntityId[] {
  return Object.keys(state.items).map(Number).filter((id) => {
    const owner = ownerOf(state, id);
    if (owner === state.player.man) return here;
    return base && (!owner || (!isAway(state, owner.id) && !state.mission?.units.some((u) => u.manId === owner.id)));
  });
}
/** Fouille finie : sous les yeux du joueur, le premier agent est ressorti (`memo.fouille`, posé par `ai/scene.ts`). Ailleurs, l'heure suffit. */
function searchDone({ state }: SimContext, file: CaseFile, door: Vec2 | null): boolean {
  const { now } = state.time, until = num(file.memo, 'fouilleA');
  const call = door && state.crime.calls.find((c) => c.kind === 'police' && distance(c.pos, door) < 1);
  const crew = call ? call.unitIds.flatMap((id) => unitById(state, id) ?? []) : [];
  if (!call || !crew.length || call.vehicleId === null || now >= until + SEARCH.late) return now >= until;
  return call.status === 'repart' || crew.some((u) => u.ai?.memo.fouille === true);
}
/**
 * Des agents viennent le prendre, sans que la jauge bouge : `ai` les conduit, l'arrestation est celle de la V3, puis `justice` ouvre le
 * procès. Ils ne le cherchent qu'en ville. S'il leur échappe, d'autres reviendront.
 */
function stepArrest(ctx: SimContext, file: CaseFile): void {
  const { state } = ctx, { now } = state.time, { memo } = file, mission = outing(state), u = mission && playerUnit(state);
  if (now < num(memo, 'arretA', Infinity) || state.player.status.kind !== 'libre') return;
  if (!mission || !u || !isActive(u) || mission.kind !== 'sortie' || state.homes.active?.enteredBy || roomFor(ctx, mission, Q.arrest.agents) < Q.arrest.agents) return;
  // Une seule équipe à la fois, même avec trois mandats.
  if (num(state.crime.memo, 'arretA', -Infinity) > now) return;
  const spots = rankEntries(ctx, mission, [], u.pos);
  let sent = 0;
  for (let i = 0; i < Q.arrest.agents; i++) {
    const spot = hiddenSpot(ctx, mission, spots);
    if (!spot) break;
    const a = spawnEnemy(ctx, mission, 'agent', 'police', spot, u.pos, u.pos);
    if (!a.ai) continue;
    a.ai.mode = 'mefiant';
    a.ai.awareness = 100;
    // On leur a dit où il est, et le temps d'y aller.
    a.ai.lastSeen = { unitId: u.id, pos: { ...u.pos }, at: now + Q.arrest.patience };
    a.ai.memo.arrete = true;
    sent++;
  }
  if (!sent) return;
  memo.arretA = state.crime.memo.arretA = now + range(ctx, Q.arrest.retry);
  if (memo.cherche !== true) addStep(ctx, file, 'arrestation', null, `Des agents ont l'ordre d'arrêter ${state.player.man.name}.`);
  memo.cherche = true;
}

// --- Pour `justice` -------------------------------------------------------------------------

export function chargeableIds(state: GameState): EntityId[] {
  const own = state.crime.cases.filter((c) => c.status === 'mandat' || (c.status === 'enquete' && c.progress >= Q.chargeFrom && isNamed(c))), ids = own.map((c) => c.id);
  // Trop peu pour un juge : l'arrestation simple suffit, et ferme ces dossiers (`pettyFiles`).
  return own.some((c) => c.status === 'mandat' || Q.grave.includes(c.kind)) || chargeFor(state, ids) >= Q.simpleUnder ? ids : [];
}
/** Petits dossiers à son nom qu'une arrestation sans procès règle en même temps. Aucun si un procès l'attend. */
export function pettyFiles(state: GameState): EntityId[] {
  return chargeableIds(state).length ? [] : state.crime.cases.filter((c) => c.byPlayer && c.status === 'enquete' && isNamed(c) && !Q.grave.includes(c.kind)).map((c) => c.id);
}
/** L'affaire la plus lourde, plus une petite part des autres. */
export function chargeFor(state: GameState, ids: readonly EntityId[]): number {
  const own = state.crime.cases.filter((c) => ids.includes(c.id)).map((c) => c.progress * Q.severity[c.kind]).sort((a, b) => b - a);
  return Math.round(Math.min(100, own.reduce((n, v, i) => n + (i ? v * Q.otherCases : v), 0)));
}

// --- Actions du joueur ------------------------------------------------------------------------

type CaseAction = Extract<CrimeCommand, { type: 'case_action' }>;
const AIMS: Record<CaseActionId, ClueKind | null> = { intimider: 'temoin', payer: 'temoin', jeter_arme: 'arme', repeindre: 'voiture', accuser: null, corrompre: null };
const costOf = (action: CaseActionId): Cost => ({ ...noCost(), money: CRIME.actions[action].cost });

/** Raté, il s'est montré : son nom entre au dossier s'il n'y était pas. L'interface le dit avant. */
export const GIVEN_AWAY: Partial<Record<CaseActionId, string>> = {
  intimider: 'le témoin a répété tes menaces', payer: "le témoin a parlé de ton argent", jeter_arme: "on t'a vu avec l'arme", accuser: "ta fausse piste menait à toi",
};
/** Chance qu'un inspecteur prenne l'enveloppe. 0 : inutile de lui en parler. */
export const bribeOdds = (who: Inspector | null): number => (who ? CRIME.actions.corrompre.success * Q.tempers[who.temper].bribe : 0);
/** Ce que l'action change vraiment à l'avancement : réussie, puis ratée. `later` : le reste d'une baisse, retenu sur les prochains indices. Pour l'interface. */
export function effectOf(state: GameState, file: CaseFile, action: CaseActionId, clue: Clue | null): { win: number; lose: number; later: number } {
  const { strength, backfire } = CRIME.actions[action];
  return { win: realEffect(state, file, clue, strength), lose: realEffect(state, file, null, backfire), later: clue ? 0 : spareEffect(state, file, strength) };
}
/** Poids vrai d'un indice dans ce dossier. Pour l'interface. */
export const clueWeight = (state: GameState, file: CaseFile, clue: Clue): number => Math.round(clue.strength * shareOf(state, file));
/** La voiture de cet indice, dehors ou au garage. */
function carOf({ traffic, garage }: GameState, ref: string | null) {
  const mine = (v: { id: EntityId }) => ref !== null && (ref === plateOf(v.id) || ref === String(v.id));
  return traffic.vehicles.find((v) => mine(v) && v.mode !== 'epave') ?? garage.find(mine) ?? null;
}
export function checkAction(state: GameState, c: CaseAction): RejectReason | null {
  const file = state.crime.cases.find((o) => o.id === c.caseId);
  if (!file || !file.known) return 'introuvable';
  if (state.player.status.kind !== 'libre') return 'personnage_indisponible';
  if (!isOpen(file)) return 'trop_tard';
  const kind = AIMS[c.action];
  if (kind !== null) {
    const clue = file.clues.find((o) => o.id === c.clueId);
    if (!clue || !clue.known || clue.kind !== kind) return 'introuvable';
    if (clue.action !== null) return 'deja_fait';
    if (c.action === 'jeter_arme') {
      const item = itemById(state, Number(clue.ref));
      // Rangée d'abord : on ne jette pas une arme qu'un homme porte.
      if (item && ownerOf(state, item.id)) return 'objet_equipe';
    }
    if (c.action === 'repeindre' && !carOf(state, clue.ref)) return 'introuvable';
  } else if (c.action === 'accuser') {
    if (c.gang === null || !GANG_IDS.includes(c.gang)) return 'introuvable';
    if (file.memo.accuse === true) return 'deja_fait';
  } else {
    // Payer pour faire oublier un nom que personne n'a : ce serait se dénoncer.
    if (!isNamed(file)) return 'inutile';
    const who = inspectorOf(state, file);
    if (!who) return 'pas_encore_disponible';
    if (file.memo.corrompu === true || who.boughtUntil > state.time.now) return 'deja_fait';
    if (bribeOdds(who) <= 0) return 'conditions_non_remplies';
  }
  return canPay(state, costOf(c.action), 'libre') ? null : 'trop_cher';
}
export function applyAction(ctx: SimContext, c: CaseAction): RejectReason | null {
  const reason = checkAction(ctx.state, c);
  if (reason) return reason;
  const { state, rng } = ctx, file = state.crime.cases.find((o) => o.id === c.caseId)!, data = CRIME.actions[c.action], { memo } = file;
  const cost = costOf(c.action);
  if (cost.money > 0 && !payFrom(ctx, cost, 'libre', 'justice')) return 'trop_cher';
  const clue: Clue | null = file.clues.find((o) => o.id === c.clueId) ?? null, who = inspectorOf(state, file);
  const success = rng.chance(c.action === 'corrompre' ? bribeOdds(who) : data.success);
  if (AIMS[c.action] !== null && clue) {
    clue.action = c.action;
    if (success) {
      clue.strength = Math.max(0, clue.strength + data.strength);
      if (clue.kind === 'temoin' && clue.ref !== null) memo[`muet_${clue.ref}`] = true;
      if (clue.strength <= 0) file.clues = file.clues.filter((o) => o !== clue);
      if (c.action === 'jeter_arme' && clue.ref !== null) delete state.crime.memo[armKey(clue.ref)];
    }
    // Payée, la peinture est faite, même si elle ne trompe personne.
    if (c.action === 'repeindre') {
      const car = carOf(state, clue.ref)!;
      Object.assign(car, { tint: (car.tint + rng.int(1, ESTATE.cars.tints - 1)) % ESTATE.cars.tints, disguised: true });
      if ('wanted' in car) car.wanted = false;
    }
    // Partie pour de bon, même si on l'a vu faire : elle n'est plus dans la réserve.
    if (c.action === 'jeter_arme' && clue.ref !== null) { loseItem(ctx, Number(clue.ref)); delete state.crime.weapons[clue.ref]; }
  } else if (c.action === 'accuser' && c.gang !== null) {
    memo.accuse = true;
    if (success) {
      const s = file.suspects.find((o) => o.gang === c.gang), name = GANGS[c.gang].name;
      if (s) s.weight = Math.max(s.weight, Q.blame); else file.suspects.push({ name, gang: c.gang, isPlayer: false, weight: Q.blame });
      memo.ecart = num(memo, 'ecart') + data.strength;
      memo.rival = true;
    }
  } else {
    memo.corrompu = true;
    if (success && who) { who.boughtUntil = state.time.now + Q.boughtFor; memo.ecart = num(memo, 'ecart') + data.strength; }
  }
  const why = success || !file.byPlayer ? undefined : GIVEN_AWAY[c.action];
  if (!success) {
    memo.ecart = num(memo, 'ecart') + data.backfire;
    if (who && (isNamed(file) || why)) who.grudge = Math.min(100, who.grudge + data.backfire * Q.tempers[who.temper].grudge * Q.grudgeWeight);
  }
  addStep(ctx, file, 'indice', null, `${data.name} : ${success ? 'ça a marché.' : "ça s'est retourné contre toi."}`, true);
  if (why) nameHim(ctx, file, why);
  ctx.emit({ type: 'case_action_done', caseId: file.id, action: c.action, success });
  refresh(ctx, file, clue?.id ?? null);
  return null;
}

/** Objets volés revendus depuis le dernier passage : un receleur peut parler. Une commande de vente n'est vue par aucun pas. */
export function watchSales(ctx: SimContext): void {
  const { state, rng } = ctx, { crime, finance } = state;
  for (const [id, f] of Object.entries(finance.fences)) {
    const key = `achats_${id}`, before = num(crime.memo, key, f.bought);
    crime.memo[key] = f.bought;
    if (f.bought <= before || !rng.chance(Q.resaleChance)) continue;
    const file = [...crime.cases].reverse().find((c) => isOpen(c) && c.byPlayer && isTheft(c));
    if (file) putClue(ctx, file, { kind: 'objet_revendu', ref: id, label: 'Un objet volé est réapparu chez un receleur.', link: 'un objet volé a été revendu par toi' });
  }
}
