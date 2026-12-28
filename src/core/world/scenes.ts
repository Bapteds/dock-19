/**
 * Téléphone. Ce qu'un appel annonce se trouve vraiment dans la rue : scènes des événements et pièges d'un rendez-vous. Propriétaire : dev-monde.
 *
 * `openIncident` choisit le lieu, `stepScenes` y met les gens dès que le joueur est en ville et assez près, jamais sous ses yeux : si le lieu
 * est en vue, ils arrivent à pied d'une entrée cachée. Rentré avant d'y aller, il la retrouve à la sortie suivante.
 *
 * Notes dans `Incident.memo`, tenues ici : `scene` = `prevue` -> `place` -> `combat` -> `reussite` ou `echec`, `raison` de l'échec, `victime`
 * (unité), `gang`, `seulA`. Lues, facultatives : une référence `homme:12`, `ami:docker`, `commerce:epicerie`, `rival:dockers` ou `habitant:...`
 * dans `contactId` ou n'importe quelle note ; `nom` et `modele` de la personne ; `piege` (`gang` ou `police`) pour un tête-à-tête.
 */
import { ENEMIES, PHONE_TEXTS, POLICE, GANGS } from '../../data';
import contracts from '../../data/contracts.json';
import { giveOrder } from '../combat';
import { streetSide } from '../crime/place';
import { fight } from '../contracts/fight';
import { linkUnit, personOf } from '../npc';
import { cellCenter, distance, headingTo, isActive, isUpstairs, rectCenter, streetAt, unitById } from '../query';
import { spawnVehicle } from '../traffic';
import { GANG_IDS, PLAYER_ID, type CharacterModelId, type Deal, type EnemyId, type GameState, type GangId, type Incident, type IncidentId, type MissionState, type ShopId, type SimContext, type Unit, type Vec2, type VehicleId, type StreetId } from '../types';
import { checkArrival } from './arrivals';
import { CITY } from './city';
import { findCover, lineOfSight } from './geometry';
import { homeById } from './home/flats';
import { DISTRICT_PLAN } from './plan';
import { callPatrol } from './police';
import { shopById } from './shops';
import { freeRing, isAtPeace, spotsNear } from './spots';
import { roomFor, spawnTeam } from './spawn';
import { PERIOD, RULES, addPerson, chiefOf, entryFor, isUnseen, sendAway, teamGapTo, townOf } from './visitors';
import { lanesAround, stepsOn } from './lines/near';

/** Événements qui se jouent dans la rue. Les autres sont une information, ou une scène qu'un autre système joue déjà. */
const SCENES: ReadonlySet<IncidentId> = new Set<IncidentId>([
  'homme_encercle', 'dette_ami', 'commercant_police', 'rival_seul', 'photo_joueur', 'temoin_hesitant', 'ami_en_panne',
]);
export const hasScene = (kind: IncidentId): boolean => SCENES.has(kind);
const VENGEANCE = contracts.vengeance as unknown as { rivals: Record<GangId, EnemyId[]> };
const isBrawl = (kind: IncidentId): boolean => kind === 'homme_encercle' || kind === 'dette_ami';
/** La voiture en panne d'un ami. */
const BROKEN: VehicleId = 'voiture_b';
/** Secondes d'une conversation qui commence, et entre deux ennemis qui abandonnent. */
const TALK = 1, OVER = 1;

// --- De qui il s'agit --------------------------------------------------------------------------

