// node mesure.mjs carte|jeu : temps avec et sans les immeubles, sur le vrai code assemblé.
import { createRequire } from 'node:module'; import { pathToFileURL } from 'node:url'; import { readFileSync } from 'node:fs'; import { execFileSync } from 'node:child_process';
const R='/Users/baptiste/Desktop/game-solo/', W='/private/tmp/claude-501/s/305275674002/scratchpad/dev-monde5/'; const req=createRequire(R+'package.json'); const { rolldown } = await import(pathToFileURL(req.resolve('rolldown')));
const quoi=process.argv[2];
if (quoi==='batir') for (const sans of [true,false]) {
  const b=await rolldown({input:'virtual:x',platform:'node',cwd:R,logLevel:'silent',plugins:[{name:'x',resolveId:(i)=>i==='virtual:x'?i:null,load(id){
    if(id==='virtual:x') return {code:`export * as W from "${R}src/core/world/index.ts"; export * as JEU from "${R}src/core/sim.ts"; export * as TYPES from "${R}src/core/types.ts"; export * as NPC from "${R}src/core/npc/index.ts"; export * as NAPPE from "${R}src/core/world/sheet.ts";`,moduleType:'ts'};
    if(sans&&/quartiers\/[a-z]+\.json$/.test(id)){const d=JSON.parse(readFileSync(id,'utf8'));for(const l of Object.values(d)) if(Array.isArray(l)) for(const o of l) if(o&&typeof o==='object') delete o.tower; return {code:JSON.stringify(d),moduleType:'json'};}
    if(sans&&id.endsWith('/data/estate.json')){const d=JSON.parse(readFileSync(id,'utf8'));d.flats=[];return {code:JSON.stringify(d),moduleType:'json'};} return null;}}]});
  await b.write({file:`${W}m-${sans?'sans':'avec'}.mjs`,format:'esm',codeSplitting:false}); }
if (quoi==='carte') { const t=performance.now(); const m=await import(pathToFileURL(`${W}m-${process.argv[3]}.mjs`)); const map=m.W.getMap(); console.log((performance.now()-t).toFixed(0), map.towers.length); }
if (quoi==='cartes') { const o={avec:[],sans:[]}; for(let i=0;i<7;i++) for(const k of ['sans','avec']) o[k].push(Number(execFileSync('node',[W+'mesure.mjs','carte',k]).toString().split(' ')[0])); for(const k in o) console.log('chargement et carte',k,'médiane',o[k].sort((a,b)=>a-b)[3],'ms',o[k].join()); }
if (quoi==='jeu') { const m=await import(pathToFileURL(`${W}m-avec.mjs`)),{W:V,JEU,TYPES,NPC,NAPPE}=m,map=V.getMap();
  const flats=V.flatsOf(map), hab=flats.map((h)=>NPC.residentsOf(h.id).length); console.log('logements',flats.length,'habitants',hab.reduce((a,b)=>a+b,0),'dont',map.towers.map((t)=>flats.reduce((n,h,i)=>n+(h.towerId===t.id?hab[i]:0),0)).join());
  const tours=[]; for (let tour=0;tour<6;tour++) { const lent=[], pas=[], ouvre=[];
  for (const t of map.towers) { const S=JEU.createNewGame(31),sim=JEU.createSim(S); sim.dispatch({type:'enter_city',streetId:map.hideout.streetId,followerIds:[]}); for(let i=0;i<4;i++) sim.update(0.05+1e-9); S.phone.nextIncidentAt=Infinity;
    const moi=S.mission.units.find((u)=>u.manId===TYPES.PLAYER_ID), pose=(p)=>{moi.pos={...p};moi.prevPos={...p};moi.path=[];moi.order=null;};
    const un=(genre,liste)=>{const a=performance.now();sim.update(0.05+1e-9);const d=performance.now()-a;liste.push([d,t.id,genre]);};
    const tourne=(genre,s)=>{for(let i=0;i<s*20;i++) un(genre,pas);};
    pose(t.door); un('arrivée',lent); tourne('rue',10);
    const va=(f,by)=>{ sim.dispatch({type:'take_floor',towerId:t.id,floor:f,by}); un(`étage ${f}`,ouvre); if(S.homes.towers?.[t.id]) delete S.homes.towers[t.id].guardUntil; };
    if (V.towerDoor(S,t)==='fermee') ((S.homes.towers??={})[t.id]??={}).brokenUntil=1e9;
    va(0,'porte'); tourne('hall',10); for (const f of [t.floors,Math.ceil(t.floors/2),1]) { if(!S.homes.sheet){console.log('pas dedans',t.id);break;} pose(NAPPE.sheetOf(S,map).plan.lift.at); va(f,'ascenseur'); tourne(`étage ${f}`,10); } }
  tours.push({lent,pas,ouvre}); } const mini=(k)=>tours[0][k].map((x,i)=>[Math.min(...tours.map((t)=>t[k][i]?.[0]??1e9)),x[1],x[2]+' #'+i]); console.log('mêmes pas à chaque tour', new Set(tours.map((t)=>t.pas.length)).size===1); const lent=mini('lent'),pas=mini('pas'),ouvre=mini('ouvre');
  const pire=(l)=>{const s=[...l].sort((a,b)=>b[0]-a[0]); return s.slice(0,5).map((x)=>`${x[0].toFixed(1)} ms ${x[1]} ${x[2]}`).join(' | ')+`   médiane ${s[s.length>>1][0].toFixed(2)}, 99 % ${s[Math.floor(s.length*0.01)][0].toFixed(2)}`;};
  console.log('arrivée devant l\'immeuble',pire(lent)); console.log('pas',pas.length,pire(pas)); console.log('ouvrir un étage',pire(ouvre)); const S=JEU.createNewGame(1); console.log('partie neuve',(JSON.stringify(S).length/1024).toFixed(0),'Ko'); }
