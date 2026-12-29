import { writeFileSync } from 'node:fs';
import { charge, oublie } from '/Users/baptiste/Desktop/game-solo/tools/check-ville.mjs';
const src=(p)=>JSON.stringify(`/Users/baptiste/Desktop/game-solo/src/core/${p}`);
const {ville:V,file}=await charge({plus:`export * as JEU from ${src('sim.ts')};export * as Q from ${src('query.ts')};export * as LIEU from ${src('world/geometry.ts')};export * as REMISE from ${src('world/settle.ts')};`});
const map=V.MONDE.getMap(),Q=V.Q,neuf=V.JEU.createNewGame(1);
const ok=(p)=>V.LIEU.isWalkable(neuf,map,Q.toCell(p))&&V.REMISE.isReached(map,p);
const F={
 stade:{street:'terrasses_stade',c:[128.7,-138.7],spawn:[62,-145.5],
  e:[[128.5,-145.5],[133.5,-132.5],[120.5,-144.5],[125.5,-127.5],[139.5,-133.5],[119.5,-148.5],[133.5,-150.5],[142.5,-130.5],[114.5,-147.5],[130.5,-154.5]],
  r:[[137.5,-112.5],[147.5,-111.5],[99.5,-127.5],[128.5,-172.5]]},
 genets:{street:'terrasses_genets',c:[276.4,-94.6],spawn:[214,-72.5],
  e:[[276.5,-87.5],[280.5,-89.5],[273.5,-102.5],[269.5,-101.5],[281.5,-103.5],[267.5,-86.5],[277.5,-106.5],[285.5,-86.5],[263.5,-102.5],[270.5,-106.5]],
  r:[[299.5,-111.5],[291.5,-113.5],[294.5,-70.5],[256.5,-70.5]]},
 cytises:{street:'terrasses_cytises',c:[297.3,-214],spawn:[232,-195],
  e:[[297.5,-225.5],[296.5,-221.5],[298.5,-205.5],[301.5,-221.5],[292.5,-223.5],[295.5,-202.5],[303.5,-203.5],[306.5,-221.5],[287.5,-223.5],[288.5,-227.5]],
  r:[[284.5,-234.5],[297.5,-237.5],[316.5,-230.5],[279.5,-195.5]]}};
