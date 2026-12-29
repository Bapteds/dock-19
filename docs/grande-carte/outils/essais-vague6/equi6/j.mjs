const { ROOT, charge } = await import('/Users/baptiste/Desktop/game-solo/tools/check-ville.mjs'); const src = (p) => JSON.stringify(`${ROOT}src/core/${p}`);
const { ville: V } = await charge({ plus: `export * as JEU from ${src('sim.ts')}; export * as BIENS from ${src('property/places.ts')};` });
const S = V.JEU.createNewGame(31), sim = V.JEU.createSim(S), map = V.MONDE.getMap();
for (const id of Object.keys(S.streets)) S.streets[id].owner = 'joueur';
for (const id of Object.keys(S.districts)) { S.districts[id].controlled = true; S.districts[id].bossBeaten = true; }
const prix = map.properties.map((p) => V.BIENS.propertyPrices(S, p.id).buy).sort((a, b) => a - b); console.log('30 moins chers', prix.slice(0, 30).reduce((a, b) => a + b, 0), 'les 20', prix.slice(0, 20).reduce((a, b) => a + b, 0), 'les 40', prix.reduce((a, b) => a + b, 0));
map.properties.slice(0, 30).forEach((p) => { S.estate.list[p.id].tenure = 'achete'; });
for (let i = 0; i < 5; i++) sim.update(0.06);
for (const k of ['quartiers_controles', 'quartiers_tenus', 'rues_ferrailleurs', 'rues_marquis', 'rues_cercle', 'doyen_battu', 'biens_possedes']) console.log(k, S.stats[k]);
console.log(['premier_quartier', 'trois_quartiers', 'grand_proprietaire'].map((id) => `${id} ${S.milestones[id].status}`).join(', ')); process.exit(0);
