import { ROOT, charge, oublie } from '/Users/baptiste/Desktop/game-solo/tools/check-ville.mjs';
const src = (p) => JSON.stringify(`${ROOT}src/${p}`);
const { ville: V, file } = await charge({ plus: `export * as JEU from ${src('core/sim.ts')}; export * as GEN from ${src('core/contracts/generator.ts')}; export { STREETS } from ${src('data/index.ts')};` }); oublie(file);
const old = (n) => { const l = n[0].toLowerCase() + n.slice(1); return /^(rue|place|avenue|grande)/.test(l) ? `de la ${l}` : `du ${l}`; };
let mal = 0, avec = 0;
for (let k = 1; k <= 60; k++) { const S = V.JEU.createNewGame(k), c = V.JEU.createContext(S, 0.05); for (let i = 0; i < 5; i++) { const t = V.GEN.invent(c, ['inconnu']), o = old(V.STREETS[t.streetId].name); if (/du côté|\bdu |de la /.test(t.brief) && t.brief.includes(o)) avec++; else if (t.brief.includes('du côté')) { mal++; console.log(o, '|', t.brief); } } }
console.log('textes identiques à avant', avec, 'différents', mal);
const n0 = V.STREETS.rue_gare.name; for (const n of ['Allée du Stade', 'Allée des Ifs', 'Avenue des Cèdres', 'Quai des Voiles', 'Rue du Fret', 'Les Halles']) { for (const id in V.STREETS) V.STREETS[id].name = n; const c = V.JEU.createContext(V.JEU.createNewGame(3), 0.05); let t; for (let i = 0; i < 40 && !(t = V.GEN.invent(c, ['inconnu']).brief).includes('du côté'); i++); console.log(n, '|', t); }
process.exit(0);
