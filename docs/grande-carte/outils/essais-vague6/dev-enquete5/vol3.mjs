// Vol non vu, vol vu par un voisin, corps au 3e, secours qui montent. node vol.mjs
import { ROOT, charge, oublie } from '/Users/baptiste/Desktop/game-solo/tools/check-ville.mjs';
const src = (p) => JSON.stringify(`${ROOT}src/core/${p}`);
const { ville: V, file } = await charge({ plus: `export * as JEU from ${src('sim.ts')}; export * as TYPES from ${src('types.ts')}; export * as Q from ${src('query.ts')};
 export * as CRIME from ${src('crime/index.ts')}; export * as TR from ${src('crime/traces.ts')}; export * as COM from ${src('crime/common.ts')}; export * as NPC from ${src('npc/index.ts')}; export * as NAIT from ${src('world/spawn.ts')}; export * as BIENS from ${src('property/index.ts')}; export * as STOCK from ${src('property/dealers.ts')};` });
const { JEU, TYPES, Q, CRIME, COM, TR, NPC, NAIT, BIENS, STOCK, MONDE: W } = V, map = W.getMap(), T = 'corniche_bloc_immeuble_1', tower = map.towers.find((t) => t.id === T);
let fautes = 0;
const dit = (ok, t) => { if (!ok) fautes++; console.log(`${ok ? 'ok   ' : 'ECHEC'} ${t}`); };
const recense = W.flatsOf(map).every((h) => NPC.residentsOf(h.id).every((r) => NPC.personOf(JEU.createNewGame(1), r.id)));
console.log('habitants des appartements au recensement :', recense);
function neuf(seed, hour = 12) {
  const S = JEU.createNewGame(seed), sim = JEU.createSim(S);
  const joue = (s) => { const all = []; for (let i = 0; i < s * 20; i++) all.push(...sim.update(0.05 + 1e-9)); return all; };
  sim.dispatch({ type: 'enter_city', streetId: map.hideout.streetId, followerIds: [] }); joue(0.1);
  S.phone.nextIncidentAt = Infinity;
  while (Math.floor(((S.time.now / 1200) * 24) % 24) !== hour && S.time.now < 1e5) S.time.now += 10;
  const moi = () => S.mission.units.find((u) => u.manId === TYPES.PLAYER_ID);
  const pose = (u, p) => { u.pos = { ...p }; u.prevPos = { ...p }; u.path = []; u.order = null; };
  const emet = (...ev) => { const ctx = JEU.createContext(S, 0.05); for (const e of ev) ctx.emit(e); CRIME.stepCrime(ctx); return ctx.events; };
  // Loin du joueur : seuls l'horloge et l'enquête avancent.
  const attend = (s) => { for (let i = 0; i < s * 20; i++) { S.time.tick++; S.time.now += 0.05; if (S.time.tick % 10 === 0) CRIME.stepCrime(JEU.createContext(S, 0.05)); } };
  const vole = (home, way = 'force') => {
    pose(moi(), home.doorOutside); S.player.masked = true;
    emet({ type: 'home_entered', homeId: home.id, way, unitId: moi().id });
    const m = W.marksOf(S, home.id); if (way !== 'cle') { m.porte = way === 'force' ? 'forcee' : 'ouverte'; m.porteA = S.time.now; }
    emet({ type: 'home_left', homeId: home.id, taken: 200 });
    delete S.homes.sheet;
    return S.crime.cases.find((c) => c.homeId === home.id);
  };
  return { S, sim, joue, attend, moi, pose, emet, vole };
}
const montre = (c, S) => { for (const s of c.steps) console.log(`       ${Math.round(s.at - c.at)} s  ${s.what} : ${s.text}`); };
const porte = (n, d) => ({ ...W.sheetLayout(tower, n).flats.find((f) => f.id === `${T}/${n}/${d}`).home.doorOutside });
const flat = W.homeDef(`${T}/3/a`), etage = 13;
const loin = map.hideout.vehicleSpawn.pos;

