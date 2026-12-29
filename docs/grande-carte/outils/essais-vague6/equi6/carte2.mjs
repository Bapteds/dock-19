// carte.mjs x0 z0 x1 z1 : cases du jeu en texte
import { ROOT, charge, oublie } from '/private/tmp/claude-501/s/305275674002/scratchpad/equi6/copie/tools/check-ville.mjs';
const {ville:V,file}=await charge({}); const map=V.MONDE.getMap();
const zones=process.argv.slice(2).map(a=>a.split(',').map(Number));
for(const [x0,z0,x1,z1] of zones){console.log('x de',x0,'à',x1);
for(let z=z0;z<z1;z++){let s='';for(let x=x0;x<x1;x++){const c=V.cellAt?.(map,x+.5,z+.5)??V.CELL_KINDS[map.cells[(z-map.z0)*map.width+x-map.x0]],g=V.GROUND_KINDS[map.ground[(z-map.z0)*map.width+x-map.x0]];
s+=c==='mur'?'#':c==='haute'?'H':c==='basse'?'b':c==='libre'?(g==='route'?'.':g==='trottoir'?'_':' '):'?';}console.log(String(z).padStart(5),s);}}
oublie(file);
