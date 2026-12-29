// Secours sous les tirs, en vrai jeu. node feu.mjs [voir]
import { ROOT, charge, oublie } from '/Users/baptiste/Desktop/game-solo/tools/check-ville.mjs';
const src = (p) => JSON.stringify(`${process.argv[2] ?? ROOT}src/core/${p}`), voir = process.argv.includes('voir');
const { ville: V, file } = await charge({ plus: `export * as JEU from ${src('sim.ts')}; export * as TYPES from ${src('types.ts')}; export * as Q from ${src('query.ts')}; export * as CRIME from ${src('crime/index.ts')}; export * as OUV from ${src('crime/open.ts')}; export * as DEC from ${src('crime/discover.ts')}; export * as ECO from ${src('economy/index.ts')}; export * as DEG from ${src('traffic/damage.ts')}; export * as LEMONDE from ${src('world/index.ts')}; export * as NAIT from ${src('world/spawn.ts')};` });
const { JEU, TYPES, Q, CRIME, OUV, DEC, NAIT, ECO, DEG, LEMONDE: W } = V, map = W.getMap(); let fautes = 0;
const dit = (ok, t, d = '') => { if (!ok) fautes++; console.log(`${ok ? 'ok   ' : 'ECHEC'} ${t}${!ok && d ? ` : ${d}` : ''}`); };
const loin = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const cyt = map.streets.terrasses_prise_cytises, zone = cyt ? { x: cyt.captureZone.cx + cyt.captureZone.w / 2, z: cyt.captureZone.cz + cyt.captureZone.d / 2 } : map.hideout.vehicleSpawn.pos;
console.log('lieu', cyt ? 'cytises' : 'planque', zone);
function neuf(seed, at) {
  const S = JEU.createNewGame(seed), sim = JEU.createSim(S), ev = []; S.time.now += 300;
  const joue = (s) => { for (let i = 0; i < s * 20; i++) ev.push(...sim.update(0.05 + 1e-9)); };
  sim.dispatch({ type: 'enter_city', streetId: map.hideout.streetId, followerIds: S.men.slice(0, 1).map((m) => m.id) }); joue(0.1); S.phone.nextIncidentAt = Infinity;
  const moi = () => S.mission?.units.find((u) => u.manId === TYPES.PLAYER_ID);
  const pose = (u, p) => { u.pos = { ...p }; u.prevPos = { ...p }; u.path = []; u.order = null; };
  pose(moi(), at); joue(1);
  const ctx = JEU.createContext(S, 0.05), id = CRIME.openCase(ctx, { kind: 'meurtre', pos: { ...at }, buildingId: null, victim: { name: 'Un homme', personId: null }, bodyId: null, byPlayer: false, manIds: [], seen: false, heatPaid: false });
  const c = S.crime.cases.find((x) => x.id === id); DEC.found(ctx, c, null, 'Trouvé.');
  // Un tir : l'événement du combat, lu par l'enquête comme en jeu.
  const tire = () => { const x = JEU.createContext(S, 0.05); x.emit({ type: 'shot', shooterId: -5, faction: 'gang', from: { x: at.x + 3, z: at.z }, aim: { ...at }, targetId: null, impacts: [], noise: 1, weapon: 'pistolet' }); const t = S.time.tick; S.time.tick = t + 1; CRIME.stepCrime(x); S.time.tick = t; };
  const suit = () => S.crime.calls.map((k) => ({ k, gens: k.unitIds.map((i) => S.mission?.units.find((u) => u.id === i)).filter((u) => u && u.life === 'actif'), auto: S.traffic.vehicles.find((v) => v.id === k.vehicleId) }));
  return { S, sim, ev, joue, moi, pose, c, tire, suit, at };
}
const montre = (g) => { if (voir) for (const s of g.c.steps) console.log(`       ${Math.round(s.at - g.c.at)} s  ${s.what} : ${s.text}`); };
const vie = (g) => { if (!g.gang && g.S.mission) g.S.mission.units = g.S.mission.units.filter((u) => u.faction !== 'gang'); const u = g.moi(); if (u) { u.hp = u.stats.maxHp; } g.S.police.heat = 0; g.S.police.level = 0; };


