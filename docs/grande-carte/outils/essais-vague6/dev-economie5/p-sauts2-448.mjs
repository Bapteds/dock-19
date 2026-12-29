// node jeu.mjs <bundle> <scenario> <graine> <pas> : un passage dans un processus neuf. Rend les temps de chaque pas et une empreinte de l'état.
import { pathToFileURL } from 'node:url'; import { createHash } from 'node:crypto'; const W=new URL('.',import.meta.url).pathname;
const [,,nom,scen,graine,pas]=process.argv; const {W:V,JEU,TYPES}=await import(pathToFileURL(W+`m-${nom}.mjs`)); const map=V.getMap();
const chaud=JEU.createWarmUp(); while(!chaud());
const S=JEU.createNewGame(Number(graine)), sim=JEU.createSim(S), D=0.05+1e-9, ids=map.streetIds;
if(scen==='marche') sim.dispatch({type:'start_mission',kind:'sortie',streetId:map.hideout.streetId,manIds:S.men.map(m=>m.id)}); else sim.dispatch({type:'enter_city',streetId:map.hideout.streetId,followerIds:[]});
import {Session} from 'node:inspector/promises'; const SE=new Session(); SE.connect(); await SE.post('Profiler.enable'); await SE.post('Profiler.setSamplingInterval',{interval:60}); const CIBLE=448; const t=[], c=[], h=createHash('sha1'); let leg=Number(graine)*5; globalThis.__n={};
for(let i=0;i<Number(pas);i++){
  if(S.phone) S.phone.nextIncidentAt=Infinity;
  const eq=S.mission?.units.filter(u=>u.faction==='equipe')??[]; for(const u of eq){u.hp=u.stats.maxHp;u.bleeding=0;}
  if(S.phase==='bilan') sim.dispatch({type:'close_report'});
  if(eq.length&&i%300===20){ const z=map.streets[ids[(leg+=7)%ids.length]].captureZone, to={x:z.cx+5,z:z.cz+4};
    if(scen==='marche') sim.dispatch({type:'order',unitIds:eq.map(u=>u.id),order:{type:'aller',to,run:true}});
    else for(const u of eq){u.pos={...to};u.prevPos={...to};u.path=[];u.order=null;} }
  globalThis.__n={}; if(i===CIBLE) await SE.post('Profiler.start'); const a=performance.now(); sim.update(D); if(i===CIBLE){ const d=performance.now()-a; const {profile:p}=await SE.post('Profiler.stop'); (await import('node:fs')).writeFileSync(W+'prof.json',JSON.stringify({d,p})); process.exit(); } t.push(performance.now()-a); c.push(globalThis.__n);
  if(i%20===0) h.update(JSON.stringify([S.crowd,S.mission?.units.map(u=>u.pos)]));
}
//.stringify({t,c:c.some(x=>Object.keys(x).length)?c:0,h:h.digest('hex').slice(0,12),n:S.crowd.walkers.length,phase:S.phase,rang:S.rng??null}));process.exit();