console.log('\n1. Vol non vu, au 3e');
{ const g = neuf(5), c = g.vole(flat);
  dit(c && c.kind === 'cambriolage' && c.buildingId === T && c.homeId === flat.id, `affaire : immeuble ${c?.buildingId}, logement ${c?.homeId}`);
  dit(c.pos.level === etage && COM.sceneOf(map, c).level === etage, `étage gardé : ${c.pos.level}`);
  dit(g.S.crime.traces.every((t) => t.pos.level === etage && !t.outside && t.buildingId === T && t.homeId === flat.id && t.caseId === c.id) && g.S.crime.traces.length > 0, 'trace sur la porte du palier, pas dehors : immeuble et logement');
  dit(c.status === 'cache' && !g.S.crime.calls.length, "personne ne l'a vu : rien n'est signalé");
  g.pose(g.moi(), loin); g.S.time.now += 0; const appels = []; const t0 = Date.now();
  for (let i = 0; i < 200 && c.discovery.stage !== 'trouve'; i++) { g.attend(10); appels.push(...g.S.crime.calls.map((x) => x.pos.level)); }
  g.attend(1); appels.push(...g.S.crime.calls.filter((x) => x.caseId === c.id).map((x) => x.pos.level));
  montre(c, g.S);
  dit(c.discovery.stage === 'trouve' && appels.length && appels.every((l) => l === etage), `trouvé, appel à l'étage ${appels.at(-1)}, prévenu par ${c.discovery.byId ?? 'un voisin sans fiche'}`);
  g.attend(200);
  dit(!CRIME.isNamed(c) && !c.clues.some((k) => k.kind === 'temoin') && g.S.police.level === 0, 'mon nom n\'est nulle part, aucune recherche');
  g.S.crime.cases.length; dit(CRIME.photoValue(g.S, { type: 'maison', homeId: flat.id })?.caseId === c.id && CRIME.photoValue(g.S, { type: 'maison', homeId: `${T}/4/b` }) === null, 'téléphone : la photo de cet appartement prouve cette affaire, celle du 4e non'); }

console.log('\n2. Vol, porte vue par un voisin conduit par npc');
{ const g = neuf(6), c = g.vole(flat);
  g.emet({ type: 'neighbour_heard', towerId: T, homeId: `${T}/3/b`, pos: porte(3, 'b'), cause: 'porte', calls: true });
  dit(!g.S.crime.calls.length, "il décroche : la police n'est pas encore prévenue");
  g.emet({ type: 'call_stopped', unitId: -1000, pos: porte(3, 'b'), done: true });
  montre(c, g.S);
  dit(c.discovery.stage === 'trouve' && g.S.crime.calls.some((x) => x.kind === 'police' && x.pos.level === etage && x.caseId === c.id), 'signalé, la police va au 3e');
  g.attend(120); dit(!CRIME.isNamed(c), 'toujours sans nom'); }

console.log('\n2 bis. Personne ne rentre : bruit entendu du dessous, puis porte vue en passant');
// Les habitants du logement sont a l'hopital : ils ne rentrent pas.
const absents = (S) => { for (const r of NPC.residentsOf(flat.id)) S.people.list[r.id] = { ...(S.people.list[r.id] ?? {}), fate: 'hopital', until: null }; };
{ const g = neuf(7); absents(g.S); g.S.homes.active = { homeId: flat.id, enteredBy: 'force', searches: [], memo: {}, taken: 0 };
  g.emet({ type: 'neighbour_heard', towerId: T, homeId: `${T}/2/b`, pos: porte(2, 'b'), cause: 'bruit', calls: true });
  g.emet({ type: 'call_stopped', unitId: -1001, pos: porte(2, 'b'), done: true });
  const call = g.S.crime.calls[0]; dit(call?.pos.level === etage && call.caseId === null && g.S.crime.calls.length === 1, `un seul appel, pour du bruit, au bon étage : ${call?.pos.level}`);
  g.S.homes.active = null; const c = g.vole(flat); g.pose(g.moi(), loin); g.attend(90); montre(c, g.S);
  dit(c.steps.some((s) => s.what === 'trouve' && s.text.includes('Les agents')) && !CRIME.isNamed(c), 'les agents ont trouvé la porte forcée, sans nom'); }
{ const g = neuf(11); absents(g.S); const c = g.vole(flat); g.pose(g.moi(), loin); g.attend(700); montre(c, g.S);
  dit(c.steps.some((s) => s.what === 'trouve' && s.text.includes('voit la porte')) && !CRIME.isNamed(c), 'un voisin a vu la porte en passant, sans nom'); }
{ const g = neuf(12); absents(g.S); const c = g.vole(flat, 'crochetage'); W.marksOf(g.S, flat.id).porte = 'fermee'; g.pose(g.moi(), loin); g.attend(700);
  dit(c.discovery.stage !== 'trouve' && !g.S.crime.calls.length, 'porte refermée, personne rentré : rien ne se sait encore'); }

