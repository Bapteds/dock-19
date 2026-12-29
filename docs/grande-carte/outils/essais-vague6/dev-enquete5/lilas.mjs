// Les maisons des Lilas et l'enquête. node lilas.mjs [voir]
import { ROOT, charge, oublie } from '/Users/baptiste/Desktop/game-solo/tools/check-ville.mjs';
const src = (p) => JSON.stringify(`${ROOT}src/core/${p}`), voir = process.argv.includes('voir');
const { ville: V, file } = await charge({ plus: `export * as JEU from ${src('sim.ts')}; export * as TYPES from ${src('types.ts')}; export * as Q from ${src('query.ts')};
 export * as CRIME from ${src('crime/index.ts')}; export * as COM from ${src('crime/common.ts')}; export * as LIEU from ${src('crime/place.ts')}; export * as NPC from ${src('npc/index.ts')}; export * as NAIT from ${src('world/spawn.ts')}; export * as NAPPE from ${src('world/sheet.ts')}; export * as GEO from ${src('world/geometry.ts')};` });
const { JEU, TYPES, Q, CRIME, COM, LIEU, NPC, NAIT, NAPPE, GEO, MONDE: W } = V, map = W.getMap();
let fautes = 0;
const dit = (ok, t, d = '') => { if (!ok) fautes++; console.log(`${ok ? 'ok   ' : 'ECHEC'} ${t}${!ok && d ? ` : ${d}` : ''}`); };
const maisons = W.housesOf(map), H = maisons[0], T = NAPPE.towerById(map, H.towerId), plan = NAPPE.sheetLayout(T, 0);
const FAUX = /hall|étage|palier|immeuble|appartement|ascenseur/i;
function neuf(seed, vide = true) {
  const S = JEU.createNewGame(seed), sim = JEU.createSim(S), ev = [];
  const joue = (s) => { const all = []; for (let i = 0; i < s * 20; i++) all.push(...sim.update(0.05 + 1e-9)); ev.push(...all); return all; };
  sim.dispatch({ type: 'enter_city', streetId: map.hideout.streetId, followerIds: [] }); joue(0.1);
  S.phone.nextIncidentAt = Infinity; S.player.supplies.crochets = 9;
  const moi = () => S.mission.units.find((u) => u.manId === TYPES.PLAYER_ID);
  moi().weapon.id = 'poings'; S.player.masked = true;
  for (let i = 0; i < 400 && vide !== (NPC.presentAt(S, H.id).length === 0); i++) S.time.now += 20;
  const pose = (u, p) => { u.pos = { ...p }; u.prevPos = { ...p }; u.path = []; u.order = null; };
  const emet = (...e) => { const ctx = JEU.createContext(S, 0.05); for (const x of e) ctx.emit(x); CRIME.stepCrime(ctx); return ctx.events; };
  const attend = (s) => { for (let i = 0; i < s * 20; i++) { S.time.tick++; S.time.now += 0.05; if (S.time.tick % 10 === 0) { const ctx = JEU.createContext(S, 0.05); CRIME.stepCrime(ctx); ev.push(...ctx.events); } } };
  const crochete = () => { for (let i = 0; i < 2400 && S.homes.active?.lock; i++) { const l = S.homes.active.lock; if (Math.abs(W.needleAt(l, S.time.now) - l.center) < l.width * 0.3) sim.dispatch({ type: 'lock_try' }); joue(0.05); } };
  const entre = (way) => { pose(moi(), way === 'fenetre' ? H.windowOutside : H.doorOutside); joue(0.3); sim.dispatch({ type: 'enter_home', homeId: H.id, way }); joue(0.05); if (way === 'crochetage') crochete(); for (let i = 0; i < 60 && !S.homes.active?.enteredBy; i++) joue(0.5); joue(0.3); };
  const prend = () => { S.homes.active.taken = 200; };
  const sort = () => { pose(moi(), plan.exit.at); joue(0.05); sim.dispatch({ type: 'take_floor', towerId: T.id, floor: null, by: 'porte' }); joue(0.5); };
  const dossier = () => S.crime.cases.find((c) => c.homeId === H.id);
  const textes = (c) => [...c.steps.map((s) => s.text), ...c.clues.map((k) => k.label), ...(S.crime.news ?? []).filter((n) => n.caseId === c.id).map((n) => n.body)];
  const montre = (c) => { if (voir) { for (const s of c.steps) console.log(`       ${Math.round(s.at - c.at)} s  ${s.what} : ${s.text}`); for (const k of c.clues) console.log(`       indice ${k.kind} : ${k.label} / ${COM.linkOf(c, k) ?? ''}`); for (const n of S.crime.news ?? []) if (n.caseId === c.id) console.log(`       journal : ${n.body}`); } };
  const propre = (c) => { const m = textes(c).filter((t) => FAUX.test(t)); dit(!m.length, 'aucun mot d\'immeuble dans le dossier ni le journal', m.join(' | ')); };
  return { S, sim, ev, joue, moi, pose, emet, attend, entre, prend, sort, dossier, montre, propre };
}
const adresse = (c, pos = c.pos) => `${COM.streetName(map, c)}, ${Q.districtAt(map, pos)}`;
const loin = map.hideout.vehicleSpawn.pos;

