/**
 * Police et gangs qui poursuivent le personnage dans un immeuble. Propriétaire : dev-ia.
 *
 * Un seul étage existe. Un poursuivant est donc dans la rue ou à l'étage ouvert (`mission.units`), ou bien il attend ou voyage dans `homes.trips`,
 * que `world` tient : on n'y change rien ici, on demande un trajet par `startTrip`.
 *
 * Ce que sait un camp : le DERNIER étage où l'un des siens l'a vu, entendu, ou d'où l'on a appelé. Jamais le vrai. Il y va, fouille, et redescend.
 * Une partie garde le hall (`HOMES.tower.pursuit`), les autres montent, l'ascenseur et l'escalier à tour de rôle. La cour, au pied de l'échelle, vient
 * en dernier : ceux qui sont en trop y vont une fois l'étage fouillé, tout le monde y court si on l'a vu descendre.
 * Une maison des quartiers neufs est une nappe elle aussi, mais la police l'attend dehors, devant la porte et sous la fenêtre.
 *
 * Notes de la mission, effacées à sa sortie : `imm_lui_*` = où il était au pas d'avant (`t` immeuble, `e` étage) ; `imm_bruit_*` = son dernier
 * passage, entendu par qui arrive juste après ; `imm_<camp>_*` = la piste d'un camp (`t`, `e`, `a` = quand). `imm_vu_*` : on l'a vu ressortir là ; `imm_appel` : appel déjà lu.
 * Notes d'un poursuivant : `imm` = son rôle, `immA` = pas de départ avant, `immF` = fin de sa fouille, `immV` = la piste qu'il a vérifiée,
 * `immP` = où il en est de sa fouille, `immL` = il prend l'ascenseur, `immS` = immeuble dont il sort.
 */
import { AI, HOMES } from '../../data';
import { distance, headingTo, isActive, isUpstairs, rectCenter } from '../query';
import type { FloorTrip, FloorWay, SheetLayout, TowerDef, Unit, Vec2 } from '../types';
import { findPath, floorOf, holdDoor, isSiteGuard, ontoMap, passageOf, sheetLayout, sheetOf, startTrip, towerById, towerDoor } from '../world';
import {
  type AiUnit, type Brain, attacked, getPoint, goTo, hold, inTown, isStuck, knownThreats, num, setPoint, setTask, tooFar, travelling, unstick,
} from './common';
import { isArresting } from './arrest';
import { suspect } from './perception';

type Role = 'bas' | 'monte' | 'cour';
interface Clue { tower: TowerDef; floor: number; at: number }

// Réglages de structure, sans clé dans `src/data`.
/** Pas entre deux décisions d'un camp. */
const EVERY = 10;
/** Une piste plus vieille ne vaut plus rien, en secondes. */
const STALE = 240;
/** Un policier vient d'aussi loin, un homme du gang de moins loin, en mètres. */
const POLICE_REACH = 70, GANG_REACH = 35;
/** Disparu depuis peu à moins de tant de mètres d'une porte d'immeuble : il est dedans. */
const VANISHED = 12;
/** Un regard plus frais que cela : il l'a vu prendre ce passage. */
const FRESH = 1.5;
/** Secondes avant de réagir à une piste, puis avant que la radio dise à tous qu'il est ressorti. */
const REACT = 1.5, RADIO = 3;
/** Cabine et pas dans l'escalier : ce qu'on entend encore du hall. */
const HEARD = { ascenseur: 15, escalier: 8 };
/** Étage fermé : secondes pour fouiller le palier, puis l'appartement ouvert. */
const LANDING = 5, FLAT = 8;
/** Sous ses yeux : arrêt à chaque point, et temps au plus pour tout l'étage. */
const GLANCE = 0.8, TOUR = 60;
/** Il a cru voir ou entendre quelqu'un ici : il s'en approche et le fixe, le temps d'être sûr. */
const DOUBT = 1.5, STARE = 3;
/** Porte de la rue fermée la nuit : le temps qu'on leur ouvre. */
const SHUT = 5;
/** Devant un passage, en mètres. */
const AT = 1.8;

const POLICE_SIDE = 'police';
const sideOf = (u: AiUnit): string => (u.faction === 'police' ? POLICE_SIDE : `${u.gang}_${u.ai.streetId}`);
const roleOf = (u: AiUnit): Role | null => (typeof u.ai.memo.imm === 'string' ? (u.ai.memo.imm as Role) : null);
const isBrain = (u: Unit): u is AiUnit => u.ai !== null;

