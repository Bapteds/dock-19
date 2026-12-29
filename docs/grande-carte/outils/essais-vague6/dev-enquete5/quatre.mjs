// Quatre crimes ordinaires : qui agit, masqué ou non, vu ou non. node quatre.mjs
import { ROOT, charge } from '/private/tmp/claude-501/s/305275674002/scratchpad/dev-enquete5/charge.mjs';
const src = (p) => JSON.stringify(`${ROOT}src/core/${p}`);
const { ville: V } = await charge({ plus: `export * as JEU from ${src('sim.ts')}; export * as TYPES from ${src('types.ts')}; export * as Q from ${src('query.ts')}; export * as CRIME from ${src('crime/index.ts')}; export * as NAIT from ${src('world/spawn.ts')}; export * as LIEU from ${src('world/geometry.ts')};` });
const { JEU, TYPES, Q, CRIME, NAIT, LIEU, MONDE: W } = V, map = W.getMap(), loin = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
let S, sim, fautes = 0; const joue = (s) => { for (let i = 0; i < Math.ceil(s * 20); i++) sim.update(0.05 + 1e-9); };
const moi = () => S.mission?.units.find((u) => u.manId === TYPES.PLAYER_ID), lui = () => S.mission?.units.find((u) => u.faction === 'equipe' && u.manId !== TYPES.PLAYER_ID && u.manId !== null);
const pose = (u, p) => { u.pos = { ...p }; u.prevPos = { ...p }; u.path = []; u.order = null; };
const garde = (ids) => { S.crowd.walkers = []; S.mission.units = S.mission.units.filter((u) => u.faction === 'equipe' || ids.includes(u.id)); S.police.heat = 0; S.police.level = 0; };
const evenements = (...l) => { const x = JEU.createContext(S, 0.05); for (const e of l) x.emit(e); const t = S.time.tick; S.time.tick = t + 1; CRIME.stepCrime(x); S.time.tick = t; };
const ordre = (u, o) => { sim.dispatch({ type: 'order', unitIds: [u.id], order: o }); joue(0.05); };
const base = map.streets.rue_acacias ? Q.rectCenter(map.streets.rue_acacias.band) : map.hideout.vehicleSpawn.pos;
const CAS = [['moi nu, vu', 'moi', false, true], ['moi masqué, vu', 'moi', true, true], ['moi nu, pas vu', 'moi', false, false], ['mon homme nu, moi masqué à côté, vu', 'lui', true, true], ['mon homme nu, moi nu mais loin, vu', 'lui', false, true]];
function debut(g, qui, masque) {
  S = JEU.createNewGame(g); S.time.now += 600; sim = JEU.createSim(S); sim.dispatch({ type: 'enter_city', streetId: map.hideout.streetId, followerIds: S.men.filter((m) => m.id !== TYPES.PLAYER_ID).slice(0, 1).map((m) => m.id) }); joue(0.1); S.phone.nextIncidentAt = Infinity; S.player.masked = masque;
  const at = LIEU.freeSpot(S, map, base, base), autre = LIEU.freeSpot(S, map, { x: base.x + (masque ? 3 : 70), z: base.z + (masque ? 0 : 40) }, base);
  if (qui === 'moi') { pose(moi(), at); pose(lui(), LIEU.freeSpot(S, map, { x: base.x + 70, z: base.z + 40 }, base)); } else { pose(lui(), at); pose(moi(), autre); }
  joue(0.2); return qui === 'moi' ? moi() : lui();
}
const nait = (type, p) => { const x = JEU.createContext(S, 0.05); return NAIT.spawnEnemy(x, S.mission, type, 'civil', p, null, base); };
const corps = (mortel) => (qui, masque, vu, g) => {
  const a = debut(g, qui, masque), v = nait('passant', { x: a.pos.x + 1.5, z: a.pos.z }), t = vu ? nait('passant', LIEU.freeSpot(S, map, { x: a.pos.x - 6, z: a.pos.z + 3 }, a.pos)) : null, ids = [v.id, ...(t ? [t.id] : [])];
  garde(ids); a.weapon.id = mortel ? 'pistolet' : 'poings'; a.weapon.ammo = 12; a.weapon.magSize = 12; if (mortel) v.hp = 1; else v.hp = 20; const lieu = { ...v.pos }, lieuT = t && { ...t.pos };
  if (qui === 'lui') { v.life = mortel ? 'mort' : 'a_terre'; v.hp = mortel ? 0 : 10; if (t) S.crime.memo[`temoin_${t.id}`] = Math.round(S.time.now); evenements({ type: mortel ? 'unit_died' : 'unit_down', unitId: v.id, faction: 'civil', killerId: a.id, killerFaction: 'equipe', pos: { ...v.pos } }); }
  for (let k = 0; k < 60 && v.life === 'actif'; k++) { if (loin(v.pos, a.pos) > 1.6) { pose(v, { x: a.pos.x + 1.2, z: a.pos.z }); } if (t && k < 10) { pose(t, lieuT); t.heading = Math.atan2(a.pos.x - t.pos.x, a.pos.z - t.pos.z); } if (qui === 'moi') { sim.dispatch({ type: 'player_intent', intent: { move: { x: 0, z: 0 }, aim: { ...v.pos }, run: false, crouch: false, aiming: true, attack: k % 2 === 0 } }); joue(0.3); } else { ordre(a, { type: 'attaquer', targetId: v.id }); joue(0.4); } garde(ids); }
  if (qui === 'moi') sim.dispatch({ type: 'player_intent', intent: { move: { x: 0, z: 0 }, aim: null, run: false, crouch: false, aiming: false, attack: false } }); a.order = null; a.weapon.id = 'poings';
  if (mortel && v.life === 'a_terre') { v.hp = 0; }
  for (let k = 0; k < 40; k++) { joue(0.5); garde(ids); if (dossier()?.memo.vu) break; }
  // Il appelle : l'événement que `ai` envoie.
  if (t && !dossier()?.memo.vu) { S.crime.memo[`temoin_${t.id}`] = Math.round(S.time.now); evenements({ type: 'witness_reported', unitId: t.id, pos: { ...lieu } }); }
};
const dossier = () => S.crime.cases.find((c) => c.byPlayer);
const CRIMES = {
  meurtre: corps(true), agression: corps(false),
  'vol de voiture': (qui, masque, vu, g) => { const a = debut(g, qui, masque); const v = S.traffic.vehicles.find((x) => !x.pos.level); if (!v) throw Error('pas de voiture'); garde([]); evenements({ type: 'vehicle_boarded', vehicleId: v.id, unitId: a.id, seat: 0, stolen: true, seen: vu, pos: { ...a.pos } }); },
  cambriolage: (qui, masque, vu, g) => { const a = debut(g, qui, masque), h = map.homes.find((x) => x.kind !== 'commerce' && !x.towerId); pose(a, h.doorOutside); if (qui === 'lui' && masque) pose(moi(), LIEU.freeSpot(S, map, { x: h.doorOutside.x + 2, z: h.doorOutside.z }, h.doorOutside));
    if (!S.crowd.walkers.length) joue(5); const w = vu ? structuredClone(S.crowd.walkers[0]) : null; garde([]); evenements({ type: 'home_entered', homeId: h.id, way: 'force', unitId: a.id }, { type: 'home_left', homeId: h.id, taken: 2 });
    if (w) { w.pos = { x: h.doorOutside.x + 4, z: h.doorOutside.z }; w.personId = null; S.crowd.walkers = [w]; S.crime.memo[`temoin_${w.id}`] = Math.round(S.time.now); evenements({ type: 'crowd_reported', walkerId: w.id, pos: { ...w.pos } }); } },
};
let g = 300;
for (const crime of Object.keys(CRIMES)) for (const [nom, qui, masque, vu] of CAS) {
  const mal = []; let f = null;
  try {
    for (let e = 0; e < 5; e++) { CRIMES[crime](qui, masque, vu, g++); f = dossier(); if (!vu || f?.memo.vu) break; }
    if (!f) { if (crime === 'vol de voiture' && !vu) { console.log(`${crime}, ${nom} : aucune affaire, personne ne l'a vu (règle d'avant)`); continue; } mal.push('AUCUNE ENQUÊTE'); throw 0; }
    if (vu && !f.memo.vu) mal.push('le témoin n\'a rien dit');
    let jugeable = false; for (let i = 0; i < 5000 && !['classe', 'mandat', 'juge'].includes(f.status); i++) { joue(1); if (S.mission) { S.police.heat = 0; S.police.level = 0; { if (i === 1) for (const u of S.mission.units) if (u.faction === 'equipe' && u.vehicleId === null) pose(u, Q.rectCenter(map.hideout.entrance)); if (i === 5) sim.dispatch({ type: 'leave_city', manIds: [], itemId: null }); } } jugeable ||= CRIME.chargeable(S).includes(f.id) || CRIME.pettyFiles(S).includes(f.id); }
    const noms = f.suspects.map((s) => (s.isPlayer ? 'TOI' : s.name)), toi = noms.includes('TOI');
    console.log(`${crime}, ${nom} : ${f.status}, avancement ${f.progress}, suspects ${noms.join(', ') || 'aucun'}${toi ? ` (${f.memo.nomme}${jugeable ? ', jugé si arrêté' : ''})` : ''} ; ${f.clues.filter((k) => k.kind === 'temoin').map((k) => k.label).join(' ; ') || 'aucun témoin'} ; « ${f.steps.at(-1).text} »`);
    if (vu && qui === 'moi' && !masque && !toi) mal.push('vu à visage nu, jamais nommé'); if (toi && (qui === 'lui' || masque)) mal.push('NOMMÉ À TORT'); if (toi && !vu && crime === 'agression') console.log('       (la victime, vivante, l\'a vu)'); else if (toi && !vu) mal.push('NOMMÉ SANS TÉMOIN');
  } catch (e) { if (e !== 0) mal.push(e.stack.split('\n').slice(0, 3).join(' ')); }
  if (mal.length) { fautes++; console.log(`ECHEC ${crime}, ${nom} : ${mal.join(' ; ')}`); }
}
console.log(fautes ? `\n${fautes} ECHEC` : '\nTOUT PASSE'); process.exit(0);
