/** Le gang : garde, ronde, enquête, combat, moral collectif et renforts. */
import { ACTIONS, AI, ENEMIES, STREETS } from '../../data';
import { distance, frontOf, headingTo, inRect, rectCenter, toCell } from '../query';
import type { AiRole, Front, CellRect, StreetId, Unit, Vec2 } from '../types';
import { isSiteGuard, isWalkable } from '../world';
import {
  type AiUnit, type Brain, alliesOf, attacked, bark, contested, dig, face, find, getPoint, goTo, hold, inTown, isSentIn, knownThreats, num, pause, profile,
  randomSpot, setPoint, setTask, tooFar, tuneOf,
} from './common';
import { feudGoal, inTruce } from './feud';
import { fight, search } from './fight';
import { startFlee } from './flee';
import { coordinates, drilled } from './coordination';
import { comesByCar, linePost, marches, onLine, riding, standsWith, stepRecoil, thinkRecoil } from './habit';
import { keepTrack, spreadAlert } from './perception';
import { thinkWarning, warning } from './warn';
import { comesIn, isDistrictChief } from './chief';
import { bossOf, engageBoss, isForeman, tacticOf } from './styles';

/** Élargissements de la fouille avant de repartir du plus près. Réglage de structure. */
const COMB_RINGS = 6;

/** En ville, l'assaut fini, les hommes venus en renfort gardent la rue comme les autres. */
function roleOf(b: Brain, u: AiUnit): AiRole {
  const feud = b.feuds.get(u.id);
  if (feud) return feud.attacks ? 'assaut' : 'garde';
  if (onLine(u)) return 'garde';
  return u.ai.role === 'assaut' && inTown(b) && !contested(b, u.ai.streetId) ? 'patrouille' : u.ai.role;
}

/** Garde d'un lieu encore à défendre. Le lieu vidé, il finit son combat puis redevient un homme de la rue. */
function guardsSite(b: Brain, u: AiUnit): boolean {
  const site = b.ctx.map.sites.find((s) => s.streetId === u.ai.streetId);
  if (!site || !isSiteGuard(b.mission, u.id)) return false;
  if (u.ai.mode === 'combat' || b.ctx.state.sites[site.id].availableAt <= b.now) return true;
  // Équipe repoussée : le délai court, mais il reste de quoi voler. On compte les pleins : `world` retire les vides au loin.
  const { entrepot, bijouterie } = ACTIONS;
  const [kind, spare] = site.id === 'bijouterie'
    ? ['vitrine_bijoux', bijouterie.showcases - bijouterie.showcasesToWin] : ['caisse_contrebande', entrepot.crates - entrepot.cratesToWin];
  return b.mission.containers.filter((c) => c.kind === kind && !c.opened).length > Number(spare);
}

/** Ville, à chaque pas : la rue perdue se vide, et personne ne poursuit loin de chez lui. */
export function stepTown(b: Brain): void {
  if (!inTown(b)) return;
  for (const e of b.ctx.lastEvents) {
    if (e.type !== 'action_started') continue;
    // Nouvelle tentative : on peut rappeler des renforts, et l'assaut va droit sur la zone.
    for (const u of b.mission.units) {
      if (u.faction !== 'gang' || u.ai?.streetId !== e.streetId) continue;
      u.ai.memo.appele = false;
      u.ai.memo.pauseA = null;
      if (u.ai.role === 'assaut') {
        setPoint(u as AiUnit, 'but', null);
        u.ai.memo.ratisse = null;
      }
    }
  }
  for (const u of b.units) {
    if (u.faction !== 'gang' || u.ai.mode === 'fuite' || riding(u)) continue;
    // Lu dans l'état et pas dans `street_captured` : une partie rechargée à cet instant se comporte pareil.
    if (b.ctx.state.streets[u.ai.streetId].owner === 'joueur' && !contested(b, u.ai.streetId) && !guardsSite(b, u)) {
      startFlee(b, u, knownThreats(b, u).map((t) => t.pos));
      continue;
    }
    // Un chef et ses gardes entrent souvent de plus loin que la laisse : ils viennent, ils ne rentrent pas.
    if (!tooFar(b, u, u.pos) || comesIn(b, u)) continue;
    if (u.ai.memo.rentre === true) continue;
    if (attacked(b, u)) {
      // On lui tire dessus : il répond, sans avancer davantage.
      if (u.order?.type === 'tirer' && u.path.length) dig(b, u);
      continue;
    }
    giveUpChase(b, u);
  }
}
function giveUpChase(b: Brain, u: AiUnit): void {
  const { ai } = u;
  calmDown(b, u);
  setTask(u, null);
  setPoint(u, 'but', null);
  ai.lastSeen = null;
  ai.memo.alerteA = null;
  ai.memo.repere = null;
  ai.memo.appelA = null;
  ai.memo.rentre = true;
}