function refOf(i: Incident, type: string): string | null {
  const found = [i.contactId, ...Object.values(i.memo)].find((v) => typeof v === 'string' && v.startsWith(`${type}:`));
  return typeof found === 'string' ? found.slice(type.length + 1) : null;
}
interface Someone { name: string | null; model: CharacterModelId | null; personId: string | null; door: Vec2 | null }
function someone(state: GameState, i: Incident): Someone {
  const friend = refOf(i, 'ami'), personId = refOf(i, 'habitant'), person = personId === null ? null : personOf(state, personId);
  const data = friend === null ? null : (PHONE_TEXTS.friends as Record<string, { name: string; model: CharacterModelId; buildingId: string } | undefined>)[friend] ?? null;
  const at = data?.buildingId || person?.buildingId;
  return {
    name: String(i.memo.nom ?? '') || data?.name || person?.name || null,
    model: ((i.memo.modele ?? null) as CharacterModelId | null) ?? data?.model ?? person?.model ?? null,
    personId: person ? personId : null, door: homeById(CITY, at ?? null)?.doorOutside ?? null,
  };
}
const rivalOf = (i: Incident): GangId => GANG_IDS.find((g) => g === refOf(i, 'rival')) ?? 'frappes';

/**
 * Le gang qu'on croise ici : celui de la rue ; hors d'une rue à prendre, le premier venu. Un gang avec qui un accord tient n'envoie personne :
 * null, ou un autre si `other`.
 */
function gangAt(state: GameState, streetId: StreetId | null, other = false): GangId | null {
  const local = streetId === null ? [] : [state.streets[streetId]?.gang ?? null];
  return [...local, ...(other || streetId === null ? GANG_IDS : [])].find((g) => g !== null && !isAtPeace(state, g, streetId)) ?? null;
}

/** Une place d'un étage devient la rue devant la porte de l'immeuble : là, à quelques pas, où il y a le plus de cases libres autour. */
function inStreet(state: GameState, at: Vec2): Vec2 {
  if (!isUpstairs(at)) return { ...at };
  const door = streetSide(CITY, at), room = (p: Vec2) => freeRing(state, p, 16).length;
  return freeRing(state, door, 16, 3).map((pos) => ({ pos, n: room(pos) })).sort((a, b) => b.n - a.n)[0]?.pos ?? { x: door.x, z: door.z };
}
/** Où elle se passe. Un lieu déjà donné par l'appelant prime. null : aucun lieu convenable. */
function placeOf(state: GameState, i: Incident): Vec2 | null {
  if (i.pos) return inStreet(state, i.pos);
  if (i.kind === 'commercant_police') return shopById(refOf(i, 'commerce') as ShopId | null)?.door ?? null;
  const me = townOf(state) && chiefOf(state.mission!), near = me ? streetSide(CITY, me.pos) : rectCenter(CITY.hideout.entrance);
  const calm = (id: StreetId | null) => !isBrawl(i.kind) || gangAt(state, id) !== null;
  const { door } = i.kind === 'dette_ami' ? someone(state, i) : { door: null };
  // Un appartement : devant la porte de l'immeuble, jamais sur le palier, même si le joueur est tout près ou dedans.
  if (door && isUpstairs(door)) return inStreet(state, door);
  if (door && distance(door, near) >= RULES.scene[0] && calm(streetAt(CITY, door))) return { ...door };
  // Au calme : ni la zone qu'un gang garde, ni la police.
  const m = townOf(state), spots = spotsNear(state, near, RULES.scene, calm, 5);
  return spots.find((p) => !m || isUnseen({ state, map: CITY }, m, p)) ?? spots[0] ?? null;
}

// --- Ouvrir, lire, fermer --------------------------------------------------------------------------