console.log('\n2 ter. Un voisin voit mon visage sur le palier');
{ const g = neuf(8), c = g.vole(flat); g.S.player.masked = false; c.memo.visage = true;
  const v = NAIT.spawnEnemy(JEU.createContext(g.S, 0.05), g.S.mission, 'habitant', 'habitant', tower.door, null, tower.door); v.pos = { ...flat.doorOutside };
  g.S.crime.memo[`temoin_${v.id}`] = Math.round(g.S.time.now);
  g.emet({ type: 'call_stopped', unitId: v.id, done: true, pos: { ...v.pos } });
  dit(c.discovery.stage === 'trouve' && c.clues.some((k) => k.kind === 'temoin') && c.memo.vu === true, 'il a vu : témoin au dossier');
  const h = neuf(8), d = h.vole(flat); h.emet({ type: 'call_stopped', unitId: 0, done: true, pos: { x: flat.doorOutside.x, z: flat.doorOutside.z } });
  dit(d.discovery.stage !== 'trouve', "un appel de la rue, juste dessous, ne parle pas de cet appartement"); }

console.log('\n3. Corps au 3e, sur le palier puis dans l\'appartement');
for (const dedans of [false, true]) {
  const g = neuf(9), at = dedans ? W.fromHome(map, flat, { x: flat.interior.cx + 1.5, z: flat.interior.cz + 1.5 }) : { ...flat.doorOutside };
  g.pose(g.moi(), at);
  const v = NAIT.spawnEnemy(JEU.createContext(g.S, 0.05), g.S.mission, 'habitant', 'habitant', tower.door, null, tower.door); v.pos = { ...at };
  v.life = 'mort'; v.hp = 0;
  g.emet({ type: 'unit_died', unitId: v.id, faction: 'civil', killerId: g.moi().id, killerFaction: 'equipe', pos: { ...at } });
  const c = g.S.crime.cases[0]; dit(c.buildingId === T && (dedans ? c.homeId === flat.id : c.homeId === undefined) && c.pos.level === etage && c.memo.mode === (dedans ? 'maison' : 'palier'), `dossier ${c.memo.mode}, étage ${c.pos.level}, logement ${c.homeId ?? 'aucun'}`);
  dit(g.S.crime.traces.some((t) => t.kind === 'sang') && g.S.crime.traces.every((t) => t.buildingId === T && t.homeId === (dedans ? flat.id : undefined) && t.pos.level === etage), `sang : immeuble, ${dedans ? 'et le logement' : 'aucun logement sur le palier'}`);
  g.S.npc.bodies.push({ id: g.S.nextId++, unitId: v.id, name: v.name, model: v.model, pos: { ...at }, homeId: dedans ? flat.id : null, vehicleId: null, byPlayer: true, diedAt: g.S.time.now });
  g.pose(g.moi(), loin); const rue = [];
  for (let i = 0; i < 120 && c.discovery.stage !== 'trouve'; i++) { g.attend(5); rue.push(c.memo.mode); }
  dit(g.S.crime.traces.length > 0 && g.S.crime.traces.every((t) => t.buildingId === T && t.homeId === (dedans ? flat.id : undefined) && t.pos.level === etage), `traces restantes : immeuble, ${dedans ? 'et le logement' : 'aucun logement sur le palier'}`);
  montre(c, g.S);
  dit(c.discovery.stage === 'trouve' && !rue.includes('rue'), `trouvé à son étage, par quelqu'un de l'immeuble`);
  const kinds = new Set(); let plat = false; for (let i = 0; i < 60; i++) { g.attend(5); for (const x of g.S.crime.calls) { kinds.add(x.kind); if (x.pos.level !== etage) plat = true; } }
  dit(!plat && ['ambulance', 'police', 'inspecteur', 'technique'].every((k) => kinds.has(k)), `secours au 3e : ${[...kinds].join(', ')}`);
  dit(c.memo.emporte === true && !g.S.npc.bodies.length, 'corps emporté de cet étage'); dit(!CRIME.isNamed(c), 'sans nom');
}

