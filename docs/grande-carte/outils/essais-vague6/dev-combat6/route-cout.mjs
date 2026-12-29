import {pathToFileURL} from 'node:url';
const {W,JEU,Q,RT,FC,DATA}=await import(pathToFileURL(new URL(`m-${process.argv[2]}.mjs`,import.meta.url).pathname));
const map=W.getMap(), S=JEU.createNewGame(3); RT.graphOf(map,'voiture');
const L=[],D=[]; const from=Q.rectCenter(map.hideout.entrance);
for(const id of map.streetIds){const p=W.remotePlace({type:'rue',streetId:id}).pos; const t=performance.now(); const r=RT.findRoute(map,from,p,'voiture'); L.push(performance.now()-t); D.push([id,Math.round(Q.distance(from,p)),Math.round(r?.length??-1),r?.mode]);}
console.log(D.map(d=>d.join(':')).join(' ')); L.sort((a,b)=>a-b); console.log('rues',L.length,'mediane',L[L.length>>1].toFixed(2),'max',L.at(-1).toFixed(2),'total',L.reduce((a,b)=>a+b,0).toFixed(1));