/** Faux : pas de lieu ou pas de place maintenant. Homme encerclé : il doit être libre, et le joueur en ville. */
export function openScene(ctx: SimContext, i: Incident): boolean {
  if (!hasScene(i.kind)) return true;
  const { state } = ctx, m = townOf(state), manId = Number(refOf(i, 'homme') ?? NaN);
  if (i.kind === 'homme_encercle' && (!m || manId === PLAYER_ID || checkArrival(state, [manId], null))) return false;
  const pos = placeOf(state, i);
  if (!pos) return false;
  const streetId = streetAt(CITY, pos), gang = isBrawl(i.kind) ? gangAt(state, streetId, i.kind === 'dette_ami') : null, before = { pos: i.pos, streetId: i.streetId };
  if (isBrawl(i.kind) && gang === null) return false;
  Object.assign(i, { pos, streetId });
  i.memo.scene = 'prevue';
  if (isBrawl(i.kind)) i.memo.gang = gang;
  if (i.kind === 'homme_encercle' && !stage(ctx, m!, i)) {
    // Il est vraiment dehors, ou l'appel n'a pas de sens.
    Object.assign(i, before);
    delete i.memo.scene;
    return false;
  }
  return true;
}
export function sceneResult(i: Incident): 'en_cours' | 'reussite' | 'echec' {
  const { scene } = i.memo;
  return scene === 'reussite' || scene === 'echec' ? scene : 'en_cours';
}
function settle(i: Incident, won: boolean, why: string | null = null): void {
  i.memo.scene = won ? 'reussite' : 'echec';
  if (why) i.memo.raison = why;
}
/** Tout le monde s'en va. Celui que personne n'est venu aider s'en tire blessé, loin des yeux du joueur. */
export function closeScene(ctx: SimContext, i: Incident): void {
  const m = townOf(ctx.state), won = i.memo.scene === 'reussite';
  if (m) {
    const victim = victimOf(ctx.state, i), beaten = isBrawl(i.kind) && !won && i.memo.scene !== 'combat';
    if (victim && isActive(victim) && beaten && isUnseen(ctx, m, victim.pos, victim.id, 0)) victim.hp = Math.min(victim.hp, Math.round(victim.stats.maxHp * RULES.hurt));
    for (const u of castOf(ctx.state, i)) release(ctx, u, won);
  }
  i.unitIds = [];
}
/** Un homme du clan sauvé suit le joueur ; pas sauvé, il rentre seul. Les autres s'en vont. */
function release(ctx: SimContext, u: Unit, won: boolean): void {
  delete u.memo.scene;
  if (u.manId === null || (!won && u.memo.venue !== undefined)) { if (u.memo.visite !== undefined || u.manId !== null) sendAway(ctx, u); } else delete u.memo.venue;
}
const castOf = (state: GameState, i: Incident): Unit[] => (state.mission?.units ?? []).filter((u) => i.unitIds.includes(u.id));
const victimOf = (state: GameState, i: Incident): Unit | null => unitById(state, Number(i.memo.victime ?? -1));

// --- Mettre en place -----------------------------------------------------------------------------------

