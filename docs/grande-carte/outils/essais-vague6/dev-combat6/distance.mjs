import {pathToFileURL} from 'node:url'; const {W:V,JEU,Q}=await import(pathToFileURL(new URL(`m-${process.argv[2]}.mjs`,import.meta.url).pathname)); const map=V.getMap(); const chaud=JEU.createWarmUp(); while(!chaud());
const cibles=[['racketter',{type:'commerce',shopId:'terrasses_snack_stade'}],['attaquer',{type:'rue',streetId:'terrasses_prise_stade'}],['surveiller',{type:'rue',streetId:'terrasses_prise_stade'}],['escorter',{type:'commerce',shopId:'terrasses_snack_stade'}]];
console.log('rues terrasses',map.streetIds.filter(x=>/terrasses/.test(x)).join(), 'quartiers par gang', map.districts.map(d=>d.id+':'+d.gang).join(' '));
for(const [kind,target] of cibles) for(const present of [true,false]){ const bilan={}; let refus=null;
 for(let g=1;g<=14&&!(bilan.reussite&&bilan.echec);g++){ const S=JEU.createNewGame(g),sim=JEU.createSim(S); S.resources.money=5e4; S.unlocks=[...new Set([...S.unlocks,'missions_equipe',...map.streetIds])]; const sid=target.streetId??map.shops.find(s=>s.id===target.shopId).streetId; const rue=S.streets[sid]; if(kind==='escorter')rue.owner='joueur';
  const step=n=>{let ev=[];for(let i=0;i<n;i++){S.phone.nextIncidentAt=1e12;ev.push(...sim.update(.0500001));}return ev;}; step(20); const men=S.men.slice(0,g%2?1:3).map(m=>m.id);
  sim.dispatch({type:'send_team',plan:{kind,target,manIds:men,stance:'prudent'}}); let ev=step(1); const non=ev.filter(e=>e.type==='command_rejected').map(e=>e.reason); if(non.length){refus=non.join();break;}
  const r=S.remote.missions[0], site=V.remotePlace(target).pos; let foes=new Set(),live=false,fini=null;
  if(present){ sim.dispatch({type:'enter_city',streetId:map.hideout.streetId,followerIds:[]}); step(20); const me=S.mission.units[0]; const p=[14,-14,18,-18,10,-10].flatMap(d=>[{x:site.x+d,z:site.z},{x:site.x,z:site.z+d}]).find(p=>V.isWalkable(S,map,Q.toCell(p))&&V.isWalkable(S,map,Q.toCell({x:p.x+.5,z:p.z}))); me.pos={...p}; me.prevPos={...p}; }
  for(let i=0;i<20*900&&!fini;i++){ if(present&&S.mission){const me=S.mission.units.find(u=>u.manId==='joueur')??S.mission.units[0]; me.hp=me.stats.maxHp;} const e=step(1); if(r.live){live=true;for(const u of S.mission.units)if(r.unitIds.includes(u.id)&&u.enemy)foes.add(u.id+':'+u.enemy);} fini=e.find(x=>x.type==='team_done')?.outcome??null; }
  const k=fini??'pas finie'; (bilan[k]??=[]).push(`g${g} ${men.length}h${present?(live?' en vrai':' au calcul'):''} ${[...foes].map(x=>x.split(':')[1]).join('+')}`); }
 console.log(kind,present?'sur place':'de loin',refus?'REFUS '+refus:JSON.stringify(bilan)); }
process.exit();
