/**
 * Découverte : le monde réagit même quand personne n'a rien vu, juste plus tard. Chaque étape a son habitant et son heure.
 *
 * `memo.mode` : `maison` (chaîne complète), `rue` (un passant), `absent` (corps introuvable), `coffre`, `vol` (retour de l'habitant),
 * `porte` (le joueur porte le corps), `palier` (quelqu'un de l'immeuble passe par là, personne d'autre). Heures de la chaîne, en `time.now` : `tSignes`, `tCollegue`, `tProche`, `tVoisins`, `tFin`.
 * `voisinA` : d'ici là, un voisin remarque la porte d'un appartement.
 * `visiteA` : le visiteur arrive ; `acteur` : son unité. `policeA` : la police arrive et force la porte. `temoinId`, `appelA` : quelqu'un
 * vient de voir le corps et téléphone.
 */
import { CRIME, HOMES, MISSIONS, PEOPLE, STREETS } from '../../data';
import { clockOf, publishNews, smellMult } from '../city';
import { finderOf, linksOf, isWatched, householdOf, peopleNear, peopleOf, presentAt, setFate, tell, whereIs } from '../npc';
import { playerUnit } from '../player/move';
import { clamp, distance, inRect, isActive, isUpstairs, manById, rectDistance, unitById, vehicleById } from '../query';
import {
  GESTURE_IDS,
  type Body, type CaseFile, type DiscoveryStage, type EntityId, type GameState, type GestureId, type Interaction, type LinkKind, type Person,
  type RejectReason, type SimContext, type Vec2,
} from '../types';
import { doorState, flatsOf, floorOf, getMap, homeById, housesOf, inHome } from '../world';
import { actorOf, spawnActor, walkTo } from './actors';
import { goUp, isTucked, leaveScene, tripOf } from './climb';
import {
  FIND, RESPONSE, addStep, agree, de, inSight, inline, isAround, isDead, isMinor, isNewRule, isNear, isOpen, lastAct, linkBetween, makeKnown, nameOf, num, outing, person, personIdOf, placeIn, putClue, range, sceneOf, streetName,
} from './common';
import { bodiesOf, callEmergency, callExperts, travelTime } from './emergency';
import { atFloor, gap, homeAt, inBlock, isFlat as isFlatOf, isIndoors, lodgingOf, passersAt, placeIdAt, setLodging, strangerAt, strangerUnit, streetSide, towerAt, type Neighbour, upstairsName, wayName } from './place';
import { heistNews, isBigJob, lookOf } from './heist';
import { type Look, bareFace } from './sight';
import { addTraceAt } from './traces';

const D = CRIME.discovery;
/** Pas entre deux regards sur les dossiers. */
export const EVERY = 10;
/** Marge entre l'appel et l'heure où la police force la porte. */
const LEAD = 2;
const STREET_SIGHT: Partial<Record<CaseFile['kind'], string>> = { meurtre: 'le corps', agression: 'un blessé', incendie: 'les flammes', enlevement: "quelqu'un qu'on emmenait de force" };
const LINK_NAMES: Record<LinkKind, string> = { famille: 'de la famille', collegue: 'du travail', voisin: 'du voisinage' };

const isFound = (f: CaseFile): boolean => f.discovery.stage === 'trouve';
const chain = (f: CaseFile): boolean => f.memo.mode === 'maison';
const roommates = (state: GameState, file: CaseFile): string[] => {
  const id = file.victim?.personId ?? null, me = person(state, id);
  return me ? peopleIn(state, me.buildingId).filter((p) => p.id !== id && p.dwelling === me.dwelling && isAround(state, p.id)).map((p) => p.id) : [];
};
function peopleIn(state: GameState, buildingId: string): Person[] {
  const own = peopleOf(state, buildingId);
  // Une boutique a ses commerçants, que `peopleOf` range à leur logement. Un appartement a les siens, pas tout l'immeuble.
  return own.length ? own : householdOf(state, buildingId).flatMap((r) => person(state, r.id) ?? []);
}
const isFlat = (f: CaseFile): boolean => isFlatOf(getMap(), f);
const HOME = new Set(['chez_soi', 'dort', 'deuil']);
/** Chez lui à cette heure. Pour une maison, c'est y être, même en visite. */
function isAtHome(state: GameState, file: CaseFile, id: string, now: number): boolean {
  const at = whereIs(state, id, now);
  if (at === null) return false;
  return isFlat(file) ? at.buildingId === file.homeId || (at.buildingId === file.buildingId && HOME.has(at.activity)) : at.buildingId === file.buildingId;
}
const isNight = (now: number): boolean => { const { from, to } = HOMES.tower.night, { hour } = clockOf(now); return hour >= from || hour < to; };


// --- Prévoir ---------------------------------------------------------------------------

/** Tire les heures de toute la chaîne d'un coup : le joueur peut ensuite les repousser par ses gestes. */
export function planHome(ctx: SimContext, file: CaseFile): void {
  const { state, map } = ctx, { memo } = file, { after } = D;
  const known = person(state, file.victim?.personId ?? null) !== null;
  const mult = !known ? 1 : roommates(state, file).length ? D.familyMult : D.aloneMult;
  const visit = FIND.visit[1], lead = leadOf(ctx, file);
  const last = Math.min(range(ctx, after.signalement), FIND.latest);
  const neighbors = Math.min(range(ctx, after.voisins) * mult, last - lead - LEAD);
  const friend = Math.max(range(ctx, after.collegue) * mult, FIND.earliest - FIND.visit[0]);
  const close = clamp(range(ctx, after.proche) * mult, friend + visit + LEAD, neighbors - visit - LEAD);
  Object.assign(memo, {
    mode: 'maison', tSignes: file.at + range(ctx, after.signes) * mult, tCollegue: file.at + friend, tProche: file.at + close,
    tVoisins: file.at + neighbors, tFin: file.at + last,
  });
  if (isFlat(file)) memo.voisinA = file.at + range(ctx, after.voisins);
  schedule(ctx, file);
}
export function planStreet(ctx: SimContext, file: CaseFile): void {
  file.memo.mode = inBlock(file.pos) ? 'palier' : 'rue';
  file.discovery.nextAt = ctx.state.time.now + range(ctx, D.street);
}
export function planBurglary(ctx: SimContext, file: CaseFile): void {
  file.memo.mode = 'vol';
  file.discovery.nextAt = ctx.state.time.now + EVERY * ctx.dt;
  if (isFlat(file)) file.memo.voisinA = file.at + range(ctx, D.after.voisins);
}

/** Le même crime vient de s'aggraver : on prévoit autrement. */
export const replan = (ctx: SimContext, file: CaseFile): void => (isIndoors(file) ? planHome : planStreet)(ctx, file);