/** Les gens de la scène, chacun à son poste. Un poste est en vue : ils arrivent d'ailleurs, à pied. Faux : pas encore possible, sans rien laisser. */
function stage(ctx: SimContext, m: MissionState, i: Incident): boolean {
  if (isUnseen(ctx, m, i.pos!) && stageFrom(ctx, m, i, i.pos!)) return true;
  if (i.memo.scene !== 'prevue') return false;
  const from = entryFor(ctx, m, i.pos!, i.pos!, RULES.apart * 2, RULES.walkMax, 8);
  return from !== null && stageFrom(ctx, m, i, from);
}
function stageFrom(ctx: SimContext, m: MissionState, i: Incident, from: Vec2): boolean {
  const { state } = ctx, pos = i.pos!, who = someone(state, i);
  const cast: EnemyId[] = i.kind === 'commercant_police' ? ['agent', 'agent'] : i.kind === 'homme_encercle' ? [] : ['habitant'];
  const foes = isBrawl(i.kind) ? crewSize(m) : 0;
  if (foes && isAtPeace(state, i.memo.gang as GangId, i.streetId)) { settle(i, false, 'accord'); return false; }
  if (roomFor(ctx, m, cast.length + foes) < cast.length + foes) return false;
  const before = new Set(m.units), undo = () => { m.units = m.units.filter((u) => before.has(u)); return false; };
  if (foes) cast.push(...crewOf(i.memo.gang as GangId, foes));
  const posts = freeRing(state, pos, cast.length), units: Unit[] = [];
  for (const [n, enemy] of cast.entries()) {
    const post = i.kind === 'homme_encercle' || n ? posts[n] ?? pos : i.kind === 'commercant_police' ? posts[0] ?? pos : pos;
    const u = addPerson(ctx, m, enemy, from === i.pos ? post : from, pos, (i.memo.gang ?? undefined) as GangId | undefined);
    if (!u) return undo();
    Object.assign(u.memo, { visite: 'scene', posteX: post.x, posteZ: post.z });
    units.push(u);
  }
  if (i.kind === 'homme_encercle') {
    const manId = Number(refOf(i, 'homme'));
    if (checkArrival(state, [manId], null)) { settle(i, false, 'absent'); return undo(); }
    spawnTeam(ctx, m, [manId], { cx: Math.floor(from.x), cz: Math.floor(from.z), w: 1, d: 1 }, 0);
    const man = m.units.at(-1)!;
    Object.assign(man.memo, { venue: true, posteX: pos.x, posteZ: pos.z });
    units.push(man);
    i.memo.victime = man.id;
  } else if (i.kind !== 'commercant_police') {
    const [u] = units, boss = i.kind === 'rival_seul' ? ENEMIES[Object.values(DISTRICT_PLAN).find((d) => d.gang === rivalOf(i))!.boss!] : null;
    const name = boss?.name ?? who.name, model = boss?.models[0] ?? who.model;
    if (name) u.name = name;
    if (model) u.model = model;
    if (who.personId && !boss) linkUnit(state, u.id, who.personId);
    i.memo.victime = u.id;
    // Il est au volant : c'est là qu'on va le trouver.
    if (i.kind === 'ami_en_panne' && breakDown(ctx, m, u, pos)) i.pos = { ...u.pos };
  }
  // Venus pour un commerçant, pas pour chercher le joueur : ils ne comptent pas comme patrouille.
  if (i.kind === 'commercant_police') for (const u of units) m.memo[`descente_${u.id}`] = true;
  for (const u of units) u.memo.scene = i.id;
  i.unitIds = units.map((u) => u.id);
  i.memo.scene = 'place';
  return true;
}
/** Les hommes d'une embuscade de ce gang : ni chef, ni tireur d'élite. */
const crewOf = (gang: GangId, count: number): EnemyId[] => {
  const men = GANGS[gang].rivals ?? VENGEANCE.rivals[gang];
  return Array.from({ length: count }, (_, n) => men[n % men.length]);
};
/** La force des hommes qu'un gang envoie déjà : une embuscade, ou un raid de boutique quand le joueur est accompagné. */
function crewSize(m: MissionState): number {
  return m.units.filter((u) => u.faction === 'equipe' && isActive(u) && u.manId !== PLAYER_ID && u.memo.venue === undefined).length >= 2 ? RULES.thugsMore : RULES.thugs;
}
/** Sa voiture est arrêtée au bord de la rue, lui au volant : il en descend quand on arrive. Pas de place : il attend à pied. */
function breakDown(ctx: SimContext, m: MissionState, u: Unit, pos: Vec2): boolean {
  // Contre le trottoir de droite, le plus près possible de lui.
  const spots = lanesAround(ctx.map, pos, 24).filter((l) => l.junction === null && l.speed < 15).flatMap((l) => stepsOn(l, 4).map(({ x, z, heading: h }) => (
    { heading: h, pos: { x: x - Math.cos(h) * 1.2, z: z + Math.sin(h) * 1.2 } }))).filter((s) => distance(s.pos, pos) < 22 && isUnseen(ctx, m, s.pos)).sort((a, b) => distance(a.pos, pos) - distance(b.pos, pos));
  for (const s of spots.slice(0, 6)) {
    const car = spawnVehicle(ctx, { model: BROKEN, ...s, role: 'contrat', mode: 'gare', crew: [u] });
    if (car) { u.memo.enPanne = car.id; return true; }
  }
  return false;
}

