/** Ce que décide un passant : où aller, combien de temps rester, comment réagir à la peur. */
import { CROWD } from '../../data';
import { angleDelta, headingTo } from '../query';
import { noteSight } from '../npc/witness';
import type { Unit, Vec2, Walker, WalkSpot } from '../types';
import {
  APPROCHE, HORS, NOEUD, PLACE, RESEAU, RETOUR, capacity, fromTeam, gap, isCalm, num, teamGap, underFire, underTape, type Crowd,
} from './common';
import { headFor, isBack, react as greet, shelter } from './locals';
import { isStall, shop, stayAt } from './market';
import { aheadNode, leaveNode, setGoal, takeEdge, turnBack, waitAt } from './move';
import { nearIn, routeFrom } from './net';

/** Envie d'aller à chaque genre de lieu, seul puis à plusieurs. Réglage d'ambiance. */
const TASTE: Record<WalkSpot['kind'], [number, number]> = {
  porte: [0.45, 0.2], arret: [0.9, 0.7], banc: [1, 0], terrasse: [1, 0.9], groupe: [0.6, 1], fumeur: [0.8, 0],
};
/** Longueur d'un trajet ordinaire, en mètres. */
const TRIP: [number, number] = [15, 70];
const TRIES = 14;
/** Quelques trajets ne mènent à aucun lieu précis : on traverse le quartier. */
const STROLL = 0.12;
/** Une fois rassuré, il ne regarde plus la même scène avant ce délai. */
const BORED = 25;
const SALUTE_RANGE = 6, SALUTE_TIME = 2, SALUTE_AGAIN = 90;
const LOOK_TIME: [number, number] = [3, 8];
const PHONE_TIME = 4;
/** Secondes avant de quitter un endroit où l'on tire, et une ou deux de plus selon le passant. */
const LEAVE = 1;
/** Une sonnerie : un coup d'œil, puis il n'y fait plus attention. En secondes. */
const GLANCE_TIME = 1.5, GLANCE_AGAIN = 30;

export function groupOf(c: Crowd, w: Walker): Walker[] {
  return w.groupId === null ? [w] : c.crowd.walkers.filter((o) => o.groupId === w.groupId);
}

// ---------------------------------------------------------------------------
// Buts
// ---------------------------------------------------------------------------

/** Tire une destination libre à bonne distance et y envoie le passant, avec son groupe. */
export function pickGoal(c: Crowd, w: Walker): void {
  const { rng, map } = c.ctx;
  const { net } = c;
  if (num(w, 'm') === HORS) return; // il choisira une fois sur le trottoir
  // Un habitant sait où il va, sauf si la rue est barrée : il fait alors un détour comme tout le monde.
  if (w.personId && w.memo.barre === undefined && isCalm(w) && headFor(c, w)) return;
  if (shop(c, w)) return;
  const party = groupOf(c, w).filter((o) => isCalm(o));
  const from = aheadNode(c, w);
  const barred = (num(w, 'm') === RESEAU || num(w, 'm') === NOEUD) && typeof w.memo.barre === 'number' ? w.memo.barre : -1;
  delete w.memo.barre;
  const many = party.length > 1;
  const fits = (node: number) => {
    if (c.taped.length && (underTape(c, w.pos, net.nodes[node]) || underFire(c, net.nodes[node]))) return false;
    const most = TRIP[1] * 1.6, { left, edge } = routeFrom(net, node, from, most);
    return left[from] >= TRIP[0] && left[from] <= most && (barred < 0 || edge[from] !== barred);
  };
  const spots = nearIn(net, 'spots', w.pos, TRIP[1]);
  if (spots.length && !rng.chance(STROLL)) {
    for (let k = 0; k < TRIES; k++) {
      const i = rng.pick(spots);
      const spot = map.walkSpots[i], node = net.spotNode[i];
      if (node < 0 || i === w.spot || node === from) continue;
      const far = gap(spot.pos, w.pos);
      if (far < TRIP[0] || far > TRIP[1] || c.booked[i] >= capacity(spot.kind) || !rng.chance(TASTE[spot.kind][many ? 1 : 0])) continue;
      if (!fits(node)) continue;
      send(c, party, node, i);
      return;
    }
  }
  const nodes = nearIn(net, 'nodes', w.pos, TRIP[1]);
  for (let k = 0; k < TRIES * 2 && nodes.length; k++) {
    const node = rng.pick(nodes);
    const far = gap(net.nodes[node], w.pos);
    if (net.out[node].length < 2 || far < TRIP[0] || far > TRIP[1] || !fits(node)) continue;
    send(c, party, node, -1);
    return;
  }
  // Rien ne convient : il patiente et réessaie.
  if (num(w, 'm') === NOEUD) w.until = c.now + 1;
}

