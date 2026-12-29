process.chdir('/Users/baptiste/Desktop/game-solo');
const { createServer } = await import('/Users/baptiste/Desktop/game-solo/node_modules/vite/dist/node/index.js');
const vs = await createServer({ root: process.cwd(), configFile: false, cacheDir: '/private/tmp/claude-501/s/305275674002/scratchpad/equi6/vc', appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
const l = (p) => vs.ssrLoadModule('/src/' + p); const JEU = await l('core/sim.ts');
const V = { JEU, MONDE: await l('core/world/index.ts'), LOGIS: await l('core/world/home/flats.ts'), INT: await l('core/world/home/interior.ts'), DATA: await l('data/index.ts') }; const file = null, oublie = null;
const map = V.MONDE.getMap(), S = V.JEU.createNewGame(31), { HOMES, GOODS } = V.DATA;
const moy = (r) => (r[0] + r[1]) / 2, val = (t) => { const w = Object.entries(t.goods), s = w.reduce((a, [, n]) => a + n, 0); return moy(t.money) + moy(t.count) * w.reduce((a, [g, n]) => a + n * moy(GOODS[g].value), 0) / s; };

const N = {}, HL = [...map.homes, ...HOMES.houses.map(({ id }) => V.LOGIS.homeById(map, `${id}/0/maison`))];
for (const t of map.towers) for (const h of V.LOGIS.homesOf?.(map, t) ?? []) HL.push(h);
const L = {}; const sum = {};
for (const h of HL) { const k = `${h.kind} ${h.level}`; const o = (N[k] ??= { n: 0, v: 0, b: 0, p: 0, f: 0 }); o.n++; for (const f of V.INT.layoutOf(h).furniture) if (f.loot) { o[f.loot] = (o[f.loot] ?? 0) + 1; const t = HOMES.lootTables[f.loot], w = Object.values(t.goods).reduce((a, n) => a + n, 0); o.v += val(t); for (const [g, c] of [['bijou', 'b'], ['parfum', 'p'], ['fleurs', 'f']]) o[c] += moy(t.count) * (t.goods[g] ?? 0) / w; } }
for (const [k, o] of Object.entries(N)) console.log(k.padEnd(20), Object.entries(o).map(([a, b]) => a === 'n' ? `n ${b}` : `${a} ${(b / o.n).toFixed(a === 'v' ? 0 : 2)}`).join('  '));
for (const [id, t] of Object.entries(HOMES.lootTables)) console.log(id, val(t).toFixed(1));
oublie?.(file); process.exit(0);