// Le vrai jeu jusqu'à l'arrivée d'un équipage à pied, puis un geste ; on lit la sanction. En fin : mise à jour du quartier.
const REP = (S) => JSON.stringify(Object.values(S.districts ?? S.city?.districts ?? {}).map((d) => d.reputation));
let vus = [];
function scene(seed, kind) { const g = neuf(seed, zone), arme = (u) => { u.weapon.id = 'pistolet'; u.weapon.magSize = 12; u.weapon.ammo = 12; u.weapon.reserve = 99; };
  const homme = g.S.mission.units.find((u) => u.faction === 'equipe' && u.manId !== TYPES.PLAYER_ID); if (homme) g.pose(homme, { x: zone.x + 60, z: zone.z });
  let q = null; vus = []; for (let s = 0; s < 400 && !q; s++) { vie(g); g.joue(1); if (homme) { homme.path = []; homme.order = null; } if (s % 40 === 0) vus.push(g.suit().map(({ k, gens, auto }) => `${k.kind}:${k.status}:${gens.length}:${!!auto}`).join()); q = g.suit().find(({ k, gens, auto }) => k.kind === kind && k.status === 'sur_place' && (auto || kind !== 'ambulance') && gens.some((u) => u.vehicleId === null)); }
  if (!q) return null; const u = q.gens.find((x) => x.vehicleId === null); arme(g.moi()); if (homme) arme(homme); g.ev.length = 0; g.rep = REP(g.S); return { ...g, homme, k: q.k, u, auto: q.auto, equipe: q.gens }; }
const libre = (p, r) => { for (let a = 0; a < 6.28; a += 0.3) { const c = Q.toCell({ x: p.x + Math.sin(a) * r, z: p.z + Math.cos(a) * r }), q = Q.cellCenter(c); if (W.isWalkable(sc.S, map, c) && W.lineOfSight(sc.S, map, q, p)) return q; } return { x: p.x + r, z: p.z }; };
let sc;
function bilan(nom, attendu, detail = '') { const a = sc.ev.filter((e) => e.type === 'emergency_attacked'), touche = sc.ev.filter((e) => (e.type === 'unit_hit' && sc.equipe.some((u) => u.id === e.unitId)) || (e.type === 'vehicle_hit' && e.vehicleId === sc.k.vehicleId)).length, r = sc.ev.filter((e) => e.type === 'reputation_changed' && e.cause === 'secours').length;
  dit((a.length > 0) === attendu && (a.length <= 1), `${nom} : ${a.length ? 'sanction' : 'rien'} (touches ${touche}, réputation secours ${r}, recherche ${Math.round(sc.S.police.heat)})${detail}`, attendu ? 'sanction attendue' : 'aucune attendue'); }