/** Tout le groupe : au même endroit, ou aux places voisines du même genre (une terrasse, un arrêt). */
function send(c: Crowd, party: readonly Walker[], node: number, spot: number): void {
  const { walkSpots } = c.ctx.map;
  for (const w of party) {
    let own = spot, at = node;
    if (spot >= 0 && c.booked[spot] >= capacity(walkSpots[spot].kind)) {
      const base = walkSpots[spot];
      own = -1;
      for (let i = Math.max(0, spot - 3); i <= spot + 3 && i < walkSpots.length; i++) {
        if (walkSpots[i].kind !== base.kind || gap(walkSpots[i].pos, base.pos) > 3.5 || c.net.spotNode[i] < 0) continue;
        if (c.booked[i] >= capacity(base.kind)) continue;
        own = i;
        at = c.net.spotNode[i];
        break;
      }
      if (own < 0) { w.groupId = null; continue; }
    }
    setGoal(c, w, at, own);
  }
}

/** Vient de s'installer. */
export function pose(c: Crowd, w: Walker): void {
  const { rng, map } = c.ctx;
  delete w.memo.pose;
  const spot = map.walkSpots[w.spot];
  const [min, max] = CROWD.stay[spot.kind];
  w.until = c.now + (isStall(map, w.spot) ? stayAt(c) : rng.range(min, max));
  w.action = actionAt(c, w, spot);
}
function actionAt(c: Crowd, w: Walker, spot: WalkSpot): Walker['action'] {
  if (spot.seat) return 'assis';
  // Au marché : il regarde l'étal, certains parlent au marchand.
  if (isStall(c.ctx.map, w.spot)) return w.id % 4 === 0 ? 'discute' : w.id % 9 === 0 ? 'telephone' : 'attend';
  switch (spot.kind) {
    case 'fumeur': return 'fume';
    case 'groupe': return c.seated[w.spot] > 1 ? 'discute' : w.id % 3 ? 'attend' : 'telephone';
    case 'arret': return w.groupId !== null ? 'discute' : w.id % 3 ? 'attend' : 'telephone';
    default: return 'attend';
  }
}

// ---------------------------------------------------------------------------
// Peur
// ---------------------------------------------------------------------------

/** `danger` : ce qu'il fuit. */
export function setDanger(w: Walker, p: Vec2): void {
  w.memo.dx = p.x;
  w.memo.dz = p.z;
}
export const dangerOf = (w: Walker): Vec2 => ({ x: num(w, 'dx'), z: num(w, 'dz') });

function startFlee(c: Crowd, w: Walker): void {
  w.memo.peur = true;
  w.groupId = null;
  w.spot = -1;
  w.until = 0;
  w.memo.cache = c.ctx.rng.chance(CROWD.fear.hideChance);
  w.memo.souffle = c.ctx.rng.range(0.85, 1.1);
  w.action = 'fuit';
  c.crowd.memo.fuyards = Number(c.crowd.memo.fuyards ?? 0) + 1;
  delete w.memo.cap;
  delete w.memo.pose;
  const danger = dangerOf(w);
  const mode = num(w, 'm');
  if (mode === APPROCHE || mode === PLACE) {
    w.memo.m = RETOUR;
    w.memo.fx = w.pos.x;
    w.memo.fz = w.pos.z;
    w.to = { ...c.net.nodes[num(w, 'n')] };
  } else if (mode === RESEAU) {
    // Jamais vers le danger, sauf s'il est déjà passé.
    if (w.to && Math.abs(angleDelta(headingTo(w.pos, w.to), headingTo(w.pos, danger))) < Math.PI / 2) turnBack(w, c.net.edges);
  } else if (mode === NOEUD) fleeFrom(c, w);
}