export function thinkGang(b: Brain, u: AiUnit): void {
  const { ai } = u;
  if (thinkRecoil(b, u) || marches(b, u)) return;
  if (ai.mode === 'combat') {
    if (!keepTrack(b, u)) {
      ai.mode = 'mefiant';
      setPoint(u, 'bruit', getPoint(u, 'piste'));
      ai.memo.trajet = null;
      ai.memo.guetA = null;
      return;
    }
    // Ceux qu'il poursuivait ont quitté le quartier.
    const known = inTown(b) && !attacked(b, u) ? knownThreats(b, u) : [];
    if (known.length && !isSentIn(b, u) && known.every((t) => tooFar(b, u, t.pos))) {
      giveUpChase(b, u);
      return;
    }
    engageBoss(b, u);
    spreadAlert(b, u);
    if (typeof ai.memo.appelA === 'number') return; // il téléphone
    const others = alliesOf(b, u).some((o) => o.ai.mode === 'combat');
    const boss = profile(u).boss;
    // Le chef reste derrière ses hommes tant qu'il en a.
    const away = tooFar(b, u, u.pos);
    // Au Cercle, personne ne contourne de lui-même, même avant la prise, ni n'avance seul pendant (`coordination.ts`).
    const free = !away && !onLine(u);
    fight(b, u, {
      canFlank: !boss && free && !(inTown(b) && coordinates(u.gang)), canAdvance: (!boss || !others) && free && !drilled(b, u), holds: away || roleOf(b, u) !== 'assaut',
      loyal: standsWith(b, u) || (u.enemy === 'garde_corps' && bossOf(b, u) !== null), tactic: tacticOf(b, u),
    });
  } else if (warning(b, u) && b.now - num(u, 'voitA', -Infinity) <= AI.patrolPause[0]) thinkWarning(b, u);
  else if (ai.mode === 'mefiant') investigate(b, u);
  else routine(b, u);
}

/** Les deux plus proches vont voir, les autres restent sur leurs gardes. */
function investigate(b: Brain, u: AiUnit): void {
  const { ai } = u;
  const clue = getPoint(u, 'bruit');
  if (ai.awareness <= 0 || !clue) {
    calmDown(b, u);
    return;
  }
  // En ville, il surveille un passant ou une rue voisine depuis son poste, sans y aller.
  if (inTown(b) && (ai.memo.veille === true || onLine(u) || tooFar(b, u, clue) || !inRect(clue, b.ctx.map.streets[ai.streetId].area))) {
    face(b, u, clue);
    return;
  }
  const role = roleOf(b, u);
  const closer = alliesOf(b, u).filter((o) => o.ai.mode === 'mefiant' && distance(o.pos, clue) < distance(u.pos, clue));
  if (closer.length >= 2 && role !== 'assaut') {
    hold(b, u);
    return;
  }
  if (typeof ai.memo.guetA !== 'number') {
    if (!goTo(b, u, clue, role === 'assaut')) return;
    ai.memo.guetA = b.now;
    setPoint(u, 'piste', clue);
  }
  search(b, u);
}
function calmDown(b: Brain, u: AiUnit): void {
  const { ai } = u;
  ai.mode = 'calme';
  ai.awareness = 0;
  if (inTown(b)) {
    ai.memo.hostile = false;
    ai.memo.veille = false;
  }
  ai.memo.trajet = null;
  ai.memo.pauseA = null;
  for (const key of ['bruit', 'piste', 'fouille', 'suite']) setPoint(u, key, null);
  hold(b, u);
}

