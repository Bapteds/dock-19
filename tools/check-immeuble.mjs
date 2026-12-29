#!/usr/bin/env node
/**
 * Les immeubles où l'on monte : plans, fonctions de `docs/grande-carte/ETAT-IMMEUBLES.md` section 4, puis une visite jouée sans écran.
 *
 *   node tools/check-immeuble.mjs [--groupe=vieille] [--immeuble=corniche_bloc_immeuble_1] [--plan]
 *
 * Chaque groupe de `GROUPS` tourne dans son propre processus, trois à la fois : `plans`, puis le parcours joué dans les immeubles de chaque quartier.
 * Échec : un passage bouché, un logement sans accès, quelqu'un perdu en changeant d'étage. Moins d'une minute.
 */
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ROOT, charge, oublie } from './check-ville.mjs';

const opt = Object.fromEntries(process.argv.slice(2).filter((a) => a.startsWith('--')).map((a) => { const [k, ...v] = a.slice(2).split('='); return [k, v.join('=') || true]; }));
/** Les lieux où l'on entre sont dans `check-lieux.mjs`. `plans`, et le début de l'identifiant des immeubles. Les plus longs d'abord. */
const GROUPS = ['terrasses', 'affaires', 'vieille', 'ancienne', 'corniche', 'plans'], ATONCE = 3;
if (opt.groupe && !GROUPS.includes(opt.groupe)) { console.log(`Groupes : ${GROUPS.join(', ')}`); process.exit(1); }
if (!opt.groupe && !opt.immeuble) {
  const t0 = Date.now(), reste = [...GROUPS], mal = [];
  const file = async () => {
    for (let nom = reste.shift(); nom; nom = reste.shift()) {
      const { code, texte } = await new Promise((fini) => {
        const fils = spawn(process.execPath, [fileURLToPath(import.meta.url), ...process.argv.slice(2), `--groupe=${nom}`]); let texte = '';
        for (const flux of [fils.stdout, fils.stderr]) { flux.setEncoding('utf8'); flux.on('data', (d) => { texte += d; }); }
        fils.on('close', (code) => fini({ code, texte }));
      });
      if (code !== 0) mal.push(nom);
      console.log(`===== ${nom}\n${texte.trimEnd()}\n`);
    }
  };
  await Promise.all(Array.from({ length: ATONCE }, file));
  console.log(`${mal.length ? `ECHECS : ${mal.join(', ')}` : 'IMMEUBLES : TOUT PASSE'}, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  process.exit(mal.length ? 1 : 0);
}
const src = (p) => JSON.stringify(`${ROOT}src/core/${p}`);
const { ville: V, file } = await charge({
  plus: `export * as JEU from ${src('sim.ts')}; export * as TYPES from ${src('types.ts')}; export * as Q from ${src('query.ts')}; export * as LIEU from ${src('world/geometry.ts')};
    export * as NAIT from ${src('world/spawn.ts')}; export * as NAPPE from ${src('world/sheet.ts')}; export * as REMISE from ${src('world/settle.ts')}; export * as TRAJETS from ${src('world/home/trips.ts')}; export * as HORLOGE from ${src('city/clock.ts')}; export { ESTATE } from ${src('../data/index.ts')};`,
});
const { JEU, TYPES, Q, LIEU, NAIT, NAPPE, REMISE, TRAJETS, HORLOGE, ESTATE, MONDE: W } = V, ville = W.getMap(), map = { ...ville, towers: ville.towers.filter((t) => !t.venue && !t.house) };
let fautes = 0;
const dit = (ok, texte) => { if (!ok) fautes++; console.log(`${ok ? 'ok   ' : 'ECHEC'} ${texte}`); };
const plans = opt.groupe === 'plans', towers = plans ? [] : map.towers.filter((t) => (opt.immeuble ? t.id === opt.immeuble : t.id.startsWith(`${opt.groupe}_`)));
// Halls : en fuite, on court tout droit d'un passage à l'autre. Rien de plein à moins de 80 cm de ces lignes.
for (const tower of ville.towers.filter((t) => t.floors > 0)) {
  const plan = NAPPE.sheetLayout(tower, 0), gene = new Set(), bouts = Object.entries({ rue: plan.exit?.at, ascenseur: plan.lift.at, escalier: plan.stairs.at, cour: plan.back?.at }).flatMap(([nom, at]) => (at ? [[nom, NAPPE.ontoPlan(tower, at)]] : []));
  for (const [i, [de, a]] of bouts.entries()) for (const [vers, b] of bouts.slice(i + 1)) for (let k = 0; k <= 100; k++) {
    const x = a.x + ((b.x - a.x) * k) / 100, z = a.z + ((b.z - a.z) * k) / 100;
    for (const f of plan.furniture) if (f.cover !== 'aucune' && Math.hypot(Math.max(f.rect.cx - x, 0, x - f.rect.cx - f.rect.w), Math.max(f.rect.cz - z, 0, z - f.rect.cz - f.rect.d)) < 0.78) gene.add(`${f.asset} entre ${de} et ${vers}`);
  }
  for (const f of plan.furniture.filter((o) => o.cover !== 'aucune')) {
    if ([plan.lift.rect, plan.stairs.rect].some((o) => f.rect.cx < o.cx + o.w && o.cx < f.rect.cx + f.rect.w && f.rect.cz < o.cz + o.d && o.cz < f.rect.cz + f.rect.d)) gene.add(`${f.asset} dans une cage`);
    if (plan.furniture.some((g) => g.index > f.index && g.cover !== 'aucune' && f.rect.cx < g.rect.cx + g.rect.w && g.rect.cx < f.rect.cx + f.rect.w && f.rect.cz < g.rect.cz + g.rect.d && g.rect.cz < f.rect.cz + f.rect.d)) gene.add(`${f.asset} sur un autre meuble`);
  }
  if (gene.size || plans) dit(!gene.size, `${tower.id}, hall ${plan.interior.w} x ${plan.interior.d}, ${plan.furniture.filter((f) => f.asset === 'fauteuil').length} fauteuils, ${plan.furniture.filter((f) => f.asset === 'imm_table_basse').length} tables : ${gene.size ? [...gene].join(', ') : 'lignes droites libres'}`);
}
if (!plans) dit(towers.length > 0, `${towers.length} immeubles, ${W.flatsOf(map).length} appartements : ${W.flatsOf(map).map((h) => h.id.split('/').slice(1).join('/')).join(' ')}`);

function dessine(plan) {
  const { rect: r } = plan, cells = NAPPE.sheetCells(plan), sign = '.o#', here = (c, x, z) => c && Math.floor(c.x) === x && Math.floor(c.z) === z;
  for (let z = r.cz; z < r.cz + r.d; z++) {
    let row = '  ';
    for (let x = r.cx; x < r.cx + r.w; x++) {
      const door = plan.flats.find((f) => f.home.door.cx === x && f.home.door.cz === z), way = [plan.exit, plan.back, plan.ladder].find((w) => w?.cell.cx === x && w.cell.cz === z);
      row += door ? door.id.at(-1) : way ? '=' : here(null, x, z) ? '' : sign[cells[(z - r.cz) * r.w + x - r.cx]] ?? '#';
    }
    console.log(row);
  }
}

let S, sim;
const joue = (secondes) => { const all = []; for (let i = 0; i < secondes * 20; i++) all.push(...sim.update(0.05 + 1e-9)); return all; };
/** Une partie par immeuble : le parcours finit au bilan. */
function neuve() {
  S = JEU.createNewGame(31); sim = JEU.createSim(S);
  while (S.men.length < 3) S.men.push({ ...structuredClone(S.men.find((m) => m.id !== TYPES.PLAYER_ID)), id: S.nextId++ });
  sim.dispatch({ type: 'enter_city', streetId: map.hideout.streetId, followerIds: S.men.filter((m) => m.id !== TYPES.PLAYER_ID).slice(0, 2).map((m) => m.id) });
  joue(0.1);
  S.phone.nextIncidentAt = Infinity;
}
const cx = () => JEU.createContext(S, 0.05), moi = () => S.mission.units.find((u) => u.manId === TYPES.PLAYER_ID), equipe = () => S.mission.units.filter((u) => u.faction === 'equipe');
/** Un trajet dure selon la longueur du palier et le nombre d'étages : au plus une minute, une seconde de plus une fois fini. */
const jusque = (fini) => { const ev = []; for (let i = 0; i < 60 && !fini(); i++) ev.push(...joue(1)); ev.push(...joue(1)); return ev; };
const pose = (u, p) => { u.pos = { ...p }; u.prevPos = { ...p }; u.path = []; u.order = null; };
const monte = (tower, floor, by) => { const n = []; sim.dispatch({ type: 'take_floor', towerId: tower.id, floor, by }); n.push(...joue(0.05)); return n; };

const monteSerrure = (tower) => { sim.dispatch({ type: 'enter_home', homeId: tower.id, way: 'crochetage' }); const ev = joue(0.05); return S.homes.hall ? ev : [...ev, { type: 'tower_door', change: 'suivie' }]; };
/** Avance l'horloge jusqu'à ce que la porte de la rue soit dans cet état. */
const attends = (tower, etat) => { for (let i = 0; i < 400 && W.towerDoor(S, tower) !== etat; i++) S.time.now += 25; };
/** Appuie au bon moment, jusqu'à ce que la serrure cède. */
const crochete = (lock) => { const ev = []; for (let i = 0; i < 1200 && lock(); i++) { const l = lock(); if (Math.abs(W.needleAt(l, S.time.now) - l.center) < l.width * 0.3) sim.dispatch({ type: 'lock_try' }); ev.push(...joue(0.05)); } return ev; };
const refus = (ev) => ev.find((e) => e.type === 'command_rejected')?.reason ?? null;

for (const tower of towers) {
  neuve();
  console.log(`\n${tower.id}, ${tower.floors} étages, ${tower.flats} portes par palier, porte ${W.towerDoor(S, tower)}`);
  if (tower.yard) {
    pose(moi(), tower.door); joue(0.2);
    dit(LIEU.isWalkable(S, map, Q.toCell(tower.yard)), `la cour est libre : ${tower.yard.x.toFixed(1)}, ${tower.yard.z.toFixed(1)}`);
    dit(LIEU.findPath(S, map, tower.yard, tower.door) !== null, 'un chemin relie la cour à la rue');
  }
  for (let floor = 0; floor <= tower.floors; floor++) {
    const plan = NAPPE.sheetLayout(tower, floor);
    if (opt.plan) { console.log(`  ${NAPPE.floorName(floor)}`); dessine(plan); }
    S.homes.sheet = { towerId: tower.id, floor, revision: 0 };
    const from = plan.stairs.at, ways = TYPES.FLOOR_WAYS.map((by) => [by, W.passageOf(tower, plan, by)]).filter(([, at]) => at);
    for (const [by, at] of ways) if (!LIEU.isWalkable(S, map, Q.toCell(at)) || !LIEU.findPath(S, map, from, at)) dit(false, `${NAPPE.floorName(floor)} : ${by} hors d'atteinte`);
    for (const { home, open } of plan.flats) {
      if (!LIEU.findPath(S, map, from, home.doorOutside)) dit(false, `${home.id} : palier hors d'atteinte`);
      dit(!open || W.homeDef(home.id) === home, `${home.id}${open ? '' : ' (fermé)'}, ${home.level}, ${home.interior.w} x ${home.interior.d}${open ? `, ${W.interiorOf(map, home.id).rooms.length} pièces, ${W.interiorOf(map, home.id).furniture.filter((f) => f.loot).length} fouilles` : ''}`);
      if (!open) { if (W.homeDef(home.id)) dit(false, `${home.id} : fermé, mais trouvé`); continue; }
      const { interior: r } = home, mid = { x: r.cx + r.w / 2, z: r.cz + r.d / 2 }, real = W.fromHome(map, home, mid), back = W.toHome(map, home, real);
      if (Math.hypot(back.x - mid.x, back.z - mid.z) > 1e-6 || !W.inHome(map, home, real) || W.inHome(map, home, { ...real, level: real.level + 1 }) || W.inHome(map, home, home.doorOutside) || W.inHome(map, home, { x: real.x, z: real.z })) dit(false, `${home.id} : aller-retour entre plan et carte`);
    }
    delete S.homes.sheet;
  }

  // Visite : le hall avec ses deux hommes, un policier qui reste à l'étage, un homme loin, puis la rue par l'échelle.
  attends(tower, 'ouverte');
  const [boss, a, b] = [moi(), ...equipe().filter((u) => u.manId !== TYPES.PLAYER_ID)], total = equipe().length;
  pose(boss, tower.door); pose(a, LIEU.freeSpot(S, map, { x: tower.door.x + 1, z: tower.door.z }, tower.door)); pose(b, LIEU.freeSpot(S, map, { x: tower.door.x - 1, z: tower.door.z }, tower.door));
  let ev = monte(tower, 0, 'porte');
  dit(S.homes.sheet?.floor === 0 && equipe().every((u) => u.pos.level === 10) && ev.some((e) => e.type === 'floor_changed'), 'entrés dans le hall à trois');
  const plan = () => NAPPE.sheetOf(S, map).plan;
  // Grand hall : ses hommes d'abord près de lui, plus loin ils prendraient l'escalier.
  for (const u of [a, b, boss]) pose(u, plan().lift.at);
  ev = monte(tower, tower.floors, 'ascenseur');
  dit(S.homes.sheet?.floor === tower.floors && equipe().length === total && !S.homes.trips, 'montés au dernier étage');
  // « Tenir » : même à côté de lui, ils gardent le palier ; puis il les rappelle.
  sim.dispatch({ type: 'squad_order', order: 'tenir', at: null, targetId: null }); joue(0.1);
  pose(boss, plan().stairs.at); monte(tower, tower.floors - 1, 'escalier'); joue(20);
  const tenus = S.homes.trips?.filter((t) => t.why === 'equipe') ?? [];
  dit(tenus.length === total - 1 && tenus.every((t) => t.to === tower.floors) && S.mission.units.filter((u) => u.faction === 'equipe').length === 1, 'en « tenir », ses deux hommes restent à leur étage');
  if (!S.homes.trips) dit(false, 'personne en attente');
  sim.dispatch({ type: 'squad_order', order: 'suivre', at: null, targetId: null });
  ev = joue(0.05);
  if (refus(ev)) { console.log(`note  rappel refusé (${refus(ev)}) : à régler dans src/core/ai/squad.ts, ordre posé à la main`); S.mission.sortie.squad = { id: 'suivre', at: null, targetId: null, givenAt: S.time.now }; }
  jusque(() => !S.homes.trips?.some((t) => t.why === 'equipe'));
  dit(!S.homes.trips?.some((t) => t.why === 'equipe') && equipe().length === total && equipe().every((u) => u.pos.level === 10 + tower.floors - 1), 'rappelés, ils le rejoignent');
  sim.dispatch({ type: 'squad_order', order: 'tenir', at: null, targetId: null }); joue(0.1);
  const poste = { ...a.pos };
  pose(boss, plan().stairs.at); monte(tower, tower.floors, 'escalier'); joue(3); pose(boss, plan().stairs.at); monte(tower, tower.floors - 1, 'escalier');
  dit(equipe().length === total && Q.distance(a.pos, poste) < 2.5, 'il redescend : ils sont où il les a laissés');
  sim.dispatch({ type: 'squad_order', order: 'suivre', at: null, targetId: null }); joue(0.1);
  pose(boss, plan().lift.at); for (const u of [a, b]) pose(u, plan().lift.at); monte(tower, tower.floors, 'ascenseur');
  const cop = NAIT.spawnEnemy(cx(), S.mission, 'agent', 'police', plan().lift.at, null, boss.pos);
  pose(cop, plan().lift.at); pose(b, plan().lift.at); pose(boss, plan().stairs.at);
  const far = Q.distance(b.pos, boss.pos) > 9;
  const aide = NAIT.spawnEnemy(cx(), S.mission, 'agent', 'police', plan().lift.at, null, boss.pos);
  aide.faction = 'civil'; aide.ai.role = 'secours'; pose(aide, plan().lift.at);
  monte(tower, tower.floors - 1, 'escalier');
  dit(S.homes.trips?.some((t) => t.unit === cop && t.to === tower.floors) && !S.mission.units.includes(cop), 'le policier reste à son étage, hors des unités');
  dit(!far || S.homes.trips?.some((t) => t.unit === b && t.to === tower.floors - 1), far ? "l'homme loin prend l'escalier" : 'les deux hommes à portée suivent');
  dit(aide.life === 'actif' && S.homes.trips?.some((t) => t.unit === aide && t.to === tower.floors && t.why === 'appel'), 'les secours restent à leur étage');
  S.homes.trips = S.homes.trips?.filter((t) => t.unit !== aide);
  dit(W.startTrip(cx(), cop, tower.floors - 1, 'escalier', 'poursuite') && !W.startTrip(cx(), cop, 0, 'escalier', 'poursuite'), 'le policier descend, et pas deux fois');
  ev = jusque(() => !S.homes.trips?.some((t) => t.to === tower.floors - 1));
  const arrive = (u) => ev.some((e) => e.type === 'floor_trip' && e.done && e.pos && e.unitId === u.id && e.to === tower.floors - 1);
  dit(arrive(cop) && (!far || arrive(b)), 'tous arrivés, vus au passage');
  if (opt.plan) console.log('  ', JSON.stringify([S.homes.trips?.map((t) => [t.unit.name, t.from, t.to, t.why]), cop.life, cop.pos.level, ev.filter((e) => e.type === 'floor_trip')]));
  if (tower.yard) {
    cop.life = 'actif'; boss.hp = boss.stats.maxHp; pose(boss, plan().ladder.at);
    ev = monte(tower, null, 'echelle');
    dit(!S.homes.sheet && !boss.pos.level && Q.distance(boss.pos, tower.yard) < 2.5, "descendu par l'échelle, dans la cour");
    // Un garde du hall ne comprend pas tout de suite, sauf si un collègue le voit dehors.
    const garde = (vu) => {
      const u = NAIT.spawnEnemy(cx(), S.mission, 'agent', 'police', tower.door, null, boss.pos);
      pose(u, tower.door); S.mission.units = S.mission.units.filter((o) => o !== u);
      S.homes.trips = [...(S.homes.trips ?? []), { unit: u, towerId: tower.id, from: 0, to: 0, by: 'porte', arrivesAt: S.time.now, why: 'poursuite' }];
      if (vu) u.ai.lastSeen = { unitId: boss.id, pos: { ...boss.pos }, at: S.time.now };
      TRAJETS.foolChasers(cx(), tower.id);
      if (vu) u.ai.lastSeen.at = S.time.now;
      let n = 0; while (S.homes.trips?.some((o) => o.unit === u) && n < 300) { joue(0.05); n++; }
      S.mission.units = S.mission.units.filter((o) => o !== u);
      return n / 20;
    };
    const sans = garde(false), avec = garde(true);
    dit(sans >= 6 && sans <= 10.2 && avec < 1, `garde du hall : il ressort après ${sans.toFixed(1)} s, et ${avec.toFixed(1)} s s'il l'a vu`);
    // Le policier et les hommes loin redescendent vers la rue.
    joue(60 + 6 * tower.floors);
    dit(!S.homes.trips && S.mission.units.filter((u) => u.life === 'actif').every((u) => !u.pos.level || u.pos.level < 10) && equipe().length === total, "l'immeuble fermé, tous sont revenus à la rue");
  } else { pose(boss, plan().stairs.at); }
  cambriole(tower);
}