/** Au nœud, en fuite : l'arête qui éloigne le plus. Une porte est un refuge. Vrai : il est entré quelque part. */
export function fleeFrom(c: Crowd, w: Walker): boolean {
  const { net, ctx } = c;
  const node = num(w, 'n'), danger = dangerOf(w);
  const here = gap(net.nodes[node], danger);
  const spot = net.nodeSpot[node];
  if (spot >= 0 && ctx.map.walkSpots[spot].kind === 'porte' && here > CROWD.fear.weaponRadius) return true;
  if (w.memo.cache === true && here > CROWD.fear.weaponRadius) { hide(w); return false; }
  let best = -1, most = -Infinity;
  for (const id of net.out[node]) {
    const e = net.edges[id], other = e.a === node ? e.b : e.a;
    const s = net.nodeSpot[other];
    const leaf = net.out[other].length < 2;
    if (leaf && (s < 0 || ctx.map.walkSpots[s].kind !== 'porte')) continue;
    // La direction compte plus que la longueur du tronçon.
    const p = net.nodes[other];
    const gain = (gap(p, danger) - here) / Math.max(1, gap(p, net.nodes[node]));
    const score = gain + (leaf ? 0.5 : 0) + (id === num(w, 'e') ? -0.9 : 0) + ctx.rng.range(0, 0.4);
    if (score > most) { best = id; most = score; }
  }
  if (best < 0 || (most < -0.7 && here > CROWD.fear.weaponRadius)) { hide(w); return false; }
  w.action = 'fuit';
  takeEdge(c, w, best, node);
  return false;
}
function hide(w: Walker): void {
  w.action = 'cache';
  w.memo.m = NOEUD;
  w.to = null;
}

/** Quelqu'un le tient en joue, ou tire tout près. */
function facing(c: Crowd, w: Walker, threats: readonly Unit[]): Unit | null {
  let best: Unit | null = null, near = CROWD.fear.weaponRadius;
  for (const u of threats) {
    const d = gap(u.pos, w.pos);
    if (d < near) { best = u; near = d; }
  }
  return best;
}

/** `threats` : ceux qui menacent, arme levée. Rend vrai si la peur décide de tout. */
function react(c: Crowd, w: Walker, threats: readonly Unit[]): boolean {
  const { fear } = CROWD;
  const { rng } = c.ctx;
  if (w.action === 'fuit' || w.action === 'cache') {
    // Rassuré un peu avant les autres : la seule vue d'une arme ne le retient pas caché.
    if (w.fear >= fear.watchAt * 1.6) return true;
    w.memo.lasse = c.now + BORED;
    calm(c, w);
    return true;
  }
  if (w.fear < fear.watchAt) {
    if (w.memo.peur === true || w.action === 'regarde' || w.action === 'filme' || w.action === 'mains_levees') calm(c, w);
    return false;
  }
  const threat = facing(c, w, threats);
  // Trop près pour courir : il ne bouge plus.
  if (threat && w.fear >= fear.handsUpAt && (w.action === 'mains_levees' || gap(threat.pos, w.pos) < fear.weaponRadius / 2)) {
    w.action = 'mains_levees';
    w.memo.cap = headingTo(w.pos, threat.pos);
    return true;
  }
  if (w.fear >= fear.fleeAt || (w.action === 'mains_levees' && !threat)) {
    startFlee(c, w);
    return true;
  }
  const danger = dangerOf(w);
  if (w.action === 'regarde' || w.action === 'filme') {
    w.memo.cap = headingTo(w.pos, danger);
    if (c.now < w.until) return true;
    // Assez vu : il s'éloigne.
    w.memo.lasse = c.now + BORED;
    calm(c, w);
    return true;
  }
  if (c.now < num(w, 'lasse')) return false;
  if (num(w, 'm') === RESEAU && c.net.edges[num(w, 'e')].crossing) return false; // pas au milieu de la route
  if (w.action === 'assis') { w.memo.lasse = c.now + LOOK_TIME[1]; return false; }
  w.action = rng.chance(fear.filmChance) ? 'filme' : 'regarde';
  w.until = c.now + rng.range(...LOOK_TIME);
  w.memo.cap = headingTo(w.pos, danger);
  return true;
}
/** Reprend sa vie, en tournant le dos à ce qui s'est passé. */
function calm(c: Crowd, w: Walker): void {
  delete w.memo.peur;
  delete w.memo.cache;
  delete w.memo.cap;
  if (num(w, 'm') === NOEUD || num(w, 'm') === PLACE) w.action = 'attend';
  else w.action = 'marche';
  pickGoal(c, w);
}