// --- Notes de la mission ---------------------------------------------------------------------

function clueOf(b: Brain, side: string): Clue | null {
  const { memo } = b.mission, tower = towerById(b.ctx.map, memo[`imm_${side}_t`] as string | undefined), at = memo[`imm_${side}_a`];
  return tower && typeof at === 'number' && b.now - at < STALE ? { tower, floor: Number(memo[`imm_${side}_e`]), at } : null;
}
function learn(b: Brain, side: string, tower: TowerDef, floor: number, at = b.now): void {
  const { memo } = b.mission, old = clueOf(b, side);
  // Le même étage, déjà connu : l'heure ne bouge pas, sinon la fouille recommencerait sans fin.
  if (old && (old.at >= at || (old.tower === tower && old.floor === floor))) return;
  Object.assign(memo, { [`imm_${side}_t`]: tower.id, [`imm_${side}_e`]: floor, [`imm_${side}_a`]: at });
}
function forget(b: Brain, side: string): void {
  for (const key of ['t', 'e', 'a']) delete b.mission.memo[`imm_${side}_${key}`];
}
function forgetAll(b: Brain): void {
  for (const key of Object.keys(b.mission.memo)) if (key.startsWith('imm_') && !key.startsWith('imm_vu_')) delete b.mission.memo[key];
}
const sidesOf = (b: Brain): string[] => Object.keys(b.mission.memo).filter((k) => k.startsWith('imm_') && k.endsWith('_a') && !/^imm_(lui|bruit|vu)_/.test(k)).map((k) => k.slice(4, -2));

// --- Qui poursuit ------------------------------------------------------------------------------

const waiting = (b: Brain, t: FloorTrip): boolean => t.arrivesAt <= b.now && t.to !== null;
const chasersAway = (b: Brain): (FloorTrip & { unit: AiUnit })[] =>
  (b.ctx.state.homes.trips ?? []).filter((t): t is FloorTrip & { unit: AiUnit } => t.why === 'poursuite' && isBrain(t.unit) && isActive(t.unit));
/** Policiers entre deux étages ou à un étage fermé : ils comptent comme présents. */
export const policeAway = (b: Brain): number => chasersAway(b).filter((t) => t.unit.faction === 'police').length;

/** Peut-il prendre part à la poursuite ? Ni un convoyeur, ni un homme occupé par une scène, une bagarre ou un barrage. */
function chases(b: Brain, u: AiUnit): boolean {
  if (u.ai.mode === 'fuite' || b.feuds.has(u.id)) return false;
  if (u.faction === 'police') {
    return u.ai.role === 'police' && u.enemy !== 'convoyeur' && typeof u.ai.memo.scene !== 'number' && typeof u.ai.memo.barrage !== 'number'
      && u.ai.memo.descente !== true && b.ctx.state.police.level > 0;
  }
  return u.faction === 'gang';
}
/** De la rue, va-t-il jusqu'à cet immeuble ? */
function comes(b: Brain, u: AiUnit, door: Vec2): boolean {
  if (isUpstairs(u.pos) || u.vehicleId !== null || !chases(b, u)) return false;
  if (u.faction === 'police') return distance(u.pos, door) <= POLICE_REACH;
  return u.ai.mode !== 'calme' && u.ai.memo.rentre !== true && u.ai.memo.veille !== true && !isSiteGuard(b.mission, u.id)
    && distance(u.pos, door) <= GANG_REACH && (!tooFar(b, u, door) || attacked(b, u));
}
const sawBoss = (b: Brain, u: AiUnit, within: number): boolean => u.ai.lastSeen !== null && u.ai.lastSeen.unitId === b.boss?.id && b.now - u.ai.lastSeen.at <= within;

// --- Ce qu'ils apprennent ------------------------------------------------------------------------

