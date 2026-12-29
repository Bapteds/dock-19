// Prise des Cytises jouée sans écran : qui touche les secours ? node tirs.mjs [graines] [regle]
import { ROOT, charge, oublie } from '/Users/baptiste/Desktop/game-solo/tools/check-ville.mjs';
const BASE = process.argv[3] ?? ROOT, src = (p) => JSON.stringify(`${BASE}src/core/${p}`), N = +(process.argv[2] ?? 12);
const { ville: V, file } = await charge({ plus: `export * as JEU from ${src('sim.ts')}; export * as TYPES from ${src('types.ts')}; export * as Q from ${src('query.ts')}; export * as ECO from ${src('economy/index.ts')}; export { PLAYER } from ${JSON.stringify(`${BASE}src/data/index.ts`)}; export * as LEMONDE from ${src('world/index.ts')};` });
const { JEU, TYPES, Q, ECO, PLAYER, LEMONDE: W } = V, map = W.getMap(), RUE = 'terrasses_prise_cytises', zone = Q.rectCenter(map.streets[RUE].captureZone);
PLAYER.followersMax = 5; const loin = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), bilan = {}, bruit = (t) => 1.1 * Math.sin(t * 12.9898); const joueur = {}; let total = 0, touches = {};
for (let g = 1; g <= N; g++) {
  const S = JEU.createNewGame(g), ctx = JEU.createContext(S, 0), sim = JEU.createSim(S); S.phone.nextIncidentAt = Infinity; for (const u of ['prise_rue', RUE]) if (!S.unlocks.includes(u)) S.unlocks.push(u);
  while (S.men.length < 5) { const c = structuredClone(S.men[0]); c.id = S.nextId++; S.men.push(c); } const tous = [...S.men, S.player.man];
  const armes = ['pm', 'pistolet', 'fusil_pompe', 'pistolet', 'fusil_pompe', g % 2 ? 'pistolet' : 'pm'];
  tous.forEach((m, i) => { for (const k of Object.values(m.skills)) k.level = 8; m.injury = null; for (const [slot, base] of [['arme', armes[i]], ['protection', 'gilet']]) { const it = ECO.createItem(ctx, base, 'commun'); ECO.addItem(ctx, it); m.equipment[slot] = it.id; } });
  sim.dispatch({ type: 'enter_city', streetId: map.hideout.streetId, followerIds: S.men.map((m) => m.id) }); let ev = sim.update(0.05 + 1e-9); for (const e of ev) if (e.type === 'command_rejected') console.log('refus', JSON.stringify(e));
  const eq = () => S.mission?.units.filter((u) => u.faction === 'equipe') ?? [], moi = () => eq().find((u) => u.manId === TYPES.PLAYER_ID);
  for (let i = 0; i < 4; i++) sim.update(0.05 + 1e-9);
  eq().forEach((u, i) => { u.weapon.reserve = 400; u.pos = { x: zone.x - 22 + (i % 3) * 1.3, z: zone.z + 6 + Math.floor(i / 3) * 1.3 }; u.prevPos = { ...u.pos }; u.path = []; });
  const journal = []; let vise = null, vu = 0, mort = null;
  for (let t = 0; t < 20 * 200; t++) { const m = moi(); if (!m || m.life !== 'actif') { mort = t / 20; break; } if (t % 100 === 0) for (const u of eq()) { u.hp = Math.max(u.hp, u.stats.maxHp * 0.8); u.weapon.reserve = 400; }
    const foe = S.mission.units.filter((u) => u.faction === 'gang' && u.life === 'actif' && u.visible && loin(u.pos, m.pos) < 22).sort((a, b) => loin(a.pos, m.pos) - loin(b.pos, m.pos))[0];
    const d = loin(zone, m.pos), va = !foe && d > 3 ? { x: (zone.x - m.pos.x) / d, z: (zone.z - m.pos.z) / d } : { x: 0, z: 0 };
    // Une souris a du retard : il tire là où l'homme était, et un instant de trop.
    if (foe && t % 8 === 0) vise = { p: { x: foe.pos.x + bruit(t), z: foe.pos.z + bruit(t + 7) }, t };
    const tir = vise && t - vise.t < 40 ? vise.p : null;
    if (t % 3 === 0) sim.dispatch({ type: 'player_intent', intent: { move: va, aim: tir, run: false, crouch: !!tir, aiming: !!tir, attack: !!tir && t % 12 < 6 } });
    // Avant le pas : qui sont-ils ?
    const avant = new Map(S.mission.units.map((u) => [u.id, { nom: u.manId === TYPES.PLAYER_ID ? 'JOUEUR' : `${u.faction}/${u.enemy ?? u.weapon.id}/${u.ai?.role ?? '-'}/${u.ai?.mode ?? '-'}`, role: u.ai?.role, ordre: u.order?.type }]));
    const autos = new Map(S.crime.calls.map((k) => [k.vehicleId, k.kind])); const police = S.crime.calls.map((k) => k.kind);
    ev = sim.update(0.05 + 1e-9);
    for (const e of ev) { if (e.type === 'shot' && avant.get(e.shooterId)?.nom === 'JOUEUR') { const c = avant.get(e.targetId), k = `JOUEUR tire sur ${e.targetId === null ? 'un point' : c?.nom.split('/').slice(0, 2).join('/')}${c?.role === 'secours' ? ' (secours)' : ''}`; joueur[k] = (joueur[k] ?? 0) + 1; } if ((e.type === 'unit_hit' && avant.get(e.unitId)?.role === 'secours') || (e.type === 'vehicle_hit' && autos.has(e.vehicleId) && e.vehicleId !== null)) { const par = avant.get(e.attackerId)?.nom ?? 'inconnu', tirs = ev.filter((s) => s.type === 'shot' && s.shooterId === e.attackerId); const k = `${par.split('/').slice(0, 2).join('/')} -> ${e.type === 'unit_hit' ? avant.get(e.unitId).nom.split('/')[1] : `voiture ${autos.get(e.vehicleId)}`} : ${tirs.length ? tirs.map((s) => (s.targetId === null ? `vers un point${s.suppressive ? ', appui' : ''}` : s.targetId === e.unitId ? 'VISE' : 'perdue')).join() : 'sans tir'}`; touches[k] = (touches[k] ?? 0) + 1; }
      if (e.type === 'emergency_attacked') { total++; vu++; console.log(`graine ${g}, ${(t / 20).toFixed(1)} s : attaqués ${e.kind}`); for (const o of ev) if (['shot', 'unit_hit', 'vehicle_hit', 'melee', 'vehicle_crashed', 'fire_started', 'vehicle_exploded', 'unit_run_over'].includes(o.type)) { const qui = avant.get(o.shooterId ?? o.attackerId), sur = avant.get(o.targetId ?? o.unitId); console.log(`     ${o.type} par ${qui?.nom} (${qui?.ordre}) sur ${o.vehicleId !== undefined ? `voiture ${autos.get(o.vehicleId) ?? '-'}` : sur?.nom} ${o.type === 'shot' ? `cible ${o.targetId} ${JSON.stringify(o.aim)} appui ${o.suppressive} impacts ${o.impacts.map((i) => `${i.surface}:${avant.get(i.unitId)?.nom ?? ''}`).join(' ')}` : ''}`); } } } }
  console.log(`graine ${g} : ${mort === null ? 'debout' : `tombé à ${mort} s`}, attaques ${vu}, appels ${[...new Set(S.crime.calls.map((k) => k.kind))]}, rue ${S.streets[RUE]?.owner}`);
}
console.log('\ntouchés :'); for (const [k, n] of Object.entries(touches).sort((a, b) => b[1] - a[1])) console.log(`  ${n} x ${k}`); console.log(joueur, 'sanctions', total); oublie?.(file); process.exit(0);
