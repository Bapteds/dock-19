// node etages.mjs <projet> [graines] : tirs, grenades, fumée, voitures et bagarre dans l'immeuble, à graine fixe, sans écran.
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
const projet = resolve(process.argv[2]), N = +(process.argv[3] ?? 20);
const { ROOT, charge, oublie } = await import(pathToFileURL(`${projet}/tools/check-ville.mjs`).href);
const src = (p) => JSON.stringify(`${ROOT}src/core/${p}`);
const { ville: V, file } = await charge({ plus: `export * as JEU from ${src('sim.ts')}; export * as TYPES from ${src('types.ts')}; export * as Q from ${src('query.ts')}; export * as LIEU from ${src('world/geometry.ts')};
 export * as NAIT from ${src('world/spawn.ts')}; export * as NAPPE from ${src('world/sheet.ts')}; export * as ATT from ${src('combat/attack.ts')}; export * as HIT from ${src('combat/hit.ts')}; export * as C from ${src('combat/index.ts')};
 export * as LOIN from ${src('combat/remote/forecast.ts')}; export * as DEG from ${src('traffic/damage.ts')}; export * as BORD from ${src('traffic/boarding.ts')}; export * as APPEL from ${src('traffic/calls.ts')}; export * as FOULE from ${src('crowd/index.ts')}; export * as SAC from ${src('economy/index.ts')};` });
const { JEU, TYPES, Q, LIEU, NAIT, NAPPE, ATT, HIT, C, LOIN, DEG, BORD, FOULE, MONDE: W } = V, map = W.getMap();
let fautes = 0; const dit = (ok, t) => { if (!ok) fautes++; console.log(`${ok ? 'ok   ' : 'ECHEC'} ${t}`); };
const tower = map.towers.find((t) => t.id === 'corniche_bloc_immeuble_1');
const pose = (u, p) => { u.pos = { ...p }; u.prevPos = { ...p }; u.path = []; u.order = null; };
function monde(graine, etage) {
  const S = JEU.createNewGame(graine), sim = JEU.createSim(S);
  while (S.men.length < 3) S.men.push({ ...structuredClone(S.men.find((m) => m.id !== TYPES.PLAYER_ID)), id: S.nextId++ });
  sim.dispatch({ type: 'enter_city', streetId: map.hideout.streetId, followerIds: S.men.filter((m) => m.id !== TYPES.PLAYER_ID).slice(0, 2).map((m) => m.id) });
  const joue = (s) => { const all = []; for (let i = 0; i < s * 20; i++) all.push(...sim.update(0.05 + 1e-9)); return all; };
  joue(0.1); S.phone.nextIncidentAt = Infinity;
  const cx = () => JEU.createContext(S, 0.05), moi = () => S.mission.units.find((u) => u.manId === TYPES.PLAYER_ID), eq = () => S.mission.units.filter((u) => u.faction === 'equipe');
  pose(moi(), tower.door); joue(0.3);
  for (const u of eq()) if (u !== moi()) pose(u, LIEU.freeSpot(S, map, tower.door, tower.door));
  const prend = (floor, by) => { sim.dispatch({ type: 'take_floor', towerId: tower.id, floor, by }); joue(0.05); };
  W.holdDoor(cx(), tower.id); prend(0, 'porte'); pose(moi(), NAPPE.sheetOf(S, map).plan.lift.at); if (etage) prend(etage, 'ascenseur');
  if (S.homes.sheet?.floor !== etage || eq().some((u) => u.pos.level !== 10 + etage)) throw new Error('pas montés');
  const plan = () => NAPPE.sheetOf(S, map).plan;
  const naît = (qui, p) => { const u = NAIT.spawnEnemy(cx(), S.mission, qui, qui === 'agent' ? 'police' : 'garde', plan().lift.at, null, p); pose(u, p); return u; };
  return { S, sim, joue, moi, eq, prend, cx, plan, naît };
}
const mi = (a, b, k) => ({ x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, level: a.level });
// Balles perdues étalées de part et d'autre de la cible : elles passent bien sur elle.
const vers = (t, i) => ({ x: t.pos.x + ((i * 37) % 41) / 10 - 2, z: t.pos.z + ((i * 53) % 43) / 10 - 2 });
const QUI = process.argv[4] ?? 'soldat';
const gang = 'homme_de_main' in V.JEU ? 'homme_de_main' : TYPES.ENEMY_IDS.find((e) => !['agent', 'passant'].includes(e));