/** À chaque pas, avant les décisions. Rien ne tourne tant que personne n'est dans un immeuble. */
export function stepTowers(b: Brain): void {
  const { state, map } = b.ctx, { memo } = b.mission;
  if (!inTown(b)) return;
  const open = sheetOf(state, map), was = towerById(map, memo.imm_lui_t as string | undefined);
  const now = open && b.boss && isUpstairs(b.boss.pos) ? open.tower : null;
  if (now !== was || (now && open!.sheet.floor !== memo.imm_lui_e)) moved(b, was, was ? Number(memo.imm_lui_e) : null, now, now ? open!.sheet.floor : null);
  if (typeof memo.imm_vu_a === 'number' && b.now >= memo.imm_vu_a) tellAll(b);
  if (!now && !state.homes.trips) return;
  if (now) readSights(b, now);
  if (state.time.tick % EVERY === 0) for (const side of new Set([...sidesOf(b), ...chasersAway(b).map((t) => sideOf(t.unit)), ...b.units.filter((u) => isUpstairs(u.pos) && u.faction !== 'civil').map(sideOf)])) plan(b, side);
}

/** Il vient d'entrer, de changer d'étage ou de sortir. La commande n'est pas dans les événements du pas : on compare avec le pas d'avant. */
function moved(b: Brain, was: TowerDef | null, from: number | null, tower: TowerDef | null, to: number | null): void {
  const { memo } = b.mission, me = b.boss, away = chasersAway(b);
  if (was && !tower) {
    // Dehors. Ceux qui étaient avec lui ont vu par où.
    const yard = me !== null && was.yard !== undefined && distance(me.pos, was.yard) < distance(me.pos, was.door), by: FloorWay = yard ? (from ? 'echelle' : 'cour') : 'porte';
    const seen = away.filter((t) => t.towerId === was.id && t.from === from && t.to === from && sawBoss(b, t.unit, FRESH));
    for (const t of away) if (t.towerId === was.id) { t.unit.ai.memo.immS = was.id; delete t.unit.ai.memo.imm; }
    forgetAll(b);
    // Il sort d'une maison sous le nez de ceux qui l'attendent : ils se tournent vers lui.
    if (was.house && me) for (const u of b.units) {
      if (u.faction !== 'police' || roleOf(u) === null || distance(u.pos, me.pos) > AT * 3 || !chases(b, u)) continue;
      suspect(b, u, me.pos);
      hold(b, u);
      u.heading = headingTo(u.pos, me.pos);
      u.ai.nextThinkTick = b.ctx.state.time.tick + EVERY;
      u.ai.awareness = Math.max(u.ai.awareness, 99);
    }
    if (!seen.length || !me) return;
    for (const { unit } of seen) if (from === 0 || by === 'echelle') startTrip(b.ctx, unit, null, by, 'poursuite');
    Object.assign(memo, { imm_vu_x: me.pos.x, imm_vu_z: me.pos.z, imm_vu_a: b.now + RADIO, imm_vu_c: [...new Set(seen.map((t) => sideOf(t.unit)))].join() });
    return;
  }
  if (!tower || to === null || !me) { forgetAll(b); return; }
  Object.assign(memo, { imm_lui_t: tower.id, imm_lui_e: to });
  if (was !== tower) {
    // Entré : qui le suivait du regard, ou l'a perdu juste devant cette porte, sait où il est.
    for (const u of b.units) {
      if (u.faction === 'civil' || !chases(b, u) || !sawBoss(b, u, AI.police.loseTrackAfter)) continue;
      if (sawBoss(b, u, FRESH) || distance(u.ai.lastSeen!.pos, tower.door) <= VANISHED) learn(b, sideOf(u), tower, to);
    }
    return;
  }
  const { plan } = sheetOf(b.ctx.state, b.ctx.map)!, by = distance(me.pos, plan.lift.at) < distance(me.pos, plan.stairs.at) ? 'ascenseur' : 'escalier';
  Object.assign(memo, { imm_bruit_e: to, imm_bruit_a: b.now, imm_bruit_p: by });
  const low = Math.min(from!, to) - 0.5, high = Math.max(from!, to) + 0.5;
  for (const t of away) {
    if (t.towerId !== tower.id) continue;
    const there = t.from === from && t.to === from && sawBoss(b, t.unit, FRESH);
    // Dans l'escalier au même moment : ils se croisent.
    const left = (t.arrivesAt - b.now) / HOMES.tower.stairs.perFloor, at = (t.to ?? 0) - Math.sign((t.to ?? 0) - (t.from ?? 0)) * left;
    const met = by === 'escalier' && t.by === 'escalier' && left > 0 && at >= low && at <= high;
    if (there || met) learn(b, sideOf(t.unit), tower, to);
  }
}