/**
 * Téléphone. Une sonnerie tout près : il s'arrête, tourne la tête, puis reprend son chemin. Ni peur, ni témoin, ni tirage. Seulement
 * s'il est calme et debout sans rien faire d'autre que marcher ou attendre, et jamais au milieu de la route.
 */
export function glance(c: Crowd, w: Walker, at: Vec2): void {
  if (!isCalm(w) || w.memo.appel !== undefined || (w.action !== 'marche' && w.action !== 'attend') || c.now < num(w, 'sonneA')) return;
  if (num(w, 'm') === RESEAU && c.net.edges[num(w, 'e')].crossing) return;
  if (typeof w.memo.cap === 'number') w.memo.capAvant = w.memo.cap;
  w.memo.sonne = c.now + GLANCE_TIME;
  w.memo.sonneA = c.now + GLANCE_AGAIN;
  w.memo.cap = headingTo(w.pos, at);
  w.action = 'regarde';
}
/** Vrai tant qu'il regarde. Ensuite, tout redevient comme avant ; s'il a pris peur entre-temps, la peur décide. */
function glancing(c: Crowd, w: Walker): boolean {
  if (w.memo.sonne === undefined) return false;
  const looks = w.action === 'regarde';
  if (looks && isCalm(w) && c.now < num(w, 'sonne')) return true;
  if (looks) {
    const mode = num(w, 'm');
    w.action = mode === NOEUD || mode === PLACE ? 'attend' : 'marche';
    if (typeof w.memo.capAvant === 'number') w.memo.cap = w.memo.capAvant; else delete w.memo.cap;
    w.memo.vu = c.now;
  }
  delete w.memo.sonne;
  delete w.memo.capAvant;
  return false;
}

// ---------------------------------------------------------------------------
// Une décision
// ---------------------------------------------------------------------------

