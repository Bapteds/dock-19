import { charge, oublie } from '/Users/baptiste/Desktop/game-solo/tools/check-ville.mjs';
const {ville:V,file}=await charge({}); const map=V.MONDE.getMap();
const cell=(x,z)=>V.CELL_KINDS?.[map.cells[(Math.floor(z)-map.z0)*map.width+Math.floor(x)-map.x0]]??'?';
const gr=(x,z)=>V.GROUND_KINDS?.[map.ground[(Math.floor(z)-map.z0)*map.width+Math.floor(x)-map.x0]];
const F={stade:[128.7,-138.7],genets:[276.4,-94.6],cytises:[297.3,-214]};
for(const [k,[x,z]] of Object.entries(F)){const c={cx:Math.round(x-8),cz:Math.round(z-9),w:16,d:18};
 let n=0,h=0;const out=[];for(let i=c.cx-6;i<c.cx+c.w+6;i++)for(let j=c.cz-6;j<c.cz+c.d+6;j++){const q=cell(i,j);if(q==='basse'||q==='haute'){n++;out.push(i+','+j+q[0]);}}
 console.log(k,JSON.stringify(c),n,out.join(' '));
 // candidats: libres, hors route, contre un abri, à 30 m
 const cand=[];for(let i=Math.floor(x-34);i<x+34;i++)for(let j=Math.floor(z-34);j<z+34;j++){if(cell(i,j)!=='libre'||gr(i,j)==='route')continue;const near=[[1,0],[-1,0],[0,1],[0,-1]].filter(([a,b])=>['basse','haute'].includes(cell(i+a,j+b))).length;if(near)cand.push([i+.5,j+.5,+Math.hypot(i+.5-x,j+.5-z).toFixed(0)]);}
 cand.sort((a,b)=>a[2]-b[2]);const pick=[];for(const p of cand)if(pick.every(q=>Math.hypot(q[0]-p[0],q[1]-p[1])>4))pick.push(p);console.log(' ',pick.map(p=>p.join(',')).join(' | '));}
for(const id of ['terrasses_bloc_maison_9','terrasses_bloc_barre_3','terrasses_bloc_maison_11','terrasses_bloc_maison_7','terrasses_bloc_maison_12']){const e=map.entrances.find(e=>e.buildingId===id);console.log(id,JSON.stringify(e?.pos),JSON.stringify(map.buildings.find(b=>b.id===id).rect));}
oublie(file);