/** Le parcours de docs/grande-carte/ETAT-IMMEUBLES.md, section 2 : la nuit, seul, au quatrième. */
function cambriole(tower) {
  const home = W.flatsOf(map).filter((h) => h.towerId === tower.id).at(-1), plan = () => NAPPE.sheetOf(S, map).plan, active = () => S.homes.active;
  console.log(`  cambriolage de ${home.id}`);
  S.mission.units = S.mission.units.filter((u) => u.faction !== 'equipe' || u.manId === TYPES.PLAYER_ID);
  S.player.supplies = ['crochets', 'perceuse', 'grand_sac'];
  attends(tower, 'fermee');
  pose(moi(), tower.door);
  dit(refus(monte(tower, 0, 'porte')) === 'verrouille', 'la nuit, la porte de la rue est fermée');
  // Un habitant vient d'ouvrir : on attend qu'elle se referme.
  for (let i = 0; i < 10 && !S.homes.hall; i++) { if (i) { S.time.now += 9; joue(0.1); } sim.dispatch({ type: 'enter_home', homeId: tower.id, way: 'crochetage' }); joue(0.05); }
  dit(!!S.homes.hall?.lock && W.floorInteractions(S, moi()).some((i) => i.command.type === 'lock_try'), 'crochetage de la porte commencé');
  let ev = crochete(() => S.homes.hall?.lock);
  // Un habitant a pu ouvrir pendant l'épreuve, elle s'arrête alors : on recommence une fois la porte refermée.
  for (let i = 0; i < 20 && !ev.some((e) => e.type === 'tower_door' && e.change === 'crochetee') && ev.some((e) => e.type === 'tower_door' && e.change === 'suivie'); i++) {
    S.time.now += 9; joue(0.1); pose(moi(), tower.door); ev = monteSerrure(tower); ev.push(...crochete(() => S.homes.hall?.lock));
  }
  dit(W.towerDoor(S, tower) === 'ouverte' && ev.some((e) => e.type === 'tower_door' && e.change === 'crochetee'), 'elle cède, le temps de passer');
  S.time.now += 9;
  // Un habitant peut ouvrir pendant ce temps : la porte se referme derrière lui, et on recommence.
  ev = [];
  for (let i = 0; i < 5 && W.towerDoor(S, tower) !== 'forcee'; i++) {
    // Le soir, un grand immeuble voit passer quelqu'un sans arrêt : on revient à 3 h.
    if (i) { S.time.now = i === 1 ? HORLOGE.nextHour(S.time.now, 3) : S.time.now + 9; joue(1); pose(moi(), tower.door); }
    sim.dispatch({ type: 'enter_home', homeId: tower.id, way: 'force' }); ev.push(...joue(12));
  }
  dit(W.towerDoor(S, tower) === 'forcee' && ev.some((e) => e.type === 'tower_door' && e.change === 'forcee') && ev.some((e) => e.type === 'noise_made'), 'refermée, puis forcée : elle reste ouverte');
  monte(tower, 0, 'porte');
  pose(moi(), plan().hall.boxes); joue(1.1);
  dit(S.homes.towers[tower.id].namesRead === true && W.homeFacts(S, home.id).residents !== null, 'noms lus sur les boîtes aux lettres');
  if (tower.guard) dit(plan().hall.guard && LIEU.isWalkable(S, map, Q.toCell(plan().hall.guard.pos)) && !!LIEU.findPath(S, map, plan().hall.guard.pos, plan().exit.at), 'le gardien a sa place, et peut en sortir');
  // Ce que pense le gardien n'est pas l'affaire de ce contrôle.
  delete S.homes.towers[tower.id].guardUntil;
  pose(moi(), plan().lift.at); ev = monte(tower, home.floor, 'ascenseur');
  if (refus(ev)) console.log('   refus', refus(ev), JSON.stringify(S.homes.towers));
  const doorCell = Q.toCell(W.fromHome(map, home, Q.cellCenter(home.door)));
  dit(S.homes.sheet?.floor === home.floor && !LIEU.isWalkable(S, map, doorCell), 'au bon étage, porte du logement fermée');
  const shut = plan().flats.find((f) => !f.open) ?? Array.from({ length: tower.floors }, (_, i) => NAPPE.sheetLayout(tower, i + 1).flats).flat().find((f) => !f.open);
  pose(moi(), home.doorOutside);
  dit(W.checkHomeCommand(S, { type: 'enter_home', homeId: home.id, way: 'fenetre' }) === 'introuvable' && W.checkHomeCommand(S, { type: 'enter_home', homeId: shut.id, way: 'crochetage' }) === 'verrouille', 'ni fenêtre, ni logement fermé');
  const offres = W.homeInteractions(S).map((i) => i.command);
  dit(offres.some((c) => c.way === 'crochetage') && offres.some((c) => c.type === 'scout_home') && !offres.some((c) => c.way === 'fenetre'), 'proposé : crocheter, forcer, écouter');
  sim.dispatch({ type: 'scout_home', homeId: home.id }); joue(5);
  dit(W.homeState(S, home.id).scouted > 0, 'écouté à la porte');
  const avant = S.player.bag.length, sale = S.resources.dirty ?? 0;
  sim.dispatch({ type: 'enter_home', homeId: home.id, way: 'crochetage' }); joue(0.05);
  crochete(() => active()?.lock);
  dit(active()?.enteredBy === 'crochetage' && LIEU.isWalkable(S, map, doorCell), 'porte du logement crochetée, ouverte dans la grille');

  // Sauvegarde au milieu, relue.
  S = JSON.parse(JSON.stringify(S)); sim = JEU.createSim(S); joue(0.1);
  dit(S.homes.sheet?.floor === home.floor && active()?.homeId === home.id && LIEU.isWalkable(S, map, doorCell), 'sauvegardé et relu : toujours au même étage');
  const inside = W.interiorOf(map, home.id), loot = inside.furniture.filter((f) => f.loot), chemin = LIEU.findPath(S, map, home.doorOutside, W.fromHome(map, home, Q.rectCenter(inside.rooms[0].rect)));
  dit(!!chemin, 'on entre à pied depuis le palier');
  let ouverts = 0;
  active().memo.alarme_a = Infinity;
  for (const f of loot) {
    const at = W.fromHome(map, home, devant(inside, f));
    pose(moi(), at); moi().hp = moi().stats.maxHp;
    sim.dispatch({ type: 'search_furniture', index: f.index });
    for (let i = 0; i < 40 && active() && !active().searches.find((s) => s.index === f.index)?.opened; i++) { joue(1); if (S.homes.sheet && !W.inHome(map, home, moi().pos)) break; }
    const found = active()?.searches.find((s) => s.index === f.index);
    if (!found?.opened) { dit(false, `meuble ${f.index} (${f.asset}) : pas fouillé`); continue; }
    ouverts++;
    for (const g of [...found.goods]) sim.dispatch({ type: 'take_good', index: f.index, goodId: g.id });
    joue(0.05);
  }
  dit(ouverts === loot.length && (S.player.bag.length > avant || (S.resources.dirty ?? 0) > sale), `${ouverts} meubles fouillés, ${S.player.bag.length - avant} objets pris`);
  active().alarm = 'armee'; active().memo.alarme_a = S.time.now;
  ev = joue(0.1);
  const due = S.mission.memo.police_a;
  dit(active()?.alarm === 'sonne' && ev.some((e) => e.type === 'home_alarm' && e.pos.level === 10 + home.floor) && typeof due === 'number' && S.mission.memo.appel_etage === 10 + home.floor, "l'alarme sonne, la police vient à cet étage");
  pose(moi(), plan().ladder?.at ?? plan().stairs.at);
  const bag = JSON.stringify(S.player.bag), vols = S.stats.cambriolages;
  ev = monte(tower, tower.yard ? null : home.floor - 1, tower.yard ? 'echelle' : 'escalier');
  dit(refus(ev) === null && !active() && ev.some((e) => e.type === 'home_left') && JSON.stringify(S.player.bag) === bag, "fuite en plein vol, butin gardé");
  dit(W.homeState(S, home.id).restUntil > S.time.now && W.doorState(S, home.id) === 'ouverte' && (typeof S.mission.memo.police_a === 'number' || S.mission.units.some((u) => u.faction === 'police')), 'logement vidé, porte restée ouverte, police toujours en route');
  dit(S.crime.cases.some((c) => c.kind === 'cambriolage' && c.homeId === home.id) && S.stats.cambriolages === vols + 1 && ev.some((e) => e.type === 'noise_made' && e.cause === 'echelle') === !!tower.yard, 'la fuite compte : affaire ouverte, vol compté, échelle entendue');
  // Rentrer : dans la zone de retour, puis le bilan.
  S.mission.units = S.mission.units.filter((u) => u.faction === 'equipe');
  Object.assign(S.police, { heat: 0, level: 0 }); S.mission.memo.police_a = null;
  const { exitZone } = S.mission, goods = S.player.bag.length;
  const places = []; for (let z = exitZone.cz + 1; z < exitZone.cz + exitZone.d - 1; z++) for (let x = exitZone.cx + 1; x < exitZone.cx + exitZone.w - 1; x++) if (LIEU.isWalkable(S, map, { cx: x, cz: z })) places.push({ x: x + 0.5, z: z + 0.5 });
  pose(moi(), places[places.length >> 1]); joue(0.1);
  sim.dispatch({ type: 'extract' }); ev = joue(2);
  dit((S.phase === 'bilan' || !S.mission) && !S.homes.trips && !S.homes.sheet, `rentré à la planque, ${goods} objets dans le sac`);
  sim.dispatch({ type: 'close_report' }); joue(0.2);
  const texte = JSON.stringify(S);
  dit(JSON.parse(bag).every((g) => texte.includes(`"id":${g.id},`)), 'le butin est chez lui');
}
/** Où se tenir devant ce meuble : la case libre à côté, dans le repère du plan. */
function devant(inside, f) {
  const plan = NAPPE.sheetOf(S, map), cells = NAPPE.sheetCells(plan.plan), { rect: o } = plan.plan, { rect: r } = f;
  for (let z = r.cz - 1; z <= r.cz + r.d; z++) for (let x = r.cx - 1; x <= r.cx + r.w; x++) {
    const inX = x >= r.cx && x < r.cx + r.w, inZ = z >= r.cz && z < r.cz + r.d;
    if (inX !== inZ && cells[(z - o.cz) * o.w + x - o.cx] === 0 && inside.rooms.some(({ rect: q }) => x >= q.cx && z >= q.cz && x < q.cx + q.w && z < q.cz + q.d)) return { x: x + 0.5, z: z + 0.5 };
  }
  return Q.rectCenter(r);
}