function routine(b: Brain, u: AiUnit): void {
  const { ai } = u;
  const street = b.ctx.map.streets[ai.streetId];
  if (ai.memo.rentre === true) {
    if (goTo(b, u, ai.home, true)) {
      ai.memo.rentre = false;
      hold(b, u);
    }
    return;
  }
  const role = roleOf(b, u);
  if (inTruce(b, u)) {
    const rival = feudGoal(b, u);
    if (rival) face(b, u, rival);
    return;
  }
  if (b.now < num(u, 'pauseA')) return;
  let to = getPoint(u, 'but');
  if (!to) {
    if (role === 'assaut') to = assaultGoal(b, u);
    else if (role === 'patrouille' && street.patrol.length) {
      const step = num(u, 'ronde', u.id) % street.patrol.length;
      ai.memo.ronde = step + 1;
      to = street.patrol[step];
    } else to = guardStep(b, u);
    setPoint(u, 'but', to);
  }
  if (!to) return;
  if (!goTo(b, u, to, role === 'assaut')) return;
  setPoint(u, 'but', null);
  // Le garde s'attarde à son poste, tourné vers l'entrée de la rue, pas lors de ses quelques pas.
  ai.memo.pauseA = b.now + (role === 'garde' && ai.memo.ecart === true ? AI.patrolPause[0] : pause(b));
  hold(b, u);
}
/** Quelques pas vers l'arrière, puis retour au poste : il finit face au côté d'où vient l'équipe. */
function guardStep(b: Brain, u: AiUnit): Vec2 {
  const { ai } = u;
  const line = linePost(u);
  // Sur la seconde ligne, il guette sans bouger.
  if (line) return line;
  const entry = rectCenter(b.ctx.map.streets[ai.streetId].playerSpawn);
  if (ai.memo.ecart !== true && distance(u.pos, ai.home) <= 3) {
    // Dans l'axe de l'entrée : le retour l'oriente du bon côté.
    const h = headingTo(entry, ai.home);
    const spot = { x: ai.home.x + Math.sin(h) * 3, z: ai.home.z + Math.cos(h) * 3 };
    if (!isWalkable(b.ctx.state, b.ctx.map, toCell(spot))) {
      const aside = inTown(b) ? sideStep(b, ai.home, h) : null;
      if (aside) ai.memo.ecart = true;
      return aside ?? ai.home;
    }
    ai.memo.ecart = true;
    return spot;
  }
  ai.memo.ecart = false;
  return ai.home;
}
/** En ville, un garde adossé à un obstacle fait ses quelques pas de côté plutôt que de rester planté des minutes. */
function sideStep(b: Brain, home: Vec2, h: number): Vec2 | null {
  for (const turn of [Math.PI / 2, -Math.PI / 2, Math.PI / 4, -Math.PI / 4]) {
    const spot = { x: home.x + Math.sin(h + turn) * 3, z: home.z + Math.cos(h + turn) * 3 };
    if (isWalkable(b.ctx.state, b.ctx.map, toCell(spot))) return spot;
  }
  return null;
}
/** L'assaut va droit sur la zone à prendre, puis ratisse la rue. */
function assaultGoal(b: Brain, u: AiUnit): Vec2 {
  const street = b.ctx.map.streets[u.ai.streetId];
  const known = feudGoal(b, u) ?? knownThreats(b, u)[0]?.pos;
  if (known) return { ...known };
  const zone = (b.mission.streetId === u.ai.streetId ? b.mission.captureZone : null) ?? street.captureZone;
  if (b.mission.kind === 'defense' && b.mission.streetId === u.ai.streetId) return combZone(b, u, zone);
  if (!inRect(u.pos, zone)) return rectCenter(zone);
  const step = num(u, 'ronde', u.id);
  u.ai.memo.ronde = step + 1;
  // Une fois sur trois, le ratissage pousse jusqu'à l'arrivée de l'équipe.
  return step % 3 === 0 || !street.patrol.length ? rectCenter(street.playerSpawn) : street.patrol[step % street.patrol.length];
}