console.log('\n4. Les secours montent, moi dans l\'immeuble puis dans la rue');
for (const ou of ['etage', 'rue']) {
  const g = neuf(10); 
  if (ou === 'etage') { g.S.homes.sheet = { towerId: T, floor: 3, revision: 0 }; g.pose(g.moi(), W.passageOf(tower, W.sheetLayout(tower, 3), 'escalier')); } else g.pose(g.moi(), { x: tower.door.x + 6, z: tower.door.z + 4 });
  g.joue(1);
  CRIME.callEmergency(JEU.createContext(g.S, 0.05), 'police', { ...flat.doorOutside }, null, null);
  const call = g.S.crime.calls[0]; let haut = 0, cache = 0, bas = 0, vus = new Set(), auto = false;
  for (let i = 0; i < 700 && g.S.crime.calls.length; i++) { g.joue(0.5); const us = call.unitIds.map((id) => g.S.mission.units.find((u) => u.id === id)).filter(Boolean); us.forEach((u) => vus.add(u.id)); auto ||= call.vehicleId !== null;
    haut = Math.max(haut, us.filter((u) => u.pos.level === etage).length); cache = Math.max(cache, us.filter((u) => u.ai?.memo.dedansX != null).length); if (call.status !== 'route') bas = Math.max(bas, us.filter((u) => !u.pos.level && u.ai?.memo.dedansX == null && u.vehicleId === null).length); }
  console.log(`       ${ou} : ${vus.size} agents, au plus ${haut} à l'étage, ${cache} entrés, ${bas} en bas, voiture ${auto}, statut ${call.status}`);
  dit(vus.size > 0 && (ou === 'etage' ? haut > 0 : cache > 0) && bas > 0 && auto, 'un agent monte, un reste en bas');
  dit(!g.S.crime.calls.length || call.status === 'repart', 'puis tous repartent');
  dit(!g.S.mission.units.some((u) => vus.has(u.id) && (u.pos.level >= 10 || u.ai?.memo.dedansX != null)), 'personne n\'est oublié là-haut');
}
console.log('\n5. Se laver chez soi, dans un immeuble');
{ const lie = map.properties.find((o) => o.homeId && W.homeById(map, o.homeId)), p = lie ?? map.properties[0]; if (!lie) { p.homeId = flat.id; console.log('       aucun bien relie dans la ville : un bien est relie pour cet essai'); }
  if (!p) console.log('       aucun bien relie a un appartement pour le moment : pas verifie');
  else { const g = neuf(13), h = W.homeById(map, p.homeId), other = W.flatsOf(map).find((o) => o.id !== h.id && o.towerId === h.towerId), milieu = (x) => W.fromHome(map, x, { x: x.interior.cx + 1.5, z: x.interior.cz + 1.5 });
    g.pose(g.moi(), milieu(h)); const avant = TR.canWash(g.S, map); g.S.estate.list[p.id].tenure = 'achete'; const apres = TR.canWash(g.S, map); g.pose(g.moi(), milieu(other));
    dit(!avant && apres && !TR.canWash(g.S, map), `chez lui (${p.homeId}) oui, avant l'achat et chez le voisin non`); } }