/** Regards, coups de feu, et pour la police les appels venus d'un étage. */
function readSights(b: Brain, tower: TowerDef): void {
  for (const u of b.units) {
    if (u.faction === 'civil' || !u.ai.lastSeen || b.now - u.ai.lastSeen.at > FRESH || !chases(b, u)) continue;
    const { pos, at, unitId } = u.ai.lastSeen, floor = floorOf(pos);
    if (floor !== null && isUpstairs(u.pos)) learn(b, sideOf(u), tower, floor, at);
    // Revu dehors depuis, pas juste avant qu'il entre.
    else if (floor === null && unitId === b.boss?.id && at > (clueOf(b, sideOf(u))?.at ?? b.now)) forget(b, sideOf(u));
  }
  // L'étage que `world` donne à la patrouille avec l'appel, une fois par appel.
  const { memo } = b.mission, { appel_x: x, appel_z: z, appel_etage: level } = memo;
  if (typeof x === 'number' && typeof level === 'number' && memo.imm_appel !== `${x}|${level}` && distance({ x, z: Number(z) }, tower.center) <= Math.max(tower.rect.w, tower.rect.d)) {
    memo.imm_appel = `${x}|${level}`;
    const floor = floorOf({ x, z: Number(z), level });
    if (floor !== null) learn(b, POLICE_SIDE, tower, floor);
  }
  for (const e of b.ctx.lastEvents) {
    if (e.type === 'shot') {
      const floor = floorOf(e.from);
      if (floor === null || e.faction !== 'equipe') continue;
      for (const u of b.units) if (u.faction !== 'civil' && chases(b, u) && distance(u.pos, e.from) <= AI.hearingRange * e.noise * b.noise) learn(b, sideOf(u), tower, floor);
      for (const t of chasersAway(b)) if (t.towerId === tower.id && t.to !== null) learn(b, sideOf(t.unit), tower, floor);
      continue;
    }
    const at = e.type === 'call_stopped' && e.done ? e.pos : e.type === 'guard_reacted' && e.what === 'appelle' ? e.pos : e.type === 'home_alarm' ? e.pos : null;
    const floor = at && floorOf(at);
    if (floor !== null) learn(b, POLICE_SIDE, tower, floor);
  }
}

/** La radio, ou un cri : il est ressorti, et par là. */
function tellAll(b: Brain): void {
  const { memo } = b.mission, at = { x: Number(memo.imm_vu_x), z: Number(memo.imm_vu_z) }, sides = String(memo.imm_vu_c).split(',');
  for (const key of ['x', 'z', 'a', 'c']) delete memo[`imm_vu_${key}`];
  for (const u of b.units) {
    if (u.faction === 'civil' || isUpstairs(u.pos) || !sides.includes(sideOf(u)) || !chases(b, u) || distance(u.pos, at) > POLICE_REACH) continue;
    if (sawBoss(b, u, FRESH)) continue;
    u.ai.lastSeen = null;
    suspect(b, u, at);
    if (u.ai.mode === 'calme') u.ai.mode = 'mefiant';
    // Un gardien de rue ne va voir qu'éveillé.
    u.ai.awareness = Math.max(u.ai.awareness, 99);
  }
}

// --- Le plan d'un camp ---------------------------------------------------------------------------

/** Rôles, puis départs de ceux qui attendent à un étage fermé. */
function plan(b: Brain, side: string): void {
  const off = side === POLICE_SIDE && b.ctx.state.police.level === 0;
  let clue = off ? null : clueOf(b, side);
  const away = chasersAway(b).filter((t) => sideOf(t.unit) === side);
  if (clue) {
    const { tower } = clue, inside = [...away.filter((t) => t.towerId === tower.id && t.to !== null).map((t) => t.unit), ...b.units.filter((u) => isUpstairs(u.pos) && u.faction !== 'civil' && sideOf(u) === side)]
      .filter((u) => u.ai.mode !== 'fuite');
    const street = b.units.filter((u) => u.faction !== 'civil' && sideOf(u) === side && comes(b, u, tower.door)).sort((p, q) => distance(p.pos, tower.door) - distance(q.pos, tower.door) || p.id - q.id);
    assign([...inside, ...street]);
    // Tous ceux qui montaient ont vérifié : personne. On redescend.
    const up = [...inside, ...street].filter((u) => roleOf(u) === 'monte');
    if (inside.length && up.length && up.every((u) => num(u, 'immV', -1) === clue!.at)) { forget(b, side); clue = null; }
  }
  if (!clue) forget(b, side);
  for (const t of away) if (waiting(b, t)) decideAway(b, t, clue?.tower.id === t.towerId ? clue : null);
}

