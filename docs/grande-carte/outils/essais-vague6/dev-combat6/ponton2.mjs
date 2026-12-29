// node ponton.mjs <bundle> <x> <z> <rayon> <n> [graine] [trace] : entre n'importe comment au volant dans un endroit étroit, se cale, puis ne tient que la marche arrière.
import {pathToFileURL} from 'node:url'; const {BU,W:V,JEU,T,C,Q,DATA}=await import(pathToFileURL(new URL(`${process.argv[2]}`,import.meta.url).pathname));
let [X,Z,R,N]=process.argv.slice(3,7).map(Number), G=+(process.argv[7]??1), tr=process.argv[8]; const map=V.getMap(), D=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
let s=G*7919+13; const rnd=()=>{s=(s+0x6D2B79F5)|0;let t=Math.imul(s^(s>>>15),1|s);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296;};
const S=JEU.createNewGame(5),sim=JEU.createSim(S); sim.dispatch({type:'enter_city',streetId:map.hideout.streetId,followerIds:[]}); sim.update(.0500001);
const me=S.mission.units.find(u=>u.manId===S.player.man.id); let ctx=()=>JEU.createContext(S,.05,[],[]);
const mods=['voiture_a','voiture_luxe_berline','camionnette','bus'].filter(m=>{try{return !!C.shapeOf(m)}catch{return false}});
let suivi=false,refaits=0,pr=0,maxi=0,maxf=0,cales=0, prises=0, murs=0; const cas=[];
for(let n=0;n<N;n++){
 S.traffic.vehicles.length=0; S.police.heat=0; S.police.level=0; const model=mods[n%2]; let p=null; if(R<0){ const sh=C.shapeOf('voiture_a'),b=map.bounds??{w:map.width,d:map.height}; for(let t=0;t<20000;t++){ const l=map.roads.lanes[Math.floor(rnd()*map.roads.lanes.length)],q=l.points[Math.floor(rnd()*l.points.length)],a=rnd()*6.283,r=5+rnd()*40,x=q.x+Math.cos(a)*r,z=q.z+Math.sin(a)*r,h=rnd()*6.283,f=(s,e)=>C.touch(ctx(),{x:x+Math.cos(h)*s,z:z-Math.sin(h)*s,h},sh,[]).depth>.02; if(!f(0)&&f(1.1)&&f(-1.1)){X=x;Z=z;break;} } }
 const RR=Math.abs(R);
 for(let t=0;t<400&&!p;t++){const q={x:X+(rnd()-.5)*2*RR,z:Z+(rnd()-.5)*2*RR,h:rnd()*6.283};if(C.touch(ctx(),q,C.shapeOf(model),[]).depth<=0.01)p=q;}
 if(!p)continue; const v=T.spawnVehicle(ctx(),{model,pos:{x:p.x,z:p.z},heading:p.h,role:'equipe',mode:'conduit',crew:[me]}); if(!v)continue;
 v.pos={x:p.x,z:p.z};v.heading=p.h; me.vehicleId=v.id;
 const pas=(th,st,k)=>{let far=0;const a={...v.pos};for(let i=0;i<k;i++){me.hp=me.stats.maxHp;v.hp=v.maxHp??v.hp;v.burningUntil=null; if(S.traffic.vehicles.length>1)S.traffic.vehicles.splice(0,99,v); const av=[+v.pos.x.toFixed(2),+v.pos.z.toFixed(2),v.pos.level]; sim.dispatch({type:'drive',vehicleId:v.id,input:{throttle:th,steer:st,brake:false}}); sim.update(.0500001); far=Math.max(far,D(v.pos,a)); const w=BU.worldAround(ctx(),v); w.movers.length=0; const d=w.touch({x:v.pos.x,z:v.pos.z,h:v.heading}).depth; if(process.env.MUR&&d>.08&&pire<=.08)console.log('MUR',n,model,'gaz',th,'depth',d.toFixed(2),v.pos.x.toFixed(2),v.pos.z.toFixed(2),"mode",v.mode,"niv",v.pos.level,'v',v.speed.toFixed(1),'gl',v.memo.glisse,'case',map.width&&V.cellAt?V.cellAt(map,Math.floor(v.pos.x),Math.floor(v.pos.z)):'','hier',JSON.stringify(av)); pire=Math.max(pire,d); if(suivi&&i%8===0)console.log((i/20).toFixed(1),v.pos.x.toFixed(2),v.pos.z.toFixed(2),v.heading.toFixed(2),'v',v.speed.toFixed(1),'mur',d.toFixed(3),'gl',v.memo.glisse,'ref',v.memo.refait,'cale',(v.memo.cale??0).toFixed(1),'bl',(v.memo.bloque??0).toFixed(1),'rA',(S.time.now-(v.memo.retourA??0)).toFixed(1),'dir',v.memo.retourDir,'n',(v.memo.trace??'').split(';').length,'hp',v.hp,v.mode); if(v.memo.refait!==undefined){refaits++;pr=Math.max(pr,d);}} return far;};
 let pire=0; const dep={...v.pos}; const st=()=>[0,0,1,-1][Math.floor(rnd()*4)];
 // Vers le ponton : elle vise le point, puis force.
 for(let k=0;k<12;k++){const a=Math.atan2(X-v.pos.x,Z-v.pos.z)-v.heading,w=Math.atan2(Math.sin(a),Math.cos(a)); pas(1,k<8?(Math.abs(w)<.15?0:Math.sign(w)):st(),10);}
 pas(1,st(),30); const c={...v.pos,h:v.heading}; const pf=pire; pire=0;
 const dirs=[0,1,-1][n%3]; suivi=process.env.CAS&&+process.env.CAS===n; const loin=pas(-1,dirs,500); suivi=false; const e={...v.pos};
 const venu=D(dep,c); if(loin<3){ prises++; cas.push([n,model,'pris',c.x.toFixed(2),c.z.toFixed(2),c.h.toFixed(2),'volant',dirs,'recul',loin.toFixed(2),'enfoncé',pf.toFixed(3),pire.toFixed(3),'venu de',venu.toFixed(1),'dégage',v.memo.glisse].join(' ')); }
 if(pire>.08)murs++; maxi=Math.max(maxi,pire); maxf=Math.max(maxf,pf);
}
console.log(process.argv[2],`${N} essais, prises ${prises}, plus de 8 cm dans un obstacle ${murs}, au pire ${maxi.toFixed(3)} (à l'entrée ${maxf.toFixed(3)}), pas à refaire la trace ${refaits}, au pire ${pr.toFixed(3)}`); for(const c of cas.slice(0,tr?99:8))console.log('  ',c); process.exit();
