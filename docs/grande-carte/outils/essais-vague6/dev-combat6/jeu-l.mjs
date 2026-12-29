import fs from 'node:fs';// node jeu.mjs <bundle> <scenario> <graine> <pas> [prof] : temps de chaque pas et empreinte de tout l'état.
import { pathToFileURL } from 'node:url'; import { createHash } from 'node:crypto'; const W=new URL('.',import.meta.url).pathname;
const [,,nom,scen,graine,pas,prof]=process.argv; const {W:V,JEU,TYPES}=await import(pathToFileURL(W+`m-${nom}.mjs`)); const map=V.getMap();
const chaud=JEU.createWarmUp(); while(!chaud());
const S=JEU.createNewGame(Number(graine)), sim=JEU.createSim(S), D=0.05+1e-9, ids=map.streetIds;
if(scen==='marche') sim.dispatch({type:'start_mission',kind:'sortie',streetId:map.hideout.streetId,manIds:S.men.map(m=>m.id)}); else sim.dispatch({type:'enter_city',streetId:map.hideout.streetId,followerIds:[]});
const R={},IDX=new Set(),t=[], h=createHash('sha1'), traces=[]; let leg=Number(graine)*5, tirs=0, peurs=0;
const {Session}=await import('node:inspector');const SE=globalThis.SE=new Session();SE.connect();SE.post('Profiler.enable');SE.post('Profiler.setSamplingInterval',{interval:200});let se,debut=[]; if(prof){ const {Session}=await import('node:inspector/promises'); se=new Session(); se.connect(); await se.post('Profiler.enable'); await se.post('Profiler.setSamplingInterval',{interval:100}); await se.post('Profiler.start'); }
for(let i=0;i<Number(pas);i++){
  if(S.phone) S.phone.nextIncidentAt=Infinity;
  const eq=S.mission?.units.filter(u=>u.faction==='equipe')??[]; for(const u of eq){u.hp=u.stats.maxHp;u.bleeding=0;}
  if(S.phase==='bilan') sim.dispatch({type:'close_report'});
  if(eq.length&&i%300===20){ const z=map.streets[ids[(leg+=7)%ids.length]].captureZone, to={x:z.cx+5,z:z.cz+4};
    if(scen==='marche') sim.dispatch({type:'order',unitIds:eq.map(u=>u.id),order:{type:'aller',to,run:true}});
    else for(const u of eq){u.pos={...to};u.prevPos={...to};u.path=[];u.order=null;} }
  // Coups de feu en pleine rue : une rafale toutes les deux secondes.
  if(scen==='tirs'&&eq.length){ const u=eq[0]; u.weapon={id:'pistolet',ammo:8,magSize:8,reserve:80}; const a=i/7; sim.dispatch({type:'player_intent',intent:{move:{x:0,z:0},aim:{x:u.pos.x+9*Math.sin(a),z:u.pos.z+9*Math.cos(a)},run:false,crouch:false,aiming:true,attack:i%40<3&&i%300>60}}); }
  const e0=process.threadCpuUsage(); let zz=0; for(let q=0;q<60000;q++) zz+=Math.sqrt(q^i); const e1=process.threadCpuUsage(e0); globalThis.__T={}; globalThis.HOT=i===275;const c0=process.threadCpuUsage(), a=performance.now(), ev=sim.update(D), b=performance.now(), c1=process.threadCpuUsage(c0); {const w=(c1.user+c1.system)/1000; t.push(w); const e=(e1.user+e1.system)/1000; if(IDX.has(i)) R[i]={etalon:e,total:w,...globalThis.__T};} debut.push([a,b]); tirs+=ev.filter(e=>e.type==='shot').length;
  if(i%20===0||scen==='tirs'){ h.update(JSON.stringify(ev)); } if(i%10===0) { h.update(JSON.stringify(S)); traces.push(h.copy().digest('hex').slice(0,10)); }
  peurs+=S.traffic.vehicles.filter(v=>v.mode==='fuite').length;
}
SE.post('Profiler.stop',(er,{profile:p})=>{const L=new Map(),src=fs.readFileSync('m-ligne.mjs','utf8').split('\n');let t=0;for(const n of p.nodes)for(const q of n.positionTicks??[]){if(!n.callFrame.url.includes('m-ligne'))continue;const k=n.callFrame.functionName+' '+q.line+' '+(src[q.line-1]??'').trim().slice(0,110);L.set(k,(L.get(k)??0)+q.ticks);t+=q.ticks;}for(const [k,v] of [...L].sort((a,b)=>b[1]-a[1]).slice(0,32))console.log((100*v/t).toFixed(1),k);});process.exit();