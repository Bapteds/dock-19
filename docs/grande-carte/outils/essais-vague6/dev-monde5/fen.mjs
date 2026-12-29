import { ROOT, charge } from '/Users/baptiste/Desktop/game-solo/tools/check-ville.mjs';
const { ville: V } = await charge({ plus: `export * as REMISE from ${JSON.stringify(ROOT + 'src/core/world/settle.ts')}; export * as Q from ${JSON.stringify(ROOT + 'src/core/query.ts')};` }); const map = V.MONDE.getMap(), { Q, REMISE } = V;
const L = [...Array(17)].map((_, i) => `lilas_maison_${i + 1}`).concat([...Array(9)].map((_, i) => `lilas_bloc_maison_${i + 1}`), ['cedres_bloc_maison_4', ...[1, 2, 6, 7, 9, 10, 12].map((n) => `cedres_bloc_villa_${n}`), ...[1, 4, 7, 8, 10].map((n) => `campagne_bloc_maison_${n}`), 'campagne_bloc_ferme_12', 'corniche_villa_13', 'corniche_villa_16', 'corniche_villa_17', 'corniche_bloc_villa_12']);
for (const id of L) { const b = map.buildings.find((x) => x.id === id); if (!b) { console.log(id, 'absent'); continue; }
  const out = [];
  for (let s = 0; s < 4; s++) for (const a of [0, -3, 3]) { const rot = (b.rot + s) % 4, long = rot % 2 ? b.rect.d : b.rect.w; if (Math.abs(a) > long / 2 - 2) continue; const p = Q.frontPoint({ ...b, rot }, 0.8, a); out.push(Q.cellAt(map, p.x, p.z) === 'libre' && REMISE.isReached(map, p) ? 'o' : '-'); }
  console.log(id.padEnd(26), b.asset, `${b.rect.w}x${b.rect.d}`, 'porte', out.slice(0, 3).join(''), '| droite', out.slice(3, 6).join(''), '| arriere', out.slice(6, 9).join(''), '| gauche', out.slice(9).join('')); }
process.exit(0);
