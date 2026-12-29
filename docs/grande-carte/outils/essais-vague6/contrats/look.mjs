import {load} from './harness.mjs'; const {L,close}=await load();
try{
const J=await L('/src/core/sim.ts'),W=await L('/src/core/world/index.ts'),N=await L('/src/core/nav/index.ts'),LI=await L('/src/core/lists.ts'),{GANGS,CONTRACTS}=await L('/src/data/index.ts');
const map=W.getMap(),D=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z),B=new Map(map.buildings.map(b=>[b.id,b]));const doors=map.entrances.filter(e=>e.kind==='principale');
console.log('map',map.width,map.depth,'doors',doors.length);const h=doors.find(d=>d.buildingId===map.hideout.buildingId)?.pos;console.log('hideout',map.hideout.streetId,h);
for(const id of map.streetIds){const s=map.streets[id],c={x:s.captureZone.cx+s.captureZone.w/2,z:s.captureZone.cz+s.captureZone.d/2};console.log(id,s.districtId,'rue',doors.filter(e=>B.get(e.buildingId).streetId===id).length,'quartier',doors.filter(e=>B.get(e.buildingId).districtId===s.districtId).length,'planque',Math.round(D(c,h)),'band',JSON.stringify(s.band));}
console.log(map.districts.map(d=>d.id+':'+d.gang).join(' '));for(const g of LI.GANG_IDS)console.log(g,GANGS[g].name,GANGS[g].rivals);
for(const [k,b] of Object.entries({armateur:'bar_marins',avocate:'facade_3',veuve:'c_immeuble_1',promoteur:'facade_13',inconnu:'cantine'}))console.log(k,b,doors.find(d=>d.buildingId===b)?.pos,B.get(b)?.districtId);
console.log(JSON.stringify(map.venues.find(v=>v.id==='corniche_club_lagon')).slice(0,700),B.get('corniche_club_lagon')?.streetId,B.get('corniche_club_lagon')?.districtId);
const t=[];for(let i=0;i<400;i++){const a=doors[(i*37)%doors.length].pos,b=doors[(i*101+7)%doors.length].pos;const s=performance.now();const r=N.driveTime?N.driveTime(map,a,b):0;t.push([performance.now()-s,r,D(a,b)]);}
const warm=t.slice(50).sort((a,b)=>b[0]-a[0]);console.log('ms',warm.slice(0,4),'med',warm[175][0],'inf',t.filter(x=>x[1]===Infinity).length,'max s',Math.max(...t.map(x=>x[1]).filter(isFinite)));
}finally{await close();}