/** `min(hallKeep, moitié du groupe)` gardent le hall, `climbersMax` au plus montent, le reste attend dehors puis tient la cour. Un rôle donné se garde. */
function assign(group: AiUnit[]): void {
  const { hallKeep, climbersMax } = HOMES.tower.pursuit, keep = Math.min(hallKeep, Math.floor(group.length / 2)), most = Math.min(climbersMax, group.length - keep);
  const count = (role: Role) => group.filter((u) => roleOf(u) === role).length;
  for (const u of group) if ((roleOf(u) === 'bas' && count('bas') > keep) || (roleOf(u) === 'cour' && !isUpstairs(u.pos))) delete u.ai.memo.imm;
  for (const u of group) {
    if (roleOf(u)) continue;
    u.ai.memo.immL = count('monte') % 2 === 1;
    u.ai.memo.imm = count('monte') < most ? 'monte' : count('bas') < keep ? 'bas' : 'cour';
  }
}

/** Où il doit aller : son étage, ou la rue. */
function goalOf(u: AiUnit, clue: Clue | null): number | null {
  if (!clue || u.ai.mode === 'fuite') return null;
  return roleOf(u) === 'monte' && num(u, 'immV', -1) !== clue.at ? clue.floor : roleOf(u) === 'monte' ? floorOf(u.pos) ?? 0 : 0;
}
/** L'un prend l'ascenseur, l'autre l'escalier. Pour un seul étage, l'escalier. */
const wayUp = (u: AiUnit, from: number, to: number): FloorWay => (Math.abs(from - to) > 1 && u.ai.memo.immL === true ? 'ascenseur' : 'escalier');

/** Il attend à un étage fermé : son plan n'existe pas, seul le temps passe. */
function decideAway(b: Brain, t: FloorTrip & { unit: AiUnit }, clue: Clue | null): void {
  const { unit: u } = t, { memo } = u.ai, here = t.to!, tower = towerById(b.ctx.map, t.towerId)!;
  if (!clue) { leave(b, u, tower, here); return; }
  if (roleOf(u) !== 'monte') { if (here !== 0) depart(b, u, tower, here, 0); return; }
  if (here === clue.floor) {
    if (memo.immV === clue.at) return;
    if (memo.immP !== clue.at) {
      memo.immP = clue.at;
      memo.immF = b.now + (here === 0 ? LANDING / 2 : LANDING + (sheetLayout(tower, here).flats.some((f) => f.open) ? FLAT : 0));
    }
    // Du hall, on entend la cabine ou des pas dans l'escalier : la seule chose qui en dise plus que la piste.
    const { imm_bruit_a: at, imm_bruit_p: by, imm_bruit_e: floor } = b.mission.memo;
    if (here === 0 && typeof at === 'number' && at > clue.at && b.now - at <= HEARD[by as keyof typeof HEARD]) { learn(b, sideOf(u), tower, Number(floor), at); return; }
    if (b.now >= num(u, 'immF')) memo.immV = clue.at;
    return;
  }
  if (memo.immV !== clue.at && b.now >= clue.at + REACT) depart(b, u, tower, here, clue.floor);
}
/** Le temps de marcher jusqu'au passage, puis il part. */
function depart(b: Brain, u: AiUnit, tower: TowerDef, from: number, to: number | null, by: FloorWay = wayUp(u, from, to ?? 0)): void {
  const { memo } = u.ai, key = `${from}>${to}`;
  if (memo.immD !== key) {
    const at = passageOf(tower, sheetLayout(tower, from), by);
    memo.immD = key;
    memo.immA = b.now + (at ? Math.min(distance(u.pos, at), tower.rect.w) / u.stats.speed : 0);
  }
  if (b.now < num(u, 'immA')) return;
  if (startTrip(b.ctx, u, to, by, 'poursuite')) delete memo.immD;
}
function leave(b: Brain, u: AiUnit, tower: TowerDef, from: number): void {
  u.ai.memo.immS = tower.id;
  depart(b, u, tower, from, null, from === 0 ? 'porte' : wayUp(u, from, 0));
}

