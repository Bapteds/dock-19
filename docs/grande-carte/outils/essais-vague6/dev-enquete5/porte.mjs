import { ROOT, charge } from './charge.mjs'; const src = (p) => JSON.stringify(`${ROOT}src/core/${p}`);
const { ville: V } = await charge({ plus: `export * as JEU from ${src('sim.ts')}; export * as TYPES from ${src('types.ts')}; export * as Q from ${src('query.ts')}; export * as CRIME from ${src('crime/index.ts')}; export * as DEC from ${src('crime/discover.ts')}; export * as NAPPE from ${src('world/sheet.ts')};` });
const { JEU, TYPES, CRIME, DEC, NAPPE } = V, map = V.MONDE.getMap(), loin = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const VEN = {}, marche = 'vieille_bloc_ville_60';
for (const [nom, id] of [['banque', map.sites.find((s) => s.id === 'coffre_banque').towerId], ['marché couvert', marche], ['immeuble', 'ancienne_bloc_ville_8']]) {
  const S = JEU.createNewGame(5), sim = JEU.createSim(S), joue = (s) => { for (let i = 0; i < s * 20; i++) sim.update(0.05 + 1e-9); }, moi = () => S.mission.units.find((u) => u.manId === TYPES.PLAYER_ID), tower = map.towers.find((t) => t.id === id);
  if (!tower) { console.log(nom, 'introuvable', id); continue; }
  S.time.now += 900; sim.dispatch({ type: 'enter_city', streetId: map.hideout.streetId, followerIds: [] }); joue(0.1); S.phone.nextIncidentAt = Infinity; (S.homes.towers ??= {})[id] = { brokenUntil: S.time.now + 1e5 };
  moi().pos = { ...tower.door }; moi().prevPos = { ...tower.door }; joue(0.2); let non = null; sim.dispatch({ type: 'take_floor', towerId: id, floor: 0, by: 'porte' }); non = sim.update(0).find((e) => e.type === 'command_rejected')?.reason; joue(0.5);
  const plan = NAPPE.sheetLayout(tower, 0), at = { ...moi().pos }, ctx = JEU.createContext(S, 0.05); const cid = CRIME.openCase(ctx, { kind: 'agression', pos: { ...at }, buildingId: null, victim: null, bodyId: null, byPlayer: false, manIds: [], seen: false, heatPaid: false }), c = S.crime.cases.find((x) => x.id === cid); DEC.found(ctx, c, null, 'Trouvé.');
  const vus = new Map(), partis = new Map(), t0 = S.time.now; let lignes = [];
  for (let i = 0; i < 20 * 420; i++) { sim.update(0.05 + 1e-9); S.police.heat = 0; S.police.level = 0; const ids = S.crime.calls.flatMap((k) => k.unitIds.map((u) => [u, k.kind])); for (const [u, kind] of ids) { const x = S.mission?.units.find((o) => o.id === u); if (x && x.pos.level !== undefined && !vus.has(u)) { vus.set(u, x); lignes.push(`${kind} entre à ${(S.time.now - t0).toFixed(1)} s, à ${loin(x.pos, plan.exit.at).toFixed(1)} m de la porte et ${loin(x.pos, plan.lift.at).toFixed(1)} m de l'ascenseur`); } }
    for (const [u, x] of vus) if (!partis.has(u)) { const y = S.mission?.units.find((o) => o.id === u); if (y && y.pos.level !== undefined) x.der = { ...y.pos }; else if (x.der) { partis.set(u, 1); lignes.push(`   ressort à ${(S.time.now - t0).toFixed(1)} s, de ${loin(x.der, plan.exit.at).toFixed(1)} m de la porte, ${loin(x.der, plan.lift.at).toFixed(1)} m de l'ascenseur`); } } }
  console.log(`${nom} (${id})${non ? ' refus ' + non : ''} : porte et ascenseur à ${loin(plan.exit.at, plan.lift.at).toFixed(1)} m\n  ${lignes.join('\n  ') || 'PERSONNE'}`);
}
process.exit(0);
