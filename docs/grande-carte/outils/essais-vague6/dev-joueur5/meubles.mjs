import { ROOT, charge, oublie } from '/Users/baptiste/Desktop/game-solo/tools/check-ville.mjs';
const src = (p) => JSON.stringify(`${ROOT}src/core/${p}`);
const { ville: V, file } = await charge({ plus: `export * as JEU from ${src('sim.ts')}; export * as TYPES from ${src('types.ts')}; export * as Q from ${src('query.ts')}; export * as LIEU from ${src('world/geometry.ts')}; export * as NAPPE from ${src('world/sheet.ts')}; export * as JOUEUR from ${src('player/index.ts')};` });
const { JEU, TYPES, Q, LIEU, NAPPE, JOUEUR, MONDE: W } = V, map = W.getMap();
const S = JEU.createNewGame(31), sim = JEU.createSim(S); sim.dispatch({ type: 'enter_city', streetId: map.hideout.streetId, followerIds: [] }); sim.update(0.1);
const moi = () => S.mission.units.find((u) => u.manId === TYPES.PLAYER_ID); S.player.supplies = ['crochets', 'perceuse', 'sac'];
let flats = 0, meubles = 0, jamais = 0, muets = 0, radio = 0;
for (const tower of map.towers.filter((t) => !t.venue)) for (let f = 1; f <= 12; f++) {
  let plan; try { plan = NAPPE.sheetLayout(tower, f); } catch { break; } if (!plan?.flats?.length || f >= (tower.floors ?? 99)) { if (!plan?.flats?.length) break; }
  S.homes.sheet = { towerId: tower.id, floor: f };
  for (const { id, home, open } of plan.flats) { if (!open) continue; flats++;
    const A = { homeId: id, enteredBy: 'force', enteredAt: 0, searches: [], lock: null, task: null, alarm: 'coupee', radio: false, taken: 0, memo: {} }; S.homes.active = globalThis.modele ? { ...structuredClone(modele), homeId: id } : A;
    const r = home.interior, cells = []; const lvl = 10 + f;
    const libre = (x, z) => { const p = { ...W.fromHome(map, home, { x: x + .5, z: z + .5 }), level: lvl }; return LIEU.isWalkable(S, map, Q.toCell(p)) ? p : null; };
    const D = home.door, vus = new Set(), file2 = []; for (let x = r.cx; x < r.cx + r.w; x++) for (let z = r.cz; z < r.cz + r.d; z++) if (Math.abs(x - D.cx) + Math.abs(z - D.cz) <= 1 && libre(x, z)) { file2.push([x, z]); vus.add(`${x},${z}`); }
    while (file2.length) { const [x, z] = file2.pop(); cells.push(libre(x, z)); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + a, Z = z + b, k = `${X},${Z}`; if (X < r.cx || Z < r.cz || X >= r.cx + r.w || Z >= r.cz + r.d || vus.has(k) || !libre(X, Z)) continue; vus.add(k); file2.push([X, Z]); } }
    for (const m of W.interiorOf(map, id).furniture.filter((x) => x.loot)) { meubles++; const c = W.fromHome(map, home, Q.rectCenter(m.rect)); let ok = 0, e = 0;
      for (const p of cells) { const u = moi(); u.pos = { ...p }; u.prevPos = { ...p }; u.heading = Q.headingTo(p, c); const l = JOUEUR.interactionsOf(S), o = l.find((q) => q.command?.type === 'search_furniture' && q.command.index === m.index); if (!o || o.reason) continue; ok++; const k = JOUEUR.mainOffer(l); if (k === o) e++; else if (k?.command?.type === 'toggle_radio') radio++; }
      if (!ok) { jamais++; console.log(`JAMAIS ${id} ${m.asset} ${m.loot} ${m.index} rect ${JSON.stringify(m.rect)} (${cells.length} cases accessibles)`); } else if (!e) { muets++; console.log(`SOUS T SEULEMENT ${id} ${m.asset} ${m.loot} ${m.index} (${ok} places)`); } } } }
console.log(`${flats} appartements, ${meubles} meubles à butin, ${jamais} jamais, ${muets} jamais sous E, ${radio} places où la radio passe devant le meuble regardé`);
oublie(file);