/** Entre l'appel et la porte forcée. Sous les yeux du joueur, une vraie voiture met un peu plus longtemps. */
function leadOf(ctx: SimContext, file: CaseFile): number {
  const at = sceneOf(ctx.map, file);
  return travelTime(ctx, 'police', at) + (isNear(ctx.state, at, CRIME.emergency.liveRange) ? FIND.liveLead : LEAD);
}
const NEXT: Partial<Record<DiscoveryStage, string>> = { silence: 'tSignes', signes: 'tCollegue', collegue: 'tProche', proche: 'tVoisins', voisins: 'tFin' };
function schedule(ctx: SimContext, file: CaseFile): void {
  const { memo, discovery } = file;
  if (typeof memo.policeA === 'number') discovery.nextAt = memo.policeA;
  else if (typeof memo.visiteA === 'number') discovery.nextAt = memo.visiteA;
  else {
    const key = NEXT[discovery.stage];
    if (!key) { discovery.nextAt = null; return; }
    // Le signalement part assez tôt pour que la porte cède à l'heure dite.
    const lead = discovery.stage === 'voisins' ? leadOf(ctx, file) : 0;
    discovery.nextAt = num(memo, key) - lead;
  }
}
function setStage(ctx: SimContext, file: CaseFile, stage: DiscoveryStage, personId: string | null): void {
  file.discovery.stage = stage;
  file.discovery.byId = personId;
  ctx.emit({ type: 'case_step', caseId: file.id, stage, personId, pos: { ...sceneOf(ctx.map, file) } });
}

// --- Visiteurs --------------------------------------------------------------------------

/** Chance que ce visiteur entre : lien × caractère × porte × gestes, `enter.max` au plus. Pure. */
export function chanceOf(state: GameState, file: CaseFile, visitor: Person): number {
  const { link, temper, door, gestureMult, max } = D.enter;
  const victim = person(state, file.victim?.personId ?? null);
  const kind = linkBetween(state, victim?.id ?? null, visitor.id) ?? 'voisin';
  // Qui vit là a sa clé.
  const lives = victim !== null && victim.dwelling === visitor.dwelling;
  const way = lives && file.discovery.door === 'fermee' ? 'cle' : file.discovery.door;
  const asleep = whereIs(state, visitor.id, state.time.now)?.activity === 'dort' ? FIND.asleepMult : 1;
  return Math.min(max, file.discovery.gestures.reduce((c, g) => c * gestureMult[g], link[kind] * (lives ? FIND.sameHome : 1) * temper[visitor.temper] * door[way] * asleep));
}
/** Quelqu'un de libre parmi ses liens de cette sorte : éveillé d'abord. */
function pickVisitor(ctx: SimContext, file: CaseFile, kinds: readonly LinkKind[]): Person | null {
  const { state } = ctx, id = file.victim?.personId ?? null, { now } = state.time;
  if (id === null) return null;
  for (const kind of kinds) {
    const own = linksOf(state, id).filter((l) => l.kind === kind).map((l) => l.personId);
    // Sous le même toit, même sans lien écrit.
    const all = kind === 'famille' ? [...new Set([...own, ...roommates(state, file)])] : own;
    const free = all.filter((o) => isAround(state, o) && file.memo[`venu_${o}`] !== true);
    const awake = free.filter((o) => { const w = whereIs(state, o, now); return !w || (w.activity !== 'dort' && w.activity !== 'absent'); });
    const pool = awake.length ? awake : free;
    if (pool.length) return person(state, ctx.rng.pick(pool));
  }
  return null;
}
/** Un voisin : par ses liens, dans l'immeuble, sinon la maison habitée la plus proche. */
function neighborOf(ctx: SimContext, file: CaseFile): Person | null {
  const linked = pickVisitor(ctx, file, ['voisin']);
  if (linked) return linked;
  const { state, map } = ctx, at = sceneOf(map, file);
  if (file.buildingId !== null) {
    const same = peopleIn(state, file.buildingId).filter((p) => p.id !== file.victim?.personId && isAround(state, p.id));
    if (same.length) return ctx.rng.pick(same);
    if (isUpstairs(at)) {
      const own = passersAt(state, map, at, true, lodgingOf(file)).flatMap((n) => person(state, n.id) ?? []);
      if (own.length) return ctx.rng.pick(own);
    }
  }
  const homes = [...map.homes, ...housesOf(map)].filter((h) => h.kind === 'logement' && h.id !== lodgingOf(file)).sort((a, b) => distance(a.doorOutside, at) - distance(b.doorOutside, at));
  for (const h of homes.slice(0, 4)) {
    const r = householdOf(state, h.id).find((o) => isAround(state, o.id));
    if (r) return person(state, r.id);
  }
  return null;
}