console.log('\n0. Adresses');
for (const h of maisons) {
  const t = NAPPE.towerById(map, h.towerId), dedans = W.fromHome(map, h, { x: h.interior.cx + 1.5, z: h.interior.cz + 1.5 }), coin = W.fromHome(map, h, { x: h.interior.cx + h.interior.w - 1.5, z: h.interior.cz + h.interior.d - 1.5 });
  const dos = (pos) => ({ streetId: null, buildingId: t.id, homeId: h.id, pos }), noms = [h.doorOutside, dedans, coin].map((p) => adresse(dos(p)));
  dit([dedans, coin].every((p) => LIEU.homeAt(map, p) === h.id && LIEU.placeIdAt(map, p) === h.id && !LIEU.inBlock(p)) && LIEU.homeAt(map, { x: dedans.x, z: dedans.z }) === null && new Set(noms).size === 1 && /lilas/.test(noms[0]), `${h.id} : ${[...new Set(noms)].join(' / ')}`);
}

console.log('\n1. Vol discret, découvert au retour des habitants');
{ const g = neuf(41); dit(NPC.presentAt(g.S, H.id).length === 0, 'personne dedans');
  g.entre('crochetage'); dit(g.S.homes.active?.enteredBy === 'crochetage', 'entré'); g.S.homes.active.alarm = 'absente'; g.prend(); g.sort();
  const c = g.dossier(); dit(!!c && c.kind === 'cambriolage' && c.buildingId === T.id && c.status === 'cache', `affaire ouverte, cachée : ${c?.buildingId} ${c?.homeId}`);
  if (c) { dit(!g.S.crime.calls.length && g.S.police.level === 0, 'personne ne sait rien');
    g.pose(g.moi(), loin); let appel = null; for (let i = 0; i < 300 && !appel; i++) { g.attend(5); appel = g.S.crime.calls.find((x) => x.caseId === c.id); }
    g.montre(c); dit(c.discovery.stage === 'trouve' && NPC.residentsOf(H.id).some((r) => r.id === c.discovery.byId), `trouvé par un habitant de la maison : ${c.discovery.byId}, ${Math.round(g.S.time.now - c.at)} s après`);
    dit(appel && !Q.isUpstairs(appel.pos) && Math.hypot(appel.pos.x - H.doorOutside.x, appel.pos.z - H.doorOutside.z) < 1, 'la police est appelée devant la porte');
    g.attend(400); g.montre(c); g.propre(c); dit(!CRIME.isNamed(c) && c.memo.vu !== true && !c.clues.some((k) => k.kind === 'temoin') && g.S.police.level === 0, 'pas de témoin, pas de nom, aucune recherche');
    dit(CRIME.photoValue(g.S, { type: 'maison', homeId: H.id })?.caseId === c.id, 'la photo de la maison mène à cette affaire'); } }

