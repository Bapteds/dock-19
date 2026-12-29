// Rues d'essai du Cercle dans la Vieille Ville, dans la copie seulement.
import { execFileSync } from 'node:child_process'; import { readFileSync, writeFileSync } from 'node:fs'; import { pathToFileURL } from 'node:url';
const D='/private/tmp/claude-501/s/305275674002/scratchpad/dev-ia6/', C=D+'cercle/src/';
writeFileSync(D+'p/f.ts',`export * from ${JSON.stringify(C+'core/sim')};export * as W from ${JSON.stringify(C+'core/world')};export * as Q from ${JSON.stringify(C+'core/query')};`);
execFileSync('/Users/baptiste/Desktop/game-solo/node_modules/.bin/rolldown',[D+'p/f.ts','--format','esm','--platform','node','-o',D+'p/f.mjs']);
const S=await import(pathToFileURL(D+'p/f.mjs').href), {W,Q}=S, st=S.createNewGame(1), sim=S.createSim(st), map=sim.map;
sim.dispatch({type:'start_mission',kind:'sortie',streetId:map.hideout.streetId,manIds:st.men.map(m=>m.id)}); sim.update(0.0501);
const f=C+'data/quartiers/vieille.json', v=JSON.parse(readFileSync(f,'utf8'));
const walk=(p)=>W.isWalkable(st,map,Q.toCell(p)), h=(x)=>Math.floor(x)+0.5, d=Q.distance;
const RUES={ vieille_prise_parvis:['vieille_parvis_3',{garde_corps:4,tireur:1,mitrailleur:1},null], vieille_prise_poterne:['vieille_poterne',{garde_corps:4,tireur:2},null], vieille_prise_chapelle:['vieille_chapelle',{garde_corps:6,tireur:1,mitrailleur:1,doyen:1},'doyen'] };
v.gangs={cercle:{name:'Le Cercle',crest:'chapeau',color:'#6b1f2e',rivals:['garde_corps','tireur','mitrailleur'],habit:'coordonne',bossNames:{vieille:'Le Doyen'},groupRadius:0,preferredRangeMult:1.1,bossSmokeAt:0.5,ai:{flankChance:0.3,suppressChance:0.3,retreatHpFraction:0.3,gangBreakThreshold:50}}};
v.fronts={};
for(const [id,[rue,gang]] of Object.entries(RUES)){ const s=v.streets.find(x=>x.id===rue), p=s.points.map(q=>({x:q[0],z:q[1]})); 
  let L=0; const seg=p.slice(1).map((q,i)=>{const l=d(q,p[i]);L+=l;return l;}); const at=(t)=>{let r=t*L;for(let i=0;i<seg.length;i++){if(r<=seg[i])return{x:p[i].x+(p[i+1].x-p[i].x)*r/seg[i],z:p[i].z+(p[i+1].z-p[i].z)*r/seg[i]};r-=seg[i];}return p.at(-1);};
  const c=at(0.5); for(const u of st.mission.units) if(u.faction==='equipe'){u.pos={...c};u.prevPos={...c};} for(let k=0;k<40;k++)sim.update(0.0501); const cap={cx:Math.round(c.x-8),cz:Math.round(c.z-9),w:16,d:18}, cells=[]; for(let x=-60;x<=60;x++)for(let z=-60;z<=60;z++){const q={x:h(c.x+x),z:h(c.z+z)};if(walk(q)){const path=d(q,c)<58&&(x+z)%3===0?W.findPath(st,map,q,{x:h(c.x),z:h(c.z)}):null;if(path&&path.length)cells.push({q,d:d(q,c)});}}
  { let n=0;for(let x=-60;x<=60;x++)for(let z=-60;z<=60;z++)if(walk({x:h(c.x+x),z:h(c.z+z)}))n++; console.log(id,c,'praticables',n,'atteints',cells.length); }
  const pick=(lo,hi,n,gap)=>{const out=[];for(const k of cells.filter(k=>k.d>=lo&&k.d<=hi).sort((a,b)=>((a.q.x*7919+a.q.z*104729)%997)-((b.q.x*7919+b.q.z*104729)%997)))if(out.every(o=>d(o,k.q)>=gap)){out.push(k.q);if(out.length===n)break;}return out.map(q=>[q.x,q.z]);};
  const start=pick(44,54,1,1)[0], R=(q,w,dd)=>({cx:Math.floor(q[0]-w/2),cz:Math.floor(q[1]-dd/2),w,d:dd});
  v.fronts[id]={street:rue,after:'premiere_rue',relay:v.buildings[0].id,name:'Essai '+rue,difficulty:7,incomePerMinute:9,influencePerMinute:.5,captureInfluence:30,watch:{garde_corps:2},gang,reinforcement:{garde_corps:2},reinforcementWaves:1,crates:1,area:{cx:Math.round(c.x-62),cz:Math.round(c.z-62),w:124,d:124},spawn:R(start,4,6),exit:R(start,5,14),capture:cap,enemies:pick(3,17,10,3),reinforcements:pick(30,40,4,12),police:pick(40,54,4,8),cars:[],blocks:[],civilians:pick(15,40,5,6),patrol:pick(4,16,4,6),containers:pick(4,14,4,4).map(q=>q.map(Math.floor))};
  console.log(id,'n cases',cells.length,'départ',start,'zone',cap,v.fronts[id].enemies.length,v.fronts[id].reinforcements.length); }
Object.assign(v.district,{gang:'cercle',boss:'doyen',bossStreet:'vieille_prise_chapelle'});
writeFileSync(f,JSON.stringify(v));