function startVisit(ctx: SimContext, file: CaseFile, stage: 'collegue' | 'proche', who: Person | null): void {
  const { state, map } = ctx, { memo, discovery } = file;
  setStage(ctx, file, stage, who?.id ?? null);
  discovery.enterChance = 0;
  if (!who) { schedule(ctx, file); return; }
  const home = lodgingOf(file);
  if (home !== null && !discovery.gestures.includes('fermer')) discovery.door = homeById(map, home) ? doorState(state, home) : 'fermee';
  if (memo.forcee === true) discovery.door = 'forcee';
  discovery.enterChance = chanceOf(state, file, who);
  memo[`venu_${who.id}`] = true;
  memo.visiteA = state.time.now + range(ctx, FIND.visit);
  const link = LINK_NAMES[linkBetween(state, file.victim?.personId ?? null, who.id) ?? 'voisin'];
  addStep(ctx, file, stage, who.id, `${who.name}, ${link}, appelle ${file.victim?.name ?? 'la victime'}. Personne ne répond : ${person(state, file.victim?.personId ?? null)?.dwelling === who.dwelling ? isFlat(file) ? "retour à l'appartement" : 'retour à la maison' : 'il faut aller voir'}.`);
  const mission = outing(state), at = sceneOf(map, file);
  if (mission && isNear(state, at, CRIME.emergency.liveRange)) {
    const door = streetSide(map, at), u = spawnActor(ctx, mission, 'habitant', door, door, who);
    if (u) { memo.acteur = u.id; memo.acteurM = mission.id; walkTo(ctx, u, door, file.pos); }
  }
  schedule(ctx, file);
}
/** Où en est l'unité du visiteur : `libre`, il n'y en a pas, l'heure suffit. */
function visitorState(ctx: SimContext, file: CaseFile): 'libre' | 'marche' | 'arrive' | 'empeche' {
  const { memo } = file, id = memo.acteur, mission = outing(ctx.state);
  if (typeof id !== 'number' || mission?.id !== memo.acteurM) return 'libre';
  if (tripOf(ctx.state, id)) return 'marche';
  const u = unitById(ctx.state, id), at = sceneOf(ctx.map, file);
  if (!u || u.life === 'parti') return 'libre';
  if (!actorOf(ctx, id)) return 'empeche';
  if (isUpstairs(at) && (!goUp(ctx, u, at) || isTucked(u))) return isTucked(u) ? 'arrive' : 'marche';
  return walkTo(ctx, u, at, file.pos) ? 'arrive' : 'marche';
}
function endVisit(ctx: SimContext, file: CaseFile): void {
  const { memo } = file;
  if (typeof memo.acteur === 'number' && (tripOf(ctx.state, memo.acteur) || actorOf(ctx, memo.acteur))) leaveScene(ctx, memo.acteur);
  delete memo.visiteA;
  delete memo.acteur;
  delete memo.acteurM;
  file.discovery.enterChance = 0;
}
function visit(ctx: SimContext, file: CaseFile): void {
  const { state, map } = ctx, { discovery, memo } = file, at = sceneOf(map, file), { now } = state.time;
  const who = person(state, discovery.byId), link = LINK_NAMES[linkBetween(state, file.victim?.personId ?? null, discovery.byId ?? '') ?? 'voisin'];
  const where = visitorState(ctx, file);
  if (where === 'marche' && now < num(memo, 'visiteA') + FIND.visitGrace) { discovery.nextAt = now + 1; return; }
  if (!who || where === 'empeche') {
    if (who) addStep(ctx, file, 'indice', who.id, `${who.name} n'est pas ${agree(who, 'allé', 'allée')} au bout de sa visite.`);
    endVisit(ctx, file);
    schedule(ctx, file);
    return;
  }
  const act = (what: 'sonne' | 'regarde' | 'interroge' | 'appelle') => { if (inSight(state, at)) ctx.emit({ type: 'person_acts', personId: who.id, pos: { ...at }, act: what }); };
  act('sonne');
  // Tirée une seule fois, à l'arrivée.
  const enters = ctx.rng.chance(discovery.enterChance), key = person(state, file.victim?.personId ?? null)?.dwelling === who.dwelling;
  endVisit(ctx, file);
  if (enters) {
    act('appelle');
    found(ctx, file, who.id, `${who.name}, ${link}, ${key ? 'ouvre avec sa clé' : 'entre'}, trouve ${inline(file.victim?.name ?? 'la victime')} et appelle la police : plus aucune nouvelle depuis des heures.`);
    return;
  }
  act(discovery.stage === 'proche' ? 'interroge' : 'regarde');
  addStep(ctx, file, 'indice', who.id, `${who.name} ${key ? `rentre, trouve ${isFlat(file) ? "l'appartement" : 'la maison'} bien calme` : `sonne, ${discovery.stage === 'proche' ? isFlat(file) ? 'interroge les voisins de palier, écoute à la porte' : 'interroge les voisins, regarde par la fenêtre' : 'attend un peu'}`}, puis repart.`);
  tell(ctx, { kind: 'disparition', personIds: [who.id], pos: at, weight: CRIME.traces.tellWeight, aboutPlayer: false, subjectId: file.victim?.personId ?? null, caseId: file.id });
  schedule(ctx, file);
}

/** Un voisin ou un proche fait venir la police : elle arrive et force la porte. */
function sendPolice(ctx: SimContext, file: CaseFile, who: Person | null, why: string): void {
  const at = sceneOf(ctx.map, file);
  report(ctx, file, who?.id ?? null);
  addStep(ctx, file, 'police', who?.id ?? null, `${who?.name ?? 'Quelqu’un du quartier'} appelle la police : ${why}`);
  file.memo.policeA = Math.min(ctx.state.time.now + leadOf(ctx, file), Math.max(num(file.memo, 'tFin'), ctx.state.time.now + LEAD));
  callEmergency(ctx, 'police', at, file.id, who?.id ?? null);
  schedule(ctx, file);
}

// --- Trouvé -------------------------------------------------------------------------------

function report(ctx: SimContext, file: CaseFile, by: string | null): void {
  if (file.status === 'cache') file.status = 'signale';
  if (file.memo.signaleA !== undefined) return;
  file.memo.signaleA = ctx.state.time.now;
  ctx.emit({ type: 'case_reported', caseId: file.id, by, pos: { ...sceneOf(ctx.map, file) } });
}
/** Le corps est vu, ou le vol constaté. `text` dit qui a appelé et pourquoi. */
export function found(ctx: SimContext, file: CaseFile, by: string | null, text: string): void {
  const { state, map } = ctx, { discovery, memo, victim } = file, { now } = state.time, at = sceneOf(map, file);
  if (discovery.stage === 'trouve') return;
  endVisit(ctx, file);
  for (const key of ['temoinId', 'appelA', 'policeA']) delete memo[key];
  discovery.missing = false;
  discovery.nextAt = null;
  setStage(ctx, file, 'trouve', by);
  report(ctx, file, by);
  addStep(ctx, file, 'trouve', by, text);
  const inside = isIndoors(file), dead = file.kind === 'meurtre';
  if (dead || file.kind === 'agression') callEmergency(ctx, 'ambulance', at, file.id, by);
  if (file.kind === 'incendie') callEmergency(ctx, 'pompiers', at, file.id, by);
  callEmergency(ctx, 'police', at, file.id, by);
  callExperts(ctx, file);
  tell(ctx, {
    kind: dead ? 'meurtre' : file.kind === 'agression' ? 'violence' : 'vol', personIds: file.kind === 'cambriolage' && inside ? [...new Set([...peopleIn(state, lodgingOf(file)!).map((p) => p.id), ...(by ? [by] : [])])] : by === null ? [] : [by], pos: at, weight: RESPONSE[file.kind].talk,
    aboutPlayer: file.byPlayer && (memo.reconnu === true || (!isNewRule(file) && bareFace(file))), subjectId: victim?.personId ?? null, caseId: file.id,
  });
  if (file.kind === 'vol_voiture') return;
  if (dead) {
    const gone = now + range(ctx, CRIME.aftermath.emptied);
    // Un remplaçant arrive quand le logement s'est vidé.
    for (const id of victimsOf(file)) setFate(ctx, id, 'mort', Math.max(gone, now + PEOPLE.replace.after[0]), file.id);
    Object.assign(file.aftermath, {
      sealedUntil: inside ? now + range(ctx, CRIME.aftermath.sealed) : 0,
      flowersUntil: memo.guerre === true ? 0 : now + range(ctx, CRIME.aftermath.flowers),
      funeralAt: victim?.personId ? now + range(ctx, CRIME.aftermath.funeral) : 0,
      emptiedAt: inside && victim?.personId && !roommates(state, file).length ? gone : 0,
      closedUntil: inside && homeById(map, lodgingOf(file))?.kind === 'commerce' ? now + range(ctx, CRIME.aftermath.closed) : 0,
    });
    if (inside) state.crime.memo[`prix_${file.buildingId}`] = gone;
  }
  // Un gros coup : le journal attend qu'il soit fini, pour que le titre et le texte disent la même chose (`heist.stepHeists`).
  if (isBigJob(file)) memo.presse = by ?? ''; else tellPress(ctx, file, by);
}
/** Le journal ou la radio en parle. `by` : qui a prévenu la police. */
export function tellPress(ctx: SimContext, file: CaseFile, by: string | null): void {
  const { state, map } = ctx, { memo, victim } = file, at = sceneOf(map, file), dead = file.kind === 'meurtre', job = heistNews(file);
  const way = isUpstairs(at) && memo.voie === undefined ? job ? wayName(map, at) : upstairsName(map, at) : streetName(map, file), street = way[0].toLowerCase() + way.slice(1);
  // La rue à prendre n'est parfois que la plus proche : le titre ne la nomme pas si le texte en donne une autre.
  const streetId = memo.voie === undefined || (file.streetId !== null && STREETS[file.streetId].name === way) ? file.streetId : null;
  const body = victim && memo.guerre !== true ? isDead(state, victim) : "Quelqu'un est mort";
  publishNews(ctx, {
    kind: memo.guerre === true ? 'gang' : 'crime', caseId: file.id, streetId, name: victim?.name ?? null, source: ctx.rng.chance(0.5) ? 'journal' : 'radio',
    body: job ? `${job}, ${street}.${dead ? ` ${body}.` : ''}`
      : dead ? `${body}, ${street}. La police a été prévenue par ${isUpstairs(at) && (by === null || !person(state, by)) ? inline(strangerAt(at, by)) : by === null ? 'un passant' : 'une connaissance ou un voisin'}.`
        : file.kind === 'cambriolage' ? `Un cambriolage a été découvert, ${street}.` : `La police enquête, ${street}.`,
  });
}
export const victimsOf = (file: CaseFile): string[] => Object.keys(file.memo).filter((k) => k.startsWith('victime_')).map((k) => k.slice(8));