// --- Un pas -----------------------------------------------------------------------------------------------

/** Avant `stepVisitors`. */
export function stepScenes(ctx: SimContext, m: MissionState): void {
  const { state } = ctx, { tick } = state.time, me = chiefOf(m);
  for (const i of state.phone.incidents) {
    if (!hasScene(i.kind) || !i.pos || (tick + i.id) % PERIOD) continue;
    if (i.memo.scene === 'prevue') {
      if (me && isActive(me) && distance(me.pos, i.pos) <= RULES.stageRange) stage(ctx, m, i);
      if (i.kind === 'commercant_police') quiet(state, i);
    } else if (i.memo.scene === 'place' || i.memo.scene === 'combat') play(ctx, m, i, me);
  }
  for (const u of m.units) {
    if ((tick + u.id) % PERIOD || !isActive(u)) continue;
    // `phone` a oublié l'événement sans le fermer : ses gens s'en vont quand même.
    if (u.memo.scene !== undefined && !state.phone.incidents.some((i) => i.id === u.memo.scene)) release(ctx, u, false);
    if (u.memo.visite === 'charge') charge(ctx, m, u, me);
  }
}
/** La sortie finit : une scène pas commencée attendra la prochaine, un combat laissé en plan est perdu. */
export function foldScenes({ state }: SimContext): void {
  for (const i of state.phone.incidents) {
    if (i.memo.scene === 'place') i.memo.scene = 'prevue';
    if (i.memo.scene === 'combat') settle(i, false, 'abandon');
    i.unitIds = [];
  }
}

/** Il n'y est pas allé : les agents s'en vont bredouilles. */
function quiet(state: GameState, i: Incident): void {
  if (i.stage === 'accepte' && state.time.now >= i.until - 1) settle(i, true);
}
function atPost(ctx: SimContext, u: Unit, look: Vec2): void {
  const to = { x: Number(u.memo.posteX), z: Number(u.memo.posteZ) };
  if (u.vehicleId !== null) return;
  if (distance(u.pos, to) > 1.2) { if (u.order?.type !== 'aller' || !u.path.length) giveOrder(ctx, u.id, { type: 'aller', to, run: false }); return; }
  if (u.order?.type !== 'attendre') giveOrder(ctx, u.id, { type: 'attendre' });
  if (distance(u.pos, look) > 0.5) u.heading = headingTo(u.pos, look);
}
/** Quelqu'un de l'équipe, victime à part, est tout près et les voit. */
function noticed(ctx: SimContext, m: MissionState, i: Incident, range: number): Unit | null {
  return m.units.find((u) => u.faction === 'equipe' && isActive(u) && u.id !== i.memo.victime && distance(u.pos, i.pos!) <= range
    && lineOfSight(ctx.state, ctx.map, u.pos, i.pos!)) ?? null;
}

function play(ctx: SimContext, m: MissionState, i: Incident, me: Unit | null): void {
  const { state } = ctx, cast = castOf(state, i), victim = victimOf(state, i);
  if (i.kind === 'commercant_police') { cops(ctx, m, i, cast); return; }
  if (isBrawl(i.kind)) { brawl(ctx, m, i, cast, victim); return; }
  if (!victim || !isActive(victim)) { settle(i, false, 'mort'); return; }
  talk(ctx, m, i, victim, me);
}