const out={};
for(const [k,f] of Object.entries(F)){const [X,Z]=f.c,C={x:X,z:Z},d=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1]);
 const line=V.MONDE.getMap().laid.streets.find(s=>s.id===f.street);
 const pts=(line.line??line.points??line.center??Object.values(line).find(v=>Array.isArray(v)&&v[0]?.x!==undefined)).map(p=>[p.x??p[0],p.z??p[1]]);
 // échantillons tous les mètres
 const s=[];for(let i=1;i<pts.length;i++){const L=d(pts[i-1],pts[i]);for(let t=0;t<L;t+=1)s.push([pts[i-1][0]+(pts[i][0]-pts[i-1][0])*t/L,pts[i-1][1]+(pts[i][1]-pts[i-1][1])*t/L,(pts[i][0]-pts[i-1][0])/L,(pts[i][1]-pts[i-1][1])/L]);}
 const mid=s.reduce((b,p,i)=>d(p,f.c)<d(s[b],f.c)?i:b,0);
 const side=(i,e)=>{const p=s[Math.max(0,Math.min(s.length-1,i))];for(const w of [4.6,5,5.5,4.2,6,6.6,7.2]){const q=[Math.floor(p[0]-p[3]*w*e)+.5,Math.floor(p[1]+p[2]*w*e)+.5];if(ok({x:q[0],z:q[1]})&&Q.groundAt(map,...q)!=='route')return q;}return null;};
 const lane=(i,e)=>{const p=s[Math.max(0,Math.min(s.length-1,i))],w=1.9;return{p:[p[0]-p[3]*w*e,p[1]+p[2]*w*e],alongX:Math.abs(p[2])>Math.abs(p[3]),dx:p[2],dz:p[3]};};
 const box=(o,car)=>{const [w,dd]=o.alongX===car?(car?[5,2]:[3,1]):(car?[2,5]:[1,3]);return{cx:Math.round(o.p[0]-w/2),cz:Math.round(o.p[1]-dd/2),w,d:dd};};
 const cars=[[-34,1],[36,-1]].map(([i,e])=>{const o=lane(mid+i,e);const back=i<0?1:-1;const rot=o.alongX?(o.dx*back>0?1:3):(o.dz*back>0?0:2);return{rect:box(o,true),rot};});
 const bl=[-1,1].map(e=>{const o=lane(mid-42,e);return{rect:box(o,false),rot:o.alongX?3:0};});
 const take=(l)=>l.map(([i,e])=>side(mid+i,e)).filter(Boolean);
 const civil=take([[-30,1],[-14,-1],[6,1],[20,-1],[32,1]]),patrol=take([[-20,-1],[12,1],[22,1],[-10,1]]),police=take([[-44,1],[-46,-1],[44,1],[46,-1]]);
 const near=(p,l,m)=>l.some(q=>d(p,q)<m),cont=[];
 for(let r=9;r<26&&cont.length<4;r+=1)for(let a=0;a<6.28&&cont.length<4;a+=.2){const p=[Math.floor(X+Math.cos(a)*r)+.5,Math.floor(Z+Math.sin(a)*r)+.5];
  if(!ok({x:p[0],z:p[1]})||['route','trottoir'].includes(Q.groundAt(map,...p))||near(p,[...f.e,...f.r,...civil,...patrol],2.2)||near(p,cont,12))continue;
  const mur=[[1,0],[-1,0],[0,1],[0,-1]].filter(([x,z])=>Q.cellAt(map,p[0]+x,p[1]+z)!=='libre').length;if(mur&&(mur<3))cont.push(p);}
 const capture={cx:Math.round(X-8),cz:Math.round(Z-9),w:16,d:18},spawn={cx:Math.round(f.spawn[0]-2),cz:Math.round(f.spawn[1]-3),w:4,d:6},exit={cx:spawn.cx-1,cz:spawn.cz-4,w:5,d:14};
 const all=[...f.e,...f.r,...civil,...patrol,...police,...cont,[spawn.cx-4,spawn.cz-5],[spawn.cx+6,spawn.cz+12],...cars.map(c=>[c.rect.cx,c.rect.cz])],x0=Math.floor(Math.min(...all.map(p=>p[0])))-6,x1=Math.ceil(Math.max(...all.map(p=>p[0])))+6,z0=Math.floor(Math.min(...all.map(p=>p[1])))-6,z1=Math.ceil(Math.max(...all.map(p=>p[1])))+6;
 out[k]={street:f.street,area:{cx:x0,cz:z0,w:x1-x0,d:z1-z0},spawn,exit,capture,enemies:f.e,reinforcements:f.r,police,cars,blocks:bl,civilians:civil,patrol,containers:cont.map(([x,z])=>[Math.floor(x),Math.floor(z)])};
 console.log(k,'mauvais:',[...f.e,...f.r].filter(p=>!ok({x:p[0],z:p[1]})),'spawn',ok({x:spawn.cx+2,z:spawn.cz+3}),d([spawn.cx+2,spawn.cz+3],[capture.cx+8,capture.cz+9]).toFixed(0),d([exit.cx+2.5,exit.cz+7],[capture.cx+8,capture.cz+9]).toFixed(0),'sols voitures',cars.concat(bl).map(c=>Q.groundAt(map,c.rect.cx+c.rect.w/2,c.rect.cz+c.rect.d/2)));console.log(JSON.stringify(out[k]));}
writeFileSync('/private/tmp/claude-501/s/305275674002/scratchpad/equi6/fronts.json',JSON.stringify(out));oublie(file);