// 1. Tirs d'un étage à l'autre.
{
  const w = monde(7, 3), { S, plan, moi, eq, cx, naît } = w, a = plan().lift.at, b = plan().stairs.at;
  const tireur = naît(gang, mi(a, b, 0.1)), out = {};
  tireur.weapon = { id: 'pistolet', ammo: 9999, magSize: 9999, reserve: 9999 };
  const cible = moi(), autres = eq().filter((u) => u !== cible);
  for (const [nom, level] of [['un étage plus bas', 12], ['un étage plus haut', 14], ['dans la rue', undefined]]) {
    for (const u of eq()) { pose(u, { ...mi(a, b, 0.6), level }); if (level === undefined) delete u.pos.level; u.crouched = false; }
    const h = C.estimateHit(S, map, tireur, cible); let touche = 0, coups = 0, peur = 0;
    const avant = eq().map((u) => u.stress);
    for (let i = 0; i < 2000; i++) { const c = cx(); c.events = []; const em = []; c.emit = (e) => em.push(e); tireur.cooldown = 0;
      ATT.shoot(c, S.mission, tireur, null, vers(cible, i), false, { ...HIT.newDetail(), distance: 6 });
      coups += em.filter((e) => e.type === 'shot').length; touche += em.filter((e) => ['unit_hit', 'vehicle_hit', 'unit_down', 'crowd_hit'].includes(e.type)).length; }
    peur = eq().some((u, i) => u.stress > avant[i]);
    dit(coups === 2000 && !touche && !peur && h.chance === 0 && !h.lineOfSight, `cible ${nom} : ${coups} coups, ${touche} touches, stress ${peur ? 'monté' : 'inchangé'}, chance ${h.chance}`);
  }
  // Témoin : au même étage, on touche.
  for (const u of eq()) pose(u, mi(a, b, 0.6)); let t = 0;
  for (let i = 0; i < 200; i++) { const c = cx(); const em = []; c.emit = (e) => em.push(e); for (const u of eq()) { u.hp = u.stats.maxHp; u.life = 'actif'; } ATT.shoot(c, S.mission, tireur, null, vers(cible, i), false, { ...HIT.newDetail(), distance: 6 }); t += em.filter((e) => e.type === 'unit_hit').length; }
  dit(t > 0, `témoin au même étage : ${t} touches sur 200`);
  // De la rue vers l'étage, une voiture et des passants sur le trajet, sous le tireur d'en haut.
  const d = tower.door, auto = BORD.makeVehicle(cx(), 'voiture_a', { x: tower.center.x, z: tower.center.z }, 0, 'ambiant', 'gare'); S.traffic.vehicles.push(auto);
  const hp = auto.hp; for (const u of eq()) pose(u, mi(a, b, 0.9)); let em = [];
  pose(tireur, mi(a, b, 0.02));
  for (let i = 0; i < 500; i++) { const c = cx(); c.emit = (e) => em.push(e); for (const u of eq()) { u.hp = u.stats.maxHp; u.life = 'actif'; } ATT.shoot(c, S.mission, tireur, null, vers(cible, i), false, { ...HIT.newDetail(), distance: 9 }); }
  dit(auto.hp === hp && !em.some((e) => e.type === 'vehicle_hit'), 'une voiture sous le plancher ne reçoit aucune balle');
}