console.log('\n2. Vol vu par un voisin, masqué puis à visage découvert');
for (const masque of [true, false]) {
  const g = neuf(42); g.S.player.masked = masque; g.pose(g.moi(), H.doorOutside); g.joue(0.5);
  g.entre('force'); if (!g.S.homes.active?.enteredBy) { dit(false, 'entré'); continue; } g.S.homes.active.alarm = 'absente'; g.prend(); g.sort();
  const c = g.dossier(); dit(c && !g.S.crime.calls.length && g.S.police.level === 0, 'porte forcée, personne n\'a encore appelé'); if (!c) continue;
  // Un vrai habitant de la maison d'à côté, dans la rue : il l'a vu, il raccroche.
  const r = NPC.residentsOf(maisons[1].id)[0], v = NAIT.spawnEnemy(JEU.createContext(g.S, 0.05), g.S.mission, 'habitant', 'habitant', H.doorOutside, null, H.doorOutside);
  const out = { x: H.doorOutside.x - T.center.x, z: H.doorOutside.z - T.center.z }, n = Math.hypot(out.x, out.z);
  g.pose(v, { x: H.doorOutside.x + (out.x / n) * 5, z: H.doorOutside.z + (out.z / n) * 5 }); g.S.npc.minds[v.id] = { unitId: v.id, residentId: r.id, memo: {} }; v.name = r.name;
  g.S.crime.memo[`temoin_${v.id}`] = Math.round(g.S.time.now); g.emet({ type: 'call_stopped', unitId: v.id, done: true, pos: { ...v.pos } });
  g.pose(g.moi(), loin); g.attend(200); g.montre(c); g.propre(c); const t = c.clues.filter((k) => k.kind === 'temoin');
  dit(c.discovery.stage === 'trouve' && t.length === 1 && c.memo.vu === true, `${masque ? 'masqué' : 'visage nu'} : signalé, un témoin au dossier`);
  dit(masque ? t.every((k) => !COM.linkOf(c, k)) && !CRIME.isNamed(c) : t.some((k) => COM.linkOf(c, k)), masque ? 'il n\'a pas vu le visage : aucun nom' : 'il a vu le visage : il le dit'); }

console.log('\n2 bis. Un habitant est là : il appelle de la maison, par les vraies commandes');
let appels = 0; for (let graine = 45; graine < 57; graine++) { const masque = graine % 2 === 1, g = neuf(graine, false); g.S.player.masked = masque; g.entre('force'); if (!g.S.homes.active?.enteredBy) { dit(false, 'entré'); continue; } g.S.homes.active.alarm = 'absente'; g.prend(); const n = NPC.presentAt(g.S, H.id).length, q = g.S.mission.units.find((u) => u.faction === 'civil' && g.S.npc.minds[u.id]?.residentId?.startsWith(`${H.id}:`)); if (q) { g.pose(g.moi(), { ...q.pos, x: q.pos.x + 2 }); if (!GEO.isWalkable(g.S, map, { ...Q.toCell(g.moi().pos), level: q.pos.level })) g.pose(g.moi(), { ...q.pos, x: q.pos.x - 1.5 }); }
  for (let i = 0; i < 90 && !g.ev.some((e) => e.type === 'call_stopped' && e.done); i++) { g.moi().hp = g.moi().stats.maxHp; g.joue(1); }
  const fini = g.ev.find((e) => e.type === 'call_stopped' && e.done); if (!fini) { continue; } appels++; if (voir) console.log('      ', n, 'habitants, appel', fini?.pos?.level, 'secours', g.S.crime.calls.map((x) => [x.kind, x.pos.level, x.caseId]));
  if (g.S.homes.sheet) g.sort(); g.joue(1); const c = g.dossier(); if (!c) { dit(false, 'dossier'); continue; } g.pose(g.moi(), loin); g.attend(200); g.montre(c); g.propre(c);
  dit(!!fini && c.discovery.stage === 'trouve' && g.S.crime.calls.every((x) => !Q.isUpstairs(x.pos)), 'son appel mène la police devant cette porte', `${!!fini} ${c.discovery.stage}`);
  if (masque) dit(!CRIME.isNamed(c) && c.clues.every((k) => !COM.linkOf(c, k)), 'masqué : aucun nom'); }
dit(appels > 1, `${appels} appels aboutis sur 12 essais`);

console.log('\n3. Alarme, personne ne voit');
{ const g = neuf(43); g.entre('fenetre'); g.S.homes.active.alarm = 'armee'; g.S.homes.active.memo.alarme_a = g.S.time.now + 1; g.joue(2);
  const c = g.dossier(); dit(!!c && g.ev.some((e) => e.type === 'home_alarm'), 'elle sonne, affaire ouverte'); if (c) {
    g.S.homes.active && g.prend(); pose2(g); g.pose(g.moi(), loin); g.joue(60); g.montre(c); g.propre(c);
    dit(c.discovery.stage === 'trouve' && c.steps.some((s) => /alarme/i.test(s.text)), 'la centrale a prévenu'); dit(!CRIME.isNamed(c) && !c.clues.some((k) => k.kind === 'temoin'), 'personne ne m\'a vu : pas de témoin, pas de nom'); dit(g.S.crime.cases.filter((x) => x.homeId === H.id).length === 1, 'une seule affaire'); } }
