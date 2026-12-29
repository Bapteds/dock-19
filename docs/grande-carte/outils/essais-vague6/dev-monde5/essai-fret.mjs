import { ROOT, charge, oublie } from './check-ville.mjs';
const { ville: V, file } = await charge({});
const map = V.map ?? V.getMap?.() ?? V.CITY ?? V.MONDE.CITY ?? V.MONDE.getMap();
const x0=-262,x1=-168,z0=84,z1=136;
const K='.w12ho?';
for (let z=z0;z<z1;z++){ let s=''; for(let x=x0;x<x1;x++){ const i=(z-map.z0)*map.width+x-map.x0; const c=map.cells[i]; const g=map.ground?map.ground[i]:0; s+= c===0 ? ('abcdefghijklmnop'[g]??'?') : '123456'[c]; } console.log(String(z).padStart(4),s); }
console.log(Object.keys(V).slice(0,40), Object.keys(map).join());
const b=map.buildings.find(b=>b.id==='fonderies_bloc_maison_5'); console.log(b);
console.log(map.streets.fonderies_prise_fret?.captureZone, map.streets.fonderies_prise_fret?.enemySpawns);
oublie(file);