// 2. Grenade au 2e : rien au 1er ni dans la rue.
for (const kind of ['molotov', 'fumigene']) {
  const w = monde(11, 2), { S, sim, plan, moi, eq, cx, naît, joue } = w, a = plan().lift.at, b = plan().stairs.at, but = mi(a, b, 0.8), ici = naît(gang, but), [x1, x2] = eq().filter((u) => u !== moi());
  const bas = naît(gang, { ...but, level: 11 }), rue = naît(gang, but); rue.pos = { x: but.x, z: but.z };
  for (const u of [ici, bas, rue]) { u.ai = null; u.stats.behaviors = []; u.weapon = { id: 'poings', ammo: 0, magSize: 0, reserve: 0 }; }
  const auto = BORD.makeVehicle(cx(), 'voiture_a', { x: but.x, z: but.z }, 0, 'ambiant', 'gare'); S.traffic.vehicles.push(auto);
  const vies = [bas, rue].map((u) => u.hp), v = auto.hp;
  for (const u of [x1, x2]) { pose(u, a); u.fireMode = 'retenu'; }
  pose(moi(), mi(a, b, 0.05)); x1.accessory = kind; x1.accessoryUses = 1;
  const r = C.giveOrder(cx(), x1.id, { type: 'lancer', at: { x: but.x, z: but.z } });
  const ev = []; let ici0 = ici.hp, caché = false, vueRue = true; const p1 = { x: but.x - 4, z: but.z }, p2 = { x: but.x + 4, z: but.z };
  const vu0 = LIEU.lineOfSight(S, map, mi(a, b, 0.3), mi(a, b, 0.95));
  // Une ligne de vue dans la rue, aux mêmes x et z que le nuage : on déplace le nuage au-dessus d'elle.
  for (let i = 0; i < 20 * 8; i++) { ev.push(...sim.update(0.05 + 1e-9)); for (const u of [moi(), x1, x2]) { u.hp = u.stats.maxHp; }
    if (S.mission.smokes.length) { caché ||= !LIEU.lineOfSight(S, map, mi(a, b, 0.3), mi(a, b, 0.95));
      const s = S.mission.smokes[0], q = { ...s.pos }, o = tower.door; const A = { x: o.x - 5, z: o.z + 4 }, D = { x: o.x + 5, z: o.z + 4 }, mem = S.mission.smokes; S.mission.smokes = []; const nu = LIEU.lineOfSight(S, map, A, D); S.mission.smokes = mem; s.pos = { x: o.x, z: o.z + 4, level: q.level }; if (nu && !LIEU.lineOfSight(S, map, A, D)) vueRue = false; s.pos = q; } }
  const depart = ev.find((e) => e.type === (kind === 'molotov' ? 'fire_started' : 'smoke_started'));
  dit(r === null && depart?.pos.level === 12, `${kind} lancé au 2e : tombe au 2e (${r ?? 'accepté'}, niveau ${depart?.pos.level})`);
  if (kind === 'molotov') {
    dit(ici.hp < ici0, `au 2e : ${ici0} -> ${ici.hp.toFixed(0)} points de vie`);
    dit(bas.hp === vies[0] && rue.hp === vies[1] && auto.hp === v, `au 1er ${bas.hp}/${vies[0]}, dans la rue ${rue.hp}/${vies[1]}, voiture ${auto.hp}/${v}`);
  } else { dit(vu0 && caché, 'au 2e, la fumée cache'); dit(vueRue, 'la rue voit à travers la fumée du 2e'); }
}