/** Quelqu'un l'a vu, ou seulement entendu : signalé tout de suite. Un témoin ne donne un nom que s'il a vu un visage. `look` : ce qu'il a distingué lui-même, si on le sait. */
export function witnessed(ctx: SimContext, file: CaseFile, by: string | null, name: string | null, saw: boolean, look: Look | null = null): void {
  // À un étage, seul un habitant recensé a un nom : les autres sont de l'immeuble.
  const at = sceneOf(ctx.map, file), known = name !== null && (by === null || person(ctx.state, by) !== null);
  const who = isUpstairs(at) && !known ? strangerAt(at, by) : name ?? 'Un passant';
  if (file.byPlayer && saw) {
    file.memo.vu = true;
    const face = look ? look.face : bareFace(file);
    // Vu ne veut pas dire reconnu : le quartier ne répète son nom que si quelqu'un a vu son visage.
    if (face) file.memo.reconnu = true;
    // Un de ses hommes a été reconnu : c'est son nom à lui qui entre au dossier, et il ne dit pas pour qui il travaille.
    const man = face || !isNewRule(file) ? null : manById(ctx.state, look ? look.man ?? null : typeof file.memo.homme === 'number' ? file.memo.homme : null);
    if (man && !file.suspects.some((s) => s.name === man.name)) file.suspects.push({ name: man.name, gang: null, isPlayer: false, weight: CRIME.clues.strength.temoin });
    const label = face ? `${who} dit avoir tout vu.` : man ? `${who} a vu le visage de ${man.name}, pas le tien.` : !look || look.all ? `${who} a tout vu, sauf le visage.` : look.outfit ? `${who} a vu sa tenue, pas son visage.` : look.car ? `${who} a vu sa voiture, pas son visage.` : `${who} n'a vu qu'une silhouette.`;
    // Petit délit, ou acte qu'on savait vu sans savoir par qui (`memo.anonyme`) : celui qui appelle est déjà compté, pas un second témoin.
    const same = (isMinor(file) || file.memo.anonyme === true) && by !== null ? file.clues.find((c) => c.kind === 'temoin' && c.ref === null) : undefined;
    if (same) { Object.assign(same, { ref: by, label }); delete file.memo.anonyme; }
    // Un inconnu déjà interrogé sur place reste le même s'il appelle ensuite.
    const ref = by ?? name ?? (file.clues.some((c) => c.kind === 'temoin' && c.ref === who) ? who : null);
    const clue = putClue(ctx, file, { kind: 'temoin', ref, label, link: face ? `${inline(who)} t'a vu` : null });
    // Il en a vu plus depuis.
    if (clue && look && face) clue.label = label;
  }
  if (file.discovery.stage === 'trouve') return;
  found(ctx, file, look && !person(ctx.state, by) ? null : by, saw ? `${who} a vu ce qui se passait et a appelé la police aussitôt.`
    : `${who} a entendu ${heardShots(ctx.state, sceneOf(ctx.map, file)) ? 'des coups de feu' : 'du bruit'} et a appelé la police : personne n'a vu qui c'était.`);
  // Il est encore là quand on appelle : il sait déjà qu'on l'a vu.
  if (file.byPlayer && saw && inSight(ctx.state, sceneOf(ctx.map, file))) makeKnown(ctx, file);
}
/** La police arrive et demande qui a vu : un agent le dit toujours, un passant une fois sur `sceneTell`. Personne n'a vu : personne ne parle. */
export function askAround(ctx: SimContext, file: CaseFile): void {
  const { state } = ctx, { memo } = file, ids = typeof memo.ontVu === 'string' ? memo.ontVu.split(',').map(Number) : [];
  delete memo.ontVu;
  if (!ids.length || (memo.coup === undefined ? memo.vu : memo.reconnu) === true) return;
  const talks = ids.flatMap((id) => {
    const u = unitById(state, id), who = u ? personIdOf(state, u) : state.crowd.walkers.find((w) => w.id === id)?.personId ?? null;
    if (u ? u.life === 'mort' || u.life === 'a_terre' : who !== null && !isAround(state, who)) return [];
    return [{ id, who, u, police: u?.faction === 'police' }];
  }).sort((a, b) => Number(b.police) - Number(a.police))[0];
  if (!talks || (!talks.police && !ctx.rng.chance(FIND.sceneTell))) return;
  const name = talks.police ? 'Un agent' : nameOf(state, talks.who, strangerUnit(state, sceneOf(ctx.map, file), talks.u));
  addStep(ctx, file, 'indice', talks.who, talks.police ? "Un agent a tout vu." : `Les agents interrogent les gens du coin. ${name} a tout vu.`);
  witnessed(ctx, file, talks.who, name, true, lookOf(state, file, talks.id));
}
/** On a tiré ici, il y a un instant. */
export function heardShots({ crime: { memo }, time }: GameState, near: Vec2): boolean {
  // Deux fois la portée d'un témoin : celui qui a entendu a pu courir avant d'appeler.
  return time.now - num(memo, 'tirA', -Infinity) <= CRIME.cases.witnessTime && distance(placeIn(memo, 'tir'), near) <= 2 * CRIME.cases.witnessRange;
}
/** D'où venait le bruit, pour celui qui appelle de `pos`. */
export function heardPlace(state: GameState, pos: Vec2): Vec2 {
  const { memo } = state.crime;
  return heardShots(state, pos) ? placeIn(memo, 'tir') : pos;
}
/** Un appel pour du bruit, sans aucune affaire connue là-bas : une patrouille va voir le lieu, et ne cherche personne. `exact` : il sait d'où ça venait. */
export function heardAt(ctx: SimContext, pos: Vec2, by: string | null, exact = false): void {
  const { state } = ctx, { crime } = state;
  const before = crime.calls.length;
  // De la rue, il montre l'immeuble. De l'intérieur, il donne l'étage.
  const at = exact ? pos : heardPlace(state, pos);
  callEmergency(ctx, 'police', isUpstairs(pos) ? at : streetSide(ctx.map, at), null, by);
  if (crime.calls.length > before) crime.memo[`bruit_${crime.calls[crime.calls.length - 1].id}`] = true;
}

