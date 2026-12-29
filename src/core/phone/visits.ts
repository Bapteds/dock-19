/**
 * Invité chez un ami, dans son appartement. La porte s'ouvre par `read.isInvited`, que `world` lit : tant que l'invitation tient, il entre sans crocheter ;
 * ensuite `world` attend qu'il soit sorti pour refermer. `npc` conduit l'ami (`Unit.memo.hote`), ici on dit quand il est là et où il va.
 * L'ami est là en vrai, posé quand le joueur arrive à son étage, retiré quand la porte est refermée. La visite commence une fois le joueur entré.
 *
 * Notes de `FriendState.memo`, facultatives, effacées à la fin : `bar` et `ou` (l'invitation, voir `meetings.ts`), `accueil` (il est là, la porte s'ouvre), `dit` (il a dit d'entrer),
 * `visiteA` (le joueur est entré), `finA` (c'est fini, il raccompagne), `fermeA` (le joueur est ressorti, la porte se ferme), `bien` (il gardera un bon souvenir).
 * L'ami se reconnaît à `Unit.memo.hoteDe` : jamais deux, et `sweepHosts` retire celui que plus rien ne retient.
 */
import { PHONE } from '../../data';
import { giveOrder } from '../combat';
import { hostReady, leaveFloor } from '../npc';
import { cellCenter, distance, headingTo, inRect, isActive, nearestStreet, rectCenter, rectDistance, toCell } from '../query';
import type { CellRect, Contact, FriendState, GameState, HomeDef, SimContext, Unit, Vec2 } from '../types';
import { apart, findPath, footing, fromHome, inHome, interiorOf, roomFor, sheetOf, spawnEnemy, toHome, towerById } from '../world';
import { freeSpot } from '../world/geometry';
import { changeRelation } from './bonds';
import { fallen, modelOf } from './guests';
import { flatOf, friendPlace, letIn, type Place } from './meetings';
import { addMessage } from './messages';
import { nameOf } from './contacts';
import { bossOf, note, talk } from './people';

/** Le seuil est libre au-delà de `DOORWAY`, en mètres. `CLOSING` : le temps que la porte se ferme, en secondes. */
const DOORWAY = 1.2, CLOSING = 2.5;
/**
 * Sa place, en mètres : debout, à `SIDE` du joueur, il ne bouge plus tant qu'il en est entre `APART` et `FAR`. Son siège se libère à `SEAT`.
 * En partant, il se tient à `BYE` de la porte. `BRUSH` : aucun trajet ne passe plus près du joueur. `RISEN` : debout au moins ce temps avant de se rasseoir, en secondes. `BETTER` : le gain qui vaut de bouger.
 */
const SIDE = 2, APART = 1.2, FAR = 3.2, SEAT = 1.7, BYE = 1.6, BRUSH = 0.62, RISEN = 6, BETTER = 0.4;
const KEYS = ['bar', 'ou', 'accueil', 'dit', 'visiteA', 'finA', 'fermeA', 'bien'] as const;

const isHostOf = (u: Unit, contactId: string): boolean => u.memo.hoteDe === contactId && u.life !== 'parti';
const hostOf = (state: GameState, contact: Contact): Unit | null => state.mission?.units.find((u) => isHostOf(u, contact.id)) ?? null;
/** Il attend le joueur chez lui, ou il l'y reçoit : il ne peut pas être ailleurs. */
export const isHosting = ({ phone }: GameState, contact: Contact): boolean =>
  contact.ref.type === 'ami' && phone.friends.some((f) => `ami:${f.id}` === contact.id && f.memo.bar !== undefined && String(f.memo.ou ?? '').includes('/'));