function pose2(g) { g.sort(); }

console.log('\n4. Corps dans la maison');
for (const [nom, suis] of [['le joueur loin', false], ['le joueur dans la rue', true], ['le joueur resté dedans', 'dedans']]) {
  const g = neuf(44, false); g.entre('crochetage'); if (!g.S.homes.active?.enteredBy) { dit(false, 'entré'); continue; } g.S.homes.active.alarm = 'absente';
  const v = g.S.mission.units.find((u) => u.faction === 'civil' && g.S.npc.minds[u.id]?.residentId?.startsWith(`${H.id}:`)); if (!v) { dit(false, 'un habitant est là'); continue; }
  const autres = g.S.mission.units.filter((u) => u.faction === 'civil' && u !== v && u.pos.level === Q.INSIDE); for (const u of autres) { u.life = 'parti'; delete g.S.npc.minds[u.id]; }
  const but = (attack) => ({ type: 'player_intent', intent: { move: { x: 0, z: 0 }, aim: { x: v.pos.x, z: v.pos.z }, run: false, crouch: false, aiming: false, attack } });
  for (let i = 0; i < 400 && v.life !== 'mort'; i++) { v.hp = Math.min(v.hp, 1); g.pose(g.moi(), { ...v.pos, x: v.pos.x + 0.9 }); g.sim.dispatch(but(i % 4 < 2)); if (v.life === 'a_terre') v.downTimeLeft = Math.min(v.downTimeLeft, 0.1); g.joue(0.1); } g.sim.dispatch(but(false)); g.joue(1);
  dit(v.life === 'mort', 'tombé par de vrais coups', v.life);
  const c = g.dossier(); if (!c) { dit(false, 'dossier avec adresse', JSON.stringify(g.S.crime.cases.map((x) => [x.kind, x.buildingId, x.homeId]))); continue; }
  dit(c.kind === 'meurtre' && c.buildingId === T.id && c.pos.level === Q.INSIDE && c.memo.mode === 'maison' && c.streetId === null, `${nom} : meurtre rangé à ${c.homeId}, ${adresse(c)}`);
  const b = g.S.npc.bodies.find((x) => x.id === c.bodyId); dit(!!b, 'le corps est lié au dossier');
  dit(!g.S.crime.calls.length, 'personne ne sait encore');
  if (suis !== 'dedans') { g.sort(); g.pose(g.moi(), suis ? { ...H.windowOutside } : loin); }
  if (!suis) { for (let i = 0; i < 2000 && c.memo.emporte !== true; i++) g.attend(5); g.attend(200); }
  else { for (let i = 0; i < 2000 && c.discovery.stage !== 'trouve'; i++) { const p = { ...g.moi().pos }; g.attend(5); } for (let i = 0; i < 300 && c.memo.emporte !== true; i++) { g.moi().hp = g.moi().stats.maxHp; g.joue(1); if (!g.S.mission || g.S.mission.outcome) break; } }
  g.montre(c); g.propre(c);
  dit(c.discovery.stage === 'trouve', `découvert au bout de ${Math.round(((c.steps.find((s) => s.what === 'trouve')?.at) ?? 0) - c.at)} s`);
  dit(g.S.crime.calls.every((x) => !Q.isUpstairs(x.pos)), 'secours devant la porte');
  dit(c.memo.emporte === true && !g.S.npc.bodies.some((x) => x.id === b?.id), 'le corps est emporté', `${g.S.mission?.outcome} ${JSON.stringify(g.S.crime.calls.map((x) => [x.kind, x.status]))}`);
  dit(!CRIME.isNamed(c) && c.memo.vu !== true, 'sans témoin, sans nom'); }
oublie?.(file); console.log(fautes ? `\n${fautes} ECHEC` : '\nTOUT PASSE'); process.exit(fautes ? 1 : 0);