// --- Sa conduite, dans la rue ou à l'étage ouvert ---------------------------------------------------

/** Une réflexion. Faux : rien à voir avec un immeuble, ou il a quelqu'un devant lui, et la suite de `think` décide. */
export function climbs(b: Brain, u: AiUnit): boolean {
  if (u.faction === 'civil' || u.vehicleId !== null || !inTown(b)) return false;
  if (isUpstairs(u.pos)) return inside(b, u);
  const { memo } = u.ai;
  if (memo.immS !== undefined) back(b, u, String(memo.immS));
  if (memo.imm === undefined) return false;
  const clue = clueOf(b, sideOf(u));
  if (!clue || !comes(b, u, clue.tower.door)) { rest(u); return false; }
  // Un autre de l'équipe lui fait face dans la rue.
  if (knownThreats(b, u).some((s) => !isUpstairs(s.pos) && s.at > (s.unitId === b.boss?.id ? clue.at : b.now - AI.patrolPause[0]))) return false;
  if (shake(b, u)) return true;
  const { tower } = clue, { state } = b.ctx;
  if (tower.house && u.faction === 'police') {
    // Une maison n'a pas d'étage à fouiller : la police ne franchit pas le seuil. Un sur deux tient la porte, l'autre la fenêtre.
    const post = (memo.immL === true && passageOf(tower, null, 'cour')) || tower.door;
    if (distance(u.pos, post) <= AT || goTo(b, u, post, true)) {
      hold(b, u);
      // Face à la maison : il le voit dès qu'il sort.
      u.heading = headingTo(u.pos, tower.center);
    }
    return true;
  }
  if (roleOf(u) === 'cour') {
    // D'abord devant la porte ; la cour, seulement quand ceux d'en haut sont arrivés et n'ont encore rien trouvé.
    const late = tower.yard && chasersAway(b).some((t) => sideOf(t.unit) === sideOf(u) && t.to === clue.floor && clue.floor > 0 && waiting(b, t));
    if (late) memo.immC = true;
    const post = memo.immC === true && tower.yard ? tower.yard : tower.door;
    if (distance(u.pos, post) <= 4 || goTo(b, u, post, true)) hold(b, u);
    return true;
  }
  if (distance(u.pos, tower.door) > AT && !goTo(b, u, tower.door, true)) return true;
  hold(b, u);
  if (distance(u.pos, tower.door) > AT * 3) return true;
  if (towerDoor(state, tower) === 'fermee') {
    memo.immO ??= b.now + SHUT;
    if (b.now < num(u, 'immO')) return true;
    holdDoor(b.ctx, tower.id);
  }
  delete memo.immO;
  startTrip(b.ctx, u, 0, 'porte', 'poursuite');
  return true;
}
/** Coincé : un pas de côté. Vrai tant qu'il le fait. */
function shake(b: Brain, u: AiUnit): boolean {
  if (isStuck(u)) { unstick(b, u); return true; }
  if (u.ai.memo.tache !== 'degage') return false;
  if (travelling(u)) return true;
  setTask(u, null);
  return false;
}
function rest(u: AiUnit): void {
  for (const key of ['imm', 'immA', 'immC', 'immD', 'immF', 'immL', 'immO', 'immP', 'immQ', 'immV']) delete u.ai.memo[key];
}
/** De retour dans la rue. Un sur deux va voir la cour, à laquelle personne n'avait encore pensé. */
function back(b: Brain, u: AiUnit, towerId: string): void {
  const { memo } = u.ai, tower = towerById(b.ctx.map, towerId);
  delete memo.immS;
  rest(u);
  if (!tower || u.ai.mode === 'fuite') return;
  memo.trajet = null;
  setPoint(u, 'fouille', null);
  if (u.ai.lastSeen && isUpstairs(u.ai.lastSeen.pos)) u.ai.lastSeen = null;
  if (num(u, 'bruitA') > b.now - RADIO && !isUpstairs(getPoint(u, 'bruit') ?? u.pos)) return;
  const at = u.id % 2 && tower.yard ? tower.yard : tower.door;
  setPoint(u, 'bruit', at);
  setPoint(u, 'piste', at);
  memo.bruitA = memo.pisteA = b.now;
  memo.guetA = null;
  if (u.ai.mode === 'combat' && !knownThreats(b, u).length) u.ai.mode = 'mefiant';
}

