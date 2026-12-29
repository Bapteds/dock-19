import { readFileSync, writeFileSync } from 'node:fs'; import { ROOT, charge, oublie } from '/Users/baptiste/Desktop/game-solo/tools/check-ville.mjs';
const src = (p) => JSON.stringify(`${ROOT}src/core/${p}`), H = 'corniche_bloc_hotel_1';
const plus = `export * as NPC from ${src('npc/index.ts')}; export * as R from ${src('npc/people/roster.ts')}; export * as RES from ${src('npc/residents.ts')}; export * as JEU from ${src('sim.ts')}; export { flatsAt } from ${src('npc/tower/names.ts')};`;
const q = JSON.parse(readFileSync(`${ROOT}src/data/quartiers/corniche.json`, 'utf8')); const had = q.buildings.find((b) => b.id === H).tower;
q.buildings.find((b) => b.id === H).tower ??= { floors: 6, flats: 4, level: 'aise', ladder: true, doors: ['3/b'] };
const f = new URL('corniche.json', import.meta.url).pathname; writeFileSync(f, JSON.stringify(q));
const mode = process.argv[2]; const lire = async (o, prep) => { const { ville: V, file } = await charge({ ...o, plus }); prep?.(V); const S = V.R.rosterOf().seats; const r = { V, n: S.length, liste: JSON.stringify(S.map((s) => [s.key, V.R.personAt(s, 0).name, s.dwelling, s.job, s.workplaceId, s.links])) }; oublie(file); return r; };
const h = { quartier: 'corniche', brouillon: f };
const r = await (mode === 'sans' ? lire({}) : lire(h, (V) => { const t = V.MONDE.getMap().towers.find((x) => x.id === H); if (mode === 'lieu') t.venue = true; else delete t.venue; }));
let suite = ''; if (mode === 'lieu') { const W = r.V.MONDE, map = W.getMap(), t = map.towers.find((x) => x.id === H), S = r.V.JEU.createNewGame(3);
  suite = `boîtes ${r.V.NPC.mailboxes(S, map, t).length}, logements ${r.V.flatsAt(t, null).length}, chambre 3/b ouverte ${!!W.homeById(map, `${H}/3/b`)}, habitants ${r.V.NPC.residentsOf(`${H}/3/b`).length}, derrière une porte fermée ${r.V.RES.shutFolk(t, `${H}/3/a`).length}`; }
const { createHash } = await import('node:crypto'); console.log(mode.padEnd(9), r.n, 'habitants, empreinte', createHash('sha1').update(r.liste).digest('hex').slice(0, 10), suite, had ? '(tower déjà dans les données)' : ''); process.exit(0);