console.log('\n6. Vrai vol au 4e par les commandes du jeu : personne ne naît à l\'étage');
for (const [seed, masque, voiture] of [[1, true, true], [2, false, true], [3, true, true], [4, false, true], [5, true, false], [6, false, false]]) {
  const S = JEU.createNewGame(seed), sim = JEU.createSim(S), h = W.homeDef(`${T}/4/b`), moi = () => S.mission.units.find((u) => u.manId === TYPES.PLAYER_ID);
  const pose = (p) => { const u = moi(); u.pos = { ...p }; u.prevPos = { ...p }; u.path = []; u.order = null; }, vu = new Map(), nes = [], montees = [], refus = [];
  let appel = null, pied = 0, palier = null, suivi = false;
  const HABITANT = new Set(['habitant', 'passant', 'commercant', 'epicier']);
  const joue = (s) => { for (let i = 0; i < s * 20 && (i === 0 || S.mission); i++) {
    const ev = sim.update(0.05 + 1e-9), trajets = S.homes.trips ?? [];
    for (const e of ev) { if (e.type === 'command_rejected') refus.push(`${e.command.type} ${e.reason}`); if (e.type === 'emergency_called' && e.kind === 'police' && !appel) appel = { at: S.time.now, prevu: e.arrivesAt, id: e.callId, level: e.pos.level }; }
    const call = appel && S.crime.calls.find((c) => c.id === appel.id);
    // Sans voiture : elle est retirée avant d'arriver, comme quand trop de secours roulent déjà.
    if (call && !voiture && !pied) { pied = 1; S.traffic.vehicles = S.traffic.vehicles.filter((v) => v.id !== call.vehicleId); S.mission.units = S.mission.units.filter((u) => !call.unitIds.includes(u.id)); call.vehicleId = null; call.unitIds = []; }
    // La patrouille de l'alarme l'arrêterait avant : on ne suit que ceux de l'appel.
    if (S.mission && call) { S.police.heat = S.police.level = 0; const autres = (u) => u.faction === 'police' && !call.unitIds.includes(u.id); S.mission.units = S.mission.units.filter((u) => !autres(u)); if (S.homes.trips) S.homes.trips = S.homes.trips.filter((t) => !autres(t.unit)); }
    for (const u of S.mission?.units ?? []) { if (u.faction === 'equipe' || HABITANT.has(u.enemy)) continue; const haut = (u.pos.level ?? 0) >= 10, old = vu.get(u.id);
      if (suivi && !old) nes.push({ enemy: u.enemy, haut });
      if (haut && old !== 'haut') { montees.push({ enemy: u.enemy, trajet: old === 'trajet' }); if (u.pos.level === 14 && call?.unitIds.includes(u.id)) palier ??= S.time.now; }
      vu.set(u.id, haut ? 'haut' : 'rue'); }
    for (const t of trajets) vu.set(t.unit.id, 'trajet'); } };
  sim.dispatch({ type: 'enter_city', streetId: map.hideout.streetId, followerIds: [] }); joue(0.1); S.phone.nextIncidentAt = Infinity;
  for (let i = 0; i < 400 && W.towerDoor(S, tower) !== 'ouverte'; i++) S.time.now += 25; S.time.now += 100;
  // Le gardien refuse un homme armé : il traverse le hall les mains vides, et reprend son arme là-haut.
  const arme = moi().weapon.id; moi().weapon.id = 'poings';
  pose(tower.door); joue(6); S.player.masked = false; suivi = true;
  sim.dispatch({ type: 'take_floor', towerId: T, floor: 0, by: 'porte' }); joue(0.2); pose(W.passageOf(tower, W.sheetLayout(tower, 0), 'ascenseur'));
  sim.dispatch({ type: 'take_floor', towerId: T, floor: 4, by: 'ascenseur' }); joue(0.2); moi().weapon.id = arme; pose(h.doorOutside); S.player.masked = masque;
  sim.dispatch({ type: 'enter_home', homeId: h.id, way: 'force' }); joue(9); const entre = S.homes.active?.enteredBy === 'force' && S.homes.sheet?.floor === 4;
  if (entre) pose(W.fromHome(map, h, { x: h.interior.cx + 2.5, z: h.interior.cz + 2.5 })); for (let q = 0; q < 17; q++) { joue(10); if (appel) console.log('  etat', (S.time.now - appel.at).toFixed(0), S.crime.calls.filter((c) => c.id === appel.id).map((c) => { const v = S.traffic.vehicles.find((v) => v.id === c.vehicleId); return [c.status, (c.arrivesAt - S.time.now).toFixed(0), v?.memo.appel, v && Math.round(v.pos.x) + ',' + Math.round(v.pos.z), JSON.stringify(c.unitIds.map((i) => { const u = S.mission?.units.find((x) => x.id === i); return u ? [u.pos.level ?? 0, Math.round(u.pos.x), Math.round(u.pos.z), u.vehicleId, u.order?.type, u.ai?.mode] : 'trajet'; }))]; }).join('|'), S.player.status.kind); }
  const route = appel ? appel.prevu - appel.at - 12 : 0, reel = palier && appel ? palier - appel.at : 0;
  dit(entre && !refus.length && appel?.level === 14, `partie ${seed}, ${masque ? 'cagoule' : 'visage nu'}, ${voiture ? 'en voiture' : 'à pied'} : entré par la commande, police appelée au 4e${refus.length ? ' ' + refus : ''}`);
  dit(nes.length > 0 && nes.every((n) => !n.haut) && montees.length > 0 && montees.every((m) => m.trajet), `  ${nes.length} venus, tous nés dehors ; ${montees.length} à un étage, tous par un trajet`);
  dit(route >= 40 && reel >= route + 11.5 && reel <= 80 + 12 + 30, `  au palier ${reel.toFixed(1)} s après l'appel, prévu ${route.toFixed(1)} s de route puis 12 s`);
}
console.log('\n7. Qui a prévenu, quand la police ne sait pas le nommer');
{ const parle = (seed, at, residentId, type, saw, nu = false) => { const g = neuf(seed), haut = (at.level ?? 0) >= 10; g.pose(g.moi(), at); g.S.player.masked = !nu;
    const nait = () => { const v = NAIT.spawnEnemy(JEU.createContext(g.S, 0.05), g.S.mission, 'habitant', 'habitant', tower.door, null, tower.door); v.pos = { ...at }; return v; };
    const mort = nait(); mort.life = 'mort'; mort.hp = 0;
    g.emet({ type: 'unit_died', unitId: mort.id, faction: 'civil', killerId: g.moi().id, killerFaction: 'equipe', pos: { ...at } });
    const c = g.S.crime.cases[0], u = nait(); if (residentId) g.S.npc.minds[u.id] = { unitId: u.id, residentId, memo: {} };
    if (saw) g.S.crime.memo[`temoin_${u.id}`] = Math.round(g.S.time.now);
    g.emet({ type, unitId: u.id, done: true, pos: { ...at } });
    const textes = [...c.steps.map((s) => s.text), ...c.clues.map((k) => k.label), ...g.S.city.news.filter((n) => n.caseId === c.id).map((n) => n.body)].join(' | ');
    return { c, g, textes, trouve: c.steps.find((s) => s.what === 'trouve')?.text ?? '', joueur: textes.includes(g.S.player.man.name) }; };
  const hall = W.passageOf(tower, W.sheetLayout(tower, 0), 'ascenseur'), palier3 = porte(3, 'a');
  for (const [nom, at, id, attendu] of [['gardien, dans le hall', hall, `${T}:gardien`, 'Le gardien'], ['logement fermé du même palier', palier3, `${T}/3/b:0`, 'Un voisin de palier'], ['logement fermé du 1er', palier3, `${T}/1/a:0`, "Un habitant de l'immeuble"], ['inconnu sur le palier', palier3, null, "Un habitant de l'immeuble"], ['dans la rue', { x: tower.door.x, z: tower.door.z }, null, 'Un passant']])
    for (const saw of [false, true]) { const r = parle(20, at, id, 'call_stopped', saw);
      dit(r.trouve.startsWith(attendu) && (attendu === 'Un passant' || !/passant /i.test(r.textes)) && !r.joueur && !CRIME.isNamed(r.c) && !r.c.clues.some((k) => k.kind === 'temoin' && r.c.memo[`lien_${k.id}`]), `${nom}, ${saw ? 'a vu une cagoule' : 'a entendu'} : « ${r.trouve} »`); }
  const vu = parle(21, palier3, `${T}/3/b:0`, 'call_stopped', true, true); dit(CRIME.isNamed(vu.c) || vu.c.clues.some((k) => k.kind === 'temoin' && typeof vu.c.memo[`lien_${k.id}`] === 'string'), 'visage nu et vu : là, il est reconnu'); }

