import { ROOT, charge, oublie } from '/Users/baptiste/Desktop/game-solo/tools/check-ville.mjs';
const src = (p) => JSON.stringify(`${ROOT}src/core/${p}`);
const { ville: V, file } = await charge({ plus: `export * as JEU from ${src('sim.ts')}; export * as TYPES from ${src('types.ts')}; export * as Q from ${src('query.ts')}; export * as LIEU from ${src('world/geometry.ts')}; export * as NAPPE from ${src('world/sheet.ts')}; export * as JOUEUR from ${src('player/index.ts')};` });
const { JEU, TYPES, Q, LIEU, NAPPE, JOUEUR, MONDE: W } = V, map = W.getMap();
let S, sim; const moi = () => S.mission.units.find((u) => u.manId === TYPES.PLAYER_ID), pose = (u, p) => { u.pos = { ...p }; u.prevPos = { ...p }; u.path = []; u.order = null; };
S = JEU.createNewGame(31); sim = JEU.createSim(S); sim.dispatch({ type: 'enter_city', streetId: map.hideout.streetId, followerIds: [] }); sim.update(0.1);
const joue = (s) => { for (let i = 0; i < s * 20; i++) sim.update(0.05 + 1e-9); };
const va = (x, z, run) => sim.dispatch({ type: 'player_intent', intent: { ...JOUEUR.idleIntent(), move: { x, z }, run } });
for (const tower of [...map.towers].sort((a, b) => Number(b.id === 'corniche_bloc_immeuble_1') - Number(a.id === 'corniche_bloc_immeuble_1'))) {
  const plan = NAPPE.sheetLayout(tower, 0); if (tower.venue || !plan.lift) continue;
  S.homes.sheet = { towerId: tower.id, floor: 0 }; const ways = [['escalier', plan.stairs.at], ['ascenseur', plan.lift.at], ['porte', W.passageOf(tower, plan, 'porte')], ['cour', W.passageOf(tower, plan, 'cour')]].filter((w) => w[1]);
  const res = []; for (const [n, a] of ways) for (const [m, b] of ways) { if (n === m) continue; for (const u of S.mission.units) if (u !== moi()) u.life = 'parti'; pose(moi(), a); let t = 0, q = { ...a }, im = 0; for (; t < 8 && im < 10 && Q.distance(moi().pos, b) > .5; t += .1) { const h = Q.headingTo(moi().pos, b); va(Math.sin(h), Math.cos(h), true); joue(.1); im = Q.distance(q, moi().pos) < .03 ? im + 1 : 0; q = { ...moi().pos }; } if (t >= 8 || im >= 10) res.push({ n, m, p: { ...moi().pos } }); va(0, 0, false); joue(.2); }
  console.log(tower.id, tower.level, res.length ? res.map((r) => `BLOQUE ${r.n}>${r.m} en ${r.p.x.toFixed(2)},${r.p.z.toFixed(2)}`).join(' ; ') : 'libre');
  if (tower.id === 'corniche_bloc_immeuble_1') { const pts = Object.fromEntries(ways.map(([n, p]) => [`${Math.floor(p.x)},${Math.floor(p.z)}`, n[0].toUpperCase()])), b = res[0]?.p; for (let z = Math.floor(tower.center?.z ?? b.z) - 14; z < (tower.center?.z ?? b.z) + 14; z++) { let l = ''; for (let x = Math.floor(tower.center.x) - 14; x < tower.center.x + 14; x++) { const k = `${x},${z}`; l += b && Math.floor(b.x) === x && Math.floor(b.z) === z ? '@' : pts[k] ?? (LIEU.isWalkable(S, map, { cx: x, cz: z, level: 10 }) ? '.' : '#'); } console.log(String(z).padStart(5), l); } console.log(JSON.stringify(Object.fromEntries(Object.entries(plan).filter(([, v]) => Array.isArray(v) && v.some((x) => x?.asset)).map(([k, v]) => [k, v.map((x) => { const p = x.pos ?? (x.rect && NAPPE.ontoMap(tower, Q.rectCenter(x.rect))); return `${x.asset} ${p?.x?.toFixed(1)},${p?.z?.toFixed(1)}`; })])))); }
}
oublie(file);
