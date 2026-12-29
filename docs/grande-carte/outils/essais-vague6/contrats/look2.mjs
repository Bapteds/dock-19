import {load} from './harness.mjs'; const {L,close}=await load();
try{
await L('/src/core/sim.ts');const W=await L('/src/core/world/index.ts'),N=await L('/src/core/nav/index.ts');await L('/src/core/sim.ts');
const map=W.getMap(),D=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z),B=new Map(map.buildings.map(b=>[b.id,b]));const doors=map.entrances.filter(e=>e.kind==='principale');
for(const id of map.streetIds){const s=map.streets[id],c={x:s.captureZone.cx+s.captureZone.w/2,z:s.captureZone.cz+s.captureZone.d/2},m=s.band;const own=doors.filter(e=>B.get(e.buildingId).streetId===id);
 const mark=(w)=>({x:m.cx+m.w*(Math.min(2,Math.max(0,Math.floor((w.x-m.cx)/m.w*3)))+.5)/3,z:m.cz+m.d/2});
 console.log(id,'porte-repere',own.map(e=>Math.round(D(e.pos,mark(e.pos)))).join(' '),'| voie',own.slice(0,4).map(e=>{const l=W.nearestLane(map,e.pos);return l?`${Math.round(l.gap)}`:'-'}).join(' '), own.length?'':'proches '+doors.filter(e=>B.get(e.buildingId).districtId===s.districtId).map(e=>Math.round(D(e.pos,c))).sort((a,b)=>a-b).slice(0,5));}
N.graphOf(map,'voiture');const r=[];
for(let i=0;i<300;i++){const a=doors[(i*37)%doors.length].pos,b=doors[(i*101+7)%doors.length].pos;let best=1e9,first;for(let k=0;k<6;k++){const s=performance.now();N.driveTime(map,a,b);const t=performance.now()-s;if(!k)first=t;best=Math.min(best,t);}r.push([first,best]);}
for(const k of [0,1]){const s=r.map(x=>x[k]).sort((a,b)=>b-a);console.log(k?'min de 6':'premier',s.slice(0,3).map(x=>x.toFixed(1)),'p95',s[15].toFixed(1),'med',s[150].toFixed(1));}
}finally{await close();}