// 3. Voitures : écraser, exploser, pousser, monter à bord.
{
  const w = monde(13, 1), { S, plan, moi, eq, cx, naît } = w, a = plan().lift.at;
  const [haut] = eq().filter((u) => u !== moi()), bas = naît(gang, a); pose(haut, { x: a.x, z: a.z, level: 11 }); pose(bas, { x: a.x, z: a.z }); bas.life = 'actif';
  const v = BORD.makeVehicle(cx(), 'voiture_a', { x: a.x, z: a.z - 1 }, 0, 'ambiant', 'circule'); v.speed = 14; S.traffic.vehicles.push(v);
  const c = cx(), em = []; c.emit = (e) => em.push(e); const p0 = { ...haut.pos };
  DEG.runOver(c, v); DEG.nudge(c, v); BORD.freeUnder(c, v);
  dit(em.some((e) => e.type === 'unit_run_over' && e.unitId === bas.id) && !em.some((e) => e.type === 'unit_run_over' && e.unitId === haut.id) && Q.distance(p0, haut.pos) === 0 && haut.hp === haut.stats.maxHp, "voiture dans la rue : renverse celui d'en bas, pas celui de l'étage");
  DEG.explode(c, v); dit(haut.hp === haut.stats.maxHp && haut.pos.level === 11, "son explosion non plus");
  const g = BORD.makeVehicle(cx(), 'voiture_a', { x: a.x + 1, z: a.z }, 0, 'equipe', 'gare'); S.traffic.vehicles.push(g);
  dit(BORD.checkBoard(cx(), haut, g.id) === 'hors_de_portee', "on ne monte pas en voiture depuis l'étage");
}

// 4. Appartements et missions à distance ; homme dans l'escalier.
{
  const { S, moi, eq, cx, plan, joue, naît } = monde(17, 3); S.unlocks.push('missions_equipe'); const flats = W.flatsOf(map); let plante = 0, dit1 = true;
  for (const kind of TYPES.REMOTE_KINDS) { let t = []; try { t = LOIN.teamTargets(S, kind); } catch { plante++; } if (t.some((x) => x.target.type === 'maison' && x.target.homeId.split('/').length === 3)) dit1 = false; }
  for (const h of flats) for (const kind of ['cambrioler', 'surveiller']) { try { const p = { kind, target: { type: 'maison', homeId: h.id }, manIds: [S.men[0].id], stance: 'prudent' }; if (LOIN.checkPlan(S, p) !== 'introuvable') dit1 = false; LOIN.forecastOf(S, p); } catch { plante++; } }
  dit(dit1 && !plante, `missions à distance : appartements ni proposés ni acceptés, ${plante} plantage`);
  const [a] = eq().filter((u) => u !== moi()); W.startTrip(cx(), a, 1, 'escalier', 'equipe');
  dit(LOIN.checkPlan(S, { kind: 'surveiller', target: { type: 'rue', streetId: map.hideout.streetId }, manIds: [a.manId], stance: 'prudent' }) !== null, "un homme dans l'escalier ne part pas en mission à distance");
  // Il blesse quelqu'un puis s'en va : la victime est toujours à son camp.
  const v = naît(gang, plan().stairs.at), c = cx(), em = []; c.emit = (e) => em.push(e); C.hurt(c, v, 500, a.id, 'torse');
  dit(em.find((e) => e.type === 'unit_down')?.killerFaction === 'equipe', "victime d'un homme parti dans l'escalier : attribuée à l'équipe");
  const cop = naît('agent', plan().lift.at), car = BORD.makeVehicle(cx(), 'voiture_police', { x: tower.door.x, z: tower.door.z + 6 }, 0, 'secours', 'gare'); Object.assign(car.memo, { equipage: String(cop.id), appel: 'sur_place', versX: 0, versZ: 0 }); S.traffic.vehicles.push(car);
  W.startTrip(cx(), cop, 2, 'escalier', 'poursuite'); joue(1);
  dit(V.APPEL.callStatus(S, car.id) === 'sur_place', "la voiture de police attend son agent monté à l'étage");
}

