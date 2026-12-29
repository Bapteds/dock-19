// node port-jeu.mjs <graine> <secondes> <heure> [detail] [bundle]
import {pathToFileURL} from 'node:url'; const [,,g,secs,heure,detail,bun='port']=process.argv; const {W:V,JEU,T,C}=await import(pathToFileURL(new URL(`m-${bun}.mjs`,import.meta.url).pathname)); const map=V.getMap();
const chaud=JEU.createWarmUp(); while(!chaud());
const S=JEU.createNewGame(+g), sim=JEU.createSim(S); const day=S.time.now; 
sim.dispatch({type:'enter_city',streetId:map.hideout.streetId,followerIds:[]}); sim.update(.0500001);
const TY=await import(pathToFileURL(new URL(`m-${bun}.mjs`,import.meta.url).pathname)); 
let d0=null; for(let k=0;k<4000;k++){ if(heure==='soir')break; const op=V.isVenueOpen(S,'fonderies_capitainerie'); if(op===(heure!=='nuit')&&(heure==='nuit'||S.time.now>200)) break; S.time.now+=5; }
console.log('ouvert',V.isVenueOpen(S,'fonderies_capitainerie'),'temps',S.time.now);
const spots=[[-290,146.5],[-330,132],[-306,131.5],[-325,150]][+g%4]; let stage={},stats={entre:0,sorti:0,max:0,bloc:0,maxbloc:0,portes:0},dep={},prev='',wait=new Map(),pire=0,crash=0;
for(let i=0;i<+secs*20;i++){ if(S.phone)S.phone.nextIncidentAt=Infinity; const u=S.mission?.units.find(u=>u.faction==='equipe'); if(!u){console.log('plus de mission',i);break;} u.hp=u.stats.maxHp; if(i%200===0){u.pos={x:spots[0],z:spots[1]};u.prevPos={...u.pos};u.path=[];u.order=null;}
 const c0=process.threadCpuUsage(); const ev=sim.update(.0500001); const c=process.threadCpuUsage(c0); if(i>0)pire=Math.max(pire,(c.user+c.system)/1000);
 for(const e of ev) if((e.type==='vehicle_crashed'||e.type==='unit_run_over')&&S.traffic.vehicles.some(v=>v.id===e.vehicleId&&v.memo.port)) {crash++; console.log((i/20).toFixed(1),e.type,e.vehicleId);}
 const G=T.portGate(S,map), gs=G.moving??(G.open?'ouverte':'fermee'); if(gs!==prev){ if(detail)console.log((i/20).toFixed(1),'barriere',gs,G.open.toFixed(2)); prev=gs; if(gs==='monte')stats.portes++; }
 const trucks=S.traffic.vehicles.filter(v=>v.memo.port||stage[v.id]); stats.max=Math.max(stats.max,trucks.filter(v=>v.memo.port).length);
 for(const v of trucks){ const st=v.memo.port??v.memo.appel; if(stage[v.id]!==st){ console.log((i/20).toFixed(1),'camion',v.id,stage[v.id]??'-','->',st,v.pos.x.toFixed(1),v.pos.z.toFixed(1),v.mode); if(st==='entre')stats.entre++; if(stage[v.id]==='sort')stats.sorti++; stage[v.id]=st; } }
 for(const v of trucks) if(v.memo.port==='vient'&&i%100===0){globalThis.QUI2=globalThis.QUI2??0;console.log('  ',(i/20).toFixed(0),v.pos.x.toFixed(1),v.pos.z.toFixed(1),v.speed.toFixed(1),'voie',v.lane?.id,v.lane?.at.toFixed(1),'QUI',globalThis.QUI3,globalThis.QUI2,globalThis.QUI,'devant',JSON.stringify(S.traffic.vehicles.filter(o=>o!==v&&Math.hypot(o.pos.x-v.pos.x,o.pos.z-v.pos.z)<14).map(o=>[o.id,o.model,o.role,o.mode,o.lane?.id,o.lane?.at.toFixed(1),o.speed.toFixed(1),o.pos.x.toFixed(1),o.pos.z.toFixed(1)])));} for(const id in stage) if(!S.traffic.vehicles.some(v=>v.id===+id)){console.log((i/20).toFixed(1),'camion',id,'retire');delete stage[id];}
 for(const v of S.traffic.vehicles) if(v.lane&&v.lane.id===125&&!v.memo.port&&v.speed<.3){const w=(wait.get(v.id)??0)+.05;wait.set(v.id,w);stats.maxbloc=Math.max(stats.maxbloc,w);} else wait.delete(v.id);
}
console.log(JSON.stringify({...stats,crash,pire:+pire.toFixed(1)}));process.exit();