/** Défense : d'abord la zone, puis une fouille au hasard autour, de plus en plus large. Une équipe cachée finit trouvée. */
function combZone(b: Brain, u: AiUnit, zone: CellRect): Vec2 {
  const center = rectCenter(zone);
  const step = num(u, 'ratisse');
  if (step === 0 && !inRect(u.pos, zone)) return center;
  u.ai.memo.ratisse = step + 1;
  const spot = randomSpot(b, center, AI.coverSearchRadius * (1 + (step % COMB_RINGS) / 2), true);
  return spot && !tooFar(b, u, spot) ? spot : center;
}

/** Moral collectif, appel de renforts, débandade. À chaque pas. */
export function stepMorale(b: Brain): void {
  if (!inTown(b)) stepFront(b, b.mission.streetId);
  else for (const id of b.ctx.map.streetIds) stepFront(b, id);
}
/** Une mission n'a qu'un front, avec tout le gang ; en ville, chaque rue a le sien. */
function stepFront(b: Brain, streetId: StreetId): void {
  const { mission, ctx } = b;
  const town = inTown(b);
  const front = frontOf(mission, streetId);
  const defense = mission.kind === 'defense' && mission.streetId === streetId;
  // En ville, seul le gang qui tient la rue compte : ses rivaux de passage ont leur propre moral (`feud.ts`).
  const owner = ctx.state.streets[streetId].gang;
  const mine = (u: Pick<Unit, 'ai' | 'gang'>) => !town || (u.ai?.streetId === streetId && u.gang === owner);
  // Les gardes d'un lieu ne craquent avec la rue que pendant le braquage de leur lieu.
  const together = !town || (mission.streetId === streetId && (mission.kind === 'entrepot' || mission.kind === 'bijouterie'));
  const breakAt = tuneOf(owner).gangBreakThreshold;
  const everyone = mission.units.filter((u): u is AiUnit => u.faction === 'gang' && u.ai !== null && mine(u));
  const gang = b.units.filter((u) => u.faction === 'gang' && mine(u) && !riding(u));
  for (const e of ctx.lastEvents) {
    if ((e.type === 'unit_down' || e.type === 'unit_died') && e.faction === 'gang') {
      const fallen = find(b, e.unitId);
      if (!fallen?.ai || !mine(fallen) || !fallen.enemy || fallen.ai.memo.compte === true) continue;
      fallen.ai.memo.compte = true;
      front.gangMorale = Math.max(0, front.gangMorale - ENEMIES[fallen.enemy].moraleWeight);
    } else if (e.type === 'reinforcements_arrived' && e.faction === 'gang') {
      // Défense : chaque vague a son moral, les fuyards de la précédente ne comptent plus.
      if (defense) for (const u of gang) if (u.ai.mode === 'fuite') u.ai.memo.compte = true;
      // Des hommes frais redonnent du cœur.
      const fresh = gang.filter((u) => u.ai.memo.connu !== true);
      const boost = fresh.reduce((sum, u) => sum + (u.enemy ? ENEMIES[u.enemy].moraleWeight : 0), 0);
      front.gangMorale = Math.min(AI.gangMoraleStart, front.gangMorale + boost);
    }
  }
  const came = gang.filter((u) => u.ai.memo.connu !== true).length;
  for (const u of gang) {
    // Sorti pendant qu'on se bat pour sa rue, souvent d'un coin tout proche : il lui faut le temps de se placer.
    if (town && u.ai.memo.connu !== true && contested(b, streetId)) u.ai.memo.pretA = b.now + AI.arrivalReady;
    u.ai.memo.connu = true;
  }
  // Moral refait à neuf par `world` : l'ancienne débandade n'empêche pas la suivante.
  if ((town || defense) && front.gangMorale >= breakAt) for (const u of everyone) if (u.ai.memo.rompu === true) u.ai.memo.rompu = false;
  if (!gang.length) return;

  // L'habitude du gang : tant qu'il n'a pas reculé d'un bloc, il ne se débande pas.
  const steady = stepRecoil(b, streetId, front, gang, came);
  if (front.gangMorale < breakAt && !steady) {
    const standing = gang.filter((u) => u.ai.mode !== 'fuite' && (together || !guardsSite(b, u)));
    if (!standing.length) return;
    if (!everyone.some((u) => u.ai.memo.rompu === true)) {
      ctx.emit({ type: 'gang_broken', streetId: standing[0].ai.streetId, pos: { ...standing[0].pos } });
    }
    for (const u of standing) {
      // Un chef de quartier ne part jamais. La débandade est annoncée une fois, même s'il ne reste que lui.
      if (isDistrictChief(u)) {
        u.ai.memo.rompu = true;
        continue;
      }
      // Chacun craque à son tour, sur un intervalle de réflexion.
      if (u.ai.memo.rompu !== true) {
        u.ai.memo.rompu = true;
        u.ai.memo.craqueA = b.now + ctx.rng.range(0, AI.thinkInterval * 2);
        // Repli ordonné : une moitié couvre le départ de l'autre, les gardes du chef en dernier.
        if (u.gang === 'famille') u.ai.memo.craqueA += (u.id % 2 ? AI.patrolPause[0] : 0) + (u.enemy === 'garde_corps' ? AI.patrolPause[1] / 2 : 0);
      } else if (b.now >= num(u, 'craqueA')) startFlee(b, u, knownThreats(b, u).map((t) => t.pos));
    }
    return;
  }
  callForHelp(b, streetId, front, gang, everyone);
}