/** À l'étage du personnage, le seul qui existe. */
function inside(b: Brain, u: AiUnit): boolean {
  const { memo, mode } = u.ai, open = sheetOf(b.ctx.state, b.ctx.map);
  if (!open || floorOf(u.pos) !== open.sheet.floor) return false;
  const { tower, plan, sheet: { floor } } = open, clue = clueOf(b, sideOf(u));
  if (mode !== 'fuite' && typeof memo.alerteA === 'number') return false;
  const facing = knownThreats(b, u).some((s) => floorOf(s.pos) === floor);
  // Il le voit, ou l'a vu à l'instant : arrestation et combat ordinaires.
  if (mode !== 'fuite' && facing && (mode === 'combat' || isArresting(u))) return false;
  if (shake(b, u)) return true;
  if (!isArresting(u) && mode === 'combat') u.ai.mode = 'mefiant';
  const doubt = mode !== 'fuite' && clue && b.now - num(u, 'bruitA', -Infinity) < DOUBT ? getPoint(u, 'bruit') : null;
  if (doubt && floorOf(doubt) === floor) {
    if (distance(u.pos, doubt) <= STARE || goTo(b, u, doubt, false)) { hold(b, u); memo.trajet = null; }
    u.heading = headingTo(u.pos, doubt);
    return true;
  }
  const goal = goalOf(u, clue);
  if (goal !== floor) {
    const by = goal === null && floor === 0 ? 'porte' : wayUp(u, floor, goal ?? 0), at = passageOf(tower, plan, by)!;
    if (goal === null) memo.immS = tower.id;
    if (distance(u.pos, at) > AT && !goTo(b, u, at, true)) return true;
    startTrip(b.ctx, u, goal, by, 'poursuite');
    return true;
  }
  if (roleOf(u) === 'monte') tour(b, u, tower, plan, clue!);
  else watch(b, u, plan);
  return true;
}
/** Garde du hall : devant la porte de la rue, tourné vers l'ascenseur et l'escalier. */
function watch(b: Brain, u: AiUnit, { exit, lift, stairs }: SheetLayout): void {
  if (exit && distance(u.pos, exit.at) > 2.5 && !goTo(b, u, exit.at, true)) return;
  hold(b, u);
  u.heading = headingTo(u.pos, Math.floor(b.now / AI.patrolPause[0]) % 2 ? lift.at : stairs.at);
}
/** Fouille : le palier, chaque pièce des appartements ouverts où l'on peut entrer, et la fenêtre de l'échelle en dernier. */
function tour(b: Brain, u: AiUnit, tower: TowerDef, plan: SheetLayout, clue: Clue): void {
  const { memo } = u.ai, { state, map } = b.ctx, level = u.pos.level;
  if (memo.immP !== clue.at) Object.assign(memo, { immP: clue.at, immQ: 0, immF: b.now + TOUR, guetA: null });
  if (b.now < num(u, 'guetA')) return;
  const at = (p: Vec2): Vec2 => ({ ...ontoMap(tower, p), level });
  const rooms = plan.rooms.map((r) => at(rectCenter(r.rect))), last = plan.ladder?.at ?? plan.back?.at, points = last ? [...rooms, last] : rooms;
  const step = num(u, 'immQ'), to = points[step];
  if (!to || b.now >= num(u, 'immF')) { memo.immV = clue.at; hold(b, u); return; }
  const path = findPath(state, map, u.pos, to);
  // Porte fermée, ou pièce encombrée : au suivant.
  if (path && !goTo(b, u, path[path.length - 1] ?? to, u.ai.mode !== 'calme')) return;
  memo.immQ = step + 1;
  if (path) { memo.guetA = b.now + GLANCE; hold(b, u); }
}

// --- En voiture ------------------------------------------------------------------------------------

/** La porte de l'immeuble où la police le sait, pour une patrouille encore à bord. */
export function towerCall(b: Brain, u: AiUnit): Vec2 | null {
  const clue = b.ctx.state.police.level > 0 && u.faction === 'police' ? clueOf(b, POLICE_SIDE) : null;
  return clue && b.ctx.state.homes.sheet ? clue.tower.door : null;
}
