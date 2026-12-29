import { ROOT, charge } from './check-ville.mjs';
const src = (p) => JSON.stringify(`${ROOT}src/core/${p}`);
const { ville: V } = await charge({ plus: `export * as JEU from ${src('sim.ts')}; export * as TYPES from ${src('types.ts')}; export * as Q from ${src('query.ts')}; export * as LIEU from ${src('world/geometry.ts')}; export * as NAPPE from ${src('world/sheet.ts')}; export * as FAITS from ${src('world/home/facts.ts')}; export * as HEURE from ${src('city/clock.ts')}; export * as HOTE from ${src('npc/host.ts')}; export * as AMIS from ${src('phone/friends.ts')}; export * as LIENS from ${src('phone/bonds.ts')}; export * as LU from ${src('phone/read.ts')}; export * as LOGE from ${src('world/venue/facts.ts')};` });
const { JEU, TYPES, Q, LIEU, NAPPE, FAITS, AMIS, LIENS, LU, LOGE, MONDE: W } = V, map = W.getMap(), id = 'terrasses_tour_place/2/b', home = W.homeById(map, id), tower = NAPPE.towerById(map, home.towerId);
let S, sim, fautes = 0; const dit = (ok, t, d = '') => { if (!ok) fautes++; console.log(ok ? 'ok   ' : 'ECHEC', t, ok ? '' : d); };
const joue = (s) => { const all = []; for (let i = 0; i < s * 20; i++) all.push(...sim.update(0.05 + 1e-9)); return all; };
const moi = () => S.mission.units.find((u) => u.manId === TYPES.PLAYER_ID), pose = (u, p) => { u.pos = { ...p }; u.prevPos = { ...p }; u.path = []; u.order = null; };
const refus = (c) => { sim.dispatch(c); return sim.update(0.05).find((e) => e.type === 'command_rejected')?.reason ?? null; };
const offres = () => W.homeInteractions(S).concat(W.floorInteractions(S, moi())).map((o) => o.label + (o.reason ? ` (${o.reason})` : ''));
const marche = (p, s) => { sim.dispatch({ type: 'order', unitIds: [moi().id], order: { type: 'aller', to: p, run: false } }); return joue(s); };
const dans = (x, y) => W.fromHome(map, home, { x: x + 0.5, z: y + 0.5 });
for (const cas of ['simple', 'vole', 'reste']) {
  console.log('---', cas);
  S = JEU.createNewGame(5); sim = JEU.createSim(S);
  sim.dispatch({ type: 'enter_city', streetId: map.hideout.streetId, followerIds: [] }); joue(0.2); S.phone.nextIncidentAt = Infinity; moi().weapon.id = 'poings';
  const ctx = JEU.createContext(S, 0.05), contact = LIENS.learnNumber(ctx, { type: 'ami', friendId: 'boxeuse' }); AMIS.befriend(ctx, 'boxeuse');
  const ami = S.phone.friends.find((f) => f.id === 'boxeuse'); contact.relation = 80; ami.memo.ou = id; ami.memo.bar = S.time.now + 900;
  pose(moi(), tower.door); joue(0.2); for (let i=0;i<900&&!(V.HEURE.clockOf(S.time.now).hour>=15&&V.HEURE.clockOf(S.time.now).hour<16);i++) S.time.now+=5; { const n = refus({ type: 'take_floor', towerId: tower.id, floor: 0, by: 'porte' }); ami.memo.bar = S.time.now + 900; dit(!n, 'dans le hall', n); }
  const etage = (n, by) => { const p = NAPPE.sheetOf(S, map).plan; pose(moi(), W.passageOf(tower, p, by)); return refus({ type: 'take_floor', towerId: tower.id, floor: n, by }); };
  dit(!etage(2, 'ascenseur'), 'au 2e');
  pose(moi(), home.doorOutside); let ev = joue(3);
  console.log('    hôte', V.HOTE.hostReady(S,'boxeuse',id), V.HEURE.clockOf(S.time.now).hour.toFixed(1), JSON.stringify(ami.memo));
  console.log('    invité', LU.isInvited(S, id), 'actif', JSON.stringify(S.homes.active && { h: S.homes.active.homeId, e: S.homes.active.enteredBy, a: S.homes.active.alarm }), 'offres', offres().join(' | '));
  dit(LU.isInvited(S, id) && !offres().some((l) => /Crocheter|Forcer|couter/.test(l)), 'invité : ni crocheter, ni forcer, ni écouter');
  const p = home.interior, coeur = W.passageOf ? W.fromHome(map, home, { x: Math.max(p.cx, Math.min(p.cx + p.w - 1, home.door.cx)) + 0.5, z: Math.max(p.cz, Math.min(p.cz + p.d - 1, home.door.cz)) + 0.5 }) : null;
  const va = (a) => { const q = LIEU.findPath(S, map, moi().pos, a); return !!q && Math.hypot((q.at(-1) ?? moi().pos).x - a.x, (q.at(-1) ?? moi().pos).z - a.z) < 1; };
  dit(va(coeur), 'la porte est ouverte : il peut entrer à pied'); pose(moi(), coeur); ev = joue(3);
  dit(W.inHome(map, home, moi().pos) && ami.memo.visiteA !== undefined, 'il est chez elle, la visite commence', JSON.stringify(ami.memo));
  const gens = () => S.mission.units.filter((u) => u.faction === 'civil' && W.inHome(map, home, u.pos) && u.life === 'actif').map((u) => [u.name, S.npc.minds[u.id]?.mode].join(':'));
  console.log('    gens', gens().join(', ')); dit(!FAITS.isOwned(S, id), 'ce n\'est pas chez lui : un vol y est un vol');
  if (cas === 'simple') {
    let k = 0; for (; k < 400 && ami.memo.finA === undefined; k++) joue(1); console.log('    fin après', k, 's', JSON.stringify(ami.memo), S.police.heat);
    dit(k < 400 && !LU.isInvited(S, id) && va(home.doorOutside), 'la visite finie, la porte le laisse sortir'); joue(20); dit(va(home.doorOutside), 'même 20 s plus tard');
  } else if (cas === 'vole') {
    const f = W.interiorOf(map, id).furniture.find((x) => x.loot); let place = null;
    for (let x = f.rect.cx - 1; x <= f.rect.cx + f.rect.w && !place; x++) for (let z = f.rect.cz - 1; z <= f.rect.cz + f.rect.d && !place; z++) { const q = dans(x, z); if (LIEU.isWalkable(S, map, { ...Q.toCell(q), level: q.level }) && va(q)) place = q; }
    pose(moi(), place); const non = refus({ type: 'search_furniture', index: f.index }); dit(!non, 'il fouille chez elle', non); ev = joue(12); console.log('    après', JSON.stringify(ami.memo), gens().join(', '), 'butin', S.homes.active?.taken, ev.filter((e) => /call|mind_changed|demand/.test(e.type)).length);
    for (const g of S.homes.active?.searches.flatMap((s) => s.goods) ?? []) sim.dispatch({ type: 'take_good', index: f.index, goodId: g.id }); joue(0.2);
  } else { S.homes.sheet.revision++; delete ami.memo.accueil; ami.memo.finA = S.time.now; joue(2); dit(va(home.doorOutside), 'invitation retirée d\'un coup : il peut sortir'); }
  pose(moi(), home.doorOutside); joue(1); pose(moi(), NAPPE.sheetOf(S, map).plan.stairs.at); ev = joue(6);
  dit(!va(coeur), 'sorti : la porte s\'est refermée'); dit(S.homes.active === null, 'plus rien d\'ouvert'); console.log('    ', JSON.stringify(ev.filter((e) => e.type === 'home_left')), 'affaires', S.crime.cases.length, 'repos', W.homeState(S, id).restUntil, 'heat', S.police.heat);
}
console.log(fautes ? `${fautes} ECHEC` : 'TOUT PASSE'); process.exit(0);