/** Le corps n'est nulle part : on cherche quelqu'un, pas un coupable. `by` : celui qui donne l'alerte, sinon un proche au hasard. */
function vanish(ctx: SimContext, file: CaseFile, by: Person | null = null): void {
  const { state, map } = ctx, { victim, memo } = file, at = sceneOf(map, file);
  const who = by ?? pickVisitor(ctx, file, ['famille', 'collegue', 'voisin']);
  memo.disparu = true;
  setStage(ctx, file, 'signalement', who?.id ?? null);
  report(ctx, file, who?.id ?? null);
  addStep(ctx, file, 'disparition', who?.id ?? null, `${who?.name ?? 'Son employeur'} signale la disparition ${de(victim?.name ?? 'la victime')} : plus aucune nouvelle.`);
  callEmergency(ctx, 'police', at, file.id, who?.id ?? null);
  file.memo.enqueteA = state.time.now + travelTime(ctx, 'inspecteur', at);
  tell(ctx, { kind: 'disparition', personIds: who ? [who.id] : [], pos: at, weight: 0.6, aboutPlayer: false, subjectId: victim?.personId ?? null, caseId: file.id });
  publishNews(ctx, { kind: 'disparition', caseId: file.id, streetId: file.streetId, name: victim?.name ?? null, source: 'journal', body: `${victim?.name ?? 'Un habitant'} n'a plus donné signe de vie. Ses proches lancent un appel.` });
  // Caché dans une voiture, il peut encore être trouvé.
  file.discovery.nextAt = typeof memo.tCoffre === 'number' ? memo.tCoffre : null;
}

// --- Téléphone de la victime (`phone.ts`) --------------------------------------------------------

const DUE = ['tSignes', 'tCollegue', 'tProche', 'tVoisins', 'tFin'];
/** Un proche est rassuré : tout ce qui reste à venir attend `seconds` de plus, et s'il était déjà en route, `callerId` fait demi-tour. Faux : trop tard. */
export function putOff(ctx: SimContext, file: CaseFile, seconds: number, callerId: string | null): boolean {
  const { memo, discovery } = file, { now } = ctx.state.time;
  if (!isOpen(file) || discovery.stage === 'trouve' || memo.policeA !== undefined || typeof memo.temoinId === 'number') return false;
  if (memo.mode === 'absent') {
    if (memo.disparu === true || num(memo, 'tAbsent') <= now) return false;
    memo.tAbsent = num(memo, 'tAbsent') + seconds;
    absentNext(file);
  } else {
    const due = DUE.filter((key) => num(memo, key) > now);
    if (!chain(file) || !due.length) return false;
    for (const key of due) memo[key] = num(memo, key) + seconds;
    if (typeof memo.visiteA === 'number' && callerId !== null && discovery.byId === callerId) endVisit(ctx, file);
    schedule(ctx, file);
  }
  addStep(ctx, file, 'message', callerId, `${nameOf(ctx.state, callerId, 'Un proche')} appelle, quelqu'un répond : du temps gagné.`, true);
  return true;
}
/** Un proche a compris que ce n'était pas la victime au bout du fil : il prévient la police. Faux : plus rien à découvrir par lui. */
export function raiseAlarm(ctx: SimContext, file: CaseFile, who: Person): boolean {
  const { memo, discovery } = file;
  if (!isOpen(file) || discovery.stage === 'trouve' || memo.policeA !== undefined) return false;
  if (memo.mode === 'absent' && memo.disparu !== true) { vanish(ctx, file, who); return true; }
  if (!chain(file) || file.buildingId === null) return false;
  endVisit(ctx, file);
  setStage(ctx, file, 'signalement', who.id);
  sendPolice(ctx, file, who, `quelqu'un d'autre répond au téléphone ${de(file.victim?.name ?? 'la victime')}.`);
  return true;
}

// --- Où est le corps --------------------------------------------------------------------------

function placeOf(state: GameState, b: Body): string {
  if (state.player.bodyId === b.id) return 'porte';
  if (b.vehicleId !== null) return 'coffre';
  const map = getMap(), flat = isUpstairs(b.pos) ? placeIdAt(map, b.pos) : null;
  // À un étage : chez quelqu'un, dans un appartement à lui, ou sur un palier. Jamais dans la rue du dessous.
  if (flat !== null) return map.properties.some((p) => p.homeId === flat && (state.estate.list[p.id]?.tenure ?? 'aucune') !== 'aucune') ? 'bien' : homeById(map, flat) ? `maison:${flat}` : `palier:${flat}:${b.pos.level}`;
  if (b.homeId !== null) return `maison:${b.homeId}`;
  if (map.properties.some((p) => state.estate.list[p.id]?.tenure !== 'aucune' && inRect(b.pos, p.homeZone)) || inRect(b.pos, map.hideout.homeZone)) return 'bien';
  return map.water.some((r) => rectDistance(b.pos, r) <= 1.2) ? 'eau' : 'rue';
}
/** Un corps déplacé change la suite : disparition s'il est introuvable, un passant s'il est dehors. */
function follow(ctx: SimContext, file: CaseFile): void {
  const { state } = ctx, { memo, discovery } = file, { now } = state.time;
  const body = state.npc.bodies.find((b) => b.id === file.bodyId);
  if (!body || discovery.stage === 'trouve') return;
  const place = placeOf(state, body);
  if (place === 'coffre' || place === 'rue' || place === 'porte') Object.assign(memo, { corpsX: body.pos.x, corpsZ: body.pos.z });
  if (memo.lieu === undefined) memo.lieu = place;
  if (memo.lieu === place) {
    // Rangée au garage, personne n'ouvre la voiture.
    if (place === 'coffre' && typeof memo.tCoffre === 'number' && state.garage.some((v) => v.id === body.vehicleId)) memo.tCoffre += EVERY * ctx.dt;
    return;
  }
  memo.lieu = place;
  if (place === 'porte') {
    if (ctx.rng.chance(FIND.moveClue)) putClue(ctx, file, { kind: 'trace', ref: 'deplace', label: 'Le corps a été déplacé.' });
    memo.mode = 'porte';
    discovery.nextAt = now + FIND.retry;
    return;
  }
  delete memo.tCoffre;
  if (place === 'rue' || place.startsWith('palier:')) {
    discovery.missing = false;
    file.pos = { ...body.pos };
    file.memo.origine ??= lodgingOf(file);
    setLodging(ctx.map, file, placeIdAt(ctx.map, body.pos));
    planStreet(ctx, file);
    return;
  }
  if (place.startsWith('maison:')) {
    const home = place.slice(7);
    discovery.missing = false;
    if (home === (memo.origine ?? lodgingOf(file)) && typeof memo.tFin === 'number') {
      setLodging(ctx.map, file, home);
      memo.mode = 'maison';
      if (memo.disparu !== true) schedule(ctx, file);
      return;
    }
    // Chez quelqu'un d'autre : personne ne l'y cherche, il ne reste que l'odeur.
    memo.origine ??= lodgingOf(file);
    setLodging(ctx.map, file, home);
    file.pos = { ...body.pos };
    memo.mode = 'maison';
    discovery.stage = 'proche';
    memo.tVoisins = now + range(ctx, D.after.voisins);
    memo.tFin = Math.max(num(memo, 'tVoisins') + LEAD, now + range(ctx, D.after.signalement));
    schedule(ctx, file);
    return;
  }
  // Coffre, eau, bien du joueur.
  discovery.missing = true;
  if (typeof memo.origine === 'string') setLodging(ctx.map, file, memo.origine);
  memo.mode = 'absent';
  if (place === 'coffre') memo.tCoffre = now + range(ctx, D.trunk);
  memo.tAbsent = Math.max(now + FIND.retry, file.at + range(ctx, D.missing.after));
  absentNext(file);
}
function absentNext(file: CaseFile): void {
  const { memo } = file, trunk = num(memo, 'tCoffre', Infinity), gone = memo.disparu === true ? Infinity : num(memo, 'tAbsent', Infinity);
  file.discovery.nextAt = Math.min(trunk, gone) === Infinity ? null : Math.min(trunk, gone);
}

