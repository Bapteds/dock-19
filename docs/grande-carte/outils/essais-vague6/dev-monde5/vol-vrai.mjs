// Vol non vu, vol vu par un voisin, corps au 3e, secours qui montent. node vol.mjs
import { ROOT, charge, oublie } from '/Users/baptiste/Desktop/game-solo/tools/check-ville.mjs';
const src = (p) => JSON.stringify(`${ROOT}src/core/${p}`);
const { ville: V, file } = await charge({ plus: `export * as JEU from ${src('sim.ts')}; export * as TYPES from ${src('types.ts')}; export * as Q from ${src('query.ts')};
 export * as CRIME from ${src('crime/index.ts')}; export * as TR from ${src('crime/traces.ts')}; export * as COM from ${src('crime/common.ts')}; export * as NPC from ${src('npc/index.ts')}; export * as NAIT from ${src('world/spawn.ts')};` });
const { JEU, TYPES, Q, CRIME, COM, TR, NPC, NAIT, MONDE: W } = V, map = W.getMap(), T = 'corniche_bloc_immeuble_1', tower = map.towers.find((t) => t.id === T);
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
    if (way === 'force' && !process.env.FAUX) {
      const non = [], va = (c, t = 0.05) => { sim.dispatch(c); const ev = joue(t); for (const e of ev) if (e.type === 'command_rejected') non.push(`${c.type} ${e.reason}`); return ev; };
      const plan = () => { const o = W.sheetOf(S, map); if (!o) console.log('refus', non, S.phase, S.time.now, moi().life, JSON.stringify(S.homes)); return o.plan; }, n = S.crime.cases.length; S.player.masked = true;
      if (S.homes.towers) delete S.homes.towers[T]?.guardUntil;
      pose(moi(), tower.door); if (W.towerDoor(S, tower) === 'fermee') { va({ type: 'enter_home', homeId: T, way: 'force' }); for (let i = 0; i < 15 && W.towerDoor(S, tower) === 'fermee'; i++) joue(1); pose(moi(), tower.door); } va({ type: 'take_floor', towerId: T, floor: 0, by: 'porte' }); if (S.homes.towers) delete S.homes.towers[T]?.guardUntil; pose(moi(), plan().lift.at);
      va({ type: 'take_floor', towerId: T, floor: home.floor, by: 'ascenseur' }); if (S.homes.towers) delete S.homes.towers[T]?.guardUntil;
      pose(moi(), home.doorOutside); va({ type: 'enter_home', homeId: home.id, way }); for (let i = 0; i < 20 && !S.homes.active?.enteredBy; i++) joue(1);
      const dedans = S.homes.active?.enteredBy; joue(1);
      const actif = JSON.stringify(S.homes.active);
      if (process.env.PRISE) { const pl = W.interiorOf(map, home.id), f = pl.furniture.find((o) => o.loot); const r = f.rect;
        for (const [x, z] of [[r.cx + 0.5, r.cz + r.d + 0.5], [r.cx + r.w + 0.5, r.cz + 0.5], [r.cx - 0.5, r.cz + 0.5], [r.cx + 0.5, r.cz - 0.5]]) { pose(moi(), W.fromHome(map, home, { x, z })); va({ type: 'search_furniture', index: f.index }, 1); if (S.homes.active?.task || S.homes.active?.searches.length) break; }
        joue(8); const q = S.homes.active?.searches.find((o) => o.opened); for (const g of [...(q?.goods ?? [])]) va({ type: 'take_good', index: f.index, goodId: g.id });
        console.log('      pris', S.homes.active?.taken, q?.goods.length, non.join()); }
      if (S.homes.sheet) { pose(moi(), plan().ladder.at); va({ type: 'take_floor', towerId: T, floor: null, by: 'echelle' }); }
      console.log('      appel', JSON.stringify(S.crime.calls.map((x) => [x.kind, x.caseId, x.pos.level ?? 0])), 'voisins', JSON.stringify(Object.entries(S.crime.memo).filter(([k]) => k.startsWith('voisin')))); joue(2); const c = S.crime.cases.find((o) => o.homeId === home.id);
      console.log('      ', actif?.slice(0, 200), 'traces', JSON.stringify(S.crime.traces.map((t) => [t.kind, t.buildingId, t.outside, t.pos.level, t.caseId])), 'affaires', JSON.stringify(S.crime.cases.map((o) => [o.kind, o.buildingId, o.homeId])));
      console.log(`note  vrai vol : entré ${dedans}, refus [${non}], affaires ${n} puis ${S.crime.cases.length}, étape ${c?.discovery?.stage}, appels ${S.crime.calls.length}`);
      if (c) return c;
    }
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
  dit(g.S.crime.traces.every((t) => t.pos.level === etage && !t.outside && t.buildingId === flat.id && t.caseId === c.id) && g.S.crime.traces.length > 0, 'trace sur la porte du palier, pas dehors');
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
const absents = (S) => { for (const r of NPC.residentsOf(flat.id)) S.people.list[r.id] = { memories: [], ...(S.people.list[r.id] ?? {}), fate: 'hopital', until: null }; };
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
  g.S.npc.bodies.push({ id: g.S.nextId++, unitId: v.id, name: v.name, model: v.model, pos: { ...at }, homeId: dedans ? flat.id : null, vehicleId: null, byPlayer: true, diedAt: g.S.time.now });
  g.pose(g.moi(), loin); const rue = [];
  for (let i = 0; i < 120 && c.discovery.stage !== 'trouve'; i++) { g.attend(5); rue.push(c.memo.mode); }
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
  for (let i = 0; i < 360 && g.S.crime.calls.length; i++) { g.joue(0.5); const us = call.unitIds.map((id) => g.S.mission.units.find((u) => u.id === id)).filter(Boolean); us.forEach((u) => vus.add(u.id)); auto ||= call.vehicleId !== null;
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
oublie(file); console.log(fautes ? `\n${fautes} FAUTES` : '\nTOUT PASSE'); process.exit(fautes ? 1 : 0);