/** Case du seuil, côté pièce. */
function threshold({ map }: SimContext, home: HomeDef): Vec2 {
  const { door: c, interior: r } = home;
  return fromHome(map, home, cellCenter({ cx: Math.max(r.cx, Math.min(r.cx + r.w - 1, c.cx)), cz: Math.max(r.cz, Math.min(r.cz + r.d - 1, c.cz)) }));
}
/** La pièce du plan où se trouve ce point de la carte ; dans un passage, la plus proche. */
function roomAt({ map }: SimContext, home: HomeDef, p: Vec2): CellRect {
  const at = toHome(map, home, p), rooms = interiorOf(map, home.id)?.rooms.map((r) => r.rect) ?? [];
  return rooms.sort((a, b) => rectDistance(at, a) - rectDistance(at, b))[0] ?? home.interior;
}
/** Où l'on s'assied dans cette pièce, et vers où l'on regarde alors. */
function seatsIn({ map }: SimContext, home: HomeDef, room: CellRect): { pos: Vec2; heading: number }[] {
  const tilt = towerById(map, home.towerId)?.angle ?? 0;
  return (interiorOf(map, home.id)?.spots ?? []).filter((s) => s.use === 'fauteuil' && inRect(s.pos, room)).map((s) => ({ pos: fromHome(map, home, s.pos), heading: s.heading + tilt }));
}
/** Posé dans la pièce, déjà assis s'il y a un siège : debout au milieu, il gênerait celui qui entre. Porte encore fermée. null : la ville est pleine, à retenter. */
function placeHost(ctx: SimContext, contact: Contact, home: HomeDef): Unit | null {
  const { state, map } = ctx, { mission } = state;
  if (!mission || roomFor(ctx, mission, 1) < 1) return null;
  // Déjà sur son siège, si la pièce d'entrée en a un : debout au milieu, il barrerait le passage à celui qui entre.
  const door = threshold(ctx, home), seat = seatsIn(ctx, home, roomAt(ctx, home, door))[0], at = seat?.pos ?? fromHome(map, home, rectCenter(home.interior)), u = spawnEnemy(ctx, mission, 'habitant', 'habitant', at, null, door, nearestStreet(map, at));
  // `spawnEnemy` ne connaît que la rue : sa vraie place, à l'étage, se choisit ensuite.
  u.pos = { x: -1e4, z: -1e4 };
  u.pos = { ...freeSpot(state, map, at, at) };
  u.prevPos = { ...u.pos };
  u.heading = seat ? seat.heading : headingTo(u.pos, door);
  if (u.ai) u.ai.home = { ...u.pos };
  Object.assign(u, { name: nameOf(state, contact), model: modelOf(contact), weapon: { id: 'poings', ammo: 0, magSize: 0, reserve: 0 } });
  // `hote` : `npc` l'adopte au pas suivant, et le joueur est chez elle un invité.
  u.memo.hote = home.id;
  u.memo.hoteDe = contact.id;
  for (const e of ctx.events) if (e.type === 'unit_spawned' && e.unitId === u.id) e.pos = { ...u.pos };
  return u;
}

/** Du point `p` au segment `a` `b`. */
function gapTo(p: Vec2, a: Vec2, b: Vec2): number {
  const x = b.x - a.x, z = b.z - a.z, long = x * x + z * z, k = long && Math.max(0, Math.min(1, ((p.x - a.x) * x + (p.z - a.z) * z) / long));
  return Math.hypot(a.x + x * k - p.x, a.z + z * k - p.z);
}
/** Le chemin de l'un à l'autre, null s'il frôle le joueur. */
function clearWay({ state, map }: SimContext, from: Vec2, to: Vec2, guest: Vec2): Vec2[] | null {
  const path = findPath(state, map, from, to), least = Math.min(BRUSH, distance(from, guest) - 0.05);
  return path?.some((p, i) => gapTo(guest, i ? path[i - 1] : from, p) < least) ? null : path;
}
/** Il y va, au point exact : dans un immeuble de biais, un ordre vise la case de la carte, donc parfois la voisine. */
function walk(ctx: SimContext, host: Unit, to: Vec2, guest: Vec2): boolean {
  const path = clearWay(ctx, host.pos, to, guest);
  if (!path || giveOrder(ctx, host.id, { type: 'aller', to, run: false }) !== null) return false;
  host.order = { type: 'aller', to, run: false };
  host.path = path;
  return true;
}
/**
 * Où il se tient pendant que le joueur est chez lui : assis s'il y a un siège dans la pièce, sinon debout à côté, jamais sur lui. Il change de place seulement
 * si la sienne ne va plus, et reste où il est quand il n'y en a pas de meilleure : il n'entre pas dans une pièce où le joueur lui barrerait la sortie.
 * `npc` le tourne vers le joueur. `bye` : près de la porte, pour raccompagner. `wary` : le joueur a une arme en main ou fouille, il se lève et le regarde.
 */