/** Un seul appel par mission, ou par action en ville. Celui qui téléphone est vulnérable, l'abattre annule l'appel en cours. */
function callForHelp(b: Brain, streetId: StreetId, front: Front, gang: AiUnit[], everyone: AiUnit[]): void {
  const { mission, ctx } = b;
  const defense = mission.kind === 'defense' && mission.streetId === streetId;
  // En défense, les vagues viennent toutes seules.
  if (defense || front.reinforcements.left <= 0) return;
  // Leur voiture part dès qu'on se bat pour la rue : le premier appel n'attend ni la baisse du moral, ni la fin du coup de fil. `world` ne l'a pas déjà lancé.
  const rush = mission.kind === 'prise' && mission.streetId === streetId && comesByCar(ctx.state.streets[streetId].gang)
    && front.reinforcements.nextAt === null && front.reinforcements.left === STREETS[streetId].reinforcementWaves
    && !everyone.some((u) => u.ai.memo.appele === true);
  if (rush) {
    const best = callerOf(gang);
    if (!best) return;
    best.ai.memo.appelA = null;
    best.ai.memo.appele = true;
    ctx.emit({ type: 'reinforcements_called', unitId: best.id, pos: { ...best.pos } });
    best.ai.memo.barkA = null;
    bark(b, best, 'renforts');
    return;
  }
  // Le sifflet du Contremaître appelle tout de suite.
  const whistle = gang.some((u) => isForeman(u) && u.ai.memo.engage === true);
  if ((!whistle && front.gangMorale >= AI.callReinforcementsBelow) || everyone.some((u) => u.ai.memo.appele === true)) return;
  const caller = gang.find((u) => typeof u.ai.memo.appelA === 'number');
  if (caller) {
    if (caller.ai.mode !== 'combat') caller.ai.memo.appelA = null;
    else if (b.now >= num(caller, 'appelA')) {
      caller.ai.memo.appelA = null;
      caller.ai.memo.appele = true;
      ctx.emit({ type: 'reinforcements_called', unitId: caller.id, pos: { ...caller.pos } });
    }
    return;
  }
  const best = callerOf(gang);
  if (!best) return;
  best.ai.memo.appelA = b.now + AI.patrolPause[0];
  best.ai.memo.barkA = null; // cette réplique-là doit toujours s'afficher
  bark(b, best, 'renforts');
}
/** Le chef s'en charge, sinon, parmi ceux qui se battent, le plus loin du danger. */
function callerOf(gang: AiUnit[]): AiUnit | null {
  let best: AiUnit | null = null;
  let bestScore = -1;
  for (const u of gang) {
    if (u.ai.mode !== 'combat') continue;
    const danger = u.ai.lastSeen;
    const score = profile(u).boss ? Infinity : danger ? distance(u.pos, danger.pos) : 0;
    if (score > bestScore) {
      best = u;
      bestScore = score;
    }
  }
  return best;
}
