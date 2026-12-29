import {load} from './harness.mjs'; const {L,close}=await load();
try{
const J=await L('/src/core/sim.ts'),W=await L('/src/core/world/index.ts'),G=await L('/src/core/contracts/generator.ts'),B=await L('/src/core/contracts/board.ts'),H=await L('/src/core/contracts/handover.ts'),K=await L('/src/core/contracts/index.ts'),T=await L('/src/core/types.ts'),TU=await L('/src/core/world/turf.ts'),{CLIENT_IDS}=T,{CONTRACTS}=await L('/src/data/index.ts');
const map=W.getMap(),D=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z),mid=r=>({x:r.cx+r.w/2,z:r.cz+r.d/2});
const play=(sim,s)=>{for(let i=0;i<s*20;i++)sim.update(0.05+1e-9);};
const spots=['rue_acacias','terrasses_prise_cytises','corniche_prise_voiles','fonderies_prise_forges','cedres_prise_manoir','affaires_prise_tresor','vieille_prise_chapelle','quai_brumes'];
(await L('/src/core/nav/index.ts')).graphOf(map,'voiture');const all={near:0,n:0,max:0,club:0},streets={},gangs={},times=[],roads=[];
for(const [k,id] of spots.entries()){
 const s=J.createNewGame(100+k),sim=J.createSim(s);sim.dispatch({type:'enter_city',streetId:map.hideout.streetId,followerIds:[]});play(sim,0.2);
 const me=s.mission.units.find(u=>u.manId===T.PLAYER_ID),st=map.streets[id];const at=map.streets[id].civilianSpawns[0]??mid(st.captureZone);me.pos={...at};me.prevPos={...at};
 s.stats[CONTRACTS.start.stat]=99;s.contracts.seen=CONTRACTS.templates.map(t=>t.id);
 const ctx=J.createContext(s),places=[me.pos,...TU.openBases(s).map(b=>mid(b.entrance))];let near=0,max=0;
 for(let i=0;i<25;i++){ if(i<3&&k<1)s.contracts.seen=[];s.contracts.list=[];s.contracts.nextOfferAt=1e-9;const t=performance.now();B.stepBoard(ctx);times.push(performance.now()-t);
  const c=s.contracts.list[0];if(!c)throw Error('rien');const r=performance.now();H.stepRoads(ctx);roads.push(performance.now()-r);
  const gap=p=>Math.min(...places.map(q=>D(q,p))),far=Math.max(...c.target.routine.map(x=>gap(x.pos)),c.goal==='ramener'?gap(c.dropoff):0);
  near+=far<=400;max=Math.max(max,far);all.club+=c.memo.lagon===true;all.n++;streets[c.streetId]=(streets[c.streetId]??0)+1;if(c.target.gang)gangs[c.target.gang]=(gangs[c.target.gang]??0)+1;
  if(typeof c.memo.trajet!=='number')throw Error('trajet');}
 all.near+=near;all.max=Math.max(all.max,max);console.log(id.padEnd(26),`moins de 400 m : ${near}/25, le plus loin ${Math.round(max)} m`);
}
console.log('total',all.near,'/',all.n,'max',Math.round(all.max),'LAGON prévu',all.club);
const srt=a=>a.sort((x,y)=>y-x).slice(0,3).map(x=>x.toFixed(1)).join(' ');console.log('ms offre',srt(times),'med',times[100].toFixed(2),'| trajet',srt(roads),'med',roads[100].toFixed(2));
{const s=J.createNewGame(5),ctx=J.createContext(s);s.time.now=5;s.stats[CONTRACTS.start.stat]=99;s.contracts.seen=CONTRACTS.templates.map(t=>t.id);const o=[],r=[];for(let i=0;i<400;i++){s.contracts.list=[];s.contracts.nextOfferAt=1e-9;let t=performance.now();B.stepBoard(ctx);o.push(performance.now()-t);const c=s.contracts.list[0];let b=1e9;for(let k=0;k<4;k++){delete c.memo.trajet;t=performance.now();H.stepRoads(ctx);b=Math.min(b,performance.now()-t);}r.push(b);}for(const [n,a] of [['offre',o],['trajet (min de 4)',r]]){a.sort((x,y)=>x-y);console.log('à chaud',n,'med',a[200].toFixed(2),'p99',a[396].toFixed(2),'max',a[399].toFixed(2));}}
// Toutes les rues se logent, et tous les gangs
const s=J.createNewGame(9),ctx=J.createContext(s);const bad=map.streetIds.filter(id=>{try{const c=G.buildContract(ctx,{...CONTRACTS.templates[0],streetId:id},false,null);return c.target.routine.some(r=>!Number.isFinite(r.pos.x));}catch(e){return true;}});console.log('rues sans cible possible',bad.join()||'aucune');
for(let i=0;i<3000;i++){const t=G.invent(ctx,CLIENT_IDS,null);streets[t.streetId]=(streets[t.streetId]??0)+1;if(t.gang){gangs[t.gang]??=0;gangs[t.gang]++;if(!t.model)throw Error('allure '+t.gang);gangs['m_'+t.gang]=t.model;}}
console.log(Object.keys(streets).length,'rues sur',map.streetIds.length,'; quartiers',new Set(Object.keys(streets).map(i=>map.streets[i].districtId)).size,JSON.stringify(gangs));
// Marques
let m=0;for(const id of map.streetIds)for(let i=0;i<6;i++){const c=G.buildContract(ctx,{...CONTRACTS.templates[0],streetId:id},false,null);c.status='accepte';s.contracts.list=[c];const k=K.contractMarks(s)[0];const w=c.target.routine[0].pos;m=Math.max(m,D(k.pos,w));}console.log('repère au plus loin du travail',Math.round(m),'m');
}finally{await close();}