/** Quelqu'un, tout près, a le corps sous les yeux : il lui faut quelques secondes pour appeler, et on peut l'en empêcher. */
function look(ctx: SimContext, file: CaseFile): void {
  const { state } = ctx, mission = outing(state), { memo, discovery } = file, { now } = state.time;
  if (!mission || discovery.stage === 'trouve') return;
  if (typeof memo.temoinId === 'number') {
    if (now < num(memo, 'appelA')) return;
    const id = memo.temoinId, u = unitById(state, id), w = state.crowd.walkers.find((o) => o.id === id);
    delete memo.temoinId;
    delete memo.appelA;
    if (u ? !isActive(u) || state.npc.minds[id]?.reaction === 'obeir' : !w) return;
    const who = u ? personIdOf(state, u) : w?.personId ?? null;
    found(ctx, file, who, `${nameOf(state, who, u?.faction === 'police' ? 'Un agent' : strangerUnit(state, file.pos, u))} a vu le corps et a appelé les secours.`);
    return;
  }
  for (const id of bodiesOf(ctx, file)) {
    const body = state.npc.bodies.find((b) => b.id === id)!;
    if (body.vehicleId !== null || !inSight(state, body.pos)) continue;
    const home = body.homeId ?? (isUpstairs(body.pos) ? homeAt(ctx.map, body.pos) : null);
    if (home !== null && !(state.homes.active?.homeId === home && state.homes.active.enteredBy !== null)) continue;
    const finder = finderOf(ctx, mission, body);
    if (finder === null || finder === memo.acteur) continue;
    memo.temoinId = finder;
    memo.appelA = now + range(ctx, FIND.callDelay);
    const who = personIdOf(state, unitById(state, finder)) ?? state.crowd.walkers.find((o) => o.id === finder)?.personId;
    if (who) ctx.emit({ type: 'person_acts', personId: who, pos: { ...body.pos }, act: 'appelle' });
    return;
  }
}

// --- Un pas ------------------------------------------------------------------------------------

/** Tous les `EVERY` pas, pour un dossier pas encore découvert. */
export function stepDiscovery(ctx: SimContext, file: CaseFile): void {
  const { state, rng } = ctx, { memo, discovery } = file, { now } = state.time;
  if (discovery.stage === 'trouve') return;
  if (file.bodyId !== null) follow(ctx, file);
  look(ctx, file);
  policeFinds(ctx, file);
  if (chain(file) && file.kind === 'meurtre' && !isFound(file)) { const who = noticer(ctx, file); if (who) tellDoor(ctx, file, who); }
  if (discovery.nextAt === null || isFound(file)) return;
  // S'il fait chaud, l'odeur va plus vite.
  if (chain(file) && discovery.stage === 'proche' && memo.visiteA === undefined && memo.policeA === undefined) {
    memo.tVoisins = num(memo, 'tVoisins') - EVERY * ctx.dt * (smellMult(state) - 1);
    schedule(ctx, file);
  }
  if (now < (discovery.nextAt ?? Infinity)) return;
  switch (memo.mode) {
    case 'porte':
      discovery.nextAt = now + FIND.retry;
      return;
    case 'rue': {
      // On n'appelle pas une ambulance au milieu d'une fusillade.
      const { mission } = state;
      if (memo.guerre === true && (now - lastAct(file) < D.street[0] || (mission && mission.kind !== 'sortie' && isNear(state, file.pos, MISSIONS.sortie.actionRange)))) {
        discovery.nextAt = now + FIND.retry;
        return;
      }
      const near = peopleNear(state, file.pos, PEOPLE.sceneRange).filter((p) => isAround(state, p.id));
      const who = near.length ? rng.pick(near) : null;
      found(ctx, file, who?.id ?? null, `${who?.name ?? 'Un passant'} passait par là, a vu ${memo.guerre === true ? 'les corps après la fusillade' : STREET_SIGHT[file.kind] ?? 'ce qui se passait'} et a appelé les secours.`);
      return;
    }
    case 'absent':
      if (memo.disparu !== true && now >= num(memo, 'tAbsent', Infinity)) { vanish(ctx, file); return; }
      if (now < num(memo, 'tCoffre', Infinity)) { absentNext(file); return; }
      openTrunk(ctx, file);
      return;
    // Un gros coup : `heist.ts` sait quand et par qui.
    case 'coup':
      return;
    case 'vol':
      comeBack(ctx, file);
      return;
    case 'palier':
      passBy(ctx, file);
      return;
    default:
      stepChain(ctx, file);
  }
}
function openTrunk(ctx: SimContext, file: CaseFile): void {
  const { state } = ctx, body = state.npc.bodies.find((b) => b.id === file.bodyId), car = vehicleById(state, body?.vehicleId ?? null);
  file.pos = { x: num(file.memo, 'corpsX', file.pos.x), z: num(file.memo, 'corpsZ', file.pos.z) };
  file.memo.origine ??= lodgingOf(file);
  setLodging(ctx.map, file, null);
  if (car) putClue(ctx, file, { kind: 'voiture', ref: String(car.id), label: 'La voiture où se trouvait le corps.' });
  found(ctx, file, null, "Un passant s'est approché d'une voiture abandonnée et a appelé la police : une odeur, puis le coffre.");
}

