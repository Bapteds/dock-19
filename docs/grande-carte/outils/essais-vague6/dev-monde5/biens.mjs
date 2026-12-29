import { charge, oublie, ROOT } from '/Users/baptiste/Desktop/game-solo/tools/check-ville.mjs';
import { execSync } from 'node:child_process';
const src=(p)=>JSON.stringify(`${ROOT}src/core/${p}`);
const t0=performance.now(); const { ville: V, file } = await charge({ plus: `export * as LIEU from ${src('world/geometry.ts')}; export { ESTATE } from ${JSON.stringify(ROOT+'src/data/index.ts')};` }); 
const map=V.MONDE.getMap(); console.log('biens',map.properties.length,'immeubles',map.towers.length,'logements ouverts',V.MONDE.flatsOf(map).length);
for (const p of map.properties.slice(20)) { const c=V.MONDE.homeById(map,p.homeId); console.log(p.id,p.kind,c?'ok':'SANS LOGEMENT',p.name,'porte',p.door.x.toFixed(0),p.door.z.toFixed(0),'panneau à',Math.hypot(p.sign.pos.x-p.door.x,p.sign.pos.z-p.door.z).toFixed(1),'voiture à',Math.hypot(p.vehicleSpawn.pos.x-p.door.x,p.vehicleSpawn.pos.z-p.door.z).toFixed(0),'zone',JSON.stringify(p.homeZone),'garage',p.garageSlots.length); }
console.log('zones des 20 premiers avec bord négatif ou nul',map.properties.slice(0,20).filter(p=>p.homeZone.cx<=0||p.homeZone.cz<=0).map(p=>p.id));
oublie(file);