function keepPlace(ctx: SimContext, host: Unit, home: HomeDef, guest: Vec2, bye: boolean, wary: boolean): void {
  const { state, map } = ctx, plan = interiorOf(map, home.id), { now } = state.time, { interior } = home;
  if (!plan) return;
  const door = threshold(ctx, home), anchor = bye ? door : guest, room = roomAt(ctx, home, anchor), away = (p: Vec2) => distance(p, guest), inside = (p: Vec2) => inRect(toHome(map, home, p), room);
  const going = host.path.length > 0, spot = going && host.order?.type === 'aller' ? host.order.to : host.pos, seated = !going && typeof host.memo.assis === 'number', near = away(spot) < APART;
  if (seated && (near || bye || wary)) { host.memo.leveA = now; delete host.memo.assis; }
  // Le joueur lui coupe la route : il s'arrête, et cherche ailleurs.
  if (going && away(host.pos) < BRUSH + 0.2 && away(host.path[0]) < away(host.pos)) { giveOrder(ctx, host.id, { type: 'attendre' }); return; }
  if (!near && !bye && !wary) {
    const seats = seatsIn(ctx, home, room), mine = seats.find((s) => distance(s.pos, spot) < 0.4);
    if (mine) { if (!going) host.memo.assis = mine.heading; return; }
    if (now >= Number(host.memo.leveA ?? 0) + RISEN && seats.some((s) => away(s.pos) >= SEAT && walk(ctx, host, s.pos, guest))) return;
  }
  if (!near && inside(spot) && distance(spot, anchor) <= (bye ? BYE + 0.8 : FAR)) return;

  // La meilleure place debout : dans la pièce, hors des passages et des recoins, et d'où il peut encore sortir. Il y va si elle vaut nettement mieux que la sienne ; collé au joueur, il prend ce qu'il trouve.
  const { blocked } = footing(state, map, host.pos), ways = [door, ...plan.doors.map((d) => fromHome(map, home, cellCenter(d.cell)))], spots: { to: Vec2; cost: number }[] = [];
  const isNook = (p: Vec2) => { const c = toCell(toHome(map, home, p)); return [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([x, z]) => !blocked(c.cx + x, c.cz + z)).length < 2; };
  const costOf = (p: Vec2) => Math.abs(distance(p, anchor) - (bye ? BYE : SIDE)) + (ways.some((w) => distance(w, p) < 1.1) ? 1 : 0) + (inside(p) ? 0 : 1.5) + (isNook(p) ? 1 : 0), most = near ? Infinity : costOf(spot) - BETTER;
  for (let cz = interior.cz; cz < interior.cz + interior.d; cz++) for (let cx = interior.cx; cx < interior.cx + interior.w; cx++) {
    if (blocked(cx, cz)) continue;
    const to = fromHome(map, home, cellCenter({ cx, cz })), cost = costOf(to) + distance(to, host.pos) * 0.2;
    if (away(to) < APART || distance(to, host.pos) < 0.5 || cost >= most) continue;
    if (state.mission!.units.some((u) => u !== host && isActive(u) && !apart(u.pos, to) && distance(u.pos, to) < 0.7)) continue;
    const shut = !ways.some((w) => clearWay(ctx, to, w, guest) !== null);
    if (!shut || near) spots.push({ to, cost: cost + (shut ? 3 : 0) });
  }
  spots.sort((a, b) => a.cost - b.cost).slice(0, 8).some((s) => walk(ctx, host, s.to, guest));
}
/** À chaque pas : l'ami qui reçoit se tient bien. Assis, il reste dans l'axe de son siège. Affolé, `npc` le conduit. */
export function stepHosts(ctx: SimContext): void {
  const { state, map } = ctx, boss = state.phase === 'mission' ? bossOf(state) : null;
  if (!boss) return;
  const wary = boss.weapon.id !== 'poings' || state.player.intent.aiming || !!state.homes.active?.task;
  for (const { id, memo } of state.phone.friends) {
    if (memo.accueil !== true) continue;
    const home = flatOf(friendPlace(memo.ou)), host = state.mission!.units.find((u) => isHostOf(u, `ami:${id}`));
    if (home && host && isActive(host) && inHome(map, home, boss.pos) && state.npc.minds[host.id]?.mode !== 'alerte') {
      if (host.path.length || wary) delete host.memo.assis;
      else if (typeof host.memo.assis === 'number') host.heading = host.memo.assis;
      if (state.time.tick % 5 === 0) keepPlace(ctx, host, home, boss.pos, memo.finA !== undefined, wary);
    } else if (host) delete host.memo.assis;
  }
}

