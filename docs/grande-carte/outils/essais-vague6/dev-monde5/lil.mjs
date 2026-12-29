import { ROOT, charge } from '/Users/baptiste/Desktop/game-solo/tools/check-ville.mjs';
const { ville: V } = await charge({ plus: `export { ASSETS } from ${JSON.stringify(ROOT + 'src/data/index.ts')};` }); const map = V.MONDE.getMap();
for (const b of map.buildings.filter((b) => /^lilas_(maison_([1-9]|1[0-7])|bloc_maison_\d+)$/.test(b.id))) console.log(b.id, b.asset, JSON.stringify(V.ASSETS[b.asset].cells), V.ASSETS[b.asset].size, JSON.stringify(b.rect), b.rot, b.angle?.toFixed(2), b.streetId);
process.exit(0);