// Couverture : dans le hall derrière le banc, chez soi derrière un meuble, et jamais à travers une cloison.
for (const etage of [0, 1, 2, 3, 4]) { let vus = 0;
  const { S, plan, moi, naît } = monde(19, etage), p = plan(); for (const meuble of p.furniture.filter((f) => f.cover === 'basse')) { if (vus) break; const c = { x: meuble.rect.cx + meuble.rect.w / 2, z: meuble.rect.cz + meuble.rect.d / 2 };
  const real = { ...NAPPE.ontoMap(tower, c), level: 10 + etage }, e = naît(gang, p.lift.at); let bon = null, essais = 0;
  // Un homme derrière, un tireur de l'autre côté : toutes les paires de cases autour du meuble.
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (const D of [3, 4, 2]) { const r = meuble.rect, h = { x: c.x + dx * (r.w / 2 + 0.5), z: c.z + dz * (r.d / 2 + 0.5) }, t = { x: c.x - dx * (r.w / 2 + D), z: c.z - dz * (r.d / 2 + D) };
    const H = { ...NAPPE.ontoMap(tower, h), level: real.level }, T = { ...NAPPE.ontoMap(tower, t), level: real.level };
    if (bon || !LIEU.isWalkable(S, map, Q.toCell(H)) || !LIEU.isWalkable(S, map, Q.toCell(T)) || !LIEU.lineOfSight(S, map, H, T)) continue; essais++;
    pose(e, H); pose(moi(), T); moi().weapon = { id: 'pistolet', ammo: 8, magSize: 8, reserve: 8 }; e.crouched = true; const caché = C.estimateHit(S, map, moi(), e); e.crouched = false; const debout = C.estimateHit(S, map, moi(), e); if (caché.cover === 'basse') bon = [caché.chance, debout.chance]; }
  if (!bon) continue; vus++;
  dit(bon[0] < bon[1], `${NAPPE.floorName(etage)}, derrière ${meuble.asset} : ${bon ? `chance ${bon[0].toFixed(2)} accroupi, ${bon[1].toFixed(2)} debout` : ''}`); }
  if (!vus) console.log(`note  ${NAPPE.floorName(etage)} : aucun meuble dont on puisse faire le tour`);
}
{
  const { S, plan, moi, naît } = monde(19, 3), f = plan().flats.find((x) => x.open).home, dedans = W.fromHome(map, f, { x: f.interior.cx + 0.5, z: f.interior.cz + f.interior.d - 0.5 }), e = naît(gang, dedans); pose(e, dedans); pose(moi(), plan().stairs.at); moi().weapon = { id: 'pistolet', ammo: 8, magSize: 8, reserve: 8 };
  const h = C.estimateHit(S, map, moi(), e); dit(!h.lineOfSight && h.chance === 0 && e.pos.level === 13, 'du palier, on ne tire pas à travers la cloison du logement');
}