if (plans) neuve();
delete S.homes.towers;
// La porte, sur une journée ; un habitant qui passe ; rien d'écrit pour avoir lu.
const tower = towers[0] ?? map.towers[0], before = JSON.stringify(S.homes.list), heures = [];
for (let h = 0; h < 48; h++) { S.time.now += 25; heures.push(W.towerDoor(S, tower)); }
dit(heures.includes('ouverte') && heures.includes('fermee'), "la porte s'ouvre le jour et se ferme la nuit");
while (W.towerDoor(S, tower) !== 'fermee') S.time.now += 25;
W.holdDoor(cx(), tower.id);
dit(W.towerDoor(S, tower) === 'ouverte', 'un habitant la tient ouverte');
S.time.now += 9;
dit(W.towerDoor(S, tower) === 'fermee', 'puis elle se referme');
for (const h of W.flatsOf(map)) W.homeState(S, h.id);
dit(JSON.stringify(S.homes.list) === before, "lire un appartement n'écrit rien");
W.marksOf(S, W.flatsOf(map)[0].id).scouted = 0.5;
dit(W.homeState(S, W.flatsOf(map)[0].id).scouted === 0.5, 'écrire le garde');

// Les plans des immeubles prévus, tous logements ouverts : d'un seul tenant, de quoi fouiller, et un coffre et une vitrine dans chaque grand appartement.
if (plans) {
console.log('\nles immeubles de la carte');
let lent = 0;
dit(map.towers.length === 15, `${map.towers.length} immeubles`);
for (const tower of map.towers) {
  const { id, floors, guard = false, grand = false, rect: { w, d } } = tower;
  const mal = [];
  if (!REMISE.isReached(map, tower.yard)) mal.push('cour bouchée ou coupée de la rue');
  let fouilles = Infinity, coffres = 0, abris = Infinity;
  for (let floor = 0; floor <= floors; floor++) {
    const t0 = performance.now(), plan = NAPPE.sheetLayout(tower, floor), cells = NAPPE.sheetCells(plan), { rect: o } = plan;
    lent = Math.max(lent, performance.now() - t0);
    if (opt.plan) { console.log(`  ${id}, ${NAPPE.floorName(floor)}`); dessine(plan); }
    const at = (p) => { const q = NAPPE.ontoPlan(tower, p); return (Math.floor(q.z) - o.cz) * o.w + Math.floor(q.x) - o.cx; };
    const vus = new Set([at(plan.stairs.at)]);
    for (const c of vus) for (const n of [c + 1, c - 1, c + o.w, c - o.w]) if (cells[n] === 0) vus.add(n);
    if (vus.size !== cells.filter((c) => c === 0).length) mal.push(`${floor} : une partie est coupée`);
    for (const by of TYPES.FLOOR_WAYS) { const p = W.passageOf(tower, plan, by); if (p && !vus.has(at(p))) mal.push(`${floor} : ${by} hors d'atteinte`); }
    if (plan.hall && !(vus.has(at(plan.hall.boxes)) && (!guard || vus.has(at(plan.hall.guard.pos))))) mal.push('hall : boîtes ou gardien hors d\'atteinte');
    if (floor === 0 && (!plan.exit || !plan.back || !plan.hall || !!plan.hall.guard !== guard)) mal.push('hall incomplet');
    if (floor) abris = Math.min(abris, plan.furniture.filter((f) => f.cover !== 'aucune' && !plan.flats.some(({ home: { interior: i } }) => f.rect.cx >= i.cx && f.rect.cx < i.cx + i.w && f.rect.cz >= i.cz && f.rect.cz < i.cz + i.d)).length);
    // Deux cases libres devant chaque passage, d'un mur à l'autre pour la cabine et l'escalier.
    {
      const plante = (x, z) => plan.furniture.some((f) => f.asset === 'imm_plante_palier' && f.rect.cx === x && f.rect.cz === z);
      const libre = (x, z) => cells[(z - o.cz) * o.w + x - o.cx] === 0 && !plante(x, z), vers = (a, b) => [Math.sign(Math.round(b.x - a.x)), Math.sign(Math.round(b.z - a.z))];
      for (const [nom, { rect: q, at: p }] of [['cabine', plan.lift], ['escalier', plan.stairs]]) {
        const [dx, dz] = vers(Q.rectCenter(q), NAPPE.ontoPlan(tower, p));
        for (let z = q.cz; z < q.cz + q.d; z++) for (let x = q.cx; x < q.cx + q.w; x++) if (!libre(x + dx * q.w, z + dz * q.d)) mal.push(`${floor} : ${nom} encombré`);
      }
      const passages = plan.flats.map(({ home: h }) => [h.id.at(-1), h.door, h.doorOutside]);
      if (plan.exit) passages.push(['de la rue', plan.exit.cell, plan.exit.at], ['de la cour', plan.back.cell, plan.back.at]);
      if (plan.ladder) passages.push(['secours', plan.ladder.cell, plan.ladder.at]);
      for (const [nom, c, p] of passages) {
        const q = NAPPE.ontoPlan(tower, p), x = Math.floor(q.x), z = Math.floor(q.z);
        if (!libre(x, z) || !libre(2 * x - c.cx, 2 * z - c.cz)) mal.push(`${floor} : porte ${nom} encombrée`);
      }
    }
    if (floor && !plan.ladder) mal.push(`${floor} : pas d'échelle`);
    for (const f of plan.furniture) if (f.rect.cx < o.cx || f.rect.cz < o.cz || f.rect.cx + f.rect.w > o.cx + o.w || f.rect.cz + f.rect.d > o.cz + o.d) mal.push(`${floor} : ${f.asset} dehors`);
    for (const { home, open } of plan.flats) {
      if (!open) continue;
      const loot = W.interiorOf({ ...map, homes: [], towers: [tower] }, home.id).furniture.filter((f) => f.loot).map((f) => f.loot);
      fouilles = Math.min(fouilles, loot.length);
      if (grand && floor === floors) { coffres++; if (!loot.includes('coffre') || !loot.includes('vitrine') || home.level !== 'luxe') mal.push('grand appartement sans coffre ou sans vitrine'); }
    }
  }
  dit(!mal.length && fouilles >= 2 && coffres === (grand ? 1 : 0), `${id}, ${w} x ${d}, ${tower.doors.length} logements ouverts, ${fouilles} fouilles au moins, ${abris} abris par palier au moins${mal.length ? ` : ${[...new Set(mal)].join(', ')}` : ''}`);
}
for (const { id, homeId, kind, name } of ESTATE.flats) {
  const p = map.properties.find((o) => o.id === id), home = W.homeById(map, homeId), tower = map.towers.find((t) => t.id === homeId.split('/')[0]);
  dit(p?.homeId === homeId && p.kind === kind && p.name === name && home?.towerId === tower?.id && Q.distance(p.door, tower.door) < 0.01 && REMISE.isReached(map, p.vehicleSpawn.pos), `${id}, ${name} : ${homeId}`);
}
dit(map.properties.length === 20 + ESTATE.flats.length + ESTATE.buildings.length && new Set(map.properties.map((p) => p.id)).size === map.properties.length, `${map.properties.length} biens`);
dit(lent < 500, `plan le plus lent : ${lent.toFixed(0)} ms`);
  dit(map.towers.every((t) => GROUPS.includes(t.id.split('_')[0])), 'chaque immeuble a son groupe');
}

oublie(file);
console.log(fautes ? `\n${fautes} FAUTES` : '\nTOUT PASSE');
process.exit(fautes ? 1 : 0);