function stepChain(ctx: SimContext, file: CaseFile): void {
  const { state, map, rng } = ctx, { discovery, memo } = file, { now } = state.time;
  if (typeof memo.policeA === 'number') {
    const call = state.crime.calls.find((c) => c.kind === 'police' && c.caseId === file.id);
    // Une vraie voiture peut avoir un peu de retard, jamais plus que la marge prévue.
    if (call?.status === 'route' && call.vehicleId !== null && now < Math.min(memo.policeA + CRIME.emergency.grace, num(memo, 'tFin'))) { discovery.nextAt = now + 1; return; }
    const by = discovery.byId;
    addTraceAt(ctx, 'porte', sceneOf(map, file), 0, lodgingOf(file), file.id);
    memo.porteForcee = true;
    found(ctx, file, by, `La police force la porte et trouve ${inline(file.victim?.name ?? 'la victime')}. L'appel venait du quartier : ${nameOf(state, by, 'anonyme')}.`);
    return;
  }
  if (typeof memo.visiteA === 'number') { visit(ctx, file); return; }
  switch (discovery.stage) {
    case 'silence':
      setStage(ctx, file, 'signes', null);
      addStep(ctx, file, 'signes', null, 'Un téléphone sonne dans le vide, une lumière reste allumée, un chien aboie.');
      schedule(ctx, file);
      return;
    case 'signes': startVisit(ctx, file, 'collegue', pickVisitor(ctx, file, ['collegue'])); return;
    case 'collegue': startVisit(ctx, file, 'proche', pickVisitor(ctx, file, ['famille', 'voisin'])); return;
    case 'proche': {
      const who = neighborOf(ctx, file), mail = discovery.gestures.includes('courrier');
      setStage(ctx, file, 'voisins', who?.id ?? null);
      addStep(ctx, file, 'voisins', who?.id ?? null, `${who?.name ?? 'Un voisin'} se plaint : ${mail ? 'une odeur' : 'du courrier qui déborde et une odeur'}.`);
      if (rng.chance(FIND.neighborCall)) sendPolice(ctx, file, who, "l'odeur devient insupportable.");
      else schedule(ctx, file);
      return;
    }
    default: {
      const who = pickVisitor(ctx, file, ['famille', 'collegue', 'voisin']) ?? person(state, discovery.byId);
      setStage(ctx, file, 'signalement', who?.id ?? null);
      addStep(ctx, file, 'signalement', who?.id ?? null, `${file.victim?.name ?? 'La victime'} ne répond plus à personne.`);
      sendPolice(ctx, file, who, 'personne ne répond depuis trop longtemps.');
    }
  }
}

// --- Dans un immeuble --------------------------------------------------------------------------

/** Les agents venus pour un bruit, ou pour une autre affaire de ce palier, voient la porte ouverte ou le corps. Une porte fermée ne leur dit rien. */
function policeFinds(ctx: SimContext, file: CaseFile): void {
  const { state, map } = ctx, at = sceneOf(map, file);
  if (!isUpstairs(at) || isFound(file) || file.memo.mode === 'absent' || file.memo.mode === 'porte') return;
  const call = state.crime.calls.find((c) => c.kind === 'police' && c.status === 'sur_place' && gap(c.pos, at) < CRIME.emergency.stopRange);
  if (!call || (isFlat(file) && doorState(state, file.homeId!) === 'fermee')) return;
  const who = nameOf(state, call.calledBy, strangerAt(at, call.calledBy));
  found(ctx, file, call.calledBy, `${who} avait appelé la police. Les agents ${floorOf(at) ? 'montent' : 'entrent'} ${atFloor(at)} et ${isFlat(file) ? `trouvent la porte ${doorState(state, file.homeId!) === 'forcee' ? 'forcée' : 'ouverte'}` : `voient ${STREET_SIGHT[file.kind] ?? 'ce qui s\'est passé'}`}.`);
}
/** Sur un palier ou dans un hall : seul quelqu'un de l'immeuble qui passe à cet étage peut le trouver. La nuit, tout le monde dort. */
function passBy(ctx: SimContext, file: CaseFile): void {
  const { state, map } = ctx, { now } = state.time, near = passersAt(state, map, file.pos, isNight(now));
  if (!near.length && now - file.at < FIND.burglary.max) { file.discovery.nextAt = now + FIND.retry; return; }
  const who = near.length ? ctx.rng.pick(near) : { id: null, name: strangerAt(file.pos, null) };
  found(ctx, file, who.id, `${who.name} passait ${atFloor(file.pos)}, a vu ${STREET_SIGHT[file.kind] ?? 'ce qui se passait'} et a appelé les secours.`);
}
/** Un voisin voit la porte d'un appartement forcée ou restée ouverte. Il ne sait pas qui est passé par là. */
function tellDoor(ctx: SimContext, file: CaseFile, who: Neighbour): void {
  const door = doorState(ctx.state, file.homeId!) === 'forcee' ? 'forcée' : 'ouverte';
  if (file.kind === 'meurtre') { found(ctx, file, who.id, `${who.name} voit la porte ${door} ${atFloor(sceneOf(ctx.map, file))}, entre, trouve ${inline(file.victim?.name ?? 'la victime')} et appelle la police.`); return; }
  found(ctx, file, who.id, `${who.name} voit la porte ${door} ${atFloor(sceneOf(ctx.map, file))} et appelle la police : l'appartement a été vidé, personne n'a vu qui c'était.`);
}
/** Un voisin que `npc` conduit vient de la remarquer, à l'étage de `pos`. Pas encore d'affaire : la police vient voir. */
export function seesDoor(ctx: SimContext, pos: Vec2, who: Neighbour): void {
  const { state, map } = ctx, tower = towerAt(map, pos)?.id;
  const file = state.crime.cases.find((c) => isOpen(c) && !isFound(c) && isFlat(c) && c.buildingId === tower && gap(sceneOf(map, c), pos) < Infinity && doorState(state, c.homeId!) !== 'fermee');
  if (file) { tellDoor(ctx, file, who); return; }
  const open = flatsOf(map).find((h) => h.towerId === tower && gap(h.doorOutside, pos) < Infinity && doorState(state, h.id) !== 'fermee');
  heardAt(ctx, open?.doorOutside ?? pos, who.id, true);
}
/** Le voisin qui passe devant la porte pendant que personne n'est rentré, ou null. Réparée ou refermée, elle ne se remarque plus. */
function noticer(ctx: SimContext, file: CaseFile): Neighbour | null {
  const { state, map } = ctx, { now } = state.time;
  if (!isFlat(file) || now < num(file.memo, 'voisinA', Infinity) || doorState(state, file.homeId!) === 'fermee') return null;
  const near = passersAt(state, map, sceneOf(map, file), isNight(now), file.homeId);
  return near.length ? ctx.rng.pick(near) : null;
}