const vise = (at, s, quoi = {}) => { for (let i = 0; i < s * 20; i++) { sc.sim.dispatch({ type: 'player_intent', intent: { move: { x: 0, z: 0 }, aim: at(), run: false, crouch: false, aiming: true, attack: i % 16 < 6, ...quoi } }); sc.ev.push(...sc.sim.update(0.05 + 1e-9)); } };
const essai = (seed, kind, f) => { sc = scene(seed, kind); if (!sc) return dit(false, `${kind} jamais sur place`, vus.join(' ')); f(); };
for (const kind of ['ambulance', 'technique', 'inspecteur']) essai(5, kind, () => { sc.pose(sc.moi(), libre(sc.u.pos, 5)); vise(() => ({ ...sc.u.pos }), 1.5); bilan(`le joueur tire sur un de : ${kind}`, true); });
essai(5, 'ambulance', () => { sc.pose(sc.moi(), libre(sc.auto.pos, 7)); vise(() => ({ ...sc.auto.pos }), 2); console.log(JSON.stringify(sc.ev.filter((e) => ['shot','vehicle_hit'].includes(e.type)).map((e) => [e.type, e.targetId ?? e.vehicleId, e.aim ?? e.damage])), sc.k.vehicleId, sc.auto.pos, sc.moi().pos, sc.S.mission.units.filter((u) => u.faction !== 'civil').map((u) => [u.faction, u.life, u.ai?.role, Math.round(u.pos.x), Math.round(u.pos.z)].join('/')).join(' '), sc.S.mission.units.filter((u) => u.id === (sc.ev.find((e) => e.type === 'shot')?.targetId)).map((u) => [u.faction, u.ai?.role, u.vehicleId]));bilan('le joueur tire sur l\'ambulance', true); });
essai(5, 'ambulance', () => { sc.moi().weapon.id = 'poings'; sc.pose(sc.moi(), libre(sc.u.pos, 0.9)); for (let k = 0; k < 4; k++) { sc.pose(sc.moi(), { x: sc.u.pos.x + 0.8, z: sc.u.pos.z }); vise(() => ({ ...sc.u.pos }), 0.8); } bilan('le joueur frappe un ambulancier', true); });
essai(5, 'police', () => { sc.pose(sc.moi(), libre(sc.u.pos, 5)); vise(() => ({ ...sc.u.pos }), 1.5); bilan('le joueur tire sur un agent de la scène', false, `, agents ${sc.equipe.map((u) => `${u.faction}/${u.ai?.role}`)}`); });
// Événements du combat, posés comme lui les écrit, lus par l'enquête.
const pas = (f) => { const x = JEU.createContext(sc.S, 0.05); f(x); const t = sc.S.time.tick; sc.S.time.tick = t + 1; CRIME.stepCrime(x); sc.S.time.tick = t; sc.ev.push(...x.events); };
const balle = (x, by, faction, targetId, aim) => x.emit({ type: 'shot', shooterId: by, faction, from: { x: aim.x + 6, z: aim.z }, aim: { ...aim }, targetId, impacts: [], noise: 1, weapon: 'pistolet' }), hit = (x, by) => x.emit({ type: 'unit_hit', unitId: sc.u.id, attackerId: by, pos: { ...sc.u.pos }, damage: 5, hpLeft: 50, part: 'torse', blocked: false, weapon: 'pistolet' });
const ennemi = (p) => { const v = NAIT.spawnEnemy(JEU.createContext(sc.S, 0.05), sc.S.mission, 'frappe', 'garde', p, null, p); v.faction = 'gang'; sc.pose(v, p); return v; };
essai(5, 'ambulance', () => { pas((x) => { x.emit({ type: 'vehicle_exploded', vehicleId: -9, pos: { ...sc.u.pos }, radius: 5 }); hit(x, sc.homme.id); hit(x, sc.moi().id); }); bilan('une voiture explose à côté (feu mis par un homme, ou par le joueur)', false); });
essai(5, 'ambulance', () => { const v = ennemi({ x: sc.u.pos.x + 2, z: sc.u.pos.z }); pas((x) => { balle(x, sc.homme.id, 'equipe', v.id, v.pos); hit(x, sc.homme.id); }); bilan('balle perdue d\'un homme', false); pas((x) => { balle(x, sc.moi().id, 'equipe', v.id, v.pos); hit(x, sc.moi().id); }); bilan('balle perdue du joueur', false); });
essai(5, 'ambulance', () => { pas((x) => { balle(x, sc.homme.id, 'equipe', null, sc.u.pos); hit(x, sc.homme.id); }); bilan('un homme tire vers un point sans ordre', false); });
essai(5, 'ambulance', () => { sc.pose(sc.moi(), { x: sc.u.pos.x - 8, z: sc.u.pos.z }); ennemi({ x: sc.u.pos.x + 4, z: sc.u.pos.z + 1 }); pas((x) => { balle(x, sc.moi().id, 'equipe', null, sc.u.pos); hit(x, sc.moi().id); }); bilan('le joueur tire vers un ennemi derrière l\'ambulancier', false); });
essai(5, 'ambulance', () => { pas((x) => { balle(x, -5, 'gang', sc.u.id, sc.u.pos); hit(x, -5); balle(x, -6, 'police', sc.u.id, sc.u.pos); hit(x, -6); }); bilan('tir du gang et de la police', false); });
essai(5, 'ambulance', () => { pas((x) => x.emit({ type: 'thrown', unitId: sc.moi().id, accessory: 'molotov', from: { ...sc.moi().pos }, to: { ...sc.u.pos }, flightTime: 0.8 })); bilan('le joueur leur lance une bouteille', true); });
essai(5, 'ambulance', () => { ennemi({ x: sc.u.pos.x + 2, z: sc.u.pos.z }); pas((x) => x.emit({ type: 'thrown', unitId: sc.moi().id, accessory: 'molotov', from: { ...sc.moi().pos }, to: { ...sc.u.pos }, flightTime: 0.8 })); bilan('bouteille sur un ennemi à côté d\'eux', false); });
essai(5, 'ambulance', () => { const choc = () => pas((x) => x.emit({ type: 'unit_run_over', unitId: sc.u.id, vehicleId: -3, driverId: sc.moi().id, pos: { ...sc.u.pos }, speed: 9 })); choc(); bilan('le joueur en renverse un, une fois', false); sc.S.time.now += 4; choc(); bilan('puis recommence', true); });
// L'ordre d'attaquer un secouriste ou un agent de scène : refusé par le jeu.
essai(5, 'ambulance', () => { sc.pose(sc.homme, { x: sc.moi().pos.x + 1.5, z: sc.moi().pos.z }); sc.homme.order = null; sc.sim.dispatch({ type: 'squad_order', order: 'attaquer', at: null, targetId: sc.u.id }); sc.sim.dispatch({ type: 'order', unitIds: [sc.homme.id], order: { type: 'tirer', targetId: sc.u.id } }); sc.joue(4); console.log('       refus', sc.ev.filter((e) => /rejected|failed/.test(e.type)).map((e) => `${e.type}:${e.reason}`).join(' ')); bilan('ordre donné à un homme de tirer sur un ambulancier', false); });
console.log(fautes ? `\n${fautes} ECHEC` : '\nTOUT PASSE'); oublie?.(file); process.exit(0);