/** Il attend. Le joueur vient à lui, à pied : c'est fait. Le rival, lui, a demandé qu'il vienne seul. */
function talk(ctx: SimContext, m: MissionState, i: Incident, u: Unit, me: Unit | null): void {
  const { state } = ctx, { now } = state.time, gap = me && isActive(me) ? distance(me.pos, u.pos) : Infinity;
  // Sa voiture est en panne : il descend en voyant arriver quelqu'un, et reste à côté.
  if (u.vehicleId !== null) {
    if (gap <= RULES.notice * 2) giveOrder(ctx, u.id, { type: 'descendre' });
    return;
  }
  if (u.memo.enPanne !== undefined) { if (u.order?.type !== 'attendre') giveOrder(ctx, u.id, { type: 'attendre' }); } else atPost(ctx, u, me && gap < RULES.sight ? me.pos : i.pos!);
  if (i.kind === 'rival_seul' && gap <= RULES.aloneRange && lineOfSight(state, ctx.map, me!.pos, u.pos)) {
    if (m.units.some((o) => o.faction === 'equipe' && isActive(o) && o !== me && distance(o.pos, u.pos) <= RULES.aloneRange)) { settle(i, false, 'accompagne'); sendAway(ctx, u); return; }
    if (i.memo.piege && gap <= RULES.notice && springTrap(ctx, m, i.memo.piege === 'police' ? 'police' : 'gang', u.pos, rivalOf(i))) { settle(i, false, 'piege'); sendAway(ctx, u); return; }
  }
  if (gap > RULES.meetRange || me!.vehicleId !== null) { delete i.memo.seulA; return; }
  i.memo.seulA ??= now;
  if (now - Number(i.memo.seulA) >= TALK) settle(i, true);
}

/** Deux agents attendent devant la porte. S'y montrer, c'est se faire prendre en chasse ; ne pas venir, c'est gagné. */
function cops(ctx: SimContext, m: MissionState, i: Incident, cast: Unit[]): void {
  const { state } = ctx, up = cast.filter(isActive);
  if (!up.length || up.some((u) => u.hp < u.stats.maxHp) || noticed(ctx, m, i, state.police.level > 0 ? RULES.notice : RULES.copsRange)) {
    const at = noticed(ctx, m, i, RULES.sight)?.pos ?? i.pos!;
    settle(i, false, 'vu');
    for (const u of up) {
      // De vrais agents en service : `ai` les conduit, et la ville les renvoie comme une patrouille.
      delete m.memo[`descente_${u.id}`]; delete u.memo.visite; delete u.memo.scene;
      Object.assign(u.ai!, { role: 'police', mode: 'alerte', home: { ...at } });
    }
    callPatrol(ctx, m, at, POLICE.levels[0].arrivalDelay, POLICE.heat.witness);
    return;
  }
  for (const u of up) atPost(ctx, u, chiefOf(m)?.pos ?? i.pos!);
  quiet(state, i);
}

/** Ils entourent leur homme sans se presser. Le joueur se montre, ou un coup part : ils se battent. */
function brawl(ctx: SimContext, m: MissionState, i: Incident, cast: Unit[], victim: Unit | null): void {
  const { state } = ctx, { now } = state.time, pos = i.pos!, foes = cast.filter((u) => u.faction === 'gang'), up = foes.filter((u) => isActive(u) && u.memo.visite === 'scene');
  if (!victim || victim.life === 'mort' || victim.life === 'parti' || (victim.manId === null && victim.life !== 'actif')) { settle(i, false, 'mort'); return; }
  if (!up.length) {
    i.memo.finiA ??= now;
    if (now - Number(i.memo.finiA) >= OVER) settle(i, true);
    return;
  }
  if (i.memo.scene === 'place') {
    if (victim.order?.type !== 'aller') atPost(ctx, victim, up[0].pos);
    for (const u of up) atPost(ctx, u, victim.pos);
    const shot = ctx.lastEvents.some((e) => e.type === 'shot' && e.faction === 'equipe' && distance(e.from, pos) <= RULES.sight);
    if (!shot && !foes.some((u) => u.hp < u.stats.maxHp) && !noticed(ctx, m, i, RULES.notice)) return;
    i.memo.scene = 'combat';
    // Il se bat aux côtés du joueur ; un ami, lui, se met à l'abri.
    if (victim.manId !== null) { delete victim.memo.venue; giveOrder(ctx, victim.id, { type: 'attendre' }); } else hide(ctx, victim, up);
  }
  const near = m.units.some((u) => u.faction === 'equipe' && isActive(u) && u.id !== victim.id && distance(u.pos, pos) <= RULES.lost);
  if (near) i.memo.seulA = now;
  else if (now - Number(i.memo.seulA ?? now) > RULES.lostTime) { settle(i, false, 'abandon'); return; }
  i.memo.seulA ??= now;
  const beaten = foes.length > 1 && up.length === 1 && up[0].hp < up[0].stats.maxHp / 3;
  for (const u of up) if (beaten) sendAway(ctx, u); else fight(ctx, m, u, pos, RULES.chase);
}
function hide(ctx: SimContext, u: Unit, foes: readonly Unit[]): void {
  const guns = [...foes.map((o) => o.pos), ...(ctx.state.mission?.units ?? []).filter((o) => o.faction === 'equipe' && isActive(o)).map((o) => o.pos)];
  const [cover] = findCover(ctx.state, ctx.map, u.pos, guns, RULES.hideRange);
  if (cover && !giveOrder(ctx, u.id, { type: 'couvrir', to: cellCenter(cover) })) return;
  const away = freeRing(ctx.state, u.pos, 8, 9).sort((a, b) => sum(b, foes) - sum(a, foes))[0];
  if (away) giveOrder(ctx, u.id, { type: 'aller', to: away, run: true });
}
const sum = (p: Vec2, units: readonly Unit[]): number => units.reduce((n, u) => n + distance(u.pos, p), 0);