/** Vol : rien ne se passe tant que personne n'est rentré, ou n'a vu la porte. */
function comeBack(ctx: SimContext, file: CaseFile): void {
  const { state, map } = ctx, { memo, discovery } = file, { now } = state.time, id = lodgingOf(file);
  if (typeof memo.rentreA !== 'number') {
    const inside = id !== null && state.homes.active?.homeId === id;
    const home = id === null || inside ? [] : peopleIn(state, id).filter((p) => isAround(state, p.id)
      && (isAtHome(state, file, p.id, now) || presentAt(state, id).some((r) => r.id === p.id)));
    const passer = home.length || inside ? null : noticer(ctx, file);
    if (passer) { tellDoor(ctx, file, passer); return; }
    if (!home.length && now - file.at < FIND.burglary.max) { discovery.nextAt = now + 2; return; }
    memo.rentreA = now + range(ctx, D.burglary.after);
    discovery.byId = home[0]?.id ?? null;
    discovery.nextAt = memo.rentreA;
    return;
  }
  const who = person(state, discovery.byId), at = sceneOf(map, file);
  if (who && inSight(state, at)) {
    ctx.emit({ type: 'person_acts', personId: who.id, pos: { ...at }, act: 'appelle' });
    ctx.emit({ type: 'noise_made', pos: { ...at }, radius: HOMES.entry.fenetre.noise, unitId: null, cause: 'cri' });
  }
  found(ctx, file, who?.id ?? null, `${who?.name ?? (isFlat(file) ? 'Un voisin de palier' : 'Un voisin')} ${who ? `${isAtHome(state, file, who.id, file.at) ? 'découvre le vol' : 'rentre'}, crie` : 'remarque la porte'} et appelle la police : ${isFlat(file) ? "l'appartement a été vidé" : 'la maison a été vidée'}.`);
}

// --- Gestes ---------------------------------------------------------------------------------------

const LABELS: Record<GestureId, string> = {
  eteindre: 'Éteindre les lumières', fermer: 'Refermer derrière soi', courrier: 'Vider la boîte aux lettres', message: 'Répondre à un message',
};
/** Faits dedans ; les autres se font à la porte. */
const INDOORS: ReadonlySet<GestureId> = new Set<GestureId>(['eteindre', 'message']);

const isFresh = (f: CaseFile): boolean => chain(f) && f.kind === 'meurtre' && f.discovery.stage !== 'trouve' && f.memo.policeA === undefined;
function gestureSpot(file: CaseFile, gesture: GestureId, at: Vec2): boolean {
  const map = getMap(), home = homeById(map, lodgingOf(file));
  if (home && inHome(map, home, at)) return true;
  return !INDOORS.has(gesture) && gap(at, sceneOf(map, file)) <= FIND.gestureReach;
}
export function checkGesture(state: GameState, caseId: EntityId, gesture: GestureId): RejectReason | null {
  const file = state.crime.cases.find((c) => c.id === caseId), unit = outing(state) && playerUnit(state);
  if (!file) return 'introuvable';
  if (!unit || !isActive(unit) || unit.vehicleId !== null || state.player.status.kind !== 'libre') return 'personnage_indisponible';
  if (!isFresh(file)) return 'trop_tard';
  if (file.discovery.gestures.includes(gesture)) return 'deja_fait';
  return gestureSpot(file, gesture, unit.pos) ? null : 'hors_de_portee';
}
export function applyGesture(ctx: SimContext, caseId: EntityId, gesture: GestureId): void {
  const { state, map, rng } = ctx, file = state.crime.cases.find((c) => c.id === caseId)!, { discovery, memo } = file, { now } = state.time;
  const unit = playerUnit(state)!;
  discovery.gestures.push(gesture);
  for (const key of ['tSignes', 'tCollegue', 'tProche', 'tVoisins', 'tFin']) if (num(memo, key) > now) memo[key] = num(memo, key) + D.gestureDelay[gesture];
  if (gesture === 'fermer') { if (discovery.door === 'ouverte') discovery.door = 'fermee'; }
  const visitor = typeof memo.visiteA === 'number' ? person(state, discovery.byId) : null;
  if (visitor) discovery.enterChance = chanceOf(state, file, visitor);
  schedule(ctx, file);
  addStep(ctx, file, gesture, null, `${LABELS[gesture]} : du temps gagné.`, true);
  if (rng.chance(D.gestureClue[gesture])) putClue(ctx, file, { kind: 'trace', ref: gesture, label: gesture === 'message' ? 'Un message envoyé après la mort.' : `Une trace de passage dans ${isFlat(file) ? "l'appartement" : 'la maison'}.` });
  const team = state.mission?.units.filter((u) => u.faction === 'equipe').map((u) => u.id) ?? [];
  if (!INDOORS.has(gesture) && isWatched(state, unit.pos, team)) {
    putClue(ctx, file, { kind: 'temoin', ref: null, label: `Quelqu'un a été vu devant la porte, ${isFlat(file) ? `${streetName(map, file)}, ${atFloor(sceneOf(map, file))}` : streetName(map, file)}.`,
      link: state.player.masked ? null : "on t'a vu devant la porte" });
  }
}
export function gestureOffers(state: GameState): Interaction[] {
  const unit = outing(state) && playerUnit(state);
  if (!unit) return [];
  return state.crime.cases.filter((c) => isFresh(c)).flatMap((c) => GESTURE_IDS
    .filter((g) => !c.discovery.gestures.includes(g) && gestureSpot(c, g, unit.pos))
    .map((g): Interaction => ({
      id: `crime:${c.id}:${g}`, label: g === 'courrier' && isFlat(c) ? 'Ramasser le courrier devant la porte' : LABELS[g], pos: INDOORS.has(g) ? { ...unit.pos } : { ...sceneOf(getMap(), c) },
      command: { type: 'scene_gesture', caseId: c.id, gesture: g }, reason: checkGesture(state, c.id, g),
    })));
}

// --- Vu du dehors -------------------------------------------------------------------------------------

export type Sign = { caseId: EntityId; buildingId: string; pos: Vec2; sign: 'telephone' | 'lumiere' | 'chien' | 'courrier' };
export function signs(state: GameState): Sign[] {
  const out: Sign[] = [], { crime, time } = state;
  if (!crime.cases.length) return out;
  const map = getMap(), { night } = clockOf(time.now);
  for (const c of crime.cases) {
    const { stage, gestures } = c.discovery, buildingId = (c.memo.mode === 'absent' || c.memo.mode === 'maison') && isIndoors(c) ? lodgingOf(c) : null;
    if (buildingId === null || stage === 'silence' || stage === 'trouve' || c.kind !== 'meurtre') continue;
    const add = (sign: Sign['sign']) => out.push({ caseId: c.id, buildingId, pos: { ...sceneOf(map, c) }, sign });
    // Une sonnerie sur deux quarts de minute : il rappelle, puis se lasse.
    if (!gestures.includes('message') && Math.floor((time.now + c.id) / 15) % 2 === 0) add('telephone');
    if (night && !gestures.includes('eteindre')) add('lumiere');
    if (c.id % 2 === 0) add('chien');
    if (!gestures.includes('courrier') && (stage === 'proche' || stage === 'voisins' || stage === 'signalement')) add('courrier');
  }
  return out;
}