console.log('\n8. Le vendeur, pendant un essai de voiture');
for (const [nom, seed, how, foule] of [['choc contre un mur', 31, 'mur', false], ['choc contre un mur, devant des passants', 32, 'mur', true], ['voiture qui explose', 33, 'feu', false], ['blessé par le choc', 34, 'blesse', false], ['blessé, puis mort', 35, 'meurt', true],
  ['frappé avant', 36, 'frappe', false], ['visé avant, puis choc', 37, 'vise', false], ['tiré dessus au même instant', 38, 'tir', false], ['renversé à pied par le joueur', 39, 'renverse', false]]) {
  const S = JEU.createNewGame(seed), sim = JEU.createSim(S), moi = () => S.mission.units.find((u) => u.manId === TYPES.PLAYER_ID), ev = [];
  const joue = (s) => { for (let i = 0; i < s * 20 && (i === 0 || S.mission); i++) ev.push(...sim.update(0.05 + 1e-9)); };
  sim.dispatch({ type: 'enter_city', streetId: map.hideout.streetId, followerIds: [] }); joue(0.1); S.phone.nextIncidentAt = Infinity;
  const v = map.venues.find((o) => o.dealerId === 'auto_lilas'); for (let i = 0; i < 2000 && !W.isVenueOpen(S, v.id); i++) S.time.now += 5; S.time.now += 60;
  { const p = STOCK.counterOf(S, map, 'auto_lilas'), u = moi(); u.pos = { ...p }; u.prevPos = { ...p }; u.path = []; } joue(3);
  sim.dispatch({ type: 'test_drive', dealerId: 'auto_lilas', index: BIENS.displayCars(S, map).find((d) => d.dealerId === 'auto_lilas')?.index ?? 0 }); joue(1);
  const test = S.estate.testDrive, car = S.traffic.vehicles.find((o) => o.id === test?.vehicleId), vend = S.mission.units.find((u) => u.id === test?.sellerId);
  if (!vend) { dit(false, `${nom} : l'essai n'a pas commencé ${ev.filter((e) => e.type === 'command_rejected').map((e) => e.reason)}`); continue; }
  moi().stats.maxHp = 1e5; moi().hp = 1e5; ev.length = 0; S.crime.cases = []; const chaleur = S.police.heat;
  // Personne autour, ou un vrai passant à dix mètres.
  if (!foule) S.crowd.walkers = [];
  // Les gardes de la Rue des Forges, tout près, se battent avec les agents : ce n'est pas ce qu'on regarde.
  const sansGang = () => { if (S.mission) S.mission.units = S.mission.units.filter((u) => u.faction !== 'gang'); }; sansGang();
  const mur = () => { const h = [...Array(32).keys()].map((i) => i * Math.PI / 16).find((a) => { const at = (d) => Q.toCell({ x: car.pos.x + Math.sin(a) * d, z: car.pos.z + Math.cos(a) * d }); return [3, 4, 5].every((d) => W.isWalkable(S, map, at(d))) && [7, 8, 9, 10, 11, 12].some((d) => !W.isWalkable(S, map, at(d))); }) ?? car.heading; car.heading = h; car.speed = 26; };
  if (how !== 'blesse' && how !== 'meurt') vend.hp = 1;
  const S0 = S, ours = moi();
  // Une arme en main dans la rue fait appeler les passants : ce n'est pas ce qu'on regarde ici. Dernier cas : armé devant les agents du constat.
  if (how !== 'arme') ours.weapon.id = 'poings';
  if (foule) { const u = NAIT.spawnEnemy(JEU.createContext(S, 0.05), S.mission, 'habitant', 'habitant', { x: car.pos.x + 5, z: car.pos.z }, null, car.pos); u.pos = { x: car.pos.x + 3, z: car.pos.z + 2 }; u.prevPos = { ...u.pos }; }
  const direct = (...list) => { const ctx = JEU.createContext(S0, 0.05); for (const e of list) ctx.emit(e); CRIME.stepCrime(ctx); ev.push(...ctx.events); };
  const tombe = (type, mort) => { vend.life = mort ? 'mort' : 'a_terre'; vend.hp = 0; if (!mort) { vend.downTimeLeft = 60; } return { type, unitId: vend.id, faction: 'civil', killerId: null, killerFaction: null, pos: { ...vend.pos } }; };
  if (how === 'mur') { for (let i = 0; i < 8 && vend.life === 'actif'; i++) { mur(); joue(1.5); } }
  if (how === 'feu') { car.hp = 0; car.burnLeft = 0.01; joue(0.2); }
  if (how === 'blesse') { direct(tombe('unit_down', false)); }
  if (how === 'meurt') { direct(tombe('unit_down', false)); direct(tombe('unit_died', true)); }
  const parNous = { killerId: ours.id, killerFaction: 'equipe' };
  if (how === 'frappe') { ours.vehicleId = null; direct({ type: 'unit_hit', unitId: vend.id, faction: 'civil', attackerId: ours.id, pos: { ...vend.pos }, part: 'torse', damage: 9, hpLeft: 0 }, { ...tombe('unit_died', true), ...parNous }); }
  if (how === 'vise') { vend.memo.menace = 'arme'; direct(tombe('unit_died', true)); }
  if (how === 'tir') direct({ type: 'shot', shooterId: ours.id, faction: 'equipe', targetId: vend.id, from: { ...ours.pos }, aim: { ...vend.pos }, impacts: [], noise: 1, weaponId: 'pistolet' }, tombe('unit_died', true));
  if (how === 'renverse') { delete vend.memo.essai; vend.vehicleId = null; direct({ type: 'unit_run_over', unitId: vend.id, vehicleId: car.id, driverId: ours.id, pos: { ...vend.pos }, speed: 12 }, { ...tombe('unit_died', true), ...parNous }); }
  const crime = S.crime.cases.map((c) => c.kind);
  if (['frappe', 'vise', 'tir', 'renverse'].includes(how)) { dit(crime.length === 1 && crime[0] === 'meurtre' && S.crime.cases[0].byPlayer === (how === 'frappe' || how === 'renverse'), `${nom} : reste un crime, comme avant`); continue; }
  const appels = () => ev.filter((e) => e.type === 'emergency_called').map((e) => e.kind);
  joue(0.6); const etat = vend.life; dit(etat !== 'actif', `${nom} : le vendeur est ${etat}, ${ev.some((e) => e.type === 'vehicle_crashed') ? 'vrai choc' : how}`);
  let ruban = false, haut = 0, corps = 0; for (let i = 0; i < 320 && S.mission; i++) { sansGang(); joue(1); for (const c of S.crime.calls) ruban ||= CRIME.isTaped(S, c); haut = Math.max(haut, S.police.heat); corps = Math.max(corps, S.npc.bodies.length); }
  const pages = S.city.news.filter((n) => n.body.includes("essai d'une voiture")), genre = appels();
  if (S.crime.cases.length || S.crime.archive.length) for (const c of [...S.crime.cases, ...S.crime.archive]) console.log('     dossier', c.kind, 'joueur', c.byPlayer, Math.round(Math.hypot(c.pos.x - car.pos.x, c.pos.z - car.pos.z)), 'm', JSON.stringify(c.victim), c.steps?.slice(0, 2).map((x) => x.text).join(' / '));
  dit(!S.crime.cases.length && !S.crime.archive.length && !ev.some((e) => e.type === 'case_opened'), '  aucun dossier');
  dit(genre.filter((k) => k === 'ambulance').length === 1 && genre.filter((k) => k === 'police').length === 1 && !genre.some((k) => k === 'inspecteur' || k === 'technique') && !ruban, `  secours et constat : ${genre.join(', ')}, sans ruban`);
  dit(haut <= chaleur && S.police.level === 0, `  aucune recherche (${haut.toFixed(1)})`);
  dit(!S.npc.bodies.length && !S.mission?.units.some((u) => u.id === vend.id && u.life !== 'parti') && !Object.keys(S.crime.memo).some((k) => k.startsWith('accident')), `  emmené, rien ne reste (corps vus : ${corps})`);
  dit(pages.length === 1 && pages[0].body.includes('Des passants') === foule && !pages[0].body.includes(S.player.man.name), `  journal : ${pages.map((n) => n.title + ' / ' + n.body).join(' || ')}`);
}

oublie(file); console.log(fautes ? `\n${fautes} FAUTES` : '\nTOUT PASSE'); process.exit(fautes ? 1 : 0);