/** Un pas par seconde, pour l'ami qui a invité le joueur dans cet appartement. */
export function stepVisit(ctx: SimContext, friend: FriendState, contact: Contact, place: Place, home: HomeDef): void {
  const { state, map } = ctx, { now } = state.time, { memo } = friend, boss = state.phase === 'mission' ? bossOf(state) : null, sheet = sheetOf(state, map);
  const here = !!boss && !!sheet && sheet.tower.id === home.towerId && sheet.sheet.floor === home.floor, inside = here && inHome(map, home, boss.pos);
  const write = (key: string): void => { addMessage(ctx, contact.id, 'lui', { text: talk(ctx, contact, key) }, true); };
  let host = hostOf(state, contact);
  const over = () => { if (host) leaveFloor(ctx, [host]); for (const key of KEYS) delete memo[key]; };
  /** Fini. À son étage, la porte se ferme d'abord : personne ne disparaît sous ses yeux. */
  const finish = () => { if (inside || (here && host)) memo.finA = now; else over(); };

  if (host && !isActive(host) && memo.finA === undefined) { fallen(ctx, contact, host); memo.finA = now; }
  if (memo.finA !== undefined) {
    if (!here) return leave();
    if (inside) {
      delete memo.fermeA;
      return;
    }
    if (distance(boss!.pos, fromHome(map, home, cellCenter(home.door))) <= DOORWAY) return;
    memo.fermeA ??= now;
    return now - Number(memo.fermeA) >= CLOSING ? leave() : undefined;
  }
  // Entré de force : ce n'est plus un invité.
  const { active } = state.homes;
  if (active?.homeId === home.id && active.enteredBy !== null && active.enteredBy !== 'cle') return spoil();
  if (memo.visiteA === undefined) {
    if (boss) letIn(ctx, place, boss.pos);
    if (now >= Number(memo.bar) && !here) {
      over();
      changeRelation(ctx, contact, PHONE.relation.ignored);
      return write('message/bar_rate');
    }
    // Endormi, sorti ou appelé ailleurs pendant l'attente : la porte se ferme, il dit pourquoi.
    const why = hostReady(state, friend.id, home.id);
    if (why !== 'pret') { finish(); return write(`message/hote/${why}`); }
    // Redescendu : elle se referme, il la rouvrira.
    if (!here) { delete memo.accueil; return; }
    host ??= placeHost(ctx, contact, home);
    if (!host) return;
    memo.accueil = true;
    if (memo.dit !== true) { memo.dit = true; write('message/entre'); }
    if (inside) memo.visiteA = now;
    return;
  }
  if (!inside) {
    // Reparti sans attendre : ni mieux, ni moins bien qu'avant. Tombé ou arrêté, il n'est pas parti.
    memo.finA = now;
    return !boss || !isActive(boss) ? undefined : write('message/visite_courte');
  }
  if (!host) { memo.finA = now; return; }
  // Menacé, frappé, volé, ou affolé par ce qui se passe à côté : la soirée est gâchée.
  if (host.hp < host.stats.maxHp || state.npc.minds[host.id]?.mode === 'alerte') return spoil();
  if (now - Number(memo.visiteA) < PHONE.meetings.visit) return;
  memo.finA = now;
  memo.bien = true;
  friend.favorAt = now + PHONE.friends.favorEvery;
  changeRelation(ctx, contact, PHONE.relation.helped);
  note(ctx, contact, 'lieu', { lieu: place.name });
  write('message/raccompagne');

  function spoil(): void {
    finish();
    changeRelation(ctx, contact, PHONE.relation.ignored);
    write('message/visite_gachee');
  }
  /** Il est dehors, la porte est fermée : l'ami retourne à sa vie. */
  function leave(): void {
    const glad = memo.bien === true;
    over();
    if (glad) write('message/bar');
  }
}
/** Rechargement, mort, arrestation, invitation annulée : un ami posé que plus rien ne retient s'en va, un double aussi. */
export function sweepHosts(ctx: SimContext): void {
  const { state } = ctx, seen = new Set<unknown>();
  const lost = (state.mission?.units ?? []).filter((u) => {
    const who = u.memo.hoteDe;
    if (who === undefined || !isActive(u)) return false;
    if (!seen.has(who) && state.phone.friends.some((f) => `ami:${f.id}` === who && f.memo.bar !== undefined && f.memo.ou !== undefined)) { seen.add(who); return false; }
    return true;
  });
  if (lost.length) leaveFloor(ctx, lost);
}
