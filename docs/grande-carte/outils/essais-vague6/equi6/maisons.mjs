process.chdir('/Users/baptiste/Desktop/game-solo');
const { ROOT, charge, oublie } = await import('/Users/baptiste/Desktop/game-solo/tools/check-ville.mjs');
const src = (p) => JSON.stringify(`${ROOT}src/core/${p}`);
const { ville: V, file } = await charge({ plus: `export * as JEU from ${src('sim.ts')}; export * as LOGIS from ${src('world/home/flats.ts')}; export * as FAITS from ${src('world/home/facts.ts')}; export * as INT from ${src('world/home/interior.ts')}; export * as GENS from ${src('npc/index.ts')}; export * as DATA from ${JSON.stringify(`${ROOT}src/data/index.ts`)};` });
const map = V.MONDE.getMap(), S = V.JEU.createNewGame(31), { HOMES, GOODS } = V.DATA;
const moy = (r) => (r[0] + r[1]) / 2, val = (t) => { const w = Object.entries(t.goods), s = w.reduce((a, [, n]) => a + n, 0); return moy(t.money) + moy(t.count) * w.reduce((a, [g, n]) => a + n * moy(GOODS[g].value), 0) / s; };
const G = {};
const add = (k, home) => { const plan = V.INT.layoutOf(home), f = plan.furniture.filter((x) => x.loot); (G[k] ??= []).push({ id: home.id, v: f.reduce((a, x) => a + val(HOMES.lootTables[x.loot]), 0), n: f.length, al: V.FAITS.hasAlarm?.(S, home), hab: V.GENS.residentsOf(home.id).length, lock: V.FAITS.lockLevel?.(S, home) }); };
for (const h of map.homes) add(`origine ${h.kind} ${h.level}`, h);
for (const { id, level, guarded } of HOMES.houses) add(`neuve ${id.split('_')[0]} ${level}`, V.LOGIS.homeById(map, `${id}/0/maison`));
for (const [k, L] of Object.entries(G)) { const m = (f) => (L.reduce((a, x) => a + f(x), 0) / L.length); console.log(k.padEnd(30), 'n', L.length, 'butin moyen', m((x) => x.v).toFixed(0), `(${Math.min(...L.map((x) => x.v)).toFixed(0)} a ${Math.max(...L.map((x) => x.v)).toFixed(0)})`, 'fouilles', m((x) => x.n).toFixed(1), 'alarmes', L.filter((x) => x.al).length, 'habitants', L.reduce((a, x) => a + x.hab, 0)); }
console.log('Cedres sans alarme :', G['neuve cedres luxe'].filter((x) => !x.al).map((x) => x.id).join());
console.log('biens', map.properties.length, 'services receleurs', map.services.filter((s) => s.kind === 'receleur').length); oublie?.(file); process.exit(0);
