const V=await import('./jeu.mjs');const {JEU,TYPES,Q,STREETS,LIEU,MONDE:W}=V,map=W.getMap();
const OV=JSON.parse(process.env.OV??'{}');for(const [k,v] of Object.entries(OV))Object.assign(STREETS['terrasses_prise_'+k],v);if(process.env.THR)V.GANGS.ferrailleurs.ai.gangBreakThreshold=+process.env.THR;
const N=+(process.argv[2]??20),K=+(process.argv[3]??5),SK=+(process.argv[4]??6),rues=(process.argv[5]??'rue_moulin,rue_gare,quai_brumes,terrasses_prise_stade,terrasses_prise_genets,terrasses_prise_cytises').split(',');
for(const rue of rues){let win=0,down=0,time=0,why={};for(let n=0;n<N;n++){const S=JEU.createNewGame(1000+n),sim=JEU.createSim(S);S.unlocks.push(...rues);S.phone.nextIncidentAt=Infinity;
 const base=S.men.filter(m=>m.id!==TYPES.PLAYER_ID);while(S.men.filter(m=>m.id!==TYPES.PLAYER_ID).length<K-1)S.men.push({...structuredClone(base[0]),id:S.nextId++});
 for(const m of S.men)for(const k of ['tir','corps_a_corps'])m.skills[k].level=SK;
 const ids=S.men.map(m=>m.id).slice(0,K);sim.dispatch({type:'start_mission',kind:'prise',streetId:rue,manIds:ids});const ev=sim.update(0);const no=ev.find(e=>e.type==='command_rejected');if(no){console.log(rue,no.reason);break;}
 const z=map.streets[rue].captureZone,c={x:z.cx+z.w/2,z:z.cz+z.d/2};let t=0;
 for(;t<600&&S.mission&&S.mission.stage!=='fini'&&!S.mission.outcome;t+=1){const m=S.mission;if(!m)break;const eq=m.units.filter(u=>u.faction==='equipe'&&u.life==='actif');
  const foes=m.units.filter(u=>u.faction==='gang'&&u.life==='actif');if(!eq.length)break;
  for(const u of eq){const f=foes.filter(o=>Q.distance(o.pos,u.pos)<20&&LIEU.lineOfSight(S,map,u.pos,o.pos)).sort((a,b)=>Q.distance(a.pos,u.pos)-Q.distance(b.pos,u.pos))[0];
   if(f){if(u.order?.type!=='tirer')sim.dispatch({type:'order',unitIds:[u.id],order:{type:'tirer',targetId:f.id}});}
   else if(!u.order&&Q.distance(u.pos,c)>4)sim.dispatch({type:'order',unitIds:[u.id],order:{type:'aller',to:{x:c.x+(u.id%5)-2,z:c.z+(u.id%3)-1},run:false}});}
  for(let i=0;i<20;i++)sim.update(.05+1e-9);if(S.streets[rue].owner==='joueur')break;}
 const ok=S.streets[rue].owner==='joueur';if(ok){win++;time+=t;}down+=S.mission?.units.filter(u=>u.faction==='equipe'&&u.life!=='actif').length??0;const w=ok?'pris':t>=600?'temps':'perdu';why[w]=(why[w]??0)+1;}
 console.log(rue.padEnd(24),'dif',STREETS[rue].difficulty,'victoires',Math.round(win/N*100)+' %','à terre',(down/N).toFixed(1),'durée',Math.round(time/(win||1)),JSON.stringify(why));}