/** Rend vrai si le passant est entré quelque part : à retirer. */
export function think(c: Crowd, w: Walker, threats: readonly Unit[], salute: boolean): boolean {
  const { map } = c.ctx;
  const calling = num(w, 'appel');
  const road = num(w, 'm') === RESEAU && c.net.edges[num(w, 'e')].crossing !== null;
  if (calling && !road && w.action !== 'fuit' && w.action !== 'mains_levees' && calling - c.now < PHONE_TIME) {
    w.action = 'telephone';
    return false;
  }
  // Appel fini : il se terre de nouveau, ou reprend sa route.
  if (w.action === 'telephone' && w.memo.peur === true) w.action = 'cache';
  else if (w.action === 'telephone' && num(w, 'm') !== PLACE) w.action = num(w, 'm') === NOEUD ? 'attend' : 'marche';
  if (glancing(c, w)) return false;
  // On tire encore ici : il ne s'attarde pas, assis, à attendre ou à filmer.
  if (c.taped.length && w.until > c.now + LEAVE + w.id % 3 && underFire(c, w.pos)) w.until = c.now + LEAVE + w.id % 3;
  if (react(c, w, threats)) return false;
  if (w.action === 'salue') {
    if (c.now < w.until) return false;
    delete w.memo.cap;
    w.until = num(w, 'reprise');
    w.action = num(w, 'm') === PLACE ? actionAt(c, w, map.walkSpots[w.spot]) : num(w, 'm') === NOEUD ? 'attend' : 'marche';
  }
  if (shelter(c, w)) return false;
  const warm = greet(c, w) === 'salue';
  if ((salute || warm) && c.now > num(w, 'salut') && w.action !== 'assis' && !road && teamGap(c, w.pos) < SALUTE_RANGE) {
    const chief = c.team.reduce((a, b) => (gap(b.pos, w.pos) < gap(a.pos, w.pos) ? b : a));
    w.memo.salut = c.now + SALUTE_AGAIN;
    w.memo.reprise = w.until;
    w.memo.cap = headingTo(w.pos, chief.pos);
    w.action = 'salue';
    w.until = c.now + SALUTE_TIME;
    return false;
  }
  switch (num(w, 'm')) {
    case PLACE: {
      const spot = map.walkSpots[w.spot];
      if (c.now < w.until) {
        if (spot.kind === 'groupe') w.action = actionAt(c, w, spot);
        return false;
      }
      if (spot.kind === 'porte' && w.memo.sort !== true) return true;
      delete w.memo.cap;
      pickGoal(c, w);
      return w.memo.entre === true;
    }
    case NOEUD:
      if (typeof w.memo.feu === 'number') leaveNode(c, w);
      else if (c.now >= w.until) pickGoal(c, w);
      return w.memo.entre === true;
    case RESEAU:
      if (typeof w.memo.barre === 'number') pickGoal(c, w);
      else together(c, w);
      return false;
    default:
      return false;
  }
}
/** Un groupe reste groupé : celui de devant ralentit, celui de derrière presse le pas. */
function together(c: Crowd, w: Walker): void {
  if (w.groupId === null) return;
  const lead = c.crowd.walkers.find((o) => o.groupId === w.groupId)!;
  const pace = num(lead, 'allure');
  const ahead = lead === w ? 0 : (w.pos.x - lead.pos.x) * Math.sin(w.heading) + (w.pos.z - lead.pos.z) * Math.cos(w.heading);
  w.memo.v = pace * (ahead > 1 ? 0.8 : ahead < -1 ? 1.2 : 1);
}

/** Vient d'atteindre un nœud. Rend vrai s'il est entré quelque part. */
export function reach(c: Crowd, w: Walker): boolean {
  delete w.memo.arrive;
  if (w.action === 'fuit') return fleeFrom(c, w);
  if (isBack(c, w)) return true;
  // Revenu d'une rue barrée avant d'avoir changé de but : maintenant, sinon il y retourne et tremble sur place.
  if (typeof w.memo.barre === 'number') {
    waitAt(c, w, num(w, 'n'));
    delete w.memo.feu;
    pickGoal(c, w);
    return false;
  }
  if (num(w, 'g') === num(w, 'n') && w.spot < 0) { waitAt(c, w, num(w, 'n')); delete w.memo.feu; w.until = 0; }
  else leaveNode(c, w);
  return false;
}

// ---------------------------------------------------------------------------
// Témoins
// ---------------------------------------------------------------------------

/** Un geste de l'équipe l'a effrayé : il va peut-être appeler, une seule fois. */
export function witness(c: Crowd, w: Walker, culpritId: number | null, chance: number): void {
  if (w.memo.temoin === true || !fromTeam(c, culpritId)) return;
  w.memo.temoin = true;
  // Ce qu'il distingue du personnage à cet instant : son signalement, s'il appelle.
  if (c.mission.sortie?.player) noteSight(c.ctx.state, c.ctx.map, w.memo, w.pos);
  if (c.ctx.rng.chance(chance)) w.memo.appel = c.now + c.ctx.rng.range(...CROWD.report.delay);
}