// 5. Bagarre à six sur le palier du 3e.
{
  const durees = [], issue = {}; let dehors = 0, perdus = 0, finis = 0, arme = {};
  for (let g = 1; g <= N; g++) {
    const w = monde(g, 3), { S, sim, plan, moi, eq, naît } = w, a = plan().lift.at, b = plan().stairs.at, armes = g % 2 ? ['poings', 'batte', 'couteau'] : ['pistolet', 'batte', 'pistolet'];
    const mets = (u, id) => { u.weapon = id.startsWith('p') && id !== 'poings' ? { id, ammo: 8, magSize: 8, reserve: 40 } : { id, ammo: 0, magSize: 0, reserve: 0 }; };
    const men = eq(), foes = [0, 1, 2].map((i) => naît(QUI, { ...mi(a, b, 0.8 + i * 0.1) }));
    men.forEach((u, i) => { pose(u, LIEU.freeSpot(S, map, mi(a, b, 0.05 + i * 0.1), a)); mets(u, armes[i]); }); foes.forEach((u, i) => { mets(u, armes[i]); u.ai.mode = 'combat'; u.ai.awareness = 1; Object.assign(u.ai.memo, { hostile: true, alerteA: S.time.now, attaqueA: S.time.now }); u.ai.lastSeen = { unitId: moi().id, pos: { ...moi().pos }, at: S.time.now }; });
    const debout = (l) => l.filter((u) => Q.isActive(u)).length, t0 = S.time.now; let fin = null, trip = false; const comptes = {}, note = (k) => { comptes[k] = (comptes[k] ?? 0) + 1; };
    for (let i = 0; i < 20 * 120 && fin === null; i++) {
      const cible = foes.filter((u) => Q.isActive(u) && S.mission.units.includes(u)).sort((p, q) => Q.distance(p.pos, moi()?.pos ?? a) - Q.distance(q.pos, moi()?.pos ?? a))[0], me = moi();
      if (cible && me && Q.isActive(me)) { const d = Q.distance(me.pos, cible.pos), k = d > 0.8 && !me.weapon.magSize ? 1 / d : 0; sim.dispatch({ type: 'player_intent', intent: { move: { x: (cible.pos.x - me.pos.x) * k, z: (cible.pos.z - me.pos.z) * k }, aim: { x: cible.pos.x, z: cible.pos.z }, run: false, crouch: false, aiming: false, attack: i % 8 < 2 } }); }
      if (i % 20 === 0 && cible) for (const u of eq()) if (u !== me && Q.isActive(u)) sim.dispatch({ type: 'order', unitIds: [u.id], order: { type: 'tirer', targetId: cible.id } });
      for (const e of sim.update(0.05 + 1e-9)) { const who = (id) => (men.some((u) => u.id === id) ? 'nous' : 'eux'); if (e.type === 'shot') note(who(e.shooterId) + ' tir'); if (e.type === 'melee') note(who(e.attackerId) + ' coup'); if (e.type === 'unit_hit') note(who(e.unitId) + ' touché'); }
      if (!S.mission || S.mission.outcome) { fin = 'sortie finie'; break; }
      for (const u of [...men, ...foes]) { const la = S.mission.units.includes(u), part = S.homes.trips?.some((t) => t.unit === u); if (part) trip = true; if (!la && !part) perdus++; if (la && u.pos.level === 13) { const p = NAPPE.ontoPlan(tower, u.pos), r = plan().interior; if (p.x < r.cx || p.z < r.cz || p.x > r.cx + r.w || p.z > r.cz + r.d) dehors++; } }
      if (process.argv[5] == g && i % 60 === 0) console.log('   ', (i / 20).toFixed(0), [...men, ...foes].map((u) => { const p = NAPPE.ontoPlan(tower, u.pos), r = plan().rect; return `${u.life === 'actif' ? u.weapon.id : '-'} ${(p.x - r.cx).toFixed(1)},${(p.z - r.cz).toFixed(1)} ${u.order?.type ?? '.'} ${u.ai?.mode ?? ''} ${u.hp | 0} ${u.pos.level ?? 'rue'}`; }).join(' | '));
      if (!debout(foes.filter((u) => (u.pos.level === 13 && S.mission.units.includes(u)) || (false)))) fin = 'équipe'; else if (!debout(men)) fin = 'gang';
    }
    if (fin) { finis++; durees.push(S.time.now - t0); } if (g <= 6 || S.time.now - t0 > 25) console.log('   graine', g, fin, (S.time.now - t0).toFixed(1), 'eux', foes.map((u) => `${u.life} ${u.ai?.mode} ${u.hp | 0}/${u.stats.maxHp}`).join(', '), '| nous', men.map((u) => `${u.life} ${u.hp | 0}/${u.stats.maxHp}`).join(', '), JSON.stringify(comptes)); issue[fin ?? 'jamais'] = (issue[fin ?? 'jamais'] ?? 0) + 1; if (!fin) console.log('   graine', g, foes.map((u) => [u.life, u.ai?.mode, u.order?.type, u.pos.level, u.hp | 0]), men.map((u) => [u.life, u.order?.type, u.hp | 0]), trip);
  }
  durees.sort((x, y) => x - y);
  dit(finis === N && !dehors && !perdus, `bagarre de six au 3e : ${finis}/${N} finies, durée médiane ${durees[durees.length >> 1]?.toFixed(1)} s, pire ${durees.at(-1)?.toFixed(1)} s, issues ${JSON.stringify(issue)}, ${dehors} hors des murs, ${perdus} perdus`);
}
oublie(file); console.log(fautes ? `${fautes} FAUTES` : 'ETAGES : TOUT PASSE'); process.exit(fautes ? 1 : 0);