// --- Pièges ------------------------------------------------------------------------------------------------

/**
 * Le piège d'un rendez-vous (`Deal.trap`) se referme : à appeler quand le joueur est au lieu convenu, une fois. Des hommes d'un gang entrent hors
 * de vue et chargent, ou une patrouille part vers lui. `world` les conduit et les renvoie : rien à suivre. Faux : pas de place, à retenter.
 */
export function openTrap(ctx: SimContext, deal: Pick<Deal, 'trap' | 'pos'>): boolean {
  const m = townOf(ctx.state), at = deal.pos ?? (m && chiefOf(m)?.pos);
  return deal.trap === null || (!!m && !!at && springTrap(ctx, m, deal.trap, at, null));
}
function springTrap(ctx: SimContext, m: MissionState, kind: 'police' | 'gang', at: Vec2, from: GangId | null): boolean {
  const { state } = ctx, me = chiefOf(m);
  if (!me || !isActive(me)) return false;
  if (kind === 'police') { callPatrol(ctx, m, me.pos, RULES.trapPatrol, RULES.trapHeat); return true; }
  const streetId = streetAt(ctx.map, at), gang = from !== null && !isAtPeace(state, from, streetId) ? from : gangAt(state, streetId, true);
  if (gang === null) return false;
  const count = crewSize(m), units: Unit[] = [];
  if (roomFor(ctx, m, count) < count) return false;
  const entry = entryFor(ctx, m, at, me.pos, RULES.trapFrom[0], RULES.trapFrom[1]);
  if (!entry) return false;
  for (const enemy of crewOf(gang, count)) {
    const u = addPerson(ctx, m, enemy, entry, me.pos, gang);
    if (!u) break;
    u.memo.visite = 'charge';
    units.push(u);
  }
  if (units.length) ctx.emit({ type: 'reinforcements_arrived', faction: 'gang', count: units.length, pos: { ...entry } });
  return units.length > 0;
}
/** Il fonce sur le joueur, un temps. Joueur à terre, trop loin ou accord signé : il s'en va. */
function charge(ctx: SimContext, m: MissionState, u: Unit, me: Unit | null): void {
  const { state } = ctx, late = state.time.now - Number(u.memo.visiteA) > RULES.trapTime;
  if (late || !me || !isActive(me) || teamGapTo(m, u.pos) > RULES.lost || (u.gang && isAtPeace(state, u.gang, streetAt(ctx.map, u.pos)))) sendAway(ctx, u);
  else fight(ctx, m, u, null, 0);
}
