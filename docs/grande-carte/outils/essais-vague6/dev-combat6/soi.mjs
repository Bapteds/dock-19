// node jeu.mjs <bundle> <scenario> <graine> <pas> [prof] : temps de chaque pas et empreinte de tout l'état.
import { pathToFileURL } from 'node:url'; import { createHash } from 'node:crypto'; const W=new URL('.',import.meta.url).pathname;
const [,,nom,scen,graine,pas,prof]=process.argv; const {W:V,JEU,TYPES}=await import(pathToFileURL(W+`m-${nom}.mjs`)); const map=V.getMap();
const chaud=JEU.createWarmUp(); while(!chaud());
const S=JEU.createNewGame(Number(graine)), sim=JEU.createSim(S), D=0.05+1e-9, ids=map.streetIds;
if(scen==='marche') sim.dispatch({type:'start_mission',kind:'sortie',streetId:map.hideout.streetId,manIds:S.men.map(m=>m.id)}); else sim.dispatch({type:'enter_city',streetId:map.hideout.streetId,followerIds:[]});
const t=[], h=createHash('sha1'), traces=[]; let leg=Number(graine)*5, tirs=0, peurs=0;
let se,debut=[]; if(prof){ const {Session}=await import('node:inspector/promises'); se=new Session(); se.connect(); await se.post('Profiler.enable'); await se.post('Profiler.setSamplingInterval',{interval:100}); await se.post('Profiler.start'); }
for(let i=0;i<Number(pas);i++){
  if(S.phone) S.phone.nextIncidentAt=Infinity;
  const eq=S.mission?.units.filter(u=>u.faction==='equipe')??[]; for(const u of eq){u.hp=u.stats.maxHp;u.bleeding=0;}
  if(S.phase==='bilan') sim.dispatch({type:'close_report'});
  if(eq.length&&i%300===20){ const z=map.streets[ids[(leg+=7)%ids.length]].captureZone, to={x:z.cx+5,z:z.cz+4};
    if(scen==='marche') sim.dispatch({type:'order',unitIds:eq.map(u=>u.id),order:{type:'aller',to,run:true}});
    else for(const u of eq){u.pos={...to};u.prevPos={...to};u.path=[];u.order=null;} }
  // Coups de feu en pleine rue : une rafale toutes les deux secondes.
  if(scen==='tirs'&&eq.length){ const u=eq[0]; u.weapon={id:'pistolet',ammo:8,magSize:8,reserve:80}; const a=i/7; sim.dispatch({type:'player_intent',intent:{move:{x:0,z:0},aim:{x:u.pos.x+9*Math.sin(a),z:u.pos.z+9*Math.cos(a)},run:false,crouch:false,aiming:true,attack:i%40<3&&i%300>60}}); }
  const c0=process.threadCpuUsage(), a=performance.now(), ev=sim.update(D), b=performance.now(), c1=process.threadCpuUsage(c0); t.push(Math.min(b-a,(c1.user+c1.system)/1000)); debut.push([a,b]); tirs+=ev.filter(e=>e.type==='shot').length;
  if(i%20===0||scen==='tirs'){ h.update(JSON.stringify(ev)); } if(i%10===0) { h.update(JSON.stringify(S)); traces.push(h.copy().digest('hex').slice(0,10)); }
  peurs+=S.traffic.vehicles.filter(v=>v.mode==='fuite').length;
}
{ const {profile:p}=await se.post('Profiler.stop'); const by=new Map(p.nodes.map(n=>[n.id,n])),par=new Map(); for(const n of p.nodes) for(const c of n.children??[]) par.set(c,n);
 for(const racine of ['streetPath','laneTrip','verify','stepFlow$1','stepTraffic']){ const self=new Map(); let tot=0; p.samples.forEach((id,j)=>{ let ok=false; for(let n=by.get(id);n;n=par.get(n.id)) if(n.callFrame.functionName===racine){ok=true;break;} if(!ok) return; const f=by.get(id).callFrame.functionName||'(anonyme) '+by.get(id).callFrame.lineNumber, d=p.timeDeltas[j]/1000; tot+=d; self.set(f,(self.get(f)??0)+d); }); console.log(racine,tot.toFixed(0)+' ms',[...self].sort((a,b)=>b[1]-a[1]).slice(0,26).map(([f,v])=>f+' '+(100*v/tot).toFixed(1)).join(', ')); } process.exit(); }
